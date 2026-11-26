// MEDI:CARE 실비청구 API — docs/PRD_실비청구.md (C-01, C-02)
// 메인 server/index.js에서 아래 한 줄로 연결한다:
//   app.use(require('./routes/claims')({ pool, requireAuth }));
//
// 필요한 것
//  - DB: server/sql/insurance_claims_add_columns.sql (insurer_name, claim_detail, document_urls)
//  - 패키지: sharp (이미지 마스킹)
//  - .env: GEMINI_API_KEY, GEMINI_MODEL(선택, 기본 gemini-2.5-flash), ADMIN_SECRET_KEY

const express = require('express');
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const sharp = require('sharp');

const STATUSES = ['REQ', 'REV', 'SUP', 'COM']; // 접수 · 심사중 · 서류보완 · 지급완료
const DOC_TYPES = ['RECEIPT', 'PRESCRIPTION', 'DETAIL']; // 영수증 · 처방전 · 세부내역서
const INSURERS = ['삼성화재', '현대해상', 'DB손해보험', 'KB손해보험', '메리츠화재', '한화손해보험', '흥국화재', '농협손해보험'];
const POINTS_PER_CLAIM = 10;
const DAILY_POINT_LIMIT = 3; // 하루 3건까지만 포인트 (PRD #15)
const REWARD_CATEGORY = 'INSURANCE_CLAIM'; // 실비 보험 청구 (PRD #32)
const RECENT_LIMIT = 20;
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'claims');
const URL_PREFIX = '/uploads/claims/';

const GEMINI_URL = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

// ───────────────────── 유틸 ─────────────────────

const pad = (n) => String(n).padStart(2, '0');
function kst(date = new Date()) {
  const d = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    month: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`,
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`,
  };
}
function nextDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + 1));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
function nextMonth(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
}

const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });
const fail = (res, status, message) => res.status(status).json({ success: false, message });

const parseDocs = (v) => {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  try {
    const parsed = JSON.parse(v);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

// base64(데이터 URI 접두어 허용) → Buffer. 원본은 메모리에서만 다룬다 (PRD #30)
function toBuffer(b64) {
  if (typeof b64 !== 'string' || !b64) return null;
  const clean = b64.replace(/^data:image\/\w+;base64,/, '');
  const buf = Buffer.from(clean, 'base64');
  return buf.length > 0 ? buf : null;
}

// ───────────────────── Gemini: OCR + 주민등록번호 위치 ─────────────────────

const PROMPT = `이 이미지는 한국 병원·약국의 진료비 영수증, 처방전 또는 진료비 세부내역서입니다.
아래 JSON 하나만 출력하세요. 다른 글은 쓰지 마세요.
{
  "facility_name": 병원 또는 약국 이름 (문자열, 모르면 null),
  "claim_amount": 환자가 실제로 낸 금액 (원 단위 정수, 모르면 null),
  "claim_detail": 진료 내역 요약 (예: "외래 진료비", "처방 조제 약제비", 30자 이내 문자열, 모르면 null),
  "rrn_boxes": 주민등록번호 뒷자리가 보이는 영역 목록. 각 항목은 [ymin, xmin, ymax, xmax] 이며 0~1000으로 정규화. 없으면 []
}`;

async function analyzeDocument(jpegBuffer) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY missing');
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

  const res = await fetch(`${GEMINI_URL(model)}?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [{ text: PROMPT }, { inline_data: { mime_type: 'image/jpeg', data: jpegBuffer.toString('base64') } }],
        },
      ],
      generationConfig: { responseMimeType: 'application/json', temperature: 0 },
    }),
  });
  if (!res.ok) throw new Error(`gemini ${res.status}`);
  const json = await res.json();
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('gemini empty');
  const parsed = JSON.parse(text.replace(/^```json\s*|```\s*$/g, ''));

  const amount = Number(String(parsed.claim_amount ?? '').replace(/[^\d]/g, ''));
  const boxes = Array.isArray(parsed.rrn_boxes)
    ? parsed.rrn_boxes.filter((b) => Array.isArray(b) && b.length === 4 && b.every((n) => Number.isFinite(Number(n))))
    : [];
  return {
    facility_name: typeof parsed.facility_name === 'string' ? parsed.facility_name.trim().slice(0, 100) || null : null,
    claim_amount: Number.isInteger(amount) && amount > 0 ? amount : null,
    claim_detail: typeof parsed.claim_detail === 'string' ? parsed.claim_detail.trim().slice(0, 200) || null : null,
    rrn_boxes: boxes.map((b) => b.map(Number)),
  };
}

// ───────────────────── 마스킹 + 저장 ─────────────────────

// 이미지 방향을 바로잡은 JPEG (Gemini 좌표와 마스킹 좌표를 같은 기준으로 맞춘다)
const normalizeImage = (buf) => sharp(buf).rotate().jpeg({ quality: 85 }).toBuffer();

// boxes: [ymin, xmin, ymax, xmax] (0~1000) → 검은 박스로 덮은 JPEG
async function applyMask(jpeg, boxes) {
  if (boxes.length === 0) return jpeg;
  const { width, height } = await sharp(jpeg).metadata();
  const pad2 = 0.01; // 가장자리 여유 1%
  const rects = boxes
    .map(([ymin, xmin, ymax, xmax]) => {
      const x1 = Math.max(0, (Math.min(xmin, xmax) / 1000 - pad2) * width);
      const y1 = Math.max(0, (Math.min(ymin, ymax) / 1000 - pad2) * height);
      const x2 = Math.min(width, (Math.max(xmin, xmax) / 1000 + pad2) * width);
      const y2 = Math.min(height, (Math.max(ymin, ymax) / 1000 + pad2) * height);
      return x2 > x1 && y2 > y1
        ? `<rect x="${x1.toFixed(0)}" y="${y1.toFixed(0)}" width="${(x2 - x1).toFixed(0)}" height="${(y2 - y1).toFixed(0)}" fill="#000"/>`
        : '';
    })
    .join('');
  const svg = Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${rects}</svg>`);
  return sharp(jpeg).composite([{ input: svg, top: 0, left: 0 }]).jpeg({ quality: 85 }).toBuffer();
}

// 마스킹된 이미지만 디스크에 저장 (원본은 저장하지 않음)
async function saveMasked(userId, type, jpeg) {
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const name = `${userId}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}_${type.toLowerCase()}.jpg`;
  await fs.writeFile(path.join(UPLOAD_DIR, name), jpeg);
  return `${URL_PREFIX}${name}`;
}

// 이 사용자가 올린 마스킹 서류인지 확인
async function isOwnUpload(userId, url) {
  if (typeof url !== 'string' || !url.startsWith(`${URL_PREFIX}${userId}_`)) return false;
  const name = path.basename(url);
  if (name !== url.slice(URL_PREFIX.length)) return false; // 경로 조작 방지
  try {
    await fs.access(path.join(UPLOAD_DIR, name));
    return true;
  } catch {
    return false;
  }
}

async function validateDocs(userId, docs) {
  if (!Array.isArray(docs) || docs.length === 0) return null;
  const out = [];
  for (const d of docs) {
    if (!d || !DOC_TYPES.includes(d.type) || !(await isOwnUpload(userId, d.url))) return null;
    out.push({ type: d.type, url: d.url });
  }
  return out;
}

const CLAIM_COLUMNS = `claim_id, insurer_name, facility_name, claim_amount, claim_detail, claim_status,
  supplement_reason, is_masked, document_urls, DATE_FORMAT(claimed_at, '%Y-%m-%d %H:%i:%s') AS claimed_at`;

const toClaim = (row) => ({ ...row, is_masked: Boolean(row.is_masked), document_urls: parseDocs(row.document_urls) });

// ───────────────────── 라우터 ─────────────────────

module.exports = function claimRoutes({ pool, requireAuth }) {
  const router = express.Router();

  // 서류 업로드 → 자동 마스킹 + OCR (C-01-4, C-01-5)
  // 성공: 마스킹된 이미지 저장, { document, masked: true, preview_base64, ocr }
  // AI 실패: 저장하지 않음, { masked: false, ocr: null } → 앱에서 직접 가리기 또는 재촬영 (PRD #29)
  router.post('/api/claims/scan', requireAuth, async (req, res, next) => {
    const type = String(req.body?.type ?? '');
    const raw = toBuffer(req.body?.image_base64);
    if (!DOC_TYPES.includes(type)) return fail(res, 400, '서류 종류가 올바르지 않습니다.');
    if (!raw) return fail(res, 400, '사진이 필요합니다.');
    try {
      const jpeg = await normalizeImage(raw);
      let analysis = null;
      try {
        analysis = await analyzeDocument(jpeg);
      } catch (err) {
        console.error('[claims/scan] AI 분석 실패', err.message);
      }
      if (!analysis) return ok(res, { masked: false, ocr: null, document: null, preview_base64: null });

      const masked = await applyMask(jpeg, analysis.rrn_boxes);
      const url = await saveMasked(req.userId, type, masked);
      const { rrn_boxes: _boxes, ...ocr } = analysis;
      return ok(res, {
        masked: true,
        document: { type, url },
        preview_base64: masked.toString('base64'),
        ocr,
      });
    } catch (err) {
      return next(err);
    }
  });

  // 직접 가리기: 앱에서 그린 박스로 마스킹 후 저장 (PRD #29)
  router.post('/api/claims/mask', requireAuth, async (req, res, next) => {
    const type = String(req.body?.type ?? '');
    const raw = toBuffer(req.body?.image_base64);
    const boxes = Array.isArray(req.body?.boxes)
      ? req.body.boxes.filter((b) => Array.isArray(b) && b.length === 4 && b.every((n) => Number.isFinite(Number(n))))
      : [];
    if (!DOC_TYPES.includes(type)) return fail(res, 400, '서류 종류가 올바르지 않습니다.');
    if (!raw) return fail(res, 400, '사진이 필요합니다.');
    if (boxes.length === 0) return fail(res, 400, '가릴 영역을 하나 이상 그려 주세요.');
    try {
      const jpeg = await normalizeImage(raw);
      const masked = await applyMask(jpeg, boxes.map((b) => b.map(Number)));
      const url = await saveMasked(req.userId, type, masked);
      return ok(res, { masked: true, document: { type, url }, preview_base64: masked.toString('base64') });
    } catch (err) {
      return next(err);
    }
  });

  // 신규 청구 (C-01-7, C-01-8) — REQ로 저장, 하루 3건까지 +10P
  router.post('/api/claims', requireAuth, async (req, res, next) => {
    const b = req.body || {};
    const insurer = String(b.insurer_name ?? '').trim();
    const facility = String(b.facility_name ?? '').trim();
    const detail = String(b.claim_detail ?? '').trim();
    const amount = Number(b.claim_amount);

    if (!INSURERS.includes(insurer)) return fail(res, 400, '보험사를 선택해 주세요.');
    if (!facility || facility.length > 100) return fail(res, 400, '병원·약국 이름을 100자 이내로 입력해 주세요.');
    if (!Number.isInteger(amount) || amount <= 0 || amount > 100000000) {
      return fail(res, 400, '청구 금액을 원 단위 숫자로 입력해 주세요.');
    }
    if (detail.length > 200) return fail(res, 400, '진료 내역은 200자 이내로 입력해 주세요.');

    let docs;
    try {
      docs = await validateDocs(req.userId, b.documents);
    } catch (err) {
      return next(err);
    }
    if (!docs) return fail(res, 400, '서류를 다시 올려 주세요.');
    if (!docs.some((d) => d.type === 'RECEIPT')) return fail(res, 400, '진료비·약제비 영수증은 꼭 필요합니다.');

    const now = kst();
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      // 오늘(한국 시간) 이미 접수한 청구 수 — 3건 미만일 때만 포인트
      const [[{ cnt }]] = await conn.query(
        `SELECT COUNT(*) AS cnt FROM insurance_claims
          WHERE user_id = ? AND claimed_at >= ? AND claimed_at < ?`,
        [req.userId, `${now.date} 00:00:00`, `${nextDate(now.date)} 00:00:00`],
      );
      const award = Number(cnt) < DAILY_POINT_LIMIT;

      // 저장되는 서류는 모두 서버에서 마스킹을 거친 것이므로 is_masked = TRUE (C-01-5)
      const [result] = await conn.query(
        `INSERT INTO insurance_claims
           (user_id, facility_name, insurer_name, claim_amount, claim_detail, claim_status, is_masked, document_urls, claimed_at)
         VALUES (?, ?, ?, ?, ?, 'REQ', TRUE, ?, ?)`,
        [req.userId, facility, insurer, amount, detail || null, JSON.stringify(docs), `${now.date} ${now.time}`],
      );

      if (award) {
        await conn.query('UPDATE users SET points = points + ? WHERE user_id = ?', [POINTS_PER_CLAIM, req.userId]);
        await conn.query(
          'INSERT INTO reward_logs (user_id, earn_detail, category, point_delta, processed_at) VALUES (?, ?, ?, ?, ?)',
          [req.userId, `실비 보험 청구: ${facility}`.slice(0, 200), REWARD_CATEGORY, POINTS_PER_CLAIM, `${now.date} ${now.time}`],
        );
      }
      await conn.commit();
      return ok(res, { claim_id: result.insertId, claim_status: 'REQ', points_awarded: award ? POINTS_PER_CLAIM : 0 }, 201);
    } catch (err) {
      await conn.rollback();
      return next(err);
    } finally {
      conn.release();
    }
  });

  // 진행 내역 (C-02-6, C-02-7) — 이번 달 집계 + 전체 기간 최근 20건
  router.get('/api/claims', requireAuth, async (req, res, next) => {
    const month = kst().month;
    try {
      const [[summary]] = await pool.query(
        `SELECT COUNT(*) AS month_count, COALESCE(SUM(claim_amount), 0) AS month_amount
           FROM insurance_claims
          WHERE user_id = ? AND claimed_at >= ? AND claimed_at < ?
            AND claim_status IN ('REQ', 'REV', 'SUP', 'COM')`,
        [req.userId, `${month}-01 00:00:00`, `${nextMonth(month)}-01 00:00:00`],
      );
      const [[sup]] = await pool.query(
        "SELECT COUNT(*) AS supplement_count FROM insurance_claims WHERE user_id = ? AND claim_status = 'SUP'",
        [req.userId],
      );
      const [rows] = await pool.query(
        `SELECT ${CLAIM_COLUMNS} FROM insurance_claims
          WHERE user_id = ? ORDER BY claimed_at DESC, claim_id DESC LIMIT ?`,
        [req.userId, RECENT_LIMIT],
      );
      return ok(res, {
        month_count: Number(summary.month_count),
        month_amount: Number(summary.month_amount),
        supplement_count: Number(sup.supplement_count),
        items: rows.map(toClaim),
      });
    } catch (err) {
      return next(err);
    }
  });

  // 청구 1건 (보완 화면용)
  router.get('/api/claims/:id', requireAuth, async (req, res, next) => {
    try {
      const [rows] = await pool.query(`SELECT ${CLAIM_COLUMNS} FROM insurance_claims WHERE claim_id = ? AND user_id = ?`, [
        Number(req.params.id),
        req.userId,
      ]);
      if (rows.length === 0) return fail(res, 404, '청구를 찾을 수 없습니다.');
      return ok(res, toClaim(rows[0]));
    } catch (err) {
      return next(err);
    }
  });

  // 보완 서류 등록 (C-02-5) — 서류 추가, SUP → REV, 보완 사유 비움, 포인트 없음
  router.patch('/api/claims/:id/documents', requireAuth, async (req, res, next) => {
    const claimId = Number(req.params.id);
    try {
      const docs = await validateDocs(req.userId, req.body?.documents);
      if (!docs) return fail(res, 400, '보완 서류를 다시 올려 주세요.');

      const [rows] = await pool.query(
        'SELECT claim_status, document_urls FROM insurance_claims WHERE claim_id = ? AND user_id = ?',
        [claimId, req.userId],
      );
      if (rows.length === 0) return fail(res, 404, '청구를 찾을 수 없습니다.');
      if (rows[0].claim_status !== 'SUP') return fail(res, 409, '서류 보완 요청이 있는 청구만 서류를 추가할 수 있습니다.');

      const merged = [...parseDocs(rows[0].document_urls), ...docs];
      await pool.query(
        `UPDATE insurance_claims
            SET document_urls = ?, claim_status = 'REV', supplement_reason = NULL
          WHERE claim_id = ? AND user_id = ?`,
        [JSON.stringify(merged), claimId, req.userId],
      );
      return ok(res, { claim_id: claimId, claim_status: 'REV', document_urls: merged });
    } catch (err) {
      return next(err);
    }
  });

  // 시연용 상태 변경 (C-02-4) — x-admin-key 헤더가 ADMIN_SECRET_KEY와 같을 때만 (PRD #28)
  // 예) PATCH /api/claims/12/status  { "claim_status": "SUP", "supplement_reason": "비급여 도수치료 항목 진료비 세부내역서 누락" }
  router.patch('/api/claims/:id/status', async (req, res, next) => {
    const adminKey = process.env.ADMIN_SECRET_KEY;
    const given = String(req.headers['x-admin-key'] ?? '');
    const same =
      adminKey &&
      given.length === adminKey.length &&
      crypto.timingSafeEqual(Buffer.from(given), Buffer.from(adminKey));
    if (!same) return fail(res, 403, '관리자 키가 필요합니다.');

    const status = String(req.body?.claim_status ?? '');
    if (!STATUSES.includes(status)) return fail(res, 400, 'claim_status는 REQ·REV·SUP·COM 중 하나여야 합니다.');
    const reason = req.body?.supplement_reason ? String(req.body.supplement_reason).trim().slice(0, 500) : null;
    if (status === 'SUP' && !reason) return fail(res, 400, '서류보완(SUP)에는 supplement_reason이 필요합니다.');

    try {
      const [result] = await pool.query(
        'UPDATE insurance_claims SET claim_status = ?, supplement_reason = ? WHERE claim_id = ?',
        [status, status === 'SUP' ? reason : null, Number(req.params.id)],
      );
      if (result.affectedRows === 0) return fail(res, 404, '청구를 찾을 수 없습니다.');
      return ok(res, { claim_id: Number(req.params.id), claim_status: status, supplement_reason: status === 'SUP' ? reason : null });
    } catch (err) {
      return next(err);
    }
  });

  return router;
};

module.exports.INSURERS = INSURERS;
