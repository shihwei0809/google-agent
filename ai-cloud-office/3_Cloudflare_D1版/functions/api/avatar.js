import { authenticate, corsHeaders, jsonResponse, unauthorizedResponse } from '../_lib/auth.js';

const ALLOWED_MIME = new Set(['image/webp', 'image/png', 'image/jpeg']);
const MAX_BYTES = 300 * 1024; // 300KB

function base64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const member = (url.searchParams.get('member') || '').trim();
  if (!member) return new Response('Missing member', { status: 400 });

  const row = await env.DB.prepare('SELECT mime_type, data_base64, etag FROM off_avatars WHERE member_name = ?')
    .bind(member)
    .first();
  if (!row) return new Response('Not found', { status: 404 });

  const ifNoneMatch = request.headers.get('If-None-Match');
  if (ifNoneMatch && ifNoneMatch === row.etag) {
    return new Response(null, {
      status: 304,
      headers: corsHeaders({
        'Cache-Control': 'no-cache, must-revalidate',
        ETag: row.etag,
      }),
    });
  }

  const bytes = base64ToBytes(row.data_base64);
  return new Response(bytes, {
    status: 200,
    headers: corsHeaders({
      'Content-Type': row.mime_type,
      'Cache-Control': 'no-cache, must-revalidate',
      ETag: row.etag,
    }),
  });
}

export async function onRequestPost({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();

  try {
    const body = await request.json();
    const mime = (body.mime_type || '').toLowerCase();
    const rawB64 = (body.data_base64 || '').trim();
    const cIdx = rawB64.indexOf(',');
    const b64 = (rawB64.startsWith('data:') && cIdx !== -1 ? rawB64.slice(cIdx + 1) : rawB64).replace(/\s+/g, '');
    if (!ALLOWED_MIME.has(mime)) {
      return jsonResponse({ error: '僅支援 webp / png / jpg 圖片格式' }, 400);
    }
    if (!b64) {
      return jsonResponse({ error: '缺少圖片資料' }, 400);
    }
    const approxBytes = Math.floor((b64.length * 3) / 4);
    if (approxBytes > MAX_BYTES) {
      return jsonResponse({ error: `頭像檔案過大（約 ${Math.round(approxBytes / 1024)}KB），上限為 300KB` }, 400);
    }

    const updatedAt = Date.now();
    const etag = `"av-${updatedAt}-${approxBytes}"`;
    // 強制只更新登入者自己的頭像（user.name）
    await env.DB.prepare(
      `INSERT INTO off_avatars (member_name, mime_type, data_base64, etag, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(member_name) DO UPDATE SET
         mime_type = excluded.mime_type,
         data_base64 = excluded.data_base64,
         etag = excluded.etag,
         updated_at = excluded.updated_at`
    )
      .bind(user.name, mime, b64, etag, updatedAt)
      .run();

    return jsonResponse({
      ok: true,
      member: user.name,
      avatar_url: `/api/avatar?member=${encodeURIComponent(user.name)}&v=${updatedAt}`,
      updated_at: updatedAt,
    });
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 400);
  }
}
