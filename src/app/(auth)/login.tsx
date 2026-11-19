import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { PillMark } from '@/components/Logo';
import { BackHeader, Checkbox, ErrorText, FieldLabel, Input, PrimaryButton, Screen } from '@/components/ui';
import { colors, sizes } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { ApiError, NetworkError, request } from '@/lib/api';
import { notify } from '@/lib/format';

// Figma 04 Login — A-03
export default function Login() {
  const { signIn, status, biometricSupported, unlockWithBiometrics } = useAuth();
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true); // A-03-2 기본값 켜짐
  const [focus, setFocus] = useState<'id' | 'pw' | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // 저장된 로그인이 있고 기기가 지원할 때만 생체인증 항목 표시 (A-03-6)
  const showBiometric = biometricSupported && status === 'locked';
  const canSubmit = loginId.trim().length > 0 && password.length > 0;

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/landing');
  };

  const handleLogin = async () => {
    if (!canSubmit || loading) return;
    setError('');
    setLoading(true);
    try {
      const { token } = await request<{ token: string }>('/api/auth/login', {
        method: 'POST',
        body: { login_id: loginId.trim(), password },
      });
      await signIn(token, remember); // 이동은 _layout.tsx의 네비게이션 가드가 처리
    } catch (err) {
      if (err instanceof NetworkError) setError('네트워크에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.');
      else if (err instanceof ApiError) setError(err.message); // A-03-3: 어느 항목이 틀렸는지 알리지 않음
      else setError('로그인하지 못했습니다.');
    } finally {
      setLoading(false);
    }
  };

  const handleBiometric = async () => {
    await unlockWithBiometrics(); // 성공 시 가드가 홈으로 이동
  };

  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <BackHeader title="로그인" sub="가입하신 아이디 또는 휴대폰 번호로 로그인하세요" onBack={handleBack} />

          <View style={styles.body}>
            <View style={styles.welcome}>
              <PillMark width={34} />
              <View style={{ flex: 1 }}>
                <Text style={styles.welcomeTitle}>다시 오신 것을 환영해요!</Text>
                <Text style={styles.welcomeSub}>자동 로그인을 켜두시면 다음부터 바로 들어와요</Text>
              </View>
            </View>

            <View style={styles.field}>
              <FieldLabel>아이디 또는 휴대폰 번호</FieldLabel>
              <Input
                value={loginId}
                onChangeText={(t) => {
                  setLoginId(t);
                  setError('');
                }}
                placeholder="010-1234-5678"
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="username"
                autoComplete="username"
                focused={focus === 'id'}
                onFocus={() => setFocus('id')}
                onBlur={() => setFocus(null)}
                accessibilityLabel="아이디 또는 휴대폰 번호"
              />
            </View>

            <View style={styles.field}>
              <FieldLabel>비밀번호</FieldLabel>
              <View>
                <Input
                  value={password}
                  onChangeText={(t) => {
                    setPassword(t);
                    setError('');
                  }}
                  placeholder="비밀번호를 입력하세요"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  textContentType="password"
                  autoComplete="current-password"
                  focused={focus === 'pw'}
                  onFocus={() => setFocus('pw')}
                  onBlur={() => setFocus(null)}
                  onSubmitEditing={handleLogin}
                  style={{ paddingRight: 84 }}
                  accessibilityLabel="비밀번호"
                />
                {/* A-03-4 보기/숨기기 */}
                <Pressable
                  onPress={() => setShowPassword((v) => !v)}
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
                  style={styles.showBtn}
                >
                  <Text style={styles.showText}>{showPassword ? '숨기기' : '보기'}</Text>
                </Pressable>
              </View>
            </View>

            <Checkbox checked={remember} onChange={setRemember} label="다음부터 자동 로그인" />

            <ErrorText>{error}</ErrorText>

            <PrimaryButton
              label="로그인하기"
              onPress={handleLogin}
              disabled={!canSubmit}
              loading={loading}
              style={{ marginTop: 16 }}
            />

            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>더 쉬운 간편 로그인</Text>
              <View style={styles.dividerLine} />
            </View>

            {/* A-03-5: 버튼만 표시, 동작은 후순위 (오픈 이슈 1) */}
            <Pressable
              onPress={() => notify('카카오 로그인은 준비 중입니다.')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.kakao, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.kakaoText}>카카오톡으로 1초 만에 시작하기</Text>
            </Pressable>

            {showBiometric ? (
              <Pressable
                onPress={handleBiometric}
                accessibilityRole="button"
                style={({ pressed }) => [styles.bio, pressed && { opacity: 0.85 }]}
              >
                <Text style={styles.bioText}>지문 · 얼굴 인식으로 로그인</Text>
              </Pressable>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 32 },
  body: { paddingHorizontal: sizes.gutter, paddingTop: 12 },
  welcome: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderRadius: 18,
    backgroundColor: colors.tealSoft,
    marginBottom: 24,
  },
  welcomeTitle: { fontSize: 17, fontWeight: '700', color: colors.ink },
  welcomeSub: { marginTop: 4, fontSize: 16, color: colors.tealDark },
  field: { marginBottom: 20 },
  showBtn: {
    position: 'absolute',
    right: 4,
    top: 3,
    height: 48,
    minWidth: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  showText: { fontSize: 16, fontWeight: '700', color: colors.ink4 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 40, marginBottom: 20 },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.line },
  dividerText: { fontSize: 16, fontWeight: '700', color: colors.ink4 },
  kakao: {
    height: 56,
    borderRadius: sizes.radius,
    backgroundColor: colors.kakao,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kakaoText: { fontSize: 17, fontWeight: '700', color: colors.ink },
  bio: {
    marginTop: 12,
    height: 56,
    borderRadius: sizes.radius,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.field,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bioText: { fontSize: 17, fontWeight: '700', color: colors.ink3 },
});
