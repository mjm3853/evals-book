"use strict";
{
  const square = (j) => {
    const n = j.tp + j.fn + j.tn + j.fp, wPass = j.tp + j.fn, cell = (v, col, label, bg, dark) => h("span", { css: { background: bg, color: dark ? "#0c0d0f" : "var(--ink)" }, tip: `${label}: ${v} of ${n}` }, v / col > 0.24 ? h("span", null, h("strong", null, v), h("br"), label) : v / col > 0.1 ? h("span", null, h("strong", null, v), " " + label) : "");
    return h("div", { class: "sq", css: { "grid-template-columns": `${Math.max(wPass, n * 0.02)}fr ${Math.max(n - wPass, n * 0.02)}fr` } },
      h("div", { css: { "grid-template-rows": `${j.tp + 0.01}fr ${j.fn + 0.01}fr` } }, cell(j.tp, wPass, "both pass", "color-mix(in oklab,var(--ok) 38%,var(--face))"), cell(j.fn, wPass, "you pass, judge fails", "var(--hot)", true)),
      h("div", { css: { "grid-template-rows": `${j.tn + 0.01}fr ${j.fp + 0.01}fr` } }, cell(j.tn, n - wPass, "both fail", "color-mix(in oklab,var(--ok) 20%,var(--face))"), cell(j.fp, n - wPass, "you fail, judge passes", "var(--hot)", true)));
  };
  CC.square = square;

  /* Lab: set the truth and the judge's error rates, see what the judge reports and what the correction recovers. */
  CC.labs.judge = () => {
    const u = { rate: 70, tpr: 92, tnr: 65, n: 80, ...CC.ui.judge }, box = h("div", { class: "stack" });
    const draw = () => {
      const p = u.rate / 100, tpr = u.tpr / 100, tnr = u.tnr / 100, seen = p * tpr + (1 - p) * (1 - tnr), rnd = Stats.rng(7), est = [], np = Math.round(u.n * p), nf = u.n - np;
      const draws = (n, q) => { let k = 0; for (let i = 0; i < n; i++) k += rnd() < q; return k; };
      if (np && nf) for (let i = 0; i < 700; i++) { const e = Stats.corrected(draws(1000, seen) / 1000, draws(np, tpr) / np, draws(nf, tnr) / nf); if (Number.isFinite(e)) est.push(e); }
      est.sort((a, b) => a - b);
      const ok = tpr + tnr > 1 && est.length > 350, lo = est[Math.floor(est.length * 0.025)], hi = est[Math.floor(est.length * 0.975)], bins = Array(40).fill(0);
      for (const e of est) bins[Math.min(39, Math.floor(e * 40))]++;
      const top = Math.max(1, ...bins), N = 1000, tp = Math.round(N * p * tpr), tn = Math.round(N * (1 - p) * tnr), pass = Math.round(N * p);
      box.replaceChildren(
        h("p", null, `The judge reports ${pct(seen)}. The truth is ${pct(p)}. `, !ok ? "This judge is no better than a coin flip, so its rate can't be corrected." : `With ${u.n} human labels, the corrected estimate would usually land between ${pct(lo)} and ${pct(hi)}.`),
        chart(150, "Corrected estimates from 700 simulated label sets", (w) => { const X = (v) => 8 + v * (w - 16), near = Math.abs(seen - p) < 0.2, flip = seen >= p;
          const mark = (v, label, c, end, y) => [s("line", { x1: X(v), x2: X(v), y1: y - 12, y2: 118, stroke: c, "stroke-width": 2 }), s("text", { class: "ink", x: X(v) + (end ? -6 : 6), y, "text-anchor": end ? "end" : "start" }, label)];
          return [ok && bins.map((b, i) => b && s("rect", { x: X(i / 40) + 1, y: 118 - b / top * 84, width: Math.max(1, (w - 16) / 40 - 2), height: b / top * 84, rx: 2, fill: "color-mix(in oklab,var(--ok) 45%,var(--face))", tip: `${pct(i / 40, 1)} to ${pct((i + 1) / 40, 1)}: ${pct(b / est.length)} of simulations` })),
            s("line", { x1: 8, x2: w - 8, y1: 118, y2: 118, stroke: "var(--axis)" }), mark(p, "truth", "var(--ink)", near ? flip : p > 0.7, 12), mark(seen, "judge reports", "var(--hot)", near ? !flip && seen > 0.18 : seen > 0.7, near ? 28 : 12),
            [0, 0.5, 1].map((t) => s("text", { x: X(t), y: 138, "text-anchor": t ? (t === 1 ? "end" : "middle") : "start" }, pct(t)))]; }),
        square({ tp, fn: pass - tp, tn, fp: N - pass - tn }), h("p", { class: "dim small" }, "The square is 1,000 traces. Orange is where the judge is wrong. The histogram is simulated from the settings on the left."));
    };
    const ctl = (key, label, min, max, unit = "%") => { const out = h("output", null, u[key] + unit); return h("label", { class: "ctl" }, h("span", null, label, out), h("input", { type: "range", id: "lab-" + key, min, max, value: u[key], on: { input: (e) => { u[key] = +e.target.value; out.textContent = u[key] + unit; CC.ui.judge = u; CC.save(); draw(); } } })); };
    draw();
    return h("div", { class: "lab" }, h("div", { class: "stack" }, ctl("rate", "True pass rate", 5, 95), ctl("tpr", "TPR: passes good traces", 0, 100), ctl("tnr", "TNR: catches bad traces", 0, 100), ctl("n", "Human labels", 20, 300, "")), box);
  };

  CC.view({ id: "judges", more: () => !CC.state.runs.length, name: "Judges", render() {
    const js = CC.runs().filter((r) => r.judge), cur = js.find((r) => r.path === CC.ui.run) || js[0], j = cur?.judge;
    const ds = cur && CC.sets().find((d) => d.path === cur.config.traces), by = ds && new Map(rowsOf(ds).map((r) => [r.id, r]));
    return h("div", null,
      h("section", { class: "hero stack" }, h("h1", null, j ? `${cur.name} agrees with ${cur.fake ? "the fake labels" : "you"} on ${pct(j.accuracy)} of ${j.n} traces` : "Can you trust the judge?"),
        h("p", { class: "dim", css: { "max-width": "76ch" } }, j ? `${cur.demo || cur.fake ? "Made-up verdicts. " : ""}TPR and TNR use this repo's convention, where a pass is the positive class: TPR is how often it passes what you passed, TNR how often it fails what you failed.` : "No judge run has human labels to compare with yet, so try the lab below. A run shows up here when its results have a judge verdict (passed) and either human_passed on each row or a traces path in its config that you've annotated.")),
      j && h("div", { class: "plate" },
        panel({ title: cur.fake ? "Fake judge against fake labels" : "Judge against your labels", sub: `Orange is disagreement: it failed ${j.fn} you passed and passed ${j.fp} you failed`, w: 5 }, square(j), h("dl", { class: "stats" }, [["TPR", pct(j.tpr)], ["TNR", pct(j.tnr)], ["Cohen's kappa", j.kappa == null ? "n/a" : j.kappa.toFixed(2)]].map(([t, v]) => h("div", null, h("dt", null, t), h("dd", null, v))))),
        panel({ title: "Success rate on unlabeled traces", sub: `${j.n_unlabeled} traces only the judge has seen`, w: 7 },
          j.corrected ? [h("p", { class: "big" }, pct(j.corrected.point), h("small", null, "corrected")), interval({ p: j.corrected.point, lo: j.corrected.lo ?? 0, hi: j.corrected.hi ?? 1 }), h("p", null, `The judge itself reports ${pct(j.observed)}. The corrected estimate runs from ${pct(j.corrected.lo)} to ${pct(j.corrected.hi)} (95% bootstrap interval).`)] : h("p", { class: "dim" }, j.n_unlabeled ? "There's no corrected rate: you need labels of both kinds and a judge that beats chance." : "Add judged traces without human labels to the run to estimate the success rate on them.")),
        panel({ title: "Judge runs", w: 5 }, h("div", { class: "scroll" }, h("table", null, h("thead", null, h("tr", null, ["Run", "TPR", "TNR", "Kappa"].map((t, i) => h("th", { class: i && "num" }, t)))), h("tbody", null, js.map((r) => h("tr", { class: r === cur && "on" }, h("td", null, h("button", { class: "lnk", on: { click: () => CC.set({ run: r.path }) } }, r.name)), [pct(r.judge.tpr), pct(r.judge.tnr), r.judge.kappa == null ? "n/a" : r.judge.kappa.toFixed(2)].map((v) => h("td", { class: "num" }, v)))))))),
        panel({ title: `${plural(j.disagreements.length, "disagreement")} to read`, sub: "Each one is either a judge error or a label to reconsider", w: 7 }, j.disagreements.length ? h("div", { class: "stack" }, j.disagreements.slice(0, 30).map((d) => { const r = by?.get(d.id); return h("button", { class: "stack tight", on: r ? { click: () => CC.openTrace(d.id, ds.path) } : null }, h("span", { class: "row small" }, h("strong", null, d.id), V(d.human ? "pass" : "fail", cur.fake ? "fake label" : "you"), V(d.judge ? "pass" : "fail", "judge")), r && h("span", { class: "clip" }, r.a?.note || r.input)); })) : h("p", { class: "dim" }, "None. Check it on the test split before you trust it."))),
      h("div", { class: "plate" }, panel({ title: "Judge lab", sub: "How far off is a pass rate reported by an imperfect judge, and how well does the correction fix it?", w: 12 }, CC.labs.judge())));
  } });
}
