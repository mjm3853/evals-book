import pytest

from evals_book.annotation import (
    known_modes,
    load_annotations,
    pending,
    save_annotations,
    summary,
)

ANN = {
    "1": {"id": "1", "passed": True, "note": "fine", "failure_modes": []},
    "2": {"id": "2", "passed": False, "note": "x", "failure_modes": ["hallucination"]},
    "3": {"id": "3", "passed": False, "note": "y", "failure_modes": ["hallucination", "tone"]},
    "4": {"id": "4", "passed": False, "note": "z", "failure_modes": []},
}


def test_round_trip(tmp_path):
    p = tmp_path / "ann.jsonl"
    save_annotations(ANN, p)
    assert load_annotations(p) == ANN
    assert load_annotations(tmp_path / "missing.jsonl") == {}


def test_pending_keeps_order_and_skips_done():
    traces = [{"id": i} for i in [5, 1, 6, 2]]
    assert [t["id"] for t in pending(traces, ANN)] == [5, 6]


def test_known_modes_most_common_first():
    assert known_modes(ANN) == ["hallucination", "tone"]


def test_summary():
    s = summary(ANN)
    assert s["n"] == 4
    assert s["pass_rate"] == pytest.approx(0.25)
    assert s["n_failed"] == 3
    assert s["uncoded_failures"] == 1
    assert s["modes"]["hallucination"] == {"count": 2, "share_of_failures": pytest.approx(2 / 3)}


def test_failure_matrix_with_dimensions():
    from evals_book.annotation import failure_matrix

    traces = [{"id": i, "tuple": {"persona": "a" if i in "12" else "b"}} for i in "1234"]
    df = failure_matrix(ANN, traces).set_index("id")
    assert list(df.columns) == ["passed", "hallucination", "tone", "persona"]
    assert df.loc["3", "hallucination"] == 1 and df.loc["3", "tone"] == 1
    assert df.loc["1", "hallucination"] == 0
    assert df.groupby("persona")["passed"].mean().to_dict() == {"a": 0.5, "b": 0.0}
