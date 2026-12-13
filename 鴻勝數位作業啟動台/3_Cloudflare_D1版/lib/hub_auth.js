// 鴻勝數位作業啟動台 — 共用加密、權杖驗證與台灣時區工具

const encoder = new TextEncoder();

export function taipeiNowStr() {
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date());
}

export function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

function bytesToHex(buf) {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function randomHex(bytes = 16) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

// 儲存格式：sha256$<salt>$<hex>
export async function hashSecret(plain, existingSalt = null) {
  const salt = existingSalt || randomHex(12);
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`${salt}:${plain}`));
  return `sha256$${salt}$${bytesToHex(digest)}`;
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifySecret(plain, storedHash) {
  if (!plain || !storedHash || !storedHash.startsWith('sha256$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const computed = await hashSecret(plain, parts[1]);
  return timingSafeEqualStr(computed, storedHash);
}

export async function getConfigMap(db) {
  const { results } = await db.prepare('SELECT key, value FROM hub_config').all();
  const map = {};
  for (const r of results || []) map[r.key] = r.value;
  return map;
}

export async function setConfig(db, key, value) {
  const now = taipeiNowStr();
  await db
    .prepare(
      'INSERT INTO hub_config (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    )
    .bind(key, String(value ?? ''), now)
    .run();
}

async function getOrCreateSessionSecret(db) {
  const row = await db.prepare("SELECT value FROM hub_config WHERE key = 'session_secret'").first();
  if (row && row.value) return row.value;
  const secret = randomHex(32);
  await setConfig(db, 'session_secret', secret);
  return secret;
}

async function hmacSign(secret, payload) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return bytesToHex(sig);
}

export async function issueAdminToken(db, ttlMs = 12 * 60 * 60 * 1000) {
  const secret = await getOrCreateSessionSecret(db);
  const exp = Date.now() + ttlMs;
  const nonce = randomHex(8);
  const payload = `${exp}.${nonce}`;
  const sig = await hmacSign(secret, payload);
  return `${payload}.${sig}`;
}

export async function verifyAdminRequest(request, db) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return false;
  const token = auth.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const secret = await getOrCreateSessionSecret(db);
  const expected = await hmacSign(secret, `${expStr}.${nonce}`);
  return timingSafeEqualStr(sig, expected);
}
