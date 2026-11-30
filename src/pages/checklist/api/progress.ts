export const prerender = false;
import type { APIRoute } from 'astro';
import { checklistStore } from '../../../../netlify/functions/lib/checklist/store.mjs';
import { summary } from '../../../../netlify/functions/lib/checklist/content.mjs';
import { admitRequest, refusal, json } from '../../../../netlify/functions/lib/checklist/gate.mjs';

export const GET: APIRoute = async ({ request, url }) => {
  const slug = url.searchParams.get('slug') ?? '';
  const s = checklistStore();
  const r = await admitRequest(request, slug, url.searchParams.get('t') ?? '', s);
  if (r.kind !== 'open') return refusal(r);
  const progress = await s.getProgress(slug);
  return json(200, { progress, summary: summary(r.content, progress) });
};
