// Cloudflare Pages Function: /api/flows
// 儲存與讀取自訂 OCAP 流程圖（複用 ocap_options 表 group_key='custom_flows'，免改 D1 schema）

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
    const row = await env.DB.prepare("SELECT items_json FROM ocap_options WHERE group_key = 'custom_flows'").first();
    let flows = [];
    if (row?.items_json) {
      try {
        const parsed = JSON.parse(row.items_json);
        if (Array.isArray(parsed)) flows = parsed;
      } catch {
        flows = [];
      }
    }
    return jsonResp({ ok: true, serverTimeMs, serverTimeTw: timeTw, flows });
  } catch (err) {
    return jsonResp({ ok: false, error: String(err?.message || err) }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json();
    const flows = Array.isArray(body.flows) ? body.flows : null;
    if (!flows) return jsonResp({ ok: false, error: 'flows 必須為陣列' }, 400);

    const { timeTw, serverTimeMs } = getTaiwanNow();
    await env.DB.prepare(
      `INSERT INTO ocap_options (group_key, items_json, updated_at_tw)
       VALUES ('custom_flows', ?, ?)
       ON CONFLICT(group_key) DO UPDATE SET
         items_json = excluded.items_json,
         updated_at_tw = excluded.updated_at_tw`
    )
      .bind(JSON.stringify(flows), timeTw)
      .run();

    return jsonResp({ ok: true, serverTimeMs, serverTimeTw: timeTw, flows });
  } catch (err) {
    return jsonResp({ ok: false, error: String(err?.message || err) }, 500);
  }
}
