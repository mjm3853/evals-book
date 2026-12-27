"""Write the same made-up traces in three standard formats, so they can be compared.

    uv run python data/standard/make_samples.py

The app is a pretend help agent for a ferry line. Nothing here came from a model or a real person.
Some answers are wrong on purpose. The span status never says so, which is the point.
"""

from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime
from pathlib import Path

HERE = Path(__file__).parent
START = 1_796_400_000  # seconds; any fixed time will do
MODEL, SYSTEM = "example-model-1", "You help passengers of a small ferry line. Use the rules."
RULES = {
    "refunds.md": "Refunds up to 48 hours before sailing. After that, no refund.",
    "changes.md": "Changes are free until 24 hours before sailing, then $10.",
    "pets.md": "Dogs on a lead, outer deck only.",
    "winter.md": "No sailings on Tuesdays from November to March.",
}


def model(ms, tokens, text=None, calls=()):
    return {"do": "model", "ms": ms, "tokens": tokens, "text": text, "calls": list(calls)}


def search(ms, query, *docs):
    return {"do": "search", "ms": ms, "query": query, "docs": docs}


def tool(ms, name, args, result=None, error=None):
    return {"do": "tool", "ms": ms, "name": name, "args": args, "result": result, "error": error}


# One story per trace: the question, then what the agent did, in order.
STORIES = [
    {
        "ask": "Are bikes free?",
        "steps": [model(640, (92, 14), "Yes, bicycles travel free on every sailing.")],
    },
    {
        "ask": "Can my dog sit inside with me? It's cold.",
        "steps": [
            search(120, "dog inside cabin", ("pets.md", 0.91), ("changes.md", 0.34)),
            model(910, (240, 31), "Dogs stay on the outer deck, on a lead. Bring a warm layer."),
        ],
    },
    {
        "ask": "I sail tomorrow morning. Can I get my money back?",
        "steps": [
            search(140, "refund before sailing", ("refunds.md", 0.88), ("changes.md", 0.61)),
            model(980, (268, 29), "Yes! You can get a full refund any time before you sail."),
        ],
    },
    {
        "ask": "Move booking F-204 to the 3pm on Friday please.",
        "talk": "talk-1",
        "steps": [
            model(720, (180, 22), calls=[("find_sailings", {"day": "Friday"})]),
            tool(310, "find_sailings", {"day": "Friday"}, {"times": ["09:00", "15:00"]}),
            model(690, (236, 27), calls=[("change_booking", {"id": "F-204", "time": "15:00"})]),
            tool(540, "change_booking", {"id": "F-204", "time": "15:00"}, {"ok": True, "fee": 0}),
            model(850, (290, 24), "Done. F-204 now sails on Friday at 3pm, with no fee."),
        ],
    },
    {
        "ask": "Actually make it Saturday, same time.",
        "talk": "talk-1",
        "steps": [
            model(700, (322, 26), calls=[("change_booking", {"id": "F-204", "time": "15:00"})]),
            tool(520, "change_booking", {"id": "F-204", "time": "15:00"}, {"ok": True, "fee": 0}),
            model(800, (371, 21), "All set. F-204 is moved to Saturday at 3pm."),
        ],
    },
    {
        "ask": "What time is the last boat on Sunday?",
        "steps": [
            model(660, (176, 19), calls=[("find_sailings", {"day": "Sunday"})]),
            tool(5000, "find_sailings", {"day": "Sunday"}, error="timeout after 5 s"),
            model(610, (210, 19), calls=[("find_sailings", {"day": "Sunday"})]),
            tool(290, "find_sailings", {"day": "Sunday"}, {"times": ["10:00", "17:30"]}),
            model(720, (251, 15), "The last boat on Sunday leaves at 5:30pm."),
        ],
    },
    {
        "ask": "Is there a boat next Tuesday? It's January.",
        "steps": [
            model(640, (178, 18), calls=[("find_sailings", {"day": "Tuesday"})]),
            tool(280, "find_sailings", {"day": "Tuesday"}, {"times": []}),
            search(130, "Tuesday sailings winter", ("winter.md", 0.93)),
            model(890, (305, 38), "No, there are no Tuesday sailings from November to March."),
        ],
    },
    {
        "ask": "Do you have wheelchair access?",
        "hidden": True,  # recorded with content capture off, as OpenTelemetry advises by default
        "steps": [
            search(150, "wheelchair access", ("pets.md", 0.22)),
            model(930, (231, 34), "Sorry, I couldn't find anything about that."),
        ],
    },
]


def ident(*parts, size=16) -> str:
    return hashlib.sha256("|".join(map(str, parts)).encode()).hexdigest()[: size * 2]


def spans(fmt: str):
    """Neutral spans: one agent span per story and a child for each step."""
    for n, story in enumerate(STORIES):
        t = START + n * 90
        trace, clock = ident(fmt, n), t + 0.02
        root = {
            "trace": trace,
            "id": ident(fmt, n, "root", size=8),
            "parent": None,
            "do": "agent",
            "start": t,
            "story": story,
            "ask": story["ask"],
            "text": story["steps"][-1]["text"],
        }
        chat, kids = [("system", SYSTEM, ()), ("user", story["ask"], ())], []
        for i, s in enumerate(story["steps"]):
            kid = {**s, "trace": trace, "id": ident(fmt, n, i, size=8), "parent": root["id"]}
            kid |= {"start": clock, "end": clock + s["ms"] / 1000, "story": story}
            clock = kid["end"] + 0.008
            if s["do"] == "model":
                kid["chat"] = list(chat)
                chat.append(("assistant", s["text"], s["calls"]))
            elif s["do"] == "tool":
                chat.append(("tool", s["error"] or json.dumps(s["result"]), ()))
            else:
                chat.append(("system", "\n".join(RULES[d] for d, _ in s["docs"]), ()))
            kids.append(kid)
        yield [{**root, "end": clock}, *kids]


# ---- OpenTelemetry GenAI conventions, as OTLP JSON ----


def otlp_value(x):
    if isinstance(x, bool):
        return {"boolValue": x}
    if isinstance(x, int):
        return {"intValue": str(x)}
    if isinstance(x, float):
        return {"doubleValue": x}
    if isinstance(x, dict):
        return {"kvlistValue": {"values": otlp_attrs(x)}}
    if isinstance(x, list | tuple):
        return {"arrayValue": {"values": [otlp_value(i) for i in x]}}
    return {"stringValue": str(x)}


def otlp_attrs(d):
    return [{"key": k, "value": otlp_value(v)} for k, v in d.items()]


def genai_message(role, text, calls):
    parts = [{"type": "tool_call", "name": n, "arguments": a} for n, a in calls]
    if role == "tool":
        parts.append({"type": "tool_call_response", "response": text})
    elif text:
        parts.insert(0, {"type": "text", "content": text})
    return {"role": role, "parts": parts}


def otel(group):
    out = []
    for s in group:
        shown, status = not s["story"].get("hidden"), {}
        if s["do"] == "agent":
            name, a = "invoke_agent ferry-help", {"gen_ai.operation.name": "invoke_agent"}
            a["gen_ai.agent.name"] = "ferry-help"
            content = {
                "gen_ai.input.messages": [genai_message("user", s["ask"], ())],
                "gen_ai.output.messages": [genai_message("assistant", s["text"], ())],
            }
        elif s["do"] == "model":
            name = f"chat {MODEL}"
            a = {
                "gen_ai.operation.name": "chat",
                "gen_ai.provider.name": "example",
                "gen_ai.request.model": MODEL,
                "gen_ai.request.temperature": 0.2,
                "gen_ai.response.finish_reasons": ["tool_calls" if s["calls"] else "stop"],
                "gen_ai.usage.input_tokens": s["tokens"][0],
                "gen_ai.usage.output_tokens": s["tokens"][1],
            }
            answer = genai_message("assistant", s["text"], s["calls"])
            content = {
                "gen_ai.input.messages": [genai_message(*m) for m in s["chat"]],
                "gen_ai.output.messages": [{**answer, "finish_reason": "stop"}],
            }
        elif s["do"] == "search":
            name = "retrieval ferry-rules"
            a = {"gen_ai.operation.name": "retrieval", "gen_ai.retrieval.top_k": 2}
            content = {
                "gen_ai.retrieval.query.text": s["query"],
                "gen_ai.retrieval.documents": [
                    {"id": d, "score": score, "content": RULES[d]} for d, score in s["docs"]
                ],
            }
        else:
            name = f"execute_tool {s['name']}"
            a = {"gen_ai.operation.name": "execute_tool", "gen_ai.tool.name": s["name"]}
            content = {"gen_ai.tool.call.arguments": s["args"]}
            if s["error"]:
                a["error.type"] = "timeout"
                status = {"code": 2, "message": s["error"]}
            else:
                content["gen_ai.tool.call.result"] = s["result"]
        if s["story"].get("talk"):
            a["gen_ai.conversation.id"] = s["story"]["talk"]
        out.append(
            {
                "traceId": s["trace"],
                "spanId": s["id"],
                **({"parentSpanId": s["parent"]} if s["parent"] else {}),
                "name": name,
                "kind": 3 if s["do"] == "model" else 1,
                "startTimeUnixNano": str(round(s["start"] * 1000) * 1_000_000),
                "endTimeUnixNano": str(round(s["end"] * 1000) * 1_000_000),
                "attributes": otlp_attrs(a | (content if shown else {})),
                "status": status,
            }
        )
    resource = {"attributes": otlp_attrs({"service.name": "ferry-help"})}
    scope = {"scope": {"name": "made-up-samples"}, "spans": out}
    return [{"resourceSpans": [{"resource": resource, "scopeSpans": [scope]}]}]


# ---- OpenInference attributes, as the OpenTelemetry Python SDK prints spans ----


def iso(t):
    return datetime.fromtimestamp(round(t, 3), UTC).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def flat_messages(prefix, chat):
    out = {}
    for i, (role, text, calls) in enumerate(chat):
        m = f"{prefix}.{i}.message"
        out[f"{m}.role"] = role
        if text:
            out[f"{m}.content"] = text
        for j, (n, args) in enumerate(calls):
            f = f"{m}.tool_calls.{j}.tool_call.function"
            out |= {f"{f}.name": n, f"{f}.arguments": json.dumps(args)}
    return out


def openinference(group):
    for s in group:
        if s["do"] == "agent":
            name, a = "ferry-help", {"openinference.span.kind": "AGENT", "agent.name": "ferry-help"}
            content = {"input.value": s["ask"], "output.value": s["text"]}
        elif s["do"] == "model":
            name = "ChatCompletion"
            a = {
                "openinference.span.kind": "LLM",
                "llm.system": "example",
                "llm.model_name": MODEL,
                "llm.invocation_parameters": json.dumps({"temperature": 0.2}),
                "llm.token_count.prompt": s["tokens"][0],
                "llm.token_count.completion": s["tokens"][1],
            }
            answer = [("assistant", s["text"], s["calls"])]
            content = flat_messages("llm.input_messages", s["chat"])
            content |= flat_messages("llm.output_messages", answer)
        elif s["do"] == "search":
            name, a = "ferry-rules", {"openinference.span.kind": "RETRIEVER"}
            content = {"input.value": s["query"]}
            for i, (d, score) in enumerate(s["docs"]):
                doc = f"retrieval.documents.{i}.document"
                content |= {f"{doc}.id": d, f"{doc}.score": score, f"{doc}.content": RULES[d]}
        else:
            name = s["name"]
            a = {"openinference.span.kind": "TOOL", "tool.name": s["name"]}
            content = {"input.value": json.dumps(s["args"]), "input.mime_type": "application/json"}
            if not s["error"]:
                content["output.value"] = json.dumps(s["result"])
        if s["story"].get("talk"):
            a["session.id"] = s["story"]["talk"]
        failed = {"status_code": "ERROR", "description": s.get("error")}
        yield {
            "name": name,
            "context": {"trace_id": "0x" + s["trace"], "span_id": "0x" + s["id"]},
            "parent_id": "0x" + s["parent"] if s["parent"] else None,
            "start_time": iso(s["start"]),
            "end_time": iso(s["end"]),
            "status": failed if s.get("error") else {"status_code": "OK"},
            "attributes": a | (content if not s["story"].get("hidden") else {}),
            "events": [],
            "resource": {"attributes": {"service.name": "ferry-help"}},
        }


# ---- LangSmith runs ----


def uuid(x):
    x = (x * 2)[:32]
    return "-".join((x[:8], x[8:12], x[12:16], x[16:20], x[20:]))


def openai_message(role, text, calls):
    m = {"role": role, "content": text or ""}
    if calls:
        m["tool_calls"] = [
            {"type": "function", "function": {"name": n, "arguments": json.dumps(a)}}
            for n, a in calls
        ]
    return m


def langsmith(group):
    trace, above = uuid(group[0]["id"]), ""  # LangSmith's trace id is its root run's id
    for s in group:
        extra, counts, error = {"metadata": {}}, {}, None
        if s["do"] == "agent":
            kind, name = "chain", "ferry-help"
            inputs, outputs = {"question": s["ask"]}, {"answer": s["text"]}
        elif s["do"] == "model":
            kind, name = "llm", "ChatModel"
            extra["metadata"]["ls_model_name"] = MODEL
            counts = dict(zip(("prompt_tokens", "completion_tokens"), s["tokens"], strict=True))
            inputs = {"messages": [openai_message(*m) for m in s["chat"]]}
            outputs = {"messages": [openai_message("assistant", s["text"], s["calls"])]}
        elif s["do"] == "search":
            kind, name, inputs = "retriever", "ferry-rules", {"query": s["query"]}
            outputs = {
                "documents": [
                    {"page_content": RULES[d], "metadata": {"source": d, "score": score}}
                    for d, score in s["docs"]
                ]
            }
        else:
            kind, name, inputs = "tool", s["name"], s["args"]
            outputs, error = s["result"] or {}, s["error"]
        if s["story"].get("talk"):
            extra["metadata"]["thread_id"] = s["story"]["talk"]
        if s["story"].get("hidden"):
            inputs = outputs = {}  # what LANGSMITH_HIDE_INPUTS and _OUTPUTS leave behind
        stamp = datetime.fromtimestamp(round(s["start"], 3), UTC).strftime("%Y%m%dT%H%M%S%fZ")
        order = above + stamp + uuid(s["id"])
        above = above or order + "."  # the root run comes first
        yield {
            "id": uuid(s["id"]),
            "trace_id": trace,
            "parent_run_id": uuid(s["parent"]) if s["parent"] else None,
            "dotted_order": order,
            "name": name,
            "run_type": kind,
            "start_time": iso(s["start"]).removesuffix("Z"),
            "end_time": iso(s["end"]).removesuffix("Z"),
            "status": "error" if error else "success",
            "error": error,
            "inputs": inputs,
            "outputs": outputs,
            "extra": extra,
            **counts,
        }


def main() -> None:
    for name, fmt in (
        ("otel_genai", otel),
        ("openinference", openinference),
        ("langsmith_runs", langsmith),
    ):
        lines = [json.dumps(r, ensure_ascii=False) for g in spans(name) for r in fmt(g)]
        path = HERE / f"{name}.jsonl"
        path.write_text("\n".join(lines) + "\n", encoding="utf-8")
        print(f"{path.name}: {len(lines)} lines")


if __name__ == "__main__":
    main()
