import io
import json
import threading
import urllib.error
import urllib.request

import pytest

from evals_book import findings
from evals_book.command_center.server import make_server
from evals_book.data import write_jsonl

GOOD = {"claim": "Replies promise refunds", "evidence": [{"id": "1", "quote": "full  refund"}]}


@pytest.fixture
def traces(tmp_path):
    rows = [{"id": str(i), "input": f"q{i}", "output": f"SECRET {i}: a full\nrefund", "tuple": {"a": i % 2}}
            for i in range(4)]  # fmt: skip
    path = write_jsonl(rows, tmp_path / "data/raw/t.jsonl")
    write_jsonl([{"id": "1", "passed": False}], tmp_path / "data/raw/t.annotations.jsonl")
    return path


def test_findings_that_cannot_be_checked_are_refused(traces):
    bad = [
        {**GOOD, "evidence": [{"id": "1", "quote": "half refund"}]},
        {**GOOD, "evidence": [{"id": "9", "quote": "refund"}]},
        {**GOOD, "passed": False},
        {**GOOD, "claim": "x" * 500},
        {**GOOD, "checked": 50},
        {"claim": "No evidence"},
    ]
    ids, refused = findings.add(traces, [*bad, GOOD, GOOD])
    assert len(ids) == 1 and len(refused) == 7
    assert "labels belong to the reader" in refused[2] and "already added" in refused[6]


def test_review_and_export(traces, capsys, monkeypatch):
    (fid,), _ = findings.add(traces, [GOOD])
    assert findings.report(findings.open_set(traces))["undecided"] == 1
    findings.review(traces, fid, "dismiss")
    findings.review(traces, fid, "keep")
    findings.main(["export", str(traces)])
    text = capsys.readouterr().out
    assert "Replies promise refunds" in text and "0 of 1 labeled traces pass" in text
    assert "full refund" not in text  # quotes leave only when asked for
    findings.main(["export", str(traces), "--include-text"])
    assert "full refund" in capsys.readouterr().out
    # If the trace changes, a finding that rested on it says so instead of standing.
    write_jsonl([{"id": "1", "input": "q", "output": "other"}], traces)
    assert "no longer checks out" in findings.markdown(findings.report(findings.open_set(traces)))


def test_agents_read_a_small_brief_and_pages(traces, capsys, monkeypatch):
    findings.main(["brief", str(traces)])
    b = json.loads(capsys.readouterr().out)
    assert b["numbers"]["labeled"] == 1 and b["dimensions"]["a"]["n_values"] == 2
    findings.main(["traces", str(traces), "--where", "a=1", "--limit", "1"])
    out = capsys.readouterr()
    assert json.loads(out.out)["id"] == "1" and "1 of 2 matching traces" in out.err
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(GOOD)))
    with pytest.raises(SystemExit) as e:
        findings.main(["add", str(traces)])
    assert e.value.code == 0
    findings.main(["guide", str(traces)])
    assert str(traces) in capsys.readouterr().out


def test_only_the_page_can_save_a_review(traces):
    (fid,), _ = findings.add(traces, [GOOD])
    server = make_server(traces.parents[2], 0)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}"

    def post(origin, name="data/raw/t.jsonl"):
        body = json.dumps({"set": name, "id": fid, "decision": "keep"}).encode()
        head = {"Content-Type": "application/json", **({"Origin": origin} if origin else {})}
        try:
            req = urllib.request.Request(base + "/api/review", body, head)
            return urllib.request.urlopen(req, timeout=10).status
        except urllib.error.HTTPError as e:
            return e.code

    try:
        assert post(None) == post("http://evil.example") == 403
        assert post(base, "../../t.jsonl") == 404
        assert not findings.reviews_path(traces).exists()
        assert post(base) == 200
        assert findings.open_set(traces)["findings"][0]["decision"] == "keep"
        with urllib.request.urlopen(f"{base}/api/trace?set=data/raw/t.jsonl&id=2") as r:
            assert json.load(r)["output"].startswith("SECRET 2")
    finally:
        server.shutdown()
        server.server_close()


def test_prereview_marks_passages_and_refuses_bad_ones(traces):
    rows = [
        {"basis": "Refunds within 30 days"},
        {"id": "1", "by": "m", "flags": []},
        {"id": "2", "by": "m", "flags": [{"quote": "SECRET 2", "why": "Check this"}]},
        {"id": "2", "flags": [{"quote": "not in the trace", "why": "x"}]},
        {"id": "2", "flags": [], "passed": False},
        {"id": "nope", "flags": []},
    ]
    ids, refused = findings.prereview(traces, rows)
    assert ids == ["1", "2"]
    assert len(refused) == 3
    got = findings.open_set(traces)["prereview"]
    assert got["basis"] == "Refunds within 30 days"
    assert got["traces"]["1"]["flags"] == []
    assert got["traces"]["2"]["flags"] == [{"quote": "SECRET 2", "why": "Check this"}]
