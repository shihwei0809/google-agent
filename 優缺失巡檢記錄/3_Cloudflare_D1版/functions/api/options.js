// Cloudflare Pages Function: /api/options
// 雲端同步自訂區域、人員、分類與常用片語（單列原子 UPSERT）

const DEFAULT_OPTIONS = {
  locations: ['地磅區', '廠區大門', '倉儲區', '作業現場', '停車場', '辦公區'],
  staff: ['早班地磅組', '晚班地磅組', '現場班長', '倉管組', '維修組', '外包司機'],
  categories: ['5S整理整頓', '工安環保', '設備保養', '作業流程', '服務態度'],
  phrases_deficiency: [
    '地面有油漬需立即清理',
    '動線堆放雜物影響通行',
    '未依規定配戴安全帽/反光背心',
    '標示牌模糊脫落需更新',
    '設備異常異音待檢修',
  ],
  phrases_strength: [
    '作業區域整潔工具歸位確實',
    '主動協助司機引導動線順暢',
    '安全護具配戴完整標準',
    '表單填寫詳實無缺漏',
  ],
};

function getTaiwanTimeStr() {
  const fmt = new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const p = Object.fromEntries(fmt.formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function onRequestGet({ env }) {
  try {
    const { results } = await env.DB.prepare('SELECT group_key, items_json FROM insp_options').all();
    const merged = { ...DEFAULT_OPTIONS };
    for (const row of results || []) {
      if (row.group_key in merged) {
        try {
          const arr = JSON.parse(row.items_json);
          if (Array.isArray(arr)) merged[row.group_key] = arr;
        } catch {}
      }
    }
    return jsonResp({ ok: true, options: merged });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || String(err) }, 500);
  }
}

export async function onRequestPut({ request, env }) {
  try {
    const body = await request.json();
    const groupKey = String(body.group_key || '').trim();
    const items = body.items;
    if (!(groupKey in DEFAULT_OPTIONS) || !Array.isArray(items)) {
      return jsonResp({ ok: false, error: '無效的 group_key 或 items 格式' }, 400);
    }
    const cleanItems = items.map((s) => String(s).trim()).filter(Boolean);
    const nowTw = getTaiwanTimeStr();

    await env.DB.prepare(`
      INSERT INTO insp_options (group_key, items_json, updated_at_tw)
      VALUES (?, ?, ?)
      ON CONFLICT(group_key) DO UPDATE SET
        items_json = excluded.items_json,
        updated_at_tw = excluded.updated_at_tw
    `).bind(groupKey, JSON.stringify(cleanItems), nowTw).run();

    return jsonResp({ ok: true, group_key: groupKey, items: cleanItems, updated_at_tw: nowTw });
  } catch (err) {
    return jsonResp({ ok: false, error: err.message || String(err) }, 500);
  }
}
