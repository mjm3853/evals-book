"""Summarize annotations: pass rate and failure-mode counts, optionally with LLM-suggested modes.

    uv run python chapters/ch03/analyze.py data/ch03/sample_traces.annotations.jsonl
    uv run python chapters/ch03/analyze.py data/ch03/sample_traces.annotations.jsonl --suggest
    uv run python chapters/ch03/analyze.py ANNOTATIONS --traces TRACES --csv runs/ch03_matrix.csv

--traces adds failure rates by dimension value when traces carry a ``tuple`` (see
generate_traces.py). --csv writes the trace x failure-mode matrix for further analysis.

--suggest sends your notes on failing traces to the judge model (EVALS_JUDGE_MODEL) and asks
it to propose groupings into failure modes. Treat its answer as a starting point to edit,
not as the taxonomy.
"""

from __future__ import annotations

import argparse
from pathlib import Path

from pydantic import BaseModel

from evals_book import llm
from evals_book.annotation import failure_matrix, load_annotations, summary
from evals_book.data import read_jsonl


class FailureMode(BaseModel):
    name: str
    definition: str
    trace_ids: list[str]


class Taxonomy(BaseModel):
    modes: list[FailureMode]


def suggest(annotations: dict[str, dict]) -> Taxonomy:
    notes = "\n".join(
        f"- trace {a['id']}: {a['note']}" for a in annotations.values() if not a["passed"]
    )
    prompt = (
        "These are an engineer's open-coding notes on failing traces from an LLM application.\n"
        "Group them into a small set of distinct, non-overlapping failure modes. Give each a "
        "short snake_case name, a one-sentence definition specific enough that two people "
        "would label the same trace the same way, and the trace ids it covers. A trace may "
        "belong to more than one mode.\n\n" + notes
    )
    return llm.judge(prompt, Taxonomy)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("annotations", type=Path)
    ap.add_argument("--suggest", action="store_true", help="ask the LLM to propose failure modes")
    ap.add_argument("--traces", type=Path, help="traces file, for failure rates by dimension")
    ap.add_argument("--csv", type=Path, help="write the trace x failure-mode matrix here")
    args = ap.parse_args()

    annotations = load_annotations(args.annotations)
    if not annotations:
        raise SystemExit(f"No annotations found in {args.annotations}")
    s = summary(annotations)
    print(f"Traces annotated: {s['n']}   pass rate: {s['pass_rate']:.0%}   failed: {s['n_failed']}")
    if s["uncoded_failures"]:
        print(f"Failures without a failure mode yet: {s['uncoded_failures']}")
    if s["modes"]:
        print(f"\n{'failure mode':<32}{'count':>6}{'% of failures':>16}")
        for mode, m in s["modes"].items():
            print(f"{mode:<32}{m['count']:>6}{m['share_of_failures']:>16.0%}")

    traces = read_jsonl(args.traces) if args.traces else None
    matrix = failure_matrix(annotations, traces)
    dims = [d for t in (traces or [])[:1] for d in t.get("tuple", {})]
    for dim in dims:
        print(f"\nFailure rate by {dim}:")
        for value, row in matrix.groupby(dim)["passed"].agg(["mean", "size"]).iterrows():
            print(f"  {value:<45}{1 - row['mean']:>6.0%}  (n={int(row['size'])})")
    if args.csv:
        args.csv.parent.mkdir(parents=True, exist_ok=True)
        matrix.to_csv(args.csv, index=False)
        print(f"\nWrote failure-mode matrix to {args.csv}")

    if args.suggest:
        print("\nSuggested failure modes (edit these, don't adopt them blindly):")
        for mode in suggest(annotations).modes:
            print(f"\n* {mode.name}: {mode.definition}\n  traces: {', '.join(mode.trace_ids)}")


if __name__ == "__main__":
    main()
