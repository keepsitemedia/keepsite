// The one line of a matching step that browse shows under a result. Runs in
// the browser as well as under node --test; it imports only filter.mjs,
// whose word rule it shares.
import { wordStart } from './filter.mjs';

// Enough markdown to read a step as a sentence: emphasis, code ticks,
// links (their words, not their address), list and heading markers, table
// pipes and rules. Underscores inside a word (snake_case) are left alone.
export function plainText(src) {
  return String(src ?? '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/gm, ' ')
    .replace(/\|/g, ' ')
    .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/gm, '')
    .replace(/(\*\*|__|\*|`)/g, '')
    .replace(/(^|\W)_(\S[^_]*?)_(?=\W|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

const words = (q) => [...new Set(String(q ?? '').toLowerCase().split(/\s+/).filter(Boolean))];

// Every place a word of the text starts with a query word, merged where
// they touch or overlap: the same rule browse matches by.
function findMarks(text, ws) {
  const spans = [];
  for (const w of ws) {
    for (const m of text.matchAll(wordStart(w))) spans.push([m.index, m.index + m[0].length]);
  }
  spans.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const out = [];
  for (const s of spans) {
    const last = out[out.length - 1];
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
    else out.push([...s]);
  }
  return out;
}

/**
 * @param {string[]} steps the sitting's step texts, markdown and all
 * @param {string} q what she typed
 * @param {{ width?: number, skip?: string[] }} [opts] skip: words the
 *   sitting's title or labels already hold, which need no snippet
 * @returns {{ step: number, text: string, marks: [number, number][] } | null}
 */
export function snippet(steps, q, { width = 90, skip = [] } = {}) {
  const need = words(q).filter((w) => !skip.includes(w));
  if (need.length === 0) return null;
  const texts = (Array.isArray(steps) ? steps : []).map(plainText);
  // The step holding the most query words wins; the first, on a tie.
  const held = texts.map((t) => need.filter((w) => wordStart(w).test(t)).length);
  const best = Math.max(0, ...held);
  if (best === 0) return null;
  const step = held.indexOf(best);
  const full = texts[step];
  const first = Math.min(...findMarks(full, need).map(([a]) => a));
  let start = 0;
  let end = full.length;
  if (full.length > width) {
    // A third of the window before the match, so it reads in context.
    start = Math.max(0, first - Math.floor(width / 3));
    end = Math.min(full.length, start + width);
    start = Math.max(0, end - width);
    // Cut on spaces so no word is split.
    if (start > 0) start = full.indexOf(' ', start) + 1 || start;
    if (end < full.length) end = full.lastIndexOf(' ', end) > start ? full.lastIndexOf(' ', end) : end;
  }
  const pre = start > 0 ? '…' : '';
  const text = `${pre}${full.slice(start, end)}${end < full.length ? '…' : ''}`;
  const marks = findMarks(full.slice(start, end), need).map(([a, b]) => [a + pre.length, b + pre.length]);
  return { step, text, marks };
}
