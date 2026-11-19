// MEDI:CARE 복약관리 API — M-01 ~ M-04 (+ 약 삭제, 시연용 임시 AR/OCR/QR 지원)
const express = require('express');
const jwt = require('jsonwebtoken');

const POINTS_PER_DOSE = 20; // 복용 인증 1회 적립 포인트
const REWARD_CATEGORY = '복약'; // reward_logs.category
const REG_METHODS = ['OCR', 'QR', 'MANUAL'];
const DOSE_TOKEN_TTL = '10m';
const MAX_DURATION_DAYS = 365;

// 식약처 의약품개요정보(e약은요) — server/.env의 MFDS_SERVICE_KEY 필요
const MFDS_URL = 'https://apis.data.go.kr/1471000/DrbEasyDrugInfoService/getDrbEasyDrugList';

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

// TODO(시연용 임시 구현): 실제 AI 알약 판별 모델 연동 전까지 시연 가능하도록 임시 일치율 반환
// eslint-disable-next-line no-unused-vars
async function matchPill(imageBase64, medication) {
  if (!imageBase64) return null;
  return 92; // 시연용 임시 일치율 92%
}

// 식약처에서 약 이름으로 첫 번째 결과를 찾는다
async function fetchDrugInfo(drugName) {
  const key = process.env.MFDS_SERVICE_KEY;
  if (!key) return null;
  try {
    const params = new URLSearchParams({
      ServiceKey: key,
      itemName: drugName,
      type: 'json',
      pageNo: '1',
      numOfRows: '1',
    });
    const res = await fetch(`${MFDS_URL}?${params.toString()}`);
    if (!res.ok) return null;
    const json = await res.json();
    const items = json?.body?.items;
    const list = Array.isArray(items)
      ? items
      : Array.isArray(items?.item)
        ? items.item
        : items?.item
          ? [items.item]
          : [];
    const it = list[0];
    if (!it) return null;
    return {
      item_name: it.itemName ?? null,
      efcy: it.efcyQesitm ?? null,
      use_method: it.useMethodQesitm ?? null,
      atpn_warn: it.atpnWarnQesitm ?? null,
      atpn: it.atpnQesitm ?? null,
      intrc: it.intrcQesitm ?? null,
      se: it.seQesitm ?? null,
    };
  } catch {
    return null;
  }
}

module.exports = function medicationRoutes({ pool, requireAuth, jwtSecret }) {
  const router = express.Router();
  router.use('/api/medications', requireAuth);

  async function findOwnMedication(conn, userId, medicationId) {
    const [rows] = await conn.query(
      `SELECT medication_id, drug_name, ${TIME_COL('dose_time')} AS dose_time, reg_method
         FROM medications WHERE medication_id = ? AND user_id = ?`,
      [medicationId, userId],
    );
    return rows[0] || null;
  }

  // 내 처방약 목록 (+ 최근 복약 기록 id/시각: 부작용 메모용)
  router.get('/api/medications', async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        `SELECT m.medication_id, m.user_id, m.drug_name, ${TIME_COL('m.dose_time')} AS dose_time, m.reg_method,
                ${DATE_COL('m.start_date')} AS start_date, ${DATE_COL('m.end_date')} AS end_date,
                (SELECT l.med_log_id FROM medi_logs l WHERE l.medication_id = m.medication_id
                  ORDER BY l.dosed_at DESC LIMIT 1) AS last_log_id,
                (SELECT ${DATETIME_COL('l.dosed_at')} FROM medi_logs l WHERE l.medication_id = m.medication_id
                  ORDER BY l.dosed_at DESC LIMIT 1) AS last_dosed_at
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

  // TODO(시연용 임시 구현): 약봉투·처방전 OCR — 시연용 샘플 약품명 반환
  router.post('/api/medications/ocr', (req, res) => {
    if (!req.body?.image_base64) return fail(res, 400, '사진이 필요합니다.');
    return ok(res, { drug_name: '메트포르민정 500mg' });
  });

  // TODO(시연용 임시 구현): 처방전 QR 인식 — 텍스트/JSON에서 약품명 추출 또는 샘플 반환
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

  // AR 사진 판별 (M-03-1) — 시연용 임시 일치율로 dose_token 발급
  router.post('/api/medications/:id/verify', async (req, res, next) => {
    const image = req.body?.image_base64;
    if (!image) return fail(res, 400, '사진이 필요합니다.');
    try {
      const med = await findOwnMedication(pool, req.userId, Number(req.params.id));
      if (!med) return fail(res, 404, '약을 찾을 수 없습니다.');

      const rate = await matchPill(image, med);
      if (rate === null) return fail(res, 501, 'AR 판별 기능은 아직 준비 중입니다.');

      const matched = rate >= 50;
      const doseToken = matched
        ? jwt.sign(
            { sub: String(req.userId), medication_id: med.medication_id, rate, purpose: 'dose' },
            jwtSecret,
            { expiresIn: DOSE_TOKEN_TTL },
          )
        : null;
      return ok(res, { matched, match_rate: rate, dose_token: doseToken });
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
