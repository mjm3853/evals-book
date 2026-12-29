"use strict";
{
  const slider = (id, label, min, max, value, fn, unit = "", step = 1) => { const out = h("output", null, value + unit); return h("label", { class: "ctl" }, h("span", null, label, out), h("input", { type: "range", id, min, max, step, value, on: { input: (e) => { out.textContent = e.target.value + unit; fn(+e.target.value); } } })); };
  const keep = (key, u) => { CC.ui[key] = u; CC.save(); };

  CC.labs.kappa = () => {
    const u = { a: 90, b: 4, c: 5, d: 1, ...CC.ui.kappa }, out = h("div", { class: "stack" });
    const draw = () => {
      const r = Stats.kappa(u.a, u.b, u.c, u.d), n = u.a + u.b + u.c + u.d;
      out.replaceChildren(h("dl", { class: "stats" }, [["They agree on", pct(r.po)], ["Expected by chance", pct(r.pe)], ["Cohen's kappa", Number.isFinite(r.k) ? r.k.toFixed(2) : "n/a"]].map(([t, v]) => h("div", null, h("dt", null, t), h("dd", null, v)))),
        n > 0 && bars([{ label: "Agreement", value: r.po, note: pct(r.po), hue: "var(--ok)" }, { label: "By chance", value: r.pe, note: pct(r.pe), hue: "var(--axis)" }], { max: 1 }),
        h("p", null, !Number.isFinite(r.k) ? "Kappa is undefined when both people give every trace the same label." : r.po > 0.8 && r.k < 0.4 ? `They match on ${pct(r.po)} of traces, yet nearly all of that would happen by chance, because almost everything passes. They don't agree on what a failure is.` : r.k <= 0 ? "No better than chance." : `Of the agreement that chance leaves open, they reach ${pct(r.k)}.`));
    };
    const set = (v) => { Object.assign(u, v); keep("kappa", { ...u }); CC.render(); };
    draw();
    return h("div", { class: "lab" }, h("div", { class: "stack" }, [["a", "Both pass"], ["b", "Only Ana passes"], ["c", "Only Ben passes"], ["d", "Both fail"]].map(([k, l]) => slider("kap-" + k, l, 0, 100, u[k], (v) => { u[k] = v; keep("kappa", { ...u }); draw(); })),
      h("div", { class: "row tight" }, h("button", { class: "btn", on: { click: () => set({ a: 90, b: 4, c: 5, d: 1 }) } }, "Mostly passes"), h("button", { class: "btn", on: { click: () => set({ a: 48, b: 5, c: 4, d: 43 }) } }, "Balanced"))), out);
  };

  CC.labs.chance = () => {
    const u = { p: 5, n: 30, ...CC.ui.chance }, out = h("div", { class: "stack" });
    const draw = () => {
      const p = u.p / 100, see = (n) => 1 - (1 - p) ** n, need = Math.ceil(Math.log(0.05) / Math.log(1 - p)), ci = Stats.wilson(Math.round(u.n * 0.7), u.n), pts = [];
      for (let n = 1; n <= 200; n++) pts.push({ x: n, y: see(n), tip: `${n} traces: ${pct(see(n))} chance of seeing it` });
      out.replaceChildren(h("p", null, `Reading ${u.n} traces gives you a ${pct(see(u.n))} chance of meeting a failure that happens in ${u.p}% of them. For a 95% chance you'd read ${need}.`),
        curve({ points: pts, yMax: 1, yFmt: pct, label: "Chance of seeing the failure at least once", xLabel: "traces read", height: 200, marks: [{ x: u.n, label: `${u.n} traces` }], hue: "var(--ok)" }),
        h("p", null, `Pass rates are just as loose at this size: about 70% passing out of ${u.n} has a 95% interval of ${pct(ci.lo)} to ${pct(ci.hi)}.`), interval(ci), h("p", { class: "dim small" }, "Assumes traces are drawn independently at random. Sets balanced across dimensions aren't, so use this as a rough guide."));
    };
    draw();
    return h("div", { class: "lab" }, h("div", { class: "stack" }, slider("ch-p", "How often the failure happens", 1, 40, u.p, (v) => { u.p = v; keep("chance", { ...u }); draw(); }, "%"), slider("ch-n", "Traces you read", 5, 200, u.n, (v) => { u.n = v; keep("chance", { ...u }); draw(); })), out);
  };

  /* Same method as synthetic.sample_tuples: shuffle all combinations, optionally taking values of the first dimension in turn. */
  CC.labs.tuples = () => {
    const dims = CC.state.dimensions, names = Object.keys(dims), u = { n: 30, seed: 0, even: true, ...CC.ui.tuples }, out = h("div", { class: "stack" });
    if (names.length < 2) return h("p", { class: "dim" }, "chapters/ch03/dimensions.json needs at least two dimensions.");
    const combos = names.reduce((acc, d) => acc.flatMap((c) => dims[d].map((v) => ({ ...c, [d]: v }))), [{}]);
    const draw = () => {
      const rnd = Stats.rng(u.seed + 1), all = Stats.shuffle([...combos], rnd);
      let pick = all.slice(0, u.n);
      if (u.even) { const groups = dims[names[0]].map((v) => all.filter((c) => c[names[0]] === v)); pick = []; for (let i = 0; pick.length < u.n && groups.some((g) => g[i]); i++) for (const g of groups) if (g[i] && pick.length < u.n) pick.push(g[i]); }
      const count = (r, c) => pick.filter((x) => x[names[0]] === r && x[names.at(-1)] === c).length, cells = dims[names[0]].flatMap((r) => dims[names.at(-1)].map((c) => count(r, c))), top = Math.max(1, ...cells), per = dims[names[0]].map((v) => pick.filter((x) => x[names[0]] === v).length), empty = cells.filter((x) => !x).length;
      out.replaceChildren(h("p", null, `${pick.length} of ${combos.length} possible tuples. Each ${names[0]} gets ${Math.min(...per) === Math.max(...per) ? per[0] : `${Math.min(...per)} to ${Math.max(...per)}`}, and ${empty ? `${plural(empty, "cell")} in this grid ${empty === 1 ? "is" : "are"} empty` : "no cell in this grid is empty"}.`),
        heat({ rows: dims[names[0]], cols: dims[names.at(-1)], label: "tuple coverage", hue: "var(--ok)", cell: (r, c) => { const n = count(r, c); return { p: n ? n / top : null, label: n || "", tip: `${r}, ${c}: ${n}` }; } }),
        h("p", { class: "small" }, h("span", { class: "dim" }, "For example: "), Object.values(pick[0]).join(", ")));
    };
    draw();
    const upd = (v) => { Object.assign(u, v); keep("tuples", { ...u }); draw(); };
    return h("div", { class: "lab" }, h("div", { class: "stack" }, slider("tu-n", "Tuples to sample", 6, combos.length, Math.min(u.n, combos.length), (n) => upd({ n })), slider("tu-s", "Seed", 0, 20, u.seed, (seed) => upd({ seed })), h("label", { class: "row tight" }, h("input", { type: "checkbox", id: "tu-e", checked: u.even, on: { change: (e) => upd({ even: e.target.checked }) } }), `Balance across ${names[0]}`), h("p", { class: "dim small" }, "Uses your chapters/ch03/dimensions.json. Turn balancing off and change the seed to see how lopsided plain random picks can be.")), out);
  };

  /* Three gaps between developer, data and model. */
  CC.labs.gulfs = () => {
    const pair = (l, r, k) => s("svg", { viewBox: "0 0 240 104", role: "img", "aria-label": `Gap between ${l} and ${r}` },
      s("path", { d: "M0 40H78L88 104H0Z", fill: "var(--well)" }), s("path", { d: "M240 40H162L152 104H240Z", fill: "var(--well)" }), s("path", { d: "M0 40H78L88 104", fill: "none", stroke: "var(--ink)", "stroke-width": 1.5 }), s("path", { d: "M240 40H162L152 104", fill: "none", stroke: "var(--ink)", "stroke-width": 1.5 }),
      s("path", { d: "M78 38Q120 6 162 38", fill: "none", stroke: "var(--hot)", "stroke-width": 2.5 }), s("text", { class: "ink", x: 39, y: 66, "text-anchor": "middle" }, l), s("text", { class: "ink", x: 201, y: 66, "text-anchor": "middle" }, r));
    return h("div", { class: "gulf" }, [["Developer", "Data", "Comprehension", "You can't read every input or output, so you don't know what really happens.", "Read traces"], ["Developer", "Agent", "Specification", "What you meant and what the prompt says are different things.", "Write down what good looks like"], ["Data", "Agent", "Generalization", "Clear instructions still fail on some inputs.", "Measure, then improve the system"]].map(([a, b, n, t, fix]) => h("figure", { class: "stack" }, pair(a, b), h("h3", null, n), h("p", null, t), h("p", { class: "dim" }, "Across: " + fix))));
  };

  const labNames = { judge: "Judge lab", kappa: "Agreement lab", chance: "How many traces?", tuples: "Tuple lab", gulfs: "Diagram" };
  CC.view({ id: "concepts", more: true, learn: true, name: "Concepts", render() {
    const all = CC.state.concepts, cur = all.find((c) => c.id === CC.ui.concept) || all.find((c) => c.ch === CC.place().n && c.lab) || all[0], hit = CC.ui.onlyLabs ? all.filter((c) => c.lab) : all;
    const go = (id) => { CC.set({ concept: id }); document.getElementById("concept").scrollIntoView({ block: "start" }); };
    const used = all.filter((c) => c.see.includes(cur.id) && !cur.see.includes(c.id));
    return h("div", null,
      h("section", { class: "hero", id: "concept", css: { "scroll-margin-top": "52px" } }, h("div", { class: "top", css: { "align-items": "start" } },
        h("div", { class: "stack" }, h("h1", null, cur.name), h("p", { css: { "font-size": "17px", "max-width": "58ch" } }, cur.gist)),
        h("div", { class: "stack" }, h("p", null, h("strong", null, "When you use it. "), cur.use),
          h("p", { class: "small" }, h("button", { class: "lnk", on: { click: () => CC.go("book", { ch: cur.ch }) } }, `Chapter ${cur.ch}, ${cur.section}`)), cur.code && h("p", { class: "small" }, h("span", { class: "dim" }, "In the repo: "), h("code", null, cur.code)), cur.src && h("p", { class: "small" }, h("a", { href: cur.src, rel: "noreferrer" }, "The authors' public evals FAQ")),
          h("div", { class: "row tight" }, [...cur.see.map((id) => all.find((c) => c.id === id)), ...used].filter(Boolean).map((c) => h("button", { class: "tag", tip: c.gist, on: { click: () => go(c.id) } }, c.name))))),
        cur.lab && h("div", { class: "stack" }, h("h2", null, labNames[cur.lab]), CC.labs[cur.lab]())),
      h("div", { class: "pad row spread" }, h("p", { class: "dim", css: { "max-width": "80ch" } }, "Written from general knowledge of the field, with the authors' public FAQ checked where it's linked. It isn't quoted or summarized from the book, so trust the book where they differ."), h("button", { class: "btn", id: "labs", "aria-pressed": String(!!CC.ui.onlyLabs), on: { click: () => CC.set({ onlyLabs: !CC.ui.onlyLabs }) } }, "Only with a lab")),
      CC.state.chapters.map((c) => { const cs = hit.filter((x) => x.ch === c.n); return cs.length > 0 && [h("h2", { class: "pad" }, `${c.n}. ${c.title}`), h("div", { class: "cards" }, cs.map((x) => h("button", { class: "card", id: "co-" + x.id, "aria-current": String(x === cur), on: { click: () => go(x.id) } }, h("span", { class: "row spread" }, h("strong", null, x.name), x.lab && h("span", { class: "dim small" }, labNames[x.lab])), h("span", { class: "dim" }, x.gist))))]; }));
  } });
}
