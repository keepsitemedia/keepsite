import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checklistStore, storeName } from './store.mjs';
import { memoryBackend } from '../office/backends.mjs';

test('two devices ticking different steps both survive', async () => {
  const s = checklistStore(memoryBackend());
  await s.setStep('acme', 'a', true, 't1'); await s.setStep('acme', 'b', true, 't2');
  assert.deepEqual(Object.keys((await s.getProgress('acme')).steps).sort(), ['a', 'b']);
});
test('unticking removes the step and stamps updatedAt', async () => {
  const s = checklistStore(memoryBackend());
  await s.setStep('acme', 'a', true, 't1');
  const p = await s.setStep('acme', 'a', false, 't2');
  assert.deepEqual(p.steps, {});
  assert.equal(p.updatedAt, 't2');
  assert.deepEqual((await s.getProgress('acme')).steps, {});
});
test('skipping sets and clears a sitting', async () => {
  const s = checklistStore(memoryBackend());
  let p = await s.setSkipped('acme', 'sit-1', true, 't1');
  assert.deepEqual(p.skipped, { 'sit-1': { at: 't1' } });
  p = await s.setSkipped('acme', 'sit-1', false, 't2');
  assert.deepEqual(p.skipped, {});
  assert.equal(p.updatedAt, 't2');
});
test('progress is empty when missing or corrupt, and fills missing maps', async () => {
  const b = memoryBackend(); const s = checklistStore(b);
  assert.deepEqual(await s.getProgress('acme'), { steps: {}, skipped: {}, updatedAt: null });
  await b.setText('progress/acme.json', '{nope');
  assert.deepEqual(await s.getProgress('acme'), { steps: {}, skipped: {}, updatedAt: null });
  await b.setText('progress/acme.json', JSON.stringify({ steps: { a: { at: 't' } }, updatedAt: 'x' }));
  assert.deepEqual(await s.getProgress('acme'), { steps: { a: { at: 't' } }, skipped: {}, updatedAt: 'x' });
});
test('resetProgress removes progress only', async () => {
  const s = checklistStore(memoryBackend());
  await s.putContent('acme', { a: 1 });
  await s.setStep('acme', 'a', true, 't1');
  await s.resetProgress('acme');
  assert.deepEqual((await s.getProgress('acme')).steps, {});
  assert.deepEqual(await s.getContent('acme'), { a: 1 });
});
test('content round-trips', async () => {
  const s = checklistStore(memoryBackend());
  await s.putContent('acme', { title: 'x' });
  assert.deepEqual(await s.getContent('acme'), { title: 'x' });
});
test('bad slug throws; missing content is null; corrupt content is null', async () => {
  const b = memoryBackend(); const s = checklistStore(b);
  for (const bad of ['', 'A', '../x', 'a/b', '-a'])
    await assert.rejects(s.getContent(bad), /bad slug/);
  await assert.rejects(s.wrongPin('Bad', 0), /bad slug/);
  await assert.rejects(s.setStep('Bad', 'a', true, 't'), /bad slug/);
  assert.equal(await s.getContent('acme'), null);
  await b.setText('content/acme.json', '{nope');
  assert.equal(await s.getContent('acme'), null);
});
test('bad step or sitting id throws', async () => {
  const s = checklistStore(memoryBackend());
  await assert.rejects(s.setStep('acme', 'A b', true, 't'), /bad/);
  await assert.rejects(s.setSkipped('acme', '../x', true, 't'), /bad/);
});
test('fifth wrong pin locks for fifteen minutes, then unlocks', async () => {
  const s = checklistStore(memoryBackend());
  const left = [];
  for (let i = 0; i < 4; i++) { const r = await s.wrongPin('acme', 0); assert.equal(r.locked, false); left.push(r.left); }
  assert.deepEqual(left, [4, 3, 2, 1]);
  assert.deepEqual(await s.wrongPin('acme', 0), { locked: true, untilMs: 900000, left: 0 });
  assert.equal((await s.lockState('acme', 899999)).locked, true);
  assert.equal((await s.lockState('acme', 900000)).locked, false);
});
test('lockState for a missing key is unlocked', async () => {
  const s = checklistStore(memoryBackend());
  assert.deepEqual(await s.lockState('acme', 5), { locked: false, untilMs: null });
});
test('wrong pin while locked does not extend the lock', async () => {
  const s = checklistStore(memoryBackend());
  for (let i = 0; i < 5; i++) await s.wrongPin('acme', 0);
  assert.deepEqual(await s.wrongPin('acme', 60000), { locked: true, untilMs: 900000, left: 0 });
  assert.equal((await s.lockState('acme', 900000)).locked, false);
});
test('after a lock expires the count starts fresh', async () => {
  const s = checklistStore(memoryBackend());
  for (let i = 0; i < 5; i++) await s.wrongPin('acme', 0);
  assert.deepEqual(await s.wrongPin('acme', 900000), { locked: false, untilMs: null, left: 4 });
});
test('a right pin clears the wrong count', async () => {
  const s = checklistStore(memoryBackend());
  for (let i = 0; i < 4; i++) await s.wrongPin('acme', 0);
  await s.rightPin('acme');
  for (let i = 0; i < 4; i++) assert.equal((await s.wrongPin('acme', 0)).locked, false);
  assert.equal((await s.lockState('acme', 0)).locked, false);
});
test('storeName keeps previews out of production', () => {
  assert.equal(storeName('production'), 'checklists');
  for (const c of ['deploy-preview', 'branch-deploy', 'dev', undefined]) assert.equal(storeName(c), 'checklists-preview');
});
test('default backend is chosen when called, not at import', async () => {
  const dir = await (await import('node:fs/promises')).mkdtemp((await import('node:os')).tmpdir() + '/cl-');
  const prev = process.env.CHECKLIST_STORE_DIR;
  process.env.CHECKLIST_STORE_DIR = dir;
  try {
    const s = checklistStore();
    await s.putContent('acme', { ok: true });
    const fs = await import('node:fs/promises');
    assert.match(await fs.readFile(`${dir}/content/acme.json`, 'utf8'), /ok/);
  } finally {
    if (prev === undefined) delete process.env.CHECKLIST_STORE_DIR; else process.env.CHECKLIST_STORE_DIR = prev;
  }
});
