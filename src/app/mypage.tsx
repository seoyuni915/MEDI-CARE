import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import type { PublicUser } from '../../types/database';
import { BackHeader, Screen } from '@/components/ui';
import { colors, sizes } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { request } from '@/lib/api';
import { manAge } from '@/lib/format';

const LOGOUT_ICON_SVG =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="%23DC2626" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';

// Figma 17 MyPage — 응급수첩 진입(E-01-5), 신체정보 수정, 로그아웃(A-03-7)
export default function MyPage() {
  const { signOut } = useAuth();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useFocusEffect(
    useCallback(() => {
      request<PublicUser>('/api/users/me', { auth: true })
        .then(setUser)
        .catch(() => {});
    }, []),
  );

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/home');
  };

  const handleConfirmLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      setLogoutModalOpen(false);
      await signOut(); // 가드가 랜딩으로 이동
    } finally {
      setLoggingOut(false);
    }
  };

  const age = user ? manAge(user.birth_date) : null;

  return (
    <Screen>
      <BackHeader
        title="마이페이지"
        sub="내 정보·응급수첩 설정을 관리해요"
        onBack={handleBack}
      />
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.profile}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {user?.name?.slice(0, 1) ?? ''}
            </Text>
          </View>
          <Text style={styles.profileName}>
            {user
              ? `${user.name} 님${age !== null ? ` (${age}세)` : ''}`
              : ' '}
          </Text>
        </View>

        <Text style={styles.section}>연동 및 설정</Text>

        <Pressable
          onPress={() => router.push('/emergency')}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.item,
            styles.itemLg,
            pressed && { opacity: 0.85 },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.itemTitle}>🚨 비상 응급 수첩(디지털 수첩)</Text>
            <Text style={styles.itemSub}>
              응급 시 의료진에게 보여줄 기저질환·알러지 정보
            </Text>
          </View>
          <Text style={styles.chev}>›</Text>
        </Pressable>

        <Pressable
          onPress={() => router.push('/health-profile')}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.item,
            styles.itemLg,
            pressed && { opacity: 0.85 },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.itemTitle}>📏 내 신체 정보 설정</Text>
            <Text style={styles.itemSub}>
              {user?.height_cm
                ? `현재 등록 신장 ${user.height_cm}cm · 체중·목표 칼로리 수정`
                : '키·몸무게를 등록하면 맞춤 표준 점수를 계산해요'}
            </Text>
          </View>
          <Text style={styles.chev}>›</Text>
        </Pressable>

        <Pressable
          onPress={() => setLogoutModalOpen(true)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.item, pressed && { opacity: 0.85 }]}
        >
          <Text style={[styles.itemTitle, { color: colors.ink4 }]}>
            로그아웃
          </Text>
          <Text style={styles.chev}>›</Text>
        </Pressable>
      </ScrollView>

      {/* 로그아웃 확인 앱 중앙 팝업 */}
      <Modal
        visible={logoutModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!loggingOut) setLogoutModalOpen(false);
        }}
        statusBarTranslucent
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => {
              if (!loggingOut) setLogoutModalOpen(false);
            }}
          />
          <View style={styles.modalCard}>
            <View style={styles.modalIconCircle}>
              <Image
                source={{ uri: LOGOUT_ICON_SVG }}
                style={styles.modalIcon}
                contentFit="contain"
              />
            </View>

            <Text style={styles.modalTitle}>로그아웃할까요?</Text>
            <Text style={styles.modalDesc}>
              로그아웃하시면 다음 접속 시{'\n'}
              아이디와 비밀번호로 다시 로그인해야 해요.
            </Text>

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setLogoutModalOpen(false)}
                disabled={loggingOut}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.modalCancelBtn,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={styles.modalCancelText}>취소</Text>
              </Pressable>

              <Pressable
                onPress={handleConfirmLogout}
                disabled={loggingOut}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.modalConfirmBtn,
                  (pressed || loggingOut) && { opacity: 0.85 },
                ]}
              >
                {loggingOut ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalConfirmText}>로그아웃</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: sizes.gutter, paddingTop: 12, paddingBottom: 32 },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 82,
    paddingHorizontal: 22,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#e4f6f2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 18, fontWeight: '700', color: colors.tealDark },
  profileName: { fontSize: 18, fontWeight: '700', color: colors.ink },
  section: {
    marginTop: 28,
    marginBottom: 12,
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    marginBottom: 10,
    paddingHorizontal: 18,
    borderRadius: sizes.radius,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    justifyContent: 'space-between',
  },
  itemLg: { paddingVertical: 12 },
  itemTitle: { fontSize: 17, fontWeight: '700', color: colors.ink },
  itemSub: { marginTop: 4, fontSize: 15, color: colors.ink4 },
  chev: { fontSize: 22, color: colors.muted, marginLeft: 8 },
  modalRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
  },
  modalCard: {
    width: '100%',
    maxWidth: 332,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 20,
    alignItems: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 16,
  },
  modalIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  modalIcon: {
    width: 24,
    height: 24,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.4,
    marginBottom: 8,
    textAlign: 'center',
  },
  modalDesc: {
    fontSize: 13,
    fontWeight: '500',
    color: '#64748B',
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 22,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    alignSelf: 'stretch',
  },
  modalCancelBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  modalConfirmBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalConfirmText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
