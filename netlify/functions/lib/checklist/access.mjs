// The PIN and cookie are derived from the same secret as the link token, so
// nothing is stored per client. A link token is mint() over the two-element
// array [slug, 'checklist'], the same shape every questionnaire token uses.
// The PIN and cookie MACs are over three-element arrays that start with
// their own label, so neither can share an input with any token, or with
// each other.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { mint, verify } from '../token.mjs';

const FORM = 'checklist';
export const COOKIE_DAYS = 90;
const DAY_MS = 86400000;

const hmac = (secret, parts) => createHmac('sha256', secret).update(JSON.stringify(parts));
// Exported for the test that holds it apart from every token.
export const pinDigest = (secret, slug) => hmac(secret, ['checklist-pin', slug, 'v1']).digest();

export const linkToken = (secret, slug) => mint(secret, slug, FORM);
export const checkLink = (secret, slug, token) => verify(secret, slug, FORM, token);

export function pinFor(secret, slug) {
  const n = pinDigest(secret, slug).readUInt32BE(0) % 10000;
  return String(n).padStart(4, '0');
}

export function checkPin(secret, slug, pin) {
  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) return false;
  return timingSafeEqual(Buffer.from(pin), Buffer.from(pinFor(secret, slug)));
}

export const cookieName = (slug) => `ks_cl_${slug}`;

const cookieMac = (secret, slug, expMs) =>
  hmac(secret, ['checklist-cookie', slug, expMs]).digest('base64url');

export function sealCookie(secret, slug, nowMs) {
  const expMs = nowMs + COOKIE_DAYS * DAY_MS;
  return `${expMs}.${cookieMac(secret, slug, expMs)}`;
}

export function openCookie(secret, slug, value, nowMs) {
  if (typeof value !== 'string') return false;
  const m = /^(\d+)\.([\w-]+)$/.exec(value);
  if (!m) return false;
  const expMs = Number(m[1]);
  const given = Buffer.from(m[2]);
  const want = Buffer.from(cookieMac(secret, slug, expMs));
  if (given.length !== want.length || !timingSafeEqual(given, want)) return false;
  return nowMs <= expMs;
}

export const setCookieHeader = (slug, value) =>
  `${cookieName(slug)}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/checklist/; Max-Age=${COOKIE_DAYS * 86400}`;

export function readCookie(cookieHeader, slug) {
  if (!cookieHeader) return null;
  const prefix = `${cookieName(slug)}=`;
  for (const part of cookieHeader.split(';')) {
    const p = part.trim();
    if (p.startsWith(prefix)) return p.slice(prefix.length);
  }
  return null;
}
