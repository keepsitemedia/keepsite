import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestedOrder, neighbours, upNext, fitSitting, startSitting, queueRows, alsoOpen, nextQueued } from './order.mjs';

const s = (id, alongside = false) => ({ id, alongside });
const skeleton = {
  stages: [
    { id: 'a', sittings: [s('a1'), s('a2', true), s('a3')] },
    { id: 'b', sittings: [s('b1'), s('b2', true), s('b3')] },
  ],
};
const states = (over = {}) => (id) => over[id] ?? 'open';

test('suggested order is the main line in content order, then everything alongside', () => {
  assert.deepEqual(suggestedOrder(skeleton), ['a1', 'a3', 'b1', 'b3', 'a2', 'b2']);
  assert.deepEqual(suggestedOrder({}), []);
});

const order = suggestedOrder(skeleton);

test('previous and next are the nearest open sittings either side', () => {
  assert.deepEqual(neighbours(order, 'b1', states()), { prev: 'a3', next: 'b3' });
  assert.deepEqual(neighbours(order, 'a1', states()), { prev: null, next: 'a3' });
  assert.deepEqual(neighbours(order, 'b2', states()), { prev: 'a2', next: null });
});

test('previous and next step over done, skipped and waiting sittings', () => {
  const st = states({ a3: 'done', b3: 'waiting', a2: 'skipped' });
  assert.deepEqual(neighbours(order, 'b1', st), { prev: 'a1', next: 'b2' });
});

test('a done sitting still has neighbours by its place in the order', () => {
  assert.deepEqual(neighbours(order, 'a3', states({ a3: 'done' })), { prev: 'a1', next: 'b1' });
});

test('an unknown or missing current sitting has no previous and the first open as next', () => {
  assert.deepEqual(neighbours(order, null, states({ a1: 'done' })), { prev: null, next: 'a3' });
  assert.deepEqual(neighbours(order, 'zz', states()), { prev: null, next: 'a1' });
});

test('up next is the next open sittings after the current one, at most n', () => {
  assert.deepEqual(upNext(order, 'a1', states(), 3), ['a3', 'b1', 'b3']);
  assert.deepEqual(upNext(order, 'a1', states({ b1: 'waiting', a3: 'done' }), 5), ['b3', 'a2', 'b2']);
  assert.deepEqual(upNext(order, 'b2', states(), 5), ['a1', 'a3', 'b1', 'b3', 'a2'], 'after the last it carries on from the top');
  assert.deepEqual(upNext(order, 'b1', states({ a1: 'done', a3: 'done', b3: 'done', a2: 'done', b2: 'done' }), 5), [], 'never the current one');
  assert.deepEqual(upNext(order, null, states({ a1: 'done' }), 2), ['a3', 'b1']);
});

test('fit opens the first open sitting in suggested order whose time left fits', () => {
  const left = { a1: 30, a3: 15, b1: 5, b3: 45, a2: 10, b2: 20 };
  const leftOf = (id) => left[id];
  assert.deepEqual(fitSitting(order, states(), leftOf, 15), { id: 'a3', fits: true });
  assert.deepEqual(fitSitting(order, states(), leftOf, 5), { id: 'b1', fits: true });
  assert.deepEqual(fitSitting(order, states(), leftOf, 45), { id: 'a1', fits: true });
  assert.deepEqual(fitSitting(order, states({ a3: 'done' }), leftOf, 15), { id: 'b1', fits: true });
});

test('fit can answer with the sitting already open', () => {
  assert.deepEqual(fitSitting(order, states(), () => 10, 15), { id: 'a1', fits: true });
});

test('fit falls back to the shortest open sitting, first of equals, when nothing fits', () => {
  const left = { a1: 30, a3: 15, b1: 10, b3: 45, a2: 10, b2: 20 };
  assert.deepEqual(fitSitting(order, states(), (id) => left[id], 5), { id: 'b1', fits: false });
  assert.deepEqual(fitSitting(order, states({ b1: 'waiting' }), (id) => left[id], 5), { id: 'a2', fits: false });
});

test('fit finds nothing when nothing is open', () => {
  const all = (id) => (id ? 'done' : 'done');
  assert.equal(fitSitting(order, all, () => 5, 45), null);
});

test('start: a link wins, then the remembered sitting, then the suggestion', () => {
  const known = states({ b1: 'done', b3: 'waiting' });
  const base = { suggestedId: 'a1', stateOf: (id) => (order.includes(id) ? known(id) : undefined) };
  assert.deepEqual(startSitting({ ...base, hash: 'b1', remembered: 'a3' }), { id: 'b1', reason: 'link' });
  assert.deepEqual(startSitting({ ...base, hash: 'b3', remembered: 'a3' }), { id: 'a3', reason: 'resume' }, 'a waiting link is not opened');
  assert.deepEqual(startSitting({ ...base, hash: 'nope', remembered: 'b1' }), { id: 'a1', reason: 'suggested' }, 'a done memory is not reopened');
  assert.deepEqual(startSitting({ ...base, hash: null, remembered: 'a1' }), { id: 'a1', reason: 'suggested' }, 'remembering the suggestion is no resume');
  assert.deepEqual(startSitting({ ...base, hash: '', remembered: null }), { id: 'a1', reason: 'suggested' });
  assert.deepEqual(startSitting({ suggestedId: null, stateOf: states(), hash: null, remembered: null }), { id: null, reason: 'suggested' });
});

test('start: an unknown id is no sitting', () => {
  const stateOf = (id) => (id === 'a1' ? 'open' : undefined);
  assert.deepEqual(startSitting({ suggestedId: 'a1', stateOf, hash: 'zz', remembered: 'yy' }), { id: 'a1', reason: 'suggested' });
});

test('Up next shows five rows on a desk and three narrower', () => {
  assert.equal(queueRows(true), 5);
  assert.equal(queueRows(false), 3);
});

test('also open leaves out only the alongside pieces Up next shows', () => {
  const isAlong = (id) => id === 'a2' || id === 'b2';
  // From a1 the queue runs a3 b1 b3 a2 b2: the alongside pieces are 4th and 5th.
  const five = upNext(order, 'a1', states(), queueRows(true));
  assert.deepEqual(alsoOpen(order, 'a1', states(), isAlong, five), []);
  const three = upNext(order, 'a1', states(), queueRows(false));
  assert.deepEqual(alsoOpen(order, 'a1', states(), isAlong, three), ['a2', 'b2'], 'beyond the three shown, they stay in view');
});

test('also open holds only open alongside pieces, never the open one', () => {
  const isAlong = (id) => id === 'a2' || id === 'b2';
  assert.deepEqual(alsoOpen(order, 'a2', states(), isAlong, []), ['b2']);
  assert.deepEqual(alsoOpen(order, 'a1', states({ a2: 'done', b2: 'waiting' }), isAlong, []), []);
});

test('Next repeats the first Up next row only when that row is the same piece', () => {
  assert.equal(nextQueued('a3', ['a3', 'b1']), true);
  assert.equal(nextQueued('a3', []), false, 'no queue in view');
  assert.equal(nextQueued(null, ['a1']), false, 'no Next at all');
  assert.equal(nextQueued('b1', ['a3', 'b1']), false);
});

test('wherever there is a Next, it is the first Up next row', () => {
  const kinds = ['open', 'done', 'skipped', 'waiting'];
  for (let mask = 0; mask < 4 ** order.length; mask += 7) {
    const over = Object.fromEntries(order.map((id, i) => [id, kinds[Math.floor(mask / 4 ** i) % 4]]));
    for (const current of [null, ...order]) {
      const { next } = neighbours(order, current, states(over));
      if (next) assert.equal(upNext(order, current, states(over), 3)[0], next, `${current} ${JSON.stringify(over)}`);
    }
  }
});
