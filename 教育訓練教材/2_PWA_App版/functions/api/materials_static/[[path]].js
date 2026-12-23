// functions/api/materials_static/[[path]].js
export async function onRequestGet({ params, env }) {
  const rawPath = Array.isArray(params.path) ? params.path.join("/") : params.path;
  if (!rawPath) {
    return new Response("Missing file path", { status: 400 });
  }

  if (!env.BUCKET) {
    return new Response("R2 storage not configured", { status: 500 });
  }

  let cleanPath = rawPath;
  try {
    cleanPath = decodeURIComponent(rawPath);
  } catch (e) {}

  // 嘗試多種鍵值查詢：解碼後路徑、原始路徑、以及補上 materials_static/ 前綴
  let obj = await env.BUCKET.get(cleanPath);
  if (!obj && cleanPath !== rawPath) {
    obj = await env.BUCKET.get(rawPath);
  }
  if (!obj && !cleanPath.startsWith("materials_static/")) {
    obj = await env.BUCKET.get(`materials_static/${cleanPath}`);
  }

  if (!obj) {
    return new Response("File not found in R2: " + cleanPath, { status: 404 });
  }

  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set("etag", obj.httpEtag);
  headers.set("Cache-Control", "public, max-age=86400"); // 快取 1 天
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");

  // 若 R2 沒有自動辨識副檔名，依副檔名設定 content-type
  const ext = cleanPath.split('.').pop().toLowerCase();
  const mimeTypes = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    svg: "image/svg+xml",
    pdf: "application/pdf",
    mp4: "video/mp4",
    md: "text/markdown; charset=utf-8"
  };
  if (mimeTypes[ext] && !headers.has("Content-Type")) {
    headers.set("Content-Type", mimeTypes[ext]);
  }

  return new Response(obj.body, { headers });
}
