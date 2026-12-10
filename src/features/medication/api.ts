import type { PublicUser } from '../../../types/database';
import { request } from '@/lib/api';
import type {
  AllergyCheckResult,
  BatchDoseLogResult,
  DoseLog,
  DrugInfo,
  DrugSuggestion,
  MedicationItem,
  MedicationMemoItem,
  OcrResult,
  RegMethod,
  VerifyResult,
} from './types';

// 복약 API — server/routes/medication.js
export const fetchMe = () => request<PublicUser>('/api/users/me', { auth: true });

export const fetchMedications = () =>
  request<MedicationItem[]>('/api/medications', { auth: true });

export const fetchMonthLogs = (month: string) =>
  request<DoseLog[]>(`/api/medications/logs?month=${encodeURIComponent(month)}`, {
    auth: true,
  });

export const fetchMedicationMemos = () =>
  request<MedicationMemoItem[]>('/api/medications/memos', { auth: true });

export const fetchDrugInfo = (medicationId: number) =>
  request<DrugInfo | null>(`/api/medications/${medicationId}/info`, { auth: true });

export const searchDrugs = (query: string) =>
  request<DrugInfo[]>(
    `/api/medications/search?q=${encodeURIComponent(query.trim())}`,
    { auth: true },
  );

export const suggestDrugs = (query: string) =>
  request<DrugSuggestion[]>(
    `/api/medications/suggest?q=${encodeURIComponent(query.trim())}`,
    { auth: true },
  );

export const createMedication = (body: {
  drug_name: string;
  dose_time: string;
  reg_method: RegMethod;
  start_date: string;
  duration_days: number;
}) =>
  request<MedicationItem>('/api/medications', { method: 'POST', body, auth: true });

export const updateMedication = (
  medicationId: number,
  body: {
    drug_name: string;
    dose_time: string;
    start_date: string;
    duration_days: number;
  },
) =>
  request<MedicationItem>(`/api/medications/${medicationId}`, {
    method: 'PATCH',
    body,
    auth: true,
  });

export const checkDrugAllergy = (drugNames: string[]) =>
  request<AllergyCheckResult>('/api/medications/allergy-check', {
    method: 'POST',
    body: { drug_names: drugNames },
    auth: true,
  });

export const deleteMedication = (medicationId: number) =>
  request<{ deleted: boolean; medication_id: number }>(
    `/api/medications/${medicationId}`,
    { method: 'DELETE', auth: true },
  );

export const requestOcr = (imageBase64: string) =>
  request<OcrResult>('/api/medications/ocr', {
    method: 'POST',
    body: { image_base64: imageBase64 },
    auth: true,
  });

export const requestQr = (qrData: string) =>
  request<OcrResult>('/api/medications/qr', {
    method: 'POST',
    body: { qr_data: qrData },
    auth: true,
  });

export const verifyPill = (medicationId: number, imageBase64: string) =>
  request<VerifyResult>(`/api/medications/${medicationId}/verify`, {
    method: 'POST',
    body: { image_base64: imageBase64 },
    auth: true,
  });

export const verifyPillsBatch = (medicationIds: number[], imageBase64: string) =>
  request<VerifyResult>('/api/medications/verify-batch', {
    method: 'POST',
    body: { medication_ids: medicationIds, image_base64: imageBase64 },
    auth: true,
  });

export const logDose = (medicationId: number, doseToken: string) =>
  request<DoseLog>(`/api/medications/${medicationId}/logs`, {
    method: 'POST',
    body: { dose_token: doseToken },
    auth: true,
  });

export const logDoseBatch = (doseToken: string) =>
  request<BatchDoseLogResult>('/api/medications/logs-batch', {
    method: 'POST',
    body: { dose_token: doseToken },
    auth: true,
  });

export const saveMemo = (logId: number, memo: string) =>
  request<{ med_log_id: number; discomfort_memo: string }>(
    `/api/medications/logs/${logId}/memo`,
    {
      method: 'POST',
      body: { memo },
      auth: true,
    },
  );
