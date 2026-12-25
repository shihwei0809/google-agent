import { corsHeaders, hashPassword, jsonResponse, touchActivity } from '../_lib/auth.js';

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json();
    const username = (body.username || '').trim();
    const password = String(body.password || '');
    if (!username || !password) {
      return jsonResponse({ error: '請輸入帳號與密碼' }, 400);
    }

    const row = await env.DB.prepare(
      'SELECT name, role, is_boss, password_hash, session_token, enabled FROM off_users WHERE name = ?'
    )
      .bind(username)
      .first();

    if (!row || !row.enabled) {
      return jsonResponse({ error: '帳號不存在或尚未設定密碼（請聯繫老闆在「成員管理」建立帳號）' }, 401);
    }

    const expectedHash = await hashPassword(username, password);
    if (expectedHash !== row.password_hash) {
      return jsonResponse({ error: '密碼錯誤，請再試一次' }, 401);
    }

    await touchActivity(env.DB, row.name);
    return jsonResponse({
      ok: true,
      token: row.session_token,
      member: { name: row.name, role: row.role, is_boss: Boolean(row.is_boss) || row.name === '老闆' },
    });
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 400);
  }
}
