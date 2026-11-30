import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { admit, submitPin, parseStep, lockTime } from './gate.mjs';
import { checklistStore } from './store.mjs';
import { linkToken, pinFor, sealCookie, cookieName } from './access.mjs';
import { memoryBackend } from '../office/backends.mjs';

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/sample.json', import.meta.url), 'utf8'));
const secret = 'test-secret';
const slug = fixture.slug;
const token = linkToken(secret, slug);
const wrongPin = pinFor(secret, slug) === '0000' ? '0001' : '0000';

async function seeded() {
  const s = checklistStore(memoryBackend());
  await s.putContent(slug, fixture);
  return s;
}

test('unset secret, bad slug, wrong token, no content are all missing', async () => {
  const s = await seeded();
  const base = { slug, token, cookieHeader: '', nowMs: 0 };
  assert.deepEqual(await admit({ ...base, secret: undefined }, s), { kind: 'missing' });
  assert.deepEqual(await admit({ ...base, secret: '' }, s), { kind: 'missing' });
  assert.deepEqual(await admit({ ...base, slug: '../etc', secret }, s), { kind: 'missing' });
  assert.deepEqual(await admit({ ...base, slug: null, secret }, s), { kind: 'missing' });
  assert.deepEqual(await admit({ ...base, token: linkToken(secret, 'other'), secret }, s), { kind: 'missing' });
  assert.deepEqual(await admit({ ...base, token: null, secret }, s), { kind: 'missing' });
  const empty = checklistStore(memoryBackend());
  assert.deepEqual(await admit({ ...base, secret }, empty), { kind: 'missing' });
});

test('a bad link never reads the store', async () => {
  const throwing = { ...memoryBackend(), async getText() { throw new Error('store read'); } };
  const s = checklistStore(throwing);
  const base = { slug, token: 'nope', cookieHeader: '', secret, nowMs: 0 };
  assert.deepEqual(await admit(base, s), { kind: 'missing' });
  assert.deepEqual(await admit({ ...base, token, slug: 'Bad Slug' }, s), { kind: 'missing' });
  assert.deepEqual(await admit({ ...base, token, secret: undefined }, s), { kind: 'missing' });
  assert.deepEqual(await submitPin({ slug, token: 'nope', pin: '1234', secret, nowMs: 0 }, s), { kind: 'missing' });
});

test('valid link without cookie is pin, and carries no content', async () => {
  const s = await seeded();
  const r = await admit({ slug, token, cookieHeader: '', secret, nowMs: 0 }, s);
  assert.deepEqual(Object.keys(r).sort(), ['kind', 'locked', 'untilMs']);
  assert.deepEqual(r, { kind: 'pin', locked: false, untilMs: null });
});

test('valid link and cookie is open', async () => {
  const s = await seeded();
  const cookieHeader = `other=1; ${cookieName(slug)}=${sealCookie(secret, slug, 0)}`;
  const r = await admit({ slug, token, cookieHeader, secret, nowMs: 1000 }, s);
  assert.equal(r.kind, 'open');
  assert.deepEqual(r.content, fixture);
});

test('a cookie for another slug, or a forged one, is pin', async () => {
  const s = await seeded();
  const other = `${cookieName(slug)}=${sealCookie(secret, 'other', 0)}`;
  assert.equal((await admit({ slug, token, cookieHeader: other, secret, nowMs: 0 }, s)).kind, 'pin');
  const forged = `${cookieName(slug)}=${sealCookie('not-the-secret', slug, 0)}`;
  assert.equal((await admit({ slug, token, cookieHeader: forged, secret, nowMs: 0 }, s)).kind, 'pin');
});

test('wrong pin counts down, fifth locks, locked refuses the right pin', async () => {
  const s = await seeded();
  const at = (pin, nowMs = 0) => submitPin({ slug, token, pin, secret, nowMs }, s);
  for (const left of [4, 3, 2, 1]) assert.deepEqual(await at(wrongPin), { kind: 'wrong', left });
  const locked = await at(wrongPin);
  assert.equal(locked.kind, 'locked');
  assert.equal(typeof locked.untilMs, 'number');
  assert.deepEqual(await at(pinFor(secret, slug)), { kind: 'locked', untilMs: locked.untilMs });
  // The PIN screen shows the lock on first load.
  assert.deepEqual(
    await admit({ slug, token, cookieHeader: '', secret, nowMs: 0 }, s),
    { kind: 'pin', locked: true, untilMs: locked.untilMs },
  );
  // After the lock expires the right PIN works again.
  assert.equal((await at(pinFor(secret, slug), locked.untilMs)).kind, 'ok');
});

test('a malformed pin counts as wrong', async () => {
  const s = await seeded();
  assert.deepEqual(await submitPin({ slug, token, pin: 'abcd', secret, nowMs: 0 }, s), { kind: 'wrong', left: 4 });
  assert.deepEqual(await submitPin({ slug, token, pin: undefined, secret, nowMs: 0 }, s), { kind: 'wrong', left: 3 });
});

test('right pin returns a cookie that admits', async () => {
  const s = await seeded();
  await submitPin({ slug, token, pin: wrongPin, secret, nowMs: 0 }, s);
  const r = await submitPin({ slug, token, pin: pinFor(secret, slug), secret, nowMs: 0 }, s);
  assert.equal(r.kind, 'ok');
  assert.match(r.cookie, new RegExp(`^${cookieName(slug)}=[^;]+; HttpOnly; Secure; SameSite=Lax; Path=/checklist/`));
  const cookieHeader = r.cookie.split(';')[0];
  const a = await admit({ slug, token, cookieHeader, secret, nowMs: 1000 }, s);
  assert.equal(a.kind, 'open');
  // The right PIN clears the wrong count.
  assert.deepEqual(await submitPin({ slug, token, pin: wrongPin, secret, nowMs: 0 }, s), { kind: 'wrong', left: 4 });
});

test('parseStep accepts a step tick or a sitting skip, nothing else', () => {
  assert.deepEqual(parseStep({ slug, t: token, id: 's-footer', done: true }),
    { slug, token, kind: 'step', id: 's-footer', value: true });
  assert.deepEqual(parseStep({ slug, t: token, sitting: 'si-verify', skipped: false }),
    { slug, token, kind: 'sitting', id: 'si-verify', value: false });
  for (const bad of [
    null, [], 'x', 3,
    { slug, t: token },
    { slug, t: token, id: 's-footer', done: true, sitting: 'si-verify', skipped: true },
    { slug, t: token, id: 's-footer', done: 'true' },
    { slug, t: token, id: 's-footer' },
    { slug, t: token, sitting: 'si-verify', skipped: 1 },
    { slug, t: token, id: '../x', done: true },
    { slug, t: token, id: 5, done: true },
  ]) assert.equal(parseStep(bad), null, JSON.stringify(bad));
});

test('lockTime reads in Denver time', () => {
  // 2026-11-29T22:45:00Z is 3:45 PM MST.
  assert.equal(lockTime(Date.UTC(2026, 10, 29, 22, 45)), '3:45 PM');
});
