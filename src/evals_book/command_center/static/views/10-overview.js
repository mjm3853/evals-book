/* The front page: where you are in the eval loop, one thing to do next, and a few ways in.
   Anything more belongs on the page a path leads to. */
"use strict";
{
  /* The loop every eval effort goes around, whatever the app or tool. */
  const LOOP = [
    ["Look", "Read real traces before you pick a metric.", "traces"],
    ["Name", "Sort what went wrong into a few named failures.", "insights"],
    ["Measure", "Count each failure. Test an AI judge against your own labels.", "judges"],
    ["Improve", "Change one thing, then run the same traces again.", "runs"],
    ["Watch", "Sample live traffic for failures you haven't seen.", "anatomy"],
  ];
  /* About this many traces is a common first goal; research/pm-led-evals has the sources. */
  const ENOUGH = 100;

  /* The step the picked traces are at, with one sentence and one action. */
  function now(ds) {
    const samples = CC.sets().find((d) => d.path.startsWith("data/standard/"));
    if (!ds) return { at: 0, text: "No traces yet. Start with the made-up ones, or bring your own.", go: samples ? ["Open sample traces", () => CC.go("traces", { ds: samples.path, trace: null, f: {} })] : ["Open your traces", CC.pickFiles] };
    const rows = rowsOf(ds), k = totals(ds, rows), modes = modesOf(rows), left = Math.min(ENOUGH, k.n) - k.done, name = ds.demo ? "the ferry example" : ds.name;
    if (left > 0) { const first = rows.find((r) => r.verdict === "todo"); return { at: 0, text: `${k.done ? "Label" : "Read and label"} ${k.done ? plural(left, "more trace") : plural(left, "trace")} in ${name}.`, go: [k.done ? "Keep reading" : "Start reading", () => CC.go("traces", { trace: first?.id, f: {} })], cmd: ds.demo || ds.faked ? null : CC.next(ds).cmd }; }
    if (k.uncoded.length || (k.fail && !modes.length)) return { at: 1, text: k.part ? `Some failures in ${name} have no name yet.` : `${plural(k.uncoded.length, "failure")} in ${name} ${k.uncoded.length === 1 ? "has" : "have"} no name yet.`, go: ["See them", () => CC.filter({ verdict: "fail", mode: "" })] };
    if (!CC.runs().some((r) => r.judge && r.config.traces === ds.path)) return { at: 2, text: modes.length ? `Write a check for the most common failure: ${human(modes[0].mode)}.` : `Nothing has failed in ${name}. Try harder inputs before you trust that.`, go: ["See the failures", () => CC.go("insights")] };
    return { at: 3, text: "You have a judge you can compare with your labels. Change the app, then run the same traces again.", go: ["Compare runs", () => CC.go("runs")] };
  }

  const marks = (list) => h("span", { class: "marks", "aria-hidden": "true" }, list.map((cls) => h("i", { class: cls })));

  CC.view({ id: "overview", name: "Overview", render() {
    const S = CC.state, ds = CC.dataset(), rows = rowsOf(ds), k = totals(ds, rows), modes = modesOf(rows), next = now(ds), here = CC.place(), judged = CC.runs().filter((r) => r.judge), wait = (ds?.findings || []).filter((f) => f.decision === "undecided" && !f.wrong.length).length;
    const top = modes.slice(0, 5);
    const paths = [
      ["traces", "Review traces", "See what an AI app really did, one conversation at a time.", !ds ? "None yet" : k.done ? `${k.done.toLocaleString()} of ${k.n.toLocaleString()} labeled` : `${k.n.toLocaleString()} to label`, marks(rows.slice(0, 30).map((r) => r.verdict))],
      ["insights", "Find what fails", "Which failures are common, and what agents noticed.", wait ? plural(wait, "finding") + " to decide" : modes.length ? plural(modes.length, "failure mode") : "Fills in as you label", top.length > 0 && h("span", { class: "marks tall", "aria-hidden": "true" }, top.map((m) => h("i", { class: "fail", css: { height: `${Math.max(15, m.count / top[0].count * 100)}%` } })))],
      ["judges", "Test a judge", "Find out if an AI grader can be trusted before you use its scores.", judged.length ? plural(judged.length, "judge run") : "Try the judge lab"],
      ["concepts", "Learn an idea", "Short explanations, some you can play with.", plural(S.concepts.length, "concept")],
      ["research", "Read the research", "What good teams do, which tools help, and what is changing.", plural(S.research.topics.length, "topic")],
      ["book", "Work through the book", "Evals for AI Engineers, chapter by chapter.", `Chapter ${here.n}, ${here.title}`, marks(S.chapters.map((c) => c === here ? "here" : c.sections.every((x) => x.done) ? "pass" : "todo"))],
    ];
    return h("div", { class: "front" },
      h("section", { class: "start" }, h("h1", null, next.text), h("div", { class: "row" }, h("button", { class: "btn main", id: "go", on: { click: next.go[1] } }, next.go[0]), next.cmd && cmd(next.cmd))),
      h("ol", { class: "cycle", "aria-label": "The eval loop" }, LOOP.map(([name, why, view], i) => h("li", { "aria-current": i === next.at ? "step" : null }, h("button", { on: { click: () => CC.go(view) } }, h("strong", null, name), h("span", null, why))))),
      CC.needsYou(ds),
      h("nav", { class: "paths", "aria-label": "Pick a path" }, h("h2", null, "Or pick a path"), paths.map(([view, title, why, fact, mark]) => h("button", { id: "path-" + view, on: { click: () => CC.go(view) } }, h("span", { class: "t" }, title), h("span", { class: "dim" }, why), h("span", { class: "fact" }, mark, h("span", null, fact))))));
  } });
}
