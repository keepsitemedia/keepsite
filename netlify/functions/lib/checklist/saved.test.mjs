import { test } from 'node:test';
import assert from 'node:assert/strict';
import { savedState, ago } from './saved.mjs';

const base = { online: true, busy: false, problem: null, heardAt: 1_000_000, now: 1_000_000 };
const at = (over) => savedState({ ...base, ...over });

test('quiet and up to date reads all saved with when the page last heard', () => {
  assert.deepEqual(at({}), { kind: 'saved', text: 'All your ticks are saved', detail: 'last checked just now' });
  assert.deepEqual(at({ now: base.heardAt + 90_000 }), { kind: 'saved', text: 'All your ticks are saved', detail: 'last checked 1 minute ago' });
});

test('a save in flight reads saving', () => {
  assert.equal(at({ busy: true }).text, 'Saving…');
  assert.equal(at({ busy: true }).kind, 'saving');
});

test('offline wins over everything but an expired PIN or stale page', () => {
  const off = at({ online: false, busy: true, problem: 'failed' });
  assert.equal(off.kind, 'offline');
  assert.equal(off.text, 'Offline. Ticks will not save until you are back.');
  assert.equal(at({ online: false, problem: 'expired' }).kind, 'stopped');
});

test('a failed save never reads as saved', () => {
  const r = at({ problem: 'failed' });
  assert.equal(r.kind, 'unsaved');
  assert.equal(r.text, 'Not saved');
  assert.notEqual(at({ problem: 'failed', busy: true }).text, 'All your ticks are saved');
});

test('an expired PIN or a stale page stops saving until a reload', () => {
  assert.deepEqual(at({ problem: 'expired' }), { kind: 'stopped', text: 'Not saving', detail: 'reload the page' });
  assert.deepEqual(at({ problem: 'stale', busy: true }), { kind: 'stopped', text: 'Not saving', detail: 'reload the page' });
});

test('before the page has heard from the server it says nothing about when', () => {
  assert.deepEqual(at({ heardAt: null }), { kind: 'saved', text: 'All your ticks are saved', detail: '' });
});

test('ago reads in whole words, minutes then hours', () => {
  assert.equal(ago(0), 'just now');
  assert.equal(ago(59_000), 'just now');
  assert.equal(ago(60_000), '1 minute ago');
  assert.equal(ago(44 * 60_000), '44 minutes ago');
  assert.equal(ago(60 * 60_000), '1 hour ago');
  assert.equal(ago(5 * 3600_000), '5 hours ago');
  assert.equal(ago(-5000), 'just now', 'a clock that went back');
});
