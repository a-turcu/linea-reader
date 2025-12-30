"""
Interlinear Reader API Server
Backend for the Chrome extension and webapp
- Word alignment using simalign
- Translation proxy for Azure Translator and Groq LLM
"""

import sys
import os
import uuid
from contextlib import asynccontextmanager

# Add parent directory to path to import local simalign
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'simalign'))

from dotenv import load_dotenv
import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Tuple, Optional
import numpy as np

# Load environment variables
load_dotenv()

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
AZURE_API_KEY = os.getenv("AZURE_API_KEY")
AZURE_REGION = os.getenv("AZURE_REGION", "westeurope")
AZURE_ENDPOINT = "https://api.cognitive.microsofttranslator.com/translate"

# Import simalign after path setup
from simalign import SentenceAligner

# Initialize aligner on startup (uses new defaults: fr method, 0.85 threshold)
aligner = None

@asynccontextmanager
async def lifespan(app: FastAPI):
    global aligner
    print("Loading SimAlign model...", flush=True)
    # Uses new defaults from simalign: model=LaBSE, matching_methods=fr, fwd_threshold=0.85
    aligner = SentenceAligner(
        model="sentence-transformers/LaBSE",
        token_type="bpe",
        device="cpu"  # Change to "cuda" for GPU
    )
    print("SimAlign model loaded successfully!", flush=True)
    yield
    # Cleanup
    aligner = None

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

    url = f"{AZURE_ENDPOINT}?api-version=3.0&from={request.source_lang}&to={request.target_lang}"

    async with httpx.AsyncClient() as client:
        try:
            response = await client.post(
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


class GroqTranslateResponse(BaseModel):
    word_for_word: str


@app.post("/translate/groq", response_model=GroqTranslateResponse)
async def translate_groq(request: GroqTranslateRequest):
    """Proxy endpoint for Groq LLM API"""
    if not GROQ_API_KEY:
        raise HTTPException(status_code=500, detail="Groq API key not configured")

    user_message = (request.user_template
        .replace("{SOURCE_LANGUAGE}", request.source_lang)
        .replace("{TARGET_LANGUAGE}", request.target_lang)
        .replace("{TEXT_TO_TRANSLATE}", request.text))

    async with httpx.AsyncClient() as client:
        try:
            response = await client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {GROQ_API_KEY}",
                    "Content-Type": "application/json"
                },
                json={
                    "model": "llama-3.3-70b-versatile",
                    "messages": [
                        {"role": "system", "content": request.system_prompt},
                        {"role": "user", "content": user_message}
                    ],
                    "temperature": 0.1,
                    "max_tokens": 2000
                },
                timeout=60.0
            )
            response.raise_for_status()
            data = response.json()

            content = data.get("choices", [{}])[0].get("message", {}).get("content", "")
            if not content:
                raise HTTPException(status_code=500, detail="Empty Groq response")

            # Parse JSON response
            import json
            result = json.loads(content.strip())

            if "word_for_word" not in result:
                raise HTTPException(status_code=500, detail="Invalid Groq response format")

            return GroqTranslateResponse(word_for_word=result["word_for_word"])

        except httpx.HTTPStatusError as e:
            raise HTTPException(status_code=e.response.status_code, detail=f"Groq API error: {e}")
        except json.JSONDecodeError as e:
            raise HTTPException(status_code=500, detail=f"Failed to parse Groq response: {str(e)}")
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Groq translation error: {str(e)}")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
