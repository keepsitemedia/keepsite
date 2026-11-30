export const prerender = false;
import type { APIRoute } from 'astro';
import { progressHandler, requestDeps } from '../../../../netlify/functions/lib/checklist/routes.mjs';

export const GET: APIRoute = ({ request, locals }) => progressHandler(request, requestDeps(locals));
