// The access decision for a client checklist, and the request plumbing the
// page and its three API routes share. Every check that needs no store runs
// before the first store read, so a guessed link costs nothing and learns
// nothing.
import { ID } from './content.mjs';
import { checkLink, checkPin, readCookie, openCookie, sealCookie, setCookieHeader } from './access.mjs';

const MISSING = Object.freeze({ kind: 'missing' });

// Returns the content for a valid link, or null. The order matters: the
// store methods throw on a malformed slug and must never see a bad token.
async function linkContent({ slug, token, secret }, store) {
  if (!secret) return null;
  if (typeof slug !== 'string' || !ID.test(slug)) return null;
  if (!checkLink(secret, slug, token)) return null;
  const content = await store.getContent(slug);
  return content && typeof content === 'object' ? content : null;
}

export async function admit({ slug, token, cookieHeader, secret, nowMs }, store) {
  const content = await linkContent({ slug, token, secret }, store);
  if (!content) return { ...MISSING };
  if (openCookie(secret, slug, readCookie(cookieHeader, slug), nowMs)) return { kind: 'open', content };
  // The PIN screen carries the lock and nothing else: no name, no steps.
  const { locked, untilMs } = await store.lockState(slug, nowMs);
  return { kind: 'pin', locked, untilMs };
}

// cookie is a whole Set-Cookie header value. It is built here because only
// here has the slug passed checkLink, which setCookieHeader relies on.
export async function submitPin({ slug, token, pin, secret, nowMs }, store) {
  const content = await linkContent({ slug, token, secret }, store);
  if (!content) return { ...MISSING };
  const lock = await store.lockState(slug, nowMs);
  if (lock.locked) return { kind: 'locked', untilMs: lock.untilMs };
  if (!checkPin(secret, slug, pin)) {
    const r = await store.wrongPin(slug, nowMs);
    return r.locked ? { kind: 'locked', untilMs: r.untilMs } : { kind: 'wrong', left: r.left };
  }
  await store.rightPin(slug);
  return { kind: 'ok', cookie: setCookieHeader(slug, sealCookie(secret, slug, nowMs)) };
}

const isObject = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const isId = (v) => typeof v === 'string' && ID.test(v);

// A step body names exactly one of a step tick or a sitting skip. slug and t
// pass through unchecked: admit rejects anything that is not a valid link.
export function parseStep(body) {
  if (!isObject(body)) return null;
  const hasStep = 'id' in body;
  const hasSitting = 'sitting' in body;
  if (hasStep === hasSitting) return null;
  const [kind, id, value] = hasStep ? ['step', body.id, body.done] : ['sitting', body.sitting, body.skipped];
  if (!isId(id) || typeof value !== 'boolean') return null;
  return { slug: body.slug, token: body.t, kind, id, value };
}

// The office is in Denver and the lockout message names a wall-clock time.
const DENVER = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', hour: 'numeric', minute: '2-digit' });
// Newer ICU puts a narrow no-break space before AM/PM.
export const lockTime = (ms) => DENVER.format(ms).replace(/ /g, ' ');

// Request plumbing shared by the page and the API routes.
export function admitRequest(request, slug, token, store) {
  return admit({
    slug,
    token,
    cookieHeader: request.headers.get('cookie') ?? '',
    secret: process.env.KEEPSITE_TOKEN_SECRET,
    nowMs: Date.now(),
  }, store);
}

// One body for every kind of bad link, so a 404 never says which check failed.
export const notFound = () => new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });

export const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// The API answer for an admit result that is not open.
export const refusal = (r) => (r.kind === 'missing' ? notFound() : json(401, { error: 'pin required' }));
