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

      // 優先高速穩定 Flash（如 gemini-2.5-flash / gemini-flash-latest），再依版本由新到舊降級
      const score = (n) => {
        if (n === 'gemini-2.5-flash') return 5000;
        if (n === 'gemini-flash-latest') return 4900;
        if (n === 'gemini-2.5-pro') return 4500;
        let s = 0;
        const verMatch = n.match(/gemini-(\d+)\.(\d+)/);
        if (verMatch) s += Number(verMatch[1]) * 1000 + Number(verMatch[2]) * 100;
        if (n.includes('flash') && !n.includes('lite')) s += 80;
        else if (n.includes('lite')) s += 50;
        else if (n.includes('pro')) s += 10;
        if (n.includes('exp') || n.includes('preview')) s -= 40;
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

export async function callGeminiJson(apiKeys, parts, temperature = 0.25, perCallTimeoutMs = 15000) {
  let models = await discoverGeminiModels(apiKeys, false);
  if (!models.length) models = await discoverGeminiModels(apiKeys, true);

  const tried = [];
  const deadKeyIndexes = new Set();
  let lastError = '';
  const startedAt = Date.now();

  for (const model of models) {
    if (Date.now() - startedAt > 40000) break;
    let skipModel = false;
    for (let i = 0; i < apiKeys.length; i++) {
      if (deadKeyIndexes.has(i)) continue;
      if (Date.now() - startedAt > 40000) break;

      const apiKey = apiKeys[i];
      tried.push(`${model}@Key#${i + 1}`);

      const genConfig = {
        temperature,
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
