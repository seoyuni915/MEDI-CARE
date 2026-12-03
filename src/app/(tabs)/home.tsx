import React, { useCallback, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import type { AiDiagnosis, InbodyReport, Medication, PublicUser } from '../../../types/database';
import { Screen } from '@/components/ui';
import { colors } from '@/constants/theme';
import { NetworkError, request } from '@/lib/api';

// 핵심 메뉴 아이콘 이미지
const ICONS = {
  heart: require('@/assets/images/icon-heart.png'),
  pill: require('@/assets/images/icon-pill.png'),
  receipt: require('@/assets/images/icon-receipt.png'),
  shield: require('@/assets/images/icon-shield.png'),
};

export interface HomeTodaySummary {
  date: string;
  meds_total: number;
  meds_taken: number;
  diets_count: number;
  total_kcal: number;
  target_kcal: number;
  next_med: {
    medication_id: number;
    drug_name: string;
    dose_time: string;
  } | null;
}

export interface HomeData {
  user: PublicUser;
  latestReport: InbodyReport | null;
  medications: Medication[];
  latestDiagnosis: AiDiagnosis | null;
  todaySummary?: HomeTodaySummary;
}

export default function Home() {
  const [data, setData] = useState<HomeData | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await request<HomeData>('/api/home', { auth: true });
      setData(res);
    } catch (err) {
      setError(
        err instanceof NetworkError
          ? '네트워크에 연결할 수 없습니다.'
          : '홈 정보를 불러오지 못했습니다.',
      );
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const userName = data?.user?.name || '회원';
  const points = data?.user?.points ?? 0;
  const formattedPoints = points.toLocaleString();

  const summary = data?.todaySummary;
  const medsTotal = summary?.meds_total ?? 0;
  const medsTaken = summary?.meds_taken ?? 0;
  const dietsCount = summary?.diets_count ?? 0;
  const totalKcal = summary?.total_kcal ?? 0;
  const targetKcal = summary?.target_kcal ?? 1800;
  const nextMed = summary?.next_med ?? null;

  const hasAnyRecord = medsTotal > 0 || dietsCount > 0;
  // 오늘의 건강·복약 진행률 계산 (복약 일정 + 식단 기록 기준)
  const totalTasks = hasAnyRecord ? medsTotal + (dietsCount > 0 ? 1 : 0) : 0;
  const doneTasks = hasAnyRecord ? medsTaken + (dietsCount > 0 ? 1 : 0) : 0;
  const progressPct =
    totalTasks > 0 ? Math.min(100, Math.round((doneTasks / totalTasks) * 100)) : 0;

  const summaryBadgeLabel = !data
    ? '불러오는 중'
    : !hasAnyRecord
      ? '기록 전'
      : `${doneTasks} / ${totalTasks} 완료`;

  const summaryHeadline = !data
    ? '오늘의 건강 · 복약 내역을 불러오고 있어요'
    : !hasAnyRecord
      ? '아직 오늘 기록된 건강 · 복약 내역이 없어요'
      : medsTotal > 0 && medsTaken >= medsTotal && dietsCount > 0
        ? '오늘 예정된 복약과 식단 기록을 모두 마쳤어요!'
        : medsTotal > 0
          ? `오늘 복약 ${medsTaken}/${medsTotal}회 · 식단 ${dietsCount}끼 기록`
          : `오늘 식단 ${dietsCount}끼 기록 (${totalKcal.toLocaleString()} kcal)`;

  const summarySubText = !data
    ? '잠시만 기다려 주세요'
    : !hasAnyRecord
      ? '아래 메뉴에서 식단이나 복약 일정을 등록해 시작해 보세요'
      : nextMed
        ? `다음 복약 ${nextMed.dose_time} · ${nextMed.drug_name}`
        : medsTotal > 0
          ? `오늘 복약 완료 · 섭취 ${totalKcal.toLocaleString()} / ${targetKcal.toLocaleString()} kcal`
          : `섭취 ${totalKcal.toLocaleString()} / 권장 ${targetKcal.toLocaleString()} kcal`;

  const allMedsDone = medsTotal > 0 && medsTaken >= medsTotal;
  const dietDone = dietsCount > 0;

  return (
    <Screen background="#FFFFFF">
      <StatusBar barStyle="dark-content" />

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* 상단 헤더 영역 */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.greetingTitle} numberOfLines={1}>
              안녕하세요, {userName}님
            </Text>
            <Text style={styles.greetingSubtitle}>
              오늘도 건강한 하루를 시작해요
            </Text>
          </View>

          <View style={styles.headerRight}>
            <TouchableOpacity
              style={styles.pointPill}
              activeOpacity={0.8}
              onPress={() => router.push('/rewards?tab=history')}
              accessibilityRole="button"
              accessibilityLabel="보유 포인트 내역 보기"
            >
              <Text style={styles.pointPillText}>{formattedPoints}P</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.myButton}
              activeOpacity={0.8}
              onPress={() => router.push('/mypage')}
              accessibilityRole="button"
              accessibilityLabel="마이페이지"
            >
              <Text style={styles.myButtonText}>MY</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 네트워크/로드 오류 시 재시도 배너 */}
        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>⚠ {error}</Text>
            <Pressable onPress={load} accessibilityRole="button" style={styles.retryBtn}>
              <Text style={styles.retryText}>다시 시도</Text>
            </Pressable>
          </View>
        ) : null}

        {/* 오늘의 건강·복약 요약 카드 */}
        <View style={styles.summaryCard}>
          <View style={styles.summaryTopRow}>
            <Text style={styles.summaryLabel}>오늘의 건강·복약 요약</Text>
            <View style={styles.summaryBadge}>
              <Text style={styles.summaryBadgeText}>{summaryBadgeLabel}</Text>
            </View>
          </View>

          <Text style={styles.summaryTitle}>{summaryHeadline}</Text>

          {/* 진행률 바 */}
          <View style={styles.progressTrack}>
            <View
              style={[styles.progressFill, { width: `${progressPct}%` }]}
            />
          </View>

          <Text style={styles.summaryNextAlert}>{summarySubText}</Text>
        </View>

        {/* 핵심 메뉴 바로가기 (2x2 그리드) */}
        <Text style={styles.sectionTitle}>핵심 메뉴 바로가기</Text>

        <View style={styles.menuGrid}>
          <View style={styles.menuRow}>
            <TouchableOpacity
              style={styles.menuCard}
              activeOpacity={0.75}
              onPress={() => router.push('/health')}
            >
              <Image
                source={ICONS.heart}
                style={styles.menuIconImage}
                contentFit="contain"
              />
              <Text style={styles.menuCardTitle}>건강</Text>
              <Text style={styles.menuCardSub}>식단·칼로리·인바디</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuCard}
              activeOpacity={0.75}
              onPress={() => router.push('/medication')}
            >
              <Image
                source={ICONS.pill}
                style={styles.menuIconImage}
                contentFit="contain"
              />
              <Text style={styles.menuCardTitle}>복약</Text>
              <Text style={styles.menuCardSub}>캘린더·약 추가·부작용</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.menuRow}>
            <TouchableOpacity
              style={styles.menuCard}
              activeOpacity={0.75}
              onPress={() => router.push('/claim')}
            >
              <Image
                source={ICONS.receipt}
                style={styles.menuIconImage}
                contentFit="contain"
              />
              <Text style={styles.menuCardTitle}>실비</Text>
              <Text style={styles.menuCardSub}>영수증 촬영·청구</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuCard}
              activeOpacity={0.75}
              onPress={() => router.push('/insurance')}
            >
              <Image
                source={ICONS.shield}
                style={styles.menuIconImage}
                contentFit="contain"
              />
              <Text style={styles.menuCardTitle}>보험</Text>
              <Text style={styles.menuCardSub}>AI 보장 진단·비교</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 오늘의 건강 리워드 미션 */}
        <View style={styles.rewardCard}>
          <View style={styles.rewardHeader}>
            <Text style={styles.rewardTitle}>오늘의 건강 리워드 미션</Text>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => router.push('/rewards?tab=history')}
              accessibilityRole="button"
              accessibilityLabel="보유 포인트 내역 보기"
            >
              <Text style={styles.rewardPointLink}>
                보유 {formattedPoints} P &gt;
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.missionItem}
            activeOpacity={0.8}
            onPress={() =>
              router.push(medsTotal === 0 ? '/medication-add' : '/medication')
            }
          >
            <Text style={styles.missionItemText} numberOfLines={1}>
              {allMedsDone
                ? `오늘 복약 완료 (${medsTaken}/${medsTotal}회 달성)`
                : nextMed
                  ? `복약 인증 · ${nextMed.drug_name}`
                  : '복용할 처방약 등록하고 알림 받기'}
            </Text>
            <Text
              style={
                allMedsDone ? styles.missionDoneText : styles.missionActionText
              }
            >
              {allMedsDone
                ? '+20P 적립됨'
                : medsTotal > 0
                  ? '+20P 받기'
                  : '약 등록 ›'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.missionItem}
            activeOpacity={0.8}
            onPress={() => router.push('/health')}
          >
            <Text style={styles.missionItemText} numberOfLines={1}>
              {dietDone
                ? `오늘 식단 기록 완료 (${dietsCount}끼 · ${totalKcal.toLocaleString()}kcal)`
                : '오늘 식단 · 칼로리 기록하기'}
            </Text>
            <Text
              style={
                dietDone ? styles.missionDoneText : styles.missionActionText
              }
            >
              {dietDone ? '+5P 적립됨' : '+5P 받기'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.rewardStoreBtn}
            activeOpacity={0.85}
            onPress={() => router.push('/rewards')}
            accessibilityRole="button"
            accessibilityLabel="포인트 지갑 및 리워드 스토어 바로가기"
          >
            <Text style={styles.rewardStoreBtnText}>
              포인트 지갑 · 리워드 스토어 바로가기
            </Text>
          </TouchableOpacity>
        </View>

        {/* 비상 응급수첩 바로가기 (E-01-5) */}
        <Pressable
          onPress={() => router.push('/emergency')}
          accessibilityRole="button"
          accessibilityLabel="비상 응급수첩 열기"
          style={({ pressed }) => [styles.sosBanner, pressed && { opacity: 0.85 }]}
        >
          <Text style={styles.sosBannerText}>🚨 비상 응급수첩</Text>
          <Text style={styles.sosBannerArrow}>열기 ›</Text>
        </Pressable>

        {/* 하단 안내 문구 */}
        <Text style={styles.footerHint}>
          원하는 메뉴를 눌러 건강 관리를 시작하세요
        </Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scrollContent: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 36,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 20,
  },
  headerLeft: {
    flex: 1,
  },
  greetingTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#1E293B',
    letterSpacing: -0.5,
    marginBottom: 4,
  },
  greetingSubtitle: {
    fontSize: 13,
    fontWeight: '500',
    color: '#94A3B8',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  pointPill: {
    backgroundColor: '#E6F6F2',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
  },
  pointPillText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F766E',
  },
  myButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  myButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    marginBottom: 16,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.error,
    flex: 1,
  },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.error,
    marginLeft: 8,
  },
  retryText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.error,
  },
  summaryCard: {
    backgroundColor: '#E6F7F2',
    borderRadius: 22,
    padding: 20,
    marginBottom: 26,
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  summaryLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  summaryBadge: {
    backgroundColor: '#CBECE3',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  summaryBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0F766E',
  },
  summaryTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.4,
    marginBottom: 14,
  },
  progressTrack: {
    width: '100%',
    height: 6,
    backgroundColor: '#CBECE3',
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 12,
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#14806C',
    borderRadius: 3,
  },
  summaryNextAlert: {
    fontSize: 12,
    fontWeight: '500',
    color: '#64748B',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 12,
    letterSpacing: -0.3,
  },
  menuGrid: {
    gap: 12,
    marginBottom: 24,
  },
  menuRow: {
    flexDirection: 'row',
    gap: 12,
  },
  menuCard: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  menuIconImage: {
    width: 40,
    height: 40,
    marginBottom: 14,
  },
  menuCardTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  menuCardSub: {
    fontSize: 12,
    fontWeight: '500',
    color: '#94A3B8',
  },
  rewardCard: {
    backgroundColor: '#EAF2FD',
    borderRadius: 22,
    padding: 18,
    marginBottom: 14,
  },
  rewardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  rewardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  rewardPointLink: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  missionItem: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  missionItemText: {
    flex: 1,
    marginRight: 8,
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  missionDoneText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F766E',
  },
  missionActionText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#2563EB',
  },
  rewardStoreBtn: {
    backgroundColor: '#1D56D8',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  rewardStoreBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  sosBanner: {
    height: 48,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: colors.sosRed,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  sosBannerText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  sosBannerArrow: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  footerHint: {
    fontSize: 12,
    fontWeight: '500',
    color: '#CBD5E1',
    textAlign: 'center',
    marginTop: 4,
  },
});
