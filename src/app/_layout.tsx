import { useEffect } from 'react';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { DialogHost } from '@/components/DialogHost';

// 네비게이션 가드: 토큰 없으면 (auth)로, 있으면 (tabs)로 (PRD 5.3)
function RootNavigator() {
  const { status } = useAuth();
  const segments = useSegments();

  useEffect(() => {
    if (status === 'loading' || status === 'locked') return; // 스플래시·로그인 화면이 처리
    const group = segments[0];
    const inAuth = group === '(auth)';
    const inApp =
      group === '(tabs)' ||
      group === 'mypage' ||
      group === 'profile-edit' ||
      group === 'rewards' ||
      group === 'emergency' ||
      group === 'health-profile' ||
      group === 'health-report' ||
      group === 'medication-add' ||
      group === 'medication-scan' ||
      group === 'medication-memo' ||
      group === 'claim-supplement' ||
      group === 'insurance-my' ||
      group === 'insurance-my-edit' ||
      group === 'insurance-checkup';

    if (status === 'signedIn' && inAuth) router.replace('/home');
    if (status === 'signedOut' && inApp) router.replace('/landing');
  }, [status, segments]);

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="mypage" />
      <Stack.Screen name="profile-edit" />
      <Stack.Screen name="rewards" />
      <Stack.Screen name="emergency" />
      <Stack.Screen name="health-profile" />
      <Stack.Screen name="health-report/[id]" />
      <Stack.Screen name="medication-add" />
      <Stack.Screen name="medication-scan" />
      <Stack.Screen name="medication-memo" />
      <Stack.Screen name="claim-supplement" />
      <Stack.Screen name="insurance-my" />
      <Stack.Screen name="insurance-my-edit" />
      <Stack.Screen name="insurance-checkup" />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <RootNavigator />
      <DialogHost />
    </AuthProvider>
  );
}
