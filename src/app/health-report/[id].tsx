import React, { useCallback, useEffect, useState } from 'react';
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
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import type { InbodyReport } from '../../../types/database';
import { Screen } from '@/components/ui';
import { colors } from '@/constants/theme';
import { ApiError, request } from '@/lib/api';
import { notify } from '@/lib/format';
import {
  saveHealthReportPdf,
  shareHealthReportForClinic,
  type ReportExportData,
} from '@/components/health/reportPdf';

const TRASH_ICON_SVG =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="%2364748B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';

const TRASH_RED_SVG =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="%23DC2626" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';
import {
  evalAdherence,
  evalBmi,
  evalBodyFat,
  evalHba1c,
  evalMuscle,
  evalWeight,
  formatYearMonth,
  getScoreSubtitle,
} from '@/components/health/constants';

interface ReportDetailResponse {
  user_name: string;
  user_gender?: 'M' | 'F' | null;
  report: InbodyReport;
}

// 프레임 9 — 인바디 건강리포트 상세
export default function HealthReportDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [data, setData] = useState<ReportDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState<'pdf' | 'share' | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    setError('');
    setLoading(true);
    try {
      const res = await request<ReportDetailResponse>(
        `/api/health/reports/${id}`,
        { auth: true },
      );
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : '건강리포트를 불러오지 못했습니다.',
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/health');
  };

  const handleConfirmDelete = async () => {
    const targetId = data?.report?.report_id ?? (Array.isArray(id) ? id[0] : id);
    if (!targetId || deleting) return;
    setDeleting(true);
    setError('');
    try {
      await request<{ deleted: boolean }>(`/api/health/reports/${targetId}`, {
        method: 'DELETE',
        auth: true,
      });
      setDeleteModalOpen(false);
      router.replace('/health');
    } catch (err) {
      setDeleteModalOpen(false);
      setError(
        err instanceof ApiError
          ? `삭제 실패: ${err.message} (백엔드 서버가 최신 상태인지 확인해 주세요)`
          : '리포트를 삭제하지 못했습니다. 서버 연결을 확인해 주세요.',
      );
    } finally {
      setDeleting(false);
    }
  };

  const report = data?.report;
  const ym = formatYearMonth(report?.created_at);
  const score = Number(report?.health_score ?? 82);
  const heightCm = Number(report?.height_cm ?? 165);
  const weight = Number(report?.weight ?? 61.4);
  const muscle = Number(report?.skeletal_muscle ?? 23.8);
  const bodyFat = Number(report?.body_fat ?? 18.2);
  const bmi = Number(report?.bmi ?? 22.8);
  const hba1c = Number(report?.est_hba1c ?? 6.1);
  const adherence = Number(report?.monthly_adherence ?? 94);

  const userGender = data?.user_gender ?? null;
  const wEval = evalWeight(weight, heightCm, userGender);
  const mEval = evalMuscle(muscle, heightCm, userGender);
  const fEval = evalBodyFat(bodyFat, heightCm, userGender);
  const bmiEval = evalBmi(bmi);
  const hba1cEval = evalHba1c(hba1c);
  const adhEval = evalAdherence(adherence);

  const buildExportData = (): ReportExportData | null => {
    if (!report) return null;
    return {
      ym,
      userName: data?.user_name,
      score,
      scoreSubtitle: getScoreSubtitle(score, report.delta_score),
      heightCm,
      weight,
      muscle,
      bodyFat,
      bmi,
      hba1c,
      adherence,
      evals: {
        weight: wEval,
        muscle: mEval,
        bodyFat: fEval,
        bmi: bmiEval,
        hba1c: hba1cEval,
        adherence: adhEval,
      },
    };
  };

  const handleSavePdf = async () => {
    const payload = buildExportData();
    if (!payload || exporting) return;
    setExporting('pdf');
    try {
      const res = await saveHealthReportPdf(payload);
      if (res.message) {
        notify(
          res.status === 'failed' ? 'PDF 저장 실패' : 'PDF 저장 안내',
          res.message,
        );
      }
    } finally {
      setExporting(null);
    }
  };

  const handleShareClinic = async () => {
    const payload = buildExportData();
    if (!payload || exporting) return;
    setExporting('share');
    try {
      const res = await shareHealthReportForClinic(payload);
      if (res.message) {
        notify(
          res.status === 'copied'
            ? '리포트 복사 완료'
            : res.status === 'failed'
              ? '건강리포트 요약'
              : '공유 완료',
          res.message,
        );
      }
    } finally {
      setExporting(null);
    }
  };

  return (
    <Screen background="#FFFFFF">
      <StatusBar barStyle="dark-content" />

      {/* 상단 뒤로가기 + 삭제 헤더 */}
      <View style={styles.header}>
        <Pressable
          onPress={handleBack}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="뒤로 가기"
          style={styles.backBtn}
        >
          <Text style={styles.backText}>← {ym}</Text>
        </Pressable>

        {report ? (
          <Pressable
            onPress={() => setDeleteModalOpen(true)}
            disabled={deleting}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="건강리포트 삭제"
            style={({ pressed }) => [
              styles.trashBtn,
              (pressed || deleting) && { opacity: 0.6 },
            ]}
          >
            <Image
              source={{ uri: TRASH_ICON_SVG }}
              style={styles.trashIcon}
              contentFit="contain"
            />
          </Pressable>
        ) : null}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.teal} />
        </View>
      ) : error || !report ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>{error || '리포트가 없습니다.'}</Text>
          <Pressable onPress={load} style={styles.retryBtn}>
            <Text style={styles.retryText}>다시 시도</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {/* 종합 건강 점수 다크 카드 */}
          <View style={styles.scoreCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.scoreOverline}>
                MEDI:CARE INBODY REPORT · {ym}
              </Text>
              <Text style={styles.scoreTitle}>종합 건강 점수</Text>
              <Text style={styles.scoreDelta}>
                {getScoreSubtitle(score, report.delta_score)}
              </Text>
            </View>
            <View style={styles.scoreRight}>
              <Text style={styles.scoreNum}>{score}</Text>
              <Text style={styles.scoreUnit}> 점</Text>
            </View>
          </View>

          {/* 카드 1: 체성분 · 골격근 · 지방 분석 */}
          <View style={styles.card}>
            <View style={styles.cardTitleRow}>
              <Text style={[styles.cardTitle, { marginBottom: 0 }]}>
                체성분 · 골격근 · 지방 분석
              </Text>
              <Text style={styles.heightBadge}>신장 {heightCm}cm 기준</Text>
            </View>

            {/* 표준이하 | 표준 | 표준이상 헤더 */}
            <View style={styles.scaleHeaderRow}>
              <View style={styles.scaleLabelSpacer} />
              <View style={styles.scaleCols}>
                <Text style={styles.scaleText}>표준이하</Text>
                <Text style={[styles.scaleText, styles.scaleTextActive]}>
                  표준
                </Text>
                <Text style={styles.scaleText}>표준이상</Text>
              </View>
            </View>

            {/* 바 게이지 3행 */}
            <View style={styles.bodyBarsWrap}>
              {/* 세로 점선 가이드 */}
              <View pointerEvents="none" style={styles.guideOverlay}>
                <View style={styles.scaleLabelSpacer} />
                <View style={styles.guideArea}>
                  <View style={[styles.guideLine, { left: '34%' }]} />
                  <View style={[styles.guideLine, { left: '68%' }]} />
                </View>
              </View>

              {[
                {
                  label: '체중',
                  valText: `${weight.toFixed(1)} kg (${wEval.label})`,
                  evalInfo: wEval,
                },
                {
                  label: '골격근량',
                  valText: `${muscle.toFixed(1)} kg (${mEval.label})`,
                  evalInfo: mEval,
                },
                {
                  label: '체지방량',
                  valText: `${bodyFat.toFixed(1)} kg (${fEval.label})`,
                  evalInfo: fEval,
                },
              ].map((row) => (
                <View key={row.label} style={styles.bodyBarRow}>
                  <Text style={styles.bodyRowLabel}>{row.label}</Text>
                  <View style={styles.bodyBarTrackArea}>
                    <View style={styles.bodyBarTrack}>
                      <View
                        style={[
                          styles.bodyBarFill,
                          {
                            width: `${row.evalInfo.percent}%`,
                            backgroundColor: row.evalInfo.color,
                          },
                        ]}
                      />
                    </View>
                    <Text
                      style={[
                        styles.bodyRowVal,
                        { color: row.evalInfo.color },
                      ]}
                    >
                      {row.valText}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>

          {/* 카드 2: 대사 · 만성질환 지표 평가 */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>대사 · 만성질환 지표 평가</Text>

            {[
              {
                label: '체질량지수 (BMI)',
                val: `${bmi.toFixed(1)} kg/m² · ${bmiEval.label}`,
                evalInfo: bmiEval,
              },
              {
                label: '당화혈색소 추정치 (HbA1c)',
                val: `${hba1c.toFixed(1)} % · ${hba1cEval.label}`,
                evalInfo: hba1cEval,
              },
              {
                label: '월간 복약 순응도',
                val: `${Math.round(adherence)} % · ${adhEval.label}`,
                evalInfo: adhEval,
              },
            ].map((item) => (
              <View key={item.label} style={styles.metaRow}>
                <View style={styles.metaTop}>
                  <Text style={styles.metaLabel}>{item.label}</Text>
                  <Text
                    style={[styles.metaVal, { color: item.evalInfo.color }]}
                  >
                    {item.val}
                  </Text>
                </View>
                <View style={styles.metaTrack}>
                  <View
                    style={[
                      styles.metaFill,
                      {
                        width: `${item.evalInfo.percent}%`,
                        backgroundColor: item.evalInfo.color,
                      },
                    ]}
                  />
                </View>
              </View>
            ))}
          </View>

          {/* 하단 PDF 저장 · 진료 시 공유 CTA */}
          <View style={styles.exportRow}>
            <TouchableOpacity
              style={[styles.pdfBtn, { flex: 1 }]}
              activeOpacity={0.82}
              disabled={exporting !== null}
              onPress={handleSavePdf}
            >
              {exporting === 'pdf' ? (
                <ActivityIndicator size="small" color="#0F766E" />
              ) : (
                <Text style={styles.pdfBtnText}>PDF 저장</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.shareBtn, { flex: 1 }]}
              activeOpacity={0.82}
              disabled={exporting !== null}
              onPress={handleShareClinic}
            >
              {exporting === 'share' ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.shareBtnText}>진료 시 공유</Text>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}

      {/* 삭제 확인 중앙 팝업 경고창 */}
      <Modal
        visible={deleteModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleting) setDeleteModalOpen(false);
        }}
        statusBarTranslucent
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => {
              if (!deleting) setDeleteModalOpen(false);
            }}
          />
          <View style={styles.modalCard}>
            <View style={styles.modalIconCircle}>
              <Image
                source={{ uri: TRASH_RED_SVG }}
                style={styles.modalIcon}
                contentFit="contain"
              />
            </View>

            <Text style={styles.modalTitle}>건강리포트를 삭제할까요?</Text>
            <Text style={styles.modalDesc}>
              삭제한 {ym} 건강리포트는 복구할 수 없으며,{'\n'}
              리포트 생성에 사용한 포인트는 환불되지 않아요.
            </Text>

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setDeleteModalOpen(false)}
                disabled={deleting}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.modalCancelBtn,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={styles.modalCancelText}>취소</Text>
              </Pressable>

              <Pressable
                onPress={handleConfirmDelete}
                disabled={deleting}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.modalDeleteBtn,
                  (pressed || deleting) && { opacity: 0.85 },
                ]}
              >
                {deleting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalDeleteText}>삭제하기</Text>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingTop: 14,
    paddingBottom: 12,
  },
  backBtn: {
    minHeight: 40,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  trashBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trashIcon: {
    width: 20,
    height: 20,
  },
  backText: {
    fontSize: 20,
    fontWeight: '800',
    color: '#1E293B',
    letterSpacing: -0.4,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  errorText: { fontSize: 14, fontWeight: '600', color: colors.error },
  retryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.teal,
  },
  retryText: { fontSize: 14, fontWeight: '700', color: colors.tealDark },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: 22,
    paddingBottom: 36,
    gap: 16,
  },
  scoreCard: {
    backgroundColor: '#1E293B',
    borderRadius: 20,
    paddingVertical: 20,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scoreOverline: {
    fontSize: 11,
    fontWeight: '600',
    color: '#94A3B8',
    letterSpacing: 0.3,
    marginBottom: 6,
  },
  scoreTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: 6,
  },
  scoreDelta: {
    fontSize: 12,
    fontWeight: '600',
    color: '#34D399',
  },
  scoreRight: { flexDirection: 'row', alignItems: 'baseline' },
  scoreNum: { fontSize: 32, fontWeight: '800', color: '#34D399' },
  scoreUnit: { fontSize: 14, fontWeight: '700', color: '#E2E8F0' },
  card: {
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#EEF2F6',
    padding: 18,
  },
  cardTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 14,
  },
  heightBadge: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F766E',
    backgroundColor: '#E6F7F2',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  scaleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  scaleLabelSpacer: {
    width: 64,
  },
  scaleCols: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  scaleText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#94A3B8',
  },
  scaleTextActive: {
    color: '#14806C',
    fontWeight: '800',
  },
  bodyBarsWrap: {
    position: 'relative',
    gap: 16,
  },
  guideOverlay: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
  },
  guideArea: {
    flex: 1,
    position: 'relative',
  },
  guideLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    borderStyle: 'dashed',
    borderLeftWidth: 1,
    borderColor: '#E2E8F0',
  },
  bodyBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bodyRowLabel: {
    width: 64,
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  bodyBarTrackArea: {
    flex: 1,
    gap: 4,
  },
  bodyBarTrack: {
    width: '100%',
    height: 10,
    borderRadius: 5,
    backgroundColor: '#E8EDF3',
    overflow: 'hidden',
  },
  bodyBarFill: {
    height: '100%',
    borderRadius: 5,
  },
  bodyRowVal: {
    fontSize: 12,
    fontWeight: '800',
    alignSelf: 'flex-end',
  },
  metaRow: {
    marginBottom: 16,
  },
  metaTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 7,
  },
  metaLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  metaVal: {
    fontSize: 13,
    fontWeight: '800',
  },
  metaTrack: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
  },
  metaFill: {
    height: '100%',
    borderRadius: 4,
  },
  exportRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  pdfBtn: {
    height: 54,
    borderRadius: 16,
    backgroundColor: '#E6F7F2',
    borderWidth: 1,
    borderColor: '#CBECE3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdfBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F766E',
  },
  shareBtn: {
    height: 54,
    borderRadius: 16,
    backgroundColor: '#1E9886',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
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
  modalDeleteBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalDeleteText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
