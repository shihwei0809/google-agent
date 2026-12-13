import { getConfigMap, jsonResp, verifyAdminRequest } from '../../../lib/hub_auth.js';

export async function onRequestGet({ request, env }) {
  try {
    const db = env.DB;
    if (!(await verifyAdminRequest(request, db))) {
      return jsonResp({ ok: false, error: '未授權或登入已逾時，請重新驗證管理者密碼' }, 401);
    }

    const cfg = await getConfigMap(db);
    const { results } = await db
      .prepare(
        'SELECT id, name, desc, icon, role, badge, url, video_url, is_locked, is_hidden, custom_pin_hash, sort_order, updated_at FROM hub_apps ORDER BY sort_order ASC, id ASC'
      )
      .all();

    // 絕不回傳密碼雜湊，僅標註 hasCustomPin
    const apps = (results || []).map((a) => ({
      id: a.id,
      name: a.name,
      desc: a.desc || '',
      icon: a.icon || '🚀',
      role: a.role || 'ops',
      badge: a.badge || '',
      url: a.url,
      videoUrl: a.video_url || '',
      locked: Number(a.is_locked) === 1,
      hidden: Number(a.is_hidden) === 1,
      hasCustomPin: Boolean(a.custom_pin_hash),
      sortOrder: Number(a.sort_order) || 100,
      updatedAt: a.updated_at || '',
    }));

    return jsonResp({
      ok: true,
      config: {
        title: cfg.hub_title || '鴻勝數位作業啟動台',
        subtitle: cfg.hub_subtitle || '',
        notice: cfg.notice_text || '',
        hasUnlockPin: Boolean(cfg.unlock_pin_hash),
      },
      apps,
    });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || '讀取管理清單失敗' }, 500);
  }
}
