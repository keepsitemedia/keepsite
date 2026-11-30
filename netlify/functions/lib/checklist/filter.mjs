// Matching and sorting for the checklist's browse view. Runs in the browser
// as well as under node --test, so it imports nothing.

const words = (q) => String(q ?? '').toLowerCase().split(/\s+/).filter(Boolean);

const ESC = /[.*+?^${}()|[\]\\]/g;
/**
 * A query word matches where a word of the text starts with it: "alt"
 * finds "alt text" and "Alt-tag", never "Salted". Letters and digits of
 * any script count as inside a word. Shared with the snippet, so what
 * browse finds is what it marks.
 */
export const wordStart = (w) => new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(ESC, '\\$&')}`, 'giu');

const STATUS = {
  todo: ['open', 'waiting'],
  done: ['done', 'skipped'],
};

export function matchSitting(sitting, state, filters) {
  const f = filters ?? {};
  const allowed = STATUS[f.status];
  if (allowed && !allowed.includes(state)) return false;
  if (f.where != null && sitting.where !== f.where) return false;
  if (f.kind != null && sitting.kind !== f.kind) return false;
  if (f.stage != null && sitting.stage !== f.stage) return false;
  // A time band asks what she could do now that fills it, so only open
  // sittings within its bounds match.
  if (f.maxMinutes != null) {
    const min = f.minMinutes ?? 0;
    if (state !== 'open' || !(sitting.minutes <= f.maxMinutes && sitting.minutes >= min)) return false;
  }
  const text = String(sitting.text ?? '');
  return words(f.q).every((w) => wordStart(w).test(text));
}

// Array.prototype.sort is stable, so equal minutes keep document order.
export function sortSittings(list, order) {
  const copy = [...list];
  return order === 'shortest' ? copy.sort((a, b) => a.minutes - b.minutes) : copy;
}

/**
 * How many sittings each value of one facet ('where' or 'kind') would
 * leave, with every other filter as it stands. The facet's own choice is
 * set aside, so choosing one value never zeroes its neighbours.
 * stateOf(sitting) gives its state. Values come in first-seen order.
 * @returns {Map<string, number>}
 */
export function facetCounts(list, stateOf, filters, key) {
  const others = { ...filters, [key]: null };
  const counts = new Map();
  for (const s of list) {
    const v = s[key];
    if (typeof v !== 'string' || v === '') continue;
    if (!counts.has(v)) counts.set(v, 0);
    if (matchSitting(s, stateOf(s), others)) counts.set(v, counts.get(v) + 1);
  }
  return counts;
}
