// 실비청구 타입 — server/routes/claims.js

export type ClaimStatus = 'REQ' | 'REV' | 'SUP' | 'COM'; // 접수 · 심사중 · 서류보완 · 지급완료
export type DocType = 'RECEIPT' | 'PRESCRIPTION' | 'DETAIL'; // 영수증 · 처방전 · 세부내역서

export interface ClaimDocument {
  type: DocType;
  url: string;
}

export interface Claim {
  claim_id: number;
  insurer_name: string | null;
  facility_name: string;
  claim_amount: number;
  claim_detail: string | null;
  claim_status: ClaimStatus;
  supplement_reason: string | null;
  is_masked: boolean;
  document_urls: ClaimDocument[];
  claimed_at: string; // 'YYYY-MM-DD HH:MM:SS'
}

export interface ClaimList {
  month_count: number;
  month_amount: number;
  supplement_count: number;
  items: Claim[];
}

export interface OcrResult {
  facility_name: string | null;
  claim_amount: number | null;
  claim_detail: string | null;
}

export interface ScanResult {
  masked: boolean;
  document: ClaimDocument | null;
  preview_base64: string | null;
  ocr?: OcrResult | null;
}

export interface CreateClaimResult {
  claim_id: number;
  claim_status: ClaimStatus;
  points_awarded: number;
}

// 화면에서 들고 있는 서류 (마스킹 미리보기 포함)
export interface AttachedDoc extends ClaimDocument {
  preview: string; // data URI
}

export interface ClaimDocumentPreview extends ClaimDocument {
  data_uri: string | null;
  missing?: boolean;
}

export interface ClaimDocumentsResponse {
  claim_id: number;
  facility_name: string;
  documents: ClaimDocumentPreview[];
}
