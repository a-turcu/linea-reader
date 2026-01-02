# Interlinear Reader - Project Guide

This document serves as the primary context for AI agents working on the Interlinear Reader project.

## Project Overview

**Interlinear Reader** is a Chrome extension designed to assist language learning by providing interactive, word-by-word translations alongside thought-for-thought translations. It visualizes the relationship between words in the original language and their translations using word alignment lines.

### Key Features
- **Hybrid Translation:** Combines **Azure Translator** (for natural/thought-for-thought translation) and **Groq LLM** (for literal/word-for-word translation).
- **Visual Alignment:** Uses **SimAlign** (running locally) to draw connection lines between corresponding words in the source and translated text.
- **Interactive UI:** Users can click on sentences in web pages to trigger the translation and alignment overlay.

### Architecture

The system consists of three main components:

1.  **Chrome Extension (`extension/`)**:
    -   **Frontend:** Injects content scripts into web pages to handle user interaction (clicks), rendering (overlays, lines), and communication with the backend.
    -   **Manifest V3:** Adheres to modern Chrome extension standards.
    -   **No Direct External API Calls:** All external API requests (Azure, Groq) are proxied through the local server to maintain security and avoid CORS issues.

2.  **Local Backend Server (`server/`)**:
    -   **FastAPI:** A Python server running on `http://localhost:8000`.
    -   **Proxy:** Handles requests to Azure Translator and Groq APIs.
    -   **Alignment Engine:** Hosts the SimAlign model to perform word alignment locally using the `simalign` library.

3.  **SimAlign Library (`simalign/`)**:
    -   **Core Logic:** A local Python package containing the word alignment algorithms (based on Sentence BERT/LaBSE).

## Building and Running

### Prerequisites
-   **Python 3.10+**
-   **uv** (Python package manager)
-   **Chrome Browser**
-   **API Keys** for Groq and Azure

### 1. Backend Server Setup

The server must be running for the extension to function.

```bash
cd server

# 1. Install dependencies
uv sync

# 2. Configure Environment Variables
# Copy the example file and fill in your API keys (GROQ_API_KEY, AZURE_API_KEY, AZURE_REGION)
cp .env.example .env

# 3. Start the Server
uv run python server.py
```
*The server will start on `http://localhost:8000`.*

### 2. Chrome Extension Setup

1.  Open Chrome and navigate to `chrome://extensions/`.
2.  Enable **Developer mode** (toggle in the top right).
3.  Click **Load unpacked**.
4.  Select the `extension/` directory from this project.
5.  The extension should now be visible in your toolbar.

## Development Conventions

### File Structure & Key Files

| Path | Description |
| :--- | :--- |
| **`extension/`** | **Chrome Extension Source** |
| `manifest.json` | Extension configuration, permissions (`activeTab`, `storage`), and host permissions (`localhost`). |
| `background/background.js` | Service worker. |
| `content/content-simalign.js` | Main logic: handles sentence clicking, sends API requests, renders UI. |
| `services/simalignTranslationService.js` | Orchestrates parallel calls to Translation and Alignment APIs. |
| **`server/`** | **FastAPI Backend** |
| `server.py` | Main entry point. Defines endpoints: `/align`, `/translate/azure`, `/translate/groq`. |
| `.env` | **CRITICAL:** Stores API keys. Never commit this file. |
| **`simalign/`** | **Alignment Library** |
| `simalign/simalign.py` | Core alignment implementation (LaBSE model). |

### Coding Standards

-   **Python:** Follow PEP 8. Use `uv` for dependency management.
-   **JavaScript:** Modern ES6+.
-   **API Communication:** The extension uses `fetch` to communicate with the local server (`localhost:8000`). The server handles all heavy lifting (ML models, API secrets).

### Troubleshooting

-   **"Fetch error" in Extension:** Ensure the server is running on port 8000.
-   **Alignment Issues:** The server loads the SimAlign model on startup. Wait for "SimAlign model loaded successfully!" in the server logs.
-   **Translation Errors:** Verify valid API keys in `server/.env`.
