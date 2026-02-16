"""
Load test for RunPod serverless endpoint.
Sends concurrent translation requests, measures response times, and estimates cost.

Usage:
  uv run python loadtest.py --endpoint http://localhost:8000 --concurrency 2
  uv run python loadtest.py --endpoint https://xyz.api.runpod.ai --api-key <key> --concurrency 10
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

# ~300 word Dutch text (realistic book page from "Max Havelaar" by Multatuli)
DUTCH_PAYLOAD = (
    "Het was een koude winterochtend toen ik voor het eerst de stad binnenreed. "
    "De straten waren bedekt met een dunne laag sneeuw, en de huizen stonden er "
    "stil en somber bij in het grijze ochtendlicht. Hier en daar brandde al een "
    "lamp achter de ramen, en de rook steeg langzaam op uit de schoorstenen. "
    "Ik had de hele nacht gereisd en was moe tot op het bot, maar er was iets "
    "aan deze plek dat me wakker hield. Misschien was het de belofte van een "
    "nieuw begin, of misschien de angst voor wat komen zou.\n\n"
    "De koetsier bracht me naar een klein hotel aan de gracht. Het was een oud "
    "gebouw met smalle ramen en een scheef dak, maar het zag er schoon en "
    "verzorgd uit. De eigenaar, een kleine man met een rood gezicht en "
    "vriendelijke ogen, begroette me bij de deur. Hij nam mijn koffer aan en "
    "leidde me naar boven, naar een kamer die uitkeek over het water. Vanuit "
    "het raam kon ik de boten zien die langzaam over de gracht gleden, beladen "
    "met goederen voor de markt.\n\n"
    "Ik waste me en trok schone kleren aan, en ging toen naar beneden voor het "
    "ontbijt. In de gelagkamer zaten al enkele gasten. Een oude heer las de "
    "krant bij het raam, en twee jonge vrouwen praatten zachtjes met elkaar aan "
    "een tafeltje in de hoek. De geur van vers brood en sterke koffie vulde de "
    "ruimte, en ik voelde me voor het eerst in dagen weer een beetje thuis. "
    "Na het eten besloot ik de stad te verkennen. Ik liep langs de grachten, "
    "over de bruggen, door de smalle steegjes waar de winkels hun waren "
    "uitstallen. Overal was bedrijvigheid. Handelaren riepen hun prijzen, "
    "kinderen renden lachend over het plein, en ergens in de verte sloeg een "
    "kerkklok het uur. Dit was Amsterdam, de stad van mogelijkheden, en ik was "
    "vastbesloten hier mijn geluk te vinden."
)


def parse_args():
    parser = argparse.ArgumentParser(description="Load test RunPod translation endpoint")
    parser.add_argument(
        "--endpoint",
        default="http://localhost:8000",
        help="RunPod endpoint URL (default: http://localhost:8000)",
    )
    parser.add_argument(
        "--api-key",
        default=os.getenv("RUNPOD_API_KEY", ""),
        help="RunPod API key (default: RUNPOD_API_KEY env var)",
    )
    parser.add_argument(
        "--concurrency",
        type=int,
        default=10,
        help="Simultaneous requests per round (default: 10)",
    )
    parser.add_argument(
        "--rounds",
        type=int,
        default=1,
        help="Number of rounds (default: 1). Total requests = concurrency x rounds",
    )
    parser.add_argument(
        "--output", "-o",
        default=None,
        help="Output file path (writes to file AND stdout)",
    )
    return parser.parse_args()


class Tee:
    """Write to both stdout and a file."""

    def __init__(self, filepath: str):
        self.file = open(filepath, "w")
        self.stdout = sys.stdout

    def write(self, data):
        self.stdout.write(data)
        self.file.write(data)

    def flush(self):
        self.stdout.flush()
        self.file.flush()

    def close(self):
        self.file.close()


async def send_request(
    client: httpx.AsyncClient,
    endpoint: str,
    headers: dict,
    request_num: int,
) -> dict:
    """Send a single translation request and collect metrics."""
    url = f"{endpoint.rstrip('/')}/translate-paragraph"
    payload = {
        "text": DUTCH_PAYLOAD,
        "source_lang": "nl",
        "target_lang": "en",
        "skip_alignment": False,
    }

    start = time.perf_counter()
    try:
        resp = await client.post(url, json=payload, headers=headers, timeout=120.0)
        wall_time = time.perf_counter() - start

        result = {
            "request_num": request_num,
            "status": resp.status_code,
            "wall_time": wall_time,
            "llm_ms": 0.0,
            "alignment_ms": 0.0,
            "server_total_ms": 0.0,
            "error": None,
        }

        if resp.status_code == 200:
            data = resp.json()
            timing = data.get("timing", {})
            result["llm_ms"] = timing.get("llm_ms", 0.0)
            result["alignment_ms"] = timing.get("alignment_ms", 0.0)
            result["server_total_ms"] = timing.get("total_ms", 0.0)
        else:
            result["error"] = resp.text[:200]

        return result

    except Exception as e:
        wall_time = time.perf_counter() - start
        return {
            "request_num": request_num,
            "status": 0,
            "wall_time": wall_time,
            "llm_ms": 0.0,
            "alignment_ms": 0.0,
            "server_total_ms": 0.0,
            "error": str(e)[:200],
        }


def percentile(data: list[float], p: float) -> float:
    """Calculate percentile from sorted data."""
    if not data:
        return 0.0
    k = (len(data) - 1) * (p / 100.0)
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return data[int(k)]
    return data[f] * (c - k) + data[c] * (k - f)


async def main():
    args = parse_args()
    total_requests = args.concurrency * args.rounds
    word_count = len(DUTCH_PAYLOAD.split())

    # Auto-generate output filename if not specified
    output_path = args.output
    if output_path is None:
        ts = datetime.now().strftime("%Y%m%d_%H%M%S")
        output_path = f"loadtest_{ts}.txt"

    tee = Tee(output_path)
    sys.stdout = tee

    print("RunPod Load Test")
    print("================")
    print(f"Endpoint: {args.endpoint}")
    print(f"Concurrency: {args.concurrency}  |  Rounds: {args.rounds}  |  Total: {total_requests} requests")
    print(f"Payload: ~{word_count} words, full translation + alignment")
    print()

    headers = {"Content-Type": "application/json"}
    if args.api_key:
        headers["Authorization"] = f"Bearer {args.api_key}"

    all_results = []
    overall_start = time.perf_counter()

    async with httpx.AsyncClient() as client:
        for round_num in range(1, args.rounds + 1):
            print(f"Sending round {round_num}/{args.rounds}...")

            tasks = [
                send_request(client, args.endpoint, headers, i + 1)
                for i in range(args.concurrency)
            ]
            results = await asyncio.gather(*tasks)

            for r in sorted(results, key=lambda x: x["request_num"]):
                status = r["status"]
                wall = r["wall_time"]
                if status == 200:
                    llm = r["llm_ms"] / 1000
                    align = r["alignment_ms"] / 1000
                    server = r["server_total_ms"] / 1000
                    print(f"  [{r['request_num']}/{args.concurrency}] {status}  {wall:.2f}s (LLM: {llm:.1f}s  Align: {align:.1f}s  Server: {server:.1f}s)")
                else:
                    err = r["error"] or "unknown error"
                    print(f"  [{r['request_num']}/{args.concurrency}] {status}  {wall:.2f}s  ERROR: {err}")

            all_results.extend(results)
            print()

    overall_wall = time.perf_counter() - overall_start

    # Compute statistics
    succeeded = [r for r in all_results if r["status"] == 200]
    failed = [r for r in all_results if r["status"] != 200]
    wall_times = sorted([r["wall_time"] for r in succeeded])

    print("Results")
    print("=======")
    print(f"Requests: {len(all_results)} sent, {len(succeeded)} succeeded, {len(failed)} failed")
    print(f"Wall-clock time: {overall_wall:.2f}s")
    print()

    if wall_times:
        print("Response Times (wall-clock):")
        print(f"  Min:    {wall_times[0]:.2f}s")
        print(f"  Median: {percentile(wall_times, 50):.2f}s")
        print(f"  P95:    {percentile(wall_times, 95):.2f}s")
        print(f"  P99:    {percentile(wall_times, 99):.2f}s")
        print(f"  Max:    {wall_times[-1]:.2f}s")
        throughput = len(succeeded) / overall_wall if overall_wall > 0 else 0
        print(f"Throughput: {throughput:.1f} req/s")
        print()

    if succeeded:
        avg_llm = statistics.mean(r["llm_ms"] for r in succeeded) / 1000
        avg_align = statistics.mean(r["alignment_ms"] for r in succeeded) / 1000
        avg_total = statistics.mean(r["server_total_ms"] for r in succeeded) / 1000

        print("Server-Reported Compute:")
        print(f"  Avg LLM time:       {avg_llm:.2f}s")
        print(f"  Avg alignment time: {avg_align:.2f}s")
        print(f"  Avg total time:     {avg_total:.2f}s")
        print()

        # Cost estimation: RunPod CPU3 4vCPU/8GB = $0.000040/s
        rate_per_sec = 0.000040
        # RunPod bills per-second rounded up per worker
        total_compute_s = sum(math.ceil(r["server_total_ms"] / 1000) for r in succeeded)
        total_cost = total_compute_s * rate_per_sec
        cost_per_req = total_cost / len(succeeded)

        print(f"Cost Estimate (CPU3 4vCPU/8GB @ ${rate_per_sec}/s)")
        print("=" * 45)
        print(f"Total server compute: {total_compute_s:.0f}s")
        print(f"Estimated cost this test: ${total_cost:.4f}")
        print(f"Cost per request (avg): ${cost_per_req:.5f}")
        print(f"Projected per 1000 requests: ${cost_per_req * 1000:.2f}")

    if failed:
        print()
        print("Errors:")
        for r in failed:
            print(f"  Request {r['request_num']}: status={r['status']}  {r['error']}")

    # Restore stdout and close file
    sys.stdout = tee.stdout
    tee.close()
    print(f"\nResults saved to: {output_path}")


if __name__ == "__main__":
    asyncio.run(main())
