import { jsonResp } from '../../lib/tt_util.js';

export async function onRequestGet({ request, env }) {
  try {
    const u = new URL(request.url);
    const plant = u.searchParams.get('plant') || 'plant1';
    const tanksRaw = (u.searchParams.get('tanks') || '').trim();
    const dateFrom = (u.searchParams.get('from') || '').trim();
    const dateTo = (u.searchParams.get('to') || '').trim();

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
    if (dateFrom) { sql += ' AND date >= ?'; binds.push(dateFrom); }
    if (dateTo) { sql += ' AND date <= ?'; binds.push(dateTo); }
    sql += ' ORDER BY date ASC, tank ASC';

    const { results } = await env.DB.prepare(sql).bind(...binds).all();
    return jsonResp({ ok: true, plant, rows: results || [] });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || '讀取趨勢資料失敗' }, 500);
  }
}
