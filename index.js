// Host half of dsh-anime-whale.
// The browser draws the whale; this side keeps an account-wide, durable fish-food
// ledger. Every 1,000,000 provider-reported tokens (all four usage buckets) earns
// one fish. Spending is an atomic, persisted decrement; the client only animates.
import { promises as fs } from 'node:fs';
import { randomUUID, randomInt } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

export const name = 'dsh-anime-whale';
export const inject = ['webServer'];

const HOME = os.homedir();
const STATE_DIR = path.join(HOME, '.dsh', 'anime-whale');
const LEDGER_FILE = path.join(STATE_DIR, 'ledger.v1.json');
const HOST_KEY = Symbol.for('dsh-anime-whale.host.v1');
const TOKENS_PER_FISH = 1_000_000;
const MAX_CONSUMED_HISTORY = 500;
const SCAN_INTERVAL_MS = 1200;

function integer(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

function normalizeLedger(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const maxTotal = integer(source.maxTotal);
  const awarded = Math.max(integer(source.awarded), Math.floor(maxTotal / TOKENS_PER_FISH));
  const spent = Math.min(awarded, integer(source.spent));
  const consumed = Array.isArray(source.consumed) ? source.consumed.filter(x => x && typeof x.id === 'string').slice(-MAX_CONSUMED_HISTORY) : [];
  return {
    version: 1,
    createdAt: integer(source.createdAt) || Date.now(),
    updatedAt: integer(source.updatedAt) || Date.now(),
    maxTotal,
    awarded,
    spent,
    consumed,
  };
}

function sendJson(res, status, payload) {
  if (res.writableEnded || res.destroyed) return;
  let body;
  try { body = JSON.stringify(payload); } catch { body = '{"ok":false,"error":"serialization"}'; }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(body);
}

function bucketTotal(buckets) {
  if (!buckets || typeof buckets !== 'object') return 0;
  if (Number.isFinite(Number(buckets.uncachedInputTokens))) {
    return integer(buckets.uncachedInputTokens) + integer(buckets.outputTokens) + integer(buckets.cacheReadTokens) + integer(buckets.cacheWriteTokens);
  }
  if (Number.isFinite(Number(buckets.inputTokens))) {
    return integer(buckets.inputTokens) + integer(buckets.outputTokens) + integer(buckets.cacheReadTokens) + integer(buckets.cacheWriteTokens);
  }
  return 0;
}

function bucketsOf(usage) {
  return {
    uncachedInputTokens: integer(usage.inputTokens ?? usage.uncachedInputTokens),
    outputTokens: integer(usage.outputTokens),
    cacheReadTokens: integer(usage.cacheReadTokens),
    cacheWriteTokens: integer(usage.cacheWriteTokens),
  };
}

function sameBuckets(a, b) {
  return a.uncachedInputTokens === b.uncachedInputTokens && a.outputTokens === b.outputTokens
    && a.cacheReadTokens === b.cacheReadTokens && a.cacheWriteTokens === b.cacheWriteTokens;
}

// The last provider usage sample carried by the final stream chunk. settlement
// events normally carry `data.usage`; this covers a stream-only attempt too.
function streamUsage(stream) {
  if (!Array.isArray(stream)) return undefined;
  for (let i = stream.length - 1; i >= 0; i--) {
    const entry = stream[i];
    const chunk = entry && (entry.chunk || entry);
    if (chunk && chunk.usage && typeof chunk.usage === 'object') return chunk.usage;
  }
  return undefined;
}

function usageOf(event) {
  if (!event || !event.data) return undefined;
  if (event.type === 'assistant/message' && event.data.usage !== undefined) return event.data.usage;
  if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') return undefined;
  return streamUsage(event.data.stream);
}

// Mirrors @deepseek-ai/dsh-token-meter's durable tokenUsage fold: retries replace
// the same attempt slot, while distinct settled samples accumulate all buckets.
function foldTokenUsage(events, from = 0, to = events.length) {
  let total = 0;
  let last = null;
  for (let i = from; i < to; i++) {
    const event = events[i];
    if (!event) continue;
    if (event.type === 'llm/retry-started') {
      if (last && last.turn === event.data.turn && last.step === event.data.step) last = null;
      continue;
    }
    if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') continue;
    const sample = usageOf(event);
    if (!sample) continue;
    const turn = event.data.turn, step = event.data.step;
    const buckets = bucketsOf(sample);
    const previous = last && last.turn === turn && last.step === step ? last.buckets : null;
    if (previous && sameBuckets(previous, buckets)) continue;
    total += bucketTotal(buckets) - (previous ? bucketTotal(previous) : 0);
    last = { turn, step, buckets };
  }
  return Math.max(0, total);
}

function projectionTotal(snapshot) {
  const value = snapshot && snapshot.values && snapshot.values.tokenUsage;
  return value && typeof value === 'object' ? bucketTotal(value) : undefined;
}

function safeError(error) {
  return String(error && error.message || error);
}

export function apply(ctx) {
  const previous = globalThis[HOST_KEY];
  if (previous && typeof previous.dispose === 'function') { try { previous.dispose(); } catch (_) {} }
  const own = {
    disposed: false,
    disposers: [],
    timers: [],
    ledger: normalizeLedger(null),
    cache: new Map(),
    ready: false,
    syncing: null,
    total: 0,
    saveChain: Promise.resolve(),
    feedQueue: Promise.resolve(),
  };
  globalThis[HOST_KEY] = own;

  const service = (key) => { try { return typeof ctx.get === 'function' ? ctx.get(key) : ctx[key]; } catch (_) { return undefined; } };
  const server = service('webServer');

  own.dispose = () => {
    if (own.disposed) return;
    own.disposed = true;
    for (const timer of own.timers) { try { clearInterval(timer); } catch (_) {} }
    own.timers.length = 0;
    for (const d of own.disposers.reverse()) { try { if (typeof d === 'function') d(); else if (d && d.dispose) d.dispose(); } catch (_) {} }
    own.disposers.length = 0;
    if (globalThis[HOST_KEY] === own) delete globalThis[HOST_KEY];
  };
  try { if (ctx && typeof ctx.on === 'function') { const off = ctx.on('dispose', () => own.dispose()); if (typeof off === 'function') own.disposers.push(off); } } catch (_) {}

  const stateView = () => ({
    ok: true,
    balance: Math.max(0, own.ledger.awarded - own.ledger.spent),
    spent: own.ledger.spent,
    awarded: own.ledger.awarded,
    lifetimeTokens: own.ledger.maxTotal,
    observedTokens: own.total,
    tokensPerFish: TOKENS_PER_FISH,
    progressTokens: own.ledger.maxTotal % TOKENS_PER_FISH,
    progress: (own.ledger.maxTotal % TOKENS_PER_FISH) / TOKENS_PER_FISH,
    ready: own.ready,
    updatedAt: own.ledger.updatedAt,
  });

  const writeLedgerPayload = async (payload) => {
    await fs.mkdir(STATE_DIR, { recursive: true });
    const temp = LEDGER_FILE + '.' + process.pid + '.' + Date.now() + '.tmp';
    await fs.writeFile(temp, payload, 'utf8');
    try { await fs.rename(temp, LEDGER_FILE); }
    catch (_) {
      await fs.writeFile(LEDGER_FILE, payload, 'utf8');
      try { await fs.rm(temp, { force: true }); } catch (_) {}
    }
  };

  const persist = () => {
    own.ledger.updatedAt = Date.now();
    const payload = JSON.stringify(own.ledger);
    own.saveChain = own.saveChain.catch(() => {}).then(() => writeLedgerPayload(payload));
    return own.saveChain;
  };

  const recompute = () => {
    let total = 0;
    for (const entry of own.cache.values()) total += Math.max(0, entry.tokens);
    own.total = Math.round(total);
    let changed = false;
    if (own.total > own.ledger.maxTotal) { own.ledger.maxTotal = own.total; changed = true; }
    const earned = Math.floor(own.ledger.maxTotal / TOKENS_PER_FISH);
    if (earned > own.ledger.awarded) { own.ledger.awarded = earned; changed = true; }
    return changed;
  };

  const readLiveRaw = (session) => {
    const projections = service('sessionProjections');
    if (!projections || typeof projections.snapshot !== 'function') return undefined;
    try { return projectionTotal(projections.snapshot(session, ['tokenUsage'])); } catch (_) { return undefined; }
  };

  const scanHistory = async () => {
    const query = service('sessionQuery');
    if (!query || typeof query.listSessions !== 'function') return false;
    const records = await query.listSessions();
    for (const record of records) {
      if (own.disposed) return true;
      const id = record && record.header && record.header.id;
      if (!id) continue;
      try {
        const snapshot = await query.readSession(id);
        const inherited = Math.max(0, Math.min(snapshot.events.length, integer(snapshot.inheritedEventCount)));
        const inheritedRaw = inherited > 0 ? foldTokenUsage(snapshot.events, 0, inherited) : 0;
        const fullRaw = foldTokenUsage(snapshot.events, 0, snapshot.events.length);
        let raw = fullRaw;
        if (record.live) {
          const session = service('sessions') && typeof ctx.get === 'function' ? service('sessions').get(id) : undefined;
          const liveRaw = session ? readLiveRaw(session) : undefined;
          if (Number.isFinite(liveRaw)) raw = liveRaw;
        }
        own.cache.set(id, { tokens: Math.max(0, raw - inheritedRaw), raw });
      } catch (_) { /* a session being written can be retried by the live poll */ }
    }
    return true;
  };

  own.sync = async () => {
    if (own.disposed || !own.ready) return;
    if (own.syncing) return own.syncing;
    own.syncing = (async () => {
      let changed = false;
      try {
        const sessions = service('sessions');
        if (sessions && typeof sessions.list === 'function') {
          for (const session of sessions.list()) {
            const id = session && session.id;
            if (!id) continue;
            const raw = readLiveRaw(session);
            if (!Number.isFinite(raw)) continue;
            const previous = own.cache.get(id);
            if (!previous) {
              own.cache.set(id, { tokens: raw, raw });
              changed = true;
            } else if (raw !== previous.raw) {
              const delta = raw - previous.raw;
              previous.tokens = Math.max(0, previous.tokens + delta);
              previous.raw = raw;
              changed = true;
            }
          }
        }
      } catch (_) { /* keep the last durable count if a projection read fails */ }
      if (recompute()) changed = true;
      if (changed) { try { await persist(); } catch (_) {} }
    })();
    try { await own.syncing; } finally { own.syncing = null; }
  };

  own.readyPromise = (async () => {
    try {
      await fs.mkdir(STATE_DIR, { recursive: true });
      try {
        const saved = await fs.readFile(LEDGER_FILE, 'utf8');
        own.ledger = normalizeLedger(JSON.parse(saved));
      } catch (_) { own.ledger = normalizeLedger(own.ledger); }
      await scanHistory();
      recompute();
      own.ready = true;
      try { await persist(); } catch (_) {}
      if (!own.disposed && typeof setInterval === 'function') {
        const timer = setInterval(() => { own.sync().catch(() => {}); }, SCAN_INTERVAL_MS);
        if (timer && typeof timer.unref === 'function') timer.unref();
        own.timers.push(timer);
      }
    } catch (_) { own.ready = true; }
  })();

  const allowedMethod = (req, methods) => methods.includes(String(req && req.method || 'GET').toUpperCase());

  if (!server || typeof server.register !== 'function') return;

  const stateHandler = async (req, res) => {
    try {
      if (!allowedMethod(req, ['GET', 'HEAD'])) return sendJson(res, 405, { ok: false, error: 'method' });
      await own.readyPromise;
      try { await own.sync(); } catch (_) {}
      sendJson(res, 200, stateView());
    } catch (error) { sendJson(res, 500, { ok: false, error: safeError(error) }); }
  };

  const feedHandler = async (req, res) => {
    try {
      if (!allowedMethod(req, ['POST'])) return sendJson(res, 405, { ok: false, error: 'method' });
      let text = '';
      for await (const chunk of req) {
        text += chunk;
        if (text.length > 4096) { sendJson(res, 413, { ok: false, error: 'too_large' }); return; }
      }
      let input = {};
      if (text.trim()) { try { input = JSON.parse(text); } catch (_) { return sendJson(res, 400, { ok: false, error: 'bad_json' }); } }
      const task = async () => {
        await own.readyPromise;
        if (own.disposed) return { status: 503, body: { ok: false, error: 'disposed' } };
        try { await own.sync(); } catch (_) {}
        if (own.ledger.awarded - own.ledger.spent < 1) {
          return { status: 409, body: Object.assign({ ok: false, error: 'no_fish' }, stateView()) };
        }
        const fish = {
          id: randomUUID(),
          seed: Number.isFinite(Number(input.seed)) ? (Math.abs(Math.trunc(Number(input.seed))) >>> 0) : randomInt(1, 0x7fffffff),
          at: Date.now(),
        };
        own.ledger.spent += 1;
        own.ledger.consumed.push({ id: fish.id, seed: fish.seed, at: fish.at });
        if (own.ledger.consumed.length > MAX_CONSUMED_HISTORY) own.ledger.consumed.splice(0, own.ledger.consumed.length - MAX_CONSUMED_HISTORY);
        try { await persist(); }
        catch (error) {
          own.ledger.spent -= 1;
          const i = own.ledger.consumed.findIndex(x => x.id === fish.id);
          if (i >= 0) own.ledger.consumed.splice(i, 1);
          return { status: 503, body: Object.assign({ ok: false, error: 'persist_failed' }, stateView()) };
        }
        return { status: 200, body: Object.assign({ ok: true, fish }, stateView()) };
      };
      const answer = own.feedQueue.then(task, task);
      own.feedQueue = answer.catch(() => undefined);
      const result = await answer;
      sendJson(res, result.status, result.body);
    } catch (error) { sendJson(res, 500, { ok: false, error: safeError(error) }); }
  };

  const debugHandler = async (req, res) => {
    try {
      await own.readyPromise;
      const list = [];
      for (const [id, entry] of own.cache) list.push({ id, tokens: entry.tokens, raw: entry.raw });
      sendJson(res, 200, { state: stateView(), sessions: list });
    } catch (error) { sendJson(res, 500, { error: safeError(error) }); }
  };

  const routes = [
    ['/dsh-anime-whale/state', stateHandler, 'required'],
    ['/dsh-anime-whale/feed', feedHandler, 'required'],
    ['/dsh-anime-whale/debug', debugHandler, 'anonymous'],
  ];
  for (const [routePath, handler, auth] of routes) {
    try {
      const wrapped = (req, res) => Promise.resolve(handler(req, res)).catch(error => sendJson(res, 500, { ok: false, error: safeError(error) }));
      const entry = { kind: 'exact', path: routePath, handler: wrapped };
      if (auth === 'anonymous') entry.auth = 'anonymous';
      const dispose = server.register(entry);
      if (typeof dispose === 'function') own.disposers.push(dispose);
    } catch (error) { console.warn('[anime-whale-host] route failed', routePath, safeError(error)); }
  }
}
