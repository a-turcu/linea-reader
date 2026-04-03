"""
Learner-Weighted Alignment Evaluation Framework

Evaluates word alignment quality through the lens of language learning impact.
Instead of treating all errors equally (like F1), this framework classifies
errors by type and weights them by how much they'd confuse a learner.

Error taxonomy:
  CONTENT_FP  (weight 10) — wrong alignment on content word (teaches wrong vocab)
  CONTENT_FN  (weight  3) — missing alignment on content word (missed learning)
  FUNCTION_FP (weight  2) — wrong alignment on function word (low salience)
  FUNCTION_FN (weight  1) — missing alignment on function word (often untranslatable)
  EXPR_ERROR  (weight  8) — expression/idiom misaligned
  MULTI_ERROR (weight  6) — multi-word construction aligned to wrong word

Usage:
    # From server/ directory (has Python environment with dependencies)
    cd server

    # Run calibration against golden data (validates LLM judge reliability)
    uv run python ../experiments/simalign/evaluate_alignments.py --calibrate

    # Run full evaluation on real book passages
    uv run python ../experiments/simalign/evaluate_alignments.py --evaluate

    # Both calibration + evaluation
    uv run python ../experiments/simalign/evaluate_alignments.py --calibrate --evaluate

    # Specify languages and number of sentences
    uv run python ../experiments/simalign/evaluate_alignments.py --evaluate --langs nl it --n-sentences 20

    # Compare multiple alignment methods on real book passages
    uv run python ../experiments/simalign/evaluate_alignments.py --compare --langs nl it --n-sentences 10
"""

import argparse
import json
import hashlib
import os
import re
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np
import requests
import spacy
from bs4 import BeautifulSoup
from ebooklib import epub
import ebooklib

# ─── Configuration ───────────────────────────────────────────────────────────

HETZNER_URL = "http://204.168.162.105"
GROQ_MODEL = "openai/gpt-oss-120b"
GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"

DATA_DIR = Path(__file__).parent / "data"
CACHE_DIR = DATA_DIR / "eval_cache"
REPORT_DIR = DATA_DIR / "eval_reports"
# Books may be in the main repo or the worktree — try both
_repo_root = Path(__file__).parent.parent.parent
BOOK_DIR = _repo_root / "data"
if not BOOK_DIR.exists():
    # Worktree: go up to find the main repo data dir
    _main_repo = Path("/home/alex/projects/reader/data")
    if _main_repo.exists():
        BOOK_DIR = _main_repo

# Error taxonomy weights — higher = more harmful to learners
ERROR_WEIGHTS = {
    "CONTENT_FP": 10,
    "CONTENT_FN": 3,
    "FUNCTION_FP": 2,
    "FUNCTION_FN": 1,
    "EXPR_ERROR": 8,
    "MULTI_ERROR": 6,
}

CONTENT_POS = {"NOUN", "VERB", "ADJ", "ADV", "PROPN", "NUM"}
FUNCTION_POS = {"ADP", "AUX", "CCONJ", "DET", "PART", "PRON", "SCONJ"}

LANG_TO_SPACY = {
    "nl": "nl_core_news_sm",
    "de": "de_core_news_sm",
    "it": "it_core_news_sm",
    "es": "es_core_news_sm",
    "fr": "fr_core_news_sm",
    "en": "en_core_web_sm",
}

LANG_BOOK_MAP = {
    "nl": "Oorlogswinter (Terlouw Jan) (Z-Library).epub",
    "de": "Die Verwandlung - Franz Kafka.epub",
    "it": "Dopo il divorzio - Grazia Deledda.epub",
    "es": "Dona Perfecta - Benito Perez Galdos.epub",
    "fr": "Le tour du monde en quatre-vingts jours - Jules Verne.epub",
}

# Tuned constants from server.py
STRONG_ANCHOR_GAP = 0.08


# ─── Local Alignment Methods ────────────────────────────────────────────────
# These run on the sim_matrix returned by Hetzner, no server call needed.

def _current_rev(sim_matrix: np.ndarray) -> list[tuple[int, int]]:
    """Each target picks its best source. F1=0.968, 94% coverage."""
    m, n = sim_matrix.shape
    return sorted({(int(np.argmax(sim_matrix[:, j])), j) for j in range(n)})


def _fwd_boost(sim_matrix: np.ndarray, boost_val: float = 0.02) -> list[tuple[int, int]]:
    """Forward boost + reverse. F1=0.969, 94% coverage."""
    m, n = sim_matrix.shape
    fwd_best = [int(np.argmax(sim_matrix[i, :])) for i in range(m)]
    boosted = sim_matrix.copy()
    for i in range(m):
        boosted[i, fwd_best[i]] += boost_val
    return sorted({(int(np.argmax(boosted[:, j])), j) for j in range(n)})


def _fwd_boost_sel_dep(
    sim_matrix: np.ndarray,
    tgt_tokens: list[str],
    fwd_boost_val: float = 0.02,
    dep_boost: float = 0.05,
    gap_threshold: float = 0.04,
) -> list[tuple[int, int]]:
    """Forward boost + selective dependency. F1=0.971, 94% coverage. Requires spaCy."""
    m, n = sim_matrix.shape

    # Step 1: Forward boost
    fwd_best = [int(np.argmax(sim_matrix[i, :])) for i in range(m)]
    boosted = sim_matrix.copy()
    for i in range(m):
        boosted[i, fwd_best[i]] += fwd_boost_val

    # Step 2: Find strong anchors (mutual fwd-rev agreement)
    rev_aligns = {(int(np.argmax(boosted[:, j])), j) for j in range(n)}
    tgt_to_src = {j: i for i, j in rev_aligns}
    strong_anchors = {}
    for i in range(m):
        j = fwd_best[i]
        if tgt_to_src.get(j) == i:
            col = boosted[:, j]
            sorted_vals = np.sort(col)[::-1]
            gap = sorted_vals[0] - sorted_vals[1] if len(sorted_vals) > 1 else 1.0
            if gap >= STRONG_ANCHOR_GAP:
                strong_anchors[j] = i

    # Step 3: Selective dep propagation using spaCy
    nlp = get_nlp("en")
    if nlp:
        doc = nlp(" ".join(tgt_tokens))
        tgt_features = []
        for token in doc:
            is_function = token.pos_ in FUNCTION_POS
            head_idx = token.head.i if token.head.i != token.i else -1
            tgt_features.append({"is_function": is_function, "head_idx": head_idx})
        # Pad if spaCy tokenized differently
        while len(tgt_features) < n:
            tgt_features.append({"is_function": False, "head_idx": -1})
        tgt_features = tgt_features[:n]

        for j in range(n):
            feat = tgt_features[j]
            if not feat["is_function"]:
                continue
            head_idx = feat["head_idx"]
            if head_idx < 0 or head_idx not in strong_anchors:
                continue
            col = boosted[:, j]
            sorted_vals = np.sort(col)[::-1]
            current_gap = sorted_vals[0] - sorted_vals[1] if len(sorted_vals) > 1 else 1.0
            if current_gap < gap_threshold:
                boosted[strong_anchors[head_idx], j] += dep_boost

    return sorted({(int(np.argmax(boosted[:, j])), j) for j in range(n)})


def _optimal_bidirectional(sim_matrix: np.ndarray) -> list[tuple[int, int]]:
    """Reverse + forward fallback when src<=tgt. F1=0.958, 97% coverage."""
    m, n = sim_matrix.shape
    alignment_set = set()
    for j in range(n):
        i = int(np.argmax(sim_matrix[:, j]))
        alignment_set.add((i, j))
    if m <= n:
        covered_src = {i for i, j in alignment_set}
        for i in range(m):
            if i not in covered_src:
                j = int(np.argmax(sim_matrix[i, :]))
                alignment_set.add((i, j))
    return sorted(alignment_set)


def _forward_reverse_union(sim_matrix: np.ndarray, fwd_threshold: float = 0.85) -> list[tuple[int, int]]:
    """Union of forward (with threshold) and reverse. F1=0.962, 96% coverage."""
    m, n = sim_matrix.shape
    alignment_set = set()
    for i in range(m):
        j = int(np.argmax(sim_matrix[i, :]))
        if sim_matrix[i, j] >= fwd_threshold:
            alignment_set.add((i, j))
    for j in range(n):
        i = int(np.argmax(sim_matrix[:, j]))
        alignment_set.add((i, j))
    return sorted(alignment_set)


def _intersection(sim_matrix: np.ndarray) -> list[tuple[int, int]]:
    """Intersection of forward and reverse. Highest precision, lowest coverage."""
    m, n = sim_matrix.shape
    fwd = set()
    for i in range(m):
        j = int(np.argmax(sim_matrix[i, :]))
        fwd.add((i, j))
    rev = set()
    for j in range(n):
        i = int(np.argmax(sim_matrix[:, j]))
        rev.add((i, j))
    return sorted(fwd & rev)


def _rev_gap_filtered(sim_matrix: np.ndarray, min_gap: float = 0.03) -> list[tuple[int, int]]:
    """
    Reverse alignment but skip columns where the gap between best and
    second-best source is too small (uncertain alignment).
    Trades coverage for precision — fewer alignments, more correct.
    """
    m, n = sim_matrix.shape
    alignments = set()
    for j in range(n):
        col = sim_matrix[:, j]
        sorted_vals = np.sort(col)[::-1]
        gap = sorted_vals[0] - sorted_vals[1] if len(sorted_vals) > 1 else 1.0
        if gap >= min_gap:
            i = int(np.argmax(col))
            alignments.add((i, j))
    return sorted(alignments)


# Method registry for comparison mode
COMPARE_METHODS = {
    "fwd_boost_sel_dep": {
        "fn": _fwd_boost_sel_dep,
        "needs_tgt_tokens": True,
        "label": "fwd_boost+sel_dep (production)",
        "f1": 0.971,
    },
    "fwd_boost": {
        "fn": _fwd_boost,
        "needs_tgt_tokens": False,
        "label": "fwd_boost (no spaCy)",
        "f1": 0.969,
    },
    "current_rev": {
        "fn": _current_rev,
        "needs_tgt_tokens": False,
        "label": "current_rev (simple baseline)",
        "f1": 0.968,
    },
    "fwd_rev_union": {
        "fn": _forward_reverse_union,
        "needs_tgt_tokens": False,
        "label": "fwd_rev_union (balanced)",
        "f1": 0.962,
    },
    "optimal": {
        "fn": _optimal_bidirectional,
        "needs_tgt_tokens": False,
        "label": "optimal (max coverage)",
        "f1": 0.958,
    },
    "intersection": {
        "fn": _intersection,
        "needs_tgt_tokens": False,
        "label": "intersection (max precision)",
        "f1": None,
    },
    "rev_gap_filtered": {
        "fn": _rev_gap_filtered,
        "needs_tgt_tokens": False,
        "label": "rev_gap_filtered (fewer but safer)",
        "f1": None,
    },
}


# ─── EPUB Extraction ─────────────────────────────────────────────────────────

def _is_glossary_entry(text: str) -> bool:
    """Filter out dictionary/glossary entries common in Project Gutenberg EPUBs."""
    # Entries like "anticuado, da, adj., antiquated" or "lavar, v. a., to wash"
    if re.match(r'^[a-záéíóúñü]+,\s+(da|do|sa|so|ra|ro|m\.|f\.|v\.|adj\.|adv\.)', text, re.IGNORECASE):
        return True
    # Numbered reference entries like "80, 3. cachorrillos."
    if re.match(r'^\d+,\s+\d+\.', text):
        return True
    return False


def extract_sentences(book_path: Path, n_sentences: int, min_words: int = 5, max_words: int = 25) -> list[str]:
    """
    Extract sentences from an EPUB by sampling every Nth paragraph.
    Filters to reasonable sentence lengths for alignment evaluation.
    """
    try:
        book = epub.read_epub(str(book_path), options={"ignore_ncx": True})
    except KeyError:
        # Project Gutenberg EPUBs often reference missing CSS files.
        # Fall back to raw zip extraction of HTML content.
        import zipfile
        candidates = []
        try:
            with zipfile.ZipFile(str(book_path)) as zf:
                for name in zf.namelist():
                    if name.endswith((".html", ".xhtml", ".htm")):
                        content = zf.read(name).decode("utf-8", errors="ignore")
                        soup = BeautifulSoup(content, "html.parser")
                        for p in soup.find_all("p"):
                            text = re.sub(r"\s+", " ", p.get_text().strip())
                            words = text.split()
                            if min_words <= len(words) <= max_words and not text.startswith(("©", "ISBN")) and not _is_glossary_entry(text):
                                candidates.append(text)
        except Exception as e:
            print(f"  [WARN] Failed to read EPUB {book_path.name}: {e}")
            return []
        if not candidates:
            return []
        step = max(1, len(candidates) // n_sentences)
        return candidates[::step][:n_sentences]
    except Exception as e:
        print(f"  [WARN] Failed to read EPUB {book_path.name}: {e}")
        return []
    items = list(book.get_items_of_type(ebooklib.ITEM_DOCUMENT))

    candidates = []
    for item in items:
        soup = BeautifulSoup(item.get_content(), "html.parser")
        for p in soup.find_all("p"):
            text = p.get_text().strip()
            # Clean up whitespace
            text = re.sub(r"\s+", " ", text)
            words = text.split()
            if min_words <= len(words) <= max_words and not text.startswith(("©", "ISBN")) and not _is_glossary_entry(text):
                candidates.append(text)

    if not candidates:
        return []

    # Sample every Nth paragraph for even distribution
    step = max(1, len(candidates) // n_sentences)
    selected = candidates[::step][:n_sentences]
    return selected


# ─── Hetzner Alignment API ───────────────────────────────────────────────────

def call_hetzner_align(
    src_tokens: list[str],
    tgt_tokens: list[str],
    source_lang: str,
    target_lang: str = "en",
    timeout: int = 10,
) -> dict | None:
    """Call Hetzner server for word alignment. Returns alignment pairs or None on failure."""
    try:
        resp = requests.post(
            f"{HETZNER_URL}/align",
            json={
                "src_words": src_tokens,
                "trg_words": tgt_tokens,
                "source_lang": source_lang,
                "target_lang": target_lang,
            },
            timeout=timeout,
        )
        resp.raise_for_status()
        return resp.json()
    except requests.RequestException as e:
        print(f"  [WARN] Hetzner error: {e}")
        return None


# ─── Groq LLM Translation ────────────────────────────────────────────────────

TRANSLATION_PROMPTS = {
    "natural": {
        "label": "Natural English",
        "system": "Translate the following {lang} sentence to English. Output ONLY the translation, nothing else.",
    },
    "structural": {
        "label": "Structural (production)",
        "system": (
            "You are a translator helping language learners. The reader sees your translation "
            "alongside the original, so make it easy to see how the two correspond.\n\n"
            "Priorities:\n"
            "1. Accuracy — meaning must be correct\n"
            "2. Structural closeness — mirror source sentence structure where English allows\n"
            "3. Cognate preference — pick English words closer to source (e.g. 'restaurant' not 'eatery')\n"
            "4. Natural English — must still read as correct English\n\n"
            "Translate the following {lang} sentence. Output ONLY the translation, nothing else."
        ),
    },
    "literal": {
        "label": "Literal word-order",
        "system": (
            "Translate the following {lang} sentence to English as literally as possible. "
            "Keep the same word order as the source wherever grammatically possible in English. "
            "Prefer one English word per source word. Keep function words (articles, prepositions) "
            "even if they sound slightly awkward. The translation must still be understandable English, "
            "but prioritize word-for-word correspondence over natural flow.\n\n"
            "Output ONLY the translation, nothing else."
        ),
    },
    "alignment_optimized": {
        "label": "Alignment-optimized",
        "system": (
            "You are translating for a bilingual reader app that highlights word-to-word correspondences. "
            "Your translation will be automatically word-aligned with the source, so:\n\n"
            "1. Use one English word for each source content word when possible\n"
            "2. Keep the same word order as the source where English allows\n"
            "3. Prefer cognates and transparent translations (e.g. 'difficult' not 'hard', "
            "'commence' not 'start' if the source uses a Romance-origin word)\n"
            "4. Avoid English phrasal verbs — use single-word equivalents "
            "(e.g. 'discover' not 'find out', 'extinguish' not 'put out')\n"
            "5. The translation must be accurate and understandable English\n\n"
            "Translate the following {lang} sentence. Output ONLY the translation, nothing else."
        ),
    },
    "balanced": {
        "label": "Balanced (structural+align)",
        "system": (
            "You are a translator helping language learners read foreign texts. The reader sees "
            "your translation alongside the original, and the app automatically highlights "
            "word-to-word correspondences between them.\n\n"
            "Rules:\n"
            "1. Accuracy first — the meaning must be correct and complete\n"
            "2. Use natural English grammar and word order — never produce broken English\n"
            "3. Prefer single-word translations over multi-word phrases "
            "(e.g. 'discover' not 'find out', 'extinguish' not 'put out', "
            "'departed' not 'went away', 'resembles' not 'looks like')\n"
            "4. Prefer cognates when equally natural "
            "(e.g. 'restaurant' not 'eatery', 'difficult' not 'hard', "
            "'commence' not 'start' if the source uses a Romance-origin word)\n"
            "5. Don't contract words (write 'did not' instead of 'didn't', "
            "'I am' instead of 'I'm', 'he will' instead of 'he'll')\n"
            "6. Mirror source sentence structure where English allows it naturally, "
            "but never at the cost of correct grammar\n\n"
            "Translate the following {lang} sentence. Output ONLY the translation, nothing else."
        ),
    },
    "structural_v2": {
        "label": "Structural v2",
        "system": (
            "You are a translator helping language learners read foreign texts. The reader sees "
            "your translation alongside the original, so make it easy for them to see how the two correspond.\n\n"
            "Priorities (in order):\n"
            "1. Accuracy — the meaning must be correct and complete\n"
            "2. Structural closeness — mirror the source sentence structure where English allows it\n"
            "3. Cognate preference — when two English words work equally well, pick the one closer "
            "to the source word (e.g. 'restaurant' not 'eatery', 'reserve' not 'book')\n"
            "4. Natural English — the result should still read as correct, understandable English\n\n"
            "Additional rules:\n"
            "- Do not contract words (write 'did not' not 'didn't', 'I am' not 'I'm')\n"
            "- Prefer single-word verbs over phrasal verbs (e.g. 'discover' not 'find out', "
            "'extinguish' not 'put out', 'departed' not 'went away')\n\n"
            "Translate the following {lang} sentence. Output ONLY the translation, nothing else."
        ),
    },
}


def translate_sentence(sentence: str, source_lang: str, api_key: str, prompt_key: str = "natural") -> str | None:
    """Translate a sentence using Groq LLM. Returns English translation or None."""
    lang_names = {"nl": "Dutch", "de": "German", "it": "Italian", "es": "Spanish", "fr": "French"}
    lang_name = lang_names.get(source_lang, source_lang)

    prompt_info = TRANSLATION_PROMPTS.get(prompt_key, TRANSLATION_PROMPTS["natural"])
    system_msg = prompt_info["system"].format(lang=lang_name)

    try:
        resp = requests.post(
            GROQ_API_URL,
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json={
                "model": "llama-3.3-70b-versatile",
                "messages": [
                    {"role": "system", "content": system_msg},
                    {"role": "user", "content": sentence},
                ],
                "temperature": 0.1,
                "max_tokens": 200,
            },
            timeout=15,
        )
        resp.raise_for_status()
        return resp.json()["choices"][0]["message"]["content"].strip()
    except Exception as e:
        print(f"  [WARN] Translation error: {e}")
        return None


# ─── spaCy POS Tagging ───────────────────────────────────────────────────────

_nlp_cache: dict[str, Any] = {}

def get_nlp(lang: str):
    if lang not in _nlp_cache:
        model = LANG_TO_SPACY.get(lang)
        if model:
            try:
                _nlp_cache[lang] = spacy.load(model)
            except OSError:
                print(f"  [WARN] spaCy model {model} not installed. Run: python -m spacy download {model}")
                _nlp_cache[lang] = None
        else:
            _nlp_cache[lang] = None
    return _nlp_cache[lang]


def get_pos_tags(tokens: list[str], lang: str) -> list[str]:
    """Get POS tags for tokens using spaCy."""
    nlp = get_nlp(lang)
    if nlp is None:
        return ["X"] * len(tokens)

    text = " ".join(tokens)
    doc = nlp(text)
    tags = []
    for token in doc:
        tags.append(token.pos_)
    # Pad if spaCy tokenized differently
    while len(tags) < len(tokens):
        tags.append("X")
    return tags[:len(tokens)]


def is_content_word(pos: str) -> bool:
    return pos in CONTENT_POS


# ─── Caching ─────────────────────────────────────────────────────────────────

def cache_key(sentence: str, lang: str) -> str:
    h = hashlib.md5(f"{lang}:{sentence}".encode()).hexdigest()[:12]
    return h


def load_cached_alignment(sentence: str, lang: str) -> dict | None:
    path = CACHE_DIR / f"{cache_key(sentence, lang)}.json"
    if path.exists():
        with open(path) as f:
            return json.load(f)
    return None


def save_cached_alignment(sentence: str, lang: str, data: dict):
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path = CACHE_DIR / f"{cache_key(sentence, lang)}.json"
    with open(path, "w") as f:
        json.dump(data, f)


# ─── LLM Judge ───────────────────────────────────────────────────────────────

LLM_JUDGE_PROMPT = """You are an expert bilingual linguist evaluating word alignment quality for a language learning application.

Given a source sentence and its English translation, along with token lists, POS tags, and alignment pairs produced by an automatic aligner, classify each alignment pair and identify missing alignments.

Source: {source}
Translation: {translation}
Source tokens (with POS): {src_tokens_pos}
Translation tokens (with POS): {tgt_tokens_pos}
Alignment pairs (src_idx, tgt_idx): {alignments}

For each alignment pair, classify as one of:
- CORRECT: The source and target words correspond in meaning
- CONTENT_FP: Wrong alignment on a content word (noun/verb/adj/adv)
- FUNCTION_FP: Wrong alignment on a function word (article/prep/particle/aux)
- EXPR_ERROR: Expression/idiom partially or wrongly aligned
- MULTI_ERROR: Multi-word construction aligned to wrong single word

Then separately, list any MISSING alignments (words that should be aligned but aren't):
- CONTENT_FN: Content word that should be aligned but has no alignment pair
- FUNCTION_FN: Function word that should be aligned but has no alignment pair

IMPORTANT: Output ONLY a single JSON object. No explanation, no markdown fences, no text before or after.
The JSON must have this exact structure:
{{"pairs": [{{"src": 0, "tgt": 0, "class": "CORRECT"}}], "missing": [{{"token": "word", "idx": 2, "side": "src", "class": "CONTENT_FN"}}]}}
If there are no missing alignments, use an empty array: "missing": []"""


def call_llm_judge(
    source: str,
    translation: str,
    src_tokens: list[str],
    tgt_tokens: list[str],
    src_pos: list[str],
    tgt_pos: list[str],
    alignments: list[tuple[int, int]],
    api_key: str,
    max_retries: int = 2,
) -> dict | None:
    """Ask the LLM to classify each alignment pair. Returns parsed JSON or None."""
    src_tokens_pos = ", ".join(f"{t}/{p}" for t, p in zip(src_tokens, src_pos))
    tgt_tokens_pos = ", ".join(f"{t}/{p}" for t, p in zip(tgt_tokens, tgt_pos))
    align_str = ", ".join(f"({s},{t})" for s, t in alignments)

    prompt = LLM_JUDGE_PROMPT.format(
        source=source,
        translation=translation,
        src_tokens_pos=src_tokens_pos,
        tgt_tokens_pos=tgt_tokens_pos,
        alignments=align_str,
    )

    for attempt in range(max_retries + 1):
        try:
            resp = requests.post(
                GROQ_API_URL,
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json={
                    "model": GROQ_MODEL,
                    "messages": [{"role": "user", "content": prompt}],
                    "temperature": 0.0,
                    "max_tokens": 2000,
                },
                timeout=30,
            )
            if resp.status_code == 429:
                wait = 2 ** (attempt + 1)
                print(f"  [RATE LIMIT] Waiting {wait}s...")
                time.sleep(wait)
                continue
            resp.raise_for_status()

            content = resp.json()["choices"][0]["message"]["content"].strip()
            # Strip markdown code fences if present
            content = re.sub(r"^```(?:json)?\s*", "", content)
            content = re.sub(r"\s*```$", "", content)
            # Try to extract JSON object if there's surrounding text
            match = re.search(r'\{.*\}', content, re.DOTALL)
            if match:
                content = match.group()
            return json.loads(content)

        except json.JSONDecodeError as e:
            if attempt < max_retries:
                time.sleep(1)
                continue
            print(f"  [WARN] LLM judge returned malformed JSON: {e}")
            print(f"         Response (first 200 chars): {content[:200]}")
            return None
        except Exception as e:
            if attempt < max_retries:
                time.sleep(1)
                continue
            print(f"  [WARN] LLM judge error: {e}")
            return None

    return None


# ─── Harm Score Computation ──────────────────────────────────────────────────

def compute_harm_score(classifications: list[dict]) -> dict:
    """
    Compute learner harm score from LLM judge classifications.

    Harm Score = sum(weight * error_count) / total_predicted_alignments
    Lower is better.
    """
    error_counts = {k: 0 for k in ERROR_WEIGHTS}
    correct_count = 0
    total_pairs = 0

    for c in classifications:
        for pair in c.get("pairs", []):
            total_pairs += 1
            cls = pair.get("class", "CORRECT")
            if cls == "CORRECT":
                correct_count += 1
            elif cls in ERROR_WEIGHTS:
                error_counts[cls] += 1

        for missing in c.get("missing", []):
            cls = missing.get("class", "")
            if cls in ERROR_WEIGHTS:
                error_counts[cls] += 1

    weighted_sum = sum(ERROR_WEIGHTS[k] * v for k, v in error_counts.items())
    harm_score = weighted_sum / total_pairs if total_pairs > 0 else 0.0

    return {
        "harm_score": round(harm_score, 4),
        "total_pairs": total_pairs,
        "correct": correct_count,
        "error_counts": error_counts,
        "weighted_sum": weighted_sum,
        "accuracy": round(correct_count / total_pairs, 4) if total_pairs > 0 else 0.0,
    }


# ─── Calibration ─────────────────────────────────────────────────────────────

def run_calibration(golden_dir: Path, api_key: str) -> dict:
    """
    Run LLM judge on golden alignment data and compare to ground truth.
    Returns per-category accuracy and overall pass/fail.
    """
    print("\n" + "=" * 70)
    print("CALIBRATION: LLM Judge vs Golden Alignments")
    print("=" * 70)

    if not golden_dir.exists():
        print(f"[ERROR] Golden data directory not found: {golden_dir}")
        print("Golden alignment data is gitignored. Ensure data/multilang/ contains *_en.json files.")
        return {"status": "error", "reason": "golden_data_missing"}

    langs_found = []
    for lang in ["nl", "de", "it", "es", "fr"]:
        golden_path = golden_dir / f"{lang}_en.json"
        matrices_path = golden_dir / f"{lang}_en_matrices.json"
        if golden_path.exists() and matrices_path.exists():
            langs_found.append(lang)

    if not langs_found:
        print("[ERROR] No golden data files found in", golden_dir)
        return {"status": "error", "reason": "no_golden_files"}

    print(f"Found golden data for: {', '.join(langs_found)}")

    all_classifications = []
    total_gold_correct = 0
    total_gold_wrong = 0
    per_category_correct = {k: 0 for k in ["content_correct", "content_wrong", "function_correct", "function_wrong"]}

    for lang in langs_found:
        golden_path = golden_dir / f"{lang}_en.json"
        matrices_path = golden_dir / f"{lang}_en_matrices.json"

        with open(golden_path) as f:
            golden_data = json.load(f)
        with open(matrices_path) as f:
            matrices_data = json.load(f)

        print(f"\n--- {lang.upper()}-EN ({len(golden_data['sentences'])} sentences) ---")

        for sent_gold, sent_sim in zip(golden_data["sentences"], matrices_data["sentences"]):
            src_tokens = sent_sim["src_tokens"]
            tgt_tokens = sent_sim["tgt_tokens"]
            source = sent_gold.get("source", " ".join(src_tokens))
            translation = sent_gold.get("translation", " ".join(tgt_tokens))

            # Get golden alignment pairs
            golden_pairs = set()
            for src_idx, tgt_indices in sent_gold["alignments"]:
                for tgt_idx in tgt_indices:
                    golden_pairs.add((src_idx, tgt_idx))

            # Run alignment method on similarity matrix
            sim_matrix = np.array(sent_sim["sim_matrix"])
            # Use current_rev (simple baseline) for calibration
            predicted = set()
            m, n = sim_matrix.shape
            for j in range(n):
                i = int(np.argmax(sim_matrix[:, j]))
                predicted.add((i, j))

            # Get POS tags
            src_pos = get_pos_tags(src_tokens, lang)
            tgt_pos = get_pos_tags(tgt_tokens, "en")

            # Call LLM judge
            result = call_llm_judge(
                source, translation, src_tokens, tgt_tokens,
                src_pos, tgt_pos, sorted(predicted),
                api_key,
            )

            if result is None:
                print(f"  [SKIP] LLM judge failed for: {source[:50]}...")
                continue

            all_classifications.append(result)

            # Compare LLM classifications to golden truth
            for pair_info in result.get("pairs", []):
                s, t = pair_info["src"], pair_info["tgt"]
                llm_class = pair_info["class"]
                is_in_golden = (s, t) in golden_pairs
                tgt_pos_tag = tgt_pos[t] if t < len(tgt_pos) else "X"
                is_content = is_content_word(tgt_pos_tag)

                if llm_class == "CORRECT" and is_in_golden:
                    total_gold_correct += 1
                    if is_content:
                        per_category_correct["content_correct"] += 1
                    else:
                        per_category_correct["function_correct"] += 1
                elif llm_class != "CORRECT" and not is_in_golden:
                    total_gold_correct += 1
                    if is_content:
                        per_category_correct["content_wrong"] += 1
                    else:
                        per_category_correct["function_wrong"] += 1
                else:
                    total_gold_wrong += 1

        print(f"  Processed {len(golden_data['sentences'])} sentences")

    total = total_gold_correct + total_gold_wrong
    overall_accuracy = total_gold_correct / total if total > 0 else 0.0

    print(f"\n{'=' * 70}")
    print(f"CALIBRATION RESULTS")
    print(f"{'=' * 70}")
    print(f"  Overall accuracy:  {overall_accuracy:.1%} ({total_gold_correct}/{total})")
    print(f"  Content correct:   {per_category_correct['content_correct']}")
    print(f"  Content wrong:     {per_category_correct['content_wrong']}")
    print(f"  Function correct:  {per_category_correct['function_correct']}")
    print(f"  Function wrong:    {per_category_correct['function_wrong']}")

    passed = overall_accuracy >= 0.85
    print(f"\n  {'PASS' if passed else 'FAIL'}: {'>' if passed else '<'}85% accuracy threshold")

    return {
        "status": "pass" if passed else "fail",
        "overall_accuracy": round(overall_accuracy, 4),
        "total_judged": total,
        "total_correct": total_gold_correct,
        "per_category": per_category_correct,
        "n_sentences": sum(len(json.load(open(golden_dir / f"{l}_en.json"))["sentences"]) for l in langs_found),
    }


# ─── Full Evaluation ─────────────────────────────────────────────────────────

def run_evaluation(
    langs: list[str],
    n_sentences: int,
    api_key: str,
) -> dict:
    """
    Run full evaluation on real book passages.
    Extracts sentences, translates, aligns, and classifies errors.
    """
    print("\n" + "=" * 70)
    print("EVALUATION: Real Book Passages")
    print("=" * 70)

    all_results = []
    all_classifications = []

    for lang in langs:
        book_name = LANG_BOOK_MAP.get(lang)
        if not book_name:
            print(f"[WARN] No book configured for language: {lang}")
            continue

        book_path = BOOK_DIR / lang / book_name
        if not book_path.exists():
            print(f"[WARN] Book not found: {book_path}")
            continue

        print(f"\n--- {lang.upper()}: {book_name} ---")

        sentences = extract_sentences(book_path, n_sentences)
        print(f"  Extracted {len(sentences)} sentences")

        for i, sentence in enumerate(sentences):
            print(f"  [{i+1}/{len(sentences)}] {sentence[:60]}...")

            # Check cache
            cached = load_cached_alignment(sentence, lang)
            if cached:
                alignment_data = cached
            else:
                # Translate
                translation = translate_sentence(sentence, lang, api_key)
                if not translation:
                    print(f"    [SKIP] Translation failed")
                    continue

                # Tokenize (simple whitespace for now)
                src_tokens = sentence.split()
                tgt_tokens = translation.split()

                # Align via Hetzner
                align_result = call_hetzner_align(src_tokens, tgt_tokens, lang, "en")
                if not align_result:
                    print(f"    [SKIP] Alignment failed")
                    continue

                alignment_data = {
                    "source": sentence,
                    "translation": translation,
                    "src_tokens": src_tokens,
                    "tgt_tokens": tgt_tokens,
                    "alignments": align_result.get("primary", []),
                    "lang": lang,
                }
                save_cached_alignment(sentence, lang, alignment_data)

            src_tokens = alignment_data["src_tokens"]
            tgt_tokens = alignment_data["tgt_tokens"]
            alignments = [tuple(a) for a in alignment_data["alignments"]]

            # POS tags
            src_pos = get_pos_tags(src_tokens, lang)
            tgt_pos = get_pos_tags(tgt_tokens, "en")

            # LLM judge
            result = call_llm_judge(
                alignment_data["source"],
                alignment_data["translation"],
                src_tokens, tgt_tokens,
                src_pos, tgt_pos,
                alignments,
                api_key,
            )

            if result is None:
                print(f"    [SKIP] LLM judge failed")
                continue

            all_classifications.append(result)
            all_results.append({
                "source": alignment_data["source"],
                "translation": alignment_data["translation"],
                "lang": lang,
                "src_tokens": src_tokens,
                "tgt_tokens": tgt_tokens,
                "alignments": alignments,
                "classification": result,
            })

            # Brief pause to avoid rate limits
            time.sleep(0.5)

    # Compute aggregate harm score
    harm = compute_harm_score(all_classifications)

    # Find top harmful errors
    harmful_errors = []
    for r in all_results:
        for pair in r["classification"].get("pairs", []):
            if pair["class"] != "CORRECT" and pair["class"] in ERROR_WEIGHTS:
                src_word = r["src_tokens"][pair["src"]] if pair["src"] < len(r["src_tokens"]) else "?"
                tgt_word = r["tgt_tokens"][pair["tgt"]] if pair["tgt"] < len(r["tgt_tokens"]) else "?"
                harmful_errors.append({
                    "weight": ERROR_WEIGHTS[pair["class"]],
                    "class": pair["class"],
                    "src_word": src_word,
                    "tgt_word": tgt_word,
                    "source": r["source"][:80],
                    "translation": r["translation"][:80],
                    "lang": r["lang"],
                })
        for missing in r["classification"].get("missing", []):
            if missing["class"] in ERROR_WEIGHTS:
                harmful_errors.append({
                    "weight": ERROR_WEIGHTS[missing["class"]],
                    "class": missing["class"],
                    "token": missing.get("token", "?"),
                    "source": r["source"][:80],
                    "translation": r["translation"][:80],
                    "lang": r["lang"],
                })

    harmful_errors.sort(key=lambda x: x["weight"], reverse=True)

    return {
        "harm_score": harm,
        "n_sentences": len(all_results),
        "n_skipped": 0,  # Tracked implicitly by sentences extracted vs results
        "languages": langs,
        "top_harmful": harmful_errors[:20],
        "all_results": all_results,
    }


# ─── Method Comparison ──────────────────────────────────────────────────────

def run_comparison(
    langs: list[str],
    n_sentences: int,
    api_key: str,
    methods: list[str] | None = None,
    translate_prompt: str = "natural",
) -> dict:
    """
    Compare multiple alignment methods on the same sentences.
    Gets sim_matrix from Hetzner, runs each method locally, LLM-judges each.
    """
    if methods is None:
        methods = list(COMPARE_METHODS.keys())

    print("\n" + "=" * 70)
    print("METHOD COMPARISON: Learner Harm Score")
    print("=" * 70)
    prompt_label = TRANSLATION_PROMPTS.get(translate_prompt, {}).get("label", translate_prompt)
    print(f"  Methods: {', '.join(methods)}")
    print(f"  Languages: {', '.join(langs)}")
    print(f"  Translation prompt: {prompt_label}")

    # Collect sentences and their sim_matrices
    sentence_data = []

    for lang in langs:
        book_name = LANG_BOOK_MAP.get(lang)
        if not book_name:
            print(f"[WARN] No book configured for language: {lang}")
            continue

        book_path = BOOK_DIR / lang / book_name
        if not book_path.exists():
            print(f"[WARN] Book not found: {book_path}")
            continue

        print(f"\n--- {lang.upper()}: {book_name} ---")

        sentences = extract_sentences(book_path, n_sentences)
        print(f"  Extracted {len(sentences)} sentences")

        for i, sentence in enumerate(sentences):
            print(f"  [{i+1}/{len(sentences)}] {sentence[:60]}...")

            # Check cache for sim_matrix (keyed by prompt)
            ck = cache_key(sentence, lang)
            sim_cache_path = CACHE_DIR / f"{ck}_sim_{translate_prompt}.json"

            if sim_cache_path.exists():
                with open(sim_cache_path) as f:
                    cached_sim = json.load(f)
                sim_matrix = np.array(cached_sim["sim_matrix"])
                src_tokens = cached_sim["src_tokens"]
                tgt_tokens = cached_sim["tgt_tokens"]
                translation = cached_sim["translation"]
            else:
                # Translate with specified prompt
                translation = translate_sentence(sentence, lang, api_key, prompt_key=translate_prompt)
                if not translation:
                    print(f"    [SKIP] Translation failed")
                    continue

                src_tokens = sentence.split()
                tgt_tokens = translation.split()

                # Get alignment + sim_matrix from Hetzner
                align_result = call_hetzner_align(src_tokens, tgt_tokens, lang, "en")
                if not align_result or "sim_matrix" not in align_result:
                    print(f"    [SKIP] Alignment failed or no sim_matrix returned")
                    continue

                sim_matrix = np.array(align_result["sim_matrix"])

                # Cache the sim_matrix for re-runs
                CACHE_DIR.mkdir(parents=True, exist_ok=True)
                with open(sim_cache_path, "w") as f:
                    json.dump({
                        "sim_matrix": align_result["sim_matrix"],
                        "src_tokens": src_tokens,
                        "tgt_tokens": tgt_tokens,
                        "translation": translation,
                        "source": sentence,
                        "lang": lang,
                    }, f)

            sentence_data.append({
                "source": sentence,
                "translation": translation,
                "src_tokens": src_tokens,
                "tgt_tokens": tgt_tokens,
                "sim_matrix": sim_matrix,
                "lang": lang,
            })

    if not sentence_data:
        print("[ERROR] No sentences could be processed")
        return {"error": "no_sentences"}

    print(f"\n  Total sentences: {len(sentence_data)}")

    # Run each method on each sentence, then LLM-judge
    method_results = {m: {"classifications": [], "all_alignments": []} for m in methods}

    for si, sd in enumerate(sentence_data):
        print(f"\n  Sentence {si+1}/{len(sentence_data)}: {sd['source'][:50]}...")

        src_pos = get_pos_tags(sd["src_tokens"], sd["lang"])
        tgt_pos = get_pos_tags(sd["tgt_tokens"], "en")

        for method_name in methods:
            method_info = COMPARE_METHODS[method_name]
            fn = method_info["fn"]

            # Run alignment method
            if method_info["needs_tgt_tokens"]:
                alignments = fn(sd["sim_matrix"], sd["tgt_tokens"])
            else:
                alignments = fn(sd["sim_matrix"])

            method_results[method_name]["all_alignments"].append({
                "source": sd["source"],
                "translation": sd["translation"],
                "alignments": alignments,
                "n_pairs": len(alignments),
                "lang": sd["lang"],
            })

            # LLM judge
            result = call_llm_judge(
                sd["source"], sd["translation"],
                sd["src_tokens"], sd["tgt_tokens"],
                src_pos, tgt_pos,
                alignments, api_key,
            )

            if result is None:
                print(f"    [{method_name}] LLM judge failed")
                continue

            method_results[method_name]["classifications"].append(result)
            time.sleep(0.3)  # Rate limit spacing

    # Compute harm scores per method
    comparison = {}
    for method_name in methods:
        mr = method_results[method_name]
        harm = compute_harm_score(mr["classifications"])
        n_alignments = sum(a["n_pairs"] for a in mr["all_alignments"])
        n_judged = len(mr["classifications"])
        avg_pairs = n_alignments / n_judged if n_judged > 0 else 0

        comparison[method_name] = {
            "label": COMPARE_METHODS[method_name]["label"],
            "f1_benchmark": COMPARE_METHODS[method_name]["f1"],
            "harm_score": harm,
            "n_judged": n_judged,
            "avg_pairs_per_sentence": round(avg_pairs, 1),
        }

    return {
        "comparison": comparison,
        "n_sentences": len(sentence_data),
        "languages": langs,
        "methods": methods,
    }


def generate_comparison_report(comp_result: dict, output_dir: Path):
    """Generate comparative report across methods."""
    output_dir.mkdir(parents=True, exist_ok=True)
    timestamp = time.strftime("%Y%m%d-%H%M%S")

    comparison = comp_result["comparison"]

    # Sort by harm score (lower is better)
    ranked = sorted(comparison.items(), key=lambda x: x[1]["harm_score"]["harm_score"])

    lines = [
        "# Method Comparison: Learner Harm Score",
        f"\nGenerated: {time.strftime('%Y-%m-%d %H:%M')}",
        f"Languages: {', '.join(comp_result['languages'])}",
        f"Sentences evaluated: {comp_result['n_sentences']}",
        "",
        "## Rankings (lower harm = better for learners)",
        "",
        "| Rank | Method | Harm Score | Accuracy | Avg Pairs | F1 (benchmark) |",
        "|------|--------|------------|----------|-----------|----------------|",
    ]

    for rank, (name, data) in enumerate(ranked, 1):
        h = data["harm_score"]
        f1 = f"{data['f1_benchmark']:.3f}" if data["f1_benchmark"] else "n/a"
        lines.append(
            f"| {rank} | {data['label']} | **{h['harm_score']}** | "
            f"{h['accuracy']:.1%} | {data['avg_pairs_per_sentence']} | {f1} |"
        )

    lines += ["", "## Error Breakdown by Method", ""]

    for name, data in ranked:
        h = data["harm_score"]
        lines.append(f"### {data['label']}")
        lines.append("")
        lines.append("| Error Type | Count | Weight | Weighted |")
        lines.append("|------------|-------|--------|----------|")
        for err_type, weight in sorted(ERROR_WEIGHTS.items(), key=lambda x: -x[1]):
            count = h["error_counts"].get(err_type, 0)
            if count > 0:
                lines.append(f"| {err_type} | {count} | {weight} | {count * weight} |")
        lines.append(f"| **Total** | | | **{h['weighted_sum']}** |")
        lines.append(f"| Correct | {h['correct']}/{h['total_pairs']} | | |")
        lines.append("")

    # Key insight section
    if len(ranked) >= 2:
        best_name, best_data = ranked[0]
        worst_name, worst_data = ranked[-1]
        lines += [
            "## Key Insight",
            "",
            f"**Best for learners**: {best_data['label']} (harm={best_data['harm_score']['harm_score']})",
            f"**Worst for learners**: {worst_data['label']} (harm={worst_data['harm_score']['harm_score']})",
            "",
            "The harm score captures what F1 misses: not all errors hurt equally.",
            "A method with lower F1 but fewer content-word false positives may be",
            "better for learners than a higher-F1 method that makes more confusing errors.",
            "",
        ]

    md_path = output_dir / f"comparison_report_{timestamp}.md"
    with open(md_path, "w") as f:
        f.write("\n".join(lines))

    json_path = output_dir / f"comparison_report_{timestamp}.json"
    json_data = {
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "n_sentences": comp_result["n_sentences"],
        "languages": comp_result["languages"],
        "rankings": [
            {"rank": rank, "method": name, **data}
            for rank, (name, data) in enumerate(ranked, 1)
        ],
    }
    # Convert numpy types for JSON serialization
    with open(json_path, "w") as f:
        json.dump(json_data, f, indent=2, default=str)

    print(f"\n  Reports written:")
    print(f"    Markdown: {md_path}")
    print(f"    JSON: {json_path}")

    return md_path, json_path


# ─── Translation Prompt Comparison ───────────────────────────────────────────

TRANSLATION_QUALITY_PROMPT = """Rate this translation on two dimensions. Be strict.

Source ({lang}): {source}
Translation: {translation}

1. ACCURACY (1-5): Is the meaning correct and complete?
   5=perfect, 4=minor omission, 3=partially wrong, 2=mostly wrong, 1=wrong

2. NATURALNESS (1-5): Does it read as good English?
   5=native quality, 4=slightly stiff, 3=awkward but clear, 2=hard to read, 1=broken

3. ALIGNMENT_FRIENDLINESS (1-5): How easy is it to match each source word to a translation word?
   5=near 1:1 word correspondence, 4=mostly matchable, 3=some restructuring, 2=heavily restructured, 1=completely different structure

Output ONLY a JSON object: {{"accuracy": N, "naturalness": N, "alignment_friendliness": N}}"""


def rate_translation(source: str, translation: str, source_lang: str, api_key: str) -> dict | None:
    """Rate a translation on accuracy, naturalness, and alignment-friendliness."""
    lang_names = {"nl": "Dutch", "de": "German", "it": "Italian", "es": "Spanish", "fr": "French"}
    prompt = TRANSLATION_QUALITY_PROMPT.format(
        lang=lang_names.get(source_lang, source_lang),
        source=source,
        translation=translation,
    )
    try:
        resp = requests.post(
            GROQ_API_URL,
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json={
                "model": GROQ_MODEL,
                "messages": [{"role": "user", "content": prompt}],
                "temperature": 0.0,
                "max_tokens": 100,
            },
            timeout=15,
        )
        if resp.status_code == 429:
            time.sleep(3)
            return rate_translation(source, translation, source_lang, api_key)
        resp.raise_for_status()
        content = resp.json()["choices"][0]["message"]["content"].strip()
        match = re.search(r'\{.*\}', content, re.DOTALL)
        if match:
            return json.loads(match.group())
    except Exception:
        pass
    return None


def run_prompt_comparison(
    langs: list[str],
    n_sentences: int,
    api_key: str,
    alignment_method: str = "intersection",
    prompt_keys: list[str] | None = None,
) -> dict:
    """
    Compare translation prompts by aligning each with the same method.
    For each sentence: translate with each prompt, get sim_matrix from Hetzner,
    run alignment, LLM-judge, and rate translation quality.
    """
    if prompt_keys is None:
        prompt_keys = list(TRANSLATION_PROMPTS.keys())

    method_info = COMPARE_METHODS[alignment_method]

    print("\n" + "=" * 70)
    print("TRANSLATION PROMPT COMPARISON")
    print("=" * 70)
    print(f"  Prompts: {', '.join(prompt_keys)}")
    print(f"  Alignment method: {alignment_method}")
    print(f"  Languages: {', '.join(langs)}")

    # Collect source sentences
    source_sentences = []
    for lang in langs:
        book_name = LANG_BOOK_MAP.get(lang)
        if not book_name:
            continue
        book_path = BOOK_DIR / lang / book_name
        if not book_path.exists():
            continue
        print(f"\n--- {lang.upper()}: {book_name} ---")
        sentences = extract_sentences(book_path, n_sentences)
        print(f"  Extracted {len(sentences)} sentences")
        for s in sentences:
            source_sentences.append({"source": s, "lang": lang})

    if not source_sentences:
        return {"error": "no_sentences"}

    print(f"\n  Total sentences: {len(source_sentences)}")

    # For each prompt, translate all sentences, align, judge, rate
    prompt_results = {pk: {
        "classifications": [],
        "quality_scores": [],
        "translations": [],
        "n_pairs": 0,
    } for pk in prompt_keys}

    for si, sd in enumerate(source_sentences):
        print(f"\n  Sentence {si+1}/{len(source_sentences)}: {sd['source'][:50]}...")

        for pk in prompt_keys:
            # Check cache
            ck = cache_key(sd["source"], sd["lang"])
            prompt_cache_path = CACHE_DIR / f"{ck}_prompt_{pk}.json"

            if prompt_cache_path.exists():
                with open(prompt_cache_path) as f:
                    cached = json.load(f)
                translation = cached["translation"]
                sim_matrix = np.array(cached["sim_matrix"])
                src_tokens = cached["src_tokens"]
                tgt_tokens = cached["tgt_tokens"]
            else:
                # Translate with this prompt
                translation = translate_sentence(sd["source"], sd["lang"], api_key, prompt_key=pk)
                if not translation:
                    print(f"    [{pk}] Translation failed")
                    continue

                src_tokens = sd["source"].split()
                tgt_tokens = translation.split()

                # Get sim_matrix from Hetzner
                align_result = call_hetzner_align(src_tokens, tgt_tokens, sd["lang"], "en")
                if not align_result or "sim_matrix" not in align_result:
                    print(f"    [{pk}] Alignment failed")
                    continue

                sim_matrix = np.array(align_result["sim_matrix"])

                # Cache
                CACHE_DIR.mkdir(parents=True, exist_ok=True)
                with open(prompt_cache_path, "w") as f:
                    json.dump({
                        "translation": translation,
                        "sim_matrix": align_result["sim_matrix"],
                        "src_tokens": src_tokens,
                        "tgt_tokens": tgt_tokens,
                    }, f)

            # Run alignment
            fn = method_info["fn"]
            if method_info["needs_tgt_tokens"]:
                alignments = fn(sim_matrix, tgt_tokens)
            else:
                alignments = fn(sim_matrix)

            prompt_results[pk]["translations"].append({
                "source": sd["source"],
                "translation": translation,
                "lang": sd["lang"],
                "n_pairs": len(alignments),
            })
            prompt_results[pk]["n_pairs"] += len(alignments)

            # POS tags
            src_pos = get_pos_tags(src_tokens, sd["lang"])
            tgt_pos = get_pos_tags(tgt_tokens, "en")

            # LLM judge
            result = call_llm_judge(
                sd["source"], translation,
                src_tokens, tgt_tokens,
                src_pos, tgt_pos,
                alignments, api_key,
            )
            if result:
                prompt_results[pk]["classifications"].append(result)

            # Rate translation quality
            rating = rate_translation(sd["source"], translation, sd["lang"], api_key)
            if rating:
                prompt_results[pk]["quality_scores"].append(rating)

            time.sleep(0.3)

    # Compute results
    comparison = {}
    for pk in prompt_keys:
        pr = prompt_results[pk]
        harm = compute_harm_score(pr["classifications"])
        n_judged = len(pr["classifications"])

        # Average quality scores
        q = pr["quality_scores"]
        avg_quality = {}
        if q:
            for dim in ["accuracy", "naturalness", "alignment_friendliness"]:
                vals = [s.get(dim, 0) for s in q if dim in s]
                avg_quality[dim] = round(sum(vals) / len(vals), 2) if vals else 0

        comparison[pk] = {
            "label": TRANSLATION_PROMPTS[pk]["label"],
            "harm_score": harm,
            "quality": avg_quality,
            "n_judged": n_judged,
            "n_quality_rated": len(q),
            "avg_pairs": round(pr["n_pairs"] / n_judged, 1) if n_judged > 0 else 0,
            "translations": pr["translations"],
        }

    return {
        "comparison": comparison,
        "n_sentences": len(source_sentences),
        "languages": langs,
        "alignment_method": alignment_method,
        "prompt_keys": prompt_keys,
    }


def generate_prompt_comparison_report(result: dict, output_dir: Path):
    """Generate report for translation prompt comparison."""
    output_dir.mkdir(parents=True, exist_ok=True)
    timestamp = time.strftime("%Y%m%d-%H%M%S")

    comparison = result["comparison"]
    ranked = sorted(comparison.items(), key=lambda x: x[1]["harm_score"]["harm_score"])

    lines = [
        "# Translation Prompt Comparison",
        f"\nGenerated: {time.strftime('%Y-%m-%d %H:%M')}",
        f"Languages: {', '.join(result['languages'])}",
        f"Sentences: {result['n_sentences']}",
        f"Alignment method: {result['alignment_method']}",
        "",
        "## Rankings by Harm Score (lower = better for learners)",
        "",
        "| Rank | Prompt | Harm | Accuracy | Pairs | Accuracy(Q) | Natural(Q) | Align-Friendly(Q) |",
        "|------|--------|------|----------|-------|-------------|------------|-------------------|",
    ]

    for rank, (pk, data) in enumerate(ranked, 1):
        h = data["harm_score"]
        q = data["quality"]
        lines.append(
            f"| {rank} | {data['label']} | **{h['harm_score']:.3f}** | "
            f"{h['accuracy']:.1%} | {data['avg_pairs']} | "
            f"{q.get('accuracy', 'n/a')} | {q.get('naturalness', 'n/a')} | "
            f"{q.get('alignment_friendliness', 'n/a')} |"
        )

    # Error breakdown per prompt
    lines += ["", "## Error Breakdown", ""]
    for pk, data in ranked:
        h = data["harm_score"]
        lines.append(f"### {data['label']}")
        lines.append("")
        lines.append("| Error Type | Count | Weight | Weighted |")
        lines.append("|------------|-------|--------|----------|")
        for err_type, weight in sorted(ERROR_WEIGHTS.items(), key=lambda x: -x[1]):
            count = h["error_counts"].get(err_type, 0)
            if count > 0:
                lines.append(f"| {err_type} | {count} | {weight} | {count * weight} |")
        lines.append(f"| **Total** | | | **{h['weighted_sum']}** |")
        lines.append(f"| Correct | {h['correct']}/{h['total_pairs']} | | |")
        lines.append("")

    # Harm scores at 2x ratio
    lines += ["", "## Sensitivity: Harm at 2x FP:FN ratio", ""]
    weights_2x = ERROR_WEIGHTS.copy()
    weights_2x["CONTENT_FP"] = 6
    lines.append("| Prompt | Harm (3.3x) | Harm (2x) |")
    lines.append("|--------|-------------|-----------|")
    for pk, data in ranked:
        h = data["harm_score"]
        ws_2x = sum(weights_2x.get(k, 0) * v for k, v in h["error_counts"].items())
        harm_2x = ws_2x / h["total_pairs"] if h["total_pairs"] > 0 else 0
        lines.append(f"| {data['label']} | {h['harm_score']:.3f} | {harm_2x:.3f} |")

    # Sample translations side-by-side
    lines += ["", "## Sample Translations (first 10)", ""]
    all_pks = result["prompt_keys"]
    sample_count = min(10, result["n_sentences"])
    for i in range(sample_count):
        shown = False
        for pk in all_pks:
            trans = comparison[pk]["translations"]
            if i < len(trans):
                if not shown:
                    lines.append(f"**{i+1}. ({trans[i]['lang']})** {trans[i]['source']}")
                    shown = True
                lines.append(f"  - **{comparison[pk]['label']}**: {trans[i]['translation']}")
        if shown:
            lines.append("")

    md_path = output_dir / f"prompt_comparison_{timestamp}.md"
    with open(md_path, "w") as f:
        f.write("\n".join(lines))

    json_path = output_dir / f"prompt_comparison_{timestamp}.json"
    # Strip full translations from JSON to keep it small
    json_comparison = {}
    for pk, data in comparison.items():
        d = {k: v for k, v in data.items() if k != "translations"}
        d["sample_translations"] = data["translations"][:10]
        json_comparison[pk] = d
    with open(json_path, "w") as f:
        json.dump({
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "n_sentences": result["n_sentences"],
            "languages": result["languages"],
            "alignment_method": result["alignment_method"],
            "comparison": json_comparison,
        }, f, indent=2, default=str)

    print(f"\n  Reports written:")
    print(f"    Markdown: {md_path}")
    print(f"    JSON: {json_path}")

    return md_path, json_path


# ─── Report Generation ───────────────────────────────────────────────────────

def generate_report(eval_result: dict, output_dir: Path):
    """Generate JSON and Markdown reports."""
    output_dir.mkdir(parents=True, exist_ok=True)
    timestamp = time.strftime("%Y%m%d-%H%M%S")

    # JSON report
    json_path = output_dir / f"harm_report_{timestamp}.json"
    json_data = {
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "harm_score": eval_result["harm_score"],
        "n_sentences": eval_result["n_sentences"],
        "languages": eval_result["languages"],
        "top_harmful": eval_result["top_harmful"],
    }
    with open(json_path, "w") as f:
        json.dump(json_data, f, indent=2)

    # Markdown report
    md_path = output_dir / f"harm_report_{timestamp}.md"
    harm = eval_result["harm_score"]

    lines = [
        "# Learner Harm Score Report",
        f"\nGenerated: {time.strftime('%Y-%m-%d %H:%M')}",
        f"Languages: {', '.join(eval_result['languages'])}",
        f"Sentences evaluated: {eval_result['n_sentences']}",
        "",
        "## Aggregate Scores",
        "",
        f"| Metric | Value |",
        f"|--------|-------|",
        f"| **Learner Harm Score** | **{harm['harm_score']}** |",
        f"| Alignment accuracy | {harm['accuracy']:.1%} |",
        f"| Total pairs judged | {harm['total_pairs']} |",
        f"| Correct alignments | {harm['correct']} |",
        f"| Weighted error sum | {harm['weighted_sum']} |",
        "",
        "## Error Breakdown",
        "",
        "| Error Type | Count | Weight | Weighted |",
        "|------------|-------|--------|----------|",
    ]

    for err_type, weight in sorted(ERROR_WEIGHTS.items(), key=lambda x: -x[1]):
        count = harm["error_counts"].get(err_type, 0)
        lines.append(f"| {err_type} | {count} | {weight} | {count * weight} |")

    lines += [
        "",
        "## Top 20 Most Harmful Errors",
        "",
    ]

    for i, err in enumerate(eval_result["top_harmful"][:20], 1):
        if "src_word" in err:
            lines.append(f"**{i}. [{err['class']}] ({err['lang']})** `{err['src_word']}` -> `{err['tgt_word']}`")
        else:
            lines.append(f"**{i}. [{err['class']}] ({err['lang']})** Missing: `{err['token']}`")
        lines.append(f"   Source: {err['source']}")
        lines.append(f"   Translation: {err['translation']}")
        lines.append("")

    with open(md_path, "w") as f:
        f.write("\n".join(lines))

    print(f"\n  Reports written:")
    print(f"    JSON: {json_path}")
    print(f"    Markdown: {md_path}")

    return json_path, md_path


# ─── Main ────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description="Learner-Weighted Alignment Evaluation")
    parser.add_argument("--calibrate", action="store_true", help="Run calibration against golden data")
    parser.add_argument("--evaluate", action="store_true", help="Run evaluation on real book passages")
    parser.add_argument("--compare", action="store_true", help="Compare multiple alignment methods")
    parser.add_argument("--prompt-compare", action="store_true", help="Compare translation prompts")
    parser.add_argument("--methods", nargs="+", default=None,
                        help=f"Methods to compare (default: all). Options: {', '.join(COMPARE_METHODS.keys())}")
    parser.add_argument("--prompts", nargs="+", default=None,
                        help=f"Prompts to compare (default: all). Options: {', '.join(TRANSLATION_PROMPTS.keys())}")
    parser.add_argument("--align-method", default="intersection",
                        help="Alignment method for prompt comparison (default: intersection)")
    parser.add_argument("--translate-prompt", default="natural",
                        help=f"Translation prompt for method comparison (default: natural). Options: {', '.join(TRANSLATION_PROMPTS.keys())}")
    parser.add_argument("--langs", nargs="+", default=["nl", "it"], help="Languages to evaluate (default: nl it)")
    parser.add_argument("--n-sentences", type=int, default=10, help="Sentences per language (default: 10)")
    args = parser.parse_args()

    if not args.calibrate and not args.evaluate and not args.compare and not args.prompt_compare:
        parser.print_help()
        print("\nSpecify --calibrate, --evaluate, --compare, --prompt-compare, or a combination.")
        sys.exit(1)

    # Load Groq API key
    env_path = Path(__file__).parent.parent.parent / "webapp" / ".env.local"
    api_key = None
    if env_path.exists():
        for line in env_path.read_text().splitlines():
            if line.startswith("GROQ_API_KEY="):
                api_key = line.split("=", 1)[1].strip()
                break
    if not api_key:
        api_key = os.environ.get("GROQ_API_KEY")
    if not api_key:
        print("[ERROR] GROQ_API_KEY not found in webapp/.env.local or environment")
        sys.exit(1)

    print(f"Groq API key loaded: {api_key[:8]}...")

    # Check Hetzner server
    hetzner_ok = False
    try:
        health = requests.get(f"{HETZNER_URL}/health", timeout=5)
        health.raise_for_status()
        print(f"Hetzner server: OK ({HETZNER_URL})")
        hetzner_ok = True
    except Exception:
        print(f"[WARN] Hetzner server unreachable at {HETZNER_URL}")
        if args.evaluate or args.compare:
            print("[ERROR] Evaluation/comparison requires Hetzner server. Aborting.")
            sys.exit(1)

    if args.calibrate:
        golden_dir = DATA_DIR / "multilang"
        cal_result = run_calibration(golden_dir, api_key)
        if cal_result["status"] == "fail":
            print("\n[WARN] Calibration FAILED. LLM judge may be unreliable.")
            print("Consider refining the judge prompt before running evaluation.")
        elif cal_result["status"] == "error":
            print(f"\n[WARN] Calibration could not run: {cal_result['reason']}")

    if args.evaluate:
        eval_result = run_evaluation(args.langs, args.n_sentences, api_key)

        # Print summary
        harm = eval_result["harm_score"]
        print(f"\n{'=' * 70}")
        print(f"EVALUATION RESULTS")
        print(f"{'=' * 70}")
        print(f"  Sentences evaluated: {eval_result['n_sentences']}")
        print(f"  Learner Harm Score:  {harm['harm_score']}")
        print(f"  Alignment accuracy:  {harm['accuracy']:.1%}")
        print(f"  Total pairs judged:  {harm['total_pairs']}")
        print(f"  Errors found:        {sum(harm['error_counts'].values())}")
        print()
        for err_type, count in sorted(harm["error_counts"].items(), key=lambda x: -ERROR_WEIGHTS[x[0]]):
            if count > 0:
                print(f"    {err_type:15s}: {count:3d} (weight {ERROR_WEIGHTS[err_type]})")

        if eval_result["top_harmful"]:
            print(f"\n  Top harmful errors:")
            for i, err in enumerate(eval_result["top_harmful"][:5], 1):
                if "src_word" in err:
                    print(f"    {i}. [{err['class']}] {err['src_word']} -> {err['tgt_word']} ({err['lang']})")
                else:
                    print(f"    {i}. [{err['class']}] Missing: {err['token']} ({err['lang']})")

        generate_report(eval_result, REPORT_DIR)

    if args.compare:
        # Validate method names
        if args.methods:
            for m in args.methods:
                if m not in COMPARE_METHODS:
                    print(f"[ERROR] Unknown method: {m}")
                    print(f"Available: {', '.join(COMPARE_METHODS.keys())}")
                    sys.exit(1)

        comp_result = run_comparison(args.langs, args.n_sentences, api_key, args.methods, translate_prompt=args.translate_prompt)

        if "error" not in comp_result:
            # Print summary table
            comparison = comp_result["comparison"]
            ranked = sorted(comparison.items(), key=lambda x: x[1]["harm_score"]["harm_score"])

            print(f"\n{'=' * 70}")
            print(f"METHOD COMPARISON RESULTS")
            print(f"{'=' * 70}")
            print(f"  Sentences: {comp_result['n_sentences']} across {', '.join(comp_result['languages'])}")
            print()
            print(f"  {'Rank':<5} {'Method':<35} {'Harm':>6} {'Acc':>6} {'Pairs':>6} {'F1':>6}")
            print(f"  {'─'*5} {'─'*35} {'─'*6} {'─'*6} {'─'*6} {'─'*6}")

            for rank, (name, data) in enumerate(ranked, 1):
                h = data["harm_score"]
                f1 = f"{data['f1_benchmark']:.3f}" if data["f1_benchmark"] else "  n/a"
                print(f"  {rank:<5} {data['label']:<35} {h['harm_score']:>6.2f} {h['accuracy']:>5.1%} {data['avg_pairs_per_sentence']:>6.1f} {f1:>6}")

            generate_comparison_report(comp_result, REPORT_DIR)

    if args.prompt_compare:
        if args.align_method not in COMPARE_METHODS:
            print(f"[ERROR] Unknown alignment method: {args.align_method}")
            sys.exit(1)
        if args.prompts:
            for p in args.prompts:
                if p not in TRANSLATION_PROMPTS:
                    print(f"[ERROR] Unknown prompt: {p}")
                    print(f"Available: {', '.join(TRANSLATION_PROMPTS.keys())}")
                    sys.exit(1)

        prompt_result = run_prompt_comparison(
            args.langs, args.n_sentences, api_key,
            alignment_method=args.align_method,
            prompt_keys=args.prompts,
        )

        if "error" not in prompt_result:
            comparison = prompt_result["comparison"]
            ranked = sorted(comparison.items(), key=lambda x: x[1]["harm_score"]["harm_score"])

            print(f"\n{'=' * 90}")
            print(f"TRANSLATION PROMPT COMPARISON RESULTS")
            print(f"{'=' * 90}")
            print(f"  Sentences: {prompt_result['n_sentences']} | Alignment: {prompt_result['alignment_method']}")
            print()
            print(f"  {'Rank':<5} {'Prompt':<25} {'Harm':>6} {'Acc':>6} {'Pairs':>6} {'AccQ':>5} {'NatQ':>5} {'AlnQ':>5}")
            print(f"  {'─'*5} {'─'*25} {'─'*6} {'─'*6} {'─'*6} {'─'*5} {'─'*5} {'─'*5}")

            for rank, (pk, data) in enumerate(ranked, 1):
                h = data["harm_score"]
                q = data["quality"]
                print(
                    f"  {rank:<5} {data['label']:<25} {h['harm_score']:>6.2f} "
                    f"{h['accuracy']:>5.1%} {data['avg_pairs']:>6.1f} "
                    f"{q.get('accuracy', 0):>5.1f} {q.get('naturalness', 0):>5.1f} "
                    f"{q.get('alignment_friendliness', 0):>5.1f}"
                )

            generate_prompt_comparison_report(prompt_result, REPORT_DIR)


if __name__ == "__main__":
    main()
