#!/usr/bin/env python3
"""Build data/must-apply.xlsx from triage results across every source.

Sheets:
  Must Apply  PASS verdicts, India first, then remote, then abroad; score desc
  Maybe       MARGINAL verdicts
  Second look FAIL 2.5-2.9 in India/remote (often a 3-4 year minimum Haiku over-penalised)
  Unread      NOFETCH rows (JD unreadable even in a browser): open by hand
For YC companies, founders (name, title, LinkedIn) come from data/yc/company_pages.
"""
import csv
import json
import re
from pathlib import Path
from urllib.parse import urlparse

from openpyxl import Workbook
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter

ROOT = Path(__file__).resolve().parents[3] / "profile"  # VEYRO data root
CODE = Path(__file__).resolve().parents[3] / "vendor" / "career-ops"
RESULTS = ROOT / "data" / "triage" / "results.tsv"
PIPE = ROOT / "data" / "pipeline.md"
OUT = ROOT / "data" / "must-apply.xlsx"
INDIA = re.compile(r"india|bengaluru|bangalore|gurugram|gurgaon|noida|delhi|mumbai|pune|hyderabad|chennai|kolkata|\bIN\b", re.I)
REMOTE = re.compile(r"remote|anywhere|worldwide", re.I)


def source(url):
    host = urlparse(url).netloc.lower()
    if "ycombinator.com" in host and "news." not in host:
        return "YC"
    if "news.ycombinator" in host:
        return "Hacker News"
    for k, v in {"wellfound": "Wellfound", "greenhouse": "Greenhouse", "lever.co": "Lever", "ashbyhq": "Ashby",
                 "workable": "Workable", "getro": "VC board", "consider": "VC board", "smartrecruiters": "SmartRecruiters",
                 "darwinbox": "Darwinbox", "myworkdayjobs": "Workday", "startup.jobs": "startup.jobs"}.items():
        if k in host:
            return v
    return host.replace("www.", "")


def yc_founders():
    out = {}
    for p in (ROOT / "data" / "yc" / "company_pages").glob("*.json"):
        comp = json.loads(p.read_text()).get("company") or {}
        fs = comp.get("founders") or []
        if comp.get("name") and fs:
            out[comp["name"].lower()] = "; ".join(
                f"{f.get('full_name')} ({f.get('title') or 'Founder'}) {f.get('linkedin_url') or ''}".strip() for f in fs)
    return out


def main():
    with RESULTS.open() as f:
        res = {}
        for r in csv.DictReader(f, delimiter="\t"):
            res[r["url"]] = r            # last row per URL wins (re-triage overrides)
    rows = {}
    for line in PIPE.read_text().split("\n"):
        if line.startswith("- ["):
            parts = [p.strip() for p in line[6:].split(" | ")]
            rows[parts[0]] = parts
    founders = yc_founders()

    def record(url, r):
        p = rows.get(url, [url])
        get = lambda i: p[i] if len(p) > i else ""
        loc = get(3)
        extra = {k: next((x.split(":", 1)[1].strip() for x in p if x.startswith(k + ":")), "")
                 for k in ("posted", "yrs", "visa")}
        salary = next((x for x in p[4:] if re.search(r"\d", x) and not re.match(r"(posted|yrs|visa|pre|triage):", x)), "")
        company = r.get("company") or get(1)
        where = "India" if INDIA.search(loc) else "Remote" if REMOTE.search(loc) else "Abroad"
        return [float(r.get("score") or 0), where, company, r.get("role") or get(2), loc, salary, extra["yrs"],
                extra["visa"], extra["posted"], source(url), r.get("reason"), founders.get(company.lower(), ""), url]

    header = ["Score", "Where", "Company", "Role", "Location", "Salary", "Experience", "Visa", "Posted", "Source",
              "Why (triage)", "Founders (YC)", "Apply / job URL"]
    order = {"India": 0, "Remote": 1, "Abroad": 2}
    wb = Workbook()
    wb.remove(wb.active)
    counts = {}
    sheets = (("Must Apply", lambda r, rec: r["verdict"] == "PASS"),
              ("Maybe", lambda r, rec: r["verdict"] == "MARGINAL"),
              # Haiku sometimes hard-fails 3-4 year minimums against the brief; near misses in reach get a look.
              ("Second look", lambda r, rec: r["verdict"] == "FAIL" and 2.5 <= rec[0] < 3.0 and rec[1] != "Abroad"),
              ("Unread", lambda r, rec: r["verdict"] == "NOFETCH"))
    for title, keep in sheets:
        recs = [rec for u, r in res.items() for rec in [record(u, r)] if keep(r, rec)]
        recs.sort(key=lambda x: (order[x[1]], -x[0], x[2]))
        counts[title] = len(recs)
        ws = wb.create_sheet(title)
        ws.append(header)
        for c in ws[1]:
            c.font = Font(bold=True)
        for rec in recs:
            ws.append([ILLEGAL_CHARACTERS_RE.sub("", v) if isinstance(v, str) else v for v in rec])
            ws.cell(ws.max_row, len(header)).hyperlink = rec[-1]
        widths = {"Company": 22, "Role": 40, "Location": 28, "Salary": 18, "Why (triage)": 60, "Founders (YC)": 50,
                  "Apply / job URL": 50, "Visa": 18}
        for i, h in enumerate(header, 1):
            ws.column_dimensions[get_column_letter(i)].width = widths.get(h, 11)
        ws.freeze_panes = "D2"
        ws.auto_filter.ref = ws.dimensions
    wb.save(OUT)
    by_where = {}
    for u, r in res.items():
        if r["verdict"] == "PASS":
            w = record(u, r)[1]
            by_where[w] = by_where.get(w, 0) + 1
    print(f"{counts} PASS by place {by_where} -> {OUT}")


if __name__ == "__main__":
    main()
