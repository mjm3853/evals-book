---
title: OpenTelemetry traces
question: What is inside a standard trace, and which advanced features are worth it?
status: done
checked: 2026-12-27
recheck_by: 2027-03-31
chapters: [3, 6, 7, 8, 9]
---

# OpenTelemetry traces

**Bottom line:** a trace is a set of timed steps, called spans, that share an ID and point to their
parents. The base format is stable and safe to build on. The AI field names on top of it are still
changing, so record which version you used.

## What matters

- **Each span answers five questions.** What ran, when, under which step, with what details, and
  did it crash.
- **"No error" does not mean a good answer.** Status covers software failures. A fluent, wrong
  reply looks healthy.
- **Prompts and replies are left out by default.** Without turning them on, you get timing and
  token counts but nothing to judge.
- **Add up tokens from model calls only.** Agent steps can repeat the same tokens.
- **Keep your labels in your own file,** keyed by trace and span ID.

## Advanced features

| Feature | Good for | The catch | Now? |
|---|---|---|---|
| Content capture | Seeing what was said | Copies sensitive text | Yes, cleared data |
| Links | Joining a later evaluation to its trace | Tools show them unevenly | Yes |
| Evaluation events | Verdict beside the evidence | No field for who judged | Try |
| Cross-service context | One trace across services | One gap splits it | When needed |
| Span events | Moments within a step | Writing them is being retired | Read only |
| Baggage | Tagging every step | Goes to every service called | Rarely |
| Head sampling | Cheap, random cut | Misses rare failures | No |
| Tail sampling | Keeping errors and slow runs | Hard to run; skews rates | No |
| Collector | Masking and routing | Another service to run | Later |

"Now?" is a judgment for a small learning project.

## Be careful with

- The AI conventions had their first separate release in November 2026, with many breaking changes.
- LangSmith drops a span if its parent never arrives, even after a successful upload.
- No trace was sent to LangSmith or another tool for this. OpenInference, the main alternative
  naming scheme, was not compared.

[Full report and sources](report.md)
