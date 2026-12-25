import { authenticate, corsHeaders, jsonResponse, unauthorizedResponse } from '../_lib/auth.js';
import { getFullState } from '../_lib/office.js';

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestGet({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  try {
    const url = new URL(request.url);
    const meetingId = url.searchParams.get('meeting_id');
    const state = await getFullState(env.DB, env, user, meetingId);
    return jsonResponse(state);
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 400);
  }
}
