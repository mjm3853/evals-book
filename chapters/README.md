# Chapters

One folder per chapter. Each `notes.md` lists that chapter's sections as a checklist, followed by
space for notes and an exercise log. Longer, self-contained investigations go in `experiments/`.

The book is built around the **Analyze → Measure → Improve** lifecycle.

| Part | Chapter | Related code in this repo |
|---|---|---|
| I. Foundations | [1. Introduction](ch01/notes.md) | |
| | [2. LLMs and Evaluation Basics](ch02/notes.md) | `evals_book.llm` |
| II. The Analyze Phase | [3. Error Analysis](ch03/README.md) | `evals_book.synthetic`, `evals_book.annotation`, ch03 scripts |
| | [4. Collaborative Evaluation Practices](ch04/notes.md) | `evals_book.metrics` (agreement, Cohen's kappa) |
| III. The Measure Phase | [5. Implementing Automated Evaluators](ch05/notes.md) | `llm.judge`, `data.split`, `metrics` (TPR/TNR, corrected success rate, bootstrap) |
| | [6. Evaluating Multi-Turn Conversations](ch06/notes.md) | |
| | [7. Evaluating Retrieval-Augmented Generation](ch07/notes.md) | |
| | [8. Evaluating Tool Use and Complex Agents](ch08/notes.md) | |
| IV. Production and Improvement | [9. Continuous Integration and Deployment for LLM Agents](ch09/notes.md) | |
| | [10. Interfaces for Human Review](ch10/notes.md) | ch03 `annotate.py` is a minimal starting point |
| | [11. Data Analysis for Traces](ch11/notes.md) | |
| | [12. Improving LLM Agents](ch12/notes.md) | |

Chapters with no code listed are left for you to implement as you read (for example the
retrieval metrics in chapter 7 or the transition failure heatmap in chapter 8).
