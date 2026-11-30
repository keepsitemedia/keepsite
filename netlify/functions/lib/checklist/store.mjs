// The only checklist module that knows what a key looks like. Content, tick
// progress and the wrong-PIN lock are JSON documents behind the office
// backend shape, one per client.
import { fileBackend, blobsBackend } from '../office/backends.mjs';
import { ID, emptyProgress } from './content.mjs';

const MAX_WRONG = 5;
const LOCK_MS = 15 * 60000;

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
  const lockKey = (slug) => `locks/${assertSlug(slug)}.json`;

  async function getProgress(slug) {
    const doc = await readJSONOrNull(b, progressKey(slug));
    if (!doc || typeof doc !== 'object') return emptyProgress();
    return { ...emptyProgress(), ...doc, steps: doc.steps ?? {}, skipped: doc.skipped ?? {} };
  }
  async function readLock(slug) {
    const doc = await readJSONOrNull(b, lockKey(slug));
    return { wrong: doc?.wrong ?? 0, untilMs: doc?.untilMs ?? null };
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
    async lockState(slug, nowMs) {
      const { untilMs } = await readLock(slug);
      return untilMs != null && nowMs < untilMs ? { locked: true, untilMs } : { locked: false, untilMs: null };
    },
    async wrongPin(slug, nowMs) {
      const { wrong, untilMs } = await readLock(slug);
      if (untilMs != null && nowMs < untilMs) return { locked: true, untilMs, left: 0 };
      // An expired lock reads as unlocked and counts from zero.
      const count = (untilMs != null ? 0 : wrong) + 1;
      if (count >= MAX_WRONG) {
        const until = nowMs + LOCK_MS;
        await writeJSON(b, lockKey(slug), { wrong: 0, untilMs: until });
        return { locked: true, untilMs: until, left: 0 };
      }
      await writeJSON(b, lockKey(slug), { wrong: count, untilMs: null });
      return { locked: false, untilMs: null, left: MAX_WRONG - count };
    },
    async rightPin(slug) { await b.remove(lockKey(slug)); },
  };
}
