"""
Interlinear Reader API Server
Backend for the Chrome extension and webapp
- Word alignment using simalign
- Translation using Groq LLM
- Sentence splitting using spaCy
- Paragraph translation with alignment
"""

import sys
import os
import re
import string
import asyncio
import time
import unicodedata
from contextlib import asynccontextmanager
from functools import lru_cache

# Add parent directory to path to import local simalign
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'simalign'))

from dotenv import load_dotenv
from groq import Groq
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Tuple, Optional, Dict, Any
import numpy as np
import spacy
import threading

# Import simalign at module level so torch+transformers load during server startup,
# not mid-request (avoids memory spike killing the RunPod worker)
from simalign import SentenceAligner

# Load environment variables
load_dotenv()

GROQ_API_KEY = os.getenv("GROQ_API_KEY")


# Initialize Groq client
groq_client = Groq(api_key=GROQ_API_KEY) if GROQ_API_KEY else None

# Lazy-loaded aligner: imported and initialized on first alignment request
# to avoid ~5s cold start penalty (torch import + LaBSE model load)
aligner = None
_aligner_lock = threading.Lock()

# spaCy models cache
nlp_models: Dict[str, Any] = {}

# Language code to spaCy model mapping
SPACY_MODELS = {
    "nl": "nl_core_news_sm",
    "it": "it_core_news_sm",
    "en": "en_core_web_sm",
    "de": "de_core_news_sm",
    "fr": "fr_core_news_sm",
    "es": "es_core_news_sm",
}

def get_nlp(language: str):
    """Get or load spaCy model for language"""
    model_name = SPACY_MODELS.get(language, "en_core_web_sm")
    if model_name not in nlp_models:
        try:
            nlp_models[model_name] = spacy.load(model_name)
            print(f"Loaded spaCy model: {model_name}", flush=True)
        except OSError:
            # Fall back to blank model with sentencizer
            print(f"Model {model_name} not found, using sentencizer", flush=True)
            nlp = spacy.blank(language if language in ["nl", "it", "en", "de", "fr", "es"] else "en")
            nlp.add_pipe("sentencizer")
            nlp_models[model_name] = nlp
    return nlp_models[model_name]

def _get_device():
    """Detect best available device (CUDA GPU or CPU)"""
    try:
        import torch
        if torch.cuda.is_available():
            device = "cuda"
            gpu_name = torch.cuda.get_device_name(0)
            print(f"CUDA GPU detected: {gpu_name}", flush=True)
            return device
    except ImportError:
        pass
    print("Using CPU for SimAlign (no CUDA GPU available)", flush=True)
    return "cpu"


def get_aligner():
    """Lazy-load the SimAlign model on first use. Thread-safe."""
    global aligner
    if aligner is not None:
        return aligner

    with _aligner_lock:
        # Double-check after acquiring lock
        if aligner is not None:
            return aligner

        device = _get_device()
        print(f"Loading SimAlign model on {device}...", flush=True)
        # Uses LaBSE with layer 6 embeddings (30% more discriminative than default layer 8)
        aligner = SentenceAligner(
            model="sentence-transformers/LaBSE",
            token_type="bpe",
            device=device,
            layer=6
        )
        print("SimAlign model loaded successfully!", flush=True)
        print("Using fwd_boost_sel_dep alignment method (F1=0.9708)", flush=True)

        # Warmup: trigger PyTorch JIT compilation so first real request is fast
        aligner.get_word_aligns_with_scores(["hello", "world"], ["hallo", "wereld"])
        print("SimAlign warmup complete!", flush=True)
        return aligner


@asynccontextmanager
async def lifespan(app: FastAPI):
    global aligner

    # Pre-load SimAlign (LaBSE) model
    print("Pre-loading SimAlign model...", flush=True)
    get_aligner()

    # Pre-load common spaCy models
    print("Pre-loading spaCy models...", flush=True)
    for lang in ["nl", "en"]:
        try:
            get_nlp(lang)
        except Exception as e:
            print(f"Warning: Could not load {lang} model: {e}", flush=True)
    print("spaCy models loaded!", flush=True)

    yield

    # Cleanup
    aligner = None
    nlp_models.clear()

app = FastAPI(
    title="Interlinear Reader API",
    description="Backend API for word alignment, translation, and language learning",
    version="1.0.0",
    lifespan=lifespan
)

# Enable CORS - configurable via CORS_ORIGINS env var (comma-separated)
cors_origins_str = os.getenv("CORS_ORIGINS", "*")
cors_origins = [o.strip() for o in cors_origins_str.split(",")] if cors_origins_str != "*" else ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=cors_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class AlignmentRequest(BaseModel):
    src_words: List[str]
    trg_words: List[str]
    source_lang: str = "en"  # Optional: for spaCy feature extraction
    target_lang: str = "en"  # Optional: for spaCy feature extraction


class AlignmentResponse(BaseModel):
    fwd: List[Tuple[int, int]]
    primary: List[Tuple[int, int]]  # Best alignments from fwd_boost_sel_dep
    sim_matrix: Optional[List[List[float]]] = None


@app.post("/align", response_model=AlignmentResponse)
async def align_words(request: AlignmentRequest):
    """
    Align source words to target words using fwd_boost_sel_dep method.

    - **src_words**: List of source language words
    - **trg_words**: List of target language words
    - **source_lang**: Source language code for spaCy features (optional)
    - **target_lang**: Target language code for spaCy features (optional)

    Returns:
    - **fwd**: Forward alignments (threshold-filtered) as list of (src_idx, trg_idx)
    - **primary**: Best alignments from fwd_boost_sel_dep (F1=0.9708) as list of (src_idx, trg_idx)
    - **sim_matrix**: Similarity matrix for debugging (optional)
    """
    if not request.src_words or not request.trg_words:
        raise HTTPException(status_code=400, detail="Both src_words and trg_words are required")

    try:
        # Get similarity matrix and forward alignments
        alignments, sim_matrix = get_aligner().get_word_aligns_with_scores(
            request.src_words,
            request.trg_words
        )

        # Extract spaCy features for target tokens (needed for dependency propagation)
        try:
            nlp_tgt = get_nlp(request.target_lang)
            tgt_features = get_token_features(nlp_tgt, request.trg_words)
        except Exception:
            tgt_features = []

        # Compute alignments using best method (fwd_boost_sel_dep)
        if tgt_features:
            best_alignments = fwd_boost_sel_dep(sim_matrix, tgt_features)
        else:
            # Fallback to optimal_bidirectional if no spaCy features
            best_alignments = optimal_bidirectional(sim_matrix)

        # Convert numpy array to list for JSON serialization
        sim_list = sim_matrix.tolist() if isinstance(sim_matrix, np.ndarray) else sim_matrix

        return AlignmentResponse(
            fwd=alignments.get("fwd", []),
            primary=best_alignments,
            sim_matrix=sim_list
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Alignment error: {str(e)}")


@app.get("/health")
async def health_check():
    """Health check endpoint"""
    return {
        "status": "ok",
        "model_loaded": aligner is not None,  # reports current state, doesn't trigger load
        "groq_configured": GROQ_API_KEY is not None
    }


@app.get("/ping")
async def ping():
    """RunPod load-balancing health check endpoint"""
    return {"status": "healthy"}


# ============== Translation Proxy Endpoints ==============

class GroqTranslateRequest(BaseModel):
    text: str
    source_lang: str = "Dutch"
    target_lang: str = "English"
    system_prompt: str
    user_template: str
    response_format: str = "json"  # "json" or "text"


class GroqTranslateResponse(BaseModel):
    word_for_word: str


@app.post("/translate/groq", response_model=GroqTranslateResponse)
async def translate_groq(request: GroqTranslateRequest):
    """Proxy endpoint for Groq LLM API"""
    if not groq_client:
        raise HTTPException(status_code=500, detail="Groq API key not configured")

    user_message = (request.user_template
        .replace("{SOURCE_LANGUAGE}", request.source_lang)
        .replace("{TARGET_LANGUAGE}", request.target_lang)
        .replace("{TEXT_TO_TRANSLATE}", request.text))

    try:
        completion = groq_client.chat.completions.create(
            model="openai/gpt-oss-120b",
            messages=[
                {"role": "system", "content": request.system_prompt},
                {"role": "user", "content": user_message}
            ],
            max_completion_tokens=8192,
            temperature=0.1,
            reasoning_effort="low",
            stream=False,
            stop=None
        )

        content = completion.choices[0].message.content
        if not content:
            raise HTTPException(status_code=500, detail="Empty Groq response")

        # Handle response based on format
        if request.response_format == "json":
            # Parse JSON response and extract word_for_word field
            import json
            try:
                parsed = json.loads(content.strip())
                word_for_word = parsed.get("word_for_word", "")
                if not word_for_word:
                    raise HTTPException(status_code=500, detail="JSON response missing 'word_for_word' field")
                return GroqTranslateResponse(word_for_word=word_for_word)
            except json.JSONDecodeError:
                raise HTTPException(status_code=500, detail="Failed to parse JSON response from Groq")
        else:
            # Return plain text response
            return GroqTranslateResponse(word_for_word=content.strip())

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Groq translation error: {str(e)}")



# ============== Paragraph Translation Endpoint ==============


# ============== LLM Translation Prompts ==============

# Original prompt: prioritizes natural, idiomatic English.
# Kept for reference / easy revert — assign to TRANSLATION_SYSTEM_PROMPT to use.
_NATURAL_TRANSLATION_PROMPT = """You are an expert translator for language learning. Given numbered sentences, provide a natural, fluent translation for each.

RULES:
- Preserve original punctuation style in translations
- Use only simple straight quotes (' and ") — never curly, smart, or typographic quotes
- Produce natural, idiomatic English
- Translate all content faithfully including profanity, slang, and mature language — do not censor or soften the original tone
- Output MUST have same number of entries as input sentences
- Use the EXACT format shown below, no JSON, no markdown

Output format (use this exact structure):
1. [translation]
2. [translation]"""

# Learner-friendly prompt: translations mirror source structure and prefer
# cognates, making it easier for learners to see how the two languages correspond.
# Idioms are still translated as proper equivalents (not word-by-word).
TRANSLATION_SYSTEM_PROMPT = """You are a translator helping language learners. The reader sees the original text alongside your translation, so make it easy for them to see how the two correspond. Given numbered sentences, provide a translation for each.

PRIORITIES (in order):
1. Accuracy — the meaning must be correct and complete
2. Structural closeness — mirror the source sentence structure where English allows it
3. Cognate preference — when two English words work equally well, pick the one closer to the source word (e.g. "restaurant" not "eatery", "reserve" not "book", "person" not "guy")
4. Natural English — the result should still read as correct, understandable English

RULES:
- Idioms and fixed expressions: translate to their English equivalent, NOT word-by-word
- Word order: follow the source order when English grammar permits, but never produce ungrammatical English
- Preserve original punctuation style in translations
- Use only simple straight quotes (' and ") — never curly, smart, or typographic quotes
- Translate all content faithfully including profanity, slang, and mature language — do not censor or soften the original tone
- Output MUST have same number of entries as input sentences
- Use the EXACT format shown below, no JSON, no markdown

Output format (use this exact structure):
1. [translation]
2. [translation]"""

TRANSLATION_USER_TEMPLATE = """Translate these {SOURCE_LANGUAGE} sentences to {TARGET_LANGUAGE}:

{SENTENCES}

Provide the translation for each sentence using the numbered format."""


def normalize_quotes(text: str) -> str:
    """Normalize all Unicode quote variants to ASCII ' and \"."""
    # Single quote variants → '
    # \u2018 left single, \u2019 right single, \u201A low-9, \u201B high-reversed-9
    # \u2032 prime, \u2035 reversed prime, ` backtick
    for ch in '\u2018\u2019\u201A\u201B\u2032\u2035`':
        text = text.replace(ch, "'")
    # Double quote variants → "
    # \u201C left double, \u201D right double, \u201E low-9 double, \u201F high-reversed-9 double
    # \u00AB left guillemet «, \u00BB right guillemet »
    # \u2033 double prime, \u2036 reversed double prime, \u301D/\u301E CJK quotes
    for ch in '\u201C\u201D\u201E\u201F\u00AB\u00BB\u2033\u2036\u301D\u301E':
        text = text.replace(ch, '"')
    return text


def tokenize(text: str) -> List[str]:
    """Unicode-aware word tokenization.
    Strips leading/trailing quotes that leak in after normalize_quotes(),
    but preserves short contractions ('s, 't, 'n) and internal apostrophes (don't).
    Drops tokens that are only quotes/punctuation (no word content).
    """
    raw = re.findall(r"[\w'-]+", text, re.UNICODE)
    result = []
    for token in raw:
        stripped = token.strip("'\"")
        if not stripped:
            # Pure quote token (e.g. standalone ' or ") — skip it
            continue
        # Keep stripped version only if meaningful (>= 2 chars),
        # otherwise keep original to preserve contractions like 's, 't
        result.append(stripped if len(stripped) >= 2 else token)
    return result


MAX_WORDS = 2600  # Maximum words to translate at once
MAX_COMPLETION_TOKENS = 8192  # Max tokens for Groq LLM responses
STRONG_ANCHOR_GAP = 0.08  # Min gap for mutual fwd-rev agreement to qualify as strong anchor
ALIGNMENT_CACHE_SIZE = 10000  # LRU cache entries for similarity matrices
QUOTE_CHARS = set('"\'\u201C\u201D\u2018\u2019\u00AB\u00BB')  # " ' \u201c \u201d \u2018 \u2019 \u00ab \u00bb


class ParagraphTranslateRequest(BaseModel):
    text: str
    source_lang: str = "nl"
    target_lang: str = "en"
    book_title: Optional[str] = None  # For logging
    page_number: Optional[int] = None  # For logging
    skip_alignment: bool = False  # Skip alignment step for fast translation


class GradedPair(BaseModel):
    """A single alignment pair with its confidence score."""
    src: int
    tgt: int
    score: float


class SentenceResult(BaseModel):
    original: str
    t4t: str  # T4T (thought-for-thought) translation
    src_tokens: List[str]
    t4t_tokens: List[str]
    t4t_alignments: Optional[Dict[str, Any]] = None  # fwd, primary, and graded (None if skip_alignment)


class TimingInfo(BaseModel):
    llm_ms: float = 0  # LLM API call time
    alignment_ms: float = 0  # SimAlign time
    sentence_split_ms: float = 0  # spaCy sentence splitting
    total_ms: float = 0  # Total processing time


class ParagraphTranslateResponse(BaseModel):
    sentences: List[SentenceResult]
    timing: Optional[TimingInfo] = None


# ============== LLM Translation ==============

def parse_translation_response(content: str, expected_count: int) -> List[str]:
    """
    Parse the numbered translation format from LLM response.

    Expected format:
    1. Translation one
    2. Translation two

    Returns list of translations indexed by sentence number.
    """
    translations: Dict[int, str] = {}

    # Simple line-by-line parsing: each translation must be on its own line.
    # No DOTALL/multi-line regex — prevents empty translations from capturing
    # across line boundaries (the root cause of "2." prefix leaks).
    for line in content.strip().split('\n'):
        line = line.strip()
        if not line:
            continue
        num_match = re.match(r'^(\d+)[.):]?\s+(.*)', line)
        if num_match:
            idx = int(num_match.group(1)) - 1
            translation = num_match.group(2).strip()
            if translation:
                translations[idx] = translation

    # Convert to list, filling gaps with empty translations
    result = []
    for i in range(expected_count):
        if i in translations:
            result.append(translations[i])
        else:
            print(f"[WARN] Missing translation for sentence {i+1}", flush=True)
            result.append("")

    # Warn if we got extra translations
    max_idx = max(translations.keys()) if translations else -1
    if max_idx >= expected_count:
        print(f"[WARN] LLM returned more translations than expected ({max_idx + 1} vs {expected_count})", flush=True)

    return result


def repair_punctuation(original: str, translation: str) -> str:
    """
    Ensure translation has matching terminal punctuation.
    Copies punctuation from original if missing.
    """
    if not translation:
        return translation

    # Terminal punctuation to check
    terminal_punct = '.!?;:'

    # Get terminal characters from original
    orig_end = ""
    for char in reversed(original):
        if char in terminal_punct or char in QUOTE_CHARS:
            orig_end = char + orig_end
        elif char.isspace():
            continue  # skip trailing whitespace
        else:
            break

    if not orig_end:
        return translation

    # Get terminal characters from translation
    trans_end = ""
    trans_stripped = translation.rstrip()
    for char in reversed(trans_stripped):
        if char in terminal_punct or char in QUOTE_CHARS:
            trans_end = char + trans_end
        else:
            break

    # If translation is missing terminal punct, add it
    if not trans_end and orig_end:
        translation = trans_stripped + orig_end

    return translation


def strip_leading_number(translation: str) -> str:
    """
    Strip leading number prefixes (e.g. '2. ') from translations.
    The LLM returns translations in numbered format and sometimes
    the number leaks through the parser into the translation text.
    """
    return re.sub(r'^\d+[.)]\s+', '', translation)


def validate_and_repair_translations(
    sentences: List[str],
    translations: List[str]
) -> List[str]:
    """
    Validate translation output and repair punctuation issues.
    Translations are already matched by index from parse_translation_response.
    """
    repaired = []
    for i, orig_sentence in enumerate(sentences):
        translation = translations[i] if i < len(translations) else ""
        fixed = strip_leading_number(translation)
        fixed = repair_punctuation(orig_sentence, fixed)
        repaired.append(normalize_quotes(fixed))

    return repaired


async def translate_llm_internal(
    sentences: List[str],
    source_lang: str,
    target_lang: str
) -> tuple[List[str], float]:
    """
    Translate sentences using Llama 3.3-70B.
    Returns tuple of (list of translations, llm_time_ms).

    Single API call produces natural T4T translations.
    Uses numbered text format (not JSON) to avoid quote escaping issues.
    """
    if not groq_client:
        raise HTTPException(status_code=500, detail="Groq API key not configured")

    # Map language codes to names
    lang_names = {
        "nl": "Dutch", "it": "Italian", "de": "German",
        "fr": "French", "es": "Spanish", "en": "English"
    }
    source_name = lang_names.get(source_lang, source_lang)
    target_name = lang_names.get(target_lang, target_lang)

    # Format sentences as numbered list
    sentences_text = "\n".join(f"{i+1}. {s}" for i, s in enumerate(sentences))

    user_message = (TRANSLATION_USER_TEMPLATE
        .replace("{SOURCE_LANGUAGE}", source_name)
        .replace("{TARGET_LANGUAGE}", target_name)
        .replace("{SENTENCES}", sentences_text))

    llm_start = time.perf_counter()
    completion = groq_client.chat.completions.create(
        model="llama-3.3-70b-versatile",
        messages=[
            {"role": "system", "content": TRANSLATION_SYSTEM_PROMPT},
            {"role": "user", "content": user_message}
        ],
        max_completion_tokens=MAX_COMPLETION_TOKENS,
        temperature=0.1,
        stream=False
    )
    llm_time_ms = (time.perf_counter() - llm_start) * 1000

    content = completion.choices[0].message.content
    if not content:
        raise HTTPException(status_code=500, detail="Empty response from Llama")

    content = content.strip()

    # Parse the numbered format response
    translations = parse_translation_response(content, len(sentences))

    return translations, llm_time_ms


async def translate_with_groq(
    sentences: List[str],
    source_lang: str,
    target_lang: str
) -> tuple[List[str], float]:
    """
    Translate sentences using Groq LLM.

    Returns (translations, llm_time_ms)
    Raises HTTPException on failure (no fallback).
    """
    translations, llm_time_ms = await translate_llm_internal(sentences, source_lang, target_lang)
    translations = validate_and_repair_translations(sentences, translations)
    return (translations, llm_time_ms)


# ============== Alignment Methods ==============
# fwd_boost_sel_dep: Best F1 (0.9708) - uses forward boost + selective dependency propagation
# optimal_bidirectional: Fallback F1 (0.9582) - no spaCy features needed

# Dependency relations that indicate function words (articles, prepositions, auxiliaries)
FUNCTION_DEPS = {"aux", "auxpass", "mark", "case", "det", "cc", "prep"}


def get_token_features(nlp, tokens: List[str]) -> List[Dict[str, Any]]:
    """
    Extract spaCy features for tokens: POS, dependency relation, head index.
    Used by fwd_boost_sel_dep for selective dependency propagation.
    """
    if nlp is None or not tokens:
        return [{"pos": "X", "dep": "unknown", "head_idx": -1, "is_function": False}
                for _ in tokens]

    text = " ".join(tokens)
    doc = nlp(text)
    features = []
    doc_idx = 0

    for i, token in enumerate(tokens):
        if doc_idx < len(doc):
            spacy_token = doc[doc_idx]
            head_idx = -1
            if spacy_token.head != spacy_token:
                # Find the head token's index in our token list
                head_text = spacy_token.head.text
                for j, t in enumerate(tokens):
                    if t == head_text or t.lower() == head_text.lower():
                        head_idx = j
                        break
            features.append({
                "pos": spacy_token.pos_,
                "dep": spacy_token.dep_,
                "head_idx": head_idx,
                "is_function": spacy_token.dep_ in FUNCTION_DEPS,
            })
            doc_idx += 1
        else:
            features.append({"pos": "X", "dep": "unknown", "head_idx": -1, "is_function": False})

    return features


def current_rev(sim_matrix: np.ndarray) -> set:
    """Each target picks its best source."""
    m, n = sim_matrix.shape
    return {(int(np.argmax(sim_matrix[:, j])), j) for j in range(n)}


def fwd_boost_sel_dep(
    sim_matrix: np.ndarray,
    tgt_features: List[Dict[str, Any]],
    # Tuned on 5-language benchmark (nl/de/it/es/fr) — see benchmarks/alignment_methods.md
    fwd_boost_val: float = 0.02,   # Small boost to forward-selected pairs
    dep_boost: float = 0.05,       # Boost for propagating head alignment to function words
    gap_threshold: float = 0.04    # Below this gap, alignment is considered uncertain
) -> List[Tuple[int, int]]:
    """
    Best alignment method: Forward boost + selective dependency propagation.
    F1=0.9708 across 5 languages (nl, de, it, es, fr).

    Algorithm:
    1. Forward boost: Boost similarity for pairs where source picks that target
    2. Find strong anchors: Mutual fwd-rev agreement with large gap (>=0.08)
    3. Selective dep propagation: For uncertain function words (gap < 0.04),
       propagate alignment from their syntactic head if it's a strong anchor

    Example fix: "to eat" -> "eten"
    - "eat" <-> "eten" is a strong anchor (mutual agreement, gap=0.17)
    - "to" is aux of "eat" with uncertain alignment (gap=0.036)
    - Boost eten's similarity to "to" -> correct alignment
    """
    m, n = sim_matrix.shape

    # Step 1: Forward boost - boost pairs where source picks that target
    fwd_best = [int(np.argmax(sim_matrix[i, :])) for i in range(m)]
    boosted = sim_matrix.copy()
    for i in range(m):
        boosted[i, fwd_best[i]] += fwd_boost_val

    # Step 2: Find strong anchors (mutual forward-reverse agreement)
    rev_aligns = current_rev(boosted)
    tgt_to_src = {j: i for i, j in rev_aligns}

    strong_anchors = {}  # tgt_idx -> src_idx
    for i in range(m):
        j = fwd_best[i]
        if tgt_to_src.get(j) == i:  # Mutual agreement
            col = boosted[:, j]
            sorted_vals = np.sort(col)[::-1]
            gap = sorted_vals[0] - sorted_vals[1] if len(sorted_vals) > 1 else 1.0
            if gap >= STRONG_ANCHOR_GAP:
                strong_anchors[j] = i

    # Step 3: Selective dependency propagation for uncertain function words
    if tgt_features:
        for j in range(min(n, len(tgt_features))):
            tgt_feat = tgt_features[j]
            head_idx = tgt_feat.get("head_idx", -1)

            # Only apply to function words
            if not tgt_feat.get("is_function", False):
                continue
            # Head must be a strong anchor
            if head_idx < 0 or head_idx not in strong_anchors:
                continue

            # Check if current alignment is uncertain (small gap)
            col = boosted[:, j]
            sorted_vals = np.sort(col)[::-1]
            current_gap = sorted_vals[0] - sorted_vals[1] if len(sorted_vals) > 1 else 1.0

            if current_gap < gap_threshold:
                # Propagate: boost similarity to head's aligned source
                anchor_src = strong_anchors[head_idx]
                boosted[anchor_src, j] += dep_boost

    # Final alignment using reverse argmax on boosted matrix
    alignment_set = current_rev(boosted)
    return sorted(alignment_set)


def optimal_bidirectional(sim_matrix: np.ndarray) -> List[Tuple[int, int]]:
    """
    Fallback alignment method (no spaCy features needed).
    F1=0.9582 across 5 languages (nl, de, it, es, fr).

    Strategy:
    - src > tgt (compression): Pure reverse alignment
    - src <= tgt (expansion): Reverse + forward fallback for orphans
    """
    m, n = sim_matrix.shape
    alignment_set = set()

    # Primary: Reverse alignment (each target picks best source)
    for j in range(n):
        i = int(np.argmax(sim_matrix[:, j]))
        alignment_set.add((i, j))

    # Fallback: Forward for orphaned sources (only when src <= tgt)
    if m <= n:
        covered_src = {i for i, j in alignment_set}
        for i in range(m):
            if i not in covered_src:
                j = int(np.argmax(sim_matrix[i, :]))
                alignment_set.add((i, j))

    return sorted(alignment_set)


# ============== Graded Alignments ==============
# Extract alignment pairs with confidence scores for graded highlighting

# Gap threshold: alignments with gap >= this are "confident", below are "uncertain"
CONFIDENCE_GAP_THRESHOLD = 0.05  # Based on SIMILARITY_CONFUSION.md analysis


def extract_graded_alignments(
    sim_matrix: np.ndarray,
    best_alignments: List[Tuple[int, int]],
) -> List[Dict[str, Any]]:
    """
    Extract alignment pairs with their confidence based on gap.

    For each primary alignment, compute the gap between best and second-best score.
    - Large gap (>= 0.05) = confident alignment (strong highlight)
    - Small gap (< 0.05) = uncertain alignment (weak highlight)

    This tells the learner: "this alignment might not be accurate"

    Returns list of {"src": int, "tgt": int, "score": float, "gap": float, "confident": bool}
    """
    graded = []
    m, n = sim_matrix.shape

    for (src, tgt) in best_alignments:
        score = float(sim_matrix[src, tgt])

        # Compute gap: difference between best and second-best source for this target
        col = sim_matrix[:, tgt]
        sorted_scores = np.sort(col)[::-1]  # Descending
        if len(sorted_scores) > 1:
            gap = float(sorted_scores[0] - sorted_scores[1])
        else:
            gap = 1.0  # Only one source word, fully confident

        confident = gap >= CONFIDENCE_GAP_THRESHOLD

        graded.append({
            "src": src,
            "tgt": tgt,
            "score": score,
            "gap": round(gap, 4),
            "confident": confident
        })

    return graded


# LRU cache for similarity matrices - avoids recomputing embeddings
@lru_cache(maxsize=ALIGNMENT_CACHE_SIZE)
def _cached_sim_matrix(src_tuple: tuple, trg_tuple: tuple) -> tuple:
    """
    Cached similarity matrix computation. Uses tuples for hashability.
    Returns tuple of (fwd_alignments, sim_matrix_as_tuple).
    """
    src_tokens = list(src_tuple)
    trg_tokens = list(trg_tuple)

    alignments, sim_matrix = get_aligner().get_word_aligns_with_scores(src_tokens, trg_tokens)
    fwd = tuple(tuple(pair) for pair in alignments.get("fwd", []))

    # Convert sim_matrix to nested tuple for caching
    sim_tuple = tuple(tuple(row) for row in sim_matrix)

    return (fwd, sim_tuple)


def align_words_internal(
    src_tokens: List[str],
    trg_tokens: List[str],
    source_lang: str = "en",
    target_lang: str = "en"
) -> Dict[str, Any]:
    """
    Internal word alignment using fwd_boost_sel_dep (F1=0.9708).

    Returns dict with:
    - fwd: Forward alignments (legacy, for compatibility)
    - primary: Best alignments from fwd_boost_sel_dep
    - graded: All alignment pairs above weak threshold with confidence scores
    """
    if not src_tokens or not trg_tokens:
        return {"fwd": [], "primary": [], "graded": []}

    # Convert to tuples for caching (lists aren't hashable)
    src_tuple = tuple(src_tokens)
    trg_tuple = tuple(trg_tokens)

    # Get cached similarity matrix
    fwd, sim_tuple = _cached_sim_matrix(src_tuple, trg_tuple)
    sim_matrix = np.array(sim_tuple)

    # Extract spaCy features for target tokens (needed for dependency propagation)
    try:
        nlp_tgt = get_nlp(target_lang)
        tgt_features = get_token_features(nlp_tgt, trg_tokens)
    except Exception:
        tgt_features = []

    # Compute alignments using best method (fwd_boost_sel_dep)
    if tgt_features:
        best_alignments = fwd_boost_sel_dep(sim_matrix, tgt_features)
    else:
        # Fallback to optimal_bidirectional if no spaCy features
        best_alignments = optimal_bidirectional(sim_matrix)

    # Extract graded alignments with gap-based confidence
    graded = extract_graded_alignments(sim_matrix, best_alignments)

    return {
        "fwd": [list(pair) for pair in fwd],
        "primary": [list(pair) for pair in best_alignments],
        "graded": graded
    }


def truncate_to_word_limit(text: str, max_words: int) -> str:
    """Truncate text to max_words, keeping complete sentences where possible."""
    words = text.split()
    if len(words) <= max_words:
        return text
    # Truncate at word boundary
    truncated = " ".join(words[:max_words])
    return truncated


@app.post("/translate-paragraph", response_model=ParagraphTranslateResponse)
async def translate_paragraph(request: ParagraphTranslateRequest):
    """
    Translate a paragraph with full alignment pipeline.

    Pipeline:
    1. Truncate to MAX_WORDS (2600) if needed
    2. Split text into sentences using spaCy
    3. Translate via Groq LLM
    4. Align each sentence pair using SimAlign

    Returns structured translation data for each sentence with timing info.
    """
    # Build context string for logging
    book_str = f'"{request.book_title}"' if request.book_title else "Unknown"
    page_str = f"p.{request.page_number + 1}" if request.page_number is not None else ""
    context_str = f"{book_str} {page_str}".strip()

    try:
        total_start = time.perf_counter()
        llm_time_ms = 0.0
        alignment_time_ms = 0.0

        # Step 0: Truncate to word limit (quote normalization deferred to after
        # sentence splitting — normalizing before spaCy converts curly quotes to
        # straight quotes, which spaCy then splits as separate "sentences")
        text = truncate_to_word_limit(request.text, MAX_WORDS)

        # Step 1: Split into sentences (paragraph by paragraph to avoid cross-paragraph context issues)
        split_start = time.perf_counter()
        nlp = get_nlp(request.source_lang)

        # Split on paragraph boundaries first, then sentence-split each paragraph individually
        paragraphs = [p.strip() for p in text.split('\n\n') if p.strip()]

        # Fix spaCy quote-splitting issue: closing quotes sometimes become separate "sentences"
        # IMPORTANT: Merge orphaned quotes PER PARAGRAPH to avoid cross-paragraph contamination.
        # Running the merger on a flat list across all paragraphs would incorrectly attach
        # opening quotes from paragraph N+1 to the last sentence of paragraph N.
        punct_chars = set(string.punctuation) | QUOTE_CHARS

        def is_only_punctuation(s: str) -> bool:
            """Check if text is only punctuation/quotes/whitespace.
            Uses unicodedata to handle Unicode punctuation (em dash, etc.)."""
            return all(
                c in punct_chars or c.isspace() or unicodedata.category(c).startswith('P')
                for c in s
            )

        sentences = []
        for para in paragraphs:
            doc = nlp(para)
            # Use span positions to preserve original whitespace when merging
            spans = [(sent.start_char, sent.end_char) for sent in doc.sents
                     if sent.text.strip()]

            # Merge orphaned punctuation spans within this paragraph only
            # Uses character offsets so merged text is always a slice of the
            # original paragraph, preserving all internal whitespace.
            merged_spans = []
            for start, end in spans:
                sent_text = para[start:end].strip()
                if is_only_punctuation(sent_text) and merged_spans:
                    # Trailing orphan: extend previous span to include it
                    merged_spans[-1] = (merged_spans[-1][0], end)
                else:
                    merged_spans.append((start, end))
            # Leading orphan: if first span is punctuation-only, merge into next
            while len(merged_spans) > 1:
                first_text = para[merged_spans[0][0]:merged_spans[0][1]].strip()
                if is_only_punctuation(first_text):
                    merged_spans[1] = (merged_spans[0][0], merged_spans[1][1])
                    merged_spans.pop(0)
                else:
                    break

            for start, end in merged_spans:
                sent_text = para[start:end].strip()
                if sent_text:
                    sentences.append(sent_text)

        # Normalize quotes AFTER splitting so spaCy sees original Unicode quotes
        sentences = [normalize_quotes(s) for s in sentences]
        split_time_ms = (time.perf_counter() - split_start) * 1000

        if not sentences:
            return ParagraphTranslateResponse(sentences=[], timing=TimingInfo())

        # Step 2: Translate using Groq LLM
        translations, llm_time_ms = await translate_with_groq(
            sentences, request.source_lang, request.target_lang
        )

        # Step 3: Process each sentence (with or without alignment)
        align_start = time.perf_counter()
        results = []

        if request.skip_alignment:
            # Fast path: return translations without alignment
            for i, orig in enumerate(sentences):
                translation = translations[i] if i < len(translations) else ""
                src_tokens = tokenize(orig)
                t4t_tokens = tokenize(translation)

                results.append(SentenceResult(
                    original=orig,
                    t4t=translation,
                    src_tokens=src_tokens,
                    t4t_tokens=t4t_tokens,
                    t4t_alignments=None  # No alignment
                ))
            alignment_time_ms = 0.0
        else:
            # Full path: include alignment
            for i, orig in enumerate(sentences):
                translation = translations[i] if i < len(translations) else ""

                src_tokens = tokenize(orig)
                t4t_tokens = tokenize(translation)

                # Get alignments (pass languages for spaCy feature extraction)
                t4t_align = align_words_internal(src_tokens, t4t_tokens, request.source_lang, request.target_lang)

                results.append(SentenceResult(
                    original=orig,
                    t4t=translation,
                    src_tokens=src_tokens,
                    t4t_tokens=t4t_tokens,
                    t4t_alignments=t4t_align
                ))
            alignment_time_ms = (time.perf_counter() - align_start) * 1000

        total_time_ms = (time.perf_counter() - total_start) * 1000

        timing = TimingInfo(
            llm_ms=round(llm_time_ms, 1),
            alignment_ms=round(alignment_time_ms, 1),
            sentence_split_ms=round(split_time_ms, 1),
            total_ms=round(total_time_ms, 1)
        )

        if request.skip_alignment:
            print(f"{context_str} | Translate OK | {llm_time_ms:.0f}ms", flush=True)
        else:
            print(f"{context_str} | Translate+Align OK | LLM {llm_time_ms:.0f}ms | Align {alignment_time_ms:.0f}ms", flush=True)

        return ParagraphTranslateResponse(sentences=results, timing=timing)

    except asyncio.CancelledError:
        print(f"{context_str} | Translate CANCELLED", flush=True)
        raise
    except HTTPException:
        raise
    except Exception as e:
        print(f"{context_str} | Translate ERROR: {str(e)}", flush=True)
        raise HTTPException(status_code=500, detail=f"Paragraph translation error: {str(e)}")


# ============== Alignment-Only Endpoint ==============

class SentenceForAlignment(BaseModel):
    """Single sentence to align (already translated)."""
    original: str
    translation: str
    src_tokens: List[str]
    tgt_tokens: List[str]


class AlignSentencesRequest(BaseModel):
    """Request to align multiple already-translated sentences."""
    sentences: List[SentenceForAlignment]
    source_lang: str = "nl"
    target_lang: str = "en"
    book_title: Optional[str] = None  # For logging
    page_number: Optional[int] = None  # For logging


class AlignedSentenceResult(BaseModel):
    """Result of aligning a single sentence."""
    original: str
    t4t_alignments: Dict[str, Any]


class AlignSentencesResponse(BaseModel):
    """Response with alignments for all sentences."""
    alignments: List[AlignedSentenceResult]
    timing: Optional[TimingInfo] = None


# ============== Content Start Detection ==============

class ContentParagraph(BaseModel):
    """A paragraph for content-start detection."""
    index: int
    text: str
    element_type: str = "paragraph"

class DetectContentStartRequest(BaseModel):
    """Request to detect where main content begins."""
    paragraphs: List[ContentParagraph]
    toc_labels: List[str] = []

class DetectContentStartResponse(BaseModel):
    """Response with content start position."""
    content_start_index: int
    label: str = ""


@app.post("/align-sentences", response_model=AlignSentencesResponse)
async def align_sentences(request: AlignSentencesRequest):
    """
    Align already-translated sentences.

    Use this endpoint when you have translations from /translate-paragraph
    with skip_alignment=True and now want to add alignments.

    - **sentences**: List of sentence objects with original, translation, and tokens
    - **source_lang**: Source language code (nl, it, en, etc.)
    - **target_lang**: Target language code

    Returns alignment data for each sentence.
    """
    # Build context string for logging
    book_str = f'"{request.book_title}"' if request.book_title else "Unknown"
    page_str = f"p.{request.page_number + 1}" if request.page_number is not None else ""
    context_str = f"{book_str} {page_str}".strip()

    try:
        total_start = time.perf_counter()

        results = []
        for sent in request.sentences:
            # Get alignments using the internal function
            alignments = align_words_internal(
                sent.src_tokens,
                sent.tgt_tokens,
                request.source_lang,
                request.target_lang
            )

            results.append(AlignedSentenceResult(
                original=sent.original,
                t4t_alignments=alignments
            ))

        total_time_ms = (time.perf_counter() - total_start) * 1000

        timing = TimingInfo(
            llm_ms=0,
            alignment_ms=round(total_time_ms, 1),
            sentence_split_ms=0,
            total_ms=round(total_time_ms, 1)
        )

        print(f"{context_str} | Align OK | {total_time_ms:.0f}ms", flush=True)

        return AlignSentencesResponse(alignments=results, timing=timing)

    except HTTPException:
        raise
    except Exception as e:
        print(f"{context_str} | Align ERROR: {str(e)}", flush=True)
        raise HTTPException(status_code=500, detail=f"Alignment error: {str(e)}")


# ============== Content Start Detection Endpoint ==============

CONTENT_START_SYSTEM_PROMPT = """You analyze the beginning of a book to find where the main content starts.

You are given:
1. Paragraphs from the book (headings only, or first ~80 paragraphs), each with an index, text, and element type
2. The book's table of contents labels (if available)

NOTE: Paragraph indices may have gaps — this is normal. Look at ALL paragraphs provided.

Your job: identify the paragraph index where the MAIN CONTENT begins.

SKIP front matter like:
- Title pages, half-title pages, copyright notices, ISBN numbers
- Dedications, epigraphs, tables of contents
- Editor prefaces, scholarly essays, critical introductions
- Project Gutenberg boilerplate/license text
- "Other books by this author" pages

The main content is typically:
- The first chapter (e.g. "Chapter 1", "Capitolo I", "Hoofdstuk 1", "Chapitre I")
- Or the author's own introduction/preface to the narrative (e.g. "Introduzione", "Voorwoord")

When a table of contents is provided, use it to distinguish the actual book's chapters from front matter sections. The first TOC entry that is clearly a chapter or the author's introduction marks the start.

Use the ACTUAL text from the paragraphs as the label — do NOT invent text.

Respond with ONLY a JSON object:
{"index": <paragraph_index>, "label": "<exact text from that paragraph>"}"""

CONTENT_START_USER_TEMPLATE = """Here are the first paragraphs of a book:

{PARAGRAPHS}

Table of contents: {TOC}

Which paragraph index marks the start of the main content?"""


@app.post("/detect-content-start", response_model=DetectContentStartResponse)
async def detect_content_start(request: DetectContentStartRequest):
    """
    Detect where main content begins in a book.
    Uses LLM to analyze first ~30 paragraphs and TOC structure.
    """
    if not groq_client:
        raise HTTPException(status_code=500, detail="Groq API key not configured")

    if not request.paragraphs:
        return DetectContentStartResponse(content_start_index=0, label="")

    # Cap paragraphs to avoid oversized prompts
    paragraphs = request.paragraphs[:50]

    raw_content = None
    try:
        # Format paragraphs for the prompt
        para_lines = []
        for p in paragraphs:
            para_lines.append(f"[{p.index}] ({p.element_type}) {p.text}")
        paragraphs_text = "\n".join(para_lines)

        toc_text = ", ".join(request.toc_labels) if request.toc_labels else "(no table of contents)"

        user_message = (CONTENT_START_USER_TEMPLATE
            .replace("{PARAGRAPHS}", paragraphs_text)
            .replace("{TOC}", toc_text))

        import json

        llm_start = time.perf_counter()
        completion = groq_client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=[
                {"role": "system", "content": CONTENT_START_SYSTEM_PROMPT},
                {"role": "user", "content": user_message}
            ],
            max_completion_tokens=100,
            temperature=0.0,
            stream=False
        )
        llm_time_ms = (time.perf_counter() - llm_start) * 1000

        raw_content = completion.choices[0].message.content
        if not raw_content:
            return DetectContentStartResponse(content_start_index=0, label="")

        # Parse JSON response
        content = raw_content.strip()
        # Handle markdown code blocks
        if content.startswith("```"):
            content = content.split("\n", 1)[1] if "\n" in content else content[3:]
            content = content.rsplit("```", 1)[0]
            content = content.strip()

        parsed = json.loads(content)
        index = int(parsed.get("index", 0))
        label = str(parsed.get("label", ""))

        # Validate index is within range
        max_index = max(p.index for p in paragraphs) if paragraphs else 0
        if index < 0 or index > max_index:
            index = 0
            label = ""

        print(f"Content start detected: index={index}, label='{label}' ({llm_time_ms:.0f}ms)", flush=True)
        return DetectContentStartResponse(content_start_index=index, label=label)

    except json.JSONDecodeError:
        print(f"Failed to parse content-start response: {raw_content}", flush=True)
        return DetectContentStartResponse(content_start_index=0, label="")
    except Exception as e:
        print(f"Content start detection error: {str(e)}", flush=True)
        # Non-fatal: return default (start from beginning)
        return DetectContentStartResponse(content_start_index=0, label="")


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run(app, host="0.0.0.0", port=port)
