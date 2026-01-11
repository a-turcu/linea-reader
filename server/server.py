"""
Interlinear Reader API Server
Backend for the Chrome extension and webapp
- Word alignment using simalign
- Translation proxy for Azure Translator and Groq LLM
- Sentence splitting using spaCy
- Paragraph translation with alignment
"""

import sys
import os
import re
import json
import uuid
import asyncio
from contextlib import asynccontextmanager
from functools import lru_cache

# Add parent directory to path to import local simalign
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'simalign'))

from dotenv import load_dotenv
import httpx
from groq import Groq
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Tuple, Optional, Dict, Any
import numpy as np
import spacy

# Load environment variables
load_dotenv()

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
AZURE_API_KEY = os.getenv("AZURE_API_KEY")
AZURE_REGION = os.getenv("AZURE_REGION", "westeurope")
AZURE_ENDPOINT = "https://api.cognitive.microsofttranslator.com/translate"

# Initialize Groq client
groq_client = Groq(api_key=GROQ_API_KEY) if GROQ_API_KEY else None

# Global HTTP client for Azure API calls (avoids connection overhead per request)
http_client: httpx.AsyncClient | None = None

# Import simalign after path setup
from simalign import SentenceAligner

# Initialize aligner on startup (uses new defaults: fr method, 0.85 threshold)
aligner = None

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

def get_device():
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


@asynccontextmanager
async def lifespan(app: FastAPI):
    global aligner, http_client

    # Detect best device for SimAlign
    device = get_device()

    print(f"Loading SimAlign model on {device}...", flush=True)
    # Uses new defaults from simalign: model=LaBSE, matching_methods=fr, fwd_threshold=0.85
    aligner = SentenceAligner(
        model="sentence-transformers/LaBSE",
        token_type="bpe",
        device=device  # Auto-detect: uses CUDA if available, else CPU
    )
    print("SimAlign model loaded successfully!", flush=True)

    # Pre-load common spaCy models
    print("Pre-loading spaCy models...", flush=True)
    for lang in ["nl", "en"]:
        try:
            get_nlp(lang)
        except Exception as e:
            print(f"Warning: Could not load {lang} model: {e}", flush=True)
    print("spaCy models loaded!", flush=True)

    # Initialize global HTTP client for Azure API (connection pooling)
    http_client = httpx.AsyncClient(timeout=60.0)
    print("HTTP client initialized!", flush=True)

    yield

    # Cleanup
    if http_client:
        await http_client.aclose()
        http_client = None
    aligner = None
    nlp_models.clear()

app = FastAPI(
    title="Interlinear Reader API",
    description="Backend API for word alignment, translation, and language learning",
    version="1.0.0",
    lifespan=lifespan
)

# Enable CORS for browser extension
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allow all origins for development
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AlignmentRequest(BaseModel):
    src_words: List[str]
    trg_words: List[str]


class AlignmentResponse(BaseModel):
    fwd: List[Tuple[int, int]]
    rev: List[Tuple[int, int]]
    sim_matrix: Optional[List[List[float]]] = None


@app.post("/align", response_model=AlignmentResponse)
async def align_words(request: AlignmentRequest):
    """
    Align source words to target words using simalign "fr" method.

    - **src_words**: List of source language words
    - **trg_words**: List of target language words

    Returns:
    - **fwd**: Forward alignments (threshold-filtered) as list of (src_idx, trg_idx)
    - **rev**: Reverse alignments (primary) as list of (src_idx, trg_idx)
    - **sim_matrix**: Similarity matrix for debugging (optional)
    """
    if aligner is None:
        raise HTTPException(status_code=503, detail="Model not loaded yet")

    if not request.src_words or not request.trg_words:
        raise HTTPException(status_code=400, detail="Both src_words and trg_words are required")

    try:
        # Get alignments with similarity scores
        alignments, sim_matrix = aligner.get_word_aligns_with_scores(
            request.src_words,
            request.trg_words
        )

        # Convert numpy array to list for JSON serialization
        sim_list = sim_matrix.tolist() if isinstance(sim_matrix, np.ndarray) else sim_matrix

        return AlignmentResponse(
            fwd=alignments.get("fwd", []),
            rev=alignments.get("rev", []),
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
        "azure_configured": AZURE_API_KEY is not None,
        "groq_configured": GROQ_API_KEY is not None
    }


# ============== Translation Proxy Endpoints ==============

class AzureTranslateRequest(BaseModel):
    text: str
    source_lang: str = "nl"
    target_lang: str = "en"


class AzureTranslateResponse(BaseModel):
    translated: str


@app.post("/translate/azure", response_model=AzureTranslateResponse)
async def translate_azure(request: AzureTranslateRequest):
    """Proxy endpoint for Azure Translator API"""
    if not AZURE_API_KEY:
        raise HTTPException(status_code=500, detail="Azure API key not configured")
    if not http_client:
        raise HTTPException(status_code=503, detail="HTTP client not initialized")

    url = f"{AZURE_ENDPOINT}?api-version=3.0&from={request.source_lang}&to={request.target_lang}"

    try:
        response = await http_client.post(
            url,
            headers={
                "Ocp-Apim-Subscription-Key": AZURE_API_KEY,
                "Ocp-Apim-Subscription-Region": AZURE_REGION,
                "Content-Type": "application/json",
                "X-ClientTraceId": str(uuid.uuid4())
            },
            json=[{"text": request.text}],
            timeout=30.0
        )
        response.raise_for_status()
        data = response.json()

        if not data or not data[0].get("translations"):
            raise HTTPException(status_code=500, detail="Invalid Azure response")

        return AzureTranslateResponse(
            translated=data[0]["translations"][0]["text"]
        )
    except httpx.HTTPStatusError as e:
        raise HTTPException(status_code=e.response.status_code, detail=f"Azure API error: {e}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Azure translation error: {str(e)}")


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


# ============== Sentence Splitting Endpoint ==============

class SplitSentencesRequest(BaseModel):
    text: str
    language: str = "nl"


class SplitSentencesResponse(BaseModel):
    sentences: List[str]


@app.post("/split-sentences", response_model=SplitSentencesResponse)
async def split_sentences(request: SplitSentencesRequest):
    """
    Split text into sentences using spaCy DependencyParser.

    - **text**: Text to split into sentences
    - **language**: Language code (nl, it, en, de, fr, es)

    Returns list of sentences.
    """
    try:
        nlp = get_nlp(request.language)
        # Split on paragraph boundaries first to avoid cross-paragraph context issues
        paragraphs = [p.strip() for p in request.text.split('\n\n') if p.strip()]
        sentences = []
        for para in paragraphs:
            doc = nlp(para)
            para_sentences = [sent.text.strip() for sent in doc.sents if sent.text.strip()]
            sentences.extend(para_sentences)
        return SplitSentencesResponse(sentences=sentences)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Sentence splitting error: {str(e)}")


# ============== Paragraph Translation Endpoint ==============

# Word-for-word translation prompt (from extension)
WORD_TRANSLATION_SYSTEM_PROMPT = """You are a language learning assistant. Your task is to provide a strict word-for-word translation that maintains the EXACT same word count and order as the original text.

RULES:
1. Each word in the source must map to exactly one word (or hyphenated phrase) in English
2. Keep the SAME word order as the original
3. The output must have the SAME number of words as the input
4. For articles/prepositions with no direct equivalent, use the closest English word
5. Keep punctuation attached to the corresponding word
6. PRESERVE ALL PIPE SEPARATORS ( | ) exactly as they appear in the input

Output ONLY the word-for-word translation, nothing else."""

WORD_TRANSLATION_USER_TEMPLATE = """Translate this {SOURCE_LANGUAGE} text word-for-word to {TARGET_LANGUAGE}, maintaining exact word count and order:

{TEXT_TO_TRANSLATE}"""


def tokenize(text: str) -> List[str]:
    """Unicode-aware word tokenization"""
    return re.findall(r"[\w'-]+", text, re.UNICODE)


MAX_WORDS = 2600  # Maximum words to translate at once


class ParagraphTranslateRequest(BaseModel):
    text: str
    source_lang: str = "nl"
    target_lang: str = "en"


class SentenceResult(BaseModel):
    original: str
    azure: str
    groq: str
    src_tokens: List[str]
    azure_tokens: List[str]
    groq_tokens: List[str]
    azure_alignments: Dict[str, List[Tuple[int, int]]]
    groq_alignments: Dict[str, List[Tuple[int, int]]]


class ParagraphTranslateResponse(BaseModel):
    sentences: List[SentenceResult]


async def translate_azure_internal(text: str, source_lang: str, target_lang: str) -> str:
    """Internal Azure translation helper"""
    if not AZURE_API_KEY:
        raise HTTPException(status_code=500, detail="Azure API key not configured")
    if not http_client:
        raise HTTPException(status_code=503, detail="HTTP client not initialized")

    url = f"{AZURE_ENDPOINT}?api-version=3.0&from={source_lang}&to={target_lang}"

    response = await http_client.post(
        url,
        headers={
            "Ocp-Apim-Subscription-Key": AZURE_API_KEY,
            "Ocp-Apim-Subscription-Region": AZURE_REGION,
            "Content-Type": "application/json",
            "X-ClientTraceId": str(uuid.uuid4())
        },
        json=[{"text": text}],
        timeout=60.0
    )
    response.raise_for_status()
    data = response.json()
    return data[0]["translations"][0]["text"]


async def translate_groq_internal(text: str, source_lang: str, target_lang: str) -> str:
    """Internal Groq translation helper for word-for-word translation"""
    if not groq_client:
        raise HTTPException(status_code=500, detail="Groq API key not configured")

    # Map language codes to names
    lang_names = {
        "nl": "Dutch", "it": "Italian", "de": "German",
        "fr": "French", "es": "Spanish", "en": "English"
    }
    source_name = lang_names.get(source_lang, source_lang)
    target_name = lang_names.get(target_lang, target_lang)

    user_message = WORD_TRANSLATION_USER_TEMPLATE \
        .replace("{SOURCE_LANGUAGE}", source_name) \
        .replace("{TARGET_LANGUAGE}", target_name) \
        .replace("{TEXT_TO_TRANSLATE}", text)

    # GPT-OSS-120B (commented out - has refusal issues)
    # completion = groq_client.chat.completions.create(
    #     model="openai/gpt-oss-120b",
    #     messages=[
    #         {"role": "system", "content": WORD_TRANSLATION_SYSTEM_PROMPT},
    #         {"role": "user", "content": user_message}
    #     ],
    #     max_completion_tokens=8192,
    #     temperature=0.1,
    #     reasoning_effort="low",
    #     stream=False,
    #     stop=None
    # )

    # Qwen3-32B
    completion = groq_client.chat.completions.create(
        model="qwen/qwen3-32b",
        messages=[
            {"role": "system", "content": WORD_TRANSLATION_SYSTEM_PROMPT},
            {"role": "user", "content": user_message}
        ],
        max_completion_tokens=4096,
        temperature=0.1,
        reasoning_effort="none",
        stream=False,
        stop=None
    )

    content = completion.choices[0].message.content
    if not content:
        return ""

    content = content.strip()

    # Detect model refusals - return empty so Azure translation can be used as fallback
    refusal_indicators = ["sorry", "can't", "cannot", "unable to", "i'm not able", "i am not able"]
    content_lower = content.lower()
    if any(indicator in content_lower for indicator in refusal_indicators) and len(content) < 200:
        print(f"[WARN] Model refused translation: {content[:100]}...", flush=True)
        return ""

    return content


# LRU cache for alignment results - avoids recomputing alignments for repeated sentences
# maxsize=10000 keeps recent alignments in memory (~few MB)
@lru_cache(maxsize=10000)
def _cached_align(src_tuple: tuple, trg_tuple: tuple) -> tuple:
    """
    Cached alignment computation. Uses tuples for hashability.
    Returns tuple of (fwd, rev) alignment lists.
    """
    if not aligner:
        return ([], [])

    src_tokens = list(src_tuple)
    trg_tokens = list(trg_tuple)

    alignments, _ = aligner.get_word_aligns_with_scores(src_tokens, trg_tokens)
    fwd = tuple(tuple(pair) for pair in alignments.get("fwd", []))
    rev = tuple(tuple(pair) for pair in alignments.get("rev", []))
    return (fwd, rev)


def align_words_internal(src_tokens: List[str], trg_tokens: List[str]) -> Dict[str, List[Tuple[int, int]]]:
    """Internal word alignment helper with LRU caching"""
    if not aligner:
        raise HTTPException(status_code=503, detail="Model not loaded yet")

    if not src_tokens or not trg_tokens:
        return {"fwd": [], "rev": []}

    # Convert to tuples for caching (lists aren't hashable)
    src_tuple = tuple(src_tokens)
    trg_tuple = tuple(trg_tokens)

    fwd, rev = _cached_align(src_tuple, trg_tuple)

    return {
        "fwd": [list(pair) for pair in fwd],
        "rev": [list(pair) for pair in rev]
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
    3. Join sentences with " | " separator (pipe hack)
    4. Translate via Azure (thought-for-thought) and Groq (word-for-word) in parallel
    5. Split translations on " | " to recover sentences
    6. Align each sentence pair using SimAlign

    Returns structured translation data for each sentence.
    """
    try:
        # Step 0: Truncate to word limit
        text = truncate_to_word_limit(request.text, MAX_WORDS)

        # Step 1: Split into sentences (paragraph by paragraph to avoid cross-paragraph context issues)
        nlp = get_nlp(request.source_lang)

        # Split on paragraph boundaries first, then sentence-split each paragraph individually
        paragraphs = [p.strip() for p in text.split('\n\n') if p.strip()]
        sentences = []
        for para in paragraphs:
            doc = nlp(para)
            para_sentences = [sent.text.strip() for sent in doc.sents if sent.text.strip()]
            sentences.extend(para_sentences)

        if not sentences:
            return ParagraphTranslateResponse(sentences=[])

        # Step 2: Join with pipe separator
        joined = " | ".join(sentences)

        # Step 3: Translate both in parallel
        azure_result, groq_result = await asyncio.gather(
            translate_azure_internal(joined, request.source_lang, request.target_lang),
            translate_groq_internal(joined, request.source_lang, request.target_lang)
        )

        # Step 4: Split on pipes
        azure_sentences = [s.strip() for s in azure_result.split(" | ")]
        groq_sentences = [s.strip() for s in groq_result.split(" | ")]

        # Step 5: Process each sentence with alignment
        results = []
        for i, orig in enumerate(sentences):
            azure_trans = azure_sentences[i] if i < len(azure_sentences) else ""
            groq_trans = groq_sentences[i] if i < len(groq_sentences) else ""

            src_tokens = tokenize(orig)
            azure_tokens = tokenize(azure_trans)
            groq_tokens = tokenize(groq_trans)

            # Get alignments
            azure_align = align_words_internal(src_tokens, azure_tokens)
            groq_align = align_words_internal(src_tokens, groq_tokens)

            results.append(SentenceResult(
                original=orig,
                azure=azure_trans,
                groq=groq_trans,
                src_tokens=src_tokens,
                azure_tokens=azure_tokens,
                groq_tokens=groq_tokens,
                azure_alignments=azure_align,
                groq_alignments=groq_align
            ))

        return ParagraphTranslateResponse(sentences=results)

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Paragraph translation error: {str(e)}")


@app.post("/translate-paragraph-fast", response_model=ParagraphTranslateResponse)
async def translate_paragraph_fast(request: ParagraphTranslateRequest):
    """
    Fast Azure-only translation for progressive loading.
    Returns T4T (thought-for-thought) translation quickly (~200-500ms).
    Groq fields will be empty - client should follow up with full translation.

    Use this endpoint first to show something to the user quickly,
    then call /translate-paragraph for the complete W4W translation.
    """
    try:
        # Step 0: Truncate to word limit
        text = truncate_to_word_limit(request.text, MAX_WORDS)

        # Step 1: Split into sentences
        nlp = get_nlp(request.source_lang)
        paragraphs = [p.strip() for p in text.split('\n\n') if p.strip()]
        sentences = []
        for para in paragraphs:
            doc = nlp(para)
            para_sentences = [sent.text.strip() for sent in doc.sents if sent.text.strip()]
            sentences.extend(para_sentences)

        if not sentences:
            return ParagraphTranslateResponse(sentences=[])

        # Step 2: Join with pipe separator
        joined = " | ".join(sentences)

        # Step 3: Translate ONLY with Azure (fast path - no Groq)
        azure_result = await translate_azure_internal(joined, request.source_lang, request.target_lang)

        # Step 4: Split on pipes
        azure_sentences = [s.strip() for s in azure_result.split(" | ")]

        # Step 5: Process each sentence with Azure alignment only
        results = []
        for i, orig in enumerate(sentences):
            azure_trans = azure_sentences[i] if i < len(azure_sentences) else ""

            src_tokens = tokenize(orig)
            azure_tokens = tokenize(azure_trans)

            # Get Azure alignment only (skip Groq for speed)
            azure_align = align_words_internal(src_tokens, azure_tokens)

            results.append(SentenceResult(
                original=orig,
                azure=azure_trans,
                groq="",  # Empty - will be filled by full translation
                src_tokens=src_tokens,
                azure_tokens=azure_tokens,
                groq_tokens=[],  # Empty
                azure_alignments=azure_align,
                groq_alignments={"fwd": [], "rev": []}  # Empty
            ))

        return ParagraphTranslateResponse(sentences=results)

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Fast translation error: {str(e)}")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
