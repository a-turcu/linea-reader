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
    "es": "El sombrero de tres picos - Pedro Antonio de Alarcon.epub",
    "fr": "Le tour du monde en quatre-vingts jours - Jules Verne.epub",
}


# ─── EPUB Extraction ─────────────────────────────────────────────────────────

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
                            if min_words <= len(words) <= max_words and not text.startswith(("©", "ISBN")):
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
            if min_words <= len(words) <= max_words and not text.startswith(("©", "ISBN")):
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

def translate_sentence(sentence: str, source_lang: str, api_key: str) -> str | None:
    """Translate a sentence using Groq LLM. Returns English translation or None."""
    lang_names = {"nl": "Dutch", "de": "German", "it": "Italian", "es": "Spanish", "fr": "French"}
    lang_name = lang_names.get(source_lang, source_lang)

    try:
        resp = requests.post(
            GROQ_API_URL,
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json={
                "model": "llama-3.3-70b-versatile",
                "messages": [
                    {"role": "system", "content": f"Translate the following {lang_name} sentence to English. Output ONLY the translation, nothing else."},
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
    parser.add_argument("--langs", nargs="+", default=["nl", "it"], help="Languages to evaluate (default: nl it)")
    parser.add_argument("--n-sentences", type=int, default=10, help="Sentences per language (default: 10)")
    args = parser.parse_args()

    if not args.calibrate and not args.evaluate:
        parser.print_help()
        print("\nSpecify --calibrate, --evaluate, or both.")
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
    try:
        health = requests.get(f"{HETZNER_URL}/health", timeout=5)
        health.raise_for_status()
        print(f"Hetzner server: OK ({HETZNER_URL})")
    except Exception:
        print(f"[WARN] Hetzner server unreachable at {HETZNER_URL}")
        if args.evaluate:
            print("[ERROR] Evaluation requires Hetzner server for alignment. Aborting.")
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


if __name__ == "__main__":
    main()
