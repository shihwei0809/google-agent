// functions/api/generate_image.js
export async function onRequestPost({ request, env }) {
  try {
    // 從 Cloudflare Pages 後台環境變數讀取 GEMINI_API_KEY（支援多組逗號分隔輪替）
    let apiKeys = env.GEMINI_API_KEY ? env.GEMINI_API_KEY.split(",").map(k => k.trim()).filter(Boolean) : [];
    if (apiKeys.length === 0) {
      return new Response(JSON.stringify({ error: "系統未設定 GEMINI_API_KEY 環境變數，請至 Cloudflare Pages 後台配置" }), { status: 500 });
    }

    if (!env.BUCKET) {
      return new Response(JSON.stringify({ error: "R2 儲存庫未正確綁定" }), { status: 500 });
    }

    const { prompt } = await request.json();
    if (!prompt) {
      return new Response(JSON.stringify({ error: "請提供圖片生成提示詞 (prompt)" }), { status: 400 });
    }

    // 呼叫 Google Imagen 3 API 進行生圖（金鑰輪替）
    let base64Image = null;
    let lastErr = "";

    for (const key of apiKeys) {
      try {
        const imagenUrl = `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${key}`;
        const imgRes = await fetch(imagenUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            instances: [{ prompt: `${prompt}, educational training diagram, high resolution, clear, professional` }],
            parameters: {
              sampleCount: 1,
              aspectRatio: "1:1"
            }
          })
        });

        const imgData = await imgRes.json();
        if (imgData.predictions && imgData.predictions[0] && imgData.predictions[0].bytesBase64Encoded) {
          base64Image = imgData.predictions[0].bytesBase64Encoded;
          break;
        } else {
          lastErr = imgData.error ? imgData.error.message : JSON.stringify(imgData);
        }
      } catch (e) {
        lastErr = e.message;
      }
    }

    if (!base64Image) {
      return new Response(JSON.stringify({ error: `AI 生圖服務回應：${lastErr}` }), { status: 502 });
    }

    // 將 Base64 轉為二進位存入 R2
    const binaryStr = atob(base64Image);
    const len = binaryStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }

    const filename = `ai_gen_${Date.now()}.png`;
    await env.BUCKET.put(filename, bytes.buffer, {
      httpMetadata: { contentType: "image/png" }
    });

    const fileUrl = `/api/materials_static/${encodeURIComponent(filename)}`;
    return Response.json({
      message: "AI 生圖成功",
      filename: filename,
      url: fileUrl
    });

  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
}
