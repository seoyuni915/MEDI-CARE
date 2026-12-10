import type { HealthMetricType, WidgetId } from '../../../types/database';

export interface WidgetMeta {
  id: WidgetId;
  metricType: HealthMetricType;
  title: string;
  sheetTitle: string;
  sheetSub: string;
  rewardText?: string;
}

export const WIDGET_CATALOG: WidgetMeta[] = [
  {
    id: 'blood_sugar',
    metricType: 'BLOOD_SUGAR',
    title: '공복 혈당 (CGM 연동)',
    sheetTitle: '공복 · 식후 혈당 기록 (CGM 연동)',
    sheetSub: '당뇨 관리 필수 · 공복/식후 혈당 기록',
  },
  {
    id: 'blood_pressure',
    metricType: 'BLOOD_PRESSURE',
    title: '혈압 (수축/이완)',
    sheetTitle: '수축기 · 이완기 혈압 기록',
    sheetSub: '고혈압 관리 필수 · 수축기/이완기 혈압 기록',
  },
  {
    id: 'water',
    metricType: 'WATER',
    title: '오늘 수분 섭취',
    sheetTitle: '오늘 수분 섭취 (하루 8잔)',
    sheetSub: '원탭으로 간편하게 수분 섭취 체크',
  },
  {
    id: 'condition',
    metricType: 'CONDITION',
    title: '복약 후 컨디션',
    sheetTitle: '복약 후 컨디션 · 속쓰림 체크',
    sheetSub: '소화불량·어지러움 등 일일 증상 메모 (+10P)',
    rewardText: '+10P',
  },
  {
    id: 'weight_bmi',
    metricType: 'WEIGHT',
    title: '체중 · BMI 변화',
    sheetTitle: '체중 · 체질량지수(BMI) 변화',
    sheetSub: '인바디 건강리포트 체성분 그래프 자동 연동',
  },
  {
    id: 'steps',
    metricType: 'STEPS',
    title: '오늘 걸음 수 · 운동',
    sheetTitle: '오늘 걸음 수 · 유산소 운동 시간',
    sheetSub: '하루 6,000보 걷기 미션 연동 (+10P)',
    rewardText: '+10P',
  },
];

export const DEFAULT_ACTIVE_WIDGETS: WidgetId[] = [
  'blood_sugar',
  'blood_pressure',
  'water',
];

export interface MealPreset {
  label: string;
  kcal: number;
  nutrition: string;
  meals: ('아침' | '점심' | '저녁')[];
}

export const MEAL_PRESETS: MealPreset[] = [
  { label: '잡곡밥·된장국', kcal: 420, nutrition: '탄 62g · 단 16g · 지 9g', meals: ['아침', '저녁'] },
  { label: '생선구이 백반', kcal: 700, nutrition: '탄 78g · 단 34g · 지 22g', meals: ['점심', '저녁'] },
  { label: '현미밥·미역국·계란말이', kcal: 510, nutrition: '탄 68g · 단 22g · 지 14g', meals: ['아침', '저녁'] },
  { label: '닭가슴살 샐러드·고구마', kcal: 380, nutrition: '탄 44g · 단 32g · 지 7g', meals: ['아침', '점심', '저녁'] },
  { label: '두부조림·나물정식', kcal: 480, nutrition: '탄 58g · 단 24g · 지 13g', meals: ['점심', '저녁'] },
  { label: '소고기 야채죽', kcal: 360, nutrition: '탄 55g · 단 18g · 지 6g', meals: ['아침', '저녁'] },
  { label: '순두부찌개·공기밥', kcal: 580, nutrition: '탄 66g · 단 26g · 지 19g', meals: ['점심', '저녁'] },
  { label: '그릭요거트·견과류·사과', kcal: 240, nutrition: '탄 28g · 단 11g · 지 9g', meals: ['아침'] },
];

export const CONDITION_TAGS = [
  '컨디션 양호',
  '속쓰림',
  '소화불량',
  '어지러움',
  '졸림·피로',
  '두통',
];

export function formatYearMonth(dateStr?: string | null): string {
  if (!dateStr) return '2026.10';
  const m = /^(\d{4})-(\d{2})/.exec(dateStr);
  if (!m) return dateStr.slice(0, 7).replace('-', '.');
  return `${m[1]}.${m[2]}`;
}

export function getScoreSubtitle(score: number, delta?: number | null): string {
  const balance = score >= 80 ? '대사 균형 양호' : score >= 65 ? '대사 균형 보통' : '대사 관리 필요';
  if (delta === null || delta === undefined) return balance;
  if (delta > 0) return `지난달 대비 +${delta}점 상승 · ${balance}`;
  if (delta < 0) return `지난달 대비 ${delta}점 변동 · ${balance}`;
  return `지난달과 동일 · ${balance}`;
}

export interface BarEval {
  label: string;
  color: string;
  percent: number; // 0~100 (표준이하 0~34%, 표준 34~68%, 표준이상 68~100%)
}

export function getStandardWeight(
  heightCm = 165,
  gender?: 'M' | 'F' | null,
): number {
  const h = (heightCm >= 100 && heightCm <= 250 ? heightCm : 165) / 100;
  const bmiFactor = gender === 'M' ? 22 : gender === 'F' ? 21 : 21.5;
  return h * h * bmiFactor;
}

// Mifflin-St Jeor 기반 하루 권장 섭취 칼로리 (성별 · 만 나이 · 키 · 체중 반영, 50kcal 반올림)
export function computeRecommendedKcal({
  heightCm,
  weight,
  age,
  gender,
}: {
  heightCm: number;
  weight?: number | null;
  age?: number | null;
  gender?: 'M' | 'F' | null;
}): number {
  const stdWeight = getStandardWeight(heightCm, gender);
  const w = weight && weight >= 20 && weight <= 300 ? weight : stdWeight;
  const effectiveAge =
    age !== null && age !== undefined && age >= 0 && age <= 130 ? age : 60;
  const sexOffset = gender === 'M' ? 5 : gender === 'F' ? -161 : -78;
  const bmr = 10 * w + 6.25 * heightCm - 5 * effectiveAge + sexOffset;
  const tdee = bmr * 1.375; // 시니어·성인 가벼운 일상 활동 계수
  const rounded = Math.round(tdee / 50) * 50;
  return Math.max(1100, Math.min(4000, rounded));
}

function ratioToBarPercent(ratio: number, low: number, high: number): number {
  if (ratio < low) {
    const t = Math.max(0, Math.min(1, (ratio - (low - 30)) / 30));
    return Math.round(12 + t * 20); // 12 ~ 32%
  }
  if (ratio <= high) {
    const t = (ratio - low) / (high - low);
    return Math.round(36 + t * 30); // 36 ~ 66%
  }
  const t = Math.max(0, Math.min(1, (ratio - high) / 40));
  return Math.round(70 + t * 25); // 70 ~ 95%
}

export function evalWeight(
  kg: number,
  heightCm = 165,
  gender?: 'M' | 'F' | null,
): BarEval {
  const std = getStandardWeight(heightCm, gender);
  const ratio = (kg / std) * 100;
  const percent = ratioToBarPercent(ratio, 85, 115);
  if (ratio < 85) return { label: '표준이하', color: '#3B82F6', percent };
  if (ratio <= 115) return { label: '표준', color: '#14806C', percent };
  if (ratio <= 125) return { label: '경계', color: '#F59E0B', percent };
  return { label: '표준이상', color: '#DC2626', percent };
}

export function evalMuscle(
  kg: number,
  heightCm = 165,
  gender?: 'M' | 'F' | null,
): BarEval {
  const std = getStandardWeight(heightCm, gender) * 0.4;
  const ratio = (kg / std) * 100;
  const percent = ratioToBarPercent(ratio, 90, 110);
  if (ratio < 90) return { label: '표준이하', color: '#F59E0B', percent };
  if (ratio <= 110) return { label: '표준', color: '#14806C', percent };
  return { label: '우수', color: '#14806C', percent };
}

export function evalBodyFat(
  kg: number,
  heightCm = 165,
  gender?: 'M' | 'F' | null,
): BarEval {
  const std = getStandardWeight(heightCm, gender) * 0.22;
  const ratio = (kg / std) * 100;
  const percent = ratioToBarPercent(ratio, 80, 130);
  if (ratio < 80) return { label: '표준이하', color: '#3B82F6', percent };
  if (ratio <= 130) return { label: '표준', color: '#14806C', percent };
  if (ratio <= 160) return { label: '경계', color: '#F59E0B', percent };
  return { label: '표준이상', color: '#DC2626', percent };
}

export function evalBmi(bmi: number): BarEval {
  if (bmi < 18.5) return { label: '저체중', color: '#3B82F6', percent: 32 };
  if (bmi < 23) return { label: '정상', color: '#14806C', percent: 56 };
  if (bmi < 25) return { label: '과체중', color: '#F59E0B', percent: 74 };
  return { label: '비만주의', color: '#DC2626', percent: 88 };
}

export function evalHba1c(val: number): BarEval {
  if (val < 5.7) return { label: '정상', color: '#14806C', percent: 45 };
  if (val <= 6.4) return { label: '주의관리', color: '#F59E0B', percent: 70 };
  return { label: '집중관리', color: '#DC2626', percent: 90 };
}

export function evalAdherence(val: number): BarEval {
  const clamped = Math.max(5, Math.min(100, val));
  if (val >= 90) return { label: '매우 우수', color: '#2563EB', percent: clamped };
  if (val >= 75) return { label: '양호', color: '#14806C', percent: clamped };
  return { label: '관리필요', color: '#F59E0B', percent: clamped };
}
