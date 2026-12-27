"""Random stand-in labels, so the charts can be tried before the real labels exist.

They are computed in memory and sent beside the real data, never written to disk. The page shows
them only while its "Fake labels" switch is on, and then hides the real labels so the two never
mix. Verdicts, notes and modes ignore what a trace says and have neutral names on purpose, so they
can't suggest how to label it.
"""

from __future__ import annotations

import random
import zlib
from typing import Any

ATTEMPTS = 12
MODES = [f"mode {c} (fake)" for c in "ABCDE"]


def _rng(*parts: str) -> random.Random:
    return random.Random(zlib.crc32("|".join(parts).encode()))


def labels(traces: list[dict[str, Any]], seed: str) -> tuple[list[dict], list[dict]]:
    """Fake annotations, and the outcome of ATTEMPTS fake repeats of every trace.

    Each dimension value gets its own difficulty and favorite mode, so breakdowns show some
    pattern. A few traces are left unlabeled.
    """
    annotations, repeats = [], []
    for i, t in enumerate(traces):
        tup = t.get("tuple")
        values = [str(v) for v in tup.values()] if isinstance(tup, dict) else []
        rng = _rng(seed, t["id"])
        ease = 0.75 + sum(_rng(seed, v).uniform(-0.5, 0.5) for v in values)
        ease = min(1.0, max(0.0, ease + rng.uniform(-0.25, 0.25)))
        outcomes = [rng.random() < ease for _ in range(ATTEMPTS)]
        repeats += [{"id": t["id"], "attempt": k, "passed": p} for k, p in enumerate(outcomes, 1)]
        if rng.random() < 0.08:
            continue
        modes: list[str] = []
        if not outcomes[0]:
            pool = [_rng(seed, "mode", v).choice(MODES) for v in values] or MODES
            modes = sorted({rng.choice(pool), *rng.sample(MODES, rng.random() < 0.3)})
            if rng.random() < 0.08:
                modes = []
        note = "" if outcomes[0] else f"Fake note {i + 1}: nobody read this trace"
        annotations.append(
            {"id": t["id"], "passed": outcomes[0], "note": note, "failure_modes": modes}
        )
    return annotations, repeats


def second_prompt(repeats: list[dict], seed: str) -> list[dict]:
    """The same repeats under a made-up second prompt that rescues some of the fails."""
    rng = _rng(seed, "prompt B")
    return [{**r, "passed": r["passed"] or rng.random() < 0.35} for r in repeats]


def judge_rows(annotations: list[dict], seed: str) -> list[dict]:
    """Verdicts of a made-up judge that agrees with the fake labels about 85% of the time, plus
    verdicts on made-up unlabeled traces."""
    rng = _rng(seed, "judge")
    rows = [{"id": a["id"], "passed": a["passed"] != (rng.random() < 0.15)} for a in annotations]
    return rows + [{"id": f"fake-{k}", "passed": rng.random() < 0.6} for k in range(100)]
