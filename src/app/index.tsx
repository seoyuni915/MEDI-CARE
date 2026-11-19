import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Logo from '@/components/Logo';
import { Screen } from '@/components/ui';
import { colors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';

// Figma 01 Splash — A-01-1, A-01-2
const MIN_SPLASH_MS = 1200;

export default function Splash() {
  const { status, unlockWithBiometrics } = useAuth();
  const [minElapsed, setMinElapsed] = useState(false);
  const routed = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => setMinElapsed(true), MIN_SPLASH_MS);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!minElapsed || status === 'loading' || routed.current) return;
    routed.current = true;

    if (status === 'signedIn') {
      router.replace('/home');
    } else if (status === 'locked') {
      // 재실행 시 생체인증으로 잠금 해제 (A-03-6). 실패·취소하면 로그인 화면
      unlockWithBiometrics().then((ok) => router.replace(ok ? '/home' : '/login'));
    } else {
      router.replace('/landing');
    }
  }, [minElapsed, status, unlockWithBiometrics]);

  return (
    <Screen background={colors.bgMint}>
      <View style={styles.center}>
        <Logo size={192} titleSize={24} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
