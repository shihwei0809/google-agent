import { getConfigMap, issueAdminToken, jsonResp, verifySecret } from '../../../lib/hub_auth.js';

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json().catch(() => ({}));
    const pin = String(body.pin || '').trim();
    if (!pin) return jsonResp({ ok: false, error: '請輸入管理者密碼' }, 400);

    const db = env.DB;
    const cfg = await getConfigMap(db);
    if (!cfg.admin_pin_hash) {
      return jsonResp({ ok: false, error: '後端尚未初始化管理者密碼' }, 503);
    }

    const valid = await verifySecret(pin, cfg.admin_pin_hash);
    if (!valid) {
      await new Promise((r) => setTimeout(r, 300));
      return jsonResp({ ok: false, error: '管理者密碼錯誤' }, 401);
    }

    const token = await issueAdminToken(db);
    return jsonResp({ ok: true, token });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || '登入失敗' }, 500);
  }
}
