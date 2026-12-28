# CLAUDE.md

Workspace for *Evals for AI Engineers* exercises. Python 3.12, managed with `uv`.

- Shared code lives in `src/evals_book/`; import it as `evals_book` (installed editable by `uv sync`).
- Chapter work goes in `chapters/chNN/`; standalone experiments in `experiments/<name>/`, copied from `experiments/_template/`.
- LLM calls go through `evals_book.llm` (`complete` for generation, `judge` for structured LLM-as-judge verdicts). Default model is `claude-opus-5-5`, overridable via `EVALS_MODEL` / `EVALS_JUDGE_MODEL`. Bare Claude IDs route to the Anthropic SDK; `provider/model` strings route to LiteLLM.
- Experiment outputs go to `runs/` via `evals_book.tracking`; never commit `runs/` or `data/raw/`.
- To study a trace set as an agent, start with `uv run python -m evals_book.findings guide FILE`. Add findings with that tool; never write labels.
- Research findings go in `research/<topic>/`; follow `research/CLAUDE.md` and update the one-page `research/README.md` in the same change.
- Run `uv run pytest` and `uv run ruff check .` before committing.
