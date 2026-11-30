// The pure decision behind the office guard, split out of src/middleware.ts
// so it can run under node --test instead of only inside an Astro/Netlify
// Edge request. middleware.ts is left as a thin adapter over this.

// netlify.toml headers reach static files only, so every rendered office
// response carries its own. These are the "/*" values from netlify.toml,
// verbatim, plus the two office-only additions (X-Robots-Tag, Cache-Control)
// that make an office response uncacheable and unindexable everywhere.
export const OFFICE_HEADERS = {
  'X-Robots-Tag': 'noindex, nofollow',
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  'Content-Security-Policy':
    // Kept identical to the "/*" policy in netlify.toml (a test holds them
    // together). The Google domains serve the public site's analytics; no
    // office or signing page ever loads them.
    "default-src 'self'; img-src 'self' data: https://*.google-analytics.com https://*.googletagmanager.com; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' https://www.googletagmanager.com; connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; upgrade-insecure-requests",
};

export const isOffice = (pathname) => /^\/office(\/|$)/.test(pathname);
// The calendar feed authenticates with its own bearer token, so the session
// guard steps aside for it the way it does for the login route.
export const isPublic = (pathname) =>
  pathname === '/office/login/' || pathname === '/office/api/login' || pathname === '/office/api/feed';
export const isApi = (pathname) => pathname.startsWith('/office/api/');
// The client signing page: no session, so it never reaches requireAdmin,
// but it still needs the office response headers (CSP, no-store, noindex).
export const isSign = (pathname) => /^\/sign(\/|$)/.test(pathname);
// The client checklist: its own link, PIN and cookie, no session, and the
// same office headers so a client's tasks are never cached or indexed.
export const isChecklist = (pathname) => /^\/checklist(\/|$)/.test(pathname);

// auth is a requireAdmin() result; only read when the path is office and
// not public, so decide() never needs it for skip/public paths.
export function decide(pathname, auth) {
  if (isSign(pathname)) return { kind: 'public' };
  if (!isOffice(pathname)) return { kind: 'skip' };
  if (isPublic(pathname)) return { kind: 'public' };
  if (!auth.ok) {
    return isApi(pathname)
      ? { kind: 'refuse', status: 401 }
      : { kind: 'refuse', status: 302, location: `/office/login/?next=${encodeURIComponent(pathname)}` };
  }
  return { kind: 'pass', admin: auth.user ?? null, csrf: auth.csrf };
}

export function applyHeaders(res) {
  for (const [k, v] of Object.entries(OFFICE_HEADERS)) res.headers.set(k, v);
  return res;
}
