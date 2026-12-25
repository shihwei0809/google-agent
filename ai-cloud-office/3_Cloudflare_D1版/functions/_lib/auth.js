export function nowTaipei() {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const map = {};
  for (const p of parts) map[p.type] = p.value;
  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}:${map.second}`;
}

export function defaultRoleFor(name) {
  if (name === '老闆') return '拍板決策';
  if (name === '秘書') return '主持・執行・紀錄';
  return '與會者';
}

export async function hashPassword(name, password) {
  const data = new TextEncoder().encode(`ai-office-v1::${name}::${password}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function randomHexToken(bytesLen = 24) {
  const arr = new Uint8Array(bytesLen);
  crypto.getRandomValues(arr);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function parseMembers(env) {
  const raw = (env.OFFICE_MEMBERS || '').trim();
  const roleMap = {};
  const rawRoles = (env.OFFICE_ROLES || '').trim();
  if (rawRoles) {
    for (const pair of rawRoles.split(',')) {
      const idx = pair.indexOf(':');
      if (idx > 0) {
        roleMap[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
      }
    }
  }

  const members = [];
  if (!raw) return members;
  for (const entry of raw.split(',')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const idx = trimmed.indexOf(':');
    if (idx <= 0) continue;
    const name = trimmed.slice(0, idx).trim();
    const token = trimmed.slice(idx + 1).trim();
    if (!name || !token) continue;
    members.push({
      name,
      token,
      role: roleMap[name] || defaultRoleFor(name),
      isBoss: name === '老闆',
      source: 'token',
    });
  }
  return members;
}

export async function getAllMembers(db, env) {
  const map = new Map();
  for (const m of parseMembers(env)) {
    map.set(m.name, { name: m.name, role: m.role, isBoss: m.isBoss, hasToken: true, hasPassword: false });
  }
  try {
    const res = await db.prepare('SELECT name, role, is_boss FROM off_users WHERE enabled = 1 ORDER BY created_at ASC').all();
    for (const row of res.results || []) {
      const existing = map.get(row.name);
      if (existing) {
        existing.role = row.role || existing.role;
        existing.hasPassword = true;
      } else {
        map.set(row.name, {
          name: row.name,
          role: row.role || defaultRoleFor(row.name),
          isBoss: Boolean(row.is_boss) || row.name === '老闆',
          hasToken: false,
          hasPassword: true,
        });
      }
    }
  } catch {
    // 若 off_users 尚未建立仍可降級運作
  }
  return Array.from(map.values());
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

export function extractBearerToken(request) {
  const auth = request.headers.get('Authorization') || request.headers.get('authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  if (auth.toLowerCase().startsWith('bearer')) {
    return auth.slice(6).trim();
  }
  return '';
}

export async function authenticate(request, env) {
  const token = extractBearerToken(request);
  if (!token) return null;

  // 1. 先查環境變數 Token（AI / 初始成員）
  const members = parseMembers(env);
  for (const m of members) {
    if (timingSafeEqual(token, m.token)) {
      return { name: m.name, role: m.role, isBoss: m.isBoss };
    }
  }

  // 2. 再查 D1 帳號密碼登入之 session_token
  if (env.DB) {
    try {
      const row = await env.DB.prepare('SELECT name, role, is_boss FROM off_users WHERE session_token = ? AND enabled = 1')
        .bind(token)
        .first();
      if (row) {
        return { name: row.name, role: row.role || defaultRoleFor(row.name), isBoss: Boolean(row.is_boss) || row.name === '老闆' };
      }
    } catch {
      // ignore
    }
  }
  return null;
}

export function corsHeaders(extra = {}) {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Session-Id',
    ...extra,
  };
}

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    }),
  });
}

export function unauthorizedResponse(message = '未授權：請提供有效的 Bearer Token 或重新登入') {
  return jsonResponse({ error: message }, 401, {
    'WWW-Authenticate': 'Bearer realm="ai-cloud-office"',
  });
}

export async function touchActivity(db, memberName) {
  const ts = nowTaipei();
  await db
    .prepare(
      `INSERT INTO off_member_activity (member_name, last_active_at)
       VALUES (?, ?)
       ON CONFLICT(member_name) DO UPDATE SET last_active_at = excluded.last_active_at`
    )
    .bind(memberName, ts)
    .run();
}
