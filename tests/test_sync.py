import json
import subprocess
import threading

import pytest

from evals_book.annotation import load_annotations, put_annotation
from evals_book.command_center.sync import Sync


def git(folder, *args):
    subprocess.run(["git", "-C", str(folder), *args], check=True, capture_output=True)


@pytest.fixture
def pair(tmp_path, monkeypatch):
    for who in ("AUTHOR", "COMMITTER"):
        monkeypatch.setenv(f"GIT_{who}_NAME", "t")
        monkeypatch.setenv(f"GIT_{who}_EMAIL", "t@example.com")
    git(tmp_path, "init", "-q", "--bare", "-b", "main", "hub")
    a, b = tmp_path / "a", tmp_path / "b"
    git(tmp_path, "clone", "-q", "hub", "a")
    git(a, "checkout", "-q", "-B", "main")
    (a / ".gitattributes").write_text("*.annotations.jsonl merge=union\n")
    (a / "t.jsonl").write_text('{"id": "1"}\n{"id": "2"}\n')
    git(a, "add", "-A")
    git(a, "commit", "-qm", "start")
    git(a, "push", "-q", "-u", "origin", "main")
    git(tmp_path, "clone", "-q", "hub", "b")
    return a, b


def label(folder, trace, passed):
    row = {"passed": passed, "note": "", "failure_modes": []}
    put_annotation(folder / "t.annotations.jsonl", trace, row)


def test_labels_made_on_two_computers_meet(pair):
    a, b = pair
    one, two = Sync(a, threading.Lock()), Sync(b, threading.Lock())
    label(a, "1", True)
    label(b, "1", False)
    label(b, "2", False)
    for s in (one, two, one):
        s.once()
        assert s.problem == ""
    seen = [load_annotations(f / "t.annotations.jsonl") for f in pair]
    assert seen[0] == seen[1]
    assert set(seen[0]) == {"1", "2"}


def test_a_failed_sync_keeps_both_versions(pair):
    a, b = pair
    one, two = Sync(a, threading.Lock()), Sync(b, threading.Lock())
    for folder, text in ((a, "A"), (b, "B")):
        (folder / "t.jsonl").write_text(json.dumps({"id": text}) + "\n")
    one.once()
    two.once()
    assert two.problem
    assert json.loads((b / "t.jsonl").read_text()) == {"id": "B"}
    assert not (b / ".git" / "MERGE_HEAD").exists()


def test_a_plain_folder_is_left_alone(tmp_path):
    git(tmp_path, "init", "-q")
    raw = tmp_path / "data" / "raw"
    raw.mkdir(parents=True)
    assert not Sync(raw, threading.Lock()).on
