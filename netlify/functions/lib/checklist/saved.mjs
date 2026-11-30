// The small "All your ticks are saved" line at the head of the road. Runs in the browser
// as well as under node --test, so it imports nothing.
//
// It reads the same facts the status message does (a failed save, an
// expired PIN, a page the content has moved on from), so the two never
// disagree: while the message says a tick did not save, this never says
// they are all saved.

export function ago(ms) {
  const min = Math.floor(Math.max(0, ms) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} ${min === 1 ? 'minute' : 'minutes'} ago`;
  const h = Math.floor(min / 60);
  return `${h} ${h === 1 ? 'hour' : 'hours'} ago`;
}

/**
 * @param {{ online: boolean, busy: boolean,
 *   problem: null | 'failed' | 'expired' | 'stale',
 *   heardAt: number | null, now: number }} s
 */
export function savedState({ online, busy, problem, heardAt, now }) {
  if (problem === 'expired' || problem === 'stale') return { kind: 'stopped', text: 'Not saving', detail: 'reload the page' };
  if (!online) return { kind: 'offline', text: 'Offline. Ticks will not save until you are back.', detail: '' };
  if (busy) return { kind: 'saving', text: 'Saving…', detail: '' };
  if (problem === 'failed') return { kind: 'unsaved', text: 'Not saved', detail: 'tap the box again' };
  return { kind: 'saved', text: 'All your ticks are saved', detail: heardAt == null ? '' : `last checked ${ago(now - heardAt)}` };
}
