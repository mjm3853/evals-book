---
title: How product managers lead evals
question: How can a technical PM lead on the what and why?
status: done
checked: 2026-12-27
recheck_by: 2027-06-30
chapters: [3, 4, 5, 9]
---

# How product managers lead evals

**Bottom line:** the PM owns the definition of good, reads real outputs every week and decides what
is safe to ship. Engineering owns how each check is built and run. This rests mostly on expert
opinion; no study was found showing that PM-led evals produce better products.

## Who decides what

| PM decides | Engineering decides |
|---|---|
| What a good outcome is, and pass or fail on real outputs | Whether it is specific enough to check |
| Which failures matter most | Code check, LLM judge or human review |
| Ship, hold or roll back, against limits agreed earlier | Prompt, model and architecture |

When the subject needs real expertise, such as law, medicine or finance, a domain expert should
judge the outputs instead of the PM.

## What matters

- **Read the outputs yourself.** Start with about 100 traces beside an engineer, then 10–20 a week.
- **Hand over a one-page brief for each check.** Say what must be true, why it matters, and give
  passing and failing examples. Leave the method open.
- **Agree what a score will change.** Sort failures into blocks release, stay under a limit, and
  watch only.
- **Ask how often the judge is wrong,** in both directions.
- **Describe the failure, not the fix.** Asking for a specific prompt change takes over the how.

## A first month

1. Define good in plain words and read 30 traces.
2. Read on to about 100, then group and rank the failures.
3. Fix the obvious ones and write briefs for the rest.
4. Agree release rules and make one real ship decision with them.

## Be careful with

- The split of decisions and the schedule are partly the AI researcher's synthesis.
- Many sources sell eval tools or courses, and some were read in part or second-hand.

[Full report and sources](report.md)
