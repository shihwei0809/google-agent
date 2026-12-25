import { jsonResponse, nowTaipei } from './_lib/auth.js';

export async function onRequestGet({ env }) {
  try {
    const row = await env.DB.prepare('SELECT 1 AS ok').first();
    return jsonResponse({
      ok: true,
      service: 'ai-cloud-office',
      db: row?.ok === 1 ? 'connected' : 'error',
      time: nowTaipei(),
      serverTimeMs: Date.now(),
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err.message || err) }, 500);
  }
}
