"use strict";
{
  /* The whole book as one scale: a long tick per section, short ticks for its subsections. */
  CC.ruler = () => chart(132, "The book's chapters and sections", (w) => {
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

}
CC.view({ id: "book", more: true, learn: true, name: "Book", render() {
  const S = CC.state, c = S.chapters.find((x) => x.n === CC.ui.ch) || CC.place(), part = S.parts.find((p) => p.numeral === c.part), concepts = S.concepts.filter((x) => x.ch === c.n);
  const sets = CC.sets().filter((d) => !d.demo && (d.path + "/").includes(chNN(c.n))), done = c.sections.filter((x) => x.done).length;
  const toc = h("nav", { class: "toc", "data-keep": "toc", "aria-label": "Chapters" }, S.parts.map((p) => [h("p", null, `${p.numeral}. ${p.title}`), S.chapters.filter((x) => x.part === p.numeral).map((x) => h("button", { id: "ch-" + x.n, "aria-current": String(x === c), on: { click: () => CC.set({ ch: x.n }) } }, h("span", { class: "num" }, x.n), h("span", null, x.title), h("span", { class: "pips" }, x.sections.map((y) => h("i", { class: y.done && "on" })))))]));
  const noted = Object.entries(c.notes);
  return h("div", null, h("section", { class: "hero" }, CC.ruler()), h("div", { class: "split" }, toc, h("div", { class: "stack", css: { gap: "0", padding: "0" } },
    h("div", { class: "pad stack" }, h("h1", null, `${c.n}. ${c.title}`), h("p", { class: "dim" }, `Part ${part.numeral}, ${part.title}. ${done} of ${c.sections.length} sections ticked, ${plural(c.words, "word")} of notes, ${plural(c.log.length, "exercise")} logged.`)),
    h("div", { class: "plate" },
      panel({ title: "Sections", sub: `Tick them in chapters/${chNN(c.n)}/notes.md`, w: 5 }, h("ul", { class: "secs" }, c.sections.map((x) => h("li", null, h("span", { class: "box" + (x.done ? " on" : ""), role: "img", "aria-label": x.done ? "Done" : "Not done" }), h("div", { class: "stack tight" }, h("span", null, x.title), x.subsections.length > 0 && h("span", { class: "dim small" }, x.subsections.join(" · ")), h("div", { class: "row tight" }, concepts.filter((k) => k.section === x.title).map((k) => h("button", { class: "tag", tip: k.gist, on: { click: () => CC.go("concepts", { concept: k.id }) } }, k.name)))))))),
      h("div", { class: "panel", css: { "--w": 7, "--m": 6, gap: "26px" } },
        h("div", { class: "stack" }, h("h2", null, "Your notes"), noted.length ? noted.map(([t, body]) => h("div", { class: "stack tight" }, h("h3", { class: "dim" }, t), md(body, { join: true }))) : h("p", { class: "dim" }, `Nothing yet. What you write under Key ideas, Terms and Questions in chapters/${chNN(c.n)}/notes.md shows here.`)),
        h("div", { class: "stack" }, h("h2", null, "Exercise log"), c.log.length ? grid({ cols: ["Date", "What I did", "Data", "Result"], rows: c.log.map((r) => [r.date, r.what, r.data, r.result]) }) : h("p", { class: "dim" }, "No exercises logged. Add rows to the table at the end of the same file.")),
        h("div", { class: "stack" }, h("h2", null, "In the repo"), h("ul", { class: "stack tight", css: { padding: 0, "list-style": "none" } }, uniq([...c.files, ...concepts.map((k) => k.code).filter(Boolean)]).map((f) => h("li", null, h("code", null, f))))),
        S.research.topics.some((t) => t.chapters.includes(c.n)) && h("div", { class: "stack" }, h("h2", null, "Research on this"), S.research.topics.filter((t) => t.chapters.includes(c.n)).map((t) => h("button", { class: "stack tight", on: { click: () => CC.go("research", { topic: t.slug, report: false }) } }, h("span", { class: "ref" }, t.title), t.meta.question && h("span", { class: "dim small" }, t.meta.question)))),
        sets.length > 0 && h("div", { class: "stack" }, h("h2", null, "Trace sets"), sets.map((d) => { const k = tally(rowsOf(d)); return h("button", { class: "stack tight", on: { click: () => CC.go("traces", { ds: d.path, f: {}, trace: null }) } }, h("code", null, d.path), keyLine(k)); })))))));
} });
