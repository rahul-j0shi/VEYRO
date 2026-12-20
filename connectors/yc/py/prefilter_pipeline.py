#!/usr/bin/env python3
"""Free rule pass over data/pipeline.md Pending rows (from node scan.mjs).

Uses only what the scan wrote on each row: title, location, salary, stated
minimum years. Rows that clearly don't fit the profile move to
data/pipeline-dropped.md with a reason; survivors stay in Pending, tagged
"| pre: KEEP" or "| pre: STRETCH (reason)", India and remote first.

Rules mirror modes/_brief.md and outreach/yc_jobs.py prefilter().
Backs up pipeline.md before writing. --dry-run prints counts only.
"""
import argparse
import re
import shutil
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3] / "profile"  # VEYRO data root
CODE = Path(__file__).resolve().parents[3] / "vendor" / "career-ops"
PIPE = ROOT / "data" / "pipeline.md"
DROPPED = ROOT / "data" / "pipeline-dropped.md"

DROP_TITLE = re.compile(r"\b(staff|principal|director|head|vp|vice president|chief|manager|lead|intern|internship|"
                        r"front[- ]?end|ios|android|mobile|designer|qa|sdet|test engineer|recruit(er|ing)?|sales|"
                        r"account executive|support|marketing|devrel|developer advocate|hardware|electrical|mechanical|"
                        r"firmware|embedded|robot(ics)?|fpga|asic|analyst|quant(itative)?|researcher|scientist|phd|"
                        r"sde[ -]?(iii|3|iv|4)|senior staff|devops|site reliability|sre|security engineer|"
                        r"solutions? architect|architect|customer success|legal|kotlin)\b", re.I)
SENIOR = re.compile(r"\b(senior|sr\.?)\b", re.I)
INDIA = re.compile(r"india|bengaluru|bangalore|gurugram|gurgaon|noida|delhi|mumbai|pune|hyderabad|chennai|kolkata|ahmedabad", re.I)
REMOTE = re.compile(r"remote|anywhere|worldwide", re.I)
# "Remote (United Kingdom)", "Remote - US", "US-Remote": remote, but only inside another country/region.
US_ONLY_REMOTE = re.compile(r"remote\s*[-(:,]\s*(?!india|worldwide|global|anywhere|apac|asia)[a-z]|"
                            r"\b(us|usa|united states|uk|eu|emea|europe|canada)[ -]remote", re.I)


def min_years(s):
    m = re.search(r"(\d+)", s or "")
    return int(m.group(1)) if m else None


def inr_max(s):
    if not s or "INR" not in s.upper():
        return None
    nums = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", s.replace(",", ""))]
    return max(nums) if nums else None


def judge(fields):
    """fields: [url, company, title, location, ..., 'posted: ..', 'yrs: ..']"""
    title = fields[2] if len(fields) > 2 else ""
    loc = fields[3] if len(fields) > 3 else ""
    yrs = next((f[4:].strip() for f in fields if f.startswith("yrs:")), "")
    salary = next((f for f in fields[4:] if re.search(r"\d", f) and not f.startswith(("posted:", "yrs:"))), "")
    m = DROP_TITLE.search(title)
    if m:
        return "DROP", f"title: {m.group(0)}"
    y = min_years(yrs)
    if y is not None and y >= 5:
        return "DROP", f"needs {yrs}"
    v = inr_max(salary)
    if v is not None and v < 1_500_000:
        return "DROP", f"salary {salary} < 15 LPA"
    india, remote = bool(INDIA.search(loc)), bool(REMOTE.search(loc))
    notes, verdict = [], "KEEP"
    if y == 4:
        verdict, notes = "STRETCH", ["needs 4 yrs"]
    if SENIOR.search(title) and y is None:
        verdict, notes = "STRETCH", notes + ["senior, yrs unstated"]
    if india:
        notes.append("India")
    elif remote and US_ONLY_REMOTE.search(loc):
        verdict, notes = "STRETCH", notes + ["remote limited to another country"]
    elif remote:
        notes.append("remote")
    else:
        notes.append("abroad: needs sponsorship check")
    rank = 0 if india else 1 if remote else 2
    return verdict, ", ".join(notes), rank


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    text = PIPE.read_text()
    head, rest = text.split("## Pending", 1)
    pending, sep, processed = rest.partition("## Processed")
    rows = [l for l in pending.split("\n") if l.startswith("- [ ]")]
    other = [l for l in pending.split("\n") if l.strip() and not l.startswith("- [ ]")]
    keep, drop = [], []
    for l in rows:
        base = re.sub(r" \| pre: .*$", "", l)
        fields = [f.strip() for f in base[6:].split(" | ")]
        r = judge(fields)
        if r[0] == "DROP":
            drop.append(f"{base} | dropped: {r[1]}")
        else:
            keep.append((r[2], 0 if r[0] == "KEEP" else 1, f"{base} | pre: {r[0]}" + (f" ({r[1]})" if r[1] else "")))
    keep.sort(key=lambda t: (t[0], t[1]))
    stats = {"rows": len(rows), "keep": sum(1 for k in keep if k[1] == 0), "stretch": sum(1 for k in keep if k[1] == 1),
             "drop": len(drop), "india": sum(1 for k in keep if k[0] == 0), "remote": sum(1 for k in keep if k[0] == 1)}
    print(stats)
    if a.dry_run:
        return
    bak = PIPE.with_name(f"pipeline.md.bak-{time.strftime('%Y%m%d-%H%M%S')}")
    shutil.copy(PIPE, bak)
    body = "\n".join(other + [""] + [k[2] for k in keep]) if other else "\n".join(k[2] for k in keep)
    PIPE.write_text(f"{head}## Pending\n\n{body}\n\n{sep}{processed}")
    old = DROPPED.read_text() if DROPPED.exists() else "# Pipeline: dropped by rule prefilter\n\nSee outreach/prefilter_pipeline.py for the rules.\n\n"
    DROPPED.write_text(old + "\n".join(drop) + "\n")
    print(f"backup -> {bak.name}; {len(drop)} rows -> {DROPPED.name}")


if __name__ == "__main__":
    main()
