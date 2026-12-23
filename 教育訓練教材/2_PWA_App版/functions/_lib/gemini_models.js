// functions/_lib/gemini_models.js - 動態查詢最新 Gemini 可用模型（Flash 優先）與多金鑰管理

const CACHE_TTL_MS = 10 * 60 * 1000;
let cachedModels = null;
let cacheTimestamp = 0;

const FALLBACK_TEXT_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-flash-latest",
  "gemini-2.5-flash",
  "gemini-3.8-pro",
  "gemini-3.5-pro",
  "gemini-2.5-pro"
];

export function getApiKeys(env, request) {
  const keys = [];
  const pushKeys = (raw) => {
    if (!raw) return;
    String(raw)
      .split(/[\n,;]+/)
      .map((k) => k.trim())
      .filter(Boolean)
      .forEach((k) => {
        if (!keys.includes(k)) keys.push(k);
      });
  };
  if (request && request.headers) {
    pushKeys(request.headers.get("X-User-Gemini-Key") || request.headers.get("x-user-gemini-key"));
  }
  if (env && env.GEMINI_API_KEY) {
    pushKeys(env.GEMINI_API_KEY);
  }
  return keys;
}

export function invalidateModelCache() {
  cachedModels = null;
  cacheTimestamp = 0;
}

function parseVersionScore(name) {
  const m = name.match(/gemini-(\d+(?:\.\d+)?)/i);
  const ver = m ? parseFloat(m[1]) : 0;
  const isFlash = /flash/i.test(name);
  const isLite = /lite/i.test(name);
  const isPreview = /preview|exp/i.test(name);
  // Flash 優先於 Pro，高版本優先，穩定版優先於 preview/lite
  return (isFlash ? 1000 : 0) + ver * 100 - (isLite ? 15 : 0) - (isPreview ? 5 : 0);
}

export async function getLatestTextModels(apiKeys) {
  const now = Date.now();
  if (cachedModels && cachedModels.length > 0 && now - cacheTimestamp < CACHE_TTL_MS) {
    return { models: cachedModels, listError: null };
  }

  let listError = null;
  for (const key of apiKeys || []) {
    try {
      const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=100", {
        headers: { "x-goog-api-key": key },
        signal: AbortSignal.timeout(8000)
      });
      if (!res.ok) {
        listError = `ListModels HTTP ${res.status}`;
        continue;
      }
      const data = await res.json();
      const rawModels = Array.isArray(data.models) ? data.models : [];
      const filtered = rawModels
        .filter((m) => {
          const methods = m.supportedGenerationMethods || [];
          if (!methods.includes("generateContent")) return false;
          const id = (m.name || "").replace(/^models\//, "");
          if (!/^gemini-/i.test(id)) return false;
          if (/(embedding|imagen|veo|tts|audio|live|image|robotics|computer-use|aqa|bisociat)/i.test(id)) return false;
          return true;
        })
        .map((m) => (m.name || "").replace(/^models\//, ""));

      if (filtered.length > 0) {
        const sorted = [...new Set(filtered)].sort((a, b) => parseVersionScore(b) - parseVersionScore(a));
        // 合併備援清單（去重），確保清單完整
        const merged = [...sorted];
        for (const fb of FALLBACK_TEXT_MODELS) {
          if (!merged.includes(fb)) merged.push(fb);
        }
        cachedModels = merged.slice(0, 10);
        cacheTimestamp = now;
        return { models: cachedModels, listError: null };
      }
    } catch (e) {
      listError = `ListModels error: ${e.message}`;
    }
  }

  return { models: FALLBACK_TEXT_MODELS, listError };
}
