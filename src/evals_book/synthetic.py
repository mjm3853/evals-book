"""Synthetic query generation: dimensions -> tuples -> natural-language queries.

Dimensions are the axes along which real user queries vary (e.g. intent, persona, scenario).
A tuple picks one value per dimension; an LLM then turns each tuple into a realistic query.
Generating tuples first, then queries, keeps coverage of the space deliberate instead of
leaving it to whatever the LLM happens to produce.

Queries are written in batches: when the model writes each one in isolation it falls back on
the most typical phrasing for a persona, so every "frustrated customer" opens the same way.
Seeing the whole batch lets it vary openers, length and details on purpose.
"""

from __future__ import annotations

import itertools
import random
import re
from collections import Counter, defaultdict

from pydantic import BaseModel

from . import llm


def sample_tuples(
    dimensions: dict[str, list[str]],
    n: int,
    seed: int = 0,
    stratify_by: str | None = None,
) -> list[dict[str, str]]:
    """Up to n distinct tuples from the full cross product.

    With ``stratify_by``, values of that dimension are taken in turn, so each value gets as
    close to n / len(values) tuples as possible; otherwise sampling is uniform.
    """
    names = list(dimensions)
    rng = random.Random(seed)
    combos = [
        dict(zip(names, c, strict=True)) for c in itertools.product(*(dimensions[d] for d in names))
    ]
    if stratify_by is None:
        return rng.sample(combos, min(n, len(combos)))

    groups: dict[str, list[dict]] = defaultdict(list)
    for c in combos:
        groups[c[stratify_by]].append(c)
    for g in groups.values():
        rng.shuffle(g)
    order = list(dimensions[stratify_by])
    rng.shuffle(order)
    picked: list[dict] = []
    for round_ in itertools.count():
        live = [v for v in order if round_ < len(groups[v])]
        if not live or len(picked) >= n:
            break
        picked.extend(groups[v][round_] for v in live)
    picked = picked[:n]
    rng.shuffle(picked)
    return picked


class _Batch(BaseModel):
    queries: list[str]


DIVERSITY_RULES = """\
Make the batch read like it came from many different real people:
- No two messages may start with the same three words. Vary openers: some start mid-thought,
  some with a question, some with context, some with no greeting at all.
- Vary length from a few words to a short paragraph, and vary punctuation, capitalization
  and typos to fit each persona.
- Express each persona differently each time: frustration can be sarcastic, curt, polite but
  firm, or rambling; don't reuse stock phrases like "this is the third time".
- Use different specific details in each message (book titles, authors, amounts, dates,
  occasions). Don't repeat a title or occasion within the batch."""


def tuples_to_queries(
    tuples: list[dict[str, str]],
    app_description: str,
    batch_size: int = 15,
    model: str | None = None,
) -> list[str]:
    """One realistic user message per tuple, written in batches so they differ from each other."""
    kwargs = {"model": model} if model else {}
    out: list[str] = []
    for start in range(0, len(tuples), batch_size):
        batch = tuples[start : start + batch_size]
        specs = "\n".join(
            f"{i}. " + "; ".join(f"{k}: {v}" for k, v in t.items()) for i, t in enumerate(batch, 1)
        )
        previous = (
            "\n\nMessages already written in earlier batches (don't echo their openers or "
            "details):\n" + "\n".join(f"- {q}" for q in out)
            if out
            else ""
        )
        prompt = (
            f"You are writing test inputs for this application:\n{app_description}\n\n"
            f"Write exactly {len(batch)} messages, one per spec below and in the same order. "
            "Each must match every attribute of its spec and read like something a real user "
            f"would actually type.\n\n{DIVERSITY_RULES}\n\nSpecs:\n{specs}{previous}"
        )
        result = llm.judge(prompt, _Batch, effort="medium", **kwargs)
        if len(result.queries) != len(batch):
            raise ValueError(f"expected {len(batch)} queries, got {len(result.queries)}")
        out.extend(q.strip() for q in result.queries)
    return out


def opener_repetition(queries: list[str], n_words: int = 3) -> float:
    """Share of queries whose first n words (lowercased) also open another query."""
    openers = [" ".join(re.findall(r"[a-z0-9']+", q.lower())[:n_words]) for q in queries]
    counts = Counter(openers)
    return sum(1 for o in openers if counts[o] > 1) / len(openers) if openers else 0.0
