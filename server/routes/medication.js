// MEDI:CARE 복약관리 API — M-01 ~ M-04 (+ 식약처 e약은요 + Gemini Vision OCR/AR 판별)
const express = require('express');
const jwt = require('jsonwebtoken');
const { callGeminiJson } = require('../lib/gemini');

const POINTS_PER_DOSE = 20; // 복용 인증 1회 적립 포인트
const REWARD_CATEGORY = '복약'; // reward_logs.category
const REG_METHODS = ['OCR', 'QR', 'MANUAL'];
const DOSE_TOKEN_TTL = '10m';
const MAX_DURATION_DAYS = 365;

// 식약처 1차: 의약품개요정보(e약은요 — 일반의약품 중심)
const MFDS_EASY_URL = 'https://apis.data.go.kr/1471000/DrbEasyDrugInfoService/getDrbEasyDrugList';
// 식약처 2차: 의약품 제품 허가정보(전문의약품 포함 전체 허가 의약품 — 상세 + 목록 낱알 이미지 병합)
const MFDS_PRMSN_DTL_URL = 'https://apis.data.go.kr/1471000/DrugPrdtPrmsnInfoService08/getDrugPrdtPrmsnDtlInq08';
const MFDS_PRMSN_LIST_URL = 'https://apis.data.go.kr/1471000/DrugPrdtPrmsnInfoService08/getDrugPrdtPrmsnInq08';

// ───────────────────── 유틸 ─────────────────────

const pad = (n) => String(n).padStart(2, '0');

function kstNow() {
  const d = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(
    d.getUTCMinutes(),
  )}:${pad(d.getUTCSeconds())}`;
}

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
const nextDay = (dateStr) => addDays(dateStr, 1);

function isDate(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

const DATE_COL = (col) => `DATE_FORMAT(${col}, '%Y-%m-%d')`;
const DATETIME_COL = (col) => `DATE_FORMAT(${col}, '%Y-%m-%d %H:%i:%s')`;
const TIME_COL = (col) => `TIME_FORMAT(${col}, '%H:%i:%s')`;

const isMonth = (v) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const isTime = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });
const fail = (res, status, message) => res.status(status).json({ success: false, message });

function toGeminiImagePart(rawBase64) {
  const s = String(rawBase64 ?? '').trim();
  const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(s);
  if (m) {
    return { inline_data: { mime_type: m[1], data: m[2] } };
  }
  return { inline_data: { mime_type: 'image/jpeg', data: s } };
}

// Gemini Vision 알약 / 약봉투 AR 복약 판별 (M-03-1) — 단일·묶음 공통 (개수 + 대략적 모양/색깔 확인)
async function matchPillsBatch(imageBase64, medications, drugInfoById = {}) {
  if (!imageBase64 || !Array.isArray(medications) || medications.length === 0) return null;
  const expectedCount = medications.length;

  if (imageBase64 === 'DEMO_PILL_IMAGE_BASE64') {
    return {
      matched: true,
      rate: 94,
      expected_count: expectedCount,
      detected_count: expectedCount,
      detected_drug: medications.map((m) => m.drug_name).join(', '),
      reason:
        expectedCount > 1
          ? `시연용 샘플 이미지로 ${expectedCount}종 약 복약 확인 완료`
          : '시연용 샘플 이미지로 복약 확인 완료',
    };
  }

  const drugLines = medications.map((m, idx) => {
    const info = drugInfoById[m.medication_id] || null;
    const parts = [`${idx + 1}. 등록명: "${m.drug_name}"`];
    if (info?.item_name && info.item_name !== m.drug_name) {
      parts.push(`정식명: "${info.item_name}"`);
    }
    if (info?.chart) {
      parts.push(`성상(모양·색깔): "${info.chart}"`);
    }
    return parts.join(' / ');
  });

  const prompt = `당신은 시니어 복약 관리 앱(MEDI:CARE)의 복약 인증 AI입니다.
사용자가 지금 한 번에 복용해야 하는 목표 약품 목록(총 ${expectedCount}개)은 다음과 같습니다:
${drugLines.join('\n')}

첨부된 사진을 보고 아래 순서대로 판별하세요.

[판정 기준]
1. 의약품 여부 (is_medicine):
   - 알약, 캡슐, 가루약 포, 1회분 약포지, PTP 약포장, 약봉투, 약병 등 실제 의약품이 촬영되었는지 확인하세요.
   - 빈 손, 책상, 음식, 풍경, 사람 등 의약품과 무관한 사물이면 반드시 is_medicine: false, is_target_match: false.

2. 다른 약품명 배제 (is_target_match):
   - 사진 속 포장·상자·약봉투에 약품명 글자가 읽히는데, 위 목표 목록과 명백히 다른 약(예: 목표는 노바스크인데 타이레놀·게보린·비타민 등)이 적혀 있으면 반드시 is_target_match: false, match_rate: 0~25.

3. 개수 확인 (detected_count, count_matched — 최우선 중요!):
   - 낱알(알약·캡슐·가루약 포)을 촬영한 경우, 사진에 보이는 알약/캡슐 총 개수를 정확히 세어 detected_count에 정수로 적으세요.
   - 목표 개수(${expectedCount}개)와 사진 속 개수가 정확히 일치할 때만 count_matched: true.
   - 개수가 다르다면(예: ${expectedCount}개여야 하는데 더 적거나 많음) 반드시 count_matched: false, is_target_match: false로 판정하고 reason에 개수가 맞지 않음을 구체적으로 안내하세요.
   - 예외: 1회분 처방 약포지(포장된 약봉투) 안에 약들이 들어있어 겉포장이나 안쪽 알약이 확인되는 경우, 안에 들어있는 알약 개수가 보이거나 목표 약품명이 포장지에 적혀 있으면 개수를 최대한 판별하되 포장지에 목표 약품명이 명시된 경우 count_matched: true 허용.

4. 대략적인 모양·색깔 확인 (appearance_matched):
   - 알약 표면의 미세한 각인·문자 판독까지는 요구하지 마세요.
   - 위 목록에 '성상(모양·색깔)'이 적혀 있다면, 사진 속 알약들의 **대략적인 색깔(흰색/노란색/분홍색/파란색 등)과 모양·제형(원형·타원형 정제 vs 캡슐)** 이 대체로 일치하는지 확인하세요.
   - 색깔이나 제형이 명백히 모순되는 경우(예: 흰색 정제여야 하는데 빨간 캡슐이나 검정 정제가 찍힘)만 appearance_matched: false, is_target_match: false로 판정하세요.
   - 성상 정보가 없거나 색깔·모양이 대체로 비슷하면 appearance_matched: true로 판정하세요.

아래 JSON만 출력하세요:
{
  "is_medicine": boolean,
  "detected_count": 정수 또는 null (사진에서 확인된 알약/캡슐 총 개수),
  "count_matched": boolean,
  "appearance_matched": boolean,
  "is_target_match": boolean,
  "detected_drug": "사진 속 약 외형 또는 인식된 약품명 요약 (예: 흰색 원형 정제 2알·노란 캡슐 1알)",
  "match_rate": 0에서 100 사이 정수,
  "reason": "한국어 1문장 판별 사유 (60자 이내)"
}`;

  try {
    const parsed = await callGeminiJson(
      [{ text: prompt }, toGeminiImagePart(imageBase64)],
      { temperature: 0, timeoutMs: 25000 },
    );
    const rawRate = Number(parsed?.match_rate);
    const rate = Number.isFinite(rawRate) ? Math.max(0, Math.min(100, Math.round(rawRate))) : 0;
    const isMed = Boolean(parsed?.is_medicine);
    const detectedCount =
      parsed?.detected_count !== null &&
      parsed?.detected_count !== undefined &&
      Number.isFinite(Number(parsed.detected_count))
        ? Math.max(0, Math.round(Number(parsed.detected_count)))
        : null;
    const countMatched =
      Boolean(parsed?.count_matched) &&
      (detectedCount === null || detectedCount === expectedCount);
    const appearanceMatched = parsed?.appearance_matched !== false;
    const isTargetMatch =
      isMed &&
      countMatched &&
      appearanceMatched &&
      Boolean(parsed?.is_target_match) &&
      rate >= 60;
    const finalRate = isTargetMatch ? Math.max(rate, 72) : Math.min(rate, 39);
    const detected =
      typeof parsed?.detected_drug === 'string' && parsed.detected_drug.trim()
        ? parsed.detected_drug.trim().slice(0, 80)
        : '';
    const rawReason =
      typeof parsed?.reason === 'string' && parsed.reason.trim()
        ? parsed.reason.trim().slice(0, 140)
        : '';

    let reason = rawReason;
    if (!isTargetMatch) {
      if (!isMed) {
        reason = rawReason || '사진에서 복용할 약을 찾지 못했어요. 알약이나 약봉투를 촬영해 주세요.';
      } else if (!countMatched) {
        reason =
          detectedCount !== null
            ? `복용할 약은 ${expectedCount}개인데 사진에는 ${detectedCount}개가 확인돼요. 개수를 맞춰 다시 촬영해 주세요.`
            : rawReason || `복용할 약 ${expectedCount}개가 모두 보이도록 다시 촬영해 주세요.`;
      } else if (!appearanceMatched) {
        reason = rawReason || '등록된 약의 모양·색깔과 다른 약으로 확인돼요.';
      } else if (!reason) {
        reason = '등록된 약과 일치하지 않아요. 복용할 약을 다시 확인해 주세요.';
      }
    } else if (!reason) {
      reason =
        expectedCount > 1
          ? `${expectedCount}개 약의 개수와 모양·색깔이 확인되었어요.`
          : `${medications[0].drug_name} 확인이 완료되었어요.`;
    }

    return {
      matched: isTargetMatch,
      rate: finalRate,
      expected_count: expectedCount,
      detected_count: detectedCount,
      detected_drug: detected || null,
      reason,
    };
  } catch (err) {
    console.error('[medications/verify] Gemini 판별 실패:', err.message);
    return null;
  }
}

// Gemini Vision 처방전 / 약봉투 OCR (M-02)
async function ocrPrescriptionImage(imageBase64) {
  if (imageBase64 === 'DEMO_OCR_IMAGE_BASE64') {
    return {
      drug_name: '메트포르민정 500mg',
      items: [{ drug_name: '메트포르민정 500mg', days: 7, count: 2 }],
    };
  }

  const prompt = `이 이미지는 한국 병원·약국의 처방전, 약봉투 또는 의약품 상자입니다.
사진에 적힌 의약품 이름과 복용 일수(총 투약일수), 1일 복용 횟수를 추출하세요.
의약품이 여러 개이면 모두 items 배열에 넣으세요(최대 6개).
의약품 이름을 전혀 찾을 수 없으면 items를 빈 배열 []로 반환하세요.

아래 JSON만 출력하세요:
{
  "items": [
    {
      "drug_name": "약품명 문자열 (예: 타이레놀정 500mg)",
      "days": 정수 또는 null (총 투약일수, 1~365),
      "count": 정수 또는 null (1일 복용 횟수, 1~6)
    }
  ]
}`;

  const parsed = await callGeminiJson(
    [{ text: prompt }, toGeminiImagePart(imageBase64)],
    { temperature: 0, timeoutMs: 25000 },
  );

  const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
  const items = [];
  const seen = new Set();
  for (const it of rawItems) {
    const name = typeof it?.drug_name === 'string' ? it.drug_name.trim().slice(0, 100) : '';
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const d = Number(it?.days);
    const c = Number(it?.count);
    items.push({
      drug_name: name,
      days: Number.isInteger(d) && d >= 1 && d <= MAX_DURATION_DAYS ? d : null,
      count: Number.isInteger(c) && c >= 1 && c <= 6 ? c : null,
    });
    if (items.length >= 6) break;
  }

  return {
    drug_name: items[0]?.drug_name ?? null,
    items,
  };
}

function normalizeMfdsKey(rawKey) {
  const trimmed = String(rawKey ?? '').trim();
  if (!trimmed) return '';
  // 공공데이터포털 Encoding 키(% 포함)를 넣은 경우 이중 인코딩 방지
  if (/%[0-9A-Fa-f]{2}/.test(trimmed)) {
    try {
      return decodeURIComponent(trimmed);
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

function cleanDrugText(raw) {
  if (raw == null) return null;
  const cleaned = String(raw)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|paragraph|article|section|div|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned || null;
}

function truncateText(text, maxLen = 2000) {
  if (!text) return null;
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen).trim()}…`;
}

// 식약처 허가정보 XML(EE_DOC_DATA, UD_DOC_DATA, NB_DOC_DATA)에서 ARTICLE 단위 추출
// self-closing (<ARTICLE title="..." />)과 일반 태그 (<ARTICLE ...>...</ARTICLE>) 모두 지원
function parseMfdsDocArticles(xmlStr) {
  if (!xmlStr || typeof xmlStr !== 'string') return [];
  const articles = [];
  const articleRegex = /<ARTICLE\b([^>]*?)(?:\/>|>([\s\S]*?)<\/ARTICLE>)/gi;
  let match;
  while ((match = articleRegex.exec(xmlStr)) !== null) {
    const attrs = match[1] || '';
    const titleMatch = /\btitle=(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    const rawTitle = titleMatch ? titleMatch[1] ?? titleMatch[2] ?? '' : '';
    const title = cleanDrugText(rawTitle) || '';
    const body = cleanDrugText(match[2] || '') || '';
    if (title || body) {
      articles.push({ title, body });
    }
  }
  return articles;
}

function extractDocPlainText(xmlStr, maxLen = 1800) {
  const articles = parseMfdsDocArticles(xmlStr);
  if (articles.length > 0) {
    const joined = articles
      .map((a) => (a.title && a.body ? `${a.title}\n${a.body}` : a.body || a.title))
      .join('\n\n');
    return truncateText(joined, maxLen);
  }
  return truncateText(cleanDrugText(xmlStr), maxLen);
}

// NB_DOC_DATA(사용상의 주의사항)에서 경고/부작용/상호작용/일반주의 분리
function splitNbDocSections(nbXml) {
  const articles = parseMfdsDocArticles(nbXml);
  if (articles.length === 0) {
    return {
      atpn_warn: null,
      atpn: truncateText(cleanDrugText(nbXml), 1800),
      intrc: null,
      se: null,
    };
  }
  const warnList = [];
  const seList = [];
  const intrcList = [];
  const atpnList = [];

  for (const a of articles) {
    const entry = a.title && a.body ? `${a.title}\n${a.body}` : a.body || a.title;
    if (!entry) continue;
    if (/이상반응|부작용/.test(a.title)) {
      seList.push(entry);
    } else if (/상호작용|병용/.test(a.title)) {
      intrcList.push(entry);
    } else if (/경고|투여하지\s*말/.test(a.title)) {
      warnList.push(entry);
    } else {
      atpnList.push(entry);
    }
  }

  return {
    atpn_warn: truncateText(warnList.join('\n\n'), 1500),
    atpn: truncateText(atpnList.join('\n\n'), 1800),
    intrc: truncateText(intrcList.join('\n\n'), 1500),
    se: truncateText(seList.join('\n\n'), 1500),
  };
}

function buildDrugSearchCandidates(drugName) {
  const base = String(drugName ?? '').trim();
  if (!base) return [];
  const candidates = [base];

  // 괄호·용량 표기 제거 (예: "메트포르민정 500mg" -> "메트포르민정")
  const stripped = base
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b\d+(\.\d+)?\s*(mg|mcg|g|ml|mL|iu|IU|%|정|캡슐|포|밀리그램|그램)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (stripped && !candidates.includes(stripped)) candidates.push(stripped);

  const firstToken = stripped.split(' ')[0]?.trim();
  if (firstToken && firstToken.length >= 2 && !candidates.includes(firstToken)) {
    candidates.push(firstToken);
  }
  return candidates;
}

async function queryMfdsEndpoint(url, queryParams, label) {
  const params = new URLSearchParams(queryParams);
  const res = await fetch(`${url}?${params.toString()}`);
  if (!res.ok) {
    console.warn(`[MFDS:${label}] HTTP ${res.status}`);
    return [];
  }
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    const errMatch = /<returnAuthMsg>([^<]+)<\/returnAuthMsg>/.exec(text);
    console.warn(`[MFDS:${label}] Non-JSON response: ${errMatch ? errMatch[1] : 'parse_error'}`);
    return [];
  }
  const resultCode = json?.header?.resultCode;
  if (resultCode && resultCode !== '00') {
    console.warn(`[MFDS:${label}] API error code=${resultCode} msg=${json?.header?.resultMsg || ''}`);
    return [];
  }
  const items = json?.body?.items;
  if (Array.isArray(items)) return items;
  if (Array.isArray(items?.item)) return items.item;
  if (items?.item) return [items.item];
  return [];
}

function mapEasyDrugItem(it) {
  const itemName = cleanDrugText(it.itemName);
  const parenMatch = itemName ? /\(([^)]+)\)/.exec(itemName) : null;
  return {
    item_name: itemName,
    entp_name: cleanDrugText(it.entpName),
    item_image: it.itemImage ? String(it.itemImage).trim() : null,
    etc_otc: '일반의약품',
    source: '식약처 e약은요',
    ingredients: parenMatch ? parenMatch[1].trim() : null,
    chart: null,
    efcy: cleanDrugText(it.efcyQesitm),
    use_method: cleanDrugText(it.useMethodQesitm),
    atpn_warn: cleanDrugText(it.atpnWarnQesitm),
    atpn: cleanDrugText(it.atpnQesitm),
    intrc: cleanDrugText(it.intrcQesitm),
    se: cleanDrugText(it.seQesitm),
  };
}

function buildPrmsnImageMap(listItems) {
  const bySeq = new Map();
  const byName = new Map();
  for (const it of listItems || []) {
    const img = it?.BIG_PRDT_IMG_URL ? String(it.BIG_PRDT_IMG_URL).trim() : '';
    if (!img) continue;
    const seq = it?.ITEM_SEQ ? String(it.ITEM_SEQ).trim() : '';
    const name = cleanDrugText(it?.ITEM_NAME);
    if (seq && !bySeq.has(seq)) bySeq.set(seq, img);
    if (name && !byName.has(name)) byName.set(name, img);
  }
  return { bySeq, byName };
}

function extractPrmsnIngredients(it) {
  const parts = [];
  if (it?.MAIN_ITEM_INGR) {
    const cleaned = String(it.MAIN_ITEM_INGR)
      .replace(/\[[^\]]+\]/g, '')
      .replace(/\|/g, ', ')
      .trim();
    if (cleaned) parts.push(cleaned);
  }
  if (it?.MAIN_INGR_ENG) {
    const eng = String(it.MAIN_INGR_ENG).replace(/\|/g, ', ').trim();
    if (eng) parts.push(eng);
  }
  if (parts.length === 0 && it?.MATERIAL_NAME) {
    const mat = cleanDrugText(it.MATERIAL_NAME);
    if (mat) parts.push(mat.slice(0, 200));
  }
  return parts.length > 0 ? parts.join(' / ') : null;
}

function mapPrmsnDrugItem(it, imageMap) {
  const nb = splitNbDocSections(it.NB_DOC_DATA);
  const etcOtc = cleanDrugText(it.ETC_OTC_CODE);
  const seq = it?.ITEM_SEQ ? String(it.ITEM_SEQ).trim() : '';
  const itemName = cleanDrugText(it.ITEM_NAME);
  const imageUrl =
    (seq && imageMap?.bySeq.get(seq)) ||
    (itemName && imageMap?.byName.get(itemName)) ||
    null;
  return {
    item_name: itemName,
    entp_name: cleanDrugText(it.ENTP_NAME),
    item_image: imageUrl,
    etc_otc: etcOtc || '전문의약품',
    source: '식약처 허가정보',
    ingredients: extractPrmsnIngredients(it),
    chart: cleanDrugText(it.CHART),
    efcy: extractDocPlainText(it.EE_DOC_DATA, 1400),
    use_method: extractDocPlainText(it.UD_DOC_DATA, 1400),
    atpn_warn: nb.atpn_warn,
    atpn: nb.atpn,
    intrc: nb.intrc,
    se: nb.se,
  };
}

// 알러지 계열 키워드 확장 사전 (대표 약물 알러지 계열 매칭)
const ALLERGY_SYNONYM_GROUPS = [
  ['페니실린', 'penicillin', '아목시실린', 'amoxicillin', '암피실린', 'ampicillin', '오구멘틴', '클라불란산', 'clavulanate', '아모크라', '설박탐', '피페라실린'],
  ['세팔로스포린', '세파', 'cephalosporin', '세파클러', 'cefaclor', '세픽심', 'cefixime', '세프트리악손', '세파드록실', '세파렉신', '세푸록심', '세프디니르'],
  ['아스피린', 'aspirin', '아세틸살리실산', 'acetylsalicylic', '살리실산', '아스트릭스'],
  ['소염진통제', 'nsaid', '이부프로펜', 'ibuprofen', '나프록센', 'naproxen', '덱시부프로펜', '케토프로펜', '디클로페낙', '아세클로페낙', '멜록시캄', '셀레콕시브', '록소프로펜', '애드빌', '이지엔', '탁센', '부루펜'],
  ['아세트아미노펜', 'acetaminophen', 'paracetamol', '타이레놀', '게보린', '펜잘', '써스펜'],
  ['설파', '설폰아미드', 'sulfa', 'sulfonamide', '설파메톡사졸', '박트림', '셉트린', '설파살라진'],
  ['암로디핀', 'amlodipine', '노바스크', '아모디핀', '아모잘탄', '트윈스타', '엑스포지'],
  ['메트포르민', 'metformin', '글루코파지', '다이아벡스', '자누메트'],
  ['아토르바스타틴', 'atorvastatin', '리피토', '스타틴'],
  ['조영제', '요오드', 'iodine', '포비돈'],
  ['유당', 'lactose', '유당수화물'],
];

function parseUserAllergies(rawAllergy) {
  const s = String(rawAllergy ?? '').trim();
  if (!s) return [];
  const ignore = new Set(['없음', '없어요', '무', '해당없음', '특이사항없음', 'none', 'no', '-']);
  return s
    .split(/[,/·;\n]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !ignore.has(t.toLowerCase()));
}

function expandAllergyTerms(token) {
  const lower = token.toLowerCase();
  const terms = new Set([lower]);
  for (const group of ALLERGY_SYNONYM_GROUPS) {
    if (group.some((g) => lower.includes(g.toLowerCase()) || g.toLowerCase().includes(lower))) {
      for (const g of group) terms.add(g.toLowerCase());
    }
  }
  return Array.from(terms);
}

function findAllergyMatches(allergyTokens, drugName, drugInfo) {
  if (allergyTokens.length === 0) return [];
  const haystack = [
    drugName,
    drugInfo?.item_name,
    drugInfo?.ingredients,
    drugInfo?.atpn_warn,
    drugInfo?.atpn,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  if (!haystack) return [];

  const matched = [];
  for (const allergy of allergyTokens) {
    const terms = expandAllergyTerms(allergy);
    const hit = terms.find((term) => term.length >= 2 && haystack.includes(term));
    if (hit) {
      matched.push({ allergy, matched_term: hit });
    }
  }
  return matched;
}

// 식약처 2단 조회: 1차 e약은요(일반약) → 2차 의약품 제품 허가정보(전문의약품 포함)
async function fetchDrugInfo(drugName) {
  const key = normalizeMfdsKey(process.env.MFDS_SERVICE_KEY);
  const prmsnKey = normalizeMfdsKey(process.env.MFDS_PRMSN_KEY || process.env.MFDS_SERVICE_KEY);
  if (!key && !prmsnKey) return null;

  const candidates = buildDrugSearchCandidates(drugName);
  try {
    // 1차: e약은요 (알기 쉬운 설명 + 낱알 이미지)
    if (key) {
      for (const candidate of candidates) {
        const list = await queryMfdsEndpoint(
          MFDS_EASY_URL,
          { serviceKey: key, itemName: candidate, type: 'json', pageNo: '1', numOfRows: '1' },
          'e약은요',
        );
        if (list.length > 0) return mapEasyDrugItem(list[0]);
      }
    }

    // 2차: 의약품 제품 허가정보 (전문의약품 4만+종) — 상세 + 목록 이미지 병렬 조회, 정상 허가 품목 우선
    if (prmsnKey) {
      for (const candidate of candidates) {
        const [dtlList, imgList] = await Promise.all([
          queryMfdsEndpoint(
            MFDS_PRMSN_DTL_URL,
            { serviceKey: prmsnKey, item_name: candidate, type: 'json', pageNo: '1', numOfRows: '5' },
            '허가정보상세',
          ),
          queryMfdsEndpoint(
            MFDS_PRMSN_LIST_URL,
            { serviceKey: prmsnKey, item_name: candidate, type: 'json', pageNo: '1', numOfRows: '10' },
            '허가정보목록',
          ).catch(() => []),
        ]);
        if (dtlList.length > 0) {
          const imageMap = buildPrmsnImageMap(imgList);
          const active = dtlList.find((it) => String(it.CANCEL_NAME || '').trim() === '정상') || dtlList[0];
          return mapPrmsnDrugItem(active, imageMap);
        }
      }
    }
    return null;
  } catch (err) {
    console.warn('[MFDS] fetch error:', err.code || err.message);
    return null;
  }
}

// 식약처 약품 통합 검색 (e약은요 일반약 + 허가정보 전문의약품, 최대 10건)
async function searchDrugInfoList(query) {
  const key = normalizeMfdsKey(process.env.MFDS_SERVICE_KEY);
  const prmsnKey = normalizeMfdsKey(process.env.MFDS_PRMSN_KEY || process.env.MFDS_SERVICE_KEY);
  if (!key && !prmsnKey) return { configured: false, items: [] };
  const trimmed = String(query ?? '').trim();
  if (!trimmed) return { configured: true, items: [] };

  const candidates = buildDrugSearchCandidates(trimmed);
  const merged = [];
  const seenNames = new Set();

  const pushUnique = (item) => {
    const k = String(item.item_name || '').trim();
    if (!k || seenNames.has(k)) return;
    seenNames.add(k);
    merged.push(item);
  };

  try {
    // 1차: e약은요 검색
    if (key) {
      for (const candidate of candidates) {
        const list = await queryMfdsEndpoint(
          MFDS_EASY_URL,
          { serviceKey: key, itemName: candidate, type: 'json', pageNo: '1', numOfRows: '6' },
          'e약은요',
        );
        if (list.length > 0) {
          for (const it of list) pushUnique(mapEasyDrugItem(it));
          break;
        }
      }
    }

    // 2차: 전문의약품 포함 의약품 제품 허가정보 검색 (10건 채울 때까지, 상세 + 목록 이미지 병렬 조회)
    if (prmsnKey && merged.length < 10) {
      const need = 10 - merged.length;
      const rows = String(Math.min(need + 5, 15));
      for (const candidate of candidates) {
        const [dtlList, imgList] = await Promise.all([
          queryMfdsEndpoint(
            MFDS_PRMSN_DTL_URL,
            { serviceKey: prmsnKey, item_name: candidate, type: 'json', pageNo: '1', numOfRows: rows },
            '허가정보상세',
          ),
          queryMfdsEndpoint(
            MFDS_PRMSN_LIST_URL,
            { serviceKey: prmsnKey, item_name: candidate, type: 'json', pageNo: '1', numOfRows: '20' },
            '허가정보목록',
          ).catch(() => []),
        ]);
        if (dtlList.length > 0) {
          const imageMap = buildPrmsnImageMap(imgList);
          const active = dtlList.filter((it) => String(it.CANCEL_NAME || '').trim() === '정상');
          const ordered = active.length > 0 ? active : dtlList;
          for (const it of ordered) {
            if (merged.length >= 10) break;
            pushUnique(mapPrmsnDrugItem(it, imageMap));
          }
          break;
        }
      }
    }

    // 입력어로 시작하는 약품을 최우선으로 정렬
    const qLower = trimmed.toLowerCase();
    merged.sort((a, b) => {
      const aStarts = String(a.item_name || '').toLowerCase().startsWith(qLower) ? 0 : 1;
      const bStarts = String(b.item_name || '').toLowerCase().startsWith(qLower) ? 0 : 1;
      return aStarts - bStarts;
    });

    return { configured: true, items: merged.slice(0, 10) };
  } catch (err) {
    console.warn('[MFDS] search error:', err.code || err.message);
    return { configured: true, items: merged };
  }
}

// 대표 상비·만성질환 의약품명 부스트 (한 글자 입력 시에도 식약처 공식 API에서 인기 품목이 상단에 노출되도록 병렬 보조 조회)
const POPULAR_DRUG_PREFIXES = [
  '타이레놀', '노바스크', '메트포르민', '리피토', '아모디핀', '게보린', '아스피린',
  '부루펜', '탁센', '이지엔', '판콜', '판피린', '오구멘틴', '자누메트', '아모잘탄',
  '크레스토', '글루코파지', '트윈스타', '플라빅스', '콩코르', '가스모틴', '넥시움',
  '알마겔', '훼스탈', '베아제', '지르텍', '클라리틴', '후시딘', '마데카솔', '카나브',
  '다이아벡스', '엑스포지', '로수젯', '아토젯', '리바로', '케이캡', '모티리톤',
];

// 식약처 초경량 실시간 자동완성 ("타" -> "타"로 시작하는 의약품 우선 반환)
async function suggestDrugNames(query) {
  const key = normalizeMfdsKey(process.env.MFDS_SERVICE_KEY);
  const prmsnKey = normalizeMfdsKey(process.env.MFDS_PRMSN_KEY || process.env.MFDS_SERVICE_KEY);
  if (!key && !prmsnKey) return { configured: false, items: [] };
  const trimmed = String(query ?? '').trim();
  if (!trimmed) return { configured: true, items: [] };

  const qLower = trimmed.toLowerCase();
  const easyRows = trimmed.length <= 2 ? '100' : '30';
  const prmsnRows = trimmed.length <= 2 ? '100' : '40';

  // 입력어로 시작하는 대표 의약품(최대 2개)을 식약처 공식 API에서 병렬로 함께 조회
  const boostTerms =
    trimmed.length <= 3
      ? POPULAR_DRUG_PREFIXES.filter(
          (p) => p.toLowerCase().startsWith(qLower) && p.toLowerCase() !== qLower,
        ).slice(0, 2)
      : [];

  const [easyList, prmsnList, ...boostLists] = await Promise.all([
    key
      ? queryMfdsEndpoint(
          MFDS_EASY_URL,
          { serviceKey: key, itemName: trimmed, type: 'json', pageNo: '1', numOfRows: easyRows },
          '자동완성-e약은요',
        ).catch(() => [])
      : Promise.resolve([]),
    prmsnKey
      ? queryMfdsEndpoint(
          MFDS_PRMSN_LIST_URL,
          { serviceKey: prmsnKey, item_name: trimmed, type: 'json', pageNo: '1', numOfRows: prmsnRows },
          '자동완성-허가목록',
        ).catch(() => [])
      : Promise.resolve([]),
    ...boostTerms.map(async (bt) => {
      const [eRes, pRes] = await Promise.all([
        key
          ? queryMfdsEndpoint(
              MFDS_EASY_URL,
              { serviceKey: key, itemName: bt, type: 'json', pageNo: '1', numOfRows: '3' },
              '자동완성-부스트e약',
            ).catch(() => [])
          : Promise.resolve([]),
        prmsnKey
          ? queryMfdsEndpoint(
              MFDS_PRMSN_LIST_URL,
              { serviceKey: prmsnKey, item_name: bt, type: 'json', pageNo: '1', numOfRows: '3' },
              '자동완성-부스트허가',
            ).catch(() => [])
          : Promise.resolve([]),
      ]);
      return { eRes, pRes };
    }),
  ]);

  const seen = new Set();
  const startsWithList = [];
  const containsList = [];

  const addCandidate = (item) => {
    const name = String(item.item_name || '').trim();
    if (!name || seen.has(name)) return;
    seen.add(name);
    if (name.toLowerCase().startsWith(qLower)) {
      startsWithList.push(item);
    } else if (name.toLowerCase().includes(qLower)) {
      containsList.push(item);
    }
  };

  const pushEasy = (list) => {
    for (const it of list) {
      const name = cleanDrugText(it.itemName);
      const paren = name ? /\(([^)]+)\)/.exec(name) : null;
      addCandidate({
        item_name: name,
        entp_name: cleanDrugText(it.entpName),
        item_image: it.itemImage ? String(it.itemImage).trim() : null,
        etc_otc: '일반의약품',
        ingredients: paren ? paren[1].trim() : null,
        source: '식약처 e약은요',
      });
    }
  };

  const pushPrmsn = (list) => {
    const activePrmsn = list.filter((it) => String(it.CANCEL_NAME || '').trim() === '정상');
    const orderedPrmsn = activePrmsn.length > 0 ? activePrmsn : list;
    for (const it of orderedPrmsn) {
      addCandidate({
        item_name: cleanDrugText(it.ITEM_NAME),
        entp_name: cleanDrugText(it.ENTP_NAME),
        item_image: it.BIG_PRDT_IMG_URL ? String(it.BIG_PRDT_IMG_URL).trim() : null,
        etc_otc: cleanDrugText(it.SPCLTY_PBLC) || '전문의약품',
        ingredients: cleanDrugText(it.ITEM_INGR_NAME),
        source: '식약처 허가정보',
      });
    }
  };

  // 부스트된 공식 MFDS 결과를 맨 앞에 추가
  for (const b of boostLists) {
    pushEasy(b.eRes);
    pushPrmsn(b.pRes);
  }
  pushEasy(easyList);
  pushPrmsn(prmsnList);

  // 입력어로 시작하는 약품이 있으면 그 약품들만 우선 노출, 없으면 포함 약품 폴백
  const results = startsWithList.length > 0 ? startsWithList : containsList;
  return { configured: true, items: results.slice(0, 12) };
}

module.exports = function medicationRoutes({ pool, requireAuth, jwtSecret }) {
  const router = express.Router();
  router.use('/api/medications', requireAuth);

  async function findOwnMedication(conn, userId, medicationId) {
    const [rows] = await conn.query(
      `SELECT medication_id, drug_name, ${TIME_COL('dose_time')} AS dose_time, reg_method,
              ${DATE_COL('start_date')} AS start_date, ${DATE_COL('end_date')} AS end_date
         FROM medications WHERE medication_id = ? AND user_id = ?`,
      [medicationId, userId],
    );
    return rows[0] || null;
  }

  // 내 처방약 목록 (+ 최근 복약 기록 id/시각/메모: 부작용 메모용)
  router.get('/api/medications', async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        `SELECT m.medication_id, m.user_id, m.drug_name, ${TIME_COL('m.dose_time')} AS dose_time, m.reg_method,
                ${DATE_COL('m.start_date')} AS start_date, ${DATE_COL('m.end_date')} AS end_date,
                (SELECT l.med_log_id FROM medi_logs l WHERE l.medication_id = m.medication_id
                  ORDER BY l.dosed_at DESC LIMIT 1) AS last_log_id,
                (SELECT ${DATETIME_COL('l.dosed_at')} FROM medi_logs l WHERE l.medication_id = m.medication_id
                  ORDER BY l.dosed_at DESC LIMIT 1) AS last_dosed_at,
                (SELECT l.discomfort_memo FROM medi_logs l WHERE l.medication_id = m.medication_id
                  ORDER BY l.dosed_at DESC LIMIT 1) AS last_memo
           FROM medications m
          WHERE m.user_id = ?
          ORDER BY m.dose_time ASC`,
        [req.userId],
      );
      return ok(res, rows);
    } catch (err) {
      return next(err);
    }
  });

  // 내 부작용 · 불편 증상 메모 전체 조회 (약 정보 탭 열람용)
  router.get('/api/medications/memos', async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        `SELECT l.med_log_id, l.medication_id, m.drug_name,
                ${TIME_COL('m.dose_time')} AS dose_time,
                l.discomfort_memo,
                ${DATETIME_COL('l.dosed_at')} AS dosed_at
           FROM medi_logs l
           JOIN medications m ON m.medication_id = l.medication_id
          WHERE m.user_id = ?
            AND l.discomfort_memo IS NOT NULL
            AND TRIM(l.discomfort_memo) <> ''
          ORDER BY l.dosed_at DESC, l.med_log_id DESC
          LIMIT 100`,
        [req.userId],
      );
      return ok(res, rows);
    } catch (err) {
      return next(err);
    }
  });

  // 약 등록 (M-02)
  router.post('/api/medications', async (req, res, next) => {
    const drugName = String(req.body?.drug_name ?? '').trim();
    const doseTime = String(req.body?.dose_time ?? '').trim();
    const regMethod = String(req.body?.reg_method ?? '').trim();
    const startDate = String(req.body?.start_date ?? '').trim();
    const durationDays = Number(req.body?.duration_days);

    if (!drugName || drugName.length > 100) return fail(res, 400, '약 이름을 100자 이내로 입력해 주세요.');
    if (!isTime(doseTime)) return fail(res, 400, '복용 시간을 HH:MM 형식으로 입력해 주세요.');
    if (!REG_METHODS.includes(regMethod)) return fail(res, 400, '등록 방식이 올바르지 않습니다.');
    if (!isDate(startDate)) return fail(res, 400, '복용 시작일이 올바르지 않습니다.');
    if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > MAX_DURATION_DAYS) {
      return fail(res, 400, `복용 기간은 1~${MAX_DURATION_DAYS}일로 입력해 주세요.`);
    }
    const endDate = addDays(startDate, durationDays - 1);

    try {
      const [result] = await pool.query(
        `INSERT INTO medications (user_id, drug_name, dose_time, reg_method, start_date, end_date)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [req.userId, drugName, `${doseTime}:00`, regMethod, startDate, endDate],
      );
      return ok(
        res,
        {
          medication_id: result.insertId,
          drug_name: drugName,
          dose_time: `${doseTime}:00`,
          reg_method: regMethod,
          start_date: startDate,
          end_date: endDate,
        },
        201,
      );
    } catch (err) {
      return next(err);
    }
  });

  // 약 일정 수정 (복약 캘린더 일정 수정)
  router.patch('/api/medications/:id', async (req, res, next) => {
    const medicationId = Number(req.params.id);
    if (!Number.isFinite(medicationId)) return fail(res, 400, '잘못된 약 ID입니다.');

    const drugName = String(req.body?.drug_name ?? '').trim();
    const doseTime = String(req.body?.dose_time ?? '').trim();
    const startDate = String(req.body?.start_date ?? '').trim();
    const durationDays = Number(req.body?.duration_days);

    if (!drugName || drugName.length > 100) return fail(res, 400, '약 이름을 100자 이내로 입력해 주세요.');
    if (!isTime(doseTime)) return fail(res, 400, '복용 시간을 HH:MM 형식으로 입력해 주세요.');
    if (!isDate(startDate)) return fail(res, 400, '복용 시작일이 올바르지 않습니다.');
    if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > MAX_DURATION_DAYS) {
      return fail(res, 400, `복용 기간은 1~${MAX_DURATION_DAYS}일로 입력해 주세요.`);
    }
    const endDate = addDays(startDate, durationDays - 1);

    try {
      const med = await findOwnMedication(pool, req.userId, medicationId);
      if (!med) return fail(res, 404, '수정할 약을 찾을 수 없습니다.');

      // 이미 미복용으로 지난(종료된) 복약 일정은 수정 차단
      const nowStr = kstNow();
      const today = nowStr.slice(0, 10);
      const [nh, nm] = nowStr.slice(11, 16).split(':').map(Number);
      const nowMin = nh * 60 + nm;
      const [dh, dm] = String(med.dose_time || '00:00').slice(0, 5).split(':').map(Number);
      const doseMin = dh * 60 + dm;

      const isEndedPast = Boolean(med.end_date && med.end_date < today);
      let isEndedTodayMissed = false;
      if (med.end_date && med.end_date === today && nowMin > doseMin + 120) {
        const [todayLogs] = await pool.query(
          'SELECT 1 FROM medi_logs WHERE medication_id = ? AND dosed_at >= ? AND dosed_at < ? LIMIT 1',
          [medicationId, `${today} 00:00:00`, `${nextDay(today)} 00:00:00`],
        );
        isEndedTodayMissed = todayLogs.length === 0;
      }
      if (isEndedPast || isEndedTodayMissed) {
        return fail(res, 400, '이미 미복용으로 지난 복약 일정은 수정할 수 없어요.');
      }

      await pool.query(
        `UPDATE medications
            SET drug_name = ?, dose_time = ?, start_date = ?, end_date = ?
          WHERE medication_id = ? AND user_id = ?`,
        [drugName, `${doseTime}:00`, startDate, endDate, medicationId, req.userId],
      );
      return ok(res, {
        medication_id: medicationId,
        drug_name: drugName,
        dose_time: `${doseTime}:00`,
        reg_method: med.reg_method,
        start_date: startDate,
        end_date: endDate,
      });
    } catch (err) {
      return next(err);
    }
  });

  // 약 추가 전 사용자 알러지 성분 대조 확인
  router.post('/api/medications/allergy-check', async (req, res, next) => {
    const rawList = Array.isArray(req.body?.drug_names)
      ? req.body.drug_names
      : req.body?.drug_name
        ? [req.body.drug_name]
        : [];
    const drugNames = rawList
      .map((v) => String(v ?? '').trim())
      .filter((v) => v.length > 0)
      .slice(0, 10);

    try {
      const [uRows] = await pool.query('SELECT allergy FROM users WHERE user_id = ?', [req.userId]);
      const allergyRaw = uRows[0]?.allergy ?? null;
      const allergyTokens = parseUserAllergies(allergyRaw);
      if (allergyTokens.length === 0 || drugNames.length === 0) {
        return ok(res, { allergy: allergyRaw, warnings: [] });
      }

      const warnings = [];
      await Promise.all(
        drugNames.map(async (name) => {
          // 1차 직접 이름 매칭, 2차 식약처 성분 정보 조회 후 매칭
          let matches = findAllergyMatches(allergyTokens, name, null);
          let drugInfo = null;
          if (matches.length === 0) {
            drugInfo = await fetchDrugInfo(name).catch(() => null);
            matches = findAllergyMatches(allergyTokens, name, drugInfo);
          }
          if (matches.length > 0) {
            warnings.push({
              drug_name: name,
              matched_allergies: matches.map((m) => m.allergy),
              matched_terms: matches.map((m) => m.matched_term),
              ingredients: drugInfo?.ingredients ?? null,
            });
          }
        }),
      );

      return ok(res, { allergy: allergyRaw, warnings });
    } catch (err) {
      return next(err);
    }
  });

  // 약 삭제 (DB 트랜잭션 — 관련 medi_logs 및 medications 동시 정리)
  router.delete('/api/medications/:id', async (req, res, next) => {
    const medicationId = Number(req.params.id);
    if (!Number.isFinite(medicationId)) return fail(res, 400, '잘못된 약 ID입니다.');

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const med = await findOwnMedication(conn, req.userId, medicationId);
      if (!med) {
        await conn.rollback();
        return fail(res, 404, '삭제할 약을 찾을 수 없습니다.');
      }

      await conn.query('DELETE FROM medi_logs WHERE medication_id = ?', [medicationId]);
      await conn.query('DELETE FROM medications WHERE medication_id = ? AND user_id = ?', [
        medicationId,
        req.userId,
      ]);
      await conn.commit();

      console.log(`[복약 삭제 완료] medication_id=${medicationId}, user_id=${req.userId}`);
      return ok(res, { deleted: true, medication_id: medicationId });
    } catch (err) {
      await conn.rollback();
      return next(err);
    } finally {
      conn.release();
    }
  });

  // 월간 복약 이력
  router.get('/api/medications/logs', async (req, res, next) => {
    const month = String(req.query.month ?? '');
    if (!isMonth(month)) return fail(res, 400, 'month는 YYYY-MM 형식이어야 합니다.');
    const [y, m] = month.split('-').map(Number);
    const start = `${month}-01 00:00:00`;
    const end = m === 12 ? `${y + 1}-01-01 00:00:00` : `${y}-${pad(m + 1)}-01 00:00:00`;
    try {
      const [rows] = await pool.query(
        `SELECT l.med_log_id, l.medication_id, l.ar_match_rate, l.discomfort_memo, l.earned_points,
                ${DATETIME_COL('l.dosed_at')} AS dosed_at
           FROM medi_logs l
           JOIN medications m ON m.medication_id = l.medication_id
          WHERE m.user_id = ? AND l.dosed_at >= ? AND l.dosed_at < ?
          ORDER BY l.dosed_at ASC`,
        [req.userId, start, end],
      );
      return ok(res, rows);
    } catch (err) {
      return next(err);
    }
  });

  // 식약처 약품 실시간 자동완성 (입력어로 시작하는 약품 우선)
  router.get('/api/medications/suggest', async (req, res, next) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 1) return ok(res, []);
    if (q.length > 60) return fail(res, 400, '검색어는 60자 이내로 입력해 주세요.');
    try {
      const result = await suggestDrugNames(q);
      if (!result.configured) return ok(res, []);
      return ok(res, result.items);
    } catch (err) {
      return next(err);
    }
  });

  // 식약처 약품 실시간 검색 (e약은요 + 허가정보)
  router.get('/api/medications/search', async (req, res, next) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 1) return fail(res, 400, '검색할 약 이름을 입력해 주세요.');
    if (q.length > 60) return fail(res, 400, '검색어는 60자 이내로 입력해 주세요.');
    try {
      const result = await searchDrugInfoList(q);
      if (!result.configured) {
        return fail(res, 503, '식약처 API 키가 설정되지 않았습니다.');
      }
      return ok(res, result.items);
    } catch (err) {
      return next(err);
    }
  });

  // 약 정보 (식약처)
  router.get('/api/medications/:id/info', async (req, res, next) => {
    try {
      const med = await findOwnMedication(pool, req.userId, Number(req.params.id));
      if (!med) return fail(res, 404, '약을 찾을 수 없습니다.');
      const info = await fetchDrugInfo(med.drug_name);
      return ok(res, info);
    } catch (err) {
      return next(err);
    }
  });

  // 처방전 · 약봉투 OCR (Gemini Vision 연동)
  router.post('/api/medications/ocr', async (req, res) => {
    const image = req.body?.image_base64;
    if (!image) return fail(res, 400, '사진이 필요합니다.');
    try {
      const result = await ocrPrescriptionImage(image);
      if (!result.drug_name || result.items.length === 0) {
        return fail(
          res,
          422,
          '사진에서 약 이름을 찾지 못했어요. 처방전이나 약봉투 글자가 잘 보이게 다시 촬영해 주세요.',
        );
      }
      return ok(res, result);
    } catch (err) {
      console.error('[medications/ocr] AI 인식 실패:', err.message);
      return fail(res, 502, '처방전 인식에 실패했어요. 잠시 후 다시 시도하거나 직접 입력해 주세요.');
    }
  });

  // 처방전 QR 인식 — 텍스트/JSON에서 약품명 추출
  router.post('/api/medications/qr', (req, res) => {
    const raw = String(req.body?.qr_data ?? '').trim();
    if (!raw) return fail(res, 400, 'QR 내용이 필요합니다.');
    let drugName = '아모디핀정 5mg';
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.drug_name) drugName = String(parsed.drug_name).slice(0, 100);
    } catch {
      if (raw.length <= 40 && !/^https?:\/\//i.test(raw)) drugName = raw;
    }
    return ok(res, { drug_name: drugName });
  });

  // AR 묶음 사진 판별 (같은 처방전/시간대 약 한 번에 인증 — 개수 + 대략적 모양/색깔 확인)
  router.post('/api/medications/verify-batch', async (req, res, next) => {
    const image = req.body?.image_base64;
    const rawIds = Array.isArray(req.body?.medication_ids) ? req.body.medication_ids : [];
    const medIds = Array.from(
      new Set(rawIds.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0)),
    ).slice(0, 10);

    if (!image) return fail(res, 400, '사진이 필요합니다.');
    if (medIds.length === 0) return fail(res, 400, '인증할 약을 선택해 주세요.');

    try {
      const placeholders = medIds.map(() => '?').join(',');
      const [rows] = await pool.query(
        `SELECT medication_id, drug_name, ${TIME_COL('dose_time')} AS dose_time, reg_method
           FROM medications
          WHERE user_id = ? AND medication_id IN (${placeholders})
          ORDER BY dose_time ASC, medication_id ASC`,
        [req.userId, ...medIds],
      );
      if (rows.length === 0) return fail(res, 404, '인증할 약을 찾을 수 없습니다.');

      const drugInfoById = {};
      if (image !== 'DEMO_PILL_IMAGE_BASE64') {
        const uniqueNames = Array.from(new Set(rows.map((r) => r.drug_name.trim())));
        const infoByName = new Map();
        await Promise.all(
          uniqueNames.map(async (name) => {
            const info = await fetchDrugInfo(name).catch(() => null);
            infoByName.set(name, info);
          }),
        );
        for (const r of rows) {
          drugInfoById[r.medication_id] = infoByName.get(r.drug_name.trim()) ?? null;
        }
      }

      const verified = await matchPillsBatch(image, rows, drugInfoById);
      if (!verified) return fail(res, 502, 'AI 사진 판별에 실패했어요. 다시 촬영해 주세요.');

      const matched = Boolean(verified.matched) && verified.rate >= 70;
      const verifiedIds = rows.map((r) => Number(r.medication_id));
      const doseToken = matched
        ? jwt.sign(
            {
              sub: String(req.userId),
              medication_ids: verifiedIds,
              rate: verified.rate,
              purpose: 'dose_batch',
            },
            jwtSecret,
            { expiresIn: DOSE_TOKEN_TTL },
          )
        : null;

      return ok(res, {
        matched,
        match_rate: verified.rate,
        dose_token: doseToken,
        reason: verified.reason,
        expected_count: verified.expected_count,
        detected_count: verified.detected_count ?? null,
        detected_drug: verified.detected_drug ?? null,
      });
    } catch (err) {
      return next(err);
    }
  });

  // 묶음 복용 인증 기록 + 포인트 일괄 적립 (신규 인증 약당 +20P)
  router.post('/api/medications/logs-batch', async (req, res, next) => {
    let payload;
    try {
      payload = jwt.verify(String(req.body?.dose_token ?? ''), jwtSecret);
      if (
        payload.purpose !== 'dose_batch' ||
        Number(payload.sub) !== req.userId ||
        !Array.isArray(payload.medication_ids) ||
        payload.medication_ids.length === 0
      ) {
        throw new Error('mismatch');
      }
    } catch {
      return fail(res, 400, '사진으로 약을 먼저 확인해 주세요.');
    }

    const medIds = Array.from(
      new Set(payload.medication_ids.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0)),
    );
    if (medIds.length === 0) return fail(res, 400, '인증할 약 정보가 올바르지 않습니다.');

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const placeholders = medIds.map(() => '?').join(',');
      const [medRows] = await conn.query(
        `SELECT medication_id, drug_name, ${TIME_COL('dose_time')} AS dose_time, reg_method
           FROM medications
          WHERE user_id = ? AND medication_id IN (${placeholders})`,
        [req.userId, ...medIds],
      );
      if (medRows.length === 0) {
        await conn.rollback();
        return fail(res, 404, '약을 찾을 수 없습니다.');
      }

      const now = kstNow();
      const today = now.slice(0, 10);
      const [existingLogs] = await conn.query(
        `SELECT medication_id FROM medi_logs
          WHERE medication_id IN (${placeholders}) AND dosed_at >= ? AND dosed_at < ?`,
        [...medIds, `${today} 00:00:00`, `${nextDay(today)} 00:00:00`],
      );
      const takenSet = new Set(existingLogs.map((r) => Number(r.medication_id)));
      const toLog = medRows.filter((m) => !takenSet.has(Number(m.medication_id)));

      if (toLog.length === 0) {
        await conn.rollback();
        return fail(res, 409, '오늘은 이미 해당 약들의 복용 인증을 마쳤어요.');
      }

      let totalEarned = 0;
      const loggedIds = [];
      for (const med of toLog) {
        await conn.query(
          'INSERT INTO medi_logs (medication_id, ar_match_rate, earned_points, dosed_at) VALUES (?, ?, ?, ?)',
          [med.medication_id, payload.rate, POINTS_PER_DOSE, now],
        );
        await conn.query(
          'INSERT INTO reward_logs (user_id, earn_detail, category, point_delta, processed_at) VALUES (?, ?, ?, ?, ?)',
          [req.userId, `복약 인증: ${med.drug_name}`.slice(0, 200), REWARD_CATEGORY, POINTS_PER_DOSE, now],
        );
        totalEarned += POINTS_PER_DOSE;
        loggedIds.push(Number(med.medication_id));
      }

      await conn.query('UPDATE users SET points = points + ? WHERE user_id = ?', [totalEarned, req.userId]);
      await conn.commit();

      return ok(
        res,
        {
          logged_ids: loggedIds,
          logged_count: loggedIds.length,
          total_earned_points: totalEarned,
          dosed_at: now,
        },
        201,
      );
    } catch (err) {
      await conn.rollback();
      return next(err);
    } finally {
      conn.release();
    }
  });

  // AR 사진 판별 (M-03-1) — 개수·대략적 모양/색깔 + Gemini Vision 판별 후 dose_token 발급
  router.post('/api/medications/:id/verify', async (req, res, next) => {
    const image = req.body?.image_base64;
    if (!image) return fail(res, 400, '사진이 필요합니다.');
    try {
      const med = await findOwnMedication(pool, req.userId, Number(req.params.id));
      if (!med) return fail(res, 404, '약을 찾을 수 없습니다.');

      const drugInfo =
        image === 'DEMO_PILL_IMAGE_BASE64'
          ? null
          : await fetchDrugInfo(med.drug_name).catch(() => null);

      const verified = await matchPillsBatch(image, [med], { [med.medication_id]: drugInfo });
      if (!verified) return fail(res, 502, 'AI 사진 판별에 실패했어요. 다시 촬영해 주세요.');

      const matched = Boolean(verified.matched) && verified.rate >= 70;
      const doseToken = matched
        ? jwt.sign(
            { sub: String(req.userId), medication_id: med.medication_id, rate: verified.rate, purpose: 'dose' },
            jwtSecret,
            { expiresIn: DOSE_TOKEN_TTL },
          )
        : null;
      return ok(res, {
        matched,
        match_rate: verified.rate,
        dose_token: doseToken,
        reason: verified.reason,
        expected_count: verified.expected_count,
        detected_count: verified.detected_count ?? null,
        detected_drug: verified.detected_drug ?? null,
      });
    } catch (err) {
      return next(err);
    }
  });

  // 복용 인증 기록 + 포인트 적립 (+20P)
  router.post('/api/medications/:id/logs', async (req, res, next) => {
    const medicationId = Number(req.params.id);
    let payload;
    try {
      payload = jwt.verify(String(req.body?.dose_token ?? ''), jwtSecret);
      if (
        payload.purpose !== 'dose' ||
        Number(payload.sub) !== req.userId ||
        payload.medication_id !== medicationId
      ) {
        throw new Error('mismatch');
      }
    } catch {
      return fail(res, 400, '사진으로 약을 먼저 확인해 주세요.');
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const med = await findOwnMedication(conn, req.userId, medicationId);
      if (!med) {
        await conn.rollback();
        return fail(res, 404, '약을 찾을 수 없습니다.');
      }

      const now = kstNow();
      const today = now.slice(0, 10);
      const [dup] = await conn.query(
        'SELECT 1 FROM medi_logs WHERE medication_id = ? AND dosed_at >= ? AND dosed_at < ? LIMIT 1',
        [medicationId, `${today} 00:00:00`, `${nextDay(today)} 00:00:00`],
      );
      if (dup.length > 0) {
        await conn.rollback();
        return fail(res, 409, '오늘은 이미 복용 인증을 했어요.');
      }

      const [result] = await conn.query(
        'INSERT INTO medi_logs (medication_id, ar_match_rate, earned_points, dosed_at) VALUES (?, ?, ?, ?)',
        [medicationId, payload.rate, POINTS_PER_DOSE, now],
      );
      await conn.query('UPDATE users SET points = points + ? WHERE user_id = ?', [POINTS_PER_DOSE, req.userId]);
      await conn.query(
        'INSERT INTO reward_logs (user_id, earn_detail, category, point_delta, processed_at) VALUES (?, ?, ?, ?, ?)',
        [req.userId, `복약 인증: ${med.drug_name}`.slice(0, 200), REWARD_CATEGORY, POINTS_PER_DOSE, now],
      );
      await conn.commit();

      return ok(
        res,
        { med_log_id: result.insertId, medication_id: medicationId, earned_points: POINTS_PER_DOSE, dosed_at: now },
        201,
      );
    } catch (err) {
      await conn.rollback();
      return next(err);
    } finally {
      conn.release();
    }
  });

  // 불편증상(부작용) 메모 (M-04) — 포인트 없음
  router.post('/api/medications/logs/:logId/memo', async (req, res, next) => {
    const memo = String(req.body?.memo ?? '').trim();
    if (!memo || memo.length > 500) return fail(res, 400, '증상을 500자 이내로 입력해 주세요.');
    try {
      const [result] = await pool.query(
        `UPDATE medi_logs l
           JOIN medications m ON m.medication_id = l.medication_id
            SET l.discomfort_memo = ?
          WHERE l.med_log_id = ? AND m.user_id = ?`,
        [memo, Number(req.params.logId), req.userId],
      );
      if (result.affectedRows === 0) return fail(res, 404, '복약 기록을 찾을 수 없습니다.');
      return ok(res, { med_log_id: Number(req.params.logId), discomfort_memo: memo });
    } catch (err) {
      return next(err);
    }
  });

  return router;
};
