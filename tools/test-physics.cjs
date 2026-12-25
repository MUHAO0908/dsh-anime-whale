// Numerical checks for feed-only whale behaviour.
// - only explicit feed() plans exist; there is no interval setting or auto path;
// - each click gets a random fish tier: bigger fish -> proportionally bigger whale;
// - jump height is independently randomised for a given fish tier;
// - after the catch the head follows constant-acceleration free fall;
// - the fish and the whale's mouth meet at the same space-time point.
const assert = require('node:assert/strict');
const path = require('node:path');
require(path.resolve(__dirname, '..', 'src', 'art.js'));
const A = globalThis.AnimeWhale;
const { FALL_ACCEL, makeFeedPlan, pathPoint, waveEnergyAt, waveHeightAt, feedMouthOpen } = A.physics;
const h = 1e-4;
const close = (a, b, eps = 1e-7) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

assert.deepEqual(A.DEFAULT_SETTINGS, { whaleScale: 0.6 }, 'base whale is 60% of the original design');
assert.equal(A.LIMITS.whaleScale.fallback, 0.6);
assert.equal(A.LIMITS.intervalSeconds, undefined, 'interval setting is gone');
assert.deepEqual(A.FISH_VARIANTS.map(v => [v.key, v.fishScale, v.whaleFactor]), [
  ['small', 0.76, 0.85], ['medium', 1.0, 1.0], ['large', 1.36, 1.32],
]);
assert.ok(A.FISH_VARIANTS[0].fishScale < A.FISH_VARIANTS[1].fishScale && A.FISH_VARIANTS[1].fishScale < A.FISH_VARIANTS[2].fishScale);
assert.ok(A.FISH_VARIANTS[0].whaleFactor < A.FISH_VARIANTS[1].whaleFactor && A.FISH_VARIANTS[1].whaleFactor < A.FISH_VARIANTS[2].whaleFactor);

// --- Feeding: fish follows gravity and arrives exactly at the moving mouth ---
function checkPlan(m, seed, whaleScale, origin) {
  const feed = makeFeedPlan(m, { seed, origin }, whaleScale);
  const P = feed.plan, fm = feed.fm;
  const variant = A.FISH_VARIANTS[feed.fishTierIndex];
  assert.equal(feed.fishTier, variant.key);
  assert.equal(feed.fishScale, variant.fishScale);
  assert.equal(feed.whaleFactor, variant.whaleFactor);
  assert.equal(P.whaleSize, whaleScale * variant.whaleFactor);
  close(fm.bs, m.s * whaleScale * variant.whaleFactor, 1e-12);
  close(P.whaleSize * 100, whaleScale * variant.whaleFactor * 100, 1e-9);
  assert.ok(P.heightFactor >= 0.76 - 1e-12 && P.heightFactor <= 1.18 + 1e-12);
  assert.ok(fm.H > 0 && fm.H <= Math.max(24, fm.waterY - 118 * m.s) + 1e-9);
  const fishX = P.x0 + P.vx * P.tC;
  const fishY = P.y0 + P.vy * P.tC + 0.5 * P.g * P.tC * P.tC;
  close(fishX, P.xC, 1e-8); close(fishY, P.yC, 1e-8);
  const end = pathPoint(fm, P.pC);
  close(end.x, P.xC, 1e-8); close(end.y, P.yC, 1e-8);
  assert.ok(P.tC > 0 && P.tC < feed.tEnd && feed.tEnd >= feed.tImpact && feed.tImpact >= P.tC);
  close(feed.tImpact, P.tC + P.tFall, 1e-12);
  assert.ok(P.vC > 0 && P.fallA > 0, 'after the catch the head keeps falling with positive acceleration');
  assert.ok(P.yC > 0 && P.yC < fm.waterY, 'fish is caught above the surface');
  close(feed.tFinish, feed.tImpact + 0.95, 1e-12);
  // Exact constant-acceleration tail: second difference of the parabolic fall.
  const fallAt = u => P.pC + P.vC * u + 0.5 * P.fallA * u * u;
  close(fallAt(0.2) - 2 * fallAt(0.1) + fallAt(0), P.fallA * 0.01, 1e-12);
  assert.ok(FALL_ACCEL > 0);
  return { P, feed, fm };
}

const m = { w: 1011, h: 631, s: 0.91, cx: 505, waterY: 495, dx: 382.2, H: 229.3 };
const perTier = { small: [], medium: [], large: [] };
let angles = [], catches = new Set(), sidesByTier = { small: new Set(), medium: new Set(), large: new Set() }, total = 0;
for (const sc of [0.6]) {
  for (let seed = 1; seed <= 600; seed++) {
    const { P, feed, fm } = checkPlan(m, seed, sc, { x: m.w - 87, y: m.waterY - 16 });
    perTier[feed.fishTier].push({ seed, P, fm, feed });
    angles.push(P.launchAngle * 180 / Math.PI);
    catches.add(P.pC.toFixed(2));
    sidesByTier[feed.fishTier].add(P.side);
    total++;
    // Same seed -> same throw and jump, reproducible.
    const again = makeFeedPlan(m, { seed, origin: { x: m.w - 87, y: m.waterY - 16 } }, sc);
    assert.equal(again.fishTier, feed.fishTier);
    assert.equal(again.plan.heightFactor, P.heightFactor);
    assert.equal(again.plan.tC, P.tC);
  }
}
for (const v of A.FISH_VARIANTS) {
  const list = perTier[v.key];
  assert.ok(list.length > 100, `${v.key} must occur often`);
  const expectedPct = +((0.6 * v.whaleFactor) * 100).toFixed(1);
  assert.ok(list.every(x => +((x.P.whaleSize) * 100).toFixed(1) === expectedPct));
  assert.ok(new Set(list.map(x => x.P.heightFactor.toFixed(5))).size > 80, `${v.key} heights are individually randomised`);
  assert.ok(new Set(list.map(x => x.fm.H.toFixed(2))).size > 80);
  assert.ok(Math.max(...list.map(x => x.fm.H)) / Math.min(...list.map(x => x.fm.H)) > 1.45, `${v.key} jump heights vary widely`);
  assert.deepEqual([...sidesByTier[v.key]].sort(), [-1, 1], `${v.key} can be caught from either direction`);
  assert.ok(Math.max(...list.map(x => x.P.launchAngle)) < 1.56, 'toss stays upward');
  assert.ok(Math.min(...list.map(x => x.P.launchAngle)) > 0.02, 'toss is not horizontal');
}
const span = t => Math.max(...perTier[t].map(x => x.P.whaleSize));
assert.ok(span('small') < span('medium') && span('medium') < span('large'), 'bigger fish -> bigger whale');
assert.deepEqual(A.FISH_VARIANTS.map(v => +((0.6 * v.whaleFactor) * 100).toFixed(1)), [51, 60, 79.2]);
assert.ok(Math.max(...angles) - Math.min(...angles) > 55, 'toss direction visibly varies');
assert.ok(Math.min(...angles) > 1 && Math.max(...angles) < 89, 'toss directions stay upward');
assert.ok(catches.size > 20, 'catch positions vary along the arc');

// Missing origin and extreme settings fall back without throwing.
for (const args of [
  [{ w: 382, h: 647, s: .48, cx: 190, waterY: 280, dx: 235, H: 141, bs: .24, W: 42 }, null, .35],
  [{ w: 382, h: 647, s: .48, cx: 190, waterY: 280, dx: 235, H: 141, bs: .24, W: 42 }, { seed: 'abc', origin: { x: NaN, y: NaN } }, 1.2],
]) {
  assert.doesNotThrow(() => makeFeedPlan(...args));
}
const fallback = makeFeedPlan({ w: 1028, h: 647, s: .58, cx: 510, waterY: 316, dx: 284, H: 170, bs: .406, W: 51 }, { seed: 42, origin: { x: 950, y: 300 } }, .6);
close(fallback.fm.bs, .58 * .6 * fallback.whaleFactor, 1e-12);
assert.ok(fallback.plan.peakY >= 0 && fallback.plan.peakY < fallback.fm.waterY);

// --- Waterline: continuous, bounded, deterministic ripples (never a large splash) ---
const waveM = { w: 1011, h: 631, s: 0.910646378326996, cx: 505.5, waterY: 495, cardLeft: 155.5, cardRight: 855.5 };
let minEnergy = Infinity, maxEnergy = 0, activeWaveFrames = 0;
for (let t = 0; t <= 20; t += 0.02) {
  const e = waveEnergyAt(t);
  assert.ok(Number.isFinite(e) && e >= 0 && e <= 1);
  minEnergy = Math.min(minEnergy, e); maxEnergy = Math.max(maxEnergy, e);
  if (e > 0.5) activeWaveFrames++;
}
assert.ok(minEnergy > 0.33, 'the living waterline never falls into a silent trough');
assert.ok(maxEnergy > 0.99 && maxEnergy - minEnergy > 0.6, 'the swell still breathes between gentle and fuller amplitudes');
assert.ok(activeWaveFrames > 500, 'the surface spends most of its time between mid and fuller swells');
let minFrontPeak = Infinity, minBackPeak = Infinity, maxFrontPeak = 0, maxBackPeak = 0;
for (let t = 0; t <= 40; t += 0.1) {
  let frontPeak = 0, backPeak = 0;
  for (let x = waveM.cardLeft; x <= waveM.cardRight; x += 3) {
    for (let layer = 0; layer < 2; layer++) {
      const y = waveHeightAt(x, waveM, t, layer);
      assert.ok(Number.isFinite(y) && y >= 0);
      if (layer === 0) backPeak = Math.max(backPeak, y); else frontPeak = Math.max(frontPeak, y);
    }
  }
  minFrontPeak = Math.min(minFrontPeak, frontPeak); minBackPeak = Math.min(minBackPeak, backPeak);
  maxFrontPeak = Math.max(maxFrontPeak, frontPeak); maxBackPeak = Math.max(maxBackPeak, backPeak);
}
assert.ok(minFrontPeak > 2.5, 'even the gentlest foreground ripple is visibly above the waterline');
assert.ok(minBackPeak > 3.8, 'the rear swell is present at every instant');
assert.ok(maxFrontPeak < 9.5 && maxBackPeak < 13.5, 'continuous waves stay small, not a splash');
let fullWavePeak = 0, fullWaveBack = 0;
for (let x = waveM.cardLeft; x <= waveM.cardRight; x += 1) {
  fullWavePeak = Math.max(fullWavePeak, waveHeightAt(x, waveM, 1.17, 1));
  fullWaveBack = Math.max(fullWaveBack, waveHeightAt(x, waveM, 1.17, 0));
}
assert.ok(fullWavePeak > 6 && fullWavePeak < 14, 'front swell is visible but small');
assert.ok(fullWaveBack > fullWavePeak && fullWaveBack < 18, 'back swell adds depth without becoming a splash');
assert.equal(waveHeightAt(waveM.cardLeft - 1, waveM, 1.17, 0), 0);
assert.ok(Math.abs(waveHeightAt(waveM.cardRight + 1, waveM, 1.17, 0)) < 1e-9);
assert.equal(waveHeightAt(500, waveM, 1.17, 1), waveHeightAt(500, waveM, 1.17, 1));
assert.notEqual(waveHeightAt(500, waveM, 1.17, 1).toFixed(4), waveHeightAt(500, waveM, 1.24, 1).toFixed(4), 'waves actually travel');

// --- Mouth: opens shortly before the catch, holds while swallowing, then closes ---
for (const tC of [1.17, 1.676375, 2.05]) {
  assert.equal(feedMouthOpen(tC - 0.8, tC), 0);
  close(feedMouthOpen(tC - 0.46, tC), 0, 1e-12);
  assert.equal(feedMouthOpen(tC, tC), 1);
  assert.equal(feedMouthOpen(tC + 0.055, tC), 1);
  close(feedMouthOpen(tC + 0.4, tC), 0, 1e-12);
  let previous = 0;
  for (let d = -0.46; d <= 0; d += 0.02) {
    const value = feedMouthOpen(tC + d, tC);
    assert.ok(value >= previous - 1e-12 && value <= 1, 'opening is monotonic');
    previous = value;
  }
  previous = 1;
  for (let d = 0.055; d <= 0.33; d += 0.01) {
    const value = feedMouthOpen(tC + d, tC);
    assert.ok(value <= previous + 1e-12 && value >= 0, 'closing is monotonic');
    previous = value;
  }
  assert.equal(feedMouthOpen(tC - 0.2, tC), feedMouthOpen(tC - 0.2, tC));
}
assert.ok(Math.abs(feedMouthOpen(1.676375 - 0.23, 1.676375) - 0.5) < 1e-12);

// --- Engine surface: feed-only, no interval, multiple independent concurrent feeds ---
const documentListeners = new Map();
const fakeCtx = () => new Proxy({}, { get(target, key) {
  if (key === 'canvas') return {};
  if (key === 'measureText') return () => ({ width: 10 });
  if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
  if (key === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
  if (key === 'createImageData') return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
  return target[key] || (() => {});
}, set(target, key, value) { target[key] = value; return true; } });
const fakeEl = () => ({ tagName: 'DIV', width: 0, height: 0, style: {}, children: [], classList: { add(){}, remove(){}, toggle(){} }, attrs: {}, setAttribute(k,v){this.attrs[k]=String(v);}, removeAttribute(k){delete this.attrs[k];}, getAttribute(k){return this.attrs[k]??null;}, addEventListener(){}, removeEventListener(){}, appendChild(){}, getContext(){return fakeCtx();}, getBoundingClientRect(){return {left:286,top:98,width:1011,height:647,right:1297,bottom:745};} });
const doc = { hidden:false, documentElement:{clientWidth:1321,clientHeight:821}, addEventListener(){}, removeEventListener(){}, getElementById(){return null;}, querySelector(){return null;}, querySelectorAll(){return [];}, createElement(){return fakeEl();}, createElementNS(){return fakeEl();} };
global.document = doc; global.window = global; global.devicePixelRatio = 1; global.innerWidth = 1321; global.innerHeight = 821;
global.requestAnimationFrame = () => 0; global.cancelAnimationFrame = () => {};
global.ResizeObserver = class { observe(){} disconnect(){} }; global.MutationObserver = class { observe(){} disconnect(){} };
global.Path2D = class { moveTo(){} lineTo(){} closePath(){} quadraticCurveTo(){} bezierCurveTo(){} arc(){} ellipse(){} rect(){} };
const parent = fakeEl(); parent.getBoundingClientRect = () => ({left:286,top:98,width:1011,height:647});
const composer = fakeEl(); composer.getBoundingClientRect = () => ({left:463,top:665,width:728,height:140,right:1191,bottom:805});
parent.querySelector = () => composer;
const canvas = fakeEl(); canvas.tagName = 'CANVAS'; canvas.width = 0; canvas.height = 0; canvas.parentElement = parent;
canvas.getBoundingClientRect = () => ({left:286,top:98,width:1011,height:647}); canvas.getContext = () => fakeCtx();
global.getComputedStyle = () => ({ position:'relative', display:'block', getPropertyValue(){return '';} });
const engine = A.create(canvas, { respectReducedMotion:false, whaleScale:0.6 });
assert.equal(typeof engine.feed, 'function'); assert.equal(typeof engine.configure, 'function');
const cfg = engine.getConfig();
assert.equal(cfg.whaleScale, 0.6); assert.equal(cfg.mode, 'feed-only'); assert.equal(cfg.maxConcurrent, null); assert.equal(cfg.fishVariants.length, 3);
engine.redraw();
const before = engine.inspect();
assert.equal(before.active, 0); assert.equal(before.feedings.length, 0);
assert.equal(before.state, 'calm', 'a fresh blank conversation stays quiet until clicked');
const base = { x: 900, y: 95 };
const a = engine.feed({ id:'a', seed:149, origin:base });
const b = engine.feed({ id:'b', seed:577, origin:base });
const c = engine.feed({ id:'c', seed:540, origin:base });
assert.equal(a.accepted, true); assert.equal(b.accepted, true); assert.equal(c.accepted, true);
const five = engine.feed({ id:'d', seed:24, origin:base }); assert.equal(five.accepted, true);
let snap = engine.inspect(); assert.equal(snap.active, 4); assert.equal(snap.feedings.length, 4);
assert.deepEqual(snap.feedings.map(f => f.fishTier), ['small','medium','large','large']);
assert.deepEqual(snap.feedings.map(f => +(f.whalePercent.toFixed(1))), [51,60,79.2,79.2]);
assert.equal(new Set(snap.feedings.map(f => f.H)).size, 4);
assert.equal(JSON.stringify(snap).includes('cycleTime'), false);
assert.equal(snap.probe.error, undefined, 'renderer must stay error-free with four feeds');
assert.equal(snap.probe.wave.energy >= 0, true);
const firstPlan = snap.feedings[0].plan;
for (const [dt, expected] of [[-0.5, 0], [-0.23, 0.5], [0, 1], [0.055, 1], [0.14, feedMouthOpen(firstPlan.tC + 0.14, firstPlan.tC)], [0.33, 0]]) {
  engine.seek(firstPlan.tC + dt);
  const stateAt = engine.inspect();
  assert.equal(stateAt.probe.error, undefined, 'mouth/wave renderer must stay error-free');
  const feeding = stateAt.feedings.find(f => f.id === 'a');
  close(feeding.mouthOpen, expected, 1e-9);
  assert.ok(Math.abs(stateAt.probe.wave.energy - waveEnergyAt(firstPlan.tC + dt)) < 1e-9, 'live waves advance with real clock');
}
engine.seek(1.17);
assert.ok(engine.inspect().probe.wave.peak > 6, 'composer waterline shows moving waves');
engine.dispose();
assert.equal(engine.feed({ id:'after-dispose', seed:1, origin:base }).accepted, false);
console.log(`PASS physics/feed-only: base 60%, tiers 51% / 60% / 79.2% of original; ${total} exact catch plans, ${perTier.small.length} small + ${perTier.medium.length} medium + ${perTier.large.length} large; jump height spans 149–357px for a given viewport; both directions per tier; toss angles ${Math.min(...angles).toFixed(1)}–${Math.max(...angles).toFixed(1)}°; 4 concurrent feeds stayed independent; continuous waves ${minFrontPeak.toFixed(1)}–${maxFrontPeak.toFixed(1)}px front / ${minBackPeak.toFixed(1)}–${maxBackPeak.toFixed(1)}px back, energy ${minEnergy.toFixed(2)}–${maxEnergy.toFixed(2)}; open mouth at catch holds and closes cleanly.`);
