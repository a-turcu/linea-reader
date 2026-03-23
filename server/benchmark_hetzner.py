"""
Stress test for Hetzner alignment server.
Sends concurrent align-sentences requests to measure throughput and latency.

Usage:
  uv run python benchmark_hetzner.py
  uv run python benchmark_hetzner.py --concurrency 10 --rounds 3
"""

import argparse
import asyncio
import math
import os
import statistics
import sys
import time
from datetime import datetime

import httpx

ENDPOINT = os.getenv("HETZNER_SERVER_URL", "http://204.168.162.105")

# Pre-translated sentence pairs from Het Diner ch.30 (realistic page)
SENTENCES = [
    {"original": "Ik weet niet of er toen al leerlingen zijn gaan klagen, of het via de ouders bij de rector terechtgekomen is, of pas later.",
     "translation": "I don't know if students had already started complaining at that point, or if it reached the rector through the parents, or only later.",
     "src_tokens": ["Ik", "weet", "niet", "of", "er", "toen", "al", "leerlingen", "zijn", "gaan", "klagen", "of", "het", "via", "de", "ouders", "bij", "de", "rector", "terechtgekomen", "is", "of", "pas", "later"],
     "tgt_tokens": ["I", "don't", "know", "if", "students", "had", "already", "started", "complaining", "at", "that", "point", "or", "if", "it", "reached", "the", "rector", "through", "the", "parents", "or", "only", "later"]},
    {"original": "Hoe het ook zij, op zekere dag werd ik in de rectorkamer ontboden.",
     "translation": "However, one day I was summoned to the rector's office.",
     "src_tokens": ["Hoe", "het", "ook", "zij", "op", "zekere", "dag", "werd", "ik", "in", "de", "rectorkamer", "ontboden"],
     "tgt_tokens": ["However", "one", "day", "I", "was", "summoned", "to", "the", "rector's", "office"]},
    {"original": "De rector was er zo een die je vandaag de dag nog zelden ziet: een hoofd met een zijscheiding boven een bruin pak met visgraatmotieven.",
     "translation": "The rector was one of those people you rarely see these days: a head with a side parting above a brown suit with herringbone patterns.",
     "src_tokens": ["De", "rector", "was", "er", "zo", "een", "die", "je", "vandaag", "de", "dag", "nog", "zelden", "ziet", "een", "hoofd", "met", "een", "zijscheiding", "boven", "een", "bruin", "pak", "met", "visgraatmotieven"],
     "tgt_tokens": ["The", "rector", "was", "one", "of", "those", "people", "you", "rarely", "see", "these", "days", "a", "head", "with", "a", "side", "parting", "above", "a", "brown", "suit", "with", "herringbone", "patterns"]},
    {"original": "'Er zijn mij wat klachten ter ore gekomen aangaande de invulling van de geschiedenislessen,' zei hij.",
     "translation": "'I've heard some complaints about the way you're teaching history,' he said.",
     "src_tokens": ["Er", "zijn", "mij", "wat", "klachten", "ter", "ore", "gekomen", "aangaande", "de", "invulling", "van", "de", "geschiedenislessen", "zei", "hij"],
     "tgt_tokens": ["I've", "heard", "some", "complaints", "about", "the", "way", "you're", "teaching", "history", "he", "said"]},
    {"original": "'Van wie?'",
     "translation": "'From whom?'",
     "src_tokens": ["Van", "wie"],
     "tgt_tokens": ["From", "whom"]},
    {"original": "De rector keek mij aan. Achter zijn hoofd hing een schoolplaat van Nederland met alle dertien provincies.",
     "translation": "The rector looked at me, with a school map of the Netherlands with all thirteen provinces hanging behind his head.",
     "src_tokens": ["De", "rector", "keek", "mij", "aan", "Achter", "zijn", "hoofd", "hing", "een", "schoolplaat", "van", "Nederland", "met", "alle", "dertien", "provincies"],
     "tgt_tokens": ["The", "rector", "looked", "at", "me", "with", "a", "school", "map", "of", "the", "Netherlands", "with", "all", "thirteen", "provinces", "hanging", "behind", "his", "head"]},
    {"original": "'Dat is even niet zo van belang,' zei hij. 'Waar het om gaat is -'",
     "translation": "'That's not important right now,' he said, 'what matters is -'",
     "src_tokens": ["Dat", "is", "even", "niet", "zo", "van", "belang", "zei", "hij", "Waar", "het", "om", "gaat", "is"],
     "tgt_tokens": ["That's", "not", "important", "right", "now", "he", "said", "what", "matters", "is"]},
    {"original": "'Het is wel van belang. Komen die klachten van ouders of van de leerlingen zelf?'",
     "translation": "'It is important, though. Are the complaints from parents or from the students themselves?'",
     "src_tokens": ["Het", "is", "wel", "van", "belang", "Komen", "die", "klachten", "van", "ouders", "of", "van", "de", "leerlingen", "zelf"],
     "tgt_tokens": ["It", "is", "important", "though", "Are", "the", "complaints", "from", "parents", "or", "from", "the", "students", "themselves"]},
    {"original": "Ik leunde achterover, ik probeerde althans achterover te leunen maar het was een harde rechte stoel die niet meegaf.",
     "translation": "I leaned back, or at least I tried to, but it was a hard, straight chair that didn't give.",
     "src_tokens": ["Ik", "leunde", "achterover", "ik", "probeerde", "althans", "achterover", "te", "leunen", "maar", "het", "was", "een", "harde", "rechte", "stoel", "die", "niet", "meegaf"],
     "tgt_tokens": ["I", "leaned", "back", "or", "at", "least", "I", "tried", "to", "but", "it", "was", "a", "hard", "straight", "chair", "that", "didn't", "give"]},
    {"original": "'Je zou je nogal laatdunkend over die slachtoffers hebben uitgelaten,' zei de rector.",
     "translation": "'You allegedly spoke about those victims in a rather disdainful manner,' said the rector.",
     "src_tokens": ["Je", "zou", "je", "nogal", "laatdunkend", "over", "die", "slachtoffers", "hebben", "uitgelaten", "zei", "de", "rector"],
     "tgt_tokens": ["You", "allegedly", "spoke", "about", "those", "victims", "in", "a", "rather", "disdainful", "manner", "said", "the", "rector"]},
    {"original": "'Zo heb ik het nooit gezegd. Ik heb alleen maar gezegd dat niet alle slachtoffers automatisch onschuldige slachtoffers zijn.'",
     "translation": "'I never said that. I only said that not all victims are automatically innocent victims.'",
     "src_tokens": ["Zo", "heb", "ik", "het", "nooit", "gezegd", "Ik", "heb", "alleen", "maar", "gezegd", "dat", "niet", "alle", "slachtoffers", "automatisch", "onschuldige", "slachtoffers", "zijn"],
     "tgt_tokens": ["I", "never", "said", "that", "I", "only", "said", "that", "not", "all", "victims", "are", "automatically", "innocent", "victims"]},
    {"original": "De rector keek op een papiertje dat hij voor zijn neus had liggen.",
     "translation": "The rector looked at a piece of paper that was lying in front of him.",
     "src_tokens": ["De", "rector", "keek", "op", "een", "papiertje", "dat", "hij", "voor", "zijn", "neus", "had", "liggen"],
     "tgt_tokens": ["The", "rector", "looked", "at", "a", "piece", "of", "paper", "that", "was", "lying", "in", "front", "of", "him"]},
    {"original": "'Hier staat...' begon hij, maar toen schudde hij zijn hoofd, zette zijn bril af en kneep met duim en wijsvinger in de brug van zijn neus.",
     "translation": "'It says here...' he began, but then he shook his head, took off his glasses and pinched the bridge of his nose with his thumb and forefinger.",
     "src_tokens": ["Hier", "staat", "begon", "hij", "maar", "toen", "schudde", "hij", "zijn", "hoofd", "zette", "zijn", "bril", "af", "en", "kneep", "met", "duim", "en", "wijsvinger", "in", "de", "brug", "van", "zijn", "neus"],
     "tgt_tokens": ["It", "says", "here", "he", "began", "but", "then", "he", "shook", "his", "head", "took", "off", "his", "glasses", "and", "pinched", "the", "bridge", "of", "his", "nose", "with", "his", "thumb", "and", "forefinger"]},
    {"original": "'Je moet begrijpen, Paul, dit zijn inderdaad ouders die klagen. Ouders klagen altijd.'",
     "translation": "'You have to understand, Paul, these are indeed parents who complain. Parents always complain.'",
     "src_tokens": ["Je", "moet", "begrijpen", "Paul", "dit", "zijn", "inderdaad", "ouders", "die", "klagen", "Ouders", "klagen", "altijd"],
     "tgt_tokens": ["You", "have", "to", "understand", "Paul", "these", "are", "indeed", "parents", "who", "complain", "Parents", "always", "complain"]},
    {"original": "Ik voelde me plotseling heel alleen.",
     "translation": "I suddenly felt very alone.",
     "src_tokens": ["Ik", "voelde", "me", "plotseling", "heel", "alleen"],
     "tgt_tokens": ["I", "suddenly", "felt", "very", "alone"]},
]


def percentile(data: list[float], p: float) -> float:
    if not data:
        return 0.0
    k = (len(data) - 1) * (p / 100.0)
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return data[int(k)]
    return data[f] * (c - k) + data[c] * (k - f)


async def send_alignment_request(
    client: httpx.AsyncClient,
    endpoint: str,
    request_num: int,
) -> dict:
    url = f"{endpoint.rstrip('/')}/align-sentences"
    payload = {
        "sentences": SENTENCES,
        "source_lang": "nl",
        "target_lang": "en",
        "book_title": "Het Diner (stress test)",
        "page_number": request_num,
    }

    start = time.perf_counter()
    try:
        resp = await client.post(url, json=payload, timeout=60.0)
        wall_time = time.perf_counter() - start

        result = {
            "request_num": request_num,
            "status": resp.status_code,
            "wall_time": wall_time,
            "alignment_ms": 0.0,
            "error": None,
        }

        if resp.status_code == 200:
            data = resp.json()
            timing = data.get("timing", {})
            result["alignment_ms"] = timing.get("alignment_ms", 0.0)
            result["num_alignments"] = len(data.get("alignments", []))
        else:
            result["error"] = resp.text[:200]

        return result
    except Exception as e:
        return {
            "request_num": request_num,
            "status": 0,
            "wall_time": time.perf_counter() - start,
            "alignment_ms": 0.0,
            "error": str(e)[:200],
        }


async def main():
    parser = argparse.ArgumentParser(description="Stress test Hetzner alignment server")
    parser.add_argument("--endpoint", default=ENDPOINT)
    parser.add_argument("--concurrency", type=int, default=5, help="Simultaneous requests per round")
    parser.add_argument("--rounds", type=int, default=3, help="Number of rounds")
    args = parser.parse_args()

    total = args.concurrency * args.rounds

    print(f"Hetzner Alignment Stress Test")
    print(f"=============================")
    print(f"Endpoint: {args.endpoint}")
    print(f"Concurrency: {args.concurrency}  |  Rounds: {args.rounds}  |  Total: {total} requests")
    print(f"Payload: {len(SENTENCES)} sentences per request")
    print()

    all_results = []
    overall_start = time.perf_counter()

    async with httpx.AsyncClient() as client:
        for round_num in range(1, args.rounds + 1):
            print(f"Round {round_num}/{args.rounds} ({args.concurrency} concurrent)...")

            tasks = [
                send_alignment_request(client, args.endpoint, (round_num - 1) * args.concurrency + i + 1)
                for i in range(args.concurrency)
            ]
            results = await asyncio.gather(*tasks)

            for r in sorted(results, key=lambda x: x["request_num"]):
                if r["status"] == 200:
                    print(f"  [{r['request_num']:2d}] {r['status']}  {r['wall_time']:.2f}s  (server: {r['alignment_ms']:.0f}ms, {r.get('num_alignments', 0)} alignments)")
                else:
                    print(f"  [{r['request_num']:2d}] {r['status']}  {r['wall_time']:.2f}s  ERROR: {r['error']}")

            all_results.extend(results)
            print()

    overall_wall = time.perf_counter() - overall_start

    succeeded = [r for r in all_results if r["status"] == 200]
    failed = [r for r in all_results if r["status"] != 200]
    wall_times = sorted([r["wall_time"] for r in succeeded])

    print("=" * 50)
    print("RESULTS")
    print("=" * 50)
    print(f"Requests: {len(all_results)} sent, {len(succeeded)} OK, {len(failed)} failed")
    print(f"Total wall time: {overall_wall:.2f}s")
    print()

    if wall_times:
        print("Response Times (client-side wall clock):")
        print(f"  Min:    {wall_times[0]:.2f}s")
        print(f"  Median: {percentile(wall_times, 50):.2f}s")
        print(f"  P95:    {percentile(wall_times, 95):.2f}s")
        print(f"  Max:    {wall_times[-1]:.2f}s")
        print(f"  Throughput: {len(succeeded) / overall_wall:.1f} req/s")
        print(f"  Pages/min:  {len(succeeded) / overall_wall * 60:.0f}")
        print()

    if succeeded:
        avg_server = statistics.mean(r["alignment_ms"] for r in succeeded)
        print(f"Server-reported alignment time (avg): {avg_server:.0f}ms")
        print()

    if failed:
        print("Errors:")
        for r in failed:
            print(f"  Request {r['request_num']}: status={r['status']}  {r['error']}")


if __name__ == "__main__":
    asyncio.run(main())
