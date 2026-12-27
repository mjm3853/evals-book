# Anatomy of an OpenTelemetry trace

Researched 2026-12-27. Short version: [README.md](README.md).

Sources are the OpenTelemetry specification and docs, and the generative AI conventions read at
[commit 56cac97](https://github.com/open-telemetry/semantic-conventions-genai/tree/56cac97c800e7b669d0328098cf036583083690d)
(2026-12-24). Lines marked "My reading" are judgment, not something a source says.

## The shape of a trace

A trace is the record of one request. It is made of spans, and each span is one timed step. The
spec describes a trace as
[a directed acyclic graph of spans joined by parent and child links](https://opentelemetry.io/docs/specs/otel/overview/).
In practice you read it as a tree:

```text
invoke_agent bookstore            the whole request (root span, no parent)
├── chat example-model            the model decides to call a tool
├── execute_tool order_lookup     the tool runs and times out
└── chat example-model            the model writes the reply
```

There is no separate "trace" object holding these together. Spans are sent on their own, and the
tool that stores them rebuilds the tree from two fields:

- **Same trace ID** means same trace.
- **Parent span ID** says which span it sits under. A span has
  [zero or one parent, and a root span starts a new trace ID](https://opentelemetry.io/docs/specs/otel/trace/api/).

So a missing parent breaks the tree. LangSmith goes further and
[drops a span whose parent never arrives](https://docs.langchain.com/langsmith/trace-with-opentelemetry),
even though the upload returned success.

## Inside one span

These fields come from the [tracing API spec](https://opentelemetry.io/docs/specs/otel/trace/api/).

| Field | What it holds | Worth knowing |
|---|---|---|
| Name | A short label, such as `chat example-model` | Keep IDs and user text out, so similar spans group together |
| Span context | Trace ID (16 bytes), span ID (8 bytes), trace flags, trace state | The only part that travels to other services |
| Parent | The span this one sits under | Empty for the root |
| Kind | Client, server, producer, consumer or internal | Internal is the default. Model calls are usually client |
| Start and end time | When the step ran | Overlapping siblings ran in parallel |
| Attributes | Key and value pairs | Where nearly all the AI detail lives |
| Events | Timestamped notes inside the span | The API for adding them is being retired; see below |
| Links | Pointers to related spans, in this trace or another | For relationships that are not parent and child |
| Status | Unset, Ok or Error | Unset is the default and normally means it finished without error |

**Status is about the software, not the answer.** A model reply that is fluent and wrong will
normally have status Unset. My reading: never use span status as a quality label. The same goes for
filtering to Error when you pick traces for error analysis; you would miss most quality failures.

## What wraps the spans

When spans are exported, they are grouped in two layers:

- **Resource:** [the thing that produced the data](https://opentelemetry.io/docs/specs/otel/overview/),
  such as a service name and version.
- **Scope:** the library that created the spans. This tells you whether a span came from your code
  or from an instrumentation package.

This is one span from a real export, made with the Python SDK's file exporter and made-up data. It
is shortened: flags and most attributes are removed.

```json
{"resourceSpans": [{
  "resource": {"attributes": [
    {"key": "service.name", "value": {"stringValue": "bookstore-assistant"}}]},
  "scopeSpans": [{
    "scope": {"name": "evals-book.example", "version": "0.1.0"},
    "spans": [{
      "traceId": "699be0d2ee1cba917a24129ff50f968b",
      "spanId": "f98fcd418a0af681",
      "parentSpanId": "21b47de97befed0a",
      "name": "execute_tool order_lookup",
      "kind": 1,
      "startTimeUnixNano": "1798402383949074197",
      "endTimeUnixNano": "1798402383949099904",
      "attributes": [
        {"key": "gen_ai.tool.name", "value": {"stringValue": "order_lookup"}},
        {"key": "error.type", "value": {"stringValue": "timeout"}}],
      "status": {"message": "order service timed out", "code": 2}
    }]
  }]
}]}
```

Things that trip people up when reading this format, from the
[OTLP spec](https://opentelemetry.io/docs/specs/otlp/) and
[file format page](https://opentelemetry.io/docs/specs/otel/protocol/file-exporter/):

- IDs are hex strings, and enums such as `kind` and `status.code` are numbers.
- Large integers, including timestamps, are written as strings.
- Each attribute value is wrapped in its type, such as `stringValue`.
- One line of a `.jsonl` file is a batch, not a trace. One trace can be spread over several lines,
  and order is not guaranteed. The child above was written before its parent, because it ended first.
- Readers must ignore fields they don't know.
- OTLP itself is stable for traces. The file format is still marked Development.

## What makes it an AI trace

The base format knows nothing about models or prompts. That comes from an agreed set of attribute
names, the generative AI conventions. **All of them are still in Development**, meaning names can
change. They moved out of the main conventions
[into their own repository](https://opentelemetry.io/docs/specs/semconv/gen-ai/), which made its
[first release, v0.1.0, on 2026-11-21](https://github.com/open-telemetry/semantic-conventions-genai/blob/56cac97c800e7b669d0328098cf036583083690d/CHANGELOG.md).
That release listed many breaking changes.

| Step | `gen_ai.operation.name` | Useful attributes |
|---|---|---|
| [Agent or workflow run](https://github.com/open-telemetry/semantic-conventions-genai/blob/56cac97c800e7b669d0328098cf036583083690d/docs/gen-ai/invoke-agent.md) | `invoke_agent` | `gen_ai.agent.name`, `gen_ai.conversation.id` |
| [Model call](https://github.com/open-telemetry/semantic-conventions-genai/blob/56cac97c800e7b669d0328098cf036583083690d/docs/gen-ai/registry/spans/gen_ai.client.inference.md) | `chat` | `gen_ai.provider.name`, `gen_ai.request.model`, `gen_ai.usage.input_tokens`, `gen_ai.input.messages` |
| [Tool call](https://github.com/open-telemetry/semantic-conventions-genai/blob/56cac97c800e7b669d0328098cf036583083690d/docs/gen-ai/registry/spans/gen_ai.execute_tool.md) | `execute_tool` | `gen_ai.tool.name`, `gen_ai.tool.call.id`, `gen_ai.tool.call.arguments`, `gen_ai.tool.call.result` |
| [Retrieval](https://github.com/open-telemetry/semantic-conventions-genai/blob/56cac97c800e7b669d0328098cf036583083690d/docs/gen-ai/registry/spans/gen_ai.retrieval.md) | `retrieval` | `gen_ai.retrieval.query.text`, `gen_ai.retrieval.documents` |

Three points matter for evals:

- **The text is missing by default.** Prompts, replies, tool arguments and retrieved documents are
  [opt-in because they are sensitive and large](https://github.com/open-telemetry/semantic-conventions-genai/blob/56cac97c800e7b669d0328098cf036583083690d/docs/README.md#capturing-instructions-inputs-and-outputs).
  A default trace shows model names, tokens and timing, but nothing you can judge for quality.
- **Don't add up tokens across every span.** Agent spans and model spans can report the same
  tokens. The conventions' own
  [worked example](https://github.com/open-telemetry/semantic-conventions-genai/blob/56cac97c800e7b669d0328098cf036583083690d/docs/README.md#how-to-aggregate-token-usage)
  gives 400 instead of the true 200. Sum the model calls only.
- **A conversation is not a trace.** Each turn is often its own trace. `gen_ai.conversation.id` is
  what joins the turns, so check for it before multi-turn work.

## Advanced features: pros and cons

"Use it" is my reading for someone learning evals on a small app. A large production system would
answer some of these differently.

| Feature | Use it here? |
|---|---|
| Content capture | Yes, with made-up or cleared data |
| Links | Yes, for evaluations that run later |
| Evaluation results on the trace | Try it, but keep your own label file |
| Passing context between services | Yes, once there is more than one service |
| Span events | Read them, don't write new ones |
| Baggage | Rarely |
| Head sampling | No |
| Tail sampling | No, until volume forces it |
| Collector | Not until you need redaction or several destinations |

### Content capture

Records the prompts, replies and tool data. The conventions describe
[three patterns](https://github.com/open-telemetry/semantic-conventions-genai/blob/56cac97c800e7b669d0328098cf036583083690d/docs/README.md#capturing-instructions-inputs-and-outputs):
record nothing (the default), record it on the span, or store it elsewhere and record a reference.

- **Pros:** error analysis is impossible without it. The reference pattern lets you give the text
  tighter access rules than the timing data, and is the one recommended for production when volume
  or sensitivity is a concern.
- **Cons:** it can copy personal data into your monitoring tool, costs more to store, and may
  exceed a tool's size limits. References add a second system, and a reference does not prove the
  text was saved or still exists.
- **Watch for:** the setting's name varies. The conventions say
  `OTEL_INSTRUMENTATION_GENAI_CAPTURE_CONTENT`, while
  [a review updated in November](https://john-hodge.com/blog/opentelemetry-genai-semantic-conventions/)
  found the Python packages still reading `OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT`.

### Links

[Connect a span to others that caused it or relate to it](https://opentelemetry.io/docs/specs/otel/overview/)
without making it a child.

- **Pros:** they fit work that parent and child can't describe, such as a batch job started by many
  requests, or a judge that runs the next day on yesterday's trace. The original trace stays
  unchanged.
- **Cons:** a link is stored only on the span that adds it, so the older trace does not show it. Tools vary in how well they
  show links; LangSmith's OpenTelemetry page doesn't mention them.
- **Watch for:** add links when you create the span.
  [Samplers may not see links added later](https://opentelemetry.io/docs/specs/otel/trace/api/).

### Evaluation results on the trace

The conventions define an event,
[`gen_ai.evaluation.result`](https://github.com/open-telemetry/semantic-conventions-genai/blob/56cac97c800e7b669d0328098cf036583083690d/docs/gen-ai/registry/events/gen_ai.evaluation.result.md),
with a metric name, score, label and explanation. It should be attached to the span being judged, or
carry the response ID when the span is not known.

- **Pros:** the verdict sits beside the evidence, in a form that more than one tool could read.
- **Cons:** it is in Development, and the conventions warn that events are not available in every
  language yet. There is no standard field for who judged, which judge prompt was used, or whether
  a person or a model gave the label. You need those to check a judge.
- **My reading:** keep labels in your own versioned file, keyed by trace ID and span ID. Send a copy
  as an event if a tool can use it.

### Passing context between services

Each outgoing call carries a
[`traceparent` header](https://opentelemetry.io/docs/concepts/context-propagation/) with the trace
ID, the caller's span ID and flags. The next service continues the same trace.

- **Pros:** one trace covers the whole request. It also works for
  [tools called over MCP](https://github.com/open-telemetry/semantic-conventions-genai/blob/56cac97c800e7b669d0328098cf036583083690d/docs/mcp/README.md#context-propagation),
  where the header travels inside the message itself.
- **Cons:** one service that doesn't pass it on splits the trace in two. The docs also warn that
  [forged incoming headers can corrupt your data, and outgoing ones can reveal your internals](https://opentelemetry.io/docs/concepts/context-propagation/).

### Span events

Timestamped notes inside a span, often used for exceptions and, in older AI instrumentation, for
messages.

- **Pros:** widely supported, and good for a moment that matters within a step, such as the first
  token arriving.
- **Cons:** OpenTelemetry [announced in March 2026](https://opentelemetry.io/blog/2026/deprecating-span-events/)
  that the API for adding them will be deprecated in favor of events sent as logs. Those carry the
  trace and span IDs but can travel separately, so a trace file alone may not hold them.
- **Watch for:** existing span events stay valid, so anything that reads traces should still handle
  them. For new code, use an attribute if the exact time doesn't matter.

### Baggage

[Key and value pairs that travel with the request](https://opentelemetry.io/docs/concepts/signals/baggage/)
to every service.

- **Pros:** set something once, such as an experiment name, and every later step can record it.
- **Cons:** it goes to every service you call, possibly including outside ones, and nothing
  verifies it. Never put keys or personal data in it.
- **Watch for:** baggage does not appear on spans by itself. You have to copy it to attributes, or
  add a baggage span processor that does.

### Head sampling

Decides whether to keep a trace [when it starts](https://opentelemetry.io/docs/concepts/sampling/).

- **Pros:** simple, cheap, and gives an unbiased sample if the choice is random.
- **Cons:** it can't know how the request will turn out. In a quick local simulation of 1,000
  traces with 20 errors, a 10% sampler kept 111 traces and 1 of the 20 errors.
- **Watch for:** the common ratio sampler, `TraceIdRatioBased`, is
  [deprecated in favor of `ProbabilitySampler`](https://opentelemetry.io/docs/specs/otel/trace/sdk/),
  which is itself still in Development. The docs say
  [low volumes, tens of small traces a second or fewer, may not need sampling](https://opentelemetry.io/docs/concepts/sampling/).

### Tail sampling

Waits until most of the trace has arrived, then decides using rules such as "keep errors and slow
requests".

- **Pros:** keeps the rare, interesting traces and drops the routine ones.
- **Cons:** the docs call it [hard to build and hard to run](https://opentelemetry.io/docs/concepts/sampling/).
  Traces wait in memory, and
  [every span of a trace must reach the same collector](https://pkg.go.dev/github.com/open-telemetry/opentelemetry-collector-contrib/processor/tailsamplingprocessor).
  The default wait is 30 seconds, so a long agent run can be judged before it finishes.
- **Watch for:** the kept set is biased on purpose. My reading: don't work out a failure rate from
  it. Keep a small random sample as well, and use that for rates.

### Collector

A separate program between your app and your trace store that can filter, change and forward spans.

- **Pros:** one place to
  [remove or mask sensitive fields](https://opentelemetry.io/docs/security/handling-sensitive-data/),
  and you can change where traces go without changing the app.
- **Cons:** another service to run and monitor. Data has already left the app by the time it is
  masked, and rules based on field names can miss personal data inside free text such as prompts.

## Limits that lose data quietly

- A span keeps [128 attributes by default](https://opentelemetry.io/docs/specs/otel/common/) and
  drops the rest. Instrumentation that writes one attribute per message part can hit this in a long
  conversation.
- The usual batch exporter [holds 2,048 spans and drops new ones when full](https://opentelemetry.io/docs/specs/otel/trace/sdk/).
  Short scripts also lose spans if they exit without shutting the exporter down.
- A sampled-out trace leaves no sign that it existed. Record the sampling rate with your dataset.

## Using this with the book workspace

1. Turn on content capture, with made-up or cleared data only. This repo is public.
2. Check one trace by hand: one root, no missing parents, prompt and reply present, and tool
   arguments and results present.
3. Record the convention version with each dataset. A reader should accept old names too, such as
   `gen_ai.system` for `gen_ai.provider.name`, and `prompt_tokens` for `input_tokens`.
4. Keep everything while volume is low, and choose traces to read at random.
5. Keep labels outside the trace, keyed by trace ID and span ID.

LangSmith [accepts OpenTelemetry traces](https://docs.langchain.com/langsmith/trace-with-opentelemetry)
and maps `gen_ai.input.messages` and `gen_ai.output.messages`. I found no mention there of the newer
provider, conversation, tool argument or retrieval names, so test those before relying on them.

## Limits of this research

- Nothing was sent to LangSmith or any other tool. The local checks used the Python SDK only: one
  small export, one linked span and one sampling simulation.
- Some spec pages were read through extracts rather than in full. The hashing advice on the
  sensitive data page was not read.
- The claim about Python's content setting comes from one blog, not from the package code.
- OpenInference, the main alternative naming scheme, was not compared.
- The book's own advice on traces was not checked. Nothing here should be read as the book's view.
