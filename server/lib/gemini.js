// MEDI:CARE 공통 Gemini 호출 유틸 (신규 키 모델 호환 + 503/404 자동 폴백)
const GEMINI_URL = (model) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

const DEFAULT_PRIMARY_MODEL = 'gemini-3-flash-preview';
const FALLBACK_MODELS = [
  'gemini-3-flash-preview',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
];

function buildModelQueue() {
  const configured = String(process.env.GEMINI_MODEL || '').trim();
  const list = [];
  // 신규 키에서 404를 반환하는 구버전 모델이 설정된 경우에도 최신 모델로 안전하게 이어지도록 구성
  if (configured && configured !== 'gemini-2.5-flash' && configured !== 'gemini-2.5-flash-lite') {
    list.push(configured);
  }
  for (const m of FALLBACK_MODELS) {
    if (!list.includes(m)) list.push(m);
  }
  if (configured && !list.includes(configured)) {
    list.push(configured);
  }
  return list.length > 0 ? list : [DEFAULT_PRIMARY_MODEL];
}

function parseJsonResponse(text) {
  const cleaned = String(text || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

/**
 * Gemini generateContent 호출 후 JSON 파싱 결과 반환
 * @param {Array<object>} parts - [{ text }, { inline_data }]
 * @param {{ temperature?: number, timeoutMs?: number }} [options]
 */
async function callGeminiJson(parts, options = {}) {
  const key = String(process.env.GEMINI_API_KEY || '').trim();
  if (!key) throw new Error('GEMINI_API_KEY missing');

  const temperature = options.temperature ?? 0.2;
  const timeoutMs = options.timeoutMs ?? 25000;
  const models = buildModelQueue();

  let lastErr = null;
  for (const model of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${GEMINI_URL(model)}?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature,
          },
        }),
      });

      if (!res.ok) {
        const status = res.status;
        lastErr = new Error(`gemini ${model} HTTP ${status}`);
        // 404(모델 미지원), 429(요청 한도), 503(일시 과부하) 시 다음 폴백 모델 재시도
        if (status === 404 || status === 429 || status === 503) {
          console.warn(`[Gemini] ${model} failed (${status}), trying fallback...`);
          continue;
        }
        throw lastErr;
      }

      const json = await res.json();
      const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        lastErr = new Error(`gemini ${model} empty`);
        continue;
      }
      return parseJsonResponse(text);
    } catch (err) {
      lastErr = err;
      if (err?.name === 'AbortError') {
        console.warn(`[Gemini] ${model} timeout, trying fallback...`);
        continue;
      }
      // 네트워크 오류나 401/403 등은 즉시 중단
      if (!String(err?.message || '').includes('HTTP 404') &&
          !String(err?.message || '').includes('HTTP 429') &&
          !String(err?.message || '').includes('HTTP 503')) {
        throw err;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastErr || new Error('gemini all models failed');
}

module.exports = { callGeminiJson, DEFAULT_PRIMARY_MODEL };
