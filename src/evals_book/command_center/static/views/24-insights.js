"use strict";
{
  /* Two dimensions against each other: how many traces, or how many of the labeled ones failed. */
  CC.dimHeat = (rows, a, b, measure) => {
    const cols = uniq(rows.map((r) => r.tuple[b]).filter(Boolean)).sort(), top = {};
    const groups = uniq(rows.map((r) => r.tuple[a]).filter(Boolean)).sort();
    const get = (r, c) => tally(rows.filter((x) => x.tuple[a] === r && x.tuple[b] === c));
    top.n = Math.max(1, ...groups.flatMap((r) => cols.map((c) => get(r, c).n)));
    return heat({ rows: groups, cols, label: `${a} by ${b}`, hue: measure === "fail" ? "var(--hot)" : "var(--ok)", cell: (r, c) => {
      const k = get(r, c), tip = `${r}, ${c}\n${plural(k.n, "trace")}: ${k.pass} pass, ${k.fail} fail, ${k.todo} not labeled`;
      return { p: measure === "fail" ? (k.done ? k.fail / k.done : null) : k.n ? k.n / top.n : null, label: measure === "fail" ? (k.done ? `${k.fail}/${k.done}` : k.n ? "–" : "") : k.n || "", tip, click: () => CC.filter({ dims: { [a]: r, [b]: c } }) };
    } });
  };
  const openers = (rows) => {
    const o = rows.map((r) => (r.input.toLowerCase().match(/[a-z0-9']+/g) || []).slice(0, 3).join(" ")), n = {};
    for (const x of o) n[x] = (n[x] || 0) + 1;
    return o.length ? o.filter((x) => n[x] > 1).length / o.length : 0;
  };
  /* Reply length as one dot per trace, a row per label. */
  const lengths = (rows) => chart(36 + 38 * new Set(rows.map((r) => r.verdict)).size, "Reply length by label", (w) => {
    const L = 84, R = 12, max = Math.max(10, ...rows.map((r) => r.length)), X = (n) => L + n / max * (w - L - R), kinds = ["pass", "fail", "todo"].filter((v) => rows.some((r) => r.verdict === v));
    const base = 8 + kinds.length * 38;
    return [s("line", { x1: L, x2: w - R, y1: base, y2: base, stroke: "var(--axis)" }), [0, 0.5, 1].map((t) => s("text", { x: X(max * t), y: base + 18, "text-anchor": t ? (t === 1 ? "end" : "middle") : "start" }, Math.round(max * t).toLocaleString() + (t === 1 ? " characters" : ""))),
      kinds.map((v, i) => { const y = 20 + i * 38, mine = rows.filter((r) => r.verdict === v), mid = mine.map((r) => r.length).sort((a, b) => a - b)[Math.floor(mine.length / 2)];
        return [s("text", { x: 0, y: y + 5 }, verdictWord[v]), s("line", { x1: X(mid), x2: X(mid), y1: y - 14, y2: y + 14, stroke: "var(--ink)", "stroke-width": 2, tip: `Median ${mid} characters` }),
          mine.map((r, j) => s("circle", { cx: X(r.length), cy: y + (j % 3 - 1) * 7, r: 4.5, fill: v === "pass" ? "var(--ok)" : v === "fail" ? "var(--hot)" : "var(--face)", stroke: v === "todo" ? "var(--dim)" : "var(--face)", "stroke-width": 1.5, css: { cursor: "pointer" }, tip: `${r.id}: ${r.length} characters\n${r.input.slice(0, 90)}`, on: { click: () => CC.openTrace(r.id) } }))]; })];
  });

  CC.view({ id: "insights", name: "Insights", render() {
    const ds = CC.dataset(), rows = rowsOf(ds), k = totals(ds, rows), here = tally(rows), modes = modesOf(rows), dims = dimsOf(rows), ui = CC.ui;
    if (!ds) return h("div", { class: "pad stack" }, h("h1", null, "Nothing to analyze yet"), h("p", null, CC.next().text), cmd(CC.next().cmd));
    const a = dims.includes(ui.dimA) ? ui.dimA : dims[0], b = dims.includes(ui.dimB) && ui.dimB !== a ? ui.dimB : dims.filter((d) => d !== a).at(-1), measure = k.done ? ui.measure || "fail" : "count";
    const labeled = rows.filter((r) => r.a).sort((x, y) => x.a.order - y.a.order), seen = new Set();
    const found = labeled.map((r, i) => { const fresh = r.modes.filter((m) => !seen.has(m)); r.modes.forEach((m) => seen.add(m)); return { x: i + 1, y: seen.size, last: fresh.length > 0, tip: `After ${plural(i + 1, "trace")}: ${plural(seen.size, "mode")}${fresh.length ? `\nNew in ${r.id}: ${fresh.map(human).join(", ")}` : ""}` }; });
    const since = found.length - 1 - found.findLastIndex((p) => p.last), worst = dims.flatMap((d) => uniq(rows.map((r) => r.tuple[d]).filter(Boolean)).map((v) => { const t = tally(rows.filter((r) => r.tuple[d] === v)); return { d, v, ...t, rate: t.done ? t.fail / t.done : null }; }));
    const ranked = worst.filter((x) => x.done >= 3).sort((x, y) => y.rate - x.rate), md_ = ui.modeDim && dims.includes(ui.modeDim) ? ui.modeDim : dims[0], vals = uniq(rows.map((r) => r.tuple[md_]).filter(Boolean)).sort();
    const pairMax = Math.max(1, ...modes.flatMap((m) => vals.map((v) => rows.filter((r) => r.tuple[md_] === v && r.modes.includes(m.mode)).length)));
    const walls = [...(k.uncoded.length ? [["No failure mode yet", k.uncoded]] : []), ...modes.map((m) => [human(m.mode), rows.filter((r) => r.modes.includes(m.mode))])];
    /* With many values, one always looks worst by luck, so name one only when it is far from the rest. */
    const all = here.done ? here.fail / here.done : 0, out_ = ranked.map((x) => ({ ...x, lo: Stats.wilson(x.fail, x.done, 3).lo })).filter((x) => x.lo > all).sort((x, y) => y.lo - x.lo)[0];
    const lead = !k.done ? `${plural(k.n, "trace")}, none labeled yet` : modes.length > 5 && modes[0].count / here.fail < 0.1 ? `${modes.length} failure modes, none in more than ${pct(modes[0].count / here.fail)} of failures` : modes.length ? `${human(modes[0].mode)[0].toUpperCase()}${human(modes[0].mode).slice(1)} shows up in ${modes[0].count} of ${here.fail} failures` : `${k.fail} of ${k.done} labeled traces fail`;
    return h("div", null,
      h("section", { class: "hero" }, h("div", { class: "top", css: { "margin-block-end": 0 } }, h("div", { class: "stack" }, h("h1", null, lead), h("p", { class: "dim" }, k.done ? (out_ ? `${out_.v} fails clearly more often than the rest: ${out_.fail} of ${out_.done}, against ${pct(all)} overall.` : ranked.length ? "No dimension value fails clearly more often than the rest. The differences below could be chance." : "No dimension value has three labeled traces yet, too few to compare.") : "Coverage and query variety are ready now. Failure charts fill in as you label."), CC.flagScore(ds, rows) && h("div", { class: "row small" }, CC.flagScore(ds, rows), link("Failed, nothing marked", () => CC.filter({ verdict: "fail", flag: "no" })), link("Passed, something marked", () => CC.filter({ verdict: "pass", flag: "yes" }))), k.part && h("p", { class: "dim small" }, k.part)),
        h("dl", { class: "stats" }, [["Pass rate", pct(k.ci?.p), k.ci && `95% interval ${pct(k.ci.lo)} to ${pct(k.ci.hi)}`], ["Labeled", `${k.done.toLocaleString()}/${k.n.toLocaleString()}`], ["Failure modes", modes.length], ["Failures not coded", k.uncoded.length], ["Repeated openers", pct(openers(rows)), "Share of queries whose first three words also open another query"]].map(([t, v, tip]) => h("div", { tip }, h("dt", null, t), h("dd", null, v)))))),
      CC.healthPanel(ds),
      h("div", { class: "plate" }, CC.findingsPanel(ds)),
      h("div", { class: "plate" },
        panel({ id: "modes", title: "Failure modes", sub: "Failing traces that show each mode; a trace can have several", w: 4, m: 12, table: modes.length && { cols: ["Failure mode", "Traces", "Share of failures"], rows: modes.map((m) => [human(m.mode), m.count, pct(m.count / here.fail)]) } }, modes.length ? few("modes", modes, 10, (ms) => bars(ms.map((m) => ({ label: human(m.mode), value: m.count, tip: `${pct(m.count / here.fail)} of failing traces`, click: () => CC.filter({ mode: m.mode }) })), { max: modes[0].count })) : h("p", { class: "dim" }, "Leave this empty during open coding. Name modes once patterns show, and they're counted here.")),
        panel({ id: "dims", title: a && b ? `${a[0].toUpperCase() + a.slice(1)} by ${b}` : "Dimensions", sub: a && b && (measure === "fail" ? "Failing of labeled traces. Stronger orange means a higher rate." : "Traces per cell. Empty cells are untested."), w: 8 },
          a && b ? [h("div", { class: "row" }, choose("dimA", "Rows", dims, a, (v) => CC.set({ dimA: v, dimB: v === b ? a : b })), choose("dimB", "Columns", dims.filter((d) => d !== a), b, (v) => CC.set({ dimB: v })), k.done > 0 && segs("measure", [["fail", "Failures"], ["count", "Coverage"]], measure, (v) => CC.set({ measure: v }))), CC.dimHeat(rows, a, b, measure)] : h("p", { class: "dim" }, "This set has no tuples, so there is nothing to break it down by.")),
        panel({ id: "found", title: "Are new failure modes still turning up?", sub: found.length && modes.length ? `Last new mode was ${plural(since, "trace")} ago` : "Distinct modes against traces labeled, in file order", w: 6, table: modes.length && { cols: ["Traces labeled", "Modes found"], rows: found.map((p) => [p.x, p.y]) } }, modes.length ? curve({ points: found, step: true, label: "Distinct failure modes found", xLabel: "traces labeled" }) : h("p", { class: "dim" }, "Once you name failure modes, this curve shows whether reading more traces still teaches you something. Flat means you're close to saturation.")),
        panel({ id: "len", title: "Reply length by label", sub: "One dot per trace; the bar marks the median", w: 6, table: { cols: ["Trace", "Label", "Characters"], rows: rows.map((r) => [r.id, verdictWord[r.verdict], r.length]) } }, lengths(rows)),
        modes.length > 0 && dims.length > 0 && panel({ title: `Failure modes by ${md_}`, sub: "Failing traces with each mode", w: 7 }, h("div", { class: "row" }, choose("modeDim", "Split by", dims, md_, (v) => CC.set({ modeDim: v }))), few("mheat", modes, 10, (ms) => heat({ rows: ms.map((m) => m.mode), cols: vals, label: "mode by value", cell: (m, v) => { const n = rows.filter((r) => r.tuple[md_] === v && r.modes.includes(m)).length; return { p: n ? n / pairMax : null, label: n || "", tip: `${human(m)}, ${v}: ${n}`, click: () => CC.filter({ mode: m, dims: { [md_]: v } }) }; } }))),
        k.done > 0 && dims.length > 0 && panel({ id: "vals", title: "Failure rate by dimension value", sub: "Values with at least three labeled traces", w: modes.length ? 5 : 12, table: { cols: ["Dimension", "Value", "Failed", "Labeled", "Rate"], rows: worst.map((x) => [x.d, x.v, x.fail, x.done, pct(x.rate)]) } }, !ranked.length ? h("p", { class: "dim" }, "None has three yet.") : few("ranked", ranked, 10, (rs) => bars(rs.map((x) => ({ label: x.v, value: x.rate, note: pct(x.rate), tip: `${x.d}: ${x.fail} of ${x.done} labeled traces fail`, click: () => CC.filter({ dims: { [x.d]: x.v } }) })), { max: 1 }))),
        CC.sets().length > 1 && panel({ title: "Compare trace sets", w: 12 }, grid({ cols: ["Set", "Traces", "Labeled", "Pass rate", "95% interval", "Modes", "Repeated openers"], rows: CC.sets().map((d) => { const r = rowsOf(d), t = totals(d, r); return [h("button", { class: "lnk", on: { click: () => CC.set({ ds: d.path, trace: null, f: {} }) } }, d.demo ? "Made-up example: ferry" : d.name), t.n, t.done, pct(t.ci?.p), t.ci ? `${pct(t.ci.lo)} to ${pct(t.ci.hi)}` : "n/a", modesOf(r).length, pct(openers(r))]; }) }))),
      walls.length > 0 && [h("div", { class: "pad row spread" }, h("h2", null, "Your notes, grouped by failure mode"), h("button", { class: "btn", on: { click: () => CC.go("failures") } }, "Sort them side by side")), h("div", { class: "walls" }, few("walls", walls, 9, (ws) => h("div", { class: "cards" }, ws.map(([name, rs]) => h("div", { class: "card" }, h("h3", null, `${name}, ${rs.length}`), few("wall-" + name, rs, 5, (xs) => xs.map((r) => h("button", { class: "small clip", on: { click: () => CC.openTrace(r.id) } }, h("span", { class: "dim" }, r.id + "  "), r.a.note || "No note"))))))))]);
  } });
}
