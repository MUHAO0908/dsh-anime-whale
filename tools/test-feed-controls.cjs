// Behavioural check for the feed button: zero-wait synchronous launch, no busy
// lock, unlimited concurrent clicks (bounded only by the account's fish stock),
// optimistic badge accounting and ledger acknowledgement.
const assert = require('node:assert/strict');
const path = require('node:path');
global.window = global;
global.crypto = require('node:crypto').webcrypto;
let moduleDefinition;
global.__ModuleLoader__ = { load(definition) { moduleDefinition = definition; } };
require(path.resolve(__dirname, '..', 'client.js'));

const hooks = [];
let cursor = 0, pendingEffects = [];
const React = {
  useRef(initial) {
    if (cursor >= hooks.length) hooks.push({ ref: { current: initial }, deps: null, cleanup: null });
    return hooks[cursor++].ref;
  },
  useState(initial) {
    if (cursor >= hooks.length) hooks.push({ value: typeof initial === 'function' ? initial() : initial });
    const hook = hooks[cursor++];
    if (!hook.set) hook.set = next => { hook.value = typeof next === 'function' ? next(hook.value) : next; };
    return [hook.value, hook.set];
  },
  useEffect(effect, deps) {
    if (cursor >= hooks.length) hooks.push({ ref: { current: null }, deps: null, cleanup: null });
    const hook = hooks[cursor++];
    const changed = !hook.deps || !deps || deps.some((value, i) => !Object.is(value, hook.deps[i]));
    if (changed) pendingEffects.push(() => {
      if (typeof hook.cleanup === 'function') hook.cleanup();
      hook.deps = deps;
      hook.cleanup = effect() || null;
    });
  },
  createElement(type, props, ...children) { return { type, props: props || {}, children }; },
};
const plugin = moduleDefinition.factory(id => { assert.equal(id, 'react'); return React; });
function walk(node, visit) {
  if (!node || typeof node !== 'object') return;
  visit(node);
  for (const child of node.children || []) walk(child, visit);
}
function text(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (!node || typeof node !== 'object') return '';
  return (node.children || []).map(text).join('');
}
function visibleText(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (!node || typeof node !== 'object') return '';
  if (String(node.props && node.props.className || '').split(/\s+/).includes('daw-sr')) return '';
  return (node.children || []).map(visibleText).join('');
}
function rect(left, top, width, height) { return { left, top, width, height, right: left + width, bottom: top + height }; }
function fakeCanvas() {
  const attrs = new Map();
  return { attrs, setAttribute(k, v) { attrs.set(k, String(v)); }, removeAttribute(k) { attrs.delete(k); }, getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; }, getBoundingClientRect() { return rect(286, 98, 1011, 647); } };
}
const calls = [];
let nextTier = 0;
const tiers = ['small', 'medium', 'large'];
const engine = {
  created: 0, disposed: 0, stateCallback: null,
  create() {
    this.created++;
    return {
      dispose: () => { this.disposed++; }, seek() {},
      configure() {}, getConfig() { return { whaleScale: 0.6, mode: 'feed-only', maxConcurrent: null }; },
      feed(item) {
        calls.push(item);
        const tier = tiers[nextTier++ % 3];
        return { accepted: true, active: calls.length, running: true, seed: item.seed, fishTier: tier, fishScale: 1, whaleFactor: 1, heightFactor: 1 };
      },
    };
  },
};
global.AnimeWhale.create = engine.create.bind(engine);

let serverBalance = 5, serverSpent = 0;
const posts = [];
let stateGets = 0;
global.fetch = function (url, opts) {
  if (url === '/dsh-anime-whale/state') {
    stateGets++;
    return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, ready: true, balance: serverBalance, spent: serverSpent, awarded: serverBalance + serverSpent, progress: 0.43 }) });
  }
  assert.equal(url, '/dsh-anime-whale/feed');
  assert.equal(opts.method, 'POST');
  const seed = JSON.parse(opts.body).seed;
  const post = { seed };
  post.promise = new Promise(resolve => {
    post.resolve = () => {
      serverBalance--; serverSpent++;
      resolve({ ok: true, status: 200, json: async () => ({ ok: true, fish: { id: 'fish-' + seed, seed }, balance: serverBalance, spent: serverSpent, awarded: serverBalance + serverSpent, progress: 0.43 }) });
    };
  });
  posts.push(post);
  return post.promise;
};

let registered;
const settingsSlots = {};
plugin.apply({ slots: { inject(name, callback) { callback(); }, register(info, component) {
  if (info.name === 'conversation.hero.frame') registered = { info, component }; else settingsSlots[info.name] = { info, component };
} } });
global.addEventListener = () => {}; global.removeEventListener = () => {};
global.document = { hidden: false, addEventListener() {}, removeEventListener() {}, getElementById() { return null; }, createElement() { return {}; }, head: { appendChild() {} } };
global.setInterval = () => 1; global.clearInterval = () => {};
const flush = () => new Promise(resolve => setImmediate(resolve));

function render(hero) {
  cursor = 0; pendingEffects = [];
  const tree = registered.component({ hero, children: { type: 'scroll-body' } });
  const canvas = fakeCanvas(); const buttonEl = { getBoundingClientRect() { return rect(1162, 150, 40, 40); } };
  let canvasVNode, buttonVNode;
  walk(tree, node => {
    if (node.type === 'canvas') {
      canvasVNode = node;
      for (const [key, value] of Object.entries(node.props)) if (key.startsWith('data-')) canvas.setAttribute(key, value);
      if (node.props.ref) node.props.ref.current = canvas;
    }
    if (node.type === 'button' && node.props.className === 'daw-feed') {
      buttonVNode = node;
      buttonVNode.props.ref.current = buttonEl;
    }
  });
  for (const commit of pendingEffects) commit();
  return { tree, canvas, canvasVNode, buttonVNode };
}

(async function main() {
  // First mount: only GET state happens automatically; no fish is thrown.
  let view = render(true);
  await flush(); await flush();
  view = render(true);
  assert.equal(stateGets, 1, 'stock is fetched on mount');
  assert.equal(posts.length, 0, 'mount never throws fish');
  assert.equal(calls.length, 0, 'mount never launches a whale');
  assert.ok(view.buttonVNode, 'blank conversation has a feed button');
  assert.equal(view.buttonVNode.props.disabled, false);
  assert.equal(view.buttonVNode.props['data-fish-count'], '5');
  assert.equal(view.buttonVNode.props['data-busy'], undefined, 'there is no busy lock');
  assert.equal(visibleText(view.buttonVNode).trim(), '5', 'the only visible text in the control is its stock badge');
  assert.equal(text(view.buttonVNode).includes('喂食'), false, 'no text label is rendered inside the control');
  assert.equal(text(view.buttonVNode).includes('下一条'), false, 'no progress caption is rendered inside the control');
  assert.equal(view.buttonVNode.props.style['--daw-progress'], '43%', 'progress is carried by the small visual meter');
  assert.match(view.buttonVNode.props['aria-label'], /喂食，可用鱼食 5 条.*43%/);
  assert.match(view.buttonVNode.props.title, /点击立即抛出.*43%/);
  let glyph = null;
  walk(view.buttonVNode, node => { if (node.props && node.props.className === 'daw-feed-glyph') glyph = node; });
  assert.ok(glyph && glyph.type === 'svg' && glyph.children.length >= 3, 'the button is an authored vector fish icon');

  // Click once, do NOT flush network or re-render: the whale must already be launched.
  const onClick = view.buttonVNode.props.onClick;
  onClick();
  assert.equal(calls.length, 1, 'whale launch is synchronous with the click');
  assert.equal(posts.length, 1, 'ledger request starts immediately, no debounce/timeout');
  assert.equal(posts[0].seed, calls[0].seed, 'animation and ledger acknowledge the same random seed');
  assert.ok(calls[0].origin.x > 700 && calls[0].origin.x < 1011 && calls[0].origin.y > 0 && calls[0].origin.y <= 90, 'origin is the button position in canvas pixels');
  assert.ok(calls[0].seed > 0);
  assert.equal(engine.created, 1, 'each click reuses the single animation canvas');
  // Four more clicks in the same task, with the earlier fetches unresolved and
  // without any React re-render in between: all must launch immediately.
  onClick(); onClick(); onClick(); onClick();
  assert.equal(calls.length, 5, 'unlimited concurrent clicks are never queued or blocked');
  assert.equal(posts.length, 5, 'one independent ledger POST per click');
  assert.equal(new Set(posts.map(p => p.seed)).size, 5, 'each click gets an independent random seed');

  // Optimistic UI after re-render while every request is still pending.
  view = render(true);
  assert.equal(view.buttonVNode.props['data-fish-count'], '0', 'badge reflects pending throws immediately');
  assert.equal(view.buttonVNode.props['data-fish-pending'], '5');
  assert.equal(view.buttonVNode.props.disabled, true, 'guard is armed as soon as the local stock reaches zero');
  assert.equal(visibleText(view.buttonVNode).trim(), '0');
  assert.equal(visibleText(view.buttonVNode).includes('已抛出'), false, 'pending feedback is announced to assistive tech only');
  assert.match(text(view.tree), /已抛出(小鱼|中鱼|大鱼)/, 'note names the randomly assigned fish tier');
  onClick(); // extra click beyond stock must be ignored, even though server replies are pending
  assert.equal(calls.length, 5, 'no overdraw while ledger writes are pending');
  assert.equal(posts.length, 5);

  // Acknowledge out of order. Every request was already sent; ledger replies may arrive in any order.
  for (const index of [2, 0, 4, 1, 3]) { posts[index].resolve(); await flush(); }
  await flush(); await flush();
  view = render(true);
  assert.equal(serverSpent, 5);
  assert.equal(serverBalance, 0);
  assert.equal(view.buttonVNode.props['data-fish-count'], '0');
  assert.equal(view.buttonVNode.props['data-fish-pending'], '0');
  assert.equal(view.buttonVNode.props.disabled, true, 'empty stock disables feeding after acknowledgements');
  assert.equal(visibleText(view.buttonVNode).trim(), '0');
  assert.match(view.buttonVNode.props['aria-label'], /可用鱼食 0 条.*43%/);

  // Populated conversations don't render any control, even with stock.
  hooks.length = 0; serverBalance = 2;
  view = render(false);
  assert.equal(view.buttonVNode, undefined);
  assert.equal(view.canvasVNode.props.style.display, 'none');
  console.log('PASS feed controls: click launches synchronously before network; 5 clicks while requests unresolved => 5 independent feeds/posts, optimistic badge 5→0, no overdraw, out-of-order acknowledgements all reconciled, no control in populated chats.');
})().catch(error => { console.error(error); process.exitCode = 1; });
