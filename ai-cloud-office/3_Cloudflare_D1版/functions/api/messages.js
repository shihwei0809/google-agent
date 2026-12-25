import { authenticate, corsHeaders, jsonResponse, unauthorizedResponse } from '../_lib/auth.js';
import { listMessages, postMessage } from '../_lib/office.js';

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestGet({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  try {
    const url = new URL(request.url);
    const data = await listMessages(env.DB, user, {
      meeting_id: url.searchParams.get('meeting_id'),
      since_id: url.searchParams.get('since_id') || 0,
      limit: url.searchParams.get('limit') || 100,
    });
    return jsonResponse(data);
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 400);
  }
}

export async function onRequestPost({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  try {
    const body = await request.json();
    const message = await postMessage(env.DB, user, body);
    return jsonResponse({ message }, 201);
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 400);
  }
}
