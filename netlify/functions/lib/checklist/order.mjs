// Which sitting comes before and after another, what fits the time she has,
// and which one the page opens on. Runs in the browser as well as under
// node --test, so it imports nothing.
//
// stateOf(id) gives 'open' | 'done' | 'skipped' | 'waiting', or undefined
// for an id the content does not have.

const list = (v) => (Array.isArray(v) ? v : []);

// The order the page suggests sittings in: the main line, then the work
// that runs alongside it. Matches suggested() in content.mjs.
export function suggestedOrder(skeleton) {
  const all = list(skeleton?.stages).flatMap((st) => list(st.sittings));
  return [...all.filter((s) => !s.alongside), ...all.filter((s) => s.alongside)].map((s) => s.id);
}

const isOpen = (stateOf) => (id) => stateOf(id) === 'open';

/** The nearest open sitting either side of current in the order. */
export function neighbours(order, current, stateOf) {
  const at = order.indexOf(current);
  const open = isOpen(stateOf);
  if (at === -1) return { prev: null, next: order.find(open) ?? null };
  return {
    prev: order.slice(0, at).reverse().find(open) ?? null,
    next: order.slice(at + 1).find(open) ?? null,
  };
}

/**
 * Up to n open sittings after current, carrying on from the top of the
 * order once the end is reached, so the queue is only short when little is
 * left. Never the current sitting itself.
 */
export function upNext(order, current, stateOf, n) {
  const at = order.indexOf(current);
  const around = [...order.slice(at + 1), ...order.slice(0, Math.max(at, 0))];
  return around.filter((id) => id !== current && stateOf(id) === 'open').slice(0, n);
}

/** Up next rows the page shows: five on a desk, three where room is short. */
export function queueRows(desk) {
  return desk ? 5 : 3;
}

/**
 * The open alongside sittings to list under Also open: every one but the
 * sitting she has open and those Up next already shows, so none is listed
 * twice and none drops out of sight.
 */
export function alsoOpen(order, current, stateOf, isAlongside, shown) {
  return order.filter((id) => isAlongside(id) && id !== current && stateOf(id) === 'open' && !shown.includes(id));
}

/** Whether the foot's Next names the piece already first in Up next. */
export function nextQueued(next, shown) {
  return next != null && shown[0] === next;
}

/**
 * For each time, how many open sittings have minutes left that fit in it.
 * leftOf(id) is the minutes left, so a part-done sitting fits sooner.
 * @returns {Map<number, number>}
 */
export function fitCounts(order, stateOf, leftOf, times) {
  const open = order.filter((id) => stateOf(id) === 'open').map(leftOf);
  return new Map(times.map((t) => [t, open.filter((m) => m <= t).length]));
}

/** Every open sitting whose minutes left fit in `have`, in suggested order. */
export function fitList(order, stateOf, leftOf, have) {
  return order.filter((id) => stateOf(id) === 'open' && leftOf(id) <= have);
}

/**
 * What `have` minutes buys in order: the open sittings from `start` on,
 * stepping over any not open, for as long as their minutes left still sum
 * to `have` or less. Empty when the first is already too long.
 */
export function inOrderRun(order, start, stateOf, leftOf, have) {
  const at = order.indexOf(start);
  if (at === -1) return [];
  const run = [];
  let used = 0;
  for (const id of order.slice(at)) {
    if (stateOf(id) !== 'open') continue;
    used += leftOf(id);
    if (used > have) break;
    run.push(id);
  }
  return run;
}

/**
 * The sitting the page opens on. A link to a sitting wins unless that
 * sitting is waiting; then the one she last had open, if it is still open;
 * then the suggestion. Remembering the suggestion itself is no resume.
 */
export function startSitting({ hash, remembered, suggestedId, stateOf }) {
  const st = hash ? stateOf(hash) : undefined;
  if (st !== undefined && st !== 'waiting') return { id: hash, reason: 'link' };
  if (remembered && remembered !== suggestedId && stateOf(remembered) === 'open') {
    return { id: remembered, reason: 'resume' };
  }
  return { id: suggestedId ?? null, reason: 'suggested' };
}
