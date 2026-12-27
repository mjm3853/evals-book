/* Chart pieces. Each takes plain data and returns a node; colors come from app.css. */
"use strict";

/* An SVG that redraws at its real width, so text is never scaled. */
const sizes = new ResizeObserver((es) => { for (const e of es) { const w = Math.round(e.contentRect.width); if (w && w !== e.target._w) { e.target._w = w; e.target.replaceChildren(...[e.target._draw(w)].flat(Infinity).filter(Boolean)); } } });
function chart(height, label, draw, cls) {
  const el = s("svg", { height, role: "group", "aria-label": label, class: cls });
  el._draw = draw; sizes.observe(el);
  return el;
}

function strip(rows, { open, current } = {}) {
  return h("div", { class: "strip", css: { "--c": rows.length > 160 ? "6px" : rows.length > 60 ? "11px" : "17px" } }, rows.slice(0, 600).map((r) =>
    h("button", { class: r.verdict, "aria-current": String(r.id === current), "aria-label": `${r.id}, ${verdictWord[r.verdict]}`, tip: `${r.id} · ${verdictWord[r.verdict]}\n${r.input.slice(0, 130)}${r.a?.note ? "\nNote: " + r.a.note.slice(0, 130) : ""}`, on: { click: () => open(r.id) } })));
}
const keyLine = (k) => h("div", { class: "row small" }, V("pass", `${k.pass} pass`), V("fail", `${k.fail} fail`), V("todo", `${k.todo} not labeled`));

function interval(ci, label = "95% interval") {
  const at = (x) => `${x * 100}%`;
  return h("div", { class: "ival", role: "img", "aria-label": `${pct(ci.p)}, ${label} ${pct(ci.lo)} to ${pct(ci.hi)}`, tip: `${label}: ${pct(ci.lo)} to ${pct(ci.hi)}` },
    h("i", { css: { "inset-inline-start": at(ci.lo), width: at(ci.hi - ci.lo) } }), h("b", { css: { "inset-inline-start": at(ci.p) } }),
    h("span", { css: { "inset-inline-start": 0 } }, "0%"), h("span", { css: { "inset-inline-end": 0 } }, "100%"));
}

/* items: {label, value, note, tip, click, hue} */
function bars(items, { max } = {}) {
  const top = max ?? Math.max(1e-9, ...items.map((i) => i.value));
  return h("div", { class: "bars" }, items.map((i) => h(i.click ? "button" : "div", { class: i.click ? null : "r", tip: i.tip, on: i.click ? { click: i.click } : null },
    h("span", { class: "n" }, i.label), h("span", { class: "t" }, h("i", { css: { width: `${i.value / top * 100}%`, ...(i.hue ? { background: i.hue } : {}) } })), h("span", { class: "num" }, i.note ?? fmt(i.value)))));
}

/* cell(r, c) -> {p: 0..1 or null for "nothing here", label, tip, click} */
function heat({ rows, cols, cell, hue = "var(--hot)", label = "", width = "minmax(84px,1.3fr)", min = 46 }) {
  return h("div", { class: "scroll", "data-keep": "heat-" + label }, h("div", { class: "heat", role: "group", "aria-label": label, css: { "grid-template-columns": `${width} repeat(${cols.length},minmax(${min}px,1fr))`, "--hue": hue, "--on": hue === "var(--hot)" ? "#0c0d0f" : "light-dark(#fff,#0c0d0f)" } },
    h("span"), cols.map((c) => h("span", { class: "cl", lang: "en" }, human(c))),
    rows.map((r) => [h("span", { class: "rl" }, human(r)), cols.map((c) => {
      const x = cell(r, c), none = x.p == null;
      return h(x.click && !none ? "button" : "span", { class: "c num" + (none ? " empty" : x.p > 0.7 ? " strong" : ""), css: { "--p": none ? 0 : x.p * 0.92 }, tip: x.tip, on: x.click && !none ? { click: x.click } : null }, h("span", { css: { "text-align": "center" } }, x.label));
    })])));
}

/* One line on a 0-based y axis. points: [{x, y, tip}] */
function curve({ points, label, height = 190, xLabel, yMax, yFmt = fmt, step, marks = [], hue = "var(--hot)" }) {
  return chart(height, label, (w) => {
    const L = 40, R = 14, T = 12, B = 36, xs = points.map((p) => p.x), x0 = Math.min(...xs), x1 = Math.max(...xs), top = yMax ?? Math.max(1, ...points.map((p) => p.y));
    const X = (v) => L + (x1 === x0 ? 0.5 : (v - x0) / (x1 - x0)) * (w - L - R), Y = (v) => T + (1 - v / top) * (height - T - B);
    const ticks = top <= 1 ? [0, 0.5, 1].map((t) => t * top) : uniq([0, Math.round(top / 2), top]);
    let d = "";
    points.forEach((p, i) => { d += i === 0 ? `M${X(p.x)} ${Y(p.y)}` : step ? `H${X(p.x)}V${Y(p.y)}` : `L${X(p.x)} ${Y(p.y)}`; });
    const cross = s("line", { y1: T, y2: height - B, stroke: "var(--axis)", visibility: "hidden" }), dot = s("circle", { r: 5, fill: hue, stroke: "var(--face)", "stroke-width": 2 });
    const place = (p) => { cross.setAttribute("x1", X(p.x)); cross.setAttribute("x2", X(p.x)); dot.setAttribute("cx", X(p.x)); dot.setAttribute("cy", Y(p.y)); };
    place(points.at(-1));
    const hit = s("rect", { x: L, y: T, width: Math.max(1, w - L - R), height: height - T - B, fill: "transparent", on: {
      pointermove: (e) => { const at = e.clientX - hit.getBoundingClientRect().left + L; const p = points.reduce((a, b) => Math.abs(X(b.x) - at) < Math.abs(X(a.x) - at) ? b : a); place(p); cross.setAttribute("visibility", "visible"); dot.dataset.tip = p.tip; showTip(dot); },
      pointerleave: () => { place(points.at(-1)); cross.setAttribute("visibility", "hidden"); hideTip(); } } });
    return [ticks.map((t) => [s("line", { x1: L, x2: w - R, y1: Y(t), y2: Y(t), stroke: "var(--line)" }), s("text", { x: L - 7, y: Y(t) + 4, "text-anchor": "end" }, yFmt(t))]),
      marks.map((m) => [s("line", { x1: X(m.x), x2: X(m.x), y1: T, y2: height - B, stroke: "var(--dim)", "stroke-width": 1.5, "stroke-dasharray": "6 4" }), s("text", { class: "ink", x: X(m.x) + (X(m.x) > w * 0.6 ? -6 : 6), y: height - B - 7, "text-anchor": X(m.x) > w * 0.6 ? "end" : "start" }, m.label)]),
      s("path", { d, fill: "none", stroke: hue, "stroke-width": 2, "stroke-linejoin": "round" }), cross, dot,
      s("text", { x: L, y: height - 14 }, fmt(x0)), s("text", { x: w - R, y: height - 14, "text-anchor": "end" }, fmt(x1)), s("text", { x: (L + w - R) / 2, y: height - 14, "text-anchor": "middle" }, xLabel), hit];
  });
}

/* The steps of a trace against time, nested as they ran. Fill says what kind of step it is;
   orange is kept for failures, as everywhere else. */
const took = (ms) => ms == null ? "not finished" : ms < 1 ? "under 1 ms" : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`;
const KIND = { agent: "agent", model: "model call", tool: "tool call", retrieval: "retrieval", embedding: "embedding", check: "check", other: "other" };
function waterfall(t, { current, open }) {
  const end = Math.max(1, t.ms || 0), at = (x) => `${Math.min(100, x / end * 100)}%`, shown = t.steps.slice(0, 200);
  return h("div", { class: "water" }, h("div", { class: "axis num" }, h("span"), h("span", { class: "ticks" }, [0, 0.5, 1].map((p) => h("span", null, p ? took(end * p) : "0")))),
    shown.map((x, i) => h("button", { id: `st-${i}`, class: x.error ? "err" : null, "aria-current": String(x === current), on: { click: () => open(x) } },
      h("span", { class: "nm", css: { "--d": Math.min(x.depth, 8) } }, x.name), h("span", { class: "lane", tip: `${x.name}\n${KIND[x.kind]}, starts at ${x.at ? took(x.at) : "0"}, takes ${took(x.ms)}${x.error ? "\nFailed: " + x.error : ""}` }, h("i", { class: x.kind, css: { "inset-inline-start": at(x.at), width: at(x.ms || 0) } })), h("span", { class: "num ms" }, x.error ? "failed" : took(x.ms)))),
    t.steps.length > shown.length && h("p", { class: "dim small" }, `The first ${shown.length} of ${t.steps.length} steps.`));
}
const waterKey = (t) => h("div", { class: "row small waterkey" }, uniq(t.steps.map((x) => x.kind)).map((k) => h("span", { class: "row tight" }, h("i", { class: k }), KIND[k])));
const noText = (t) => t.format === "LangSmith" ? "No text was recorded here. LangSmith leaves it out when inputs and outputs are hidden, or when the export didn't ask for them."
  : "No text was recorded here. OpenTelemetry libraries leave prompts and replies out unless you turn content capture on, because they can be private. You can see what ran and how long it took, but there is nothing to label.";
