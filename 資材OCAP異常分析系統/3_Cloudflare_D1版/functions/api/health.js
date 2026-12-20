// Cloudflare Pages Function: /api/health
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

export async function onRequestGet({ env }) {
  const { timeTw, serverTimeMs } = getTaiwanNow();
  let dbReady = false;
  let tableCount = 0;
  try {
    if (env.DB) {
      const r = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM ocap_records').first();
      dbReady = true;
      tableCount = r?.cnt ?? 0;
    }
  } catch {
    dbReady = false;
  }
  return new Response(
    JSON.stringify({
      ok: true,
      mode: 'CLOUDFLARE_D1',
      version: 'v1.3.0',
      hasDb: Boolean(env.DB),
      dbReady,
      recordCount: tableCount,
      serverTimeMs,
      serverTimeTw: timeTw,
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    }
  );
}
