# evals-book

Workspace for exercises and experiments while working through *Evals for AI Engineers*.

## Layout

| Path | Purpose |
|---|---|
| `src/evals_book/` | Shared library: `llm` (generation + LLM-as-judge; Claude via the Anthropic SDK, other providers via LiteLLM), `data` (JSONL traces, sampling, splits), `metrics` (judge TPR/TNR, kappa, bias-corrected pass rate with bootstrap CI), `tracking` (per-run config/results) |
| `chapters/chNN/` | Notes and exercises that follow the book |
| `experiments/<name>/` | Self-contained experiments; start from `experiments/_template` |
| `notebooks/` | Scratch Jupyter notebooks |
| `data/` | Curated datasets; `data/raw/` is gitignored |
| `runs/` | Experiment outputs (gitignored) |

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
uv run jupyter lab
cp -r experiments/_template experiments/my-experiment
uv run python experiments/my-experiment/run.py
uv run ruff check .
```
