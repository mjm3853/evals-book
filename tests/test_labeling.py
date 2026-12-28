import json
import threading
import urllib.error
import urllib.request

import pytest

from evals_book.annotation import load_annotations, put_annotation
from evals_book.command_center.server import make_server


@pytest.fixture
def post(tmp_path):
    folder = tmp_path / "data" / "raw"
    folder.mkdir(parents=True)
    rows = [{"id": i, "input": f"q{i}", "output": f"a{i}"} for i in (1, 2)]
    (folder / "t.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows))
    server = make_server(tmp_path, 0)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}"

    def send(label, trace="1", origin=base):
        body = json.dumps({"set": "data/raw/t.jsonl", "id": trace, "label": label}).encode()
        head = {"Content-Type": "application/json", "Origin": origin}
        try:
            req = urllib.request.Request(base + "/api/label", body, head)
            return urllib.request.urlopen(req, timeout=10).status
        except urllib.error.HTTPError as e:
            return e.code

    send.file = folder / "t.annotations.jsonl"
    yield send
    server.shutdown()
    server.server_close()


def test_label_change_and_undo(post):
    fail = {"passed": False, "note": " made it up ", "failure_modes": ["Made Up", "made_up"]}
    assert post(fail) == 200
    assert load_annotations(post.file) == {
        "1": {"id": "1", "passed": False, "note": "made it up", "failure_modes": ["made_up"]}
    }
    assert post({"passed": True, "note": ""}) == 200
    assert load_annotations(post.file)["1"]["passed"] is True
    assert len(post.file.read_text().splitlines()) == 1
    assert post(None) == 200
    assert load_annotations(post.file) == {}


def test_bad_labels_are_refused(post):
    ok = {"passed": True, "note": ""}
    assert post(ok, origin="http://evil.example") == 403
    assert post(ok, trace="nope") == 400
    assert post({"passed": "false", "note": ""}) == 400
    assert not post.file.exists()


def test_one_label_leaves_other_lines_alone(tmp_path):
    path = tmp_path / "a.jsonl"
    path.write_text('{"id": 1, "passed": true, "by": "me"}\nnot json\n{"id": 2, "passed": true}\n')
    put_annotation(path, "1", {"passed": False, "note": "n", "failure_modes": []})
    first, broken, last = path.read_text().splitlines()
    assert json.loads(first) == {
        "id": 1, "passed": False, "by": "me", "note": "n", "failure_modes": [],
    }  # fmt: skip
    assert (broken, json.loads(last)) == ("not json", {"id": 2, "passed": True})
