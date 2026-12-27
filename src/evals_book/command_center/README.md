# Command center

A local dashboard for working through the book. It reads the repo and never writes to it.

```bash
uv run python -m evals_book.command_center          # opens http://127.0.0.1:8321
uv run python -m evals_book.command_center --demo   # adds a made-up, labeled example
```

The page refreshes itself within a couple of seconds when a file changes, so you can keep it open
next to `annotate.py`.

| Page | What it reads |
|---|---|
| Overview | Everything below, for the chapter you're in |
| Book | Section ticks, notes and exercise log in `chapters/chNN/notes.md` |
| Traces | Every JSONL file of traces under `data/`, and `<name>.annotations.jsonl` beside it |
| Insights | Pass rate, failure modes, coverage and failures by dimension, for the picked trace set |
| Judges | Runs whose judge verdicts can be compared with human labels, and a judge lab |
| Concepts | `concepts.json` here, linked to the book's section titles |
| Research | `research/README.md`, then each topic's `README.md` and `report.md` |
| Runs | Folders in `runs/` made with `evals_book.tracking` |

## What makes data show up

- **Traces:** one JSON object per line with `input`, `output` or `messages`. `id` and `tuple` are
  optional but make the page more useful.
- **Judge runs:** rows in `results.jsonl` with `passed` (the judge's verdict). For the human label,
  either put `human_passed` on the row, or put `"traces": "data/raw/<file>.jsonl"` in the run's
  config and use the same trace `id`s you annotated. Rows with no human label are used to estimate
  the corrected success rate.

## Adding a page

Add a file to `static/views/`. Files load in name order, which is also the order of the tabs:

```js
"use strict";
CC.view({ id: "retrieval", name: "Retrieval", render() {
  const rows = rowsOf(CC.dataset());          // traces joined with your annotations
  return h("div", { class: "plate" }, panel({ title: "My chart", w: 6 },
    bars([{ label: "k = 5", value: 0.8, note: pct(0.8) }], { max: 1 })));
} });
```

`core.js` has the helpers (`h`, `panel`, `grid`, `Stats`, filters) and `charts.js` the charts
(`bars`, `heat`, `curve`, `strip`, `interval`). Always build elements with `h()`, which treats
trace text as text, never as HTML. Pages for chapters 6 to 12 are left for you to add.

## Sharing a copy

`--export FILE` writes one HTML file that works without the server. It leaves out `data/raw/` and
`runs/` unless you add `--include-private`; write private copies somewhere git ignores.

Geist and Geist Mono are bundled under the SIL Open Font License (`static/fonts/LICENSE`).
