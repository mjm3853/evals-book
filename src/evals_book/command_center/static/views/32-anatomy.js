/* What a standard trace is made of: its steps over time, what each one holds, and what three
   formats call the same thing. Works on any trace that evals_book.traces read as spans. */
"use strict";
{
  const SAMPLES = [["data/standard/otel_genai.jsonl", "OpenTelemetry"], ["data/standard/openinference.jsonl", "OpenInference"], ["data/standard/langsmith_runs.jsonl", "LangSmith"]];

  /* What each kind of step is for, and what to check when you read one. */
  const ABOUT = {
    agent: ["Agent or chain", "A wrapper around the whole job or part of it. It holds the question that came in and the answer that went out, and the steps inside it did the work.", "Did the answer deal with what was asked? If not, go down the steps and find the first one that went wrong."],
    model: ["Model call", "One request to a model: every message it was sent, and what it wrote back. What it wrote can be words, a request to run a tool, or both.", "Was everything it needed in the messages it was sent? If it was and the reply is still wrong, the model or the prompt is the problem. If it wasn't, look at an earlier step."],
    tool: ["Tool call", "Your own code, run because the model asked for it. The model chose the name and the arguments; your code produced the result.", "Was it the right tool, with the right arguments? Then check that the next model call used the result correctly."],
    retrieval: ["Retrieval", "A search for text to put in front of the model. It holds the query and the documents that came back, often with scores.", "Is the text that answers the question in these documents? If not, no prompt change will fix the answer."],
    embedding: ["Embedding", "Text turned into numbers, usually so a search can use it.", "Rarely where a failure starts, but it does add time."],
    check: ["Guardrail or evaluator", "A check that ran as part of the app.", "Treat its verdict as a claim to test against your own labels."],
    other: ["Other work", "A step with no AI meaning recorded, such as a web request or a database query.", "Useful for seeing where time went."],
  };

  /* Concept, how to read it off a step, then its name in OpenTelemetry, OpenInference and LangSmith. */
  const said = (ms) => ms.map((m) => `${m.role}: ${m.text || m.calls.map((c) => `calls ${c.name}`).join(", ")}`).join("\n");
  const FIELDS = [
    ["Kind of step", "*", (x) => ABOUT[x.kind][0], "gen_ai.operation.name", "openinference.span.kind", "run_type"],
    ["Which step it sits inside", "*", (x, t) => t.steps.find((y) => y.id === x.parent)?.name || (x.depth ? null : "none, it is the top"), "parentSpanId", "parent_id", "parent_run_id"],
    ["Conversation", "*", (x, t) => t.conversation, "gen_ai.conversation.id", "session.id", "metadata: thread_id"],
    ["Failure", "*", (x) => x.error, "status, error.type", "status", "status, error"],
    ["Model", "model", (x) => x.model, "gen_ai.request.model, gen_ai.response.model", "llm.model_name", "metadata: ls_model_name"],
    ["Messages sent", "model agent", (x) => said(x.messages_in), "gen_ai.input.messages, gen_ai.system_instructions", "llm.input_messages.N.message.…", "inputs"],
    ["What came back", "model agent", (x) => said(x.messages_out), "gen_ai.output.messages", "llm.output_messages.N.message.…", "outputs"],
    ["Tokens in", "model", (x) => x.tokens.in, "gen_ai.usage.input_tokens", "llm.token_count.prompt", "prompt_tokens"],
    ["Tokens out", "model", (x) => x.tokens.out, "gen_ai.usage.output_tokens", "llm.token_count.completion", "completion_tokens"],
    ["Input", "agent tool other embedding check", (x) => x.input, "gen_ai.tool.call.arguments (tools)", "input.value", "inputs"],
    ["Output", "agent tool other embedding check", (x) => x.output, "gen_ai.tool.call.result (tools)", "output.value", "outputs"],
    ["Search query", "retrieval", (x) => x.input, "gen_ai.retrieval.query.text", "input.value", "inputs"],
    ["Documents", "retrieval", (x) => x.docs.map((d) => d.id + (d.score == null ? "" : ` (${d.score})`)).join(", "), "gen_ai.retrieval.documents (text is optional)", "retrieval.documents.N.document.…", "outputs"],
    ["Scores", "*", (x) => x.scores.map((y) => `${y.name}: ${y.label ?? y.value}`).join(", "), "gen_ai.evaluation.result (an event)", "annotations.N, evaluations.N", "feedback_stats"],
  ];

  const block = (title, ...body) => h("div", { class: "stack tight" }, h("h3", { class: "dim" }, title), body);
  const code = (t) => h("pre", { class: "scroll io" }, h("code", null, t));
  const msg = (m) => h("div", { class: "turn " + (m.role === "user" ? "user" : m.role === "assistant" ? "assistant" : "other") }, h("p", { class: "who" }, m.role),
    m.text && (/^[[{]/.test(m.text) ? code(m.text) : md(m.text)), m.calls.map((c) => h("div", null, h("p", { class: "small" }, "Asks to run ", h("strong", null, c.name)), code(c.args || "no arguments"))));
  const silent = (x) => x.messages_in && !x.messages_in.length && !x.messages_out.length && !x.input && !x.output && !x.docs.length;

  function stepDetail(x, t) {
    if (!x.messages_in) return h("p", { class: "dim" }, "Loading this step.");
    const [name, what, ask] = ABOUT[x.kind], old = x.messages_in.length - 2, all = CC.ui.allMsgs || old < 2;
    return [
      h("div", { class: "row spread" }, h("h2", null, x.name), h("span", { class: "dim small" }, `${name}, ${took(x.ms)}`)),
      h("p", { css: { "max-width": "64ch" } }, what), h("p", { css: { "max-width": "64ch" } }, h("strong", null, "Check: "), ask),
      x.error && h("p", { class: "note" }, `Failed: ${x.error}`),
      silent(x) && h("p", { class: "note plain" }, noText(t)),
      x.messages_in.length > 0 && block("Sent", !all && h("div", null, link(`Show ${plural(old, "earlier message")}`, () => CC.set({ allMsgs: true }))), (all ? x.messages_in : x.messages_in.slice(-2)).map(msg)),
      x.messages_out.length > 0 && block("Came back", x.messages_out.map(msg)),
      x.input && block(x.kind === "retrieval" ? "Query" : x.kind === "tool" ? "Arguments" : "Input", code(x.input)),
      x.docs.length > 0 && block("Documents", x.docs.map((d) => h("div", { class: "turn other" }, h("p", { class: "who" }, d.id + (d.score == null ? "" : `, score ${fmt(d.score)}`)), d.text || h("span", { class: "dim" }, "The text was not recorded, only the id.")))),
      x.output && block(x.kind === "tool" ? "Result" : "Output", code(x.output)),
      x.scores.length > 0 && block("Scores recorded in the trace", x.scores.map((y) => h("p", null, `${y.name}: ${fmt(y.label ?? y.value)}`, y.why && h("span", { class: "dim" }, ` ${y.why}`))), h("p", { class: "dim small" }, "These came with the trace. They are not your labels.")),
    ];
  }

  /* Time in each kind of step, counting only time not spent inside a step below it. */
  function timeBy(t) {
    const out = new Map();
    for (const x of t.steps) {
      const inside = t.steps.filter((y) => y.parent === x.id && y.id !== x.id && y.ms != null).map((y) => [y.at, y.at + y.ms]).sort((a, b) => a[0] - b[0]);
      let covered = 0, end = -Infinity;
      for (const [a, b] of inside) { covered += Math.max(0, b - Math.max(a, end)); end = Math.max(end, b); }
      out.set(x.kind, (out.get(x.kind) || 0) + Math.max(0, (x.ms || 0) - covered));
    }
    return [...out].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  }

  const capture = () => panel({ id: "plug", title: "Bring your own traces", w: 12, sub: "Save them in data/raw/, which git ignores, and pick the file in the top bar. The page follows the file as your app adds to it." },
    h("div", { class: "gulf" },
      h("div", { class: "stack" }, h("h3", null, "OpenTelemetry, in Python"), h("p", { class: "dim" }, "Point the console exporter at a file. Each span becomes one line."), code('from opentelemetry import trace\nfrom opentelemetry.sdk.trace import TracerProvider\nfrom opentelemetry.sdk.trace.export import (\n    ConsoleSpanExporter, SimpleSpanProcessor)\n\nout = open("data/raw/my_app.jsonl", "a", buffering=1)\nto_line = lambda s: s.to_json(indent=None) + "\\n"\nprovider = TracerProvider()\nprovider.add_span_processor(SimpleSpanProcessor(\n    ConsoleSpanExporter(out=out, formatter=to_line)))\ntrace.set_tracer_provider(provider)')),
      h("div", { class: "stack" }, h("h3", null, "Anything that sends to a Collector"), h("p", { class: "dim" }, "Any language works. The Collector's file exporter writes the standard JSON form. Prompts and replies are left out unless the library is told to record them."), code("exporters:\n  file:\n    path: data/raw/my_app.jsonl\nservice:\n  pipelines:\n    traces:\n      receivers: [otlp]\n      exporters: [file]"), code("OTEL_SEMCONV_STABILITY_OPT_IN=gen_ai_latest_experimental\nOTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT=SPAN_ONLY")),
      h("div", { class: "stack" }, h("h3", null, "LangSmith"), h("p", { class: "dim" }, "Copies every step of your recent traces and changes nothing there. Tested against a stand-in server, not yet a real account."), code('export LANGSMITH_API_KEY=...\nuv run --with langsmith \\\n    python -m evals_book.langsmith_export \\\n    "my project" -n 50'), h("p", { class: "dim" }, "Real traces can hold names, messages and account details. Keep them out of the repo: it is public."))));

  CC.view({ id: "anatomy", more: true, name: "Anatomy",
    key(e) {
      const { list, t, x } = now(), by = { ArrowRight: 1, ArrowLeft: -1 }[e.key], up = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 }[e.key];
      if (!t || !(by || up)) return;
      e.preventDefault();
      if (by) turnTo(list, place(list, t) + by);
      else CC.set({ step: t.steps[Math.max(0, Math.min(t.steps.length - 1, t.steps.indexOf(x) + up))].id, allMsgs: false });
    },
    render() {
      const { ds, list, t, x } = now(), sample = SAMPLES.filter(([p]) => CC.state.datasets.some((d) => d.path === p));
      const formats = sample.some(([p]) => p === ds?.path) && segs("format", sample, ds.path, (p) => { const at = place(list, t), next = CC.state.datasets.find((d) => d.path === p).traces[at]; CC.set({ ds: p, f: {}, trace: next?.id, step: next?.steps[t.steps.indexOf(x)]?.id }); });
      if (!t) return h("div", null, h("div", { class: "pad stack" }, h("h1", null, "What a trace is made of"), h("p", { css: { "max-width": "64ch" } }, ds ? `${ds.name} holds one question and one answer per trace, so there are no steps to look inside.` : "No traces yet.", " Real apps record every step: each model call, search and tool. The samples here are made up and small enough to read in full."),
        sample.length > 0 && h("div", null, h("button", { class: "btn", id: "samples", on: { click: () => CC.set({ ds: sample[0][0], trace: null, step: null, f: {} }) } }, "Open the sample traces"))), h("div", { class: "plate" }, capture()));
      const at = place(list, t), names = ["OpenTelemetry", "OpenInference", "LangSmith"], mine = names.indexOf(t.format), raw = Object.entries(x.raw || {});
      const rows = !x.messages_in ? [] : FIELDS.filter(([, kinds]) => kinds === "*" || kinds.split(" ").includes(x.kind));
      const time = timeBy(t), total = time.reduce((a, [, v]) => a + v, 0);
      return h("div", null,
        h("div", { class: "hero anat" }, h("div", { class: "row spread" }, h("div", { class: "row" }, formats, h("span", { class: "dim small" }, formats ? "The same made-up trace, as each format records it" : `${ds.name}, ${t.format}`)),
          h("div", { class: "row tight" }, h("button", { class: "btn", id: "a-prev", disabled: at === 0, on: { click: () => turnTo(list, at - 1) } }, "Previous"), h("select", { id: "a-pick", "aria-label": "Trace", on: { change: (e) => turnTo(list, +e.target.value) } }, list.slice(0, 500).map((y, i) => h("option", { value: i, selected: y.id === t.id }, `${i + 1}. ${(txt(y.input) || `${y.id}, no text recorded`).slice(0, 60)}`))), h("button", { class: "btn", id: "a-next", disabled: at === list.length - 1, on: { click: () => turnTo(list, at + 1) } }, "Next"))),
          h("div", { class: "ends" }, h("div", null, h("p", { class: "dim small" }, "Asked"), h("p", { class: "clip say" }, txt(t.input) || "Not recorded")), h("div", null, h("p", { class: "dim small" }, "Answered"), h("p", { class: "clip say" }, txt(t.output) || "Not recorded"))),
          h("dl", { class: "stats" }, [["Time", took(t.ms)], ["Steps", t.n_steps ?? t.steps.length], ["Tokens in", t.tokens.in ?? "n/a"], ["Tokens out", t.tokens.out ?? "n/a"], ["Failed steps", t.steps.filter((y) => y.error).length]].map(([a, b]) => h("div", null, h("dt", null, a), h("dd", { class: "num" }, fmt(b)))))),
        h("div", { class: "plate" },
          panel({ id: "steps", title: "Steps over time", w: 7, sub: "Click a step to look inside. Up and down move between steps, left and right between traces.", table: { cols: ["Step", "Kind", "Starts at", "Takes", "Tokens in", "Tokens out", "Error"], rows: t.steps.map((y) => [y.name, ABOUT[y.kind][0], took(y.at), took(y.ms), y.tokens.in ?? "", y.tokens.out ?? "", y.error || ""]) } },
            waterfall(t, { current: x, open: (y) => CC.set({ step: y.id, allMsgs: false }) }), waterKey(t),
            time.length > 1 && block("Where the time went", bars(time.map(([k, v]) => ({ label: ABOUT[k][0], value: v, note: `${took(v)}, ${pct(v / total)}`, hue: "var(--ink)" })))),
            h("p", { class: "dim small", css: { "max-width": "68ch" } }, "A trace says what ran, not whether the answer was right. A step with no error can still hold a wrong answer, so reading and labeling are still yours to do."),
            h("div", { class: "row" }, h("button", { class: "btn", id: "a-read", on: { click: () => CC.openTrace(t.id) } }, "Open in Traces"), CC.state.research.topics.some((y) => y.slug === "opentelemetry-traces") && link("Read the OpenTelemetry research", () => CC.go("research", { topic: "opentelemetry-traces", report: false })))),
          panel({ w: 5, well: true }, h("div", { class: "stack inside" }, stepDetail(x, t))),
          panel({ id: "fields", title: "What each format calls it", w: 12, sub: `The parts of this step, with the value it holds here. ${mine < 0 ? "" : `This file is ${t.format}.`}` },
            h("div", { class: "scroll" }, h("table", { class: "fields" }, h("thead", null, h("tr", null, ["Part", "In this step", ...names].map((n, i) => h("th", { class: i - 2 === mine && "on" }, n)))),
              h("tbody", null, rows.map(([label, , get, ...keys]) => { const v = get(x, t); return h("tr", null, h("td", null, label), h("td", null, v == null || v === "" ? h("span", { class: "dim" }, "not recorded") : h("span", { class: "clip" }, fmt(v))), keys.map((k, i) => h("td", { class: i === mine && "on" }, h("code", null, k)))); })))),
            h("div", null, link(CC.ui.attrs ? "Hide the recorded attributes" : `Show all ${raw.length} recorded attributes`, () => CC.set({ attrs: !CC.ui.attrs }))),
            CC.ui.attrs && grid({ cols: ["Attribute", "Value"], rows: raw.map(([k, v]) => [h("code", null, k), h("span", { class: "mono" }, txt(v).slice(0, 400))]) }),
            h("p", { class: "dim small", css: { "max-width": "80ch" } }, "OpenTelemetry's AI names are still marked as in development, so they can change, and many libraries still send older ones. The reader accepts both. Names checked in December 2026.")),
          capture()));
    } });

  const place = (list, t) => list.findIndex((y) => y.id === t.id);
  function now() {
    const ds = CC.dataset(), list = (ds?.traces || []).filter((t) => stepsOf(t)?.length), t = CC.full(ds, list.find((y) => y.id === CC.ui.trace) || list[0]);
    return { ds, list, t, x: t && (t.steps.find((y) => y.id === CC.ui.step) || t.steps[0]) };
  }
  function turnTo(list, i) { const t = list[Math.max(0, Math.min(list.length - 1, i))]; CC.set({ trace: t.id, step: null, allMsgs: false, f: {} }); }
}
