import { readForm, redirect, problem, field, checkCsrf, CSRF_REFUSED } from '../http.mjs';
import { openChecklistStore } from '../../checklist/store.mjs';
import { ID } from '../../checklist/content.mjs';

// The office's one checklist write: clearing a PIN lock for a client who is
// locked out. It leaves progress alone, unlike the script's reset.
export async function checklist(request, ctx, open = openChecklistStore, log = console.error) {
  if (request.method !== 'POST') return problem(405, 'POST only');
  const data = await readForm(request);
  if (!data) return problem(400, 'expected a form');
  if (!checkCsrf(ctx, data)) return problem(403, CSRF_REFUSED);

  if (field(data, 'op') !== 'unlock') return problem(400, 'unknown op');
  const slug = field(data, 'slug');
  if (!ID.test(slug)) return problem(400, 'bad slug');

  try {
    await open(ctx.deployContext).clearLocks(slug);
  } catch (err) {
    log('office checklist:', err);
    return problem(503, 'The checklist store could not be reached, so the lock is still on. Try again in a minute.');
  }
  return redirect(`/office/checklists/?unlocked=${slug}`);
}
