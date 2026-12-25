import { authenticate, corsHeaders, jsonResponse, unauthorizedResponse } from '../_lib/auth.js';
import { closeMeeting, createMeeting, deleteMeeting, listMeetings } from '../_lib/office.js';

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestGet({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  const meetings = await listMeetings(env.DB, true);
  return jsonResponse({ meetings });
}

export async function onRequestPost({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  try {
    const body = await request.json();
    const meeting = await createMeeting(env.DB, user, body);
    return jsonResponse({ meeting }, 201);
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, err.status || 400);
  }
}

export async function onRequestPatch({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  try {
    const body = await request.json();
    const result = await closeMeeting(env.DB, user, body);
    return jsonResponse(result);
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, err.status || 400);
  }
}

export async function onRequestDelete({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  try {
    const url = new URL(request.url);
    const meeting_id = url.searchParams.get('meeting_id');
    const result = await deleteMeeting(env.DB, user, { meeting_id });
    return jsonResponse(result);
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, err.status || 400);
  }
}
