import type { TagType } from './types';

// 보험사 드롭다운 (실비와 같은 8개, 7.3 #2)
export const INSURERS = [
  '삼성화재',
  '현대해상',
  'DB손해보험',
  'KB손해보험',
  '메리츠화재',
  '한화손해보험',
  '흥국화재',
  '농협손해보험',
] as const;

// 보장 특약 프리셋 (7.3 #2 예시 + 60대 핵심 보장, 7.4 #21). 직접 입력도 가능.
export const COVERAGE_PRESETS = [
  '실손의료비',
  '암진단비',
  '뇌혈관질환진단비',
  '허혈성심장질환진단비',
  '질병수술비',
  '상해수술비',
  '질병입원일당',
  '간병인지원',
  '노인성질환(치매)진단비',
  '상해입원',
  '질병통원',
  '도수치료',
  'MRI/CT',
  '비급여주사',
];

// 진단 연계 칩 색 (7.3 #15)
export const TAG_STYLE: Record<TagType, { bg: string; fg: string }> = {
  DANGER: { bg: '#fde2e2', fg: '#c53030' },
  INFO: { bg: '#e6f0ff', fg: '#2563eb' },
  NEUTRAL: { bg: '#eef1f5', fg: '#475569' },
};
export const tagStyle = (t: string | undefined) => TAG_STYLE[(t as TagType) ?? 'INFO'] ?? TAG_STYLE.INFO;

// 진단 항목 카드 (Figma 14)
export const insColors = {
  navy: '#1e2638',
  navyChip: '#3f9a8b',
  mintText: '#7ee0cc',
  overBg: '#fdf3d0',
  overFg: '#b45309',
  gapBg: '#fde2e2',
  gapFg: '#c53030',
  gapCard: '#fdf0f0',
  gapLine: '#f1a7a7',
  okBg: '#e4f6f2',
  okFg: '#0f766e',
};

export const formatWonText = (n: number) => `${n.toLocaleString('ko-KR')}원`;

// '2026-11-25 10:00:00' → '2026.11.25'
export const formatDate = (v: string) => v.slice(0, 10).replace(/-/g, '.');

// 동의 안내 (7.3 #20, 7.4 #28)
export const CONSENT_LABEL = '[필수] AI 맞춤형 보험 분석을 위한 민감정보(건강·복약) 처리 및 비식별 AI 전송 동의';
export const CONSENT_TEXT =
  '진단 실행 시 보유 보험 내역, 건강검진 주요 수치, 최근 1년 복약 요약 정보가 분석 목적으로 외부 AI 엔진(Google Gemini)에 전달됩니다. 이름·전화번호·생년월일 등 개인 식별 정보(PII)는 완전히 제거(비식별화)된 상태로만 전송됩니다.';

// 전화영업 차단 안내 (7.3 #17)
export const TM_TEXT =
  'MEDI:CARE는 고객님의 연락처를 보험사나 설계사에게 절대 전달하지 않습니다. 원하실 때 공식 다이렉트 페이지에서 직접 확인하실 수 있습니다.';

// 상품 안내 (7.4 #29)
export const PRODUCT_NOTICE = '본 상품 구성 및 보험료는 60대 표준 시뮬레이션 예시입니다. 실제 가입 시 연령·병력에 따라 달라질 수 있습니다.';
