"""Metrics for validating LLM judges against human labels and estimating true pass rates."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np


@dataclass(frozen=True)
class Agreement:
    tp: int
    fp: int
    tn: int
    fn: int

    @property
    def n(self) -> int:
        return self.tp + self.fp + self.tn + self.fn

    @property
    def tpr(self) -> float:
        """Sensitivity: P(judge=pass | human=pass)."""
        return self.tp / (self.tp + self.fn) if (self.tp + self.fn) else float("nan")

    @property
    def tnr(self) -> float:
        """Specificity: P(judge=fail | human=fail)."""
        return self.tn / (self.tn + self.fp) if (self.tn + self.fp) else float("nan")

    @property
    def accuracy(self) -> float:
        return (self.tp + self.tn) / self.n if self.n else float("nan")

    @property
    def kappa(self) -> float:
        """Cohen's kappa between judge and human."""
        n = self.n
        if not n:
            return float("nan")
        po = self.accuracy
        p_yes = ((self.tp + self.fp) / n) * ((self.tp + self.fn) / n)
        p_no = ((self.tn + self.fn) / n) * ((self.tn + self.fp) / n)
        pe = p_yes + p_no
        return (po - pe) / (1 - pe) if pe != 1 else float("nan")


def agreement(human: Sequence[bool], judge: Sequence[bool]) -> Agreement:
    h, j = np.asarray(human, bool), np.asarray(judge, bool)
    if h.shape != j.shape:
        raise ValueError("human and judge labels must be the same length")
    return Agreement(
        tp=int(np.sum(h & j)),
        fp=int(np.sum(~h & j)),
        tn=int(np.sum(~h & ~j)),
        fn=int(np.sum(h & ~j)),
    )


def corrected_pass_rate(observed: float, tpr: float, tnr: float) -> float:
    """Rogan-Gladen correction of a judge-observed pass rate for judge error, clipped to [0, 1]."""
    denom = tpr + tnr - 1
    if denom <= 0:
        raise ValueError("judge is no better than chance (TPR + TNR <= 1)")
    return float(np.clip((observed + tnr - 1) / denom, 0.0, 1.0))


def bootstrap_corrected_pass_rate(
    human: Sequence[bool],
    judge_on_labeled: Sequence[bool],
    judge_on_unlabeled: Sequence[bool],
    n_boot: int = 2000,
    alpha: float = 0.05,
    seed: int = 0,
) -> tuple[float, float, float]:
    """Point estimate and (1-alpha) CI for the true pass rate on unlabeled traces."""
    rng = np.random.default_rng(seed)
    h, jl, ju = (np.asarray(x, bool) for x in (human, judge_on_labeled, judge_on_unlabeled))
    a = agreement(h, jl)
    point = corrected_pass_rate(ju.mean(), a.tpr, a.tnr)
    est = []
    for _ in range(n_boot):
        i = rng.integers(0, len(h), len(h))
        k = rng.integers(0, len(ju), len(ju))
        b = agreement(h[i], jl[i])
        try:
            est.append(corrected_pass_rate(ju[k].mean(), b.tpr, b.tnr))
        except ValueError:
            continue
    lo, hi = np.quantile(est, [alpha / 2, 1 - alpha / 2])
    return point, float(lo), float(hi)
