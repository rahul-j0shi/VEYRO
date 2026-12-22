### 1. Hard DQ check
Scan the JD text for the Hard DQ Criteria listed in the brief. If any hit, you
already know the score is ≤ 2.5. Note the DQ reason and skip step 2.

### 2. Quick score
Assess five dimensions. 1–2 sentences per dimension — no prose, no headers.
(Weights below are defaults; if the brief defines its own dimension weights,
use those.)

**Archetype fit (weight 35%):** Does this map to one of the target archetypes in
the brief? Score 1–5. A direct archetype hit = 4–5. Adjacent = 3. Mismatch = 1–2.

**Comp (weight 25%):** Does stated comp clear the comp strategy
threshold in the brief? Use the published range when the posting states one.
When it states none, comp is unknown. Leave that term out of the sum and rescale
the other weights so they still add up to 1. Do not estimate pay from the title,
the company, or the location, and do not use 3 as a stand-in. Unknown comp does
not move the score.

**Location (weight 25%):** Score per the Location Scoring rules in the brief.
Flag high-travel or relocation risk explicitly.

**CV match estimate (weight 15%):** Do the proof points in the brief map
directly to JD requirements? Strong overlap = 4–5. Partial = 3. No match = 1–2.

**Red flags (adjustment):** Apply the Soft Red Flags from the brief at −0.5 each.
Hard DQs override to ≤2.5.

**Global score** = (archetype × 0.35) + (comp × 0.25) + (location × 0.25) +
(cv_match × 0.15) + red_flag_adjustment. Round to nearest 0.1.

### 3. Verdict
| Score | Verdict |
|-------|---------|
| ≥ 3.5 | **PASS** — worth applying to |
| 3.0 up to 3.5 | **MARGINAL** — shown to the user, who decides |
| below 3.0 | **FAIL** — clear no-go |
| N/A | **SKIP** — inaccessible posting |

A threshold given in the brief replaces 3.5.

**Priority override:** If the company is on the Priority Override List in the
brief, return PASS regardless of score. Check the company name before returning a
verdict.

### 4. Return
Return ONLY this single line. No prose. No markdown. No headers.

```text
TRIAGE: {PASS|MARGINAL|FAIL|SKIP} | {Company} | {Role} | {Score}/5 | {reason ≤ 25 words}
```

The line is machine-readable: keep the `TRIAGE:` prefix, the verdict keyword and
the `{Company} | {Role} | {Score}/5` cells exactly as written above.

**Examples:**
```text
TRIAGE: PASS | Acme Corp | Senior Program Manager | 4.3/5 | Remote, comp clears floor, archetype direct match, 3+ proof points map
TRIAGE: FAIL | Globex | Staff Engineer | 2.0/5 | Hard DQ: primary hands-on coding required — outside target archetypes
TRIAGE: MARGINAL | Initech | Sr PM | 3.4/5 | Required cert is a gap, travel risk, comp barely clears floor
TRIAGE: SKIP | Umbrella | Program Manager | 0/5 | Posting redirected to generic careers page — expired
TRIAGE: SKIP | Hooli | VP, Engineering | 0/5 | Page says the listing was removed — expired
```

## Rules
- Max 500 tokens of output total
- Return the TRIAGE line as the very last line of your response
- If you are uncertain whether a DQ applies, score conservatively and note it
- Triage produces INTERNAL assessments only — no employer-facing content
