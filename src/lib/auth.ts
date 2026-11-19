import type { EmergencyInfo } from '../../types/database';
import { deleteItem, getItem, setItem } from './storage';

// 토큰 저장·삭제 (A-03-2 로그인 유지, A-03-7 로그아웃) + 응급수첩 오프라인 캐시 (E-01-6)

const TOKEN_KEY = 'medicare.token';
const EMERGENCY_KEY = 'medicare.emergency';

export const getStoredToken = () => getItem(TOKEN_KEY);
export const saveToken = (token: string) => setItem(TOKEN_KEY, token);
export const clearToken = () => deleteItem(TOKEN_KEY);

export async function getCachedEmergency(): Promise<EmergencyInfo | null> {
  const raw = await getItem(EMERGENCY_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as EmergencyInfo;
  } catch {
    return null;
  }
}

export const saveEmergencyCache = (info: EmergencyInfo) => setItem(EMERGENCY_KEY, JSON.stringify(info));
export const clearEmergencyCache = () => deleteItem(EMERGENCY_KEY);
