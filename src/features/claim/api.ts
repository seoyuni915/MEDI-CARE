import { request } from '@/lib/api';
import type {
  Claim,
  ClaimDocument,
  ClaimDocumentsResponse,
  ClaimList,
  CreateClaimResult,
  DocType,
  ScanResult,
} from './types';

// 실비청구 API — server/routes/claims.js

export const scanDocument = (type: DocType, imageBase64: string) =>
  request<ScanResult>('/api/claims/scan', { method: 'POST', body: { type, image_base64: imageBase64 }, auth: true });

// boxes: [ymin, xmin, ymax, xmax] 0~1000
export const maskDocument = (type: DocType, imageBase64: string, boxes: number[][]) =>
  request<ScanResult>('/api/claims/mask', {
    method: 'POST',
    body: { type, image_base64: imageBase64, boxes },
    auth: true,
  });

export const createClaim = (body: {
  insurer_name: string;
  facility_name: string;
  claim_amount: number;
  claim_detail: string;
  documents: ClaimDocument[];
}) => request<CreateClaimResult>('/api/claims', { method: 'POST', body, auth: true });

export const fetchClaims = () => request<ClaimList>('/api/claims', { auth: true });

export const fetchClaim = (id: number) => request<Claim>(`/api/claims/${id}`, { auth: true });

export const fetchClaimDocuments = (id: number) =>
  request<ClaimDocumentsResponse>(`/api/claims/${id}/documents`, { auth: true });

export const deleteUploadedDoc = (url: string) =>
  request<{ deleted: boolean; url: string }>('/api/claims/uploads', {
    method: 'DELETE',
    body: { url },
    auth: true,
  });

export const cancelClaim = (id: number) =>
  request<{ deleted: boolean; claim_id: number; points_reclaimed: number }>(
    `/api/claims/${id}`,
    {
      method: 'DELETE',
      auth: true,
    },
  );

export const addSupplementDocuments = (
  id: number,
  documents: ClaimDocument[],
  options?: {
    keep_document_urls?: string[];
    facility_name?: string;
    claim_amount?: number;
    claim_detail?: string;
  },
) =>
  request<{ claim_id: number; claim_status: string }>(`/api/claims/${id}/documents`, {
    method: 'PATCH',
    body: { documents, ...options },
    auth: true,
  });
