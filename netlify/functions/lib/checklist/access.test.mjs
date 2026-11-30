import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mint } from '../token.mjs';
import {
  linkToken, checkLink, pinFor, pinDigest, checkPin, COOKIE_DAYS, cookieName,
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
test('a different secret changes the link token, the PIN and the cookie', () => {
  assert.notEqual(linkToken('s', 'acme'), linkToken('t', 'acme'));
  assert.notEqual(pinDigest('s', 'acme').toString('hex'), pinDigest('t', 'acme').toString('hex'));
  // Fixed secrets whose four-digit PINs differ, so this is not a 1-in-10,000 flake.
  assert.notEqual(pinFor('s', 'acme'), pinFor('t', 'acme'));
  assert.notEqual(sealCookie('s', 'acme', 0), sealCookie('t', 'acme', 0));
  assert.equal(openCookie('t', 'acme', sealCookie('s', 'acme', 0), 1), false);
});
test('a questionnaire token for the same slug does not open the checklist', () => {
  for (const form of ['intro', 'brand', 'website']) {
    assert.equal(checkLink('s', 'acme', mint('s', 'acme', form)), false, form);
  }
});
test('the PIN MAC input is never a token MAC input', () => {
  // A two-element PIN input once equalled mint(secret, 'checklist-pin', slug).
  const pin = pinDigest('s', 'acme').subarray(0, 16).toString('base64url');
  for (const [a, b] of [['acme', 'checklist'], ['checklist-pin', 'acme'], ['acme', 'checklist-pin'], ['acme', 'intro'], ['acme', 'v1']]) {
    assert.notEqual(mint('s', a, b), pin, `${a}, ${b}`);
  }
  assert.notEqual(pinFor('s', 'acme'), linkToken('s', 'acme'));
});
