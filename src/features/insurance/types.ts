// 보험 진단·추천 타입 — server/routes/insurance.js

export interface UserInsurance {
  insurance_id: number;
  insurer_name: string;
  product_name: string;
  coverages: string[];
  monthly_premium: number;
  is_active: boolean;
  updated_at?: string;
}

export interface InsuranceList {
  items: UserInsurance[];
  active_count: number;
  current_premium: number;
}

export interface InsuranceInput {
  insurer_name: string;
  product_name: string;
  coverages: string[];
  monthly_premium: number;
  is_active: boolean;
}

export interface PolicyScan {
  recognized: boolean;
  insurer_name?: string | null;
  product_name?: string | null;
  monthly_premium?: number | null;
  coverages?: string[];
}

export interface HealthCheckup {
  checkup_id?: number;
  checkup_date: string | null;
  blood_pressure: string | null;
  fasting_blood_sugar: number | null;
  total_cholesterol: number | null;
  ast_alt: string | null;
  bmi: number | null;
  overall_opinion: string | null;
  risk_factors: string[];
  created_at?: string;
}

export interface CheckupScan extends Partial<HealthCheckup> {
  recognized: boolean;
}

export interface OverItem {
  title: string;
  description: string;
  saving_amount?: number;
}
export interface GapItem {
  title: string;
  description: string;
  priority?: 'HIGH' | 'MEDIUM' | 'LOW';
}
export interface AdequateItem {
  title: string;
  description: string;
}

export type TagType = 'DANGER' | 'INFO' | 'NEUTRAL';

export interface RecommendedProduct {
  product_id: number;
  insurer_name: string;
  product_name: string;
  category: string;
  base_monthly_premium: number;
  coverages: string[];
  target_tags: string[];
  summary: string | null;
  discount_benefits: string[];
  external_url: string | null;
  match_score: number;
  tag_type: TagType;
  curation_tag: string;
  ai_reason: string;
  is_discount_eligible: boolean;
  discount_reason: string | null;
  is_top: boolean;
}

export interface Diagnosis {
  diagnosis_id: number;
  diagnosed_at: string;
  current_premium: number;
  saving_amount: number;
  recommended_premium: number;
  score: number | null;
  summary: string;
  analysis_basis: string;
  primary_gap_keyword: string | null;
  adherence_rate: number | null;
  insurance_count: number | null;
  source: 'AI' | 'RULE' | null;
  over_coverage_items: OverItem[];
  coverage_gap_items: GapItem[];
  adequate_coverage_items: AdequateItem[];
  products: RecommendedProduct[];
}

export interface DiagnosisState {
  insurance_count: number;
  current_premium: number;
  has_checkup: boolean;
  diagnosis: Diagnosis | null;
}
