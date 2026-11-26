import type { ClaimStatus, DocType } from './types';

// 보험사 드롭다운 (PRD 7.4 #24)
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

export const DOC_TYPE_LABEL: Record<DocType, string> = {
  RECEIPT: '진료비 · 약제비 영수증',
  PRESCRIPTION: '처방전',
  DETAIL: '진료비 세부내역서',
};

// 상태 배지 (Figma 13). REQ는 Figma에 없어 회색 "접수 완료"로 임시 표시 (PRD #3)
export const STATUS_BADGE: Record<ClaimStatus, { label: string; bg: string; fg: string }> = {
  REQ: { label: '접수 완료', bg: '#eef1f5', fg: '#475569' },
  REV: { label: '심사 중', bg: '#fdf3d0', fg: '#b45309' },
  SUP: { label: '! 서류 보완 필요', bg: '#fde2e2', fg: '#c53030' },
  COM: { label: '지급 완료', bg: '#e6f0ff', fg: '#2563eb' },
};

export const claimColors = {
  red: '#c9382f',
  redSoft: '#fdf0f0',
  redLine: '#f1a7a7',
  warnBg: '#fdf6ec',
  warnLine: '#f5dcb4',
  warnTitle: '#9a4a12',
  warnText: '#c2610c',
  num1Bg: '#e8f1ff',
  num1Fg: '#3b6fd8',
  num2Bg: '#f1e8ff',
  num2Fg: '#7c3aed',
};

export const formatWon = (n: number) => `₩ ${n.toLocaleString('ko-KR')}`;

// '2026-10-14 10:00:00' → '2026.10.14'
export const formatClaimDate = (v: string) => v.slice(0, 10).replace(/-/g, '.');
