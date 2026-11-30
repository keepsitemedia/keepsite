import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchSitting, sortSittings, facetCounts } from './filter.mjs';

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

test('a time band keeps open sittings with minutes from its lower to its upper bound', () => {
  const band = f({ minMinutes: 6, maxMinutes: 15 });
  assert.equal(matchSitting(s('a', { minutes: 15 }), 'open', band), true);
  assert.equal(matchSitting(s('a', { minutes: 6 }), 'open', band), true);
  assert.equal(matchSitting(s('a', { minutes: 5 }), 'open', band), false, 'a shorter task belongs to the band below');
  assert.equal(matchSitting(s('a', { minutes: 16 }), 'open', band), false);
  assert.equal(matchSitting(s('a', { minutes: 4 }), 'open', f({ maxMinutes: 5 })), true, 'no lower bound reads as from 1');
  // A time means a task she could finish in it now: done, skipped and waiting ones never fit.
  for (const st of ['done', 'skipped', 'waiting']) assert.equal(matchSitting(s('a', { minutes: 0 }), st, f({ maxMinutes: 15 })), false, st);
});

test('q matches when every word appears in text, any case, any order', () => {
  const x = s('a', { text: 'footer and menu add the tiktok link to the footer.' });
  assert.equal(matchSitting(x, 'open', f({ q: 'TikTok' })), true);
  assert.equal(matchSitting(x, 'open', f({ q: '  link   FOOTER ' })), true);
  assert.equal(matchSitting(x, 'open', f({ q: 'tiktok instagram' })), false);
  assert.equal(matchSitting(x, 'open', f({ q: '   ' })), true);
});

test('a query word matches at the start of a word only, as the snippet marks it', () => {
  const x = s('a', { text: 'salted rim\nwrite the alt text. e-mail the café' });
  assert.equal(matchSitting(x, 'open', f({ q: 'alt' })), true, 'alt text');
  assert.equal(matchSitting(s('b', { text: 'salted rim' }), 'open', f({ q: 'alt' })), false, 'not inside Salted');
  assert.equal(matchSitting(x, 'open', f({ q: 'mail' })), true, 'after a hyphen');
  assert.equal(matchSitting(x, 'open', f({ q: 'caf' })), true, 'any script');
  assert.equal(matchSitting(x, 'open', f({ q: 'ext' })), false);
  assert.equal(matchSitting(s('c', { text: 'price (£40)' }), 'open', f({ q: '(£4' })), true, 'symbols are matched as typed');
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

test('facet counts say how many sittings each value would leave, given the other filters', () => {
  const list = [
    s('a', { where: 'Home', kind: 'Words', minutes: 10 }),
    s('b', { where: 'Home', kind: 'Photos', minutes: 30 }),
    s('c', { where: 'About', kind: 'Words', minutes: 10 }),
    s('d', { where: null, kind: 'Words', minutes: 10 }),
  ];
  const state = { a: 'open', b: 'open', c: 'done', d: 'open' };
  const stateOf = (x) => state[x.id];
  const todo = f({ status: 'todo' });
  assert.deepEqual([...facetCounts(list, stateOf, todo, 'where')], [['Home', 2], ['About', 0]]);
  assert.deepEqual([...facetCounts(list, stateOf, todo, 'kind')], [['Words', 2], ['Photos', 1]]);
  // The facet's own choice does not narrow its own counts; the other facet's does.
  assert.deepEqual([...facetCounts(list, stateOf, f({ status: 'todo', where: 'Home' }), 'where')], [['Home', 2], ['About', 0]]);
  assert.deepEqual([...facetCounts(list, stateOf, f({ status: 'todo', where: 'Home' }), 'kind')], [['Words', 1], ['Photos', 1]]);
  // A time leaves only open sittings: c is done, so About has none.
  assert.deepEqual([...facetCounts(list, stateOf, f({ status: 'all', maxMinutes: 15 }), 'where')], [['Home', 1], ['About', 0]]);
  assert.deepEqual([...facetCounts(list, stateOf, f({ status: 'all', q: 'zzz' }), 'where')], [['Home', 0], ['About', 0]]);
});

test('facet values come in the order they first appear, blanks left out', () => {
  const list = [s('a', { kind: 'B' }), s('b', { kind: '' }), s('c', { kind: 'A' }), s('d', { kind: 'B' })];
  assert.deepEqual([...facetCounts(list, () => 'open', any, 'kind').keys()], ['B', 'A']);
});
