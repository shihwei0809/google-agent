import { jsonResp, taipeiNowStr } from '../../lib/tt_util.js';

export async function onRequestGet({ env }) {
  try {
    const db = env.DB;
    const [tanksRes, boundsRes, chartsRes] = await Promise.all([
      db.prepare(`
        SELECT plant, tank, MAX(CASE WHEN prod != '' THEN prod ELSE NULL END) AS prod
        FROM tt_records
        GROUP BY plant, tank
        ORDER BY plant, tank
      `).all(),
      db.prepare(`
        SELECT plant, MIN(date) AS min_date, MAX(date) AS max_date, COUNT(DISTINCT date) AS days, COUNT(*) AS total_rows
        FROM tt_records
        GROUP BY plant
      `).all(),
      db.prepare(`
        SELECT id, title, plant, metric, slot, tanks_json, sort_order
        FROM tt_charts
        ORDER BY sort_order ASC, id ASC
      `).all(),
    ]);

    const prodMap = { plant1: {}, lunwei: {} };
    for (const r of tanksRes.results || []) {
      if (!prodMap[r.plant]) prodMap[r.plant] = {};
      prodMap[r.plant][r.tank] = r.prod || '';
    }

    const bounds = { plant1: null, lunwei: null };
    for (const b of boundsRes.results || []) {
      bounds[b.plant] = {
        minDate: b.min_date,
        maxDate: b.max_date,
        days: Number(b.days) || 0,
        totalRows: Number(b.total_rows) || 0,
      };
    }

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
      prodMap,
      bounds,
      charts,
    });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || '載入中繼資料失敗' }, 500);
  }
}
