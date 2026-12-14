import { jsonResp, taipeiNowStr } from '../../lib/tt_util.js';

// 儲存/新增/更新/刪除自訂趨勢圖配置（單筆原子操作）
export async function onRequestPost({ request, env }) {
  try {
    const b = await request.json().catch(() => ({}));
    const now = taipeiNowStr();

    // 支援單筆 upsert 或批次更新排序
    const list = Array.isArray(b.charts) ? b.charts : (b.chart ? [b.chart] : []);
    if (!list.length) return jsonResp({ ok: false, error: '缺少 chart 參數' }, 400);

    const stmt = env.DB.prepare(`
      INSERT INTO tt_charts (id, title, plant, metric, slot, tanks_json, sort_order, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        plant = excluded.plant,
        metric = excluded.metric,
        slot = excluded.slot,
        tanks_json = excluded.tanks_json,
        sort_order = excluded.sort_order,
        updated_at = excluded.updated_at
    `);

    const batch = list.map((c, i) =>
      stmt.bind(
        String(c.id || `c_${Date.now()}_${i}`),
        String(c.title || '自訂趨勢圖').trim(),
        c.plant === 'lunwei' ? 'lunwei' : 'plant1',
        String(c.metric || 'ton'),
        String(c.slot || 'both'),
        JSON.stringify(Array.isArray(c.tanks) ? c.tanks : []),
        Number.isFinite(Number(c.sortOrder)) ? Number(c.sortOrder) : i * 10,
        now
      )
    );
    await env.DB.batch(batch);
    return jsonResp({ ok: true, count: batch.length, updatedAt: now });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || '儲存圖表設定失敗' }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  try {
    const u = new URL(request.url);
    const id = (u.searchParams.get('id') || '').trim();
    if (!id) return jsonResp({ ok: false, error: '缺少 id' }, 400);
    await env.DB.prepare('DELETE FROM tt_charts WHERE id = ?').bind(id).run();
    return jsonResp({ ok: true, id });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || '刪除圖表失敗' }, 500);
  }
}
