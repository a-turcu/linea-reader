"""
SimAlign FastAPI Server
Local server for word alignment using simalign "fr" method
Easily adaptable for RunPod deployment
"""

import sys
import os
from contextlib import asynccontextmanager

# Add parent directory to path to import local simalign
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'simalign'))

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Tuple, Optional
import numpy as np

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
    title="SimAlign API",
    description="Word alignment API using simalign 'fr' method (reverse + forward with threshold)",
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
        "model_loaded": aligner is not None
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
