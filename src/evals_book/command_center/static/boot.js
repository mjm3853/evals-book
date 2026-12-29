/* Top bar, search palette, file drop, and live refresh. Loaded last. */
"use strict";
CC.header = () => {
  const ds = CC.dataset(), all = CC.sets();
  const inMore = (v) => typeof v.more === "function" ? v.more() : !!v.more, cur = CC.views.find((v) => v.id === CC.ui.view), navBtn = (v) => h("button", { id: "nav-" + v.id, "aria-current": v.id === CC.ui.view ? "page" : null, on: { click: () => CC.go(v.id) } }, v.name);
  document.getElementById("bar").replaceChildren(
    h("strong", null, "Evals command center"),
    h("nav", { "aria-label": "Pages" }, [["Start", (v) => v.id === "overview"], ["Your traces", (v) => v.id !== "overview" && !inMore(v)]].map(([name, mine]) => h("div", { role: "group", "aria-label": name }, CC.views.filter(mine).map(navBtn)))),
    h("details", { class: "more", id: "nav-more" }, h("summary", { class: cur && inMore(cur) ? "on" : null }, cur && inMore(cur) ? cur.name : "More"), h("div", { class: "menu" }, [["Explore", (v) => inMore(v) && !v.learn], ["Learn", (v) => inMore(v) && v.learn]].map(([name, mine]) => [h("p", null, name), CC.views.filter(mine).map(navBtn)]))),
    h("div", { class: "end" },
      all.length > 0 && h("select", { id: "ds", "aria-label": "Trace set", on: { change: (e) => CC.set({ ds: e.target.value, trace: null, f: {} }) } }, all.map((d) => h("option", { value: d.path, selected: d === ds }, d.demo ? "Made-up example: ferry" : d.name))),
      (CC.ui.fake || !ds?.demo) && h("button", { class: "find", id: "fake-on", "aria-pressed": String(!!CC.ui.fake), tip: "Random labels for trying the charts. Nothing is saved to your files.", on: { click: () => CC.setFake(!CC.ui.fake) } }, "Fake labels"),
      h("button", { class: "find", on: { click: openPalette } }, "Search"),
      h("span", { class: "live" + (CC.live ? "" : " off"), tip: CC.live ? "Reading your repo. The page updates when a file changes." + (CC.sync?.on ? CC.sync.problem ? ` Labels are safe on this computer, but could not be sent to your private repo: ${CC.sync.problem.slice(0, 200)}` : CC.sync.saved ? ` Traces and labels last matched your private repo at ${new Date(CC.sync.saved * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.` : "" : "") : "A saved copy. Drop a traces file and its annotations file anywhere on the page to look at your own; they stay in this browser tab." }, CC.live ? CC.sync?.problem ? "Live, not backed up" : "Live" : "Saved copy")));
  const hidden = ds?.real, bar = document.getElementById("fakebar");
  bar.replaceChildren(...(ds?.faked ? [h("span", null, `Fake labels: random, not based on the traces, and not saved anywhere.${hidden ? ` Your ${plural(hidden, "real label")} ${hidden === 1 ? "is" : "are"} hidden while this is on.` : ""}`), h("button", { class: "btn", on: { click: () => CC.setFake(false) } }, "Turn off")] : []));
  document.body.style.setProperty("--top", document.getElementById("bar").offsetHeight + bar.offsetHeight + "px");
  const nav = document.querySelector("#bar nav"), tab = nav.querySelector("[aria-current]");
  if (tab) nav.scrollLeft = tab.offsetLeft - nav.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2;
};

/* ---- search everything ---- */
const pal = document.getElementById("palette");
function openPalette() {
  let hits = [], at = 0;
  const list = h("div", { class: "hits" }), box = h("input", { type: "search", id: "pal", placeholder: "Search chapters, concepts, traces and runs", "aria-label": "Search", autocomplete: "off" });
  const ds = CC.dataset();
  const index = [
    ...CC.views.map((v) => ["Page", v.name, () => CC.go(v.id)]),
    ...CC.state.concepts.map((c) => ["Concept", c.name, () => CC.go("concepts", { concept: c.id }), c.gist]),
    ...CC.state.chapters.flatMap((c) => [["Chapter", `${c.n}. ${c.title}`, () => CC.go("book", { ch: c.n })], ...c.sections.flatMap((x) => [x.title, ...x.subsections].map((t) => [chNN(c.n), t, () => CC.go("book", { ch: c.n })]))]),
    ...CC.state.research.topics.map((t) => ["Research", t.title, () => CC.go("research", { topic: t.slug, report: false }), t.summary + t.report]),
    ...modesOf(rowsOf(ds)).map((m) => ["Failure", human(m.mode), () => CC.filter({ mode: m.mode })]),
    ...rowsOf(ds).map((r) => ["Trace", `${r.id}  ${r.input}`, () => CC.openTrace(r.id), r.hay]),
    ...CC.runs().map((r) => ["Run", `${r.name}  ${when(r.when)}`, () => CC.go("runs", { run: r.path })]),
  ].map(([kind, label, go, more = ""]) => ({ kind, label, go, l: label.toLowerCase(), hay: (label + " " + more).toLowerCase() }));
  const pick = (x) => { pal.close(); x?.go(); };
  const draw = () => {
    list.replaceChildren(...hits.map((x, i) => h("button", { "aria-selected": String(i === at), on: { click: () => pick(x) } }, h("span", { class: "dim" }, x.kind), h("span", { class: "clip" }, x.label))));
    if (!hits.length) list.append(h("p", { class: "pad dim" }, "Nothing matches."));
    list.children[at]?.scrollIntoView({ block: "nearest" });
  };
  const find = () => {
    const q = box.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    hits = index.filter((x) => q.every((w) => x.hay.includes(w))).sort((a, b) => q.length ? q.every((w) => b.l.includes(w)) - q.every((w) => a.l.includes(w)) : 0).slice(0, 40);
    at = 0; draw();
  };
  box.addEventListener("input", find);
  box.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = Math.max(0, Math.min(hits.length - 1, at + (e.key === "ArrowDown" ? 1 : -1))); draw(); }
    if (e.key === "Enter") { e.preventDefault(); pick(hits[at]); }
  });
  pal.replaceChildren(box, list); find(); pal.showModal(); box.focus();
}
pal.addEventListener("click", (e) => { if (e.target === pal) pal.close(); });
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (!pal.open && CC.state) openPalette(); return; }
  if (pal.open || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName)) return;
  CC.views.find((v) => v.id === CC.ui.view)?.key?.(e);
});

/* ---- look at files without a server: they are read in this tab and go nowhere ---- */
const notice = (t) => { document.getElementById("notice").textContent = t; };
async function addFiles(files) {
  const parse = (t) => t.split("\n").flatMap((l) => { try { const r = JSON.parse(l); return r && typeof r === "object" && !Array.isArray(r) ? [r] : []; } catch { return []; } });
  const got = [];
  for (const f of files) if (f.name.endsWith(".jsonl")) got.push([f.name, parse(await f.text()), f.lastModified / 1000]);
  const traces = got.filter(([n]) => !n.endsWith(".annotations.jsonl")), labels = got.filter(([n]) => n.endsWith(".annotations.jsonl"));
  let last;
  for (const [name, rows, modified] of traces) {
    const t = rows.filter((r) => "input" in r || "output" in r || "messages" in r).map((r, i) => ({ ...r, id: String(r.id ?? `line-${i + 1}`) }));
    if (!t.length) continue;
    const path = "dropped/" + name;
    CC.dropped = [...(CC.dropped || []).filter((d) => d.path !== path), last = { path, name: name.replace(/\.jsonl$/, ""), annotations_path: path.replace(/\.jsonl$/, ".annotations.jsonl"), private: true, total: t.length, traces: t, annotations: [], bad_lines: 0, modified }];
  }
  let missed = 0;
  for (const [name, rows] of labels) {
    const stem = name.replace(/\.annotations\.jsonl$/, ""), all = [...(CC.dropped || []), ...CC.state.datasets], ds = all.find((d) => d.name === stem);
    if (!ds) { missed++; continue; }
    const next = { ...ds, annotations: rows.filter((a) => "id" in a && "passed" in a).map((a) => ({ id: String(a.id), passed: !!a.passed, note: txt(a.note), failure_modes: Array.isArray(a.failure_modes) ? a.failure_modes.map(String) : [] })) };
    CC.dropped = [...(CC.dropped || []).filter((d) => d.path !== ds.path), last = next];
  }
  notice(missed ? "An annotations file needs its traces file: drop both together, with matching names." : last ? "" : "No traces found. Drop .jsonl files with one trace per line. For OpenTelemetry or LangSmith exports, put the file in data/raw/ and pick it in the top bar.");
  if (last) { merge(); CC.set({ ds: last.path, trace: null, f: {} }); }
}
function merge() { if (CC.dropped) CC.state.datasets = [...CC.dropped, ...CC.state.datasets.filter((d) => !CC.dropped.some((x) => x.path === d.path))]; }
CC.pickFiles = () => { const i = h("input", { type: "file", multiple: true, accept: ".jsonl", on: { change: () => addFiles(i.files) } }); i.click(); };
document.addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("drop"); });
document.addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("drop"); });
document.addEventListener("drop", (e) => { e.preventDefault(); document.body.classList.remove("drop"); if (CC.state) addFiles(e.dataTransfer.files); });

/* ---- start ---- */
const route = () => { const v = location.hash.slice(1); if (CC.views.some((x) => x.id === v) && v !== CC.ui.view) { CC.ui.view = v; CC.render(true); } };
/* Whether data/raw is keeping up with its private repo; see sync.py. */
async function pollSync() {
  try { const was = CC.sync, d = await (await fetch("/api/sync", { cache: "no-store" })).json(); CC.sync = d; if (CC.state && (was?.problem !== d.problem || was?.saved !== d.saved)) CC.header(); } catch { /* poll() reports a lost connection */ }
  if (CC.sync?.on) setTimeout(pollSync, 15000);
}
async function poll() {
  try {
    const r = await fetch("/api/state?since=" + encodeURIComponent(CC.state?.fingerprint || ""), { cache: "no-store" }), d = await r.json();
    if (d.error) throw new Error("The server could not read the repo: " + d.error);
    notice(""); const back = !CC.live; CC.live = true;
    if (!d.unchanged) { CC.state = d; merge(); CC.relabel(); CC.render(); } else if (back) CC.header();
  } catch (e) {
    CC.live = false; if (CC.state) CC.header();
    notice(e instanceof TypeError ? "Lost the connection. Is the command center still running in your terminal?" : e.message);
  }
  setTimeout(poll, document.hidden ? 8000 : 2000);
}
document.addEventListener("click", (e) => { const m = document.getElementById("nav-more"); if (m?.open && !m.contains(e.target)) m.open = false; });
try { Object.assign(CC.ui, JSON.parse(localStorage.getItem("evals-command-center") || "{}")); } catch { /* first visit */ }
if (CC.views.some((x) => x.id === location.hash.slice(1))) CC.ui.view = location.hash.slice(1);
addEventListener("hashchange", route); addEventListener("popstate", route);
if (window.__STATE__) { CC.state = window.__STATE__; CC.render(true); } else { poll(); pollSync(); }
