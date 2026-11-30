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
  await assert.rejects(s.claimAttempt('Bad', 0), /bad slug/);
  await assert.rejects(s.lockState('Bad', 0), /bad slug/);
  await assert.rejects(s.rightPin('Bad'), /bad slug/);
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
const W = 15 * 60000;
test('five claims succeed, the sixth is refused until the window ends', async () => {
  const s = checklistStore(memoryBackend());
  const now = 3 * W + 1234;
  const left = [];
  for (let i = 0; i < 5; i++) {
    const r = await s.claimAttempt('acme', now);
    assert.equal(r.claimed, true);
    assert.equal(r.untilMs, null);
    left.push(r.left);
  }
  assert.deepEqual(left, [4, 3, 2, 1, 0]);
  assert.deepEqual(await s.claimAttempt('acme', now), { claimed: false, left: 0, untilMs: 4 * W });
});
test('the lock holds to the end of the window and no further', async () => {
  const s = checklistStore(memoryBackend());
  for (let i = 0; i < 5; i++) await s.claimAttempt('acme', W);
  assert.deepEqual(await s.lockState('acme', W), { locked: true, untilMs: 2 * W });
  assert.deepEqual(await s.lockState('acme', 2 * W - 1), { locked: true, untilMs: 2 * W });
  assert.deepEqual(await s.lockState('acme', 2 * W), { locked: false, untilMs: null });
});
test('a new window starts fresh', async () => {
  const s = checklistStore(memoryBackend());
  for (let i = 0; i < 5; i++) await s.claimAttempt('acme', 0);
  assert.deepEqual(await s.claimAttempt('acme', W), { claimed: true, left: 4, untilMs: null });
});
test('lockState with fewer than five claims is unlocked', async () => {
  const s = checklistStore(memoryBackend());
  assert.deepEqual(await s.lockState('acme', 5), { locked: false, untilMs: null });
  for (let i = 0; i < 4; i++) await s.claimAttempt('acme', 5);
  assert.deepEqual(await s.lockState('acme', 5), { locked: false, untilMs: null });
});
test('parallel claims never hand out more than five slots', async () => {
  const s = checklistStore(memoryBackend());
  const rs = await Promise.all(Array.from({ length: 20 }, () => s.claimAttempt('acme', 0)));
  assert.equal(rs.filter((r) => r.claimed).length, 5);
  assert.deepEqual(rs.filter((r) => r.claimed).map((r) => r.left).sort(), [0, 1, 2, 3, 4]);
});
test('a right pin clears every window for that slug only', async () => {
  const b = memoryBackend(); const s = checklistStore(b);
  for (let i = 0; i < 5; i++) await s.claimAttempt('acme', 0);
  await s.claimAttempt('acme', W);
  await s.claimAttempt('acme-two', 0);
  await s.rightPin('acme');
  assert.deepEqual(await b.list('locks/acme/'), []);
  assert.deepEqual(await b.list('locks/acme-two/'), ['locks/acme-two/0/1']);
  assert.deepEqual(await s.claimAttempt('acme', 0), { claimed: true, left: 4, untilMs: null });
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
