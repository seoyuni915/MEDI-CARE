import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Logo from '@/components/Logo';
import { PrimaryButton, Screen } from '@/components/ui';
import { colors, sizes } from '@/constants/theme';

// Figma 02 Landing — A-01-3: 회원가입·로그인 두 버튼만
export default function Landing() {
  return (
    <Screen background={colors.bgMint}>
      <View style={styles.top}>
        <Logo size={168} titleSize={20} />
      </View>

      <View style={styles.sheet}>
        <View style={styles.handle} />
        <Text style={styles.title}>건강 관리, 이제 한 곳에서</Text>
        <Text style={styles.sub}>식단·복약부터 실비·보험까지</Text>
        <Text style={styles.desc}>매일의 건강 루틴을 가장 간편하게 시작해요.</Text>

        <View style={styles.buttons}>
          <PrimaryButton label="회원가입 시작하기" onPress={() => router.push('/signup')} />
          <Pressable
            onPress={() => router.push('/login')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.secondary, pressed && { opacity: 0.85 }]}
          >
            <Text style={styles.secondaryText}>이미 계정이 있나요? 로그인</Text>
          </Pressable>
        </View>

        <Text style={styles.terms}>시작하면 이용약관 및 개인정보 처리방침에 동의하게 됩니다.</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 20 },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 40,
    borderTopRightRadius: 40,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.line,
    paddingHorizontal: sizes.gutter,
    paddingTop: 14,
    paddingBottom: 28,
    alignItems: 'center',
  },
  handle: { width: 52, height: 5, borderRadius: 3, backgroundColor: colors.line, marginBottom: 24 },
  title: { fontSize: 22, fontWeight: '700', color: colors.ink },
  sub: { marginTop: 8, fontSize: 16, fontWeight: '700', color: colors.teal },
  desc: { marginTop: 6, fontSize: 16, color: colors.ink4, textAlign: 'center' },
  buttons: { alignSelf: 'stretch', gap: 14, marginTop: 36 },
  secondary: {
    height: 56,
    borderRadius: sizes.radius,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.field,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { fontSize: 17, fontWeight: '700', color: colors.ink3 },
  terms: { marginTop: 36, fontSize: 14, color: colors.muted, textAlign: 'center' },
});
