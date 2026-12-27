import json

from evals_book.data import ROOT, write_jsonl
from evals_book.traces import outline, read_traces

SAMPLES = ROOT / "data" / "standard"


def essence(trace):
    """What a trace says, without the parts that differ between formats by design."""
    return {
        "input": trace["input"],
        "output": trace["output"],
        "path": trace["facets"]["steps"],
        "tokens": trace["tokens"],
        "ms": round(trace["ms"]),
        "talk": trace["conversation"],
        "steps": [
            (
                s["kind"],
                s["depth"],
                s["error"],
                s["model"],
                [(d["id"], d["score"], d["text"]) for d in s["docs"]],
                [(m["role"], m["text"], [(c["name"], json.loads(c["args"])) for c in m["calls"]])
                 for m in s["messages_in"] + s["messages_out"] if s["kind"] == "model"],
                [json.loads(s[k]) if s[k] else None for k in ("input", "output") if s["kind"] == "tool"],
            )
            for s in trace["steps"]
        ],
    }  # fmt: skip


def test_three_formats_read_the_same():
    otel, openinference, langsmith = (
        read_traces(SAMPLES / f"{n}.jsonl")
        for n in ("otel_genai", "openinference", "langsmith_runs")
    )
    assert [bad for _, bad in (otel, openinference, langsmith)] == [0, 0, 0]
    assert [t[0]["format"] for t, _ in (otel, openinference, langsmith)] == [
        "OpenTelemetry",
        "OpenInference",
        "LangSmith",
    ]
    want = [essence(t) for t in otel[0]]
    assert len(want) == 8 and want[3]["output"].startswith("Done.")
    assert [essence(t) for t in openinference[0]] == want
    assert [essence(t) for t in langsmith[0]] == want


def test_steps_keep_errors_and_missing_text():
    traces, _ = read_traces(SAMPLES / "otel_genai.jsonl")
    slow = next(t for t in traces if "last boat" in t["input"])
    assert [s["error"] for s in slow["steps"] if s["kind"] == "tool"] == ["timeout after 5 s", None]
    assert "error: timeout after 5 s" in outline(slow)
    # Content capture is off by default in OpenTelemetry, so a trace can arrive without any words.
    silent = traces[-1]
    assert silent["input"] == silent["output"] == "" and silent["tokens"]["in"] == 231


def test_repo_traces_pass_through(tmp_path):
    rows = [{"id": "a", "input": "hi", "output": "yo"}, {"id": "b", "messages": []}]
    path = write_jsonl(rows, tmp_path / "t.jsonl")
    path.write_text(path.read_text() + '{"id": "c", "inp')
    assert read_traces(path) == (rows, 1)


def test_older_names_pretty_printing_and_late_parents(tmp_path):
    """What libraries still send: gen_ai.system, JSON in strings, children exported first."""
    ctx = {"trace_id": "0x" + "ab" * 16}
    child = {
        "name": "openai.chat",
        "context": {**ctx, "span_id": "0x02"},
        "parent_id": "0x01",
        "start_time": "2026-01-02T03:04:05.100000Z",
        "end_time": "2026-01-02T03:04:05.300000Z",
        "status": {"status_code": "UNSET"},
        "attributes": {
            "gen_ai.operation.name": "chat",
            "gen_ai.system": "openai",
            "gen_ai.usage.prompt_tokens": 7,
            "gen_ai.prompt.0.role": "user",
            "gen_ai.prompt.0.content": "hi",
            "gen_ai.completion.0.role": "assistant",
            "gen_ai.completion.0.content": "hello",
        },
    }
    event = {
        "name": "gen_ai.evaluation.result",
        "attributes": {"gen_ai.evaluation.name": "Tone", "gen_ai.evaluation.score.label": "pass"},
    }
    root = {
        "name": "handle request",
        "context": {**ctx, "span_id": "0x01"},
        "parent_id": None,
        "start_time": "2026-01-02T03:04:05.000000Z",
        "end_time": "2026-01-02T03:04:05.400000Z",
        "status": {"status_code": "ERROR", "description": "boom"},
        "attributes": {},
        "events": [event],
    }
    path = tmp_path / "console.json"
    path.write_text("\n".join(json.dumps(x, indent=4) for x in (child, root)))
    (t,), bad = read_traces(path)
    assert bad == 0 and (t["input"], t["output"], t["tokens"]) == ("hi", "hello", {"in": 7})
    assert [(s["kind"], s["depth"], s["at"]) for s in t["steps"]] == [
        ("other", 0, 0),
        ("model", 1, 100),
    ]
    assert t["steps"][0]["error"] == "boom" and t["steps"][0]["scores"][0]["label"] == "pass"


def test_langsmith_v2_and_langchain_messages(tmp_path):
    """The newer API gives upper-case types and no parent_run_id; LangChain wraps its messages."""
    root, kid = "0198" + "0" * 28, "0199" + "1" * 28
    dashed = [f"{x[:8]}-{x[8:12]}-{x[12:16]}-{x[16:20]}-{x[20:]}" for x in (root, kid)]
    order = f"20260102T030405000000Z{dashed[0]}"
    lc = [[{"id": ["langchain", "HumanMessage"], "kwargs": {"content": "hi"}}]]
    runs = [
        {"id": dashed[0], "trace_id": dashed[0], "run_type": "CHAIN", "name": "app",
         "dotted_order": order, "start_time": "2026-01-02T03:04:05"},
        {"id": dashed[1], "trace_id": dashed[0], "run_type": "LLM", "name": "ChatOpenAI",
         "dotted_order": f"{order}.20260102T030406000000Z{dashed[1]}", "status": "SUCCESS",
         "inputs": {"messages": lc},
         "outputs": {"generations": [[{"text": "yo", "message": {"kwargs": {"content": "yo"}}}]]}},
    ]  # fmt: skip
    path = tmp_path / "runs.json"
    path.write_text(json.dumps({"runs": runs}))
    (t,), _ = read_traces(path)
    assert (t["input"], t["output"]) == ("hi", "yo")
    assert [(s["kind"], s["depth"]) for s in t["steps"]] == [("agent", 0), ("model", 1)]


def test_content_in_otlp_log_events(tmp_path):
    ids = {"traceId": "aa" * 16, "spanId": "bb" * 8}
    said = {"arrayValue": {"values": [{"kvlistValue": {"values": [
        {"key": "role", "value": {"stringValue": "user"}},
        {"key": "parts", "value": {"arrayValue": {"values": [{"kvlistValue": {"values": [
            {"key": "type", "value": {"stringValue": "text"}},
            {"key": "content", "value": {"stringValue": "hi"}}]}}]}}}]}}]}}  # fmt: skip
    chat = [{"key": "gen_ai.operation.name", "value": {"stringValue": "chat"}}]
    span = {**ids, "name": "chat m", "startTimeUnixNano": "1000000000", "attributes": chat}
    log = {**ids, "eventName": "gen_ai.client.inference.operation.details",
           "attributes": [{"key": "gen_ai.input.messages", "value": said}]}  # fmt: skip
    path = write_jsonl(
        [
            {"resourceLogs": [{"scopeLogs": [{"logRecords": [log]}]}]},
            {"resourceSpans": [{"scopeSpans": [{"spans": [span]}]}]},
        ],
        tmp_path / "x.jsonl",
    )
    (t,), _ = read_traces(path)
    assert t["input"] == "hi"
