"""Generation and LLM-as-judge calls.

Model routing: a bare Claude ID (e.g. ``claude-opus-5-5``) goes through the Anthropic SDK;
any ``provider/model`` string (e.g. ``openai/gpt-5``, ``gemini/gemini-2.5-pro``,
``ollama/llama3``) goes through LiteLLM. Provider API keys are read from ``.env``.
"""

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


def uses_litellm(model: str) -> bool:
    """True for LiteLLM-style ``provider/model`` strings."""
    return "/" in model


def _litellm_call(
    prompt: str,
    *,
    system: str | None,
    model: str,
    effort: str,
    max_tokens: int,
    response_format: type[BaseModel] | None = None,
) -> str:
    import litellm  # imported lazily: slow import, only needed for non-Claude models

    messages = [{"role": "system", "content": system}] if system else []
    messages.append({"role": "user", "content": prompt})
    # Only send effort to reasoning models: some providers (e.g. Ollama) reject it otherwise.
    extra = {"reasoning_effort": effort} if litellm.supports_reasoning(model=model) else {}
    resp = litellm.completion(
        model=model,
        messages=messages,
        max_tokens=max_tokens,
        response_format=response_format,
        drop_params=True,  # silently skip other params a provider doesn't support
        **extra,
    )
    choice = resp.choices[0]
    if choice.finish_reason == "content_filter":
        raise RuntimeError(f"{model} refused (content_filter)")
    return choice.message.content or ""


def complete(
    prompt: str,
    *,
    system: str | None = None,
    model: str = DEFAULT_MODEL,
    effort: str = "medium",
    max_tokens: int = 16000,
) -> str:
    """Single-turn text generation. On Claude, server-side refusal fallback is enabled."""
    if uses_litellm(model):
        return _litellm_call(
            prompt, system=system, model=model, effort=effort, max_tokens=max_tokens
        )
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
    if uses_litellm(model):
        raw = _litellm_call(
            prompt,
            system=system,
            model=model,
            effort=effort,
            max_tokens=max_tokens,
            response_format=schema,
        )
        return schema.model_validate_json(raw)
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
