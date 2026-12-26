let cachedModels = null;
let cachedAt = 0;
const MODEL_TTL_MS = 6 * 60 * 60 * 1000;

export function parseApiKeys(env) {
  const raw = (env.GEMINI_API_KEY || '').trim();
  if (!raw) return [];
  return raw
    .split(/[\r\n,;]+/)
    .map((k) => k.trim())
    .filter(Boolean);
}

export async function discoverGeminiModels(apiKeys, forceRefresh = false) {
  if (!forceRefresh && cachedModels && cachedModels.length && Date.now() - cachedAt < MODEL_TTL_MS) {
    return cachedModels;
  }

  let lastErr = '';
  for (let i = 0; i < apiKeys.length; i++) {
    const apiKey = apiKeys[i];
    try {
      const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`, {
        signal: AbortSignal.timeout(6000),
      });
      if (!resp.ok) {
        const txt = await resp.text();
        lastErr = `Key#${i + 1} HTTP ${resp.status}: ${txt.slice(0, 160)}`;
        continue;
      }
      const data = await resp.json();
      const candidates = (data.models || [])
        .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map((m) => (m.name || '').replace(/^models\//, ''))
        .filter(
          (name) =>
            name.startsWith('gemini-') &&
            !/(embedding|imagen|-image|tts|transcribe|robotics|computer-use|thinking|nano-banana|omni)/i.test(name)
        );

      // 優先高速穩定 Flash 與 Lite（寫長文也快），再往其他版本降級
      const score = (n) => {
        if (n === 'gemini-2.5-flash') return 5000;
        if (n === 'gemini-flash-latest') return 4900;
        if (n === 'gemini-flash-lite-latest') return 4800;
        if (n === 'gemini-3.5-flash-lite') return 4700;
        if (n === 'gemini-3.1-flash-lite') return 4600;
        let s = 0;
        const verMatch = n.match(/gemini-(\d+)\.(\d+)/);
        if (verMatch) s += Number(verMatch[1]) * 1000 + Number(verMatch[2]) * 100;
        if (n.includes('flash') && !n.includes('lite')) s += 80;
        else if (n.includes('lite')) s += 70;
        else if (n.includes('pro')) s -= 200;
        if (n.includes('exp') || n.includes('preview')) s -= 100;
        return s;
      };
      candidates.sort((a, b) => score(b) - score(a) || b.localeCompare(a));

      cachedModels = [...new Set(candidates)].slice(0, 8);
      cachedAt = Date.now();
      return cachedModels;
    } catch (e) {
      lastErr = `Key#${i + 1} timeout/error: ${e.message || e}`;
    }
  }
  throw new Error(`所有 API Key 皆無法查詢 Gemini 模型清單：${lastErr}`);
}

export async function callGeminiJson(apiKeys, parts, temperature = 0.25, perCallTimeoutMs = 26000) {
  let models = await discoverGeminiModels(apiKeys, false);
  if (!models.length) models = await discoverGeminiModels(apiKeys, true);

  const tried = [];
  const deadKeyIndexes = new Set();
  let lastError = '';
  const startedAt = Date.now();

  for (const model of models) {
    if (Date.now() - startedAt > 55000) break;
    let skipModel = false;
    for (let i = 0; i < apiKeys.length; i++) {
      if (deadKeyIndexes.has(i)) continue;
      if (Date.now() - startedAt > 55000) break;

      const apiKey = apiKeys[i];
      tried.push(`${model}@Key#${i + 1}`);

      const genConfig = {
        temperature,
        maxOutputTokens: 4096,
        responseMimeType: 'application/json',
      };
      if (model.includes('flash')) {
        genConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: AbortSignal.timeout(perCallTimeoutMs),
            body: JSON.stringify({
              contents: [{ role: 'user', parts }],
              generationConfig: genConfig,
            }),
          }
        );

        if (res.ok) {
          const json = await res.json();
          const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          if (text) return { model, keyIndex: i + 1, text };
          lastError = `[${model}@Key#${i + 1}] 回傳空內容`;
          continue;
        }

        const errText = await res.text();
        lastError = `[${model}@Key#${i + 1} HTTP ${res.status}] ${errText.slice(0, 200)}`;

        if (res.status === 404 || res.status === 503) {
          skipModel = true;
          break;
        }
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          if (/API_KEY|API key|permission|unregistered|invalid/i.test(errText)) {
            deadKeyIndexes.add(i);
          }
          continue;
        }
        if (res.status === 429 || res.status === 500) {
          continue;
        }
      } catch (e) {
        lastError = `[${model}@Key#${i + 1} timeout] ${e.message || e}`;
        skipModel = true;
        break;
      }
    }
    if (skipModel) continue;
  }

  throw new Error(`所有 Gemini Key 與模型皆失敗。嘗試順序：${tried.slice(0, 12).join(' -> ')}；最後錯誤：${lastError}`);
}

export function safeParseJson(rawText) {
  let s = String(rawText || '').trim();
  // 去掉 markdown code block
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const tryParse = (str) => {
    try {
      return JSON.parse(str);
    } catch {
      return null;
    }
  };
  let parsed = tryParse(s);
  if (parsed) return parsed;

  // 擷取最外層 { ... }
  const first = s.indexOf('{');
  const last = s.lastIndexOf('}');
  if (first !== -1 && last > first) {
    let sub = s.slice(first, last + 1);
    parsed = tryParse(sub);
    if (parsed) return parsed;
    // 修復常見 trailing comma（,} 或 ,]）與未轉義控制字元
    sub = sub.replace(/,\s*([}\]])/g, '$1').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
    parsed = tryParse(sub);
    if (parsed) return parsed;
  }
  throw new Error(`AI 回傳 JSON 格式異常，請再試一次（原始開頭：${s.slice(0, 120)}）`);
}
