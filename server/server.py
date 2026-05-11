"""
Interlinear Reader API Server
Backend for the Chrome extension and webapp
- Word alignment using SimAlign (LaBSE)
- Sentence splitting using spaCy
"""

import sys
import os
from contextlib import asynccontextmanager
from functools import lru_cache

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'simalign'))

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Tuple, Optional, Dict, Any
import numpy as np
import spacy
import time
import threading

load_dotenv()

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
    - **primary**: Best alignments from intersection method (highest precision) as list of (src_idx, trg_idx)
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

        # Compute alignments using intersection (highest precision for learners)
        best_alignments = intersection_alignment(sim_matrix)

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
        "model_loaded": aligner is not None,
    }


@app.get("/ping")
async def ping():
    """RunPod load-balancing health check endpoint"""
    return {"status": "healthy"}


# ============== Alignment Methods ==============


def intersection_alignment(sim_matrix: np.ndarray) -> List[Tuple[int, int]]:
    """
    Intersection of forward and reverse alignments (highest precision).
    Only keeps pairs where both directions agree: source picks target AND target picks source.

    Fewer alignments but more correct — best for learner harm score.
    Evaluated on 65 sentences across 5 languages with structural_v2 translations:
    harm=1.670 (3.3x), accuracy=86.0%, avg 15 pairs/sentence.
    """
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


def optimal_bidirectional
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
# Gap threshold: alignments with gap >= this are "confident", below are "uncertain"
CONFIDENCE_GAP_THRESHOLD = 0.05  # Based on SIMILARITY_CONFUSION.md analysis
ALIGNMENT_CACHE_SIZE = 10000  # LRU cache entries for similarity matrices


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
    Internal word alignment using intersection (forward ∩ reverse).

    Returns dict with:
    - fwd: Forward alignments (legacy, for compatibility)
    - primary: Best alignments from intersection (highest precision)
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

    # Compute alignments using intersection (highest precision for learners)
    best_alignments = intersection_alignment(sim_matrix)

    # Extract graded alignments with gap-based confidence
    graded = extract_graded_alignments(sim_matrix, best_alignments)

    return {
        "fwd": [list(pair) for pair in fwd],
        "primary": [list(pair) for pair in best_alignments],
        "graded": graded
    }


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
    alignments: Dict[str, Any]


class AlignSentencesResponse(BaseModel):
    """Response with alignments for all sentences."""
    alignments: List[AlignedSentenceResult]
    timing: Optional[Dict[str, float]] = None


@app.post("/align-sentences", response_model=AlignSentencesResponse)
async def align_sentences(request: AlignSentencesRequest):
    """
    Align already-translated sentences.

    - **sentences**: List of sentence objects with original, translation, and tokens
    - **source_lang**: Source language code (nl, it, en, etc.)
    - **target_lang**: Target language code

    Returns alignment data for each sentence.
    """
    book_str = f'"{request.book_title}"' if request.book_title else "Unknown"
    page_str = f"p.{request.page_number + 1}" if request.page_number is not None else ""
    context_str = f"{book_str} {page_str}".strip()

    try:
        total_start = time.perf_counter()

        results = []
        for sent in request.sentences:
            alignments = align_words_internal(
                sent.src_tokens,
                sent.tgt_tokens,
                request.source_lang,
                request.target_lang
            )

            results.append(AlignedSentenceResult(
                original=sent.original,
                alignments=alignments
            ))

        total_time_ms = time.perf_counter() - total_start

        print(f"{context_str} | Align OK | {total_time_ms * 1000:.0f}ms", flush=True)

        return AlignSentencesResponse(alignments=results, timing={"alignment_ms": round(total_time_ms * 1000, 1)})

    except HTTPException:
        raise
    except Exception as e:
        print(f"{context_str} | Align ERROR: {str(e)}", flush=True)
        raise HTTPException(status_code=500, detail=f"Alignment error: {str(e)}")


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run(app, host="0.0.0.0", port=port)
