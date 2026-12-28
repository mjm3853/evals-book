"use strict";
{
  /* The whole book as one scale: a long tick per section, short ticks for its subsections. */
  const ruler = () => chart(132, "The book's chapters and sections", (w) => {
    const cs = CC.state.chapters, here = CC.place(), units = cs.map((c) => c.sections.reduce((n, x) => n + 1 + x.subsections.length, 0) + 2);
    const total = units.reduce((a, b) => a + b, 0), min = Math.min(26, w / 14), free = w - min * cs.length, out = [];
    let x = 0;
    cs.forEach((c, i) => {
      const cw = min + free * units[i] / total, step = (cw - 4) / (units[i] - 1), done = c.sections.filter((y) => y.done).length;
      const g = s("g", { role: "button", tabindex: 0, tip: `${c.n}. ${c.title}\n${done} of ${c.sections.length} sections ticked`, on: { click: () => CC.go("book", { ch: c.n }), keydown: (e) => { if (e.key === "Enter") CC.go("book", { ch: c.n }); } } },
        s("rect", { class: "hit", x, y: 22, width: cw, height: 100 }), s("text", { class: "ch", x: x + 8, y: 118 }, c.n));
      if (cw > 112) g.append(s("text", { x: x + (c.n > 9 ? 40 : 28), y: 117 }, { 1: "Introduction", 3: "Error analysis", 4: "Collaboration", 5: "Evaluators", 6: "Multi-turn", 7: "Retrieval", 8: "Tools, agents", 9: "CI and CD", 10: "Review UIs" }[c.n] || ""));
      let k = 0.5;
      for (const sec of c.sections) {
        g.append(s("rect", { x: x + 4 + k * step, y: 40, width: sec.done ? 5 : 1.5, height: 48, fill: sec.done ? "var(--ok)" : "var(--ink)" })); k++;
        for (const _ of sec.subsections) { g.append(s("rect", { x: x + 4 + k * step, y: 40, width: 1, height: 20, fill: "var(--axis)" })); k++; }
      }
      out.push(g);
      const part = CC.state.parts.find((p) => p.numeral === c.part), first = cs.find((y) => y.part === c.part) === c;
      if (first) { const span = cs.reduce((a, y, j) => a + (y.part === c.part ? min + free * units[j] / total : 0), 0), name = `${part.numeral}. ${part.title}`; out.push(s("line", { x1: x, x2: x, y1: 0, y2: 122, stroke: "var(--axis)" }), s("text", { x: x + 6, y: 13 }, span > name.length * 7.4 ? name : part.numeral)); }
      if (c === here) out.push(s("rect", { x: x + 1, y: 28, width: 4, height: 94, fill: "var(--hot)" }), s("path", { d: `M${x - 5} 20h16l-8 11z`, fill: "var(--hot)" }));
      x += cw;
    });
    out.unshift(s("line", { x1: 0, x2: w, y1: 40, y2: 40, stroke: "var(--ink)", "stroke-width": 1.5 }));
    return out;
  }, "ruler");

  CC.view({ id: "overview", name: "Overview", render() {
    const S = CC.state, here = CC.place(), ds = CC.dataset(), rows = rowsOf(ds), k = totals(ds, rows), next = CC.next(ds), phase = S.parts.find((p) => p.numeral === here.part)?.phase;
    const secs = S.chapters.flatMap((c) => c.sections), done = secs.filter((x) => x.done).length, dims = dimsOf(rows), modes = modesOf(rows);
    const about = S.concepts.filter((c) => c.ch === here.n), judged = CC.runs().filter((r) => r.judge);
    const first = rows.find((r) => r.verdict === "todo");
    const notes = rows.filter((r) => r.a?.note).sort((a, b) => b.a.order - a.a.order).slice(0, 6);
    return h("div", null,
      h("section", { class: "hero" },
        h("div", { class: "top" },
          h("div", { class: "stack" }, h("h1", null, `Chapter ${here.n}: ${here.title}`),
            h("div", { class: "row" }, h("div", { class: "loop", tip: "The book's lifecycle. The filled step is the one this chapter belongs to." }, ["Analyze", "Measure", "Improve"].map((x) => h("span", { class: x === phase && "on" }, x))), h("span", { class: "dim" }, `${done} of ${secs.length} sections ticked`), link("Open chapter", () => CC.go("book", { ch: here.n })))),
          h("div", { class: "stack" }, h("p", null, next.text), next.cmd && cmd(next.cmd), !next.cmd && h("div", null, h("button", { class: "btn", on: { click: CC.pickFiles } }, "Open your traces")))),
        ruler()),
      CC.needsYou(ds),
      h("div", { class: "plate" },
        panel({ title: ds ? (ds.demo ? "Made-up example: ferry" : ds.name) : "Traces", sub: ds && `${plural(ds.total, "trace")}${ds.private ? ", kept out of git" : ""}`, action: ds && link("Read traces", () => CC.go("traces")), w: 4 },
          k.done ? h("p", { class: "big" }, pct(k.ci.p), h("small", null, `of ${k.done.toLocaleString()} labeled pass`)) : h("p", { class: "big" }, k.n.toLocaleString(), h("small", null, "to label")),
          k.done > 0 && interval(k.ci), rows.length <= 160 && strip(rows, { open: (id) => CC.openTrace(id) }), keyLine(k), k.part && h("p", { class: "dim small" }, k.part)),
        rows.length > 0 && h("section", { class: "panel", css: { "--w": 8, "--m": 12, "grid-row": "span 2" } }, h("header", null, h("div", null, h("h2", null, dims.length ? "Every combination, and where it fails" : "Traces that say similar things"), h("p", null, dims.length ? `Each square is one combination of ${dims.slice(0, 3).join(", ")}. Drag to turn it, click a trace to read it.` : "Closer means more shared words. Drag to turn it, click a trace to read it.")), link("Open in Space", () => CC.go("space", { space: dims.length ? "tower" : "likeness" }))),
          h("div", { class: "stage" }, CC.space(dims.length ? "tower" : "likeness"))),
        first && !k.done ? panel({ title: "Next to label", sub: Object.values(first.tuple).join(", ") || null, action: link("Read it", () => CC.openTrace(first.id)), w: 4 },
          h("div", { class: "turn user" }, h("p", { class: "who" }, `User, ${first.id}`), first.input.slice(0, 260) + (first.input.length > 260 ? "…" : "")), h("div", { class: "turn assistant" }, h("p", { class: "who" }, "Assistant"), md(first.output.slice(0, 300) + (first.output.length > 300 ? "…" : ""))))
        : panel({ id: "ov-modes", title: "How it fails", sub: modes.length ? `Failure modes across ${plural(tally(rows).fail, "failing trace")}` : null, action: link("Insights", () => CC.go("insights")), w: 4, table: modes.length ? { cols: ["Failure mode", "Traces", "Share of failures"], rows: modes.map((m) => [human(m.mode), m.count, pct(m.count / tally(rows).fail)]) } : null },
          modes.length ? bars(modes.slice(0, 7).map((m) => ({ label: human(m.mode), value: m.count, tip: `${m.count} of ${tally(rows).fail} failing traces`, click: () => CC.filter({ mode: m.mode }) }))) : h("p", { class: "dim" }, k.fail ? "You have failing traces but haven't named any failure modes yet. That comes after open coding." : "Label some traces first. Failure modes you name while coding will be counted here."),
          modes.length > 0 && k.uncoded.length > 0 && link(`${plural(k.uncoded.length, "failure")} without a mode`, () => CC.filter({ verdict: "fail", mode: "" }))),
        panel({ title: "Latest notes", sub: notes.length ? ds.faked ? "Fake notes, for show" : "Your open codes, newest first" : null, w: 4 }, notes.length ? h("div", { class: "stack" }, notes.map((r) => h("button", { on: { click: () => CC.openTrace(r.id) } }, h("span", { class: "row tight small dim" }, V(r.verdict, r.id)), h("span", { class: "clip" }, r.a.note)))) : h("p", { class: "dim" }, "The notes you write while labeling appear here as you save them.")),
        panel({ title: "Judges and runs", sub: CC.runs().length ? `${plural(CC.runs().length, "run")} logged` : null, w: 4, action: link("Runs", () => CC.go("runs")) }, CC.runs().length ? grid({ cols: ["Run", "Rows", "TPR", "TNR"], rows: CC.runs().slice(0, 6).map((r) => [h("button", { class: "lnk", on: { click: () => CC.go("runs", { run: r.path }) } }, r.name), r.n_results, r.judge ? pct(r.judge.tpr) : "n/a", r.judge ? pct(r.judge.tnr) : "n/a"]) }) : h("p", { class: "dim" }, "Experiments started from experiments/_template save to runs/ and appear here."), CC.runs().length > 0 && !judged.length && h("p", { class: "dim small" }, "None of these has human labels to compare with yet.")),
        panel({ title: `Concepts in chapter ${here.n}`, w: 4, action: link("All concepts", () => CC.go("concepts")) }, about.length ? h("div", { class: "row tight" }, about.map((c) => h("button", { class: "tag", tip: c.gist, on: { click: () => CC.go("concepts", { concept: c.id }) } }, c.name))) : null, about[0] && h("p", null, h("strong", null, about[0].name + ". "), about[0].gist))));
  } });
}
