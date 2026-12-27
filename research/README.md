# Research

The one page to read. Everything here was researched by AI from public sources and boiled down.
Each topic has a one-page summary, with the full report and its sources underneath.

## The short version

1. **Read real traces before choosing metrics or tools.** Generic scores such as helpfulness or
   ROUGE can look fine while the app fails. ([tools](eval-tools/README.md),
   [finance](financial-services/README.md), [product](pm-led-evals/README.md))
2. **Give one person the final word on what good means, and set the bar before the test.** Agree what
   happens if you miss it. No regulator reviewed publishes a pass mark for generative AI.
   ([product](pm-led-evals/README.md), [finance](financial-services/README.md))
3. **Treat an LLM judge as a model that needs its own test.** Compare it with human labels and
   report both kinds of error. Judges that agree may share the same blind spot.
   ([tools](eval-tools/README.md), [future](future-of-evals/README.md))
4. **Spend human attention where it changes a decision.** Approving everything lets a lot through.
   Save approval for what cannot be undone, and limit what an agent can do.
   ([future](future-of-evals/README.md))
5. **Buy the storage, build the judgment.** Use a platform for traces, in the standard format, with
   prompts and replies turned on. Write the review screen, evaluators and judge checks yourself.
   ([tools](eval-tools/README.md), [traces](opentelemetry-traces/README.md))

## Topics

| Topic | The question it answers | Checked | Recheck by |
|---|---|---|---|
| [Eval tools and best practices](eval-tools/README.md) | What do good teams do, and which tools help? | 2026-12-27 | 2027-02-01 |
| [Financial services](financial-services/README.md) | What changes when the bar is high and regulated? | 2026-12-27 | 2027-03-31 |
| [How product managers lead evals](pm-led-evals/README.md) | How can a technical PM lead on the what and why? | 2026-12-27 | 2027-06-30 |
| [OpenTelemetry traces](opentelemetry-traces/README.md) | What is inside a standard trace, and which advanced features are worth it? | 2026-12-27 | 2027-03-31 |
| [The future of evals](future-of-evals/README.md) | What happens to evals as agents outgrow human attention? | 2026-12-27 | 2027-06-30 |

## When you reach a chapter

| Chapter | Worth knowing from the research |
|---|---|
| 3. Error Analysis | Read traces with product and engineering together; tag failures with severity and, in regulated work, the rule they breach |
| 4. Collaborative Evaluation Practices | Bring in risk or compliance reviewers; keep labellers independent for high-risk uses |
| 5. Implementing Automated Evaluators | Write a one-page brief for each check; report false passes separately, with a confidence interval |
| 6. Evaluating Multi-Turn Conversations | Test attacks over at least five turns; each turn may be its own trace, joined by a conversation ID |
| 7. Evaluating Retrieval-Augmented Generation | Test faithfulness to approved text, stale documents and out-of-scope questions |
| 8. Evaluating Tool Use and Complex Agents | Grade the final state first, then use step checks to find the cause; run each task more than once; test whether it asks when unsure |
| 9. Continuous Integration and Deployment for LLM Agents | Use CI for known regressions and sampled live traffic for new ones; agree release rules first |
| 10. Interfaces for Human Review | Hide the AI's verdict until the reviewer has decided |

These map to chapter titles, not to the book's text.
