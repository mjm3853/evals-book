"""Minimal experiment run logging: one directory per run with config and results."""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any

from .data import ROOT, write_jsonl


def new_run(name: str, config: dict[str, Any] | None = None) -> Path:
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    run_dir = ROOT / "runs" / f"{stamp}-{name}"
    run_dir.mkdir(parents=True)
    (run_dir / "config.json").write_text(json.dumps(config or {}, indent=2, default=str))
    return run_dir


def save_results(run_dir: Path, rows: list[dict[str, Any]], summary: dict[str, Any]) -> None:
    write_jsonl(rows, run_dir / "results.jsonl")
    (run_dir / "summary.json").write_text(json.dumps(summary, indent=2, default=str))
