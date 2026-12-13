import { getConfigMap, jsonResp, verifySecret } from '../../lib/hub_auth.js';

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json().catch(() => ({}));
    const appId = String(body.appId || '').trim();
    const pin = String(body.pin || '').trim();

    if (!appId || !pin) {
      return jsonResp({ ok: false, error: '請輸入授權密碼' }, 400);
    }

    const db = env.DB;
    const app = await db
      .prepare('SELECT id, name, url, video_url, is_locked, is_hidden, custom_pin_hash FROM hub_apps WHERE id = ?')
      .bind(appId)
      .first();

    if (!app || Number(app.is_hidden) === 1) {
      return jsonResp({ ok: false, error: '找不到指定系統' }, 404);
    }

    if (Number(app.is_locked) !== 1) {
      return jsonResp({ ok: true, id: app.id, url: app.url, videoUrl: app.video_url || '' });
    }

    const cfg = await getConfigMap(db);
    const targetHash = app.custom_pin_hash ? app.custom_pin_hash : cfg.unlock_pin_hash;
    if (!targetHash) {
      return jsonResp({ ok: false, error: '尚未設定解鎖密碼，請聯絡管理者' }, 503);
    }

    const valid = await verifySecret(pin, targetHash);
    if (!valid) {
      // 短延遲降低暴力猜測速率
      await new Promise((r) => setTimeout(r, 250));
      return jsonResp({ ok: false, error: '授權密碼錯誤' }, 401);
    }

    return jsonResp({
      ok: true,
      id: app.id,
      name: app.name,
      url: app.url,
      videoUrl: app.video_url || '',
    });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || '驗證失敗' }, 500);
  }
}
