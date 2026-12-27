# Traces in standard formats

The same eight made-up traces from a pretend ferry help agent, in the three formats you're most
likely to meet. `make_samples.py` writes all three; no model was called.

| File | Format |
|---|---|
| `otel_genai.jsonl` | OpenTelemetry's GenAI conventions, as OTLP JSON (what a Collector writes) |
| `openinference.jsonl` | OpenInference attributes (Arize Phoenix), as the OpenTelemetry Python SDK prints spans |
| `langsmith_runs.jsonl` | LangSmith runs |

They cover a direct answer, search then answer, tool calls, a tool that times out and is retried, a
two-message conversation, and one trace recorded without any text. Some answers are wrong even
though no step reports an error. Finding them is the exercise.

Open them on the Anatomy page of the command center, or label them in the terminal:

```bash
uv run python -m evals_book.command_center
uv run python chapters/ch03/annotate.py data/standard/otel_genai.jsonl
```

## Use your own

Put real traces in `data/raw/`, never here: this repo is public and `data/raw/` is ignored by git.
Any `.jsonl` or `.json` file there is picked up, and `evals_book.traces.read_traces(path)` reads it
from Python. There is nothing to convert.

**OpenTelemetry in Python.** Each finished span becomes one line:

```python
from opentelemetry import trace
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import ConsoleSpanExporter, SimpleSpanProcessor

out = open("data/raw/my_app.jsonl", "a", buffering=1)
exporter = ConsoleSpanExporter(out=out, formatter=lambda s: s.to_json(indent=None) + "\n")
provider = TracerProvider()
provider.add_span_processor(SimpleSpanProcessor(exporter))
trace.set_tracer_provider(provider)
```

**Any language, through a Collector.** Use its `file` exporter with a path in `data/raw/`.

**LangSmith.** Copies every step of recent traces to `data/raw/`, and changes nothing there:

```bash
LANGSMITH_API_KEY=... uv run --with langsmith python -m evals_book.langsmith_export "my project" -n 50
```

This was tested with the LangSmith SDK against a stand-in server, not yet against a real account.

## What to expect

- **Missing text.** OpenTelemetry libraries leave out prompts and replies by default, because they
  can be private. Libraries that follow the new conventions turn it on with
  `OTEL_SEMCONV_STABILITY_OPT_IN=gen_ai_latest_experimental` and
  `OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT=SPAN_ONLY`. Others have their own setting.
- **Changing names.** The GenAI conventions are still marked "Development". The reader follows
  v0.1.0 and also takes older names such as `gen_ai.prompt.N` and `gen_ai.usage.prompt_tokens`.
- **Text sent as log events.** Some libraries put messages in OpenTelemetry's log signal. They are
  joined to their step when the same file holds the logs in OTLP form.
- **Files are read whole.** This suits hundreds or a few thousand traces. The pages load the first
  2,000 in a file.

More background: `research/opentelemetry-traces/`.
