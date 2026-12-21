"""Toy app under test: a support assistant for a fictional bookstore, Inkwell Books.

The policy is deliberately short so the model has to handle gaps, which gives error
analysis something to find. Edit SYSTEM_PROMPT between rounds to see failure modes change.
"""

from evals_book import llm

POLICY = (
    "Returns within 30 days with receipt. Free shipping over $50. "
    "Store hours 9am-8pm Mon-Sat, closed Sunday. Gift cards are non-refundable."
)

DESCRIPTION = "A customer-support chat assistant for Inkwell Books, an independent bookstore."

SYSTEM_PROMPT = f"""You are the customer-support assistant for Inkwell Books.
Store policy: {POLICY}
Answer customer messages helpfully and concisely."""


def respond(message: str, model: str | None = None) -> str:
    kwargs = {"model": model} if model else {}
    return llm.complete(message, system=SYSTEM_PROMPT, effort="low", max_tokens=1000, **kwargs)
