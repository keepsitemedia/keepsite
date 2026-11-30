// What the checklist page may render for a request. The PIN branch is built
// from the lock and the query string alone, so the PIN screen cannot show a
// name, a step or anything else from the content.
import { admitRequest } from './gate.mjs';
import { summary, alongside, sittingState, suggested, picks, skeleton } from './content.mjs';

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

const list = (v) => (Array.isArray(v) ? v : []);

// Everything the open dashboard renders.
export function dashboardView({ slug, t, content, progress }) {
  const sum = summary(content, progress);
  const stages = list(content.stages);
  const all = stages.flatMap((st) => list(st.sittings).map((s) => ({ s, stage: st })));
  const states = Object.fromEntries(all.map(({ s }) => [s.id, sittingState(s, content, progress)]));
  const along = alongside(content, progress);
  // With the main line finished, an open alongside sitting is still work to do.
  const current = suggested(content, progress);
  const ticked = new Set(Object.keys(progress.steps ?? {}));
  const byId = new Map(all.map((x) => [x.s.id, x.s]));
  const pickIds = picks(all.map(({ s }) => s.id), (id) => states[id], current);
  const sharedLinks = list(content.sharedLinks).filter((l) => typeof l?.url === 'string' && l.url.startsWith('https://'));
  // What search looks through, built here so the browser never needs the
  // step HTML twice: the sitting's own labels, then each step's text and
  // code. Markdown syntax stays; browse strips it for the snippet.
  const str = (x) => typeof x === 'string';
  const texts = Object.fromEntries(all.map(({ s }) => [s.id, {
    head: [s.title, s.where, s.kind].filter(str).join('\n'),
    steps: list(s.steps).map((st) => [st?.text, st?.code].filter(str).join('\n')),
  }]));
  const sk = skeleton(content);
  const stageOf = new Map(all.map(({ s, stage }) => [s.id, stage.id]));
  // "<" escaped so a title holding "</script>" cannot close the block.
  const boot = JSON.stringify({ slug, t, progress, summary: sum, texts, skeleton: sk }).replace(/</g, '\\u003c');
  return { content, progress, sum, stages, all, states, along, current, ticked, byId, pickIds, sharedLinks, sk, stageOf, boot };
}
