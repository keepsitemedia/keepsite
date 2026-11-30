export const prerender = false;
import type { APIRoute } from 'astro';
import { checklistStore } from '../../../../netlify/functions/lib/checklist/store.mjs';
import { submitPin, notFound } from '../../../../netlify/functions/lib/checklist/gate.mjs';

type Pin =
  | { kind: 'missing' }
  | { kind: 'locked'; untilMs: number }
  | { kind: 'wrong'; left: number }
  | { kind: 'ok'; cookie: string };

const field = (form: FormData | null, name: string) => {
  const v = form?.get(name);
  return typeof v === 'string' ? v : '';
};

export const POST: APIRoute = async ({ request }) => {
  // A body that is not a form reads as empty fields, which submitPin answers
  // as missing.
  const form = await request.formData().catch(() => null);
  const slug = field(form, 'slug');
  const t = field(form, 't');
  const r = (await submitPin(
    { slug, token: t, pin: field(form, 'pin'), secret: process.env.KEEPSITE_TOKEN_SECRET, nowMs: Date.now() },
    checklistStore(),
  )) as Pin;
  if (r.kind === 'missing') return notFound();
  // Past missing, slug has passed checkLink and is safe in a path.
  let location = `/checklist/${slug}/?t=${encodeURIComponent(t)}`;
  // The page reads the lock from the store, so only a wrong PIN needs to
  // carry its count in the URL.
  if (r.kind === 'wrong') location += `&e=wrong&left=${r.left}`;
  if (r.kind === 'locked') location += '&e=locked';
  // Built by hand: Response.redirect() has immutable headers, which the
  // middleware's applyHeaders could not set.
  const res = new Response(null, { status: 303, headers: { Location: location } });
  if (r.kind === 'ok') res.headers.append('Set-Cookie', r.cookie);
  return res;
};
