import type { Medication, MediLog } from '../../../types/database';

// GET /api/medications — 처방약 + 가장 최근 복약 기록(부작용 메모용)
export interface MedicationItem extends Medication {
  start_date: string | null; // 복용 시작일 'YYYY-MM-DD' (NULL이면 제한 없음)
  end_date: string | null; // 복용 종료일 'YYYY-MM-DD' (NULL이면 제한 없음)
  last_log_id: number | null;
  last_dosed_at: string | null;
  last_memo?: string | null;
}

export interface MedicationMemoItem {
  med_log_id: number;
  medication_id: number;
  drug_name: string;
  dose_time: string;
  discomfort_memo: string;
  dosed_at: string;
}

export type DoseLog = MediLog;

// 식약처 의약품개요정보(e약은요) · 의약품 제품 허가정보에서 가져온 약 정보
export interface DrugInfo {
  item_name: string | null;
  entp_name?: string | null; // 제조/판매사
  item_image?: string | null; // 낱알 이미지 URL
  etc_otc?: string | null; // 전문의약품 / 일반의약품
  source?: string | null; // 식약처 e약은요 / 식약처 허가정보
  ingredients?: string | null; // 주성분
  chart?: string | null; // 성상(모양·색상·제형)
  efcy: string | null; // 효능
  use_method: string | null; // 사용법
  atpn_warn: string | null; // 주의사항 경고
  atpn: string | null; // 주의사항
  intrc: string | null; // 상호작용 (병용금기)
  se: string | null; // 부작용
}

export interface VerifyResult {
  matched: boolean;
  match_rate: number;
  dose_token: string | null;
  reason?: string | null;
  expected_count?: number;
  detected_count?: number | null;
  detected_drug?: string | null;
}

export interface BatchDoseLogResult {
  logged_ids: number[];
  logged_count: number;
  total_earned_points: number;
  dosed_at: string;
}

export interface AllergyWarningItem {
  drug_name: string;
  matched_allergies: string[];
  matched_terms: string[];
  ingredients?: string | null;
}

export interface AllergyCheckResult {
  allergy: string | null;
  warnings: AllergyWarningItem[];
}

export interface DrugSuggestion {
  item_name: string | null;
  entp_name?: string | null;
  item_image?: string | null;
  etc_otc?: string | null;
  ingredients?: string | null;
  source?: string | null;
}

export interface OcrDrugItem {
  drug_name: string;
  days?: number | null;
  count?: number | null;
}

export interface OcrResult {
  drug_name: string | null;
  items?: OcrDrugItem[];
}

export type RegMethod = 'OCR' | 'QR' | 'MANUAL';

// 일정 카드 상태 (M-01-4, M-01-11)
export type DoseStatus = 'taken' | 'now' | 'upcoming' | 'missed';

export interface ScheduleItem {
  medication: MedicationItem;
  status: DoseStatus;
  log: DoseLog | null;
}

// 달력 점 (M-01-10)
export type DayDot = 'none' | 'missed' | 'partial' | 'all';
