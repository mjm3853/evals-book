"""Thin wrapper around the Anthropic SDK for generation and LLM-as-judge calls."""

from __future__ import annotations

import os
from functools import lru_cache

import anthropic
from dotenv import load_dotenv
from pydantic import BaseModel

load_dotenv()

DEFAULT_MODEL = os.getenv("EVALS_MODEL", "claude-opus-5-5")
JUDGE_MODEL = os.getenv("EVALS_JUDGE_MODEL", "claude-opus-5-5")


@lru_cache(maxsize=1)
def client() -> anthropic.Anthropic:
    # Picks up ANTHROPIC_API_KEY or an `ant auth login` profile automatically.
    return anthropic.Anthropic()


def complete(
    prompt: str,
    *,
    system: str | None = None,
    model: str = DEFAULT_MODEL,
    effort: str = "medium",
    max_tokens: int = 16000,
) -> str:
    """Single-turn text generation. Server-side refusal fallback is enabled."""
    kwargs = {"system": system} if system else {}
    resp = client().beta.messages.create(
        model=model,
        max_tokens=max_tokens,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        output_config={"effort": effort},
        messages=[{"role": "user", "content": prompt}],
        **kwargs,
    )
    if resp.stop_reason == "refusal":
        raise RuntimeError(f"Model refused: {resp.stop_details}")
    return "".join(b.text for b in resp.content if b.type == "text")


def judge[T: BaseModel](
    prompt: str,
    schema: type[T],
    *,
    system: str | None = None,
    model: str = JUDGE_MODEL,
    effort: str = "medium",
    max_tokens: int = 16000,
) -> T:
    """LLM-as-judge call that returns a validated pydantic object (structured outputs)."""
    kwargs = {"system": system} if system else {}
    resp = client().messages.parse(
        model=model,
        max_tokens=max_tokens,
        output_config={"effort": effort},
        messages=[{"role": "user", "content": prompt}],
        output_format=schema,
        **kwargs,
    )
    if resp.stop_reason == "refusal":
        raise RuntimeError(f"Judge refused: {resp.stop_details}")
    return resp.parsed_output
