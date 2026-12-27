# How product managers can lead evals

Researched 2026-12-27. Short version: [README.md](README.md). Rows and points marked as a synthesis or suggestion are the AI researcher's, not a source's. Opinions are paraphrased; follow the links for the original wording.

A PM leads evals by owning the definition of good, reading real outputs every week, and deciding what is safe to ship. Engineering owns how each check is built and run. The strongest advice in these sources is that the PM should judge outputs personally, not just review a dashboard.

## Who decides what

The PM decides which failures matter and how much. Engineering decides how to detect and fix them. The split below is my synthesis; the links show where a source supports it.

| Decision | PM | Engineering | Source |
| --- | --- | --- | --- |
| What a good outcome is | Decides | Tests whether it is specific enough to check | [Khan: PM sets the “what”, engineer the “how”](https://amankhan1.substack.com/p/how-ai-pms-and-ai-engineers-collaborate) |
| Pass or fail on a real output | Decides, or names the domain expert who does | Flags tool and retrieval errors | [Husain and Shankar on PMs and engineers](https://hamel.dev/blog/posts/evals-faq/should-product-managers-and-engineers-collaborate-on-error-analysis-how.html) |
| Which failures to work on first | Decides, using frequency and harm | Estimates effort and likely cause | My synthesis |
| Code check, LLM judge or human review | Asks what it costs and misses | Decides | [Khan](https://amankhan1.substack.com/p/how-ai-pms-and-ai-engineers-collaborate) |
| Whether an LLM judge can be trusted | Supplies the labels it is tested against | Measures how often it is wrong | [Husain on LLM judges](https://hamel.dev/blog/posts/llm-judge/) |
| Prompt, model and architecture | States the constraint, such as cost or tone | Decides | My synthesis; teams vary on prompts |
| Ship, hold or roll back | Decides, against limits agreed beforehand | Can stop a release on technical grounds | My synthesis |

**The PM is not always the right judge.** Husain and Shankar recommend [one domain expert as the final word on quality](https://hamel.dev/blog/posts/evals-faq/how-many-people-should-annotate-my-llm-outputs.html) for most small and medium companies. That can be the PM when the PM knows the users and subject well. For legal, medical or financial judgments, recruit the real expert and protect their time. Husain [warns strongly against a convenient stand-in](https://hamel.dev/blog/posts/llm-judge/), such as the expert’s boss.

## What the PM does at each stage

The PM’s work is heaviest in Analyze, where product judgment matters most. The stages and chapter titles follow the book’s published table of contents.

| Stage | PM does | PM produces | Book chapter |
| --- | --- | --- | --- |
| Analyze | Picks the user types and situations to cover. Reads traces with an engineer, marks pass or fail, and writes why. | Labeled traces with notes | 3. Error Analysis |
| Analyze | Groups notes into a short list of failure types and ranks them. | Ranked failure list with definitions | 3. Error Analysis |
| Analyze | Settles disagreements between reviewers and rewrites unclear definitions. | A rubric others can apply | 4. Collaborative Evaluation Practices |
| Measure | Chooses which failures deserve an ongoing check. Supplies labels to test any LLM judge. | Eval brief for each check | 5. Implementing Automated Evaluators |
| Improve | Sets release limits and reviews live samples. Feeds new failures back into the list. | Ship decision and next priorities | 9. Continuous Integration and Deployment for LLM Agents |

**How much to read.** Husain and Shankar suggest [at least 100 traces, stopping when new ones reveal nothing new, then 10–20 a week](https://hamel.dev/blog/posts/evals-faq/). OpenAI suggests [50 to 100 early outputs](https://openai.com/index/evals-drive-next-chapter-of-ai).

**Expect the rubric to move.** Research on LLM graders found that people need criteria to grade, but [grading also helps them define the criteria](https://arxiv.org/abs/2404.12272). Changing a definition after reading outputs is normal. Date the change and recheck old labels.

### A one-page eval brief

This is the PM’s main handoff to engineering. It says what must be true and why, and leaves the method open. The format and example are mine, using an invented bookstore support assistant.

| Field | Example |
| --- | --- |
| User and job | A customer wants to know if they can return a book |
| Good outcome | The answer matches the current return policy, or hands off to a person |
| Failure | States a return window or exception that is not in the policy |
| Why it matters | We may have to honor a promise we never made |
| Examples | Five passes and five fails, each with a one-line reason |
| Release rule | Any confirmed case in the release test set blocks launch |
| After launch | Review a weekly sample; pause returns answers if a case is confirmed |
| Owner of the call | Named PM or policy expert |

## Turning evals into ship decisions

A score helps only if the team agreed beforehand what it would change. Google’s People + AI Guidebook offers a template: [if a metric for a feature crosses a meaningful threshold, we will take a specific action](https://pair.withgoogle.com/chapter/user-needs/).

1. **Sort failures by harm.** I suggest three groups: blocks release, must stay under a limit, and watch only. The PM owns the sorting.
2. **Say which mistake is worse.** The same guidebook warns against [weighing false positives and false negatives equally by default](https://pair.withgoogle.com/chapter/user-needs/). Wrongly refusing a customer and wrongly promising a refund have different costs.
3. **Ask how wrong the measurement is.** For an LLM judge, ask for [true positive and true negative rates, not just agreement](https://hamel.dev/blog/posts/llm-judge/). Agreement looks high when most outputs pass.
4. **Distrust a perfect score.** Husain and Shankar say passing 100% [likely means the evals are not challenging enough](https://hamel.dev/blog/posts/evals-faq/). That applies to the whole suite, not to release blockers, which should pass.
5. **Check that scores predict user outcomes.** Spotify’s data scientists use [evals to drop weak candidates and A/B tests to confirm real users respond](https://engineering.atspotify.com/2026/5/better-experiments-with-llm-evals-a-funnel-not-a-fork). They say uncalibrated evals shouldn’t count as evidence.

The link to outcomes can be weak. In [a 2026 paper by a Spotify author](https://arxiv.org/pdf/2610.10142), LLM ratings of how informative a headline was barely predicted clicks across 183 headline tests. Its method would have sent every change to an A/B test. The rating and the outcome measured different things, which is exactly the mismatch a PM should catch.

## Running it with a team

Start with one feature and one shared reading session, not a platform or a metrics program. The schedule is my suggestion, built from the practices above.

**First month**

1. **Week 1:** Write the good outcome in plain words. Read 30 traces side by side with an engineer.
2. **Week 2:** Read on to about 100. Group the notes and rank the failures.
3. **Week 3:** Let engineering fix the obvious ones first. Write eval briefs for the failures that remain.
4. **Week 4:** Agree release rules, run the checks on a real change, and make one ship decision with them.

**Each week after that**

- PM and engineer read 10–20 fresh traces together, including some that passed every check.
- PM updates the ranked failure list and names the one to work on next.
- Repeat the full review after a new feature, prompt change or model switch, as [Husain and Shankar advise](https://hamel.dev/blog/posts/evals-faq/).

**Questions a PM can ask without stepping into the how**

- Which user problem does this check protect?
- Can you show me three outputs it failed and three it passed?
- Who labeled the examples, and when did we last disagree with the judge?
- What failure have users seen that no check catches?
- What will we do differently if this number drops?

**Reporting upward.** Husain and Shankar advise [showing what you found in the data instead of selling “evals”](https://hamel.dev/blog/posts/evals-faq/). They rarely find dashboards helpful. Say what changed, the likely cause and what happens next.

## What teams report

Published examples support close product involvement, but few describe the PM’s job in detail.

- **Honeycomb:** [Phillip Carter, a product manager](https://www.honeycomb.io/author/phillip-carter), was the domain expert for its Query Assistant. Carter judged outputs and wrote critiques, and the LLM judge [passed 90% agreement with those judgments in three rounds](https://hamel.dev/blog/posts/llm-judge/). The process also showed Carter where the human judgments were inconsistent.
- **DoorDash:** Strategy and operations set the quality bar. PMs [turn it into rubrics and calibrate judges themselves](https://ai.engineer/talks/bMjlRrWjdT0-ai-evals-cross-functional-teams), while engineering provides the data and tools. In one example, judge agreement rose from 26% to 85%.
- **Anthropic:** It recommends a dedicated team for eval infrastructure, with [domain experts and product teams contributing most tasks](https://www.anthropic.com/research/demystifying-evals-for-ai-agents). Its research PMs reportedly write [30 to 40 examples per major feature](https://thenewstack.io/anthropic-evals-replace-prds/).
- **Dropbox:** Evaluation [was shared across teams](https://www.dropbox.jobs/en/our-blog/tech-blog/a-practical-blueprint-for-evaluating-conversational-ai-at-scale/). Shared dashboards replaced hallway debates between product and engineering, which is a counterpoint to the advice on dashboards above.

**The common failure is not knowing what to do with results.** In [interviews with 19 practitioners](https://arxiv.org/html/2604.16304v1), 17 had trouble turning evaluation results into product improvements. Closing that gap is a natural job for a PM. No participant was listed as a product manager, so the study does not test that idea.

## Where the experts disagree

| Question | One view | Other view | What I would do |
| --- | --- | --- | --- |
| Do evals replace the PRD? | Braintrust: [the eval is the spec](https://www.braintrust.dev/blog/evals-are-the-new-prd) | O’Reilly Radar authors: [evals alone are not enough](https://www.oreilly.com/radar/evals-are-not-all-you-need/) | Keep a short PRD for the why; attach eval briefs for the what |
| Write evals before building? | Anthropic: [yes, to define planned capabilities](https://www.anthropic.com/research/demystifying-evals-for-ai-agents) | Husain and Shankar: [generally not](https://hamel.dev/blog/posts/evals-faq/) | Write known must-nots first; let trace reading supply the rest |
| Test before launch or watch after? | Braintrust: [prefer evals to A/B tests where you can](https://www.braintrust.dev/blog/ab-testing-evals) | Raindrop: [agents are too complex to test fully, but can be monitored](https://raindrop.ai/blog/thoughts-on-evals/) | Do both, weighted by how costly a live failure is |
| Who should lead? | Husain and Shankar: [a PM or domain expert](https://hamel.dev/blog/posts/evals-faq/should-product-managers-and-engineers-collaborate-on-error-analysis-how.html) | dscout: [UX researchers may be well placed](https://dscout.com/people-nerds/ai-human-touch-researchers-lead-ai-evals) | Pick whoever knows the user best, and name one person |

Braintrust and Raindrop sell competing approaches, so read both as interested parties.

## Common ways PMs get this wrong

- **Handing the reading to others.** Outsourcing error analysis is [usually a mistake](https://hamel.dev/blog/posts/evals-faq/should-i-outsource-annotation-and-labeling-to-a-third-party.html), because product knowledge gets lost.
- **Accepting a vendor’s definition of good.** Teresa Torres: [defining correctness is the product team’s job](https://www.producttalk.org/ai-evals/).
- **Asking for “more helpful”.** Vague goals can’t be checked. Give a pass, a fail and the reason.
- **Prescribing the fix.** “Change the prompt to say X” takes the how away from engineering. Describe the failure and its cost instead.
- **Setting a target number too early.** “Get to 95%” means little before anyone has read the outputs or tested the judge.
- **Treating evals as a launch gate only.** OpenAI notes they [continue after launch](https://openai.com/index/evals-drive-next-chapter-of-ai).

The third, fourth and fifth points are my judgment.

## Limits of this evidence

- **It is mostly expert opinion.** I found no study showing that PM-led evals produce better products.
- **Many sources sell something.** Braintrust, Raindrop and dscout sell products; Husain, Shankar and Khan have taught paid courses.
- **I read only the book’s table of contents.** Advice from Husain and Shankar comes from their public posts. Two [Lenny’s Newsletter](https://www.lennysnewsletter.com/p/building-eval-systems-that-improve-your-ai-product) pieces on this topic are partly behind a paywall, so I did not rely on them.
- **Some sources were read in part or second-hand.** I read most of the interview study and the Spotify paper, but not their final pages. The DoorDash details come from a talk write-up, and the Anthropic PM practice from a news report.
- **Opinions were gathered through a page-reading tool.** They are paraphrased here; check the linked page before quoting anyone.

For tools and general practice, see [Eval tools and best practices](../eval-tools/README.md). For regulated settings, see [Evals in financial services](../financial-services/README.md).
