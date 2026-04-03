#!/usr/bin/env python3
"""
Generate word frequency JSON files for 5 languages from Hermit Dave's FrequencyWords
(OpenSubtitles 2018, CC BY-SA 4.0).

Output: webapp/public/data/freq-{lang}.json
Format: {"word":1,"another":2,...} — compact JSON, word → rank, top 5000 valid words
"""

import json
import re
import sys
import urllib.request
from pathlib import Path

BASE_URL = "https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/{lang}/{lang}_50k.txt"

# Single-character whitelists per language
SINGLE_CHAR_WHITELIST = {
    "nl": set("unk"),
    "de": set("sno"),
    "es": set("ayoeiу"),  # standard vowels + y
    "fr": set(["a", "y", "à", "â", "ô"]),
    "it": set(["e", "a", "è", "i", "o", "é"]),
}

# Stricter es whitelist (only a, y, o, e, i, u)
SINGLE_CHAR_WHITELIST["es"] = {"a", "y", "o", "e", "i", "u"}

LANGUAGES = ["nl", "de", "es", "fr", "it"]
TOP_N = 5000

# Pattern matching characters that indicate junk entries
JUNK_PATTERN = re.compile(r'[\d.\u2026/:@\\]')


def has_letter(word: str) -> bool:
    return any(c.isalpha() for c in word)


def is_valid(word: str, lang: str) -> bool:
    # Must contain at least one letter
    if not has_letter(word):
        return False
    # Reject entries with junk characters
    if JUNK_PATTERN.search(word):
        return False
    # Single-character words: only allow whitelisted ones
    if len(word) == 1:
        whitelist = SINGLE_CHAR_WHITELIST.get(lang, set())
        return word in whitelist
    return True


def download_and_clean(lang: str) -> dict:
    url = BASE_URL.format(lang=lang)
    print(f"  Downloading {url} ...", flush=True)

    req = urllib.request.Request(url, headers={"User-Agent": "linea-freq-script/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        raw = resp.read().decode("utf-8")

    lines = raw.splitlines()
    result = {}
    rank = 1

    for line in lines:
        line = line.strip()
        if not line:
            continue
        parts = line.split()
        if len(parts) < 1:
            continue
        word = parts[0].lower()

        if not is_valid(word, lang):
            continue

        result[word] = rank
        rank += 1

        if rank > TOP_N:
            break

    return result


def main():
    script_dir = Path(__file__).parent
    output_dir = script_dir.parent / "webapp" / "public" / "data"
    output_dir.mkdir(parents=True, exist_ok=True)

    for lang in LANGUAGES:
        print(f"\n[{lang}] Processing...", flush=True)
        try:
            freq = download_and_clean(lang)
            out_path = output_dir / f"freq-{lang}.json"
            with open(out_path, "w", encoding="utf-8") as f:
                json.dump(freq, f, ensure_ascii=False, separators=(",", ":"))
            size_kb = out_path.stat().st_size / 1024
            print(f"  -> {out_path.name}: {len(freq)} words, {size_kb:.1f} KB", flush=True)
        except Exception as e:
            print(f"  ERROR for {lang}: {e}", file=sys.stderr)
            sys.exit(1)

    print("\nDone.")


if __name__ == "__main__":
    main()
