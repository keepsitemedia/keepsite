// Matching and sorting for the checklist's browse view. Runs in the browser
// as well as under node --test, so it imports nothing.

const words = (q) => String(q ?? '').toLowerCase().split(/\s+/).filter(Boolean);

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
  if (f.maxMinutes != null && !(sitting.minutes <= f.maxMinutes)) return false;
  const text = String(sitting.text ?? '');
  return words(f.q).every((w) => text.includes(w));
}

// Array.prototype.sort is stable, so equal minutes keep document order.
export function sortSittings(list, order) {
  const copy = [...list];
  return order === 'shortest' ? copy.sort((a, b) => a.minutes - b.minutes) : copy;
}
