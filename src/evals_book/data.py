"""Trace / dataset I/O and splitting utilities."""

from __future__ import annotations

import json
import random
from collections.abc import Iterable
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT / "data"


def read_jsonl(path: str | Path) -> list[dict[str, Any]]:
    with open(path) as f:
        return [json.loads(line) for line in f if line.strip()]


def write_jsonl(rows: Iterable[dict[str, Any]], path: str | Path) -> Path:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w") as f:
        f.writelines(json.dumps(row, ensure_ascii=False) + "\n" for row in rows)
    return path


def sample(rows: list[dict], n: int, seed: int = 0) -> list[dict]:
    """Random sample for manual trace review (open coding)."""
    return random.Random(seed).sample(rows, min(n, len(rows)))


def split(
    rows: list[dict], fractions: tuple[float, float, float] = (0.2, 0.4, 0.4), seed: int = 0
) -> tuple[list[dict], list[dict], list[dict]]:
    """Train / dev / test split, e.g. few-shot pool, judge-tuning set, held-out set."""
    if abs(sum(fractions) - 1.0) > 1e-9:
        raise ValueError("fractions must sum to 1")
    shuffled = rows[:]
    random.Random(seed).shuffle(shuffled)
    a = round(len(shuffled) * fractions[0])
    b = a + round(len(shuffled) * fractions[1])
    return shuffled[:a], shuffled[a:b], shuffled[b:]
