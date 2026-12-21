import math

import pytest

from evals_book.data import split
from evals_book.metrics import (
    agreement,
    bootstrap_corrected_pass_rate,
    corrected_pass_rate,
)


def test_agreement_counts_and_rates():
    human = [True, True, False, False, True]
    judge = [True, False, False, True, True]
    a = agreement(human, judge)
    assert (a.tp, a.fn, a.tn, a.fp) == (2, 1, 1, 1)
    assert a.tpr == pytest.approx(2 / 3)
    assert a.tnr == pytest.approx(1 / 2)
    assert a.accuracy == pytest.approx(3 / 5)


def test_perfect_judge_kappa_is_one():
    labels = [True, False, True, False]
    assert agreement(labels, labels).kappa == pytest.approx(1.0)


def test_corrected_pass_rate_identity_for_perfect_judge():
    assert corrected_pass_rate(0.7, 1.0, 1.0) == pytest.approx(0.7)


def test_corrected_pass_rate_recovers_truth():
    # true rate 0.6, TPR 0.9, TNR 0.8 -> observed = 0.6*0.9 + 0.4*0.2 = 0.62
    assert corrected_pass_rate(0.62, 0.9, 0.8) == pytest.approx(0.6)


def test_chance_judge_raises():
    with pytest.raises(ValueError):
        corrected_pass_rate(0.5, 0.5, 0.5)


def test_bootstrap_ci_brackets_point():
    human = [True] * 40 + [False] * 20
    judge_l = [True] * 36 + [False] * 4 + [False] * 16 + [True] * 4
    judge_u = [True] * 70 + [False] * 30
    point, lo, hi = bootstrap_corrected_pass_rate(human, judge_l, judge_u, n_boot=500)
    assert lo <= point <= hi
    assert not math.isnan(point)


def test_split_partitions_rows():
    rows = [{"i": i} for i in range(10)]
    a, b, c = split(rows)
    assert len(a) + len(b) + len(c) == 10
    assert {r["i"] for r in a + b + c} == set(range(10))
