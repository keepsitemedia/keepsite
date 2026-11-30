export const prerender = false;
import type { APIRoute } from 'astro';
import { checklistStore } from '../../../../netlify/functions/lib/checklist/store.mjs';
import { summary, knownStep, skippableSitting } from '../../../../netlify/functions/lib/checklist/content.mjs';
import { admitRequest, refusal, json, parseStep } from '../../../../netlify/functions/lib/checklist/gate.mjs';

const bad = () => json(400, { error: 'bad request' });

export const POST: APIRoute = async ({ request }) => {
  let body: unknown;
  try { body = await request.json(); } catch { return bad(); }
  const p = parseStep(body);
  if (!p) return bad();
  const s = checklistStore();
  const r = await admitRequest(request, p.slug, p.token, s);
  if (r.kind !== 'open') return refusal(r);
  const ok = p.kind === 'step' ? knownStep(r.content, p.id) : skippableSitting(r.content, p.id);
  if (!ok) return bad();
  const now = new Date().toISOString();
  const progress = p.kind === 'step'
    ? await s.setStep(p.slug, p.id, p.value, now)
    : await s.setSkipped(p.slug, p.id, p.value, now);
  return json(200, { progress, summary: summary(r.content, progress) });
};
