import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pinHandler, progressHandler, stepHandler, requestDeps, deployContext, unavailableOnError, UNAVAILABLE } from './routes.mjs';
import { pageState } from './page.mjs';
import { checklistStore } from './store.mjs';
import { linkToken, pinFor, sealCookie, cookieName } from './access.mjs';
import { memoryBackend } from '../office/backends.mjs';
import { applyHeaders, OFFICE_HEADERS } from '../office/guard.mjs';

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/sample.json', import.meta.url), 'utf8'));
const secret = 'test-secret';
const slug = fixture.slug;
const token = linkToken(secret, slug);
const cookie = `${cookieName(slug)}=${sealCookie(secret, slug, 0)}`;

function withEnv(vars, fn) {
  const prev = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  for (const [k, v] of Object.entries(vars)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  const restore = () => {
    for (const [k, v] of Object.entries(prev)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  };
  return Promise.resolve().then(fn).finally(restore);
}

test('deployContext reads locals first, then the Netlify global', () => {
  const locals = { netlify: { context: { deploy: { context: 'production' } } } };
  assert.equal(deployContext(locals), 'production');
  assert.equal(deployContext({}), undefined);
  const prev = globalThis.Netlify;
  globalThis.Netlify = { context: { deploy: { context: 'deploy-preview' } } };
  try {
    assert.equal(deployContext({}), 'deploy-preview');
    assert.equal(deployContext(locals), 'production');
  } finally {
    if (prev === undefined) delete globalThis.Netlify; else globalThis.Netlify = prev;
  }
});

test('a request with no deploy context and no store dir is a 503, not content', () =>
  withEnv({ CHECKLIST_STORE_DIR: undefined, KEEPSITE_TOKEN_SECRET: secret }, async () => {
    const req = new Request(`https://x.test/checklist/api/progress?slug=${slug}&t=${token}`, { headers: { cookie } });
    const logged = [];
    const res = applyHeaders(await unavailableOnError(() => progressHandler(req, requestDeps({})), (...a) => logged.push(a)));
    assert.equal(res.status, 503);
    assert.match(res.headers.get('content-type'), /^text\/plain/);
    assert.equal(await res.text(), UNAVAILABLE);
    // The office headers ride on the 503 too.
    for (const [k, v] of Object.entries(OFFICE_HEADERS)) assert.equal(res.headers.get(k), v, k);
    assert.match(String(logged[0]?.[1]), /unknown deploy context/);
  }));

test('unavailableOnError passes a good response through untouched', async () => {
  const ok = new Response('fine', { status: 200 });
  assert.equal(await unavailableOnError(async () => ok), ok);
});

test('a store that throws is a 503', async () => {
  const backend = { ...memoryBackend(), async getText() { throw new Error('blobs down'); } };
  const deps = { store: checklistStore(backend), secret, now: () => 0, context: 'production' };
  const req = new Request(`https://x.test/checklist/api/progress?slug=${slug}&t=${token}`, { headers: { cookie } });
  const res = await unavailableOnError(() => progressHandler(req, deps), () => {});
  assert.equal(res.status, 503);
});

// Route handlers -----------------------------------------------------

const W = 15 * 60000;
async function deps(now = 1000) {
  const store = checklistStore(memoryBackend());
  await store.putContent(slug, fixture);
  return { store, secret, now: () => now, context: 'production' };
}
const stepReq = (body, withCookie = true) => new Request('https://x.test/checklist/api/step', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(withCookie ? { cookie } : {}) },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
const progressReq = (q, withCookie = true) =>
  new Request(`https://x.test/checklist/api/progress?${new URLSearchParams(q)}`, { headers: withCookie ? { cookie } : {} });
const pinReq = (fields) => new Request('https://x.test/checklist/api/pin', { method: 'POST', body: new URLSearchParams(fields) });

test('step: an unknown step id is a 400 and the store is unchanged', async () => {
  const d = await deps();
  const res = await stepHandler(stepReq({ slug, t: token, id: 's-gone', done: true }), d);
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: 'unknown step' });
  assert.deepEqual(await d.store.getProgress(slug), { steps: {}, skipped: {}, updatedAt: null });
});

test('step: a valid link without a cookie is a 401 and writes nothing', async () => {
  const d = await deps();
  const res = await stepHandler(stepReq({ slug, t: token, id: 's-footer', done: true }, false), d);
  assert.equal(res.status, 401);
  assert.deepEqual((await d.store.getProgress(slug)).steps, {});
});

test('step: a body that is a whole progress document is a 400', async () => {
  const d = await deps();
  const doc = { slug, t: token, steps: { 's-footer': { at: 'x' } }, skipped: {}, updatedAt: 'x' };
  assert.equal((await stepHandler(stepReq(doc), d)).status, 400);
  assert.equal((await stepHandler(stepReq('{not json'), d)).status, 400);
  assert.deepEqual((await d.store.getProgress(slug)).steps, {});
});

test('step: a valid tick is a 200 and the progress holds exactly that step', async () => {
  const d = await deps(86400000);
  const res = await stepHandler(stepReq({ slug, t: token, id: 's-footer', done: true }), d);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.progress.steps, { 's-footer': { at: '1970-01-02T00:00:00.000Z' } });
  assert.equal(body.summary.done, 1);
  assert.deepEqual((await d.store.getProgress(slug)).steps, body.progress.steps);
});

test('step: a bad link is a 404', async () => {
  const d = await deps();
  assert.equal((await stepHandler(stepReq({ slug, t: linkToken(secret, 'other'), id: 's-footer', done: true }), d)).status, 404);
});

test('progress: a valid link without a cookie is a 401 with no progress in the body', async () => {
  const d = await deps();
  await d.store.setStep(slug, 's-footer', true, 'T');
  const res = await progressHandler(progressReq({ slug, t: token }, false), d);
  assert.equal(res.status, 401);
  const text = await res.text();
  assert.doesNotMatch(text, /s-footer|steps|progress|summary/);
});

test('progress: with a cookie is a 200 with the progress', async () => {
  const d = await deps();
  await d.store.setStep(slug, 's-footer', true, 'T');
  const res = await progressHandler(progressReq({ slug, t: token }), d);
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).progress.steps, { 's-footer': { at: 'T' } });
});

test('pin: a wrong PIN is a 303 with no cookie', async () => {
  const d = await deps(0);
  const wrongPin = pinFor(secret, slug) === '0000' ? '0001' : '0000';
  const res = await pinHandler(pinReq({ slug, t: token, pin: wrongPin }), d);
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('set-cookie'), null);
  assert.equal(res.headers.get('location'), `/checklist/${slug}/?t=${token}&e=wrong&left=4`);
});

test('pin: the right PIN is a 303 with the cookie', async () => {
  const d = await deps(0);
  const res = await pinHandler(pinReq({ slug, t: token, pin: pinFor(secret, slug) }), d);
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), `/checklist/${slug}/?t=${token}`);
  assert.match(res.headers.get('set-cookie'), new RegExp(`^${cookieName(slug)}=\\d+\\.[\\w-]+; HttpOnly; Secure`));
});

test('pin: a locked checklist redirects with e=locked and no cookie', async () => {
  const d = await deps(W + 1);
  for (let i = 0; i < 5; i++) await d.store.claimAttempt(slug, W + 1);
  const res = await pinHandler(pinReq({ slug, t: token, pin: pinFor(secret, slug) }), d);
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('set-cookie'), null);
  assert.match(res.headers.get('location'), /&e=locked$/);
});

test('pin: a bad link is a 404', async () => {
  const d = await deps(0);
  for (const fields of [
    { slug, t: 'nope', pin: pinFor(secret, slug) },
    { slug: 'other', t: token, pin: pinFor(secret, slug) },
    {},
  ]) {
    const res = await pinHandler(pinReq(fields), d);
    assert.equal(res.status, 404, JSON.stringify(fields));
    assert.equal(res.headers.get('set-cookie'), null);
  }
});

// The page -------------------------------------------------------------

const pageReq = (q, withCookie) =>
  new Request(`https://x.test/checklist/${slug}/?${new URLSearchParams(q)}`, { headers: withCookie ? { cookie } : {} });

test('page: the pin branch receives no content object at all', async () => {
  const d = await deps(0);
  const r = await pageState(pageReq({ t: token, e: 'wrong', left: '3' }), slug, d);
  assert.deepEqual(r, { kind: 'pin', slug, t: token, locked: false, untilMs: null, wrongLeft: 3 });
  assert.ok(!('content' in r) && !('progress' in r));
  const text = JSON.stringify(r);
  for (const leak of [fixture.name, fixture.helpEmail, 's-footer', 'st-cleanup']) assert.ok(!text.includes(leak), leak);
});

test('page: the pin branch reads the lock from the store, not the URL', async () => {
  const d = await deps(W + 1);
  assert.equal((await pageState(pageReq({ t: token, e: 'locked' }), slug, d)).locked, false);
  for (let i = 0; i < 5; i++) await d.store.claimAttempt(slug, W + 1);
  const r = await pageState(pageReq({ t: token, e: 'wrong', left: '2' }), slug, d);
  assert.deepEqual(r, { kind: 'pin', slug, t: token, locked: true, untilMs: 2 * W, wrongLeft: null });
});

test('page: an out-of-range wrong count is dropped', async () => {
  const d = await deps(0);
  for (const left of ['0', '5', 'x', '2.5']) {
    assert.equal((await pageState(pageReq({ t: token, e: 'wrong', left }), slug, d)).wrongLeft, null, left);
  }
});

test('page: a bad link is missing; a cookie opens the content with progress', async () => {
  const d = await deps(0);
  assert.deepEqual(await pageState(pageReq({ t: 'nope' }, true), slug, d), { kind: 'missing' });
  await d.store.setStep(slug, 's-footer', true, 'T');
  const r = await pageState(pageReq({ t: token }, true), slug, d);
  assert.equal(r.kind, 'open');
  assert.deepEqual(r.content, fixture);
  assert.deepEqual(r.progress.steps, { 's-footer': { at: 'T' } });
});
