import { authenticate, corsHeaders, jsonResponse, unauthorizedResponse } from '../_lib/auth.js';
import { searchMemories, writeMemory } from '../_lib/office.js';

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestGet({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  const url = new URL(request.url);
  const memories = await searchMemories(env.DB, {
    query: url.searchParams.get('query') || '',
  });
  return jsonResponse({ memories });
}

export async function onRequestPost({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  try {
    const body = await request.json();
    const memory = await writeMemory(env.DB, user, body);
    return jsonResponse({ memory }, 201);
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 400);
  }
}
