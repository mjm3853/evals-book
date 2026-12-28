import json
import shutil
import threading
import urllib.error
import urllib.request

import pytest

from evals_book.command_center import demo
from evals_book.command_center.server import export, make_server
from evals_book.command_center.state import collect, judge_check, parse_notes, read_rows
from evals_book.data import ROOT, write_jsonl


@pytest.fixture
def repo(tmp_path):
    """A small copy of the repo's layout with one private, partly labeled trace set."""
    shutil.copytree(ROOT / "chapters", tmp_path / "chapters")
    traces = [{"id": f"g{i}", "tuple": {"intent": "x"}, "input": f"q{i}", "output": "SECRET"}
              for i in range(3)]  # fmt: skip
    write_jsonl(traces, tmp_path / "data/raw/mine.jsonl")
    write_jsonl(
        [{"id": "g0", "passed": False, "note": "wrong", "failure_modes": ["made_up"]}],
        tmp_path / "data/raw/mine.annotations.jsonl",
    )
    write_jsonl([{"id": "t1", "input": "hi", "output": "yo"}], tmp_path / "data/ch03/sample.jsonl")
    write_jsonl([{"word": "not a trace"}], tmp_path / "data/other.jsonl")
    return tmp_path


def get(url, host=None):
    req = urllib.request.Request(url, headers={"Host": host} if host else {})
    with urllib.request.urlopen(req, timeout=10) as r:
        return r.read().decode()


def test_collect_pairs_traces_with_annotations(repo):
    sets = {d["name"]: d for d in collect(repo)["datasets"]}
    assert set(sets) == {"mine", "sample"}
    assert sets["mine"]["private"] and not sets["sample"]["private"]
    assert sets["mine"]["annotations"][0]["failure_modes"] == ["made_up"]
    assert sets["sample"]["annotations"] == []


def test_half_written_line_is_skipped(tmp_path):
    p = tmp_path / "a.jsonl"
    p.write_text('{"id": 1, "passed": true}\n{"id": 2, "pas')
    assert read_rows(p) == ([{"id": 1, "passed": True}], 1)


def test_book_matches_chapter_checklists():
    """book.json holds the same section titles, in order, as every notes.md."""
    for ch in collect(ROOT)["chapters"]:
        notes = parse_notes((ROOT / f"chapters/ch{ch['n']:02d}/notes.md").read_text())
        assert list(notes["done"]) == [s["title"] for s in ch["sections"]], ch["n"]


def test_concepts_point_at_real_sections_and_files():
    state = collect(ROOT)
    sections = {(c["n"], s["title"]) for c in state["chapters"] for s in c["sections"]}
    ids = {c["id"] for c in state["concepts"]}
    assert len(ids) == len(state["concepts"])
    for c in state["concepts"]:
        assert (c["ch"], c["section"]) in sections, c["id"]
        assert set(c["see"]) <= ids, c["id"]
        assert c["code"] is None or (ROOT / c["code"]).exists(), c["id"]


def test_notes_ticks_text_and_log():
    text = (
        "# T\n\n## Sections\n\n- [x] One\n- [ ] Two\n\n## Key ideas\n\nRead traces.\n\n## Terms\n\n"
        "## Exercise log\n\n| Date | What I did | Data | Result / takeaway |\n|---|---|---|---|\n"
        "| 2026-01-02 | Labeled | v2 | 60% pass |\n"
    )
    n = parse_notes(text)
    assert n["done"] == {"One": True, "Two": False}
    assert n["notes"] == {"Key ideas": "Read traces."} and n["words"] == 2
    assert n["log"] == [
        {"date": "2026-01-02", "what": "Labeled", "data": "v2", "result": "60% pass"}
    ]


def test_judge_check_joins_labels_and_corrects():
    human = {str(i): i < 30 for i in range(50)}
    rows = [{"id": str(i), "passed": i < 27 or i >= 46} for i in range(50)]
    rows += [{"id": f"u{i}", "passed": i < 60} for i in range(100)]
    j = judge_check(rows, human)
    assert (j["tp"], j["fn"], j["tn"], j["fp"]) == (27, 3, 16, 4)
    assert j["n_unlabeled"] == 100 and j["observed"] == pytest.approx(0.6)
    # (0.6 + 0.8 - 1) / (0.9 + 0.8 - 1)
    assert j["corrected"]["point"] == pytest.approx(0.4 / 0.7)
    assert judge_check([{"id": "z", "passed": True}], human) is None


def test_judge_without_both_labels_has_no_correction():
    j = judge_check([{"passed": True, "human_passed": True}, {"passed": True}], {})
    assert j["corrected"] is None


def test_export_leaves_out_private_data_by_default(repo, tmp_path):
    out = tmp_path / "out.html"
    html = export(repo, out).read_text()
    assert "SECRET" not in html and "mine.jsonl" not in html
    assert "SECRET" in export(repo, out, include_private=True).read_text()


def test_export_escapes_markup_in_traces(repo, tmp_path):
    evil = [{"id": "e", "input": "</script><script>alert(1)</script>"}]
    write_jsonl(evil, repo / "data/ch03/evil.jsonl")
    assert "</script><script>alert" not in export(repo, tmp_path / "o.html").read_text()


def test_demo_is_marked_and_labeled(repo, tmp_path):
    state = collect(repo, demo=demo.write(tmp_path / "demo"))
    ferry = next(d for d in state["datasets"] if d.get("demo"))
    assert len(ferry["traces"]) == 36 and len(ferry["annotations"]) == 32
    judges = [r["judge"] for r in state["runs"] if r.get("demo") and r["judge"]]
    assert len(judges) == 3 and all(j["corrected"] for j in judges)


def test_fake_labels_stay_in_memory_and_apart(repo):
    before = {p: p.read_bytes() for p in repo.rglob("*") if p.is_file()}
    state = collect(repo)
    assert {p: p.read_bytes() for p in repo.rglob("*") if p.is_file()} == before
    path = "data/raw/mine.jsonl"
    mine = next(d for d in state["datasets"] if d["path"] == path)
    assert mine["annotations"][0]["note"] == "wrong" and state["runs"] == []
    assert all("fake" in m for a in state["fake"]["annotations"][path] for m in a["failure_modes"])
    assert all(r["fake"] for r in state["fake"]["runs"])
    assert collect(repo)["fake"] == state["fake"]
    assert path not in collect(repo, include_private=False)["fake"]["annotations"]


def test_server_reads_live_and_refuses_other_hosts(repo):
    server = make_server(repo, 0)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}"
    try:
        assert "views/10-overview.js" in get(base + "/")
        first = json.loads(get(base + "/api/state"))
        again = json.loads(get(f"{base}/api/state?since={first['fingerprint']}"))
        assert again["unchanged"]
        write_jsonl(
            [{"id": f"g{i}", "passed": True, "note": ""} for i in range(2)],
            repo / "data/raw/mine.annotations.jsonl",
        )
        new = json.loads(get(f"{base}/api/state?since={first['fingerprint']}"))
        mine = next(d for d in new["datasets"] if d["name"] == "mine")
        assert len(mine["annotations"]) == 2
        for path, host, code in (
            ("/api/state", "evil.example", 403),
            ("/../state.py", None, 404),
            ("/%2e%2e/state.py", None, 404),
        ):
            with pytest.raises(urllib.error.HTTPError) as e:
                get(base + path, host)
            assert e.value.code == code
    finally:
        server.shutdown()
        server.server_close()


def test_research_topics(repo):
    base = repo / "research"
    for name in ("tools", "_template"):
        (base / name).mkdir(parents=True)
        (base / name / "README.md").write_text(
            "---\ntitle: Tools: a review\nstatus: done\nchapters: [3, 5]\n---\n\n# Tools\n\nBody\n"
        )
    (base / "README.md").write_text("# Research\n")
    (base / "tools" / "report.md").write_text("# Full\n")
    r = collect(repo)["research"]
    assert r["overview"] == "# Research\n"
    (topic,) = r["topics"]
    assert (topic["slug"], topic["title"], topic["chapters"]) == (
        "tools",
        "Tools: a review",
        [3, 5],
    )
    assert topic["meta"] == {"status": "done"}
    assert topic["summary"].strip().startswith("# Tools") and topic["report"] == "# Full\n"


def test_no_research_folder(repo):
    assert collect(repo)["research"] == {"overview": "", "topics": []}


def test_messy_files_are_reported_not_fatal(repo):
    raw = repo / "data/raw"
    (raw / "deep.jsonl").write_text(
        '{"id":"d","input":"q","output":' + "[" * 5000 + "]" * 5000 + '}\n{"id":"e","input":"q"}'
    )
    (raw / "folder.jsonl").mkdir()
    (raw / "gone.jsonl").symlink_to("/nowhere")
    (raw / "half.json").write_bytes(b"\x00\x93 not json")
    (raw / "wide.jsonl").write_bytes('{"input": "é", "output": "a"}'.encode("utf-16"))
    write_jsonl(
        [{"id": "0", "input": "q", "output": "a"}, {"id": 0, "input": "q", "output": "b"}],
        raw / "twice.jsonl",
    )
    write_jsonl(
        [
            {"id": "0", "passed": "false", "failure_modes": "Made up"},
            {"id": "0 (2)", "passed": None},
            {"id": "ghost", "passed": False, "failure_modes": ["made_up"]},
        ],
        raw / "twice.annotations.jsonl",
    )
    state = collect(repo, slim=True)
    sets = {d["name"]: d for d in state["datasets"]}
    assert len(state["problems"]) == 1 and "half.json" in state["problems"][0]
    assert [t["id"] for t in sets["deep"]["traces"]] == ["e"] and sets["deep"]["health"]
    assert sets["wide"]["traces"][0] == {"input": "é", "output": "a", "id": "line-1"}
    twice = sets["twice"]
    assert [t["id"] for t in twice["traces"]] == ["0", "0 (2)"]
    # bool("false") is True; a failure must never be read as a pass.
    assert twice["annotations"][0]["passed"] is False
    assert twice["counts"] == {"pass": 0, "fail": 1}
    said = " ".join(h["text"] for h in twice["health"])
    for words in ("could not be read as pass or fail", "ghost", "share", "Made up, made_up"):
        assert words in said


def test_large_sets_are_trimmed_but_counted_whole(repo):
    rows = [{"id": i, "input": f"q{i}", "output": "w" * 9000} for i in range(3000)]
    write_jsonl(rows, repo / "data/raw/big.jsonl")
    write_jsonl(
        [{"id": i, "passed": i % 2 == 0} for i in range(2500)],
        repo / "data/raw/big.annotations.jsonl",
    )
    big = next(d for d in collect(repo, slim=True)["datasets"] if d["name"] == "big")
    assert len(big["traces"]) == 2000 and big["total"] == 3000
    assert big["counts"] == {"pass": 1250, "fail": 1250}
    assert big["traces"][-1]["id"] == "2999"  # some unlabeled ones are always there to read
    assert len(big["traces"][0]["output"]) < 4000 and big["traces"][0]["more"]
