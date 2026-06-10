from typing import Callable

import spacy

from schemas import Group, Token

RuleFn = Callable[[spacy.tokens.Doc], list[tuple[Group, list[int]]]]
"""A rule returns (Group, [token indices that belong to it])."""

from .de import RULES_DE  # noqa: E402
from .nl import RULES_NL  # noqa: E402
from .es import RULES_ES  # noqa: E402
from .fr import RULES_FR  # noqa: E402
from .it import RULES_IT  # noqa: E402

RULES: dict[str, list[RuleFn]] = {
    "nl": RULES_NL,
    "de": RULES_DE,
    "es": RULES_ES,
    "fr": RULES_FR,
    "it": RULES_IT,
}
