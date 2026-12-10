import React, { useCallback, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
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
  meds_missed?: number;
  diets_count: number;
  total_kcal: number;
  target_kcal: number;
  latest_blood_sugar?: number | null;
  latest_blood_pressure?: string | null;
  next_med: {
    medication_id: number;
    drug_name: string;
    dose_time: string;
  } | null;
}

export interface HomeClaimsSummary {
  month_count: number;
  month_amount: number;
  supplement_count: number;
  latest_facility: string | null;
  latest_status: string | null;
}

export interface HomeInsuranceSummary {
  insurance_count: number;
  current_premium: number;
  has_diagnosis: boolean;
  saving_amount: number;
  gap_count: number;
  over_count: number;
  primary_gap: string | null;
}

export interface HomeData {
  user: PublicUser;
  latestReport: InbodyReport | null;
  medications: Medication[];
  latestDiagnosis: AiDiagnosis | null;
  todaySummary?: HomeTodaySummary;
  claimsSummary?: HomeClaimsSummary;
  insuranceSummary?: HomeInsuranceSummary;
}

const SLIDE_LABELS = ['복약', '건강·식단', '실비 청구', '보험 진단'] as const;
const CLAIM_STATUS_LABEL: Record<string, string> = {
  REQ: '접수 완료',
  REV: '심사 중',
  SUP: '서류 보완 필요',
  COM: '지급 완료',
};

export default function Home() {
  const [data, setData] = useState<HomeData | null>(null);
  const [error, setError] = useState('');
  const [slideWidth, setSlideWidth] = useState(0);
  const [slideIdx, setSlideIdx] = useState(0);
  const carouselRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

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
  const medsMissed = summary?.meds_missed ?? 0;
  const dietsCount = summary?.diets_count ?? 0;
  const totalKcal = summary?.total_kcal ?? 0;
  const targetKcal = summary?.target_kcal ?? 1800;
  const nextMed = summary?.next_med ?? null;
  const claims = data?.claimsSummary;
  const ins = data?.insuranceSummary;

  const medProgressPct =
    medsTotal > 0 ? Math.min(100, Math.round((medsTaken / medsTotal) * 100)) : 0;
  const kcalProgressPct =
    targetKcal > 0 && dietsCount > 0
      ? Math.min(100, Math.round((totalKcal / targetKcal) * 100))
      : 0;

  const allMedsDone = medsTotal > 0 && medsTaken >= medsTotal;
  const dietDone = dietsCount > 0;

  const goSlide = (idx: number) => {
    setSlideIdx(idx);
    if (slideWidth > 0) {
      carouselRef.current?.scrollTo({ x: idx * slideWidth, animated: true });
    }
  };

  const handleCarouselScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (slideWidth <= 0) return;
    const next = Math.round(e.nativeEvent.contentOffset.x / slideWidth);
    const clamped = Math.max(0, Math.min(SLIDE_LABELS.length - 1, next));
    if (clamped !== slideIdx) setSlideIdx(clamped);
  };

  // 슬라이드 1: 복약 요약 문구
  const medBadge = !data
    ? '불러오는 중'
    : medsTotal === 0
      ? '등록 전'
      : `${medsTaken} / ${medsTotal} 완료`;
  const medHeadline = !data
    ? '오늘의 복약 일정을 불러오고 있어요'
    : medsTotal === 0
      ? '오늘 예정된 복약 일정이 없어요'
      : allMedsDone
        ? '오늘 예정된 약을 모두 복용했어요!'
        : `오늘 복약 ${medsTaken}/${medsTotal}회 완료`;
  const medSub = !data
    ? '잠시만 기다려 주세요'
    : nextMed
      ? `다음 복약 ${nextMed.dose_time} · ${nextMed.drug_name}`
      : medsMissed > 0
        ? `미복용 ${medsMissed}건 · 복약 캘린더에서 확인해 보세요`
        : medsTotal > 0
          ? '오늘의 복약을 모두 마쳤어요 · 캘린더 보기 ›'
          : '복약 탭에서 드시는 약을 등록해 알림을 받아보세요 ›';

  // 슬라이드 2: 건강·식단 요약 문구
  const healthBadge = !data
    ? '불러오는 중'
    : dietsCount === 0
      ? '기록 전'
      : `식단 ${dietsCount}끼`;
  const healthHeadline = !data
    ? '오늘의 건강 기록을 불러오고 있어요'
    : dietsCount === 0
      ? '아직 오늘 식단 기록이 없어요'
      : `${totalKcal.toLocaleString()} / ${targetKcal.toLocaleString()} kcal`;
  const healthExtras = [
    summary?.latest_blood_sugar ? `혈당 ${Math.round(summary.latest_blood_sugar)}mg/dL` : null,
    summary?.latest_blood_pressure ? `혈압 ${summary.latest_blood_pressure}` : null,
    data?.latestReport?.health_score
      ? `인바디 ${Math.round(Number(data.latestReport.health_score))}점`
      : null,
  ].filter(Boolean);
  const healthSub = !data
    ? '잠시만 기다려 주세요'
    : healthExtras.length > 0
      ? `${healthExtras.join(' · ')} · 건강관리 보기 ›`
      : dietsCount > 0
        ? `${Math.max(0, targetKcal - totalKcal).toLocaleString()} kcal 여유 · 혈당·혈압도 기록해 보세요 ›`
        : '오늘 먹은 식단과 혈당·혈압을 간편하게 기록해 보세요 ›';

  // 슬라이드 3: 실비 청구 현황 문구
  const claimCount = claims?.month_count ?? 0;
  const claimAmount = claims?.month_amount ?? 0;
  const claimSup = claims?.supplement_count ?? 0;
  const claimBadge = !data
    ? '불러오는 중'
    : claimSup > 0
      ? `보완 요청 ${claimSup}건`
      : claimCount > 0
        ? `이번 달 ${claimCount}건`
        : '청구 전';
  const claimHeadline = !data
    ? '실비 청구 내역을 불러오고 있어요'
    : claimCount > 0
      ? `이번 달 ${claimAmount.toLocaleString()}원 청구`
      : '이번 달 실비 청구 내역이 없어요';
  const claimSub = !data
    ? '잠시만 기다려 주세요'
    : claimSup > 0
      ? `서류 보완이 필요한 청구가 ${claimSup}건 있어요 · 바로 보완하기 ›`
      : claims?.latest_facility
        ? `최근: ${claims.latest_facility} (${CLAIM_STATUS_LABEL[claims.latest_status ?? ''] || '접수'}) ›`
        : '병원·약국 영수증을 촬영해 간편하게 청구해 보세요 ›';

  // 슬라이드 4: AI 보험 진단 요약 문구
  const insCount = ins?.insurance_count ?? 0;
  const insSaving = ins?.saving_amount ?? 0;
  const insBadge = !data
    ? '불러오는 중'
    : insCount > 0
      ? `보유 보험 ${insCount}건`
      : '미등록';
  const insHeadline = !data
    ? 'AI 보험 진단 정보를 불러오고 있어요'
    : ins?.has_diagnosis
      ? insSaving > 0
        ? `매월 ${insSaving.toLocaleString()}원 절감 가능`
        : '현재 보험료는 적정 수준이에요'
      : insCount > 0
        ? `월 ${(ins?.current_premium ?? 0).toLocaleString()}원 · 진단 대기 중`
        : '내 보험을 등록하고 AI 진단을 받아보세요';
  const insSub = !data
    ? '잠시만 기다려 주세요'
    : ins?.has_diagnosis
      ? ins.primary_gap
        ? `보장 공백: ${ins.primary_gap} · 맞춤 상품 비교 ›`
        : `과잉 ${ins.over_count}건 · 공백 ${ins.gap_count}건 분석 완료 ›`
      : '복약·검진 이력으로 중복 보장과 보장 공백을 점검해 드려요 ›';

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

        {/* 상단 4장 슬라이드 요약 캐러셀 (복약 · 건강/식단 · 실비 · 보험) */}
        <View
          style={styles.carouselWrap}
          onLayout={(e) => {
            const w = Math.floor(e.nativeEvent.layout.width);
            if (w > 0 && w !== slideWidth) setSlideWidth(w);
          }}
        >
          <ScrollView
            ref={carouselRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={16}
            onScroll={handleCarouselScroll}
            onMomentumScrollEnd={handleCarouselScroll}
          >
            {/* 1. 오늘의 복약 요약 */}
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() => router.push('/medication')}
              style={[
                styles.summaryCard,
                styles.slideCard,
                slideWidth > 0 && { width: slideWidth },
              ]}
            >
              <View style={styles.summaryTopRow}>
                <Text style={styles.summaryLabel}>💊 오늘의 복약 요약</Text>
                <View style={styles.summaryBadge}>
                  <Text style={styles.summaryBadgeText}>{medBadge}</Text>
                </View>
              </View>
              <Text style={styles.summaryTitle} numberOfLines={1}>
                {medHeadline}
              </Text>
              <View style={styles.progressTrack}>
                <View
                  style={[styles.progressFill, { width: `${medProgressPct}%` }]}
                />
              </View>
              <Text style={styles.summaryNextAlert} numberOfLines={1}>
                {medSub}
              </Text>
            </TouchableOpacity>

            {/* 2. 오늘의 건강·식단 요약 */}
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() => router.push('/health')}
              style={[
                styles.summaryCard,
                styles.slideCard,
                styles.slideHealth,
                slideWidth > 0 && { width: slideWidth },
              ]}
            >
              <View style={styles.summaryTopRow}>
                <Text style={styles.summaryLabel}>❤️ 오늘의 건강 · 식단 요약</Text>
                <View style={[styles.summaryBadge, styles.badgeHealth]}>
                  <Text style={[styles.summaryBadgeText, { color: '#047857' }]}>
                    {healthBadge}
                  </Text>
                </View>
              </View>
              <Text style={styles.summaryTitle} numberOfLines={1}>
                {healthHeadline}
              </Text>
              <View style={[styles.progressTrack, { backgroundColor: '#D1FAE5' }]}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${kcalProgressPct}%`, backgroundColor: '#059669' },
                  ]}
                />
              </View>
              <Text style={styles.summaryNextAlert} numberOfLines={1}>
                {healthSub}
              </Text>
            </TouchableOpacity>

            {/* 3. 실비 청구 현황 */}
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() =>
                router.push(claimCount > 0 ? '/claim?tab=history' : '/claim')
              }
              style={[
                styles.summaryCard,
                styles.slideCard,
                styles.slideClaim,
                slideWidth > 0 && { width: slideWidth },
              ]}
            >
              <View style={styles.summaryTopRow}>
                <Text style={styles.summaryLabel}>🧾 실비 청구 현황</Text>
                <View
                  style={[
                    styles.summaryBadge,
                    claimSup > 0 ? styles.badgeDanger : styles.badgeBlue,
                  ]}
                >
                  <Text
                    style={[
                      styles.summaryBadgeText,
                      { color: claimSup > 0 ? '#B91C1C' : '#1D4ED8' },
                    ]}
                  >
                    {claimBadge}
                  </Text>
                </View>
              </View>
              <Text style={styles.summaryTitle} numberOfLines={1}>
                {claimHeadline}
              </Text>
              <Text style={styles.slideSpacerText} numberOfLines={2}>
                {claimSub}
              </Text>
            </TouchableOpacity>

            {/* 4. AI 보험 진단 요약 */}
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() => router.push('/insurance')}
              style={[
                styles.summaryCard,
                styles.slideCard,
                styles.slideInsurance,
                slideWidth > 0 && { width: slideWidth },
              ]}
            >
              <View style={styles.summaryTopRow}>
                <Text style={[styles.summaryLabel, { color: '#CBD5E1' }]}>
                  🛡️ AI 보험 진단 요약
                </Text>
                <View style={styles.badgeNavy}>
                  <Text style={styles.badgeNavyText}>{insBadge}</Text>
                </View>
              </View>
              <Text
                style={[styles.summaryTitle, { color: '#FFFFFF' }]}
                numberOfLines={1}
              >
                {insHeadline}
              </Text>
              <Text style={styles.slideNavySub} numberOfLines={2}>
                {insSub}
              </Text>
            </TouchableOpacity>
          </ScrollView>

          {/* 슬라이드 탭 인디케이터 (스와이프 + 클릭 전환 모두 지원) */}
          <View style={styles.slideNavRow}>
            {SLIDE_LABELS.map((label, idx) => {
              const active = idx === slideIdx;
              return (
                <Pressable
                  key={label}
                  onPress={() => goSlide(idx)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[styles.slidePill, active && styles.slidePillActive]}
                >
                  <View
                    style={[styles.slideDot, active && styles.slideDotActive]}
                  />
                  <Text
                    style={[
                      styles.slidePillText,
                      active && styles.slidePillTextActive,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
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
  carouselWrap: {
    marginBottom: 24,
  },
  summaryCard: {
    backgroundColor: '#E6F7F2',
    borderRadius: 22,
    padding: 20,
  },
  slideCard: {
    minHeight: 138,
    justifyContent: 'space-between',
  },
  slideHealth: {
    backgroundColor: '#ECFDF5',
  },
  slideClaim: {
    backgroundColor: '#EFF6FF',
  },
  slideInsurance: {
    backgroundColor: '#1E293B',
  },
  badgeHealth: {
    backgroundColor: '#D1FAE5',
  },
  badgeBlue: {
    backgroundColor: '#DBEAFE',
  },
  badgeDanger: {
    backgroundColor: '#FEE2E2',
  },
  badgeNavy: {
    backgroundColor: '#334155',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  badgeNavyText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#5EEAD4',
  },
  slideSpacerText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
    lineHeight: 19,
  },
  slideNavySub: {
    fontSize: 13,
    fontWeight: '600',
    color: '#94A3B8',
    lineHeight: 19,
  },
  slideNavRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },
  slidePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
  },
  slidePillActive: {
    backgroundColor: '#E6F7F2',
  },
  slideDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
  },
  slideDotActive: {
    backgroundColor: '#14806C',
  },
  slidePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  slidePillTextActive: {
    color: '#0F766E',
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
