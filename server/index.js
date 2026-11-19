// MEDI:CARE API 서버 — 온보딩·인증·응급수첩·메인홈 (PRD 5.1, 5.2)
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const express = require("express");
const cors = require("cors");
const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const PORT = Number(process.env.PORT) || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "medicare-jwt-secret-key-2026";
const DEV_VERIFY_CODE = process.env.DEV_VERIFY_CODE || "123456";

const pool = mysql.createPool({
  host:
    process.env.DB_HOST ||
    "medicare.cdsi00om0dpl.ap-southeast-2.rds.amazonaws.com",
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || "ctrlz",
  password: process.env.DB_PASSWORD || "!medicare4",
  database: process.env.DB_NAME || "medicare",
  charset: "utf8mb4",
  dateStrings: true, // DATE/DATETIME을 문자열 그대로 받아 시간대 밀림 방지
  waitForConnections: true,
  connectionLimit: 10,
});

const app = express();
app.use(
  cors({
    origin: true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Accept"],
  }),
);
app.use(express.json({ limit: "10mb" }));

// ───────────────────── 공통 ─────────────────────

const ok = (res, data, status = 200) =>
  res.status(status).json({ success: true, data });
const fail = (res, status, message, extra = {}) =>
  res.status(status).json({ success: false, message, ...extra });

const ACCESS_TOKEN_TTL = "30d"; // 로그인 유지 기준 (오픈 이슈 4)
const SIGNUP_TOKEN_TTL = "10m";

const BLOOD_TYPES = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-", "모름"];

const digitsOnly = (v) => String(v ?? "").replace(/\D/g, "");
const isPhone = (v) => /^\d{10,11}$/.test(v);
const isLoginId = (v) => /^[A-Za-z0-9]{4,50}$/.test(v);
const isPassword = (v) =>
  typeof v === "string" &&
  v.length >= 8 &&
  v.length <= 72 &&
  /[A-Za-z]/.test(v) &&
  /\d/.test(v);
const trimOrNull = (v) => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
};

function isValidBirthDate(v) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (
    date.getUTCFullYear() !== y ||
    date.getUTCMonth() !== m - 1 ||
    date.getUTCDate() !== d
  )
    return false;
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return date.getTime() <= today && y >= 1900;
}

// JWT 검증 미들웨어 — /api/users/*, /api/home
function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return fail(res, 401, "로그인이 필요합니다.");
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (payload.purpose !== "access") throw new Error("wrong purpose");
    req.userId = Number(payload.sub);
    return next();
  } catch {
    return fail(res, 401, "로그인이 만료되었습니다. 다시 로그인해 주세요.");
  }
}

const issueAccessToken = (userId) =>
  jwt.sign({ sub: String(userId), purpose: "access" }, JWT_SECRET, {
    expiresIn: ACCESS_TOKEN_TTL,
  });

// ───────────────────── 인메모리 제한 (단일 서버 기준) ─────────────────────

// 인증번호: phone → { code, expiresAt }
const verifyCodes = new Map();
const VERIFY_CODE_TTL_MS = 3 * 60 * 1000;

// 발송 횟수 제한: phone → [timestamps]  (분당 3회)
const sendLog = new Map();
const SEND_LIMIT_PER_MIN = 3;

// 로그인 실패 잠금: identifier → { count, lockedUntil }  (5회 실패 시 5분)
const loginFails = new Map();
const LOGIN_MAX_FAILS = 5;
const LOGIN_LOCK_MS = 5 * 60 * 1000;

// ───────────────────── 헬스 체크 ─────────────────────

app.get("/api/health", async (req, res) => {
  try {
    const [rows] = await pool.query("SELECT NOW() AS now");
    res.json({
      status: "OK",
      message: "AWS MariaDB 연결 성공!",
      time: rows[0].now,
    });
  } catch (err) {
    res.status(500).json({ status: "ERROR", message: "DB 연결 실패" });
  }
});

// ───────────────────── 인증 (A-02, A-03) ─────────────────────

// 아이디 중복 확인
app.get("/api/auth/check-id", async (req, res, next) => {
  try {
    const loginId = String(req.query.login_id ?? "").trim();
    if (!isLoginId(loginId))
      return fail(res, 400, "아이디는 4~50자 영문·숫자로 입력해 주세요.");
    const [rows] = await pool.query(
      "SELECT 1 FROM users WHERE login_id = ? LIMIT 1",
      [loginId],
    );
    return ok(res, { available: rows.length === 0 });
  } catch (err) {
    return next(err);
  }
});

// 휴대폰 중복 확인
app.get("/api/auth/check-phone", async (req, res, next) => {
  try {
    const phone = digitsOnly(req.query.phone);
    if (!isPhone(phone))
      return fail(res, 400, "휴대폰 번호는 숫자 10~11자리로 입력해 주세요.");
    const [rows] = await pool.query(
      "SELECT 1 FROM users WHERE phone = ? LIMIT 1",
      [phone],
    );
    return ok(res, { available: rows.length === 0 });
  } catch (err) {
    return next(err);
  }
});

// 인증번호 발송 (SMS 연동 전: 고정 코드 123456)
app.post("/api/auth/phone/send", async (req, res, next) => {
  try {
    const phone = digitsOnly(req.body?.phone);
    if (!isPhone(phone))
      return fail(res, 400, "휴대폰 번호는 숫자 10~11자리로 입력해 주세요.");

    const now = Date.now();
    const recent = (sendLog.get(phone) || []).filter(
      (t) => now - t < 60 * 1000,
    );
    if (recent.length >= SEND_LIMIT_PER_MIN) {
      return fail(
        res,
        429,
        "인증번호 요청이 너무 많습니다. 1분 후 다시 시도해 주세요.",
      );
    }

    const [rows] = await pool.query(
      "SELECT 1 FROM users WHERE phone = ? LIMIT 1",
      [phone],
    );
    if (rows.length > 0)
      return fail(res, 400, "이미 가입된 휴대폰 번호입니다.", {
        field: "phone",
      });

    recent.push(now);
    sendLog.set(phone, recent);
    verifyCodes.set(phone, {
      code: DEV_VERIFY_CODE,
      expiresAt: now + VERIFY_CODE_TTL_MS,
    });

    return ok(res, { expires_in: VERIFY_CODE_TTL_MS / 1000 });
  } catch (err) {
    return next(err);
  }
});

// 인증번호 확인 → 가입용 일회성 토큰 발급
app.post("/api/auth/phone/verify", (req, res) => {
  const phone = digitsOnly(req.body?.phone);
  const code = String(req.body?.code ?? "").trim();
  const entry = verifyCodes.get(phone);

  if (!isPhone(phone) || !entry)
    return fail(res, 400, "인증번호를 먼저 요청해 주세요.");
  if (Date.now() > entry.expiresAt) {
    verifyCodes.delete(phone);
    return fail(res, 400, "인증번호가 만료되었습니다. 다시 요청해 주세요.");
  }
  if (code !== entry.code) return fail(res, 400, "인증번호가 맞지 않습니다.");

  verifyCodes.delete(phone);
  const signupToken = jwt.sign({ phone, purpose: "signup" }, JWT_SECRET, {
    expiresIn: SIGNUP_TOKEN_TTL,
  });
  return ok(res, { signup_token: signupToken });
});

// 회원가입
app.post("/api/auth/signup", async (req, res, next) => {
  const b = req.body || {};
  const name = trimOrNull(b.name);
  const birthDate = trimOrNull(b.birth_date);
  const heightCm =
    b.height_cm !== undefined && b.height_cm !== null && b.height_cm !== ""
      ? Number(b.height_cm)
      : null;
  const phone = digitsOnly(b.phone);
  const loginId = trimOrNull(b.login_id);
  const password = b.password;
  const bloodType = trimOrNull(b.blood_type);
  const allergy = trimOrNull(b.allergy);
  const managedDisease = trimOrNull(b.managed_disease);
  const guardianName = trimOrNull(b.guardian_name);
  const guardianRelation = trimOrNull(b.guardian_relation);
  const guardianPhone = b.guardian_phone ? digitsOnly(b.guardian_phone) : null;

  const errors = {};
  if (!name || name.length > 50) errors.name = "이름을 1~50자로 입력해 주세요.";
  if (!isValidBirthDate(birthDate))
    errors.birth_date = "생년월일을 YYYY-MM-DD 형식으로 입력해 주세요.";
  if (heightCm !== null && (!Number.isFinite(heightCm) || heightCm < 100 || heightCm > 250))
    errors.height_cm = "키는 100~250 cm 사이로 입력해 주세요.";
  if (!isPhone(phone))
    errors.phone = "휴대폰 번호는 숫자 10~11자리로 입력해 주세요.";
  if (!loginId || !isLoginId(loginId))
    errors.login_id = "아이디는 4~50자 영문·숫자로 입력해 주세요.";
  if (!isPassword(password))
    errors.password = "비밀번호는 영문과 숫자를 포함해 8자 이상 입력해 주세요.";
  if (!bloodType || !BLOOD_TYPES.includes(bloodType))
    errors.blood_type = "혈액형을 선택해 주세요.";
  if (allergy && allergy.length > 200)
    errors.allergy = "알러지는 200자 이내로 입력해 주세요.";
  if (managedDisease && managedDisease.length > 100)
    errors.managed_disease = "관리질환은 100자 이내로 입력해 주세요.";

  const hasGuardian = Boolean(
    guardianName || guardianRelation || guardianPhone,
  );
  if (hasGuardian) {
    if (!guardianName || guardianName.length > 50)
      errors.guardian_name = "보호자 성명을 입력해 주세요.";
    if (!guardianRelation || guardianRelation.length > 30)
      errors.guardian_relation = "보호자 관계를 30자 이내로 입력해 주세요.";
    if (!guardianPhone || !isPhone(guardianPhone))
      errors.guardian_phone =
        "보호자 전화번호는 숫자 10~11자리로 입력해 주세요.";
  }
  // 알림 동의는 보호자 정보가 있을 때만 켜짐
  const guardianAlert = hasGuardian && b.guardian_alert_yn === true;

  if (Object.keys(errors).length > 0) {
    return fail(res, 400, "입력값을 확인해 주세요.", { errors });
  }

  try {
    const hash = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      `INSERT INTO users
        (name, birth_date, height_cm, phone, login_id, password, blood_type, allergy, managed_disease,
         guardian_name, guardian_relation, guardian_phone, guardian_alert_yn, points, emr_linked)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, FALSE)`,
      [
        name,
        birthDate,
        heightCm ? Number(heightCm.toFixed(1)) : null,
        phone,
        loginId,
        hash,
        bloodType,
        allergy,
        managedDisease,
        hasGuardian ? guardianName : null,
        hasGuardian ? guardianRelation : null,
        hasGuardian ? guardianPhone : null,
        guardianAlert,
      ],
    );
    const userId = result.insertId;
    return ok(res, { token: issueAccessToken(userId) }, 201);
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      const field = /login_id/.test(err.message) ? "login_id" : "phone";
      const message =
        field === "login_id"
          ? "이미 사용 중인 아이디입니다."
          : "이미 가입된 휴대폰 번호입니다.";
      return fail(res, 409, message, { field, errors: { [field]: message } });
    }
    return next(err);
  }
});

// 로그인 — 아이디 또는 휴대폰 번호 + 비밀번호
app.post("/api/auth/login", async (req, res, next) => {
  const rawId = String(req.body?.login_id ?? "").trim();
  const password = String(req.body?.password ?? "");
  const asDigits = digitsOnly(rawId);
  // 숫자(하이픈 허용) 10~11자리면 휴대폰, 아니면 아이디
  const byPhone = /^[\d\s-]+$/.test(rawId) && isPhone(asDigits);
  const identifier = byPhone ? asDigits : rawId;
  const lockKey = `${byPhone ? "p" : "i"}:${identifier}`;
  const INVALID = "아이디 또는 비밀번호가 맞지 않습니다.";

  const state = loginFails.get(lockKey);
  if (state && state.lockedUntil && Date.now() < state.lockedUntil) {
    return fail(
      res,
      401,
      "로그인 시도가 5회 실패해 5분간 잠겼습니다. 잠시 후 다시 시도해 주세요.",
    );
  }

  if (!identifier || !password) return fail(res, 401, INVALID);

  try {
    const column = byPhone ? "phone" : "login_id";
    const [rows] = await pool.query(
      `SELECT user_id, password FROM users WHERE ${column} = ? ${byPhone ? "OR phone = ?" : ""} LIMIT 1`,
      byPhone ? [identifier, rawId] : [identifier],
    );
    const user = rows[0];
    let matched = false;
    if (user && typeof user.password === "string") {
      matched = user.password.startsWith("$2")
        ? await bcrypt.compare(password, user.password)
        : password === user.password;
    }

    if (!matched) {
      const count = (state && !state.lockedUntil ? state.count : 0) + 1;
      loginFails.set(lockKey, {
        count,
        lockedUntil:
          count >= LOGIN_MAX_FAILS ? Date.now() + LOGIN_LOCK_MS : null,
      });
      return fail(res, 401, INVALID);
    }

    loginFails.delete(lockKey);
    return ok(res, { token: issueAccessToken(user.user_id) });
  } catch (err) {
    return next(err);
  }
});

// ───────────────────── 사용자 (JWT 필수) ─────────────────────

const USER_PUBLIC_COLUMNS = `user_id, name, birth_date, height_cm, phone, login_id, blood_type, allergy, managed_disease,
  guardian_name, guardian_relation, guardian_phone, guardian_alert_yn, widget_config, points, emr_linked, updated_at`;

// 내 정보 (비밀번호 제외)
app.get("/api/users/me", requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT ${USER_PUBLIC_COLUMNS} FROM users WHERE user_id = ?`,
      [req.userId],
    );
    if (rows.length === 0) return fail(res, 401, "사용자를 찾을 수 없습니다.");
    return ok(res, rows[0]);
  } catch (err) {
    return next(err);
  }
});

// 응급수첩 (E-01) — 응급 필드만
app.get("/api/users/me/emergency", requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT name, birth_date, blood_type, allergy, managed_disease,
              guardian_name, guardian_relation, guardian_phone
         FROM users WHERE user_id = ?`,
      [req.userId],
    );
    if (rows.length === 0) return fail(res, 401, "사용자를 찾을 수 없습니다.");
    return ok(res, rows[0]);
  } catch (err) {
    return next(err);
  }
});

// 홈 — GET /api/home (ID는 토큰에서 추출)
app.get("/api/home", requireAuth, async (req, res, next) => {
  try {
    const userId = req.userId;
    const [users] = await pool.query(
      `SELECT ${USER_PUBLIC_COLUMNS} FROM users WHERE user_id = ?`,
      [userId],
    );
    if (users.length === 0) return fail(res, 401, "사용자를 찾을 수 없습니다.");

    const [reports] = await pool.query(
      "SELECT * FROM inbody_reports WHERE user_id = ? ORDER BY created_at DESC LIMIT 1",
      [userId],
    );
    const [medications] = await pool.query(
      "SELECT * FROM medications WHERE user_id = ? ORDER BY dose_time ASC",
      [userId],
    );
    const [diagnoses] = await pool.query(
      "SELECT * FROM ai_diagnoses WHERE user_id = ? ORDER BY diagnosed_at DESC LIMIT 1",
      [userId],
    );

    return ok(res, {
      user: users[0],
      latestReport: reports[0] || null,
      medications,
      latestDiagnosis: diagnoses[0] || null,
    });
  } catch (err) {
    return next(err);
  }
});

// 하위 호환용 GET /api/home/:userId
app.get("/api/home/:userId", async (req, res, next) => {
  try {
    const userId = req.params.userId;
    const [users] = await pool.query(
      `SELECT ${USER_PUBLIC_COLUMNS} FROM users WHERE user_id = ?`,
      [userId],
    );
    if (users.length === 0)
      return res.status(404).json({ message: "회원을 찾을 수 없습니다." });

    const [reports] = await pool.query(
      "SELECT * FROM inbody_reports WHERE user_id = ? ORDER BY created_at DESC LIMIT 1",
      [userId],
    );
    const [medications] = await pool.query(
      "SELECT * FROM medications WHERE user_id = ? ORDER BY dose_time ASC LIMIT 1",
      [userId],
    );
    const [diagnoses] = await pool.query(
      "SELECT * FROM ai_diagnoses WHERE user_id = ? ORDER BY diagnosed_at DESC LIMIT 1",
      [userId],
    );

    return res.json({
      user: users[0],
      report: reports[0] || null,
      medication: medications[0] || null,
      diagnosis: diagnoses[0] || null,
    });
  } catch (err) {
    return next(err);
  }
});

// ───────────────────── 건강 탭 (프레임 6~9) ─────────────────────

const VALID_WIDGET_IDS = [
  "blood_sugar",
  "blood_pressure",
  "water",
  "condition",
  "weight_bmi",
  "steps",
];

const DEFAULT_WIDGET_CONFIG = {
  active: ["blood_sugar", "blood_pressure", "water"],
  target_kcal: 1800,
  water_goal: 8,
  step_goal: 6000,
};

function kstToday() {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function parseWidgetConfig(raw) {
  if (!raw) return { ...DEFAULT_WIDGET_CONFIG };
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (Array.isArray(parsed)) {
      const valid = parsed.filter((id) => VALID_WIDGET_IDS.includes(id));
      return { ...DEFAULT_WIDGET_CONFIG, active: valid };
    }
    const active = Array.isArray(parsed.active)
      ? parsed.active.filter((id) => VALID_WIDGET_IDS.includes(id))
      : DEFAULT_WIDGET_CONFIG.active;
    return {
      active,
      target_kcal:
        Number(parsed.target_kcal) || DEFAULT_WIDGET_CONFIG.target_kcal,
      water_goal: Number(parsed.water_goal) || DEFAULT_WIDGET_CONFIG.water_goal,
      step_goal: Number(parsed.step_goal) || DEFAULT_WIDGET_CONFIG.step_goal,
      ...(parsed.baseline_muscle ? { baseline_muscle: Number(parsed.baseline_muscle) } : {}),
      ...(parsed.baseline_fat ? { baseline_fat: Number(parsed.baseline_fat) } : {}),
      ...(parsed.body_prompt_seen ? { body_prompt_seen: true } : {}),
    };
  } catch {
    return { ...DEFAULT_WIDGET_CONFIG };
  }
}

async function ensureHealthSchema() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS health_metric_logs (
        metric_id       BIGINT AUTO_INCREMENT PRIMARY KEY,
        user_id         BIGINT NOT NULL,
        metric_type     VARCHAR(30) NOT NULL,
        value_primary   DECIMAL(8,2) NULL,
        value_secondary DECIMAL(8,2) NULL,
        status_label    VARCHAR(60) NULL,
        memo            VARCHAR(255) NULL,
        recorded_date   DATE NOT NULL,
        recorded_at     DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_metric_user_date (user_id, recorded_date, metric_type)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);

    const [cols] = await pool.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'inbody_reports' AND COLUMN_NAME = 'bmi'`,
    );
    if (cols.length === 0) {
      await pool.query(
        "ALTER TABLE inbody_reports ADD COLUMN bmi DECIMAL(4,1) NULL AFTER body_fat",
      );
    }

    const [repHeightCols] = await pool.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'inbody_reports' AND COLUMN_NAME = 'height_cm'`,
    );
    if (repHeightCols.length === 0) {
      await pool.query(
        "ALTER TABLE inbody_reports ADD COLUMN height_cm DECIMAL(5,1) NULL AFTER health_score",
      );
    }

    const [userHeightCols] = await pool.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'height_cm'`,
    );
    if (userHeightCols.length === 0) {
      await pool.query(
        "ALTER TABLE users ADD COLUMN height_cm DECIMAL(5,1) NULL AFTER birth_date",
      );
    }

    const [medStartCols] = await pool.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'medications' AND COLUMN_NAME = 'start_date'`,
    );
    if (medStartCols.length === 0) {
      await pool.query(
        "ALTER TABLE medications ADD COLUMN start_date DATE NULL AFTER reg_method",
      );
    }

    const [medEndCols] = await pool.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'medications' AND COLUMN_NAME = 'end_date'`,
    );
    if (medEndCols.length === 0) {
      await pool.query(
        "ALTER TABLE medications ADD COLUMN end_date DATE NULL AFTER start_date",
      );
    }
  } catch (err) {
    console.warn("건강 탭 스키마 자동 확인 경고:", err.code || err.message);
  }
}

async function awardDailyReward(conn, userId, category, detail, delta, dateStr) {
  const [existing] = await conn.query(
    `SELECT reward_id FROM reward_logs
     WHERE user_id = ? AND category = ? AND earn_detail = ? AND DATE(processed_at) = ?
     LIMIT 1`,
    [userId, category, detail, dateStr],
  );
  if (existing.length > 0) return 0;

  await conn.query(
    `INSERT INTO reward_logs (user_id, earn_detail, category, point_delta)
     VALUES (?, ?, ?, ?)`,
    [userId, detail, category, delta],
  );
  await conn.query("UPDATE users SET points = points + ? WHERE user_id = ?", [
    delta,
    userId,
  ]);
  return delta;
}

function evaluateMetricStatus(metricType, v1, v2) {
  if (metricType === "BLOOD_SUGAR") {
    const val = Number(v1);
    if (val < 70) return "저혈당 주의";
    if (val <= 125) return "정상 범위 유지";
    if (val <= 160) return "주의 관리 필요";
    return "고혈당 주의";
  }
  if (metricType === "BLOOD_PRESSURE") {
    const sys = Number(v1);
    const dia = Number(v2);
    if (sys < 130 && dia < 85) return "안정적 수치";
    if (sys < 140 && dia < 90) return "경계 혈압";
    return "고혈압 주의";
  }
  if (metricType === "STEPS") {
    return Number(v1) >= 6000 ? "6,000보 미션 달성" : "목표까지 파이팅";
  }
  if (metricType === "WEIGHT") {
    const bmi = Number(v2);
    if (!bmi) return "체중 기록 완료";
    if (bmi < 18.5) return "저체중";
    if (bmi < 23) return "정상 BMI";
    if (bmi < 25) return "과체중 주의";
    return "비만 관리 필요";
  }
  if (metricType === "WATER") {
    return Number(v1) >= 8 ? "오늘 목표 달성" : "+1잔 마시기 체크";
  }
  return "기록 완료";
}

// 키(cm)·체중(kg) 기반 인바디 표준체중/골격근/체지방 대비 종합 건강 점수 산출 (40~100점)
function computeInbodyScore({
  height_cm,
  weight,
  skeletal_muscle,
  body_fat,
  bmi,
  est_hba1c,
  monthly_adherence,
}) {
  const hCm = Number(height_cm) >= 100 && Number(height_cm) <= 250 ? Number(height_cm) : 165;
  const hM = hCm / 100;
  const stdWeight = hM * hM * 21.5; // 인바디 표준체중 (BMI 21.5 기준)
  const stdMuscle = stdWeight * 0.40; // 표준 골격근량 (표준체중의 40%)
  const stdBodyFat = stdWeight * 0.22; // 표준 체지방량 (표준체중의 22%)

  const weightRatio = stdWeight > 0 ? (weight / stdWeight) * 100 : 100;
  const muscleRatio = stdMuscle > 0 ? (skeletal_muscle / stdMuscle) * 100 : 100;
  const fatRatio = stdBodyFat > 0 ? (body_fat / stdBodyFat) * 100 : 100;
  const calcBmi = bmi || Number((weight / (hM * hM)).toFixed(1));

  let score = 60;

  // 1) 키 대비 체중·BMI 정상도 (최대 +10 / 최소 -5)
  if (weightRatio >= 90 && weightRatio <= 110 && calcBmi >= 18.5 && calcBmi < 23.5) {
    score += 10;
  } else if (weightRatio >= 85 && weightRatio <= 115) {
    score += 6;
  } else if (weightRatio >= 78 && weightRatio <= 125) {
    score += 1;
  } else {
    score -= 5;
  }

  // 2) 키·표준체중 대비 골격근량 (최대 +10 / 최소 -4)
  if (muscleRatio > 110) score += 10; // 표준이상(우수)
  else if (muscleRatio >= 90) score += 6; // 표준
  else if (muscleRatio >= 80) score += 1; // 약간 부족
  else score -= 4; // 표준이하

  // 3) 키·표준체중 대비 체지방량 (최대 +8 / 최소 -6)
  if (fatRatio >= 80 && fatRatio <= 130) score += 8; // 표준
  else if (fatRatio > 130 && fatRatio <= 160) score += 2; // 경계
  else if (fatRatio < 80) score += 2; // 표준이하
  else score -= 6; // 표준이상(과다)

  // 4) 추정 당화혈색소 HbA1c (최대 +8 / 최소 -5)
  if (est_hba1c < 5.7) score += 8;
  else if (est_hba1c <= 6.4) score += 3;
  else score -= 5;

  // 5) 월간 복약 순응도 (최대 +6 / 최소 -2)
  if (monthly_adherence >= 90) score += 6;
  else if (monthly_adherence >= 75) score += 3;
  else score -= 2;

  return Math.max(40, Math.min(100, Math.round(score)));
}

// 프레임 6: 건강관리 요약 조회
app.get("/api/health/summary", requireAuth, async (req, res, next) => {
  try {
    const userId = req.userId;
    const dateStr =
      typeof req.query.date === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : kstToday();

    const [users] = await pool.query(
      "SELECT user_id, name, height_cm, points, widget_config FROM users WHERE user_id = ?",
      [userId],
    );
    if (users.length === 0)
      return fail(res, 401, "사용자를 찾을 수 없습니다.");

    const widgetConfig = parseWidgetConfig(users[0].widget_config);

    const [diets] = await pool.query(
      `SELECT * FROM diet_logs
       WHERE user_id = ? AND DATE(recorded_at) = ?
       ORDER BY recorded_at ASC`,
      [userId, dateStr],
    );

    const totalKcal = diets.reduce(
      (sum, d) => sum + (Number(d.intake_kcal) || 0),
      0,
    );

    // 당일 위젯 기록 (각 metric_type별 최신 1건)
    const [todayMetrics] = await pool.query(
      `SELECT * FROM health_metric_logs
       WHERE user_id = ? AND recorded_date = ?
       ORDER BY recorded_at DESC, metric_id DESC`,
      [userId, dateStr],
    );

    const metricsMap = {};
    for (const row of todayMetrics) {
      if (!metricsMap[row.metric_type]) {
        metricsMap[row.metric_type] = row;
      }
    }

    // 체중·BMI 위젯은 오늘 기록이 없으면 최근 기록 또는 최신 인바디 리포트에서 폴백
    if (!metricsMap.WEIGHT) {
      const [lastWeight] = await pool.query(
        `SELECT * FROM health_metric_logs
         WHERE user_id = ? AND metric_type = 'WEIGHT'
         ORDER BY recorded_at DESC LIMIT 1`,
        [userId],
      );
      if (lastWeight.length > 0) {
        metricsMap.WEIGHT = lastWeight[0];
      } else {
        const [lastReport] = await pool.query(
          `SELECT weight, bmi, created_at FROM inbody_reports
           WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`,
          [userId],
        );
        if (lastReport.length > 0 && lastReport[0].weight) {
          metricsMap.WEIGHT = {
            metric_id: 0,
            user_id: userId,
            metric_type: "WEIGHT",
            value_primary: Number(lastReport[0].weight),
            value_secondary: lastReport[0].bmi ? Number(lastReport[0].bmi) : null,
            status_label: "인바디 리포트 연동",
            memo: null,
            recorded_date: dateStr,
            recorded_at: lastReport[0].created_at,
          };
        }
      }
    }

    return ok(res, {
      date: dateStr,
      points: Number(users[0].points) || 0,
      height_cm: users[0].height_cm ? Number(users[0].height_cm) : null,
      target_kcal: widgetConfig.target_kcal,
      total_kcal: totalKcal,
      remaining_kcal: widgetConfig.target_kcal - totalKcal,
      widget_config: widgetConfig,
      diets,
      metrics: metricsMap,
    });
  } catch (err) {
    return next(err);
  }
});

// 프레임 6: 식단 기록 추가 (+5P, 권장 칼로리 달성 시 +50P)
app.post("/api/health/diets", requireAuth, async (req, res, next) => {
  const userId = req.userId;
  const b = req.body || {};
  const mealType = trimOrNull(b.meal_type);
  const menuSummary = trimOrNull(b.menu_summary);
  const intakeKcal = Number(b.intake_kcal);
  const nutritionInfo = trimOrNull(b.nutrition_info);
  const dateStr = kstToday();

  const VALID_MEALS = ["아침", "점심", "저녁", "간식"];
  if (!mealType || !VALID_MEALS.includes(mealType)) {
    return fail(res, 400, "식사 구분(아침·점심·저녁·간식)을 선택해 주세요.");
  }
  if (!menuSummary || menuSummary.length > 120) {
    return fail(res, 400, "메뉴명을 1~120자로 입력해 주세요.");
  }
  if (!Number.isFinite(intakeKcal) || intakeKcal <= 0 || intakeKcal > 5000) {
    return fail(res, 400, "칼로리는 1~5,000 kcal 사이로 입력해 주세요.");
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [insertRes] = await conn.query(
      `INSERT INTO diet_logs (user_id, meal_type, menu_summary, intake_kcal, nutrition_info)
       VALUES (?, ?, ?, ?, ?)`,
      [userId, mealType, menuSummary, Math.round(intakeKcal), nutritionInfo],
    );

    let earnedPoints = 0;
    if (mealType !== "간식") {
      earnedPoints += await awardDailyReward(
        conn,
        userId,
        "DIET",
        `${mealType} 식단 기록`,
        5,
        dateStr,
      );
    }

    // 권장 칼로리 달성 보너스(+50P): 목표의 80% ~ 115%
    const [uRows] = await conn.query(
      "SELECT points, widget_config FROM users WHERE user_id = ?",
      [userId],
    );
    const config = parseWidgetConfig(uRows[0]?.widget_config);
    const [sumRows] = await conn.query(
      `SELECT COALESCE(SUM(intake_kcal), 0) AS total
       FROM diet_logs WHERE user_id = ? AND DATE(recorded_at) = ?`,
      [userId, dateStr],
    );
    const totalKcal = Number(sumRows[0]?.total) || 0;
    if (
      totalKcal >= config.target_kcal * 0.8 &&
      totalKcal <= config.target_kcal * 1.15
    ) {
      earnedPoints += await awardDailyReward(
        conn,
        userId,
        "DIET_GOAL",
        "권장 칼로리 섭취 완료",
        50,
        dateStr,
      );
    }

    const [updatedUser] = await conn.query(
      "SELECT points FROM users WHERE user_id = ?",
      [userId],
    );

    await conn.commit();
    return ok(
      res,
      {
        diet_id: insertRes.insertId,
        earned_points: earnedPoints,
        points: Number(updatedUser[0]?.points) || 0,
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

// 식단 기록 삭제
app.delete("/api/health/diets/:dietId", requireAuth, async (req, res, next) => {
  try {
    const dietId = Number(req.params.dietId);
    if (!Number.isFinite(dietId))
      return fail(res, 400, "잘못된 식단 ID입니다.");
    await pool.query(
      "DELETE FROM diet_logs WHERE diet_id = ? AND user_id = ?",
      [dietId, req.userId],
    );
    return ok(res, { deleted: true });
  } catch (err) {
    return next(err);
  }
});

// 프레임 6: 건강 위젯 수치 기록 (+15P / +10P)
app.post("/api/health/metrics", requireAuth, async (req, res, next) => {
  const userId = req.userId;
  const b = req.body || {};
  const metricType = String(b.metric_type || "").toUpperCase();
  const VALID_TYPES = [
    "BLOOD_SUGAR",
    "BLOOD_PRESSURE",
    "WATER",
    "CONDITION",
    "WEIGHT",
    "STEPS",
  ];
  if (!VALID_TYPES.includes(metricType)) {
    return fail(res, 400, "지원하지 않는 건강 지표 유형입니다.");
  }

  const v1 =
    b.value_primary !== undefined && b.value_primary !== null && b.value_primary !== ""
      ? Number(b.value_primary)
      : null;
  const v2 =
    b.value_secondary !== undefined && b.value_secondary !== null && b.value_secondary !== ""
      ? Number(b.value_secondary)
      : null;
  const memo = trimOrNull(b.memo);
  const dateStr = kstToday();

  if (metricType === "BLOOD_SUGAR" && (!Number.isFinite(v1) || v1 < 20 || v1 > 600)) {
    return fail(res, 400, "혈당 수치를 올바르게 입력해 주세요. (20~600 mg/dL)");
  }
  if (
    metricType === "BLOOD_PRESSURE" &&
    (!Number.isFinite(v1) || !Number.isFinite(v2) || v1 < 50 || v1 > 260 || v2 < 30 || v2 > 180)
  ) {
    return fail(res, 400, "수축기/이완기 혈압 수치를 올바르게 입력해 주세요.");
  }
  if (metricType === "WATER" && (!Number.isFinite(v1) || v1 < 0 || v1 > 30)) {
    return fail(res, 400, "수분 섭취 잔 수를 올바르게 입력해 주세요.");
  }
  if (metricType === "WEIGHT" && (!Number.isFinite(v1) || v1 < 20 || v1 > 300)) {
    return fail(res, 400, "체중을 올바르게 입력해 주세요.");
  }
  if (metricType === "STEPS" && (!Number.isFinite(v1) || v1 < 0 || v1 > 100000)) {
    return fail(res, 400, "걸음 수를 올바르게 입력해 주세요.");
  }
  if (metricType === "CONDITION" && !memo) {
    return fail(res, 400, "오늘 컨디션이나 증상을 입력해 주세요.");
  }

  const statusLabel =
    trimOrNull(b.status_label) || evaluateMetricStatus(metricType, v1, v2);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    let metricId;
    if (metricType === "WATER") {
      const [existingWater] = await conn.query(
        `SELECT metric_id FROM health_metric_logs
         WHERE user_id = ? AND metric_type = 'WATER' AND recorded_date = ?
         ORDER BY recorded_at DESC LIMIT 1`,
        [userId, dateStr],
      );
      if (existingWater.length > 0) {
        metricId = existingWater[0].metric_id;
        await conn.query(
          `UPDATE health_metric_logs
           SET value_primary = ?, status_label = ?, recorded_at = CURRENT_TIMESTAMP
           WHERE metric_id = ?`,
          [v1, statusLabel, metricId],
        );
      } else {
        const [ins] = await conn.query(
          `INSERT INTO health_metric_logs
            (user_id, metric_type, value_primary, value_secondary, status_label, memo, recorded_date)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [userId, metricType, v1, v2, statusLabel, memo, dateStr],
        );
        metricId = ins.insertId;
      }
    } else {
      const [ins] = await conn.query(
        `INSERT INTO health_metric_logs
          (user_id, metric_type, value_primary, value_secondary, status_label, memo, recorded_date)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [userId, metricType, v1, v2, statusLabel, memo, dateStr],
      );
      metricId = ins.insertId;
    }

    let earnedPoints = 0;
    if (metricType === "BLOOD_SUGAR") {
      earnedPoints = await awardDailyReward(
        conn,
        userId,
        "HEALTH_METRIC",
        "혈당 기록",
        15,
        dateStr,
      );
    } else if (metricType === "BLOOD_PRESSURE") {
      earnedPoints = await awardDailyReward(
        conn,
        userId,
        "HEALTH_METRIC",
        "혈압 기록",
        15,
        dateStr,
      );
    } else if (metricType === "CONDITION") {
      earnedPoints = await awardDailyReward(
        conn,
        userId,
        "HEALTH_METRIC",
        "복약 후 컨디션 체크",
        10,
        dateStr,
      );
    } else if (metricType === "STEPS" && Number(v1) >= 6000) {
      earnedPoints = await awardDailyReward(
        conn,
        userId,
        "HEALTH_METRIC",
        "6,000보 걷기 미션 달성",
        10,
        dateStr,
      );
    }

    const [updatedUser] = await conn.query(
      "SELECT points FROM users WHERE user_id = ?",
      [userId],
    );

    await conn.commit();
    return ok(
      res,
      {
        metric_id: metricId,
        status_label: statusLabel,
        earned_points: earnedPoints,
        points: Number(updatedUser[0]?.points) || 0,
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

// 프레임 7: 맞춤 건강 위젯 구성 저장
app.put("/api/users/me/widgets", requireAuth, async (req, res, next) => {
  try {
    const activeRaw = req.body?.active;
    if (!Array.isArray(activeRaw)) {
      return fail(res, 400, "위젯 목록 형식이 올바르지 않습니다.");
    }
    const active = activeRaw.filter((id) => VALID_WIDGET_IDS.includes(id));

    const [users] = await pool.query(
      "SELECT widget_config FROM users WHERE user_id = ?",
      [req.userId],
    );
    const current = parseWidgetConfig(users[0]?.widget_config);
    const nextConfig = {
      ...current,
      active,
      ...(req.body?.target_kcal
        ? { target_kcal: Number(req.body.target_kcal) }
        : {}),
      ...(req.body?.body_prompt_seen !== undefined
        ? { body_prompt_seen: Boolean(req.body.body_prompt_seen) }
        : {}),
    };

    await pool.query("UPDATE users SET widget_config = ? WHERE user_id = ?", [
      JSON.stringify(nextConfig),
      req.userId,
    ]);
    return ok(res, { widget_config: nextConfig });
  } catch (err) {
    return next(err);
  }
});

// 건강 탭 최초 진입 시 개인 신체정보(키·체중·골격근·체지방·목표칼로리) 저장
app.put("/api/users/me/body-profile", requireAuth, async (req, res, next) => {
  const userId = req.userId;
  const b = req.body || {};
  const heightCm = Number(b.height_cm);
  const weight = Number(b.weight);
  const skeletalMuscle =
    b.skeletal_muscle !== undefined && b.skeletal_muscle !== null && b.skeletal_muscle !== ""
      ? Number(b.skeletal_muscle)
      : null;
  const bodyFat =
    b.body_fat !== undefined && b.body_fat !== null && b.body_fat !== ""
      ? Number(b.body_fat)
      : null;
  const targetKcal =
    b.target_kcal !== undefined && b.target_kcal !== null && b.target_kcal !== ""
      ? Number(b.target_kcal)
      : null;

  if (!Number.isFinite(heightCm) || heightCm < 100 || heightCm > 250) {
    return fail(res, 400, "키는 100~250 cm 사이로 입력해 주세요.");
  }
  if (!Number.isFinite(weight) || weight < 20 || weight > 300) {
    return fail(res, 400, "체중은 20~300 kg 사이로 입력해 주세요.");
  }

  const hM = heightCm / 100;
  const bmi = Number((weight / (hM * hM)).toFixed(1));
  const stdKcal = Math.round(hM * hM * 21.5 * 30 / 50) * 50; // 50kcal 단위 반올림
  const finalTargetKcal =
    targetKcal && targetKcal >= 1000 && targetKcal <= 5000
      ? Math.round(targetKcal)
      : stdKcal;
  const dateStr = kstToday();
  const statusLabel = evaluateMetricStatus("WEIGHT", weight, bmi);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [users] = await conn.query(
      "SELECT widget_config FROM users WHERE user_id = ? FOR UPDATE",
      [userId],
    );
    const current = parseWidgetConfig(users[0]?.widget_config);
    const nextConfig = {
      ...current,
      target_kcal: finalTargetKcal,
      ...(skeletalMuscle && Number.isFinite(skeletalMuscle)
        ? { baseline_muscle: Number(skeletalMuscle.toFixed(1)) }
        : {}),
      ...(bodyFat && Number.isFinite(bodyFat)
        ? { baseline_fat: Number(bodyFat.toFixed(1)) }
        : {}),
    };

    await conn.query(
      "UPDATE users SET height_cm = ?, widget_config = ? WHERE user_id = ?",
      [Number(heightCm.toFixed(1)), JSON.stringify(nextConfig), userId],
    );

    await conn.query(
      `INSERT INTO health_metric_logs
        (user_id, metric_type, value_primary, value_secondary, status_label, recorded_date)
       VALUES (?, 'WEIGHT', ?, ?, ?, ?)`,
      [userId, Number(weight.toFixed(1)), bmi, statusLabel, dateStr],
    );

    await conn.commit();
    return ok(res, {
      height_cm: Number(heightCm.toFixed(1)),
      weight: Number(weight.toFixed(1)),
      bmi,
      target_kcal: finalTargetKcal,
      widget_config: nextConfig,
    });
  } catch (err) {
    await conn.rollback();
    return next(err);
  } finally {
    conn.release();
  }
});

// 프레임 8: 건강리포트 목록 조회
app.get("/api/health/reports", requireAuth, async (req, res, next) => {
  try {
    const [users] = await pool.query(
      "SELECT points FROM users WHERE user_id = ?",
      [req.userId],
    );
    const [rows] = await pool.query(
      "SELECT * FROM inbody_reports WHERE user_id = ? ORDER BY created_at DESC, report_id DESC",
      [req.userId],
    );

    const reports = rows.map((row, idx) => {
      const prev = rows[idx + 1];
      const score = Number(row.health_score ?? 0);
      const prevScore = prev ? Number(prev.health_score ?? 0) : null;
      const deltaScore = prevScore !== null ? score - prevScore : null;
      return {
        ...row,
        health_score: score,
        weight: row.weight !== null ? Number(row.weight) : null,
        skeletal_muscle:
          row.skeletal_muscle !== null ? Number(row.skeletal_muscle) : null,
        body_fat: row.body_fat !== null ? Number(row.body_fat) : null,
        bmi: row.bmi !== null && row.bmi !== undefined ? Number(row.bmi) : null,
        est_hba1c: row.est_hba1c !== null ? Number(row.est_hba1c) : null,
        monthly_adherence:
          row.monthly_adherence !== null ? Number(row.monthly_adherence) : null,
        delta_score: deltaScore,
      };
    });

    return ok(res, {
      points: Number(users[0]?.points) || 0,
      reports,
    });
  } catch (err) {
    return next(err);
  }
});

// 프레임 8 -> 생성 모달: 누적 데이터 기반 자동 산출 미리보기
app.get("/api/health/reports/preview", requireAuth, async (req, res, next) => {
  try {
    const userId = req.userId;

    const [uRows] = await pool.query(
      "SELECT height_cm, widget_config FROM users WHERE user_id = ?",
      [userId],
    );
    const uConfig = parseWidgetConfig(uRows[0]?.widget_config);

    const [latestReports] = await pool.query(
      "SELECT * FROM inbody_reports WHERE user_id = ? ORDER BY created_at DESC LIMIT 1",
      [userId],
    );
    const prev = latestReports[0] || {};

    const [latestWeight] = await pool.query(
      `SELECT value_primary, value_secondary FROM health_metric_logs
       WHERE user_id = ? AND metric_type = 'WEIGHT'
       ORDER BY recorded_at DESC LIMIT 1`,
      [userId],
    );

    const [avgSugar] = await pool.query(
      `SELECT AVG(value_primary) AS avg_sugar FROM health_metric_logs
       WHERE user_id = ? AND metric_type = 'BLOOD_SUGAR'
         AND recorded_date >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)`,
      [userId],
    );

    const height_cm = uRows[0]?.height_cm
      ? Number(uRows[0].height_cm)
      : prev.height_cm
        ? Number(prev.height_cm)
        : 165.0;
    const hM = height_cm / 100;
    const stdWeight = hM * hM * 21.5;

    const weight = latestWeight[0]?.value_primary
      ? Number(latestWeight[0].value_primary)
      : prev.weight
        ? Number(prev.weight)
        : Number(stdWeight.toFixed(1));
    const skeletal_muscle = prev.skeletal_muscle
      ? Number(prev.skeletal_muscle)
      : uConfig.baseline_muscle
        ? Number(uConfig.baseline_muscle)
        : Number((stdWeight * 0.40).toFixed(1));
    const body_fat = prev.body_fat
      ? Number(prev.body_fat)
      : uConfig.baseline_fat
        ? Number(uConfig.baseline_fat)
        : Number((stdWeight * 0.24).toFixed(1));
    const bmi = Number((weight / (hM * hM)).toFixed(1));

    // 평균 혈당 기반 추정 HbA1c 공식: (avgGlucose + 46.7) / 28.7
    let est_hba1c = prev.est_hba1c ? Number(prev.est_hba1c) : 5.8;
    if (avgSugar[0]?.avg_sugar) {
      est_hba1c = Number(
        ((Number(avgSugar[0].avg_sugar) + 46.7) / 28.7).toFixed(1),
      );
    }

    // 이번 달 실제 복약 순응도 자동 계산 (medications + medi_logs 연동)
    let monthly_adherence = prev.monthly_adherence
      ? Number(prev.monthly_adherence)
      : 94;
    try {
      const today = kstToday();
      const [yStr, mStr, dStr] = today.split("-");
      const monthStart = `${yStr}-${mStr}-01 00:00:00`;
      const dayOfMonth = Number(dStr);
      const [medRows] = await pool.query(
        `SELECT medication_id, DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date,
                DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date
           FROM medications WHERE user_id = ?`,
        [userId],
      );
      if (medRows.length > 0) {
        const [logRows] = await pool.query(
          `SELECT l.medication_id, DATE_FORMAT(l.dosed_at, '%Y-%m-%d') AS dosed_date
             FROM medi_logs l
             JOIN medications m ON m.medication_id = l.medication_id
            WHERE m.user_id = ? AND l.dosed_at >= ?`,
          [userId, monthStart],
        );
        const byDay = new Map();
        for (const lr of logRows) {
          if (!byDay.has(lr.dosed_date)) byDay.set(lr.dosed_date, new Set());
          byDay.get(lr.dosed_date).add(Number(lr.medication_id));
        }
        let sum = 0;
        let activeDays = 0;
        for (let day = 1; day <= dayOfMonth; day += 1) {
          const dk = `${yStr}-${mStr}-${String(day).padStart(2, "0")}`;
          const active = medRows.filter(
            (m) =>
              (!m.start_date || dk >= m.start_date) &&
              (!m.end_date || dk <= m.end_date),
          );
          if (active.length === 0) continue;
          const takenSet = byDay.get(dk);
          const taken = takenSet
            ? active.filter((m) => takenSet.has(Number(m.medication_id))).length
            : 0;
          sum += taken / active.length;
          activeDays += 1;
        }
        if (activeDays > 0 && logRows.length > 0) {
          monthly_adherence = Math.round((sum / activeDays) * 100);
        }
      }
    } catch {
      // 복약 데이터 집계 실패 시 기존 기본값 유지
    }

    return ok(res, {
      height_cm,
      weight,
      skeletal_muscle,
      body_fat,
      bmi,
      est_hba1c,
      monthly_adherence,
      cost_points: 250,
    });
  } catch (err) {
    return next(err);
  }
});

// 프레임 9: 건강리포트 상세 조회
app.get("/api/health/reports/:reportId", requireAuth, async (req, res, next) => {
  try {
    const reportId = Number(req.params.reportId);
    if (!Number.isFinite(reportId))
      return fail(res, 400, "잘못된 리포트 ID입니다.");

    const [rows] = await pool.query(
      "SELECT * FROM inbody_reports WHERE user_id = ? ORDER BY created_at DESC, report_id DESC",
      [req.userId],
    );
    const idx = rows.findIndex((r) => Number(r.report_id) === reportId);
    if (idx === -1) return fail(res, 404, "건강리포트를 찾을 수 없습니다.");

    const row = rows[idx];
    const prev = rows[idx + 1];
    const score = Number(row.health_score ?? 0);
    const prevScore = prev ? Number(prev.health_score ?? 0) : null;

    const [users] = await pool.query(
      "SELECT name, birth_date, height_cm FROM users WHERE user_id = ?",
      [req.userId],
    );

    const wVal = row.weight !== null ? Number(row.weight) : null;
    const bmiVal = row.bmi !== null && row.bmi !== undefined ? Number(row.bmi) : null;
    let resolvedHeight =
      row.height_cm !== null && row.height_cm !== undefined
        ? Number(row.height_cm)
        : users[0]?.height_cm
          ? Number(users[0].height_cm)
          : null;
    if (!resolvedHeight && wVal && bmiVal) {
      resolvedHeight = Number((Math.sqrt(wVal / bmiVal) * 100).toFixed(1));
    }
    if (!resolvedHeight) resolvedHeight = 165.0;

    const finalBmi =
      bmiVal ??
      (wVal
        ? Number((wVal / ((resolvedHeight / 100) * (resolvedHeight / 100))).toFixed(1))
        : 22.8);

    return ok(res, {
      user_name: users[0]?.name || "",
      report: {
        ...row,
        health_score: score,
        height_cm: resolvedHeight,
        weight: wVal,
        skeletal_muscle:
          row.skeletal_muscle !== null ? Number(row.skeletal_muscle) : null,
        body_fat: row.body_fat !== null ? Number(row.body_fat) : null,
        bmi: finalBmi,
        est_hba1c: row.est_hba1c !== null ? Number(row.est_hba1c) : null,
        monthly_adherence:
          row.monthly_adherence !== null ? Number(row.monthly_adherence) : null,
        delta_score: prevScore !== null ? score - prevScore : null,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// 프레임 8: 250P 사용하여 건강리포트 생성 (자동 산출 + 간편 수정 지원)
app.post("/api/health/reports", requireAuth, async (req, res, next) => {
  const userId = req.userId;
  const COST = 250;
  const b = req.body || {};

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [uRows] = await conn.query(
      "SELECT points, height_cm FROM users WHERE user_id = ? FOR UPDATE",
      [userId],
    );
    const currentPoints = Number(uRows[0]?.points) || 0;
    if (currentPoints < COST) {
      await conn.rollback();
      return fail(
        res,
        400,
        `보유 포인트가 부족합니다. (필요: ${COST}P, 현재: ${currentPoints}P)`,
      );
    }

    const inputHeight = Number(b.height_cm);
    const height_cm =
      Number.isFinite(inputHeight) && inputHeight >= 100 && inputHeight <= 250
        ? Number(inputHeight.toFixed(1))
        : uRows[0]?.height_cm
          ? Number(uRows[0].height_cm)
          : 165.0;
    const hM = height_cm / 100;
    const stdWeight = hM * hM * 21.5;

    const weight = Number(b.weight) || Number(stdWeight.toFixed(1));
    const skeletal_muscle =
      Number(b.skeletal_muscle) || Number((stdWeight * 0.40).toFixed(1));
    const body_fat =
      Number(b.body_fat) || Number((stdWeight * 0.24).toFixed(1));
    const bmi = Number((weight / (hM * hM)).toFixed(1));

    const est_hba1c = Number(b.est_hba1c) || 5.8;
    const monthly_adherence = Number(b.monthly_adherence) || 94;
    const health_score = computeInbodyScore({
      height_cm,
      weight,
      skeletal_muscle,
      body_fat,
      bmi,
      est_hba1c,
      monthly_adherence,
    });

    await conn.query(
      "UPDATE users SET points = points - ?, height_cm = ? WHERE user_id = ?",
      [COST, height_cm, userId],
    );
    await conn.query(
      `INSERT INTO reward_logs (user_id, usage_detail, category, point_delta)
       VALUES (?, '인바디 건강리포트 생성', 'REPORT_USE', ?)`,
      [userId, -COST],
    );

    const [ins] = await conn.query(
      `INSERT INTO inbody_reports
        (user_id, health_score, height_cm, weight, skeletal_muscle, body_fat, bmi, est_hba1c, monthly_adherence)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        health_score,
        height_cm,
        weight,
        skeletal_muscle,
        body_fat,
        bmi,
        est_hba1c,
        monthly_adherence,
      ],
    );

    await conn.commit();
    return ok(
      res,
      {
        report_id: ins.insertId,
        health_score,
        height_cm,
        bmi,
        points: currentPoints - COST,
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

// 프레임 9: 건강리포트 삭제 (DB 트랜잭션 커밋 보장)
async function handleDeleteHealthReport(req, res, next) {
  const reportId = Number(req.params.reportId);
  if (!Number.isFinite(reportId))
    return fail(res, 400, "잘못된 리포트 ID입니다.");

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      "DELETE FROM inbody_reports WHERE report_id = ? AND user_id = ?",
      [reportId, req.userId],
    );
    await conn.commit();

    if (result.affectedRows === 0) {
      return fail(res, 404, "삭제할 건강리포트를 찾을 수 없습니다.");
    }
    console.log(
      `[건강리포트 삭제 완료] report_id=${reportId}, user_id=${req.userId}, affectedRows=${result.affectedRows}`,
    );
    return ok(res, { deleted: true, report_id: reportId });
  } catch (err) {
    await conn.rollback();
    return next(err);
  } finally {
    conn.release();
  }
}

app.delete("/api/health/reports/:reportId", requireAuth, handleDeleteHealthReport);
app.post("/api/health/reports/:reportId/delete", requireAuth, handleDeleteHealthReport);

// ───────────────────── 복약 관리 (M-01 ~ M-04) ─────────────────────
app.use(
  require("./routes/medication")({
    pool,
    requireAuth,
    jwtSecret: JWT_SECRET,
  }),
);

// ───────────────────── 에러 처리 ─────────────────────

// 응답·로그에 개인정보(전화번호·질환 등)를 남기지 않는다
app.use((err, req, res, _next) => {
  console.error(`[${req.method} ${req.path}]`, err.code || err.name || "Error");
  fail(res, 500, "서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.");
});

ensureHealthSchema().finally(() => {
  app.listen(PORT, () => {
    console.log(`🚀 MEDI:CARE API 서버 실행 중: http://localhost:${PORT}`);
  });
});
