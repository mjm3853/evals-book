"""Read the repo into one JSON-safe dict that the page renders.

Nothing here writes to the repo. A file that can't be read is reported, not fatal. Files are read as they are on disk, so a half-written JSONL
line (annotate.py rewrites its file after each trace) is skipped and picked up on the next poll.
"""

from __future__ import annotations

import json
import math
import re
from datetime import datetime
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any

from evals_book import findings
from evals_book.metrics import agreement, bootstrap_corrected_pass_rate
from evals_book.traces import read_text, read_traces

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
    # Not splitlines(), which also breaks at characters that JSON allows inside a string.
    for line in read_text(path).split("\n"):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except (json.JSONDecodeError, RecursionError):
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


VERDICTS = {
    **dict.fromkeys(("true", "pass", "passed", "yes", "1"), True),
    **dict.fromkeys(("false", "fail", "failed", "no", "0"), False),
}


def read_labels(rows: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], int]:
    """Annotations in one shape, the last one for each trace, and how many had no clear verdict.

    A verdict is never guessed: ``bool("false")`` is True in Python, which would count a failure
    as a pass.
    """
    out, unclear = {}, 0
    for a in rows:
        verdict = VERDICTS.get(str(a.get("passed")).strip().lower())
        if verdict is None or a.get("id") is None:
            unclear += 1
            continue
        modes = a.get("failure_modes")
        modes = [modes] if isinstance(modes, str) else modes if isinstance(modes, list) else []
        out[str(a["id"])] = {
            "id": str(a["id"]),
            "passed": verdict,
            "note": str(a.get("note") or ""),
            "failure_modes": list(dict.fromkeys(str(m).strip() for m in modes if m)),
        }
    return list(out.values()), unclear


SIDE_FILES = (".annotations.jsonl", ".findings.jsonl", ".reviews.jsonl", ".prereview.jsonl")
_read: dict[Path, tuple[Any, tuple[list[dict[str, Any]], int]]] = {}


def read_once(path: Path) -> tuple[list[dict[str, Any]], int]:
    """read_traces, but only when the file has changed: saving a label shouldn't reread them all."""
    st = path.stat()
    stamp = (st.st_mtime_ns, st.st_size)
    if path not in _read or _read[path][0] != stamp:
        rows, bad = read_traces(path)
        kept = []
        for r in rows:
            try:
                kept += [clean(r)] if is_trace(r) else []
            except RecursionError:  # nested hundreds of levels deep
                bad += 1
        _read[path] = (stamp, (kept, bad))
    return _read[path][1]


def load_set(root: Path, path: Path) -> dict[str, Any] | None:
    """One file of traces with everything kept beside it, whole; None if it holds no traces."""
    traces, bad = read_once(path)
    if not traces:
        return None
    ann_path = path.with_suffix(".annotations.jsonl")
    ann, ann_bad = read_rows(ann_path) if ann_path.exists() else ([], 0)
    annotations, unclear = read_labels(ann)
    found = findings.load(path, traces)
    rel = path.relative_to(root).as_posix()
    side = [
        ann_path,
        findings.path_for(path),
        findings.reviews_path(path),
        findings.prereview_path(path),
    ]
    return {
        "path": rel,
        "name": path.stem,
        "private": rel.startswith(PRIVATE_DIRS),
        "total": len(traces),
        "counts": count(traces, annotations),
        "traces": traces,
        "annotations": annotations,
        "annotations_path": ann_path.relative_to(root).as_posix(),
        "findings": found["findings"],
        "prereview": findings.load_prereview(path, traces),
        "health": health(traces, annotations, bad, ann_bad + unclear, len(ann) - ann_bad)
        + found["problems"],
        "bad_lines": bad + ann_bad,
        "modified": max(p.stat().st_mtime for p in (path, *side) if p.exists()),
    }


def count(traces: list[dict[str, Any]], labels: list[dict[str, Any]]) -> dict[str, int]:
    ids = {t["id"] for t in traces}
    verdicts = [a["passed"] for a in labels if a["id"] in ids]
    return {"pass": sum(verdicts), "fail": len(verdicts) - sum(verdicts)}


def health(
    traces: list[dict[str, Any]], labels: list[dict[str, Any]], bad: int, unclear: int, n_rows: int
) -> list[dict[str, Any]]:
    """Things about a file that would make its numbers wrong or misleading, worst first."""
    out: list[dict[str, Any]] = []

    def say(text: str, ids: list[str] | None = None) -> None:
        out.append({"text": text, "ids": (ids or [])[:50]})

    def n_of(n: int, one: str, many: str) -> str:
        return f"{n:,} {one if n == 1 else many}"

    ids = {t["id"] for t in traces}
    if unclear:
        say(f"{n_of(unclear, 'label', 'labels')} could not be read as pass or fail, so not counted")
    if lost := [a["id"] for a in labels if a["id"] not in ids]:
        say(
            f"{n_of(len(lost), 'label belongs', 'labels belong')} to traces that are not in this "
            f"file: {', '.join(lost[:3])}"
        )
    if bad:
        say(f"{n_of(bad, 'line', 'lines')} in the traces file could not be read")
    if twice := [t["id"] for t in traces if re.search(r" \(\d+\)$", t["id"])]:
        say(
            f"{n_of(len(twice), 'trace shares', 'traces share')} an id with an earlier one, and "
            "a label under that id counts for the first only",
            twice,
        )
    said: dict[tuple[str, str], list[str]] = {}
    for t in traces:
        if t.get("input") and t.get("output"):
            said.setdefault((str(t["input"]), str(t["output"])), []).append(t["id"])
    passed = {a["id"]: a["passed"] for a in labels}
    split = [g for g in said.values() if len({passed[i] for i in g if i in passed}) > 1]
    if split:
        groups = n_of(len(split), "pair or group", "pairs or groups")
        say(
            f"{groups} of identical traces have both a pass and a fail label",
            [i for g in split for i in g],
        )
    same = sum(len(g) - 1 for g in said.values())
    if same:
        extra = [i for g in said.values() for i in g[1:]]
        say(f"{n_of(same, 'trace is an exact copy', 'traces are exact copies')} of another", extra)
    empty = [t["id"] for t in traces if not (t.get("output") or t.get("messages"))]
    if empty and len(empty) < len(traces):
        say(f"{n_of(len(empty), 'trace has', 'traces have')} no answer recorded", empty)
    elif empty:
        say("No trace in this file has an answer recorded, so there is nothing to label")
    if odd := [a["id"] for a in labels if a["passed"] and a["failure_modes"]]:
        say(f"{n_of(len(odd), 'passing trace has', 'passing traces have')} a failure mode", odd)
    for group in alike({m for a in labels for m in a["failure_modes"]}):
        say(f"These failure modes look like the same one: {', '.join(group)}")
    return out


def alike(modes: set[str]) -> list[list[str]]:
    """Groups of failure-mode names that differ only by case, punctuation or a small typo."""
    key = {m: re.sub(r"[\W_]+", " ", m.lower()).strip() for m in modes}
    groups: list[list[str]] = []
    for m in sorted(modes)[:200]:
        for g in groups:
            a, b = key[m], key[g[0]]
            # Names that differ in a number, such as "mode 1" and "mode 2", are meant to differ.
            near = SequenceMatcher(None, a, b).ratio() >= 0.9 if min(len(a), len(b)) > 5 else False
            if a == b or (near and re.findall(r"\d+", a) == re.findall(r"\d+", b)):
                g.append(m)
                break
        else:
            groups.append([m])
    return [g for g in groups if len(g) > 1]


def trace_files(root: Path) -> list[Path]:
    return [
        p
        for p in sorted((root / "data").rglob("*.json*"))
        if p.suffix in (".jsonl", ".json") and not p.name.endswith(SIDE_FILES) and p.is_file()
    ]


def datasets(root: Path, slim: bool = False) -> tuple[list[dict[str, Any]], list[str]]:
    """Every file of traces under data/, and a line about each file that could not be used.

    A file can hold this repo's traces or spans in a standard format; see evals_book.traces.
    ``slim`` shortens long texts; the page then asks for a whole trace when one is opened.
    """
    out, problems = [], []
    for path in trace_files(root):
        rel = path.relative_to(root).as_posix()
        try:
            d = load_set(root, path)
        except Exception as e:  # noqa: BLE001  any one file, however odd, must not take the page down
            problems.append(f"{rel} could not be read: {type(e).__name__}: {e}"[:300])
            continue
        if d is None:
            if path.stat().st_size and read_once(path)[1]:
                problems.append(f"{rel} has no traces that could be read")
            continue
        # Too many to send: mostly labeled ones, so the charts have something to show, and some
        # that are not, so there is always a next one to read. Totals still count everything.
        labeled = {a["id"] for a in d["annotations"]}
        keep = d["traces"]
        if len(keep) > MAX_TRACES:
            first = [t["id"] for t in keep if t["id"] in labeled]
            rest = [t["id"] for t in keep if t["id"] not in labeled]
            some = first[: max(MAX_TRACES * 3 // 4, MAX_TRACES - len(rest))]
            chosen = set((some + rest)[:MAX_TRACES])
            keep = [t for t in keep if t["id"] in chosen]
        d["traces"] = [slimmed(t) for t in keep] if slim else keep
        out.append(d)
    return out, problems


LONG = 3000
STEP_KEYS = ("id", "parent", "name", "kind", "at", "ms", "error", "depth", "tokens", "model")


def slimmed(t: dict[str, Any]) -> dict[str, Any]:
    """A trace short enough to send thousands of; ``more`` marks one with parts left out."""
    out, more = {}, False
    for k, v in t.items():
        if k == "steps" and t.get("format"):
            out[k] = [{x: s.get(x) for x in STEP_KEYS} for s in v[:200]]
            out["n_steps"], more = len(v), True
        elif k in ("id", "tuple", "facets"):
            out[k] = v
        elif isinstance(v, str):
            out[k] = v if len(v) <= LONG else v[:LONG] + "…"
            more = more or len(v) > LONG
        elif len(text := json.dumps(v, ensure_ascii=False)) > 2 * LONG:
            if k == "messages" and isinstance(v, list):
                out[k] = [short_message(m) for m in (v[:1] + v[-3:] if len(v) > 4 else v)]
            elif k in ("input", "output"):
                out[k] = text[:LONG] + "…"
            more = True
        else:
            out[k] = v
    if isinstance(t.get("output"), str) and len(t["output"]) > LONG:
        out["output_length"] = len(t["output"])
    return {**out, "more": True} if more else out


def short_message(m: Any) -> Any:
    if not isinstance(m, dict):
        return str(m)[:LONG]
    words = m.get("content")
    words = words if isinstance(words, str) else json.dumps(words, ensure_ascii=False)
    return {"role": m.get("role"), "content": words[:LONG]}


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


def stamp_of(text: str) -> str | None:
    try:
        return datetime.strptime(text, "%Y%m%d-%H%M%S").isoformat()
    except ValueError:
        return None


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
                "when": stamp_of(m[1]) if m else None,
                "config": config,
                "summary": summary if isinstance(summary, dict) else {},
                "results": rows[:MAX_RESULTS],
                "n_results": len(rows),
                "bad_lines": bad,
                "judge": judge_check(rows, labels.get(str(config.get("traces")), {})),
            }
        )
    return out


_fakes: dict[str, tuple[Any, dict[str, Any]]] = {}


def fake_layer(sets: list[dict[str, Any]]) -> dict[str, Any]:
    """Fake annotations by traces path, and fake runs to go with them. See fake.py."""
    out: dict[str, Any] = {"annotations": {}, "runs": []}
    for d in sets:
        key = tuple((t["id"], str(t.get("tuple"))) for t in d["traces"])
        if d["path"] not in _fakes or _fakes[d["path"]][0] != key:
            _fakes[d["path"]] = (key, fake_set(d))
        made = _fakes[d["path"]][1]
        out["annotations"] |= made["annotations"]
        out["runs"] += made["runs"]
    return out


def fake_set(d: dict[str, Any]) -> dict[str, Any]:
    annotations, fake_runs = {}, []
    if d:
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


def collect(
    root: Path, include_private: bool = True, demo: Path | None = None, slim: bool = False
) -> dict[str, Any]:
    book = json.loads((HERE / "book.json").read_text(encoding="utf-8"))
    dims = read_json(root / "chapters" / "ch03" / "dimensions.json")
    sets, problems = datasets(root, slim)
    run_list = runs(root, sets)
    if not include_private:
        sets = [d for d in sets if not d["private"]]
        run_list, problems = [], []
    fakes = fake_layer(sets)
    if demo:
        demo_sets, _ = datasets(demo, slim)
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
            "problems": problems,
            "runs": run_list,
            "fake": fakes,
            "research": research(root),
        }
    )
