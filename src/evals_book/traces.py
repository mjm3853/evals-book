"""Read traces from files: this repo's own JSONL, or spans in a standard format.

    from evals_book.traces import read_traces
    traces, bad = read_traces("data/raw/app_spans.jsonl")

The kind of file is worked out from its content, one record at a time:

- OpenTelemetry OTLP JSON, as the Collector's file exporter writes it (``resourceSpans``)
- OpenTelemetry Python SDK spans (``span.to_json()``, one per line or pretty-printed)
- LangSmith runs, from the SDK or the API
- anything else is returned as it is, so existing trace files keep working

Spans are grouped into one row per trace, with ``id``, ``input`` and ``output`` like every other
trace here, plus ``steps`` (the spans, in order) and ``facets`` (values to filter by). Attribute
names are read in three vocabularies: the OpenTelemetry GenAI conventions (current names and the
older ones that many libraries still send), OpenInference, and LangSmith's run fields.

The GenAI conventions are still marked "Development", so names can change. The mapping follows
github.com/open-telemetry/semantic-conventions-genai as of December 2026 (v0.1.0).
"""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

MAX_TEXT = 20_000

# What a span does, whichever vocabulary says so.
KINDS = {
    # gen_ai.operation.name
    **dict.fromkeys(("chat", "generate_content", "text_completion", "realtime_inference"), "model"),
    **dict.fromkeys(("invoke_agent", "invoke_workflow", "invoke_runner", "plan"), "agent"),
    "execute_tool": "tool",
    "retrieval": "retrieval",
    "embeddings": "embedding",
    # openinference.span.kind, lowercased
    "llm": "model",
    "decision": "model",
    "agent": "agent",
    "chain": "agent",
    "tool": "tool",
    "retriever": "retrieval",
    "reranker": "retrieval",
    "embedding": "embedding",
    "guardrail": "check",
    "evaluator": "check",
    # traceloop.span.kind; LangSmith's run types are all covered above
    "workflow": "agent",
    "task": "agent",
}


# ---- reading the file ----


def read_text(path: str | Path) -> str:
    """A file's text, whichever of the usual encodings it was saved in."""
    data = Path(path).read_bytes()
    if data[:2] in (b"\xff\xfe", b"\xfe\xff"):
        return data.decode("utf-16", errors="replace")
    return data.decode("utf-8-sig", errors="replace")


def read_records(path: str | Path) -> tuple[list[dict[str, Any]], int]:
    """Every JSON object in a file, and how many lines could not be read.

    Takes one object per line, pretty-printed objects one after another, or one array.
    """
    text = read_text(path)
    decoder, at, rows, bad = json.JSONDecoder(), 0, [], 0
    while match := re.compile(r"\S").search(text, at):
        try:
            value, at = decoder.raw_decode(text, match.start())
        except (json.JSONDecodeError, RecursionError):
            bad += 1
            end = text.find("\n", match.start())
            at = len(text) if end < 0 else end + 1
            continue
        for item in value if isinstance(value, list) else [value]:
            if isinstance(item, dict):
                rows.append(item)
            else:
                bad += 1
    return rows, bad


def read_traces(path: str | Path) -> tuple[list[dict[str, Any]], int]:
    """Traces in a file of any supported format, and how many lines could not be read.

    Every row gets a string ``id`` that is unique in the file, so that a label can't land on two
    traces: rows without one are named by position, and a repeated id gets " (2)", " (3)"...
    """
    records, bad = read_records(path)
    plain: list[dict[str, Any]] = []
    spans: list[dict[str, Any]] = []
    for record in records:
        try:
            found = spans_in(record)
        except (ValueError, TypeError, KeyError, IndexError, AttributeError):
            bad += 1  # one malformed span shouldn't hide the rest of the file
            continue
        if found is None:
            plain.append(record)
        else:
            spans += found
    made, lost = to_traces(spans)
    rows, seen = plain + made, set()
    for i, row in enumerate(rows, 1):
        # "is None" and not "or": 0 is an id people use.
        name = str(row["id"]) if row.get("id") not in (None, "") else f"line-{i}"
        base, n = name, 1
        while name in seen:
            n += 1
            name = f"{base} ({n})"
        seen.add(name)
        row["id"] = name
    return rows, bad + lost


def spans_in(record: dict[str, Any]) -> list[dict[str, Any]] | None:
    """The spans one record holds, or None if it isn't a standard trace format."""
    if any(k in record for k in ("resourceSpans", "resourceLogs")):
        return otlp_spans(record)
    if isinstance(record.get("context"), dict) and "trace_id" in record["context"]:
        return [sdk_span(record)]
    if "run_type" in record and ("trace_id" in record or "dotted_order" in record):
        return [langsmith_span(record)]
    # An API response saved whole: LangSmith wraps its list in "runs", Phoenix in "data".
    for key in ("runs", "data", "spans", "items"):
        inner = record.get(key)
        if isinstance(inner, list) and inner and all(isinstance(x, dict) for x in inner):
            found = [spans_in(x) for x in inner]
            if all(x is not None for x in found):
                return [s for x in found for s in x or []]
    return None


# ---- three formats, one span shape: trace, id, parent, name, start, end, attrs, error, scores ----


def any_value(v: Any) -> Any:
    """Unwrap OTLP's typed values, such as {"intValue": "42"}."""
    if not isinstance(v, dict) or len(v) != 1:
        return v if v != {} else None
    ((kind, x),) = v.items()
    if kind == "intValue":
        return int(x) if re.fullmatch(r"-?\d+", str(x)) else x
    if kind == "arrayValue":
        return [any_value(i) for i in x.get("values", [])]
    if kind == "kvlistValue":
        return key_values(x.get("values"))
    return x


def key_values(items: Any) -> dict[str, Any]:
    return {
        i["key"]: any_value(i.get("value"))
        for i in items or []
        if isinstance(i, dict) and "key" in i
    }


def seconds(t: Any) -> float | None:
    """Epoch seconds from nanoseconds, an ISO string or a datetime."""
    if isinstance(t, datetime):
        return t.timestamp()
    if isinstance(t, int | float) or (isinstance(t, str) and t.isdigit()):
        return int(t) / 1e9 if int(t) else None
    try:
        # LangSmith leaves out the zone and means UTC.
        t = str(t).replace("Z", "+00:00")
        return datetime.fromisoformat(
            t if re.search(r"[+-]\d\d:\d\d$", t) else t + "+00:00"
        ).timestamp()
    except ValueError:
        return None


def otlp_spans(record: dict[str, Any]) -> list[dict[str, Any]]:
    out = []
    for resource in record.get("resourceSpans") or []:
        service = key_values((resource.get("resource") or {}).get("attributes")).get("service.name")
        for scope in resource.get("scopeSpans") or []:
            for s in scope.get("spans") or []:
                status = s.get("status") or {}
                out.append(
                    span(
                        "OpenTelemetry",
                        trace=s.get("traceId"),
                        id=s.get("spanId"),
                        parent=s.get("parentSpanId"),
                        name=s.get("name"),
                        start=seconds(s.get("startTimeUnixNano")),
                        end=seconds(s.get("endTimeUnixNano")),
                        attrs=key_values(s.get("attributes")),
                        failed=status.get("code") in (2, "STATUS_CODE_ERROR"),
                        message=status.get("message"),
                        events=[
                            {"name": e.get("name"), "attributes": key_values(e.get("attributes"))}
                            for e in s.get("events") or []
                        ],
                        service=service,
                    )
                )
    # Content and scores can arrive as events in the log signal, tied to a span by its id.
    for resource in record.get("resourceLogs") or []:
        for scope in resource.get("scopeLogs") or []:
            for log in scope.get("logRecords") or []:
                attrs = key_values(log.get("attributes"))
                name = log.get("eventName") or attrs.get("event.name") or ""
                if name.startswith("gen_ai.") and log.get("traceId"):
                    out.append(
                        {
                            "trace": hex_id(log["traceId"]),
                            "id": hex_id(log.get("spanId")),
                            "event": {"name": name, "attributes": attrs},
                        }
                    )
    return out


def sdk_span(r: dict[str, Any]) -> dict[str, Any]:
    status = r.get("status") or {}
    code = r.get("status_code") or (status.get("status_code") if isinstance(status, dict) else "")
    return span(
        "OpenTelemetry",
        trace=r["context"]["trace_id"],
        id=r["context"].get("span_id"),
        parent=r.get("parent_id"),
        name=r.get("name"),
        start=seconds(r.get("start_time")),
        end=seconds(r.get("end_time")),
        # Phoenix keeps the span kind outside the attributes.
        attrs={
            **({"openinference.span.kind": r["span_kind"]} if r.get("span_kind") else {}),
            **(r.get("attributes") or {}),
        },
        failed=code == "ERROR",
        message=status.get("description") if isinstance(status, dict) else None,
        events=r.get("events") or [],
        service=((r.get("resource") or {}).get("attributes") or {}).get("service.name"),
    )


def langsmith_span(r: dict[str, Any]) -> dict[str, Any]:
    # dotted_order holds every id from the root down: 20260102T030405000000Z<uuid>.2026...
    path = [p[-36:] for p in str(r.get("dotted_order") or "").split(".") if len(p) >= 36]
    keep = ("run_type", "inputs", "outputs", "tags", "thread_id")
    metadata = r.get("metadata") or (r.get("extra") or {}).get("metadata") or {}
    attrs = {k: r[k] for k in keep if r.get(k)}
    attrs |= {k: r[k] for k in ("prompt_tokens", "completion_tokens") if r.get(k) is not None}
    attrs |= {f"metadata.{k}": v for k, v in metadata.items()}
    out = span(
        "LangSmith",
        trace=r.get("trace_id") or (path[0] if path else None),
        id=r.get("id") or (path[-1] if path else None),
        parent=r.get("parent_run_id") or (path[-2] if len(path) > 1 else None),
        name=r.get("name"),
        start=seconds(r.get("start_time")),
        end=seconds(r.get("end_time")),
        attrs=attrs,
        failed=bool(r.get("error")) or str(r.get("status")).lower() == "error",
        message=r.get("error"),
        events=[],
    )
    out["scores"] = [
        {"name": k, "value": v.get("avg"), "label": None, "why": None, "by": None}
        for k, v in (r.get("feedback_stats") or {}).items()
        if isinstance(v, dict)
    ]
    return out


def hex_id(x: Any) -> str:
    return str(x or "").removeprefix("0x").replace("-", "").lower()


def span(fmt: str, *, trace, id, parent, name, failed, message, **rest) -> dict[str, Any]:
    return {
        "format": fmt,
        "trace": hex_id(trace),
        "id": hex_id(id),
        "parent": hex_id(parent) or None,
        "name": str(name or "unnamed"),
        "error": str(message or "failed") if failed else None,
        **rest,
    }


# ---- what a span says, in any vocabulary ----


def loads(x: Any) -> Any:
    """Parse a string that holds JSON; attributes often do, because older SDKs allow no nesting."""
    if isinstance(x, str) and x.strip()[:1] in ("{", "["):
        try:
            return json.loads(x)
        except json.JSONDecodeError:
            return x
    return x


def nested(attrs: dict[str, Any], prefix: str) -> Any:
    """Rebuild a list from flat keys such as ``llm.input_messages.0.message.role``."""
    if prefix in attrs:
        return loads(attrs[prefix])
    tree: dict[str, Any] = {}
    for key, value in attrs.items():
        if key.startswith(prefix + "."):
            *parents, last = key[len(prefix) + 1 :].split(".")
            node = tree
            for part in parents:
                node = node.setdefault(part, {})
                if not isinstance(node, dict):
                    break
            else:
                node[last] = value

    def lists(node: Any) -> Any:
        if not isinstance(node, dict):
            return node
        if node and all(k.isdigit() for k in node):
            return [lists(node[k]) for k in sorted(node, key=int)]
        return {k: lists(v) for k, v in node.items()}

    return lists(tree) or None


def to_text(x: Any) -> str:
    x = loads(x)
    if x is None:
        return ""
    if isinstance(x, str):
        return x
    if isinstance(x, list) and x and all(isinstance(i, dict) and "text" in i for i in x):
        return "\n".join(str(i["text"]) for i in x)
    return json.dumps(x, ensure_ascii=False, indent=2, default=str)


def message(m: Any) -> dict[str, Any] | None:
    """One chat message as {role, text, calls}, from any of the shapes in use."""
    if isinstance(m, str):
        return {"role": "user", "text": m, "calls": []}
    if not isinstance(m, dict):
        return None
    m = m.get("message") if isinstance(m.get("message"), dict) else m
    # LangChain saves messages as {"id": [..., "AIMessage"], "kwargs": {...}}
    if isinstance(m.get("kwargs"), dict):
        m = {"type": str((m.get("id") or ["user"])[-1]).removesuffix("Chunk"), **m["kwargs"]}
    role = m.get("role") or m.get("type") or "assistant"
    names = {"human": "user", "ai": "assistant", "model": "assistant"}
    role = names.get(str(role).lower().removesuffix("message"), str(role).lower())
    text, calls = [], []
    parts = m.get("parts") if "parts" in m else m.get("content", m.get("contents"))
    parts = loads(parts) if "parts" in m else parts
    for p in parts if isinstance(parts, list) else [parts]:
        if isinstance(p, dict):
            p = p.get("message_content", p)
            p = {k.removeprefix("message_content."): v for k, v in p.items()}
            kind = p.get("type")
            if kind in ("tool_call", "tool_use"):
                calls.append(call(p))
            elif kind in ("tool_call_response", "tool_result"):
                role = "tool"
                text.append(to_text(p.get("response", p.get("result", p.get("content")))))
            elif kind in ("reasoning", "thinking"):
                text.append("(reasoning) " + to_text(p.get("content", p.get("text"))))
            elif "content" in p or "text" in p:
                text.append(to_text(p.get("content", p.get("text"))))
            else:
                text.append(f"({kind or 'part'})")
        elif p is not None:
            text.append(str(p))
    if role == "tool":  # a result is often JSON in a string; lay it out the same way every time
        text = [to_text(t) for t in text]
    ordered = {c["id"] for c in calls if c["id"]}
    for c in loads(m.get("tool_calls")) or []:
        c = call(c.get("tool_call", c))
        if c["id"] not in ordered:
            calls.append(c)
    return {"role": role, "text": "\n".join(t for t in text if t), "calls": calls}


def call(c: dict[str, Any]) -> dict[str, Any]:
    f = c.get("function") if isinstance(c.get("function"), dict) else c
    args = f.get("arguments", f.get("args", f.get("input")))
    return {"id": c.get("id"), "name": str(f.get("name") or "tool"), "args": to_text(args)}


def messages(x: Any) -> list[dict[str, Any]]:
    """Messages from a list, or from the request or response object they are wrapped in."""
    x = loads(x)
    if isinstance(x, dict):
        for key in ("messages", "choices", "generations", "contents"):
            if isinstance(x.get(key), list):
                x = x[key]
                break
        else:
            return [m for m in [message(x)] if m] if "role" in x or "kwargs" in x else []
    while isinstance(x, list) and x and isinstance(x[0], list):
        x = x[0]  # LangChain sends a batch of one
    return [m for m in map(message, x) if m] if isinstance(x, list) else []


def plain(x: Any) -> str:
    """The words in a step's input or output: a string, a chat, or the one value that matters."""
    x = loads(x)
    if isinstance(x, dict):
        said = messages(x)
        if said:
            return said[-1]["text"]
        for key in ("input", "output", "question", "query", "answer", "content", "text", "result"):
            if isinstance(x.get(key), str):
                return x[key]
        if len(x) == 1:
            return plain(next(iter(x.values())))
    if isinstance(x, list) and (said := messages(x)) and any(m["text"] for m in said):
        return said[-1]["text"]
    return to_text(x)


def first(attrs: dict[str, Any], *keys: str) -> Any:
    return next((attrs[k] for k in keys if attrs.get(k) not in (None, "")), None)


def number(x: Any) -> float | None:
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def documents(raw: Any) -> list[dict[str, Any]]:
    raw = loads(raw)
    if isinstance(raw, dict):
        raw = raw.get("documents") or raw.get("output")
    out = []
    for i, d in enumerate(raw if isinstance(raw, list) else [], 1):
        if not isinstance(d, dict):
            d = {"content": d}
        d = d.get("document", d)
        d = {k.removeprefix("document."): v for k, v in d.items()}
        d = {**d, **(d["kwargs"] if isinstance(d.get("kwargs"), dict) else {})}
        meta = loads(d.get("metadata"))
        meta = meta if isinstance(meta, dict) else {}
        name = d.get("id") if isinstance(d.get("id"), str | int) else meta.get("source")
        words = first(d, "content", "page_content", "text")
        out.append(
            {
                "id": str(name if name is not None else i),
                "score": number(first(d, "score") or meta.get("score")),
                "text": to_text(words)[:MAX_TEXT],
            }
        )
    return out


def step(s: dict[str, Any], t0: float) -> dict[str, Any]:
    """One span in the shape the pages draw."""
    a = s["attrs"]
    says = first(
        a,
        "gen_ai.operation.name",
        "openinference.span.kind",
        "langsmith.span.kind",
        "traceloop.span.kind",
        "run_type",
    )
    kind = KINDS.get(str(says).lower(), "other")
    model = first(a, "gen_ai.response.model", "gen_ai.request.model", "llm.model_name")
    model = model or first(a, "embedding.model_name", "metadata.ls_model_name")
    sent = (
        messages(first(a, "gen_ai.input.messages"))
        or messages(nested(a, "llm.input_messages"))
        or messages(nested(a, "gen_ai.prompt"))
        or (messages(a.get("inputs")) if kind in ("model", "agent") else [])
    )
    got = (
        messages(first(a, "gen_ai.output.messages"))
        or messages(nested(a, "llm.output_messages"))
        or messages(nested(a, "gen_ai.completion"))
        or (messages(a.get("outputs")) if kind in ("model", "agent") else [])
    )
    if system := loads(a.get("gen_ai.system_instructions")):
        sent = [{**message({"role": "system", "content": system}), "role": "system"}, *sent]
    raw_in = first(a, "gen_ai.tool.call.arguments", "gen_ai.retrieval.query.text", "input.value")
    raw_out = first(a, "gen_ai.tool.call.result", "output.value")
    raw_in = raw_in if raw_in is not None else a.get("inputs")
    raw_out = raw_out if raw_out is not None else a.get("outputs")
    docs = documents(first(a, "gen_ai.retrieval.documents") or nested(a, "retrieval.documents"))
    if kind == "retrieval" and not docs:
        docs = documents(raw_out)
    asked = plain(raw_in) if kind == "retrieval" else to_text(raw_in)
    tokens = {
        "in": number(
            first(a, "gen_ai.usage.input_tokens", "llm.token_count.prompt", "prompt_tokens")
            or a.get("gen_ai.usage.prompt_tokens")
        ),
        "out": number(
            first(a, "gen_ai.usage.output_tokens", "llm.token_count.completion")
            or first(a, "completion_tokens", "gen_ai.usage.completion_tokens")
        ),
    }
    start, end = s["start"], s["end"]
    return {
        "id": s["id"],
        "parent": s["parent"],
        "name": str(first(a, "gen_ai.tool.name", "tool.name") or s["name"])
        if kind == "tool"
        else s["name"],
        "kind": kind,
        "at": round((start - t0) * 1000, 3) if start is not None else 0,
        # A clock that ran backwards tells us nothing about how long a step took.
        "ms": round((end - start) * 1000, 3)
        if start is not None and end is not None and end >= start
        else None,
        "error": s["error"] or first(a, "error.type"),
        "model": model,
        "tokens": {k: int(v) for k, v in tokens.items() if v is not None},
        "messages_in": sent,
        "messages_out": got,
        "input": "" if sent else asked[:MAX_TEXT],
        "output": "" if got or docs else to_text(raw_out)[:MAX_TEXT],
        "docs": docs,
        "raw": {k: v if len(to_text(v)) <= 3000 else to_text(v)[:3000] + "…" for k, v in a.items()},
        "scores": s.get("scores") or [],
    }


# ---- spans to traces ----


def attach_events(spans: list[dict[str, Any]], events: list[dict[str, Any]]) -> None:
    """Fold events into the span they belong to: message content, exceptions and scores."""
    by_id = {(s["trace"], s["id"]): s for s in spans}
    events = list(events)
    for s in spans:
        events += [{"trace": s["trace"], "id": s["id"], "event": e} for e in s.pop("events", [])]
        s.setdefault("scores", [])
    for e in events:
        s = by_id.get((e["trace"], e["id"]))
        if not s:
            continue
        name, attrs = e["event"].get("name"), e["event"].get("attributes") or {}
        if name == "gen_ai.evaluation.result":
            score = {k: attrs.get(f"gen_ai.evaluation.{v}") for k, v in SCORE.items()}
            s["scores"].append({**score, "by": None})
        elif name == "exception":
            s["error"] = s["error"] or str(first(attrs, "exception.message", "exception.type"))
        elif name == "gen_ai.client.inference.operation.details":
            s["attrs"] = {**attrs, **s["attrs"]}
    for s in spans:
        for prefix, item in (("annotations", "annotation"), ("evaluations", "evaluation")):
            for x in nested(s["attrs"], prefix) or []:
                x = x.get(item, {}) if isinstance(x, dict) else {}
                if x.get("name"):
                    s["scores"].append(
                        {
                            "name": x["name"],
                            "value": x.get("score"),
                            "label": x.get("label"),
                            "why": x.get("explanation"),
                            "by": x.get("annotator_kind"),
                        }
                    )


SCORE = {"name": "name", "value": "score.value", "label": "score.label", "why": "explanation"}


def to_traces(found: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], int]:
    """Group spans by trace id, oldest first; also how many traces could not be put together."""
    spans = [s for s in found if "event" not in s]
    attach_events(spans, [s for s in found if "event" in s])
    groups: dict[str, dict[str, dict]] = {}
    for s in spans:
        groups.setdefault(s["trace"], {})[s["id"]] = s  # a span exported twice counts once
    traces, lost = [], 0
    for tid, g in groups.items():
        try:
            traces.append(trace_row(tid, list(g.values())))
        except (ValueError, TypeError, KeyError, IndexError, AttributeError, OverflowError):
            lost += 1
    return sorted(traces, key=lambda t: t["started"] or ""), lost


def trace_row(tid: str, spans: list[dict[str, Any]]) -> dict[str, Any]:
    starts = [s["start"] for s in spans if s["start"] is not None]
    t0 = min(starts, default=0.0)
    ids = {s["id"] for s in spans}
    # Parents come first, then their children in time order.
    children: dict[str | None, list[dict]] = {}
    for s in sorted(spans, key=lambda s: s["start"] or t0):
        children.setdefault(s["parent"] if s["parent"] in ids else None, []).append(s)
    steps, seen = [], set()

    # Spans whose parents form a loop have no top; start from each of those in turn.
    ordered = [s for group in children.values() for s in group]
    for top in [*children.get(None, []), *ordered]:
        stack = [(top, 0)]
        while stack:
            s, depth = stack.pop()
            if s["id"] in seen:
                continue
            seen.add(s["id"])
            steps.append({**step(s, t0), "depth": depth})
            stack += [(c, depth + 1) for c in reversed(children.get(s["id"], []))]
    roots = [s for s in steps if s["depth"] == 0] or steps
    models = [s for s in steps if s["kind"] == "model"]
    asked = answered = ""
    for s in [*roots, *models]:
        users = [m["text"] for m in s["messages_in"] if m["role"] == "user" and m["text"]]
        asked = asked or (users[-1] if users else plain(s["input"]))
    for s in [*roots, *reversed(models)]:
        said = [m["text"] for m in s["messages_out"] if m["text"]]
        answered = answered or (said[-1] if said else plain(s["output"]))
    used = {k: [s["tokens"].get(k) for s in models] for k in ("in", "out")}
    tokens = {k: sum(x or 0 for x in v) for k, v in used.items() if any(x is not None for x in v)}
    tokens = tokens or roots[0]["tokens"]
    attrs = [s["attrs"] for s in spans]
    talk = next(filter(None, (first(a, *CONVERSATION) for a in attrs)), None)
    ends = [s["at"] + s["ms"] for s in steps if s["ms"] is not None]
    path = [s["name"] for s in steps if s["kind"] in ("tool", "retrieval")]
    fmt = spans[0]["format"]
    if any("openinference.span.kind" in a for a in attrs):
        fmt = "OpenInference"
    facets = {
        "path": " → ".join(path[:6]) + (" → …" if len(path) > 6 else "") or "no tools",
        "steps": "with an error" if any(s["error"] for s in steps) else "no errors",
        "model": ", ".join(sorted({str(s["model"]) for s in models if s["model"]}))
        or "not recorded",
    }
    return {
        # The end of the id: LangSmith ids start with a timestamp, so their beginnings repeat.
        "id": tid[-12:] or "no-trace-id",
        "input": asked,
        "output": answered,
        "facets": facets,
        "format": fmt,
        "trace_id": tid,
        "conversation": str(talk) if talk else None,
        "service": next((s["service"] for s in spans if s.get("service")), None),
        "started": datetime.fromtimestamp(t0, UTC).isoformat() if starts else None,
        "ms": max(ends, default=None),
        "tokens": tokens,
        "steps": steps,
    }


CONVERSATION = (
    "gen_ai.conversation.id",
    "session.id",
    "thread_id",
    "metadata.thread_id",
    "metadata.session_id",
    "metadata.conversation_id",
)


def outline(trace: dict[str, Any]) -> str:
    """A trace's steps as short indented lines, for reading in a terminal."""
    lines = []
    for s in trace.get("steps") or []:
        took = f"{s['ms']:.0f} ms" if s["ms"] is not None else "unfinished"
        lines.append(f"{'  ' * s['depth']}{s['kind']}: {s['name']} ({took})")
        pad = "  " * s["depth"] + "    "
        if s["error"]:
            lines.append(f"{pad}error: {s['error']}")
        for m in s["messages_out"]:
            lines += [f"{pad}calls {c['name']} {' '.join(c['args'].split())}" for c in m["calls"]]
        if s["kind"] == "tool":
            lines += [f"{pad}{w}: {s[w][:300]}" for w in ("input", "output") if s[w]]
        lines += [f"{pad}doc {d['id']}: {d['text'][:200]}" for d in s["docs"]]
    return "\n".join(lines)
