const DEFAULT_GAS_URL = '';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-GAS-URL',
  'Cache-Control': 'no-store'
};

function isAllowedGasUrl(url) {
  return typeof url === 'string' && url.startsWith('https://script.google.com/macros/s/');
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const headerUrl = request.headers.get('X-GAS-URL');
  const rawTarget = (env && env.GAS_URL) ? env.GAS_URL : (headerUrl || DEFAULT_GAS_URL);
  const targetUrl = String(rawTarget || '').trim();

  if (!targetUrl) {
    return new Response(
      JSON.stringify({ status: 'error', message: '尚未設定入庫系統 GAS 網址，請先在前端「設定入庫 GAS 網址」或設定 Cloudflare 環境變數 GAS_URL' }),
      { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

  if (!isAllowedGasUrl(targetUrl)) {
    return new Response(
      JSON.stringify({ status: 'error', message: '不允許的 GAS 網址' }),
      { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

  try {
    let upstreamRes;
    if (request.method === 'GET') {
      const reqUrl = new URL(request.url);
      const sep = targetUrl.includes('?') ? '&' : '?';
      const forwardUrl = reqUrl.search ? `${targetUrl}${sep}${reqUrl.search.slice(1)}` : targetUrl;
      upstreamRes = await fetch(forwardUrl, { method: 'GET', redirect: 'follow' });
    } else if (request.method === 'POST') {
      const bodyText = await request.text();
      upstreamRes = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: bodyText,
        redirect: 'follow'
      });
    } else {
      return new Response(
        JSON.stringify({ status: 'error', message: `不支援的 HTTP 方法: ${request.method}` }),
        { status: 405, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' } }
      );
    }

    const text = await upstreamRes.text();
    return new Response(text, {
      status: upstreamRes.status,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' }
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ status: 'error', message: `Cloudflare 代理連線入庫 GAS 失敗: ${err.message || err}` }),
      { status: 502, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }
}
