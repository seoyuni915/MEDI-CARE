import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as Linking from 'expo-linking';
import type { EmergencyInfo } from '../../types/database';
import { BackHeader, Screen } from '@/components/ui';
import { colors, sizes } from '@/constants/theme';
import { request } from '@/lib/api';
import { getCachedEmergency, saveEmergencyCache } from '@/lib/auth';
import { formatBirth, formatBloodType, formatPhone, manAge, notify } from '@/lib/format';

// Figma 18 EmergencyCard — E-01 (편집 없음, users 컬럼만 표시)

const UNREGISTERED = '미등록';
const show = (v?: string | null) => (v && v.trim() ? v : UNREGISTERED);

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

  return (
    <Screen background={colors.sosBg}>
      <View style={styles.headerBand}>
        <BackHeader
          title="비상 응급 수첩"
          sub="응급실이나 병원 진료 시 의료진에게 즉시 보여주세요"
          onBack={handleBack}
          color={colors.white}
          subColor="#fee2e2"
        />
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        {offline && info ? (
          <Text style={styles.offline}>⚠ 오프라인 상태입니다. 마지막으로 저장된 정보를 보여드려요.</Text>
        ) : null}

        {loading && !info ? <ActivityIndicator color={colors.sosRed} style={{ marginTop: 40 }} /> : null}

        {!loading && !info ? (
          <View style={styles.card}>
            <Text style={styles.value}>응급 정보를 불러오지 못했습니다. 네트워크 연결 후 다시 열어 주세요.</Text>
          </View>
        ) : null}

        {info ? (
          <>
            {/* 기본 정보 */}
            <View style={styles.card}>
              <View style={styles.nameRow}>
                <Text style={styles.name}>
                  {info.name}
                  {age !== null ? ` (만 ${age}세)` : ''}
                </Text>
                <View style={styles.bloodBadge}>
                  <Text style={styles.bloodText}>
                    🩸 {info.blood_type ? formatBloodType(info.blood_type) : UNREGISTERED}
                  </Text>
                </View>
              </View>
              <Text style={styles.label}>생년월일</Text>
              <Text style={styles.value}>{formatBirth(info.birth_date)}</Text>
            </View>

            {/* 기저질환·알러지 */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>기저질환 및 주의 알러지</Text>
              <Text style={styles.label}>관리질환(기저질환)</Text>
              <Text style={styles.value}>{show(info.managed_disease)}</Text>
              <Text style={[styles.label, { marginTop: 12 }]}>특이 알러지</Text>
              <Text style={styles.value}>{show(info.allergy)}</Text>
            </View>

            {/* 현재 복용 중인 약 */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>💊 현재 복용 중인 약</Text>
              {info.current_medications && info.current_medications.length > 0 ? (
                <View style={styles.medList}>
                  {info.current_medications.map((m) => (
                    <View key={m.drug_name} style={styles.medRow}>
                      <Text style={styles.medName}>{m.drug_name}</Text>
                      {m.times.length > 0 ? (
                        <Text style={styles.medTimes}>{m.times.join(' · ')}</Text>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.value}>등록된 복용 약 없음</Text>
              )}
            </View>

            {/* 보호자 */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>보호자 비상 연락망</Text>
              {hasGuardian ? (
                <>
                  <Text style={styles.value}>
                    {info.guardian_name} (보호자 · {show(info.guardian_relation)})
                  </Text>
                  <Text style={styles.phone}>📞 {formatPhone(info.guardian_phone ?? '')}</Text>
                </>
              ) : (
                <Text style={styles.value}>{UNREGISTERED}</Text>
              )}
            </View>
          </>
        ) : null}

        {/* E-01-3 보호자에게 전화 */}
        <Pressable
          onPress={() => info?.guardian_phone && call(info.guardian_phone)}
          disabled={!hasGuardian}
          accessibilityRole="button"
          accessibilityState={{ disabled: !hasGuardian }}
          accessibilityLabel={hasGuardian ? `보호자 ${info?.guardian_name}에게 전화` : '보호자 미등록'}
          style={({ pressed }) => [styles.callBtn, !hasGuardian && styles.callOff, pressed && { opacity: 0.85 }]}
        >
          <Text style={[styles.callText, !hasGuardian && styles.callTextOff]}>📞 보호자에게 전화</Text>
        </Pressable>
        {!hasGuardian && info ? (
          <View style={styles.guideBox}>
            <Text style={styles.guide}>
              보호자 등록이 필요합니다. 응급 시 바로 연락할 보호자를 등록해 주세요.
            </Text>
            <Pressable
              onPress={() => router.push('/profile-edit')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.editLinkBtn, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.editLinkText}>보호자 · 의료정보 등록하러 가기 ›</Text>
            </Pressable>
          </View>
        ) : null}

        {/* E-01-4 119 전화 (항상 활성) */}
        <Pressable
          onPress={() => call('119')}
          accessibilityRole="button"
          accessibilityLabel="119에 전화"
          style={({ pressed }) => [styles.callBtn, styles.call119, pressed && { opacity: 0.85 }]}
        >
          <Text style={styles.callText}>🚑 119 전화</Text>
        </Pressable>

        {info ? (
          <Pressable
            onPress={() => router.push('/profile-edit')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.secondaryEditBtn, pressed && { opacity: 0.85 }]}
          >
            <Text style={styles.secondaryEditText}>🩺 응급 의료정보 · 보호자 수정하기</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerBand: { backgroundColor: colors.sosHeader, paddingBottom: 4 },
  body: { paddingHorizontal: sizes.gutter, paddingTop: 16, paddingBottom: 40 },
  offline: {
    marginBottom: 12,
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#fff7ed',
    fontSize: 16,
    fontWeight: '600',
    color: '#9a3412',
  },
  card: {
    marginBottom: 12,
    padding: 20,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.sosBorder,
    backgroundColor: colors.white,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 10 },
  name: { fontSize: 22, fontWeight: '700', color: colors.sosText },
  bloodBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: colors.sosRed },
  bloodText: { fontSize: 18, fontWeight: '700', color: colors.white },
  cardTitle: { marginBottom: 10, fontSize: 19, fontWeight: '700', color: colors.sosDeep },
  medList: { gap: 8 },
  medRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FEE2E2',
  },
  medName: { flex: 1, fontSize: 17, fontWeight: '700', color: colors.ink },
  medTimes: { fontSize: 14, fontWeight: '700', color: colors.sosDeep },
  label: { fontSize: 18, fontWeight: '600', color: colors.ink4 },
  value: { marginTop: 2, fontSize: 20, fontWeight: '700', color: colors.ink },
  phone: { marginTop: 6, fontSize: 20, fontWeight: '700', color: colors.sosDeep },
  callBtn: {
    marginTop: 12,
    height: 64,
    borderRadius: 16,
    backgroundColor: colors.sosRed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callOff: { backgroundColor: colors.sosDisabled },
  call119: { backgroundColor: colors.sosDeep },
  callText: { fontSize: 20, fontWeight: '700', color: colors.white },
  callTextOff: { color: colors.sosDeep },
  guideBox: { marginTop: 10, gap: 10 },
  guide: { fontSize: 16, lineHeight: 23, fontWeight: '600', color: colors.sosDeep },
  editLinkBtn: {
    minHeight: sizes.touch,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.sosRed,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  editLinkText: { fontSize: 16, fontWeight: '800', color: colors.sosRed },
  secondaryEditBtn: {
    marginTop: 14,
    minHeight: sizes.touch,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.sosBorder,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryEditText: { fontSize: 16, fontWeight: '700', color: colors.sosText },
});
