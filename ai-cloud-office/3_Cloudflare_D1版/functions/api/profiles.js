import { authenticate, corsHeaders, jsonResponse, nowTaipei, unauthorizedResponse } from '../_lib/auth.js';

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestPost({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();
  if (!user.isBoss) return jsonResponse({ error: '權限不足：只有老闆可以編輯成員職責履歷' }, 403);

  try {
    const body = await request.json();
    const memberName = (body.member_name || '').trim();
    if (!memberName) return jsonResponse({ error: '缺少 member_name' }, 400);
    const specialty = (body.specialty || '').trim();
    const tier = (body.tier || '').trim();
    const bio = (body.bio || '').trim();
    const ts = nowTaipei();

    await env.DB.prepare(
      `INSERT INTO off_profiles (member_name, specialty, tier, bio, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(member_name) DO UPDATE SET
         specialty = excluded.specialty,
         tier = excluded.tier,
         bio = excluded.bio,
         updated_at = excluded.updated_at`
    )
      .bind(memberName, specialty, tier, bio, ts)
      .run();

    return jsonResponse({ ok: true, member_name: memberName, specialty, tier, bio });
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 400);
  }
}
