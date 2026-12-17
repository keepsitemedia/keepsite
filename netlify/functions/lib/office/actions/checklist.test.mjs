import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checklist } from './checklist.mjs';
import { checklistStore } from '../../checklist/store.mjs';
import { memoryBackend } from '../backends.mjs';
import { mintCsrf } from '../session.mjs';

const post = (fields) => {
  const d = new FormData();
  for (const [k, v] of Object.entries(fields)) d.append(k, v);
  return new Request('https://site.test/office/api/checklist', { method: 'POST', body: d });
};
let csrf;
test.before(() => { process.env.KEEPSITE_SESSION_SECRET = 's'; csrf = mintCsrf('s'); });
test.after(() => { delete process.env.KEEPSITE_SESSION_SECRET; });
const ctx = (over = {}) => ({ admin: { email: 'me' }, csrf, deployContext: 'production', ...over });

async function locked() {
  const b = memoryBackend();
  const store = checklistStore(b);
  for (let i = 0; i < 5; i++) await store.claimAttempt('sample-bakery', 0);
  await store.claimAttempt('another-sample', 0);
  return { b, store };
}

test('unlock clears every lock window for that checklist and goes back to the list', async () => {
  const { b, store } = await locked();
  const contexts = [];
  const res = await checklist(post({ csrf, op: 'unlock', slug: 'sample-bakery' }), ctx(), (c) => { contexts.push(c); return store; });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('Location'), '/office/checklists/?unlocked=sample-bakery');
  assert.deepEqual(contexts, ['production']);
  assert.deepEqual(await b.list('locks/sample-bakery/'), []);
  assert.deepEqual(await b.list('locks/another-sample/'), ['locks/another-sample/0/1']);
  assert.deepEqual(await store.lockState('sample-bakery', 0), { locked: false, untilMs: null });
});

test('a bad csrf token, a GET, an unknown op or a bad slug clears nothing', async () => {
  const { b, store } = await locked();
  const open = () => store;
  assert.equal((await checklist(post({ csrf: 'x', op: 'unlock', slug: 'sample-bakery' }), ctx(), open)).status, 403);
  assert.equal((await checklist(new Request('https://site.test/office/api/checklist'), ctx(), open)).status, 405);
  assert.equal((await checklist(post({ csrf, op: 'reset', slug: 'sample-bakery' }), ctx(), open)).status, 400);
  for (const slug of ['', 'Bad', '../x'])
    assert.equal((await checklist(post({ csrf, op: 'unlock', slug }), ctx(), open)).status, 400, slug);
  assert.equal((await b.list('locks/sample-bakery/')).length, 5);
});

test('a store that fails answers in plain words, not a stack', async () => {
  const logged = [];
  const open = () => ({ clearLocks: async () => { throw new Error('blobs down'); } });
  const res = await checklist(post({ csrf, op: 'unlock', slug: 'sample-bakery' }), ctx(), open, (...a) => logged.push(a));
  assert.equal(res.status, 503);
  assert.doesNotMatch(await res.text(), /blobs down|at /);
  assert.match(String(logged[0][1]), /blobs down/);
});

test('an unknown deploy context is refused rather than guessed', async () => {
  const prev = process.env.CHECKLIST_STORE_DIR;
  delete process.env.CHECKLIST_STORE_DIR;
  try {
    const res = await checklist(post({ csrf, op: 'unlock', slug: 'sample-bakery' }), ctx({ deployContext: undefined }), undefined, () => {});
    assert.equal(res.status, 503);
  } finally {
    if (prev !== undefined) process.env.CHECKLIST_STORE_DIR = prev;
  }
});
