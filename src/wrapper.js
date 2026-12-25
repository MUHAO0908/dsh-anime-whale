// ---------------------------------------------------------------------------
// DSH client wiring. This file is appended to art.js by build-client.mjs and
// runs inside window.__ModuleLoader__.load(...).factory. React is supplied by
// the host application, so this plugin has no runtime dependencies of its own.
// ---------------------------------------------------------------------------

const whaleApi = globalThis.AnimeWhale;
const STYLE_ID = 'dsh-anime-whale-style';
// v3: the old periodic-breach interval is deliberately gone. A fresh key also
// resets installations that had saved the old 100% default to the new 60% base.
const PREFERENCES_KEY = 'dsh-anime-whale.preferences.v3';
const LIMITS = whaleApi.LIMITS;
const DEFAULTS = whaleApi.DEFAULT_SETTINGS;

function bounded(value, spec, fallback) {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  const clipped = Math.min(spec.max, Math.max(spec.min, number));
  const stepped = spec.min + Math.round((clipped - spec.min) / spec.step) * spec.step;
  return Math.min(spec.max, Math.max(spec.min, Number(stepped.toFixed(4))));
}

function normalizePreferences(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    whaleScale: bounded(source.whaleScale, LIMITS.whaleScale, DEFAULTS.whaleScale),
  };
}

function readPreferences() {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(PREFERENCES_KEY);
      if (saved) return normalizePreferences(JSON.parse(saved));
    }
  } catch (_) { /* private / unavailable storage falls back to defaults */ }
  return normalizePreferences(DEFAULTS);
}

let preferences = readPreferences();
const engines = new Set();
const preferenceListeners = new Set();

function writePreferences() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
  } catch (_) { /* preferences remain live in memory when storage is unavailable */ }
}

function setPreferences(patch) {
  const next = normalizePreferences(Object.assign({}, preferences, patch || {}));
  if (next.whaleScale === preferences.whaleScale) return preferences;
  preferences = next;
  writePreferences();
  engines.forEach(function (engine) {
    try { engine.configure(preferences); } catch (error) { console.warn('[anime-whale] apply preferences failed', error); }
  });
  preferenceListeners.forEach(function (listener) {
    try { listener(preferences); } catch (error) { console.warn('[anime-whale] settings listener failed', error); }
  });
  return preferences;
}

function resetPreferences() {
  return setPreferences(DEFAULTS);
}

function watchPreferences(listener) {
  preferenceListeners.add(listener);
  return function () { preferenceListeners.delete(listener); };
}

whaleApi.settings = {
  getPreferences: function () { return preferences; },
  update: setPreferences,
  reset: resetPreferences,
  subscribe: watchPreferences,
  defaults: DEFAULTS,
  limits: LIMITS,
};

const WHALE_CSS = [
  'canvas[data-home-whale]{display:none!important}',
  'canvas[data-anime-whale-canvas]{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;z-index:10}',
  '.daw-settings{--daw-accent:#6f86dc;--daw-accent-strong:#526fc9;display:flex;flex-direction:column;gap:22px;width:100%;min-width:0;padding:8px 0 4px;color:var(--dsw-alias-label-primary,#1b2234);font-family:inherit}',
  '.daw-settings *{box-sizing:border-box}',
  '.daw-head{display:flex;align-items:flex-start;gap:14px}',
  '.daw-mark{flex:none;display:grid;place-items:center;width:46px;height:46px;border-radius:14px;color:#fff;background:linear-gradient(145deg,#526fc9 0%,#7896e6 54%,#b5ccf9 100%);box-shadow:0 6px 16px rgba(82,111,201,.24),inset 0 1px 0 rgba(255,255,255,.34)}',
  '.daw-title{margin:0;font-size:18px;line-height:28px;font-weight:550;letter-spacing:.01em}',
  '.daw-lead{margin:3px 0 0;font-size:12.5px;line-height:21px;color:var(--dsw-alias-label-secondary,#63708a);max-width:420px}',
  '.daw-card{min-width:0;padding:0 18px;border:.5px solid var(--dsw-alias-settings-card-stroke,rgba(72,95,170,.18));border-radius:var(--dsw-radius-xl,16px);background:var(--dsw-alias-settings-card-fill,#fff);box-shadow:0 1px 2px rgba(42,62,133,.03)}',
  '.daw-field{padding:19px 0 20px}',
  '.daw-field+.daw-field{border-top:.5px solid var(--dsw-alias-border-l2,rgba(80,100,160,.14))}',
  '.daw-field-head{display:flex;align-items:center;justify-content:space-between;gap:16px}',
  '.daw-label{margin:0;font-size:14px;line-height:22px;font-weight:520}',
  '.daw-value{flex:none;min-width:62px;padding:2px 9px;border-radius:8px;text-align:center;white-space:nowrap;font-size:13px;line-height:20px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:.01em;color:var(--dsw-alias-brand-primary-new-colorprimary-new-color,var(--daw-accent-strong));background:rgba(111,134,220,.11)}',
  '.daw-help{margin:3px 0 15px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#63708a)}',
  '.daw-slider{-webkit-appearance:none;appearance:none;display:block;width:100%;height:18px;margin:0;padding:0;border:0;outline:none;background:transparent;cursor:pointer}',
  '.daw-slider::-webkit-slider-runnable-track{height:6px;border-radius:99px;background:linear-gradient(90deg,var(--daw-accent) 0%,#93aaf0 var(--daw-fill,50%),rgba(126,143,192,.20) var(--daw-fill,50%),rgba(126,143,192,.20) 100%)}',
  '.daw-slider::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:18px;height:18px;margin-top:-6px;border-radius:50%;border:2px solid var(--daw-accent);background:#fff;box-shadow:0 1px 4px rgba(43,62,131,.25),inset 0 0 0 1px rgba(255,255,255,.8);transition:box-shadow .14s ease,transform .14s ease}',
  '.daw-slider:hover::-webkit-slider-thumb{box-shadow:0 1px 4px rgba(43,62,131,.25),0 0 0 5px rgba(111,134,220,.15);transform:scale(1.04)}',
  '.daw-slider:active::-webkit-slider-thumb{transform:scale(.98)}',
  '.daw-slider:focus-visible::-webkit-slider-thumb{box-shadow:0 0 0 3px var(--dsw-alias-settings-card-fill,#fff),0 0 0 5px var(--dsw-alias-brand-primary-new-colorprimary-new-color,#526fc9)}',
  '.daw-slider::-moz-range-track{height:6px;border-radius:99px;background:rgba(126,143,192,.20)}',
  '.daw-slider::-moz-range-progress{height:6px;border-radius:99px;background:var(--daw-accent)}',
  '.daw-slider::-moz-range-thumb{width:16px;height:16px;border:2px solid var(--daw-accent);border-radius:50%;background:#fff}',
  '.daw-ticks{display:flex;justify-content:space-between;gap:12px;margin-top:8px;color:var(--dsw-alias-label-tertiary,#8490a8);font-size:11px;line-height:16px;font-variant-numeric:tabular-nums}',
  '.daw-foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;padding:0 2px}',
  '.daw-note{display:inline-flex;align-items:center;gap:7px;color:var(--dsw-alias-label-tertiary,#8490a8);font-size:11.5px;line-height:18px}',
  '.daw-dot{width:5px;height:5px;border-radius:50%;background:#7b96e8;box-shadow:0 0 0 3px rgba(123,150,232,.12)}',
  '.daw-reset{appearance:none;border:.5px solid var(--dsw-alias-settings-card-stroke,rgba(72,95,170,.2));border-radius:9px;background:transparent;padding:6px 12px;color:var(--dsw-alias-label-primary,#1b2234);font:inherit;font-size:12px;line-height:18px;font-weight:500;cursor:pointer;transition:background .14s ease,opacity .14s ease}',
  '.daw-reset:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(102,126,205,.08))}',
  '.daw-reset:focus-visible{outline:2px solid var(--daw-accent);outline-offset:2px}',
  '.daw-reset:disabled{opacity:.42;cursor:default}',
  '.daw-feed{box-sizing:border-box;position:absolute;right:24px;top:70px;z-index:15;display:grid;place-items:center;width:40px;height:40px;padding:0;border:1px solid var(--dsw-alias-border-l2,rgba(91,111,163,.17));border-radius:50%;background:var(--dsw-alias-interactive-bg-hover,rgba(102,126,205,.08));color:var(--dsw-alias-label-primary,#1b2234);box-shadow:0 1px 2px rgba(29,45,92,.04);font:inherit;cursor:pointer;user-select:none;-webkit-user-select:none;transition:background .16s ease,border-color .16s ease,box-shadow .16s ease,transform .12s ease,opacity .16s ease}',
  '.daw-feed:hover:not(:disabled){background:rgba(102,126,205,.15);border-color:rgba(92,113,180,.25);box-shadow:0 1px 3px rgba(29,45,92,.08)}',
  '.daw-feed:active:not(:disabled){transform:scale(.96)}',
  '.daw-feed:focus-visible{outline:2px solid var(--daw-accent-strong,#526fc9);outline-offset:2px}',
  '.daw-feed:disabled{cursor:default;opacity:.46}',
  '.daw-feed-glyph{display:block;width:23px;height:23px;overflow:visible;transition:transform .18s ease}',
  '.daw-feed:hover:not(:disabled) .daw-feed-glyph{transform:translateX(1px)}',
  '.daw-feed-meter{position:absolute;left:50%;bottom:5px;width:16px;height:2px;transform:translateX(-50%);border-radius:99px;background:rgba(112,133,188,.18);overflow:hidden;pointer-events:none}',
  '.daw-feed-meter-fill{display:block;width:var(--daw-progress,0%);height:100%;border-radius:inherit;background:var(--dsw-alias-brand-primary-new-colorprimary-new-color,var(--daw-accent,#6f86dc));transition:width .32s ease}',
  '.daw-feed-badge{box-sizing:border-box;position:absolute;top:-6px;right:-6px;display:grid;place-items:center;min-width:20px;height:20px;padding:0 5px;border:2px solid var(--dsw-alias-settings-card-fill,#fff);border-radius:999px;color:var(--dsw-alias-brand-primary-new-colorprimary-new-color,#4057a6);background:rgba(111,134,220,.14);box-shadow:0 0 0 1px rgba(86,108,174,.1),0 1px 2px rgba(34,54,115,.06);font-size:11px;line-height:16px;font-weight:600;letter-spacing:0;font-variant-numeric:tabular-nums;white-space:nowrap}',
  '.daw-sr{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect(0,0,0,0)!important;white-space:nowrap!important;border:0!important}',
  '@media (max-width:1050px){.daw-feed{right:16px}}',
  '@media (prefers-reduced-motion:reduce){.daw-slider::-webkit-slider-thumb,.daw-feed,.daw-feed-glyph,.daw-feed-meter-fill{transition:none}}',
].join('\n');

function ensureWhaleStyle() {
  if (typeof document === 'undefined') return;
  let style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = WHALE_CSS;
}

function WhaleMark() {
  return React.createElement(
    'div',
    { className: 'daw-mark', 'aria-hidden': 'true' },
    React.createElement(
      'svg',
      { width: 30, height: 30, viewBox: '0 0 32 32', fill: 'none', focusable: 'false' },
      React.createElement('path', {
        d: 'M4 21.3c4-.5 6.8-2.4 9.5-5.1 3.2-3.1 7.3-4 10.8-2.3 2.5 1.2 4 3.4 4.5 6.1-2.1-.8-4-.5-5.8.6-3.8 2.3-9.1 2.3-13.1.2-1.8-1-3.8-.8-5.9.5Z',
        fill: 'currentColor', fillOpacity: '.96',
      }),
      React.createElement('path', {
        d: 'M22.9 11.6c.5-2.5-.4-4.7-2.4-6.7 2.7.1 4.7 1.5 5.9 3.8 1.2-1.1 1.9-2.6 2.1-4.5 1.9 2.3 2 4.9.5 7.5-2.1 3.5-4.9 5.2-8.6 5.8 1.5-1.9 2.3-3.8 2.5-5.9Z',
        fill: 'currentColor', fillOpacity: '.82',
      }),
      React.createElement('circle', { cx: 11.8, cy: 18.3, r: 1.05, fill: '#4c68c4' }),
      React.createElement('path', {
        d: 'M8.3 25.4c3.2 1.1 6.4 1.1 9.6.1M13.6 28.1c2.2.6 4.3.5 6.4-.2',
        stroke: 'currentColor', strokeOpacity: '.72', strokeWidth: 1.4, strokeLinecap: 'round',
      })
    )
  );
}

function WhaleNavIcon(props) {
  const size = props && props.size || 16;
  return React.createElement(
    'svg',
    { width: size, height: size, viewBox: '0 0 32 32', fill: 'none', 'aria-hidden': 'true', focusable: 'false' },
    React.createElement('path', {
      d: 'M4 21.3c4-.5 6.8-2.4 9.5-5.1 3.2-3.1 7.3-4 10.8-2.3 2.5 1.2 4 3.4 4.5 6.1-2.1-.8-4-.5-5.8.6-3.8 2.3-9.1 2.3-13.1.2-1.8-1-3.8-.8-5.9.5Z',
      fill: 'currentColor',
    }),
    React.createElement('path', {
      d: 'M22.9 11.6c.5-2.5-.4-4.7-2.4-6.7 2.7.1 4.7 1.5 5.9 3.8 1.2-1.1 1.9-2.6 2.1-4.5 1.9 2.3 2 4.9.5 7.5-2.1 3.5-4.9 5.2-8.6 5.8 1.5-1.9 2.3-3.8 2.5-5.9Z',
      fill: 'currentColor', fillOpacity: '.72',
    })
  );
}

function isDefaultPreferences(current) {
  return Math.abs(current.whaleScale - DEFAULTS.whaleScale) < 0.0001;
}

function WhaleSettingsSection() {
  const [current, setCurrent] = React.useState(preferences);
  React.useEffect(function watchWhalePreferences() {
    return watchPreferences(function (next) { setCurrent(next); });
  }, []);

  const scalePercent = Math.round(current.whaleScale * 100);
  const scaleSpec = LIMITS.whaleScale;
  const scaleFill = ((current.whaleScale - scaleSpec.min) / (scaleSpec.max - scaleSpec.min)) * 100;

  return React.createElement(
    'section',
    { className: 'daw-settings', 'aria-labelledby': 'daw-settings-title' },
    React.createElement(
      'header',
      { className: 'daw-head' },
      React.createElement(WhaleMark),
      React.createElement(
        'div',
        null,
        React.createElement('h2', { className: 'daw-title', id: 'daw-settings-title' }, '鲸鱼动画'),
        React.createElement('p', { className: 'daw-lead' }, '不再定时自动跃出，只在空白新对话里点击「喂食」时出现。每次立即抛出小、中、大三种体型的小鱼，鱼越大，跃出的鲸鱼越大，跃得也越来越随机。')
      )
    ),
    React.createElement(
      'div',
      { className: 'daw-card' },
      React.createElement(
        'div',
        { className: 'daw-field' },
        React.createElement(
          'div',
          { className: 'daw-field-head' },
          React.createElement('label', { className: 'daw-label', htmlFor: 'daw-whale-size' }, '基础鲸鱼大小'),
          React.createElement('output', { className: 'daw-value', htmlFor: 'daw-whale-size' }, scalePercent + '%')
        ),
        React.createElement('p', { className: 'daw-help' }, '默认 60%。这是中鱼对应的基础比例：随机到更大的鱼时，鲸身、胸鳍、尾叶与跃出幅度会整体再放大；跃出高度每次独立随机。'),
        React.createElement('input', {
          id: 'daw-whale-size', className: 'daw-slider', type: 'range',
          min: scaleSpec.min, max: scaleSpec.max, step: scaleSpec.step,
          value: current.whaleScale, style: { '--daw-fill': scaleFill + '%' },
          'aria-valuetext': scalePercent + '%',
          onChange: function (event) { setPreferences({ whaleScale: Number(event.target.value) }); },
        }),
        React.createElement(
          'div',
          { className: 'daw-ticks', 'aria-hidden': 'true' },
          React.createElement('span', null, Math.round(scaleSpec.min * 100) + '% · 小巧'),
          React.createElement('span', null, Math.round(DEFAULTS.whaleScale * 100) + '% · 默认'),
          React.createElement('span', null, Math.round(scaleSpec.max * 100) + '% · 磅礴')
        )
      )
    ),
    React.createElement(
      'div',
      { className: 'daw-foot' },
      React.createElement(
        'span',
        { className: 'daw-note' },
        React.createElement('i', { className: 'daw-dot', 'aria-hidden': 'true' }),
        '更改会自动保存，并立即生效'
      ),
      React.createElement('button', {
        type: 'button', className: 'daw-reset', disabled: isDefaultPreferences(current),
        onClick: function () { resetPreferences(); },
      }, '恢复默认（' + Math.round(DEFAULTS.whaleScale * 100) + '%）')
    )
  );
}

// ---------------------------------------------------------------------------
// Account fish-food ledger bridge. The host is the single source of truth;
// this side only mirrors the balance and asks it to spend one pellet.
// ---------------------------------------------------------------------------
const FOOD_POLL_MS = 1800;
let foodStockSnapshot = {
  ok: false, ready: false, balance: null, awarded: 0, spent: 0,
  lifetimeTokens: 0, tokensPerFish: 1000000, progressTokens: 0, progress: 0,
};
const foodStockListeners = new Set();
let foodStockInFlight = null;

function publishFoodStock(data) {
  if (!data || data.ok !== true) return;
  foodStockSnapshot = Object.assign({}, foodStockSnapshot, data);
  foodStockListeners.forEach(function (listener) {
    try { listener(foodStockSnapshot); } catch (_) { /* one view must not block another */ }
  });
}

function subscribeFoodStock(listener) {
  foodStockListeners.add(listener);
  return function () { foodStockListeners.delete(listener); };
}

function refreshFoodStock() {
  if (foodStockInFlight) return foodStockInFlight;
  if (typeof fetch !== 'function') return Promise.reject(new Error('fetch unavailable'));
  const request = fetch('/dsh-anime-whale/state', {
    method: 'GET', credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' },
  }).then(function (response) {
    if (!response.ok) throw new Error('food ledger HTTP ' + response.status);
    return response.json();
  }).then(function (data) {
    if (!data || data.ok !== true) throw new Error('food ledger unavailable');
    publishFoodStock(data);
    return data;
  });
  foodStockInFlight = request;
  request.then(function () { if (foodStockInFlight === request) foodStockInFlight = null; },
    function () { if (foodStockInFlight === request) foodStockInFlight = null; });
  return request;
}

function makeFeedSeed() {
  try {
    if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
      const value = new Uint32Array(1);
      globalThis.crypto.getRandomValues(value);
      if (value[0] !== 0) return value[0] >>> 0;
    }
  } catch (_) { /* fall through to Math.random in restricted webviews */ }
  return ((Date.now() ^ Math.floor(Math.random() * 0x100000000)) >>> 0) || 1;
}

function requestFishFood(seed) {
  if (typeof fetch !== 'function') return Promise.reject(new Error('fetch unavailable'));
  return fetch('/dsh-anime-whale/feed', {
    method: 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ seed }),
  }).then(function (response) {
    return response.json().catch(function () { return null; }).then(function (data) {
      if (data && data.ok === true) publishFoodStock(data);
      return { ok: response.ok && !!data && data.ok === true, status: response.status, data: data };
    });
  });
}

// `conversation.hero.frame` is a HOC that wraps the scroll body in every
// phase. Its `hero` prop is the host's authoritative "blank conversation"
// signal: true for a new/home conversation with no messages, false as soon as
// real conversation content exists. Only the former gets the animation.
function WhaleFrame(props) {
  const canvasRef = React.useRef(null);
  const engineRef = React.useRef(null);
  const feedButtonRef = React.useRef(null);
  const blank = Boolean(props && props.hero === true);
  const [foodStock, setFoodStock] = React.useState(foodStockSnapshot);
  // Every click is launched optimistically and synchronously inside the engine.
  // pendingRef is authoritative between renders so a fast second click can never
  // see a stale count; pendingFeeds mirrors it into the badge.
  const pendingRef = React.useRef(0);
  const [pendingFeeds, setPendingFeeds] = React.useState(0);
  const [feedingNote, setFeedingNote] = React.useState('');

  React.useEffect(function watchFoodStock() {
    let alive = true;
    const onStock = function (next) { if (alive) setFoodStock(next); };
    const unsubscribe = subscribeFoodStock(onStock);
    let timer = 0;
    const loadStock = function () { refreshFoodStock().catch(function () { /* host may be restarting */ }); };
    const onVisibility = function () { if (!document.hidden) loadStock(); };
    if (blank) {
      setFoodStock(foodStockSnapshot);
      loadStock();
      timer = setInterval(loadStock, FOOD_POLL_MS);
      window.addEventListener('focus', loadStock);
      document.addEventListener('visibilitychange', onVisibility);
    }
    return function () {
      alive = false; unsubscribe();
      if (timer) clearInterval(timer);
      if (blank) {
        window.removeEventListener('focus', loadStock);
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [blank]);

  React.useEffect(function mountWhale() {
    const canvas = canvasRef.current;
    if (!canvas || !whaleApi || !blank) return undefined;
    let engine;
    try {
      canvas.removeAttribute('data-anime-whale-error');
      engine = whaleApi.create(canvas, {
        respectReducedMotion: true,
        whaleScale: preferences.whaleScale,
        onState: function (state) {
          canvas.setAttribute('data-anime-whale-state', state);
        },
      });
      engines.add(engine);
      engineRef.current = engine;
      // Useful for diagnostics from the web inspector; not used by the host.
      canvas.__animeWhale = engine;
    } catch (error) {
      // A decorative layer must never be able to take down the chat UI.
      canvas.setAttribute('data-anime-whale-error', String(error && error.message || error));
      console.warn('[anime-whale] failed to start', error);
      return undefined;
    }
    return function unmountWhale() {
      engines.delete(engine);
      if (engineRef.current === engine) engineRef.current = null;
      try { engine.dispose(); } catch (error) { console.warn('[anime-whale] dispose failed', error); }
      try { delete canvas.__animeWhale; } catch (_) { /* ignore */ }
      canvas.removeAttribute('data-anime-whale-state');
    };
  }, [blank]);

  const foodCount = foodStock.ready && Number.isFinite(Number(foodStock.balance)) ? Math.max(0, Number(foodStock.balance)) : null;
  const progressPercent = Math.round(Math.max(0, Math.min(1, Number(foodStock.progress) || 0)) * 100);
  const availableCount = foodCount === null ? null : Math.max(0, foodCount - pendingFeeds);
  const canFeed = blank && availableCount !== null && availableCount > 0;
  const badgeText = availableCount === null ? '…' : availableCount.toLocaleString('zh-CN');
  const feedTitle = availableCount === null
    ? '正在读取鱼食库存…'
    : (availableCount > 0 ? '点击立即抛出一条随机大小的小鱼；可以不限次数连续点击' : '鱼食还不够，继续聊天攒小鱼吧')
      + ' · 本周期账号 Token 进度 ' + progressPercent + '%';

  function handleFeed() {
    // Guard with the ref (not React's maybe-stale state): this line and the
    // engine.feed call below run in the click event, before any network I/O.
    if (!blank || foodCount === null || pendingRef.current >= foodCount) return;
    const engine = engineRef.current, button = feedButtonRef.current, canvas = canvasRef.current;
    if (!engine || typeof engine.feed !== 'function' || !button || !canvas) return;
    const seed = makeFeedSeed();
    const b = button.getBoundingClientRect(), c = canvas.getBoundingClientRect();
    const launched = engine.feed({
      id: 'pending-' + seed,
      seed,
      origin: { x: b.left + b.width / 2 - c.left, y: b.top + b.height / 2 - c.top },
    });
    if (!launched || launched.accepted !== true) {
      setFeedingNote('鲸鱼暂时没有跃出，请再点一次');
      return;
    }
    pendingRef.current += 1;
    setPendingFeeds(pendingRef.current);
    const tierNames = { small: '小鱼', medium: '中鱼', large: '大鱼' };
    setFeedingNote('已抛出' + (tierNames[launched.fishTier] || '小鱼') + '，鲸鱼正朝它跃去');
    // The ledger write is acknowledged asynchronously, one independent fish per
    // click. There is no busy flag and no queue: click again at any time.
    requestFishFood(seed).then(function (result) {
      if (!result.ok) {
        setFeedingNote(result.status === 409 ? '鱼食不够了，再聊几轮攒一些吧' : '这次记账没有成功，请稍后再试');
        if (result.status === 409) refreshFoodStock().catch(function () {});
      }
    }).catch(function () {
      setFeedingNote('喂食服务暂时没有回应，请稍后再试');
    }).finally(function () {
      pendingRef.current = Math.max(0, pendingRef.current - 1);
      setPendingFeeds(pendingRef.current);
    });
  }

  const feedControl = blank ? React.createElement(
    'button',
    {
      ref: feedButtonRef, type: 'button', className: 'daw-feed',
      onClick: handleFeed, disabled: !canFeed, title: feedTitle,
      style: { '--daw-progress': progressPercent + '%' },
      'data-fish-count': availableCount === null ? '' : String(availableCount),
      'data-fish-pending': String(pendingFeeds),
      'aria-label': availableCount === null ? '喂食，鱼食数量正在加载'
        : '喂食，可用鱼食 ' + availableCount + ' 条，本周期账号 Token 进度 ' + progressPercent + '%',
    },
    React.createElement(
      'svg',
      {
        className: 'daw-feed-glyph', width: 23, height: 23, viewBox: '0 0 24 24',
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.65, strokeLinecap: 'round',
        strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
      },
      React.createElement('path', {
        d: 'M3 12c1.6-1.9 3.4-3.1 5.2-3.7-1 2.4-1 4.9 0 7.4C6.4 15.1 4.6 13.9 3 12Z',
        fill: 'currentColor', strokeWidth: 1.45,
      }),
      React.createElement('path', {
        d: 'M7.6 12c1.4-2.6 4.1-4.1 7.6-4.1 3.1 0 5.3 1.4 6.7 4.1-1.4 2.7-3.6 4.1-6.7 4.1-3.5 0-6.2-1.5-7.6-4.1Z',
        fill: 'currentColor', fillOpacity: '.08',
      }),
      React.createElement('circle', { cx: 17.15, cy: 10.9, r: 0.72, fill: 'currentColor', stroke: 'none' })
    ),
    React.createElement(
      'span',
      { className: 'daw-feed-meter', 'aria-hidden': 'true' },
      React.createElement('span', { className: 'daw-feed-meter-fill' })
    ),
    React.createElement('span', { className: 'daw-feed-badge', 'aria-hidden': 'true' }, badgeText),
    React.createElement('span', { className: 'daw-sr', role: 'status', 'aria-live': 'polite' }, feedingNote)
  ) : null;

  return React.createElement(
    'div',
    { 'data-anime-whale-layer': '', style: { display: 'contents' } },
    props && props.children,
    React.createElement('canvas', {
      ref: canvasRef,
      'data-anime-whale-canvas': '',
      'data-anime-whale-active': blank ? 'true' : 'false',
      'aria-hidden': 'true',
      style: {
        position: 'absolute',
        inset: '0',
        width: '100%',
        height: '100%',
        display: blank ? 'block' : 'none',
        pointerEvents: 'none',
        // Above the composer's translucent fade so the surface ripples remain visible;
        // the whale itself is clipped at the waterline and never covers the input.
        zIndex: 10,
      },
    }),
    feedControl
  );
}

return {
  inject: ['slots'],
  apply(ctx) {
    ensureWhaleStyle();
    ctx.slots.inject('conversation.hero.frame', function registerWhale() {
      return ctx.slots.register(
        { name: 'conversation.hero.frame', id: 'anime-whale-leap' },
        WhaleFrame
      );
    });
    ctx.slots.inject('settings.section', function registerWhaleSettings() {
      return ctx.slots.register(
        { name: 'settings.section', id: 'anime-whale', order: 40, label: '鲸鱼动画' },
        WhaleSettingsSection
      );
    });
    ctx.slots.inject('settings.section.icon', function registerWhaleSettingsIcon() {
      return ctx.slots.register(
        { name: 'settings.section.icon', id: 'anime-whale' },
        WhaleNavIcon
      );
    });
  },
};
