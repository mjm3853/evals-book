# Eval tools and best practices compared

Researched 2026-12-27. Short version: [README.md](README.md). User opinions are paraphrased; follow the links for the original wording.

## Recommendation

Keep LangSmith as the place traces, datasets and experiments live. Build the parts that need judgment yourself: the review screen, the evaluators and the checks on your LLM judges.

| Job | Use | Why |
| --- | --- | --- |
| Store traces, datasets, experiments | LangSmith | This workspace assumes LangSmith is available, and the major platforms now cover similar ground |
| Read traces and find failure modes | A small custom viewer, or LangSmith annotation queues if you are the only reviewer | This is where custom tools get the strongest praise |
| Check an LLM judge against your labels | Your own code | LangSmith reports overall agreement, which can hide a judge that misses failures |
| Block regressions on pull requests | pytest, or promptfoo for prompt and model grids | Both keep test cases in the repo |
| Sandboxed agent tasks | Inspect AI | It runs each sample in its own sandbox |

Switching platforms makes sense for three reasons: you need to self-host without an enterprise contract, trace costs grow, or you need bulk export on a non-enterprise plan. Langfuse is the first alternative to try in those cases, and Phoenix is designed to run locally.

This recommendation is my reading of the sources below. I did not run the tools side by side.

## Best practices

The strongest shared advice is to read real traces before choosing metrics or tools.

1. **Start with error analysis.** Husain and Shankar [recommend reviewing at least 100 traces](https://hamel.dev/blog/posts/evals-faq/) and report spending 60–80% of development time on error analysis and evaluation.
2. **Turn real failures into tests.** Anthropic says [20–50 simple tasks drawn from real failures](https://www.anthropic.com/research/demystifying-evals-for-ai-agents) is a great start.
3. **Prefer pass/fail to 1–5 scores.** [A fail is a clear signal to fix something, while a 3 is ambiguous](https://newsletter.pragmaticengineer.com/p/evals).
4. **Use code checks where you can and LLM judges where you must.** [Code is fast, cheap and reproducible but brittle; judges handle nuance but need calibrating against people](https://www.anthropic.com/research/demystifying-evals-for-ai-agents).
5. **Validate every judge.** Split your labels into train, dev and test sets, then [measure true positive and true negative rates](https://hamel.dev/blog/posts/evals-faq/). Correct the reported pass rate for judge error and give a confidence interval, as [an ICML 2026 paper](https://arxiv.org/abs/2511.21140) sets out.
6. **Expect your criteria to change.** [Grading outputs helps people define what they are grading for](https://arxiv.org/abs/2404.12272).
7. **Grade agents on the result first.** Then [use step-level checks to find where they went wrong](https://hamel.dev/blog/posts/evals-faq/evals-faq.pdf). Run repeated trials when consistency matters.
8. **Separate CI from production monitoring.** [CI protects against known regressions, while sampled live traffic finds new failures](https://hamel.dev/blog/posts/evals-faq/evals-faq.pdf).

**Where the experts disagree**

- **Writing evals before features.** Anthropic [recommends it](https://www.anthropic.com/research/demystifying-evals-for-ai-agents). Husain and Shankar [generally advise against it](https://hamel.dev/blog/posts/evals-faq/). A workable middle is to write them first for requirements you already know, and let error analysis supply the rest.
- **Pass/fail or partial credit.** Anthropic suggests partial credit for tasks with several parts. Separate pass/fail checks for each part give you both.

## LangSmith: what it covers and where it falls short

LangSmith covers the full loop, but three limits affect how you should use it: export, retention and judge validation.

**What it covers**

- [Offline evals on datasets and online evals on live traces](https://docs.langchain.com/langsmith/evaluation), using human review, code rules, LLM judges or pairwise comparison.
- [Annotation queues](https://docs.langchain.com/langsmith/annotation-queues.md) with rubrics, multiple reviewers, and side-by-side comparison of two experiments.
- [Insights Agent and multi-turn evals](https://www.langchain.com/blog/insights-agent-multiturn-evals-langsmith). Insights groups production traces by usage or failure pattern on Plus and Enterprise cloud. Multi-turn evals score whole conversations.

**Limits to plan around**

- **Bulk export is becoming Enterprise-only.** [Accounts created after August 3, 2026 need Enterprise](https://docs.langchain.com/langsmith/data-export.md). Older Plus accounts keep it until February 1, 2027. The [SDK query route](https://docs.langchain.com/langsmith/export-traces.md) remains, at 300 requests per 10 seconds, and is enough for sampling traces to review.
- **Traces expire.** [Base traces last 14 days and extended traces 180 days](https://docs.langchain.com/langsmith/usage-and-billing.md). Copy any trace you label into a dataset or your own files.
- **Online evaluators can raise the bill.** New ones [upgrade the traces they score to extended retention by default](https://docs.langchain.com/langsmith/usage-and-billing.md), and you can opt out only where the project default is base retention.
- **The judge alignment score is plain agreement.** LangSmith defines it as [the percentage of examples where judge and human match](https://docs.langchain.com/langsmith/improve-judge-evaluator-feedback.md). If 90% of traces pass, a judge that passes everything scores 90% and catches no failures.
- **Self-hosting needs Enterprise.**

**Cost.** [Developer is free for one seat and 5,000 base traces a month; Plus is $39 per seat with 10,000](https://www.langchain.com/pricing). The pricing page does not state the overage rate. Two secondary sources put base traces at $5 per 1,000 ([ZenML](https://www.zenml.io/blog/langsmith-pricing.md), [UsagePricing](https://www.usagepricing.com/blueprint/activity/langsmith-2026-07-21-lcu-lsu-reprice)), and UsagePricing says that doubled from $2.50 in July 2026. At that rate, 100,000 base traces a month on one Plus seat is about $489.

## Tools compared

The platforms overlap heavily, so license, hosting and pricing separate them more than features do. A [hands-on test of five platforms](https://theoryvc.com/blog-posts/evaluating-the-evaluators) found near-complete feature parity, with user experience and documentation deciding the winner.

**Platforms**

| Tool | Best at | Main drawback | License and hosting | Entry price |
| --- | --- | --- | --- | --- |
| [LangSmith](https://www.langchain.com/pricing) | LangChain and LangGraph apps; moving from a trace to the playground | Cluttered interface; export and self-hosting limits | Proprietary; self-host on Enterprise | Free, then $39 per seat |
| [Langfuse](https://langfuse.com/pricing.md) | Open source with no per-seat fee | Production self-hosting means running ClickHouse, Postgres, Redis and blob storage | [MIT core; some governance features are paid](https://langfuse.com/resources/engineering/clarifications.md) | Free, then $29 a month |
| [Braintrust](https://braintrust.dev/pricing) | Comparing experiments; clean interface | Every score is metered; big step up to the paid plan | Proprietary; on-prem on Enterprise | Free, then $249 a month |
| [Arize Phoenix](https://www.arize.com/docs/phoenix/self-hosting/license.md) | Local, notebook-first work | Prompt editing drew criticism in a 2025 review | Elastic License 2.0, free to self-host | Free; [hosted AX Pro is $50 a month](https://arize.com/pricing.md) |
| [MLflow](https://mlflow.org/articles/best-llm-evaluation-platforms-2026/) | Teams already using MLflow | I found little independent user comment on its LLM evals | Apache 2.0 | Free to self-host |

**Test frameworks**

These run evals from code and can sit beside LangSmith. Details come from [a November 2026 comparison](https://dev.to/shubhampalriwala/best-llm-evaluation-frameworks-2026-deepeval-vs-ragas-vs-trulens-vs-promptfoo-vs-inspect-3hfk) written by a competing vendor.

| Tool | Best at | Main drawback | License |
| --- | --- | --- | --- |
| promptfoo | YAML tests that fail a pull request; red teaming | Production monitoring is a paid feature | MIT |
| DeepEval | Large metric library with pytest-style tests | Most metrics call an LLM, so every run costs tokens | Apache 2.0 |
| Ragas | Detailed retrieval metrics | No tracing or production features | Apache 2.0 |
| Inspect AI | Sandboxed agent tasks; 200+ ready-made evals | Heavy setup for a simple chatbot | MIT |

**Ownership is shifting.** ClickHouse [acquired Langfuse](https://langfuse.com/resources/engineering/clarifications.md) in January 2026 and says the license is unchanged. OpenAI [announced it would acquire promptfoo](https://openai.com/index/openai-to-acquire-promptfoo/) in March and said it would keep building the open-source project. Helicone was [bought by Mintlify and is in maintenance mode](https://llmtools.cc/blog/llm-observability-acquisitions-2026/), so I would not start there.

## Custom tools people build

The custom tool people build most often in these sources is a trace review screen, usually on top of a vendor’s trace store.

- **Review screens.** Husain and Shankar rank a custom annotation tool as [the investment with the most impact](https://hamel.dev/blog/posts/evals-faq/evals-faq.pdf) in an eval workflow. NurtureBoss, a leasing assistant, [spent a few hours on a viewer](https://newsletter.pragmaticengineer.com/p/evals), reviewed hundreds of traces, and found three issues behind most of its problems.
- **Screens on a vendor backend.** A Langfuse author [built one in an afternoon](https://langfuse.com/blog/2025-11-25-vibe-coding-custom-annotation-ui) because the queues, scores and sign-in already existed. The same post says the default interface is probably enough if you are the only reviewer.
- **Coding agents as trace readers.** FutureSearch wrote [a Claude Code skill that reviews agent traces](https://futuresearch.ai/blog/llm-trace-analysis/). It caught a date-range error that a plain request to review the trace missed.
- **Ready-made skills.** Husain’s [evals-skills](https://hamel.dev/blog/posts/evals-skills/) cover error discovery, judge prompts, judge validation and building a review interface.
- **Evaluators.** The FAQ says to [expect to build most evaluators yourself](https://hamel.dev/blog/posts/evals-faq/what-gaps-in-eval-tooling-should-i-be-prepared-to-fill-myself.html).

Not everyone agrees. In a [Hacker News discussion of that FAQ](https://hn.svelte.dev/item/44430117), one commenter strongly disagreed with building your own annotation tool and preferred Label Studio. Another suggested giving Label Studio about a day, then building a custom view if it doesn’t fit.

## How people feel about them

People like seeing their traces and mostly complain about clutter, learning curves and unpredictable cost. No tool has a clear lead in affection.

| Tool | What people like | What they complain about |
| --- | --- | --- |
| LangSmith | Finding root causes and step-by-step traces ([G2, 4.4 from 106 reviews](https://www.g2.com/products/langsmith/reviews)); a smooth move from trace to playground ([expert panel](https://hamel.dev/blog/posts/eval-tools/)) | Cluttered interface, steep learning curve, costs that are hard to predict (G2) |
| Braintrust | Clean, and easier to navigate than the others ([expert panel](https://hamel.dev/blog/posts/eval-tools/)) | Slow onboarding and rising cost ([G2](https://www.g2.com/products/braintrust-2024-12-22/reviews)); its AI scorer may give false confidence (panel) |
| Langfuse | Self-hosting; [Thoughtworks](https://www.thoughtworks.com/en-br/radar/platforms/langfuse) says it has matured a lot | More complex to self-host since v3 (Thoughtworks); slow updates and SDK breakage in [collected user comments](https://gildhq.com/products/langfuse/signals/sources) |
| Arize Phoenix | Local-first and notebook-friendly; a favorite open-source tool of one [panelist](https://hamel.dev/blog/posts/eval-tools/) | Hard-to-read output panes (panel); [broken links in Arize’s docs](https://theoryvc.com/blog-posts/evaluating-the-evaluators) |
| promptfoo | One user finds it essential for a large set of linked prompts ([Hacker News](https://news.ycombinator.com/item?id=47319587)) | [Breaks down as independent variables grow](https://hn.svelte.dev/item/44430117), says one user |
| Ragas and DeepEval | Ready-made metrics for retrieval and agents | Similar names hide different definitions: on six answers with invented facts, [Ragas caught five and DeepEval none](https://dev.to/nickjlamb/we-gave-the-same-fabricated-answer-to-ragas-and-deepeval-one-scored-it-00-the-other-scored-it-10-57om) |
| Custom | Fits the data and the reviewer | [Maintenance](https://langfuse.com/blog/2025-11-25-vibe-coding-custom-annotation-ui), and [the last 10% is the hard part](https://hn.svelte.dev/item/44430117) |

One Braintrust user on [Hacker News](https://news.ycombinator.com/item?id=47319587) rates it highly but would build the same features with a coding agent if starting again. Another, using promptfoo, Python scripts and Langfuse together, was unhappy with the setup and put it down to how fast things are moving.

**What the surveys show**

- [VentureBeat’s November 2026 poll](https://venturebeat.com/vb-pulse-agentic-reliability-and-evals-report) of 107 people found 36% using LangSmith, 28% custom tooling, 23% Langfuse and 17% Braintrust. People used about three tools each. The sample is small and self-selected.
- In the same poll, custom tooling as the *primary* platform fell from 22% to 8% in a month. That fits a pattern of custom pieces on top of a platform, though the report does not explain the drop.
- [LangChain’s survey](https://www.langchain.com/state-of-agent-engineering) of 1,106 people found 87% run evals, but only 12% are very confident they would catch a quality regression in production. LangChain sells LangSmith.

## How this fits the evals-book workspace

The repo already has most of the custom half, so the missing piece is a link to LangSmith.

1. **Pull traces in.** Add a small importer that samples LangSmith traces with the SDK and writes the JSONL format the repo already uses. Keep the files in `data/raw/`, which git ignores.
2. **Review them** with chapter 3’s `annotate.py`. Your pass/fail labels and notes stay yours.
3. **Validate judges** with `evals_book.metrics`. It already computes true positive and true negative rates and a corrected pass rate with a confidence interval, which LangSmith’s alignment score does not.
4. **Push labels back** to LangSmith as feedback only if you want them beside the traces. [API feedback leaves retention alone](https://docs.langchain.com/langsmith/usage-and-billing.md) unless you ask to extend it.
5. **Leave a second platform for later.** To feel the difference yourself, load the same 30 chapter 3 traces into Phoenix and compare the review experience.

## Limits of this evidence

- **Reddit is mostly missing.** My searches did not return Reddit threads directly. User opinion comes from Hacker News, G2, one expert panel and published write-ups.
- **Many comparisons are written by vendors.** Langfuse, MLflow, LangChain and Agnost AI all sell or maintain a tool in this market.
- **G2 scores are weak evidence.** Braintrust’s page mixes in reviews of an unrelated freelance marketplace. Langfuse had one review, so I left its score out.
- **The expert panel is from 2025.** Interfaces have changed since.
- **Opinions were gathered through a page-reading tool.** They are paraphrased here; check the linked page before quoting anyone.
- **Prices were read from vendor pages in December 2026,** except the LangSmith overage rate, which is second-hand.
- **The book itself was not a source here.** The Husain and Shankar advice comes from their public FAQ and articles.
