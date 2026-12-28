/* Review: read one trace, say pass or fail, move on. That is the whole page at first. Everything else
   is a tool that stays off until you switch it on. Labels go to the same file annotate.py writes. */
"use strict";
{
  const TOOLS = [
    ["flags", "Highlight passages to check", "Marks what an AI pre-review found worth a look. It never suggests pass or fail."],
    ["modes", "Name failures", "Tag what went wrong, so failures can be counted. Best once you have a few notes."],
    ["quote", "Quote text", "Select words in the trace and press Q to put them in your note."],
    ["order", "Choose what comes next", "Mix in different kinds of traces, or look for more like the ones that failed."],
    ["details", "Show details", "The trace's id, dimensions and other recorded fields."],
    ["again", "Second look", "Label ten of your traces again without seeing your first answer, to test how steady you are."],
  ];
  const ORDERS = [["file", "In order"], ["mixed", "Mixed"], ["alike", "Like my failures"], ["flagged", "Most flagged"]];
  const ORDER_NOTE = { mixed: "Picks from the kinds of traces you've labeled least.", alike: "Finds more of what already failed, so your pass rate will look worse than it is.", flagged: "Starts with the traces the pre-review marked most, so early failures will look more common than they are." };
  CC.tool = (id, on) => { CC.ui.tools = { ...CC.ui.tools, [id]: on }; CC.save(); };
  /* Highlights are the one tool that starts on. */
  const has = (id) => CC.ui.tools?.[id] ?? id === "flags";
  const flagsOf = (ds, r) => ds.prereview?.traces?.[r.id];

  /* ---- saving: shown at once, sent in order, put back if it fails ---- */
  const sent = new Map();
  let queue = Promise.resolve(), trouble = null, history_ = [], last = null;
  function place(path, id, label) {
    const ds = CC.state.datasets.find((d) => d.path === path);
    if (!ds) return;
    const old = ds.annotations.find((a) => a.id === id), at = ds.annotations.findIndex((a) => a.id === id), row = label && { id, ...label };
    if (at < 0) { if (row) ds.annotations.push(row); } else row ? ds.annotations.splice(at, 1, row) : ds.annotations.splice(at, 1);
    for (const [a, by] of [[old, -1], [row, 1]]) if (a && ds.counts) ds.counts[a.passed ? "pass" : "fail"] += by;
    CC.forget(ds);
  }
  /* The page reloads its data every few seconds; keep labels that a reload may have just missed. */
  CC.relabel = () => { for (const [key, x] of sent) x.done && Date.now() - x.done > 6000 ? sent.delete(key) : place(x.path, x.id, x.label); };
  function save(ds, id, label) {
    const key = ds.path + "\n" + id, before = ds.annotations.find((a) => a.id === id) || null, x = { path: ds.path, id, label, done: 0 };
    const was = before && { passed: before.passed, note: before.note, failure_modes: before.failure_modes };
    sent.set(key, x); place(ds.path, id, label);
    queue = queue.then(async () => {
      try {
        const r = await fetch("/api/label", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ set: x.path, id, label }) });
        if (!r.ok) throw new Error(await r.text());
        x.done = Date.now(); trouble = null;
      } catch (e) {
        if (sent.get(key) === x) { sent.delete(key); place(x.path, id, was); }
        trouble = `Your label for ${id.slice(0, 40)} was not saved: ${e instanceof TypeError ? "the command center isn't running" : e.message}`; CC.render();
      }
    });
    return was;
  }

  /* ---- which trace comes next ---- */
  const words = new WeakMap();
  const wordsOf = (r) => { if (!words.has(r)) words.set(r, new Set((r.input + " " + r.output).toLowerCase().match(/[\p{L}\p{N}']{4,}/gu) || [])); return words.get(r); };
  const skipped = (ds) => CC.ui.skips?.[ds.path] || [];
  function upcoming(ds, rows, from) {
    /* Sent here to name failures: go through those first. */
    if (CC.ui.naming) { const at = rows.findIndex((r) => r.id === from), more = rows.find((r, i) => i > at && r.verdict === "fail" && !r.modes.length); if (more) return more; CC.ui.naming = false; }
    const skip = new Set(skipped(ds)), todo = rows.filter((r) => r.verdict === "todo" && r.id !== from), fresh = todo.filter((r) => !skip.has(r.id)), pool = fresh.length ? fresh : todo, order = has("order") ? CC.ui.order || "file" : "file";
    if (!pool.length) return null;
    if (order === "mixed") {
      const seen = new Map(), key = ([d, v]) => d + "\n" + v;
      for (const r of rows) if (r.a) for (const x of Object.entries(r.tuple)) seen.set(key(x), (seen.get(key(x)) || 0) + 1);
      const cost = (r) => Object.entries(r.tuple).reduce((n, x) => n + (seen.get(key(x)) || 0), 0);
      return pool.map((r) => [cost(r), r]).reduce((a, b) => b[0] < a[0] ? b : a)[1];
    }
    if (order === "flagged") return pool.map((r) => [flagsOf(ds, r)?.flags.length || 0, r]).reduce((a, b) => b[0] > a[0] ? b : a)[1];
    if (order === "alike") {
      const bad = rows.filter((r) => r.verdict === "fail").slice(-40).map(wordsOf);
      if (bad.length) { const like = (r) => { const w = wordsOf(r); let best = 0; for (const b of bad) { let n = 0; for (const x of w) if (b.has(x)) n++; best = Math.max(best, n / (w.size + b.size - n || 1)); } return best; }; return pool.map((r) => [like(r), r]).reduce((a, b) => b[0] > a[0] ? b : a)[1]; }
    }
    const at = rows.findIndex((r) => r.id === from);
    return pool.find((r) => rows.indexOf(r) > at) || pool[0];
  }

  /* The trace on screen, its row, and the words typed so far. */
  function now() {
    const ds = CC.dataset(), rows = rowsOf(ds), again = has("again") && CC.ui.again?.path === ds?.path ? CC.ui.again : null;
    const id = again ? again.ids[again.said.length] : CC.ui.trace;
    const r = rows.find((x) => x.id === id) || (again || !ds ? null : upcoming(ds, rows, null));
    if (r && !again) CC.ui.trace = r.id;
    return { ds, rows, again, r };
  }
  const draftOf = (ds, r) => { const d = CC.ui.draft; return d?.id === r.id && d.path === ds.path ? d : { path: ds.path, id: r.id, note: r.a?.note || "", modes: [...r.modes] }; };
  const write = (ds, r, patch) => { CC.ui.draft = { ...draftOf(ds, r), ...patch }; CC.save(); };
  const label = (d, passed) => ({ passed, note: d.note.trim(), failure_modes: passed ? [] : d.modes });
  const top = () => window.scrollTo(0, 0);
  /* Leave the note box, or the next key press would be typed into it. */
  function goTo(id) { document.activeElement?.blur(); CC.ui.draft = null; CC.set({ trace: id, adding: false, finished: !id }); top(); }

  function advance() { const { ds, rows, r } = now(); goTo(upcoming(ds, rowsOf(ds), r?.id)?.id ?? null); }
  function judge(passed) {
    const { ds, again, r } = now();
    if (!r || ds.faked || !CC.live) return;
    if (again) { CC.ui.again = { ...again, said: [...again.said, passed] }; CC.save(); CC.render(); top(); return; }
    const d = draftOf(ds, r), first = r.verdict !== "fail";
    if (passed && d.modes.length) d.modes = [];
    history_.push({ path: ds.path, id: r.id, was: save(ds, r.id, label(d, passed)) }); last = { path: ds.path, id: r.id, passed };
    /* A pass moves on. A fail stays for a moment, because that is when you know why. */
    if (passed || (d.note.trim() && !has("modes"))) return advance();
    CC.ui.draft = { ...d, path: ds.path, id: r.id }; CC.set({ finished: false });
    if (first || !d.note) document.getElementById("rv-note")?.focus();
  }
  /* Keep what was typed on a trace that already has a label, then move on. */
  function keep(move = true) {
    const { ds, again, r } = now(), d = r && CC.ui.draft?.id === r.id && CC.ui.draft.path === ds.path ? CC.ui.draft : null;
    if (!again && r?.a && d && !ds.faked && (d.note.trim() !== r.a.note || d.modes.join() !== r.modes.join())) history_.push({ path: ds.path, id: r.id, was: save(ds, r.id, label(d, r.a.passed)) });
    if (move) advance();
  }
  function undo() {
    const x = history_.pop();
    if (!x) return;
    const ds = CC.state.datasets.find((d) => d.path === x.path);
    if (!ds) return;
    save(ds, x.id, x.was); last = null; CC.ui.ds = x.path; goTo(x.id);
  }
  function skip() { const { ds, r, again } = now(); if (!r || again) return; keep(false); if (!r.a) CC.ui.skips = { ...CC.ui.skips, [ds.path]: [...skipped(ds).filter((i) => i !== r.id), r.id] }; advance(); }
  function step(by) { const { rows, r, again } = now(); if (!r || again) return; keep(false); const to = rows[rows.indexOf(rows.find((x) => x.id === r.id)) + by] || null; if (to) goTo(to.id); }
  function quote() {
    const { ds, r, again } = now(), text = getSelection().toString().trim().replace(/\s+/g, " ").slice(0, 300);
    if (!r || again || !text) return;
    const d = draftOf(ds, r);
    write(ds, r, { note: `${d.note}${d.note && !/\s$/.test(d.note) ? " " : ""}"${text}" ` }); CC.render();
    const box = document.getElementById("rv-note"); box.focus(); box.setSelectionRange(box.value.length, box.value.length);
  }
  function tag(m) { const { ds, r, again } = now(); if (!r || again) return; const d = draftOf(ds, r); write(ds, r, { modes: d.modes.includes(m) ? d.modes.filter((x) => x !== m) : [...d.modes, m] }); if (r.a?.passed === false) keep(false); CC.render(); }
  function startAgain(ds, rows) {
    const done = Stats.shuffle(rows.filter((r) => r.a), Math.random).slice(0, 10);
    CC.ui.again = { path: ds.path, ids: done.map((r) => r.id), said: [] };
  }
  function toggle(id) {
    const { ds, rows } = now();
    CC.tool(id, !has(id));
    if (id === "again") has(id) ? startAgain(ds, rows) : (CC.ui.again = null);
    CC.set({ finished: false });
  }

  /* What the app had to go on. You often can't judge an answer without it, so it is always here. */
  const GIVEN = ["context", "system", "system_prompt", "documents", "reference", "expected"];
  function given(t) {
    const list = GIVEN.filter((key) => t[key] != null && t[key] !== "" && JSON.stringify(t[key]) !== "{}");
    if (!list.length) return null;
    const parts = list.flatMap((key) => typeof t[key] === "object" && !Array.isArray(t[key]) ? Object.entries(t[key]) : [[key, t[key]]]).map(([a, v]) => [human(a), typeof v === "string" ? v : JSON.stringify(v, null, 2)]);
    const long = parts.reduce((n, [, v]) => n + v.length, 0) > 700;
    return h("details", { class: "did", open: !long }, h("summary", null, "What the app was given"), h("div", { class: "stack tight" }, parts.map(([a, v]) => h("p", { css: { "white-space": "pre-wrap" } }, h("span", { class: "dim" }, a + ": "), v))));
  }

  /* When the traces don't say what the app was told, the pre-review may. */
  const told = (ds) => ds.prereview?.basis ? h("details", { class: "did", open: CC.ui.toldOpen !== false && ds.prereview.basis.length < 700, on: { toggle: (e) => { CC.ui.toldOpen = e.currentTarget.open; CC.save(); } } }, h("summary", null, "What the app was told"), h("p", { class: "small", css: { "white-space": "pre-wrap" } }, ds.prereview.basis)) : null;

  /* One suggestion at a time, when it would help, and never again once answered. */
  function hint(rows, k) {
    const no = CC.ui.hints || {}, notes = rows.filter((r) => r.verdict === "fail" && r.a.note).length;
    const all = [["modes", notes >= 5, `You have ${notes} notes on failures. Start naming them, so you can count them?`], ["order", k.done >= 15 && k.todo > 20, "Want more variety? Choose what comes next."], ["again", k.done >= 20, "Curious how steady your labels are? Take a second look at ten."]];
    const x = all.find(([id, ready]) => ready && !has(id) && !no[id]);
    const close = (id) => { CC.ui.hints = { ...CC.ui.hints, [id]: true }; };
    return x && h("div", { class: "row small hint" }, h("span", null, x[2]), h("button", { class: "btn", id: "hint-on", on: { click: () => { close(x[0]); toggle(x[0]); } } }, "Turn on"), link("Not now", () => { close(x[0]); CC.set({}); }));
  }

  const keyed = (name, key) => [name, h("kbd", { "aria-hidden": "true" }, key)];
  /* The keys that aren't on a button. They change with the tools that are on. */
  const keyList = (r) => h("p", { class: "dim small keys" }, [["N", "write a note"], ["U", "undo"], ["← →", "previous, next"], ...(has("modes") && r.verdict !== "pass" ? [["1 to 9", "failure names"]] : []), ...(has("quote") ? [["Q", "quote selected text"]] : []), ...(flagsOf(CC.dataset(), r) ? [["H", has("flags") ? "hide highlights" : "show highlights"]] : []), ["Esc", "leave the note"]].map(([a, b]) => h("span", null, h("kbd", null, a), " " + b)));

  /* Mark each quote in what is drawn. Only letters and digits are compared, because the page shows
     **bold** and lists where the quote has the characters that make them. */
  const bare = (s) => s.replace(/[^\p{L}\p{N}]/gu, "");
  function highlight(box, flags) {
    const missed = [];
    flags.forEach((f, i) => {
      const spots = [], walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT); let text = "";
      for (let n; (n = walk.nextNode());) if (!n.parentElement.closest(".who,sup")) for (let k = 0; k < n.data.length; k++) { const c = bare(n.data[k]); if (c) { text += c; spots.push([n, k]); } }
      const want = bare(f.quote), at = want ? text.indexOf(want) : -1;
      if (at < 0) { missed.push(i); return; }
      const parts = new Map();
      for (const [n, k] of spots.slice(at, at + want.length)) { const p = parts.get(n); p ? (p[1] = k) : parts.set(n, [k, k]); }
      let last = null;
      for (const [n, [from, to]] of parts) { const range = document.createRange(); range.setStart(n, from); range.setEnd(n, to + 1); const m = h("mark", { class: "look", id: last ? null : `look-${i}`, tip: f.why }); range.surroundContents(m); last = m; }
      last.after(h("sup", { class: "look-n" }, String(i + 1)));
    });
    return missed;
  }
  function lookHere(ds, r, box) {
    const got = flagsOf(ds, r);
    if (!got) return null;
    const missed = highlight(box, got.flags), who = got.by || "An AI pre-review";
    if (!got.flags.length) return h("p", { class: "dim small" }, `${who} marked nothing here. It can miss things, so this isn't a pass.`);
    return h("div", { class: "looks" }, h("p", { class: "dim small" }, `${who} marked ${plural(got.flags.length, "passage")} to check. It can be wrong.`),
      got.flags.map((f, i) => h("button", { on: { click: () => { const m = document.getElementById(`look-${i}`); m?.scrollIntoView({ block: "center", behavior: "smooth" }); m?.animate([{ outline: "2px solid currentColor" }, { outline: "2px solid transparent" }], 1200); } } }, h("span", { class: "look-n" }, String(i + 1)), h("span", null, f.why, missed.includes(i) && h("span", { class: "dim" }, ` “${f.quote.slice(0, 120)}”`)))));
  }
  /* How the marks compare with the reader's own labels, once there are enough of both. */
  function flagScore(ds, rows) {
    const both = rows.filter((r) => r.a && flagsOf(ds, r)), bad = both.filter((r) => r.verdict === "fail"), hit = (rs) => rs.filter((r) => flagsOf(ds, r).flags.length).length;
    if (both.length < 10 || !bad.length) return null;
    const good = both.length - bad.length;
    return h("p", { class: "dim small" }, `So far it marked something in ${hit(bad)} of the ${bad.length} you failed and ${hit(both) - hit(bad)} of the ${good} you passed.`);
  }
  const askFor = (ds) => `Pre-review the traces in ${ds.path} for me: mark passages worth checking, never a verdict. Run this first and follow step 4 of what it says:\n\nuv run python -m evals_book.findings guide ${shq(ds.path)}`;

  function toolbox(ds, rows) {
    return h("div", { class: "tools" }, h("p", { class: "dim small" }, "All optional. Turn on what helps."), TOOLS.map(([id, name, why]) => h("button", { id: "tool-" + id, "aria-pressed": String(has(id)), on: { click: () => toggle(id) } }, h("span", { class: "box" + (has(id) ? " on" : "") }), h("span", null, h("strong", null, name), h("span", { class: "dim small" }, why)))),
      flagScore(ds, rows), !Object.keys(ds.prereview?.traces || {}).length && h("div", { class: "stack tight" }, h("p", { class: "dim small" }, "This set has no pre-review yet. Give this to Claude Code, or another agent in this repo:"), cmd(askFor(ds))));
  }

  function secondLook(ds, rows, again) {
    const pairs = again.ids.slice(0, again.said.length).map((id, i) => ({ r: rows.find((x) => x.id === id), said: again.said[i] })).filter((x) => x.r?.a), off = pairs.filter((x) => x.r.a.passed !== x.said);
    return h("div", { class: "review" }, h("h1", null, pairs.length ? `You agreed with yourself on ${pairs.length - off.length} of ${pairs.length}.` : "Label a few traces first, then take a second look."),
      h("p", null, !pairs.length ? "" : off.length ? "Read these again. If the first answer and the second both make sense, your idea of a good answer needs a clearer rule." : "Your idea of a good answer is holding steady."),
      off.map(({ r, said }) => h("button", { class: "near", on: { click: () => { CC.tool("again", false); CC.ui.again = null; goTo(r.id); } } }, V(r.verdict, `First ${r.verdict}`), h("span", null, h("span", { class: "dim small" }, `then ${said ? "pass" : "fail"}`), h("span", { class: "clip" }, r.input)))),
      h("p", { class: "dim small" }, "Your labels were not changed."), h("div", { class: "row" }, h("button", { class: "btn main", on: { click: () => { CC.tool("again", false); CC.ui.again = null; goTo(upcoming(ds, rows, null)?.id ?? null); } } }, "Back to review")));
  }

  CC.view({ id: "review", name: "Review",
    key(e) {
      const k = e.key.toLowerCase(), go = { p: () => judge(true), f: () => judge(false), s: skip, u: undo, z: undo, n: () => document.getElementById("rv-note")?.focus(), arrowright: () => step(1), arrowleft: () => step(-1), q: () => has("quote") && quote(), h: () => toggle("flags") }[k];
      if (e.repeat) return;
      if (k === "enter") { const x = now(); if (document.activeElement === document.body && !x.again && x.r?.a) { e.preventDefault(); keep(); } return; }
      if (go) { e.preventDefault(); go(); }
      else if (has("modes") && /^[1-9]$/.test(k)) { const m = names(now().rows)[k - 1]; if (m) { e.preventDefault(); tag(m); } }
    },
    render() {
      const { ds, rows, again, r } = now();
      if (!ds) return h("div", { class: "review" }, h("h1", null, "No traces to review yet."), h("p", null, "Put a file of traces in data/raw/, or start with the made-up ones in data/standard/."));
      if (!CC.live) return h("div", { class: "review" }, h("h1", null, "This is a saved copy."), h("p", null, "Labels need the command center running on your computer. You can still read everything on the Traces page."), h("div", null, h("button", { class: "btn", on: { click: () => CC.go("traces") } }, "Read traces")));
      if (ds.path.startsWith("dropped/")) return h("div", { class: "review" }, h("h1", null, "This file is only open in your browser."), h("p", null, "To label it, move the file into data/raw/ and pick it in the top bar."));
      if (ds.demo) { const own = CC.sets().find((d) => !d.demo && !d.path.startsWith("dropped/")); return h("div", { class: "review" }, h("h1", null, "This example is already labeled."), h("p", null, own ? "Open a set of your own to label it." : "Put a file of traces in data/raw/ to label your own."), h("div", { class: "row" }, own && h("button", { class: "btn main", on: { click: () => CC.set({ ds: own.path, trace: null }) } }, `Open ${own.name}`), h("button", { class: "btn", on: { click: () => CC.go("traces") } }, "Read the example"))); }
      if (ds.faked) return h("div", { class: "review" }, h("h1", null, "Fake labels are on."), h("p", null, "Turn them off to add your own."), h("div", null, h("button", { class: "btn main", on: { click: () => CC.setFake(false) } }, "Turn off")));
      if (again && again.said.length >= again.ids.length) return secondLook(ds, rows, again);
      const k = totals(ds, rows);
      if (!again && (!r || (CC.ui.finished && !k.todo))) return h("div", { class: "review" }, h("h1", null, `You've labeled all ${k.done.toLocaleString()}.`), interval(k.ci), keyLine(k),
        h("div", { class: "row" }, h("button", { class: "btn main", on: { click: () => CC.go("insights") } }, "See what fails"), h("button", { class: "btn", on: { click: () => { CC.tool("again", true); startAgain(ds, rows); CC.set({ finished: false }); } } }, "Take a second look"), h("button", { class: "btn", on: { click: () => goTo(rows[0].id) } }, "Go back through them"), history_.length > 0 && link("Undo the last one", undo)));
      if (!r) return h("div", { class: "review" }, h("h1", null, "That trace is gone."), link("Back to review", () => { CC.tool("again", false); goTo(null); }));
      const d = draftOf(ds, r), seen = again ? "todo" : r.verdict, n = rows.findIndex((x) => x.id === r.id) + 1, list = has("modes") && !again ? names(rows) : [], shown = CC.ui.open?.rvmodes ? list : uniq([...list.slice(0, 9), ...d.modes]);
      const said = h("div", { class: "said" }, CC.conversation(r, false), given(CC.full(ds, r.t)) || told(ds)), looks = !again && has("flags") ? lookHere(ds, r, said) : null;
      const extra = has("details") && !again && Object.entries(r.t).filter(([key]) => !["id", "input", "output", "messages", "steps", "tuple", "facets", ...GIVEN, "more", "n_steps", "output_length", "format"].includes(key));
      return h("div", { class: "review" },
        h("div", { class: "row spread small" }, h("span", null, again ? `Second look, ${again.said.length + 1} of ${again.ids.length}` : `${k.done.toLocaleString()} of ${k.n.toLocaleString()} labeled`, !again && r.a && h("span", { class: "dim" }, `. You're on number ${n}`)),
          h("div", { class: "row" }, !again && last?.path === ds.path && last.id !== r.id && h("span", { class: "row tight" }, V(last.passed ? "pass" : "fail", last.passed ? "Saved as pass" : "Saved as fail"), link("Undo", undo)), h("button", { class: "btn", id: "tools", "aria-expanded": String(!!CC.ui.toolbox), on: { click: () => CC.set({ toolbox: !CC.ui.toolbox }) } }, "Tools"))),
        h("div", { class: "track", role: "progressbar", "aria-label": "Labeled", "aria-valuenow": k.done, "aria-valuemax": k.n }, h("i", { css: { width: pct(again ? again.said.length / again.ids.length : k.done / k.n, 1) } })),
        CC.ui.toolbox && toolbox(ds, rows), trouble && h("p", { class: "note", role: "alert" }, trouble),
        !again && has("order") && h("div", { class: "row small" }, h("span", { class: "dim" }, "Next:"), segs("order", ORDERS, CC.ui.order || "file", (v) => CC.set({ order: v })), ORDER_NOTE[CC.ui.order] && h("span", { class: "dim" }, ORDER_NOTE[CC.ui.order])),
        has("details") && !again && h("div", { class: "row tight" }, h("span", { class: "tag" }, h("span", { class: "dim" }, "id"), r.id.slice(0, 60)), Object.entries(r.own).filter(([, v]) => v).map(([a, v]) => h("span", { class: "tag" }, h("span", { class: "dim" }, a), v.slice(0, 80)))),
        looks, said,
        extra && extra.length > 0 && h("details", null, h("summary", { class: "small" }, "Other recorded fields"), h("pre", { class: "io small" }, h("code", null, JSON.stringify(Object.fromEntries(extra), null, 2).slice(0, 20000)))),
        h("div", { class: "verdict" }, !again && hint(rows, k),
          !again && has("modes") && seen !== "pass" && h("div", { class: "row tight" }, shown.map((m) => h("button", { class: "tag", "aria-pressed": String(d.modes.includes(m)), on: { click: () => tag(m) } }, list.indexOf(m) < 9 && h("span", { class: "dim small" }, list.indexOf(m) + 1), human(m))),
            list.length > 9 && link(CC.ui.open?.rvmodes ? "Fewer" : `All ${list.length}`, () => CC.set({ open: { ...CC.ui.open, rvmodes: !CC.ui.open?.rvmodes } })),
            h("input", { type: "text", id: "rv-mode", placeholder: list.length ? "New name" : "Name this failure, then Enter", "aria-label": "New failure name", on: { keydown: (e) => { const v = e.target.value.trim().toLowerCase().replace(/\s+/g, "_"); if (e.key === "Enter" && v) { e.preventDefault(); e.target.value = ""; if (!d.modes.includes(v)) tag(v); } if (e.key === "Escape") e.target.blur(); } } })),
          h("div", { class: "act" },
            again ? h("p", { class: "dim" }, "Your first answer is hidden.") : h("textarea", { id: "rv-note", rows: 1, placeholder: seen === "fail" ? "What went wrong? Your own words, or leave it empty" : "Add a note (optional)", "aria-label": "Note", value: d.note, on: { input: (e) => write(ds, r, { note: e.target.value }), keydown: (e) => { if (e.key === "Escape") e.target.blur(); if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); r.a ? keep() : e.target.blur(); } } } }),
            h("div", { class: "row" }, h("button", { class: "btn say pass", id: "rv-pass", "aria-pressed": String(seen === "pass"), on: { click: () => judge(true) } }, keyed("Pass", "P")), h("button", { class: "btn say fail", id: "rv-fail", "aria-pressed": String(seen === "fail"), on: { click: () => judge(false) } }, keyed("Fail", "F")),
              !again && (r.a ? h("button", { class: "btn say", id: "rv-next", on: { click: () => keep() } }, keyed("Next", "Enter")) : h("button", { class: "btn say", id: "rv-skip", on: { click: skip } }, keyed("Skip", "S"))))),
          !again && keyList(r),
          !k.done && h("p", { class: "dim small" }, "Would you be happy to send this answer to a real person? Go with your first reading. You can change it later.")));
    } });
  /* Names in use, most common first, plus any used since the page opened. */
  const used = {};
  const names = (rows) => { const now = modesOf(rows).map((m) => m.mode), at = CC.dataset().path; return uniq([...now, ...(used[at] = uniq([...(used[at] || []), ...now]))]); };
}
