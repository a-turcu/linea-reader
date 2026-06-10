"""PDF main-content extraction: pdfplumber (text) + pypdf (TOC/outline).

Heuristics:
  - Dominant font size per page = body text
  - Skip top/bottom 10% margins (only for body-size text)
  - Skip text < 70% of body size (page numbers, small print)
  - Skip pages with < 80 body-size characters (covers, blanks)
  - Font > 130% of body size = heading
  - Gap > 1.8 × line-height = new paragraph
"""

from __future__ import annotations

import statistics
from collections import Counter

import pdfplumber
from pydantic import BaseModel


# ── config ────────────────────────────────────────────────────────────────
MARGIN_TOP_RATIO = 0.10
MARGIN_BOTTOM_RATIO = 0.10
BODY_MIN_RATIO = 0.70
HEADING_MIN_RATIO = 1.30
Y_TOLERANCE = 3
LINE_GAP_RATIO = 1.8
MIN_BODY_CHARS_PER_PAGE = 80


# ── response schemas ──────────────────────────────────────────────────────

class TOCItem(BaseModel):
    id: int
    label: str
    href: str = ""
    subitems: list[TOCItem] | None = None

class Paragraph(BaseModel):
    index: int
    originalText: str
    status: str = "pending"
    elementType: str = "paragraph"
    headingLevel: int | None = None

class BookContent(BaseModel):
    bookId: str = ""
    title: str = ""
    author: str = ""
    paragraphs: list[Paragraph]
    toc: list[TOCItem] = []


# ── helpers ───────────────────────────────────────────────────────────────

def _body_font_size(chars: list[dict]) -> float | None:
    sizes = [c["size"] for c in chars if c["size"] > 0]
    if not sizes:
        return None
    rounded = [round(s * 2) / 2 for s in sizes]
    cnt = Counter(rounded)
    return cnt.most_common(1)[0][0]


def _lines_from_chars(chars: list[dict]) -> list[list[dict]]:
    if not chars:
        return []
    sc = sorted(chars, key=lambda c: (c["top"], c["x0"]))
    lines: list[list[dict]] = [[sc[0]]]
    for c in sc[1:]:
        if abs(c["top"] - lines[-1][-1]["top"]) <= Y_TOLERANCE:
            lines[-1].append(c)
        else:
            lines.append([c])
    return lines


def _line_text(chars: list[dict]) -> str:
    sc = sorted(chars, key=lambda c: c["x0"])
    parts: list[str] = []
    for i, c in enumerate(sc):
        if i > 0 and (c["x0"] - sc[i - 1]["x1"]) > c["size"] * 0.3:
            parts.append(" ")
        parts.append(c["text"])
    return "".join(parts).strip()


def _heading_level(body_size: float, font_size: float) -> int | None:
    r = font_size / body_size if body_size > 0 else 1
    if r >= 1.8:
        return 1
    if r >= 1.5:
        return 2
    if r >= HEADING_MIN_RATIO:
        return 3
    return None


# ── TOC ───────────────────────────────────────────────────────────────────

def _build_toc(pypdf_outline: list) -> list[TOCItem]:
    id_counter = [0]

    def _title(item) -> str:
        return item.get("/Title", "") if hasattr(item, "get") else str(item)

    def _flatten(items) -> list[TOCItem]:
        result: list[TOCItem] = []
        for item in items:
            if isinstance(item, list):
                parent = None
                for i, elem in enumerate(item):
                    if i == 0 and hasattr(elem, "get"):
                        entry = TOCItem(id=id_counter[0], label=_title(elem))
                        id_counter[0] += 1
                        result.append(entry)
                        parent = entry
                    elif hasattr(elem, "get"):
                        child = TOCItem(id=id_counter[0], label=_title(elem))
                        id_counter[0] += 1
                        if parent is not None:
                            if parent.subitems is None:
                                parent.subitems = []
                            parent.subitems.append(child)
                    elif isinstance(elem, list):
                        result.extend(_flatten(elem))
            elif hasattr(item, "get"):
                result.append(TOCItem(id=id_counter[0], label=_title(item)))
                id_counter[0] += 1
        return result

    return _flatten(pypdf_outline)


# ── public API ────────────────────────────────────────────────────────────

def extract_book_content(pdf_path: str) -> BookContent:
    """Parse a PDF file and return structured book content."""
    with pdfplumber.open(pdf_path) as pdf:
        all_paragraphs: list[Paragraph] = []

        for page_idx, page in enumerate(pdf.pages):
            chars = page.chars
            if not chars:
                continue

            body_fs = _body_font_size(chars)
            if body_fs is None:
                continue

            page_h = page.height
            margin_top = page_h * MARGIN_TOP_RATIO
            margin_bot = page_h * (1 - MARGIN_BOTTOM_RATIO)

            # filter 1 – position margins (only for body-size text)
            filtered = [
                c for c in chars
                if not (c["top"] < margin_top or c["bottom"] > margin_bot)
                or c["size"] > body_fs * 1.1
            ]

            # filter 2 – font size
            size_filtered = [
                c for c in filtered
                if c["size"] >= body_fs * BODY_MIN_RATIO
            ]

            # filter 3 – skip non-content pages
            body_chars = sum(
                1 for c in chars
                if abs(c["size"] - body_fs) <= 2
                and margin_top <= c["top"]
                and c["bottom"] <= margin_bot
            )
            if body_chars < MIN_BODY_CHARS_PER_PAGE:
                continue

            # group into lines
            lines = _lines_from_chars(size_filtered)

            # build structured paragraphs
            page_paras: list[Paragraph] = []
            prev_top = None
            prev_fs = None
            prev_heading = False

            for line_chars in lines:
                text = _line_text(line_chars)
                if not text:
                    continue

                avg_fs = statistics.mean(
                    c["size"] for c in line_chars if c["size"] > 0
                )
                is_heading = _heading_level(body_fs, avg_fs) is not None
                level = _heading_level(body_fs, avg_fs)
                top = line_chars[0]["top"]

                # decide if this starts a new paragraph
                same_page_top = prev_top is not None
                prev_height = (prev_fs or body_fs) * 1.4
                gap = top - (prev_top or 0) - Y_TOLERANCE
                new_para = (
                    not same_page_top
                    or gap > prev_height * LINE_GAP_RATIO
                    or (is_heading and not prev_heading)
                    or (prev_heading and not is_heading)
                )

                if new_para:
                    page_paras.append(Paragraph(
                        index=0,
                        originalText=text,
                        elementType="heading" if is_heading else "paragraph",
                        headingLevel=level,
                    ))
                else:
                    page_paras[-1].originalText += " " + text

                prev_top = top
                prev_fs = avg_fs
                prev_heading = is_heading

            all_paragraphs.extend(page_paras)

    # re-index
    for i, p in enumerate(all_paragraphs):
        p.index = i

    # TOC via pypdf
    from pypdf import PdfReader
    reader = PdfReader(pdf_path)
    toc = _build_toc(reader.outline) if reader.outline else []
    title = reader.metadata.get("/Title", "") if reader.metadata else ""
    author = reader.metadata.get("/Author", "") if reader.metadata else ""

    return BookContent(
        title=title,
        author=author,
        paragraphs=all_paragraphs,
        toc=toc,
    )
