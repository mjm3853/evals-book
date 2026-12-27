# evals-book

Workspace for exercises and experiments while working through
[*Evals for AI Engineers*](http://ai-evals.com/) by Shreya Shankar and Hamel Husain (O'Reilly):
a practical guide to error analysis, building automated evaluators, and monitoring AI in
production. The [O'Reilly listing](https://www.oreilly.com/library/view/evals-for-ai/9798341660717/)
has a chapter preview.

## How the repo follows the book

The book is organized around an **Analyze → Measure → Improve** lifecycle in four parts:
I. Foundations (ch 1–2), II. The Analyze Phase (ch 3–4), III. The Measure Phase (ch 5–8) and
IV. Production and Improvement (ch 9–12). Each chapter has a folder under `chapters/`, and the
shared package grows as the chapters need it.

## Layout

| Path | Purpose |
|---|---|
| `src/evals_book/` | Shared library: `llm` (generation + LLM-as-judge; Claude via the Anthropic SDK, other providers via LiteLLM), `data` (JSONL traces, sampling, splits), `synthetic` (dimensions → tuples → queries), `annotation` (open/axial coding storage and failure-mode counts), `metrics` (judge TPR/TNR, kappa, bias-corrected pass rate with bootstrap CI), `tracking` (per-run config/results), [`command_center`](src/evals_book/command_center/README.md) (local dashboard) |
| `chapters/chNN/` | Notes, section checklists and exercises for each of the 12 chapters; see [chapters/README.md](chapters/README.md) for the map from book to code |
| `experiments/<name>/` | Self-contained experiments; start from `experiments/_template` |
| `notebooks/` | Scratch Jupyter notebooks |
| `data/` | Curated datasets; `data/raw/` is gitignored |
| `runs/` | Experiment outputs (gitignored) |
| `research/` | Background research beyond the book: [one page to read](research/README.md), with a summary and full report per topic |

## Setup

```bash
uv sync
ant auth login   # or: cp .env.example .env and set ANTHROPIC_API_KEY
uv run pytest
```

## Models

Pass `model=` to `llm.complete` / `llm.judge`, or set `EVALS_MODEL` / `EVALS_JUDGE_MODEL`.
A bare Claude ID such as `claude-opus-5-5` goes through the Anthropic SDK. Any `provider/model`
string such as `openai/gpt-5`, `gemini/gemini-2.5-pro` or `ollama/llama3` goes through
[LiteLLM](https://docs.litellm.ai/docs/providers); put that provider's key in `.env`.

## Common commands

```bash
uv run python -m evals_book.command_center   # dashboard for progress, traces and concepts
uv run jupyter lab
cp -r experiments/_template experiments/my-experiment
uv run python experiments/my-experiment/run.py
uv run ruff check .
```
