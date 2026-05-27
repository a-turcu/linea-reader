# PDF Import Experiment: pdfplumber + pypdf

Extracts main content + TOC from PDFs using MIT-licensed libraries.

## Approach

| Task | Library | License |
|------|---------|---------|
| Text extraction with position/font data | **pdfplumber** | MIT |
| TOC/outline extraction | **pypdf** | MIT |
| Heuristic: skip top/bottom 10% margin | position filter | — |
| Heuristic: skip font < 70% of body size | size filter | — |
| Heuristic: skip pages with < 80 body chars | page filter | — |
| Heuristic: font > 130% of body = heading | heading detection | — |

## How it works

```
PDF → pdfplumber (per-char position + font size)
    → find dominant font size (= body)
    → filter position margins (only for body-size text)
    → filter <70% body font (page numbers, small print)
    → skip non-content pages (covers, blanks)
    → group chars → lines → paragraphs
    → classify headings by font-size ratio
    → pypdf TOC from outline
    → JSON matching BookContent schema
```

## Running

```bash
pip install pdfplumber pypdf
python3 extract.py <path-to-pdf>
# Writes <path>.json
```

## Test Results (generated test book)

7-page PDF: cover + 3 chapters (2 pages each), with running headers + page numbers.

```
  Total chars: 2545
  Filtered by position (margins): 627 (24.6%)   ← headers + page numbers
  Filtered by font size:          21 (0.8%)      ← decorative small text
  Paragraphs extracted: 12
  TOC items: 3
```

| Feature | Status |
|---------|--------|
| Cover page skipped | ✓ |
| Headers ("The Adventures of Sherlock Holmes") filtered | ✓ |
| Page numbers ("-- 1 --") filtered | ✓ |
| Chapter headings detected (`elementType: "heading"`) | ✓ |
| Body text extracted as paragraphs | ✓ |
| TOC from PDF outline | ✓ |
| Title/author from PDF metadata | ✓ |

## Known limitations

1. **No reading-order detection** — complex multi-column layouts may scramble text order.
2. **No OCR** — scanned/image-based PDFs won't produce text.
3. **Heuristic not perfect** — unusual layouts may need tuning of margin/font thresholds.
4. **No table extraction** — tables are extracted as jumbled paragraph text.
5. **Speed** — pdfplumber is ~3-4× slower than PyMuPDF (~4s vs ~1s for a 300-page book).
