#!/usr/bin/env python3
"""Download Project Gutenberg EPUBs and strip all PG boilerplate."""

import re
import subprocess
import tempfile
import zipfile
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

# Book definitions: (gutenberg_id, epub_url, filename, language_folder)
BOOKS = [
    # Dutch
    (11024, "https://www.gutenberg.org/ebooks/11024.epub3.images", "Max Havelaar - Multatuli.epub", "nl"),
    (15975, "https://www.gutenberg.org/ebooks/15975.epub3.images", "Camera Obscura - Hildebrand.epub", "nl"),
    (20794, "https://www.gutenberg.org/ebooks/20794.epub3.images", "Majoor Frans - A.L.G. Bosboom-Toussaint.epub", "nl"),
    # Italian
    (52484, "https://www.gutenberg.org/ebooks/52484.epub3.images", "Le avventure di Pinocchio - Carlo Collodi.epub", "it"),
    (45334, "https://www.gutenberg.org/ebooks/45334.epub3.images", "I promessi sposi - Alessandro Manzoni.epub", "it"),
    (43226, "https://www.gutenberg.org/ebooks/43226.epub3.images", "Dopo il divorzio - Grazia Deledda.epub", "it"),
    # French
    (13951, "https://www.gutenberg.org/ebooks/13951.epub3.images", "Les trois mousquetaires - Alexandre Dumas.epub", "fr"),
    (800, "https://www.gutenberg.org/ebooks/800.epub3.images", "Le tour du monde en quatre-vingts jours - Jules Verne.epub", "fr"),
    (62215, "https://www.gutenberg.org/ebooks/62215.epub3.images", "Le Fantome de l'Opera - Gaston Leroux.epub", "fr"),
    # German
    (22367, "https://www.gutenberg.org/ebooks/22367.epub3.images", "Die Verwandlung - Franz Kafka.epub", "de"),
    (2229, "https://www.gutenberg.org/ebooks/2229.epub3.images", "Faust - Johann Wolfgang von Goethe.epub", "de"),
    (35312, "https://www.gutenberg.org/ebooks/35312.epub3.images", "Aus dem Leben eines Taugenichts - Joseph von Eichendorff.epub", "de"),
    # Spanish
    (49836, "https://www.gutenberg.org/ebooks/49836.epub3.images", "Niebla - Miguel de Unamuno.epub", "es"),
    (29506, "https://www.gutenberg.org/ebooks/29506.epub3.images", "El sombrero de tres picos - Pedro Antonio de Alarcon.epub", "es"),
    (15725, "https://www.gutenberg.org/ebooks/15725.epub3.images", "Dona Perfecta - Benito Perez Galdos.epub", "es"),
]


def strip_pg_from_xhtml(content: bytes) -> bytes:
    """Remove Project Gutenberg boilerplate sections from XHTML content."""
    text = content.decode("utf-8", errors="replace")

    # Remove the PG header section
    text = re.sub(
        r'<section\s+class="pg-boilerplate pgheader"[^>]*id="pg-header"[^>]*>.*?</section>',
        '',
        text,
        flags=re.DOTALL
    )

    # Remove the PG footer section (sometimes inline in same file)
    text = re.sub(
        r'<section\s+class="pg-boilerplate pgheader"[^>]*id="pg-footer"[^>]*>.*?</section>',
        '',
        text,
        flags=re.DOTALL
    )

    # Clean up title tag - multiple PG patterns:
    # "The Project Gutenberg eBook of X, by Y" → "X"
    text = re.sub(
        r'<title>\s*The Project Gutenberg eBook of\s+(.*?)(?:,\s*by\s+.*?)?</title>',
        r'<title>\1</title>',
        text,
        flags=re.DOTALL
    )
    # "X, by Y—A Project Gutenberg eBook" → "X"
    text = re.sub(
        r'<title>\s*(.*?),\s*by\s+.*?—A Project Gutenberg eBook\s*</title>',
        r'<title>\1</title>',
        text,
        flags=re.DOTALL
    )
    # "X—A Project Gutenberg eBook" → "X"
    text = re.sub(
        r'(<title>.*?)—A Project Gutenberg eBook(</title>)',
        r'\1\2',
        text,
        flags=re.DOTALL
    )

    # Remove PG generator meta tag (in XHTML and NCX)
    text = re.sub(
        r'<meta\s+name="generator"\s+content="Ebookmaker[^"]*by Project Gutenberg"[^/]*/?>',
        '',
        text
    )
    # NCX variant
    text = re.sub(
        r'<meta\s+name="dtb:generator"\s+content="Ebookmaker[^"]*by Project Gutenberg"[^/]*/?>',
        '',
        text
    )

    # Remove pgepub.css link
    text = re.sub(
        r'<link\s+href="pgepub\.css"[^/]*/?>',
        '',
        text
    )

    # Remove DC.Publisher "Project Gutenberg" meta tags
    text = re.sub(
        r'<meta\s+content="Project Gutenberg"\s+name="DC\.Publisher"[^/]*/?>[\s]*',
        '',
        text
    )

    # Remove inline "End of Project Gutenberg's ..." paragraphs
    text = re.sub(
        r'<p[^>]*>\s*End of (?:the )?Project Gutenberg[^<]*</p>',
        '',
        text,
        flags=re.IGNORECASE
    )

    # Remove inline PG license/use divs and paragraphs (found in some older PG EPUBs)
    # English version
    text = re.sub(
        r'<(?:div|p)[^>]*>[^<]*(?:use of anyone|re-use it)[^<]*Project Gutenberg[^<]*(?:<a[^>]*>[^<]*</a>[^<]*)*</(?:div|p)>',
        '',
        text,
        flags=re.DOTALL | re.IGNORECASE
    )
    # Dutch version
    text = re.sub(
        r'<(?:div|p)[^>]*>[^<]*(?:kopiëren|hergebruiken)[^<]*Project Gutenberg[^<]*(?:<a[^>]*>[^<]*</a>[^<]*)*</(?:div|p)>',
        '',
        text,
        flags=re.DOTALL | re.IGNORECASE
    )
    # "Project Gutenberg:" label and following paragraph about external references
    text = re.sub(
        r'<b>Project Gutenberg:</b>',
        '',
        text,
        flags=re.IGNORECASE
    )
    text = re.sub(
        r'<(?:div|p)[^>]*>[^<]*Dit Project Gutenberg eBoek[^<]*</(?:div|p)>',
        '',
        text,
        flags=re.DOTALL | re.IGNORECASE
    )
    # Generic: any remaining paragraph/div that mentions "Project Gutenberg License"
    text = re.sub(
        r'<(?:div|p)[^>]*>[^<]*Project Gutenberg Licen[sc][^<]*(?:<a[^>]*>[^<]*</a>[^<]*)*</(?:div|p)>',
        '',
        text,
        flags=re.DOTALL | re.IGNORECASE
    )
    # Catch-all: paragraphs containing "Project Gutenberg" with nested <a> tags
    text = re.sub(
        r'<p[^>]*>(?:(?!</p>).)*Project Gutenberg(?:(?!</p>).)*</p>',
        '',
        text,
        flags=re.DOTALL | re.IGNORECASE
    )

    return text.encode("utf-8")


def is_pg_license_file(content: bytes) -> bool:
    """Check if an XHTML file is purely PG license/boilerplate."""
    text = content.decode("utf-8", errors="replace")
    # Dedicated footer file
    if 'id="pg-footer"' in text and 'id="pg-end-separator"' in text:
        return True
    # File that is entirely PG license (no real content)
    if 'PROJECT GUTENBERG' in text.upper() and 'pg-footer-heading' in text:
        # Check if it has any real book content (non-PG paragraphs)
        stripped = re.sub(r'<[^>]+>', '', text)
        if 'Project Gutenberg' in stripped and stripped.count('Project Gutenberg') > 3:
            # Mostly PG content
            return True
    return False


def strip_pg_from_epub(epub_path: Path, output_path: Path):
    """Strip all PG boilerplate from an EPUB file."""
    with tempfile.TemporaryDirectory() as tmpdir:
        tmpdir = Path(tmpdir)

        # Extract
        with zipfile.ZipFile(epub_path, 'r') as zf:
            zf.extractall(tmpdir)

        # Find all XHTML files
        license_files = set()
        for xhtml_file in tmpdir.rglob("*.xhtml"):
            content = xhtml_file.read_bytes()
            if is_pg_license_file(content):
                license_files.add(xhtml_file.name)
                xhtml_file.unlink()
            else:
                stripped = strip_pg_from_xhtml(content)
                xhtml_file.write_bytes(stripped)

        # Also check .html and .htm files
        for ext in ("*.html", "*.htm"):
            for html_file in tmpdir.rglob(ext):
                content = html_file.read_bytes()
                if is_pg_license_file(content):
                    license_files.add(html_file.name)
                    html_file.unlink()
                else:
                    stripped = strip_pg_from_xhtml(content)
                    html_file.write_bytes(stripped)

        # Remove pgepub.css
        for css_file in tmpdir.rglob("pgepub.css"):
            css_file.unlink()

        # Remove wrap0000.xhtml (PG cover wrapper)
        for wrap_file in tmpdir.rglob("wrap0000.xhtml"):
            license_files.add(wrap_file.name)
            wrap_file.unlink()

        # Update OPF: remove references to deleted files
        for opf_file in tmpdir.rglob("*.opf"):
            content = opf_file.read_text(encoding="utf-8")
            # Remove manifest items pointing to deleted files
            for fname in license_files | {"pgepub.css", "wrap0000.xhtml"}:
                # Remove manifest item
                content = re.sub(
                    rf'<item[^>]*href="[^"]*{re.escape(fname)}"[^/]*/?>[\s]*',
                    '',
                    content
                )
                # Remove spine itemref
                content = re.sub(
                    rf'<itemref[^>]*idref="[^"]*"[^/]*/?>[\s]*',
                    lambda m: '' if any(f in content[:m.start()] for f in []) else m.group(),
                    content
                )
            # Simpler approach: remove itemrefs that reference non-existent items
            # First, collect all valid item ids
            item_ids = set(re.findall(r'<item[^>]*\bid="([^"]*)"', content))
            # Remove spine itemrefs that reference missing ids
            def filter_itemref(m):
                idref = re.search(r'idref="([^"]*)"', m.group())
                if idref and idref.group(1) not in item_ids:
                    return ''
                return m.group()
            content = re.sub(r'<itemref[^/]*/?>[\s]*', filter_itemref, content)
            opf_file.write_text(content, encoding="utf-8")

        # Update toc.xhtml: remove PG license nav entries
        for toc_file in tmpdir.rglob("toc.xhtml"):
            content = toc_file.read_text(encoding="utf-8")
            # Remove <li> entries linking to PG license/footer
            content = re.sub(
                r'<li[^>]*>\s*<a[^>]*>[^<]*PROJECT GUTENBERG[^<]*</a>\s*</li>',
                '',
                content,
                flags=re.IGNORECASE
            )
            # Remove <li> entries linking to deleted files
            for fname in license_files:
                content = re.sub(
                    rf'<li[^>]*>\s*<a[^>]*href="[^"]*{re.escape(fname)}[^"]*"[^>]*>.*?</a>\s*</li>',
                    '',
                    content,
                    flags=re.DOTALL
                )
            # Remove any remaining links to pg-footer-heading
            content = re.sub(
                r'<li[^>]*>\s*<a[^>]*#pg-footer-heading[^>]*>.*?</a>\s*</li>',
                '',
                content,
                flags=re.DOTALL
            )
            toc_file.write_text(content, encoding="utf-8")

        # Update NCX: remove references to deleted files and PG metadata
        for ncx_file in tmpdir.rglob("*.ncx"):
            content = ncx_file.read_text(encoding="utf-8")
            for fname in license_files | {"wrap0000.xhtml"}:
                # Remove navPoint entries pointing to deleted files
                content = re.sub(
                    rf'<navPoint[^>]*>[\s\S]*?<content\s+src="[^"]*{re.escape(fname)}[^"]*"[^/]*/>[\s\S]*?</navPoint>',
                    '',
                    content
                )
            # Remove PG generator meta in NCX
            content = re.sub(
                r'<meta\s+name="dtb:generator"\s+content="Ebookmaker[^"]*by Project Gutenberg"[^/]*/?>',
                '',
                content
            )
            # Remove navPoints linking to pg-footer-heading
            content = re.sub(
                r'<navPoint[^>]*>[\s\S]*?pg-footer-heading[\s\S]*?</navPoint>',
                '',
                content
            )
            ncx_file.write_text(content, encoding="utf-8")

        # Rebuild EPUB
        with zipfile.ZipFile(output_path, 'w', zipfile.ZIP_DEFLATED) as zf:
            # mimetype must be first and uncompressed
            mimetype_path = tmpdir / "mimetype"
            if mimetype_path.exists():
                zf.write(mimetype_path, "mimetype", compress_type=zipfile.ZIP_STORED)

            for file_path in sorted(tmpdir.rglob("*")):
                if file_path.is_file() and file_path.name != "mimetype":
                    arcname = str(file_path.relative_to(tmpdir))
                    zf.write(file_path, arcname)


def download_book(book_id, url, filename, lang):
    """Download and strip a single book."""
    output_dir = DATA_DIR / lang
    output_path = output_dir / filename
    tmp_path = output_dir / f".tmp_{filename}"

    print(f"  Downloading {filename}...")
    result = subprocess.run(
        ["curl", "-sL", "-o", str(tmp_path), url],
        capture_output=True, text=True
    )
    if result.returncode != 0:
        print(f"  ERROR downloading {filename}: {result.stderr}")
        return False

    # Verify it's a valid ZIP/EPUB
    if not zipfile.is_zipfile(tmp_path):
        print(f"  ERROR: {filename} is not a valid EPUB")
        tmp_path.unlink()
        return False

    print(f"  Stripping PG boilerplate from {filename}...")
    try:
        strip_pg_from_epub(tmp_path, output_path)
        tmp_path.unlink()
        size_kb = output_path.stat().st_size / 1024
        print(f"  OK: {filename} ({size_kb:.0f} KB)")
        return True
    except Exception as e:
        print(f"  ERROR stripping {filename}: {e}")
        if tmp_path.exists():
            tmp_path.unlink()
        return False


def main():
    success = 0
    failed = 0

    for book_id, url, filename, lang in BOOKS:
        lang_name = {"nl": "Dutch", "it": "Italian", "fr": "French", "de": "German", "es": "Spanish"}[lang]
        print(f"\n[{lang_name}] {filename}")
        if download_book(book_id, url, filename, lang):
            success += 1
        else:
            failed += 1

    print(f"\n{'='*60}")
    print(f"Done: {success} succeeded, {failed} failed")


if __name__ == "__main__":
    main()
