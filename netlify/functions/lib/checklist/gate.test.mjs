import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { admit, admitRequest, submitPin, parseStep, lockTime } from './gate.mjs';
import { checklistStore } from './store.mjs';
import { linkToken, pinFor, sealCookie, cookieName, COOKIE_DAYS } from './access.mjs';
import { memoryBackend } from '../office/backends.mjs';

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/sample.json', import.meta.url), 'utf8'));
const secret = 'test-secret';
const slug = fixture.slug;
const token = linkToken(secret, slug);
const W = 15 * 60000;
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
  // base64url decoding is lenient, so a junk suffix would otherwise verify
  // and be reflected into the redirect and the form.
  assert.deepEqual(await admit({ ...base, token: `${token}!`, secret }, s), { kind: 'missing' });
  assert.deepEqual(await admit({ ...base, token: `${token}\r\n`, secret }, s), { kind: 'missing' });
  assert.deepEqual(await submitPin({ slug, token: `${token}!`, pin: pinFor(secret, slug), secret, nowMs: 0 }, s), { kind: 'missing' });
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

test('a valid cookie stays open while the PIN lock is engaged', async () => {
  const s = await seeded();
  for (let i = 0; i < 5; i++) await submitPin({ slug, token, pin: wrongPin, secret, nowMs: 0 }, s);
  assert.equal((await s.lockState(slug, 0)).locked, true);
  const cookieHeader = `${cookieName(slug)}=${sealCookie(secret, slug, 0)}`;
  assert.equal((await admit({ slug, token, cookieHeader, secret, nowMs: 0 }, s)).kind, 'open');
});

test('an expired cookie is pin', async () => {
  const s = await seeded();
  const cookieHeader = `${cookieName(slug)}=${sealCookie(secret, slug, 0)}`;
  const expMs = COOKIE_DAYS * 86400000;
  assert.equal((await admit({ slug, token, cookieHeader, secret, nowMs: expMs }, s)).kind, 'open');
  assert.equal((await admit({ slug, token, cookieHeader, secret, nowMs: expMs + 1 }, s)).kind, 'pin');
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
  // The lock runs to the end of the fixed window, not fifteen minutes on.
  assert.deepEqual(await at(wrongPin), { kind: 'locked', untilMs: W });
  assert.deepEqual(await at(pinFor(secret, slug), W - 1), { kind: 'locked', untilMs: W });
  // The PIN screen shows the lock on first load.
  assert.deepEqual(
    await admit({ slug, token, cookieHeader: '', secret, nowMs: W - 1 }, s),
    { kind: 'pin', locked: true, untilMs: W },
  );
  assert.deepEqual(
    await admit({ slug, token, cookieHeader: '', secret, nowMs: W }, s),
    { kind: 'pin', locked: false, untilMs: null },
  );
  // The next window starts fresh and the right PIN works again.
  assert.equal((await at(pinFor(secret, slug), W)).kind, 'ok');
});

test('a burst of parallel wrong pins costs a try each', async () => {
  const s = await seeded();
  const rs = await Promise.all(Array.from({ length: 20 }, () => submitPin({ slug, token, pin: wrongPin, secret, nowMs: 0 }, s)));
  assert.ok(rs.filter((r) => r.kind !== 'locked').length <= 5);
  assert.ok(rs.every((r) => r.kind === 'wrong' || r.kind === 'locked'));
  assert.deepEqual(await submitPin({ slug, token, pin: pinFor(secret, slug), secret, nowMs: 0 }, s), { kind: 'locked', untilMs: W });
});

test('a pin attempt is counted before the pin is checked', async () => {
  const s = await seeded();
  for (let i = 0; i < 4; i++) await submitPin({ slug, token, pin: wrongPin, secret, nowMs: 0 }, s);
  // Four wrong plus one right uses the last slot, and the right PIN still opens.
  assert.equal((await submitPin({ slug, token, pin: pinFor(secret, slug), secret, nowMs: 0 }, s)).kind, 'ok');
  assert.deepEqual(await s.lockState(slug, 0), { locked: false, untilMs: null });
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

test('admitRequest takes the secret and clock from deps and the cookie from the request', async () => {
  const s = await seeded();
  const cookie = `${cookieName(slug)}=${sealCookie(secret, slug, 0)}`;
  const req = new Request('https://x.test/', { headers: { cookie } });
  assert.equal((await admitRequest(req, slug, token, { store: s, secret, now: () => 1000 })).kind, 'open');
  const expired = COOKIE_DAYS * 86400000 + 1;
  assert.equal((await admitRequest(req, slug, token, { store: s, secret, now: () => expired })).kind, 'pin');
  assert.equal((await admitRequest(req, slug, token, { store: s, secret: undefined, now: () => 1000 })).kind, 'missing');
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
