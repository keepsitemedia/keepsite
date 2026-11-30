export const prerender = false;
import type { APIRoute } from 'astro';
import { stepHandler, requestDeps } from '../../../../netlify/functions/lib/checklist/routes.mjs';

export const POST: APIRoute = ({ request, locals }) => stepHandler(request, requestDeps(locals));
