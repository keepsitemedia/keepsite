// The checklist API routes as plain (request, deps) -> Response handlers, so
// the security rules they carry run under node --test. The .ts route files
// only hand them the request and requestDeps(locals).
import { openChecklistStore } from './store.mjs';
import { summary, knownStep, skippableSitting } from './content.mjs';
import { admitRequest, submitPin, parseStep, refusal, notFound, json } from './gate.mjs';

// The adapter puts the Netlify context on locals for each request; the
// global is the same object where locals are not threaded through.
export const deployContext = (locals) =>
  locals?.netlify?.context?.deploy?.context ?? globalThis.Netlify?.context?.deploy?.context;

// Built eagerly: a deploy that cannot name its context throws here, and the
// middleware answers 503 rather than serve from a guessed store.
export function requestDeps(locals) {
  const context = deployContext(locals);
  return {
    context,
    store: openChecklistStore(context),
    secret: process.env.KEEPSITE_TOKEN_SECRET,
    now: () => Date.now(),
  };
}

export const UNAVAILABLE = 'The checklist is unavailable right now. Try again in a minute.';

// Wraps a checklist request so a store failure, or an unknown deploy
// context, reaches the client as a plain 503 instead of a blank 500.
export async function unavailableOnError(run, log = console.error) {
  try {
    return await run();
  } catch (err) {
    log('checklist:', err);
    return new Response(UNAVAILABLE, { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

const field = (form, name) => {
  const v = form?.get(name);
  return typeof v === 'string' ? v : '';
};

export async function pinHandler(request, deps) {
  // A body that is not a form reads as empty fields, which submitPin answers
  // as missing.
  const form = await request.formData().catch(() => null);
  const slug = field(form, 'slug');
  const t = field(form, 't');
  const r = await submitPin({ slug, token: t, pin: field(form, 'pin'), secret: deps.secret, nowMs: deps.now() }, deps.store);
  if (r.kind === 'missing') return notFound();
  // Past missing, slug has passed checkLink and is safe in a path.
  let location = `/checklist/${slug}/?t=${encodeURIComponent(t)}`;
  // The page reads the lock from the store, so only a wrong PIN needs to
  // carry its count in the URL.
  if (r.kind === 'wrong') location += `&e=wrong&left=${r.left}`;
  if (r.kind === 'locked') location += '&e=locked';
  // Built by hand: Response.redirect() has immutable headers, which the
  // middleware's applyHeaders could not set.
  const res = new Response(null, { status: 303, headers: { Location: location } });
  if (r.kind === 'ok') res.headers.append('Set-Cookie', r.cookie);
  return res;
}

export async function progressHandler(request, deps) {
  const url = new URL(request.url);
  const slug = url.searchParams.get('slug') ?? '';
  const r = await admitRequest(request, slug, url.searchParams.get('t') ?? '', deps);
  if (r.kind !== 'open') return refusal(r);
  const progress = await deps.store.getProgress(slug);
  return json(200, { progress, summary: summary(r.content, progress) });
}

const bad = () => json(400, { error: 'bad request' });

export async function stepHandler(request, deps) {
  let body;
  try { body = await request.json(); } catch { return bad(); }
  const p = parseStep(body);
  if (!p) return bad();
  const r = await admitRequest(request, p.slug, p.token, deps);
  if (r.kind !== 'open') return refusal(r);
  const ok = p.kind === 'step' ? knownStep(r.content, p.id) : skippableSitting(r.content, p.id);
  // Content re-uploaded while the page was open; the page asks for a reload.
  if (!ok) return json(400, { error: 'unknown step' });
  const now = new Date(deps.now()).toISOString();
  const progress = p.kind === 'step'
    ? await deps.store.setStep(p.slug, p.id, p.value, now)
    : await deps.store.setSkipped(p.slug, p.id, p.value, now);
  return json(200, { progress, summary: summary(r.content, progress) });
}
