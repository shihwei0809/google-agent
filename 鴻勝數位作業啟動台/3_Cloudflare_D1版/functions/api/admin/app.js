import { hashSecret, jsonResp, taipeiNowStr, verifyAdminRequest } from '../../../lib/hub_auth.js';

export async function onRequestPost({ request, env }) {
  try {
    const db = env.DB;
    if (!(await verifyAdminRequest(request, db))) {
      return jsonResp({ ok: false, error: '未授權，請重新驗證管理者密碼' }, 401);
    }

    const b = await request.json().catch(() => ({}));
    const id = String(b.id || '').trim() || `app_${Date.now()}`;
    const name = String(b.name || '').trim();
    const url = String(b.url || '').trim();
    if (!name || !url) {
      return jsonResp({ ok: false, error: '系統名稱與網址為必填' }, 400);
    }

    const desc = String(b.desc || '').trim();
    const icon = String(b.icon || '🚀').trim() || '🚀';
    const role = ['ops', 'qc', 'plan', 'edu'].includes(b.role) ? b.role : 'ops';
    const badge = String(b.badge || '').trim();
    const videoUrl = String(b.videoUrl || '').trim();
    const isLocked = b.locked ? 1 : 0;
    const isHidden = b.hidden ? 1 : 0;
    const sortOrder = Number.isFinite(Number(b.sortOrder)) ? Number(b.sortOrder) : 100;
    const now = taipeiNowStr();

    // 處理個別密碼：clearCustomPin=true 清空；customPin 非空則覆寫新雜湊；否則保留既有雜湊
    let pinHash = '';
    const existing = await db.prepare('SELECT custom_pin_hash FROM hub_apps WHERE id = ?').bind(id).first();
    if (b.clearCustomPin) {
      pinHash = '';
    } else if (typeof b.customPin === 'string' && b.customPin.trim().length > 0) {
      pinHash = await hashSecret(b.customPin.trim());
    } else if (existing && existing.custom_pin_hash) {
      pinHash = existing.custom_pin_hash;
    }

    await db
      .prepare(
        `INSERT INTO hub_apps (id, name, desc, icon, role, badge, url, video_url, is_locked, is_hidden, custom_pin_hash, sort_order, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           desc = excluded.desc,
           icon = excluded.icon,
           role = excluded.role,
           badge = excluded.badge,
           url = excluded.url,
           video_url = excluded.video_url,
           is_locked = excluded.is_locked,
           is_hidden = excluded.is_hidden,
           custom_pin_hash = excluded.custom_pin_hash,
           sort_order = excluded.sort_order,
           updated_at = excluded.updated_at`
      )
      .bind(id, name, desc, icon, role, badge, url, videoUrl, isLocked, isHidden, pinHash, sortOrder, now)
      .run();

    return jsonResp({ ok: true, id, updatedAt: now });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || '儲存系統卡片失敗' }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  try {
    const db = env.DB;
    if (!(await verifyAdminRequest(request, db))) {
      return jsonResp({ ok: false, error: '未授權，請重新驗證管理者密碼' }, 401);
    }

    const u = new URL(request.url);
    const id = String(u.searchParams.get('id') || '').trim();
    if (!id) return jsonResp({ ok: false, error: '缺少 id 參數' }, 400);

    await db.prepare('DELETE FROM hub_apps WHERE id = ?').bind(id).run();
    return jsonResp({ ok: true, id });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || '刪除失敗' }, 500);
  }
}
