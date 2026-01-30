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
import time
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

# Feature flag for triplet translation (single LLM call for both T4T and W4W)
USE_TRIPLET_TRANSLATION = os.getenv("USE_TRIPLET_TRANSLATION", "true").lower() == "true"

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
    # Uses LaBSE with layer 6 embeddings (30% more discriminative than default layer 8)
    # Alignment method: fwd_boost_sel_dep (F1=0.9708, best across 5 languages)
    aligner = SentenceAligner(
        model="sentence-transformers/LaBSE",
        token_type="bpe",
        device=device,  # Auto-detect: uses CUDA if available, else CPU
        layer=6  # Layer 6 has better word-level alignment properties
    )
    print("SimAlign model loaded successfully!", flush=True)
    print("Using fwd_boost_sel_dep alignment method (F1=0.9708)", flush=True)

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
    if aligner is None:
        raise HTTPException(status_code=503, detail="Model not loaded yet")

    if not request.src_words or not request.trg_words:
        raise HTTPException(status_code=400, detail="Both src_words and trg_words are required")

    try:
        # Get similarity matrix and forward alignments
        alignments, sim_matrix = aligner.get_word_aligns_with_scores(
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
        "model_loaded": aligner is not None,
        "azure_configured": AZURE_API_KEY is not None,
        "groq_configured": GROQ_API_KEY is not None,
        "triplet_translation_enabled": USE_TRIPLET_TRANSLATION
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


# ============== LLM Triplet Translation Prompts ==============
# Single LLM call produces both T4T (thought-for-thought) and W4W (word-for-word)

TRIPLET_SYSTEM_PROMPT = """You are an expert translator for language learning. Given numbered sentences, provide both translation types for each.

Translation types:
- T (thought-for-thought): Natural, fluent, idiomatic translation
- W (word-for-word): Literal translation preserving EXACT source word order

RULES:
- Preserve original punctuation in both translations
- For W: Keep EXACT word order from source, translate each word literally even if unnatural
- For T: Produce natural, idiomatic English
- Output MUST have same number of entries as input sentences
- Use the EXACT format shown below, no JSON, no markdown

Output format (use this exact structure):
1.
T: [natural translation]
W: [word-for-word translation]

2.
T: [natural translation]
W: [word-for-word translation]"""

TRIPLET_USER_TEMPLATE = """Translate these {SOURCE_LANGUAGE} sentences to {TARGET_LANGUAGE}:

{SENTENCES}

Provide T and W for each sentence using the numbered format."""


def tokenize(text: str) -> List[str]:
    """Unicode-aware word tokenization"""
    return re.findall(r"[\w'-]+", text, re.UNICODE)


MAX_WORDS = 2600  # Maximum words to translate at once


class ParagraphTranslateRequest(BaseModel):
    text: str
    source_lang: str = "nl"
    target_lang: str = "en"


class GradedPair(BaseModel):
    """A single alignment pair with its confidence score."""
    src: int
    tgt: int
    score: float


class SentenceResult(BaseModel):
    original: str
    azure: str
    groq: str
    src_tokens: List[str]
    azure_tokens: List[str]
    groq_tokens: List[str]
    azure_alignments: Dict[str, Any]  # fwd, primary, and graded
    groq_alignments: Dict[str, Any]   # fwd, primary, and graded


class TimingInfo(BaseModel):
    llm_ms: float = 0  # LLM API call time
    alignment_ms: float = 0  # SimAlign time
    sentence_split_ms: float = 0  # spaCy sentence splitting
    total_ms: float = 0  # Total processing time


class ParagraphTranslateResponse(BaseModel):
    sentences: List[SentenceResult]
    timing: Optional[TimingInfo] = None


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


# ============== LLM Triplet Translation ==============

def parse_triplet_response(content: str, expected_count: int) -> List[Dict[str, str]]:
    """
    Parse the numbered triplet format from LLM response.

    Expected format:
    1.
    T: Translation one
    W: Word for word one

    2.
    T: Translation two
    W: Word for word two

    Returns list of {"t4t": ..., "w4w": ...} dicts indexed by sentence number.
    """
    triplets: Dict[int, Dict[str, str]] = {}

    # Pattern to match numbered blocks
    # Matches: "1." or "1:" or "1)" at start of line, followed by T: and W: lines
    # Using ' *' (space only) instead of '\s*' to avoid consuming newlines
    # Using [^\n]* to ensure we stay on a single line
    block_pattern = re.compile(
        r'^(\d+)[.):] *\n'  # Number followed by delimiter and newline
        r'T: *([^\n]*)\n'   # T: line (thought-for-thought)
        r'W: *([^\n]*)',    # W: line (word-for-word)
        re.MULTILINE
    )

    # Try primary pattern
    matches = block_pattern.findall(content)

    if matches:
        for match in matches:
            idx = int(match[0]) - 1  # Convert to 0-based index
            t4t = match[1].strip()
            w4w = match[2].strip()
            triplets[idx] = {"t4t": t4t, "w4w": w4w}
    else:
        # Fallback: try more flexible parsing
        # Split by number patterns and parse each block
        blocks = re.split(r'\n(?=\d+[.):]\s)', content)

        for block in blocks:
            block = block.strip()
            if not block:
                continue

            # Extract number
            num_match = re.match(r'^(\d+)[.):]\s*', block)
            if not num_match:
                continue

            idx = int(num_match.group(1)) - 1

            # Extract T (thought-for-thought)
            t_match = re.search(r'^T: *([^\n]*)', block, re.MULTILINE)
            t4t = t_match.group(1).strip() if t_match else ""

            # Extract W (word-for-word)
            w_match = re.search(r'^W: *([^\n]*)', block, re.MULTILINE)
            w4w = w_match.group(1).strip() if w_match else ""

            if t4t or w4w:
                triplets[idx] = {"t4t": t4t, "w4w": w4w}

    # Convert to list, filling gaps with empty translations
    result = []
    for i in range(expected_count):
        if i in triplets:
            result.append(triplets[i])
        else:
            print(f"[WARN] Missing triplet for sentence {i+1}", flush=True)
            result.append({"t4t": "", "w4w": ""})

    # Warn if we got extra triplets
    max_idx = max(triplets.keys()) if triplets else -1
    if max_idx >= expected_count:
        print(f"[WARN] LLM returned more triplets than expected ({max_idx + 1} vs {expected_count})", flush=True)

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
    quote_chars = '"\'\u201C\u201D\u2018\u2019\u00AB\u00BB'  # includes « »

    # Get terminal characters from original
    orig_end = ""
    for char in reversed(original):
        if char in terminal_punct or char in quote_chars:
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
        if char in terminal_punct or char in quote_chars:
            trans_end = char + trans_end
        else:
            break

    # If translation is missing terminal punct, add it
    if not trans_end and orig_end:
        translation = trans_stripped + orig_end

    return translation


def validate_and_repair_triplets(
    sentences: List[str],
    triplets: List[Dict[str, str]]
) -> List[Dict[str, str]]:
    """
    Validate triplet output and repair punctuation issues.
    Triplets are already matched by index from parse_triplet_response.
    """
    repaired = []
    for i, orig_sentence in enumerate(sentences):
        if i < len(triplets):
            t4t = triplets[i].get("t4t", "")
            w4w = triplets[i].get("w4w", "")
        else:
            t4t = ""
            w4w = ""

        repaired.append({
            "original": orig_sentence,
            "t4t": repair_punctuation(orig_sentence, t4t),
            "w4w": repair_punctuation(orig_sentence, w4w)
        })

    return repaired


async def translate_triplet_internal(
    sentences: List[str],
    source_lang: str,
    target_lang: str
) -> tuple[List[Dict[str, str]], float]:
    """
    Translate sentences using Llama 3.3-70B triplet approach.
    Returns tuple of (list of {"t4t", "w4w"} dictionaries, llm_time_ms).

    Single API call produces both thought-for-thought and word-for-word translations.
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

    user_message = (TRIPLET_USER_TEMPLATE
        .replace("{SOURCE_LANGUAGE}", source_name)
        .replace("{TARGET_LANGUAGE}", target_name)
        .replace("{SENTENCES}", sentences_text))

    print(f"[TRIPLET] Calling Llama 3.3-70B with {len(sentences)} sentences...", flush=True)

    llm_start = time.perf_counter()
    completion = groq_client.chat.completions.create(
        model="llama-3.3-70b-versatile",
        messages=[
            {"role": "system", "content": TRIPLET_SYSTEM_PROMPT},
            {"role": "user", "content": user_message}
        ],
        max_completion_tokens=8192,
        temperature=0.1,
        stream=False
    )
    llm_time_ms = (time.perf_counter() - llm_start) * 1000

    content = completion.choices[0].message.content
    if not content:
        raise HTTPException(status_code=500, detail="Empty response from Llama")

    content = content.strip()

    # Parse the numbered format response
    triplets = parse_triplet_response(content, len(sentences))

    print(f"[TRIPLET] Parsed {len(triplets)} triplets in {llm_time_ms:.0f}ms", flush=True)
    return triplets, llm_time_ms


async def translate_with_fallback(
    sentences: List[str],
    source_lang: str,
    target_lang: str
) -> tuple[List[str], List[str], float]:
    """
    Translate with graceful fallback:
    1. Try triplet translation
    2. If fails, fall back to Azure-only (no W4W)

    Returns (t4t_translations, w4w_translations, llm_time_ms)
    """
    try:
        triplets, llm_time_ms = await translate_triplet_internal(sentences, source_lang, target_lang)
        triplets = validate_and_repair_triplets(sentences, triplets)
        return (
            [t["t4t"] for t in triplets],
            [t["w4w"] for t in triplets],
            llm_time_ms
        )
    except Exception as e:
        print(f"[WARN] Triplet translation failed, falling back to Azure: {e}", flush=True)

        # Fallback: Azure only (using pipe separator method)
        azure_start = time.perf_counter()
        joined = " | ".join(sentences)
        azure_result = await translate_azure_internal(joined, source_lang, target_lang)
        azure_time_ms = (time.perf_counter() - azure_start) * 1000
        azure_translations = [s.strip() for s in azure_result.split(" | ")]

        # Pad if needed
        while len(azure_translations) < len(sentences):
            azure_translations.append("")

        # Return empty W4W - webapp will show only T4T
        return (azure_translations[:len(sentences)], [""] * len(sentences), azure_time_ms)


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
    fwd_boost_val: float = 0.02,
    dep_boost: float = 0.05,
    gap_threshold: float = 0.04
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
            if gap >= 0.08:  # Strong confidence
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

# Gap threshold: if a runner-up is within this gap of the best, include as weak
RUNNER_UP_GAP = 0.15  # e.g., if best=0.85 and runner-up=0.72, gap=0.13 < 0.15 → include


def extract_graded_alignments(
    sim_matrix: np.ndarray,
    best_alignments: List[Tuple[int, int]],
    runner_up_gap: float = RUNNER_UP_GAP
) -> List[Dict[str, Any]]:
    """
    Extract alignment pairs with their scores.

    - Primary alignments (from best_alignments) are always included and marked as primary
    - Runner-up alignments are included if they're within runner_up_gap of the best

    Returns list of {"src": int, "tgt": int, "score": float, "primary": bool}
    """
    graded = []
    primary_set = set(best_alignments)
    m, n = sim_matrix.shape

    # Build map: target_idx -> best source and its score
    tgt_to_best = {}
    for (src, tgt) in best_alignments:
        score = float(sim_matrix[src, tgt])
        tgt_to_best[tgt] = (src, score)

    # Also track best source for each target (for targets not in primary)
    for j in range(n):
        if j not in tgt_to_best:
            best_src = int(np.argmax(sim_matrix[:, j]))
            best_score = float(sim_matrix[best_src, j])
            tgt_to_best[j] = (best_src, best_score)

    for i in range(m):
        for j in range(n):
            score = float(sim_matrix[i, j])
            is_primary = (i, j) in primary_set

            if is_primary:
                # Always include primary alignments
                graded.append({"src": i, "tgt": j, "score": score, "primary": True})
            else:
                # Include runner-ups that are close to the best for this target
                best_src, best_score = tgt_to_best.get(j, (None, 0))
                gap = best_score - score
                if gap <= runner_up_gap and score > 0.5:  # Must be reasonably similar
                    graded.append({"src": i, "tgt": j, "score": score, "primary": False})

    return graded


# LRU cache for similarity matrices - avoids recomputing embeddings
# maxsize=10000 keeps recent matrices in memory
@lru_cache(maxsize=10000)
def _cached_sim_matrix(src_tuple: tuple, trg_tuple: tuple) -> tuple:
    """
    Cached similarity matrix computation. Uses tuples for hashability.
    Returns tuple of (fwd_alignments, sim_matrix_as_tuple).
    """
    if not aligner:
        return ((), ())

    src_tokens = list(src_tuple)
    trg_tokens = list(trg_tuple)

    alignments, sim_matrix = aligner.get_word_aligns_with_scores(src_tokens, trg_tokens)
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
    if not aligner:
        raise HTTPException(status_code=503, detail="Model not loaded yet")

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

    # Extract graded alignments with confidence scores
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
    3. Translate via triplet (single LLM) or Azure+Groq (parallel) based on feature flag
    4. Align each sentence pair using SimAlign

    Returns structured translation data for each sentence with timing info.
    """
    try:
        total_start = time.perf_counter()
        llm_time_ms = 0.0
        alignment_time_ms = 0.0

        # Step 0: Truncate to word limit
        text = truncate_to_word_limit(request.text, MAX_WORDS)

        # Step 1: Split into sentences (paragraph by paragraph to avoid cross-paragraph context issues)
        split_start = time.perf_counter()
        nlp = get_nlp(request.source_lang)

        # Split on paragraph boundaries first, then sentence-split each paragraph individually
        paragraphs = [p.strip() for p in text.split('\n\n') if p.strip()]
        sentences = []
        for para in paragraphs:
            doc = nlp(para)
            para_sentences = [sent.text.strip() for sent in doc.sents if sent.text.strip()]
            sentences.extend(para_sentences)

        # Fix spaCy quote-splitting issue: closing quotes sometimes become separate "sentences"
        # Merge orphaned quotes back to previous sentence
        import string
        quote_chars = set('"\'""\u201C\u201D\u2018\u2019\u00AB\u00BB')
        punct_chars = set(string.punctuation) | quote_chars

        def is_only_punctuation(s: str) -> bool:
            return all(c in punct_chars or c.isspace() for c in s)

        merged_sentences = []
        for sent in sentences:
            if is_only_punctuation(sent) and merged_sentences:
                # Merge orphaned punctuation/quotes to previous sentence
                merged_sentences[-1] = merged_sentences[-1] + sent
            else:
                merged_sentences.append(sent)
        sentences = merged_sentences
        split_time_ms = (time.perf_counter() - split_start) * 1000

        if not sentences:
            return ParagraphTranslateResponse(sentences=[], timing=TimingInfo())

        # Step 2: Choose translation method based on feature flag
        if USE_TRIPLET_TRANSLATION:
            # NEW: Single LLM call for both translations (with fallback to Azure-only)
            azure_sentences, groq_sentences, llm_time_ms = await translate_with_fallback(
                sentences, request.source_lang, request.target_lang
            )
        else:
            # OLD: Parallel Azure + Groq calls with pipe separator
            old_start = time.perf_counter()
            joined = " | ".join(sentences)
            azure_result, groq_result = await asyncio.gather(
                translate_azure_internal(joined, request.source_lang, request.target_lang),
                translate_groq_internal(joined, request.source_lang, request.target_lang)
            )
            llm_time_ms = (time.perf_counter() - old_start) * 1000
            azure_sentences = [s.strip() for s in azure_result.split(" | ")]
            groq_sentences = [s.strip() for s in groq_result.split(" | ")]

        # Step 3: Process each sentence with alignment
        align_start = time.perf_counter()
        results = []
        for i, orig in enumerate(sentences):
            azure_trans = azure_sentences[i] if i < len(azure_sentences) else ""
            groq_trans = groq_sentences[i] if i < len(groq_sentences) else ""

            src_tokens = tokenize(orig)
            azure_tokens = tokenize(azure_trans)
            groq_tokens = tokenize(groq_trans)

            # Get alignments (pass languages for spaCy feature extraction)
            azure_align = align_words_internal(src_tokens, azure_tokens, request.source_lang, request.target_lang)
            groq_align = align_words_internal(src_tokens, groq_tokens, request.source_lang, request.target_lang)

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
        alignment_time_ms = (time.perf_counter() - align_start) * 1000

        total_time_ms = (time.perf_counter() - total_start) * 1000

        timing = TimingInfo(
            llm_ms=round(llm_time_ms, 1),
            alignment_ms=round(alignment_time_ms, 1),
            sentence_split_ms=round(split_time_ms, 1),
            total_ms=round(total_time_ms, 1)
        )

        print(f"[TIMING] LLM: {llm_time_ms:.0f}ms | Align: {alignment_time_ms:.0f}ms | Split: {split_time_ms:.0f}ms | Total: {total_time_ms:.0f}ms", flush=True)

        return ParagraphTranslateResponse(sentences=results, timing=timing)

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
            azure_align = align_words_internal(src_tokens, azure_tokens, request.source_lang, request.target_lang)

            results.append(SentenceResult(
                original=orig,
                azure=azure_trans,
                groq="",  # Empty - will be filled by full translation
                src_tokens=src_tokens,
                azure_tokens=azure_tokens,
                groq_tokens=[],  # Empty
                azure_alignments=azure_align,
                groq_alignments={"fwd": [], "primary": [], "graded": []}  # Empty
            ))

        return ParagraphTranslateResponse(sentences=results)

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Fast translation error: {str(e)}")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
