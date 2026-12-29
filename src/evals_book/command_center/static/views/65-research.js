"use strict";
{
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const stale = (t) => /^\d{4}-\d\d-\d\d$/.test(t.meta.recheck_by || "") && t.meta.recheck_by < today();
  const show = (topic, report) => { CC.go("research", { topic, report }); window.scrollTo(0, 0); };

  CC.view({ id: "research", more: true, learn: true, name: "Research", render() {
    const { overview, topics } = CC.state.research, cur = topics.find((t) => t.slug === CC.ui.topic), report = !!(cur?.report && CC.ui.report);
    if (!overview && !topics.length) return h("div", { class: "pad stack", css: { "max-width": "760px" } }, h("h1", null, "No research yet"), h("p", null, "Summaries in research/<topic>/README.md show up here, with research/README.md as the front page."));
    /* A relative link opens here when it points at a page this view has. */
    const open = (href) => {
      const m = new URL(href, `http://x/${cur ? cur.slug + "/" : ""}`).pathname.match(/^\/(?:([^/]+)\/)?(README|report)\.md$/);
      if (!m || (m[1] && !topics.some((t) => t.slug === m[1])) || (!m[1] && m[2] === "report")) return null;
      return () => show(m[1] || null, m[2] === "report");
    };
    const text = !cur ? overview : report ? cur.report : cur.summary, title = text.match(/^\s*#\s+(.+)/)?.[1] || cur?.title || "Research", body = text.replace(/^\s*#\s+.+/, "");
    return h("div", { class: "split" },
      h("nav", { class: "toc", "aria-label": "Research topics" }, h("button", { css: { "grid-template-columns": "minmax(0,1fr)" }, "aria-current": String(!cur), on: { click: () => show(null, false) } }, "Overview"), topics.length > 0 && h("p", null, "Topics"),
        topics.map((t) => h("button", { css: { "grid-template-columns": "minmax(0,1fr)" }, "aria-current": String(t === cur), on: { click: () => show(t.slug, false) } }, h("span", null, t.title), h("span", { class: "small" }, stale(t) ? "Recheck due" : t.meta.status === "done" ? `Checked ${t.meta.checked || ""}` : human(t.meta.status || ""))))),
      h("article", { class: "stack doc", css: { gap: "16px", "padding-bottom": "48px" } }, h("h1", null, title),
        cur && h("div", { class: "row small" }, stale(cur) && h("span", { class: "flag" }, `Recheck was due ${cur.meta.recheck_by}`), cur.meta.checked && h("span", { class: "dim" }, `Checked ${cur.meta.checked}`), !stale(cur) && cur.meta.recheck_by && h("span", { class: "dim" }, `Recheck by ${cur.meta.recheck_by}`),
          cur.chapters.length > 0 && h("span", { class: "row tight" }, h("span", { class: "dim" }, "Chapters"), cur.chapters.map((n) => h("button", { class: "tag", tip: CC.state.chapters.find((c) => c.n === n)?.title, on: { click: () => CC.go("book", { ch: n }) } }, n)))),
        cur?.report && segs("depth", [[false, "Summary"], [true, "Full report"]], report, (v) => show(cur.slug, v)),
        md(body, { join: true, open })));
  } });
}
