"""Copy recent traces out of LangSmith into a file the command center can read.

    export LANGSMITH_API_KEY=...
    uv run --with langsmith python -m evals_book.langsmith_export "my project" -n 50

Reads from LangSmith and changes nothing there. Every run in each trace is saved, one per line, in
data/raw/, which git ignores. Real traces can hold private text, so keep the file there.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import re
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from evals_book.data import ROOT

# The API returns only ids unless it is told which fields to send.
FIELDS = [
    "ID",
    "NAME",
    "RUN_TYPE",
    "STATUS",
    "START_TIME",
    "END_TIME",
    "ERROR",
    "METADATA",
    "INPUTS",
    "OUTPUTS",
    "PARENT_RUN_IDS",
    "TRACE_ID",
    "THREAD_ID",
    "DOTTED_ORDER",
    "PROMPT_TOKENS",
    "COMPLETION_TOKENS",
    "TAGS",
    "FEEDBACK_STATS",
]


async def export(client: Any, project: str, out: Path, n: int, days: float) -> tuple[int, int]:
    """Write up to ``n`` traces from the last ``days`` days; returns (traces, runs)."""
    project_id = str(client.read_project(project_name=project).id)
    since = datetime.now(UTC) - timedelta(days=days)
    traces = runs = 0
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("x", encoding="utf-8") as f:  # "x" refuses to replace a file
        async for trace in client.traces.query(
            project_id=project_id, min_start_time=since, page_size=min(n, 100), selects=["TRACE_ID"]
        ):
            async for run in client.traces.list_runs(
                trace.root_run.trace_id, project_id=project_id, selects=FIELDS
            ):
                row = run.model_dump(mode="json", exclude_none=True)
                f.write(json.dumps(row, ensure_ascii=False) + "\n")
                runs += 1
            traces += 1
            if traces >= n:
                break
    return traces, runs


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("project", help="the LangSmith project's name")
    parser.add_argument("-n", type=int, default=50, help="at most this many traces")
    parser.add_argument("--days", type=float, default=7, help="how far back to look")
    parser.add_argument("--out", type=Path, help="default: data/raw/langsmith_<project>_<time>")
    args = parser.parse_args()
    from langsmith import Client

    name = re.sub(r"\W+", "-", args.project).strip("-").lower()
    out = args.out or ROOT / f"data/raw/langsmith_{name}_{datetime.now():%Y%m%d-%H%M%S}.jsonl"
    traces, runs = asyncio.run(export(Client(), args.project, out, args.n, args.days))
    print(f"Wrote {traces} traces ({runs} runs) to {out}")


if __name__ == "__main__":
    main()
