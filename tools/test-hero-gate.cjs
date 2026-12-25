// Dependency-free behavioural check for the compiled client.js.
// Simulates the host calling the conversation.hero.frame occupant while a
// conversation moves between blank (hero=true) and populated (hero=false).
const assert = require('node:assert/strict');
const path = require('node:path');

global.window = global;
let moduleDefinition;
global.__ModuleLoader__ = { load(definition) { moduleDefinition = definition; } };
require(path.resolve(__dirname, '..', 'client.js'));

// A very small hooks runtime: enough to render one function component, commit
// its refs/effects, and re-render it with changed props.
const hooks = [];
let cursor = 0;
let pendingEffects = [];
const React = {
  useRef(initial) {
    if (cursor >= hooks.length) hooks.push({ ref: { current: initial }, deps: null, cleanup: null });
    return hooks[cursor++].ref;
  },
  useState(initial) {
    if (cursor >= hooks.length) {
      const hook = { value: typeof initial === 'function' ? initial() : initial };
      hook.set = (next) => { hook.value = typeof next === 'function' ? next(hook.value) : next; };
      hooks.push(hook);
    }
    return [hooks[cursor].value, hooks[cursor++].set];
  },
  useEffect(effect, deps) {
    if (cursor >= hooks.length) hooks.push({ ref: { current: null }, deps: null, cleanup: null });
    const hook = hooks[cursor++];
    const changed = !hook.deps || !deps || deps.some((value, i) => !Object.is(value, hook.deps[i]));
    if (changed) {
      pendingEffects.push(() => {
        if (typeof hook.cleanup === 'function') hook.cleanup();
        hook.deps = deps;
        hook.cleanup = effect() || null;
      });
    }
  },
  createElement(type, props, ...children) {
    return { type, props: props || {}, children };
  },
};

const plugin = moduleDefinition.factory((id) => {
  assert.equal(id, 'react');
  return React;
});

function walk(node, visit) {
  if (!node || typeof node !== 'object') return;
  visit(node);
  for (const child of node.children || []) walk(child, visit);
}

function fakeCanvas() {
  const attrs = new Map();
  return {
    attrs,
    setAttribute(k, v) { attrs.set(k, String(v)); },
    removeAttribute(k) { attrs.delete(k); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
  };
}

const engine = {
  created: 0,
  disposed: 0,
  stateCallback: null,
  create() {
    this.created++;
    return {
      dispose: () => { this.disposed++; },
      seek() {},
    };
  },
};
global.AnimeWhale.create = engine.create.bind(engine);
global.fetch = async (url) => ({ ok: true, json: async () => ({ ok: true, ready: true, balance: 3, spent: 1, awarded: 4, progress: 0.25 }) });

// Capture the occupant registered into conversation.hero.frame.
let registered;
const settingsSlots = {};
plugin.apply({
  slots: {
    inject(name, callback) { callback(); },
    register(info, component) {
      if (info.name === 'conversation.hero.frame') registered = { info, component };
      else settingsSlots[info.name] = { info, component };
    },
  },
});
assert.equal(registered.info.id, 'anime-whale-leap');
assert.equal(registered.info.name, 'conversation.hero.frame');
assert.equal(settingsSlots['settings.section'].info.id, 'anime-whale');
assert.equal(settingsSlots['settings.section.icon'].info.id, 'anime-whale');

// Browser-only ambient APIs used by the stock poller. Timers are captured so
// the behavioural check exits synchronously.
global.addEventListener = () => {};
global.removeEventListener = () => {};
global.document = {
  hidden: false, addEventListener() {}, removeEventListener() {},
  getElementById() { return null; }, createElement() { return {}; }, head: { appendChild() {} },
};
const intervals = new Map();
let nextInterval = 1;
global.setInterval = () => nextInterval++;
global.clearInterval = () => {};

function render(hero) {
  cursor = 0;
  pendingEffects = [];
  const tree = registered.component({ hero, children: { type: 'scroll-body' } });
  const canvas = fakeCanvas();
  let canvasVNode;
  walk(tree, (node) => {
    if (node.type === 'canvas') {
      canvasVNode = node;
      for (const [key, value] of Object.entries(node.props)) {
        if (key.startsWith('data-')) canvas.setAttribute(key, value);
      }
      if (node.props.ref) node.props.ref.current = canvas;
    }
  });
  assert.ok(canvasVNode, 'scroll body always keeps its canvas ref node');
  assert.deepEqual(tree.children[0], { type: 'scroll-body' }, 'host content is preserved');
  for (const commit of pendingEffects) commit();
  return { canvas, canvasVNode };
}

// 1. Opening a blank new conversation: one animation starts.
let view = render(true);
assert.equal(engine.created, 1, 'hero=true starts the whale');
assert.equal(engine.disposed, 0);
assert.equal(view.canvas.getAttribute('data-anime-whale-active'), 'true');
assert.equal(view.canvasVNode.props.style.display, 'block');
assert.equal(typeof view.canvas.__animeWhale, 'object');
engine.stateCallback = null;

// 2. Sending the first message flips hero to false: engine is disposed and the
// canvas becomes invisible immediately, without waiting for the next cycle.
view = render(false);
assert.equal(engine.disposed, 1, 'leaving hero disposes the engine');
assert.equal(engine.created, 1, 'populated conversation never creates an engine');
assert.equal(view.canvas.getAttribute('data-anime-whale-active'), 'false');
assert.equal(view.canvasVNode.props.style.display, 'none');
assert.equal(view.canvas.getAttribute('data-anime-whale-state'), null);
assert.equal(view.canvas.__animeWhale, undefined);

// 3. Re-rendering the same populated conversation does not start anything.
view = render(false);
assert.equal(engine.created, 1);
assert.equal(engine.disposed, 1);

// 4. Going to an old populated conversation (remount, hero=false) stays off.
hooks.length = 0;
view = render(false);
assert.equal(engine.created, 1);
assert.equal(engine.disposed, 1);
assert.equal(view.canvasVNode.props.style.display, 'none');

// 5. Opening another blank conversation starts a fresh leap.
view = render(true);
assert.equal(engine.created, 2, 'another blank conversation gets a fresh engine');
assert.equal(engine.disposed, 1);
assert.equal(view.canvasVNode.props.style.display, 'block');

// 6. Returning to any populated conversation stops it again.
view = render(false);
assert.equal(engine.disposed, 2);
assert.equal(engine.created, 2);
assert.equal(view.canvasVNode.props.style.display, 'none');

console.log('PASS hero-only gate: blank starts (2 mounts), populated never starts and disposes both engines.');
