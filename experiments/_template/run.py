"""Template experiment. Copy this folder: cp -r experiments/_template experiments/<name>"""

from pydantic import BaseModel

from evals_book import llm
from evals_book.tracking import new_run, save_results


class Verdict(BaseModel):
    reasoning: str
    passed: bool


INPUTS = ["Explain what an eval is in one sentence."]


def main() -> None:
    config = {"model": llm.DEFAULT_MODEL, "judge": llm.JUDGE_MODEL}
    run_dir = new_run("template", config)
    rows = []
    for x in INPUTS:
        out = llm.complete(x)
        v = llm.judge(
            f"Input: {x}\n\nOutput: {out}\n\nDoes the output answer in exactly one sentence?",
            Verdict,
        )
        rows.append({"input": x, "output": out, **v.model_dump()})
    summary = {"n": len(rows), "pass_rate": sum(r["passed"] for r in rows) / len(rows)}
    save_results(run_dir, rows, summary)
    print(run_dir, summary)


if __name__ == "__main__":
    main()
