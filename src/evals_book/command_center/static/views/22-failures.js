/* Failures: every failed trace as a card, in a column for each failure name, with the open trace
   beside them. For checking that a cluster belongs together, then renaming it or moving cards. */
"use strict";
{
  const NONE = ""; // the column for failures without a name
  const S = { picked: new Set(), asking: null, making: null };
  const keyOf = (m, id) => m + "\n" + id, split = (k) => k.split("\n");
  const title = (m) => m === NONE ? "No name yet" : human(m);
  const canEdit = (ds) => CC.live && !ds.demo && !ds.faked && !ds.path.startsWith("dropped/");

  function data() {
    const ds = CC.dataset(), rows = ds ? rowsOf(ds) : [], bad = rows.filter((r) => r.verdict === "fail"), list = ds ? CC.names.all(rows) : [];
    const none = bad.filter((r) => !r.modes.length), cols = [[NONE, none], ...list.map((m) => [m, bad.filter((r) => r.modes.includes(m))])];
    const open = bad.find((r) => r.id === CC.ui.trace) || none[0] || bad[0];
    /* The same trace can sit in several columns; remember which card was clicked. */
    const col = open && (cols.find(([m, rs]) => m === CC.ui.fcol && rs.includes(open)) || cols.find(([, rs]) => rs.includes(open)))?.[0];
    return { ds, rows, bad, list, none, cols, open, col };
  }

  /* ---- changes: each is one step, and Undo takes it back ---- */
  function put(keys, to, also = false) {
    const { ds, bad } = data(), next = new Map();
    for (const [from, id] of keys.map(split)) {
      const r = bad.find((x) => x.id === id);
      if (!r || from === to) continue;
      let modes = next.get(id) || r.modes;
      if (!also) modes = modes.filter((m) => m !== from);
      next.set(id, to === NONE || modes.includes(to) ? modes : [...modes, to]);
    }
    if (!next.size) return;
    if (to !== NONE) CC.names.remember(ds.path, to);
    CC.names.change(ds, [...next], to === NONE ? `Took a name off ${plural(next.size, "trace")}` : `${also ? "Added" : "Moved"} ${plural(next.size, "trace")} to ${title(to)}`);
    S.picked.clear();
  }
  function renameTo(from, text) {
    const { ds, list, rows } = data(), to = CC.names.clean(text);
    S.asking = null;
    if (!to || to === from) return CC.render();
    if (list.includes(to) && !S.sure) { S.asking = { m: from, merge: to }; return CC.render(); }
    S.sure = false;
    const next = uniq(list.map((m) => m === from ? to : m));
    CC.names.change(ds, rows.filter((r) => r.modes.includes(from)).map((r) => [r.id, r.modes.map((m) => m === from ? to : m)]), list.includes(to) ? `Merged ${title(from)} into ${title(to)}` : `Renamed ${title(from)} to ${title(to)}`, { list: next });
    CC.set({ fcol: to });
  }
  function make(text) {
    const { ds } = data(), m = CC.names.clean(text), keys = S.making?.keys || [];
    S.making = null;
    if (m) { CC.names.remember(ds.path, m); put(keys, m, S.making?.also); }
    CC.render();
  }
  /* Name the open trace. One without a name moves on to the next that needs one. */
  function nameOpen(m) {
    const { ds, open, none } = data();
    if (!open || !canEdit(ds)) return;
    const on = open.modes.includes(m), at = none.indexOf(open);
    if (!on) CC.names.remember(ds.path, m);
    CC.names.change(ds, [[open.id, on ? open.modes.filter((x) => x !== m) : [...open.modes, m]]], `${on ? `Took ${title(m)} off` : `Added ${title(m)} to`} ${open.id}`);
    const next = at >= 0 && (none[at + 1] || none.find((r) => r !== open));
    next ? show(NONE, next.id) : CC.set({ trace: open.id, fcol: at >= 0 || on ? null : CC.ui.fcol });
  }
  function show(m, id) {
    CC.set({ trace: id, fcol: m });
    document.querySelector(".board .shown")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    const read = document.querySelector(".reader"); if (read) read.scrollTop = 0;
  }
  function step(dx, dy) {
    const { cols, open, col } = data(), full = cols.filter(([, rs]) => rs.length);
    if (!open) return;
    const c = full.findIndex(([m]) => m === col), at = full[c][1].indexOf(open);
    if (dy) { const to = full[c][1][at + dy]; if (to) show(col, to.id); }
    else { const to = full[c + dx]; if (to) show(to[0], to[1][Math.min(at, to[1].length - 1)].id); }
  }

  /* ---- drawing ---- */
  const over = (el, on) => el.classList.toggle("over", on);
  /* The browser drops the drag if its card is redrawn, so redraws wait until it ends. */
  const target = (m) => ({ dragover: (e) => { if (!S.drag) return; e.preventDefault(); CC.hold = Date.now() + 3000; e.dataTransfer.dropEffect = e.altKey ? "copy" : "move"; over(e.currentTarget, true); }, dragleave: (e) => over(e.currentTarget, false),
    drop: (e) => { e.preventDefault(); const keys = S.drag || []; S.drag = null; CC.hold = 0; if (m === null) { S.making = { keys, also: e.altKey }; CC.render(); document.getElementById("fl-new")?.focus(); } else { put(keys, m, e.altKey); CC.render(); } } });

  function card(ds, m, r, open, col, edit) {
    const key = keyOf(m, r.id), others = r.modes.filter((x) => x !== m), on = S.picked.has(key);
    return h("article", { class: "fcard" + (r === open && m === col ? " shown" : "") + (on ? " picked" : ""), draggable: edit ? "true" : null, on: {
      click: (e) => { if (e.target.closest("input")) return; e.metaKey || e.ctrlKey ? pick(key) : show(m, r.id); },
      dragstart: (e) => { S.drag = on ? [...S.picked] : [key]; CC.hold = Date.now() + 3000; e.dataTransfer.setData("text/plain", r.id); e.dataTransfer.effectAllowed = "copyMove"; },
      dragend: () => { S.drag = null; CC.hold = 0; CC.render(); } } },
      h("div", { css: { display: "flex", gap: "6px", "align-items": "start", "justify-content": "space-between" } }, h("p", { class: "fnote" }, r.a.note || h("span", { class: "dim" }, "No note")), edit && h("input", { type: "checkbox", "aria-label": `Select ${r.id}`, checked: on, on: { change: () => pick(key) } })),
      h("p", { class: "dim small clip2" }, h("button", { id: "c-" + key.replace("\n", "-"), on: { click: (e) => { e.stopPropagation(); show(m, r.id); } } }, r.id), " " + r.input),
      others.length > 0 && h("p", { class: "small dim" }, "Also " + others.map(human).join(", ")));
  }
  const pick = (key) => { S.picked.has(key) ? S.picked.delete(key) : S.picked.add(key); CC.render(); };

  function column(ds, [m, rs], i, open, col, edit) {
    const ask = S.asking?.m === m ? S.asking : null, more = CC.ui.fmore?.[m], cards = more ? rs : rs.slice(0, 30), keys = rs.map((r) => keyOf(m, r.id)), all = keys.length > 0 && keys.every((k) => S.picked.has(k));
    return h("section", { class: "fcol" + (m === NONE ? " none" : ""), "aria-label": title(m), on: edit ? target(m) : {} },
      h("header", { class: "stack tight" }, h("div", { class: "row spread" },
        m === NONE || !edit ? h("h2", null, title(m)) : h("input", { class: "fname", type: "text", id: "fn-" + m, value: title(m), "aria-label": `Rename ${title(m)}`, autocomplete: "off", on: {
          keydown: (e) => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } if (e.key === "Escape") { e.target.value = title(m); e.target.blur(); } }, blur: (e) => { if (e.target.isConnected && CC.names.clean(e.target.value) !== m) setTimeout(renameTo, 0, m, e.target.value); } } }),
        h("span", { class: "row tight" }, h("span", { class: "num" }, rs.length), edit && m !== NONE && h("button", { class: "x", "aria-label": `Delete the name ${title(m)}`, on: { click: () => { rs.length ? (S.asking = { m }, CC.render()) : CC.names.remove(m); } } }, "×"))),
        h("div", { class: "row spread small dim" }, h("span", null, i > 0 && i < 10 && [h("kbd", null, i), " adds this name"], m === NONE && (rs.length ? "Drag to a column, or press its number" : "Every failure has a name")), edit && rs.length > 1 && link(all ? "Clear" : "Select all", () => { for (const k of keys) all ? S.picked.delete(k) : S.picked.add(k); CC.render(); })),
        ask && h("div", { class: "note stack tight small", role: "alertdialog" }, ask.merge ? h("p", null, `${title(ask.merge)} already exists. Merge ${plural(rs.length, "trace")} into it?`) : h("p", null, `${plural(rs.length, "trace")} ${rs.length === 1 ? "has" : "have"} this name. Delete it from ${rs.length === 1 ? "that trace" : "all of them"}? The traces stay failed and keep their notes.`),
          h("div", { class: "row" }, h("button", { class: "btn", id: "fl-yes", on: { click: () => { if (ask.merge) { S.sure = true; renameTo(m, ask.merge); } else { S.asking = null; CC.names.remove(m); } } } }, ask.merge ? "Merge" : "Delete"), h("button", { class: "btn", id: "fl-no", on: { click: () => { S.asking = null; CC.render(); } } }, "Cancel")))),
      h("div", { class: "fcards", "data-keep": "col-" + m }, cards.map((r) => card(ds, m, r, open, col, edit)), rs.length > cards.length && link(`Show all ${rs.length}`, () => CC.set({ fmore: { ...CC.ui.fmore, [m]: true } })), !rs.length && m !== NONE && null));
  }
  const newCol = () => h("section", { class: "fcol new", "aria-label": "New name", on: target(null) }, h("input", { type: "text", id: "fl-new", value: S.making?.text || "", placeholder: S.making?.keys?.length ? `Name for ${plural(S.making.keys.length, "trace")}` : "New name", "aria-label": "New failure name", autocomplete: "off", on: {
    input: (e) => { S.making = { ...S.making, text: e.target.value }; }, keydown: (e) => { if (e.key === "Enter") { e.preventDefault(); make(e.target.value); } if (e.key === "Escape") { S.making = null; e.target.blur(); CC.render(); } } } }),
    h("p", { class: "dim small" }, S.making?.keys?.length ? "Press Enter to create it and move them in." : "Type and press Enter, or drop cards here."));

  function bar(list) {
    const n = S.picked.size, act = (also) => (e) => { const v = e.target.value; if (v === "+") { S.making = { keys: [...S.picked], also }; CC.render(); document.getElementById("fl-new")?.focus(); } else { put([...S.picked], v.slice(1), also); CC.render(); } };
    const menu = (id, label, also) => h("select", { id, "aria-label": label, on: { change: act(also) } }, h("option", { value: "", selected: true, disabled: true }, label), list.map((m) => h("option", { value: "=" + m }, human(m))), h("option", { value: "+" }, "New name…"), !also && h("option", { value: "=" }, "No name"));
    return h("div", { class: "row fbar" }, h("strong", null, `${plural(n, "card")} selected`), menu("fl-move", "Move to", false), menu("fl-also", "Also add", true), link("Clear", () => { S.picked.clear(); CC.render(); }));
  }

  function reader(ds, r, list, edit) {
    return h("aside", { class: "reader stack", "data-keep": "reader", "aria-label": "Open trace" },
      h("div", { class: "row spread" }, h("h2", null, r.id), h("button", { class: "btn", on: { click: () => CC.go("review", { trace: r.id, finished: false }) } }, "Edit in Review")),
      h("div", { class: "row tight" }, list.map((m, i) => h("button", { class: "tag", "aria-pressed": String(r.modes.includes(m)), disabled: !edit, on: { click: () => nameOpen(m) } }, i < 9 && h("span", { class: "dim small" }, i + 1), human(m))),
        edit && h("input", { type: "text", id: "fl-add", placeholder: "New name", "aria-label": "New name for this trace", autocomplete: "off", on: { keydown: (e) => { if (e.key === "Enter") { e.preventDefault(); const m = CC.names.clean(e.target.value); e.target.value = ""; if (m && !r.modes.includes(m)) { e.target.blur(); nameOpen(m); } } if (e.key === "Escape") e.target.blur(); } } })),
      h("div", { class: "note fail" }, h("p", null, r.a.note || "Failed, no note.")), CC.reading(ds, r));
  }

  CC.view({ id: "failures", name: "Failures",
    key(e) {
      const { list } = data(), k = e.key.toLowerCase();
      const go = { arrowdown: () => step(0, 1), j: () => step(0, 1), arrowup: () => step(0, -1), k: () => step(0, -1), arrowright: () => step(1, 0), arrowleft: () => step(-1, 0), n: () => document.getElementById("fl-add")?.focus(), u: () => CC.names.last()?.names && CC.names.undo(), escape: () => { S.picked.clear(); S.asking = null; CC.render(); } }[k];
      if (go) { e.preventDefault(); go(); } else if (/^[1-9]$/.test(k) && list[k - 1]) { e.preventDefault(); nameOpen(list[k - 1]); }
    },
    render() {
      const { ds, bad, list, none, cols, open, col } = data();
      if (!ds || !bad.length) return h("div", { class: "review" }, h("h1", null, "No failures to sort yet."), h("p", null, "Traces you mark as Fail in Review show up here."), h("div", null, h("button", { class: "btn main", on: { click: () => CC.go("review", { trace: null }) } }, "Go to Review")));
      const edit = canEdit(ds), did = CC.names.last(), known = new Set(cols.flatMap(([m, rs]) => rs.map((r) => keyOf(m, r.id))));
      for (const k of S.picked) if (!known.has(k)) S.picked.delete(k);
      return h("div", { class: "fails" },
        h("div", { class: "row spread ftop" }, h("h1", null, none.length ? `${none.length} of ${plural(bad.length, "failure")} ${none.length === 1 ? "has" : "have"} no name yet.` : `All ${plural(bad.length, "failure")} have a name.`),
          edit ? S.picked.size ? bar(list) : h("p", { class: "small dim", role: "status" }, CC.names.trouble() || (did?.names && did.path === ds.path ? [did.text + ". ", link("Undo", CC.names.undo)] : "Drag a card to move it. Hold Option or Alt to keep it in both. Click a name to change it.")) : h("p", { class: "small dim" }, "This set can be read here, but not changed.")),
        h("div", { class: "fgrid" }, h("div", { class: "board", "data-keep": "board" }, h("div", { class: "cols" }, cols.map((c, i) => [column(ds, c, i, open, col, edit), !i && edit && newCol()]))), reader(ds, open, list, edit)));
    } });
}
