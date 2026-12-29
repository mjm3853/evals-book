# Command center

A local dashboard for working through the book. It reads the repo, and writes only what you
decide on the page: your labels, and whether you keep or dismiss an agent's finding.

```bash
uv run python -m evals_book.command_center          # opens http://127.0.0.1:8321
uv run python -m evals_book.command_center --demo   # adds a made-up, labeled example
```

The page refreshes itself within a couple of seconds when a file changes, so labels made with
`annotate.py` show up too. Both write the same file, one label at a time.

| Page | What it reads |
|---|---|
| Overview | Where the picked traces are in the eval loop, what needs you, and ways in |
| Book | Section ticks, notes and exercise log in `chapters/chNN/notes.md` |
| Review | One trace at a time: pass or fail, an optional note, and tools to switch on later |
| Failures | A column for each failure name and one for failures without a name, with the full trace beside them; drag to move, rename, merge |
| Traces | Every file of traces under `data/`, and `<name>.annotations.jsonl` beside it |
| Anatomy | Any trace recorded as steps: what ran when, what each step held, and what OpenTelemetry, OpenInference and LangSmith call it |
| Space | The picked trace set in 3D: every combination as a tower, paths to each outcome, set against set, look-alikes, and repeated attempts |
| Insights | Findings from agents, pass rate, failure modes, coverage and failures by dimension, for the picked trace set |
| Judges | Runs whose judge verdicts can be compared with human labels, and a judge lab |
| Concepts | `concepts.json` here, linked to the book's section titles |
| Research | `research/README.md`, then each topic's `README.md` and `report.md` |
| Runs | Folders in `runs/` made with `evals_book.tracking` |

## What makes data show up

- **Traces:** one JSON object per line with `input`, `output` or `messages`. `id` and `tuple` are
  optional but make the page more useful.
- **Standard traces:** OpenTelemetry, OpenInference and LangSmith exports work as they are. Put the
  file in `data/raw/`; `data/standard/README.md` says how to make one. Each trace gets `path`, `steps`
  and `model` as dimensions, read off its steps, so filters, Insights and Space work on it too.
- **Judge runs:** rows in `results.jsonl` with `passed` (the judge's verdict). For the human label,
  either put `human_passed` on the row, or put `"traces": "data/raw/<file>.jsonl"` in the run's
  config and use the same trace `id`s you annotated. Rows with no human label are used to estimate
  the corrected success rate.

- **Repeated attempts:** run the app several times on the same traces, judge each output, and log
  rows with `id`, `attempt` (1, 2, 3...) and `passed`, with `"traces"` in the config as above. The
  Repeats view in Space then shows which traces are steady and which are a coin flip.
  Log a second such run with another model or prompt in its config and the two sit side by side.
- **Comparing trace sets:** sets with the same dimensions can be laid over each other in Space. They
  are matched by combination, never by `id`, because ids restart in every generated set.

## Reviewing

Read, press Pass or Fail, move on. A fail waits for a note first, which can stay empty. The rest
is under Tools: highlights, which start on; naming failures, on once a set has names; choosing what
comes next, details, and a second look that tests whether you agree with yourself. That last one never
changes your labels. Keys: P, F, S to skip, U to undo, N for a note, arrows to move.

If `data/raw/` is its own private repo, the command center keeps it saved; see `data/README.md`.

**Pre-review.** An agent can read every trace first and mark passages to check, each with a short
reason (`findings prereview`). Review, Failures and Traces highlight them, and Traces can filter by
them; H hides them. Marks never carry a verdict, an unmarked trace says it isn't a pass, and the
second look hides them. After ten labels, Tools shows how often the marks matched your failures.
They sit in `<name>.prereview.jsonl`.

Labels are saved to `<name>.annotations.jsonl` beside the traces. The server accepts them only from
its own page.

## Agents and findings

You see a few claims; an agent can read everything. "Copy prompt for an agent" on the Insights page
gives Claude Code, or any agent that can run commands in this repo, what it needs. It works through
`evals_book.findings`:

| Command | For |
|---|---|
| `guide FILE` | Instructions for the agent |
| `brief FILE` | The whole set in about a page of JSON, whatever its size |
| `traces FILE --label fail --where intent=refund --limit 20 [--full]` | Reading traces in pages |
| `trace FILE ID` | One whole trace |
| `add FILE < findings.jsonl` | Handing back claims, each with quotes |
| `export FILE [--json] [--include-text]` | The findings you kept, with numbers and caveats |

- Quotes are searched for in the trace. A finding with a quote that isn't there is refused, and one
  whose trace changed later is set aside as "can't be checked".
- Findings are not labels. They never change a rate, and one that carries a verdict is refused.
- They show as soon as an agent adds them, as in commercial tools. Only on a trace you haven't labeled
  do they wait for a click, so that your label is your own.
- They are kept beside the traces in `<name>.findings.jsonl`, and your decisions in
  `<name>.reviews.jsonl`, so both are private when the traces are.
- An export leaves out quotes unless you add `--include-text`. Still read the claims before you
  share it.

## Large and messy files

- A file that can't be read is named on the Overview page; the others still load.
- "Things to check" on the Insights page lists what would make the numbers wrong: labels with no
  clear verdict, labels for missing traces, repeated ids, copies, look-alike failure modes.
- A set over 2,000 traces is drawn in part, and says so. Its pass rate and labeled count use all of
  it. Long texts are shortened until you open the trace.
- A dimension with more than 14 values keeps its most common 13, and counts the rest together.

## Fake labels

The "Fake labels" button in the top bar fills the charts with random labels, a random judge and
random repeats, so you can see how a page works before you have labeled anything. They are made in
memory (`fake.py`), are never written to disk, and hide your real labels while they are on.

## Adding a page

Add a file to `static/views/`. Files load in name order, which is also the order of the tabs. Tabs about your traces come first. `more: true` puts a page in the More menu, and `learn: true` lists it there under Learn:

```js
"use strict";
CC.view({ id: "retrieval", name: "Retrieval", render() {
  const rows = rowsOf(CC.dataset());          // traces joined with your annotations
  return h("div", { class: "plate" }, panel({ title: "My chart", w: 6 },
    bars([{ label: "k = 5", value: 0.8, note: pct(0.8) }], { max: 1 })));
} });
```

`core.js` has the helpers (`h`, `panel`, `grid`, `Stats`, filters) and `charts.js` the charts
(`bars`, `heat`, `curve`, `strip`, `interval`). `scene.js` draws 3D layouts described as plain data;
`views/35-space.js` has four to copy from. Always build elements with `h()`, which treats
trace text as text, never as HTML. Pages for chapters 6 to 12 are left for you to add.

## Sharing a copy

`--export FILE` writes one HTML file that works without the server. It leaves out `data/raw/` and
`runs/` unless you add `--include-private`; write private copies somewhere git ignores.

Geist and Geist Mono are bundled under the SIL Open Font License (`static/fonts/LICENSE`).
