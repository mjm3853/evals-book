/* One 3D scene, drawn on a canvas and reused by every page that shows it. A trace is one body with a
   stable id, so when the layout changes it flies to its new place instead of being redrawn.
   A layout is plain data in world units (y is up); see views/35-space.js for four of them:
     bodies {id, p, r, kind: pass|fail|todo, tip, level, ring}    lines {pts, color, w, a, id, level}
     faces {pts, color, a, stroke, w, dash, level, ids}                 labels(cam) -> [{p, text, strong, hit}]
     box [min, max]   cam {yaw, pitch}   steep (highest pitch)   pad {x, top, bottom} in pixels, room for labels
   Levels are drawn from the bottom up; inside a level, far things come first. */
"use strict";
CC.scene = (() => {
  const el = h("canvas", { id: "scene", tabindex: 0, role: "img" }), g = el.getContext("2d"), still = matchMedia("(prefers-reduced-motion: reduce)");
  const EMPTY = { bodies: [], lines: [], faces: [], labels: () => [], box: [[-1, -1, -1], [1, 1, 1]], cam: { yaw: 0.6, pitch: 0.45 }, pad: { x: 20, top: 20, bottom: 20 } };
  let W = 0, H = 0, spec = EMPTY, opts = {}, cam = { yaw: 1.3, pitch: 0.7, zoom: 1 }, camTo = null, view = {}, from = new Map(), now = new Map(), born = 0, key = null, colors = {}, sprites = {}, frame = 0, hover = null, spots = [], drag = null;
  const LAST = 1100, ease = (t) => t < 0 ? 0 : t > 1 ? 1 : 1 - (1 - t) ** 3, mix = (a, b, t) => a + (b - a) * t;
  const rgb = ([r, gr, b], a = 1) => `rgba(${r | 0},${gr | 0},${b | 0},${a})`, shade = (c, k) => c.map((x) => k > 1 ? mix(x, 255, k - 1) : x * k);

  /* The palette lives in app.css as light-dark() pairs, so let the browser resolve it. */
  function readColors() {
    const probe = h("span", { hidden: true }); document.body.append(probe);
    for (const k of ["ok", "hot", "ink", "dim", "line", "axis", "face", "well"]) { probe.style.color = `var(--${k})`; colors[k] = getComputedStyle(probe).color.match(/[\d.]+/g).slice(0, 3).map(Number); }
    probe.remove(); sprites = {};
  }
  function ball(color) {
    if (!sprites[color]) {
      const c = sprites[color] = document.createElement("canvas"), x = c.getContext("2d"), q = colors[color]; c.width = c.height = 96;
      const f = x.createRadialGradient(36, 30, 3, 48, 48, 47); f.addColorStop(0, rgb(shade(q, 1.5))); f.addColorStop(0.45, rgb(q)); f.addColorStop(1, rgb(shade(q, 0.5)));
      x.fillStyle = f; x.beginPath(); x.arc(48, 48, 47, 0, 7); x.fill();
    }
    return sprites[color];
  }

  /* Orbit, perspective, then a scale that keeps the whole box in the frame at any angle. */
  function turn(p) {
    const [cx, cy, cz] = view.c, x = p[0] - cx, y = p[1] - cy, z = p[2] - cz, a = x * view.cy - z * view.sy, b = x * view.sy + z * view.cy;
    const up = y * view.cp - b * view.sp, near = y * view.sp + b * view.cp, k = view.D / (view.D - near);
    return [a * k, -up * k, near, k];
  }
  const project = (p) => { const [x, y, d, k] = turn(p); return [view.x + x * view.S, view.y + y * view.S, d, k * view.S]; };
  function aim() {
    const [a, b] = spec.box, r = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2;
    Object.assign(view, { c: a.map((v, i) => (v + b[i]) / 2), D: r * 3.6, cy: Math.cos(cam.yaw), sy: Math.sin(cam.yaw), cp: Math.cos(cam.pitch), sp: Math.sin(cam.pitch) });
    const at = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => turn([i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]])), xs = at.map((q) => q[0]), ys = at.map((q) => q[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), pad = spec.pad, px = Math.min(pad.x, W * 0.2);
    view.S = Math.max(1, Math.min((W - 2 * px) / (x1 - x0), (H - pad.top - pad.bottom) / (y1 - y0))) * cam.zoom;
    view.x = W / 2 - (x0 + x1) / 2 * view.S; view.y = pad.top + (H - pad.top - pad.bottom) / 2 - (y0 + y1) / 2 * view.S;
  }

  const trace = (pts) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); };
  function block(p, r, color, open) {
    const v = (i, j, k) => project([p[0] + i * r, p[1] + j * r, p[2] + k * r]), sx = Math.sin(cam.yaw) > 0 ? 1 : -1, sz = Math.cos(cam.yaw) > 0 ? 1 : -1;
    for (const [pts, k] of [[[v(sx, -1, -1), v(sx, 1, -1), v(sx, 1, 1), v(sx, -1, 1)], 0.62], [[v(-1, -1, sz), v(1, -1, sz), v(1, 1, sz), v(-1, 1, sz)], 0.84], [[v(-1, 1, -1), v(1, 1, -1), v(1, 1, 1), v(-1, 1, 1)], 1.2]]) {
      trace(pts); g.closePath();
      if (open) { g.fillStyle = rgb(colors.face, 0.75); g.fill(); g.strokeStyle = rgb(colors.dim); g.lineWidth = 1.2; g.stroke(); }
      else { g.fillStyle = g.strokeStyle = rgb(shade(color, k)); g.lineWidth = 0.6; g.fill(); g.stroke(); }
    }
  }

  function draw(t) {
    frame = 0;
    if (!el.isConnected || !W) return;
    const age = still.matches ? LAST * 9 : t - born, fade = ease((age - 350) / 700);
    if (camTo) { const k = still.matches ? 1 : ease((t - camTo.t) / LAST); for (const a of ["yaw", "pitch", "zoom"]) cam[a] = mix(camTo.from[a], camTo.to[a], k); if (k >= 1) camTo = null; }
    aim();
    g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); g.clearRect(0, 0, W, H);
    const items = [], n = spec.bodies.length;
    for (const f of spec.faces) items.push({ level: f.level || 0, d: -1e9, f });
    for (const l of spec.lines) { const pts = l.pts.map(project); items.push({ level: l.level || 0, d: pts.reduce((a, p) => a + p[2], 0) / pts.length, l, pts }); }
    spec.bodies.forEach((b, i) => {
      const a = from.get(b.id), k = ease((age - i / n * 260) / 800), p = a ? b.p.map((v, j) => mix(a[j], v, k)) : b.p;
      now.set(b.id, p);
      const q = project(p); items.push({ level: b.level || 0, d: q[2], b, p, q, r: b.r * (a ? 1 : k) });
    });
    items.sort((a, b) => a.level - b.level || a.d - b.d);
    spots = [];
    for (const it of items) {
      const { f, l, b } = it;
      if (f) { trace(f.pts.map(project)); g.closePath(); g.globalAlpha = fade * (f.ids?.length && opts.off && f.ids.every(opts.off) ? 0.3 : 1); if (f.a) { g.fillStyle = rgb(colors[f.color], f.a); g.fill(); } if (f.stroke) { g.strokeStyle = rgb(colors[f.stroke]); g.lineWidth = f.w || 1; g.setLineDash(f.dash || []); g.stroke(); g.setLineDash([]); } }
      else if (l) { const off = l.id != null && opts.off?.(l.id), on = l.id != null && (l.id === opts.current || l.id === hover?.id); g.globalAlpha = fade * (off ? 0.06 : on ? 1 : l.a ?? 1); g.strokeStyle = rgb(colors[l.color]); g.lineWidth = (l.w || 1) + (on ? 1.5 : 0); g.lineJoin = "round"; trace(it.pts); g.stroke(); }
      else {
        const off = opts.off?.(b.id), r = it.r * it.q[3];
        g.globalAlpha = off ? 0.13 : 1;
        if (b.kind === "fail") g.drawImage(ball("hot"), it.q[0] - r * 1.15, it.q[1] - r * 1.15, r * 2.3, r * 2.3); else block(it.p, it.r, colors.ok, b.kind === "todo");
        if (b.ring && !off) { g.beginPath(); g.arc(it.q[0], it.q[1], r * 1.5 + 2, 0, 7); g.strokeStyle = rgb(colors.ink); g.lineWidth = 1.5; g.setLineDash([3, 3]); g.stroke(); g.setLineDash([]); }
        if (!off) spots.push({ id: b.id, b, x: it.q[0], y: it.q[1], r: Math.max(9, r * 1.4) });
      }
    }
    g.globalAlpha = 1;
    for (const id of uniq([opts.current, hover?.id])) { const q = spots.find((x) => x.id === id); if (q) { g.beginPath(); g.arc(q.x, q.y, q.r + 4, 0, 7); g.strokeStyle = rgb(colors.ink); g.lineWidth = 2; g.stroke(); } }
    words(fade);
    if (age < LAST + 300 || camTo) ask();
  }
  function words(fade) {
    const taken = []; g.globalAlpha = fade; g.textBaseline = "middle"; g.lineJoin = "round";
    for (const t of spec.labels(cam)) {
      const [x0, y] = project(t.p), left = x0 < view.x; g.font = `${t.strong ? 500 : 400} 13px Geist, system-ui, sans-serif`;
      const w = g.measureText(t.text).width, want = t.mid ? x0 - w / 2 : left ? x0 - w - 9 : x0 + 9, x = Math.max(6, Math.min(W - w - 6, want)), box = [x - 3, y - 9, x + w + 3, y + 9];
      if (y < 8 || y > H - 8 || taken.some((q) => box[0] < q[2] && box[2] > q[0] && box[1] < q[3] && box[3] > q[1])) continue;
      taken.push(box); g.strokeStyle = rgb(colors.well, 0.9); g.lineWidth = 4; g.strokeText(t.text, x, y);
      g.fillStyle = rgb(colors[t.strong || (hover?.hit && hover.text === t.text) ? "ink" : "dim"]); g.fillText(t.text, x, y);
      if (t.hit) spots.push({ hit: t.hit, text: t.text, tip: t.tip, box });
    }
    g.globalAlpha = 1;
  }
  const ask = () => { frame ||= requestAnimationFrame(draw); };

  const find = (e) => {
    const r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const near = spots.filter((q) => q.id != null && Math.hypot(q.x - x, q.y - y) < q.r).at(-1);
    return near || spots.find((q) => q.hit && x > q.box[0] && x < q.box[2] && y > q.box[1] && y < q.box[3]) || null;
  };
  function over(q) {
    if (q?.id === hover?.id && q?.text === hover?.text) return;
    hover = q; el.style.cursor = q ? "pointer" : "grab"; ask();
    const tip = q?.b?.tip || q?.tip;
    if (!tip) return hideTip();
    const r = el.getBoundingClientRect(), at = q.box ? [q.box[0], q.box[1], q.box[2] - q.box[0], 18] : [q.x - q.r, q.y - q.r, q.r * 2, q.r * 2];
    showTip({ dataset: { tip }, getBoundingClientRect: () => new DOMRect(r.left + at[0], r.top + at[1], at[2], at[3]) });
  }
  const tilt = (dy) => { cam.pitch = Math.max(0.08, Math.min(spec.steep || 1.45, cam.pitch + dy)); };
  el.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, far: 0 }; el.setPointerCapture(e.pointerId); });
  el.addEventListener("pointermove", (e) => {
    if (!drag) return over(find(e));
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.far += Math.abs(dx) + Math.abs(dy);
    if (drag.far < 5) return;
    camTo = null; over(null); el.style.cursor = "grabbing"; cam.yaw -= dx * 0.008; tilt(dy * 0.006); drag.x = e.clientX; drag.y = e.clientY; ask();
  });
  el.addEventListener("pointerup", (e) => { const tap = drag && drag.far < 5; drag = null; el.style.cursor = "grab"; if (tap) { const q = find(e); hideTip(); if (q?.hit) q.hit(); else opts.pick?.(q?.id ?? null); } });
  el.addEventListener("pointercancel", () => { drag = null; });
  el.addEventListener("pointerleave", () => { if (!drag) over(null); });
  el.addEventListener("wheel", (e) => { if (!opts.wheel) return; e.preventDefault(); api.zoom(Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  new ResizeObserver(() => { W = el.clientWidth; H = el.clientHeight; el.width = W * devicePixelRatio; el.height = H * devicePixelRatio; if (W) { readColors(); cancelAnimationFrame(frame); frame = 0; draw(performance.now()); } }).observe(el);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (W) { readColors(); ask(); } });
  document.fonts.ready.then(ask);

  const api = {
    el,
    /* Show a layout. The same `k` keeps the camera; a new one flies everything to its new place. */
    show(k, next, o = {}) {
      opts = o; el.setAttribute("aria-label", o.label || ""); el.style.touchAction = o.wheel ? "none" : "pan-y"; hover = null;
      const moved = k !== key, cold = !now.size || !next.bodies.some((b) => now.has(b.id));
      if (moved) {
        from = cold ? new Map() : new Map(now); born = performance.now(); key = k;
        if (cold) cam = { ...next.cam, yaw: next.cam.yaw + 0.7, zoom: 1 };
        camTo = { t: born, from: { ...cam }, to: { ...next.cam, zoom: 1 } };
      }
      now = new Map(); spec = { ...EMPTY, ...next }; ask();
      return el;
    },
    zoom(k) { camTo = null; cam.zoom = Math.max(0.5, Math.min(6, cam.zoom * k)); ask(); },
    turn(dx, dy) { camTo = null; cam.yaw += dx; tilt(dy); ask(); },
    home() { camTo = { t: performance.now(), from: { ...cam }, to: { ...spec.cam, zoom: 1 } }; ask(); },
    probe: () => ({ spots: spots.map((q) => ({ ...q, b: undefined })), cam: { ...cam } }),
  };
  return api;
})();
