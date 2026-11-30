import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { officeChecklists, storeLabel, LOAD_FAILED } from './office.mjs';
import { checklistStore } from './store.mjs';
import { linkToken, pinFor, checkLink, checkPin } from './access.mjs';
import { lockTime } from './gate.mjs';
import { memoryBackend } from '../office/backends.mjs';

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/sample.json', import.meta.url), 'utf8'));
const secret = 'test-secret';
const origin = 'https://deploy-preview-7--site.netlify.app';
const W = 15 * 60000;

async function make() {
  const store = checklistStore(memoryBackend());
  await store.putContent('sample-bakery', fixture);
  return store;
}
const run = (store, over = {}) =>
  officeChecklists({ context: 'deploy-preview', secret, origin, nowMs: W, open: () => store, dir: '', log: () => {}, ...over });

test('each uploaded checklist gets its name, counts, link and PIN', async () => {
  const v = await run(await make());
  assert.equal(v.error, null);
  assert.equal(v.secretSet, true);
  assert.equal(v.rows.length, 1);
  const r = v.rows[0];
  assert.equal(r.slug, 'sample-bakery');
  assert.equal(r.name, 'Sample Bakery');
  assert.deepEqual([r.stages, r.tasks, r.steps], [4, 14, 19]);
  assert.equal(r.link, `${origin}/checklist/sample-bakery/?t=${linkToken(secret, 'sample-bakery')}`);
  assert.equal(r.pin, pinFor(secret, 'sample-bakery'));
  // The page hands these out, so they must be the ones the gate accepts.
  assert.equal(checkLink(secret, 'sample-bakery', new URL(r.link).searchParams.get('t')), true);
  assert.equal(checkPin(secret, 'sample-bakery', r.pin), true);
  assert.equal(r.progress, null);
  assert.equal(r.lockedUntil, null);
});

test('rows come in slug order and skip content that will not parse', async () => {
  const b = memoryBackend();
  const store = checklistStore(b);
  await store.putContent('sample-bakery', fixture);
  await store.putContent('another-sample', { ...fixture, slug: 'another-sample', name: '' });
  await b.setText('content/broken.json', '{nope');
  const v = await run(store);
  assert.deepEqual(v.rows.map((r) => r.slug), ['another-sample', 'sample-bakery']);
  // No name falls back to the slug rather than an empty heading.
  assert.equal(v.rows[0].name, 'another-sample');
});

test('progress counts only steps the content still has, and dates the last change', async () => {
  const store = await make();
  await store.setStep('sample-bakery', 's-footer', true, '2026-11-29T17:05:00.000Z');
  await store.setStep('sample-bakery', 'gone-step', true, '2026-11-29T17:06:00.000Z');
  await store.setSkipped('sample-bakery', 'si-verify', true, '2026-11-29T17:07:00.000Z');
  const { progress } = (await run(store)).rows[0];
  assert.deepEqual(progress, { ticked: 1, skipped: 1, updatedAt: '2026-11-29T17:07:00.000Z', updated: 'Nov 29, 2026, 10:07 AM' });
});

test('an active lock shows when PIN entry opens again', async () => {
  const store = await make();
  for (let i = 0; i < 5; i++) await store.claimAttempt('sample-bakery', W);
  const r = (await run(store)).rows[0];
  assert.equal(r.lockedUntil, lockTime(2 * W));
  // The lock ends with its window.
  assert.equal((await run(store, { nowMs: 2 * W })).rows[0].lockedUntil, null);
});

test('without the secret there are rows but no link or PIN', async () => {
  const v = await run(await make(), { secret: '' });
  assert.equal(v.secretSet, false);
  assert.equal(v.rows[0].link, '');
  assert.equal(v.rows[0].pin, '');
  assert.equal((await run(await make(), { secret: undefined })).rows[0].pin, '');
});

test('a store that fails gives a plain error and logs the cause', async () => {
  const logged = [];
  const store = await make();
  store.listContent = async () => { throw new Error('blobs down'); };
  const v = await run(store, { log: (...a) => logged.push(a) });
  assert.equal(v.error, LOAD_FAILED);
  assert.deepEqual(v.rows, []);
  assert.match(String(logged[0][1]), /blobs down/);
});

test('an unknown deploy context is the same plain error, not a guessed store', async () => {
  const v = await officeChecklists({ context: undefined, secret, origin, nowMs: 0, dir: '', log: () => {} });
  assert.equal(v.error, LOAD_FAILED);
  assert.equal(v.label, null);
});

test('storeLabel names the store in plain words', () => {
  assert.equal(storeLabel('production', ''), 'Production');
  for (const c of ['deploy-preview', 'branch-deploy', 'dev']) assert.equal(storeLabel(c, ''), 'Preview');
  assert.equal(storeLabel(undefined, '.checklist-data/work'), 'Local files in .checklist-data/work');
  assert.throws(() => storeLabel('staging', ''), /unknown deploy context/);
});
