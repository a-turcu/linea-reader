"""Reproducible eval of NL grouping rules across simple→complex cases.

Run from sidecar/:
    .venv/bin/python eval_grouping.py            # full report
    .venv/bin/python eval_grouping.py --only perfect   # filter by category

Each case declares the groups the *locked design* (notes/visual-grouping-design-2026-05-06.md)
says should fire. For categories the spec lists but the sidecar hasn't
implemented yet, `status="deferred"` and `expected=[]` (we still print what the
sidecar produced so we can spot accidental coverage / false positives).
"""
from __future__ import annotations

import argparse
from dataclasses import dataclass, field
from typing import Literal

from fastapi.testclient import TestClient

from group import app

client = TestClient(app)

GroupKey = tuple[str, str, str]  # (type, lemma, surface)


@dataclass(frozen=True)
class Case:
    id: str
    category: str
    difficulty: Literal["simple", "medium", "complex"]
    text: str
    expected: tuple[GroupKey, ...] = field(default_factory=tuple)
    status: Literal["implemented", "deferred", "excluded"] = "implemented"
    note: str = ""


# --------------------------------------------------------------------------- #
# Dataset                                                                     #
# --------------------------------------------------------------------------- #

CASES: list[Case] = [
    # -- Perfect (catalog #1) ------------------------------------------------ #
    Case(
        id="perfect-hebben-simple",
        category="perfect",
        difficulty="simple",
        text="Hij had gewaarschuwd voor het gevaar.",
        expected=(("perfect", "waarschuwen", "had gewaarschuwd"),),
    ),
    Case(
        id="perfect-zijn-simple",
        category="perfect",
        difficulty="simple",
        text="Zij is naar huis gegaan.",
        expected=(("perfect", "gaan", "is gegaan"),),
    ),
    Case(
        id="perfect-heeft-object-between",
        category="perfect",
        difficulty="medium",
        text="Hij heeft de brief gelezen.",
        expected=(("perfect", "lezen", "heeft gelezen"),),
        note="Object 'de brief' sits between aux and participle.",
    ),
    Case(
        id="perfect-with-adverb",
        category="perfect",
        difficulty="medium",
        text="Hij had gisteren gewaarschuwd.",
        expected=(("perfect", "waarschuwen", "had gewaarschuwd"),),
        note="Adverb between aux and participle. Surface should NOT include 'gisteren'.",
    ),
    Case(
        id="perfect-long-distance",
        category="perfect",
        difficulty="complex",
        text="Hij had de oude man bij de poort gisteren plotseling gewaarschuwd.",
        expected=(("perfect", "waarschuwen", "had gewaarschuwd"),),
        note="9-token gap; same-sentence guard should let this through.",
    ),
    Case(
        id="perfect-relative-clause",
        category="perfect",
        difficulty="complex",
        text="De man die het boek had gekocht werd later gewaarschuwd.",
        expected=(
            ("perfect", "kopen", "had gekocht"),
            ("passive", "waarschuwen", "werd gewaarschuwd"),
        ),
        note="Relative clause + matrix passive. Each aux must bind its own participle.",
    ),
    Case(
        id="passive-long-distance",
        category="passive",
        difficulty="complex",
        text="De brief werd door de secretaresse van de directeur snel verstuurd.",
        expected=(("passive", "versturen", "werd verstuurd"),),
        note="8-token gap with agent PP; same-sentence guard should let this through.",
    ),
    Case(
        id="perfect-cross-sentence-safety",
        category="perfect",
        difficulty="complex",
        text="Hij had veel werk. De brief werd geschreven.",
        expected=(("passive", "schrijven", "werd geschreven"),),
        note="Two sentences. 'had' must NOT cross-link to 'geschreven'.",
    ),

    # -- Passive (catalog #2) ----------------------------------------------- #
    Case(
        id="passive-simple",
        category="passive",
        difficulty="simple",
        text="De brief wordt geschreven.",
        expected=(("passive", "schrijven", "wordt geschreven"),),
    ),
    Case(
        id="passive-with-adverb",
        category="passive",
        difficulty="medium",
        text="De brief werd gisteren geschreven.",
        expected=(("passive", "schrijven", "werd geschreven"),),
        note="Currently emits surface='werd gisteren geschreven' (whole-span bug).",
    ),
    Case(
        id="passive-with-agent-pp",
        category="passive",
        difficulty="medium",
        text="Het boek werd door de leraar voorgelezen.",
        expected=(("passive", "voorlezen", "werd voorgelezen"),),
        note="Agent PP between aux and participle; participle is itself separable.",
    ),

    # -- Separable verbs (catalog #8) --------------------------------------- #
    Case(
        id="separable-contiguous",
        category="separable",
        difficulty="simple",
        text="Hij zet aan.",
        expected=(("separable", "aanzetten", "zet aan"),),
        note="Adjacent verb + particle — the contiguous case the rule targets.",
    ),
    Case(
        id="separable-infinitive-whole",
        category="separable",
        difficulty="simple",
        text="Ik moet die machine aanzetten.",
        expected=(),
        note="'aanzetten' is a single token here (infinitive), nothing to group.",
    ),
    Case(
        id="separable-discontinuous-short",
        category="separable",
        difficulty="medium",
        text="Hij belt haar op.",
        expected=(("separable", "opbellen", "belt op"),),
        status="deferred",
        note="Discontinuous separable — design §11.8 wants this; rule deferred to v2.",
    ),
    Case(
        id="separable-discontinuous-long",
        category="separable",
        difficulty="complex",
        text="Hij belt zijn moeder elke zondagavond op.",
        expected=(("separable", "opbellen", "belt op"),),
        status="deferred",
    ),

    # -- Periphrastic future / conditional (catalog #4) --------------------- #
    Case(
        id="future-zal-simple",
        category="future",
        difficulty="simple",
        text="Hij zal komen.",
        expected=(("future", "komen", "zal komen"),),
    ),
    Case(
        id="future-zou-conditional",
        category="future",
        difficulty="medium",
        text="Het was een afspraak die de winter zou bepalen.",
        expected=(("future", "bepalen", "zou bepalen"),),
        note="Real example from the mockup paragraph.",
    ),
    Case(
        id="modal-with-zou",
        category="future",
        difficulty="complex",
        text="Ik zou willen weten.",
        expected=(("future", "willen", "zou willen"),),
        note="Modal stack: 'zou willen' groups; 'weten' is xcomp content.",
    ),
    Case(
        id="future-gaan-not-grouped",
        category="future",
        difficulty="medium",
        text="Hij gaat het doen.",
        expected=(),
        status="deferred",
        note="Going-to future via 'gaan' parses as ROOT+xcomp, not aux. Catalog #4 wants this; deferred.",
    ),

    # -- Stacked / nested (catalog overlap) --------------------------------- #
    Case(
        id="perfect-of-separable",
        category="stacked",
        difficulty="medium",
        text="Hij heeft haar opgebeld.",
        expected=(("perfect", "opbellen", "heeft opgebeld"),),
        note="Participle 'opgebeld' is one spaCy token; group is the perfect aux+participle.",
    ),
    Case(
        id="modal-perfect-fossilized",
        category="modal-perfect",
        difficulty="complex",
        text="Hij had het kunnen doen.",
        expected=(("perfect", "doen", "had kunnen doen"),),
        status="deferred",
        note="Design §8/§11.9: modal fossilizes inside periphrastic tense. Not implemented.",
    ),

    # -- Modal standalone (excluded by §4) ---------------------------------- #
    Case(
        id="modal-standalone",
        category="modal",
        difficulty="simple",
        text="Ik moet werken.",
        expected=(),
        status="excluded",
        note="Standalone modal+infinitive is explicitly NOT a group.",
    ),
    Case(
        id="modal-standalone-2",
        category="modal",
        difficulty="medium",
        text="Hij wil leren zwemmen.",
        expected=(),
        status="excluded",
        note="Serial modal/infinitive chain — content verbs, not periphrastic.",
    ),

    # -- Reflexive (catalog #5, deferred) ----------------------------------- #
    Case(
        id="reflexive-simple",
        category="reflexive",
        difficulty="simple",
        text="Hij herinnert zich het verhaal.",
        expected=(("reflexive", "zich herinneren", "herinnert zich"),),
        status="deferred",
    ),

    # -- Multi-group sentence ---------------------------------------------- #
    Case(
        id="multi-group",
        category="multi",
        difficulty="complex",
        text="Hij had gewaarschuwd, maar de brief werd toch verstuurd.",
        expected=(
            ("perfect", "waarschuwen", "had gewaarschuwd"),
            ("passive", "versturen", "werd verstuurd"),
        ),
        note="Two clauses, one group each.",
    ),

    # -- Stative / adjectival participles (false-positive risk) ------------ #
    Case(
        id="adj-participle-bezorgd",
        category="adj-participle",
        difficulty="medium",
        text="Hij is bezorgd.",
        expected=(),
        status="excluded",
        note="'bezorgd' = worried (adjective). Should NOT group as perfect of 'bezorgen'.",
    ),
    Case(
        id="adj-participle-gesloten",
        category="adj-participle",
        difficulty="medium",
        text="De winkel is gesloten.",
        expected=(),
        status="excluded",
        note="Stative 'is closed', not perfect of 'sluiten'.",
    ),
    Case(
        id="adj-participle-verloren",
        category="adj-participle",
        difficulty="medium",
        text="Hij is verloren.",
        expected=(),
        status="excluded",
        note="State 'is lost', not perfect of 'verliezen'.",
    ),
    Case(
        id="adj-participle-geinteresseerd",
        category="adj-participle",
        difficulty="medium",
        text="Zij is geïnteresseerd.",
        expected=(),
        status="excluded",
        note="spaCy already labels 'is' as cop here — should be excluded automatically.",
    ),
    # -- Genuine perfect/passive that LOOK adjectival but aren't ------------ #
    Case(
        id="real-passive-bezorgd",
        category="adj-participle",
        difficulty="medium",
        text="De brief is door de postbode bezorgd.",
        expected=(("passive", "bezorgen", "is bezorgd"),),
        note="'bezorgd' here IS the real passive (delivered). Agent PP disambiguates.",
    ),
    Case(
        id="real-perfect-gesloten",
        category="adj-participle",
        difficulty="medium",
        text="De winkelier heeft de winkel gesloten.",
        expected=(("perfect", "sluiten", "heeft gesloten"),),
        note="With 'hebben' aux this is unambiguously perfect.",
    ),

    # -- Negative controls -------------------------------------------------- #
    Case(
        id="control-no-verbs",
        category="control",
        difficulty="simple",
        text="De rode auto bij het oude huis.",
        expected=(),
        note="No finite verb → no groups.",
    ),
    Case(
        id="control-simple-present",
        category="control",
        difficulty="simple",
        text="De jongen leest een boek.",
        expected=(),
        note="Simple present; no aux → no groups.",
    ),
    Case(
        id="control-compound-noun",
        category="control",
        difficulty="simple",
        text="De boekenkast staat in de kamer.",
        expected=(),
        note="Compound noun is a single token; not a group concern.",
    ),
]


# --------------------------------------------------------------------------- #
# Runner                                                                      #
# --------------------------------------------------------------------------- #

def run_case(case: Case) -> tuple[set[GroupKey], list[dict]]:
    resp = client.post("/group", json={"lang": "nl", "text": case.text})
    resp.raise_for_status()
    data = resp.json()
    actual = {(g["type"], g["lemma"], g["surface"]) for g in data["groups"]}
    return actual, data["groups"]


STATUS_EMOJI = {"implemented": " ", "deferred": "·", "excluded": "·"}


def render(case: Case, actual: set[GroupKey], raw_groups: list[dict]) -> str:
    expected = set(case.expected)
    missing = expected - actual
    extra = actual - expected
    matched = expected & actual

    if case.status == "implemented":
        ok = not missing and not extra
        mark = "PASS" if ok else "FAIL"
    elif case.status == "deferred":
        # Deferred: passing means we produce no group OR the design-correct group.
        ok = not extra or expected == actual
        mark = "DEF " if not extra else "BONUS" if expected == actual else "DEF!"
    else:  # excluded
        ok = not actual
        mark = "EXCL" if ok else "FP! "

    lines = [f"[{mark}] {case.id:<32} ({case.difficulty:<7}) {case.text!r}"]
    if expected:
        for k in sorted(expected):
            tag = "✓" if k in matched else "✗"
            lines.append(f"        expect {tag}  {k[0]:<10} {k[1]:<22} {k[2]!r}")
    elif case.status == "excluded":
        lines.append("        expect ·  (no group — explicitly excluded)")
    else:
        lines.append("        expect ·  (no group)")

    for k in sorted(extra):
        lines.append(f"        actual  +  {k[0]:<10} {k[1]:<22} {k[2]!r}   ← unexpected")
    if case.note:
        lines.append(f"        note    │  {case.note}")
    return "\n".join(lines)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="Filter by category substring (e.g. 'perfect')")
    args = ap.parse_args()

    cases = CASES
    if args.only:
        cases = [c for c in cases if args.only in c.category or args.only in c.id]

    summary = {"PASS": 0, "FAIL": 0, "EXCL": 0, "FP!": 0, "DEF ": 0, "DEF!": 0, "BONUS": 0}
    for case in cases:
        actual, raw = run_case(case)
        block = render(case, actual, raw)
        print(block)
        print()
        # Re-derive mark for summary tally
        first_line_mark = block.split("]")[0][1:].strip()
        summary[first_line_mark] = summary.get(first_line_mark, 0) + 1

    total = sum(summary.values())
    print(f"── {total} cases  " + "  ".join(f"{k}={v}" for k, v in summary.items() if v))


if __name__ == "__main__":
    main()
