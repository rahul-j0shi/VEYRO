#!/usr/bin/env python3
"""Harvest open YC jobs, pre-filter them against the user's profile, and build
one workbook: data/yc/yc_master.xlsx.

Stage 1  company     For each company from the companies API cache
                     (data/yc/pages, built by yc_companies.py; Active first),
                     read its public page /companies/<slug> (allowed by
                     robots.txt). One request gives the open jobs, founders
                     (name, title, bio, LinkedIn, X) and extra company details.
                     Cached per company in data/yc/company_pages/, so runs resume.
Stage 2  prefilter   Free rule pass: role, title seniority, years required,
                     visa/location, INR salary floor. Verdict KEEP / STRETCH / DROP.
Stage 3  details     For KEEP/STRETCH jobs only, read the job page for the full
                     description (cached in data/yc/job_pages/).
Stage 4  (separate)  Judging "must apply" reads company + JD against the profile;
                     done in career-ops, written back into the Fit columns.


Usage:
  python3 outreach/yc_jobs.py --limit 10          # test on 10 companies
  python3 outreach/yc_jobs.py                     # every company, Active first
  python3 outreach/yc_jobs.py --active-only
  python3 outreach/yc_jobs.py --skip-details      # stages 1-2 only
"""
import argparse
import html
import json
import re
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
import urllib.error
import urllib.request
from pathlib import Path

from openpyxl import Workbook
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

ROOT = Path(__file__).resolve().parents[3] / "profile"  # VEYRO data root
CODE = Path(__file__).resolve().parents[3] / "vendor" / "career-ops"
YC = ROOT / "data" / "yc"
PAGES, JOBS, JOB_PAGES = YC / "pages", YC / "company_pages", YC / "job_pages"
BASE = "https://www.ycombinator.com"
UA = "Mozilla/5.0 (X11; Linux x86_64) career-ops-yc-jobs/1.0 (personal job search)"
DATA_PAGE = re.compile(r'data-page="([^"]*)"')

# ── profile rules (mirror modes/_brief.md) ─────────────────────────────
FIT_TITLE = re.compile(r"\b(data|backend|back[- ]end|platform|infra|infrastructure|ai|ml|machine learning|llm|genai|"
                       r"software|full[- ]?stack|founding|product engineer|applied|forward deployed|integration|distributed|systems)\b", re.I)
DROP_TITLE = re.compile(r"\b(staff|principal|director|head|vp|vice president|chief|cto|manager|intern|internship|"
                        r"front[- ]?end|ios|android|mobile|designer|design|qa|quality assurance|test engineer|sdet|"
                        r"sales|account executive|support|recruit|marketing|devrel|developer advocate|"
                        r"hardware|electrical|mechanical|firmware|embedded|robot|robotics|fpga|asic|analyst|"
                        r"quantitative|quant|researcher|research scientist|scientist|phd)\b", re.I)
# Non-engineering role categories pass only with an explicitly technical title
# ("Founding Marketer" must not ride in on "founding").
TECH_TITLE = re.compile(r"\b(data engineer|backend|back[- ]end|ml engineer|machine learning engineer|ai engineer|"
                        r"llm|software engineer|platform engineer|infrastructure engineer)\b", re.I)
SENIOR = re.compile(r"\b(senior|sr\.?|lead|architect)\b", re.I)
MAX_YEARS, STRETCH_YEARS = 3, 4          # a ~2-3 yr profile: 4 is a stretch, 5+ drop
INR_FLOOR = 1_500_000                    # 15 LPA


def get(url, cache, delay):
    if cache.exists():
        return json.loads(cache.read_text())
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    for attempt in range(6):
        try:
            throttle(delay)
            with urllib.request.urlopen(req, timeout=30) as r:
                body = r.read().decode("utf-8", "replace")
            m = DATA_PAGE.search(body)
            props = json.loads(html.unescape(m.group(1)))["props"] if m else {}
            slim(props)
            cache.write_text(json.dumps(props))
            return props
        except urllib.error.HTTPError as e:
            if e.code == 404:
                cache.write_text("{}")
                return {}
            # 429: YC's rate limit. Back off hard and slow the whole run down.
            wait = 60 * (attempt + 1) if e.code == 429 else 2 ** attempt * 3
            if e.code == 429:
                with RATE_LOCK:
                    RATE["delay"] = min(max(RATE["delay"], delay) * 1.5, 10)
                print(f"  429 from YC; interval now {RATE['delay']:.1f}s", file=sys.stderr, flush=True)
        except (urllib.error.URLError, OSError) as e:
            # Network/DNS down: wait for it to come back without burning retries.
            if not online():
                print(f"  network down ({e}); waiting", file=sys.stderr, flush=True)
                while not online():
                    time.sleep(30)
                print("  network back", file=sys.stderr, flush=True)
                continue
            wait = 2 ** attempt * 3
        except Exception:
            wait = 2 ** attempt * 3
        print(f"  retry {url} in {wait}s", file=sys.stderr, flush=True)
        time.sleep(wait)
    return None


RATE = {"delay": 0, "next": 0.0}
RATE_LOCK = threading.Lock()


def throttle(delay):
    """Shared across worker threads: at most one request every max(delay, RATE) seconds."""
    with RATE_LOCK:
        now = time.monotonic()
        slot = max(now, RATE["next"])
        RATE["next"] = slot + max(delay, RATE["delay"])
    time.sleep(max(0.0, slot - now))


def online():
    import socket
    try:
        socket.getaddrinfo("www.ycombinator.com", 443)
        return True
    except OSError:
        return False
KEEP_COMPANY = {"company", "jobPostings", "job"}


def slim(props):
    """Drop page chrome, signed image URLs and avatars before caching."""
    for k in list(props):
        if k not in KEEP_COMPANY:
            props.pop(k)
    for obj in (props.get("company") or {}, props.get("job") or {}):
        for k in [k for k in obj if "logo" in k or "photo" in k or "video" in k]:
            obj.pop(k)
    for f in (props.get("company") or {}).get("founders") or []:
        for k in [k for k in f if "avatar" in k]:
            f.pop(k)


def years(s):
    m = re.search(r"(\d+)", s or "")
    return int(m.group(1)) if m else None


def inr_max(s):
    if not s or "INR" not in s:
        return None
    nums = re.findall(r"₹\s*([\d.]+)\s*([KMkm]?)", s)
    vals = [float(n) * {"k": 1e3, "m": 1e6}.get(u.lower(), 1) for n, u in nums]
    if not vals:
        return None
    v = max(vals)
    return v * 12 if "month" in s.lower() else v


def prefilter(j):
    """Return (verdict, reason) for one job posting."""
    title, loc, visa = j.get("title") or "", j.get("location") or "", (j.get("visa") or "").lower()
    if j.get("role") != "eng" and not TECH_TITLE.search(title):
        return "DROP", f"role: {j.get('prettyRole')}"
    if DROP_TITLE.search(title):
        return "DROP", f"title: {DROP_TITLE.search(title).group(0)}"
    if (j.get("roleSpecificType") or "").lower() in {"frontend", "mobile", "embedded systems", "hardware", "robotics"}:
        return "DROP", f"type: {j.get('roleSpecificType')}"
    y = years(j.get("minExperience"))
    if y is not None and y > STRETCH_YEARS:
        return "DROP", f"needs {j.get('minExperience')}"
    # YC often gives just the city ("Bengaluru"), so match Indian cities too, not only "India"/"IN".
    india = bool(re.search(r"\bIN\b|India|Bengaluru|Bangalore|Hyderabad|Noida|Gurugram|Gurgaon|Delhi|Mumbai|Pune|Chennai|Kolkata|Ahmedabad", loc, re.I))
    remote = "remote" in loc.lower()
    if not india and "only" in visa and not ("remote" in loc.lower() and "us" not in loc.lower()):
        return "DROP", f"visa: {j.get('visa')}"
    m = inr_max(j.get("salaryRange"))
    if m is not None and m < INR_FLOOR:
        return "DROP", f"salary max ₹{m/1e5:.0f}L < 15L"
    reasons = []
    verdict = "KEEP"
    if y is not None and y > MAX_YEARS:
        verdict, reasons = "STRETCH", [f"needs {j.get('minExperience')}"]
    if SENIOR.search(title) and y is None:
        verdict, reasons = "STRETCH", reasons + ["senior title, years unstated"]
    if india:
        reasons.append("India")
    elif remote:
        reasons.append("remote")
    elif "sponsor" in visa or "not required" in visa:
        reasons.append("relocation; visa ok")
    else:
        verdict, reasons = "STRETCH", reasons + ["abroad; visa unclear"]
    return verdict, ", ".join(reasons)


def strip_md(s, n=6000):
    s = ILLEGAL_CHARACTERS_RE.sub("", (s or "").replace("\r\n", "\n")).strip()
    return s[:n]


def clean(v):
    if isinstance(v, list):
        v = ", ".join(map(str, v))
    if isinstance(v, str):
        v = ILLEGAL_CHARACTERS_RE.sub("", v.replace("\r\n", "\n")).strip()
    return v


def sheet(wb, title, header, rows, widths, fill_col=None):
    ws = wb.create_sheet(title)
    ws.append(header)
    for c in ws[1]:
        c.font = Font(bold=True)
    fills = {"KEEP": "C6EFCE", "STRETCH": "FFEB9C", "DROP": "F2F2F2"}
    for r in rows:
        ws.append([clean(x) for x in r])
        if fill_col is not None and r[fill_col] in fills:
            ws.cell(ws.max_row, fill_col + 1).fill = PatternFill("solid", fgColor=fills[r[fill_col]])
    for i, h in enumerate(header, 1):
        ws.column_dimensions[get_column_letter(i)].width = widths.get(h, 14)
    ws.freeze_panes = "C2"
    ws.auto_filter.ref = ws.dimensions
    return ws


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0, help="only the first N Active companies")
    ap.add_argument("--delay", type=float, default=1.4, help="min seconds between live requests (shared by all workers)")
    ap.add_argument("--workers", type=int, default=3, help="concurrent fetchers; the shared --delay still caps the rate")
    ap.add_argument("--active-only", action="store_true")
    ap.add_argument("--skip-details", action="store_true")
    ap.add_argument("--out", default=str(YC / "yc_master.xlsx"))
    a = ap.parse_args()
    for d in (JOBS, JOB_PAGES):
        d.mkdir(parents=True, exist_ok=True)

    companies = []
    for p in sorted(PAGES.glob("*.json")):
        companies += json.loads(p.read_text()).get("companies", [])
    if not companies:
        sys.exit("no company cache: run outreach/yc_companies.py first")
    order = {"Active": 0, "Public": 1, "Acquired": 2, "Inactive": 3}
    active = sorted((c for c in companies if c.get("slug") and (c.get("status") == "Active" or not a.active_only)),
                    key=lambda c: order.get(c.get("status"), 4))
    if a.limit:
        active = active[: a.limit]

    jobs, hiring, failed = [], {}, []
    fetch = lambda c: get(f"{BASE}/companies/{c['slug']}", JOBS / f"{c['slug']}.json", a.delay)
    pool = ThreadPoolExecutor(a.workers)
    for i, (c, props) in enumerate(zip(active, pool.map(fetch, active)), 1):
        if props is None:
            failed.append(c["slug"])
            continue
        postings = props.get("jobPostings") or []
        hiring[c["slug"]] = (props.get("company") or {}, postings)
        for j in postings:
            v, why = prefilter(j)
            jobs.append((c, props.get("company") or {}, j, v, why))
        if i % 100 == 0 or i == len(active):
            print(f"companies {i}/{len(active)}: {len(jobs)} jobs so far, delay {max(a.delay, RATE['delay']):.1f}s", file=sys.stderr, flush=True)

    if not a.skip_details:
        todo = [t for t in jobs if t[3] != "DROP"]
        detail = lambda t: get(BASE + t[2]["url"], JOB_PAGES / f"{t[2].get('id')}.json", a.delay) or {}
        for i, ((c, comp, j, v, why), props) in enumerate(zip(todo, pool.map(detail, todo)), 1):
            j["_detail"] = props.get("job") or {}
            if i % 100 == 0 or i == len(todo):
                print(f"details {i}/{len(todo)}", file=sys.stderr, flush=True)

    wb = Workbook()
    wb.remove(wb.active)
    by_v = {"KEEP": 0, "STRETCH": 1, "DROP": 2}
    jobs.sort(key=lambda t: (by_v[t[3]], t[0].get("batch") or ""))
    jh = ["Verdict", "Company", "Title", "Why", "Fit score", "Must apply", "Fit notes",
          "Location", "Salary", "Equity", "Min exp", "Visa", "Type", "Role type", "Skills",
          "Posted", "Founder last active", "Batch", "Team size", "Company one-liner", "Website",
          "Job URL", "Apply URL", "Job description", "Interview process", "Job ID"]
    rows = []
    for c, comp, j, v, why in jobs:
        d = j.get("_detail") or {}
        rows.append([v, j.get("companyName"), j.get("title"), why, None, None, None,
                     j.get("location"), j.get("salaryRange"), j.get("equityRange"), j.get("minExperience"),
                     j.get("visa"), j.get("type"), j.get("roleSpecificType") or j.get("prettyRole"), j.get("skills"),
                     j.get("createdAt"), j.get("lastActive"), c.get("batch"), comp.get("team_size") or c.get("teamSize"),
                     c.get("oneLiner"), c.get("website"), BASE + j["url"], j.get("applyUrl"),
                     strip_md(d.get("description")), strip_md(d.get("interview_process"), 1500), j.get("id")])
    sheet(wb, "Jobs", jh, rows, {"Company": 22, "Title": 34, "Why": 30, "Fit notes": 40, "Location": 30,
                                  "Salary": 20, "Company one-liner": 45, "Job URL": 40, "Job description": 70})

    ch = ["Company", "Batch", "Status", "Hiring", "Open jobs", "KEEP/STRETCH jobs", "One-liner", "Website",
          "YC page", "Team size", "Founded", "Location", "Country", "Industries", "Tags", "LinkedIn", "GitHub", "Founders",
          "Description", "YC ID"]
    counts = {}
    for c, comp, j, v, why in jobs:
        n = counts.setdefault(c["slug"], [0, 0])
        n[0] += 1
        n[1] += v != "DROP"
    crow = []
    for c in companies:
        comp = (hiring.get(c.get("slug")) or ({}, []))[0]
        n = counts.get(c.get("slug"), [0, 0])
        checked = c.get("slug") in hiring
        crow.append([c.get("name"), c.get("batch"), c.get("status"),
                     ("yes" if n[0] else "no") if checked else "not checked", n[0] if checked else None,
                     n[1] if checked else None, c.get("oneLiner"), c.get("website"), c.get("url"),
                     comp.get("team_size") or c.get("teamSize"), comp.get("year_founded"), comp.get("location"),
                     comp.get("country"), c.get("industries"), c.get("tags"), comp.get("linkedin_url"),
                     comp.get("github_url"), ", ".join(f.get("full_name") or "" for f in comp.get("founders") or []),
                     c.get("longDescription"), c.get("id")])
    crow.sort(key=lambda r: (-(r[5] or 0), -(r[4] or 0)))
    fh = ["Founder", "Title", "Company", "Company status", "Batch", "Hiring", "KEEP/STRETCH jobs", "LinkedIn", "X / Twitter",
          "Bio", "Active on YC", "YC holds email", "Company website", "YC page"]
    frow = []
    for c in companies:
        comp = (hiring.get(c.get("slug")) or ({}, []))[0]
        n = counts.get(c.get("slug"), [0, 0])
        for f in comp.get("founders") or []:
            frow.append([f.get("full_name"), f.get("title"), c.get("name"), c.get("status"), c.get("batch"),
                         "yes" if n[0] else "no", n[1], f.get("linkedin_url"), f.get("twitter_url"),
                         (f.get("founder_bio") or "")[:1500], f.get("is_active"), f.get("has_email"),
                         c.get("website"), c.get("url")])
    frow.sort(key=lambda r: (-(r[6] or 0), r[5] != "yes", r[3] != "Active"))
    sheet(wb, "Companies", ch, crow, {"Company": 26, "One-liner": 55, "Website": 30, "YC page": 40, "Description": 70})
    sheet(wb, "Founders", fh, frow, {"Founder": 24, "Title": 18, "Company": 24, "LinkedIn": 40, "X / Twitter": 30,
                                       "Bio": 60, "Company website": 30, "YC page": 40})

    wb.save(a.out)
    tally = {k: sum(1 for t in jobs if t[3] == k) for k in by_v}
    print(f"founders {len(frow)}", file=sys.stderr)
    print(f"companies checked {len(hiring)}, hiring {sum(1 for s in hiring if counts.get(s))}, "
          f"jobs {len(jobs)} {tally}, failed {len(failed)} -> {a.out}", file=sys.stderr)
    if failed:
        (YC / "failed_companies.txt").write_text("\n".join(failed))


if __name__ == "__main__":
    main()
