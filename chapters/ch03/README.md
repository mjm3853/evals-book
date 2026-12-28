# Chapter 3: Error Analysis

Section checklist and notes: [notes.md](notes.md). The scripts follow the chapter's order and
work against a toy app, a support assistant for a fictional bookstore ([app.py](app.py)).

## 1. Create a starting dataset of traces

Define the **dimensions** along which user queries vary in [dimensions.json](dimensions.json),
sample **tuples** (one value per dimension), have an LLM turn each tuple into a realistic
**query**, then run the app on each query to get traces:

```bash
uv run python chapters/ch03/generate_traces.py -n 30 --out data/raw/ch03_traces.jsonl
```

Tuples are balanced across the first dimension (intent), and queries are written in batches
so they don't all sound alike; the script prints the share of queries that open with the same
three words as another. Still read them before going further and drop any that don't sound like
a real user. Each trace keeps its tuple, so you can later see which dimension values fail most.
[data/ch03/sample_traces.jsonl](../../data/ch03/sample_traces.jsonl) is a small hand-written
set if you want to practise annotating without generating anything.

## 2. Open coding: read and label traces

Mark each trace pass or fail and write a free-form note on the first thing that went wrong.
Leave failure modes blank until you have a sense of them.

```bash
uv run python chapters/ch03/annotate.py data/raw/ch03_traces.jsonl
```

Or label in the browser, on the command center's Review page
(`uv run python -m evals_book.command_center`). Both save to the same file.

## 3. Axial coding: structure failure modes

Group your notes into a small set of failure modes with clear definitions. `--suggest` asks the
judge model for a first draft to edit:

```bash
uv run python chapters/ch03/analyze.py data/raw/ch03_traces.annotations.jsonl --suggest
```

## 4. Label traces with structured failure modes

Tag every failing trace with its failure modes, either in `annotate.py` (it numbers the modes
you've used) or by editing `failure_modes` in the annotations file. Then count them, see which
dimension values fail most, and export the trace × failure-mode matrix:

```bash
uv run python chapters/ch03/analyze.py data/raw/ch03_traces.annotations.jsonl \
  --traces data/raw/ch03_traces.jsonl --csv runs/ch03_matrix.csv
```

## 5. Iterate and refine

Change the prompt in `app.py` or the dimensions, generate new traces with a new `--seed`, and
repeat until new traces stop revealing new failure modes.

Shared code: [synthetic.py](../../src/evals_book/synthetic.py) (tuples and queries) and
[annotation.py](../../src/evals_book/annotation.py) (annotation storage, counts, matrix).
