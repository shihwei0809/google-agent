import { authenticate, corsHeaders, jsonResponse, unauthorizedResponse } from '../_lib/auth.js';
import { createTask, deleteTask, listTasks, updateTask } from '../_lib/office.js';

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestGet({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  const url = new URL(request.url);
  const tasks = await listTasks(env.DB, {
    status: url.searchParams.get('status') || '',
    assignee: url.searchParams.get('assignee') || '',
  });
  return jsonResponse({ tasks });
}

export async function onRequestPost({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  try {
    const body = await request.json();
    const task = await createTask(env.DB, user, body);
    return jsonResponse({ task }, 201);
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 400);
  }
}

export async function onRequestPatch({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  try {
    const body = await request.json();
    const task = await updateTask(env.DB, user, body);
    return jsonResponse({ task });
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 400);
  }
}

export async function onRequestDelete({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  try {
    const url = new URL(request.url);
    const task_id = url.searchParams.get('task_id');
    const result = await deleteTask(env.DB, user, { task_id });
    return jsonResponse(result);
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, err.status || 400);
  }
}
