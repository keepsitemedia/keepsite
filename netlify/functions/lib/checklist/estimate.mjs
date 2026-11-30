// Time left and today's tally for the checklist page. Runs in the browser
// as well as under node --test, so it imports nothing.
//
// A sitting's minutes are spread evenly over its steps: the estimate is a
// promise of scale, not a timer, so "about" carries the rest.

const list = (v) => (Array.isArray(v) ? v : []);
const held = (obj, key) => obj !== null && typeof obj === 'object' && Object.hasOwn(obj, key);

/** Minutes left in one sitting of the skeleton, rounded up to a whole minute. */
export function sittingLeft(sitting, progress) {
  if (sitting?.skippable === true && held(progress?.skipped, sitting.id)) return 0;
  const steps = list(sitting?.steps);
  if (steps.length === 0) return 0;
  const open = steps.filter((st) => !held(progress?.steps, st.id)).length;
  return Math.ceil((Number(sitting.minutes) || 0) * open / steps.length);
}

export const stageLeft = (stage, progress) =>
  list(stage?.sittings).reduce((n, s) => n + sittingLeft(s, progress), 0);

export const overallLeft = (skeleton, progress) =>
  list(skeleton?.stages).reduce((n, st) => n + stageLeft(st, progress), 0);

/** A number of minutes in full words: no abbreviation to decode. */
export const minutesLabel = (n) => `${n} ${n === 1 ? 'minute' : 'minutes'}`;

// Under an hour, to the next 5 minutes; under three hours, to the nearest
// half hour; beyond that, to the hour. Small numbers stay exact enough to
// plan with and big ones stop pretending to precision.
export function leftLabel(minutes) {
  const m = Math.max(0, Math.ceil(Number(minutes) || 0));
  if (m === 0) return 'Done';
  if (m <= 55) return `${minutesLabel(Math.ceil(m / 5) * 5)} left`;
  const hours = (n, half) => `about ${n}${half ? '½' : ''} ${n === 1 && !half ? 'hour' : 'hours'} left`;
  if (m < 165) {
    const halves = Math.max(2, Math.round(m / 30));
    return hours(Math.floor(halves / 2), halves % 2 === 1);
  }
  return hours(Math.round(m / 60), false);
}

/** Steps ticked since local midnight of `now`. Skips are not steps. */
export function todayCount(progress, now) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  let n = 0;
  const steps = progress?.steps;
  if (steps === null || typeof steps !== 'object') return 0;
  for (const v of Object.values(steps)) {
    const t = Date.parse(v?.at ?? '');
    // Another device's clock may run ahead; a tick from "later today" is
    // still today's.
    if (Number.isFinite(t) && t >= start && t < start + 86_400_000) n += 1;
  }
  return n;
}

/** The whole list's time, said once, quietly, at the foot of the road. */
export function totalLabel(minutes) {
  const left = leftLabel(minutes);
  return left === 'Done' ? 'Nothing left to do.' : `In all, ${left.replace(/ left$/, '')} of work left.`;
}

/**
 * The head of the road: the stage she is in, how many of its pieces are
 * done, and its time left. "Cleanup sprint: 0 of 21 done, about 5 h".
 */
export function stageLine(title, done, total, minutes) {
  const left = leftLabel(minutes);
  if (total > 0 && done >= total) return `${title}: all ${total} done`;
  const time = left === 'Done' ? '' : `, ${left.replace(/ left$/, '')}`;
  return `${title}: ${done} of ${total} done${time}`;
}

/**
 * The head of the road for the server and the page alike. `here` is the
 * stage she is in ({ title, done, total, minutes }), or null with nothing
 * open; then a piece waiting on another is why, or everything is done.
 */
export function headLine(here, waiting) {
  if (here) return stageLine(here.title, here.done, here.total, here.minutes);
  return waiting ? 'Nothing is open just now' : 'Everything is done';
}
