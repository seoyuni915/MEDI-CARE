import { request } from '@/lib/api';
import type {
  CheckupScan,
  Diagnosis,
  DiagnosisState,
  HealthCheckup,
  InsuranceInput,
  InsuranceList,
  PolicyScan,
} from './types';

// 보험 진단·추천 API — server/routes/insurance.js

export const fetchInsurances = () => request<InsuranceList>('/api/insurances', { auth: true });

export const createInsurance = (body: InsuranceInput) =>
  request<{ insurance_id: number }>('/api/insurances', { method: 'POST', body, auth: true });

export const updateInsurance = (id: number, body: InsuranceInput) =>
  request<{ insurance_id: number }>(`/api/insurances/${id}`, { method: 'PATCH', body, auth: true });

export const deleteInsurance = (id: number) =>
  request<{ insurance_id: number }>(`/api/insurances/${id}`, { method: 'DELETE', auth: true });

export const scanPolicy = (imageBase64: string) =>
  request<PolicyScan>('/api/insurances/scan', { method: 'POST', body: { image_base64: imageBase64 }, auth: true });

export const fetchLatestCheckup = () => request<HealthCheckup | null>('/api/health-checkups/latest', { auth: true });

export const saveCheckup = (body: Omit<HealthCheckup, 'checkup_id' | 'created_at'>) =>
  request<{ checkup_id: number }>('/api/health-checkups', { method: 'POST', body, auth: true });

export const scanCheckup = (imageBase64: string) =>
  request<CheckupScan>('/api/health-checkups/scan', { method: 'POST', body: { image_base64: imageBase64 }, auth: true });

export const fetchDiagnosis = () => request<DiagnosisState>('/api/insurances/diagnosis', { auth: true });

export const runDiagnosis = (body: { consent?: boolean; current_premium_override?: number }) =>
  request<Diagnosis>('/api/insurances/diagnose', { method: 'POST', body, auth: true });
