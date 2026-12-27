# Evals for AI in financial services

Researched 2026-12-27. Short version: [README.md](README.md).

No regulator reviewed here publishes a pass mark for generative AI. They expect a firm to set its own bar before testing, justify it by risk, and keep the evidence. In the US, the April 2026 bank model risk guidance [leaves generative and agentic AI out of scope](https://www.federalreserve.gov/supervisionreg/srletters/SR2602a1.pdf), so the burden of defining “good enough” sits with the firm.

## Practices to adopt

1. **Tier each use case by harm, then set the bar.** Singapore’s MAS expects [formal independent validation before deployment](https://www.mas.gov.sg/-/media/mas-media-library/regulation/guidelines/bd/guidelines-on-artificial-intelligence-risk-management-for-financial-institutions/guidelines-on-artificial-intelligence-risk-management.pdf) for high-materiality uses, and accepts lighter documented review, such as peer review, for the rest.
2. **Agree thresholds before running the test.** One firm the UK’s FCA cites as good practice had business and model risk teams agree [red, amber and green thresholds with predefined actions](https://www.fca.org.uk/publications/good-poor-practice/ai-financial-services) (Case P). Use zero tolerance for a short list of prohibited behaviours and a target rate for everything else.
3. **Start from your own failures, not generic scores.** Husain and Shankar’s FAQ calls error analysis [the most important activity in evals](https://hamel.dev/blog/posts/evals-faq/) and warns that generic helpfulness scores create false confidence. SumUp found that ROUGE [barely separated accurate from inaccurate](https://medium.com/inside-sumup/evaluating-the-performance-of-an-llm-application-that-generates-free-text-narratives-in-the-context-c402a0136518) financial-crime narratives.
4. **Treat an LLM judge as a model that needs validation.** Compare it with expert labels on held-out data, report both error directions, and [correct the pass rate for judge error](https://arxiv.org/html/2511.21140v3). In a compliance check, the costly error is usually the judge passing something an expert would fail.
5. **Report uncertainty and run agents more than once.** NIST’s draft asks for [uncertainty by source](http://nvlpubs.nist.gov/nistpubs/ai/NIST.AI.800-2.ipd.pdf), separating repeated runs from the choice of test items. As a rule of thumb, zero failures in 300 independent cases only supports a failure rate below about 1% at 95% confidence.
6. **Attack it over several turns.** On one finance red-team set, attack success kept rising [between the second and fifth turns](https://arxiv.org/html/2603.10807v1) for nearly all models. A single-turn safety test will overstate safety.
7. **Test the human reviewer too.** The FCA describes reviewers who drifted into [accepting AI recommendations without scrutiny](https://www.fca.org.uk/publications/good-poor-practice/ai-financial-services) (Case O). Blind review, where staff decide before seeing the AI’s answer, gives a cleaner comparison (Case N).
8. **Keep evidence someone else could re-run.** Log prompts, responses, model versions, judge versions, dataset versions and sign-offs. [FINRA](https://finra.org/rules-guidance/guidance/reports/2026-finra-annual-regulatory-oversight-report/gen-ai) and MAS both point to prompt and output logs with model versions.
9. **Re-test on change and on a schedule.** Model upgrades, prompt edits and new tools all count as changes in [Singapore’s agent testing guide](https://www.imda.gov.sg/assets/603572eb-724a-46cf-ac12-14fe38e1558c.pdf).

## Rules and standards

MAS and the FCA have the most usable detail on testing. The US material is thinner for generative AI, and most of it is voluntary.

| Source | Status | What it means for evals |
| --- | --- | --- |
| [MAS AI risk guidelines](https://www.mas.gov.sg/-/media/mas-media-library/regulation/guidelines/bd/guidelines-on-artificial-intelligence-risk-management-for-financial-institutions/guidelines-on-artificial-intelligence-risk-management.pdf) (Singapore) | Issued 7 Oct 2026; phased in from Oct 2027 to Oct 2028 | Documented metrics and thresholds, error analysis, sub-population and adversarial testing, tests on the firm’s own data for third-party AI |
| [FCA good practice review](https://www.fca.org.uk/publications/good-poor-practice/ai-financial-services) (UK) | Published 19 Oct 2026; creates no new requirements | Worked cases on output criteria, thresholds, LLM judges, blind review and outcome monitoring |
| [PRA SS1/23](https://www.bankofengland.co.uk/prudential-regulation/publication/2023/may/model-risk-management-principles-for-banks-ss) (UK) | In effect since May 2024; current version April 2026 | Model risk principles for UK banks with internal model approval; applies whatever the technology |
| [SR 26-2 / OCC 2026-13](https://www.federalreserve.gov/supervisionreg/srletters/SR2602a1.pdf) (US) | 17 Apr 2026; non-binding; mainly banks above $30 billion | Excludes generative and agentic AI. Its ideas of effective challenge, outcomes analysis and ongoing monitoring still transfer well |
| [FINRA 2026 oversight report](https://finra.org/rules-guidance/guidance/reports/2026-finra-annual-regulatory-oversight-report/gen-ai) (US) | Considerations, not new rules; existing rules such as 3110 apply | Test privacy, integrity, reliability and accuracy; monitor prompts and outputs; track agent actions |
| [Regulation B, section 1002.9](https://www.consumerfinance.gov/rules-policy/regulations/1002/9/) (US) | Binding | Credit denials need specific principal reasons, so test that stated reasons match the real drivers |
| [FS AI RMF](http://cyberriskinstitute.org/artificial-intelligence-risk-management/) (US) | Voluntary; [released by Treasury](https://home.treasury.gov/news/press-releases/sb0401) Feb 2026 | 230 control objectives by adoption stage, with examples of evidence; download needs a form |
| [EU AI Act](https://ai-act-service-desk.ec.europa.eu/en/ai-act/timeline/timeline-implementation-eu-ai-act) | High-risk rules delayed to 2 Dec 2027 | Covers [credit scoring of individuals, and life and health insurance pricing](https://ai-act-service-desk.ec.europa.eu/en/ai-act/annex-3); providers must [declare accuracy levels and metrics](https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-15) |
| [NIST AI 800-2](https://www.nist.gov/news-events/news/2026/01/towards-best-practices-automated-benchmark-evaluations) | Draft; comments closed 31 Mar 2026 | Nine practices for running and reporting automated benchmarks |
| [NIST AI 800-3](https://www.nist.gov/publications/expanding-ai-evaluation-toolbox-statistical-models) | Published Feb 2026 | Separates the score on a fixed test set from expected performance on similar items |
| [IMDA starter kits](https://www.imda.gov.sg/-/media/imda/files/about/emerging-tech-and-research/artificial-intelligence/starter-kit-for-testing-llm-based-applications-for-safety-and-reliability.pdf) (Singapore) | Voluntary; LLM apps Jan 2026, [agents](https://www.imda.gov.sg/assets/603572eb-724a-46cf-ac12-14fe38e1558c.pdf) Oct 2026 | Practical test design, including test set size, multi-run testing and full trajectory logs |
| [ISO/IEC 42119 series](https://www.sgs.com/en-us/news/2026/01/announcing-the-iso-iec-42119-series-a-new-era-for-ai-testing-and-assurance) | Part 2 published 2025; red teaming and generative AI parts were in development as of Jan 2026 | Future vocabulary for AI testing and assurance |

### US points still moving

- **Bank AI guidance.** The Fed, OCC and FDIC [said in April](https://www.occ.treas.gov/news-issuances/news-releases/2026/nr-occ-2026-29.html) they would ask for information on banks’ use of AI. A [22 December law firm review](https://www.foley.com/insights/publications/2026/12/ai-in-fintech-consumer-financial-services-and-small-business-finance-looking-ahead-to-2027/) had not seen it published.
- **Agent oversight.** Reuters, [as reported by ComplexDiscovery](https://complexdiscovery.com/us-bank-regulators-ask-whether-lenders-can-stop-their-ai-agents/), says examiners are asking banks whether they can audit and shut down AI agents.
- **Credit explanations.** Many articles still cite CFPB Circulars 2022-03 and 2023-03 on AI credit denials. Both were [withdrawn on 12 May 2025](https://www.consumerfinance.gov/compliance/guidance/withdrawn-guidance/), but the Regulation B duty above remains.
- **Fair lending.** A CFPB rule effective 21 July 2026 removed the effects test from Regulation B and is being challenged in court. The [same review](https://www.foley.com/insights/publications/2026/12/ai-in-fintech-consumer-financial-services-and-small-business-finance-looking-ahead-to-2027/) notes that Fair Housing Act and some state disparate impact claims continue, so group-level testing still matters.

## Finance benchmarks

Use public benchmarks to shortlist models and borrow test designs. They can’t show that your application is safe, because they don’t contain your policies, data or customers.

| Benchmark | What it tests | Result worth knowing | Main caution |
| --- | --- | --- | --- |
| [Vals Finance Agent v2.1](https://www.vals.ai/benchmarks/fabv2-1) | Analyst research on public company filings, using tools | Best partial-credit score 69.47% on 22 Dec 2026 | Private test set; graded by three LLM judges with no agreement figure on the page |
| [τ-Knowledge](https://arxiv.org/abs/2603.04370) | Fintech support agents using about 700 policy documents and account tools | Best models completed about 25.5% of tasks in one attempt, and reliability fell over repeats | Simulated customers; results date from March 2026 |
| [FraudBench](https://arxiv.org/pdf/2608.18136) | Banking agents facing an adaptive fraudulent caller | Four agents resisted 49.5% to 64.5% of attacks | Preliminary, single run, and doesn’t measure over-refusal |
| [FinRedTeamBench](https://arxiv.org/html/2603.10807v1) | 989 adversarial prompts across banking, financial services and insurance | One model reached a 99.5% attack success rate by turn five | Models up to 72B parameters only; LLM judges |
| [CoRT / FIN-Bench](https://aclanthology.org/2026.acl-long.1903.pdf) | 522 prompts on fraud, insider trading, laundering and similar | Concealed multi-turn attacks averaged 95% success across nine models | Partly LLM-generated prompts |
| [CNFinBench](https://arxiv.org/html/2512.09506v4) | Expertise, autonomy and integrity across 29 subtasks | Scores fell 15.4 points from single steps to full task chains | Judge agreement with humans was 0.74 (kappa) on a 10% sample |

Two designs are worth copying. Vals gives a question zero if it fails any “dealbreaker” check, which suits rules that can’t be averaged away. τ-Knowledge checks whether the account ended in the right state, which is stronger evidence than judging the conversation.

## What firms have published

Nubank’s paper is the most detailed account found. All of these are self-reported, so read them as examples of method and not as proof of results.

- **[Nubank](https://arxiv.org/pdf/2606.08867), customer support agents (June 2026).** Three operations analysts labelled data by majority vote, and binary LLM judges were tuned against those labels. Judge accuracy on held-out data still ranged from about 73% to 89%, which shows why judge error has to be measured. Offline scores tracked A/B test results across a small number of versions.
- **[Prudential](https://www.mas.gov.sg/-/media/mas-media-library/schemes-and-initiatives/ftig/project-mindforge/mindforge-ai-risk-management-implementation-examples.pdf), insurance chatbot (MAS MindForge toolkit, 2026).** Six experts tested more than 500 questions, moving accuracy from 41% to 99% against a business target above 95%. Faithfulness and retrieval metrics act as launch gates and regression checks.
- **[Morgan Stanley](https://openai.com/index/morgan-stanley/), adviser assistant.** Advisers and prompt engineers graded answers, and a regression suite of sample questions ran daily. The source is a vendor case study by OpenAI.
- **[Capital One](https://www.constellationr.com/insights/news/how-capital-one-evaluates-governs-its-ai-agents), agents (September 2026).** LLM judges are calibrated with humans, and experts audit complex financial logic. Failures it reports include lost context, contradicted decisions and early errors that compound.
- **[SumUp](https://medium.com/inside-sumup/evaluating-the-performance-of-an-llm-application-that-generates-free-text-narratives-in-the-context-c402a0136518), financial-crime narratives (2023).** An LLM judge scores separate checks, including invented facts. It uses a 0 to 5 scale, whereas the book's authors recommend starting with pass/fail.

The Bank of England and FCA’s [AI Consortium report](https://www.bankofengland.co.uk/report/2026/artificial-intelligence-consortium-report-2026) (3 December 2026) adds two cautions. Agreement between several models doesn’t show they are right, because they can share blind spots. A model’s explanation of its own reasoning should be tested, not trusted. The report gives members’ views and isn’t policy.

## Where this fits in the book

The book’s workflow carries over; regulated work adds thresholds, independence and evidence. This mapping uses the chapter and section titles in the evals-book repo, not the chapter text.

| Chapter | What a regulated setting adds | Read alongside |
| --- | --- | --- |
| 3. Error Analysis | Tag each failure mode with severity and the rule or policy it breaches | MAS guidelines, section 5 |
| 4. Collaborative Evaluation Practices | Include compliance or risk reviewers; keep labellers independent of the build team for high-risk uses | FCA Cases N and O |
| 5. Implementing Automated Evaluators | Report false passes separately; give a confidence interval, not one number | [Judge correction paper](https://arxiv.org/html/2511.21140v3) |
| 6. Evaluating Multi-Turn Conversations | Adversarial conversations of at least five turns | FinRedTeamBench, CoRT |
| 7. Evaluating Retrieval-Augmented Generation | Faithfulness to approved policy text; out-of-date documents; refusing out-of-scope questions | Prudential case, IMDA LLM app kit |
| 8. Evaluating Tool Use and Complex Agents | Final account state, authority limits, shutdown and hand-off to a person | τ-Knowledge, FraudBench, IMDA agent kit |
| 9. Continuous Integration and Deployment | Hard gates for prohibited behaviour; re-validation triggers; versioned evidence | MAS monitoring and change sections |
| 10. Interfaces for Human Review | Hide the AI’s answer until the reviewer decides; sample reviewers’ own decisions | FCA Case N, IMDA agent kit |

The repo already has judge true pass and true fail rates, a corrected pass rate and a bootstrap interval in `metrics.py`. For regulated work it lacks results by severity and customer group, a one-sided bound for rare failures, and automatic capture of model, prompt and dataset versions in `tracking.py`.

## Read these first

1. [FCA good practice review](https://www.fca.org.uk/publications/good-poor-practice/ai-financial-services), for concrete examples of good and poor testing.
2. [MAS guidelines](https://www.mas.gov.sg/-/media/mas-media-library/regulation/guidelines/bd/guidelines-on-artificial-intelligence-risk-management-for-financial-institutions/guidelines-on-artificial-intelligence-risk-management.pdf), section 5, as a ready-made checklist even outside Singapore.
3. [IMDA’s LLM app kit](https://www.imda.gov.sg/-/media/imda/files/about/emerging-tech-and-research/artificial-intelligence/starter-kit-for-testing-llm-based-applications-for-safety-and-reliability.pdf), for test design and setting thresholds.
4. [Nubank’s paper](https://arxiv.org/pdf/2606.08867), for an end-to-end example close to the book’s method.
5. [NIST AI 800-2](http://nvlpubs.nist.gov/nistpubs/ai/NIST.AI.800-2.ipd.pdf), for how to report results.

## Limits of this research

- **Partly read.** The Bank of England consortium report, both IMDA kits, the judge correction paper, FinRedTeamBench, CNFinBench and the Husain and Shankar FAQ were too long to read to the end.
- **Contents not reviewed.** The FS AI RMF control matrix is behind a registration form. The MindForge operationalisation handbook has an AI metrics appendix that wasn’t reached.
- **Found but not opened.** The US agencies’ [proposed third-party risk guidance](https://www.federalregister.gov/documents/2026/09/15/2026-18859/proposed-third-party-risk-management-guidance) (September 2026) matters if you buy models from vendors.
- **Not covered.** SEC and NAIC material, and state rules beyond the brief mentions above.
- **Not legal advice.** Check anything you plan to rely on with your compliance team.
