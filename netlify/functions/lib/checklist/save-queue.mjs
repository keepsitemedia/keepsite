// The checklist's save queue. Runs in the browser as well as under
// node --test, so it imports nothing.
//
// The server's save is read-then-write, so two in flight at once can each
// read the old document and the second write drops the first tick. Saves go
// out one at a time, in order; each starts when the one before it settles,
// worked, failed or timed out, so one stalled request cannot hold the rest.

/**
 * A signal that aborts after ms; clear() stops the fallback timer early.
 * @param {number} ms
 * @returns {{ signal: AbortSignal, clear: () => void }}
 */
export function timeoutSignal(ms) {
  if (typeof AbortSignal.timeout === 'function') return { signal: AbortSignal.timeout(ms), clear() {} };
  const c = new AbortController();
  const timer = setTimeout(() => c.abort(), ms);
  return { signal: c.signal, clear: () => clearTimeout(timer) };
}

/**
 * @template J, R
 * @param {(job: J, signal: AbortSignal) => Promise<R>} send
 * @param {{ timeoutMs?: number, onIdle?: (failed: boolean) => void }} [options]
 *   onIdle runs once each time the queue empties; failed is whether any job
 *   since the last time rejected or timed out.
 * @returns {(job: J) => Promise<R>}
 */
export function saveQueue(send, { timeoutMs = 15_000, onIdle = () => {} } = {}) {
  /** @type {Promise<void>} */
  let tail = Promise.resolve();
  let queued = 0;
  let failed = false;

  // A send that ignores its signal still ends here at the timeout.
  /** @param {J} job @returns {Promise<R>} */
  const run = (job) => new Promise((resolve, reject) => {
    const t = timeoutSignal(timeoutMs);
    const stop = () => reject(t.signal.reason);
    t.signal.addEventListener('abort', stop, { once: true });
    Promise.resolve()
      .then(() => send(job, t.signal))
      .then(resolve, reject)
      .finally(() => {
        t.signal.removeEventListener('abort', stop);
        t.clear();
      });
  });

  return function enqueue(job) {
    queued += 1;
    const result = tail.then(() => run(job));
    tail = result.then(() => {}, () => { failed = true; }).then(() => {
      queued -= 1;
      if (queued > 0) return;
      const any = failed;
      failed = false;
      onIdle(any);
    });
    return result;
  };
}

/**
 * The failed saves the server does not yet hold. A save that timed out may
 * have landed after all; once none are left, the failure message is wrong.
 * @param {Map<string, boolean>} wanted `step:<id>` or `skip:<id>` to the value she asked for
 * @param {{ steps?: Record<string, unknown> | null, skipped?: Record<string, unknown> | null }} progress
 * @returns {Map<string, boolean>}
 */
export function disagreeing(wanted, progress) {
  const out = new Map();
  for (const [key, value] of wanted) {
    const [kind, ...rest] = key.split(':');
    const held = (kind === 'skip' ? progress.skipped : progress.steps) ?? {};
    if (Object.hasOwn(held, rest.join(':')) !== value) out.set(key, value);
  }
  return out;
}

// expired and stale need a reload, so nothing short of one may hide them,
// and expired outranks stale. A save failure stays until it is cleared, so
// a run of them shows once. Info ("Copied", "Done: …") yields to them all.
const RANK = { info: 0, failed: 1, stale: 2, expired: 3 };

/**
 * What the status region should show next. Returns current itself when it
 * stays, so the caller can skip rewriting (and re-announcing) it.
 * @typedef {{ kind: 'expired' | 'stale' | 'failed' | 'info', text: string }} Status
 * @param {Status | null} current
 * @param {Status | { clear: Status['kind'], text?: string }} incoming
 *   a message to show, or a request to clear one kind (and, given text, only
 *   that exact message); expired and stale ignore a clear
 * @returns {Status | null}
 */
export function nextStatus(current, incoming) {
  if ('clear' in incoming) {
    const match = current && current.kind === incoming.clear && (incoming.text == null || incoming.text === current.text);
    return match && RANK[current.kind] < RANK.stale ? null : current;
  }
  if (!current || current.kind === 'info') return incoming;
  return RANK[incoming.kind] > RANK[current.kind] ? incoming : current;
}
