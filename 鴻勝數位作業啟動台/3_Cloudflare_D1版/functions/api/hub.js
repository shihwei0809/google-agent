import { getConfigMap, jsonResp, taipeiNowStr } from '../../lib/hub_auth.js';

export async function onRequestGet({ env }) {
  try {
    const db = env.DB;
    const cfg = await getConfigMap(db);
    const { results } = await db
      .prepare(
        'SELECT id, name, desc, icon, role, badge, url, video_url, is_locked, sort_order, updated_at FROM hub_apps WHERE is_hidden = 0 ORDER BY sort_order ASC, id ASC'
      )
      .all();

    // 防外洩鐵律：凡 is_locked = 1 之系統，公開 API 絕不回傳 url 與 video_url
    const apps = (results || []).map((a) => {
      const locked = Number(a.is_locked) === 1;
      return {
        id: a.id,
        name: a.name,
        desc: a.desc || '',
        icon: a.icon || '🚀',
        role: a.role || 'ops',
        badge: a.badge || '',
        locked,
        url: locked ? null : a.url,
        videoUrl: locked ? null : (a.video_url || ''),
        sortOrder: Number(a.sort_order) || 0,
        updatedAt: a.updated_at || '',
      };
    });

    return jsonResp({
      ok: true,
      title: cfg.hub_title || '鴻勝數位作業啟動台',
      subtitle: cfg.hub_subtitle || '全廠 PWA 單一入口｜點圖示即開、免裝十幾個 App',
      notice: cfg.notice_text || '',
      serverTime: taipeiNowStr(),
      serverTimeMs: Date.now(),
      apps,
    });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || '無法讀取系統清單' }, 500);
  }
}
