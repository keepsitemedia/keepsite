import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sittingLeft, stageLeft, overallLeft, leftLabel, minutesLabel, todayCount, totalLabel, stageLine, headLine } from './estimate.mjs';

const sk = (id, minutes, steps, extra = {}) => ({
  id, minutes, alongside: false, skippable: false, waitsOn: [],
  steps: steps.map((s) => ({ id: s })), ...extra,
});
const skeleton = {
  stages: [
    { id: 'a', sittings: [sk('x', 20, ['x1', 'x2', 'x3', 'x4']), sk('y', 15, ['y1'], { skippable: true })] },
    { id: 'b', sittings: [sk('z', 45, ['z1', 'z2', 'z3'], { waitsOn: ['x'] })] },
  ],
};
const p = (steps = [], skipped = []) => ({
  steps: Object.fromEntries(steps.map((s) => [s, { at: '2026-11-30T10:00:00.000Z' }])),
  skipped: Object.fromEntries(skipped.map((s) => [s, { at: '2026-11-30T10:00:00.000Z' }])),
  updatedAt: null,
});

test('a sitting has its minutes left in proportion to the steps not ticked', () => {
  const x = skeleton.stages[0].sittings[0];
  assert.equal(sittingLeft(x, p()), 20);
  assert.equal(sittingLeft(x, p(['x1'])), 15);
  assert.equal(sittingLeft(x, p(['x1', 'x2', 'x3'])), 5);
  assert.equal(sittingLeft(x, p(['x1', 'x2', 'x3', 'x4'])), 0);
});

test('a part-done sitting rounds up to a whole minute, never to zero', () => {
  const z = skeleton.stages[1].sittings[0];
  assert.equal(sittingLeft(z, p(['z1'])), 30);
  assert.equal(sittingLeft(sk('q', 10, ['a', 'b', 'c']), p(['a', 'b'])), 4);
});

test('a skipped sitting has nothing left, even with steps open', () => {
  const y = skeleton.stages[0].sittings[1];
  assert.equal(sittingLeft(y, p([], ['y'])), 0);
  assert.equal(sittingLeft(sk('n', 15, ['n1']), p([], ['n'])), 15, 'a skip on a sitting that cannot be skipped is ignored');
});

test('a waiting sitting still counts as work left', () => {
  assert.equal(stageLeft(skeleton.stages[1], p()), 45);
});

test('stage and overall add up their sittings', () => {
  assert.equal(stageLeft(skeleton.stages[0], p()), 35);
  assert.equal(stageLeft(skeleton.stages[0], p(['x1'], ['y'])), 15);
  assert.equal(overallLeft(skeleton, p()), 80);
  assert.equal(overallLeft(skeleton, p(['x1', 'x2', 'x3', 'x4', 'y1', 'z1', 'z2', 'z3'])), 0);
});

test('missing progress parts count as nothing ticked', () => {
  assert.equal(overallLeft(skeleton, { steps: null, skipped: undefined }), 80);
  assert.equal(overallLeft({}, p()), 0);
});

test('the label speaks in whole words: minutes under an hour, hours rounded plainly', () => {
  assert.equal(leftLabel(0), 'Done');
  assert.equal(leftLabel(4), '5 minutes left');
  assert.equal(leftLabel(20), '20 minutes left');
  assert.equal(leftLabel(58), 'about 1 hour left');
  assert.equal(leftLabel(60), 'about 1 hour left');
  assert.equal(leftLabel(80), 'about 1½ hours left');
  assert.equal(leftLabel(100), 'about 1½ hours left');
  assert.equal(leftLabel(110), 'about 2 hours left');
  assert.equal(leftLabel(150), 'about 2½ hours left');
  assert.equal(leftLabel(181), 'about 3 hours left');
  assert.equal(leftLabel(245), 'about 4 hours left');
  assert.equal(leftLabel(3060), 'about 51 hours left');
});

test('a number of minutes is said in full, one or many', () => {
  assert.equal(minutesLabel(1), '1 minute');
  assert.equal(minutesLabel(5), '5 minutes');
  assert.equal(minutesLabel(45), '45 minutes');
});

test('today counts ticks made since local midnight, and nothing else', () => {
  const now = new Date(2026, 10, 30, 15, 0, 0);
  const at = (d) => ({ at: d.toISOString() });
  const progress = {
    steps: {
      a: at(new Date(2026, 10, 30, 0, 0, 1)),
      b: at(new Date(2026, 10, 30, 14, 59)),
      c: at(new Date(2026, 10, 29, 23, 59, 59)),
      d: at(new Date(2026, 9, 30, 12)),
      e: { at: 'not a date' },
      f: {},
      g: true,
    },
    skipped: { s: at(new Date(2026, 10, 30, 9)) },
  };
  assert.equal(todayCount(progress, now), 2);
  assert.equal(todayCount({ steps: null }, now), 0);
  assert.equal(todayCount(null, now), 0);
});

test('a tick stamped later today than the clock (another device ahead) still counts', () => {
  const now = new Date(2026, 10, 30, 9);
  const progress = { steps: { a: { at: new Date(2026, 10, 30, 9, 5).toISOString() } } };
  assert.equal(todayCount(progress, now), 1);
});

test('the whole-list line reads as a sentence, and says when nothing is left', () => {
  assert.equal(totalLabel(3060), 'In all, about 51 hours of work left.');
  assert.equal(totalLabel(20), 'In all, 20 minutes of work left.');
  assert.equal(totalLabel(0), 'Nothing left to do.');
});

test('the stage line leads with the stage, its count and its time', () => {
  assert.equal(stageLine('Cleanup sprint', 0, 21, 290), 'Cleanup sprint: 0 of 21 done, about 5 hours');
  assert.equal(stageLine('Tracking', 2, 6, 25), 'Tracking: 2 of 6 done, 25 minutes');
  assert.equal(stageLine('Tracking', 6, 6, 0), 'Tracking: all 6 done');
  assert.equal(stageLine('Waiting', 0, 3, 0), 'Waiting: 0 of 3 done');
});

test('the head names the stage she is in, or says why there is none', () => {
  const here = { title: 'Tracking', done: 2, total: 6, minutes: 25 };
  assert.equal(headLine(here, false), 'Tracking: 2 of 6 done, 25 minutes');
  assert.equal(headLine(here, true), 'Tracking: 2 of 6 done, 25 minutes', 'a waiting piece elsewhere does not change it');
  assert.equal(headLine(null, false), 'Everything is done');
  assert.equal(headLine(null, true), 'Nothing is open just now');
});
