# Content Start Detection Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Detect where the main content begins in imported books and offer users a skip-to-content prompt, starting auto-translation from the content page instead of page 1.

**Architecture:** New server endpoint `/detect-content-start` uses Groq LLM to analyze the first ~30 paragraphs + TOC labels. Client calls it during import, stores result as `contentStartIndex` on the Book. Reader shows a skip banner on first open.

**Tech Stack:** Python/FastAPI (server), TypeScript/Next.js/React (webapp), Groq LLM (Llama 3.3-70B), IndexedDB (local storage)

---

### Task 1: Server Endpoint — `/detect-content-start`

**Files:**
- Modify: `server/server.py` (add after line ~1117, before `if __name__`)

**Step 1: Add Pydantic models for the request/response**

Add these after the `AlignSentencesResponse` class (line ~1059):

```python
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
```

**Step 2: Add the LLM prompt and endpoint**

Add this after the models:

```python
CONTENT_START_SYSTEM_PROMPT = """You analyze the beginning of a book to find where the main content starts.

You are given:
1. The first paragraphs of a book, each with an index, text, and element type
2. The book's table of contents labels (if available)

Your job: identify the paragraph index where the MAIN CONTENT begins. Skip front matter like:
- Title pages, half-title pages
- Copyright notices, ISBN numbers
- Dedications, epigraphs
- Tables of contents
- Editor prefaces, introductions (unless they are part of the main narrative)
- Project Gutenberg boilerplate/license text
- "Other books by this author" pages

The main content is typically the first chapter, or the beginning of the actual narrative/text.

Respond with ONLY a JSON object:
{"index": <paragraph_index>, "label": "<short description>"}

Example: {"index": 15, "label": "Chapter 1"}"""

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

    try:
        # Format paragraphs for the prompt
        para_lines = []
        for p in request.paragraphs:
            para_lines.append(f"[{p.index}] ({p.element_type}) {p.text}")
        paragraphs_text = "\n".join(para_lines)

        toc_text = ", ".join(request.toc_labels) if request.toc_labels else "(no table of contents)"

        user_message = (CONTENT_START_USER_TEMPLATE
            .replace("{PARAGRAPHS}", paragraphs_text)
            .replace("{TOC}", toc_text))

        import json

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

        content = completion.choices[0].message.content
        if not content:
            return DetectContentStartResponse(content_start_index=0, label="")

        # Parse JSON response
        content = content.strip()
        # Handle markdown code blocks
        if content.startswith("```"):
            content = content.split("\n", 1)[1] if "\n" in content else content[3:]
            content = content.rsplit("```", 1)[0]
            content = content.strip()

        parsed = json.loads(content)
        index = int(parsed.get("index", 0))
        label = str(parsed.get("label", ""))

        # Validate index is within range
        max_index = max(p.index for p in request.paragraphs) if request.paragraphs else 0
        if index < 0 or index > max_index:
            index = 0
            label = ""

        print(f"Content start detected: index={index}, label='{label}'", flush=True)
        return DetectContentStartResponse(content_start_index=index, label=label)

    except json.JSONDecodeError:
        print(f"Failed to parse content-start response: {content}", flush=True)
        return DetectContentStartResponse(content_start_index=0, label="")
    except Exception as e:
        print(f"Content start detection error: {str(e)}", flush=True)
        # Non-fatal: return default (start from beginning)
        return DetectContentStartResponse(content_start_index=0, label="")
```

**Step 3: Verify the server starts**

Run: `cd server && uv run python -c "import server; print('OK')"`
Expected: OK (no import errors)

**Step 4: Commit**

```bash
git add server/server.py
git commit -m "feat: add /detect-content-start endpoint for front matter detection"
```

---

### Task 2: Add `contentStartIndex` to Book Type and Client API Function

**Files:**
- Modify: `webapp/src/types/book.ts:9-29` (add field to Book interface)
- Modify: `webapp/src/services/translationService.ts` (add API function)

**Step 1: Add `contentStartIndex` to the Book type**

In `webapp/src/types/book.ts`, add after the `subtitle` field (line 28):

```typescript
  contentStartIndex?: number; // Paragraph index where main content begins (skipping front matter)
```

**Step 2: Add `detectContentStart` function to translationService.ts**

Add at the end of `webapp/src/services/translationService.ts`:

```typescript
/**
 * Detect where main content begins in a book.
 * Sends first ~30 paragraphs and TOC labels to the server LLM endpoint.
 * Returns 0 if detection fails (graceful fallback).
 */
export async function detectContentStart(
  paragraphs: { index: number; text: string; elementType?: string }[],
  tocLabels: string[]
): Promise<{ contentStartIndex: number; label: string }> {
  const body = {
    paragraphs: paragraphs.map(p => ({
      index: p.index,
      text: p.text,
      element_type: p.elementType ?? 'paragraph'
    })),
    toc_labels: tocLabels
  };

  try {
    const response = await fetch(`${API_BASE}/detect-content-start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

    if (!response.ok) {
      console.warn('Content start detection failed:', response.status);
      return { contentStartIndex: 0, label: '' };
    }

    const data = await response.json();
    return {
      contentStartIndex: data.content_start_index ?? 0,
      label: data.label ?? ''
    };
  } catch (error) {
    console.warn('Content start detection error:', error);
    return { contentStartIndex: 0, label: '' };
  }
}
```

**Step 3: Commit**

```bash
git add webapp/src/types/book.ts webapp/src/services/translationService.ts
git commit -m "feat: add contentStartIndex to Book type and detectContentStart API function"
```

---

### Task 3: Call Detection During Import and Update Background Translation

**Files:**
- Modify: `webapp/src/app/library/page.tsx:169-211` (startBackgroundTranslation)
- Modify: `webapp/src/app/library/page.tsx:280-364` (handleImport)

**Step 1: Update `startBackgroundTranslation` to accept a start page**

In `webapp/src/app/library/page.tsx`, change the function signature and loop (lines 169-211):

```typescript
  const startBackgroundTranslation = async (
    book: Book,
    paragraphs: Paragraph[],
    startFromPage: number = 0  // NEW: page to start translating from
  ) => {
    console.log(`[Background] Starting translation for "${book.title}"...`);

    const pages = calculatePages(paragraphs);
    const startPage = Math.min(startFromPage, pages.length - 1);
    const endPage = Math.min(startPage + INITIAL_PAGES_TO_TRANSLATE, pages.length);
    console.log(`[Background] Book has ${pages.length} pages, translating pages ${startPage + 1}-${endPage} (from page ${startPage + 1})`);

    for (let pageIndex = startPage; pageIndex < endPage; pageIndex++) {
      // ... rest of loop body unchanged
    }

    console.log(`[Background] Initial translation complete for "${book.title}" (${endPage - startPage} pages)`);
  };
```

**Step 2: Call detection in handleImport and pass result to background translation**

In `webapp/src/app/library/page.tsx`, after the book content is saved to IndexedDB and before `startBackgroundTranslation` (around line 362-364), add:

```typescript
      // Detect content start for EPUB files (non-blocking for import)
      let contentStartPage = 0;
      if (isEpub && paragraphs.length >= 10) {
        try {
          // Collect first 30 paragraphs
          const detectParagraphs = paragraphs.slice(0, 30).map(p => ({
            index: p.index,
            text: p.originalText,
            elementType: p.elementType
          }));

          // Flatten TOC labels
          const tocLabels: string[] = [];
          function flattenToc(items: TOCItem[]) {
            for (const item of items) {
              tocLabels.push(item.label);
              if (item.subitems) flattenToc(item.subitems);
            }
          }
          if (toc) flattenToc(toc);

          const result = await detectContentStart(detectParagraphs, tocLabels);

          if (result.contentStartIndex > 0) {
            // Update book with content start index
            book.contentStartIndex = result.contentStartIndex;
            await storageService.saveBook(book);

            // Convert paragraph index to page number
            const allPages = calculatePages(paragraphs);
            contentStartPage = allPages.findIndex(
              p => p.endParagraphIdx > result.contentStartIndex
            );
            if (contentStartPage < 0) contentStartPage = 0;

            console.log(`[Import] Content starts at paragraph ${result.contentStartIndex} (page ${contentStartPage + 1}): "${result.label}"`);
          }
        } catch (error) {
          console.warn('[Import] Content start detection failed, using page 1:', error);
        }
      }

      // Start background translation (don't await - runs async)
      startBackgroundTranslation(book, paragraphs, contentStartPage);
```

Also add the imports at the top of the file:

```typescript
import { translatePage, warmupServer, detectContentStart } from '@/services/translationService';
import { calculatePages } from '@/lib/pagination';
```

Note: `calculatePages` is imported from pagination. Also need `TOCItem` type — check existing imports.

**Step 3: Commit**

```bash
git add webapp/src/app/library/page.tsx
git commit -m "feat: detect content start during import, translate from content page"
```

---

### Task 4: Skip-to-Content Banner in Reader

**Files:**
- Modify: `webapp/src/app/reader/components/Reader.tsx`

**Step 1: Add state and logic for the skip banner**

In Reader.tsx, add state after the existing state declarations (around line 77):

```typescript
  // Content start skip banner
  const [showSkipBanner, setShowSkipBanner] = useState(false);
  const [contentStartPage, setContentStartPage] = useState(0);
  const [contentStartLabel, setContentStartLabel] = useState('');
```

In the `loadBook` effect (around line 155-161), after `setCurrentPage` and before `setTranslationHidden`, add logic to show the skip banner:

```typescript
          // Show skip-to-content banner on first visit if book has content start info
          if (bookData.contentStartIndex && bookData.contentStartIndex > 0 && lastPage === 0) {
            const contentPage = calculatedPages.findIndex(
              p => p.endParagraphIdx > bookData.contentStartIndex!
            );
            if (contentPage > 0) {
              setContentStartPage(contentPage);
              setShowSkipBanner(true);
            }
          }
```

**Step 2: Add skip banner handlers**

Add after the `handleTranslateMore` callback (around line 811):

```typescript
  const handleSkipToContent = useCallback(() => {
    handlePageChange(contentStartPage);
    setShowSkipBanner(false);
  }, [contentStartPage, handlePageChange]);

  const handleDismissSkip = useCallback(() => {
    setShowSkipBanner(false);
  }, []);
```

**Step 3: Add the banner JSX**

In the render section, inside the banner container div (around line 856-886), add the skip banner alongside existing banners. Add it before the quota banner:

```tsx
          {/* Skip to content banner */}
          {showSkipBanner && (
            <div className="px-6 py-2.5 bg-info/15 border-b border-info/25 backdrop-blur-sm flex items-center justify-between">
              <span className="text-sm font-medium text-base-content/80">
                Content starts on page {contentStartPage + 1}.
              </span>
              <div className="flex gap-2">
                <button
                  className="btn btn-sm btn-ghost text-base-content/60"
                  onClick={handleDismissSkip}
                >
                  Dismiss
                </button>
                <button
                  className="btn btn-sm btn-info text-white"
                  onClick={handleSkipToContent}
                >
                  Skip to content
                </button>
              </div>
            </div>
          )}
```

Also update the banner container condition to include `showSkipBanner`:

```tsx
      {(quotaExceeded || showSkipBanner || (currentPageNeedsTranslation && !isCurrentPageLoading)) && (
```

**Step 4: Commit**

```bash
git add webapp/src/app/reader/components/Reader.tsx
git commit -m "feat: add skip-to-content banner in reader for books with front matter"
```

---

### Task 5: Manual Testing with Test EPUBs

**Files:** None (testing only)

**Step 1: Start the server**

Run: `cd server && uv run python server.py`

**Step 2: Test the endpoint directly**

```bash
curl -X POST http://localhost:8000/detect-content-start \
  -H "Content-Type: application/json" \
  -d '{
    "paragraphs": [
      {"index": 0, "text": "Cover", "element_type": "heading"},
      {"index": 1, "text": "HET DINER", "element_type": "title"},
      {"index": 2, "text": "HERMAN KOCH", "element_type": "metadata"},
      {"index": 3, "text": "ISBN 978-90-414-1376-4", "element_type": "metadata"},
      {"index": 4, "text": "APERITIEF", "element_type": "heading"},
      {"index": 5, "text": "We hadden afgesproken om half acht.", "element_type": "paragraph"}
    ],
    "toc_labels": ["HET DINER", "APERITIEF", "Eerste gang"]
  }'
```

Expected: `{"content_start_index": 5, "label": "..."}` (should identify paragraph 5 as content start)

**Step 3: Start the webapp and test import**

Run: `cd webapp && npm run dev`

1. Import "Het Diner" EPUB — check console for `[Import] Content starts at paragraph X`
2. Open the book — verify skip banner appears
3. Click "Skip to content" — verify navigation to correct page
4. Close and reopen the book — verify banner does NOT appear (lastPage is set)

**Step 4: Test edge cases**

1. Import "Oorlogswinter" — minimal front matter, should detect paragraph ~1-2 as content start. If page 1, no banner should appear.
2. Import "Die Verwandlung" — PG book with content blended. Should handle gracefully.

**Step 5: Commit any fixes**

```bash
git add -u
git commit -m "fix: adjustments from manual testing"
```
