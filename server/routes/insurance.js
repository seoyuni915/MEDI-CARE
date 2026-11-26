// MEDI:CARE 보험 API — docs/PRD_보험진단.md (I-01 AI 보장진단, I-02 맞춤 상품 비교)
// 메인 server/index.js에서 아래 한 줄로 연결한다:
//   app.use(require('./routes/insurance')({ pool, requireAuth }));
//
// 필요한 것
//  - DB: server/sql/insurance_tables.sql (+ 시드 insurance_seed.sql)
//  - .env: GEMINI_API_KEY, GEMINI_MODEL(선택, 기본 gemini-2.5-flash) — 실비와 같은 값
//
// 진단 = Gemini + 규칙 하이브리드 (7.3 #4). Gemini가 실패하면 같은 규칙을 코드로 구현한 폴백이 같은 형식을 돌려준다.
// 보험사·설계사로 사용자 정보를 보내는 API는 없다 (전화영업 차단, 7.3 #17).
// Gemini에는 이름·전화번호·생년월일 등 개인 식별 정보를 보내지 않는다 — 나이(숫자)만 보낸다 (7.3 #20, 7.4 #26).

const express = require('express');

const INSURERS = ['삼성화재', '현대해상', 'DB손해보험', 'KB손해보험', '메리츠화재', '한화손해보험', '흥국화재', '농협손해보험'];
const TAG_TYPES = ['DANGER', 'INFO', 'NEUTRAL'];
const PRIORITIES = ['HIGH', 'MEDIUM', 'LOW'];

// 60대 시니어 기준 (7.4 #21)
const SENIOR = {
  FAIR_MIN: 100000, // 적정 월 보험료 하한
  FAIR_MAX: 150000, // 적정 월 보험료 상한
  OVER_LIMIT: 180000, // 이 이상이면 "과다 지출 주의"
};
// 핵심 보장 — 이름에 아래 단어가 들어간 특약이 있으면 보유한 것으로 본다
const CORE_COVERAGES = [
  { key: '심뇌혈관', title: '뇌혈관·허혈성심장 진단비', words: ['뇌혈관', '뇌졸중', '허혈성심장', '심장', '심근경색'], priority: 'HIGH' },
  { key: '질병수술비', title: '질병 수술비', words: ['질병수술'], priority: 'HIGH' },
  { key: '실손의료비', title: '실손의료비', words: ['실손'], priority: 'MEDIUM' },
  { key: '간병', title: '노인성 질환·간병/입원 일당', words: ['간병', '노인성', '치매', '입원일당'], priority: 'MEDIUM' },
  { key: '암진단비', title: '암 진단비', words: ['암'], priority: 'MEDIUM' },
];
const DUPLICATE_SAVING = { 실손: 15000, 입원일당: 18000, default: 10000 }; // 폴백: 중복 1건당 절감 예시 (7.3 #9)

const GEMINI_URL = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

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

const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });
const fail = (res, status, message) => res.status(status).json({ success: false, message });

// JSON/TEXT 칼럼 → 배열 (7.3 #7: 비어 있으면 [])
function parseArr(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  try {
    const p = JSON.parse(v);
    return Array.isArray(p) ? p : [];
  } catch {
    return [];
  }
}
function parseObj(v) {
  if (!v) return {};
  if (typeof v === 'object') return v;
  try {
    const p = JSON.parse(v);
    return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
  } catch {
    return {};
  }
}
const toStr = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const toInt = (v) => {
  const n = Number(String(v ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? Math.round(n) : null;
};
const cleanCoverages = (v) =>
  Array.from(new Set(parseArr(v).map((c) => toStr(String(c), 40)).filter(Boolean))).slice(0, 30);

function toBuffer(b64) {
  if (typeof b64 !== 'string' || !b64) return null;
  const buf = Buffer.from(b64.replace(/^data:image\/\w+;base64,/, ''), 'base64');
  return buf.length > 0 ? buf : null;
}

// Gemini 호출 → JSON. parts: [{text}|{inline_data}]
async function callGemini(parts) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY missing');
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000); // 지연 대비 (7.3 #4)
  try {
    const res = await fetch(`${GEMINI_URL(model)}?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
      }),
    });
    if (!res.ok) throw new Error(`gemini ${res.status}`);
    const json = await res.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('gemini empty');
    return JSON.parse(text.replace(/^```json\s*|```\s*$/g, ''));
  } finally {
    clearTimeout(timer);
  }
}

const imagePart = (buf) => ({ inline_data: { mime_type: 'image/jpeg', data: buf.toString('base64') } });

// ───────────────────── 진단 입력 모으기 ─────────────────────

const has = (coverages, words) => coverages.some((c) => words.some((w) => c.includes(w)));

async function loadContext(pool, userId) {
  const [[user]] = await pool.query(
    'SELECT TIMESTAMPDIFF(YEAR, birth_date, CURDATE()) AS age FROM users WHERE user_id = ?',
    [userId],
  );
  const [insRows] = await pool.query(
    `SELECT insurer_name, product_name, coverages, monthly_premium
       FROM user_insurances WHERE user_id = ? AND is_active = TRUE ORDER BY insurance_id`,
    [userId],
  );
  const insurances = insRows.map((r) => ({
    insurer_name: r.insurer_name,
    product_name: r.product_name,
    coverages: cleanCoverages(r.coverages),
    monthly_premium: Number(r.monthly_premium) || 0,
  }));
  const currentPremium = insurances.reduce((s, i) => s + i.monthly_premium, 0); // 7.3 #3

  const [chk] = await pool.query(
    `SELECT DATE_FORMAT(checkup_date, '%Y-%m-%d') AS checkup_date, blood_pressure, fasting_blood_sugar,
            total_cholesterol, ast_alt, bmi, overall_opinion, risk_factors
       FROM health_checkups WHERE user_id = ? ORDER BY checkup_date DESC, checkup_id DESC LIMIT 1`,
    [userId],
  );
  const checkup = chk[0] ? { ...chk[0], risk_factors: parseArr(chk[0].risk_factors) } : null;

  // 최근 1년 복약 요약 — 약 이름 + 복용 횟수만 (7.3 #6, 7.4 #25)
  const [meds] = await pool.query(
    `SELECT m.drug_name AS name, COUNT(*) AS count
       FROM medi_logs l JOIN medications m ON m.medication_id = l.medication_id
      WHERE m.user_id = ? AND l.dosed_at >= DATE_SUB(NOW(), INTERVAL 1 YEAR)
      GROUP BY m.drug_name ORDER BY count DESC LIMIT 20`,
    [userId],
  );
  const medications = meds.map((m) => ({ name: m.name, count: Number(m.count) }));

  const adherenceRate = await calcAdherence(pool, userId);

  // 최근 실비 청구 5건 (있으면)
  const [claims] = await pool.query(
    `SELECT facility_name, claim_amount, claim_status FROM insurance_claims
      WHERE user_id = ? ORDER BY claimed_at DESC LIMIT 5`,
    [userId],
  );

  return { age: user?.age ?? null, insurances, currentPremium, checkup, medications, adherenceRate, claims };
}

// 복약 성실도 (7.3 #16, 7.4 #31): 최근 30일 (기간 안의 하루 복용 예정 횟수) 대비 실제 복용 기록 비율.
// 복약 기록이 없으면 inbody_reports.monthly_adherence, 둘 다 없으면 null("기록 없음").
async function calcAdherence(pool, userId) {
  const today = kstNow().slice(0, 10);
  const from = addDays(today, -29);
  let meds = [];
  try {
    [meds] = await pool.query(
      `SELECT medication_id, DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date, DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date
         FROM medications WHERE user_id = ?`,
      [userId],
    );
  } catch {
    // 복약 기간 칼럼(medications_add_period.sql)이 아직 없으면 기간 제한 없이 계산
    [meds] = await pool.query('SELECT medication_id, NULL AS start_date, NULL AS end_date FROM medications WHERE user_id = ?', [userId]);
  }
  let scheduled = 0;
  for (let i = 0; i < 30; i += 1) {
    const day = addDays(from, i);
    scheduled += meds.filter((m) => (!m.start_date || day >= m.start_date) && (!m.end_date || day <= m.end_date)).length;
  }
  if (scheduled > 0) {
    const [[{ taken }]] = await pool.query(
      `SELECT COUNT(*) AS taken FROM medi_logs l JOIN medications m ON m.medication_id = l.medication_id
        WHERE m.user_id = ? AND l.dosed_at >= ? AND l.dosed_at < ?`,
      [userId, `${from} 00:00:00`, `${addDays(today, 1)} 00:00:00`],
    );
    return Math.min(100, Math.round((Number(taken) / scheduled) * 100));
  }
  const [rep] = await pool.query(
    `SELECT monthly_adherence FROM inbody_reports
      WHERE user_id = ? AND monthly_adherence IS NOT NULL ORDER BY created_at DESC, report_id DESC LIMIT 1`,
    [userId],
  );
  return rep[0] ? Math.round(Number(rep[0].monthly_adherence)) : null;
}

async function loadProducts(pool) {
  const [rows] = await pool.query(
    `SELECT product_id, insurer_name, product_name, category, base_monthly_premium, coverages, target_tags,
            summary, discount_benefits, curation_tag, external_url
       FROM insurance_products ORDER BY product_id`,
  );
  return rows.map((p) => ({
    ...p,
    base_monthly_premium: Number(p.base_monthly_premium),
    coverages: parseArr(p.coverages),
    target_tags: parseArr(p.target_tags),
    discount_benefits: parseArr(p.discount_benefits),
  }));
}

// ───────────────────── 규칙 기반 진단 (폴백, 7.3 #4·#9) ─────────────────────

function ruleDiagnose(ctx, products) {
  const all = ctx.insurances.flatMap((i) => i.coverages.map((c) => ({ c, insurer: i.insurer_name })));
  const allCov = all.map((x) => x.c);

  // 중복 특약
  const over = [];
  const groups = [
    { key: '실손', words: ['실손'], title: '실손의료비 중복 가입' },
    { key: '입원일당', words: ['입원일당'], title: '질병 입원일당 특약 중복 가입' },
  ];
  for (const g of groups) {
    const holders = ctx.insurances.filter((i) => has(i.coverages, g.words));
    if (holders.length >= 2) {
      const saving = DUPLICATE_SAVING[g.key] * (holders.length - 1);
      over.push({
        title: g.title,
        description: `${holders.map((h) => h.insurer_name).join('·')} 중복 가입 중 → 정리 시 월 ${saving.toLocaleString('ko-KR')}원 절약`,
        saving_amount: saving,
      });
    }
  }
  // 60대 권장 상한 초과분의 70% (천 원 단위)
  if (ctx.currentPremium >= SENIOR.OVER_LIMIT) {
    const dupSaving = over.reduce((s, o) => s + o.saving_amount, 0);
    const excess = Math.max(0, ctx.currentPremium - dupSaving - SENIOR.FAIR_MAX);
    const saving = Math.round((excess * 0.7) / 1000) * 1000;
    if (saving > 0) {
      over.push({
        title: '월 보험료 과다 지출 주의',
        description: `60대 적정 월 보험료(10만~15만 원)를 넘고 있어요. 갱신형·불필요 특약을 정리하면 월 ${saving.toLocaleString('ko-KR')}원을 줄일 수 있어요.`,
        saving_amount: saving,
      });
    }
  }

  // 보장 공백 / 적정 유지
  const risky = (ctx.checkup?.risk_factors ?? []).length > 0 || ctx.medications.length > 0;
  const gap = [];
  const adequate = [];
  for (const core of CORE_COVERAGES) {
    if (has(allCov, core.words)) {
      adequate.push({ title: core.title, description: '현재 가입한 보험에서 보장하고 있어 그대로 유지하는 것을 권장해요.' });
    } else {
      gap.push({
        title: `${core.title} 미가입`,
        description:
          core.key === '심뇌혈관' && risky
            ? '최근 검진·복약 기록을 보면 고혈압·당뇨 합병증 대비 최우선 보완이 필요한 항목이에요.'
            : '60대에게 발생률이 높은 보장이라 보완을 검토해 보세요.',
        priority: core.key === '심뇌혈관' && risky ? 'HIGH' : core.priority,
        keyword: core.key,
      });
    }
  }
  gap.sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority));

  // 추천 상품 매칭: 공백 보장 일치 + 위험 요인 태그 일치
  const gapWords = gap.flatMap((g) => CORE_COVERAGES.find((c) => c.key === g.keyword)?.words ?? []);
  const riskTag = risky ? ['혈당/혈압주의', '유병력자', '당뇨합병증'] : [];
  const recs = products
    .map((p) => {
      const gapHits = p.coverages.filter((c) => gapWords.some((w) => c.includes(w))).length;
      const riskHits = p.target_tags.filter((t) => riskTag.includes(t)).length;
      const saveHit = over.length > 0 && p.target_tags.includes('보험료절감');
      const score = Math.min(99, gapHits * 25 + riskHits * 10 + (saveHit ? 15 : 0));
      const tagType = gapHits > 0 && riskHits > 0 ? 'DANGER' : saveHit ? 'INFO' : gapHits > 0 ? 'DANGER' : 'NEUTRAL';
      return {
        product_id: p.product_id,
        match_score: score,
        tag_type: tagType,
        curation_tag: p.curation_tag,
        ai_reason: gapHits > 0 ? `부족한 ${gap[0]?.title.replace(' 미가입', '') ?? '보장'}을(를) 채워 주는 상품이에요.` : p.summary,
      };
    })
    .filter((r) => r.match_score > 0);

  const summary =
    over.length > 0
      ? `중복 특약 ${over.filter((o) => o.title.includes('중복')).length || over.length}개만 정리해도`
      : gap.length > 0
        ? '부족한 보장을 채우면 더 든든해져요'
        : '지금 보장이 잘 구성되어 있어요';

  return {
    summary,
    analysis_basis: `보유 보험 ${ctx.insurances.length}건, 60대 권장 기준${ctx.checkup ? ', 최근 건강검진' : ''}${
      ctx.medications.length ? ', 최근 1년 복약 기록' : ''
    } 기준 (규칙 기반 진단)`,
    primary_gap_keyword: gap[0]?.keyword ?? null,
    over_coverage_items: over,
    coverage_gap_items: gap.map(({ keyword: _k, ...g }) => g),
    adequate_coverage_items: adequate,
    recommendations: recs,
    score: Math.max(0, 100 - gap.length * 12 - over.length * 8),
  };
}

// ───────────────────── Gemini 진단 ─────────────────────

function buildPrompt(ctx, products) {
  const input = {
    age: ctx.age, // 개인 식별 정보 없이 나이만
    current_monthly_premium: ctx.currentPremium,
    insurances: ctx.insurances,
    latest_health_checkup: ctx.checkup,
    medications_last_1y: ctx.medications,
    medication_adherence_rate_30d: ctx.adherenceRate,
    recent_claims: ctx.claims,
  };
  const catalog = products.map((p) => ({
    product_id: p.product_id,
    insurer_name: p.insurer_name,
    product_name: p.product_name,
    category: p.category,
    base_monthly_premium: p.base_monthly_premium,
    coverages: p.coverages,
    target_tags: p.target_tags,
  }));
  return `당신은 50~60대 만성질환 시니어를 위한 보험 보장 분석가입니다. 아래 규칙으로 사용자의 보험을 진단하세요.

[규칙]
1. 과다 지출: 60대 적정 월 보험료는 10만~15만 원. 중복·불필요 갱신형 특약으로 월 18만 원 이상이면 "과다 지출 주의"로 over_coverage_items에 넣는다.
2. 보장 공백(최우선 점검): 뇌혈관·허혈성심장 진단비(2대 질환), 질병 수술비, 노인성 질환·간병/입원 일당, 실손의료비, 암 진단비. 빠졌으면 coverage_gap_items에 넣는다.
   건강검진의 혈당·혈압·콜레스테롤 주의 소견이나 만성질환 약 복용 기록이 있으면 관련 보장(심뇌혈관 등)을 priority "HIGH"로 하고 설명에 근거를 쓴다.
3. 중복 보장: 여러 보험에 실손의료비나 같은 특약(예: 질병 입원일당)이 중복되면 over_coverage_items에 넣고 항목별 월 절감액(saving_amount, 원)을 정한다.
4. 잘 가입되어 있는 보장은 반드시 adequate_coverage_items에 넣어 긍정적으로 설명한다.
5. 추천 상품은 반드시 아래 [상품 목록]의 product_id 중에서만 골라 최대 3개. 상품을 지어내지 않는다.
   tag_type: 검진 위험·핵심 공백을 메우면 "DANGER", 보험료 절감·업그레이드면 "INFO", 보조 추천이면 "NEUTRAL".
   curation_tag: "진단 연계:" 같은 접두어 없이 20자 이내 키워드 (예: "검진 혈당 경계 맞춤 보완").
6. primary_gap_keyword: 보장 공백 1순위를 2~6자 명사로 (예: "심뇌혈관", "질병수술비"). 공백이 없으면 null.
7. summary: 요약 카드 첫 줄 (예: "중복 특약 2개만 정리해도"), 20자 이내.
8. analysis_basis: 진단 근거 한 줄 (예: "최근 1년 메트포르민·아모잘탄 복약 및 대사 수치 기준").

[출력 JSON — 이 형식 그대로, 다른 글 없이]
{
  "score": 0~100 정수,
  "summary": 문자열,
  "analysis_basis": 문자열,
  "primary_gap_keyword": 문자열 또는 null,
  "over_coverage_items": [{"title": 문자열, "description": 문자열, "saving_amount": 정수}],
  "coverage_gap_items": [{"title": 문자열, "description": 문자열, "priority": "HIGH"|"MEDIUM"|"LOW"}],
  "adequate_coverage_items": [{"title": 문자열, "description": 문자열}],
  "recommendations": [{"product_id": 정수, "match_score": 0~100 정수, "tag_type": "DANGER"|"INFO"|"NEUTRAL", "curation_tag": 문자열, "ai_reason": 문자열}]
}

[사용자 정보]
${JSON.stringify(input)}

[상품 목록]
${JSON.stringify(catalog)}`;
}

// Gemini 응답을 정리 (형식이 틀린 값은 버린다)
function normalizeAi(raw, products) {
  const ids = new Set(products.map((p) => p.product_id));
  const items = (arr, extra) =>
    parseArr(arr)
      .map((x) => ({ title: toStr(x?.title, 80), description: toStr(x?.description, 300), ...extra(x) }))
      .filter((x) => x.title);
  return {
    score: Math.max(0, Math.min(100, toInt(raw.score) ?? 0)),
    summary: toStr(raw.summary, 40),
    analysis_basis: toStr(raw.analysis_basis, 200),
    primary_gap_keyword: toStr(raw.primary_gap_keyword, 12) || null,
    over_coverage_items: items(raw.over_coverage_items, (x) => ({ saving_amount: Math.max(0, toInt(x?.saving_amount) ?? 0) })),
    coverage_gap_items: items(raw.coverage_gap_items, (x) => ({
      priority: PRIORITIES.includes(x?.priority) ? x.priority : 'MEDIUM',
    })),
    adequate_coverage_items: items(raw.adequate_coverage_items, () => ({})),
    recommendations: parseArr(raw.recommendations)
      .map((r) => ({
        product_id: toInt(r?.product_id),
        match_score: Math.max(0, Math.min(100, toInt(r?.match_score) ?? 0)),
        tag_type: TAG_TYPES.includes(r?.tag_type) ? r.tag_type : 'INFO', // 값이 이상하면 INFO (7.3 #15)
        curation_tag: toStr(r?.curation_tag, 100).replace(/^진단\s*연계\s*:\s*/, ''),
        ai_reason: toStr(r?.ai_reason, 300),
      }))
      .filter((r) => ids.has(r.product_id)),
  };
}

// 할인 특약 조건 (7.3 #16): 복약 성실도 80% 이상 또는 검진 위험 항목 1개 이하
function discountOf(ctx) {
  if (ctx.adherenceRate !== null && ctx.adherenceRate >= 80) {
    return { eligible: true, reason: `복약 성실도 ${ctx.adherenceRate}% 충족` };
  }
  if (ctx.checkup && (ctx.checkup.risk_factors ?? []).length <= 1) {
    return { eligible: true, reason: '건강검진 위험 항목 1개 이하' };
  }
  return { eligible: false, reason: null };
}

// 절감액 일관성 (7.3 #9): 총 절감액 = 과잉 항목 절감액 합계, 권장 보험료 = 현재 - 절감액
function finalize(result, ctx, products, source) {
  const saving = Math.min(
    ctx.currentPremium,
    result.over_coverage_items.reduce((s, o) => s + (o.saving_amount || 0), 0),
  );
  const discount = discountOf(ctx);
  const byId = new Map(products.map((p) => [p.product_id, p]));
  const recs = result.recommendations
    .filter((r, i, arr) => arr.findIndex((x) => x.product_id === r.product_id) === i)
    .sort(
      (a, b) =>
        b.match_score - a.match_score ||
        byId.get(a.product_id).base_monthly_premium - byId.get(b.product_id).base_monthly_premium,
    )
    .slice(0, 3)
    .map((r) => ({
      ...r,
      curation_tag: r.curation_tag || byId.get(r.product_id).curation_tag || '',
      is_discount_eligible: discount.eligible,
      discount_reason: discount.reason,
    }));
  return {
    ...result,
    recommendations: recs,
    saving_amount: saving,
    recommended_premium: Math.max(0, ctx.currentPremium - saving),
    source,
  };
}

// ───────────────────── 응답 만들기 ─────────────────────

function diagnosisRow(row, products) {
  const basis = parseObj(row.analysis_basis);
  const byId = new Map(products.map((p) => [p.product_id, p]));
  const recs = parseArr(row.recommended_products_json)
    .filter((r) => byId.has(r.product_id))
    .map((r, i) => ({ ...byId.get(r.product_id), ...r, is_top: i === 0 }));
  return {
    diagnosis_id: row.diagnosis_id,
    diagnosed_at: row.diagnosed_at,
    current_premium: Number(row.current_premium) || 0,
    saving_amount: Number(row.saving_amount) || 0,
    recommended_premium: basis.recommended_premium ?? Math.max(0, (row.current_premium || 0) - (row.saving_amount || 0)),
    score: basis.score ?? null,
    summary: basis.summary ?? '',
    analysis_basis: basis.basis ?? '',
    primary_gap_keyword: basis.primary_gap_keyword ?? null,
    adherence_rate: basis.adherence_rate ?? null,
    insurance_count: basis.insurance_count ?? null,
    source: basis.source ?? null,
    over_coverage_items: parseArr(row.over_coverage_items),
    coverage_gap_items: parseArr(row.coverage_gap_items),
    adequate_coverage_items: parseArr(row.adequate_coverage_items),
    products: recs,
  };
}

// ───────────────────── 라우터 ─────────────────────

module.exports = function insuranceRoutes({ pool, requireAuth }) {
  const router = express.Router();

  // ── 내 보험 (7.3 #2·#3) ──

  router.get('/api/insurances', requireAuth, async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        `SELECT insurance_id, insurer_name, product_name, coverages, monthly_premium, is_active,
                DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at
           FROM user_insurances WHERE user_id = ? ORDER BY is_active DESC, insurance_id`,
        [req.userId],
      );
      const items = rows.map((r) => ({
        ...r,
        coverages: cleanCoverages(r.coverages),
        monthly_premium: Number(r.monthly_premium),
        is_active: Boolean(r.is_active),
      }));
      const active = items.filter((i) => i.is_active);
      return ok(res, {
        items,
        active_count: active.length,
        current_premium: active.reduce((s, i) => s + i.monthly_premium, 0),
      });
    } catch (err) {
      return next(err);
    }
  });

  function readInsurance(body) {
    const insurer = toStr(body?.insurer_name, 50);
    const product = toStr(body?.product_name, 100);
    const premium = toInt(body?.monthly_premium);
    if (!INSURERS.includes(insurer)) return { error: '보험사를 선택해 주세요.' };
    if (!product) return { error: '보험 상품명을 입력해 주세요.' };
    if (premium === null || premium < 0 || premium > 10000000) return { error: '월 보험료를 원 단위 숫자로 입력해 주세요.' };
    return {
      insurer,
      product,
      premium,
      coverages: cleanCoverages(body?.coverages),
      active: body?.is_active === undefined ? true : Boolean(body.is_active),
    };
  }

  router.post('/api/insurances', requireAuth, async (req, res, next) => {
    const v = readInsurance(req.body);
    if (v.error) return fail(res, 400, v.error);
    try {
      const [r] = await pool.query(
        `INSERT INTO user_insurances (user_id, insurer_name, product_name, coverages, monthly_premium, is_active)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [req.userId, v.insurer, v.product, JSON.stringify(v.coverages), v.premium, v.active],
      );
      return ok(res, { insurance_id: r.insertId }, 201);
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/api/insurances/:id', requireAuth, async (req, res, next) => {
    const v = readInsurance(req.body);
    if (v.error) return fail(res, 400, v.error);
    try {
      const [r] = await pool.query(
        `UPDATE user_insurances
            SET insurer_name = ?, product_name = ?, coverages = ?, monthly_premium = ?, is_active = ?
          WHERE insurance_id = ? AND user_id = ?`,
        [v.insurer, v.product, JSON.stringify(v.coverages), v.premium, v.active, Number(req.params.id), req.userId],
      );
      if (r.affectedRows === 0) return fail(res, 404, '보험을 찾을 수 없습니다.');
      return ok(res, { insurance_id: Number(req.params.id) });
    } catch (err) {
      return next(err);
    }
  });

  router.delete('/api/insurances/:id', requireAuth, async (req, res, next) => {
    try {
      const [r] = await pool.query('DELETE FROM user_insurances WHERE insurance_id = ? AND user_id = ?', [
        Number(req.params.id),
        req.userId,
      ]);
      if (r.affectedRows === 0) return fail(res, 404, '보험을 찾을 수 없습니다.');
      return ok(res, { insurance_id: Number(req.params.id) });
    } catch (err) {
      return next(err);
    }
  });

  // 증권 사진 → 폼 기본값 (원본 이미지는 저장하지 않음). 실패하면 { recognized: false }
  router.post('/api/insurances/scan', requireAuth, async (req, res) => {
    const buf = toBuffer(req.body?.image_base64);
    if (!buf) return fail(res, 400, '사진이 필요합니다.');
    try {
      const raw = await callGemini([
        {
          text: `이 이미지는 한국 보험증권입니다. 아래 JSON 하나만 출력하세요.
{"insurer_name": 보험사 (${INSURERS.join(', ')} 중 하나, 아니면 null), "product_name": 상품명 또는 null, "monthly_premium": 월 보험료 원 단위 정수 또는 null, "coverages": 특약 이름 배열 (예: ["실손의료비","질병입원일당"])}
이름·주민등록번호·주소 등 개인정보는 출력하지 마세요.`,
        },
        imagePart(buf),
      ]);
      const insurer = INSURERS.includes(raw.insurer_name) ? raw.insurer_name : null;
      const result = {
        insurer_name: insurer,
        product_name: toStr(raw.product_name, 100) || null,
        monthly_premium: toInt(raw.monthly_premium),
        coverages: cleanCoverages(raw.coverages),
      };
      const recognized = !!(result.insurer_name || result.product_name || result.monthly_premium);
      return ok(res, { recognized, ...result });
    } catch (err) {
      console.error('[insurances/scan] AI 인식 실패', err.message);
      return ok(res, { recognized: false });
    }
  });

  // ── 건강검진 (7.3 #5) ──

  const CHECKUP_COLUMNS = `checkup_id, DATE_FORMAT(checkup_date, '%Y-%m-%d') AS checkup_date, blood_pressure,
    fasting_blood_sugar, total_cholesterol, ast_alt, bmi, overall_opinion, risk_factors,
    DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at`;

  router.get('/api/health-checkups/latest', requireAuth, async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        `SELECT ${CHECKUP_COLUMNS} FROM health_checkups WHERE user_id = ?
          ORDER BY checkup_date DESC, checkup_id DESC LIMIT 1`,
        [req.userId],
      );
      return ok(res, rows[0] ? { ...rows[0], risk_factors: parseArr(rows[0].risk_factors) } : null);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/api/health-checkups', requireAuth, async (req, res, next) => {
    const b = req.body || {};
    const date = toStr(b.checkup_date, 10);
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail(res, 400, '검진일을 YYYY-MM-DD로 입력해 주세요.');
    const bmi = b.bmi === '' || b.bmi === null || b.bmi === undefined ? null : Number(b.bmi);
    if (bmi !== null && !(bmi > 0 && bmi < 80)) return fail(res, 400, 'BMI를 숫자로 입력해 주세요.');
    try {
      const [r] = await pool.query(
        `INSERT INTO health_checkups
           (user_id, checkup_date, blood_pressure, fasting_blood_sugar, total_cholesterol, ast_alt, bmi, overall_opinion, risk_factors)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          req.userId,
          date || null,
          toStr(b.blood_pressure, 20) || null,
          toInt(b.fasting_blood_sugar),
          toInt(b.total_cholesterol),
          toStr(b.ast_alt, 20) || null,
          bmi,
          toStr(b.overall_opinion, 50) || null,
          JSON.stringify(cleanCoverages(b.risk_factors)),
        ],
      );
      return ok(res, { checkup_id: r.insertId }, 201);
    } catch (err) {
      return next(err);
    }
  });

  // 검진표 사진 → 수치 (원본 저장하지 않음). 실패하면 { recognized: false }
  router.post('/api/health-checkups/scan', requireAuth, async (req, res) => {
    const buf = toBuffer(req.body?.image_base64);
    if (!buf) return fail(res, 400, '사진이 필요합니다.');
    try {
      const raw = await callGemini([
        {
          text: `이 이미지는 한국 건강검진 결과표입니다. 아래 JSON 하나만 출력하세요. 모르는 값은 null.
{"checkup_date": "YYYY-MM-DD", "blood_pressure": "수축기/이완기", "fasting_blood_sugar": 정수, "total_cholesterol": 정수, "ast_alt": "AST/ALT", "bmi": 숫자, "overall_opinion": "정상A"|"정상B(경계)"|"질환의심" 등, "risk_factors": ["공복혈당 경계" 같은 주의 항목 배열]}
이름·주민등록번호·주소 등 개인정보는 출력하지 마세요.`,
        },
        imagePart(buf),
      ]);
      const result = {
        checkup_date: /^\d{4}-\d{2}-\d{2}$/.test(raw.checkup_date ?? '') ? raw.checkup_date : null,
        blood_pressure: toStr(raw.blood_pressure, 20) || null,
        fasting_blood_sugar: toInt(raw.fasting_blood_sugar),
        total_cholesterol: toInt(raw.total_cholesterol),
        ast_alt: toStr(raw.ast_alt, 20) || null,
        bmi: Number.isFinite(Number(raw.bmi)) && raw.bmi !== null ? Number(raw.bmi) : null,
        overall_opinion: toStr(raw.overall_opinion, 50) || null,
        risk_factors: cleanCoverages(raw.risk_factors),
      };
      const recognized = Object.values(result).some((v) => (Array.isArray(v) ? v.length > 0 : v !== null));
      return ok(res, { recognized, ...result });
    } catch (err) {
      console.error('[health-checkups/scan] AI 인식 실패', err.message);
      return ok(res, { recognized: false });
    }
  });

  // ── 진단 (7.3 #10·#11) ──

  // 최신 진단 1건 + 첫 화면 분기용 정보
  router.get('/api/insurances/diagnosis', requireAuth, async (req, res, next) => {
    try {
      const [[ins]] = await pool.query(
        `SELECT COUNT(*) AS cnt, COALESCE(SUM(monthly_premium), 0) AS premium
           FROM user_insurances WHERE user_id = ? AND is_active = TRUE`,
        [req.userId],
      );
      const [[chk]] = await pool.query('SELECT COUNT(*) AS cnt FROM health_checkups WHERE user_id = ?', [req.userId]);
      const [rows] = await pool.query(
        `SELECT diagnosis_id, current_premium, saving_amount, over_coverage_items, coverage_gap_items,
                adequate_coverage_items, analysis_basis, recommended_products_json,
                DATE_FORMAT(diagnosed_at, '%Y-%m-%d %H:%i:%s') AS diagnosed_at
           FROM ai_diagnoses WHERE user_id = ? ORDER BY diagnosed_at DESC, diagnosis_id DESC LIMIT 1`,
        [req.userId],
      );
      const products = rows[0] ? await loadProducts(pool) : [];
      return ok(res, {
        insurance_count: Number(ins.cnt),
        current_premium: Number(ins.premium),
        has_checkup: Number(chk.cnt) > 0,
        diagnosis: rows[0] ? diagnosisRow(rows[0], products) : null,
      });
    } catch (err) {
      return next(err);
    }
  });

  // 진단 실행 — 새 row로 저장 (7.3 #10). 첫 진단에는 동의가 필요 (7.3 #20, 7.4 #27)
  router.post('/api/insurances/diagnose', requireAuth, async (req, res, next) => {
    try {
      const [[prev]] = await pool.query('SELECT COUNT(*) AS cnt FROM ai_diagnoses WHERE user_id = ?', [req.userId]);
      if (Number(prev.cnt) === 0 && req.body?.consent !== true) {
        return fail(res, 400, '민감정보 처리 및 AI 전송에 동의해 주세요.');
      }

      const ctx = await loadContext(pool, req.userId);
      if (ctx.insurances.length === 0) return fail(res, 400, '먼저 내 보험을 등록해 주세요.');

      // 시뮬레이션: 화면에서 바꿔 본 월 보험료 (7.3 #3)
      const override = toInt(req.body?.current_premium_override);
      if (override !== null && override >= 0) ctx.currentPremium = override;

      const products = await loadProducts(pool);
      let result;
      try {
        const raw = await callGemini([{ text: buildPrompt(ctx, products) }]);
        result = finalize(normalizeAi(raw, products), ctx, products, 'AI');
        if (result.recommendations.length === 0) throw new Error('no recommendations');
      } catch (err) {
        console.error('[insurances/diagnose] AI 실패 → 규칙 기반 폴백', err.message);
        result = finalize(ruleDiagnose(ctx, products), ctx, products, 'RULE');
      }

      const basis = {
        basis: result.analysis_basis,
        summary: result.summary,
        score: result.score,
        primary_gap_keyword: result.primary_gap_keyword,
        recommended_premium: result.recommended_premium,
        adherence_rate: ctx.adherenceRate,
        insurance_count: ctx.insurances.length,
        source: result.source,
      };
      const now = kstNow();
      const byId = new Map(products.map((p) => [p.product_id, p]));

      const conn = await pool.getConnection();
      let diagnosisId;
      try {
        await conn.beginTransaction();
        const [r] = await conn.query(
          `INSERT INTO ai_diagnoses
             (user_id, current_premium, saving_amount, over_coverage_items, coverage_gap_items, adequate_coverage_items,
              analysis_basis, recommended_products_json, health_data_consented, diagnosed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?)`,
          [
            req.userId,
            ctx.currentPremium,
            result.saving_amount,
            JSON.stringify(result.over_coverage_items),
            JSON.stringify(result.coverage_gap_items),
            JSON.stringify(result.adequate_coverage_items),
            JSON.stringify(basis),
            JSON.stringify(result.recommendations),
            now,
          ],
        );
        diagnosisId = r.insertId;
        // ERD의 recommended_plans에도 추천 결과를 남긴다 (전화영업 차단 기본 TRUE)
        for (const rec of result.recommendations) {
          const p = byId.get(rec.product_id);
          await conn.query(
            `INSERT INTO recommended_plans (diagnosis_id, insurer_name, plan_name, curation_tag, monthly_premium, tm_blocked)
             VALUES (?, ?, ?, ?, ?, TRUE)`,
            [diagnosisId, p.insurer_name, p.product_name.slice(0, 100), rec.curation_tag.slice(0, 200), p.base_monthly_premium],
          );
        }
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }

      const [rows] = await pool.query(
        `SELECT diagnosis_id, current_premium, saving_amount, over_coverage_items, coverage_gap_items,
                adequate_coverage_items, analysis_basis, recommended_products_json,
                DATE_FORMAT(diagnosed_at, '%Y-%m-%d %H:%i:%s') AS diagnosed_at
           FROM ai_diagnoses WHERE diagnosis_id = ?`,
        [diagnosisId],
      );
      return ok(res, diagnosisRow(rows[0], products), 201);
    } catch (err) {
      return next(err);
    }
  });

  return router;
};
