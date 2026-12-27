"""Read the repo into one JSON-safe dict that the page renders.

Nothing here writes to the repo. Files are read as they are on disk, so a half-written JSONL
line (annotate.py rewrites its file after each trace) is skipped and picked up on the next poll.
"""

from __future__ import annotations

import json
import math
import re
from datetime import datetime
from pathlib import Path
from typing import Any

from evals_book.metrics import agreement, bootstrap_corrected_pass_rate
from evals_book.traces import read_traces

from . import fake

HERE = Path(__file__).parent
MAX_TRACES = 2000
MAX_RESULTS = 1000
NOTE_SECTIONS = ("Key ideas", "Terms", "Questions")
# Never committed (see .gitignore), so left out of exported pages unless asked for.
PRIVATE_DIRS = ("data/raw/", "runs/")


def clean(value: Any) -> Any:
    """Replace NaN and infinity, which browsers can't parse as JSON, with null."""
    if isinstance(value, float) and not math.isfinite(value):
        return None
    if isinstance(value, dict):
        return {str(k): clean(v) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [clean(v) for v in value]
    return value


def read_rows(path: Path) -> tuple[list[dict[str, Any]], int]:
    """Rows of a JSONL file that parse as objects, and how many lines didn't."""
    rows, bad = [], 0
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError:
            bad += 1
            continue
        if isinstance(row, dict):
            rows.append(row)
        else:
            bad += 1
    return rows, bad


def read_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def parse_notes(text: str) -> dict[str, Any]:
    """Section ticks, note bodies and exercise log from a chapter's notes.md."""
    done = {
        m[2].strip().replace("’", "'"): m[1].lower() == "x"
        for m in re.finditer(r"^- \[([ xX])\] (.+)$", text, re.MULTILINE)
    }
    blocks: dict[str, str] = {}
    for part in re.split(r"^## ", text, flags=re.MULTILINE)[1:]:
        title, _, body = part.partition("\n")
        blocks[title.strip()] = body.strip()
    log = []
    for line in blocks.get("Exercise log", "").splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if line.startswith("|") and any(cells) and cells[0] != "Date" and set(line) - set("|-: "):
            log.append(dict(zip(("date", "what", "data", "result"), cells, strict=False)))
    known = {"Sections", "Exercise log"}
    notes = {k: v for k, v in blocks.items() if v and k not in known}
    return {
        "done": done,
        "notes": notes,
        "log": log,
        "words": sum(len(v.split()) for v in notes.values()),
    }


def chapters(root: Path) -> list[dict[str, Any]]:
    out = []
    for ch in json.loads((HERE / "book.json").read_text(encoding="utf-8"))["chapters"]:
        folder = root / "chapters" / f"ch{ch['n']:02d}"
        notes_file = folder / "notes.md"
        notes = parse_notes(
            notes_file.read_text(encoding="utf-8", errors="replace") if notes_file.exists() else ""
        )
        files = (
            sorted(
                str(p.relative_to(root))
                for p in folder.rglob("*")
                if p.is_file() and "__pycache__" not in p.parts and not p.name.startswith(".")
            )
            if folder.exists()
            else []
        )
        out.append(
            {
                **ch,
                "sections": [
                    {**s, "done": notes["done"].get(s["title"], False)} for s in ch["sections"]
                ],
                "notes": notes["notes"],
                "log": notes["log"],
                "words": notes["words"],
                "files": files,
            }
        )
    return out


def is_trace(row: dict[str, Any]) -> bool:
    return any(k in row for k in ("input", "output", "messages"))


def datasets(root: Path) -> list[dict[str, Any]]:
    """Every file of traces under data/, with <name>.annotations.jsonl beside it if any.

    A file can hold this repo's traces or spans in a standard format; see evals_book.traces.
    """
    out = []
    for path in sorted((root / "data").rglob("*.json*")):
        if path.name.endswith(".annotations.jsonl") or path.suffix not in (".jsonl", ".json"):
            continue
        rows, bad = read_traces(path)
        traces = [r for r in rows if is_trace(r)]
        if not traces:
            continue
        for i, t in enumerate(traces, 1):
            t["id"] = str(t.get("id", f"line-{i}"))
        ann_path = path.with_suffix(".annotations.jsonl")
        ann, ann_bad = read_rows(ann_path) if ann_path.exists() else ([], 0)
        annotations = [
            {
                "id": str(a["id"]),
                "passed": bool(a["passed"]),
                "note": str(a.get("note") or ""),
                "failure_modes": [str(m) for m in a.get("failure_modes") or []],
            }
            for a in ann
            if "id" in a and "passed" in a
        ]
        rel = path.relative_to(root).as_posix()
        stamps = [path.stat().st_mtime] + ([ann_path.stat().st_mtime] if ann_path.exists() else [])
        out.append(
            {
                "path": rel,
                "name": path.stem,
                "private": rel.startswith(PRIVATE_DIRS),
                "total": len(traces),
                "traces": traces[:MAX_TRACES],
                "annotations": annotations,
                "annotations_path": ann_path.relative_to(root).as_posix(),
                "bad_lines": bad + ann_bad,
                "modified": max(stamps),
            }
        )
    return out


def judge_check(rows: list[dict], human: dict[str, bool]) -> dict[str, Any] | None:
    """Compare judge verdicts (``passed``) with human labels.

    A row's human label is its own ``human_passed`` if present, else the annotation with the
    same id in the traces file named by the run's config. Rows without one count as unlabeled.
    Rows with an ``attempt`` are repeats of the app, each with its own output, so a label of the
    original output doesn't apply to them.
    """
    if any("attempt" in r for r in rows):
        return None
    labeled, unlabeled = [], []
    for r in rows:
        if not isinstance(r.get("passed"), bool):
            continue
        h = r.get("human_passed")
        h = h if isinstance(h, bool) else human.get(str(r.get("id")))
        if h is None:
            unlabeled.append(r["passed"])
        else:
            labeled.append((h, r["passed"], str(r.get("id", ""))))
    if not labeled:
        return None
    hs, js = [x[0] for x in labeled], [x[1] for x in labeled]
    a = agreement(hs, js)
    out: dict[str, Any] = {
        **{k: getattr(a, k) for k in ("tp", "fp", "tn", "fn", "n")},
        **{k: getattr(a, k) for k in ("tpr", "tnr", "accuracy", "kappa")},
        "disagreements": [{"id": i, "human": h, "judge": j} for h, j, i in labeled if h != j and i],
        "n_unlabeled": len(unlabeled),
        "observed": sum(unlabeled) / len(unlabeled) if unlabeled else None,
        "corrected": None,
    }
    if unlabeled and all(math.isfinite(x) for x in (a.tpr, a.tnr)) and a.tpr + a.tnr > 1:
        est = bootstrap_corrected_pass_rate(hs, js, unlabeled, n_boot=1000)
        out["corrected"] = dict(zip(("point", "lo", "hi"), est, strict=True))
    return out


def runs(root: Path, sets: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Every folder in runs/ written by evals_book.tracking, newest first."""
    labels = {d["path"]: {a["id"]: a["passed"] for a in d["annotations"]} for d in sets}
    out = []
    base = root / "runs"
    for folder in sorted(base.iterdir(), reverse=True) if base.exists() else []:
        config = read_json(folder / "config.json") if folder.is_dir() else None
        if not isinstance(config, dict):
            continue
        summary = read_json(folder / "summary.json")
        results_file = folder / "results.jsonl"
        rows, bad = read_rows(results_file) if results_file.exists() else ([], 0)
        m = re.match(r"(\d{8}-\d{6})-(.+)", folder.name)
        out.append(
            {
                "path": folder.relative_to(root).as_posix(),
                "name": m[2] if m else folder.name,
                "when": datetime.strptime(m[1], "%Y%m%d-%H%M%S").isoformat() if m else None,
                "config": config,
                "summary": summary if isinstance(summary, dict) else {},
                "results": rows[:MAX_RESULTS],
                "n_results": len(rows),
                "bad_lines": bad,
                "judge": judge_check(rows, labels.get(str(config.get("traces")), {})),
            }
        )
    return out


def fake_layer(sets: list[dict[str, Any]]) -> dict[str, Any]:
    """Fake annotations by traces path, and fake runs to go with them. See fake.py."""
    annotations, fake_runs = {}, []
    for d in sets:
        annotations[d["path"]], repeats = fake.labels(d["traces"], d["path"])
        human = {a["id"]: a["passed"] for a in annotations[d["path"]]}
        for name, rows, extra in (
            ("fake judge", fake.judge_rows(annotations[d["path"]], d["path"]), {}),
            ("fake repeats B", fake.second_prompt(repeats, d["path"]), {"prompt": "B (fake)"}),
            ("fake repeats A", repeats, {"prompt": "A (fake)"}),
        ):
            fake_runs.append(
                {
                    "path": f"fake/{name}/{d['path']}",
                    "name": f"{name}, {d['name']}",
                    "when": None,
                    "config": {"traces": d["path"], "made up": "no model was called", **extra},
                    "summary": {"pass_rate": sum(r["passed"] for r in rows) / max(1, len(rows))},
                    "results": rows,
                    "n_results": len(rows),
                    "bad_lines": 0,
                    "judge": judge_check(rows, human),
                    "fake": True,
                }
            )
    return {"annotations": annotations, "runs": fake_runs}


def front_matter(text: str) -> tuple[dict[str, str], str]:
    """Plain ``key: value`` lines between two ``---`` lines, and the text after them."""
    m = re.match(r"---\n(.*?)\n---\n(.*)", text, re.DOTALL)
    if not m:
        return {}, text
    pairs = (line.partition(":") for line in m[1].splitlines() if ":" in line)
    return {k.strip(): v.strip() for k, _, v in pairs}, m[2]


def research(root: Path) -> dict[str, Any]:
    """research/README.md, then each topic folder's README.md (summary) and report.md."""

    def read(path: Path) -> str:
        return path.read_text(encoding="utf-8", errors="replace") if path.is_file() else ""

    base = root / "research"
    topics = []
    for page in sorted(base.glob("*/README.md")):
        if page.parent.name.startswith("_"):
            continue
        meta, body = front_matter(read(page))
        numbers = [int(n) for n in re.findall(r"\d+", meta.pop("chapters", ""))]
        topics.append(
            {
                "slug": page.parent.name,
                "title": meta.pop("title", page.parent.name),
                "meta": meta,
                "chapters": numbers,
                "summary": body,
                "report": read(page.parent / "report.md"),
            }
        )
    return {"overview": read(base / "README.md"), "topics": topics}


def watched(root: Path) -> list[tuple[str, int, int]]:
    """Path, mtime and size of every file the page depends on."""
    out = []
    for sub, pattern in (
        ("data", "*.json*"),
        ("runs", "*.json*"),
        ("chapters", "*"),
        ("research", "*.md"),
    ):
        for p in (root / sub).rglob(pattern):
            if "__pycache__" in p.parts:
                continue
            try:
                st = p.stat()
            except OSError:
                continue  # deleted while listing
            if p.is_file():
                out.append((str(p), st.st_mtime_ns, st.st_size))
    return sorted(out)


def fingerprint(root: Path) -> str:
    return format(hash(tuple(watched(root))) & 0xFFFFFFFFFFFFFFFF, "016x")


def collect(root: Path, include_private: bool = True, demo: Path | None = None) -> dict[str, Any]:
    book = json.loads((HERE / "book.json").read_text(encoding="utf-8"))
    dims = read_json(root / "chapters" / "ch03" / "dimensions.json")
    sets = datasets(root)
    run_list = runs(root, sets)
    if not include_private:
        sets = [d for d in sets if not d["private"]]
        run_list = []
    fakes = fake_layer(sets)
    if demo:
        demo_sets = datasets(demo)
        demo_runs = runs(demo, demo_sets)
        for item in (*demo_sets, *demo_runs):
            item["demo"] = True
            item["private"] = False
        sets, run_list = sets + demo_sets, run_list + demo_runs
    return clean(
        {
            "parts": book["parts"],
            "chapters": chapters(root),
            "concepts": json.loads((HERE / "concepts.json").read_text(encoding="utf-8")),
            "dimensions": dims if isinstance(dims, dict) else {},
            "datasets": sets,
            "runs": run_list,
            "fake": fakes,
            "research": research(root),
        }
    )
