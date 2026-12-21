"""Helpers for error analysis: open coding of traces and counting failure modes.

Annotations are stored as JSONL, one row per trace:
    {"id": ..., "passed": bool, "note": str, "failure_modes": [str, ...]}
"""

from __future__ import annotations

from collections import Counter
from pathlib import Path
from typing import Any

from .data import read_jsonl, write_jsonl


def load_annotations(path: str | Path) -> dict[str, dict[str, Any]]:
    path = Path(path)
    if not path.exists():
        return {}
    return {str(row["id"]): row for row in read_jsonl(path)}


def save_annotations(annotations: dict[str, dict[str, Any]], path: str | Path) -> Path:
    return write_jsonl(annotations.values(), path)


def pending(traces: list[dict[str, Any]], annotations: dict[str, dict]) -> list[dict[str, Any]]:
    """Traces that have no annotation yet, in their original order."""
    return [t for t in traces if str(t["id"]) not in annotations]


def known_modes(annotations: dict[str, dict]) -> list[str]:
    """Failure-mode labels used so far, most common first."""
    return [m for m, _ in mode_counts(annotations).most_common()]


def mode_counts(annotations: dict[str, dict]) -> Counter[str]:
    return Counter(m for a in annotations.values() for m in a.get("failure_modes", []))


def summary(annotations: dict[str, dict]) -> dict[str, Any]:
    """Pass rate and failure-mode frequency (share of failing traces showing each mode)."""
    n = len(annotations)
    fails = [a for a in annotations.values() if not a["passed"]]
    counts = mode_counts(annotations)
    return {
        "n": n,
        "pass_rate": (n - len(fails)) / n if n else float("nan"),
        "n_failed": len(fails),
        "uncoded_failures": sum(1 for a in fails if not a.get("failure_modes")),
        "modes": {
            m: {"count": c, "share_of_failures": c / len(fails) if fails else 0.0}
            for m, c in counts.most_common()
        },
    }


def failure_matrix(annotations: dict[str, dict], traces: list[dict] | None = None):
    """One row per annotated trace: passed, one 0/1 column per failure mode, and, if traces
    carry a ``tuple`` of dimension values, one column per dimension."""
    import pandas as pd

    modes = known_modes(annotations)
    rows = []
    for a in annotations.values():
        row = {"id": str(a["id"]), "passed": bool(a["passed"])}
        row.update({m: int(m in a.get("failure_modes", [])) for m in modes})
        rows.append(row)
    df = pd.DataFrame(rows, columns=["id", "passed", *modes])
    if traces:
        dims = pd.DataFrame([{"id": str(t["id"]), **t["tuple"]} for t in traces if "tuple" in t])
        if not dims.empty:
            df = df.merge(dims, on="id", how="left")
    return df
