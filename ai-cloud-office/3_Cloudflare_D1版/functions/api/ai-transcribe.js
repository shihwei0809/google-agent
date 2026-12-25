import { authenticate, corsHeaders, jsonResponse, unauthorizedResponse } from '../_lib/auth.js';
import { callGeminiJson, parseApiKeys } from '../_lib/gemini.js';

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestPost({ request, env }) {
  const user = await authenticate(request, env);
  if (!user) return unauthorizedResponse();

  const apiKeys = parseApiKeys(env);
  if (!apiKeys.length) {
    return jsonResponse({ error: '尚未設定 GEMINI_API_KEY' }, 400);
  }

  try {
    const body = await request.json();
    const rawAudio = (body.audio_base64 || '').trim();
    const commaIdx = rawAudio.indexOf(',');
    const audioBase64 = (rawAudio.startsWith('data:') && commaIdx !== -1 ? rawAudio.slice(commaIdx + 1) : rawAudio).replace(/\s+/g, '');
    const mimeType = (body.mime_type || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    if (!audioBase64) return jsonResponse({ error: '缺少音訊資料' }, 400);

    const parts = [
      {
        text: '請將這段語音精準轉錄成繁體中文（台灣慣用語，加上適當標點符號，不要加任何多餘解釋）。回傳嚴格 JSON：{"text": "轉錄後的文字"}',
      },
      { inline_data: { mime_type: mimeType, data: audioBase64 } },
    ];

    const { model, text } = await callGeminiJson(apiKeys, parts, 0.1, 15000);
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      const m = text.match(/\{[\s\S]*\}/);
      parsed = m ? JSON.parse(m[0]) : { text };
    }

    return jsonResponse({
      ok: true,
      model,
      text: String(parsed.text || '').trim(),
    });
  } catch (err) {
    return jsonResponse({ error: String(err.message || err) }, 500);
  }
}
