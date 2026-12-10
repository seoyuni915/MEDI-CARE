import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as Linking from 'expo-linking';
import { Image } from 'expo-image';
import type { EmergencyInfo } from '../../types/database';
import { BackHeader, Screen } from '@/components/ui';
import { colors, shadows, sizes } from '@/constants/theme';
import { request } from '@/lib/api';
import { getCachedEmergency, saveEmergencyCache } from '@/lib/auth';
import { formatBirth, formatBloodType, formatPhone, manAge, notify } from '@/lib/format';

// 비상 응급 수첩 — E-01 (응급실·의료진 제시용 Medical ID)

const UNREGISTERED = '미등록';
const hasText = (v?: string | null) => Boolean(v && v.trim());
const show = (v?: string | null) => (v && v.trim() ? v.trim() : UNREGISTERED);

function PhoneIcon({ color = '#FFFFFF', size = 18 }: { color?: string; size?: number }) {
  const stroke = encodeURIComponent(color);
  const uri = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`;
  return <Image source={{ uri }} style={{ width: size, height: size }} contentFit="contain" />;
}

function MedicalCrossIcon({ color = '#FFFFFF', size = 12 }: { color?: string; size?: number }) {
  const fill = encodeURIComponent(color);
  const uri = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}"><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3z"/></svg>`;
  return <Image source={{ uri }} style={{ width: size, height: size }} contentFit="contain" />;
}

export default function Emergency() {
  const [info, setInfo] = useState<EmergencyInfo | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    // E-01-6: 캐시를 먼저 보여주고 서버 값으로 갱신
    const cached = await getCachedEmergency();
    if (cached) setInfo(cached);
    try {
      const fresh = await request<EmergencyInfo>('/api/users/me/emergency', { auth: true });
      setInfo(fresh);
      setOffline(false);
      await saveEmergencyCache(fresh);
    } catch {
      setOffline(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/home');
  };

  const call = async (number: string) => {
    try {
      await Linking.openURL(`tel:${number}`);
    } catch {
      notify('전화를 연결할 수 없습니다.', `${formatPhone(number)}로 직접 전화해 주세요.`);
    }
  };

  const hasGuardian = Boolean(info?.guardian_name && info?.guardian_phone);
  const age = info ? manAge(info.birth_date) : null;
  const meds = info?.current_medications ?? [];
  const hasDisease = hasText(info?.managed_disease);
  const hasAllergy = hasText(info?.allergy);

  return (
    <Screen background={colors.canvas}>
      <BackHeader
        title="비상 응급 수첩"
        sub="응급실·진료 시 의료진에게 즉시 보여주세요"
        onBack={handleBack}
      />

      <ScrollView
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
      >
        {offline && info ? (
          <View style={styles.offlineBanner}>
            <View style={styles.offlineDot} />
            <Text style={styles.offlineText}>
              오프라인 상태입니다. 마지막으로 저장된 응급 정보를 표시해요.
            </Text>
          </View>
        ) : null}

        {loading && !info ? (
          <ActivityIndicator color={colors.sosRed} style={{ marginTop: 48 }} />
        ) : null}

        {!loading && !info ? (
          <View style={styles.card}>
            <Text style={styles.emptyTitle}>응급 정보를 불러오지 못했어요</Text>
            <Text style={styles.emptySub}>
              네트워크 연결을 확인한 뒤 다시 열어 주세요.
            </Text>
          </View>
        ) : null}

        {info ? (
          <>
            {/* 시그니처 레드 Medical ID 히어로 카드 */}
            <View style={styles.heroCard}>
              <View style={styles.heroTopRow}>
                <View style={styles.sosTag}>
                  <MedicalCrossIcon color="#DC2626" size={11} />
                  <Text style={styles.sosTagText}>EMERGENCY MEDICAL ID</Text>
                </View>
                <View style={styles.bloodBadge}>
                  <Text style={styles.bloodBadgeLabel}>혈액형</Text>
                  <Text style={styles.bloodBadgeVal}>
                    {info.blood_type ? formatBloodType(info.blood_type) : UNREGISTERED}
                  </Text>
                </View>
              </View>

              <Text style={styles.heroName}>
                {info.name}
                {age !== null ? (
                  <Text style={styles.heroAge}> · 만 {age}세</Text>
                ) : null}
              </Text>

              <View style={styles.heroMetaRow}>
                <Text style={styles.heroMetaLabel}>생년월일</Text>
                <Text style={styles.heroMetaValue}>{formatBirth(info.birth_date)}</Text>
              </View>
            </View>

            {/* 기저질환 및 주의 알러지 */}
            <View style={[styles.card, styles.cardAccent]}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionDot} />
                <Text style={styles.cardTitle}>기저질환 및 주의 알러지</Text>
              </View>

              <View style={styles.infoBlock}>
                <Text style={styles.fieldLabel}>관리질환 (기저질환)</Text>
                <Text style={[styles.fieldValue, !hasDisease && styles.fieldMuted]}>
                  {show(info.managed_disease)}
                </Text>
              </View>

              <View
                style={[
                  styles.infoBlock,
                  hasAllergy ? styles.allergyAlertBlock : null,
                  { marginTop: 10 },
                ]}
              >
                <View style={styles.fieldHeaderRow}>
                  <Text
                    style={[
                      styles.fieldLabel,
                      hasAllergy && { color: colors.sosDeep },
                    ]}
                  >
                    특이 알러지
                  </Text>
                  {hasAllergy ? (
                    <View style={styles.cautionPill}>
                      <Text style={styles.cautionPillText}>주의</Text>
                    </View>
                  ) : null}
                </View>
                <Text
                  style={[
                    styles.fieldValue,
                    hasAllergy && { color: colors.sosDeep },
                    !hasAllergy && styles.fieldMuted,
                  ]}
                >
                  {show(info.allergy)}
                </Text>
              </View>
            </View>

            {/* 현재 복용 중인 약 */}
            <View style={[styles.card, styles.cardAccent]}>
              <View style={styles.sectionHeaderBetween}>
                <View style={styles.sectionHeader}>
                  <View style={styles.sectionDot} />
                  <Text style={styles.cardTitle}>현재 복용 중인 약</Text>
                </View>
                <View style={styles.countPill}>
                  <Text style={styles.countPillText}>{meds.length}종</Text>
                </View>
              </View>

              {meds.length > 0 ? (
                <View style={styles.medList}>
                  {meds.map((m) => (
                    <View key={m.drug_name} style={styles.medRow}>
                      <Text style={styles.medName} numberOfLines={2}>
                        {m.drug_name}
                      </Text>
                      {m.times.length > 0 ? (
                        <View style={styles.medTimePill}>
                          <Text style={styles.medTimes}>{m.times.join(' · ')}</Text>
                        </View>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : (
                <View style={styles.infoBlock}>
                  <Text style={[styles.fieldValue, styles.fieldMuted]}>
                    등록된 복용 약 없음
                  </Text>
                </View>
              )}
            </View>

            {/* 보호자 비상 연락망 */}
            <View style={[styles.card, styles.cardAccent]}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionDot} />
                <Text style={styles.cardTitle}>보호자 비상 연락망</Text>
              </View>

              {hasGuardian ? (
                <View style={styles.guardianBox}>
                  <View style={styles.guardianTopRow}>
                    <Text style={styles.guardianName}>{info.guardian_name}</Text>
                    <View style={styles.relationPill}>
                      <Text style={styles.relationPillText}>
                        {show(info.guardian_relation)}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.guardianPhone}>
                    {formatPhone(info.guardian_phone ?? '')}
                  </Text>
                </View>
              ) : (
                <View style={styles.unregisteredBox}>
                  <Text style={styles.unregisteredText}>
                    응급 시 바로 연락할 보호자가 아직 등록되지 않았어요.
                  </Text>
                  <Pressable
                    onPress={() => router.push('/profile-edit')}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.inlineRegBtn,
                      pressed && styles.pressedScale,
                    ]}
                  >
                    <Text style={styles.inlineRegText}>보호자 · 의료정보 등록하기 ›</Text>
                  </Pressable>
                </View>
              )}
            </View>
          </>
        ) : null}

        {/* 긴급 전화 액션 영역 (빨간색 강조 유지) */}
        <View style={styles.actionGroup}>
          {/* E-01-3 보호자에게 전화 */}
          <Pressable
            onPress={() => info?.guardian_phone && call(info.guardian_phone)}
            disabled={!hasGuardian}
            accessibilityRole="button"
            accessibilityState={{ disabled: !hasGuardian }}
            accessibilityLabel={
              hasGuardian
                ? `보호자 ${info?.guardian_name}에게 전화`
                : '보호자 미등록'
            }
            style={({ pressed }) => [
              styles.callBtn,
              styles.callGuardian,
              !hasGuardian && styles.callDisabled,
              pressed && hasGuardian && styles.pressedScale,
            ]}
          >
            <PhoneIcon color={hasGuardian ? '#FFFFFF' : '#94A3B8'} size={18} />
            <Text style={[styles.callBtnText, !hasGuardian && styles.callBtnTextDisabled]}>
              {hasGuardian ? `보호자(${info?.guardian_name})에게 전화` : '보호자에게 전화 (미등록)'}
            </Text>
          </Pressable>

          {/* E-01-4 119 전화 (항상 활성) */}
          <Pressable
            onPress={() => call('119')}
            accessibilityRole="button"
            accessibilityLabel="119에 전화"
            style={({ pressed }) => [
              styles.callBtn,
              styles.call119,
              pressed && styles.pressedScale,
            ]}
          >
            <View style={styles.badge119}>
              <Text style={styles.badge119Text}>119</Text>
            </View>
            <Text style={styles.callBtnText}>긴급 119 구급대 전화 연결</Text>
          </Pressable>

          {info ? (
            <Pressable
              onPress={() => router.push('/profile-edit')}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.secondaryEditBtn,
                pressed && styles.pressedScale,
              ]}
            >
              <Text style={styles.secondaryEditText}>응급 의료정보 · 보호자 수정하기</Text>
              <Text style={styles.secondaryChevron}>›</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: sizes.gutter,
    paddingTop: 6,
    paddingBottom: 40,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  offlineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#D97706',
  },
  offlineText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: '#92400E',
  },
  heroCard: {
    backgroundColor: '#DC2626',
    borderRadius: 22,
    padding: 20,
    marginBottom: 14,
    shadowColor: '#B91C1C',
    shadowOpacity: 0.24,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    gap: 8,
  },
  sosTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  sosTagText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#B91C1C',
    letterSpacing: 0.4,
  },
  bloodBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(127, 29, 29, 0.45)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  bloodBadgeLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FECACA',
  },
  bloodBadgeVal: {
    fontSize: 13,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  heroName: {
    fontSize: 24,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.5,
    marginBottom: 12,
  },
  heroAge: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FEE2E2',
  },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.22)',
  },
  heroMetaLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FECACA',
  },
  heroMetaValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 20,
    padding: 18,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    ...shadows.card,
  },
  cardAccent: {
    borderLeftWidth: 4,
    borderLeftColor: '#DC2626',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  sectionHeaderBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#DC2626',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.ink,
    letterSpacing: -0.2,
  },
  countPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#FEF2F2',
  },
  countPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#B91C1C',
    fontVariant: ['tabular-nums'],
  },
  infoBlock: {
    backgroundColor: colors.canvas,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  allergyAlertBlock: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  fieldHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.muted,
    marginBottom: 4,
  },
  cautionPill: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    marginBottom: 4,
  },
  cautionPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  fieldValue: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '800',
    color: colors.ink,
  },
  fieldMuted: {
    fontWeight: '600',
    color: colors.faint,
  },
  medList: {
    gap: 8,
  },
  medRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: '#FFF7F7',
    borderWidth: 1,
    borderColor: '#FEE2E2',
  },
  medName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
  },
  medTimePill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#FEE2E2',
  },
  medTimes: {
    fontSize: 12,
    fontWeight: '800',
    color: '#B91C1C',
    fontVariant: ['tabular-nums'],
  },
  guardianBox: {
    backgroundColor: colors.canvas,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 6,
  },
  guardianTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  guardianName: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.ink,
  },
  relationPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#FEE2E2',
  },
  relationPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#B91C1C',
  },
  guardianPhone: {
    fontSize: 18,
    fontWeight: '800',
    color: '#B91C1C',
    letterSpacing: -0.2,
    fontVariant: ['tabular-nums'],
  },
  unregisteredBox: {
    backgroundColor: '#FEF2F2',
    borderRadius: 14,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  unregisteredText: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
    color: '#991B1B',
  },
  inlineRegBtn: {
    alignSelf: 'flex-start',
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  inlineRegText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#DC2626',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.ink,
    marginBottom: 4,
  },
  emptySub: {
    fontSize: 13,
    color: colors.muted,
    lineHeight: 19,
  },
  actionGroup: {
    marginTop: 6,
    gap: 10,
  },
  callBtn: {
    height: 56,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  callGuardian: {
    backgroundColor: '#DC2626',
    shadowColor: '#DC2626',
    shadowOpacity: 0.24,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  callDisabled: {
    backgroundColor: '#E2E8F0',
    shadowOpacity: 0,
    elevation: 0,
  },
  call119: {
    height: 58,
    backgroundColor: '#991B1B',
    shadowColor: '#7F1D1D',
    shadowOpacity: 0.28,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 5,
  },
  badge119: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  badge119Text: {
    fontSize: 13,
    fontWeight: '900',
    color: '#991B1B',
    fontVariant: ['tabular-nums'],
  },
  callBtnText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  callBtnTextDisabled: {
    color: '#64748B',
  },
  secondaryEditBtn: {
    marginTop: 2,
    minHeight: 50,
    borderRadius: 15,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadows.card,
  },
  secondaryEditText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.ink2,
  },
  secondaryChevron: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.faint,
  },
  pressedScale: {
    opacity: 0.9,
    transform: [{ scale: 0.985 }],
  },
});
