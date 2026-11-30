import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchSitting, sortSittings } from './filter.mjs';

const s = (id, extra = {}) => ({ id, title: id, stage: 'st-a', where: null, kind: null, minutes: 15, text: id, ...extra });
const any = { q: '', status: 'all', where: null, kind: null, stage: null, maxMinutes: null };
const f = (over) => ({ ...any, ...over });

test('no filters match every state', () => {
  for (const st of ['open', 'waiting', 'done', 'skipped']) assert.equal(matchSitting(s('a'), st, any), true);
});

test('todo matches open and waiting, done matches done and skipped', () => {
  const m = (state, status) => matchSitting(s('a'), state, f({ status }));
  assert.deepEqual(['open', 'waiting', 'done', 'skipped'].map((st) => m(st, 'todo')), [true, true, false, false]);
  assert.deepEqual(['open', 'waiting', 'done', 'skipped'].map((st) => m(st, 'done')), [false, false, true, true]);
});

test('where, kind and stage each filter alone by exact value', () => {
  const x = s('a', { where: 'Home page', kind: 'Photos', stage: 'st-b' });
  assert.equal(matchSitting(x, 'open', f({ where: 'Home page' })), true);
  assert.equal(matchSitting(x, 'open', f({ where: 'Footer' })), false);
  assert.equal(matchSitting(x, 'open', f({ kind: 'Photos' })), true);
  assert.equal(matchSitting(x, 'open', f({ kind: 'Words' })), false);
  assert.equal(matchSitting(x, 'open', f({ stage: 'st-b' })), true);
  assert.equal(matchSitting(x, 'open', f({ stage: 'st-a' })), false);
  assert.equal(matchSitting(s('b'), 'open', f({ where: 'Home page' })), false, 'no where never matches a chosen where');
});

test('maxMinutes keeps sittings at or under the limit', () => {
  assert.equal(matchSitting(s('a', { minutes: 15 }), 'open', f({ maxMinutes: 15 })), true);
  assert.equal(matchSitting(s('a', { minutes: 20 }), 'open', f({ maxMinutes: 15 })), false);
});

test('q matches when every word appears in text, any case, any order', () => {
  const x = s('a', { text: 'footer and menu add the tiktok link to the footer.' });
  assert.equal(matchSitting(x, 'open', f({ q: 'TikTok' })), true);
  assert.equal(matchSitting(x, 'open', f({ q: '  link   FOOTER ' })), true);
  assert.equal(matchSitting(x, 'open', f({ q: 'tiktok instagram' })), false);
  assert.equal(matchSitting(x, 'open', f({ q: '   ' })), true);
});

test('two filters combine with and', () => {
  const x = s('a', { where: 'Home page', minutes: 30 });
  assert.equal(matchSitting(x, 'open', f({ where: 'Home page', status: 'todo' })), true);
  assert.equal(matchSitting(x, 'done', f({ where: 'Home page', status: 'todo' })), false);
  assert.equal(matchSitting(x, 'open', f({ where: 'Home page', maxMinutes: 15 })), false);
});

test('suggested keeps document order', () => {
  const list = [s('a', { minutes: 30 }), s('b', { minutes: 10 })];
  assert.deepEqual(sortSittings(list, 'suggested').map((x) => x.id), ['a', 'b']);
});

test('shortest sorts by minutes and is stable on ties', () => {
  const list = [s('a', { minutes: 30 }), s('b', { minutes: 10 }), s('c', { minutes: 30 }), s('d', { minutes: 10 }), s('e', { minutes: 5 })];
  assert.deepEqual(sortSittings(list, 'shortest').map((x) => x.id), ['e', 'b', 'd', 'a', 'c']);
});

test('sorting never mutates its input', () => {
  const list = Object.freeze([s('a', { minutes: 30 }), s('b', { minutes: 10 })]);
  const out = sortSittings(list, 'shortest');
  assert.deepEqual(list.map((x) => x.id), ['a', 'b']);
  assert.notEqual(out, list);
  assert.notEqual(sortSittings(list, 'suggested'), list);
});
