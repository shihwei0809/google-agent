import { hashSecret, jsonResp, setConfig, verifyAdminRequest } from '../../../lib/hub_auth.js';

export async function onRequestPost({ request, env }) {
  try {
    const db = env.DB;
    if (!(await verifyAdminRequest(request, db))) {
      return jsonResp({ ok: false, error: '未授權，請重新驗證管理者密碼' }, 401);
    }

    const b = await request.json().catch(() => ({}));
    if (typeof b.notice === 'string') {
      await setConfig(db, 'notice_text', b.notice.trim());
    }
    if (typeof b.title === 'string' && b.title.trim()) {
      await setConfig(db, 'hub_title', b.title.trim());
    }
    if (typeof b.subtitle === 'string') {
      await setConfig(db, 'hub_subtitle', b.subtitle.trim());
    }
    if (typeof b.newUnlockPin === 'string' && b.newUnlockPin.trim()) {
      const h = await hashSecret(b.newUnlockPin.trim());
      await setConfig(db, 'unlock_pin_hash', h);
    }
    if (typeof b.newAdminPin === 'string' && b.newAdminPin.trim()) {
      const h = await hashSecret(b.newAdminPin.trim());
      await setConfig(db, 'admin_pin_hash', h);
    }

    return jsonResp({ ok: true });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || '更新設定失敗' }, 500);
  }
}
