import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import type { PublicUser } from '../../types/database';
import { BackHeader, Screen } from '@/components/ui';
import { colors, shadows, sizes } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { ApiError, request } from '@/lib/api';
import { formatBloodType, manAge } from '@/lib/format';
import {
  getDoseReminderEnabled,
  setDoseReminderEnabled,
  syncDoseReminders,
} from '@/features/medication/notifications';
import { fetchMedications } from '@/features/medication/api';

const LOGOUT_ICON_SVG =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="%23DC2626" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';

// 마이페이지 (P-01) — 프로필 요약, 리워드 지갑, 응급수첩·의료정보 수정, 신체정보, 알림/EMR 설정, 로그아웃
export default function MyPage() {
  const { signOut } = useAuth();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [doseAlertEnabled, setDoseAlertEnabled] = useState(true);
  const [savingToggle, setSavingToggle] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setErrorMessage('');
      request<PublicUser>('/api/users/me', { auth: true })
        .then(setUser)
        .catch(() => {});
      getDoseReminderEnabled()
        .then(setDoseAlertEnabled)
        .catch(() => {});
    }, []),
  );

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/home');
  };

  const showToast = (msg: string) => {
    setErrorMessage('');
    setStatusMessage(msg);
  };

  const handleToggleGuardianAlert = async (nextVal: boolean) => {
    if (!user || savingToggle) return;
    if (nextVal && !user.guardian_phone) {
      setStatusMessage('');
      setErrorMessage(
        '보호자 연락처가 아직 등록되지 않았어요. 먼저 보호자 정보를 등록해 주세요.',
      );
      return;
    }

    const prevVal = Boolean(user.guardian_alert_yn);
    setUser({ ...user, guardian_alert_yn: nextVal });
    setSavingToggle('guardian');
    try {
      const updated = await request<PublicUser>('/api/users/me/profile', {
        method: 'PUT',
        auth: true,
        body: { guardian_alert_yn: nextVal },
      });
      setUser(updated);
      showToast(
        nextVal
          ? '보호자 미복용·응급 알림을 켰어요.'
          : '보호자 미복용·응급 알림을 껐어요.',
      );
    } catch (err) {
      setUser({ ...user, guardian_alert_yn: prevVal });
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : '보호자 알림 설정 변경에 실패했습니다.',
      );
    } finally {
      setSavingToggle(null);
    }
  };

  const handleToggleDoseAlert = async (nextVal: boolean) => {
    setDoseAlertEnabled(nextVal);
    await setDoseReminderEnabled(nextVal);
    if (nextVal) {
      fetchMedications()
        .then((meds) => syncDoseReminders(meds ?? []))
        .catch(() => {});
    }
    showToast(
      nextVal
        ? '복약 시간 푸시 알림을 켰어요.'
        : '복약 시간 푸시 알림을 껐어요. (예약된 알림 모두 취소됨)',
    );
  };

  const handleToggleEmr = async (nextVal: boolean) => {
    if (!user || savingToggle) return;
    const prevVal = Boolean(user.emr_linked);
    setUser({ ...user, emr_linked: nextVal });
    setSavingToggle('emr');
    try {
      const updated = await request<PublicUser>('/api/users/me/profile', {
        method: 'PUT',
        auth: true,
        body: { emr_linked: nextVal },
      });
      setUser(updated);
      showToast(
        nextVal
          ? '병원 EMR 진료기록 연동(시연 모드)이 활성화되었어요.'
          : '병원 EMR 연동을 해제했어요.',
      );
    } catch (err) {
      setUser({ ...user, emr_linked: prevVal });
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : 'EMR 연동 상태 변경에 실패했습니다.',
      );
    } finally {
      setSavingToggle(null);
    }
  };

  const handleConfirmLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      setLogoutModalOpen(false);
      await signOut();
    } finally {
      setLoggingOut(false);
    }
  };

  const age = user ? manAge(user.birth_date) : null;
  const points = Number(user?.points ?? 0);
  const guardianAlertOn = Boolean(user?.guardian_alert_yn);
  const emrLinked = Boolean(user?.emr_linked);

  const medicalSummary = user
    ? [
        user.blood_type ? formatBloodType(user.blood_type) : '혈액형 미등록',
        user.guardian_name
          ? `보호자 ${user.guardian_name}${user.guardian_relation ? `(${user.guardian_relation})` : ''}`
          : '보호자 미등록',
      ].join(' · ')
    : '혈액형·기저질환·보호자 연락망을 관리해요';

  return (
    <Screen background={colors.canvas}>
      <BackHeader
        title="마이페이지"
        sub="내 정보·포인트·알림 설정을 관리해요"
        onBack={handleBack}
      />

      <ScrollView
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
      >
        {/* 프로필 요약 카드 */}
        <View style={styles.profileCard}>
          <View style={styles.profileTopRow}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {user?.name?.slice(0, 1) ?? ''}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.profileName}>
                {user
                  ? `${user.name} 님${age !== null ? ` (${age}세)` : ''}`
                  : '불러오는 중...'}
              </Text>
              <Text style={styles.profileLoginId}>
                {user?.login_id ? `@${user.login_id}` : ' '}
              </Text>
            </View>
            <Pressable
              onPress={() => router.push('/rewards')}
              style={({ pressed }) => [
                styles.pointBadge,
                pressed && { opacity: 0.8 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="내 포인트 지갑 열기"
            >
              <Text style={styles.pointBadgeText}>
                {points.toLocaleString()} P ›
              </Text>
            </Pressable>
          </View>

          <View style={styles.profileChipsRow}>
            <View style={styles.infoChip}>
              <Text style={styles.infoChipText}>
                🩸 {user?.blood_type ? formatBloodType(user.blood_type) : '혈액형 미등록'}
              </Text>
            </View>
            <View
              style={[
                styles.infoChip,
                user?.guardian_phone ? styles.infoChipOk : styles.infoChipWarn,
              ]}
            >
              <Text
                style={[
                  styles.infoChipText,
                  user?.guardian_phone
                    ? styles.infoChipTextOk
                    : styles.infoChipTextWarn,
                ]}
              >
                {user?.guardian_phone
                  ? `👨‍👩‍👧 보호자 ${user.guardian_name || '등록됨'}`
                  : '⚠ 보호자 미등록'}
              </Text>
            </View>
          </View>
        </View>

        {statusMessage ? (
          <View style={styles.statusBanner}>
            <Text style={styles.statusBannerText}>✓ {statusMessage}</Text>
          </View>
        ) : null}

        {errorMessage ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>⚠ {errorMessage}</Text>
          </View>
        ) : null}

        {/* 건강 · 리워드 */}
        <Text style={styles.section}>건강 · 리워드</Text>

        <Pressable
          onPress={() => router.push('/rewards')}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.item,
            styles.itemLg,
            pressed && { opacity: 0.85 },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.itemTitle}>🎁 포인트 지갑 · 리워드 스토어</Text>
            <Text style={styles.itemSub}>
              보유 {points.toLocaleString()}P · 건강 상품 교환 및 쿠폰 보관함
            </Text>
          </View>
          <Text style={styles.chev}>›</Text>
        </Pressable>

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
          onPress={() => router.push('/profile-edit')}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.item,
            styles.itemLg,
            pressed && { opacity: 0.85 },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.itemTitle}>🩺 응급 의료정보 · 보호자 수정</Text>
            <Text style={styles.itemSub}>{medicalSummary}</Text>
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

        {/* 알림 및 연동 설정 */}
        <Text style={styles.section}>알림 및 연동 설정</Text>

        <View style={styles.settingsCard}>
          <View style={styles.settingRow}>
            <View style={styles.settingTextWrap}>
              <Text style={styles.settingTitle}>보호자 미복용·응급 알림</Text>
              <Text style={styles.settingSub}>
                {user?.guardian_phone
                  ? `${user.guardian_name || '보호자'}님에게 복약 누락·응급 상황 알림`
                  : '보호자 연락처를 등록하면 알림을 켤 수 있어요'}
              </Text>
            </View>
            <Switch
              value={guardianAlertOn}
              onValueChange={handleToggleGuardianAlert}
              disabled={!user || savingToggle === 'guardian'}
              trackColor={{ false: '#CBD5E1', true: '#99F6E4' }}
              thumbColor={guardianAlertOn ? colors.tealDark : '#F8FAFC'}
            />
          </View>

          <View style={styles.settingDivider} />

          <View style={styles.settingRow}>
            <View style={styles.settingTextWrap}>
              <Text style={styles.settingTitle}>복약 시간 푸시 알림</Text>
              <Text style={styles.settingSub}>
                등록한 처방약 복용 시간에 맞춰 알림을 받아요
              </Text>
            </View>
            <Switch
              value={doseAlertEnabled}
              onValueChange={handleToggleDoseAlert}
              trackColor={{ false: '#CBD5E1', true: '#99F6E4' }}
              thumbColor={doseAlertEnabled ? colors.tealDark : '#F8FAFC'}
            />
          </View>

          <View style={styles.settingDivider} />

          <View style={styles.settingRow}>
            <View style={styles.settingTextWrap}>
              <View style={styles.settingTitleRow}>
                <Text style={styles.settingTitle}>병원 EMR 진료기록 연동</Text>
                <View
                  style={[
                    styles.emrBadge,
                    emrLinked ? styles.emrBadgeOn : styles.emrBadgeOff,
                  ]}
                >
                  <Text
                    style={[
                      styles.emrBadgeText,
                      emrLinked ? styles.emrBadgeTextOn : styles.emrBadgeTextOff,
                    ]}
                  >
                    {emrLinked ? '연동됨' : '미연동'}
                  </Text>
                </View>
              </View>
              <Text style={styles.settingSub}>
                진료·처방 이력 자동 불러오기 (시연용 연동 설정)
              </Text>
            </View>
            <Switch
              value={emrLinked}
              onValueChange={handleToggleEmr}
              disabled={!user || savingToggle === 'emr'}
              trackColor={{ false: '#CBD5E1', true: '#BFDBFE' }}
              thumbColor={emrLinked ? '#1D56D8' : '#F8FAFC'}
            />
          </View>
        </View>

        {/* 계정 관리 */}
        <Text style={styles.section}>계정</Text>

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
  body: { paddingHorizontal: sizes.gutter, paddingTop: 6, paddingBottom: 40 },
  profileCard: {
    padding: 18,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    backgroundColor: colors.white,
    ...shadows.card,
  },
  profileTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#E4F6F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 19, fontWeight: '800', color: colors.tealDark },
  profileName: { fontSize: 18, fontWeight: '800', color: colors.ink },
  profileLoginId: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: '600',
    color: colors.muted,
  },
  pointBadge: {
    backgroundColor: '#EAF2FD',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
  },
  pointBadgeText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1D56D8',
  },
  profileChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  infoChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
  },
  infoChipOk: {
    backgroundColor: '#E6F7F2',
  },
  infoChipWarn: {
    backgroundColor: '#FEF3C7',
  },
  infoChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  infoChipTextOk: {
    color: '#0F766E',
  },
  infoChipTextWarn: {
    color: '#92400E',
  },
  statusBanner: {
    marginTop: 12,
    backgroundColor: '#E6F7F2',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  statusBannerText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F766E',
  },
  errorBanner: {
    marginTop: 12,
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  errorBannerText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.error,
  },
  section: {
    marginTop: 24,
    marginBottom: 10,
    fontSize: 16,
    fontWeight: '800',
    color: colors.ink,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    marginBottom: 10,
    paddingHorizontal: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    backgroundColor: colors.white,
    ...shadows.pill,
    justifyContent: 'space-between',
  },
  itemLg: { paddingVertical: 14 },
  itemTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  itemSub: { marginTop: 4, fontSize: 13, fontWeight: '500', color: colors.ink4 },
  chev: { fontSize: 22, color: colors.muted, marginLeft: 8 },
  settingsCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 18,
    paddingVertical: 6,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  settingTextWrap: {
    flex: 1,
    paddingRight: 12,
  },
  settingTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  settingTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
  },
  settingSub: {
    marginTop: 3,
    fontSize: 12,
    fontWeight: '500',
    color: colors.ink4,
    lineHeight: 17,
  },
  settingDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },
  emrBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  emrBadgeOn: {
    backgroundColor: '#DBEAFE',
  },
  emrBadgeOff: {
    backgroundColor: '#F1F5F9',
  },
  emrBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  emrBadgeTextOn: {
    color: '#1D4ED8',
  },
  emrBadgeTextOff: {
    color: '#64748B',
  },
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
