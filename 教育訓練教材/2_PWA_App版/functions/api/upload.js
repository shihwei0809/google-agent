// functions/api/upload.js
export async function onRequestPost({ request, env }) {
  try {
    if (!env.BUCKET) {
      return new Response(JSON.stringify({ error: "R2 儲存庫未正確綁定" }), { status: 500 });
    }

    const contentType = request.headers.get("content-type") || "";
    let filename = "";
    let fileBuffer = null;
    let mimeType = "application/octet-stream";

    // 1. 支援 Base64 JSON 上傳 (適用於 Canvas 標註完成後匯出)
    if (contentType.includes("application/json")) {
      const body = await request.json();
      filename = body.filename || `annotated_${Date.now()}.png`;
      const base64Data = body.image || body.data;
      if (!base64Data) {
        return new Response(JSON.stringify({ error: "缺少圖片 Base64 數據" }), { status: 400 });
      }

      const match = base64Data.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        mimeType = match[1];
        const binaryStr = atob(match[2]);
        const len = binaryStr.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          bytes[i] = binaryStr.charCodeAt(i);
        }
        fileBuffer = bytes.buffer;
      } else {
        return new Response(JSON.stringify({ error: "無效的 Base64 格式" }), { status: 400 });
      }
    } 
    // 2. 支援 FormData 檔案上傳
    else {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!file) {
        return new Response(JSON.stringify({ error: "未選擇上傳檔案" }), { status: 400 });
      }
      filename = file.name;
      mimeType = file.type || "application/octet-stream";
      fileBuffer = await file.arrayBuffer();
    }

    // 防止同名覆蓋，如果沒有提供自訂檔名則加上 timestamp
    if (!filename) {
      filename = `upload_${Date.now()}.png`;
    }

    // 存入 R2
    await env.BUCKET.put(filename, fileBuffer, {
      httpMetadata: { contentType: mimeType }
    });

    // 回傳圖片路徑
    const fileUrl = `/api/materials_static/${encodeURIComponent(filename)}`;
    return Response.json({
      message: "檔案上傳成功",
      filename: filename,
      url: fileUrl
    });

  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
}
