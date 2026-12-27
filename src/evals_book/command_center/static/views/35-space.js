/* Four 3D views of one trace set. Each layout answers a different question about outcomes that vary
   across many dimensions, and from one attempt to the next. */
"use strict";
{
  const cut = (t, n = 30) => t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t;
  const tipOf = (r) => `${r.id} · ${verdictWord[r.verdict]}\n${r.input.slice(0, 130)}${r.modes.length ? "\n" + r.modes.map(human).join(", ") : ""}`;
  const body = (r, p, rad, level) => ({ id: r.id, p, r: rad, kind: r.verdict, tip: tipOf(r), level });
  const tint = { pass: "ok", fail: "hot", todo: "axis" };
  const valuesOf = (rows, d) => uniq(rows.map((r) => r.tuple[d]).filter(Boolean)).sort();
  const share = (rows) => { const k = tally(rows); return k.done ? k.fail / k.done : null; };
  const focusOn = (d, v) => () => { const f = CC.ui.focus; CC.set({ focus: f?.d === d && f.v === v ? null : { d, v } }); };
  /* n points spread evenly over a disc of radius 1 */
  const disc = (i, n) => { const a = i * 2.39996, q = Math.sqrt((i + 0.5) / n); return [Math.cos(a) * q, Math.sin(a) * q]; };

  /* ---- Tower: three dimensions as width, depth and floors ---- */
  function axes(rows) {
    const dims = dimsOf(rows), size = (d) => valuesOf(rows, d).length, byDefault = [...dims].sort((a, b) => size(b) - size(a)).slice(0, 3);
    const saved = CC.ui.axes || [], ok = saved.length === byDefault.length && saved.every((d) => dims.includes(d)) && uniq(saved).length === saved.length;
    return ok ? saved : byDefault;
  }
  function cellsFor(rows, [dx, dz, dy]) {
    const X = valuesOf(rows, dx), Z = dz ? valuesOf(rows, dz) : [null], Y = dy ? valuesOf(rows, dy) : [null], cells = [];
    Y.forEach((y, k) => Z.forEach((z, j) => X.forEach((x, i) => cells.push({ i, j, k, x, y, z, rows: rows.filter((r) => r.tuple[dx] === x && (!dz || r.tuple[dz] === z) && (!dy || r.tuple[dy] === y)) }))));
    return { X, Y, Z, cells };
  }
  function tower(rows, ax) {
    const { X, Y, Z, cells } = cellsFor(rows, ax), [dx, dz, dy] = ax, F = Math.max(1.5, (X.length + Z.length) * 0.2), bodies = [], faces = [], lines = [];
    Y.forEach((_, k) => faces.push({ level: k, color: "face", a: 0.55, stroke: "axis", pts: [[0, k * F, 0], [X.length, k * F, 0], [X.length, k * F, Z.length], [0, k * F, Z.length]] }));
    for (const c of cells) {
      const y = c.k * F, m = 0.06, bad = share(c.rows), sq = [[c.i + m, y, c.j + m], [c.i + 1 - m, y, c.j + m], [c.i + 1 - m, y, c.j + 1 - m], [c.i + m, y, c.j + 1 - m]];
      faces.push({ level: c.k, pts: sq, stroke: "line", color: bad ? "hot" : bad === 0 ? "ok" : "axis", ids: c.rows.map((r) => r.id), a: !c.rows.length ? 0 : bad ? 0.12 + bad * 0.3 : 0.2 });
      const side = Math.min(3, Math.ceil(Math.sqrt(c.rows.length))), rad = Math.min(0.17, 0.36 / side);
      c.rows.forEach((r, n) => { const a = n % side, b = Math.floor(n / side) % side, up = Math.floor(n / side / side); bodies.push(body(r, [c.i + (a + 0.5) / side * 0.84 + 0.08, y + rad + up * rad * 2.2, c.j + (b + 0.5) / side * 0.84 + 0.08], rad, c.k)); });
    }
    for (const [x, z] of [[0, 0], [X.length, 0], [0, Z.length], [X.length, Z.length]]) for (let k = 1; k < Y.length; k++) lines.push({ level: k - 1, color: "axis", a: 0.7, pts: [[x, (k - 1) * F, z], [x, k * F, z]] });
    const labels = (cam) => {
      const nz = Math.cos(cam.yaw) > 0 ? Z.length : 0, nx = Math.sin(cam.yaw) > 0 ? X.length : 0, out = [];
      Y.forEach((v, k) => v && out.push({ p: [X.length - nx, k * F, nz], text: cut(v, 40), strong: true, hit: focusOn(dy, v), tip: `${dy}: ${v}` }));
      X.forEach((v, i) => out.push({ p: [i + 0.5, 0, nz + (nz ? 0.12 : -0.12)], text: cut(v, 40), hit: focusOn(dx, v), tip: `${dx}: ${v}` }));
      Z.forEach((v, j) => v && out.push({ p: [nx + (nx ? 0.12 : -0.12), 0, j + 0.5], text: cut(v, 40), hit: focusOn(dz, v), tip: `${dz}: ${v}` }));
      return out;
    };
    return { bodies, faces, lines, labels, box: [[0, 0, 0], [X.length, (Y.length - 1) * F + 0.4, Z.length]], cam: { yaw: 0.62, pitch: 0.42 }, pad: { x: 195, top: 40, bottom: 40 } };
  }

  /* ---- Tunnel: one ring per dimension, one thread per trace, ending at what happened ---- */
  const endOf = (r) => r.verdict === "pass" ? "Pass" : r.verdict === "todo" ? "Not labeled" : r.modes[0] || "Fail, no mode yet";
  function tunnel(rows) {
    const dims = dimsOf(rows), stops = [...dims.map((d) => ({ d, name: d, values: valuesOf(rows, d), of: (r) => r.tuple[d] })), { name: "outcome", values: uniq(rows.map(endOf)).sort((a, b) => (b === "Pass") - (a === "Pass") || a.localeCompare(b)), of: endOf }];
    const gap = 1.95, faces = [], lines = [], bodies = [], spot = new Map(), names = [];
    stops.forEach((q, i) => {
      const x = i * gap, ring = Array.from({ length: 49 }, (_, k) => [x, Math.sin(k / 24 * Math.PI), Math.cos(k / 24 * Math.PI)]);
      lines.push({ pts: ring, color: "axis", a: 0.8 }); names.push({ p: [x, 1.6, 0], text: q.name, strong: true, mid: true });
      q.values.forEach((v, k) => {
        const a = Math.PI / 2 - k / q.values.length * 2 * Math.PI, c = [x, Math.sin(a), Math.cos(a)], mine = rows.filter((r) => q.of(r) === v), size = 0.07 + 0.19 * Math.sqrt(mine.length / rows.length), bad = share(mine);
        faces.push({ pts: Array.from({ length: 20 }, (_, m) => [x, c[1] + Math.sin(m / 10 * Math.PI) * (size + 0.05), c[2] + Math.cos(m / 10 * Math.PI) * (size + 0.05)]), color: bad == null ? "axis" : bad >= 0.5 ? "hot" : "ok", a: bad == null ? 0.25 : 0.12 + Math.abs(bad - 0.5) * 0.5, stroke: "axis" });
        mine.forEach((r, m) => { const [u, w] = disc(m, mine.length); spot.set(r.id + "|" + i, [x, c[1] + u * size, c[2] + w * size]); });
        names.push({ p: [x, c[1] * 1.3, c[2] * 1.3], text: cut(q.d ? v : human(v), 24), hit: q.d ? focusOn(q.d, v) : null, tip: `${q.name}: ${human(v)}\n${plural(mine.length, "trace")}${bad == null ? "" : `, ${pct(bad)} of labeled ones fail`}` });
      });
    });
    const end = stops.length - 1;
    for (const r of rows) {
      const pts = stops.map((_, i) => spot.get(r.id + "|" + i)).filter(Boolean), path = [];
      for (let i = 1; i < pts.length; i++) for (let k = i > 1 ? 1 : 0; k <= 12; k++) { const t = k / 12, e = t * t * (3 - 2 * t), a = pts[i - 1], b = pts[i]; path.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e]); }
      if (path.length) lines.push({ id: r.id, pts: path, color: tint[r.verdict], w: rows.length > 150 ? 1 : 1.6, a: rows.length > 150 ? 0.35 : 0.7 });
      bodies.push(body(r, spot.get(r.id + "|" + end), rows.length > 150 ? 0.03 : 0.05));
    }
    return { bodies, faces, lines, labels: () => names, box: [[0, -1.15, -1.15], [end * gap, 1.6, 1.15]], cam: { yaw: 0.68, pitch: 0.22 }, pad: { x: 110, top: 50, bottom: 40 } };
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

  /* ---- Repeats: the same trace, run again and again ---- */
  function walks(rows, reps) {
    const list = rows.filter((r) => reps.has(r.id)).map((r) => ({ r, o: reps.get(r.id) })).map((x) => ({ ...x, k: x.o.filter(Boolean).length })).sort((a, b) => b.k / b.o.length - a.k / a.o.length);
    const N = Math.max(...list.map((x) => x.o.length)), wide = 3, sx = 4.2 / N, sy = 1.25 / N, Z = (i) => (list.length < 2 ? 0.5 : i / (list.length - 1)) * wide, lines = [], bodies = [], faces = [];
    faces.push({ level: -1, color: "axis", a: 0.14, stroke: "axis", pts: [[0, 0, 0], [N * sx, 0, 0], [N * sx, 0, wide], [0, 0, wide]] });
    list.forEach(({ r, o, k }, i) => {
      let y = 0; const z = Z(i);
      for (let a = 0, start = 0; a < o.length; a++) if (o[a + 1] !== o[start] || a === o.length - 1) { const len = a - start + 1, to = y + (o[start] ? len : -len); lines.push({ level: 0, id: r.id, color: o[start] ? "ok" : "hot", w: list.length > 80 ? 1.2 : 2.4, a: 0.95, pts: [[start * sx, y * sy, z], [(a + 1) * sx, to * sy, z]] }); y = to; start = a + 1; }
      bodies.push({ ...body(r, [o.length * sx, y * sy, z], Math.min(0.05, wide / list.length * 0.42), 0), kind: k * 2 >= o.length ? "pass" : "fail", tip: `${r.id} · passed ${k} of ${o.length} attempts\n${r.input.slice(0, 130)}` });
    });
    const labels = () => [{ p: [N * sx, N * sy, 0], text: "passes every time", strong: true }, { p: [N * sx, -N * sy, wide], text: "fails every time", strong: true }, { p: [N * sx, 0, wide], text: "half and half", strong: true }, { p: [0, 0, wide], text: "attempt 1" }];
    return { bodies, faces, lines, labels, box: [[0, -N * sy, 0], [N * sx, N * sy, wide]], cam: { yaw: 0.42, pitch: 0.3 }, pad: { x: 120, top: 40, bottom: 40 } };
  }
  /* Unbiased from n attempts: chance that `m` fresh attempts all pass, and that two attempts disagree. */
  const allPass = (k, n, m) => { let p = 1; for (let i = 0; i < m; i++) p *= Math.max(0, k - i) / (n - i); return p; };
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

  /* ---- what each view says in words, beside the picture ---- */
  const fact = (big, small) => h("p", { class: "big", css: { "font-size": "52px" } }, big, h("small", null, small));
  const failNote = (rows) => { const k = tally(rows); return k.done ? `${k.fail} of ${k.done} fail` : `${k.n} to label`; };
  const VIEWS = {
    tower: { name: "Tower", needs: (rows) => dimsOf(rows).length > 0 || "These traces have no dimension values to build with. Sets made with generate_traces.py do.",
      layout: (rows) => tower(rows, axes(rows)),
      side(rows) {
        const ax = axes(rows), dims = dimsOf(rows), { cells } = cellsFor(rows, ax), used = cells.filter((c) => c.rows.length), bad = used.map((c) => ({ c, k: tally(c.rows) })).filter((x) => x.k.fail).sort((a, b) => b.k.fail - a.k.fail || b.k.fail / b.k.done - a.k.fail / a.k.done).slice(0, 5);
        const swap = (i) => (v) => { const next = [...ax], j = next.indexOf(v); if (j >= 0) next[j] = next[i]; next[i] = v; CC.set({ axes: next }); };
        return [h("p", null, "Every square is one combination of what a user might bring. Empty squares are cases you have never seen the app handle."), fact(used.length, `of ${cells.length} combinations tried`),
          h("div", { class: "stack tight" }, ax.map((d, i) => choose("ax" + i, ["Width", "Depth", "Floors"][i], dims, d, swap(i)))),
          bad.length > 0 && [h("h3", null, "Squares with the most failures"), h("div", { class: "stack tight" }, bad.map(({ c, k }) => h("button", { class: "near", on: { click: () => CC.filter({ dims: Object.fromEntries(ax.map((d, i) => [d, [c.x, c.z, c.y][i]])) }) } }, V("fail", `${k.fail} of ${k.done}`), h("span", { class: "small" }, [c.x, c.z, c.y].filter(Boolean).join(", ")))))]];
      } },
    tunnel: { name: "Tunnel", needs: (rows) => dimsOf(rows).length > 0 || VIEWS.tower.needs(rows), layout: tunnel,
      side(rows) {
        const all = share(rows), vals = dimsOf(rows).flatMap((d) => valuesOf(rows, d).map((v) => { const mine = rows.filter((r) => r.tuple[d] === v), k = tally(mine); return { d, v, k, n: mine.length, bad: k.done ? k.fail / k.done : null }; }));
        const worst = vals.filter((x) => x.bad != null).sort((a, b) => b.bad - a.bad || b.k.done - a.k.done).slice(0, 7);
        return [h("p", null, "Each thread is one trace. Follow it through a ring for every dimension to the ring where it ends up: a pass, or its first failure mode. Click a value to light up only its threads."),
          all == null ? fact(rows.length, "threads, none labeled yet") : fact(pct(all), "of labeled threads fail"),
          worst.length > 0 && [h("h3", null, "Values whose threads fail most"), bars(worst.map((x) => ({ label: x.v, value: x.bad, note: `${x.k.fail} of ${x.k.done}`, tip: `${x.d}: ${x.v}`, click: focusOn(x.d, x.v) })), { max: 1 }), worst.some((x) => x.k.done < 20) && h("p", { class: "small dim" }, "Some of these rest on only a few traces, so expect them to move as you label more.")]];
      } },
    likeness: { name: "Likeness", needs: () => true, layout: (rows) => likeness(rows, CC.ui.like || "input"),
      side(rows) {
        const field = CC.ui.like || "input", all = pairs(rows, field), split = all.filter((p) => p.split), done = tally(rows).done;
        return [h("p", null, "Traces that share uncommon words float close together. A line joins each one to its closest match; a thick orange line means the two got opposite labels."),
          segs("like", [["input", "By question"], ["output", "By reply"]], field, (v) => CC.set({ like: v })),
          fact(split.length, `of ${plural(all.length, "closest pair")} ${split.length === 1 ? "disagrees" : "disagree"}`),
          split.length ? [h("h3", null, "Alike, but labeled differently"), h("div", { class: "stack" }, split.slice(0, 5).map((p) => h("div", { class: "stack tight" }, [p.a, p.b].map((r) => h("button", { class: "near", on: { click: () => CC.set({ trace: r.id }) } }, V(r.verdict, r.id), h("span", { class: "clip small" }, r.input)))))), h("p", { class: "small dim" }, "Worth a second look: the app may be inconsistent here, or the labeling rule may be.")]
            : h("p", { class: "dim small" }, done ? "No closest pair has opposite labels." : "Once you label some traces, pairs that look alike but got different labels are listed here."),
          h("p", { class: "small dim" }, `Directions mean nothing, only closeness does, and squeezing this into 3D bends it a little. ${rows.length > CAP ? `Showing the first ${CAP} traces.` : "It compares words, not meaning."}`)];
      } },
    repeats: { name: "Repeats", needs: () => CC.repeats(CC.dataset())?.size > 0 || ["There are no repeated attempts for this set yet. An app can pass once and fail the next time on the same question, and one label per trace can't show that.", "Log a run whose rows have id, attempt and passed, and whose config names this traces file. To see the view now, turn on fake labels."],
      layout: (rows) => walks(rows, CC.repeats(CC.dataset())),
      side() {
        const o = [...CC.repeats(CC.dataset()).values()].map((x) => [x.filter(Boolean).length, x.length]), n = Math.min(...o.map((x) => x[1])), solid = o.filter(([k]) => k === 0).length, sure = o.filter(([k, m]) => k === m).length, ks = [1, 2, 3, 5, 8].filter((m) => m <= n);
        return [h("p", null, "The same question, asked again and again. A path climbs with every pass and drops with every fail, so steady traces hug the edges and unpredictable ones wander in the middle."),
          fact(o.length - solid - sure, `of ${o.length} traces go both ways`), keyRepeat(sure, solid),
          h("h3", null, "Chance of passing every time"), bars(ks.map((m) => { const p = mean(o.map(([k, q]) => allPass(k, q, m))); return { label: m === 1 ? "1 attempt" : `${m} in a row`, value: p, note: pct(p), hue: "var(--ok)" }; }), { max: 1 }),
          n > 1 && h("p", { class: "small dim" }, `Two attempts at the same trace disagree ${pct(mean(o.map(([k, m]) => 2 * k * (m - k) / (m * (m - 1)))))} of the time here. A single pass rate hides that.`)];
      } },
  };
  const keyRepeat = (sure, solid) => h("div", { class: "row small" }, V("pass", `${sure} always pass`), V("fail", `${solid} always fail`));

  const offFor = (rows) => { const f = CC.ui.focus; if (!f || !rows.some((r) => r.tuple[f.d] === f.v)) return null; const on = new Set(rows.filter((r) => r.tuple[f.d] === f.v).map((r) => r.id)); return (id) => !on.has(id); };
  /* The scene as an element, for any page. Null when this set can't fill it. */
  CC.space = (id, { wheel = false } = {}) => {
    const ds = CC.dataset(), rows = rowsOf(ds), v = VIEWS[id];
    if (!rows.length || v.needs(rows) !== true) return null;
    const spec = v.layout(rows);
    return CC.scene.show([ds.path, id, axes(rows), CC.ui.like, wheel].join("|"), spec, { wheel, spin: wheel && CC.ui.spin, off: offFor(rows), current: wheel ? CC.ui.trace : null, pick: (t) => wheel ? CC.set({ trace: t }) : t && CC.openTrace(t),
      label: `3D ${v.name.toLowerCase()} view of ${plural(rows.length, "trace")} in ${ds.name}: ${failNote(rows)}. The Traces page lists the same traces as text.` });
  };

  CC.view({ id: "space", name: "Space",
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
          why === true && h("div", { class: "row over low" }, h("span", { class: "small dim" }, "Drag to turn, scroll to zoom, click a trace"), h("div", { class: "seg" }, h("button", { class: "btn", id: "zo", "aria-label": "Zoom out", on: { click: () => CC.scene.zoom(1 / 1.3) } }, "−"), h("button", { class: "btn", id: "zi", "aria-label": "Zoom in", on: { click: () => CC.scene.zoom(1.3) } }, "+"), h("button", { class: "btn", id: "zh", on: { click: CC.scene.home } }, "Reset"), h("button", { class: "btn", id: "zs", "aria-pressed": String(!!CC.ui.spin), on: { click: () => CC.set({ spin: !CC.ui.spin }) } }, "Spin")))),
        h("aside", { class: "side", "data-keep": "space" },
          cur && h("div", { class: "stack picked" }, h("div", { class: "row spread" }, h("div", { class: "row" }, h("h2", null, cur.id), V(cur.verdict)), h("div", { class: "row" }, link("Read trace", () => CC.openTrace(cur.id)), link("Close", () => CC.set({ trace: null })))),
            Object.keys(cur.tuple).length > 0 && h("p", { class: "small dim" }, Object.values(cur.tuple).join(", ")), h("p", null, cut(cur.input, 220)), cur.a?.note && h("div", { class: "note " + cur.verdict }, cur.a.note), cur.modes.length > 0 && h("div", { class: "row tight" }, cur.modes.map((m) => h("button", { class: "tag", on: { click: () => CC.filter({ mode: m }) } }, human(m))))),
          h("div", { class: "stack", css: { gap: "14px" } }, why === true ? v.side(rows) : null, id !== "repeats" && keyLine(tally(rows)))));
    } });
}
