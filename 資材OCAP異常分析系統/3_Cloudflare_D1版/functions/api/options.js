// Cloudflare Pages Function: /api/options
// 動態維護可自訂選項（區域、物料、SOP/WI、現象分類、負責人）

const DEFAULT_OPTIONS = {
  areas: ['IPA 卸料區', '回收液區', '倉庫', '68區入料', 'F02CCB'],
  materials: ['IPA', 'HF (桶裝氫氟酸)', '回收液', '包材/容器', '其他'],
  sops: [
    'WI-6.1 槽車/儲槽入料作業',
    'WI-6.2 成品/回收液出貨作業',
    'SOP-HF 桶裝氫氟酸收料/搬運/換桶與急救作業',
    'SOP-儲槽液位與閥門切換作業',
    'SOP-原料倉儲與先進先出管理',
    'SOP-68區入料與接地防靜電作業',
    'SOP-F02CCB 化學品分裝與移槽作業',
    '未歸類 / 尚無對應 SOP',
  ],
  phenomena: [
    '閥門誤開關',
    '接管未鎖緊/墊片洩漏',
    '滿槽溢流/液位誤判',
    '錯接管線/混料風險',
    'HF 桶搬運撞擊/傾倒破損',
    'HF 開蓋/換桶正壓噴濺或白煙',
    'HF 桶鼓脹/滲漏/防溢棧板積液',
    'HF 空桶殘液未封蓋/誤置',
    'PPE 穿戴不全/未雙人作業(HF)',
    '急救設備異常(洗眼器/葡萄糖酸鈣)',
    '容器破損/傾倒',
    '漏接靜電接地線',
    '跳過檢點/未雙人覆核',
    '儲位/標籤錯置',
    '其他異常',
  ],
  owners: ['資材課長', '現場領班', '倉管人員', '工安環保', '設備工程'],
};

function getTaiwanNow() {
  const now = new Date();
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
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  return {
    timeTw: `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`,
    serverTimeMs: now.getTime(),
  };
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
    const { timeTw, serverTimeMs } = getTaiwanNow();
    const { results } = await env.DB.prepare('SELECT group_key, items_json FROM ocap_options').all();
    const options = { ...DEFAULT_OPTIONS };
    for (const row of results || []) {
      try {
        const arr = JSON.parse(row.items_json || '[]');
        if (Array.isArray(arr) && arr.length > 0) {
          options[row.group_key] = arr;
        }
      } catch {
        // ignore invalid json
      }
    }
    return jsonResp({ ok: true, serverTimeMs, serverTimeTw: timeTw, options });
  } catch (err) {
    return jsonResp({ ok: false, error: String(err?.message || err) }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json();
    const groupKey = String(body.group_key || '').trim();
    const items = Array.isArray(body.items)
      ? [...new Set(body.items.map((x) => String(x || '').trim()).filter(Boolean))]
      : null;

    if (!['areas', 'materials', 'sops', 'phenomena', 'owners'].includes(groupKey)) {
      return jsonResp({ ok: false, error: '無效的 group_key' }, 400);
    }
    if (!items || items.length === 0) {
      return jsonResp({ ok: false, error: '選項清單不可為空' }, 400);
    }

    const { timeTw, serverTimeMs } = getTaiwanNow();
    await env.DB.prepare(
      `INSERT INTO ocap_options (group_key, items_json, updated_at_tw)
       VALUES (?, ?, ?)
       ON CONFLICT(group_key) DO UPDATE SET
         items_json = excluded.items_json,
         updated_at_tw = excluded.updated_at_tw`
    )
      .bind(groupKey, JSON.stringify(items), timeTw)
      .run();

    return jsonResp({ ok: true, serverTimeMs, serverTimeTw: timeTw, group_key: groupKey, items });
  } catch (err) {
    return jsonResp({ ok: false, error: String(err?.message || err) }, 500);
  }
}
