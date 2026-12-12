#!/usr/bin/env python3
"""Queue YC KEEP/STRETCH jobs (from yc_jobs.py caches) into data/pipeline.md.

Rows use the scanner's format: url | company | title | location | salary | posted | yrs,
plus "visa: ..." and "pre: KEEP|STRETCH (reason)". Each job's description (already
fetched into data/yc/job_pages/) is written to the triage JD cache, so
triage_batch.py scores it without re-fetching. Skips jobs already in the pipeline
(same URL, or same company + title) or in data/pipeline-dropped.md.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import yc_jobs  # noqa: E402

ROOT = Path(__file__).resolve().parents[3] / "profile"  # VEYRO data root
CODE = Path(__file__).resolve().parents[3] / "vendor" / "career-ops"
PIPE = ROOT / "data" / "pipeline.md"
DROPPED = ROOT / "data" / "pipeline-dropped.md"
JD = ROOT / "data" / "triage" / "jd"
BASE = "https://www.ycombinator.com"


def lpa(salary):
    """'₹3M - ₹5M INR' -> '30-50 LPA' so a reader can't confuse millions with lakhs."""
    if not salary or "INR" not in salary:
        return ""
    vals = []
    for n, u in re.findall(r"₹\s*([\d.]+)\s*([KMkm]?)", salary):
        v = float(n) * {"k": 1e3, "m": 1e6}.get(u.lower(), 1)
        vals.append(v * 12 if "month" in salary.lower() else v)
    return "-".join(f"{v / 1e5:g}" for v in vals) + " LPA per year" if vals else ""


def norm(s):
    return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()


def main():
    JD.mkdir(parents=True, exist_ok=True)
    existing = PIPE.read_text() + (DROPPED.read_text() if DROPPED.exists() else "")
    seen_urls = set(re.findall(r"^- \[.\] (\S+)", existing, re.M))
    seen_ct = set()
    for line in existing.split("\n"):
        f = line[6:].split(" | ") if line.startswith("- [") else []
        if len(f) > 2:
            seen_ct.add((norm(f[1]), norm(f[2])))

    rows, dup = [], 0
    for page in sorted((ROOT / "data" / "yc" / "company_pages").glob("*.json")):
        props = json.loads(page.read_text())
        for j in props.get("jobPostings") or []:
            verdict, why = yc_jobs.prefilter(j)
            if verdict == "DROP":
                continue
            url = BASE + j["url"]
            dup_row = url in seen_urls or (norm(j.get("companyName")), norm(j.get("title"))) in seen_ct
            detail = yc_jobs.JOB_PAGES / f"{j.get('id')}.json"
            d = (json.loads(detail.read_text()).get("job") or {}) if detail.exists() else {}
            desc = d.get("description") or ""
            if desc:
                head = (f"{j.get('title')} at {j.get('companyName')} (YC {j.get('companyBatchName')})\n"
                        f"Location: {j.get('location')}\nSalary: {j.get('salaryRange')}"
                        + (f" (= {lpa(j.get('salaryRange'))}; the candidate's floor is 15 LPA)" if lpa(j.get('salaryRange')) else "")
                        + "\n"
                        f"Experience: {j.get('minExperience')}\nVisa: {j.get('visa')}\n"
                        f"Company: {j.get('companyOneLiner')}\n\n")
                (JD / (hashlib.sha1(url.encode()).hexdigest()[:16] + ".md")).write_text(head + desc)
            if dup_row:
                dup += 1
                continue
            parts = [url, j.get("companyName") or "", j.get("title") or "", j.get("location") or ""]
            if j.get("salaryRange"):
                parts.append(j["salaryRange"])
            parts += [f"posted: {j.get('createdAt')} ago (YC {j.get('companyBatchName')})",
                      f"yrs: {j.get('minExperience') or 'none stated'}", f"visa: {j.get('visa')}",
                      f"pre: {verdict}" + (f" ({why})" if why else "")]
            rows.append("- [ ] " + " | ".join(p.replace("|", "/") for p in parts))

    text = PIPE.read_text()
    head, rest = text.split("## Pending", 1)
    pending, sep, processed = rest.partition("## Processed")
    PIPE.write_text(f"{head}## Pending\n{pending.rstrip()}\n" + "\n".join(rows) + f"\n\n{sep}{processed}")
    print(f"queued {len(rows)} YC jobs; skipped {dup} already in pipeline")


if __name__ == "__main__":
    main()
