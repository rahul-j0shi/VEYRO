#!/usr/bin/env python3
"""Export every YC company from YC's public company API to XLSX.

Source: https://api.ycombinator.com/v0.1/companies (public, no auth; the same
API career-ops uses in seeds/vc-portfolios.mjs). The API pages server-side
(25 per page) and reports totalPages, so we walk until the last page.

Each page is cached under data/yc/pages/ so a re-run resumes instead of
refetching; pass --fresh to ignore the cache.

Usage:
  python3 outreach/yc_companies.py --max-pages 5     # test run
  python3 outreach/yc_companies.py                   # everything
"""
import argparse
import json
import sys
import time
import urllib.request
from pathlib import Path

from openpyxl import Workbook
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter

API = "https://api.ycombinator.com/v0.1/companies?page={}"
ROOT = Path(__file__).resolve().parents[3] / "profile"  # VEYRO data root
CODE = Path(__file__).resolve().parents[3] / "vendor" / "career-ops"
OUT_DIR = ROOT / "data" / "yc"
CACHE = OUT_DIR / "pages"
UA = "career-ops-yc-export/1.0 (personal job search)"

COLUMNS = [
    ("id", "YC ID"),
    ("name", "Company"),
    ("batch", "Batch"),
    ("status", "Status"),
    ("oneLiner", "One-liner"),
    ("longDescription", "Description"),
    ("website", "Website"),
    ("url", "YC page"),
    ("teamSize", "Team size"),
    ("industries", "Industries"),
    ("tags", "Tags"),
    ("regions", "Regions"),
    ("locations", "Locations"),
    ("badges", "Badges"),
    ("slug", "Slug"),
]


def fetch_page(page, fresh, delay):
    path = CACHE / f"{page:04d}.json"
    if path.exists() and not fresh:
        return json.loads(path.read_text())
    req = urllib.request.Request(API.format(page), headers={"User-Agent": UA, "Accept": "application/json"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                data = json.load(r)
            path.write_text(json.dumps(data))
            time.sleep(delay)
            return data
        except Exception as e:  # network blip or 429: back off and retry
            wait = 2 ** attempt * 2
            print(f"  page {page}: {e}; retrying in {wait}s", file=sys.stderr)
            time.sleep(wait)
    raise RuntimeError(f"page {page} failed after retries")


def cell(v):
    if isinstance(v, list):
        return ", ".join(str(x) for x in v)
    if isinstance(v, str):
        return ILLEGAL_CHARACTERS_RE.sub("", v.replace("\r\n", "\n")).strip()
    return v


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--max-pages", type=int, default=0, help="stop after N pages (0 = all)")
    ap.add_argument("--delay", type=float, default=0.5, help="seconds between live requests")
    ap.add_argument("--fresh", action="store_true", help="ignore cached pages")
    ap.add_argument("--out", default=str(OUT_DIR / "yc_companies.xlsx"))
    a = ap.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)

    companies, seen, page, total = [], set(), 1, None
    while True:
        data = fetch_page(page, a.fresh, a.delay)
        total = data.get("totalPages") or total
        batch = data.get("companies") or []
        if not batch:
            if page == 1:
                sys.exit("page 1 returned no companies: the API shape probably changed")
            break
        for c in batch:
            if c.get("id") not in seen:
                seen.add(c.get("id"))
                companies.append(c)
        print(f"page {page}/{total}: {len(batch)} companies (total {len(companies)})", file=sys.stderr)
        if (a.max_pages and page >= a.max_pages) or (total and page >= total):
            break
        page += 1

    wb = Workbook()
    ws = wb.active
    ws.title = "Companies"
    ws.append([h for _, h in COLUMNS])
    for c in ws[1]:
        c.font = Font(bold=True)
    for c in companies:
        ws.append([cell(c.get(k)) for k, _ in COLUMNS])
    widths = {"Company": 28, "One-liner": 60, "Description": 80, "Website": 32, "YC page": 45}
    for i, (_, h) in enumerate(COLUMNS, 1):
        ws.column_dimensions[get_column_letter(i)].width = widths.get(h, 16)
    ws.freeze_panes = "B2"
    ws.auto_filter.ref = ws.dimensions
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    wb.save(a.out)
    print(f"wrote {len(companies)} companies from {page} pages (API reports {total}) -> {a.out}", file=sys.stderr)


if __name__ == "__main__":
    main()
