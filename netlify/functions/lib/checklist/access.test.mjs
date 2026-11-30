import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  linkToken, checkLink, pinFor, checkPin, COOKIE_DAYS, cookieName,
  sealCookie, openCookie, setCookieHeader, readCookie,
} from './access.mjs';

test('link token verifies for its slug only', () => {
  const t = linkToken('s', 'acme');
  assert.equal(checkLink('s', 'acme', t), true);
  assert.equal(checkLink('s', 'other', t), false);
  assert.equal(checkLink('s', 'acme', 'nope'), false);
});
test('pin is four digits and stable', () => {
  const p = pinFor('s', 'acme'); assert.match(p, /^\d{4}$/); assert.equal(p, pinFor('s', 'acme'));
  assert.notEqual(pinFor('s', 'acme'), pinFor('s', 'other'));
});
test('pin does not reveal the link token', () => {
  assert.notEqual(pinFor('s', 'acme'), linkToken('s', 'acme'));
});
test('checkPin rejects non-digits, wrong length, wrong pin', () => {
  for (const bad of ['', '123', '12345', 'abcd', null, undefined]) assert.equal(checkPin('s', 'acme', bad), false);
  assert.equal(checkPin('s', 'acme', pinFor('s', 'acme')), true);
});
test('cookie opens for its slug until it expires', () => {
  const c = sealCookie('s', 'acme', 0);
  assert.equal(openCookie('s', 'acme', c, 1), true);
  assert.equal(openCookie('s', 'other', c, 1), false);
  assert.equal(openCookie('s', 'acme', c, 90 * 86400000 + 1), false);
  assert.equal(openCookie('s', 'acme', c.replace(/^\d+/, '99999999999999'), 1), false);
  for (const bad of ['', 'x', '1.', null]) assert.equal(openCookie('s', 'acme', bad, 1), false);
});
test('set-cookie header carries the required attributes', () => {
  const h = setCookieHeader('acme', 'v');
  for (const part of ['ks_cl_acme=v', 'HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/checklist/', 'Max-Age=7776000']) assert.ok(h.includes(part));
});
test('cookie name and lifetime', () => {
  assert.equal(cookieName('acme'), 'ks_cl_acme');
  assert.equal(COOKIE_DAYS, 90);
});
test('readCookie finds its cookie among others and tolerates empty headers', () => {
  assert.equal(readCookie('a=1; ks_cl_acme=val; b=2', 'acme'), 'val');
  assert.equal(readCookie('a=1; ks_cl_other=val', 'acme'), null);
  for (const empty of [null, undefined, '']) assert.equal(readCookie(empty, 'acme'), null);
});
