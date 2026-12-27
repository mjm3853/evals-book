"""Keep the human-facing research pages short, complete and linked."""

import re
from datetime import date
from pathlib import Path

import pytest

RESEARCH = Path(__file__).parents[1] / "research"
TOPICS = sorted(p for p in RESEARCH.iterdir() if p.is_dir() and not p.name.startswith("_"))
PAGES = sorted(RESEARCH.rglob("*.md"))

OVERVIEW_MAX_WORDS = 600
SUMMARY_MAX_WORDS = 400
MAX_TAKEAWAYS = 5


def split_front_matter(text: str) -> tuple[dict[str, str], str]:
    _, front, body = text.split("---\n", 2)
    return dict(line.split(": ", 1) for line in front.splitlines()), body


def word_count(text: str) -> int:
    return len(re.sub(r"\]\([^)]*\)", "]", text).split())


def test_overview_is_short_and_lists_every_topic():
    text = (RESEARCH / "README.md").read_text()
    assert word_count(text) <= OVERVIEW_MAX_WORDS
    takeaways = text.split("## The short version")[1].split("\n## ")[0]
    assert len(re.findall(r"^\d+\. ", takeaways, re.MULTILINE)) <= MAX_TAKEAWAYS
    table = text.split("## Topics")[1].split("\n## ")[0]
    for topic in TOPICS:
        meta, _ = split_front_matter((topic / "README.md").read_text())
        row = next(line for line in table.splitlines() if f"({topic.name}/README.md)" in line)
        for key in ("question", "checked", "recheck_by"):
            assert meta[key] in row


@pytest.mark.parametrize("topic", TOPICS, ids=lambda p: p.name)
def test_topic_summary(topic):
    meta, body = split_front_matter((topic / "README.md").read_text())
    assert {"title", "question", "status", "chapters"} <= meta.keys()
    assert date.fromisoformat(meta["checked"]) < date.fromisoformat(meta["recheck_by"])
    assert word_count(body) <= SUMMARY_MAX_WORDS
    assert "**Bottom line:**" in body
    assert "(report.md)" in body


@pytest.mark.parametrize("page", PAGES, ids=lambda p: str(p.relative_to(RESEARCH)))
def test_relative_links_resolve(page):
    for target in re.findall(r"\]\(([^)\s]+)\)", page.read_text()):
        if not target.startswith(("http://", "https://", "#")):
            assert (page.parent / target.split("#")[0]).exists(), target
