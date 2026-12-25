/*
 * Anime Whale — a hand-drawn-by-code, cel-shaded humpback that breaches
 * through the waterline at the top edge of the chat composer.
 *
 * Pure Canvas 2D. No images, no network, no dependencies.
 * `createAnimeWhale(canvas, options)` returns { dispose, replay, seek, snapshot }.
 */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const CYCLE = 10000;          // default calendar: a breach every ten seconds
  const BREACH = 5.6;           // seconds 0..5.6 of each cycle are the breach
  const CANONICAL_TAIL = 8.0;   // all splash particles have settled by then
  const P_START = -0.08;
  const P_PEAK = 0.98;
  const P_END = 1.97;
  const GRAVITY = 1120;
  const WHALE_SCALE = 0.60;     // base size — a medium fish restores the original 60%
  // A thrown fish is one of three sizes. Its size decides how much larger the
  // responding whale is than the 60% base. Fish silhouettes are drawn at
  // fishScale × the canvas geometry; whale bodies at whaleFactor × base.
  const FISH_VARIANTS = Object.freeze([
    Object.freeze({ key: 'small', label: '小鱼', fishScale: 0.76, whaleFactor: 0.85 }),
    Object.freeze({ key: 'medium', label: '中鱼', fishScale: 1.00, whaleFactor: 1.00 }),
    Object.freeze({ key: 'large', label: '大鱼', fishScale: 1.36, whaleFactor: 1.32 }),
  ]);
  const LIMITS = {
    whaleScale: { min: 0.35, max: 1.2, step: 0.05, fallback: WHALE_SCALE },
  };

  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix = (a, b, t) => a + (b - a) * clamp(t);
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const easeInOut = (v) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(v));

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Fish size and leap height use separate hashes of the same random seed, so
  // they are independent of each other and of the toss/leap trajectory.
  function fishVariantIndex(seed) {
    return Math.min(FISH_VARIANTS.length - 1, Math.floor(mulberry32(((seed >>> 0) ^ 0x5F3759DF) >>> 0)() * FISH_VARIANTS.length));
  }
  function fishHeightFactor(seed) {
    return 0.76 + mulberry32(((seed >>> 0) ^ 0x48E19F0D) >>> 0)() * 0.42;
  }

  // ---------------------------------------------------------------------------
  // Deterministic particles (generated once, identical on every cycle)
  // ---------------------------------------------------------------------------
  const DROPS = [];
  const JETS = [];
  const BUBBLES = [];
  const RAYS = [];
  const WINDS = [];
  const SPARKS = [];
  const MOTES = [];
  const RINGS = [];

  (function seedParticles() {
    const rnd = mulberry32(0x5EA51DE);
    // DSH-GO WhaleColours (light): drop, water, back, under and glowInner.
    const dropPalette = ['#6B8EE0', '#7B8DE0', '#8FAFF3', '#A0BBF7', '#6C94E2', '#C9D4F6', '#E4E9FB'];

    // ---- entry crown (left foot of the arch) ----
    for (let i = 0; i < 104; i++) {
      const r = rnd();
      DROPS.push({
        side: 0,
        birth: 0.80 + Math.pow(rnd(), 0.8) * 1.15,
        jx: (rnd() + rnd() + rnd() - 1.5) * 86,
        vx: (rnd() - 0.5) * 430,
        vy: -(190 + Math.pow(rnd(), 1.55) * 840),
        r: 1.15 + Math.pow(rnd(), 2.0) * 5.6,
        life: 0.9 + rnd() * 1.5,
        color: dropPalette[Math.floor(rnd() * 4)],
        streak: r < 0.3,
        golden: rnd() < 0.035
      });
    }
    // ---- re-entry / dive plume (right foot of the arch) ----
    for (let i = 0; i < 190; i++) {
      const r = rnd();
      const late = r > 0.72;
      DROPS.push({
        side: 1,
        birth: late
          ? 4.15 + rnd() * 1.35
          : 3.02 + Math.pow(rnd(), 0.85) * 1.55,
        jx: (rnd() + rnd() + rnd() - 1.5) * (late ? 54 : 98),
        vx: -(70 + rnd() * 410) + (rnd() - 0.5) * 120,
        vy: -(150 + Math.pow(rnd(), 1.35) * 900),
        r: 1.2 + Math.pow(rnd(), 2.0) * 6.2,
        life: 1.0 + rnd() * 1.65,
        color: dropPalette[Math.floor(rnd() * dropPalette.length)],
        streak: r < 0.26,
        golden: rnd() < 0.03
      });
    }
    // ---- a few diamond-like gold sparks thrown up by the breach ----
    for (let i = 0; i < 26; i++) {
      const exit = i > 12;
      DROPS.push({
        side: exit ? 1 : 0,
        star: true,
        birth: exit ? 3.10 + rnd() * 1.7 : 0.95 + rnd() * 1.0,
        jx: (rnd() - 0.5) * (exit ? 190 : 160),
        vx: exit ? -(30 + rnd() * 190) : (rnd() - 0.5) * 280,
        vy: -(280 + rnd() * 560),
        r: 3.0 + rnd() * 5.0,
        life: 1.25 + rnd() * 1.3,
        spin: (rnd() - 0.5) * 4.4,
        color: rnd() < 0.6 ? '#C9D4F6' : '#F5F6FF'
      });
    }

    // ---- long water ribbons (thin jets of the crown) ----
    for (let i = 0; i < 22; i++) {
      const r = rnd();
      JETS.push({
        side: 0,
        birth: 0.66 + Math.pow(r, 0.8) * 1.15,
        jx: (rnd() - 0.5) * 70,
        vx: (rnd() - 0.5) * 340,
        vy: -(470 + rnd() * 560),
        g: 930 + rnd() * 180,
        life: 1.1 + rnd() * 0.8,
        width: 1.6 + rnd() * 3.4,
        color: rnd() < 0.42 ? '74,114,212' : rnd() < 0.5 ? '108,132,216' : '123,141,224'
      });
    }
    for (let i = 0; i < 38; i++) {
      const r = rnd();
      const late = r > 0.68;
      JETS.push({
        side: 1,
        birth: late ? 4.25 + rnd() * 1.15 : 3.02 + r * 1.25,
        jx: (rnd() - 0.5) * (late ? 58 : 110),
        vx: -(110 + rnd() * 360) + (late ? 150 : 0),
        vy: -(430 + rnd() * 690),
        g: 930 + rnd() * 190,
        life: 1.15 + rnd() * 0.9,
        width: 1.8 + rnd() * 4.1,
        color: rnd() < 0.42 ? '74,114,212' : rnd() < 0.5 ? '108,132,216' : '123,141,224'
      });
    }

    // ---- rising bubbles before the head breaks through ----
    for (let i = 0; i < 22; i++) DROPS.push({
      side: 0, bubble: true,
      birth: 0.06 + rnd() * 0.95,
      jx: (rnd() - 0.5) * 130,
      vx: (rnd() - 0.5) * 24,
      vy: -(26 + rnd() * 90),
      r: 1.7 + rnd() * 4.8,
      life: 0.55 + rnd() * 0.9,
      phase: rnd() * TAU
    });
    for (let i = 0; i < 20; i++) DROPS.push({
      side: 1, bubble: true,
      birth: 3.05 + rnd() * 2.05,
      jx: (rnd() - 0.5) * 150,
      vx: (rnd() - 0.5) * 28,
      vy: -(20 + rnd() * 68),
      r: 1.4 + rnd() * 4.4,
      life: 0.55 + rnd() * 0.9,
      phase: rnd() * TAU
    });
    for (let i = 0; i < 16; i++) BUBBLES.push({
      x: (rnd() - 0.5) * 2, birth: 0.1 + rnd() * 0.9, r: 1.2 + rnd() * 2.6,
      rise: 14 + rnd() * 30, life: 0.8 + rnd() * 0.8, phase: rnd() * TAU
    });

    // ---- anime concentration lines (集中線) radiating behind the whale ----
    for (let i = 0; i < 38; i++) {
      RAYS.push({
        angle: rnd() * TAU,
        inner: rnd(),
        len: 95 + rnd() * 285,
        spread: 0.012 + rnd() * 0.028,
        phase: rnd() * TAU,
        speed: 5.5 + rnd() * 5,
        warm: rnd() < 0.11,
        thin: rnd() < 0.42
      });
    }

    // ---- wind / water ribbons hugging the flight arc ----
    const offsets = [-1.75, -1.46, -1.2, 1.18, 1.42, 1.66, 1.98, -1.0, 1.02];
    offsets.forEach((offset, i) => WINDS.push({
      offset, width: 1.3 + rnd() * 2.8, alpha: 0.15 + rnd() * 0.22,
      phase: rnd() * TAU, speed: 2.2 + rnd() * 2.6,
      color: i % 3 === 0 ? '74,114,212' : i % 3 === 1 ? '108,132,216' : '106,151,229',
      shift: 0.15 + rnd() * 0.36
    }));

    // ---- active sparkles along the outside of the arch ----
    const sparkPalette = ['#6B8EE0', '#8FAFF3', '#E4E9FB', '#EEF1FD', '#7B8DE0', '#A0BBF7'];
    for (let i = 0; i < 34; i++) SPARKS.push({
      p: 0.04 + rnd() * 0.92,
      side: rnd() < 0.8 ? 1 : -1,
      offset: 1.32 + rnd() * 0.95,
      size: 2.4 + Math.pow(rnd(), 1.6) * 7,
      phase: rnd() * TAU,
      speed: 3.2 + rnd() * 4.6,
      color: sparkPalette[Math.floor(rnd() * sparkPalette.length)],
      diamond: rnd() < 0.22
    });

    // ---- permanent tiny glints drifting over the waterline ----
    for (let i = 0; i < 16; i++) MOTES.push({
      fx: 0.025 + rnd() * 0.95, rise: 4 + rnd() * 26, size: 1.2 + rnd() * 2.4,
      phase: rnd() * TAU, speed: 0.8 + rnd() * 1.9,
      color: rnd() < 0.2 ? '#EEF1FD' : rnd() < 0.5 ? '#6B8EE0' : '#A0BBF7'
    });
  })();

  // A few fixed ripple pulses (birth time, origin side, initial radius, strength)
  [
    [0.18, 0, 4, 0.38], [0.42, 0, 8, 0.5], [0.66, 0, 12, 0.72], [0.84, 0, 16, 0.95],
    [1.02, 0, 10, 0.8], [1.32, 0, 14, 0.62],
    [3.0, 1, 16, 1], [3.22, 1, 22, 0.95], [3.55, 1, 12, 0.8], [3.9, 1, 18, 0.7],
    [4.3, 1, 8, 0.6], [4.72, 1, 16, 0.62], [5.2, 0.25, 8, 0.55],
    [5.55, 0.25, 20, 0.78]
  ].forEach(([birth, side, radius, strength]) => RINGS.push({ birth, side, radius, strength }));

  // ---------------------------------------------------------------------------
  // Path / geometry
  // ---------------------------------------------------------------------------
  const WP = [0, 0.03, 0.085, 0.17, 0.26, 0.37, 0.48, 0.58, 0.68, 0.78, 0.86, 0.925, 0.972, 1];
  const WW = [0.04, 0.31, 0.62, 0.86, 0.985, 1, 0.935, 0.81, 0.64, 0.455, 0.3, 0.2, 0.155, 0.115];

  function widthAt(q) {
    q = clamp(q);
    let i = 0;
    while (i < WP.length - 2 && q > WP[i + 1]) i++;
    const span = WP[i + 1] - WP[i];
    const t = (q - WP[i]) / span;
    const w0 = WW[i], w1 = WW[i + 1];
    const d = (WW[Math.min(i + 2, WW.length - 1)] - WW[Math.max(i - 1, 0)]) /
      (WP[Math.min(i + 2, WP.length - 1)] - WP[Math.max(i - 1, 0)]);
    const prevD = (w1 - WW[Math.max(i - 1, 0)]) / (WP[i + 1] - WP[Math.max(i - 1, 0)]);
    const nextD = (WW[Math.min(i + 2, WW.length - 1)] - w0) / (WP[Math.min(i + 2, WP.length - 1)] - WP[i]);
    const m0 = (i === 0 ? d : prevD) * span;
    const m1 = (i === WP.length - 2 ? d : nextD) * span;
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * w0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * w1 + (t3 - t2) * m1;
  }

  let geomCache = null;
  let geomKey = '';

  function makeGeometry(m) {
    const { dx, H } = m;
    const pMin = -1.5, pMax = 2.85, NP = 6500;
    const ps = new Float64Array(NP + 1), ss = new Float64Array(NP + 1);
    let sum = 0;
    for (let i = 0; i <= NP; i++) {
      const p = lerp(pMin, pMax, i / NP);
      ps[i] = p;
      if (i > 0) {
        const pv = ps[i - 1];
        const dyd = (p) => (p <= 0 || p >= 1) ? -H * Math.PI : -H * Math.PI * Math.cos(Math.PI * p);
        const va = Math.hypot(dx, dyd(pv));
        const vb = Math.hypot(dx, dyd(p));
        sum += (va + vb) * 0.5 * (p - pv);
      }
      ss[i] = sum;
    }
    function sAtP(p) {
      const u = clamp((p - pMin) / (pMax - pMin)) * NP;
      const i = Math.min(NP - 1, Math.floor(u));
      return lerp(ss[i], ss[i + 1], u - i);
    }
    function atS(s) {
      s = clamp(s, 0, ss[NP]);
      let lo = 0, hi = NP;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (ss[mid] <= s) lo = mid; else hi = mid;
      }
      const f = (s - ss[lo]) / Math.max(1e-9, ss[hi] - ss[lo]);
      const p = lerp(ps[lo], ps[hi], f);
      let vy;
      if (p < 0) vy = -H * Math.PI;
      else if (p > 1) vy = H * Math.PI;
      else vy = -H * Math.PI * Math.cos(Math.PI * p);
      return { p, x: m.cx + (p - 0.5) * dx, y: m.waterY - (p < 0 ? H * Math.PI * p : p > 1 ? H * Math.PI * (1 - p) : H * Math.sin(Math.PI * p)), vx: dx, vy };
    }
    return { sAtP, atS, total: sum };
  }

  function pathPoint(m, p) {
    const vy = p < 0 ? -m.H * Math.PI : p > 1 ? m.H * Math.PI : -m.H * Math.PI * Math.cos(Math.PI * p);
    return {
      p, x: m.cx + (p - 0.5) * m.dx,
      y: m.waterY - (p < 0 ? m.H * Math.PI * p : p > 1 ? m.H * Math.PI * (1 - p) : m.H * Math.sin(Math.PI * p)),
      tx: m.dx, ty: vy
    };
  }

  function buildSpine(m, geom, pHead, tSec, energy) {
    const { cx, waterY, H, dx, bs: s } = m;
    const L = 572 * s;
    const W = 88 * s;
    const N = 92;
    const sHead = geom.sAtP(pHead);
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const q = i / N;
      const p = geom.atS(sHead - q * L);
      const mag = Math.hypot(p.vx, p.vy);
      const tx = p.vx / mag, ty = p.vy / mag;
      const nx = ty, ny = -tx; // dorsal side
      const prof = widthAt(q) * W;
      const bulge = Math.exp(-Math.pow((q - 0.23) / 0.15, 2));
      const wD = prof * (0.93 + 0.015 * Math.sin(q * 13 + 0.5));
      const wV = prof * (1.055 + 0.06 * bulge);
      pts.push({
        q, p: p.p, x: p.x, y: p.y, tx, ty, nx, ny, w: prof,
        wD, wV,
        topX: p.x + nx * wD, topY: p.y + ny * wD,
        botX: p.x - nx * wV, botY: p.y - ny * wV
      });
    }
    return { pts, N, L, W, s, pHead, hx: cx - 0.5 * dx, hy: waterY };
  }

  // ---------------------------------------------------------------------------
  // Small drawing primitives
  // ---------------------------------------------------------------------------
  function starPath(ctx, x, y, r, spikes = 4, inner = 0.24, rot = 0) {
    ctx.beginPath();
    const n = spikes * 2;
    for (let i = 0; i < n; i++) {
      const a = rot + i * Math.PI / spikes;
      const rr = i % 2 === 0 ? r : r * inner;
      const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawStar(ctx, x, y, r, color, rot = 0, core = true) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = r * 1.6;
    starPath(ctx, x, y, r, 4, 0.19, rot);
    ctx.fill();
    if (core) {
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,.94)';
      starPath(ctx, x, y, r * 0.47, 4, 0.26, rot);
      ctx.fill();
    }
    ctx.restore();
  }

  function traceSmooth(ctx, pts, close = false) {
    if (!pts.length) return;
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
    if (close) ctx.closePath();
  }

  function ribbonPath(ctx, pts) {
    if (!pts.length) return;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  }

  // ---------------------------------------------------------------------------
  // Atmosphere: radiance, speed ribbons, ripples, mist, sparkles
  // ---------------------------------------------------------------------------
  function drawRadiance(ctx, m, t, clock, energy, skipApexHalo = false) {
    const { cx, waterY, H, s, w } = m;
    if (energy < 0.005) return;
    const apex = Math.exp(-Math.pow((t - 2.82) / 0.78, 2));
    const cy = waterY - H * 0.68;
    const R = s * (370 + 85 * energy);
    const halo = ctx.createRadialGradient(cx, cy, 8 * s, cx, cy, R);
    halo.addColorStop(0, `rgba(155,180,242,${0.28 * energy})`);
    halo.addColorStop(0.24, `rgba(112,145,232,${0.19 * energy})`);
    halo.addColorStop(0.52, `rgba(123,141,224,${0.10 * energy})`);
    halo.addColorStop(0.78, `rgba(201,212,246,${0.05 * energy})`);
    halo.addColorStop(1, 'rgba(228,233,251,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, Math.max(0, waterY));

    // soft periwinkle and pearl rays, echoing DSH-GO's luminous glow
    const r0 = s * (109 + 36 * energy);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.lineCap = 'round';
    for (let i = 0; i < RAYS.length; i++) {
      const ray = RAYS[i];
      const flicker = 0.6 + 0.4 * Math.sin(clock * ray.speed + ray.phase);
      const len = s * ray.len * (0.66 + 0.52 * energy) * (0.82 + 0.18 * flicker);
      const half = len * ray.spread;
      const alpha = energy * flicker * (ray.thin ? 0.10 : 0.16);
      ctx.save();
      ctx.rotate(ray.angle + Math.sin(clock * 0.13 + ray.phase) * 0.035);
      const grad = ctx.createLinearGradient(r0, 0, r0 + len, 0);
      const rgb = ray.warm ? '238,242,255' : ray.thin ? '201,218,250' : '112,145,232';
      grad.addColorStop(0, `rgba(${rgb},0)`);
      grad.addColorStop(0.26, `rgba(${rgb},${alpha * 0.72})`);
      grad.addColorStop(0.58, `rgba(${rgb},${alpha})`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(r0, 0);
      ctx.lineTo(r0 + len, -half);
      ctx.lineTo(r0 + len, half);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // a single expanding shock halo at the apex
    if (!skipApexHalo && t > 2.22 && t < 4.4) {
      const a = clamp((t - 2.22) / 2.18);
      const rr = s * (118 + 260 * (1 - Math.pow(1 - a, 2.2)));
      ctx.save();
      ctx.strokeStyle = `rgba(123,141,224,${(1 - a) * 0.28 * energy})`;
      ctx.lineWidth = s * (3.5 - 2.2 * a);
      ctx.shadowColor = 'rgba(112,145,232,.38)';
      ctx.shadowBlur = 16 * s;
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = `rgba(228,233,251,${(1 - a) * 0.18 * energy})`;
      ctx.lineWidth = s * 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, rr * 0.935, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawWindRibbons(ctx, m, spine, t, clock, energy) {
    if (energy < 0.04) return;
    const { s } = m, W = spine.W;
    const tail = spine.pts[spine.N];
    const low = Math.max(-0.09, tail.p - 0.28);
    const high = Math.min(1.045, spine.pHead + 0.035);
    if (high <= low + 0.02) return;
    const p0 = pathPoint(m, low), p1 = pathPoint(m, high);
    const gx0 = p0.x, gx1 = p1.x;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let k = 0; k < WINDS.length; k++) {
      const wind = WINDS[k];
      const breathe = 0.72 + 0.28 * Math.sin(clock * wind.speed + wind.phase);
      const pts = [];
      const steps = 46;
      for (let i = 0; i <= steps; i++) {
        const p = lerp(low, high, i / steps);
        const c = pathPoint(m, p);
        const mag = Math.hypot(c.tx, c.ty);
        const tx = c.tx / mag, ty = c.ty / mag;
        const nx = ty, ny = -tx;
        const prof = (0.74 + 0.45 * Math.sin(Math.PI * clamp((p - low) / Math.max(0.001, high - low)))) * W;
        const px = c.x + nx * wind.offset * prof;
        const py = c.y + ny * wind.offset * prof;
        pts.push([px, py]);
      }
      const grad = ctx.createLinearGradient(gx0, 0, gx1, 0);
      grad.addColorStop(0, `rgba(${wind.color},0)`);
      grad.addColorStop(0.18, `rgba(${wind.color},${wind.alpha * 0.4 * energy * breathe})`);
      grad.addColorStop(0.55, `rgba(${wind.color},${wind.alpha * energy * breathe})`);
      grad.addColorStop(0.86, `rgba(${wind.color},${wind.alpha * 0.72 * energy * breathe})`);
      grad.addColorStop(1, `rgba(${wind.color},0)`);
      ctx.strokeStyle = grad;
      ctx.lineWidth = wind.width * s * (0.7 + 0.4 * breathe);
      ribbonPath(ctx, pts);
      ctx.stroke();
      // white-hot inner hairline on a few ribbons
      if (k % 2 === 0) {
        ctx.strokeStyle = `rgba(238,242,255,${0.30 * energy * breathe})`;
        ctx.lineWidth = Math.max(0.7, wind.width * s * 0.32);
        ribbonPath(ctx, pts);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Water optics.  The whale stays cel-shaded; its spray is translucent,
  // refracting fluid: pre-rendered droplets with an off-centre caustic, soft
  // aerated mist and variable-width ballistic water filaments.
  // ---------------------------------------------------------------------------
  let waterArt = null;
  function getWaterArt() {
    if (waterArt) return waterArt;
    if (typeof document === 'undefined' || !document.createElement) return null;
    const makeCanvas = (w, h) => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      return c;
    };
    const drop = (variant) => {
      const c = makeCanvas(128, 100), g = c.getContext('2d');
      const cx = 64, cy = 50, rx = 51, ry = 39;
      const deep = variant === 1, clear = variant === 2;
      g.save();
      g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, TAU); g.clip();
      // Body of the drop: bright on the side facing the light, saturated blue
      // where the curved rim refracts the dark side of the scene.
      const body = g.createRadialGradient(cx - rx * 0.30, cy - ry * 0.36, 1, cx, cy, rx * 1.02);
      body.addColorStop(0, 'rgba(255,255,255,.74)');
      body.addColorStop(0.18, clear ? 'rgba(238,249,255,.68)' : 'rgba(229,245,255,.62)');
      body.addColorStop(0.42, deep ? 'rgba(133,190,247,.58)' : 'rgba(164,216,251,.48)');
      body.addColorStop(0.72, deep ? 'rgba(72,142,228,.61)' : 'rgba(96,166,239,.53)');
      body.addColorStop(0.93, deep ? 'rgba(41,108,201,.72)' : 'rgba(56,124,215,.65)');
      body.addColorStop(1, 'rgba(32,86,176,.80)');
      g.fillStyle = body; g.fillRect(0, 0, 128, 100);
      // A caustic window on the opposite lower rim: light passes through the
      // transparent bulk and focuses there.
      const caustic = g.createRadialGradient(cx + rx * 0.29, cy + ry * 0.28, 0, cx + rx * 0.29, cy + ry * 0.28, rx * 0.62);
      caustic.addColorStop(0, 'rgba(255,255,255,.92)');
      caustic.addColorStop(0.34, 'rgba(233,247,255,.56)');
      caustic.addColorStop(1, 'rgba(212,236,255,0)');
      g.fillStyle = caustic; g.fillRect(0, 0, 128, 100);
      // Darker meniscus toward the very bottom, then a thin reflected sky rim.
      const meniscus = g.createLinearGradient(0, cy + ry * 0.42, 0, cy + ry);
      meniscus.addColorStop(0, 'rgba(30,80,164,0)');
      meniscus.addColorStop(0.7, 'rgba(30,80,164,.19)');
      meniscus.addColorStop(1, 'rgba(41,102,192,.43)');
      g.fillStyle = meniscus; g.fillRect(0, cy + ry * 0.4, 128, ry * 0.65);
      // Sharp studio-like specular streaks on the upper left.
      g.save(); g.translate(cx - rx * 0.32, cy - ry * 0.36); g.rotate(-0.33);
      const sheen = g.createRadialGradient(0, 0, 0, 0, 0, rx * 0.42);
      sheen.addColorStop(0, 'rgba(255,255,255,.98)');
      sheen.addColorStop(0.45, 'rgba(255,255,255,.66)');
      sheen.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = sheen;
      g.beginPath(); g.ellipse(0, 0, rx * 0.38, ry * 0.13, 0, 0, TAU); g.fill();
      g.restore();
      g.fillStyle = 'rgba(255,255,255,.92)';
      g.beginPath(); g.ellipse(cx - rx * 0.54, cy - ry * 0.16, rx * 0.055, ry * 0.09, -0.1, 0, TAU); g.fill();
      g.restore();
      // Glassy edge, slightly stronger at the bottom than the lit top.
      const rim = g.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
      rim.addColorStop(0, 'rgba(255,255,255,.55)');
      rim.addColorStop(0.45, 'rgba(112,171,240,.18)');
      rim.addColorStop(1, 'rgba(38,100,189,.46)');
      g.strokeStyle = rim; g.lineWidth = 1.45;
      g.beginPath(); g.ellipse(cx, cy, rx - 1.1, ry - 1.1, 0, 0, TAU); g.stroke();
      return c;
    };
    const bubbles = (() => {
      const c = makeCanvas(96, 96), g = c.getContext('2d'), cx = 48, cy = 48, r = 36;
      const body = g.createRadialGradient(cx - r * 0.3, cy - r * 0.35, 1, cx, cy, r);
      body.addColorStop(0, 'rgba(255,255,255,.12)');
      body.addColorStop(0.56, 'rgba(187,222,252,.12)');
      body.addColorStop(0.86, 'rgba(99,160,234,.30)');
      body.addColorStop(1, 'rgba(41,100,190,.72)');
      g.fillStyle = body; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
      g.save(); g.beginPath(); g.arc(cx, cy, r - 1.4, 0, TAU); g.clip();
      const low = g.createRadialGradient(cx + r * 0.28, cy + r * 0.34, 0, cx + r * 0.28, cy + r * 0.34, r * 0.7);
      low.addColorStop(0, 'rgba(242,252,255,.72)'); low.addColorStop(0.46, 'rgba(198,232,255,.20)'); low.addColorStop(1, 'rgba(190,230,255,0)');
      g.fillStyle = low; g.fillRect(0, 0, 96, 96); g.restore();
      g.strokeStyle = 'rgba(50,112,203,.64)'; g.lineWidth = 1.8; g.beginPath(); g.arc(cx, cy, r - 1, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 3.4; g.lineCap = 'round';
      g.beginPath(); g.arc(cx, cy, r * 0.68, Math.PI * 1.02, Math.PI * 1.42); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.ellipse(cx - r * 0.38, cy - r * 0.43, r * 0.12, r * 0.065, -0.6, 0, TAU); g.fill();
      return c;
    })();
    // Soft, intentionally asymmetric turbulence baked into the mist.  This is
    // threshold-free aerated spray, not a glowing circle.
    const mist = (kind) => {
      const w = 160, h = 128, c = makeCanvas(w, h), g = c.getContext('2d');
      const img = g.createImageData(w, h), px = img.data;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const dx = (x - 79.5) / 78, dy = (y - 63.5) / 62;
        const rr = Math.sqrt(dx * dx + dy * dy);
        if (rr >= 1) continue;
        const billow = 0.52 + 0.22 * Math.sin(dx * 5.1 + dy * 2.7 + 0.4) + 0.16 * Math.sin(dx * 11 - dy * 7.8 + 1.7) + 0.10 * Math.cos(dx * 19 + dy * 15 + 0.8);
        const grain = 0.78 + 0.22 * Math.sin(x * 12.9898 + y * 78.233 + kind * 7.7);
        const density = clamp(Math.pow(1 - rr, 1.18) * billow * grain);
        const i = (y * w + x) * 4;
        if (kind === 0) { px[i] = 166; px[i + 1] = 205; px[i + 2] = 248; px[i + 3] = Math.round(255 * density * 0.94); }
        else if (kind === 1) { px[i] = 250; px[i + 1] = 253; px[i + 2] = 255; px[i + 3] = Math.round(255 * density * 0.97); }
        else { px[i] = 102; px[i + 1] = 158; px[i + 2] = 238; px[i + 3] = Math.round(255 * density * 0.66); }
      }
      g.putImageData(img, 0, 0);
      return c;
    };
    // Fine spray and froth: clusters of micro-bubbles with a light caustic.
    const foam = (() => {
      const w = 192, h = 112, c = makeCanvas(w, h), g = c.getContext('2d'), rnd = mulberry32(0xF0A3);
      for (let i = 0; i < 260; i++) {
        const a = rnd() * TAU, r = Math.sqrt(rnd());
        const x = w / 2 + Math.cos(a) * r * w * 0.46, y = h / 2 + Math.sin(a) * r * h * 0.43;
        const rr = (1.1 + Math.pow(rnd(), 1.8) * 6.5) * (1 - r * 0.48);
        const halo = g.createRadialGradient(x - rr * 0.25, y - rr * 0.3, 0, x, y, rr * 1.25);
        const warm = rnd() < 0.77;
        halo.addColorStop(0, warm ? 'rgba(255,255,255,.92)' : 'rgba(228,246,255,.82)');
        halo.addColorStop(0.55, warm ? 'rgba(209,236,255,.58)' : 'rgba(168,214,250,.48)');
        halo.addColorStop(0.86, 'rgba(103,169,239,.36)');
        halo.addColorStop(1, 'rgba(76,145,229,0)');
        g.fillStyle = halo; g.beginPath(); g.arc(x, y, rr * 1.25, 0, TAU); g.fill();
      }
      return c;
    })();
    waterArt = { drops: [drop(0), drop(1), drop(2)], bubbles, mist: [mist(0), mist(1), mist(2)], foam };
    return waterArt;
  }

  function waterMistPuff(ctx, art, x, y, rx, ry, alpha, kind, rot = 0) {
    if (!art || alpha <= 0.004 || rx < 1 || ry < 1) return;
    ctx.save();
    ctx.globalAlpha = clamp(alpha);
    ctx.translate(x, y); ctx.rotate(rot);
    ctx.drawImage(art.mist[kind], -rx, -ry, rx * 2, ry * 2);
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // A restrained water accent: a few tiny, gravity-led beads.  The large
  // liquid sheets, foam, mist and ripples are intentionally not drawn.
  // ---------------------------------------------------------------------------
  const BEAD_G = 680;

  function buildTinyBeads(m, seed, x, start, count, power, spreadMin, spreadSpan, lean) {
    const rnd = mulberry32((seed >>> 0) || 1);
    const g = BEAD_G * m.s;
    const drops = [];
    for (let i = 0; i < count; i++) {
      const side = lean || (i % 2 ? 1 : -1);
      const angle = 0.24 + rnd() * 0.78;
      const speed = (185 + 135 * Math.pow(rnd(), 1.35)) * m.s * power;
      const vx = side * Math.sin(angle) * speed;
      const vy = -Math.cos(angle) * speed;
      drops.push({
        x: x + side * (spreadMin + rnd() * spreadSpan) * m.s,
        y: m.waterY - 1.2 * m.s,
        vx, vy, g,
        r: (1.30 + 1.55 * Math.pow(rnd(), 1.6)) * Math.pow(m.s, 0.72) * Math.sqrt(power),
        birth: start + rnd() * 0.12,
        life: -2 * vy / g * (0.84 + rnd() * 0.24),
        tone: i % 2
      });
    }
    return drops;
  }

  function drawTinyBeads(ctx, m, t, drops) {
    const art = getWaterArt();
    let drawn = 0;
    if (!art || !art.drops || !drops) return drawn;
    for (const d of drops) {
      const age = t - d.birth;
      if (age <= 0 || age >= d.life) continue;
      const y = m.waterY + d.vy * age + 0.5 * d.g * age * age;
      if (y > m.waterY + 0.2) continue;
      const x = d.x + d.vx * age;
      const vy = d.vy + d.g * age;
      const fadeIn = Math.min(1, age / 0.025);
      const fadeOut = Math.min(1, (d.life - age) / 0.14);
      const speed = Math.hypot(d.vx, vy);
      const stretch = 1 + Math.min(0.52, speed / (900 * m.s));
      const w = d.r * 2.60 * stretch;
      const h = d.r * 2.35 / Math.sqrt(stretch);
      ctx.save();
      ctx.globalAlpha = Math.max(0, fadeIn * fadeOut) * 0.98;
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(vy, d.vx));
      ctx.drawImage(art.drops[d.tone % art.drops.length], -w / 2, -h / 2, w, h);
      ctx.restore();
      drawn++;
    }
    return drawn;
  }

  // One continuous water ribbon. A jet is a stream of parcels sharing the same
  // launch velocity: it follows y = y0 + vy*t + 1/2 gt^2, tapers, forms beads,
  // then the drops fly off independently in the particle pass.
  function drawWaterFilament(ctx, art, jet, waterY, s) {
    const age = jet.age;
    if (!(age > 0)) return;
    const fade = Math.pow(clamp(1 - age / jet.life), 0.84);
    const open = smoothstep(0, 0.075, age);
    const steps = Math.max(8, Math.min(28, Math.ceil(age * 20) + 6));
    const base = jet.width, phase = jet.phase || 0;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const tau = age * i / steps;
      const px = jet.x0 + jet.vx * tau;
      const py = jet.y0 + jet.vy * tau + 0.5 * jet.g * tau * tau;
      if (py > waterY + 0.8) break;
      // Surface-tension waves make the stream undulate; the envelope keeps the
      // root anchored and lets the thinning tip wobble more freely.
      const vx = jet.vx, vy = jet.vy + jet.g * tau, sp = Math.hypot(vx, vy) || 1;
      const env = Math.sin(Math.PI * clamp(tau / age)) * base * 0.29;
      const wobble = Math.sin(tau * 18.5 + phase * 2.3) * env + Math.sin(tau * 37 - phase) * env * 0.28;
      pts.push({ x: px - vy / sp * wobble, y: py + vx / sp * wobble, tau });
    }
    if (pts.length < 2) return;
    const n = pts.length - 1;
    const widthAt = (i) => {
      const u = i / Math.max(1, n);
      const taper = Math.pow(1 - u, 0.48);
      const beads = 0.80 + 0.20 * Math.cos(u * Math.PI * 2 * (1.7 + base * 0.09) + phase + age * 0.8);
      const bulb = 0.22 * Math.exp(-Math.pow((u - 0.95) / 0.085, 2));
      return Math.max(0.34 * s, base * (0.34 + 0.78 * taper + bulb) * beads * (0.72 + 0.28 * open));
    };
    const half = new Array(pts.length), nrm = new Array(pts.length);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 1)];
      let tx = b.x - a.x, ty = b.y - a.y;
      const tm = Math.hypot(tx, ty) || 1; tx /= tm; ty /= tm;
      nrm[i] = [-ty, tx];
      half[i] = widthAt(i);
    }
    ctx.save();
    ctx.globalAlpha = fade * open;
    const from = pts[0], to = pts[n];
    const body = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
    body.addColorStop(0, 'rgba(77,148,234,.64)');
    body.addColorStop(0.3, 'rgba(127,193,249,.50)');
    body.addColorStop(0.75, 'rgba(187,229,255,.63)');
    body.addColorStop(1, 'rgba(240,250,255,.88)');
    ctx.fillStyle = body;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], h = half[i], nn = nrm[i];
      const x = p.x + nn[0] * h, y = p.y + nn[1] * h;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i], h = half[i], nn = nrm[i];
      ctx.lineTo(p.x - nn[0] * h, p.y - nn[1] * h);
    }
    ctx.closePath();
    ctx.fill();
    // Soft blue meniscus on both edges, then a narrow sky-white specular line
    // shifted toward the lit edge. All three follow the same ballistic curve.
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(71,137,223,.25)';
    ctx.lineWidth = Math.max(0.4, 0.36 * s);
    ctx.stroke();
    const highlight = new Path2D();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], nn = nrm[i], h = half[i];
      const side = nn[1] > 0 ? 1 : -1;
      const hx = p.x + nn[0] * h * 0.28 * side, hy = p.y + nn[1] * h * 0.28 * side;
      if (i === 0) highlight.moveTo(hx, hy); else highlight.lineTo(hx, hy);
    }
    ctx.strokeStyle = 'rgba(255,255,255,.74)';
    ctx.lineWidth = Math.max(0.55, base * 0.21 * s);
    ctx.stroke(highlight);
    // Rounded, slightly brighter leading head of the filament.
    const tip = pts[n];
    const tipR = Math.max(0.65 * s, half[n] * 1.35);
    const tipGrad = ctx.createRadialGradient(tip.x - tipR * 0.25, tip.y - tipR * 0.28, 0, tip.x, tip.y, tipR);
    tipGrad.addColorStop(0, 'rgba(255,255,255,.94)');
    tipGrad.addColorStop(0.42, 'rgba(207,239,255,.76)');
    tipGrad.addColorStop(0.86, 'rgba(91,164,238,.54)');
    tipGrad.addColorStop(1, 'rgba(46,111,203,.12)');
    ctx.fillStyle = tipGrad;
    ctx.beginPath(); ctx.arc(tip.x, tip.y, tipR, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawWaterDrop(ctx, art, x, y, r, vx, vy, fade, streak, tone) {
    const speed = Math.hypot(vx, vy);
    // Fines are whipped into long threads; larger drops keep their surface
    // tension and stay rounder while dragging a short tail.
    const stretch = 1 + Math.min(2.3, speed / 540) * clamp(4.2 / Math.max(1.2, r), 0.32, 1);
    const h = Math.max(0.52, r * 2.56 / Math.sqrt(stretch));
    const w = Math.max(0.9, r * 2.56 * stretch);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(vy, vx));
    ctx.drawImage(art.drops[tone % art.drops.length], -w / 2, -h / 2, w, h);
    if (streak && speed > 140) {
      const len = Math.min(42, speed * 0.035);
      const tail = ctx.createLinearGradient(-w * 0.2 - len, 0, -w * 0.2, 0);
      tail.addColorStop(0, 'rgba(221,243,255,0)');
      tail.addColorStop(0.62, 'rgba(188,228,255,.26)');
      tail.addColorStop(1, 'rgba(255,255,255,.6)');
      ctx.fillStyle = tail;
      ctx.beginPath(); ctx.ellipse(-w * 0.2 - len * 0.4, 0, len * 0.64, Math.max(0.45, r * 0.34), 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function drawWaterRipple(ctx, x, y, rx, strength, s, big = false) {
    if (!(rx > 0) || strength <= 0.004) return;
    const ry = rx * (big ? 0.132 : 0.105);
    ctx.save();
    // Trough: a broad, low-contrast blue band gives the surface depth.
    ctx.strokeStyle = `rgba(82,145,226,${clamp(strength * (big ? 0.42 : 0.32))})`;
    ctx.lineWidth = s * (big ? 3.2 : 2.1);
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, Math.PI * 0.02, Math.PI * 0.98); ctx.stroke();
    // Bright front-facing crest, a little higher and inside the trough.
    ctx.strokeStyle = `rgba(246,253,255,${clamp(strength * (big ? 0.91 : 0.76))})`;
    ctx.lineWidth = s * (big ? 1.45 : 1.0);
    ctx.beginPath(); ctx.ellipse(x, y - s * 0.85, rx * 0.994, ry * 0.985, 0, Math.PI * 1.06, Math.PI * 1.94); ctx.stroke();
    if (big) {
      // Broken glints on the advancing crest.
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(255,255,255,${clamp(strength * 0.95)})`;
      ctx.lineWidth = s * 1.5;
      for (let i = 0; i < 4; i++) {
        const a0 = Math.PI * (1.15 + i * 0.19), a1 = a0 + 0.045 + 0.02 * i;
        ctx.beginPath(); ctx.ellipse(x, y - s * 0.9, rx * 0.965, ry * 0.95, 0, a0, a1); ctx.stroke();
      }
      ctx.strokeStyle = `rgba(71,134,223,${clamp(strength * 0.38)})`;
      ctx.lineWidth = s * 1.15;
      ctx.beginPath(); ctx.ellipse(x, y + s * 0.25, rx * 0.76, ry * 0.72, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    }
    ctx.restore();
  }

  function drawRings(ctx, m, t, energy) {
    const { s, cx, dx, waterY } = m;
    ctx.save();
    for (const ring of RINGS) {
      const age = t - ring.birth;
      if (age < 0 || age > 2.15) continue;
      const life = clamp(age / 2.15);
      const x0 = ring.side === 0 ? cx - dx * 0.5 : ring.side === 1 ? cx + dx * 0.5 : cx;
      const rr = s * ring.radius + s * (0.55 + 0.45 * ring.strength) * (36 * Math.sqrt(age) + 95 * age);
      const strength = ring.strength * Math.pow(1 - life, 1.23);
      drawWaterRipple(ctx, x0, waterY + 0.6, rr, strength, s, rr > 46 * s);
      if (rr > 46 * s) drawWaterRipple(ctx, x0, waterY + 0.6, rr * 0.72, strength * 0.62, s, false);
    }
    ctx.restore();
  }

  function drawMist(ctx, m, t, energy) {
    const { cx, dx, waterY, s } = m;
    const art = getWaterArt();
    if (!art) return;
    // Head-entry froth: wet air trails up from the left foot of the arch.
    const e = smoothstep(0.48, 1.13, t) * (1 - smoothstep(1.55, 2.8, t));
    if (e > 0.01) {
      const rise = (t - 0.8) * 42;
      for (let i = 0; i < 9; i++) {
        const u = (i - 4) / 4;
        const bx = cx - dx * 0.5 + u * 72 * s + Math.sin(t * 1.6 + i * 2.2) * 17 * s;
        const by = waterY - (20 + Math.abs(u) * 22 + (i % 3) * 12 + Math.max(0, rise) * (0.55 + Math.abs(u) * 0.4)) * s;
        const rx = (54 + (i % 4) * 17) * s;
        waterMistPuff(ctx, art, bx, by, rx, rx * 0.74, e * (0.32 - Math.abs(u) * 0.075), 0, u * 0.55);
        if (i % 2 === 0) waterMistPuff(ctx, art, bx - 10 * s, by - 4 * s, rx * 0.69, rx * 0.48, e * 0.33, 1, -u * 0.3);
      }
      for (let i = 0; i < 4; i++) waterMistPuff(ctx, art, cx - dx * 0.5 + (i - 1.5) * 24 * s, waterY - (8 + clamp(t - 0.9) * 12) * s, (34 + i * 4) * s, 10 * s, e * 0.48, 2, 0);
    }
    // The plunge throws a tall aerated plume; lighter wisps peel off its crown.
    const x = smoothstep(2.93, 3.25, t) * (1 - smoothstep(5.4, 6.6, t));
    if (x > 0.01) {
      const age = Math.max(0, t - 3.04);
      for (let i = 0; i < 15; i++) {
        const u = (i - 7) / 7;
        const ang = -Math.PI * 0.5 + u * 0.95;
        const rr = (26 + age * (24 + Math.abs(u) * 17) + (i % 3) * 9) * s;
        const bx = cx + dx * 0.5 + Math.cos(ang) * rr + u * 22 * s + Math.sin(age * 1.7 + i) * 9 * s;
        const by = waterY + Math.sin(ang) * rr * 0.88 - 10 * s - Math.max(0, age - 0.45) * 18 * s * (0.4 + Math.abs(u));
        const rx = (48 + (i % 5) * 17 + age * 11) * s;
        const fade = x * clamp(1 - age / 3.4);
        waterMistPuff(ctx, art, bx, by, rx, rx * (0.66 + 0.13 * Math.abs(u)), fade * (0.34 - Math.abs(u) * 0.055), i % 3 === 0 ? 2 : 0, u * 0.7 + Math.sin(age * 0.6 + i) * 0.15);
        if (i % 2 === 0) waterMistPuff(ctx, art, bx + 7 * s, by - 4 * s, rx * 0.58, rx * 0.42, fade * 0.44, 1, -u * 0.4);
      }
      // Foam crown clinging to the waterline.
      for (let i = 0; i < 3; i++) {
        const u = (i - 1) * 0.72;
        waterMistPuff(ctx, art, cx + dx * 0.5 + u * 42 * s + Math.sin(age * 2 + i) * 5 * s, waterY - (5 + age * 8) * s, (63 + i * 7 + age * 24) * s, (15 + age * 5) * s, x * clamp(1 - age / 3) * (0.73 - Math.abs(u) * 0.2), 0, u * 0.15);
      }
      ctx.save();
      ctx.globalAlpha = x * clamp(1 - age / 3.6);
      const fw = (125 + age * 58) * s, fh = (27 + age * 10) * s;
      ctx.drawImage(art.foam, cx + dx * 0.5 - fw / 2, waterY - fh * 0.78 - age * 4 * s, fw, fh);
      ctx.restore();
    }
  }

  function drawJets(ctx, m, t) {
    const { cx, dx, waterY, s } = m;
    const art = getWaterArt();
    if (!art) return;
    ctx.save();
    for (let index = 0; index < JETS.length; index++) {
      const jet = JETS[index];
      const age = t - jet.birth;
      if (age < 0 || age > jet.life) continue;
      const originX = cx + (jet.side === 0 ? -dx * 0.5 : dx * 0.5) + jet.jx * s;
      drawWaterFilament(ctx, art, {
        age, life: jet.life, x0: originX, y0: waterY + 1.5 * s,
        vx: jet.vx * s, vy: jet.vy * s, g: jet.g * s,
        width: (jet.width + 0.75) * s, phase: jet.jx * 0.071 + index * 1.37
      }, waterY, s);
    }
    ctx.restore();
  }

  function drawDrops(ctx, m, t, energy) {
    const { cx, dx, waterY, s } = m;
    const xLeft = cx - dx * 0.5, xRight = cx + dx * 0.5;
    const art = getWaterArt();
    if (!art) return;
    // ---- water jets first ----
    drawJets(ctx, m, t);
    // ---- bubbles rise from below the surface ----
    for (const d of DROPS) {
      if (!d.bubble) continue;
      const age = t - d.birth;
      if (age < 0 || age > d.life) continue;
      const life = age / d.life;
      const x0 = (d.side === 0 ? xLeft : xRight) + d.jx * s + d.vx * s * age + Math.sin(d.phase + age * 8) * 2.5 * s;
      const y0 = waterY - (7 + age * -d.vy) * s;
      const alpha = Math.min(1, age / 0.08) * (1 - smoothstep(0.7, 1, life));
      ctx.save();
      ctx.globalAlpha = alpha;
      const bw = d.r * s * (96 / 36);
      ctx.drawImage(art.bubbles, x0 - bw / 2, y0 - bw / 2, bw, bw);
      ctx.restore();
    }
    // ---- flying droplets: translucent bodies, glowing caustics, stretched by speed ----
    for (const d of DROPS) {
      if (d.bubble || d.star) continue;
      const age = t - d.birth;
      if (age < 0 || age > d.life) continue;
      const origin = (d.side === 0 ? xLeft : xRight) + d.jx * s;
      const vx = d.vx * s, vy = d.vy * s;
      const g = GRAVITY * s;
      const x = origin + vx * age;
      const y = waterY + vy * age + 0.5 * g * age * age;
      if (y > waterY + 1.2 || y < -30) continue;
      const life = age / d.life;
      const fade = Math.min(1, age / 0.035) * (1 - smoothstep(0.70, 1, life));
      if (fade <= 0.01) continue;
      const vyy = vy + g * age;
      const speed = Math.hypot(vx, vyy);
      const tone = Math.abs(Math.floor(d.jx * 0.37 + d.birth * 71 + d.r * 13)) % art.drops.length;
      const settle = 1 - 0.25 * Math.pow(life, 3);
      drawWaterDrop(ctx, art, x, y, d.r * s * settle, vx, vyy, fade, d.streak, tone);
    }
  }

  function drawSparkles(ctx, m, t, clock, energy) {
    if (energy > 0.05) {
      for (const sp of SPARKS) {
        const tw = 0.5 + 0.5 * Math.sin(clock * sp.speed + sp.phase);
        if (tw < 0.22) continue;
        const c = pathPoint(m, sp.p);
        const mag = Math.hypot(c.tx, c.ty);
        const nx = c.ty / mag, ny = -c.tx / mag;
        const off = m.W ? m.W : 88 * m.s;
        const x = c.x + nx * sp.offset * off * sp.side;
        const y = c.y + ny * sp.offset * off * sp.side;
        if (y < -12 || y > m.waterY) continue;
        const r = sp.size * m.s * (0.6 + 0.55 * tw) * energy;
        const rot = sp.diamond ? clock * 0.45 + sp.phase : Math.sin(clock * 1.2 + sp.phase) * 0.14;
        drawStar(ctx, x, y, r, sp.color, rot, true);
      }
    }
  }

  function drawSurface(ctx, m, t, clock, energy) {
    const { s, waterY, cardLeft, cardRight, w } = m;
    const left = Math.max(2, cardLeft + 4 * s);
    const right = Math.min(w - 2, cardRight - 4 * s);
    const width = right - left;
    if (width < 30) return;
    const grad = ctx.createLinearGradient(left, 0, right, 0);
    const a = 0.72 + 0.28 * energy;
    grad.addColorStop(0, 'rgba(123,141,224,0)');
    grad.addColorStop(0.08, `rgba(123,141,224,${0.42 * a})`);
    grad.addColorStop(0.28, `rgba(108,132,216,${0.68 * a})`);
    grad.addColorStop(0.5, `rgba(228,233,251,${0.86 * a})`);
    grad.addColorStop(0.7, `rgba(108,132,216,${0.68 * a})`);
    grad.addColorStop(0.93, `rgba(155,180,242,${0.42 * a})`);
    grad.addColorStop(1, 'rgba(155,180,242,0)');
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(112,145,232,.50)';
    ctx.shadowBlur = s * (11 + energy * 10);
    ctx.strokeStyle = grad;
    ctx.lineWidth = s * (3.0 + energy * 1.35);
    ctx.beginPath();
    const step = 3;
    for (let x = left; x <= right; x += step) {
      const u = (x - left) / width;
      const env = Math.sin(Math.PI * u);
      const y = waterY - 0.7 + s * (
        Math.sin(x * 0.032 / s + clock * 1.45) * 1.05 +
        Math.sin(x * 0.079 / s - clock * 2.05) * 0.55 +
        Math.sin(x * 0.181 / s + clock * 3.1) * 0.21
      ) * (0.48 + 0.52 * env) * (1 + 0.5 * energy);
      if (x === left) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // fine bright crest line
    ctx.shadowBlur = s * 5;
    ctx.strokeStyle = `rgba(238,242,255,${0.74 + 0.2 * energy})`;
    ctx.lineWidth = s * 1.05;
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Moving specular glints on the crest: thin lens highlights rather than
    // cartoon stars, so they sit naturally on the disturbed water.
    const glints = 9;
    for (let i = 0; i < glints; i++) {
      const u = (i + 0.5 + 0.38 * Math.sin(clock * 0.42 + i * 2.1)) / glints;
      const x = lerp(left + 18 * s, right - 18 * s, u);
      const pulse = 0.5 + 0.5 * Math.sin(clock * (1.25 + i * 0.17) + i * 1.8);
      if (pulse < 0.26) continue;
      const yy = waterY - s * (3.2 + 2.6 * pulse + 2 * energy * pulse);
      const rr = s * (7 + 10 * pulse + 5 * energy) * (0.55 + 0.45 * Math.sin(Math.PI * u));
      ctx.save();
      ctx.translate(x, yy);
      ctx.rotate(Math.sin(clock * 0.8 + i * 1.7) * 0.12);
      ctx.globalAlpha = (0.34 + 0.5 * pulse) * (0.45 + 0.55 * Math.sin(Math.PI * u));
      ctx.fillStyle = 'rgba(75,145,232,.5)';
      ctx.beginPath(); ctx.ellipse(0, s * 1.1, rr, rr * 0.21, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.95)';
      ctx.beginPath(); ctx.ellipse(-rr * 0.1, -s * 0.3, rr * 0.82, rr * 0.115, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(234,249,255,.78)';
      ctx.beginPath(); ctx.ellipse(rr * 0.34, s * 0.25, rr * 0.34, rr * 0.085, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
    // Tiny out-of-focus suspended droplets catching the light above the water.
    for (const mot of MOTES) {
      const tw = 0.5 + 0.5 * Math.sin(clock * mot.speed + mot.phase);
      if (tw < 0.35) continue;
      const x = lerp(left + 14 * s, right - 14 * s, mot.fx) + Math.sin(clock * 0.6 + mot.phase) * 3 * s;
      const y = waterY - s * (mot.rise + 2.6 * Math.sin(clock * 0.9 + mot.phase) + 4 * tw);
      const mr = mot.size * s * (1.1 + 0.6 * tw);
      ctx.globalAlpha = tw * (0.34 + 0.22 * energy);
      const mg = ctx.createRadialGradient(x - mr * 0.3, y - mr * 0.35, 0, x, y, mr);
      mg.addColorStop(0, 'rgba(255,255,255,.9)');
      mg.addColorStop(0.45, 'rgba(194,228,255,.52)');
      mg.addColorStop(1, 'rgba(102,167,241,0)');
      ctx.fillStyle = mg;
      ctx.beginPath(); ctx.arc(x, y, mr, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // The whale — tail, dorsal fin, pectoral wing, cel-shaded body
  // ---------------------------------------------------------------------------
  function drawFlukes(ctx, m, spine, t, energy) {
    const s = m.bs;
    const tail = spine.pts[spine.N];
    const Ax = -tail.tx, Ay = -tail.ty;           // toward the tail tip
    const Dx = tail.nx, Dy = tail.ny;             // dorsal
    // root slightly inside the body
    const rx = tail.x + Ax * 2 * s, ry = tail.y + Ay * 2 * s;
    const local = (a, d) => [rx + Ax * a * s + Dx * d * s, ry + Ay * a * s + Dy * d * s];
    const wiggle = Math.sin(t * 3 + 0.4) * 0.045 * energy;
    const rot = (a, d) => {
      const ca = Math.cos(wiggle), sa = Math.sin(wiggle);
      return [a * ca - d * sa, a * sa + d * ca];
    };
    const p = (a, d) => {
      const r = rot(a, d);
      return local(r[0], r[1]);
    };
    ctx.save();
    // Canvas.currentPath is NOT part of save()/restore(). Keep the closed fin
    // silhouette in a Path2D so the luminous rim and ink are stroked on the
    // actual outline, never on the last inner ray left behind by the clip pass.
    const outline = new Path2D();
    outline.moveTo(...local(0, 15));
    outline.bezierCurveTo(...p(24, 41), ...p(62, 88), ...p(116, 132));
    outline.bezierCurveTo(...p(120, 116), ...p(108, 92), ...p(92, 68));
    outline.bezierCurveTo(...p(74, 44), ...p(48, 23), ...p(29, 3));
    outline.lineTo(...p(29, -3));
    outline.bezierCurveTo(...p(48, -23), ...p(74, -44), ...p(92, -68));
    outline.bezierCurveTo(...p(108, -92), ...p(120, -116), ...p(116, -132));
    outline.bezierCurveTo(...p(62, -88), ...p(24, -41), ...local(0, -15));
    outline.closePath();
    const tipA = p(113, 124), tipB = p(113, -124);
    const g = ctx.createLinearGradient(rx, ry, (tipA[0] + tipB[0]) / 2, (tipA[1] + tipB[1]) / 2);
    g.addColorStop(0, '#2F4BB5');
    g.addColorStop(0.38, '#4A72D4');
    g.addColorStop(0.72, '#6A97E5');
    g.addColorStop(1, '#C9D4F6');
    ctx.fillStyle = g;
    ctx.fill(outline);
    // inner flowing rays of the tail veil
    ctx.save();
    ctx.clip(outline);
    for (let side = -1; side <= 1; side += 2) {
      for (let k = 0; k < 4; k++) {
        const f = 0.3 + k * 0.17;
        ctx.beginPath();
        ctx.moveTo(...local(6, 8 * side));
        ctx.bezierCurveTo(...p(36, 22 * side), ...p(70, 73 * f * side), ...p(113, 130 * f * side));
        ctx.strokeStyle = `rgba(228,233,251,${0.22 + 0.14 * (1 - k / 4)})`;
        ctx.lineWidth = s * (1.9 - k * 0.3);
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(...local(12, 19 * side));
      ctx.bezierCurveTo(...p(36, 32 * side), ...p(68, 66 * side), ...p(108, 110 * side));
      ctx.strokeStyle = 'rgba(238,242,255,.52)';
      ctx.lineWidth = s * 2.1;
      ctx.stroke();
    }
    ctx.restore();
    // crisp halo + ink outline
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(238,242,255,.88)';
    ctx.lineWidth = s * 9.2;
    ctx.stroke(outline);
    ctx.strokeStyle = '#141C52';
    ctx.lineWidth = s * 4.8;
    ctx.stroke(outline);
    ctx.restore();
  }

  function drawDorsal(ctx, m, spine, t) {
    const s = m.bs;
    const fq = 0.674;
    const fr = fq * spine.N, fi = Math.floor(fr), ff = fr - fi;
    const a0 = spine.pts[fi], a1 = spine.pts[Math.min(spine.N, fi + 1)];
    const bx = lerp(a0.topX, a1.topX, ff), by = lerp(a0.topY, a1.topY, ff);
    const Tx = -a0.tx, Ty = -a0.ty;            // toward tail
    const Dx = a0.nx, Dy = a0.ny;
    const P = (ax, d) => [bx + Tx * ax * s + Dx * d * s, by + Ty * ax * s + Dy * d * s];
    ctx.save();
    const outline = new Path2D();
    outline.moveTo(...P(-34, -12));
    outline.bezierCurveTo(...P(-25, 13), ...P(-5, 38), ...P(22, 64));
    outline.bezierCurveTo(...P(32, 52), ...P(46, 29), ...P(64, 14));
    outline.lineTo(...P(48, -12));
    outline.closePath();
    const tip = P(22, 62);
    const g = ctx.createLinearGradient(bx, by, tip[0], tip[1]);
    g.addColorStop(0, '#2F4BB5');
    g.addColorStop(0.58, '#4A72D4');
    g.addColorStop(1, '#6A97E5');
    ctx.fillStyle = g;
    ctx.fill(outline);
    ctx.save();
    ctx.clip(outline);
    ctx.beginPath();
    ctx.moveTo(...P(-24, 10));
    ctx.bezierCurveTo(...P(-10, 32), ...P(5, 50), ...P(23, 61));
    ctx.strokeStyle = 'rgba(228,233,251,.55)';
    ctx.lineWidth = s * 2.1;
    ctx.stroke();
    ctx.restore();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(238,242,255,.88)';
    ctx.lineWidth = s * 8.6;
    ctx.stroke(outline);
    ctx.strokeStyle = '#141C52';
    ctx.lineWidth = s * 4.6;
    ctx.stroke(outline);
    ctx.restore();
  }

  function drawPectoral(ctx, m, spine, t, energy) {
    const s = m.bs;
    const fq = 0.258;
    const fr = fq * spine.N, fi = Math.floor(fr), ff = fr - fi;
    const a0 = spine.pts[fi], a1 = spine.pts[Math.min(spine.N, fi + 1)];
    const ax = lerp(a0.botX, a1.botX, ff), ay = lerp(a0.botY, a1.botY, ff);
    // hang toward the belly, sweep back toward the tail, and flutter in flight
    const flap = Math.sin(t * 5.2 + 0.4) * 0.085 * (0.4 + 0.6 * energy) + 0.06;
    let vx = -a0.nx * 0.95 - a0.tx * 0.42;
    let vy = -a0.ny * 0.95 - a0.ty * 0.42;
    const vl = Math.hypot(vx, vy); vx /= vl; vy /= vl;
    const cf = Math.cos(flap), sf = Math.sin(flap);
    const dirx = vx * cf - vy * sf, diry = vx * sf + vy * cf;
    const px = -diry, py = dirx; // chord normal
    const L = 228 * s;
    const rootX = ax - dirx * 24 * s, rootY = ay - diry * 24 * s;
    const top = [], bot = [];
    const NU = 30;
    for (let i = 0; i <= NU; i++) {
      const u = i / NU;
      const along = -24 * s + L * u;
      const sweep = 30 * s * u * u + 18 * s * Math.sin(u * Math.PI);
      const cx = rootX + dirx * along + a0.tx * sweep;
      const cy = rootY + diry * along + a0.ty * sweep;
      const bumps = Math.pow(Math.abs(Math.sin(u * Math.PI * 7.5)), 1.8) * 3.0 * s;
      const half = s * (15 * Math.pow(1 - u, 0.9) + 25 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.86)), 0.9) + 0.4);
      top.push([cx + px * (half + bumps), cy + py * (half + bumps)]);
      bot.push([cx - px * half, cy - py * half]);
    }
    ctx.save();
    const outline = new Path2D();
    outline.moveTo(top[0][0], top[0][1]);
    for (let i = 1; i <= NU; i++) outline.lineTo(top[i][0], top[i][1]);
    // rounded tip
    outline.quadraticCurveTo(
      rootX + dirx * (L + 12 * s) + a0.tx * (46 * s),
      rootY + diry * (L + 12 * s) + a0.ty * (46 * s),
      bot[NU][0], bot[NU][1]);
    for (let i = NU - 1; i >= 0; i--) outline.lineTo(bot[i][0], bot[i][1]);
    outline.closePath();
    const g = ctx.createLinearGradient(rootX, rootY, rootX + dirx * L, rootY + diry * L);
    g.addColorStop(0, '#2F4BB5');
    g.addColorStop(0.22, '#4A72D4');
    g.addColorStop(0.48, '#5A85DF');
    g.addColorStop(0.73, '#6A97E5');
    g.addColorStop(0.92, '#C9D4F6');
    g.addColorStop(1, '#EEF1FD');
    ctx.fillStyle = g;
    ctx.fill(outline);
    ctx.save();
    ctx.clip(outline);
    // white underside glow toward the tip
    ctx.beginPath();
    for (let i = 0; i <= NU; i++) {
      const u = i / NU;
      const f = 0.18 + 0.62 * Math.sin(Math.PI * u);
      const xx = lerp(bot[i][0], top[i][0], f), yy = lerp(bot[i][1], top[i][1], f);
      if (i === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
    }
    for (let i = NU; i >= 0; i--) ctx.lineTo(top[i][0], top[i][1]);
    ctx.closePath();
    const g2 = ctx.createLinearGradient(rootX, rootY, rootX + dirx * L, rootY + diry * L);
    g2.addColorStop(0, 'rgba(201,212,246,.08)');
    g2.addColorStop(0.4, 'rgba(228,233,251,.28)');
    g2.addColorStop(0.8, 'rgba(238,242,255,.55)');
    g2.addColorStop(1, 'rgba(255,255,255,.8)');
    ctx.fillStyle = g2;
    ctx.fill();
    // lengthwise cel ribs
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      for (let i = 0; i <= NU; i++) {
        const u = i / NU;
        const along = -24 * s + L * u * 0.94;
        const sweep = 30 * s * u * u + 18 * s * Math.sin(u * Math.PI);
        const cx = rootX + dirx * along + a0.tx * sweep + px * k * s * (5 + 9 * Math.sin(Math.PI * u));
        const cy = rootY + diry * along + a0.ty * sweep + py * k * s * (5 + 9 * Math.sin(Math.PI * u));
        if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
      }
      ctx.strokeStyle = k === 0 ? 'rgba(238,242,255,.62)' : 'rgba(34,46,112,.24)';
      ctx.lineWidth = s * (k === 0 ? 2.1 : 1.25);
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(238,242,255,.90)';
    ctx.lineWidth = s * 8.8;
    ctx.stroke(outline);
    ctx.strokeStyle = '#141C52';
    ctx.lineWidth = s * 4.6;
    ctx.stroke(outline);
    ctx.restore();
  }

  function bodyPath(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0].topX, pts[0].topY);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].topX, pts[i].topY);
    for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i].botX, pts[i].botY);
    ctx.closePath();
  }

  function drawBody(ctx, m, spine, t, energy, mouthOpen) {
    mouthOpen = clamp(mouthOpen || 0);
    const s = m.bs;
    const pts = spine.pts, N = spine.N;
    let yMin = Infinity, yMax = -Infinity, xMin = Infinity, xMax = -Infinity;
    for (const p of pts) {
      yMin = Math.min(yMin, p.topY, p.botY); yMax = Math.max(yMax, p.topY, p.botY);
      xMin = Math.min(xMin, p.topX, p.botX); xMax = Math.max(xMax, p.topX, p.botX);
    }
    const path = new Path2D();
    path.moveTo(pts[0].topX, pts[0].topY);
    for (let i = 1; i <= N; i++) path.lineTo(pts[i].topX, pts[i].topY);
    for (let i = N; i >= 0; i--) path.lineTo(pts[i].botX, pts[i].botY);
    path.closePath();

    // DSH-GO WhaleColours (light): indigo-back → periwinkle → lavender belly
    const g = ctx.createLinearGradient(0, yMin, 0, yMax);
    g.addColorStop(0.0, '#2F4BB5');
    g.addColorStop(0.24, '#3D5FC9');
    g.addColorStop(0.48, '#4A72D4');
    g.addColorStop(0.68, '#5A84DD');
    g.addColorStop(0.8, '#6A97E5');
    g.addColorStop(0.88, '#A0BBF7');
    g.addColorStop(0.94, '#DCE3FB');
    g.addColorStop(0.985, '#EEF1FD');
    g.addColorStop(1, '#F5F6FF');
    // soft DSH-GO glow behind the silhouette
    ctx.save();
    ctx.shadowColor = 'rgba(112,145,232,.40)';
    ctx.shadowBlur = s * (19 + 8 * energy);
    ctx.fillStyle = g;
    ctx.fill(path);
    ctx.restore();
    ctx.fillStyle = g;
    ctx.fill(path);

    // ---- clipped internal painting ----
    ctx.save();
    ctx.clip(path);

    // luminous cool belly plate
    ctx.beginPath();
    for (let i = Math.round(0.055 * N); i <= Math.round(0.84 * N); i++) {
      const p = pts[i];
      const f = 0.2;
      const xx = lerp(p.x, p.botX, f), yy = lerp(p.y, p.botY, f);
      if (i === Math.round(0.055 * N)) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
    }
    for (let i = Math.round(0.84 * N); i >= Math.round(0.055 * N); i--) ctx.lineTo(pts[i].botX, pts[i].botY);
    ctx.closePath();
    const bg = ctx.createLinearGradient(0, yMin + (yMax - yMin) * 0.5, 0, yMax);
    bg.addColorStop(0, 'rgba(228,233,251,.0)');
    bg.addColorStop(0.38, 'rgba(201,212,246,.32)');
    bg.addColorStop(0.72, 'rgba(228,233,251,.74)');
    bg.addColorStop(1, 'rgba(238,241,253,.95)');
    ctx.fillStyle = bg;
    ctx.fill();

    // deep ultramarine cast shadow just inside the ventral rim
    ctx.beginPath();
    for (let i = Math.round(0.09 * N); i <= Math.round(0.985 * N); i++) {
      const p = pts[i];
      const k = lerp(0.87, 0.99, clamp((i / N - 0.09) / 0.9));
      if (i === Math.round(0.09 * N)) ctx.moveTo(p.botX, p.botY);
      ctx.lineTo(lerp(p.x, p.botX, k), lerp(p.y, p.botY, k));
    }
    for (let i = Math.round(0.985 * N); i >= Math.round(0.09 * N); i--) ctx.lineTo(pts[i].botX, pts[i].botY);
    ctx.closePath();
    ctx.fillStyle = 'rgba(34,46,112,.22)';
    ctx.fill();

    // ventral throat pleats — the signature of a humpback
    const pleatFactors = [0.23, 0.36, 0.49, 0.62, 0.75, 0.87];
    for (let k = 0; k < pleatFactors.length; k++) {
      const f = pleatFactors[k];
      const i0 = Math.round(lerp(0.07, 0.135, k / pleatFactors.length) * N);
      const i1 = Math.round(lerp(0.79, 0.65, k / pleatFactors.length) * N);
      ctx.beginPath();
      for (let i = i0; i <= i1; i++) {
        const p = pts[i];
        const xx = lerp(p.x, p.botX, f), yy = lerp(p.y, p.botY, f);
        if (i === i0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
      }
      const lw = s * (2.0 - k * 0.22);
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(70,92,188,${0.46 - k * 0.03})`;
      ctx.lineWidth = lw + s * 1.2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(238,242,255,.68)';
      ctx.lineWidth = lw * 0.48;
      ctx.stroke();
    }

    // big glossy periwinkle crescent on the back (anime hair-highlight equivalent)
    const from = Math.round(0.105 * N), to = Math.round(0.56 * N);
    ctx.beginPath();
    for (let i = from; i <= to; i++) {
      const p = pts[i];
      if (i === from) ctx.moveTo(p.topX, p.topY); else ctx.lineTo(p.topX, p.topY);
    }
    for (let i = to; i >= from; i--) {
      const p = pts[i];
      const k = lerp(0.84, 0.52, Math.pow((i - from) / (to - from), 1.6));
      ctx.lineTo(lerp(p.x, p.topX, k), lerp(p.y, p.topY, k));
    }
    ctx.closePath();
    const hg = ctx.createLinearGradient(xMin, yMin, xMax, yMin + (yMax - yMin) * 0.35);
    hg.addColorStop(0, 'rgba(228,233,251,.04)');
    hg.addColorStop(0.28, 'rgba(160,187,247,.40)');
    hg.addColorStop(0.54, 'rgba(238,242,255,.52)');
    hg.addColorStop(0.72, 'rgba(201,212,246,.32)');
    hg.addColorStop(1, 'rgba(228,233,251,.02)');
    ctx.fillStyle = hg;
    ctx.fill();

    // sharp inner specular ribbon
    ctx.beginPath();
    for (let i = Math.round(0.14 * N); i <= Math.round(0.44 * N); i++) {
      const p = pts[i];
      const k = lerp(0.78, 0.9, Math.sin((i / N - 0.14) / 0.3 * Math.PI));
      const xx = lerp(p.x, p.topX, k), yy = lerp(p.y, p.topY, k);
      if (i === Math.round(0.14 * N)) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
    }
    ctx.strokeStyle = 'rgba(238,242,255,.88)';
    ctx.lineWidth = s * 3.3;
    ctx.lineCap = 'round';
    ctx.stroke();

    // secondary bounce-light on the flank
    ctx.beginPath();
    for (let i = Math.round(0.27 * N); i <= Math.round(0.6 * N); i++) {
      const p = pts[i];
      const k = lerp(0.38, 0.25, (i - 0.27 * N) / (0.33 * N));
      const xx = lerp(p.x, p.topX, k), yy = lerp(p.y, p.topY, k);
      if (i === Math.round(0.27 * N)) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
    }
    ctx.strokeStyle = 'rgba(160,187,247,.38)';
    ctx.lineWidth = s * 4.8;
    ctx.stroke();

    // a constellation of painted light freckles along the flank
    const freckles = [
      [0.305, 0.42, 3.4], [0.335, 0.36, 1.8], [0.352, 0.46, 2.2], [0.386, 0.41, 3.0],
      [0.407, 0.51, 1.7], [0.435, 0.39, 2.1], [0.467, 0.45, 2.8], [0.5, 0.5, 1.5],
      [0.55, 0.44, 2.3], [0.58, 0.49, 1.35], [0.245, 0.37, 1.6]
    ];
    for (const [fq, fk, fr] of freckles) {
      const p = pts[Math.round(fq * N)];
      const xx = lerp(p.x, p.topX, fk), yy = lerp(p.y, p.topY, fk);
      ctx.beginPath();
      ctx.ellipse(xx, yy, s * fr * 1.3, s * fr * 0.8, Math.atan2(p.topY - p.y, p.topX - p.x), 0, TAU);
      ctx.fillStyle = 'rgba(238,242,255,.68)';
      ctx.fill();
    }

    // mouth curve + eye + cheek sparkle
    const eyeI = Math.round(0.116 * N);
    const ep = pts[eyeI];
    const eyeX = ep.x - ep.nx * ep.wV * 0.12 + ep.tx * 4 * s;
    const eyeY = ep.y - ep.ny * ep.wV * 0.12 + ep.ty * 4 * s;
    ctx.save();
    ctx.translate(eyeX, eyeY);
    ctx.rotate(Math.atan2(ep.ty, ep.tx));
    // pale cheek behind the eye
    const cheek = ctx.createRadialGradient(0, 0, 0, 0, 0, 22 * s);
    cheek.addColorStop(0, 'rgba(228,233,251,.78)');
    cheek.addColorStop(1, 'rgba(201,212,246,0)');
    ctx.fillStyle = cheek;
    ctx.beginPath(); ctx.ellipse(0, 2 * s, 23 * s, 15 * s, 0, 0, TAU); ctx.fill();
    // eye almond
    ctx.beginPath();
    ctx.moveTo(-10.5 * s, 1 * s);
    ctx.quadraticCurveTo(-1 * s, -9 * s, 9 * s, -2 * s);
    ctx.quadraticCurveTo(4 * s, 6 * s, -10.5 * s, 1 * s);
    ctx.closePath();
    ctx.fillStyle = '#141C52';
    ctx.fill();
    ctx.strokeStyle = '#0F1640';
    ctx.lineWidth = 1.6 * s;
    ctx.stroke();
    // iris reflection: periwinkle crescent and white pin-point
    ctx.beginPath();
    ctx.ellipse(-1.3 * s, 1 * s, 3.2 * s, 3.9 * s, 0, 0, TAU);
    ctx.fillStyle = '#6A97E5';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0.6 * s, 0.8 * s, 1.9 * s, 2.9 * s, 0, 0, TAU);
    ctx.fillStyle = '#141C52';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-3.1 * s, -1.6 * s, 1.55 * s, 0, TAU);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    // proud eyelid stroke
    ctx.beginPath();
    ctx.moveTo(-13 * s, 0);
    ctx.quadraticCurveTo(-2 * s, -11 * s, 11.5 * s, -3.8 * s);
    ctx.strokeStyle = '#141C52';
    ctx.lineWidth = 2.4 * s;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();

    // Mouth: at rest this is the long graceful smile from the snout; during a
    // feeding strike the lower jaw drops toward the pale ventral side, exposing
    // a warm berry-coloured throat and a small coral tongue. It closes again as
    // the fish is swallowed. Both lips meet at the snout and at the old corner,
    // so the silhouette and ink contour never change.
    const mouthPts = (count, bellyDip) => {
      const out = [];
      for (let i = 0; i <= count; i++) {
        const u = i / count;
        const q = lerp(0.008, 0.142, u);
        // Interpolate the spine: rounding to one of the 92 stations leaves
        // visible stair-steps along an open, filled jaw.
        const fq = clamp(q * N, 0, N - 1), i0 = Math.floor(fq), k = fq - i0;
        const a = pts[i0], b = pts[i0 + 1];
        const px = lerp(a.x, b.x, k), py = lerp(a.y, b.y, k);
        const bx = lerp(a.botX, b.botX, k), by = lerp(a.botY, b.botY, k);
        const dip = 0.175 - 0.085 * Math.sin(u * Math.PI) + bellyDip(u);
        out.push({ x: lerp(px, bx, dip), y: lerp(py, by, dip) });
      }
      return out;
    };
    const strokeMouth = (list) => {
      ctx.beginPath();
      for (let i = 0; i < list.length; i++) {
        if (i === 0) ctx.moveTo(list[i].x, list[i].y); else ctx.lineTo(list[i].x, list[i].y);
      }
      ctx.stroke();
    };
    if (mouthOpen > 0.006) {
      const opening = mouthOpen;
      const upperLip = mouthPts(28, () => 0);
      const lowerLip = mouthPts(28, (u) => opening * 0.72 * Math.pow(Math.sin(u * Math.PI), 0.82));
      ctx.save();
      // dark, wet mouth cavity between the two jaws
      ctx.beginPath();
      ctx.moveTo(upperLip[0].x, upperLip[0].y);
      for (let i = 1; i < upperLip.length; i++) ctx.lineTo(upperLip[i].x, upperLip[i].y);
      for (let i = lowerLip.length - 1; i >= 0; i--) ctx.lineTo(lowerLip[i].x, lowerLip[i].y);
      ctx.closePath();
      const mid = Math.floor(upperLip.length * 0.5);
      const throat = ctx.createLinearGradient(upperLip[mid].x, upperLip[mid].y, lowerLip[mid].x, lowerLip[mid].y);
      throat.addColorStop(0, '#1A153F');
      throat.addColorStop(0.32, '#321944');
      throat.addColorStop(0.62, '#682747');
      throat.addColorStop(0.88, '#A74760');
      throat.addColorStop(1, '#CF6C7F');
      ctx.fillStyle = throat;
      ctx.fill();
      // soft inner shading: darkest just under the upper lip, warm bounce below
      ctx.save();
      ctx.clip();
      const shade = ctx.createRadialGradient(upperLip[mid].x, upperLip[mid].y, 0, upperLip[mid].x, upperLip[mid].y, 23 * s);
      shade.addColorStop(0, `rgba(12,10,40,${(0.55 * opening).toFixed(3)})`);
      shade.addColorStop(1, 'rgba(12,10,40,0)');
      ctx.fillStyle = shade;
      ctx.fillRect(xMin, yMin, xMax - xMin, yMax - yMin);
      // rounded tongue nestled on the floor of the mouth
      const tp = pts[Math.round(0.079 * N)];
      const gv = 0.175 - 0.085 * Math.sin(((0.079 - 0.008) / 0.134) * Math.PI) +
        opening * 0.42 * Math.pow(Math.sin(((0.079 - 0.008) / 0.134) * Math.PI), 0.82);
      const tx = lerp(tp.x, tp.botX, gv), ty = lerp(tp.y, tp.botY, gv);
      const ta = Math.atan2(tp.ty, tp.tx);
      const rx = 18.5 * s * (0.76 + 0.24 * opening);
      const ry = 6.3 * s * Math.pow(opening, 0.62);
      const tongue = ctx.createRadialGradient(tx + 4 * s, ty + 1.3 * s, 0.4 * s, tx, ty, rx * 1.2);
      tongue.addColorStop(0, '#FFD3D6');
      tongue.addColorStop(0.34, '#F6A3B2');
      tongue.addColorStop(0.76, '#DA718E');
      tongue.addColorStop(1, '#B34D73');
      ctx.beginPath();
      ctx.ellipse(tx, ty, rx, ry, ta, 0, TAU);
      ctx.fillStyle = tongue;
      ctx.fill();
      ctx.strokeStyle = 'rgba(102,35,74,.42)';
      ctx.lineWidth = 0.9 * s;
      ctx.stroke();
      // small wet highlight on the tongue
      ctx.beginPath();
      ctx.ellipse(tx + 3.3 * s * Math.cos(ta) - 1.1 * s * Math.sin(ta),
        ty + 3.3 * s * Math.sin(ta) + 1.1 * s * Math.cos(ta), rx * 0.42, ry * 0.24, ta - 0.08, 0, TAU);
      ctx.fillStyle = `rgba(255,236,235,${(0.54 * opening).toFixed(3)})`;
      ctx.fill();
      ctx.restore();
      // inked upper and lower lips
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(26,28,82,.96)';
      ctx.lineWidth = s * (2.1 + 0.45 * opening);
      strokeMouth(upperLip);
      ctx.strokeStyle = '#171B50';
      ctx.lineWidth = s * (2.0 + 0.75 * opening);
      strokeMouth(lowerLip);
      ctx.restore();
    } else {
      const rest = mouthPts(18, () => 0);
      ctx.strokeStyle = 'rgba(34,46,112,.86)';
      ctx.lineWidth = s * 2.0;
      ctx.lineCap = 'round';
      strokeMouth(rest);
    }
    // tiny upturned smile at the corner
    {
      const p = pts[Math.round(0.142 * N)];
      const xx = lerp(p.x, p.botX, 0.175), yy = lerp(p.y, p.botY, 0.175);
      ctx.beginPath();
      ctx.arc(xx, yy - 1.4 * s, 3.2 * s, 0.1 * Math.PI, 0.85 * Math.PI);
      ctx.strokeStyle = 'rgba(34,46,112,.8)';
      ctx.lineWidth = s * 1.7;
      ctx.stroke();
    }

    // bright rim highlight on the very top of the head
    ctx.beginPath();
    for (let i = Math.round(0.022 * N); i <= Math.round(0.095 * N); i++) {
      const p = pts[i];
      const k = 0.87;
      const xx = lerp(p.x, p.topX, k), yy = lerp(p.y, p.topY, k);
      if (i === Math.round(0.022 * N)) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
    }
    ctx.strokeStyle = 'rgba(228,233,251,.8)';
    ctx.lineWidth = s * 2.4;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore(); // end clipped painting

    // white outer halo, then rich ink contour
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(238,242,255,.94)';
    ctx.lineWidth = s * 10.4;
    ctx.stroke(path);
    ctx.shadowColor = 'rgba(112,145,232,.42)';
    ctx.shadowBlur = 7 * s;
    ctx.strokeStyle = '#141C52';
    ctx.lineWidth = s * 5.3;
    ctx.stroke(path);
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Feeding film: a lobbed fish follows its real ballistic path, the whale's
  // mouth meets that exact point, then the whole animal falls under gravity.
  // ---------------------------------------------------------------------------
  const FEED_GRAVITY = 300;
  const FALL_ACCEL = (P_END - P_PEAK) / (0.5 * Math.pow(BREACH / 2, 2));

  function autonomousHead(t) {
    if (t <= BREACH / 2) return P_START + (P_PEAK - P_START) * easeInOut(t / (BREACH / 2));
    // On the way down the head obeys a quadratic free-fall law. In particular
    // its speed keeps increasing through the waterline: no terminal easing,
    // no last-moment pause while the tail slides under.
    return P_PEAK + 0.5 * FALL_ACCEL * Math.pow(t - BREACH / 2, 2);
  }

  // A seeded, variable-direction feeding flight. The fish is a ballistic body
  // solved *backwards* from the mouth's real point on the whale's parabolic
  // path, so whichever direction is chosen the catch is an exact contact.
  function makeRealFeedPlan(measured, item, whaleScale) {
    const fm = Object.assign({}, measured);
    const suppliedSeed = Number(item && item.seed);
    const seed = Number.isFinite(suppliedSeed) ? suppliedSeed >>> 0 : (Date.now() ^ 0x51A7E) >>> 0;
    const variantIndex = fishVariantIndex(seed);
    const variant = FISH_VARIANTS[variantIndex];
    const fishScale = variant.fishScale;
    const whaleFactor = variant.whaleFactor;
    const heightFactor = fishHeightFactor(seed);
    const s = fm.s;
    const nominalH = 420 * s * whaleScale * whaleFactor;
    fm.bs = s * whaleScale * whaleFactor;
    fm.W = 88 * s;
    fm.H = Math.min(nominalH * heightFactor, Math.max(24, fm.waterY - 118 * s));
    const rnd = mulberry32(seed ^ 0x9E3779B9);
    const preferredSide = rnd() < 0.5 ? -1 : 1;
    const reach = 0.94 + rnd() * 0.14;
    const fullDx = 700 * s * whaleScale * whaleFactor;
    fm.dx = fullDx * reach * preferredSide;
    const geom = makeGeometry(fm);
    const rawOrigin = item && item.origin;
    const originX = rawOrigin && rawOrigin.x !== null && rawOrigin.x !== '' ? Number(rawOrigin.x) : NaN;
    const originY = rawOrigin && rawOrigin.y !== null && rawOrigin.y !== '' ? Number(rawOrigin.y) : NaN;
    const ox = Number.isFinite(originX) ? originX : fm.w - 70;
    const oy = Number.isFinite(originY) ? originY : 24;
    const x0 = clamp(ox, 24, Math.max(24, fm.w - 24));
    // The top-right button may live above the canvas; clamp to the sky ceiling
    // without snapping the throw to a fixed point at the edge.
    const y0 = clamp(oy, 18, fm.waterY - 8);
    const g = FEED_GRAVITY;
    let toss = null;
    let side = preferredSide;
    for (let attempt = 0; attempt < 64 && !toss; attempt++) {
      if (attempt === 32) side = -preferredSide;
      const pC = 0.54 + rnd() * 0.38;
      const tC = 0.88 + rnd() * 1.45;
      const xC = fm.cx + (pC - 0.5) * fm.dx;
      const yC = fm.waterY - fm.H * Math.sin(Math.PI * pC);
      const dxFlight = x0 - xC;
      if (dxFlight < Math.max(24, 26 * s)) continue;
      if (xC < fm.w * 0.12 || xC > fm.w * 0.94) continue;
      const rise = y0 - yC;
      const upLift = rise + 0.5 * g * tC * tC;
      const vyUp = upLift / tC;
      const slope = upLift / Math.max(1, dxFlight);
      const peakY = y0 - (vyUp * vyUp) / (2 * g);
      if (!(slope > 0.04 && slope < 12)) continue;
      if (peakY < 3 || peakY > fm.waterY - 6) continue;
      if (Math.abs(vyUp) > 1550 || Math.abs(dxFlight / tC) > 1250) continue;
      toss = { pC, tC, xC, yC, dxFlight, rise, vyUp, peakY, side, reach };
    }
    if (!toss) {
      // Narrow/awkward pane: take the centre-most catch on whichever side has
      // room for the fish to be thrown from the right-hand button.
      for (const sd of [preferredSide, -preferredSide, 1, -1]) {
        for (const pc of [0.72, 0.62, 0.83, 0.56, 0.53]) {
          const tc = 1.18, xC = fm.cx + (pc - 0.5) * fullDx * 0.94 * sd;
          const yC = fm.waterY - fm.H * Math.sin(Math.PI * pc);
          const dxFlight = x0 - xC;
          if (dxFlight < 12) continue;
          const rise = y0 - yC, upLift = rise + 0.5 * g * tc * tc;
          const vyUp = upLift / tc, peakY = y0 - (vyUp * vyUp) / (2 * g);
          if (peakY < 2) continue;
          fm.dx = fullDx * 0.94 * sd;
          side = sd; toss = { pC: pc, tC: tc, xC, yC, dxFlight, rise, vyUp, peakY, side, reach: 0.94 };
          break;
        }
        if (toss) break;
      }
    }
    if (!toss) {
      // Last resort for an extreme viewport: short hop from the same side.
      const pC = 0.76, tC = 1.12;
      const xC = fm.cx + (pC - 0.5) * fullDx * 0.7;
      const yC = fm.waterY - fm.H * Math.sin(Math.PI * pC);
      const dxFlight = Math.max(18, x0 - xC), rise = y0 - yC;
      const upLift = rise + 0.5 * g * tC * tC;
      side = 1; fm.dx = fullDx * 0.7;
      toss = { pC, tC, xC, yC, dxFlight, rise, vyUp: upLift / tC, peakY: y0 - upLift * upLift / (2 * g * tC * tC), side, reach: 0.7 };
    }
    const { pC, tC, xC, yC } = toss;
    const geom2 = makeGeometry(fm);
    const span = pC - P_START;
    const ba = 0.12 + rnd() * 0.10;
    const vmax = (1 - ba) * 3 * span / tC;
    const vStart = 3 * ba * span / tC;
    const vC = Math.min((0.82 + rnd() * 0.20) * s, vmax * 0.92);
    const bb = 1 - vC * tC / (3 * span);
    const fallA = 0.56 + rnd() * 0.16;
    const pAt = (u) => {
      const z = 1 - u;
      return z * z * z * P_START + 3 * z * z * u * (P_START + span * ba) +
        3 * z * u * u * (P_START + span * bb) + u * u * u * pC;
    };
    let lo = 0, hi = 1;
    for (let i = 0; i < 26; i++) { const mid = (lo + hi) / 2; if (pAt(mid) < 0.03) lo = mid; else hi = mid; }
    const tExit = tC * (lo + hi) * 0.5;
    const tFall = (-vC + Math.sqrt(vC * vC + 2 * fallA * (P_END - pC))) / fallA;
    const tEnd = tC + tFall;
    // After the catch the head follows p = pC + vC*u + 0.5*fallA*u^2.
    // It reaches the free surface (p = 1) at tEnd; the splash starts there,
    // not at the catch point in mid-air.
    const tImpact = tEnd;
    // Let the handful of tiny beads finish their short fall, without
    // holding the stage for a large splash presentation.
    const tFinish = tImpact + 0.95;
    const startPoint = pathPoint(fm, 0);
    const endPoint = pathPoint(fm, 1);
    const direction = side > 0 ? 'left-to-right' : 'right-to-left';
    return {
      id: item && item.id, seed, fishTier: variant.key, fishTierIndex: variantIndex,
      fishScale, whaleFactor, heightFactor, fm, geom: geom2, t: 0, tEnd, tImpact, tFinish,
      plan: {
        pC, tC, xC, yC, x0, y0, vx: -toss.dxFlight / tC, vy: -toss.vyUp, g,
        peakY: toss.peakY, launchAngle: Math.atan2(toss.vyUp, toss.dxFlight / tC),
        ba, bb, vStart, vC, fallA, tExit, tFall, tImpact, side, direction,
        xExit: startPoint.x, xImpact: endPoint.x, reach: toss.reach,
        tCatch: tC, xCatch: xC, yCatch: yC,
        fishTier: variant.key, fishScale, whaleFactor, heightFactor,
        whaleSize: whaleScale * whaleFactor,
      },
      drops: [], jets: [], rings: [], flashes: [],
    };
  }

  function makeFeedPlan(measured, item, whaleScale) {
    return makeRealFeedPlan(measured, item, whaleScale);
    const fm = Object.assign({}, measured);
    fm.bs = fm.s * whaleScale;
    fm.W = 88 * fm.s;
    const geom = makeGeometry(fm);
    const suppliedSeed = Number(item && item.seed);
    const seed = Number.isFinite(suppliedSeed) ? suppliedSeed >>> 0 : (Date.now() ^ 0x51A7E) >>> 0;
    const rnd = mulberry32(seed ^ 0x9E3779B9);
    const s = fm.s;
    const rawOrigin = item && item.origin;
    const originX = rawOrigin && rawOrigin.x !== null && rawOrigin.x !== '' ? Number(rawOrigin.x) : NaN;
    const originY = rawOrigin && rawOrigin.y !== null && rawOrigin.y !== '' ? Number(rawOrigin.y) : NaN;
    const ox = Number.isFinite(originX) ? originX : fm.w - 70;
    const oy = Number.isFinite(originY) ? originY : fm.waterY - 30;
    const x0 = clamp(ox, 24, Math.max(24, fm.w - 24));
    const y0 = clamp(oy, 48, fm.waterY - 8);
    const g = FEED_GRAVITY;
    let toss = null;
    for (let attempt = 0; attempt < 48; attempt++) {
      const pC = 0.56 + rnd() * 0.32;
      const tC = 0.80 + rnd() * 1.50;
      const xC = fm.cx + (pC - 0.5) * fm.dx;
      const yC = fm.waterY - fm.H * Math.sin(Math.PI * pC);
      const dxFlight = x0 - xC;
      const rise = y0 - yC;
      const upLift = rise + 0.5 * g * tC * tC;
      const vyUp = upLift / tC;
      const slope = upLift / Math.max(1, dxFlight);
      const peakY = y0 - (vyUp * vyUp) / (2 * g);
      if (dxFlight < Math.max(22, 22 * s)) continue;
      if (!(slope > 0.12 && slope < 10)) continue;
      if (peakY < 8 || peakY > fm.waterY - 8) continue;
      if (Math.abs(vyUp) > 1500 || Math.abs(dxFlight / tC) > 1150) continue;
      toss = { pC, tC, xC, yC, dxFlight, rise, vyUp, peakY };
      break;
    }
    if (!toss) {
      // Safe near-vertical toss for unusual aspect ratios / extreme origins.
      const pC = 0.82, tC = 1.05;
      const xC = fm.cx + (pC - 0.5) * fm.dx;
      const yC = fm.waterY - fm.H * Math.sin(Math.PI * pC);
      const dxFlight = Math.max(22, x0 - xC), rise = y0 - yC;
      const upLift = rise + 0.5 * g * tC * tC;
      toss = { pC, tC, xC, yC, dxFlight, rise, vyUp: upLift / tC, peakY: y0 - upLift * upLift / (2 * g * tC * tC) };
    }
    const { pC, tC, xC, yC } = toss;
    const span = pC - P_START;
    // Monotone cubic Bezier in path parameter p. Position and velocity match
    // at tC, so the catch is an actual contact rather than two parallax clips.
    const ba = 0.12 + rnd() * 0.10;
    const vmax = (1 - ba) * 3 * span / tC;
    const vStart = 3 * ba * span / tC;
    const vC = Math.min((0.82 + rnd() * 0.20) * s, vmax * 0.92);
    const bb = 1 - vC * tC / (3 * span);
    const fallA = 0.56 + rnd() * 0.16;
    const pAt = (u) => {
      const z = 1 - u;
      return z * z * z * P_START + 3 * z * z * u * (P_START + span * ba) +
        3 * z * u * u * (P_START + span * bb) + u * u * u * pC;
    };
    // Time at which the first bubbles of the entry splash should start.
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (pAt(mid) < 0.035) lo = mid; else hi = mid; }
    const tExit = tC * (lo + hi) * 0.5;
    const tFall = (-vC + Math.sqrt(vC * vC + 2 * fallA * (P_END - pC))) / fallA;
    const tEnd = tC + tFall;
    const tImpact = Math.min(tEnd, tC + (-vC + Math.sqrt(vC * vC + 2 * fallA * (1 - pC))) / fallA);
    const tFinish = tImpact + 5.2;
    const feed = {
      id: item && item.id, seed, fm, geom, t: 0, tEnd, tImpact, tFinish,
      plan: {
        pC, tC, xC, yC, x0, y0, vx: -toss.dxFlight / tC, vy: -toss.vyUp, g,
        peakY: toss.peakY, launchAngle: Math.atan2(toss.vyUp, toss.dxFlight / tC),
        ba, bb, vStart, vC, fallA, tExit, tFall
      },
      drops: [], jets: [], rings: [], flashes: []
    };
    const plan = feed.plan;
    const xLeft = fm.cx - fm.dx * 0.5;
    const xRight = fm.cx + fm.dx * 0.5;
    const palette = ['#6B8EE0', '#7B8DE0', '#8FAFF3', '#A0BBF7', '#6C94E2', '#C9D4F6', '#EEF2FF'];
    const addDrop = (birth, x, y, vx, vy, gravity, radius, life, color, kind) => {
      feed.drops.push(Object.assign({ birth, x0: x, y0: y, vx, vy, g: gravity, r: radius, life, color }, kind || {}));
    };
    // ---- head breaks the surface at the left foot: a spirited opening crown ----
    for (let i = 0; i < 76; i++) {
      const r = rnd();
      addDrop(tExit + 0.01 + Math.pow(rnd(), 1.12) * Math.max(0.25, tC - tExit) * 0.72,
        xLeft + (rnd() + rnd() + rnd() - 1.5) * 68 * s, fm.waterY + 1.5,
        ((rnd() - 0.65) * 390) * s, -(180 + Math.pow(rnd(), 1.45) * 720) * s, GRAVITY * s * 0.92,
        (1.05 + Math.pow(rnd(), 2.0) * 5.6) * s, 1.0 + rnd() * 1.5,
        palette[Math.floor(rnd() * palette.length)], { streak: r < 0.28, golden: rnd() < 0.06 });
    }
    for (let i = 0; i < 20; i++) {
      feed.jets.push({ birth: tExit + Math.pow(rnd(), 0.9) * Math.max(0.3, (tC - tExit) * 0.74),
        x0: xLeft + (rnd() - 0.5) * 94 * s, vx: (rnd() - 0.56) * 360 * s,
        vy: -(420 + rnd() * 620) * s, g: (830 + rnd() * 240) * s, life: 1.0 + rnd() * 0.9,
        width: (1.4 + rnd() * 3.4) * s, color: rnd() < 0.42 ? '74,114,212' : rnd() < 0.5 ? '108,132,216' : '155,180,242' });
    }
    // ---- the catch: gold-white impact stars right at the mouth ----
    for (let i = 0; i < 30; i++) {
      const a = -Math.PI * 0.5 + rnd() * TAU, sp = (120 + rnd() * 480) * s;
      addDrop(tC + rnd() * 0.035 + (i % 3) * 0.025, xC + (rnd() - 0.5) * 22 * s, yC + (rnd() - 0.5) * 18 * s,
        Math.cos(a) * sp, Math.sin(a) * sp, 250 * s, (3.0 + Math.pow(rnd(), 1.4) * 6.4) * s,
        0.48 + rnd() * 0.55, rnd() < 0.48 ? '#F3CC83' : rnd() < 0.6 ? '#FFFFFF' : '#A0BBF7',
        { star: true, spin: (rnd() - 0.5) * 8 });
    }
    // ---- the plunge: an oversized re-entry fountain around the right foot ----
    const dwell = Math.max(0.26, Math.min(1.22, tEnd - tImpact));
    for (let i = 0; i < 330; i++) {
      const r = rnd();
      const birth = tImpact + Math.pow(rnd(), 1.13) * (dwell + 0.32);
      const angle = (rnd() - 0.5) * 1.82;
      const speed = 240 + Math.pow(rnd(), 1.42) * 1310;
      addDrop(birth, xRight + (rnd() + rnd() + rnd() - 1.5) * (106 + 50 * dwell) * s, fm.waterY + 1.5,
        Math.sin(angle) * speed * s + (rnd() - 0.38) * 70 * s, -Math.cos(angle) * speed * s,
        GRAVITY * s * (0.86 + rnd() * 0.16),
        (1.05 + Math.pow(rnd(), 1.95) * 8.8) * s, 1.25 + rnd() * 2.15,
        palette[Math.floor(rnd() * palette.length)], { streak: r < 0.25, golden: rnd() < 0.055 });
    }
    for (let i = 0; i < 70; i++) {
      const r = rnd();
      feed.jets.push({ birth: tImpact + Math.pow(rnd(), 1.08) * (dwell + 0.30),
        x0: xRight + (rnd() - 0.5) * (140 + 30 * dwell) * s,
        vx: (rnd() - 0.5) * 980 * s, vy: -(420 + Math.pow(r, 0.86) * 1120) * s,
        g: (880 + rnd() * 270) * s, life: 1.15 + rnd() * 1.05, width: (1.45 + rnd() * 4.8) * s,
        color: rnd() < 0.36 ? '74,114,212' : rnd() < 0.44 ? '108,132,216' : rnd() < 0.5 ? '155,180,242' : '228,233,251' });
    }
    for (let i = 0; i < 38; i++) {
      const a = -Math.PI * 0.5 + (rnd() - 0.5) * 2.25, sp = (230 + rnd() * 740) * s;
      addDrop(tImpact + 0.04 + rnd() * (dwell + 0.55), xRight + (rnd() - 0.5) * 170 * s, fm.waterY - rnd() * 10 * s,
        Math.cos(a) * sp, Math.sin(a) * sp, 360 * s, (3.0 + rnd() * 5.5) * s, 1.35 + rnd() * 1.35,
        rnd() < 0.50 ? '#F3CC83' : rnd() < 0.60 ? '#FFFFFF' : '#A0BBF7', { star: true, spin: (rnd() - 0.5) * 6.2 });
    }
    // ---- ripples racing away from both break points ----
    [0.03, 0.2, 0.42, 0.68].forEach((dt, i) => feed.rings.push({ birth: tExit + dt, x0: xLeft, radius: (6 + i * 7) * s, strength: 0.46 + i * 0.1 }));
    [0, 0.09, 0.2, 0.34, 0.51, 0.72, 0.98, 1.28, 1.62].forEach((dt, i) => feed.rings.push({
      birth: tImpact + dt, x0: xRight + (rnd() - 0.5) * 48 * s, radius: (12 + i * 8) * s,
      strength: 0.95 - i * 0.045, big: true
    }));
    return feed;
  }

  function drawFeedFish(ctx, fx, fy, vx, vy, age, s, size) {
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(Math.atan2(vy, vx));
    ctx.scale(s * (size || 1), s * (size || 1));
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const wag = Math.sin(age * 23) * 4.5;
    // tail: a bright fan behind the body
    const tail = new Path2D();
    tail.moveTo(-10, 0);
    tail.quadraticCurveTo(-18, -3 + wag * 0.5, -27, -10 + wag);
    tail.quadraticCurveTo(-22, wag * 0.4, -24, 10 + wag);
    tail.quadraticCurveTo(-18, 3 + wag * 0.5, -10, 0);
    tail.closePath();
    ctx.fillStyle = '#F6C46D'; ctx.fill(tail);
    ctx.strokeStyle = '#26367A'; ctx.lineWidth = 2.2; ctx.stroke(tail);
    // little dorsal fin
    const fin = new Path2D();
    fin.moveTo(-4, -9); fin.quadraticCurveTo(2, -19, 9, -8); fin.closePath();
    ctx.fillStyle = '#F9D998'; ctx.fill(fin);
    ctx.strokeStyle = '#26367A'; ctx.lineWidth = 2; ctx.stroke(fin);
    // cel-shaded body
    const body = new Path2D();
    body.moveTo(21, 0);
    body.bezierCurveTo(15, -11, -1, -12, -12, 0);
    body.bezierCurveTo(-1, 12, 15, 11, 21, 0);
    body.closePath();
    const grad = ctx.createLinearGradient(0, -12, 0, 12);
    grad.addColorStop(0, '#FFE6A6');
    grad.addColorStop(0.48, '#F7BE67');
    grad.addColorStop(1, '#E89449');
    ctx.fillStyle = grad; ctx.fill(body);
    ctx.strokeStyle = '#26367A'; ctx.lineWidth = 2.6; ctx.stroke(body);
    // pearly cheek highlight and ink eye
    ctx.beginPath(); ctx.ellipse(3, -5.5, 8.5, 2.5, -0.12, 0, TAU); ctx.fillStyle = 'rgba(255,247,218,.8)'; ctx.fill();
    ctx.beginPath(); ctx.arc(11, -2.5, 2.35, 0, TAU); ctx.fillStyle = '#172252'; ctx.fill();
    ctx.beginPath(); ctx.arc(11.8, -3.3, 0.85, 0, TAU); ctx.fillStyle = '#FFFFFF'; ctx.fill();
    // side fin
    ctx.beginPath(); ctx.moveTo(3, 4); ctx.quadraticCurveTo(-1, 12, -8, 10); ctx.quadraticCurveTo(-3, 7, -4, 3); ctx.closePath();
    ctx.fillStyle = '#F4B768'; ctx.fill(); ctx.strokeStyle = '#26344F'; ctx.lineWidth = 1.45; ctx.stroke();
    ctx.restore();
  }

  function drawFeedEffects(ctx, feed, t, frontOfWhale) {
    const { fm, tImpact, plan } = feed, s = fm.s;
    const art = getWaterArt();
    if (!art) return;
    // rings first (behind the spray)
    if (!frontOfWhale) {
      ctx.save();
      for (const ring of feed.rings) {
        const age = t - ring.birth;
        const maxAge = ring.big ? 2.6 : 1.9;
        if (age < 0 || age > maxAge) continue;
        const life = clamp(age / maxAge);
        const rr = ring.radius + s * (ring.big ? 1 : 0.55) * (0.5 + 0.5 * ring.strength) * (60 * Math.sqrt(age) + 150 * age);
        const strength = ring.strength * Math.pow(1 - life, 1.4);
        drawWaterRipple(ctx, ring.x0, fm.waterY + 0.8, rr, strength, s, !!ring.big);
        if (ring.big && rr > 38 * s) drawWaterRipple(ctx, ring.x0, fm.waterY + 0.8, rr * 0.7, strength * 0.65, s, false);
      }
      ctx.restore();
      // Aerated plume: a cool, dense base, pale upper billows and white froth
      // that hangs over the entry point after the first droplets leave.
      const ageM = t - tImpact;
      if (ageM > -0.05 && ageM < 3.45) {
        const xr = fm.cx + fm.dx * 0.5;
        const env = smoothstep(-0.05, 0.13, ageM) * (1 - smoothstep(1.9, 3.45, ageM));
        for (let i = 0; i < 19; i++) {
          const u = (i - 9) / 9;
          const spread = (28 + ageM * (46 + Math.abs(u) * 68) + Math.abs(u) * 22) * s;
          const rise = ageM * (42 + (1 - Math.abs(u)) * 36) + Math.pow(Math.max(0, ageM), 1.4) * (38 - Math.abs(u) * 18);
          const bx = xr + u * spread + Math.sin(ageM * 1.7 + i * 1.7) * 15 * s;
          const by = fm.waterY - (10 + rise) * s + Math.sin(ageM * 2.2 + i * 2.9) * 4 * s;
          const rx = (37 + (i % 5) * 14 + ageM * 24) * s;
          const fade = env * (1 - 0.3 * Math.pow(clamp(ageM / 3.2), 2));
          const kind = i % 4 === 0 ? 2 : 0;
          waterMistPuff(ctx, art, bx, by, rx, rx * (0.65 + 0.12 * Math.abs(u)), fade * (0.52 - Math.abs(u) * 0.145), kind, u * 0.72 + Math.sin(ageM * 0.55 + i) * 0.18);
          if (i % 2 === 0) waterMistPuff(ctx, art, bx + 8 * s, by - 4 * s, rx * 0.62, rx * 0.44, fade * 0.6, 1, -u * 0.45);
        }
        // White aerated foam breaking on the surface around the plunge.
        if (ageM > 0) {
          for (let i = 0; i < 4; i++) {
            const u = (i - 1.5) / 1.5;
            waterMistPuff(ctx, art, xr + u * (45 + ageM * 25) * s, fm.waterY - (7 + ageM * 9) * s, (70 + ageM * 27 + i * 5) * s, (15 + ageM * 6) * s, env * (0.76 - Math.abs(u) * 0.23), i % 2, u * 0.17);
          }
          ctx.save();
          ctx.globalAlpha = env * 0.96;
          const fw = (138 + ageM * 68) * s, fh = (28 + ageM * 13) * s;
          ctx.drawImage(art.foam, xr - fw / 2, fm.waterY - fh * 0.76 - ageM * 4 * s, fw, fh);
          ctx.restore();
        }
      }
      // catch flash: a star at the lips and one expanding pearl ring
      const ageC = t - plan.tC;
      if (ageC >= 0 && ageC < 0.52) {
        const q = ageC / 0.52, alpha = Math.pow(1 - q, 1.45);
        ctx.save();
        ctx.strokeStyle = `rgba(243,204,131,${alpha * 0.88})`; ctx.lineWidth = s * (1.2 + 4.5 * (1 - q));
        ctx.beginPath(); ctx.arc(plan.xC, plan.yC, s * (8 + 172 * (1 - Math.pow(1 - q, 2.2))), 0, TAU); ctx.stroke();
        ctx.strokeStyle = `rgba(238,242,255,${alpha * 0.86})`; ctx.lineWidth = s * 1.3;
        ctx.beginPath(); ctx.arc(plan.xC, plan.yC, s * (4 + 92 * (1 - Math.pow(1 - q, 2.0))), 0, TAU); ctx.stroke();
        drawStar(ctx, plan.xC, plan.yC, s * (24 * (1 - q) + 5), q < 0.35 ? '#FFF4CE' : '#F3CC83', q * 1.2, true);
        ctx.restore();
      }
      return;
    }
    // ---- continuous ballistic water filaments ----
    ctx.save();
    for (let index = 0; index < feed.jets.length; index++) {
      const jet = feed.jets[index];
      const age = t - jet.birth;
      if (age < 0 || age > jet.life) continue;
      drawWaterFilament(ctx, art, {
        age, life: jet.life, x0: jet.x0, y0: fm.waterY - 1,
        vx: jet.vx, vy: jet.vy, g: jet.g, width: jet.width,
        phase: index * 1.61 + jet.x0 * 0.013
      }, fm.waterY, s);
    }
    ctx.restore();
    // ---- detached spray: gravity-driven, lit refracting droplets ----
    for (const d of feed.drops) {
      if (d.star) continue;
      const age = t - d.birth;
      if (age < 0 || age > d.life) continue;
      const x = d.x0 + d.vx * age, y = d.y0 + d.vy * age + 0.5 * d.g * age * age;
      if (y > fm.waterY + 2 || y < -40 || x < -70 || x > fm.w + 70) continue;
      const life = age / d.life, fade = Math.min(1, age / 0.035) * (1 - smoothstep(0.68, 1, life));
      if (fade <= 0.012) continue;
      const vyy = d.vy + d.g * age, speed = Math.hypot(d.vx, vyy);
      const tone = Math.abs(Math.floor(d.x0 * 0.37 + d.birth * 71 + d.r * 19)) % art.drops.length;
      const settle = 1 - 0.25 * Math.pow(life, 3);
      drawWaterDrop(ctx, art, x, y, d.r * settle, d.vx, vyy, fade, d.streak, tone);
    }
  }

  // ---------------------------------------------------------------------------
  // Living waterline (idle) — a continuous ribbon of travelling ripples hugging
  // the top edge of the composer.  Two trains with non-matching periods drift in
  // and out of phase: the surface breathes between a small lift and a fuller
  // swell, but never drops back to a dead-still hairline.  Everything here is
  // just a surface: no jets, mist, sparkles or glow.
  // ---------------------------------------------------------------------------
  function waveEnergyAt(t) {
    // A positive floor keeps ripples alive at every instant. The two incommensurate
    // periods breathe the amplitude between roughly 0.33 and 1.0; they never share
    // a silent trough, so idle water is always gently moving rather than episodic.
    const time = t || 0;
    const first = Math.sin(time * TAU / 5.2 + 0.35);
    const second = Math.sin(time * TAU / 7.9 + 1.15);
    return clamp(0.66 + 0.20 * first + 0.14 * second, 0, 1);
  }

  function waveUnit(m) {
    // Size waves by the composer width, not by the hero's vertical scale, so
    // they remain equally legible in a tall window or a short pane.
    const width = (Number.isFinite(m.cardLeft) && Number.isFinite(m.cardRight))
      ? Math.max(80, m.cardRight - m.cardLeft) : Math.max(200, (m.w || 1011) * 0.7);
    return { unit: clamp(width / 720, 0.5, 1.4), half: width / 2 };
  }

  // Anticipatory jaw opening, a tiny hold on the catch frame, then a soft snap
  // shut as the fish disappears inside. Deterministic in feeding time.
  function feedMouthOpen(t, tC) {
    const dt = (Number(t) || 0) - (Number(tC) || 0);
    if (dt <= -0.46 || dt >= 0.33) return 0;
    if (dt < 0) {
      const u = clamp((dt + 0.46) / 0.46);
      return smoothstep(0, 1, u);
    }
    if (dt <= 0.055) return 1;
    return 1 - smoothstep(0.055, 0.33, dt);
  }

  function waveHeightAt(x, m, t, layer) {
    const { unit, half } = waveUnit(m);
    const u = (x - m.cx) / half;
    if (Math.abs(u) >= 1) return 0;
    // The surface slips under the rounded ends of the composer instead of
    // stopping abruptly.
    const edge = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 10)), 0.55);
    const p = (x - m.cx) / unit;
    const e = waveEnergyAt(t);
    let height;
    if (layer === 0) {
      // rear swell: a little taller, paler and slower
      const calm = 0.52 + 0.30 * Math.sin(p * 0.054 - t * 1.62) + 0.18 * Math.sin(p * 0.019 + t * 0.72 + 1.4);
      const roll = e * (6.0 + 4.0 * Math.sin(p * 0.043 - t * 2.12 + 0.4) + 1.8 * Math.sin(p * 0.095 - t * 1.2 + 2.4));
      height = (0.20 + calm + roll) * unit;
    } else {
      // foreground ripple: quicker and a little lower
      const calm = 0.36 + 0.26 * Math.sin(p * 0.062 - t * 1.92 + 0.6) + 0.16 * Math.sin(p * 0.026 + t * 0.8 + 2.1);
      const roll = e * (4.4 + 2.8 * Math.sin(p * 0.055 - t * 2.75 + 1.2) + 1.25 * Math.sin(p * 0.112 - t * 1.5 + 0.4));
      height = (0.14 + calm + roll) * unit;
    }
    return Math.max(0.05 * unit, height) * edge;
  }

  function drawSurfaceWaves(ctx, m, t) {
    if (!m || !Number.isFinite(m.waterY) || !Number.isFinite(m.cx)) return { energy: 0, peak: 0 };
    const { unit } = waveUnit(m);
    const e = waveEnergyAt(t);
    const left = Math.max(0, m.cardLeft - 22 * unit);
    const right = Math.min(m.w, m.cardRight + 22 * unit);
    if (right - left < 30) return { energy: e, peak: 0 };
    const baseY = m.waterY + 1.15 * unit;
    const floorY = baseY + 1.7 * unit;
    const step = 2.5 * unit;
    const sample = (layer, draw) => {
      const top = [];
      ctx.beginPath();
      for (let x = left; x <= right + 0.01; x += step) {
        const y = baseY - waveHeightAt(Math.min(x, right), m, t, layer);
        top.push({ x, y });
        if (draw === 'fill') { if (x === left) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
        else { if (x === left) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      }
      if (draw === 'fill') {
        ctx.lineTo(right, floorY);
        ctx.lineTo(left, floorY);
        ctx.closePath();
      }
      return top;
    };
    let peak = 0;
    const scan = (layer) => {
      for (let x = left; x <= right; x += step * 2) peak = Math.max(peak, waveHeightAt(x, m, t, layer));
    };
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // broad back swell
    scan(0);
    const backG = ctx.createLinearGradient(0, baseY - 16 * unit, 0, floorY);
    backG.addColorStop(0, 'rgba(102,150,241,.36)');
    backG.addColorStop(0.55, 'rgba(124,174,248,.60)');
    backG.addColorStop(1, 'rgba(180,208,255,.14)');
    ctx.fillStyle = backG;
    sample(0, 'fill');
    ctx.fill();
    ctx.strokeStyle = 'rgba(224,238,255,.86)';
    ctx.lineWidth = 1.3 * unit;
    sample(0, 'line');
    ctx.stroke();

    // near, slightly deeper-coloured ripple along the leading edge
    scan(1);
    const frontG = ctx.createLinearGradient(0, baseY - 10 * unit, 0, floorY);
    frontG.addColorStop(0, `rgba(71,121,228,${(0.44 + 0.14 * e).toFixed(3)})`);
    frontG.addColorStop(0.5, 'rgba(96,147,242,.52)');
    frontG.addColorStop(1, 'rgba(126,171,246,.06)');
    ctx.fillStyle = frontG;
    sample(1, 'fill');
    ctx.fill();
    ctx.strokeStyle = 'rgba(247,251,255,.96)';
    ctx.lineWidth = 1.5 * unit;
    sample(1, 'line');
    ctx.stroke();

    // A few tiny broken glints travel with the foreground ripple. They are
    // water reflections only, kept flat on the crests and very low contrast.
    ctx.fillStyle = `rgba(248,252,255,${(0.7 * Math.min(1, e + 0.2)).toFixed(3)})`;
    for (let x = left + 24 * unit; x < right - 24 * unit; x += 31 * unit) {
      const phase = Math.sin((x - m.cx) / (16 * unit) - t * 2.75 + 1.2);
      if (phase < 0.54) continue;
      const y = baseY - waveHeightAt(x, m, t, 1);
      const len = (5.0 + 6.0 * phase) * unit;
      ctx.beginPath();
      ctx.ellipse(x, y + 1.55 * unit, len, 0.88 * unit, -0.06, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    return { energy: e, peak };
  }

  // ---------------------------------------------------------------------------
  // Renderer
  // ---------------------------------------------------------------------------
  function createAnimeWhale(canvas, options) {
    options = options || {};
    const ctx = canvas.getContext('2d', { alpha: true });
    const opt = Object.assign({ respectReducedMotion: true, onState: null }, options);
    const reducedQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    let reduced = !!(opt.respectReducedMotion && reducedQuery && reducedQuery.matches);
    let destroyed = false, raf = 0, last = 0, clock = 0, manual = false, manualT = 0;
    const activeFeeds = [];
    let dpr = 1, cw = 0, ch = 0, debugT = null;
    let prevState = '';
    let probe = {};
    let lastM = null;
    let autoDropsKey = '', autoDrops = null;
    let whaleScale = clamp(Number.isFinite(Number(opt.whaleScale)) ? Number(opt.whaleScale) : WHALE_SCALE,
      LIMITS.whaleScale.min, LIMITS.whaleScale.max);

    function measure() {
      const cr = canvas.getBoundingClientRect();
      if (cr.width < 24 || cr.height < 24) return null;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const nw = Math.max(1, Math.round(cr.width * dpr));
      const nh = Math.max(1, Math.round(cr.height * dpr));
      if (canvas.width !== nw || canvas.height !== nh) {
        canvas.width = nw; canvas.height = nh;
      }
      cw = cr.width; ch = cr.height;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);
      const root = canvas.parentElement;
      let card = opt.card || (root && root.querySelector ? root.querySelector('[data-composer-card]') : null);
      if (!card && opt.cardSelector && typeof document !== 'undefined') card = document.querySelector(opt.cardSelector);
      if (!card) return null;
      const rect = card.getBoundingClientRect();
      if (rect.width < 140 || rect.height < 24) return null;
      const cardLeft = rect.left - cr.left;
      const cardRight = rect.right - cr.left;
      const waterY = rect.top - cr.top;
      // If the composer has been scrolled out of the canvas there is nothing to draw.
      if (waterY < 70 || waterY > ch + 4) return null;
      const s = clamp(Math.min(cw / 1000, (cardRight - cardLeft) / 700, (waterY - 16) / 526), 0.48, 1.16);
      return {
        w: cw, h: ch, s, dpr,
        waterY, cardLeft, cardRight,
        cx: (Math.max(0, cardLeft) + Math.min(cw, cardRight)) / 2,
        dx: 700 * s * whaleScale,
        H: Math.min(420 * s * whaleScale, waterY - 118 * s)
      };
    }

    function autoTinyDrops(m) {
      const key = `${m.s.toFixed(3)}|${m.cx.toFixed(2)}|${m.waterY.toFixed(2)}|${m.dx.toFixed(2)}|${m.H.toFixed(2)}`;
      if (key === autoDropsKey && autoDrops) return autoDrops;
      let lo = BREACH / 2, hi = BREACH;
      for (let i = 0; i < 34; i++) { const mid = (lo + hi) / 2; if (autonomousHead(mid) < 1) lo = mid; else hi = mid; }
      const tImpact = (lo + hi) / 2;
      const power = Math.pow(clamp(Math.max(m.H / (420 * m.s), Math.abs(m.dx) / (700 * m.s)), 0.32, 1.24), 0.32);
      autoDropsKey = key;
      autoDrops = [
        ...buildTinyBeads(m, 0xa11ce1, m.cx - m.dx * 0.468, 0.60, 4, 0.82, 131, 40, m.dx < 0 ? 1 : -1),
        ...buildTinyBeads(m, 0xc0ffee, m.cx + m.dx * 0.468, tImpact, 5, power, 85, 60, m.dx < 0 ? -1 : 1)
      ];
      return autoDrops;
    }

    function render(t, ck) {
      const m = measure();
      if (!m) { lastState = null; return; }
      lastM = m;
      ctx.setTransform(m.dpr, 0, 0, m.dpr, 0, 0);
      ctx.clearRect(0, 0, m.w, m.h);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      if (reduced && opt.respectReducedMotion) {
        setState('calm-reduced');
        return;
      }
      drawSurfaceWaves(ctx, m, ck);
      const energy = smoothstep(0.16, 2.15, t) * (1 - smoothstep(4.05, 5.6, t));
      const key = `${m.cx.toFixed(2)}|${m.waterY.toFixed(2)}|${m.dx.toFixed(2)}|${m.H.toFixed(2)}`;
      if (key !== geomKey) { geomKey = key; geomCache = makeGeometry(m); }
      const geom = geomCache;
      m.bs = m.s * whaleScale;
      m.W = 88 * m.s;
      m.cardLeft = m.cardLeft; // kept for readability

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, m.w, Math.max(0, m.waterY - 0.1));
      ctx.clip();
      let spine = null;
      if (t <= BREACH) {
        const pHead = autonomousHead(t);
        spine = buildSpine(m, geom, pHead, t, energy);
        probe = {
          pHead, total: geom.total, sHead: geom.sAtP(pHead),
          head: [spine.pts[0].x, spine.pts[0].y], tail: [spine.pts[spine.N].x, spine.pts[spine.N].y],
          pTail: spine.pts[spine.N].p, headTop: [spine.pts[0].topX, spine.pts[0].topY]
        };
      }
      if (spine) {
        drawFlukes(ctx, m, spine, t, energy);
        drawDorsal(ctx, m, spine, t);
        drawPectoral(ctx, m, spine, t, energy);
        drawBody(ctx, m, spine, t, energy);
      }
      const beads = autoTinyDrops(m);
      probe.beads = { total: beads.length, drawn: drawTinyBeads(ctx, m, t, beads) };
      ctx.restore();
      setState(t < 1.0 ? 'rise' : t < 2.15 ? 'emerge' : t < 3.25 ? 'apex' : t < 5.6 ? 'dive' : 'calm');
    }

    function feedHeadAt(feed, t) {
      const P = feed.plan;
      if (t <= P.tC) {
        const u = clamp(t / P.tC, 0, 1), z = 1 - u;
        const span = P.pC - P_START;
        const c1 = P_START + span * P.ba, c2 = P_START + span * P.bb;
        return z * z * z * P_START + 3 * z * z * u * c1 + 3 * z * u * u * c2 + u * u * u * P.pC;
      }
      const tau = Math.max(0, t - P.tC);
      return P.pC + P.vC * tau + 0.5 * P.fallA * tau * tau;
    }

    function renderFeed(feed, t, keepCanvas) {
      const m = feed.fm, geom = feed.geom, P = feed.plan, s = m.s;
      lastM = m;
      if (!keepCanvas) {
        ctx.setTransform(m.dpr, 0, 0, m.dpr, 0, 0);
        ctx.clearRect(0, 0, m.w, m.h);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      if (!feed.tinyDrops) {
        const power = Math.pow(clamp(Math.max(m.H / (420 * s), Math.abs(m.dx) / (700 * s)), 0.32, 1.24), 0.32);
        feed.tinyDrops = [
          ...buildTinyBeads(m, (feed.seed ^ 0xe71a) >>> 0, P.xExit, Math.max(0.04, P.tExit), 4, 0.82, m.dx < 0 ? 170 : 112, 55, -1),
          ...buildTinyBeads(m, (feed.seed ^ 0x1a9f) >>> 0, P.xImpact, P.tImpact, 5, power, 85, 60, m.dx < 0 ? -1 : 1)
        ];
      }
      const pHead = feedHeadAt(feed, t);
      const energy = smoothstep(P_START + 0.03, P_START + 0.45, pHead) *
        (1 - smoothstep(Math.min(P.tC + 0.1, feed.tEnd), feed.tEnd + 1.15, t));
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, m.w, Math.max(0, m.waterY - 0.1));
      ctx.clip();
      if (pHead <= P_END) {
        const spine = buildSpine(m, geom, pHead, t, energy);
        drawFlukes(ctx, m, spine, t, energy);
        drawDorsal(ctx, m, spine, t);
        drawPectoral(ctx, m, spine, t, energy);
        const mouth = feedMouthOpen(t, P.tC);
        drawBody(ctx, m, spine, t, energy, mouth);
        feed.mouthOpen = mouth;
      } else feed.mouthOpen = 0;
      if (t <= P.tC) {
        const age = t;
        drawFeedFish(ctx, P.x0 + P.vx * age, P.y0 + P.vy * age + 0.5 * P.g * age * age,
          P.vx, P.vy + P.g * age, age, s, P.fishScale);
      }
      drawTinyBeads(ctx, m, t, feed.tinyDrops);
      ctx.restore();
      if (t < P.tC) setState('feed-rise');
      else if (t < feed.tImpact) setState('feed-dive');
      else setState('feed-settle');
    }

    let lastState = null;
    function setState(name) {
      if (name === prevState) return;
      prevState = name;
      if (typeof opt.onState === 'function') { try { opt.onState(name, cycleTime()); } catch (e) {} }
    }
    function cycleTime() {
      return manual ? manualT / 1000 : clock;
    }

    function renderIdle() {
      let m = null;
      try { m = measure(); } catch (e) { probe = { error: String(e && e.stack || e) }; }
      if (!m) { lastState = null; return; }
      lastM = m;
      ctx.setTransform(m.dpr, 0, 0, m.dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      const waveTime = reduced && opt.respectReducedMotion ? 0 : clock;
      const waveInfo = drawSurfaceWaves(ctx, m, waveTime);
      probe = { wave: { time: waveTime, energy: waveInfo.energy, peak: waveInfo.peak } };
      setState(reduced && opt.respectReducedMotion ? 'calm-reduced' : 'calm');
    }

    // Draw every independently-timed feeding on the one canvas. A later click
    // never waits for, replaces or queues behind an earlier whale.
    function renderFeeds() {
      let m = null;
      try { m = measure(); } catch (e) { probe = { error: String(e && e.stack || e) }; }
      if (!m) {
        // The composer may be mid-transition; keep using the last valid layout.
        if (!lastM || !activeFeeds.length) return;
        m = activeFeeds[0].fm;
        ctx.setTransform(m.dpr, 0, 0, m.dpr, 0, 0);
        ctx.clearRect(0, 0, m.w, m.h);
      }
      const waveInfo = drawSurfaceWaves(ctx, m, clock);
      probe = { wave: { time: clock, energy: waveInfo.energy, peak: waveInfo.peak } };
      for (const feed of activeFeeds) renderFeed(feed, feed.t, true);
      probe = Object.assign({}, probe, { activeFeeds: activeFeeds.length });
    }

    function tick(now) {
      if (destroyed) return;
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      // No autonomous whale leaps: idle only carries the living waterline.
      // An explicit click animates even when the OS asks for reduced motion.
      if (!manual) {
        clock += dt;
        for (const feed of activeFeeds) feed.t += dt;
        for (let i = activeFeeds.length - 1; i >= 0; i--) {
          if (activeFeeds[i].t >= activeFeeds[i].tFinish) activeFeeds.splice(i, 1);
        }
      }
      try {
        if (activeFeeds.length) renderFeeds();
        else renderIdle();
      } catch (e) { probe = { error: String(e && e.stack || e) }; }
      raf = requestAnimationFrame(tick);
    }
    function start() { if (!raf && !destroyed) { last = performance.now(); raf = requestAnimationFrame(tick); } }
    function stop() { if (raf) { cancelAnimationFrame(raf); raf = 0; } }

    function onVisibility() {
      if (document.hidden) { clock = clock; } // RAF stops by itself; dt is clamped on return
    }
    function onReduced() {
      if (!opt.respectReducedMotion || !reducedQuery) return;
      reduced = reducedQuery.matches;
      if (reduced && !activeFeeds.length) renderIdle();
    }
    document.addEventListener('visibilitychange', onVisibility);
    if (reducedQuery) {
      if (typeof reducedQuery.addEventListener === 'function') reducedQuery.addEventListener('change', onReduced);
      else if (typeof reducedQuery.addListener === 'function') reducedQuery.addListener(onReduced);
    }
    start();

    return {
      dispose() {
        destroyed = true; stop();
        document.removeEventListener('visibilitychange', onVisibility);
        if (reducedQuery) {
          if (typeof reducedQuery.removeEventListener === 'function') reducedQuery.removeEventListener('change', onReduced);
          else if (typeof reducedQuery.removeListener === 'function') reducedQuery.removeListener(onReduced);
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        try { ctx.clearRect(0, 0, canvas.width, canvas.height); } catch (e) {}
      },
      replay() { manual = false; activeFeeds.length = 0; clock = 0; manualT = 0; last = performance.now(); },
      /** Spawn one fish and its whale synchronously. There is no concurrency cap.
       *  The origin is in canvas/client pixels from the button. */
      feed(item) {
        if (destroyed) return { accepted: false, active: activeFeeds.length, running: false };
        let mm = null;
        try { mm = measure(); } catch (e) { probe = { error: String(e && e.stack || e) }; }
        if (!mm) return { accepted: false, active: activeFeeds.length, running: activeFeeds.length > 0 };
        try {
          const feed = makeFeedPlan(mm, item && typeof item === 'object' ? item : {}, whaleScale);
          activeFeeds.push(feed);
          manualT = 0;
          return { accepted: true, active: activeFeeds.length, running: true, seed: feed.seed,
            fishTier: feed.fishTier, fishScale: feed.fishScale, whaleFactor: feed.whaleFactor, heightFactor: feed.heightFactor };
        } catch (e) {
          probe = { error: String(e && e.stack || e) };
          return { accepted: false, active: activeFeeds.length, running: activeFeeds.length > 0 };
        }
      },
      /** Apply user preferences live without recreating the canvas or restarting. */
      configure(next) {
        next = next || {};
        if (Number.isFinite(Number(next.whaleScale))) {
          whaleScale = clamp(Number(next.whaleScale), LIMITS.whaleScale.min, LIMITS.whaleScale.max);
        }
        if (!destroyed) { if (activeFeeds.length) renderFeeds(); else renderIdle(); }
        return this.getConfig();
      },
      getConfig() {
        return {
          whaleScale,
          mode: 'feed-only',
          maxConcurrent: null,
          fishVariants: FISH_VARIANTS.map(v => Object.assign({}, v)),
          heightFactorRange: [0.76, 1.18]
        };
      },
      /** Deterministic preview / tests: pin the clock to `seconds` (seconds since 0). */
      seek(seconds) {
        manual = true; manualT = seconds * 1000; clock = seconds;
        if (activeFeeds.length) { for (const feed of activeFeeds) feed.t = seconds; renderFeeds(); }
        else render(seconds, seconds);
        return cycleTime();
      },
      /** Deterministic idle-water preview: no whale, just the waterline at `seconds`. */
      idleAt(seconds) {
        manual = true; manualT = seconds * 1000; clock = seconds;
        renderIdle();
        return cycleTime();
      },
      snapshot(seconds) {
        const saved = manual, st = manualT, ck = clock, ft = activeFeeds.map(f => f.t);
        manual = true; manualT = seconds * 1000; clock = seconds;
        if (activeFeeds.length) { for (const feed of activeFeeds) feed.t = seconds; renderFeeds(); }
        else render(seconds, seconds);
        let url = '';
        try { url = canvas.toDataURL('image/png'); } catch (e) {}
        manual = saved; manualT = st; clock = ck; activeFeeds.forEach((f, i) => { f.t = ft[i]; });
        return url;
      },
      redraw() { if (activeFeeds.length) renderFeeds(); else renderIdle(); },
      get state() { return prevState; },
      get time() { return cycleTime(); },
      inspect() {
        const describe = (feed) => ({
          id: feed.id, seed: feed.seed, fishTier: feed.fishTier, fishTierIndex: feed.fishTierIndex,
          fishScale: feed.fishScale, whaleFactor: feed.whaleFactor, heightFactor: feed.heightFactor,
          whalePercent: feed.whaleFactor * whaleScale * 100, bs: feed.fm.bs, dx: feed.fm.dx, H: feed.fm.H,
          t: feed.t, tEnd: feed.tEnd, tImpact: feed.tImpact, tFinish: feed.tFinish, mouthOpen: feed.mouthOpen || 0,
          plan: feed.plan
        });
        const feeds = activeFeeds.map(describe);
        return {
          m: lastM, state: prevState, reduced, manual, cycle: cycleTime(), clock, canvas: [canvas.width, canvas.height],
          config: this.getConfig(), probe,
          active: activeFeeds.length, feedings: feeds,
          feeding: feeds.length ? feeds[feeds.length - 1] : null
        };
      }
    };
  }

  globalThis.AnimeWhale = {
    create: createAnimeWhale,
    CYCLE, BREACH, CANONICAL_TAIL,
    FISH_VARIANTS,
    physics: { autonomousHead, FALL_ACCEL, FEED_GRAVITY, makeFeedPlan, makeGeometry, pathPoint, buildSpine,
      fishVariantIndex, fishHeightFactor, feedMouthOpen, waveEnergyAt, waveHeightAt },
    DEFAULT_SETTINGS: { whaleScale: WHALE_SCALE },
    LIMITS: LIMITS
  };
})();
