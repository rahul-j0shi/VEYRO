#!/usr/bin/env python3
"""Fill the triage JD cache for NOFETCH rows using career-ops' browser extractor.

`node fetch-jd.mjs` cannot read JS-only pages (Wellfound, Darwinbox, IBM, ...).
This runs `node browser-extract.mjs <url>` for every NOFETCH url in
data/triage/results.tsv and writes the text to data/triage/jd/<hash>.md, the
cache triage_batch.py reads. Then run:
  python3 outreach/triage_batch.py --retry-nofetch --limit 2000

Must run outside the Claude Code sandbox (the extractor's local egress proxy
cannot open there).
"""
import csv
import hashlib
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3] / "profile"  # VEYRO data root
CODE = Path(__file__).resolve().parents[3] / "vendor" / "career-ops"
RESULTS = ROOT / "data" / "triage" / "results.tsv"
JD = ROOT / "data" / "triage" / "jd"


def extract(url):
    path = JD / (hashlib.sha1(url.encode()).hexdigest()[:16] + ".md")
    if path.exists() and len(path.read_text()) >= 200:
        return url, "cached"
    try:
        p = subprocess.run(["node", "browser-extract.mjs", url, "--timeout", "30000"], cwd=CODE,
                           capture_output=True, text=True, timeout=120)
        d = json.loads(p.stdout or "{}")
    except Exception as e:
        return url, f"error {e.__class__.__name__}"
    text = d.get("text") or ""
    if len(text) < 200:
        return url, d.get("error", "empty")[:80]
    path.write_text(f"{d.get('title') or ''}\n\n{text}")
    return url, f"ok {len(text)}"


def main():
    with RESULTS.open() as f:
        last = {r["url"]: r["verdict"] for r in csv.DictReader(f, delimiter="\t")}
    todo = [u for u, v in last.items() if v == "NOFETCH"]
    print(f"{len(todo)} NOFETCH urls", file=sys.stderr, flush=True)
    ok = 0
    with ThreadPoolExecutor(3) as ex:
        for i, (url, status) in enumerate(ex.map(extract, todo), 1):
            ok += status.startswith(("ok", "cached"))
            print(f"[{i}/{len(todo)}] {status} | {url[:90]}", file=sys.stderr, flush=True)
    print(f"filled {ok}/{len(todo)}", file=sys.stderr)


if __name__ == "__main__":
    main()
