import {
  authenticate,
  corsHeaders,
  defaultRoleFor,
  getAllMembers,
  hashPassword,
  jsonResponse,
  nowTaipei,
  randomHexToken,
  unauthorizedResponse,
} from '../_lib/auth.js';
import { getHiddenSeatMembers, toggleHiddenSeatMember } from '../_lib/notify.js';

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestGet({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  if (!user.isBoss) return jsonResponse({ error: '權限不足：只有老闆可以管理成員' }, 403);
  const [members, hiddenSeats] = await Promise.all([
    getAllMembers(env.DB, env),
    getHiddenSeatMembers(env.DB).catch(() => []),
  ]);
  const hiddenSet = new Set(hiddenSeats);
  return jsonResponse({
    members: members.map((m) => ({ ...m, hidden_seat: hiddenSet.has(m.name) })),
  });
}

export async function onRequestPatch({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  if (!user.isBoss) return jsonResponse({ error: '權限不足：只有老闆可以切換圓桌座位顯示' }, 403);
  try {
    const body = await request.json();
    const hidden_seats = await toggleHiddenSeatMember(env.DB, user, body.name, Boolean(body.hidden_seat));
    return jsonResponse({ ok: true, hidden_seats });
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 400);
  }
}

export async function onRequestPost({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  if (!user.isBoss) return jsonResponse({ error: '權限不足：只有老闆可以新增或重設成員帳號' }, 403);

  try {
    const body = await request.json();
    const name = (body.name || '').trim();
    const role = (body.role || '').trim() || defaultRoleFor(name);
    const password = String(body.password || '').trim();
    if (!name) return jsonResponse({ error: '請輸入成員名稱（登入帳號）' }, 400);
    if (password.length < 4) return jsonResponse({ error: '密碼長度至少需要 4 碼' }, 400);

    const pwHash = await hashPassword(name, password);
    const sessionToken = randomHexToken(24);
    const isBoss = name === '老闆' ? 1 : 0;
    const ts = nowTaipei();

    await env.DB.prepare(
      `INSERT INTO off_users (name, role, is_boss, password_hash, session_token, enabled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT(name) DO UPDATE SET
         role = excluded.role,
         password_hash = excluded.password_hash,
         session_token = excluded.session_token,
         enabled = 1,
         updated_at = excluded.updated_at`
    )
      .bind(name, role, isBoss, pwHash, sessionToken, ts, ts)
      .run();

    return jsonResponse({ ok: true, name, role, note: '已建立/更新帳號密碼，同事現在可直接用帳號密碼登入！' }, 201);
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 400);
  }
}

export async function onRequestDelete({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  if (!user.isBoss) return jsonResponse({ error: '權限不足：只有老闆可以刪除成員帳號' }, 403);

  const url = new URL(request.url);
  const name = (url.searchParams.get('name') || '').trim();
  if (!name) return jsonResponse({ error: '缺少成員名稱' }, 400);
  if (name === '老闆') return jsonResponse({ error: '不可刪除老闆帳號' }, 400);

  await env.DB.prepare('DELETE FROM off_users WHERE name = ?').bind(name).run();
  return jsonResponse({ ok: true, deleted: name });
}
