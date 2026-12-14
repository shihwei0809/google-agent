import { jsonResp, taipeiNowStr } from '../../lib/tt_util.js';

// 極低讀取版 /api/meta：不再對 tt_records 做全表 GROUP BY / COUNT(DISTINCT)
// 僅讀 tt_charts（~3 列）與走索引尾端的 MAX(date)（2 列），每次呼叫僅耗 ~5 列 D1 讀取！
export async function onRequestGet({ env }) {
  try {
    const db = env.DB;
    const [chartsRes, p1Max, lwMax] = await Promise.all([
      db.prepare('SELECT id, title, plant, metric, slot, tanks_json, sort_order FROM tt_charts ORDER BY sort_order ASC, id ASC').all(),
      db.prepare("SELECT MAX(date) AS max_date FROM tt_records WHERE plant = 'plant1'").first(),
      db.prepare("SELECT MAX(date) AS max_date FROM tt_records WHERE plant = 'lunwei'").first(),
    ]);

    const charts = (chartsRes.results || []).map((c) => {
      let tanks = [];
      try { tanks = JSON.parse(c.tanks_json || '[]'); } catch {}
      return {
        id: c.id,
        title: c.title,
        plant: c.plant,
        metric: c.metric,
        slot: c.slot,
        tanks: Array.isArray(tanks) ? tanks : [],
        sortOrder: Number(c.sort_order) || 0,
      };
    });

    return jsonResp({
      ok: true,
      serverTime: taipeiNowStr(),
      serverTimeMs: Date.now(),
      hotMaxDates: {
        plant1: p1Max?.max_date || '2026-12-14',
        lunwei: lwMax?.max_date || '2026-12-14',
      },
      charts,
    });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || '載入中繼資料失敗' }, 500);
  }
}
