"""Open coding: step through traces, mark pass/fail, write a note, and tag failure modes.

    uv run python chapters/ch03/annotate.py data/ch03/sample_traces.jsonl

Progress is saved after every trace, so you can quit (q) and resume later. Annotations go to
<traces>.annotations.jsonl next to the traces file unless --out is given.
"""

from __future__ import annotations

import argparse
import json
import textwrap
from pathlib import Path

from evals_book.annotation import known_modes, load_annotations, pending, put_annotation
from evals_book.traces import outline, read_traces

SHOWN_FIRST = ("input", "output")


def show(trace: dict, idx: int, total: int) -> None:
    print("\n" + "=" * 80)
    print(f"[{idx}/{total}] trace {trace['id']}")
    for key in SHOWN_FIRST:
        if key in trace:
            print(f"\n--- {key} ---\n{textwrap.fill(str(trace[key]), 100)}")
    if trace.get("steps") and trace.get("format"):
        print(f"\n--- steps ---\n{outline(trace)}")
        return
    rest = {k: v for k, v in trace.items() if k not in (*SHOWN_FIRST, "id")}
    if rest:
        print(f"\n--- other fields ---\n{json.dumps(rest, indent=2, ensure_ascii=False)}")


def ask_modes(modes: list[str]) -> list[str]:
    if modes:
        print("Known failure modes: " + ", ".join(f"{i}={m}" for i, m in enumerate(modes, 1)))
    raw = input("Failure modes (numbers or new names, comma-separated; blank to code later): ")
    out = []
    for part in (p.strip() for p in raw.split(",")):
        if not part:
            continue
        if part.isdigit() and 1 <= int(part) <= len(modes):
            out.append(modes[int(part) - 1])
        else:
            out.append(part.lower().replace(" ", "_"))
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("traces", type=Path)
    ap.add_argument("--out", type=Path)
    args = ap.parse_args()
    out = args.out or args.traces.with_suffix(".annotations.jsonl")

    traces, _ = read_traces(args.traces)
    annotations = load_annotations(out)
    todo = pending(traces, annotations)
    print(f"{len(annotations)} annotated, {len(todo)} to go. Writing to {out}")

    for i, trace in enumerate(todo, len(annotations) + 1):
        if str(trace["id"]) in annotations:
            continue
        show(trace, i, len(traces))
        while (verdict := input("\n(p)ass / (f)ail / (s)kip / (q)uit: ").strip().lower()) not in {
            "p",
            "f",
            "s",
            "q",
        }:
            pass
        if verdict == "q":
            break
        if verdict == "s":
            continue
        passed = verdict == "p"
        note = input("Note (what went wrong, in your own words): " if not passed else "Note: ")
        modes = [] if passed else ask_modes(known_modes(annotations))
        label = {"passed": passed, "note": note.strip(), "failure_modes": modes}
        # One label at a time, so labels saved meanwhile on the Review page are kept.
        put_annotation(out, str(trace["id"]), label)
        annotations = load_annotations(out)

    print(f"\nDone for now: {len(annotations)}/{len(traces)} annotated in {out}")


if __name__ == "__main__":
    main()
