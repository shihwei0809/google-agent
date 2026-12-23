// functions/api/chat.js
export async function onRequestPost({ request, env }) {
  try {
    // 從 Cloudflare Pages 後台環境變數讀取 GEMINI_API_KEY（支援多組逗號分隔輪替）
    let apiKeys = env.GEMINI_API_KEY ? env.GEMINI_API_KEY.split(",").map(k => k.trim()).filter(Boolean) : [];
    if (apiKeys.length === 0) {
      return new Response(JSON.stringify({ error: "系統未設定 GEMINI_API_KEY 環境變數，請至 Cloudflare Pages 後台配置" }), { status: 500 });
    }

    const { message, context, material_name } = await request.json();
    if (!message) {
      return new Response(JSON.stringify({ error: "提問內容不能為空" }), { status: 400 });
    }

    const prompt = `你是一個專業親切的企業教育訓練 AI 助教。請根據以下教材內容，精準且條理分明地回答學員的提問。若教材內容未提及，請根據專業化工製造與廠務安全常識如實說明，並提醒學員以現場主管指示為準。\n\n【當前教材：${material_name || "通用"}】\n${context || "無特定教材內文"}\n\n【學員提問】\n${message}`;

    // 優先從最新旗艦 Gemini 3.8 Flash 開始，若遇限流自動向下備援降級
    const models = [
      "gemini-3.8-flash",
      "gemini-flash-latest",
      "gemini-3.7-flash",
      "gemini-3.5-flash",
      "gemini-3-flash-preview",
      "gemini-2.5-flash"
    ];
    let geminiResponse = null;
    let selectedModel = models[0];

    outerChatLoop:
    for (const model of models) {
      for (const key of apiKeys) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${key}`;
          const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.4,
                maxOutputTokens: 2048
              }
            })
          });

          if (res.ok) {
            geminiResponse = res;
            selectedModel = model;
            break outerChatLoop;
          }
        } catch (e) {
          console.warn(`Model ${model} with key ...${key.slice(-6)} failed, fallback...`, e);
        }
      }
    }

    if (!geminiResponse) {
      return new Response(JSON.stringify({ error: "無法連線至 Gemini AI 服務，請稍後再試" }), { status: 502 });
    }

    // 建立 TransformStream 解析 SSE 並回傳純文字串流給前端
    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();
    const reader = geminiResponse.body.getReader();
    const decoder = new TextDecoder();
    let fullAnswer = "";

    // 非同步持續轉發與累積回覆
    (async () => {
      try {
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop(); // 保留未完整的最後一行

          for (const line of lines) {
            if (line.startsWith("data: ")) {
              const jsonStr = line.slice(6).trim();
              if (!jsonStr || jsonStr === "[DONE]") continue;
              try {
                const parsed = JSON.parse(jsonStr);
                const textChunk = parsed.candidates?.[0]?.content?.parts?.[0]?.text || "";
                if (textChunk) {
                  fullAnswer += textChunk;
                  await writer.write(new TextEncoder().encode(textChunk));
                }
              } catch (parseErr) {
                // 忽略非完整 JSON 塊
              }
            }
          }
        }

        // 寫入對話紀錄到 D1 資料庫
        if (env.DB && fullAnswer) {
          try {
            await env.DB.prepare(`
              INSERT INTO chat_logs (material_name, question, answer, model)
              VALUES (?, ?, ?, ?)
            `).bind(material_name || "未知", message, fullAnswer, selectedModel).run();
          } catch (dbErr) {
            console.error("寫入 D1 對話紀錄失敗:", dbErr);
          }
        }
      } catch (err) {
        console.error("串流傳輸中斷:", err);
      } finally {
        await writer.close();
      }
    })();

    return new Response(readable, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache",
        "Access-Control-Allow-Origin": "*"
      }
    });

  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
}
