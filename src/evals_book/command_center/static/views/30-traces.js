"use strict";
{
  const test = (r, f, skip) => (skip === "verdict" || !f.verdict || r.verdict === f.verdict)
    && (skip === "mode" || f.mode == null || (f.mode === "" ? r.verdict === "fail" && !r.modes.length : r.modes.includes(f.mode)))
    && Object.entries(f.dims || {}).every(([d, v]) => skip === d || r.tuple[d] === v)
    && (skip === "flag" || !f.flag || (f.flag === "yes") === marked(r))
    && (!f.q || f.q.toLowerCase().split(/\s+/).every((w) => r.hay.includes(w)));
  const marked = (r) => !!CC.flags(CC.dataset(), r)?.flags.length;
  const shown = () => rowsOf(CC.dataset()).filter((r) => test(r, CC.ui.f));
  const setF = (patch) => CC.set({ f: { ...CC.ui.f, ...patch }, trace: null });

  function facets(rows) {
    const f = CC.ui.f, out = [];
    const group = (name, key, values, cur, set) => {
      const pool = rows.filter((r) => test(r, f, key));
      out.push(h("div", { class: "facet" }, h("h3", null, name), (CC.ui.open?.["f-" + name] || values.length <= 10 ? values : values.filter(([v], i) => i < 8 || v === cur)).map(([v, label, has]) => { const n = pool.filter(has).length; return h("button", { id: `f-${key}-${v}`.replace(/\s/g, "_"), "aria-pressed": String(cur === v), on: { click: () => set(cur === v ? undefined : v) } }, h("span", null, label), h("span", { class: "num" }, n)); }), values.length > 10 && link(CC.ui.open?.["f-" + name] ? "Show fewer" : `Show all ${values.length}`, () => CC.set({ open: { ...CC.ui.open, ["f-" + name]: !CC.ui.open?.["f-" + name] } }))));
    };
    group("Label", "verdict", ["pass", "fail", "todo"].map((v) => [v, V(v), (r) => r.verdict === v]), f.verdict, (v) => setF({ verdict: v }));
    if (Object.keys(CC.dataset().prereview?.traces || {}).length) group("Pre-review", "flag", [["yes", "Something marked", marked], ["no", "Nothing marked", (r) => !marked(r)]], f.flag, (v) => setF({ flag: v }));
    const modes = modesOf(rows);
    if (modes.length) group("Failure mode", "mode", [...modes.map((m) => [m.mode, human(m.mode), (r) => r.modes.includes(m.mode)]), ["", "not named yet", (r) => r.verdict === "fail" && !r.modes.length]], f.mode, (v) => setF({ mode: v }));
    for (const d of dimsOf(rows)) group(d[0].toUpperCase() + d.slice(1), d, uniq(rows.map((r) => r.tuple[d]).filter(Boolean)).sort().map((v) => [v, v, (r) => r.tuple[d] === v]), f.dims?.[d], (v) => { const dims = { ...f.dims }; v === undefined ? delete dims[d] : (dims[d] = v); setF({ dims }); });
    return out;
  }

  const turnText = (c) => typeof c === "string" ? md(c) : Array.isArray(c) ? c.map((b) => b?.type === "text" ? md(txt(b.text)) : h("pre", { class: "scroll", css: { margin: 0 } }, h("code", null, txt(b)))) : c == null ? null : h("pre", { class: "scroll", css: { margin: 0 } }, h("code", null, txt(c)));
  const turn = (who, body, cls) => h("div", { class: "turn " + cls }, h("p", { class: "who" }, who), body);

  /* What was said, with the steps in between when the trace has them. */
  CC.conversation = (r, open) => {
    const t = CC.full(CC.dataset(), r.t), steps = stepsOf(r.t), { messages, input, output } = t;
    const run = () => h("div", { class: "stack tight" }, h("div", { class: "row spread" }, h("h3", null, `${plural(r.t.n_steps ?? steps.length, "step")}, ${took(r.t.ms)}`), waterKey(r.t)), waterfall(r.t, { open: (x) => CC.go("anatomy", { trace: r.id, step: x.id, allMsgs: false }) }), h("p", { class: "dim small" }, "Click a step to see what went in and what came out."));
    const did = steps && uniq(steps.filter((x) => x.kind === "tool" || x.kind === "retrieval").map((x) => x.name)), bad = steps && steps.filter((x) => x.error).length;
    return [
      steps && !input && !output && h("p", { class: "note plain" }, noText(r.t)),
      Array.isArray(messages) ? messages.map((m) => turn(txt(m?.role || "message"), [turnText(m?.content), m?.tool_calls && turnText(m.tool_calls)], m?.role === "user" ? "user" : m?.role === "assistant" ? "assistant" : "other")) : null,
      input != null && (input || !steps) && turn("User", turnText(input), "user"),
      steps && (open ? run() : h("details", { class: "did", open: !!CC.ui.didOpen, on: { toggle: (e) => { CC.ui.didOpen = e.currentTarget.open; CC.save(); } } }, h("summary", null, did.length ? `Used ${did.slice(0, 4).join(", ")}${did.length > 4 ? " and more" : ""}` : "Answered without tools", bad > 0 && `. ${plural(bad, "step")} failed`), run())),
      output != null && (output || !steps) && turn("Assistant", turnText(output), "assistant")];
  };

  function detail(r, rows, list) {
    const { id, tuple: tup, input, output, messages, more, n_steps, output_length, ...others } = CC.full(CC.dataset(), r.t), { conversation } = others, steps = stepsOf(r.t), rest = steps ? {} : others, at = list.indexOf(r), dims = Object.entries(r.tuple), real = Object.entries(r.own).filter(([, v]) => v);
    const talk = conversation ? rows.filter((x) => x.t.conversation === conversation) : [];
    const near = dims.length && !steps ? rows.filter((x) => x !== r).map((x) => ({ x, same: dims.filter(([d, v]) => x.tuple[d] === v).length })).filter((x) => x.same >= Math.max(1, dims.length - 1)).sort((a, b) => b.same - a.same).slice(0, 8) : [];
    const verdicts = CC.runs().filter((x) => x.config.traces === CC.dataset().path).map((x) => ({ run: x, row: x.results.find((y) => String(y.id) === r.id) })).filter((x) => typeof x.row?.passed === "boolean");
    return h("div", { class: "stack", css: { gap: "14px" } },
      h("div", { class: "row spread" }, h("div", { class: "row" }, h("h2", { css: { "font-size": "24px" } }, r.id), V(r.verdict)), h("div", { class: "row tight" },
        h("button", { class: "btn", id: "raw", "aria-pressed": String(!!CC.ui.raw), on: { click: () => CC.set({ raw: !CC.ui.raw }) } }, "Raw"),
        h("button", { class: "btn", id: "prev", disabled: at <= 0, on: { click: () => move(-1) } }, "Previous"), h("button", { class: "btn", id: "next", disabled: at >= list.length - 1, on: { click: () => move(1) } }, "Next"))),
      real.length > 0 && h("div", { class: "row tight" }, real.map(([d, v]) => r.tuple[d] ? h("button", { class: "tag", tip: `Show every trace with ${d}: ${r.tuple[d]}`, on: { click: () => CC.filter({ dims: { [d]: r.tuple[d] } }) } }, h("span", { class: "dim" }, d), v.slice(0, 120)) : h("span", { class: "tag" }, h("span", { class: "dim" }, d), v.slice(0, 120)))),
      r.a ? h("div", { class: "note stack tight " + r.verdict }, h("p", null, r.a.note || (r.a.passed ? "Passed, no note." : "Failed, no note.")), r.modes.length > 0 && h("div", { class: "row tight" }, r.modes.map((m) => h("button", { class: "tag", on: { click: () => CC.filter({ mode: m }) } }, human(m)))))
        : null,
      h("div", null, h("button", { class: "btn", id: "label", on: { click: () => CC.go("review", { trace: r.id, finished: false, f: {} }) } }, r.a ? "Change label" : "Label this trace")),
      CC.findingsOn(r),
      CC.ui.raw ? h("pre", { class: "scroll", css: { margin: 0 } }, h("code", null, JSON.stringify(CC.full(CC.dataset(), r.t), null, 2).slice(0, 400000))) : [
        CC.reading(CC.dataset(), r, true),
        Object.entries(rest).filter(([k]) => !CC.GIVEN.includes(k)).map(([k, v]) => h("div", { class: "stack tight" }, h("h3", { class: "dim" }, human(k)), v && typeof v === "object" && !Array.isArray(v) ? Object.entries(v).map(([a, b]) => h("p", { css: { "max-width": "76ch" } }, h("span", { class: "dim" }, human(a) + ": "), txt(b))) : turnText(typeof v === "string" ? v : txt(v))))],
      verdicts.length > 0 && h("div", { class: "stack tight" }, h("h3", null, "Judge verdicts"), verdicts.map((x) => h("div", { class: "row" }, h("span", { css: { "min-width": "110px" } }, x.run.name), V(x.row.passed ? "pass" : "fail"), r.a && h("span", { class: "dim small" }, x.row.passed === r.a.passed ? `agrees with ${CC.dataset().faked ? "the fake label" : "you"}` : `disagrees with ${CC.dataset().faked ? "the fake label" : "you"}`)))),
      talk.length > 1 && h("div", { class: "stack tight" }, h("h3", null, "Same conversation"), talk.map((x) => h("button", { class: "near", "aria-current": String(x === r), on: { click: () => CC.openTrace(x.id) } }, V(x.verdict, x.id), h("span", { class: "small clip" + (x === r ? " dim" : "") }, x.input)))),
      near.length > 0 && h("div", { class: "stack tight" }, h("h3", null, "Closest traces by tuple"), near.map(({ x }) => h("button", { class: "near", on: { click: () => CC.openTrace(x.id) } }, V(x.verdict, x.id), h("span", { class: "small" }, h("span", { class: "dim" }, dims.filter(([d, v]) => x.tuple[d] !== v).map(([d]) => x.tuple[d]).join(", ") + " "), h("span", { class: "clip" }, x.input))))));
  }

  function move(step) {
    const list = shown(), at = list.findIndex((r) => r.id === CC.ui.trace), to = list[Math.max(0, Math.min(list.length - 1, (at < 0 ? 0 : at) + step))];
    if (!to) return;
    const box = document.querySelector(".detail"); if (box) box.scrollTop = 0;
    CC.set({ trace: to.id });
    document.querySelector('.item[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
  }

  CC.view({ id: "traces", name: "Traces",
    key(e) {
      if (e.key === "j" || e.key === "ArrowDown") { e.preventDefault(); move(1); }
      if (e.key === "k" || e.key === "ArrowUp") { e.preventDefault(); move(-1); }
      if (e.key === "/") { e.preventDefault(); document.getElementById("q")?.focus(); }
    },
    render() {
      const ds = CC.dataset(), rows = rowsOf(ds), list = shown(), f = CC.ui.f;
      if (!ds) return h("div", { class: "pad stack" }, h("h1", null, "No traces yet"), h("p", null, CC.next().text), cmd(CC.next().cmd));
      const cur = list.find((r) => r.id === CC.ui.trace) || list[0];
      if (cur) CC.ui.trace = cur.id;
      const cap = CC.ui.cap || 200, where = list.indexOf(cur), from = where >= cap ? where - 20 : 0, active = f.q || f.verdict || f.mode != null || Object.keys(f.dims || {}).length || f.flag;
      return h("div", { class: "desk" },
        h("aside", { class: "facets", "data-keep": "facets", "aria-label": "Filters" }, facets(rows)),
        h("div", { class: "list", "data-keep": "list" },
          h("div", { class: "head" }, h("input", { type: "search", id: "q", placeholder: "Search text, notes, modes", "aria-label": "Search traces", value: f.q || "", on: { input: (e) => setF({ q: e.target.value || undefined }) } }),
            h("div", { class: "row spread small" }, h("span", null, `${list.length} of ${rows.length}${ds.total > rows.length ? ` (${ds.total.toLocaleString()} in the file)` : ""}`), active ? link("Clear filters", () => CC.set({ f: {} })) : h("span", { class: "dim" }, "j and k to move, / to search")),
            ds.health?.length > 0 && h("div", { class: "small" }, link(`${plural(ds.health.length, "thing")} to check in this file`, () => CC.go("insights", { health: true })))),
          from > 0 && h("p", { class: "pad dim small" }, `Showing from number ${from + 1}. `, link("Go to the first", () => CC.set({ trace: list[0].id }))),
          list.slice(from, from + cap).map((r) => h("button", { class: "item", "aria-current": String(r === cur), on: { click: () => CC.set({ trace: r.id }) } }, h("span", { class: "row spread small" }, V(r.verdict, r.id), h("span", { class: "dim" }, r.modes.map(human).join(", "))), h("span", { class: "clip" + (r.input ? "" : " dim") }, r.input || "No text recorded"))),
          list.length > from + cap && h("div", { class: "pad" }, h("button", { class: "btn", id: "more", on: { click: () => CC.set({ cap: cap + 200 }) } }, `Show ${Math.min(200, list.length - from - cap)} more`)),
          !list.length && h("p", { class: "pad dim" }, "No trace matches these filters.")),
        h("div", { class: "detail", "data-keep": "detail" }, cur ? detail(cur, rows, list) : h("p", { class: "dim" }, "Clear a filter to see traces again.")));
    } });
}
