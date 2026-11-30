// What the checklist page may render for a request. The PIN branch is built
// from the lock and the query string alone, so the PIN screen cannot show a
// name, a step or anything else from the content.
import { admitRequest } from './gate.mjs';

export async function pageState(request, slug, deps) {
  const url = new URL(request.url);
  const t = url.searchParams.get('t') ?? '';
  const r = await admitRequest(request, slug, t, deps);
  if (r.kind === 'missing') return { kind: 'missing' };
  if (r.kind === 'pin') {
    // The lock comes from the store, not the URL; e=locked only says a
    // submit was refused, and the store is the truth on whether it still is.
    const locked = r.locked === true && r.untilMs != null;
    const left = Number(url.searchParams.get('left'));
    const wrong = !locked && url.searchParams.get('e') === 'wrong' && Number.isInteger(left) && left >= 1 && left <= 4;
    return { kind: 'pin', slug, t, locked, untilMs: locked ? r.untilMs : null, wrongLeft: wrong ? left : null };
  }
  return { kind: 'open', slug, t, content: r.content, progress: await deps.store.getProgress(slug) };
}
