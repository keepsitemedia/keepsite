// The office's list of client checklists. Links and PINs are minted per
// request because KEEPSITE_TOKEN_SECRET is write-only in Netlify: the owner
// cannot read it out to run `link` locally against production.
import { linkToken, pinFor } from './access.mjs';
import { storeName, openChecklistStore } from './store.mjs';
import { lockTime } from './gate.mjs';

export const LOAD_FAILED = 'The checklist store could not be read. Try again in a minute.';

// Follows openChecklistStore: a store dir wins over the deploy context.
export function storeLabel(context, dir = process.env.CHECKLIST_STORE_DIR) {
  if (dir) return `Local files in ${dir}`;
  return storeName(context) === 'checklists' ? 'Production' : 'Preview';
}

const list = (v) => (Array.isArray(v) ? v : []);
const UPDATED = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', dateStyle: 'medium', timeStyle: 'short' });
const formatUpdated = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : UPDATED.format(d).replace(/ /g, ' ');
};

function row(slug, content, progress, lock, { secret, origin }) {
  const tasks = list(content.stages).flatMap((st) => list(st.sittings));
  const stepIds = new Set(tasks.flatMap((s) => list(s.steps).map((st) => st?.id)));
  const taskIds = new Set(tasks.map((s) => s?.id));
  // Progress outlives a re-upload, so ticks on steps that were since removed
  // would overstate how far the client is.
  const ticked = Object.keys(progress.steps).filter((id) => stepIds.has(id)).length;
  const skipped = Object.keys(progress.skipped).filter((id) => taskIds.has(id)).length;
  return {
    slug,
    name: typeof content.name === 'string' && content.name.trim() ? content.name : slug,
    link: secret ? `${origin}/checklist/${slug}/?t=${linkToken(secret, slug)}` : '',
    pin: secret ? pinFor(secret, slug) : '',
    stages: list(content.stages).length,
    tasks: tasks.length,
    steps: stepIds.size,
    progress: progress.updatedAt ? { ticked, skipped, updatedAt: progress.updatedAt, updated: formatUpdated(progress.updatedAt) } : null,
    lockedUntil: lock.locked && lock.untilMs != null ? lockTime(lock.untilMs) : null,
  };
}

// open, dir and log are seams for tests; the page passes only the request's
// context, secret, origin and clock.
export async function officeChecklists({ context, secret, origin, nowMs, open = openChecklistStore, dir = process.env.CHECKLIST_STORE_DIR, log = console.error }) {
  const view = { label: null, secretSet: Boolean(secret), rows: [], error: null };
  try {
    view.label = storeLabel(context, dir);
    const store = open(context);
    for (const slug of await store.listContent()) {
      const content = await store.getContent(slug);
      if (!content || typeof content !== 'object') continue;
      const [progress, lock] = await Promise.all([store.getProgress(slug), store.lockState(slug, nowMs)]);
      view.rows.push(row(slug, content, progress, lock, { secret, origin }));
    }
  } catch (err) {
    log('office checklists:', err);
    return { ...view, rows: [], error: LOAD_FAILED };
  }
  return view;
}
