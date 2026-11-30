import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveQueue, timeoutSignal, disagreeing } from './save-queue.mjs';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

// A send that records overlap and order, finishing each job after ms.
function recorder(ms = 2) {
  const seen = { inFlight: 0, peak: 0, started: [], finished: [] };
  const send = async (job) => {
    seen.inFlight += 1;
    seen.peak = Math.max(seen.peak, seen.inFlight);
    seen.started.push(job);
    await tick(ms);
    seen.inFlight -= 1;
    seen.finished.push(job);
    if (job === 'reject') throw new Error('save failed');
    return job;
  };
  return { seen, send };
}

test('five jobs enqueued at once never overlap and finish in order', async () => {
  const { seen, send } = recorder();
  const enqueue = saveQueue(send);
  const results = await Promise.all([1, 2, 3, 4, 5].map((n) => enqueue(n)));
  assert.equal(seen.peak, 1);
  assert.deepEqual(seen.finished, [1, 2, 3, 4, 5]);
  assert.deepEqual(results, [1, 2, 3, 4, 5]);
});

test('a job that rejects is followed by the next job', async () => {
  const { seen, send } = recorder();
  const enqueue = saveQueue(send);
  const a = enqueue('reject');
  const b = enqueue('b');
  await assert.rejects(a, /save failed/);
  assert.equal(await b, 'b');
  assert.deepEqual(seen.started, ['reject', 'b']);
});

test('a job that never settles is ended by the timeout and the next job runs', async () => {
  const started = [];
  let hungSignal = null;
  const send = (job, signal) => {
    started.push(job);
    if (job === 'hang') { hungSignal = signal; return new Promise(() => {}); }
    return Promise.resolve(job);
  };
  const enqueue = saveQueue(send, { timeoutMs: 20 });
  // Node unrefs AbortSignal.timeout's timer; with nothing else pending the
  // test would end before the timeout fires.
  const keepAlive = setTimeout(() => {}, 1000);
  const t0 = Date.now();
  const a = enqueue('hang');
  const b = enqueue('b');
  await assert.rejects(a);
  clearTimeout(keepAlive);
  assert.equal(hungSignal.aborted, true, 'the hung send is told to stop');
  assert.equal(await b, 'b');
  assert.deepEqual(started, ['hang', 'b']);
  assert.ok(Date.now() - t0 < 1000);
});

test('idle fires once after the last job, and says whether any failed', async () => {
  const { send } = recorder();
  const calls = [];
  const enqueue = saveQueue(send, { onIdle: (failed) => calls.push(failed) });
  const jobs = ['a', 'reject', 'c', 'd', 'e'].map((j) => enqueue(j).catch(() => {}));
  await Promise.all(jobs);
  await tick(5);
  assert.deepEqual(calls, [true]);
  await enqueue('f');
  await tick(5);
  assert.deepEqual(calls, [true, false]);
});

test('timeoutSignal aborts without AbortSignal.timeout', async () => {
  const native = AbortSignal.timeout;
  AbortSignal.timeout = undefined;
  try {
    const t = timeoutSignal(10);
    assert.equal(t.signal.aborted, false);
    await tick(30);
    assert.equal(t.signal.aborted, true);
    const u = timeoutSignal(10);
    u.clear();
    await tick(30);
    assert.equal(u.signal.aborted, false, 'clear stops the fallback timer');
  } finally {
    AbortSignal.timeout = native;
  }
});

test('disagreeing keeps only the failed saves the server does not yet hold', () => {
  const wanted = new Map([['step:a', true], ['step:b', false], ['step:c', true], ['skip:si-x', true]]);
  const progress = { steps: { a: { at: 't' }, b: { at: 't' } }, skipped: { 'si-x': { at: 't' } }, updatedAt: 't' };
  assert.deepEqual([...disagreeing(wanted, progress)], [['step:b', false], ['step:c', true]]);
  assert.equal(wanted.size, 4, 'the input is left alone');
  assert.equal(disagreeing(new Map([['step:a', true], ['step:b', false]]), { steps: { a: {} }, skipped: {} }).size, 0);
  assert.equal(disagreeing(new Map([['step:a', false]]), { steps: null }).size, 0);
});
