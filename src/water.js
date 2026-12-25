/*
 * dsh-anime-whale · realistic water
 * ------------------------------------------------------------
 * Continuous, gravity-driven liquid rendered as thick ligaments and
 * breaking sheets rather than a confetti field of outlined droplets.
 * The big shapes are rasterised into an offscreen alpha mask, then lit
 * as one body of water with refraction gradients and interior highlights.
 * Droplets are only the spray thrown off that body; mist and foam are its
 * aftermath.  Nothing here is luminous, celestial, or self-powered.
 */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const WA = globalThis.AnimeWater = globalThis.AnimeWater || {};
  WA.VERSION = 'water-3-volumetric';
  const G = 840; // px/s^2 at s = 1; every trajectory uses this constant.

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // ---------------------------------------------------------------- emitters
  // An emitter is a short physical impulse into a pool. Every jet leaves
  // at its birth time, follows x=x0+vx*age (+ optional spray drag) and
  // y=waterY+vy*age+0.5*g*age^2. The jet stays rooted in the pool while it
  // stretches, then necks down and falls back as gravity takes over.
  function addJet(list, o) {
    const flight = -2 * o.vy / o.g;
    if (!(flight > 0.03)) return;
    const life = flight * (o.lifeFactor || 0.9);
    list.push({
      x: o.x, vx: o.vx, vy: o.vy, g: o.g, birth: o.birth, life,
      w: o.w, phase: o.phase || 0, wobble: o.wobble || 1,
      beads: o.beads || (1.6 + (life * 1.2)), neck: o.neck || 0.42,
      alpha: o.alpha || 1, kind: o.kind || 'column', depth: o.depth || 0,
      front: !!o.front, drift: o.drift || 0,
    });
  }

  function makeBurst(o, out) {
    const r = mulberry32(o.seed);
    const { g, s } = o;
    const size = o.size;
    const strength = Math.pow(size, 0.42);
    const impact = o.type === 'impact';
    const exit = !impact;
    const sway = o.side || 1;
    const nJets = Math.round((impact ? (o.heavy ? 32 : 25) : 19));
    const nDrops = Math.round((impact ? (o.heavy ? 140 : 92) : 48));
    const power = impact ? (o.heavy ? 1.12 : 0.83) : 0.95;

    // Wide roots merge into one liquid mass instead of isolated spaghetti.
    for (let i = 0; i < nJets; i++) {
      const a = r(), b = r(), c = r(), d2 = r(), e = r(), f = r();
      let vx, vy, x, w;
      if (impact) {
        // Landslip crown: some columns almost vertical, others peel away
        // low and wide. All of them are ordinary ballistic trajectories.
        const angle = (a * 2 - 1) * (0.58 + 0.67 * Math.pow(b, 0.8)) + (o.bias || 0) * 0.16;
        const speed = (520 + 780 * Math.pow(c, 0.72)) * s * strength * power;
        vx = Math.sin(angle) * speed * sway;
        vy = -Math.cos(angle) * speed;
        x = o.x + (d2 * 2 - 1) * o.foot * 0.34;
        w = lerp(3.1, 17.5, Math.pow(e, 2.1)) * s * Math.pow(size, 0.36);
      } else {
        // Breaching crown: water is shouldered outwards on both sides of
        // the rising back; the middle stays clear for the animal.
        const side = f < 0.5 ? -1 : 1;
        const lateral = (0.18 + 0.82 * Math.pow(b, 0.72));
        const speed = (230 + 400 * Math.pow(c, 0.82)) * s * strength * power;
        vx = sway * side * Math.sin(lateral * 1.14) * speed;
        vy = -(0.36 + 0.62 * d2) * speed;
        x = o.x + (a * 2 - 1) * o.foot * 0.38;
        w = lerp(2.5, 10.5, Math.pow(e, 1.7)) * s * Math.pow(size, 0.40);
      }
      const birth = o.start + b * o.span * (impact ? 0.44 : 1);
      addJet(out.jets, {
        x, vx, vy, g, birth, w, phase: r() * TAU, wobble: 1,
        lifeFactor: impact ? 0.78 + r() * 0.22 : 0.82 + r() * 0.18,
        neck: 0.16 + r() * 0.24, alpha: 0.70 + r() * 0.30,
        beads: impact ? 1.1 + r() * 2.2 : 1.2 + r() * 1.8,
        drift: vx * 0.00008, front: !impact && i % 3 === 0,
        kind: i < (impact ? 6 : 3) ? 'sheet' : 'column',
        depth: r(),
      });
    }

    // Low wide fans: these join the thick roots into a real water wall.
    const fans = impact ? (o.heavy ? 9 : 6) : 5;
    for (let i = 0; i < fans; i++) {
      const a = r(), b = r(), c = r();
      const side = i % 2 ? 1 : -1;
      const angle = impact ? (a * 2 - 1) * 1.08 : side * (0.48 + 0.62 * b);
      const speed = impact ? (360 + 510 * a) * s * strength * power : (180 + 220 * a) * s * strength * power;
      const vx = Math.sin(angle) * speed * sway;
      const vy = -Math.cos(angle) * speed;
      addJet(out.jets, {
        x: o.x + (b * 2 - 1) * o.foot * 0.43, vx, vy, g,
        birth: o.start + c * o.span * (impact ? 0.33 : 0.85),
        w: (impact ? 12 + 15 * a : 7 + 6 * a) * s * Math.pow(size, 0.38),
        phase: r() * TAU, wobble: 1,
        lifeFactor: 0.64 + r() * 0.16, neck: 0.30 + r() * 0.2,
        alpha: 0.53 + r() * 0.18, beads: 0.9 + r() * 0.7,
        drift: vx * 0.00007, kind: 'sheet', depth: r(),
      });
    }

    // Spray thrown from the shoulders of the impact. They follow the exact
    // same g we use for the liquid sheets and only become drops because
    // their surface tension wins at small radius.
    for (let i = 0; i < nDrops; i++) {
      const a = r(), b = r(), c = r(), d2 = r();
      let angle, speed;
      if (impact) {
        angle = (a * 2 - 1) * (0.72 + 0.62 * b) + (o.bias || 0) * 0.16;
        speed = (260 + 970 * Math.pow(c, 0.76)) * s * strength * power;
      } else {
        const side = b < 0.5 ? -1 : 1;
        angle = side * (0.60 + 0.95 * a);
        speed = (130 + 480 * Math.pow(c, 0.78)) * s * strength * power;
      }
      const big = d2 > (impact ? 0.73 : 0.82);
      const radius = (big ? 3.3 + r() * (impact ? 5.4 : 3.0) : 0.75 + r() * (impact ? 3.4 : 1.8)) * s * Math.pow(size, 0.32);
      const vy = -Math.cos(angle) * speed;
      const life = -2 * vy / g * (0.90 + r() * 0.32);
      if (life < 0.08) continue;
      out.drops.push({
        x: o.x + (r() * 2 - 1) * o.foot * (impact ? 0.34 : 0.40),
        vx: Math.sin(angle) * speed * sway, vy, g,
        r: radius, birth: o.start + d2 * o.span * (impact ? 0.32 : 0.72),
        life, tone: (r() * 7) | 0, stretch: big ? 1 : 1.3,
      });
    }

    // Foam: a milky lip that spreads over the free surface. This is not
    // gravity projected confetti; it stays in the pool and decays.
    const nFoam = impact ? (o.heavy ? 56 : 32) : 22;
    for (let i = 0; i < nFoam; i++) {
      const a = r(), b = r(), c = r();
      out.foam.push({
        x: o.x + (a * 2 - 1) * o.foot * 0.62,
        vx: (a * 2 - 1 + (o.bias || 0) * 0.2) * (impact ? 190 : 100) * s * strength,
        birth: o.start + b * (impact ? 0.95 : 0.85),
        life: (impact ? 1.0 : 0.65) + c * (impact ? 1.8 : 0.9),
        r: (impact ? 2.0 + c * 8.0 : 1.1 + c * 3.2) * s * Math.pow(size, 0.33),
        tone: (r() * 1e6) | 0,
      });
    }

    // Mist: fine droplets too small to see individually. It forms where
    // the jet breaks, is carried by the same impulse, then hangs/diffuses.
    const nMist = impact ? (o.heavy ? 33 : 21) : 12;
    for (let i = 0; i < nMist; i++) {
      const a = r(), b = r(), c = r(), d2 = r();
      out.mist.push({
        x: o.x + (a * 2 - 1) * o.foot * (impact ? 0.55 : 0.5),
        y: o.waterY - (impact ? 5 : 2) * s,
        vx: (b * 2 - 1) * (impact ? 270 : 100) * s * strength * sway + (o.bias || 0) * 60 * s,
        vy: -((impact ? 95 + 390 * c : 60 + 160 * c) * s * strength),
        birth: o.start + d2 * o.span * (impact ? 0.62 : 0.55),
        life: (impact ? 1.4 : 0.9) + a * (impact ? 1.95 : 0.8),
        r: (impact ? 22 + 44 * b : 12 + 19 * b) * s * Math.pow(size, 0.5),
        grow: (impact ? 34 + 44 * c : 16 + 16 * c) * s * Math.pow(size, 0.5),
      });
    }
  }

  WA.createAuto = function (m, tImpact) {
    const s = m.s;
    const size = clamp(Math.max(m.H / (420 * s), m.dx / (700 * s)), 0.32, 1.24);
    const g = G * s;
    const out = { g, s, size, jets: [], drops: [], foam: [], mist: [], events: [], seed: 0x5eedcafe };
    const exitX = m.cx - m.dx * 0.468;
    const impactX = m.cx + m.dx * 0.468;
    out.events.push({ type: 'exit', x: exitX, start: 0.52, peak: 1.18, end: 2.25 });
    out.events.push({ type: 'impact', x: impactX, start: tImpact, peak: tImpact + 0.25, end: tImpact + 1.95 });
    makeBurst({ type: 'exit', seed: 0xa11ce1, x: exitX, foot: m.dx * 0.36, g, s, size, start: 0.48, span: 0.82, waterY: m.waterY }, out);
    makeBurst({ type: 'impact', seed: 0xc0ffee, x: impactX, foot: m.dx * 0.32, g, s, size, start: tImpact - 0.02, span: 0.78, waterY: m.waterY }, out);
    return out;
  };

  WA.createFeed = function (m, plan) {
    const s = m.s;
    const size = clamp(Math.max(m.H / (420 * s), m.dx / (700 * s)), 0.32, 1.24);
    const g = G * s;
    const seed = (plan.seed >>> 0) || 1;
    const side = plan.side === -1 ? -1 : 1;
    // The two points are actual line intersections of the whale's chosen
    // trajectory with the free surface, not fixed left/right emitters.
    const exitX = plan.xExit != null ? plan.xExit : m.cx - m.dx * 0.47;
    const impactX = plan.xImpact != null ? plan.xImpact : m.cx + m.dx * 0.47;
    const out = { g, s, size, jets: [], drops: [], foam: [], mist: [], events: [], seed };
    out.events.push({ type: 'exit', x: exitX, start: Math.max(0.02, plan.tExit - 0.08), peak: plan.tExit + 0.25, end: Math.max(0.8, Math.min(plan.tC + 0.25, plan.tExit + 1.55)) });
    out.events.push({ type: 'impact', x: impactX, start: plan.tImpact - 0.02, peak: plan.tImpact + 0.33, end: plan.tImpact + 2.35 });
    makeBurst({ type: 'exit', seed: seed ^ 0xe71a, x: exitX, foot: m.dx * 0.205, g, s, size, start: plan.tExit - 0.04, span: Math.min(1.05, plan.tC - plan.tExit + 0.28), waterY: m.waterY, side }, out);
    makeBurst({ type: 'impact', seed: seed ^ 0x1a9f, x: impactX, foot: m.dx * 0.285, g, s, size, start: plan.tImpact - 0.015, span: 0.72, waterY: m.waterY, heavy: true, side, bias: plan.dir === 'right-to-left' ? -1 : 0 }, out);
    return out;
  };

  // ---------------------------------------------------------------- drawing context
  let fluid = null;
  let fluidCtx = null;
  let spr = null;

  function fluidLayer(m) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    const w = Math.max(1, Math.round(m.w * m.dpr)), h = Math.max(1, Math.round(m.h * m.dpr));
    if (!fluid) { fluid = document.createElement('canvas'); fluidCtx = fluid.getContext('2d'); }
    if (!fluidCtx) return null;
    if (fluid.width !== w || fluid.height !== h) { fluid.width = w; fluid.height = h; }
    return fluid;
  }

  function softMistSprite() {
    if (spr) return spr;
    spr = {};
    if (typeof document === 'undefined' || !document.createElement) return spr;
    const mk = (size, alphas, rgb) => {
      const c = document.createElement('canvas'); c.width = c.height = size;
      const x = c.getContext('2d'); if (!x) return null;
      const g = x.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
      g.addColorStop(0, `rgba(${rgb},${alphas[0]})`); g.addColorStop(0.36, `rgba(${rgb},${alphas[1]})`);
      g.addColorStop(0.72, `rgba(${rgb},${alphas[2]})`); g.addColorStop(1, `rgba(${rgb},0)`);
      x.fillStyle = g; x.fillRect(0, 0, size, size); return c;
    };
    spr.mist = mk(160, [0.52, 0.31, 0.08], '126,181,214');
    spr.mistLight = mk(160, [0.70, 0.34, 0.07], '196,228,242');
    return spr;
  }

  function dropSprite(ctx, sprites, d, x, y, vx, vy, rad, alpha, stretch) {
    if (!sprites || !sprites.drops || !sprites.drops.length) {
      ctx.fillStyle = `rgba(130,194,224,${alpha})`; ctx.beginPath(); ctx.arc(x, y, rad, 0, TAU); ctx.fill(); return;
    }
    const speed = Math.hypot(vx, vy);
    const lengthFactor = clamp(1 + speed / 620 * 0.84 * stretch, 1, 2.7);
    const w = Math.max(0.9, rad * 2.5 * lengthFactor);
    const h = Math.max(0.54, rad * 2.5 / Math.sqrt(lengthFactor));
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y); ctx.rotate(Math.atan2(vy, vx));
    ctx.drawImage(sprites.drops[(d.tone + 0) % sprites.drops.length], -w / 2, -h / 2, w, h);
    // A short refractive smear behind fast drops, not a glowing tail.
    if (speed > 230 && rad > 1.6 && alpha > 0.2) {
      const len = Math.min(24, speed * 0.022) * (rad / 4);
      const gr = ctx.createLinearGradient(-w * 0.36 - len, 0, -w * 0.16, 0);
      gr.addColorStop(0, 'rgba(211,238,249,0)'); gr.addColorStop(1, 'rgba(226,245,252,.32)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(-w * 0.36 - len * 0.38, 0, len * 0.7, Math.max(0.42, rad * 0.30), 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function sampleJet(j, t, s) {
    const age = t - j.birth;
    if (age <= 0 || age >= j.life) return null;
    const life = j.life;
    const qEnd = age / life;
    const x0 = j.x;
    const y0 = j._waterY;
    // Optional quadratic horizontal drag from air on a fine sheet is tiny
    // and monotone; for compact columns drift is numeric dust only.
    const n = Math.max(5, Math.ceil(age * 34));
    const pts = new Array(n);
    let tipR = j.w;
    for (let i = 0; i < n; i++) {
      const u = age * (i / (n - 1));
      const q = i / (n - 1);
      const px = x0 + j.vx * u + j.drift * u * u;
      const py = y0 + j.vy * u + 0.5 * j.g * u * u;
      // Thick liquid core near the reservoir; the tip necks by surface
      // tension. A weak bead wave along the column reads as fluid breakup.
      let r = lerp(j.w, Math.max(0.85 * s, j.w * j.neck), Math.pow(q, 0.72));
      r *= 1 + 0.075 * Math.sin(q * j.beads * TAU + j.phase);
      // Root flare: a jet is always wider where it is still part of the pool.
      r *= 1 + 0.32 * Math.pow(1 - q, 3);
      const vx = j.vx + 2 * j.drift * u;
      const vy = j.vy + j.g * u;
      pts[i] = { x: px, y: py, r, q, vx, vy };
    }
    tipR = pts[n - 1].r;
    return { age, qEnd, pts, n, tipR };
  }

  // Draws all continuous liquid as one translucent, internally shaded body.
  function drawLiquid(ctx, m, t, set, sprites, layer) {
    const s = m.s;
    const lc = fluidLayer(m);
    if (!lc || !fluidCtx) return;
    const c = fluidCtx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, lc.width, lc.height);
    c.setTransform(m.dpr, 0, 0, m.dpr, 0, 0);
    c.lineJoin = 'round'; c.lineCap = 'round';

    const mask = new Path2D();
    const runs = [];
    let topY = m.waterY;
    for (const j of set.jets) {
      if (layer === 'back' && j.front) continue;
      if (layer === 'front' && !j.front) continue;
      j._waterY = m.waterY;
      const run = sampleJet(j, t, s);
      if (!run) continue;
      // Opacity rises on entry and lets the thinning lip fade at fall-back.
      const fadeIn = Math.min(1, run.age / 0.055);
      const fadeOut = 1 - smooth(0.72, 1, run.qEnd);
      run.alpha = j.alpha * fadeIn * fadeOut;
      if (run.alpha <= 0.008) continue;
      runs.push({ j, run, alpha: run.alpha });
      for (let i = 0; i < run.n; i++) {
        const p = run.pts[i];
        // The mask extends a bit under the comment box. The caller clips to
        // the free surface, so the water reads as coming out of the pool.
        if (p.r < 0.15) continue;
        mask.moveTo(p.x + p.r, p.y);
        mask.arc(p.x, p.y, p.r, 0, TAU);
        if (p.y - p.r < topY) topY = p.y - p.r;
      }
      const tip = run.pts[run.n - 1];
      const bulb = Math.max(0.8 * s, run.tipR * 1.56);
      mask.moveTo(tip.x + bulb, tip.y); mask.arc(tip.x, tip.y, bulb, 0, TAU);
      topY = Math.min(topY, tip.y - bulb);
    }
    if (!runs.length) return;

    c.fillStyle = '#fff'; c.fill(mask, 'nonzero');

    // The water is lit from above/left. One composition gives the whole
    // liquid body coherent depth instead of sticker-like independent blobs.
    c.globalCompositeOperation = 'source-atop';
    const waterDepth = Math.max(60 * s, m.waterY - topY + 12 * s);
    const grad = c.createLinearGradient(0, topY, 0, m.waterY + 12 * s);
    grad.addColorStop(0, 'rgba(229,247,254,1)');
    grad.addColorStop(0.10, 'rgba(185,231,246,1)');
    grad.addColorStop(0.30, 'rgba(139,207,233,1)');
    grad.addColorStop(0.56, 'rgba(107,184,220,1)');
    grad.addColorStop(0.82, 'rgba(87,160,200,1)');
    grad.addColorStop(1, 'rgba(119,183,216,1)');
    c.fillStyle = grad; c.fillRect(0, 0, m.w, m.h);

    // Fresnel-like interior shading following the actual jet tangents.
    for (const rr of runs) {
      const { j, run, alpha } = rr;
      const pts = run.pts; const n = run.n;
      const q0 = Math.max(0.04, 0), q1 = 0.94;
      // soft cool shadow down the lower/right flank
      c.beginPath();
      for (let i = 0; i < n; i++) {
        const p = pts[i]; const sp = Math.hypot(p.vx, p.vy) || 1;
        const nx = -p.vy / sp, ny = p.vx / sp;
        // choose the flank facing down/right for shade
        const sgn = (nx * 0.4 + ny) > 0 ? 1 : -1;
        const ox = p.x + nx * sgn * p.r * 0.28;
        const oy = p.y + ny * sgn * p.r * 0.28;
        if (i === 0) c.moveTo(ox, oy); else c.lineTo(ox, oy);
      }
      c.strokeStyle = `rgba(30,95,143,${0.16 * alpha})`;
      c.lineWidth = Math.max(0.65 * s, j.w * 0.46); c.stroke();

      // thin sky-facing highlight with a hot rim just inside the silhouette
      c.beginPath();
      c.beginPath();
      for (let i = 0; i < n; i++) {
        const p = pts[i]; const sp = Math.hypot(p.vx, p.vy) || 1;
        const nx = -p.vy / sp, ny = p.vx / sp;
        const sgn = (nx * 0.4 + ny) > 0 ? -1 : 1;
        const ox = p.x + nx * sgn * p.r * 0.46;
        const oy = p.y + ny * sgn * p.r * 0.46;
        if (i === 0) c.moveTo(ox, oy); else c.lineTo(ox, oy);
      }
      c.strokeStyle = `rgba(248,253,255,${0.57 * alpha})`;
      c.lineWidth = Math.max(0.6 * s, j.w * 0.17); c.stroke();

      // A secondary lower-energy reflection near the base gives the
      // "thick glass of moving water" read, then disappears up the column.
      c.beginPath();
      for (let i = 0; i < Math.ceil(n * 0.58); i++) {
        const p = pts[i];
        const ox = p.x - p.r * 0.08 + Math.sin(p.q * 9 + j.phase) * p.r * 0.14;
        const oy = p.y + Math.sin(p.q * 6 + j.phase) * p.r * 0.12;
        if (i === 0) c.moveTo(ox, oy); else c.lineTo(ox, oy);
      }
      c.strokeStyle = `rgba(224,247,255,${0.23 * alpha})`;
      c.lineWidth = Math.max(0.45 * s, j.w * 0.095); c.stroke();

      // Tiny bright bubbles entrained inside the big sheets rather than
      // in open air. Their positions are fixed to the flowing fluid.
      if (j.w > 5.2 * s) {
        for (let i = 1; i < 4; i++) {
          const p = pts[Math.floor(n * (0.20 + i * 0.16))] || pts[n - 1];
          const bx = p.x + p.r * Math.sin(j.phase + i * 2.1) * 0.36;
          const by = p.y + Math.sin(j.phase * 1.7 + i) * p.r * 0.24;
          const br = Math.max(0.42 * s, p.r * (0.10 + i * 0.022));
          const gb = c.createRadialGradient(bx - br * 0.3, by - br * 0.3, br * 0.08, bx, by, br);
          gb.addColorStop(0, 'rgba(255,255,255,.78)'); gb.addColorStop(0.48, 'rgba(226,247,255,.24)'); gb.addColorStop(1, 'rgba(178,225,246,.03)');
          c.fillStyle = gb; c.beginPath(); c.arc(bx, by, br, 0, TAU); c.fill();
        }
      }
    }

    // Back to a plain draw with the completed light-and-water layer.
    ctx.save();
    ctx.globalAlpha = 0.91;
    ctx.drawImage(lc, 0, 0, lc.width, lc.height, 0, 0, m.w, m.h);
    ctx.restore();
  }

  // ---------------------------------------------------------------- back / front passes
  WA.drawBack = function (ctx, m, t, set, sprites) {
    if (!set) return;
    // Low, completely normal free-surface ripples; no halo, glow or flare.
    drawAmbientSurface(ctx, m, t, false);
    // Mist sits partly behind the bulk to give volume to the plume.
    drawMist(ctx, m, t, set, 0.46);
    drawLiquid(ctx, m, t, set, sprites, 'back');
    drawFoam(ctx, m, t, set, sprites);
  };

  WA.drawFront = function (ctx, m, t, set, sprites) {
    if (!set) return;
    // Fine airborne water in front of everything: still ballistic and lit
    // as real water, never as stars, embers or neon.
    for (const d of set.drops) {
      d._waterY = m.waterY;
      const age = t - d.birth;
      if (age <= 0 || age >= d.life) continue;
      const y = m.waterY + d.vy * age + 0.5 * d.g * age * age;
      if (y > m.waterY + 0.5) continue;
      const x = d.x + d.vx * age;
      const vy = d.vy + d.g * age;
      const fadeIn = Math.min(1, age / 0.045), fadeOut = 1 - smooth(d.life * 0.80, d.life, age);
      dropSprite(ctx, sprites, d, x, y, d.vx, vy, d.r, Math.max(0, fadeIn * fadeOut) * 0.96, d.stretch);
    }
    // A few foreground sheets of the animal's exit crown wrap around its
    // flanks; the thickest part stays behind it so the cartoon silhouette
    // still reads cleanly. Feeding splashes remain entirely volumetric.
    drawLiquid(ctx, m, t, set, sprites, 'front');
    drawMist(ctx, m, t, set, 0.62);
    drawRippleRings(ctx, m, t, set);
    drawAmbientSurface(ctx, m, t, true);
  };

  function drawAmbientSurface(ctx, m, t, crest) {
    const s = m.s, y0 = m.waterY, w = m.w;
    ctx.save();
    // broad sheet of calm water at the interface
    const gr = ctx.createLinearGradient(0, y0 - 4 * s, 0, y0 + 18 * s);
    gr.addColorStop(0, 'rgba(238,249,255,0)');
    gr.addColorStop(0.34, 'rgba(225,242,251,.72)');
    gr.addColorStop(0.56, 'rgba(158,205,231,.46)');
    gr.addColorStop(1, 'rgba(110,172,210,.06)');
    ctx.fillStyle = gr; ctx.fillRect(0, y0 - 4 * s, w, 24 * s);
    for (let layer = 0; layer < 3; layer++) {
      const phase = t * (0.78 + layer * 0.27) + layer * 1.7;
      ctx.beginPath();
      const base = y0 + (layer - 1) * 2.4 * s;
      for (let x = -8; x <= w + 8; x += 10) {
        const u = x / Math.max(1, w);
        const yy = base + Math.sin(x * (0.017 + layer * 0.005) + phase) * (1.3 + layer * 0.5) * s
          + Math.sin(x * 0.043 - phase * 1.3) * (0.48 + layer * 0.12) * s;
        if (x === -8) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.strokeStyle = layer === 2 && crest ? 'rgba(255,255,255,.82)' : `rgba(116,176,216,${0.22 - layer * 0.045})`;
      ctx.lineWidth = (layer === 2 ? 1.3 : 1.05) * s; ctx.stroke();
    }
    ctx.restore();
  }

  function drawRippleRings(ctx, m, t, set) {
    const s = m.s, y0 = m.waterY;
    ctx.save();
    for (const ev of set.events) {
      const age = t - ev.start;
      if (age <= 0) continue;
      const startR = Math.max(24 * s, (ev.peak - ev.start) * 130 * s);
      for (let k = 0; k < 4; k++) {
        const rAge = age - k * 0.21;
        if (rAge <= 0) continue;
        const rx = startR + rAge * (ev.type === 'impact' ? 250 : 140) * s;
        const alpha = Math.pow(clamp(1 - rAge / (ev.type === 'impact' ? 2.7 : 1.8), 0, 1), 1.6) * (ev.type === 'impact' ? 0.52 : 0.36);
        if (alpha < 0.008) continue;
        const ry = Math.max(2.1 * s, rx * 0.088);
        ctx.beginPath(); ctx.ellipse(ev.x, y0 + ry * 0.3, rx, ry, 0, 0, TAU);
        ctx.strokeStyle = `rgba(119,182,221,${alpha * 0.62})`; ctx.lineWidth = Math.max(0.75, 1.5 * s * (1 - k * 0.12)); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(ev.x, y0 + ry * 0.22, rx * 0.992, ry * 0.92, 0, Math.PI * 1.04, Math.PI * 1.95);
        ctx.strokeStyle = `rgba(253,255,255,${alpha * 0.94})`; ctx.lineWidth = Math.max(0.6, 1.15 * s * (1 - k * 0.14)); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawFoam(ctx, m, t, set, sprites) {
    const s = m.s, y0 = m.waterY;
    ctx.save();
    // milky, rapidly decaying patches are the pool's memory of the event
    for (const f of set.foam) {
      const age = t - f.birth;
      if (age <= 0 || age >= f.life) continue;
      f._x = f.x + f.vx * (1 - Math.exp(-age * 2.3)) / 2.3;
      const env = Math.sin(Math.PI * clamp(age / f.life, 0, 1));
      const rr = f.r * (0.7 + age / f.life * 0.9) * env;
      if (rr < 0.2) continue;
      ctx.globalAlpha = Math.pow(env, 0.7) * 0.74;
      ctx.drawImage(sprites.foam, f._x - rr * 1.6, y0 - rr * 0.7, rr * 3.2, rr * 1.44);
    }
    ctx.restore();
  }

  function drawMist(ctx, m, t, set, mix) {
    const sp = softMistSprite();
    if (!sp || !sp.mist) return;
    ctx.save();
    for (const p of set.mist) {
      const age = t - p.birth;
      if (age <= 0 || age >= p.life) continue;
      const q = age / p.life;
      // Fine airborne droplets quickly lose their launch velocity to drag.
      const travel = (1 - Math.exp(-age * 1.9)) / 1.9;
      const x = p.x + p.vx * travel;
      const y = p.y + p.vy * travel + 11 * m.s * age * age;
      const r = p.r + p.grow * (1 - Math.exp(-age * 1.5));
      const alpha = Math.pow(Math.sin(Math.PI * q), 0.72) * (1 - q * 0.35) * mix;
      const img = (p.birth * 7.3 % 1 > 0.5) ? sp.mistLight : sp.mist;
      if (alpha < 0.006) continue;
      ctx.globalAlpha = alpha * 1.15;
      ctx.drawImage(img, x - r * 1.45, y - r, r * 2.9, r * 2.0);
    }
    ctx.restore();
  }

  // A pure ballistic solver for the tests and debug overlay.
  WA.physics = { GRAVITY: G, position: (o, age) => ({ x: o.x + o.vx * age, y: o.y + o.vy * age + 0.5 * o.g * age * age }) };
})();
