"use strict";
CC.view({ id: "runs", name: "Runs", render() {
  const runs = CC.state.runs, cur = runs.find((r) => r.path === CC.ui.run) || runs[0];
  if (!cur) return h("div", { class: "pad stack", css: { "max-width": "760px" } }, h("h1", null, "No runs yet"), h("p", null, "Experiments that use evals_book.tracking save a config, results and a summary to runs/. Copy the template to start one."), cmd("cp -r experiments/_template experiments/my-experiment"), h("p", { class: "dim" }, "Running the template as it is makes two paid model calls."));
  const nums = Object.entries(cur.summary).filter(([, v]) => typeof v === "number"), family = runs.filter((r) => r.name === cur.name && r !== cur), cols = uniq(cur.results.slice(0, 50).flatMap((r) => Object.keys(r))).slice(0, 8), only = CC.ui.failsOnly, hasPass = cols.includes("passed"), rows = cur.results.filter((r) => !only || !hasPass || r.passed === false).slice(0, 200);
  return h("div", { class: "split" },
    h("nav", { class: "toc", "data-keep": "runs", "aria-label": "Runs" }, runs.map((r) => h("button", { css: { "grid-template-columns": "minmax(0,1fr)" }, "aria-current": String(r === cur), on: { click: () => CC.set({ run: r.path }) } }, h("span", null, r.name), h("span", { class: "small num" }, `${r.when ? when(r.when) : ""}, ${plural(r.n_results, "row")}`)))),
    h("div", { class: "stack", css: { gap: "18px" } }, h("h1", null, cur.name), h("p", { class: "dim" }, cur.demo ? "Made-up run, for show. " : "", h("code", null, cur.path)),
      nums.length > 0 && h("dl", { class: "stats" }, nums.map(([k, v]) => h("div", null, h("dt", null, human(k)), h("dd", null, /rate|accuracy|share|tpr|tnr/.test(k) && v >= 0 && v <= 1 ? pct(v) : fmt(v))))),
      cur.judge && h("div", null, h("button", { class: "btn", on: { click: () => CC.go("judges", { run: cur.path }) } }, "Compare with your labels")),
      family.length > 0 && nums.length > 0 && h("div", { class: "stack" }, h("h2", null, "Other runs of this experiment"), grid({ cols: ["When", ...nums.map(([k]) => human(k))], rows: [cur, ...family].map((r) => [when(r.when) + (r === cur ? " (this one)" : ""), ...nums.map(([k]) => r.summary[k] ?? "n/a")]) })),
      h("div", { class: "stack" }, h("h2", null, "Config"), grid({ cols: ["Setting", "Value"], rows: Object.entries(cur.config).map(([k, v]) => [human(k), txt(v)]) })),
      h("div", { class: "stack" }, h("div", { class: "row spread" }, h("h2", null, `Results, ${rows.length < cur.n_results ? `${rows.length} of ` : ""}${cur.n_results}`), hasPass && h("button", { class: "btn", id: "fo", "aria-pressed": String(!!only), on: { click: () => CC.set({ failsOnly: !only }) } }, "Only fails")),
        h("div", { "data-keep": "results", css: { "max-height": "70dvh", "overflow-y": "auto" } }, grid({ cols: cols.map(human), rows: rows.map((r) => cols.map((c) => typeof r[c] === "boolean" ? (c === "passed" || c === "human_passed" ? V(r[c] ? "pass" : "fail") : String(r[c])) : txt(r[c]).slice(0, 400))) })))));
} });
