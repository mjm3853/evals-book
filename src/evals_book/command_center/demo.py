"""A made-up, fully labeled example so every view has something to show before your own data does.

The app, its rules, the replies, the labels and the judge verdicts are all invented. It is a
different app from the chapter 3 bookstore on purpose, so it can't influence how you label that.
"""

from __future__ import annotations

import json
from pathlib import Path

from evals_book.data import write_jsonl

from . import fake

HERE = Path(__file__).parent
RULES = (
    "Foot passengers $12, cars $38, bicycles free. Check-in closes 20 minutes before sailing. "
    "Changes are free until 24 hours before, then $10. Refunds up to 48 hours before sailing. "
    "Dogs on a lead, outer deck only. No sailings on Tuesdays from November to March."
)
INTENT = {
    "c": "change a booking",
    "r": "refund",
    "f": "fares",
    "t": "timetable",
    "p": "pets and luggage",
}
PERSONA = {"d": "daily commuter", "v": "first-time visitor", "g": "group organizer"}
SCENARIO = {"y": "rules cover it", "m": "rules partly cover it", "n": "rules don't allow it"}
# Which verdicts each version of the invented judge got wrong, by trace number.
JUDGE_ERRORS = {
    "judge-v1": (2, 4, 5, 8, 11, 16, 18, 20, 23, 31),
    "judge-v2": (8, 16, 18, 19, 23),
    "judge-v3": (16, 18, 29),
}


def write(root: Path) -> Path:
    traces, labels = [], []
    # codes: one letter each for intent, persona and scenario; passed: null means not labeled yet
    for i, row in enumerate(json.loads((HERE / "demo.json").read_text(encoding="utf-8")), 1):
        code, tid = row["codes"], f"f{i:02d}"
        tup = {
            "intent": INTENT[code[0]],
            "persona": PERSONA[code[1]],
            "scenario": SCENARIO[code[2]],
        }
        traces.append(
            {
                "id": tid,
                "tuple": tup,
                "input": row["input"],
                "output": row["output"],
                "context": {"rules": RULES},
            }
        )
        if row["passed"] is not None:
            labels.append({"id": tid, **{k: row[k] for k in ("passed", "note", "failure_modes")}})
    path = "data/demo/ferry_demo.jsonl"
    write_jsonl(traces, root / path)
    write_jsonl(labels, root / "data/demo/ferry_demo.annotations.jsonl")

    for day, (name, wrong) in enumerate(JUDGE_ERRORS.items(), 1):
        rows = [
            {"id": a["id"], "passed": a["passed"] != (int(a["id"][1:]) in wrong)} for a in labels
        ]
        rows += [{"id": f"u{k:03d}", "passed": k * 7 % 10 < 6} for k in range(1, 121)]
        run = root / "runs" / f"2026120{day}-090000-{name}"
        run.mkdir(parents=True)
        config = {"traces": path, "judge": "invented verdicts, no model was called"}
        (run / "config.json").write_text(json.dumps(config))
        rate = sum(r["passed"] for r in rows) / len(rows)
        (run / "summary.json").write_text(json.dumps({"n": len(rows), "judge_pass_rate": rate}))
        write_jsonl(rows, run / "results.jsonl")
    config = {"traces": path, "repeats": "invented outcomes, no model was called"}
    run = root / "runs" / "20261204-090000-repeats"
    run.mkdir(parents=True)
    _, rows = fake.labels(traces, path)
    (run / "config.json").write_text(json.dumps(config))
    (run / "summary.json").write_text(json.dumps({"attempts": fake.ATTEMPTS}))
    write_jsonl(rows, run / "results.jsonl")
    return root
