"""Build a starting dataset of traces: dimensions -> tuples -> queries -> app responses.

    uv run python chapters/ch03/generate_traces.py -n 30 --out data/raw/ch03_traces.jsonl

Tuples are stratified by the first dimension in dimensions.json (or --stratify-by), so each
value gets an even share. Queries are written in batches so they differ from one another; the
script prints how many share an opener as a quick check. Each trace records its tuple, so after
annotating you can see which dimension values fail most. Review the queries before trusting
them, and regenerate with another --seed or different dimensions if they look samey or thin.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import app

from evals_book.data import write_jsonl
from evals_book.synthetic import opener_repetition, sample_tuples, tuples_to_queries

HERE = Path(__file__).parent


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("-n", type=int, default=30, help="number of tuples / traces")
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--dimensions", type=Path, default=HERE / "dimensions.json")
    ap.add_argument("--out", type=Path, default=Path("data/raw/ch03_traces.jsonl"))
    ap.add_argument("--stratify-by", help="dimension to balance (default: the first one)")
    ap.add_argument("--model", help="app model (default: EVALS_MODEL)")
    ap.add_argument("--force", action="store_true", help="overwrite --out if it exists")
    args = ap.parse_args()
    if args.out.exists() and not args.force:
        raise SystemExit(f"{args.out} exists; pass a different --out or --force")

    dims = json.loads(args.dimensions.read_text())
    tuples = sample_tuples(
        dims, args.n, args.seed, stratify_by=args.stratify_by or next(iter(dims))
    )
    print(f"Writing {len(tuples)} queries...")
    queries = tuples_to_queries(tuples, app.DESCRIPTION)
    print(f"Queries sharing a 3-word opener with another: {opener_repetition(queries):.0%}\n")

    traces = []
    for i, (tup, query) in enumerate(zip(tuples, queries, strict=True), 1):
        output = app.respond(query, model=args.model)
        traces.append({"id": f"g{i:03d}", "tuple": tup, "input": query, "output": output})
        print(f"[{i}/{len(tuples)}] {tup} -> {query[:70]!r}")
    write_jsonl(traces, args.out)
    print(f"\nWrote {len(traces)} traces to {args.out}")


if __name__ == "__main__":
    main()
