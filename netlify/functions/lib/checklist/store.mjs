// The only checklist module that knows what a key looks like. Content and
// tick progress are JSON documents, and the wrong-PIN lock is a set of slot
// keys, all behind the office backend shape and kept per client.
import { fileBackend, blobsBackend } from '../office/backends.mjs';
import { ID, emptyProgress } from './content.mjs';

const TRIES = 5;
const WINDOW_MS = 15 * 60000;
// When the lock window holding nowMs ends; the lock lasts up to fifteen
// minutes, not fifteen from the fifth try.
export const windowEnd = (nowMs) => (Math.floor(nowMs / WINDOW_MS) + 1) * WINDOW_MS;

export const storeName = (context) => (context === 'production' ? 'checklists' : 'checklists-preview');

const assertId = (what) => (v) => {
  if (!ID.test(String(v))) throw new Error(`bad ${what}: ${v}`);
  return v;
};
const assertSlug = assertId('slug');
const assertStep = assertId('step id');
const assertSitting = assertId('sitting id');

async function readJSONOrNull(backend, key) {
  const text = await backend.getText(key);
  // Only the parse is caught: an unreachable backend is not a bad document.
  try { return text == null ? null : JSON.parse(text); } catch { return null; }
}
const writeJSON = (backend, key, doc) => backend.setText(key, JSON.stringify(doc, null, 2));

export function checklistStore(backend) {
  // Chosen per call, not at import, so tests can import without Blobs.
  const b = backend ?? (process.env.CHECKLIST_STORE_DIR
    ? fileBackend(process.env.CHECKLIST_STORE_DIR)
    : blobsBackend(storeName(process.env.CONTEXT)));
  const contentKey = (slug) => `content/${assertSlug(slug)}.json`;
  const progressKey = (slug) => `progress/${assertSlug(slug)}.json`;
  // Each PIN attempt claims one of five slots in a fixed fifteen-minute
  // window. A read-then-write counter lets a burst of parallel guesses all
  // read the same count and cost one try; setTextIfNew (Blobs onlyIfNew)
  // hands each slot to exactly one request.
  const lockPrefix = (slug) => `locks/${assertSlug(slug)}/`;
  const windowOf = (nowMs) => Math.floor(nowMs / WINDOW_MS);
  const windowPrefix = (slug, w) => `${lockPrefix(slug)}${w}/`;

  async function getProgress(slug) {
    const doc = await readJSONOrNull(b, progressKey(slug));
    if (!doc || typeof doc !== 'object') return emptyProgress();
    return { ...emptyProgress(), ...doc, steps: doc.steps ?? {}, skipped: doc.skipped ?? {} };
  }
  return {
    async getContent(slug) { return readJSONOrNull(b, contentKey(slug)); },
    async putContent(slug, doc) { await writeJSON(b, contentKey(slug), doc); },
    getProgress,
    // Read-then-write with strong consistency and no lock. Two saves landing
    // in the same instant can lose one; the page's poll shows the truth
    // within a minute and one person is ticking.
    async setStep(slug, id, done, nowIso) {
      assertSlug(slug); assertStep(id);
      const p = await getProgress(slug);
      if (done) p.steps[id] = { at: nowIso }; else delete p.steps[id];
      p.updatedAt = nowIso;
      await writeJSON(b, progressKey(slug), p);
      return p;
    },
    async setSkipped(slug, sittingId, skipped, nowIso) {
      assertSlug(slug); assertSitting(sittingId);
      const p = await getProgress(slug);
      if (skipped) p.skipped[sittingId] = { at: nowIso }; else delete p.skipped[sittingId];
      p.updatedAt = nowIso;
      await writeJSON(b, progressKey(slug), p);
      return p;
    },
    async resetProgress(slug) { await b.remove(progressKey(slug)); },
    async claimAttempt(slug, nowMs) {
      const w = windowOf(nowMs);
      const prefix = windowPrefix(slug, w);
      for (let n = 1; n <= TRIES; n++) {
        if (await b.setTextIfNew(`${prefix}${n}`, String(nowMs))) return { claimed: true, left: TRIES - n, untilMs: null };
      }
      return { claimed: false, left: 0, untilMs: windowEnd(nowMs) };
    },
    // Informational, for the PIN screen; claimAttempt is what enforces.
    async lockState(slug, nowMs) {
      const w = windowOf(nowMs);
      const taken = await b.list(windowPrefix(slug, w));
      return taken.length >= TRIES ? { locked: true, untilMs: windowEnd(nowMs) } : { locked: false, untilMs: null };
    },
    async rightPin(slug) {
      for (const key of await b.list(lockPrefix(slug))) await b.remove(key);
    },
  };
}
