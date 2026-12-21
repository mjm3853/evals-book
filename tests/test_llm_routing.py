from types import SimpleNamespace

import litellm
import pytest
from pydantic import BaseModel

from evals_book import llm


class Verdict(BaseModel):
    reasoning: str
    passed: bool


def _fake_litellm(content: str, finish_reason: str = "stop", calls: list | None = None):
    def fake_completion(**kwargs):
        if calls is not None:
            calls.append(kwargs)
        msg = SimpleNamespace(content=content)
        return SimpleNamespace(choices=[SimpleNamespace(message=msg, finish_reason=finish_reason)])

    return fake_completion


def _no_anthropic():
    raise AssertionError("Anthropic SDK should not be used for provider/model strings")


@pytest.mark.parametrize(
    ("model", "expected"),
    [("claude-opus-5-5", False), ("openai/gpt-5", True), ("anthropic/claude-opus-5-5", True)],
)
def test_uses_litellm(model, expected):
    assert llm.uses_litellm(model) is expected


def test_complete_routes_to_litellm(monkeypatch):
    calls: list = []
    monkeypatch.setattr(litellm, "completion", _fake_litellm("hi", calls=calls))
    monkeypatch.setattr(llm, "client", _no_anthropic)

    out = llm.complete("say hi", system="be brief", model="openai/gpt-5")

    assert out == "hi"
    assert calls[0]["model"] == "openai/gpt-5"
    assert calls[0]["messages"][0] == {"role": "system", "content": "be brief"}
    assert calls[0]["response_format"] is None


def test_judge_routes_to_litellm_and_validates(monkeypatch):
    calls: list = []
    payload = '{"reasoning": "ok", "passed": true}'
    monkeypatch.setattr(litellm, "completion", _fake_litellm(payload, calls=calls))
    monkeypatch.setattr(llm, "client", _no_anthropic)

    v = llm.judge("grade this", Verdict, model="gemini/gemini-2.5-pro")

    assert v == Verdict(reasoning="ok", passed=True)
    assert calls[0]["response_format"] is Verdict


def test_litellm_content_filter_raises(monkeypatch):
    monkeypatch.setattr(litellm, "completion", _fake_litellm("", finish_reason="content_filter"))
    with pytest.raises(RuntimeError):
        llm.complete("x", model="openai/gpt-5")


def test_claude_id_uses_anthropic_sdk(monkeypatch):
    def fail(**_):
        raise AssertionError("LiteLLM should not be used for bare Claude IDs")

    monkeypatch.setattr(litellm, "completion", fail)
    resp = SimpleNamespace(
        stop_reason="end_turn", content=[SimpleNamespace(type="text", text="from claude")]
    )
    fake = SimpleNamespace(beta=SimpleNamespace(messages=SimpleNamespace(create=lambda **_: resp)))
    monkeypatch.setattr(llm, "client", lambda: fake)

    assert llm.complete("x", model="claude-opus-5-5") == "from claude"


@pytest.mark.parametrize(
    ("model", "sends_effort"), [("openai/gpt-5", True), ("ollama_chat/llama3.1:8b", False)]
)
def test_reasoning_effort_only_for_reasoning_models(monkeypatch, model, sends_effort):
    calls: list = []
    monkeypatch.setattr(litellm, "completion", _fake_litellm("hi", calls=calls))
    llm.complete("x", model=model, effort="low")
    assert ("reasoning_effort" in calls[0]) is sends_effort
