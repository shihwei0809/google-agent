import { jsonResp } from '../../lib/tt_util.js';

// 冷熱分流版 /api/series：
// 當 hotOnly=1（鴻勝一廠 2020-2025 由 CDN 靜態檔承載），僅查 >= hotCutoff（2026-01-01），大幅降低 D1 讀取列數！
export async function onRequestGet({ request, env }) {
  try {
    const u = new URL(request.url);
    const plant = u.searchParams.get('plant') || 'plant1';
    const tanksRaw = (u.searchParams.get('tanks') || '').trim();
    const hotOnly = u.searchParams.get('hotOnly') === '1';
    const hotCutoff = (u.searchParams.get('cutoff') || '2026-01-01').trim();

    if (!tanksRaw) return jsonResp({ ok: true, rows: [] });
    const tanks = tanksRaw.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12);
    if (!tanks.length) return jsonResp({ ok: true, rows: [] });

    const placeholders = tanks.map(() => '?').join(',');
    let sql = `
      SELECT tank, date, prod, am_lvl, am_kg, am_temp, pm_lvl, pm_kg, pm_temp, edited, edit_note
      FROM tt_records
      WHERE plant = ? AND tank IN (${placeholders})
    `;
    const binds = [plant, ...tanks];
    if (hotOnly) {
      sql += ' AND date >= ?';
      binds.push(hotCutoff);
    }
    sql += ' ORDER BY date ASC, tank ASC';

    const { results } = await env.DB.prepare(sql).bind(...binds).all();
    return jsonResp({ ok: true, plant, hotOnly, rows: results || [] });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || '讀取趨勢資料失敗' }, 500);
  }
}
