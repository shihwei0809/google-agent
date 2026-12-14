import { jsonResp, taipeiNowStr } from '../../lib/tt_util.js';

// 單筆原子修正異常資料點（或還原標記）
export async function onRequestPost({ request, env }) {
  try {
    const b = await request.json().catch(() => ({}));
    const plant = String(b.plant || '').trim();
    const tank = String(b.tank || '').trim();
    const date = String(b.date || '').trim();
    if (!plant || !tank || !date) {
      return jsonResp({ ok: false, error: '缺少 plant / tank / date' }, 400);
    }

    const optNum = (v) => {
      if (v === null || v === undefined || v === '') return null;
      const n = Number(v);
      return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
    };

    const now = taipeiNowStr();
    const edited = b.edited === false ? 0 : 1;
    const editNote = String(b.editNote || '').trim();

    await env.DB.prepare(`
      INSERT INTO tt_records (plant, tank, date, prod, am_lvl, am_kg, am_temp, pm_lvl, pm_kg, pm_temp, edited, edit_note, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(plant, tank, date) DO UPDATE SET
        am_lvl = excluded.am_lvl,
        am_kg = excluded.am_kg,
        am_temp = excluded.am_temp,
        pm_lvl = excluded.pm_lvl,
        pm_kg = excluded.pm_kg,
        pm_temp = excluded.pm_temp,
        edited = excluded.edited,
        edit_note = excluded.edit_note,
        updated_at = excluded.updated_at
    `)
      .bind(
        plant, tank, date, String(b.prod || ''),
        optNum(b.am_lvl), optNum(b.am_kg), optNum(b.am_temp),
        optNum(b.pm_lvl), optNum(b.pm_kg), optNum(b.pm_temp),
        edited, editNote, now
      )
      .run();

    return jsonResp({ ok: true, updatedAt: now });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || '儲存修正失敗' }, 500);
  }
}
