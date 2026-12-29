/* Shared helpers and the view registry. Every view file calls CC.view({...}) once.
   All text from the repo goes through h(), which only ever creates text nodes. */
"use strict";
const CC = { state: null, views: [], labs: {}, ui: { view: "overview", f: {} } };

/* ---- DOM ---- */
const SVG = "http://www.w3.org/2000/svg";
function build(el, props, kids) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "on") for (const [e, fn] of Object.entries(v)) el.addEventListener(e, fn);
    else if (k === "css") for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k === "tip") { el.dataset.tip = v; if (!el.hasAttribute("aria-label") && el.namespaceURI === SVG) el.setAttribute("aria-label", v); }
    else if (k === "value" || k === "checked") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c);
  return el;
}
const h = (tag, props, ...kids) => build(document.createElement(tag), props, kids);
const s = (tag, props, ...kids) => build(document.createElementNS(SVG, tag), props, kids);

/* ---- formatting ---- */
const pct = (x, d = 0) => (x == null || !Number.isFinite(x) ? "n/a" : (x * 100).toFixed(d) + "%");
const fmt = (x) => typeof x === "number" ? (Number.isInteger(x) ? x.toLocaleString() : String(+x.toFixed(3))) : txt(x);
const txt = (v) => v == null ? "" : typeof v === "string" ? v : JSON.stringify(v, null, 2);
const plural = (n, one, many = one + "s") => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const human = (m) => m.replaceAll("_", " ");
const shq = (p) => /^[\w./-]+$/.test(p) ? p : `'${p.replaceAll("'", "'\\''")}'`;
const chNN = (n) => "ch" + String(n).padStart(2, "0");
const uniq = (a) => [...new Set(a)];
const when = (t) => { const d = new Date(t); return isNaN(d) ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + ", " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); };

/* A small, safe Markdown reader: paragraphs, headings, flat lists, pipe tables, code, bold, links.
   `join` treats single line breaks as spaces (files in the repo); otherwise they are kept (replies).
   `open(href)` may return a click handler for a relative link; without one the label is plain text. */
function inline(text, o = {}) {
  return text.split(/(\*\*.+?\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|\*[^\s*](?:[^*\n]*[^\s*])?\*|(?<!\w)_[^\s_](?:[^_\n]*[^\s_])?_(?!\w))/).map((p) => {
    if (/^\*\*.+\*\*$/.test(p)) return h("strong", null, inline(p.slice(2, -2), o));
    if (/^`.+`$/.test(p)) return h("code", null, p.slice(1, -1));
    if (/^(\*[^*]+\*|_[^_]+_)$/.test(p)) return h("em", null, inline(p.slice(1, -1), o));
    const m = p.match(/^\[(.+)\]\((.+)\)$/);
    if (!m) return p;
    if (/^https?:\/\//.test(m[2])) return h("a", { href: m[2], rel: "noreferrer" }, m[1]);
    const go = o.open?.(m[2]);
    return go ? h("button", { class: "ref", on: { click: go } }, m[1]) : m[1];
  });
}
const cellsOf = (line) => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((x) => x.trim().replaceAll("\\|", "|"));
function md(text, o = {}) {
  const out = h("div", { class: "md" });
  for (const chunk of String(text).split(/(```[\s\S]*?```)/)) {
    if (chunk.startsWith("```")) { out.append(h("pre", null, h("code", null, chunk.replace(/^```.*\n?|\n?```$/g, "")))); continue; }
    for (const block of chunk.split(/\n\s*\n/)) {
      const lines = block.split("\n");
      const head = lines.findIndex((l, i) => l.trim().startsWith("|") && /^\s*\|[\s:|-]*-[\s:|-]*$/.test(lines[i + 1] || ""));
      const table = head >= 0 ? lines.splice(head).filter((l) => l.trim().startsWith("|")) : [];
      let list = null, item = null, para = [];
      const put = (el, ls) => el.append(...(o.join ? inline(ls.map((l) => l.trim()).join(" "), o) : ls.flatMap((l, i) => i ? [h("br"), ...inline(l, o)] : inline(l, o))).flat(Infinity));
      const flush = () => { if (item) put(item.el, item.lines); else if (para.length) { const p = h("p"); put(p, para); out.append(p); } item = null; para = []; };
      for (const line of lines) {
        const li = line.match(/^\s*(?:([-*])|(\d+)[.)])\s+(.*)/), hd = line.match(/^(#{1,6})\s+(.*)/);
        if (li) {
          flush();
          const tag = li[1] ? "ul" : "ol";
          if (!list && out.lastElementChild?.localName === tag) list = out.lastElementChild;
          if (list?.localName !== tag) out.append(list = h(tag, { start: li[2] && li[2] !== "1" ? li[2] : null }));
          item = { el: h("li"), lines: [li[3]] }; list.append(item.el);
        } else if (hd) { flush(); list = null; out.append(h(hd[1].length < 3 ? "h2" : "h3", null, inline(hd[2], o))); }
        else if (item && /^\s+\S/.test(line)) item.lines.push(line.trim());
        else if (line.trim()) { if (item) { flush(); list = null; } para.push(line); }
      }
      flush();
      if (table.length) out.append(grid({ cols: cellsOf(table[0]).map((x) => h("span", null, inline(x, o))), rows: table.slice(2).map((r) => cellsOf(r).map((x) => h("span", { class: /^\d{4}-\d\d-\d\d$/.test(x) && "date" }, inline(x, o)))) }));
    }
  }
  return out;
}

/* ---- statistics (the Python versions live in evals_book.metrics) ---- */
const Stats = {
  wilson(k, n, z = 1.96) {
    if (!n) return null;
    const p = k / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, w = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
    return { p, lo: Math.max(0, c - w), hi: Math.min(1, c + w) };
  },
  kappa(bothPass, onlyA, onlyB, bothFail) {
    const n = bothPass + onlyA + onlyB + bothFail;
    if (!n) return { po: NaN, pe: NaN, k: NaN };
    const po = (bothPass + bothFail) / n, a = (bothPass + onlyA) / n, b = (bothPass + onlyB) / n, pe = a * b + (1 - a) * (1 - b);
    return { po, pe, k: pe === 1 ? NaN : (po - pe) / (1 - pe) };
  },
  corrected(observed, tpr, tnr) {
    const d = tpr + tnr - 1;
    return d > 0 ? Math.min(1, Math.max(0, (observed + tnr - 1) / d)) : NaN;
  },
  rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; },
  shuffle(a, rnd) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; },
};

/* ---- data ---- */
const memo = new WeakMap();
/* A trace's steps, when evals_book.traces read them from spans. A file of our own may have a field
   called steps too, holding anything. */
const stepsOf = (t) => t.format && Array.isArray(t.steps) ? t.steps : null;
/* With more values than this, a dimension keeps its most common ones and the rest are counted
   together; a chart of 300 columns says nothing. The trace itself still shows the real value. */
const MANY = 14;
/* One row per trace: the trace, its annotation, verdict, tuple and searchable text. */
function rowsOf(ds) {
  if (!ds) return [];
  if (!memo.has(ds)) {
    const ann = new Map(ds.annotations.map((a, i) => [a.id, { ...a, order: i }])), counts = {};
    const own = ds.traces.map((t) => {
      const dims = t.tuple || t.facets; // facets are read off a standard trace's steps; see evals_book.traces
      const out = dims && typeof dims === "object" && !Array.isArray(dims) ? Object.fromEntries(Object.entries(dims).map(([k, v]) => [k, txt(v)])) : {};
      for (const [k, v] of Object.entries(out)) if (v) { counts[k] ??= new Map(); counts[k].set(v, (counts[k].get(v) || 0) + 1); }
      return out;
    });
    const kept = {};
    for (const [k, m] of Object.entries(counts)) {
      if (m.size <= MANY) continue;
      const top = [...m].sort((x, y) => y[1] - x[1]).slice(0, MANY - 1);
      kept[k] = top[0][1] > 1 ? { keep: new Set(top.map(([v]) => v)), rest: `${m.size - top.length} other values` } : null; // null: every value is unique, like an id
    }
    memo.set(ds, ds.traces.map((t, i) => {
      const a = ann.get(t.id), msgs = Array.isArray(t.messages) ? t.messages : null;
      const input = t.input != null ? txt(t.input) : msgs ? txt((msgs.find((m) => m?.role === "user") || msgs[0])?.content) : "";
      const output = t.output != null ? txt(t.output) : msgs ? txt(msgs.at(-1)?.content) : "";
      const tuple = Object.fromEntries(Object.entries(own[i]).filter(([k]) => kept[k] !== null).map(([k, v]) => [k, kept[k] && v && !kept[k].keep.has(v) ? kept[k].rest : v]));
      const steps = (stepsOf(t) || []).flatMap((x) => [x.name, x.error]);
      return { id: t.id, t, a, verdict: !a ? "todo" : a.passed ? "pass" : "fail", tuple, own: own[i], input, output, length: t.output_length ?? output.length, modes: a?.failure_modes || [],
        hay: [t.id, input, output, a?.note, ...(a?.failure_modes || []), ...Object.values(own[i]), ...steps].join("\n").toLowerCase() };
    }));
  }
  return memo.get(ds);
}
/* The page holds a shortened copy of long traces. This returns the whole one, asking for it the
   first time and drawing again when it arrives. */
const whole = new WeakMap();
CC.full = (ds, t) => {
  if (!t?.more || !CC.live) return t;
  if (!whole.has(t)) {
    whole.set(t, null);
    fetch(`/api/trace?set=${encodeURIComponent(ds.path)}&id=${encodeURIComponent(t.id)}`).then((r) => r.ok ? r.json() : null).then((x) => { if (x) { whole.set(t, x); CC.render(); } }).catch(() => whole.delete(t));
  }
  return whole.get(t) || t;
};
/* The first n of a list, and a link to the rest. */
function few(id, items, n, draw) {
  const all = CC.ui.open?.[id] || items.length <= n + 2;
  return [draw(all ? items : items.slice(0, n)), items.length > n + 2 && h("div", null, link(all ? "Show fewer" : `Show all ${items.length.toLocaleString()}`, () => CC.set({ open: { ...CC.ui.open, [id]: !all } })))];
}
CC.forget = (ds) => memo.delete(ds);
const dimsOf = (rows) => uniq(rows.flatMap((r) => Object.keys(r.tuple)));
function tally(rows) {
  const pass = rows.filter((r) => r.verdict === "pass").length, fail = rows.filter((r) => r.verdict === "fail").length;
  return { n: rows.length, pass, fail, done: pass + fail, todo: rows.length - pass - fail, ci: Stats.wilson(pass, pass + fail),
    uncoded: rows.filter((r) => r.verdict === "fail" && !r.modes.length) };
}
/* The counts to put in a headline: every label in the file, even when only part of it is loaded. */
function totals(ds, rows) {
  const k = tally(rows), c = ds?.counts;
  if (!c || ds.faked || rows.length >= ds.total) return k;
  const done = c.pass + c.fail;
  return { ...k, n: ds.total, pass: c.pass, fail: c.fail, done, todo: ds.total - done, ci: Stats.wilson(c.pass, done), part: `Charts draw ${rows.length.toLocaleString()} of ${ds.total.toLocaleString()} traces. The pass rate and labeled count use the whole file; the rest uses what is drawn.` };
}
function modesOf(rows) {
  const m = new Map();
  for (const r of rows) for (const x of r.modes) m.set(x, (m.get(x) || 0) + 1);
  return [...m].map(([mode, count]) => ({ mode, count })).sort((a, b) => b.count - a.count || a.mode.localeCompare(b.mode));
}
/* Trace sets and runs as the pages should see them. With fake labels on, every set that isn't the
   made-up example swaps its real labels for the fake ones; the originals are left alone. */
const faked = new WeakMap();
CC.sets = () => CC.state.datasets.map((d) => {
  const ann = CC.ui.fake && CC.state.fake?.annotations[d.path];
  if (!ann) return d;
  if (!faked.has(d)) faked.set(d, { ...d, annotations: ann, faked: true, real: d.annotations.length });
  return faked.get(d);
});
CC.runs = () => [...(CC.ui.fake ? (CC.state.fake?.runs || []).filter((r) => r.config.traces === CC.dataset()?.path) : []), ...CC.state.runs];
CC.setFake = (on) => CC.set({ fake: on, f: {}, run: null });
/* Every run of this set with repeated attempts, newest first, each with its outcomes by trace id. */
CC.allRepeats = (ds) => (ds ? CC.runs() : []).filter((r) => r.config.traces === ds.path && r.results.some((x) => "attempt" in x)).map((run) => {
  const by = new Map();
  for (const x of run.results) if (typeof x.passed === "boolean") by.set(String(x.id), [...(by.get(String(x.id)) || []), x.passed]);
  return { run, by };
}).filter((x) => rowsOf(ds).some((r) => x.by.has(r.id)));
/* The set being worked on: the one picked in the top bar, else your newest private set, else the newest. */
CC.dataset = () => {
  const all = CC.sets(), pick = all.find((d) => d.path === CC.ui.ds);
  return pick || [...all].sort((a, b) => (b.private - a.private) || (!!b.demo - !!a.demo) || b.modified - a.modified)[0];
};
/* Where you are: the last chapter with ticks, notes, exercises or its own code. */
CC.place = () => {
  const c = CC.state.chapters;
  return c.filter((x) => x.words || x.log.length || x.sections.some((y) => y.done) || x.files.length > 1).at(-1) || c[0];
};
CC.next = (ds) => {
  if (!ds) return { text: "No traces yet. Generate a starting set; this makes about 32 paid model calls.", cmd: "uv run python chapters/ch03/generate_traces.py -n 30 --out data/raw/ch03_traces.jsonl" };
  if (ds.demo) return { text: "This is the made-up ferry example. Pick your own traces in the top bar, or drop a JSONL file on the page.", cmd: null };
  if (ds.faked) return { text: "You're looking at fake labels. Turn them off to get back to your own and to your next step.", cmd: null };
  const k = totals(ds, rowsOf(ds)), file = shq(ds.path), ann = shq(ds.annotations_path);
  if (k.todo) return { text: `${plural(k.todo, "trace")} left to label in ${ds.name}. Quit with q at any point; it resumes where you stopped.`, cmd: `uv run python chapters/ch03/annotate.py ${file}` };
  if (k.uncoded.length) return { text: `Every trace is labeled. ${plural(k.uncoded.length, "failure")} still ${k.uncoded.length === 1 ? "has" : "have"} no failure mode. Draft groupings with one paid model call, then edit them.`, cmd: `uv run python chapters/ch03/analyze.py ${ann} --suggest` };
  if (ds.traces.some(stepsOf)) return { text: `Every failure in ${ds.name} is coded. The Insights page shows which modes are most common and which paths they happen on.`, cmd: null };
  const v = Math.max(1, ...CC.state.datasets.map((d) => +(d.name.match(/_v(\d+)$/)?.[1] || 1))) + 1;
  return { text: "Every failure is coded. Change the prompt or the dimensions, then generate a new set and compare it on the Insights page. This makes about 32 paid model calls.", cmd: `uv run python chapters/ch03/generate_traces.py -n 30 --seed ${v} --out data/raw/ch03_traces_v${v}.jsonl` };
};

/* ---- navigation and drawing ---- */
CC.view = (v) => CC.views.push(v);
CC.save = () => { try { localStorage.setItem("evals-command-center", JSON.stringify(CC.ui)); } catch { /* private window */ } };
CC.set = (patch) => { Object.assign(CC.ui, patch); CC.save(); CC.render(); };
CC.go = (view, patch = {}) => {
  const moved = CC.ui.view !== view;
  Object.assign(CC.ui, patch, { view });
  if (moved) { history.pushState(null, "", "#" + view); window.scrollTo(0, 0); }
  CC.save(); CC.render(moved);
};
CC.openTrace = (id, ds) => { CC.go("traces", { trace: id, f: {}, ...(ds ? { ds } : {}) }); document.querySelector('.item[aria-current="true"]')?.scrollIntoView({ block: "center" }); };
CC.filter = (f) => CC.go("traces", { f, trace: null });
CC.render = (fresh = false) => {
  if (!CC.state || CC.hold > Date.now()) return; // don't redraw under something being dragged
  const main = document.getElementById("main"), act = document.activeElement, id = act?.id;
  const sel = act && "selectionStart" in act && act.type !== "range" ? [act.selectionStart, act.selectionEnd] : null;
  const pos = fresh ? [] : [...main.querySelectorAll("[data-keep]")].map((e) => [e.dataset.keep, e.scrollTop, e.scrollLeft]);
  CC.header();
  const v = CC.views.find((x) => x.id === CC.ui.view) || CC.views[0];
  try { main.replaceChildren(v.render()); }
  catch (e) { console.error(e); main.replaceChildren(h("p", { class: "pad" }, `The ${v.name} page failed to draw: ${e.message}`)); }
  for (const [k, t, l] of pos) { const e = main.querySelector(`[data-keep="${k}"]`); if (e) { e.scrollTop = t; e.scrollLeft = l; } }
  const back = id && document.getElementById(id);
  if (back && back !== document.activeElement) { back.focus({ preventScroll: true }); if (sel) try { back.setSelectionRange(...sel); } catch { /* not a text field */ } }
  hideTip();
};

/* ---- small shared pieces ---- */
const verdictWord = { pass: "Pass", fail: "Fail", todo: "Not labeled" };
const V = (v, label) => h("span", { class: "v " + v }, label ?? verdictWord[v]);
const link = (label, fn) => h("button", { class: "lnk", on: { click: fn } }, label);
function cmd(text) {
  const b = h("button", { class: "lnk", on: { click: async () => { try { await navigator.clipboard.writeText(text); b.textContent = "Copied"; } catch { b.textContent = "Select and copy"; } setTimeout(() => (b.textContent = "Copy"), 1600); } } }, "Copy");
  return h("div", { class: "cmd" }, h("code", null, text), b);
}
/* A titled area. Give it `table` ({cols, rows}) and it gains a Chart/Table switch. */
function panel({ id, title, sub, w = 4, m, table, action, well }, ...body) {
  const open = !!table && CC.ui.tables?.[id];
  const toggle = !!table && h("button", { class: "lnk", id: "tb-" + id, "aria-pressed": String(!!open), on: { click: () => CC.set({ tables: { ...CC.ui.tables, [id]: !open } }) } }, open ? "Chart" : "Table");
  return h("section", { class: "panel" + (well ? " well" : ""), css: { "--w": w, "--m": m || (w > 6 ? 12 : 6) } },
    title && h("header", null, h("div", null, h("h2", null, title), sub && h("p", null, sub)), h("div", { class: "row" }, action, toggle)),
    open ? grid(table) : body);
}
function grid({ cols, rows }) {
  const num = cols.map((_, i) => rows.length && rows.every((r) => typeof r[i] === "number" || /^[\d.,%/ ]+$|^n\/a$/.test(txt(r[i]))));
  return h("div", { class: "scroll" }, h("table", null, h("thead", null, h("tr", null, cols.map((c, i) => h("th", { class: num[i] && "num" }, c)))),
    h("tbody", null, rows.map((r) => h("tr", null, r.map((c, i) => h("td", { class: num[i] && "num" }, c instanceof Node ? c : typeof c === "number" ? fmt(c) : txt(c))))))));
}
const segs = (name, options, value, pick) => h("div", { class: "seg", role: "group", "aria-label": name }, options.map(([v, label]) => h("button", { class: "btn", id: `sg-${name}-${v}`.replace(/\s/g, "_"), "aria-pressed": String(v === value), on: { click: () => pick(v) } }, label)));
const choose = (id, label, options, value, pick) => h("label", { class: "row tight small" }, h("span", { class: "dim" }, label), h("select", { id, on: { change: (e) => pick(e.target.value) } }, options.map((o) => h("option", { value: o, selected: o === value }, o))));

/* ---- tooltip: any element with data-tip, by pointer or keyboard ---- */
const tipEl = document.getElementById("tip");
function hideTip() { tipEl.hidden = true; }
function showTip(el) {
  tipEl.textContent = el.dataset.tip; tipEl.hidden = false;
  const r = el.getBoundingClientRect(), t = tipEl.getBoundingClientRect();
  tipEl.style.left = Math.max(8, Math.min(innerWidth - t.width - 8, r.left + r.width / 2 - t.width / 2)) + "px";
  tipEl.style.top = (r.top - t.height - 8 > 4 ? r.top - t.height - 8 : r.bottom + 8) + "px";
}
for (const e of ["pointerover", "focusin"]) document.addEventListener(e, (ev) => { const el = ev.target.closest?.("[data-tip]"); el ? showTip(el) : hideTip(); });
document.addEventListener("scroll", hideTip, true);
