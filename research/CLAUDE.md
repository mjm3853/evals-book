# Research folder

Three layers, from short to deep:

1. `README.md`: the one page a person reads. Takeaways across topics, topic list, chapter table.
2. `<topic>/README.md`: one page per topic. Bottom line first. Keep the front matter.
3. `<topic>/report.md`: the full findings, with sources. Put any extra depth in `<topic>/notes/`.

Adding or updating a topic:

- Copy `_template/`. Write the report first, then the summary from the report.
- Everything in a summary must be in its report. Link claims to sources in the report, and list
  what was partly read or not read.
- Update layer 1 in the same change. Rewrite its takeaways instead of adding to them: five at most.
- `tests/test_research.py` enforces the length limits. If a page is too long, cut it; don't raise
  the limit.
- This repo is public. Keep out personal details, employer or account information, private links,
  real traces and long quotes. Paraphrase people's comments.
- Summaries are AI-written. The person's own reading notes stay in `chapters/chNN/notes.md`; don't
  edit those from here.
