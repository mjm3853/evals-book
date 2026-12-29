/* Four 3D views of one trace set. Each layout answers a different question about outcomes that vary
   across many dimensions, and from one attempt to the next. */
"use strict";
{
  let judged = null;
  const cut = (t, n = 30) => t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t;
  const tipOf = (r) => `${r.id} · ${verdictWord[r.verdict]}\n${r.input.slice(0, 130)}${r.modes.length ? "\n" + r.modes.map(human).join(", ") : ""}`;
  const body = (r, p, rad, level) => ({ id: r.id, ring: !!judged?.ids.has(r.id), p, r: rad, kind: r.verdict, tip: tipOf(r), level });
  const tint = { pass: "ok", fail: "hot", todo: "axis" };
  const valuesOf = (rows, d) => uniq(rows.map((r) => r.tuple[d]).filter(Boolean)).sort();
  const share = (rows) => { const k = tally(rows); return k.done ? k.fail / k.done : null; };
  /* Tint for a group of traces: orange or blue only when its failure rate differs from the whole
     set's by more than chance would explain, and stronger the more labels it rests on. */
  function tintOf(group, all) {
    const k = tally(group), whole = share(all);
    if (!k.done) return { color: "axis", a: 0.18 };
    const ci = Stats.wilson(k.fail, k.done), real = ci.lo > whole ? "hot" : ci.hi < whole ? "ok" : null;
    return real ? { color: real, a: 0.15 + 0.4 * k.done / (k.done + 5) } : { color: "axis", a: 0.1 + 0.25 * k.done / (k.done + 5) };
  }
  /* The newest judge run on this set, and the traces where it and the label differ. */
  const judgeFor = (ds) => { const run = CC.runs().find((r) => r.judge && r.config.traces === ds.path); return run && { run, ids: new Set(run.judge.disagreements.map((d) => d.id)) }; };
  const focusOn = (d, v) => () => { const f = CC.ui.focus; CC.set({ focus: f?.d === d && f.v === v ? null : { d, v } }); };
  /* n points spread evenly over a disc of radius 1 */
  const disc = (i, n) => { const a = i * 2.39996, q = Math.sqrt((i + 0.5) / n); return [Math.cos(a) * q, Math.sin(a) * q]; };

  /* ---- Tower: three dimensions as width, depth and floors ---- */
  function axes(rows) {
    const dims = dimsOf(rows), size = (d) => valuesOf(rows, d).length, byDefault = [...dims].sort((a, b) => size(b) - size(a)).slice(0, 3);
    const saved = CC.ui.axes || [], ok = saved.length === byDefault.length && saved.every((d) => dims.includes(d)) && uniq(saved).length === saved.length;
    return ok ? saved : byDefault;
  }
  function cellsFor(rows, [dx, dz, dy], old = []) {
    const all = [...rows, ...old], X = valuesOf(all, dx), Z = dz ? valuesOf(all, dz) : [null], Y = dy ? valuesOf(all, dy) : [null], cells = [];
    Y.forEach((y, k) => Z.forEach((z, j) => X.forEach((x, i) => { const here = (r) => r.tuple[dx] === x && (!dz || r.tuple[dz] === z) && (!dy || r.tuple[dy] === y); cells.push({ i, j, k, x, y, z, rows: rows.filter(here), old: old.filter(here) }); })));
    return { X, Y, Z, cells };
  }
  /* Sets that can be laid over this one: same dimensions, some of the same values. Matching is by
     combination, never by id, because ids restart in every generated set. */
  const rivals = (ds) => { const rows = rowsOf(ds), dims = dimsOf(rows); return CC.sets().filter((d) => d !== ds && !!d.demo === !!ds.demo && dims.length && dimsOf(rowsOf(d)).sort().join() === [...dims].sort().join() && dims.every((x) => valuesOf(rowsOf(d), x).some((v) => valuesOf(rows, x).includes(v)))); };
  const rival = (ds) => rivals(ds).find((d) => d.path === CC.ui.vs);
  function tower(rows, ax, old = []) {
    const { X, Y, Z, cells } = cellsFor(rows, ax, old), [dx, dz, dy] = ax, F = Math.max(1.5, (X.length + Z.length) * 0.2), bodies = [], faces = [], lines = [];
    Y.forEach((_, k) => faces.push({ level: k, color: "face", a: 0.55, stroke: "axis", pts: [[0, k * F, 0], [X.length, k * F, 0], [X.length, k * F, Z.length], [0, k * F, Z.length]] }));
    for (const c of cells) {
      const y = c.k * F, sq = (m) => [[c.i + m, y, c.j + m], [c.i + 1 - m, y, c.j + m], [c.i + 1 - m, y, c.j + 1 - m], [c.i + m, y, c.j + 1 - m]];
      faces.push({ level: c.k, pts: sq(0.05), stroke: "line", ids: c.rows.map((r) => r.id), ...(c.rows.length ? tintOf(c.rows, rows) : { a: 0 }) });
      if (c.old.length) { const bad = share(c.old); faces.push({ level: c.k, pts: sq(0.1), stroke: bad == null ? "dim" : bad ? "hot" : "ok", w: 2, dash: c.rows.length ? null : [5, 4], ids: c.rows.map((r) => r.id) }); }
      const side = Math.min(3, Math.ceil(Math.sqrt(c.rows.length))), rad = Math.min(0.17, 0.36 / side);
      c.rows.forEach((r, n) => { const a = n % side, b = Math.floor(n / side) % side, up = Math.floor(n / side / side); bodies.push(body(r, [c.i + (a + 0.5) / side * 0.84 + 0.08, y + rad + up * rad * 2.2, c.j + (b + 0.5) / side * 0.84 + 0.08], rad, c.k)); });
    }
    for (const [x, z] of [[0, 0], [X.length, 0], [0, Z.length], [X.length, Z.length]]) for (let k = 1; k < Y.length; k++) lines.push({ level: k - 1, color: "axis", a: 0.7, pts: [[x, (k - 1) * F, z], [x, k * F, z]] });
    const labels = (cam) => {
      const nz = Math.cos(cam.yaw) > 0 ? Z.length : 0, nx = Math.sin(cam.yaw) > 0 ? X.length : 0, out = [];
      Y.forEach((v, k) => v && out.push({ p: [X.length - nx, k * F + 0.45, nz], text: cut(v, 40), strong: true, hit: focusOn(dy, v), tip: `${dy}: ${v}` }));
      X.forEach((v, i) => out.push({ p: [i + 0.5, 0, nz + (nz ? 0.12 : -0.12)], text: cut(v, 40), hit: focusOn(dx, v), tip: `${dx}: ${v}` }));
      Z.forEach((v, j) => v && out.push({ p: [nx + (nx ? 0.12 : -0.12), 0, j + 0.5], text: cut(v, 40), hit: focusOn(dz, v), tip: `${dz}: ${v}` }));
      return out;
    };
    return { bodies, faces, lines, labels, steep: 0.9, box: [[0, 0, 0], [X.length, (Y.length - 1) * F + 0.4, Z.length]], cam: { yaw: 0.62, pitch: 0.42 }, pad: { x: 195, top: 40, bottom: 40 } };
  }

  /* ---- Paths: a gate per dimension, one thread per trace. Values are ranked by pass rate, so a
     thread that keeps low has been through the values that fail most. ---- */
  const endsOf = (r) => r.verdict === "pass" ? ["Pass"] : r.verdict === "todo" ? ["Not labeled"] : r.modes.length ? r.modes : ["Fail, no mode yet"];
  function paths(rows) {
    const gap = 1.55, wide = 0.34, faces = [], lines = [], bodies = [], spot = new Map(), names = [], node = new Map(), done = tally(rows).done, worth = (v) => ({ Pass: 0, "Not labeled": 1, "Fail, no mode yet": 3 })[v] ?? 2, ends = uniq(rows.flatMap(endsOf)).sort((a, b) => worth(a) - worth(b) || a.localeCompare(b));
    const ranked = (d) => valuesOf(rows, d).map((v) => ({ v, bad: share(rows.filter((r) => r.tuple[d] === v)) ?? 0.5 })).sort((a, b) => a.bad - b.bad).map((x) => x.v);
    const stops = [...dimsOf(rows).map((d) => ({ d, name: d, values: ranked(d), of: (r) => [r.tuple[d]] })), { name: "outcome", values: ends, of: endsOf }], end = stops.length - 1;
    stops.forEach((q, i) => {
      const x = i * gap;
      faces.push({ level: -1, color: "face", a: 0.25, stroke: "line", pts: [[x, -1, -wide - 0.2], [x, 1, -wide - 0.2], [x, 1, wide + 0.2], [x, -1, wide + 0.2]] });
      names.push({ p: [x, 1.18, 0], text: q.name, strong: true, mid: true });
      q.values.forEach((v, k) => {
        const mine = rows.filter((r) => q.of(r).includes(v)), size = 0.04 + 0.11 * Math.sqrt(mine.length / rows.length), n = q.values.length;
        const y = n > 1 ? 0.8 - 1.6 * k / (n - 1) : 0, z = 0, c = [x, y, z];
        node.set(i + "|" + v, c);
        faces.push({ pts: Array.from({ length: 24 }, (_, m) => [x, y + Math.sin(m / 12 * Math.PI) * (size + 0.04), z + Math.cos(m / 12 * Math.PI) * (size + 0.04)]), stroke: "axis", ...(i === end ? { color: "axis", a: 0.15 } : tintOf(mine, rows)) });
        mine.filter((r) => q.of(r)[0] === v).forEach((r, m, a) => { const [u, w] = disc(m, a.length); spot.set(r.id + "|" + i, [x, y + u * size, z + w * size]); });
        const k2 = tally(mine);
        names.push({ p: i === end ? [x + size, y, z] : [x, y + size + 0.1, z], text: cut(human(v), 34), mid: i !== end, hit: q.d ? focusOn(q.d, v) : null, tip: `${q.name}: ${human(v)}\n${plural(mine.length, "trace")}${k2.done ? `, ${k2.fail} of ${k2.done} labeled fail` : ""}` });
      });
    });
    if (done) names.push({ p: [0, 0.8, wide + 0.2], text: "fails least" }, { p: [0, -0.8, wide + 0.2], text: "fails most" });
    const bend = (a, b) => Array.from({ length: 13 }, (_, k) => { const t = k / 12, e = t * t * (3 - 2 * t); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e]; });
    const many = rows.length > 150;
    for (const r of rows) {
      const pts = stops.map((_, i) => spot.get(r.id + "|" + i)).filter(Boolean), look = { id: r.id, color: tint[r.verdict], w: many ? 1 : 1.6, a: many ? 0.35 : 0.7 };
      if (pts.length > 1) lines.push({ ...look, pts: pts.slice(1).flatMap((p, i) => bend(pts[i], p)) });
      for (const m of endsOf(r).slice(1)) if (pts.length > 1) lines.push({ ...look, w: 1, a: look.a * 0.6, pts: bend(pts.at(-2), node.get(end + "|" + m)) });
      bodies.push(body(r, spot.get(r.id + "|" + end), many ? 0.03 : 0.05));
    }
    return { bodies, faces, lines, labels: () => names, box: [[0, -1, -wide - 0.2], [end * gap, 1.2, wide + 0.2]], cam: { yaw: 0.42, pitch: 0.16 }, pad: { x: 100, top: 60, bottom: 50 } };
  }

  /* ---- Likeness: traces that say similar things float near each other ---- */
  const memo = new Map(), CAP = 250;
  function alike(all, field) {
    const rows = all.slice(0, CAP), key = field + "\n" + rows.map((r) => r.id + r[field].length).join();
    if (memo.has(key)) return memo.get(key);
    const docs = rows.map((r) => uniq(r[field].toLowerCase().match(/[\p{L}\p{N}']{3,}/gu) || [])), df = new Map(), n = rows.length;
    for (const d of docs) for (const w of d) df.set(w, (df.get(w) || 0) + 1);
    const vec = docs.map((d) => { const m = new Map(d.filter((w) => df.get(w) < Math.max(3, n * 0.4)).map((w) => [w, Math.log(1 + n / df.get(w))])), l = Math.hypot(...m.values()) || 1; for (const [w, x] of m) m.set(w, x / l); return m; });
    const sim = vec.map((a) => vec.map((b) => { let x = 0; for (const [w, v] of a) x += v * (b.get(w) || 0); return x; }));
    const near = sim.map((q, i) => q.map((v, j) => ({ j, v })).filter((x) => x.j !== i && x.v > 0).sort((a, b) => b.v - a.v).slice(0, 3));
    const rnd = Stats.rng(7), P = rows.map(() => [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]), k = 1 / Math.cbrt(n);
    for (let step = 0, heat = 0.12; step < 220; step++, heat *= 0.985) {
      const M = P.map((p) => p.map((v) => -v * 0.35));
      for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) { const d = P[i].map((v, a) => v - P[j][a]), l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 + 1e-4, f = k * k / l * 0.5; for (let a = 0; a < 3; a++) { M[i][a] += d[a] * f; M[j][a] -= d[a] * f; } }
      near.forEach((q, i) => q.forEach(({ j, v }) => { for (let a = 0; a < 3; a++) { const f = (P[j][a] - P[i][a]) * (0.6 + 3 * v); M[i][a] += f; M[j][a] -= f; } }));
      P.forEach((p, i) => { const l = Math.hypot(...M[i]) || 1; for (let a = 0; a < 3; a++) p[a] += M[i][a] / l * Math.min(l, heat); });
    }
    const top = Math.max(...P.flat().map(Math.abs)) || 1, out = { P: P.map((p) => p.map((v) => v / top)), near };
    if (memo.size > 8) memo.clear();
    memo.set(key, out);
    return out;
  }
  /* Each trace's closest neighbor, once per pair. */
  function pairs(rows, field) {
    const { near } = alike(rows, field), seen = new Map();
    near.forEach((q, i) => { if (q[0]) seen.set([i, q[0].j].sort((a, b) => a - b).join(), { a: rows[i], b: rows[q[0].j], i, j: q[0].j, v: q[0].v }); });
    return [...seen.values()].map((p) => ({ ...p, split: p.a.a && p.b.a && p.a.verdict !== p.b.verdict })).sort((a, b) => b.v - a.v);
  }
  function likeness(rows, field) {
    const { P } = alike(rows, field), rad = Math.max(0.018, Math.min(0.05, 0.16 / Math.cbrt(P.length))), low = -1.12, faces = [], lines = [];
    for (let i = -4; i <= 4; i++) lines.push({ color: "line", level: -1, pts: [[i / 4 * 1.1, low, -1.1], [i / 4 * 1.1, low, 1.1]] }, { color: "line", level: -1, pts: [[-1.1, low, i / 4 * 1.1], [1.1, low, i / 4 * 1.1]] });
    P.forEach((p, i) => lines.push({ level: 0, id: rows[i].id, color: "axis", a: 0.45, pts: [p, [p[0], low, p[2]]] }));
    for (const q of pairs(rows, field)) lines.push({ level: 0, color: q.split ? "hot" : "dim", a: q.split ? 1 : 0.6, w: q.split ? 3 : 1.2, pts: [P[q.i], P[q.j]] });
    return { bodies: P.map((p, i) => body(rows[i], p, rad, 0)), faces, lines, box: [[-1.1, low, -1.1], [1.1, 1, 1.1]], cam: { yaw: 0.5, pitch: 0.36 }, pad: { x: 40, top: 30, bottom: 30 } };
  }

  /* ---- Repeats: the same trace, run again and again. Attempts are interchangeable, so each path
     draws its passes first and then its fails: only how many of each there were means anything. ---- */
  const repeatRuns = () => CC.allRepeats(CC.dataset());
  const SEP = "\u0001", traceOf = (id) => id?.split(SEP)[0] ?? null;
  /* What a run did differently: the config settings that aren't the same in every repeat run. */
  const runLabel = (run, all) => Object.entries(run.config).filter(([k, v]) => all.some((x) => txt(x.run.config[k]) !== txt(v))).map(([k, v]) => `${human(k)} ${txt(v)}`).join(", ") || (run.when ? when(run.when) : run.name);
  function laneBy(rows) {
    const runs = repeatRuns(), options = [...(runs.length > 1 ? ["run"] : []), ...dimsOf(rows)];
    return { options: options.length ? options : ["all"], by: options.includes(CC.ui.lanes) ? CC.ui.lanes : options[0] || "all" };
  }
  function lanes(rows) {
    const runs = repeatRuns(), { by } = laneBy(rows), row = (r, x, k) => ({ r, key: k ? r.id + SEP + k : r.id, k: x.filter(Boolean).length, n: x.length });
    const of = (run, k, pick = () => true) => rows.filter((r) => run.by.has(r.id) && pick(r)).map((r) => row(r, run.by.get(r.id), k));
    const out = by === "run" ? runs.slice(0, 5).map((x, k) => ({ name: runLabel(x.run, runs), list: of(x, k) })) : by === "all" ? [{ name: "every trace", list: of(runs[0], 0) }] : valuesOf(rows, by).map((v) => ({ name: v, list: of(runs[0], 0, (r) => r.tuple[by] === v) }));
    for (const l of out) l.list.sort((a, b) => b.k / b.n - a.k / a.n);
    return out.filter((l) => l.list.length);
  }
  function peaks(rows) {
    const all = lanes(rows), total = all.reduce((a, l) => a + l.list.length, 0), N = Math.max(...all.flatMap((l) => l.list.map((x) => x.n))), room = 3.6, space = room * 0.22 / all.length, step = (room - space * all.length) / total, sx = 3.4 / N, sy = 1.1 / N, faces = [], lines = [], bodies = [], names = [];
    let z = 0;
    for (const l of all) {
      const z0 = z;
      for (const x of l.list) {
        z += step; const at = z - step / 2, id = x.key, up = x.k, look = { level: 0, id, w: total > 160 ? 1.2 : 2.2, a: 0.95 };
        if (up) lines.push({ ...look, color: "ok", pts: [[0, 0, at], [up * sx, up * sy, at]] });
        if (up < x.n) lines.push({ ...look, color: "hot", pts: [[up * sx, up * sy, at], [x.n * sx, (2 * up - x.n) * sy, at]] });
        bodies.push({ ...body(x.r, [x.n * sx, (2 * up - x.n) * sy, at], Math.min(0.055, step * 0.45), 0), id, ring: false, kind: up * 2 >= x.n ? "pass" : "fail", tip: `${x.r.id} · passed ${up} of ${x.n} attempts\n${x.r.input.slice(0, 130)}` });
      }
      faces.push({ level: -1, color: "axis", a: 0.15, stroke: "axis", pts: [[0, 0, z0], [N * sx, 0, z0], [N * sx, 0, z], [0, 0, z]] });
      names.push({ p: [0, 0, (z0 + z) / 2], text: cut(l.name, 34), strong: true, tip: `${l.name}\n${plural(l.list.length, "trace")}` });
      z += space;
    }
    const low = z - space;
    names.push({ p: [N * sx, N * sy, 0], text: "passes every time" }, { p: [N * sx, -N * sy, low], text: "fails every time" }, { p: [N * sx, 0, low], text: "half and half" });
    return { bodies, faces, lines, labels: () => names, box: [[0, -N * sy, 0], [N * sx, N * sy, low]], cam: { yaw: 0.62, pitch: 0.34 }, pad: { x: 170, top: 50, bottom: 50 } };
  }
  /* Unbiased from n attempts: chance that `m` fresh attempts all pass, and that two attempts disagree. */
  const allPass = (k, n, m) => { let p = 1; for (let i = 0; i < m; i++) p *= Math.max(0, k - i) / (n - i); return p; };
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

  /* ---- what each view says in words, beside the picture ---- */
  const likeBy = () => segs("like", [["input", "By question"], ["output", "By reply"]], CC.ui.like || "input", (v) => CC.set({ like: v }));
  const fact = (big, small) => h("p", { class: "big", css: { "font-size": "52px" } }, big, h("small", null, small));
  const failNote = (rows) => { const k = tally(rows); return k.done ? `${k.fail} of ${k.done} fail` : `${k.n} to label`; };
  /* Two sets side by side: what each covered, then failures by dimension value. Single squares hold
     too few traces, and different questions, to be read as better or worse. */
  function compared(rows, old, cells, ds, vs) {
    const n = (f) => cells.filter(f).length, now = tally(rows), was = tally(old);
    return h("div", { class: "stack" }, h("p", { class: "small" }, `Frames show ${vs.name}. A dashed frame is a combination only it covered.${was.done ? " Orange frames had a failure there, blue ones didn't." : ""}`),
      grid({ cols: ["Combinations", "Count"], rows: [["In both sets", n((c) => c.rows.length && c.old.length)], [`Only in ${ds.name}`, n((c) => c.rows.length && !c.old.length)], [`Only in ${vs.name}`, n((c) => !c.rows.length && c.old.length)], ["In neither", n((c) => !c.rows.length && !c.old.length)]] }),
      now.done > 0 && was.done > 0 ? [h("h3", null, "Failing of labeled"), grid({ cols: ["", vs.name, ds.name], rows: [["All traces", old, rows], ...dimsOf(rows).flatMap((d) => valuesOf([...rows, ...old], d).map((v) => [v, old.filter((r) => r.tuple[d] === v), rows.filter((r) => r.tuple[d] === v)]))].map(([v, a, b]) => [v, ...[a, b].map((x) => { const k = tally(x); return `${k.fail}/${k.done}`; })]) }), h("p", { class: "small dim" }, "The two sets ask different questions, so treat small differences as noise.")] : h("p", { class: "small dim" }, "Label both sets to compare how they fail."));
  }
  const VIEWS = {
    tower: { name: "Tower", needs: (rows) => dimsOf(rows).length > 0 || "These traces have no dimension values to build with. Sets made with generate_traces.py do.",
      layout: (rows, wheel) => tower(rows, axes(rows), wheel ? rowsOf(rival(CC.dataset())) : []),
      side(rows) {
        const ax = axes(rows), dims = dimsOf(rows), ds = CC.dataset(), vs = rival(ds), old = rowsOf(vs), { cells } = cellsFor(rows, ax, old), used = cells.filter((c) => c.rows.length), bad = used.map((c) => ({ c, k: tally(c.rows) })).filter((x) => x.k.fail).sort((a, b) => b.k.fail - a.k.fail || b.k.fail / b.k.done - a.k.fail / a.k.done).slice(0, 5);
        const swap = (i) => (v) => { const next = [...ax], j = next.indexOf(v); if (j >= 0) next[j] = next[i]; next[i] = v; CC.set({ axes: next }); };
        return [h("p", null, "Every square is one combination of what a user might bring. Empty squares are cases you have never seen the app handle."), fact(used.length, `of ${cells.length} combinations tried`),
          h("div", { class: "stack tight" }, ax.map((d, i) => choose("ax" + i, ["Width", "Depth", "Floors"][i], dims, d, swap(i)))),
          rivals(ds).length > 0 && choose("vs", "Compare with", ["nothing", ...rivals(ds).map((d) => d.name)], vs?.name || "nothing", (n) => CC.set({ vs: rivals(ds).find((d) => d.name === n)?.path || null })),
          vs && compared(rows, old, cells, ds, vs),
          bad.length > 0 && [h("h3", null, "Squares with the most failures"), h("div", { class: "stack tight" }, bad.map(({ c, k }) => h("button", { class: "near", on: { click: () => CC.filter({ dims: Object.fromEntries(ax.map((d, i) => [d, [c.x, c.z, c.y][i]])) }) } }, V("fail", `${k.fail} of ${k.done}`), h("span", { class: "small" }, [c.x, c.z, c.y].filter(Boolean).join(", ")))))]];
      } },
    paths: { name: "Paths", needs: (rows) => dimsOf(rows).length > 0 || VIEWS.tower.needs(rows), layout: paths,
      side(rows) {
        const all = share(rows), vals = dimsOf(rows).flatMap((d) => valuesOf(rows, d).map((v) => { const mine = rows.filter((r) => r.tuple[d] === v), k = tally(mine); return { d, v, k, n: mine.length, bad: k.done ? k.fail / k.done : null }; }));
        const worst = vals.filter((x) => x.bad != null).sort((a, b) => b.bad - a.bad || b.k.done - a.k.done).slice(0, 7);
        return [h("p", null, "Each thread is one trace, passing through a gate for every dimension to its outcome. Once traces are labeled, values are ranked: the ones that fail most sit lowest. Click a value to light up only its threads."),
          all == null ? fact(rows.length, "threads, none labeled yet") : fact(pct(all), "of labeled threads fail"),
          worst.length > 0 && [h("h3", null, "Values whose threads fail most"), bars(worst.map((x) => ({ label: x.v, value: x.bad, note: `${x.k.fail} of ${x.k.done}`, tip: `${x.d}: ${x.v}`, click: focusOn(x.d, x.v) })), { max: 1 }), worst.some((x) => x.k.done < 20) && h("p", { class: "small dim" }, "Some of these rest on only a few traces, so expect them to move as you label more.")]];
      } },
    likeness: { name: "Likeness", needs: (rows) => pairs(rows, CC.ui.like || "input").length > 0 || "These texts share no uncommon words, so there is nothing to place them by.",
      stuck: () => likeBy(), layout: (rows) => likeness(rows, CC.ui.like || "input"),
      side(rows) {
        const field = CC.ui.like || "input", all = pairs(rows, field), split = all.filter((p) => p.split), { done, pass, fail } = tally(rows), both = all.filter((p) => p.a.a && p.b.a).length, luck = done > 1 ? both * 2 * pass * fail / (done * (done - 1)) : 0;
        return [h("p", null, "Traces that share uncommon words float close together. A line joins each one to its closest match; a thick orange line means the two got opposite labels."),
          likeBy(),
          fact(split.length, `of ${plural(all.length, "closest pair")} ${split.length === 1 ? "disagrees" : "disagree"}`), done > 1 && h("p", { class: "small" }, `If likeness had nothing to do with failing, about ${Math.round(luck)} would. ${split.length < luck * 0.7 ? "Fewer means similar traces tend to get the same label." : split.length > luck * 1.3 ? "More means your labels often flip between similar traces." : "This is close to that, so don't read much into it."}`),
          split.length ? [h("h3", null, "Alike, but labeled differently"), h("div", { class: "stack" }, split.slice(0, 5).map((p) => h("div", { class: "stack tight" }, [p.a, p.b].map((r) => h("button", { class: "near", on: { click: () => CC.set({ trace: r.id }) } }, V(r.verdict, r.id), h("span", { class: "clip small" }, r.input)))))), h("p", { class: "small dim" }, "Worth a second look: the app may be inconsistent here, or the labeling rule may be.")]
            : h("p", { class: "dim small" }, done ? "No closest pair has opposite labels." : "Once you label some traces, pairs that look alike but got different labels are listed here."),
          h("p", { class: "small dim" }, `Directions mean nothing, only closeness does, and squeezing this into 3D bends it a little. ${rows.length > CAP ? `Showing the first ${CAP} traces.` : "It compares words, not meaning."}`)];
      } },
    repeats: { name: "Repeats", needs: () => repeatRuns().length > 0 || ["There are no repeated attempts for this set yet. An app can pass once and fail the next time on the same question, and one label per trace can't show that.", "Log a run whose rows have id, attempt and passed, and whose config names this traces file. To see the view now, turn on fake labels."],
      layout: peaks,
      side(rows) {
        const all = lanes(rows), { options, by } = laneBy(rows), first = all.flatMap((l) => by === "run" && l !== all[0] ? [] : l.list), solid = first.filter((x) => !x.k).length, sure = first.filter((x) => x.k === x.n).length, m = Math.min(3, ...first.map((x) => x.n));
        const rate = (list, q) => pct(mean(list.map((x) => allPass(x.k, x.n, q))));
        return [h("p", null, "The same question, asked again and again. Each path climbs once per pass, then drops once per fail. Steady traces end at the top or bottom edge; coin flips end in the middle."),
          options.length > 1 && choose("lanes", "Lanes", options, by, (v) => CC.set({ lanes: v })),
          fact(first.length - solid - sure, `of ${first.length} traces go both ways`), keyRepeat(sure, solid), by === "run" && h("p", { class: "small dim" }, `Counted in the newest run, ${all[0].name}.`),
          h("h3", null, "Chance of passing"), grid({ cols: ["", "Once", `${m} in a row`, "Traces"], rows: all.map((l) => [l.name, rate(l.list, 1), rate(l.list, m), l.list.length]) }),
          h("p", { class: "small dim" }, "The gap between the two columns is what a single pass rate hides.")];
      } },
  };
  const keyRepeat = (sure, solid) => h("div", { class: "row small" }, V("pass", `${sure} always pass`), V("fail", `${solid} always fail`));

  const offFor = (rows) => { const f = CC.ui.focus; if (!f || !rows.some((r) => r.tuple[f.d] === f.v)) return null; const on = new Set(rows.filter((r) => r.tuple[f.d] === f.v).map((r) => r.id)); return (id) => !on.has(traceOf(id)); };
  /* The scene as an element, for any page. Null when this set can't fill it. */
  CC.space = (id, { wheel = false } = {}) => {
    const ds = CC.dataset(), rows = rowsOf(ds), v = VIEWS[id];
    judged = wheel && ds ? judgeFor(ds) : null;
    if (!rows.length || v.needs(rows) !== true) return null;
    const spec = v.layout(rows, wheel);
    return CC.scene.show([ds.path, id, axes(rows), CC.ui.like, id === "repeats" && laneBy(rows).by, wheel].join("|"), spec, { wheel, off: offFor(rows), current: wheel ? CC.ui.trace : null, pick: (t) => wheel ? CC.set({ trace: traceOf(t) }) : t && CC.openTrace(t),
      label: `3D ${v.name.toLowerCase()} view of ${plural(rows.length, "trace")} in ${ds.name}: ${failNote(rows)}. The Traces page lists the same traces as text.` });
  };

  CC.view({ id: "space", more: true, name: "Space",
    key(e) {
      const S = CC.scene, rows = rowsOf(CC.dataset()), go = { ArrowLeft: () => S.turn(-0.12, 0), ArrowRight: () => S.turn(0.12, 0), ArrowUp: () => S.turn(0, 0.08), ArrowDown: () => S.turn(0, -0.08), "+": () => S.zoom(1.2), "=": () => S.zoom(1.2), "-": () => S.zoom(1 / 1.2), 0: () => S.home() }[e.key];
      if (go) { e.preventDefault(); go(); }
      const id = Object.keys(VIEWS)[+e.key - 1]; if (id) CC.set({ space: id });
      if (e.key === "j" || e.key === "k") { const at = rows.findIndex((r) => r.id === CC.ui.trace), to = rows[at < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, at + (e.key === "j" ? 1 : -1)))]; if (to) CC.set({ trace: to.id }); }
    },
    render() {
      const ds = CC.dataset(), rows = rowsOf(ds), id = VIEWS[CC.ui.space] ? CC.ui.space : "tower", v = VIEWS[id];
      if (!ds) return h("div", { class: "pad stack" }, h("h1", null, "No traces yet"), h("p", null, CC.next().text), cmd(CC.next().cmd));
      const why = v.needs(rows), cur = rows.find((r) => r.id === CC.ui.trace), f = offFor(rows) && CC.ui.focus;
      return h("div", { class: "space" },
        h("div", { class: "stage" }, why === true ? CC.space(id, { wheel: true }) : h("div", { class: "none stack" }, h("h2", null, "Nothing to draw here yet"), [why].flat().map((t) => h("p", null, t))),
          h("div", { class: "row over" }, segs("space", Object.entries(VIEWS).map(([k, x]) => [k, x.name]), id, (k) => CC.set({ space: k })), f && h("button", { class: "tag", tip: "Show every trace again", on: { click: () => CC.set({ focus: null }) } }, h("span", { class: "dim" }, "Only"), f.v, " ×")),
          why === true && h("div", { class: "row over low" }, h("span", { class: "small dim" }, "Drag to turn, scroll to zoom, click a trace", id !== "repeats" && judged?.ids.size > 0 && [h("br"), `Dashed ring: ${ds.faked ? "the fake judge and the fake label" : `${judged.run.name} and your label`} differ (${judged.ids.size})`]), h("div", { class: "seg" }, h("button", { class: "btn", id: "zo", "aria-label": "Zoom out", on: { click: () => CC.scene.zoom(1 / 1.3) } }, "−"), h("button", { class: "btn", id: "zi", "aria-label": "Zoom in", on: { click: () => CC.scene.zoom(1.3) } }, "+"), h("button", { class: "btn", id: "zh", on: { click: CC.scene.home } }, "Reset")))),
        h("aside", { class: "side", "data-keep": "space" },
          cur && h("div", { class: "stack picked" }, h("div", { class: "row spread" }, h("div", { class: "row" }, h("h2", null, cur.id), V(cur.verdict)), h("div", { class: "row" }, link("Read trace", () => CC.openTrace(cur.id)), link("Close", () => CC.set({ trace: null })))),
            Object.keys(cur.tuple).length > 0 && h("p", { class: "small dim" }, Object.values(cur.tuple).join(", ")), h("p", null, cut(cur.input, 220)), cur.a?.note && h("div", { class: "note " + cur.verdict }, cur.a.note), cur.modes.length > 0 && h("div", { class: "row tight" }, cur.modes.map((m) => h("button", { class: "tag", on: { click: () => CC.filter({ mode: m }) } }, human(m))))),
          h("div", { class: "stack", css: { gap: "14px" } }, why === true ? v.side(rows) : v.stuck?.(), id !== "repeats" && keyLine(tally(rows)))));
    } });
}
