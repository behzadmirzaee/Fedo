// Searching across all open documents: where "next" goes and how the shared counter reads.
// Works on plain match counts in tab order; knows nothing about tabs or the DOM.

/** Whether «next»/«previous» from match `current` (−1 = none yet) leaves this document. */
export function stepLeavesDoc(count: number, current: number, dir: 1 | -1): boolean {
  if (!count) return true;
  if (current < 0) return false;
  return dir > 0 ? current >= count - 1 : current <= 0;
}

/** The next document (cyclic, in tab order) that has matches, or null when only `from` has any. */
export function nextDocWithMatches(counts: readonly number[], from: number, dir: 1 | -1): number | null {
  const n = counts.length;
  for (let k = 1; k < n; k++) {
    const i = (((from + dir * k) % n) + n) % n;
    if ((counts[i] ?? 0) > 0) return i;
  }
  return null;
}

/** The current match's place among all documents' matches, counted from 1; 0 when there is none. */
export function overallPosition(counts: readonly number[], doc: number, current: number): number {
  if (current < 0) return 0;
  let before = 0;
  for (let i = 0; i < doc; i++) before += counts[i] ?? 0;
  return before + current + 1;
}
