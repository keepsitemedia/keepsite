// The subject of a "Stuck?" email. Runs in the browser as well as under
// node --test, so it imports nothing.

export const SUBJECT_MAX = 120;

// Whole characters as a reader sees them, so a cut never splits an emoji
// or an accented letter (a split surrogate pair makes encodeURIComponent
// throw, and the mail link would never open).
const chars = (s) => {
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].map((x) => x.segment);
  }
  return Array.from(s);
};

/**
 * "{title}: {first line of the step}", or the title alone when no step was
 * chosen, cut to SUBJECT_MAX characters in all with an ellipsis.
 * @param {string} title the piece's title
 * @param {string | null} [step] the step's text as read, if a step was chosen
 */
export function helpSubject(title, step = null) {
  const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const head = clean(title) || 'Checklist';
  const line = clean(String(step ?? '').split(/\n/).find((l) => l.trim()) ?? '');
  const whole = line ? `${head}: ${line}` : head;
  const cs = chars(whole);
  if (cs.length <= SUBJECT_MAX) return whole;
  return `${cs.slice(0, SUBJECT_MAX - 1).join('').trimEnd()}…`;
}
