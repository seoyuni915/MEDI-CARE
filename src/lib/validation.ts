// 회원가입 입력 검증 (PRD 3.2) — 서버(server/index.js)가 최종 기준이며 같은 규칙을 쓴다

export const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-', '모름'] as const;
export type BloodType = (typeof BLOOD_TYPES)[number];

export const GENDERS = ['M', 'F'] as const;
export type Gender = (typeof GENDERS)[number];

export const digitsOnly = (v: string) => v.replace(/\D/g, '');
export const isPhone = (v: string) => /^\d{10,11}$/.test(digitsOnly(v));
export const isLoginId = (v: string) => /^[A-Za-z0-9]{4,50}$/.test(v);
export const isPassword = (v: string) => v.length >= 8 && v.length <= 72 && /[A-Za-z]/.test(v) && /\d/.test(v);

export function isValidBirthDate(v: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return date.getTime() <= today.getTime() && y >= 1900;
}

export interface SignUpForm {
  name: string;
  birth_date: string;
  gender: Gender | '';
  phone: string;
  login_id: string;
  password: string;
  blood_type: BloodType | '';
  allergy: string;
  managed_disease: string;
  guardian_name: string;
  guardian_relation: string;
  guardian_phone: string;
  guardian_alert_yn: boolean;
}

export type SignUpErrors = Partial<Record<keyof SignUpForm, string>>;

export const hasGuardianInput = (f: SignUpForm) =>
  Boolean(f.guardian_name.trim() || f.guardian_relation.trim() || f.guardian_phone.trim());

export const isGuardianComplete = (f: SignUpForm) =>
  Boolean(f.guardian_name.trim()) &&
  Boolean(f.guardian_relation.trim()) &&
  f.guardian_relation.trim().length <= 30 &&
  isPhone(f.guardian_phone);

export function validateSignUp(f: SignUpForm): SignUpErrors {
  const e: SignUpErrors = {};
  const name = f.name.trim();
  if (!name) e.name = '이름을 입력해 주세요.';
  else if (name.length > 50) e.name = '이름은 50자 이내로 입력해 주세요.';

  if (!f.birth_date) e.birth_date = '생년월일을 입력해 주세요.';
  else if (!isValidBirthDate(f.birth_date)) e.birth_date = '올바른 생년월일(YYYY-MM-DD)을 입력해 주세요. 미래 날짜는 안 됩니다.';

  if (!f.gender) e.gender = '성별을 선택해 주세요.';

  if (!f.phone) e.phone = '휴대폰 번호를 입력해 주세요.';
  else if (!isPhone(f.phone)) e.phone = '휴대폰 번호는 숫자 10~11자리로 입력해 주세요.';

  if (!f.login_id) e.login_id = '아이디를 입력해 주세요.';
  else if (!isLoginId(f.login_id)) e.login_id = '아이디는 4~50자 영문·숫자로 입력해 주세요.';

  if (!f.password) e.password = '비밀번호를 입력해 주세요.';
  else if (!isPassword(f.password)) e.password = '비밀번호는 영문과 숫자를 포함해 8자 이상 입력해 주세요.';

  if (!f.blood_type) e.blood_type = '혈액형을 선택해 주세요.';

  if (f.allergy.trim().length > 200) e.allergy = '알러지는 200자 이내로 입력해 주세요.';
  if (f.managed_disease.trim().length > 100) e.managed_disease = '관리질환은 100자 이내로 입력해 주세요.';

  // 보호자 정보를 입력하면 3개 항목 모두 필요
  if (hasGuardianInput(f)) {
    if (!f.guardian_name.trim()) e.guardian_name = '보호자 성명을 입력해 주세요.';
    else if (f.guardian_name.trim().length > 50) e.guardian_name = '보호자 성명은 50자 이내로 입력해 주세요.';
    if (!f.guardian_relation.trim()) e.guardian_relation = '보호자 관계를 입력해 주세요.';
    else if (f.guardian_relation.trim().length > 30) e.guardian_relation = '관계는 30자 이내로 입력해 주세요.';
    if (!f.guardian_phone.trim()) e.guardian_phone = '보호자 전화번호를 입력해 주세요.';
    else if (!isPhone(f.guardian_phone)) e.guardian_phone = '보호자 전화번호는 숫자 10~11자리로 입력해 주세요.';
  }
  return e;
}
