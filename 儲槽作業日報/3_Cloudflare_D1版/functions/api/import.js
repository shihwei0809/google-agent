import { jsonResp, taipeiNowStr } from '../../lib/tt_util.js';

// 批次匯入 Excel 解析結果（自動保護 edited=1 手動修正點不被舊 Excel 覆蓋）
export async function onRequestPost({ request, env }) {
  try {
    const b = await request.json().catch(() => ({}));
    const rows = Array.isArray(b.rows) ? b.rows : [];
    if (!rows.length) return jsonResp({ ok: true, written: 0 });
    if (rows.length > 500) {
      return jsonResp({ ok: false, error: '單批上限 500 筆，請由前端分批送出' }, 400);
    }

    const now = taipeiNowStr();
    const stmt = env.DB.prepare(`
      INSERT INTO tt_records (plant, tank, date, prod, am_lvl, am_kg, am_temp, pm_lvl, pm_kg, pm_temp, edited, edit_note, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '', ?)
      ON CONFLICT(plant, tank, date) DO UPDATE SET
        prod = CASE WHEN excluded.prod != '' THEN excluded.prod ELSE tt_records.prod END,
        am_lvl = CASE WHEN tt_records.edited = 1 THEN tt_records.am_lvl ELSE excluded.am_lvl END,
        am_kg = CASE WHEN tt_records.edited = 1 THEN tt_records.am_kg ELSE excluded.am_kg END,
        am_temp = CASE WHEN tt_records.edited = 1 THEN tt_records.am_temp ELSE excluded.am_temp END,
        pm_lvl = CASE WHEN tt_records.edited = 1 THEN tt_records.pm_lvl ELSE excluded.pm_lvl END,
        pm_kg = CASE WHEN tt_records.edited = 1 THEN tt_records.pm_kg ELSE excluded.pm_kg END,
        pm_temp = CASE WHEN tt_records.edited = 1 THEN tt_records.pm_temp ELSE excluded.pm_temp END,
        updated_at = CASE WHEN tt_records.edited = 1 THEN tt_records.updated_at ELSE excluded.updated_at END
    `);

    const batch = [];
    for (const r of rows) {
      if (!r || !r.plant || !r.tank || !r.date) continue;
      batch.push(
        stmt.bind(
          String(r.plant),
          String(r.tank),
          String(r.date),
          String(r.prod || ''),
          r.am_lvl ?? null,
          r.am_kg ?? null,
          r.am_temp ?? null,
          r.pm_lvl ?? null,
          r.pm_kg ?? null,
          r.pm_temp ?? null,
          now
        )
      );
    }

    if (batch.length) await env.DB.batch(batch);
    return jsonResp({ ok: true, written: batch.length, updatedAt: now });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || '批次匯入失敗' }, 500);
  }
}
