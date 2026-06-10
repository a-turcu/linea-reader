"""
Prototype: PDF main content + TOC extraction using pdfplumber + pypdf.

Strategy:
  - Per page, find the dominant font size (= body text).
  - Filter out text in top/bottom margins (position heuristic).
  - Filter out text with font size < 70% of body (page numbers, small print).
  - Group remaining characters into lines, then paragraphs.
  - Lines with font size > 130% of body are headings.
  - Extract TOC via pypdf's reader.outline.

Usage:
  python3 experiments/pdf-import/extract.py <path-to-pdf>
  python3 experiments/pdf-import/extract.py experiments/pdf-import/test-book.pdf
"""

from __future__ import annotations
import json
import statistics
import sys
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import pdfplumber
from pypdf import PdfReader


# ---- config ----
MARGIN_TOP_RATIO = 0.10       # top 10% of page = likely header
MARGIN_BOTTOM_RATIO = 0.10    # bottom 10% of page = likely footer
BODY_MIN_RATIO = 0.70         # text < 70% of body font size = noise
HEADING_MIN_RATIO = 1.30      # text > 130% of body font size = heading
Y_TOLERANCE = 3               # vertical tolerance (pts) for grouping chars into lines
LINE_GAP_RATIO = 1.8          # gap > 1.8× line height = new paragraph
MIN_BODY_CHARS_PER_PAGE = 80  # skip pages with fewer body-text chars (covers, blanks)


@dataclass
class ExtractedLine:
    text: str
    font_size: float
    top: float
    page_num: int
    is_heading: bool = False
    heading_level: int | None = None


@dataclass
class ExtractedParagraph:
    text: str
    page_num: int
    element_type: str = "paragraph"   # "paragraph" | "heading"
    heading_level: int | None = None
    lines: list[ExtractedLine] = field(default_factory=list)


def find_body_font_size(page_chars: list[dict]) -> float | None:
    """Find the most common font size on a page (the body text size)."""
    sizes = [c["size"] for c in page_chars if c["size"] > 0]
    if not sizes:
        return None
    # Round to nearest 0.5 to cluster similar sizes
    rounded = [round(s * 2) / 2 for s in sizes]
    counter = Counter(rounded)
    return counter.most_common(1)[0][0]


def group_chars_into_lines(
    chars: list[dict], y_tolerance: float = Y_TOLERANCE
) -> list[list[dict]]:
    """Group characters into lines by vertical position."""
    if not chars:
        return []
    sorted_chars = sorted(chars, key=lambda c: (c["top"], c["x0"]))
    lines: list[list[dict]] = []
    current_line: list[dict] = [sorted_chars[0]]
    for c in sorted_chars[1:]:
        prev = current_line[-1]
        if abs(c["top"] - prev["top"]) <= y_tolerance:
            current_line.append(c)
        else:
            lines.append(current_line)
            current_line = [c]
    lines.append(current_line)
    return lines


def line_text(chars: list[dict]) -> str:
    """Reconstruct text from characters, inserting spaces between words."""
    if not chars:
        return ""
    sorted_chars = sorted(chars, key=lambda c: c["x0"])
    parts: list[str] = []
    for i, c in enumerate(sorted_chars):
        if i > 0 and (c["x0"] - sorted_chars[i - 1]["x1"]) > c["size"] * 0.3:
            parts.append(" ")
        parts.append(c["text"])
    return "".join(parts).strip()


def estimate_heading_level(body_size: float, line_font_size: float) -> int | None:
    """Map font size ratio to heading level (1-6)."""
    ratio = line_font_size / body_size if body_size > 0 else 1
    if ratio >= 1.8:
        return 1
    if ratio >= 1.5:
        return 2
    if ratio >= HEADING_MIN_RATIO:
        return 3
    return None


def extract_pdf(pdf_path: str) -> dict[str, Any]:
    """Extract paragraphs and TOC from a PDF."""
    path = Path(pdf_path)
    if not path.exists():
        print(f"File not found: {pdf_path}", file=sys.stderr)
        sys.exit(1)

    # ---- page dimensions ----
    print(f"Opening {pdf_path} ...")
    all_paragraphs: list[ExtractedParagraph] = []
    total_filtered_position = 0
    total_filtered_size = 0
    total_chars = 0

    with pdfplumber.open(str(path)) as pdf:
        for page_idx, page in enumerate(pdf.pages):
            page_num = page_idx + 1
            chars = page.chars
            if not chars:
                continue

            page_height = page.height
            body_font_size = find_body_font_size(chars)
            if body_font_size is None:
                continue

            total_chars += len(chars)

            # Filter by position (top/bottom margins) — but only for body-size text.
            # Headings (larger font) near the top are legitimate chapter titles.
            margin_top = page_height * MARGIN_TOP_RATIO
            margin_bottom = page_height * (1 - MARGIN_BOTTOM_RATIO)

            filtered = []
            for c in chars:
                in_margin = c["top"] < margin_top or c["bottom"] > margin_bottom
                if in_margin and c["size"] <= body_font_size * 1.1:
                    total_filtered_position += 1
                    continue
                filtered.append(c)

            # Filter by font size (much smaller than body = noise)
            body_size = body_font_size
            size_filtered = []
            for c in filtered:
                if c["size"] < body_size * BODY_MIN_RATIO:
                    total_filtered_size += 1
                    continue
                size_filtered.append(c)

            # Skip non-content pages (covers, blanks, illustration pages)
            body_in_margin = sum(1 for c in chars
                                 if abs(c["size"] - body_size) <= 2
                                 and MARGIN_TOP_RATIO * page_height <= c["top"]
                                 and c["bottom"] <= (1 - MARGIN_BOTTOM_RATIO) * page_height)
            if body_in_margin < MIN_BODY_CHARS_PER_PAGE:
                total_chars -= len(chars)
                continue

            # Group into lines
            lines = group_chars_into_lines(size_filtered)

            # Classify lines
            extracted_lines: list[ExtractedLine] = []
            for line_chars in lines:
                if not line_chars:
                    continue
                text = line_text(line_chars)
                if not text:
                    continue
                avg_size = statistics.mean(c["size"] for c in line_chars if c["size"] > 0)
                level = estimate_heading_level(body_size, avg_size)
                is_heading = level is not None
                extracted_lines.append(ExtractedLine(
                    text=text,
                    font_size=avg_size,
                    top=line_chars[0]["top"],
                    page_num=page_num,
                    is_heading=is_heading,
                    heading_level=level,
                ))

            # Group lines into paragraphs (gap-based heuristic)
            for i, line in enumerate(extracted_lines):
                if i == 0:
                    all_paragraphs.append(ExtractedParagraph(
                        text=line.text,
                        page_num=line.page_num,
                        element_type="heading" if line.is_heading else "paragraph",
                        heading_level=line.heading_level,
                        lines=[line],
                    ))
                    continue

                prev = extracted_lines[i - 1]
                gap = line.top - (prev.top + Y_TOLERANCE)  # rough line height estimate
                prev_line_height = prev.font_size * 1.4
                same_page = line.page_num == prev.page_num
                is_new_para = (
                    not same_page
                    or gap > prev_line_height * LINE_GAP_RATIO
                    or (line.is_heading and not prev.is_heading)
                    or (prev.is_heading and not line.is_heading)
                )

                if is_new_para:
                    all_paragraphs.append(ExtractedParagraph(
                        text=line.text,
                        page_num=line.page_num,
                        element_type="heading" if line.is_heading else "paragraph",
                        heading_level=line.heading_level,
                        lines=[line],
                    ))
                else:
                    curr = all_paragraphs[-1]
                    curr.text += " " + line.text
                    curr.lines.append(line)

    # ---- TOC via pypdf ----
    reader = PdfReader(str(path))
    toc_raw = reader.outline
    toc_items = build_toc(toc_raw) if toc_raw else []

    # ---- build output ----
    paragraphs_out = []
    for i, p in enumerate(all_paragraphs):
        paragraphs_out.append({
            "index": i,
            "originalText": p.text,
            "status": "pending",
            "elementType": p.element_type,
            "headingLevel": p.heading_level,
            "pageNum": p.page_num,
        })

    if total_chars > 0:
        pos_pct = total_filtered_position / total_chars * 100
        size_pct = total_filtered_size / total_chars * 100
    else:
        pos_pct = size_pct = 0

    print(f"  Total chars: {total_chars}")
    print(f"  Filtered by position (margins): {total_filtered_position} ({pos_pct:.1f}%)")
    print(f"  Filtered by font size:          {total_filtered_size} ({size_pct:.1f}%)")
    print(f"  Paragraphs extracted: {len(paragraphs_out)}")
    print(f"  TOC items: {len(toc_items)}")

    return {
        "title": reader.metadata.get("/Title", "") if reader.metadata else "",
        "author": reader.metadata.get("/Author", "") if reader.metadata else "",
        "paragraphs": paragraphs_out,
        "toc": toc_items,
    }


def build_toc(outline: list[Any]) -> list[dict]:
    """Convert pypdf outline list to our TOCItem format."""
    id_counter = [0]

    def get_title(item: Any) -> str:
        if hasattr(item, "get"):
            return item.get("/Title", "")
        return str(item)

    def flatten(items: list[Any]) -> list[dict]:
        result: list[dict] = []
        for item in items:
            if isinstance(item, list):
                # Nested list: first element is parent, rest are children
                for i, elem in enumerate(item):
                    if i == 0 and hasattr(elem, "get"):
                        entry = {
                            "id": id_counter[0],
                            "label": get_title(elem),
                            "href": "",
                        }
                        id_counter[0] += 1
                        result.append(entry)
                    elif hasattr(elem, "get"):
                        child = {
                            "id": id_counter[0],
                            "label": get_title(elem),
                            "href": "",
                        }
                        id_counter[0] += 1
                        result[-1].setdefault("subitems", []).append(child)
                    elif isinstance(elem, list):
                        result.extend(flatten(elem))
            elif hasattr(item, "get"):
                result.append({
                    "id": id_counter[0],
                    "label": get_title(item),
                    "href": "",
                })
                id_counter[0] += 1
        return result

    return flatten(outline)


def main():
    if len(sys.argv) < 2:
        print("Usage: python extract.py <path-to-pdf>", file=sys.stderr)
        sys.exit(1)

    pdf_path = sys.argv[1]
    result = extract_pdf(pdf_path)
    out_path = Path(pdf_path).with_suffix(".json")
    with open(out_path, "w") as f:
        json.dump(result, f, indent=2, ensure_ascii=False)
    print(f"\nWrote {out_path}")


if __name__ == "__main__":
    main()
