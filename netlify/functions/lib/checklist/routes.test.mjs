import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { progressHandler, requestDeps, deployContext, unavailableOnError, UNAVAILABLE } from './routes.mjs';
import { checklistStore } from './store.mjs';
import { linkToken, sealCookie, cookieName } from './access.mjs';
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
