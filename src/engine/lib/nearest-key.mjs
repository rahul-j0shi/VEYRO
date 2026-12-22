// "Did you mean": the closest known key to a misspelled one, by edit distance.

/**
 * Edit distance, capped — only used to turn "unknown key" into "did you mean".
 * A typo is the case this check exists for, so naming the intended key is most
 * of its value; without it the user is told `langauge` is unknown and still has
 * to spot the transposition themselves.
 */
export function nearestKey(key, candidates, maxDistance = 3) {
  let best = null;
  let bestD = Infinity;
  for (const c of candidates) {
    const d = editDistance(key.toLowerCase(), c.toLowerCase());
    if (d < bestD) { bestD = d; best = c; }
  }
  return bestD <= maxDistance ? best : null;
}

function editDistance(a, b) {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}
