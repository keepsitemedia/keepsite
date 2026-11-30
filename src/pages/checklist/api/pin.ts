export const prerender = false;
import type { APIRoute } from 'astro';
import { pinHandler, requestDeps } from '../../../../netlify/functions/lib/checklist/routes.mjs';

export const POST: APIRoute = ({ request, locals }) => pinHandler(request, requestDeps(locals));
