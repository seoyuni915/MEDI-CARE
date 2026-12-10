// MEDI:CARE 리워드 스토어 · 포인트 지갑 API — R-02, H-03
const express = require('express');
const crypto = require('crypto');

const ok = (res, data, status = 200) =>
  res.status(status).json({ success: true, data });
const fail = (res, status, message) =>
  res.status(status).json({ success: false, message });

const pad = (n) => String(n).padStart(2, '0');

function kstDatePlusDays(days) {
  const d = new Date(Date.now() + 9 * 60 * 60 * 1000 + days * 24 * 60 * 60 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function kstNow() {
  const d = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

function generateBarcodeCode() {
  const digits = crypto.randomInt(100000000000, 999999999999).toString();
  return `MC-${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8, 12)}`;
}

// 6개 카테고리(쿠폰·건강식품·운동용품·수면용품·건강기기·상품권) 시니어 맞춤 리워드 카탈로그
const REWARD_CATALOG = [
  {
    item_id: 'coupon_coffee_01',
    name: '메가MGC커피 아메리카노(HOT/ICE)',
    brand: '메가MGC커피',
    category: '쿠폰',
    points: 300,
    emoji: '☕',
    description: '전국 매장에서 바로 사용할 수 있는 따뜻한/시원한 아메리카노 모바일 교환권',
    badge: '인기',
  },
  {
    item_id: 'coupon_conv_02',
    name: '편의점 3,000원 모바일 금액권',
    brand: 'GS25 · CU 선택',
    category: '쿠폰',
    points: 500,
    emoji: '🏪',
    description: '가까운 편의점에서 생수·건강 간식 구매 시 바로 사용 가능',
    badge: '추천',
  },
  {
    item_id: 'health_redginseng_01',
    name: '6년근 홍삼정 에브리타임 스틱 (10포)',
    brand: '정관장 제휴',
    category: '건강식품',
    points: 1200,
    emoji: '🍯',
    description: '면역력 증진과 피로 개선에 도움을 주는 휴대용 홍삼 스틱 교환권',
    badge: '시니어 베스트',
  },
  {
    item_id: 'health_lacto_02',
    name: '장 건강 프로바이오틱스 유산균 (1개월)',
    brand: '종근당건강 제휴',
    category: '건강식품',
    points: 900,
    emoji: '🥛',
    description: '하루 1포로 장 건강과 배변 활동을 챙기는 시니어 맞춤 유산균',
    badge: null,
  },
  {
    item_id: 'exercise_band_01',
    name: '관절 무리 없는 스트레칭 탄력 밴드',
    brand: '실버피트',
    category: '운동용품',
    points: 600,
    emoji: '🤸',
    description: '집에서 안전하게 어깨·무릎 근력을 키우는 저강도 스트레칭 밴드',
    badge: '추천',
  },
  {
    item_id: 'exercise_grip_02',
    name: '손아귀 근력 강화 실리콘 악력링',
    brand: '헬스케어랩',
    category: '운동용품',
    points: 450,
    emoji: '💪',
    description: 'TV 보면서도 가볍게 손·전완근을 단련할 수 있는 부드러운 악력링',
    badge: null,
  },
  {
    item_id: 'sleep_mask_01',
    name: '편백향 온열 수면 안대 (12매)',
    brand: '꿀잠케어',
    category: '수면용품',
    points: 400,
    emoji: '😴',
    description: '눈의 피로를 풀어주고 깊은 숙면을 돕는 40℃ 스팀 온열 안대',
    badge: '인기',
  },
  {
    item_id: 'sleep_pillow_02',
    name: '경추 C커브 메모리폼 숙면 베개 할인권',
    brand: '슬립닥터',
    category: '수면용품',
    points: 1500,
    emoji: '🛏️',
    description: '목 결림을 줄여주는 인체공학 경추 베개 50% 제휴 교환권',
    badge: null,
  },
  {
    item_id: 'device_pillbox_01',
    name: '요일별 아침·점심·저녁 스마트 약통',
    brand: '메디케어 굿즈',
    category: '건강기기',
    points: 700,
    emoji: '💊',
    description: '큰 글씨와 원터치 개폐로 시니어 복약 누락을 막아주는 7일 약통',
    badge: '복약 필수',
  },
  {
    item_id: 'device_bp_02',
    name: '가정용 상완식 혈압계 2만원 할인권',
    brand: '오므론 제휴',
    category: '건강기기',
    points: 2000,
    emoji: '🩺',
    description: '집에서 매일 혈압을 정확하게 측정할 수 있는 혈압계 제휴 할인권',
    badge: null,
  },
  {
    item_id: 'voucher_pharmacy_01',
    name: '동네 약국 건강용품 5,000원 상품권',
    brand: '온누리·제휴약국',
    category: '상품권',
    points: 1000,
    emoji: '🏥',
    description: '제휴 약국에서 파스·비타민·구급용품 구매 시 현금처럼 사용',
    badge: '인기',
  },
  {
    item_id: 'voucher_mart_02',
    name: '신세계·이마트 10,000원 모바일 상품권',
    brand: '신세계상품권',
    category: '상품권',
    points: 2500,
    emoji: '🎁',
    description: '신선한 식재료와 생필품 장보기에 사용할 수 있는 모바일 상품권',
    badge: null,
  },
];

const CATALOG_MAP = new Map(REWARD_CATALOG.map((item) => [item.item_id, item]));

module.exports = function createRewardsRouter({ pool, requireAuth }) {
  const router = express.Router();

  // 리워드 요약 + 포인트 내역 + 쿠폰함 + 카탈로그 조회
  router.get('/api/rewards/summary', requireAuth, async (req, res, next) => {
    try {
      const userId = req.userId;

      const [[userRow]] = await pool.query(
        'SELECT points FROM users WHERE user_id = ?',
        [userId],
      );
      if (!userRow) return fail(res, 401, '사용자를 찾을 수 없습니다.');

      const [logs] = await pool.query(
        `SELECT reward_id, user_id, usage_detail, earn_detail, category, point_delta,
                DATE_FORMAT(processed_at, '%Y-%m-%d %H:%i:%s') AS processed_at
           FROM reward_logs
          WHERE user_id = ?
          ORDER BY processed_at DESC, reward_id DESC
          LIMIT 100`,
        [userId],
      );

      const todayKst = kstDatePlusDays(0);
      const [[totals]] = await pool.query(
        `SELECT
            COALESCE(SUM(CASE WHEN point_delta > 0 THEN point_delta ELSE 0 END), 0) AS total_earned,
            COALESCE(SUM(CASE WHEN point_delta < 0 THEN -point_delta ELSE 0 END), 0) AS total_spent,
            COALESCE(SUM(CASE WHEN point_delta > 0 AND DATE(processed_at) = ? THEN point_delta ELSE 0 END), 0) AS today_earned
           FROM reward_logs
          WHERE user_id = ?`,
        [todayKst, userId],
      );

      const [coupons] = await pool.query(
        `SELECT coupon_id, user_id, item_id, item_name, category, points_spent,
                barcode_code, status,
                DATE_FORMAT(expires_at, '%Y-%m-%d') AS expires_at,
                DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
                DATE_FORMAT(used_at, '%Y-%m-%d %H:%i:%s') AS used_at
           FROM reward_coupons
          WHERE user_id = ?
          ORDER BY FIELD(status, 'ACTIVE', 'USED'), created_at DESC, coupon_id DESC
          LIMIT 60`,
        [userId],
      );

      return ok(res, {
        points: Number(userRow.points) || 0,
        today_earned: Number(totals?.today_earned) || 0,
        total_earned: Number(totals?.total_earned) || 0,
        total_spent: Number(totals?.total_spent) || 0,
        logs: logs.map((row) => ({
          ...row,
          point_delta: Number(row.point_delta) || 0,
        })),
        coupons: coupons.map((row) => ({
          ...row,
          points_spent: Number(row.points_spent) || 0,
        })),
        catalog: REWARD_CATALOG,
      });
    } catch (err) {
      return next(err);
    }
  });

  // 포인트로 리워드 상품 교환 (트랜잭션으로 잔액 차감 + 이력 + 쿠폰 발급)
  router.post('/api/rewards/redeem', requireAuth, async (req, res, next) => {
    const itemId = String(req.body?.item_id || '').trim();
    const item = CATALOG_MAP.get(itemId);
    if (!item) {
      return fail(res, 404, '선택하신 리워드 상품을 찾을 수 없습니다.');
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      const [[userRow]] = await conn.query(
        'SELECT points FROM users WHERE user_id = ? FOR UPDATE',
        [req.userId],
      );
      if (!userRow) {
        await conn.rollback();
        return fail(res, 401, '사용자를 찾을 수 없습니다.');
      }

      const currentPoints = Number(userRow.points) || 0;
      if (currentPoints < item.points) {
        await conn.rollback();
        return fail(
          res,
          400,
          `보유 포인트가 부족합니다. (${(item.points - currentPoints).toLocaleString()}P 부족)`,
        );
      }

      const nextPoints = currentPoints - item.points;
      await conn.query('UPDATE users SET points = ? WHERE user_id = ?', [
        nextPoints,
        req.userId,
      ]);

      const nowKst = kstNow();
      const [logResult] = await conn.query(
        `INSERT INTO reward_logs (user_id, usage_detail, category, point_delta, processed_at)
         VALUES (?, ?, ?, ?, ?)`,
        [req.userId, `${item.name} 교환`, item.category, -item.points, nowKst],
      );

      const barcodeCode = generateBarcodeCode();
      const expiresAt = kstDatePlusDays(90);

      const [couponResult] = await conn.query(
        `INSERT INTO reward_coupons
           (user_id, item_id, item_name, category, points_spent, barcode_code, status, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`,
        [
          req.userId,
          item.item_id,
          item.name,
          item.category,
          item.points,
          barcodeCode,
          expiresAt,
          nowKst,
        ],
      );

      const [[coupon]] = await conn.query(
        `SELECT coupon_id, user_id, item_id, item_name, category, points_spent,
                barcode_code, status,
                DATE_FORMAT(expires_at, '%Y-%m-%d') AS expires_at,
                DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
                DATE_FORMAT(used_at, '%Y-%m-%d %H:%i:%s') AS used_at
           FROM reward_coupons
          WHERE coupon_id = ?`,
        [couponResult.insertId],
      );

      const [[log]] = await conn.query(
        `SELECT reward_id, user_id, usage_detail, earn_detail, category, point_delta,
                DATE_FORMAT(processed_at, '%Y-%m-%d %H:%i:%s') AS processed_at
           FROM reward_logs
          WHERE reward_id = ?`,
        [logResult.insertId],
      );

      await conn.commit();

      return ok(
        res,
        {
          points: nextPoints,
          coupon: {
            ...coupon,
            points_spent: Number(coupon.points_spent) || 0,
          },
          log: {
            ...log,
            point_delta: Number(log.point_delta) || 0,
          },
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

  // 발급받은 쿠폰 사용 완료 처리
  router.patch(
    '/api/rewards/coupons/:couponId/use',
    requireAuth,
    async (req, res, next) => {
      try {
        const couponId = Number(req.params.couponId);
        if (!Number.isInteger(couponId) || couponId <= 0) {
          return fail(res, 400, '올바른 쿠폰 번호가 아닙니다.');
        }

        const [[existing]] = await pool.query(
          'SELECT coupon_id, status FROM reward_coupons WHERE coupon_id = ? AND user_id = ?',
          [couponId, req.userId],
        );
        if (!existing) {
          return fail(res, 404, '쿠폰을 찾을 수 없습니다.');
        }
        if (existing.status === 'USED') {
          return fail(res, 400, '이미 사용 완료 처리된 쿠폰입니다.');
        }

        await pool.query(
          `UPDATE reward_coupons
              SET status = 'USED', used_at = ?
            WHERE coupon_id = ? AND user_id = ?`,
          [kstNow(), couponId, req.userId],
        );

        const [[updated]] = await pool.query(
          `SELECT coupon_id, user_id, item_id, item_name, category, points_spent,
                  barcode_code, status,
                  DATE_FORMAT(expires_at, '%Y-%m-%d') AS expires_at,
                  DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
                  DATE_FORMAT(used_at, '%Y-%m-%d %H:%i:%s') AS used_at
             FROM reward_coupons
            WHERE coupon_id = ?`,
          [couponId],
        );

        return ok(res, {
          ...updated,
          points_spent: Number(updated.points_spent) || 0,
        });
      } catch (err) {
        return next(err);
      }
    },
  );

  return router;
};
