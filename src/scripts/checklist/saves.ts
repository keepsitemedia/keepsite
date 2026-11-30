// Ticks and skips, saved one at a time in the order she made them; the
// polls that bring in ticks from her other devices; the status message;
// and the "All your ticks are saved" line, which reads the same facts the message does.
import { saveQueue, timeoutSignal, disagreeing, nextStatus } from '../../../netlify/functions/lib/checklist/save-queue.mjs';
import { savedState } from '../../../netlify/functions/lib/checklist/saved.mjs';
import { page, one, render, onRender, stateOf, view, nextOf, has, type Meta, type Reply } from './state';
import { showAfter, hideAfter, stepDone, forgetStep } from './sitting';

const SAVE_FAILED = "Couldn't save. Check your connection and tap again.";
const STALE = 'This checklist was updated. Reload the page.';
const EXPIRED = 'Your PIN expired on this device. Reload the page to enter it again.';
const POLL_MS = 60_000;
// A request on a bad connection can hang without failing; past this it
// counts as failed. data-save-timeout lets a browser test shorten it.
const TIMEOUT_MS = 15_000;

// Status messages ---------------------------------------------------

// Errors show above the sitting; info ("Copied", "Done: …") is already on
// screen elsewhere and is only announced. nextStatus decides which wins.
type Shown = { kind: 'expired' | 'stale' | 'failed' | 'info'; text: string };
let shown: Shown | null = null;
let statusEl: HTMLElement;

export function say(incoming: Shown | { clear: Shown['kind']; text?: string }) {
  const next = nextStatus(shown, incoming) as Shown | null;
  // Unchanged is not rewritten, so a run of failures is announced once.
  if (next === shown) return;
  shown = next;
  statusEl.classList.toggle('visually-hidden', next?.kind === 'info');
  statusEl.textContent = next?.text ?? '';
  drawSaved();
}

// Saving and polling ------------------------------------------------

// When the page last heard from the server, for "last checked 1 minute ago".
let heardAt: number | null = null;
// Saves sent and not yet answered, so "Saving…" holds while one is out.
let inFlight = 0;

// Older answers lose to newer ones: a poll that read before a save
// landed must not undo it.
function accept(r: Reply) {
  heardAt = Date.now();
  const mine = page.progress.updatedAt;
  const theirs = r.progress?.updatedAt;
  if (mine && theirs && theirs < mine) return;
  page.progress = r.progress;
  page.summary = r.summary;
}

type Result = 'ok' | 'failed' | 'expired' | 'stale';
async function call(url: string, init?: RequestInit): Promise<Result> {
  try {
    const res = await fetch(url, { credentials: 'same-origin', ...init });
    if (res.status === 401) return 'expired';
    // The step was removed by a content upload after this page loaded.
    if (res.status === 400) {
      const body = await res.json().catch(() => null);
      return body?.error === 'unknown step' ? 'stale' : 'failed';
    }
    if (!res.ok) return 'failed';
    accept((await res.json()) as Reply);
    return 'ok';
  } catch {
    // A network error, or a timeout aborting the request through its signal.
    return 'failed';
  }
}

const post = (body: object, signal: AbortSignal) => call('/checklist/api/step', {
  method: 'POST',
  signal,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ slug: page.boot.slug, t: page.boot.t, ...body }),
});

// The saves the failure message is about, each with the value she asked
// for. A later save of something else working must not clear it, or she
// may never see that a box reverted; it goes when she next acts, when each
// of these saves after all, or when a poll shows the server holds them.
let failed = new Map<string, boolean>();

// superseded: a newer save of the same box is queued or in flight, and
// its answer, not this one, says whether her last wish was kept.
function settle(result: Result, key = '', value = false, superseded = false) {
  if (result === 'expired') { page.expired = true; say({ kind: 'expired', text: EXPIRED }); }
  else if (result === 'stale') say({ kind: 'stale', text: STALE });
  else if (result === 'failed') {
    if (superseded) return;
    failed.set(key, value);
    say({ kind: 'failed', text: SAVE_FAILED });
  }
  else {
    failed.delete(key);
    if (!failed.size) say({ clear: 'failed' });
  }
}

function acted() {
  failed.clear();
  say({ clear: 'failed' });
}

// The latest save asked for each box, by number.
const latest = new Map<string, number>();

// A save that timed out may still have reached the server, so once the
// queue is empty after a failure, ask the server what it holds.
let enqueue: (body: object) => Promise<unknown>;

async function save(pending: Map<string, boolean>, id: string, value: boolean, body: object) {
  const key = `${pending === page.pendingSteps ? 'step' : 'skip'}:${id}`;
  const seq = (latest.get(key) ?? 0) + 1;
  latest.set(key, seq);
  pending.set(id, value);
  inFlight += 1;
  render();
  const result: Result = await enqueue(body).then(
    () => 'ok' as const,
    (e: unknown) => (e === 'expired' || e === 'stale' ? e : 'failed'),
  );
  inFlight -= 1;
  // A later tap on the same box owns it now; its own save will settle it.
  const mine = latest.get(key) === seq;
  if (mine) pending.delete(id);
  // Whatever the Done line claimed may no longer be true.
  if (result !== 'ok') hideAfter();
  settle(result, key, value, !mine);
  render();
  return mine && result === 'ok';
}

export async function tick(box: HTMLInputElement) {
  const id = box.dataset.step ?? '';
  const value = box.checked;
  acted();
  const m = page.sittingOfStep.get(id);
  if (!value && m?.id === page.current) hideAfter();
  if (value) stepDone(id);
  const saved = await save(page.pendingSteps, id, value, { id, done: value });
  // The tick did not hold and nothing newer is on its way: the marker that
  // moved past it comes back to the first step not ticked.
  if (!saved && value && m && !page.pendingSteps.has(id) && !has(view().steps, id)) { forgetStep(m.id); render(); }
  // Done is what the server holds, not what is still in flight: a second
  // quick tick that later fails must not have announced it.
  if (saved && value && m && m.id === page.current && stateOf(m, page.progress) === 'done') showAfter(m, true);
}

export async function skip(m: Meta) {
  const value = stateOf(m, view()) !== 'skipped';
  acted();
  if (!value) hideAfter();
  const saved = await save(page.pendingSkips, m.id, value, { sitting: m.id, skipped: value });
  if (saved && value && m.id === page.current && stateOf(m, page.progress) === 'skipped') showAfter(m, false);
}

export async function poll() {
  if (document.hidden || page.expired) return;
  const q = new URLSearchParams({ slug: page.boot.slug, t: page.boot.t });
  const t = timeoutSignal(timeoutMs);
  // A poll that times out is skipped; the next one tries again.
  const result = await call(`/checklist/api/progress?${q}`, { signal: t.signal });
  t.clear();
  if (result === 'expired') settle(result);
  if (result !== 'ok') return;
  // A save that timed out may have landed; then "tap again" is wrong.
  if (failed.size) {
    failed = disagreeing(failed, page.progress);
    if (!failed.size) say({ clear: 'failed' });
  }
  // Ticked on another device while this one showed "Everything is ticked."
  if (page.current === null) {
    page.current = nextOf(view())?.id ?? null;
    page.picked = false;
  }
  render();
}

// The saved line -----------------------------------------------------

let savedEl: HTMLElement | null;

function drawSaved() {
  if (!savedEl) return;
  const problem = shown && shown.kind !== 'info' ? shown.kind : failed.size ? 'failed' : null;
  const s = savedState({
    online: navigator.onLine !== false,
    busy: inFlight > 0,
    problem: problem as 'failed' | 'expired' | 'stale' | null,
    heardAt,
    now: Date.now(),
  });
  savedEl.dataset.kind = s.kind;
  // One run of text, so the comma sits against its word.
  one('[data-saved-text]', savedEl)!.textContent = s.detail ? `${s.text}, ${s.detail}` : s.text;
}

// Copying -------------------------------------------------------------

/**
 * Copies text; on a browser without the clipboard, selects `el` instead,
 * so she can copy it herself. A field is shown holding the text and
 * chosen whole; any other element is chosen as it stands.
 */
export function copyText(text: string, el: Element, done: () => void) {
  const select = () => {
    if (el instanceof HTMLInputElement) {
      el.value = text;
      el.hidden = false;
      el.focus();
      el.select();
      return;
    }
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  };
  if (!navigator.clipboard) return select();
  navigator.clipboard.writeText(text).then(() => {
    done();
    say({ kind: 'info', text: 'Copied' });
    setTimeout(() => say({ clear: 'info', text: 'Copied' }), 2000);
  }, select);
}

let timeoutMs = TIMEOUT_MS;

export function initSaves() {
  statusEl = one<HTMLElement>('[data-status]')!;
  savedEl = one<HTMLElement>('[data-saved]');
  // AbortSignal.timeout throws on a negative or unbounded value, which
  // would fail every save at once.
  const asked = Number(page.dataEl.dataset.saveTimeout);
  timeoutMs = Number.isFinite(asked) && asked > 0 ? Math.min(asked, 60_000) : TIMEOUT_MS;
  enqueue = saveQueue(async (body: object, signal: AbortSignal) => {
    const result = await post(body, signal);
    if (result !== 'ok') throw result;
    return result;
  }, { timeoutMs, onIdle: (anyFailed: boolean) => { if (anyFailed) poll(); } });

  onRender(drawSaved);
  // The server's answer is in the page itself, so it was heard on load.
  heardAt = Date.now();
  addEventListener('online', () => { drawSaved(); poll(); });
  addEventListener('offline', drawSaved);
  // "Last checked n minutes ago" moves on while she looks; a hidden tab waits.
  setInterval(() => { if (!document.hidden) drawSaved(); }, 30_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { drawSaved(); poll(); } });
  setInterval(() => { if (!document.hidden) poll(); }, POLL_MS);
}
