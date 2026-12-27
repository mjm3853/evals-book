---
title: Eval tools and best practices
question: What do good teams do, and which tools help?
status: done
checked: 2026-12-27
recheck_by: 2027-02-01
chapters: [3, 5, 8, 9, 10]
---

# Eval tools and best practices

**Bottom line:** keep LangSmith for traces, datasets and experiments. Build the review screen,
evaluators and judge checks yourself. This is a judgment from published sources; the tools were
not tested side by side.

## What matters

- **Start with failures you have seen.** Read about 100 traces, then turn real failures into tests.
- **Prefer pass/fail to a 1–5 score.** A fail tells you to fix something; a 3 doesn't.
- **Don't rely on LangSmith's judge alignment score alone.** It is plain agreement. If 90% of
  traces pass, a judge that passes everything scores 90% and catches nothing. `evals_book.metrics`
  does the stronger check.
- **Copy labelled traces out of LangSmith.** Base traces expire after 14 days.
- **A custom review screen gets the warmest praise,** though some people would start with
  Label Studio.

## If LangSmith stops fitting

| Need | Try first |
|---|---|
| Self-hosting or lower cost | Langfuse |
| Local, notebook-first work | Arize Phoenix |
| Tests that block a pull request | pytest or promptfoo |
| Sandboxed agent tasks | Inspect AI |

## Be careful with

- Bulk export is Enterprise-only for LangSmith accounts created after August 3, 2026. Older Plus
  accounts lose it on February 1, 2027.
- User opinion comes from a few sites, and many comparisons are written by vendors.

[Full report and sources](report.md)
