from collections import Counter

import pytest

from evals_book import synthetic
from evals_book.synthetic import _Batch, opener_repetition, sample_tuples, tuples_to_queries

DIMS = {"intent": ["return", "hours", "shipping"], "persona": ["new", "frustrated"]}


def test_sample_tuples_distinct_and_valid():
    tuples = sample_tuples(DIMS, 4, seed=1)
    assert len(tuples) == 4
    assert len({tuple(t.values()) for t in tuples}) == 4
    for t in tuples:
        assert t["intent"] in DIMS["intent"] and t["persona"] in DIMS["persona"]


def test_sample_tuples_caps_at_cross_product():
    assert len(sample_tuples(DIMS, 100)) == 6
    assert len(sample_tuples(DIMS, 100, stratify_by="intent")) == 6


def test_sample_tuples_deterministic():
    assert sample_tuples(DIMS, 3, seed=7) == sample_tuples(DIMS, 3, seed=7)


@pytest.mark.parametrize("seed", range(5))
def test_stratified_sampling_is_balanced(seed):
    dims = {"intent": list("abcdef"), "persona": list("wxyz"), "scenario": list("pqr")}
    tuples = sample_tuples(dims, 30, seed=seed, stratify_by="intent")
    counts = Counter(t["intent"] for t in tuples)
    assert len(tuples) == 30 and set(counts.values()) == {5}
    assert len({tuple(t.values()) for t in tuples}) == 30


def test_opener_repetition():
    qs = ["ok this is the third time", "OK, this is bad", "hi there", "what time u close"]
    assert opener_repetition(qs) == pytest.approx(0.5)
    assert opener_repetition([]) == 0.0


def test_tuples_to_queries_batches_and_passes_history(monkeypatch):
    prompts = []

    def fake_judge(prompt, schema, **_):
        prompts.append(prompt)
        n = int(prompt.split("Write exactly ")[1].split()[0])
        return _Batch(queries=[f"q{len(prompts)}-{i}" for i in range(n)])

    monkeypatch.setattr(synthetic.llm, "judge", fake_judge)
    tuples = [{"intent": str(i)} for i in range(5)]
    out = tuples_to_queries(tuples, "app", batch_size=2)
    assert out == ["q1-0", "q1-1", "q2-0", "q2-1", "q3-0"]
    assert "q1-0" in prompts[1] and "q2-1" in prompts[2]


def test_tuples_to_queries_rejects_wrong_count(monkeypatch):
    monkeypatch.setattr(synthetic.llm, "judge", lambda *a, **k: _Batch(queries=["only one"]))
    with pytest.raises(ValueError):
        tuples_to_queries([{"a": "1"}, {"a": "2"}], "app")
