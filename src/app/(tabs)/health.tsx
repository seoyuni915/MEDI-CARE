import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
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
import type {
  DietLog,
  HealthMetricLog,
  HealthMetricType,
  InbodyReport,
  WidgetConfig,
  WidgetId,
} from '../../../types/database';
import { Screen } from '@/components/ui';
import { colors } from '@/constants/theme';
import { ApiError, NetworkError, request } from '@/lib/api';
import { confirmDialog, notify } from '@/lib/format';
import {
  DEFAULT_ACTIVE_WIDGETS,
  formatYearMonth,
  getScoreSubtitle,
} from '@/components/health/constants';
import WidgetEditorSheet from '@/components/health/WidgetEditorSheet';
import MealRecordModal, {
  type MealType,
} from '@/components/health/MealRecordModal';
import MetricRecordModal from '@/components/health/MetricRecordModal';
import ReportCreateModal, {
  type ReportPreviewValues,
} from '@/components/health/ReportCreateModal';

interface HealthSummaryResponse {
  date: string;
  points: number;
  height_cm?: number | null;
  target_kcal: number;
  total_kcal: number;
  remaining_kcal: number;
  widget_config: WidgetConfig;
  diets: DietLog[];
  metrics: Partial<Record<HealthMetricType, HealthMetricLog>>;
}

const BODY_PROMPT_ICON_SVG =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="%230F766E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>';

interface ReportListResponse {
  points: number;
  reports: InbodyReport[];
}

export default function HealthScreen() {
  const [segment, setSegment] = useState<'manage' | 'report'>('manage');

  // 건강관리 상태 (프레임 6)
  const [summary, setSummary] = useState<HealthSummaryResponse | null>(null);
  const [reports, setReports] = useState<InbodyReport[]>([]);
  const [points, setPoints] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');

  // 모달 / 바텀시트 상태
  const [widgetSheetOpen, setWidgetSheetOpen] = useState(false);
  const [savingWidgets, setSavingWidgets] = useState(false);

  const [mealModalOpen, setMealModalOpen] = useState(false);
  const [selectedMeal, setSelectedMeal] = useState<MealType>('저녁');
  const [savingMeal, setSavingMeal] = useState(false);

  const [metricModalType, setMetricModalType] =
    useState<HealthMetricType | null>(null);
  const [savingMetric, setSavingMetric] = useState(false);
  const [deletingMetric, setDeletingMetric] = useState(false);

  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportPreview, setReportPreview] =
    useState<ReportPreviewValues | null>(null);
  const [creatingReport, setCreatingReport] = useState(false);

  // 건강 탭 최초 진입 시 신체정보 미등록 회원 안내 팝업 (1회만 노출)
  const [bodyPromptOpen, setBodyPromptOpen] = useState(false);
  const [infoToast, setInfoToast] = useState('');
  const bodyPromptDismissedRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setInfoToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setInfoToast('');
    }, 3500);
  }, []);

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [sumRes, repRes] = await Promise.all([
        request<HealthSummaryResponse>('/api/health/summary', { auth: true }),
        request<ReportListResponse>('/api/health/reports', { auth: true }),
      ]);
      setSummary(sumRes);
      setReports(repRes.reports);
      setPoints(sumRes.points);

      const alreadySeen =
        Boolean(sumRes.widget_config?.body_prompt_seen) ||
        bodyPromptDismissedRef.current;

      if (sumRes.height_cm == null && !alreadySeen) {
        setBodyPromptOpen(true);
      } else {
        setBodyPromptOpen(false);
      }
    } catch (err) {
      setError(
        err instanceof NetworkError
          ? '네트워크에 연결할 수 없습니다.'
          : err instanceof ApiError
            ? err.message
            : '건강 정보를 불러오지 못했습니다.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadAll();
    }, [loadAll]),
  );

  // 최초 신체정보 팝업 '나중에' 클릭 시 1회 표시 완료 처리 + 마이페이지 안내 토스트
  const handleDismissBodyPrompt = () => {
    bodyPromptDismissedRef.current = true;
    setBodyPromptOpen(false);
    showToast('언제든 마이페이지 > 내 신체 정보 설정에서 입력할 수 있어요');

    const active = summary?.widget_config?.active ?? DEFAULT_ACTIVE_WIDGETS;
    request('/api/users/me/widgets', {
      method: 'PUT',
      auth: true,
      body: { active, body_prompt_seen: true },
    }).catch(() => {});
  };

  // 프레임 7: 위젯 적용 완료
  const handleApplyWidgets = async (nextActive: WidgetId[]) => {
    setSavingWidgets(true);
    try {
      const res = await request<{ widget_config: WidgetConfig }>(
        '/api/users/me/widgets',
        {
          method: 'PUT',
          auth: true,
          body: { active: nextActive },
        },
      );
      setSummary((prev) =>
        prev ? { ...prev, widget_config: res.widget_config } : prev,
      );
      setWidgetSheetOpen(false);
    } catch (err) {
      notify(
        '위젯 저장 실패',
        err instanceof ApiError
          ? err.message
          : '네트워크 상태를 확인해 주세요.',
      );
    } finally {
      setSavingWidgets(false);
    }
  };

  // 식단 저장 (+5P / 권장칼로리 +50P)
  const handleSaveMeal = async (payload: {
    meal_type: MealType;
    menu_summary: string;
    intake_kcal: number;
    nutrition_info?: string;
  }) => {
    setSavingMeal(true);
    try {
      const res = await request<{
        diet_id: number;
        earned_points: number;
        points: number;
      }>('/api/health/diets', {
        method: 'POST',
        auth: true,
        body: payload,
      });
      setMealModalOpen(false);
      await loadAll();
      if (res.earned_points > 0) {
        notify(
          '식단 기록 완료!',
          `+${res.earned_points}P가 적립되었습니다. (보유 ${res.points.toLocaleString()}P)`,
        );
      }
    } catch (err) {
      notify(
        '식단 기록 실패',
        err instanceof ApiError
          ? err.message
          : '네트워크 상태를 확인해 주세요.',
      );
    } finally {
      setSavingMeal(false);
    }
  };

  const handleDeleteMeal = async (dietId: number) => {
    try {
      await request(`/api/health/diets/${dietId}`, {
        method: 'DELETE',
        auth: true,
      });
      await loadAll();
    } catch {
      notify('삭제 실패', '식단 기록을 삭제하지 못했습니다.');
    }
  };

  // 수분 +1잔 원탭 즉시 기록
  const handleIncrementWater = async () => {
    const currentCups = Number(summary?.metrics?.WATER?.value_primary ?? 0);
    const waterGoal = summary?.widget_config?.water_goal ?? 8;
    const nextCups = currentCups >= waterGoal ? 0 : currentCups + 1;
    try {
      await request('/api/health/metrics', {
        method: 'POST',
        auth: true,
        body: {
          metric_type: 'WATER',
          value_primary: nextCups,
        },
      });
      await loadAll();
    } catch {
      notify('기록 실패', '수분 섭취를 저장하지 못했습니다.');
    }
  };

  // 위젯 수치 저장
  const handleSaveMetric = async (payload: {
    metric_type: HealthMetricType;
    value_primary?: number;
    value_secondary?: number;
    memo?: string;
  }) => {
    setSavingMetric(true);
    try {
      const res = await request<{
        earned_points: number;
        points: number;
      }>('/api/health/metrics', {
        method: 'POST',
        auth: true,
        body: payload,
      });
      setMetricModalType(null);
      await loadAll();
      if (res.earned_points > 0) {
        notify(
          '건강 수치 기록 완료!',
          `+${res.earned_points}P가 적립되었습니다. (보유 ${res.points.toLocaleString()}P)`,
        );
      }
    } catch (err) {
      notify(
        '기록 실패',
        err instanceof ApiError
          ? err.message
          : '네트워크 상태를 확인해 주세요.',
      );
    } finally {
      setSavingMetric(false);
    }
  };

  // 위젯 수치 삭제 (혈당 · 혈압)
  const handleDeleteMetric = async (metricType: HealthMetricType) => {
    const label = metricType === 'BLOOD_SUGAR' ? '공복 혈당' : '혈압';
    const ok = await confirmDialog(
      '기록 삭제',
      `오늘 기록한 ${label} 수치를 삭제할까요?`,
      '삭제',
    );
    if (!ok) return;

    setDeletingMetric(true);
    try {
      await request(`/api/health/metrics/${metricType}`, {
        method: 'DELETE',
        auth: true,
      });
      setMetricModalType(null);
      await loadAll();
    } catch (err) {
      notify(
        '삭제 실패',
        err instanceof ApiError
          ? err.message
          : '기록을 삭제하지 못했습니다.',
      );
    } finally {
      setDeletingMetric(false);
    }
  };

  // 프레임 8: 250P 건강리포트 생성 모달 열기
  const handleOpenCreateReport = async () => {
    try {
      const prev = await request<ReportPreviewValues>(
        '/api/health/reports/preview',
        { auth: true },
      );
      setReportPreview(prev);
      setReportModalOpen(true);
    } catch (err) {
      notify(
        '불러오기 실패',
        err instanceof ApiError
          ? err.message
          : '네트워크 상태를 확인해 주세요.',
      );
    }
  };

  // 프레임 8: 250P 건강리포트 생성 실행
  const handleCreateReport = async (payload: {
    height_cm: number;
    weight: number;
    skeletal_muscle: number;
    body_fat: number;
    bmi: number;
    est_hba1c: number;
    monthly_adherence: number;
  }) => {
    setCreatingReport(true);
    try {
      const res = await request<{
        report_id: number;
        health_score: number;
        points: number;
      }>('/api/health/reports', {
        method: 'POST',
        auth: true,
        body: payload,
      });
      setReportModalOpen(false);
      setPoints(res.points);
      await loadAll();
      router.push({
        pathname: '/health-report/[id]',
        params: { id: String(res.report_id) },
      });
    } catch (err) {
      notify(
        '리포트 생성 실패',
        err instanceof ApiError
          ? err.message
          : '네트워크 상태를 확인해 주세요.',
      );
    } finally {
      setCreatingReport(false);
    }
  };

  // 파생 계산 값
  const targetKcal = summary?.target_kcal ?? 1800;
  const totalKcal = summary?.total_kcal ?? 0;
  const remainingKcal = targetKcal - totalKcal;
  const kcalPercent = Math.min(100, Math.round((totalKcal / targetKcal) * 100));
  const activeWidgets = summary?.widget_config?.active ?? DEFAULT_ACTIVE_WIDGETS;
  const diets = summary?.diets ?? [];
  const metrics = summary?.metrics ?? {};

  const getMealCardData = (meal: MealType) => {
    const items = diets.filter((d) => d.meal_type === meal);
    if (items.length === 0) return null;
    const kcalSum = items.reduce((s, i) => s + (Number(i.intake_kcal) || 0), 0);
    const menus = items
      .map((i) => i.menu_summary)
      .filter(Boolean)
      .join('·');
    return { kcalSum, menus };
  };

  const renderWidgetCard = (widgetId: WidgetId) => {
    if (widgetId === 'blood_sugar') {
      const m = metrics.BLOOD_SUGAR;
      const val = m?.value_primary ? `${Math.round(Number(m.value_primary))} mg/dL` : '기록 전';
      const sub = m?.status_label || '눌러서 기록';
      return (
        <TouchableOpacity
          key={widgetId}
          style={styles.widgetCard}
          activeOpacity={0.78}
          onPress={() => setMetricModalType('BLOOD_SUGAR')}
        >
          <Text style={styles.widgetLabel} numberOfLines={1}>
            공복 혈당 (CGM 연동)
          </Text>
          <Text style={styles.widgetValue} numberOfLines={1}>
            {val}
          </Text>
          <Text style={styles.widgetStatusTeal} numberOfLines={1}>
            {sub}
          </Text>
        </TouchableOpacity>
      );
    }

    if (widgetId === 'blood_pressure') {
      const m = metrics.BLOOD_PRESSURE;
      const val =
        m?.value_primary && m?.value_secondary
          ? `${Math.round(Number(m.value_primary))} / ${Math.round(Number(m.value_secondary))}`
          : '기록 전';
      const sub = m?.status_label || '눌러서 기록';
      return (
        <TouchableOpacity
          key={widgetId}
          style={styles.widgetCard}
          activeOpacity={0.78}
          onPress={() => setMetricModalType('BLOOD_PRESSURE')}
        >
          <Text style={styles.widgetLabel} numberOfLines={1}>
            혈압 (수축/이완)
          </Text>
          <Text style={styles.widgetValue} numberOfLines={1}>
            {val}
          </Text>
          <Text style={styles.widgetStatusBlue} numberOfLines={1}>
            {sub}
          </Text>
        </TouchableOpacity>
      );
    }

    if (widgetId === 'water') {
      const cups = Math.round(Number(metrics.WATER?.value_primary ?? 0));
      const goal = summary?.widget_config?.water_goal ?? 8;
      return (
        <TouchableOpacity
          key={widgetId}
          style={styles.widgetCard}
          activeOpacity={0.78}
          onPress={handleIncrementWater}
        >
          <Text style={styles.widgetLabel} numberOfLines={1}>
            오늘 수분 섭취
          </Text>
          <Text style={styles.widgetValue} numberOfLines={1}>
            {cups} / {goal} 잔
          </Text>
          <Text style={styles.widgetStatusTeal} numberOfLines={1}>
            {cups >= goal ? '오늘 목표 달성 ✓' : '+1잔 마시기 체크'}
          </Text>
        </TouchableOpacity>
      );
    }

    if (widgetId === 'condition') {
      const m = metrics.CONDITION;
      return (
        <TouchableOpacity
          key={widgetId}
          style={styles.widgetCard}
          activeOpacity={0.78}
          onPress={() => setMetricModalType('CONDITION')}
        >
          <Text style={styles.widgetLabel} numberOfLines={1}>
            복약 후 컨디션
          </Text>
          <Text style={styles.widgetValueSm} numberOfLines={1}>
            {m?.memo || '기록 전'}
          </Text>
          <Text style={styles.widgetStatusPurple} numberOfLines={1}>
            {m?.memo ? '오늘 체크 완료 (+10P)' : '증상 메모 (+10P)'}
          </Text>
        </TouchableOpacity>
      );
    }

    if (widgetId === 'weight_bmi') {
      const m = metrics.WEIGHT;
      const val = m?.value_primary ? `${Number(m.value_primary).toFixed(1)} kg` : '기록 전';
      const sub = m?.value_secondary
        ? `BMI ${Number(m.value_secondary).toFixed(1)}`
        : m?.status_label || '체중·BMI 입력';
      return (
        <TouchableOpacity
          key={widgetId}
          style={styles.widgetCard}
          activeOpacity={0.78}
          onPress={() => setMetricModalType('WEIGHT')}
        >
          <Text style={styles.widgetLabel} numberOfLines={1}>
            체중 · BMI 변화
          </Text>
          <Text style={styles.widgetValue} numberOfLines={1}>
            {val}
          </Text>
          <Text style={styles.widgetStatusTeal} numberOfLines={1}>
            {sub}
          </Text>
        </TouchableOpacity>
      );
    }

    // steps
    const m = metrics.STEPS;
    const steps = m?.value_primary ? Number(m.value_primary).toLocaleString() : '0';
    const mins = m?.value_secondary ? `${Math.round(Number(m.value_secondary))}분` : '운동 기록';
    return (
      <TouchableOpacity
        key={widgetId}
        style={styles.widgetCard}
        activeOpacity={0.78}
        onPress={() => setMetricModalType('STEPS')}
      >
        <Text style={styles.widgetLabel} numberOfLines={1}>
          오늘 걸음 수 · 운동
        </Text>
        <Text style={styles.widgetValue} numberOfLines={1}>
          {steps} 보
        </Text>
        <Text style={styles.widgetStatusBlue} numberOfLines={1}>
          {Number(m?.value_primary ?? 0) >= 6000
            ? '6,000보 달성 (+10P)'
            : `${mins} · 미션 +10P`}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <Screen background="#FFFFFF">
      <StatusBar barStyle="dark-content" />

      {/* 상단 고정 헤더 */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>
            {segment === 'manage' ? '건강관리' : '건강리포트'}
          </Text>
          <Text style={styles.headerSub}>
            {segment === 'manage'
              ? '오늘 먹은 칼로리와 맞춤 건강 수치를 관리해요'
              : '인바디 형식의 체성분·대사 종합 분석 결과예요'}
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
            <Text style={styles.pointPillText}>{points.toLocaleString()}P</Text>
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

      {/* 상단 세그먼트 토글: 건강관리 | 건강리포트 */}
      <View style={styles.segmentWrap}>
        <View style={styles.segmentTrack}>
          <Pressable
            onPress={() => setSegment('manage')}
            style={[
              styles.segmentBtn,
              segment === 'manage' && styles.segmentBtnActive,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                segment === 'manage' && styles.segmentTextActive,
              ]}
            >
              건강관리
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setSegment('report')}
            style={[
              styles.segmentBtn,
              segment === 'report' && styles.segmentBtnActive,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                segment === 'report' && styles.segmentTextActive,
              ]}
            >
              건강리포트
            </Text>
          </Pressable>
        </View>
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>⚠ {error}</Text>
          <Pressable onPress={loadAll} style={styles.retryBtn}>
            <Text style={styles.retryText}>다시 시도</Text>
          </Pressable>
        </View>
      ) : null}

      {/* 신체 정보 미입력 회원용 비침습 1줄 안내 배너 */}
      {summary && summary.height_cm == null ? (
        <Pressable
          onPress={() => router.push('/health-profile')}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.bodyHintBanner,
            pressed && { opacity: 0.85 },
          ]}
        >
          <Text style={styles.bodyHintText} numberOfLines={1}>
            📏 키·체중을 입력하면 맞춤 점수가 정확해져요
          </Text>
          <Text style={styles.bodyHintAction}>입력 ›</Text>
        </Pressable>
      ) : null}

      {loading && !summary ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.teal} />
        </View>
      ) : segment === 'manage' ? (
        /* ═══════════════ 프레임 6: 건강관리 ═══════════════ */
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* 오늘 하루 섭취 칼로리 카드 */}
          <View style={styles.kcalCard}>
            <View style={styles.kcalTopRow}>
              <Text style={styles.kcalLabel}>오늘 하루 섭취 칼로리</Text>
              <Text style={styles.kcalTarget}>
                권장 {targetKcal.toLocaleString()} kcal
              </Text>
            </View>

            <View style={styles.kcalValueRow}>
              <Text style={styles.kcalBig}>{totalKcal.toLocaleString()}</Text>
              <Text style={styles.kcalRest}>
                {' '}
                / {targetKcal.toLocaleString()} kcal (
                {remainingKcal >= 0
                  ? `${remainingKcal.toLocaleString()} kcal 여유`
                  : `${Math.abs(remainingKcal).toLocaleString()} kcal 초과`}
                )
              </Text>
            </View>

            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${kcalPercent}%`,
                    backgroundColor:
                      remainingKcal < 0 ? '#F59E0B' : '#14806C',
                  },
                ]}
              />
            </View>

            <Text style={styles.kcalFooter}>
              권장 칼로리 섭취 완료 시 +50P
            </Text>
          </View>

          {/* 오늘의 식단 관리 (2x2 그리드: 아침·점심·저녁·간식) */}
          <Text style={styles.sectionTitle}>오늘의 식단 관리</Text>
          <View style={styles.mealRow}>
            {(['아침', '점심', '저녁', '간식'] as const).map((meal) => {
              const info = getMealCardData(meal);
              const titleText = meal === '간식' ? '간식' : `${meal} 식사`;
              const emptySub = meal === '간식' ? '촬영/입력' : '촬영/입력 (+5P)';
              if (info) {
                return (
                  <TouchableOpacity
                    key={meal}
                    style={styles.mealCard}
                    activeOpacity={0.78}
                    onPress={() => {
                      setSelectedMeal(meal);
                      setMealModalOpen(true);
                    }}
                  >
                    <Text style={styles.mealTitle}>{titleText}</Text>
                    <Text style={styles.mealKcal}>
                      {info.kcalSum.toLocaleString()} kcal
                    </Text>
                    <Text style={styles.mealMenu} numberOfLines={1}>
                      {info.menus}
                    </Text>
                  </TouchableOpacity>
                );
              }
              return (
                <TouchableOpacity
                  key={meal}
                  style={styles.mealEmptyCard}
                  activeOpacity={0.78}
                  onPress={() => {
                    setSelectedMeal(meal);
                    setMealModalOpen(true);
                  }}
                >
                  <Text style={styles.mealEmptyTitle}>+ {meal} 기록</Text>
                  <Text style={styles.mealEmptySub}>{emptySub}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* 나의 맞춤 건강 위젯 (2열 그리드) */}
          <Text style={styles.sectionTitle}>나의 맞춤 건강 위젯</Text>
          <View style={styles.widgetGrid}>
            {activeWidgets.map((id) => renderWidgetCard(id))}

            {/* + 맞춤 위젯 추가 카드 (프레임 7 트리거) */}
            <TouchableOpacity
              style={styles.widgetAddCard}
              activeOpacity={0.78}
              onPress={() => setWidgetSheetOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="맞춤 위젯 추가"
            >
              <Text style={styles.widgetAddTitle}>+ 맞춤 위젯 추가</Text>
              <Text style={styles.widgetAddSub}>체중 · 걸음수 · 수면 등</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      ) : (
        /* ═══════════════ 프레임 8: 건강리포트 목록 ═══════════════ */
        <View style={styles.reportWrap}>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.reportListContent}
            showsVerticalScrollIndicator={false}
          >
            {reports.length === 0 ? (
              <View style={styles.emptyReportBox}>
                <Text style={styles.emptyReportTitle}>
                  아직 생성된 건강리포트가 없어요
                </Text>
                <Text style={styles.emptyReportSub}>
                  아래 버튼을 눌러 250P로 첫 인바디 종합 건강리포트를 생성해 보세요!
                </Text>
              </View>
            ) : (
              reports.map((rep) => {
                const ym = formatYearMonth(rep.created_at);
                const score = Number(rep.health_score ?? 0);
                const subText = getScoreSubtitle(score, rep.delta_score);
                return (
                  <TouchableOpacity
                    key={rep.report_id}
                    style={styles.reportCard}
                    activeOpacity={0.85}
                    onPress={() =>
                      router.push({
                        pathname: '/health-report/[id]',
                        params: { id: String(rep.report_id) },
                      })
                    }
                  >
                    <View style={styles.reportCardLeft}>
                      <Text style={styles.reportCardOverline}>
                        MEDI:CARE INBODY REPORT · {ym}
                      </Text>
                      <Text style={styles.reportCardTitle}>종합 건강 점수</Text>
                      <Text style={styles.reportCardDelta}>{subText}</Text>
                    </View>
                    <View style={styles.reportScoreBox}>
                      <Text style={styles.reportScoreNum}>{score}</Text>
                      <Text style={styles.reportScoreUnit}> 점</Text>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>

          <View style={styles.reportCtaWrap}>
            <TouchableOpacity
              style={styles.reportCtaBtn}
              activeOpacity={0.85}
              onPress={handleOpenCreateReport}
            >
              <Text style={styles.reportCtaText}>
                250P 사용하여 건강리포트 생성하기 &gt;
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* 프레임 7: 맞춤 건강 위젯 추가 · 편집 바텀시트 */}
      <WidgetEditorSheet
        visible={widgetSheetOpen}
        activeWidgets={activeWidgets}
        saving={savingWidgets}
        onClose={() => setWidgetSheetOpen(false)}
        onApply={handleApplyWidgets}
      />

      {/* 식단 입력 모달 */}
      <MealRecordModal
        visible={mealModalOpen}
        initialMealType={selectedMeal}
        existingDiets={diets}
        saving={savingMeal}
        onClose={() => setMealModalOpen(false)}
        onSubmit={handleSaveMeal}
        onDelete={handleDeleteMeal}
      />

      {/* 건강 위젯 수치 입력 모달 */}
      <MetricRecordModal
        visible={metricModalType !== null}
        metricType={metricModalType}
        current={metricModalType ? metrics[metricModalType] : undefined}
        defaultHeightCm={summary?.height_cm}
        saving={savingMetric}
        deleting={deletingMetric}
        onClose={() => setMetricModalType(null)}
        onSubmit={handleSaveMetric}
        onDelete={handleDeleteMetric}
      />

      {/* 250P 건강리포트 생성 모달 */}
      <ReportCreateModal
        visible={reportModalOpen}
        currentPoints={points}
        preview={reportPreview}
        saving={creatingReport}
        onClose={() => setReportModalOpen(false)}
        onCreate={handleCreateReport}
      />

      {/* 건강 탭 최초 접속 시 개인 신체정보 입력 동의 중앙 팝업 (1회만 노출) */}
      <Modal
        visible={bodyPromptOpen}
        transparent
        animationType="fade"
        onRequestClose={handleDismissBodyPrompt}
        statusBarTranslucent
      >
        <View style={styles.promptRoot}>
          <Pressable
            style={styles.promptBackdrop}
            onPress={handleDismissBodyPrompt}
          />
          <View style={styles.promptCard}>
            <View style={styles.promptIconCircle}>
              <Image
                source={{ uri: BODY_PROMPT_ICON_SVG }}
                style={styles.promptIcon}
                contentFit="contain"
              />
            </View>

            <Text style={styles.promptTitle}>
              맞춤 신체 정보를 입력해 볼까요?
            </Text>
            <Text style={styles.promptDesc}>
              키·몸무게 등 개인 신체 정보를 입력해 주시면{'\n'}
              나에게 맞는 권장 칼로리와 인바디 표준 점수를{'\n'}
              정확하게 계산해 드려요.
            </Text>

            <View style={styles.promptActions}>
              <Pressable
                onPress={handleDismissBodyPrompt}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.promptCancelBtn,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={styles.promptCancelText}>나중에</Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  bodyPromptDismissedRef.current = true;
                  setBodyPromptOpen(false);
                  const active =
                    summary?.widget_config?.active ?? DEFAULT_ACTIVE_WIDGETS;
                  request('/api/users/me/widgets', {
                    method: 'PUT',
                    auth: true,
                    body: { active, body_prompt_seen: true },
                  }).catch(() => {});
                  router.push('/health-profile');
                }}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.promptConfirmBtn,
                  pressed && { opacity: 0.88 },
                ]}
              >
                <Text style={styles.promptConfirmText}>동의하고 입력하기</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* 마이페이지 설정 안내 토스트 */}
      {infoToast ? (
        <View pointerEvents="none" style={styles.toastWrap}>
          <View style={styles.toastPill}>
            <Text style={styles.toastText}>{infoToast}</Text>
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 14,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#1E293B',
    letterSpacing: -0.5,
    marginBottom: 4,
  },
  headerSub: {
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
  segmentWrap: {
    paddingHorizontal: 22,
    marginBottom: 16,
  },
  segmentTrack: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    padding: 4,
  },
  segmentBtn: {
    flex: 1,
    height: 40,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: '#1E9886',
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#64748B',
  },
  segmentTextActive: {
    color: '#FFFFFF',
  },
  errorBox: {
    marginHorizontal: 22,
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  errorText: { fontSize: 13, fontWeight: '600', color: colors.error, flex: 1 },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.error,
  },
  retryText: { fontSize: 12, fontWeight: '700', color: colors.error },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 22,
    paddingBottom: 28,
  },
  kcalCard: {
    backgroundColor: '#E6F7F2',
    borderRadius: 22,
    padding: 20,
    marginBottom: 24,
  },
  kcalTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  kcalLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F766E',
  },
  kcalTarget: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  kcalValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    marginBottom: 14,
  },
  kcalBig: {
    fontSize: 26,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.6,
  },
  kcalRest: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  progressTrack: {
    width: '100%',
    height: 7,
    backgroundColor: '#CBECE3',
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 12,
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  kcalFooter: {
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
  mealRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 24,
  },
  mealCard: {
    width: '48%',
    minHeight: 88,
    backgroundColor: '#F8FAFC',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    padding: 14,
    justifyContent: 'center',
  },
  mealTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  mealKcal: {
    fontSize: 15,
    fontWeight: '800',
    color: '#14806C',
    marginBottom: 4,
  },
  mealMenu: {
    fontSize: 11,
    fontWeight: '500',
    color: '#94A3B8',
  },
  mealEmptyCard: {
    width: '48%',
    minHeight: 88,
    backgroundColor: '#EEFBF7',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#CBECE3',
    padding: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealEmptyTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F766E',
    marginBottom: 4,
  },
  mealEmptySub: {
    fontSize: 11,
    fontWeight: '500',
    color: '#64748B',
  },
  widgetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  widgetCard: {
    width: '48%',
    minHeight: 106,
    backgroundColor: '#F8FAFC',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    padding: 16,
    justifyContent: 'space-between',
  },
  widgetLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    marginBottom: 6,
  },
  widgetValue: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.4,
    marginBottom: 6,
  },
  widgetValueSm: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
  },
  widgetStatusTeal: {
    fontSize: 12,
    fontWeight: '700',
    color: '#14806C',
  },
  widgetStatusBlue: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2563EB',
  },
  widgetStatusPurple: {
    fontSize: 12,
    fontWeight: '700',
    color: '#7C3AED',
  },
  widgetAddCard: {
    width: '48%',
    minHeight: 106,
    backgroundColor: '#EEFBF7',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#CBECE3',
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  widgetAddTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F766E',
    marginBottom: 6,
  },
  widgetAddSub: {
    fontSize: 11,
    fontWeight: '500',
    color: '#64748B',
  },
  // 프레임 8: 건강리포트
  reportWrap: {
    flex: 1,
  },
  reportListContent: {
    paddingHorizontal: 22,
    paddingBottom: 20,
    gap: 14,
  },
  emptyReportBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    padding: 28,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    marginTop: 12,
  },
  emptyReportTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1E293B',
    marginBottom: 6,
  },
  emptyReportSub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
  },
  reportCard: {
    backgroundColor: '#1E293B',
    borderRadius: 20,
    paddingVertical: 20,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reportCardLeft: {
    flex: 1,
    paddingRight: 10,
  },
  reportCardOverline: {
    fontSize: 11,
    fontWeight: '600',
    color: '#94A3B8',
    letterSpacing: 0.3,
    marginBottom: 6,
  },
  reportCardTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: 6,
  },
  reportCardDelta: {
    fontSize: 12,
    fontWeight: '600',
    color: '#34D399',
  },
  reportScoreBox: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  reportScoreNum: {
    fontSize: 32,
    fontWeight: '800',
    color: '#34D399',
    letterSpacing: -0.6,
  },
  reportScoreUnit: {
    fontSize: 14,
    fontWeight: '700',
    color: '#E2E8F0',
  },
  reportCtaWrap: {
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 16,
    backgroundColor: '#FFFFFF',
  },
  reportCtaBtn: {
    height: 54,
    borderRadius: 16,
    backgroundColor: '#1E9886',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reportCtaText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  promptRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  promptBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
  },
  promptCard: {
    width: '100%',
    maxWidth: 336,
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
  promptIconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#E6F7F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  promptIcon: {
    width: 26,
    height: 26,
  },
  promptTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.4,
    marginBottom: 8,
    textAlign: 'center',
  },
  promptDesc: {
    fontSize: 13,
    fontWeight: '500',
    color: '#64748B',
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 22,
  },
  promptActions: {
    flexDirection: 'row',
    gap: 10,
    alignSelf: 'stretch',
  },
  promptCancelBtn: {
    flex: 0.85,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  promptCancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  promptConfirmBtn: {
    flex: 1.35,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#1E9886',
    alignItems: 'center',
    justifyContent: 'center',
  },
  promptConfirmText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  bodyHintBanner: {
    marginHorizontal: 22,
    marginBottom: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bodyHintText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  bodyHintAction: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0F766E',
  },
  toastWrap: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 18,
    alignItems: 'center',
  },
  toastPill: {
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 14,
  },
  toastText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
    textAlign: 'center',
  },
});
