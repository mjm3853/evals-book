/* Findings: claims an AI agent brought back about a trace set (evals_book.findings). A person sees a
   few at a time, checks the quotes, and keeps or dismisses each. They never change a number. */
"use strict";
{
  /* Reading someone else's theory first changes what you notice, so findings wait until you have
     labeled some traces yourself. */
  const START = 20;
  const mine = (ds) => ds.counts ? ds.counts.pass + ds.counts.fail : ds.annotations.length;
  const held = (ds) => mine(ds) < Math.min(START, ds.total) && !CC.ui.early?.[ds.path];
  const seenIn = (f) => uniq(f.evidence.map((e) => e.id));
  const openAll = (ds) => link("Show them now", () => CC.set({ early: { ...CC.ui.early, [ds.path]: true } }));
  const waiting = (ds) => (ds?.findings || []).filter((f) => f.decision === "undecided" && !f.wrong.length);

  async function decide(ds, f, decision) {
    const was = f.decision;
    f.decision = decision; CC.render();
    try {
      const r = await fetch("/api/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ set: ds.path, id: f.id, decision }) });
      if (!r.ok) throw new Error(await r.text());
    } catch (e) { f.decision = was; CC.render(); document.getElementById("notice").textContent = "That decision was not saved: " + e.message; }
  }

  async function copy(b, get) {
    const label = b.textContent;
    try { await navigator.clipboard.writeText(await get()); b.textContent = "Copied"; } catch { b.textContent = "Could not copy"; }
    setTimeout(() => (b.textContent = label), 1600);
  }
  const prompt = (ds) => `Study the traces in ${ds.path} and add your findings to the command center. Run this first and follow what it says:\n\nuv run python -m evals_book.findings guide ${shq(ds.path)}`;
  const report = async (ds) => { const r = await fetch("/api/report?set=" + encodeURIComponent(ds.path)); if (!r.ok) throw new Error(); return r.text(); };

  function card(ds, f) {
    const ids = seenIn(f), more = CC.ui.finding === f.id, known = new Set(ds.traces.map((t) => t.id)), quotes = more ? f.evidence : f.evidence.slice(0, 2);
    return h("article", { class: "finding" }, h("h3", null, f.claim),
      h("p", { class: "dim small" }, `Quoted from ${plural(ids.length, "trace")}${f.against.length ? `, doesn't fit ${f.against.length}` : ""}. Found by ${f.by || "an agent"}${f.checked ? `, which says it read ${f.checked.toLocaleString()}` : ""}.`),
      f.wrong.length > 0 && h("p", { class: "note small" }, `Can't be checked: ${f.wrong[0]}`),
      quotes.map((e) => h("button", { class: "quote", disabled: !known.has(e.id), on: { click: () => CC.openTrace(e.id) } }, h("span", { class: "dim small" }, e.id), h("span", { class: more ? null : "clip" }, `“${e.quote}”`))),
      more && [f.against.length > 0 && h("div", { class: "row tight small" }, "Doesn't fit", f.against.slice(0, 20).map((i) => h("button", { class: "tag", on: { click: () => CC.openTrace(i) } }, i))),
        f.method && h("p", { class: "small" }, h("strong", null, "How: "), f.method), f.next && h("p", { class: "small" }, h("strong", null, "Next: "), f.next), f.detail && md(f.detail)],
      h("div", { class: "row" }, CC.live && (f.decision === "undecided" ? [h("button", { class: "btn", id: "k-" + f.id, on: { click: () => decide(ds, f, "keep") } }, "Keep"), h("button", { class: "btn", id: "d-" + f.id, on: { click: () => decide(ds, f, "dismiss") } }, "Dismiss")]
        : h("button", { class: "btn", id: "u-" + f.id, on: { click: () => decide(ds, f, "undecided") } }, f.decision === "keep" ? "Kept. Undo" : "Dismissed. Undo")),
        link(more ? "Less" : "More", () => CC.set({ finding: more ? null : f.id }))));
  }

  /* Insights: every finding, sorted by how many traces show it, a few at a time. */
  CC.findingsPanel = (ds) => {
    const all = ds.findings || [], tab = CC.ui.ftab || "undecided", ok = all.filter((f) => !f.wrong.length), groups = { undecided: ok.filter((f) => f.decision === "undecided"), keep: ok.filter((f) => f.decision === "keep"), dismiss: ok.filter((f) => f.decision === "dismiss"), wrong: all.filter((f) => f.wrong.length) };
    const tabs = [["undecided", `To decide ${groups.undecided.length}`], ["keep", `Kept ${groups.keep.length}`], ["dismiss", `Dismissed ${groups.dismiss.length}`], ...(groups.wrong.length ? [["wrong", `Can't be checked ${groups.wrong.length}`]] : [])];
    const now = groups[tab] || groups.undecided;
    return panel({ title: "Findings from agents", w: 12, sub: "Claims to check, not labels. They never change a number on this page.", action: CC.live && !ds.demo && h("div", { class: "row" }, h("button", { class: "btn", id: "ask", tip: "Copies a prompt for Claude Code or another agent working in this repo", on: { click: (e) => copy(e.currentTarget, () => prompt(ds)) } }, "Copy prompt for an agent"), h("button", { class: "btn", id: "report", tip: "Numbers, caveats and the findings you kept, as Markdown. Quotes from traces are left out.", on: { click: (e) => copy(e.currentTarget, () => report(ds)) } }, "Copy report")) },
      !all.length ? h("p", { class: "dim" }, "None yet. An agent can read the whole set and bring back a few claims, each with quotes that are checked against the traces.")
      : held(ds) ? h("p", null, `${plural(all.length, "finding")} waiting. They stay hidden until you've labeled ${Math.min(START, ds.total)} traces, so they don't steer what you notice. `, openAll(ds))
      : [segs("ftab", tabs, groups[tab] ? tab : "undecided", (v) => CC.set({ ftab: v })), now.length ? few("find-" + tab, now, 3, (fs) => h("div", { class: "findings" }, fs.map((f) => card(ds, f)))) : h("p", { class: "dim" }, "Nothing here.")]);
  };

  /* Overview: at most three things that need a person, or nothing at all. */
  CC.needsYou = (ds) => {
    if (!ds) return null;
    const out = [], lost = CC.state.problems || [], wait = waiting(ds);
    if (lost.length) out.push([lost.length === 1 ? lost[0] : `${plural(lost.length, "file")} in data/ could not be read`, "See which", () => CC.go("insights", { health: true })]);
    if (ds.health?.length) out.push([ds.health[0].text + (ds.health.length > 1 ? `, and ${ds.health.length - 1} more to check` : ""), "Look", () => CC.go("insights", { health: true })]);
    if (wait.length && !held(ds)) out.push([wait.length === 1 ? `An agent found: ${wait[0].claim}` : `${wait.length} findings to decide on. First: ${wait[0].claim}`, "Decide", () => CC.go("insights", { ftab: "undecided" })]);
    return out.length > 0 && h("section", { class: "needs", "aria-label": "Needs you" }, out.map(([t, label, go]) => h("div", { class: "row spread" }, h("span", { class: "clip" }, t), h("button", { class: "btn", on: { click: go } }, label))));
  };

  CC.healthPanel = (ds) => {
    const lost = CC.state.problems || [], items = ds.health || [];
    if (!lost.length && !items.length) return null;
    const known = new Set(ds.traces.map((t) => t.id));
    return h("details", { class: "health", open: !!CC.ui.health, on: { toggle: (e) => { CC.ui.health = e.currentTarget.open; CC.save(); } } }, h("summary", null, `${plural(items.length + lost.length, "thing")} to check before trusting these numbers`),
      h("ul", null, items.map((x) => h("li", null, x.text, x.ids.filter((i) => known.has(i)).slice(0, 5).map((i) => [" ", h("button", { class: "tag", on: { click: () => CC.openTrace(i) } }, i.slice(0, 40))]))), lost.map((x) => h("li", null, x))));
  };

  /* Traces: which findings quote this one. */
  CC.findingsOn = (r) => {
    const ds = CC.dataset(), hit = (ds.findings || []).filter((f) => f.decision !== "dismiss" && !f.wrong.length && f.evidence.some((e) => e.id === r.id));
    if (!hit.length || (r.verdict === "todo" && !CC.ui.early?.[ds.path])) return null;
    return h("div", { class: "stack tight" }, h("h3", null, "Findings that quote this trace"), hit.slice(0, 3).map((f) => h("div", null, link(f.claim, () => CC.go("insights", { ftab: f.decision, finding: f.id })))));
  };
}
