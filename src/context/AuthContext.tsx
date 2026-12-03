import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { EmergencyInfo, PublicUser } from '../../types/database';
import { ApiError, request, setAccessToken, setUnauthorizedHandler } from '@/lib/api';
import { clearEmergencyCache, clearToken, getStoredToken, saveEmergencyCache, saveToken } from '@/lib/auth';
import { cancelAllDoseReminders } from '@/features/medication/notifications';

// loading: 저장된 토큰 확인 중
// locked: 유효한 토큰이 있으나 생체인증 잠금 해제 대기 (A-03-6)
// signedIn / signedOut
export type AuthStatus = 'loading' | 'locked' | 'signedIn' | 'signedOut';

interface AuthContextValue {
  status: AuthStatus;
  biometricSupported: boolean;
  signIn: (token: string, remember: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  unlockWithBiometrics: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function checkBiometricSupport(): Promise<boolean> {
  return false;
}

// 로그인 직후 응급수첩 정보를 기기에 미리 저장 (E-01-6)
async function prefetchEmergency() {
  try {
    const info = await request<EmergencyInfo>('/api/users/me/emergency', { auth: true });
    await saveEmergencyCache(info);
  } catch {
    // 실패해도 로그인 흐름은 계속 진행
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [biometricSupported, setBiometricSupported] = useState(false);

  const signOut = useCallback(async () => {
    setAccessToken(null);
    await Promise.all([clearToken(), clearEmergencyCache(), cancelAllDoseReminders()]);
    setStatus('signedOut');
  }, []);

  // 앱 시작 시 저장된 토큰 확인 (A-01-2)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supported = await checkBiometricSupport();
      const token = await getStoredToken();
      if (cancelled) return;
      setBiometricSupported(supported);

      if (!token) {
        await Promise.all([clearEmergencyCache(), cancelAllDoseReminders()]);
        if (!cancelled) setStatus('signedOut');
        return;
      }

      setAccessToken(token);
      try {
        await request<PublicUser>('/api/users/me', { auth: true });
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          // 만료·무효 토큰 → 로그인 화면
          setAccessToken(null);
          await Promise.all([clearToken(), clearEmergencyCache(), cancelAllDoseReminders()]);
          if (!cancelled) setStatus('signedOut');
          return;
        }
        // 네트워크 오류: 저장된 로그인을 유지 (오프라인에서도 응급수첩 캐시 열람)
      }
      if (cancelled) return;
      setStatus(supported ? 'locked' : 'signedIn');
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 인증이 필요한 API가 401을 받으면 로그아웃
  useEffect(() => {
    setUnauthorizedHandler(() => {
      void signOut();
    });
    return () => setUnauthorizedHandler(null);
  }, [signOut]);

  const signIn = useCallback(async (token: string, remember: boolean) => {
    setAccessToken(token);
    // 로그인 유지(A-03-2): 켜면 기기에 저장, 끄면 이번 실행 동안만 메모리에 보관
    if (remember) await saveToken(token);
    else await clearToken();
    await prefetchEmergency();
    setStatus('signedIn');
  }, []);

  const unlockWithBiometrics = useCallback(async () => {
    return false;
  }, []);

  const value = useMemo(
    () => ({ status, biometricSupported, signIn, signOut, unlockWithBiometrics }),
    [status, biometricSupported, signIn, signOut, unlockWithBiometrics],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth는 AuthProvider 안에서만 사용할 수 있습니다.');
  return ctx;
}
