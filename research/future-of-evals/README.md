---
title: The future of evals
question: What happens to evals as agents outgrow human attention?
status: done
checked: 2026-12-27
recheck_by: 2027-06-30
chapters: [3, 5, 8, 9, 10]
---

# The future of evals

**Bottom line:** evals will likely shift from scoring outputs to deciding how much freedom an agent
has earned. People will check less and decide more: what counts as harm, whether the checkers work,
and what an agent may never do alone. The pressures are well evidenced. The forecast is judgment.

## What matters

- **Tests are losing their grip.** METR puts one top model at about 40 hours of human work, but the
  plausible range runs from 13 to 2,645.
- **Approving everything is weak protection.** People caught 13.6% of planted dangerous commands in
  one vendor's test. In a small independent study they blocked about 60% of overreach.
- **AI judges are needed but not independent.** Models often make the same mistakes, so agreement
  between judges can be false comfort.
- **Misunderstanding is its own risk.** Agents guess instead of asking, checks can pass without
  proving much, and people can lose their grasp of work they hand over.
- **Rare harm needs limits, not only scores.** Reading 50 random runs a week would find a
  1-in-10,000 failure about once in four years. Permissions, caps and undo cover what nobody sees.

## What to do now

1. Keep reading traces yourself. Everything else depends on knowing what bad looks like.
2. Save human approval for actions that cannot be undone.
3. Split review time between flagged, disputed and random runs.
4. Plant known failures to test your judge, and yourself.
5. Test whether the agent stops to ask when a request is unclear.

## What would change this view

- AI judges shown to be reliable on work people cannot grade.
- Independent studies showing people stay alert over long approval sessions.
- Fixed benchmarks that keep predicting real failures.

## Be careful with

- Rules written in advance are not an easy fix. In one study they stopped less overreach than
  case-by-case approval.
- Much of the evidence is simulated, or comes from AI companies studying their own products. This was
  written by Claude, and four sources are from its maker, Anthropic.
- Some papers were read only in part or as abstracts.

[Full report and sources](report.md)
