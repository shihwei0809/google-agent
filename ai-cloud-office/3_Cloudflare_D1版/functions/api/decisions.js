import { authenticate, corsHeaders, jsonResponse, unauthorizedResponse } from '../_lib/auth.js';
import { createDecision, listDecisions } from '../_lib/office.js';

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestGet({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  const url = new URL(request.url);
  const decisions = await listDecisions(env.DB, {
    meeting_id: url.searchParams.get('meeting_id') || null,
  });
  return jsonResponse({ decisions });
}

export async function onRequestPost({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  try {
    const body = await request.json();
    const decision = await createDecision(env.DB, user, body);
    return jsonResponse({ decision }, 201);
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 400);
  }
}
