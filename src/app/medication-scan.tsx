import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Screen } from '@/components/ui';
import { colors, sizes } from '@/constants/theme';
import { ApiError } from '@/lib/api';
import {
  fetchDrugInfo,
  fetchMedications,
  logDose,
  logDoseBatch,
  verifyPill,
  verifyPillsBatch,
} from '@/features/medication/api';
import { formatDoseTime } from '@/features/medication/schedule';
import { pickImageBase64 } from '@/features/insurance/components';
import type {
  DrugInfo,
  MedicationItem,
  VerifyResult,
} from '@/features/medication/types';

// Figma 10 AR 복약 인증 — M-03 (+ 시연용 샘플 촬영 & 앱 중앙 완료 팝업)
const DARK = '#111827';
const PANEL_DARK = '#1f2937';
const MINT = '#5eead4';

type Phase = 'ready' | 'checking' | 'matched' | 'failed' | 'saving';

export default function MedicationScan() {
  const { id, ids } = useLocalSearchParams<{ id?: string; ids?: string }>();
  const targetIds = useMemo<number[]>(() => {
    const rawIds = Array.isArray(ids) ? ids[0] : ids;
    if (typeof rawIds === 'string' && rawIds.trim()) {
      const parsed = rawIds
        .split(',')
        .map((v: string) => Number(v.trim()))
        .filter((n: number) => Number.isInteger(n) && n > 0);
      if (parsed.length > 0) return Array.from(new Set<number>(parsed));
    }
    const rawId = Number(Array.isArray(id) ? id[0] : id);
    return Number.isInteger(rawId) && rawId > 0 ? [rawId] : [];
  }, [id, ids]);
  const isBatch = targetIds.length > 1;
  const primaryId = targetIds[0] ?? NaN;

  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [cameraReady, setCameraReady] = useState(false);

  const [targetMeds, setTargetMeds] = useState<MedicationItem[]>([]);
  const [infoMap, setInfoMap] = useState<Record<number, DrugInfo | null>>({});
  const [phase, setPhase] = useState<Phase>('ready');
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [message, setMessage] = useState('');
  const [donePoints, setDonePoints] = useState<number | null>(null);

  useEffect(() => {
    if (targetIds.length === 0) return;
    let active = true;
    const idSet = new Set(targetIds);
    fetchMedications()
      .then((list) => {
        if (!active) return;
        const found = (list ?? []).filter((m) => idSet.has(m.medication_id));
        setTargetMeds(found);
      })
      .catch(() => {});

    Promise.all(
      targetIds.map(async (mid) => {
        const d = await fetchDrugInfo(mid).catch(() => null);
        return [mid, d] as const;
      }),
    ).then((pairs) => {
      if (!active) return;
      const next: Record<number, DrugInfo | null> = {};
      for (const [mid, d] of pairs) next[mid] = d;
      setInfoMap(next);
    });
    return () => {
      active = false;
    };
  }, [targetIds]);

  const med = targetMeds[0] ?? null;
  const info = med ? (infoMap[med.medication_id] ?? null) : null;

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/medication');
  };

  const runVerify = async (base64: string) => {
    if (targetIds.length === 0) return;
    setMessage('');
    setPhase('checking');
    try {
      const res = isBatch
        ? await verifyPillsBatch(targetIds, base64)
        : await verifyPill(primaryId, base64);
      setResult(res);
      if (res.matched && res.dose_token) {
        setPhase('matched');
      } else {
        setPhase('failed');
        setMessage(
          res.reason || '약을 확인하지 못했어요. 개수와 모양이 잘 보이게 다시 촬영해 주세요.',
        );
      }
    } catch (err) {
      setPhase('failed');
      setMessage(
        err instanceof ApiError
          ? err.message
          : '사진을 확인하지 못했어요. 다시 촬영해 주세요.',
      );
    }
  };

  // 실제 카메라 촬영 → 서버 판별
  const capture = async () => {
    if (!cameraRef.current || !cameraReady || phase === 'checking') return;
    try {
      const photo = await cameraRef.current.takePictureAsync({
        base64: true,
        quality: 0.5,
      });
      const base64 =
        photo?.base64 ??
        photo?.uri?.replace(/^data:image\/\w+;base64,/, '') ??
        '';
      if (!base64) throw new Error('no image');
      await runVerify(base64);
    } catch {
      setPhase('failed');
      setMessage('사진을 촬영하지 못했어요. 다시 시도해 주세요.');
    }
  };

  // 앨범에서 실제 알약/약봉투 사진 선택 → Gemini AI 판별
  const pickFromLibrary = async () => {
    if (phase === 'checking') return;
    setMessage('');
    try {
      const b64 = await pickImageBase64('library');
      if (!b64) return;
      await runVerify(b64);
    } catch {
      setPhase('failed');
      setMessage('앨범에서 사진을 불러오지 못했어요.');
    }
  };

  // 시연용 샘플 촬영 (웹 브라우저 또는 카메라 미지원 환경용)
  const captureDemo = () => {
    if (phase === 'checking') return;
    void runVerify('DEMO_PILL_IMAGE_BASE64');
  };

  // 복용 완료 인증 + 포인트 적립 (단일 · 묶음 공통)
  const confirmDose = async () => {
    if (!result?.dose_token) return;
    setPhase('saving');
    setMessage('');
    try {
      if (isBatch) {
        const res = await logDoseBatch(result.dose_token);
        setDonePoints(res.total_earned_points ?? targetIds.length * 20);
      } else {
        const log = await logDose(primaryId, result.dose_token);
        setDonePoints(log.earned_points ?? 20);
      }
    } catch (err) {
      setPhase('matched');
      setMessage(
        err instanceof ApiError
          ? err.message
          : '인증을 저장하지 못했어요. 다시 시도해 주세요.',
      );
    }
  };

  const doseTime = med ? formatDoseTime(med.dose_time) : '';
  const expectedCount = Math.max(1, targetMeds.length || targetIds.length);
  const targetTitle = isBatch
    ? targetMeds.length > 0
      ? `${targetMeds[0].drug_name} 외 ${targetMeds.length - 1}종`
      : `함께 복용할 약 ${expectedCount}종`
    : med?.drug_name ?? '복용할 약';
  const matched = phase === 'matched' || phase === 'saving';

  return (
    <Screen background={DARK}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} bounces={false}>
        <View style={styles.head}>
          <Pressable
            onPress={handleBack}
            accessibilityRole="button"
            accessibilityLabel="뒤로 가기"
            hitSlop={8}
          >
            <Text style={styles.headTitle}>← AR 복약 인증</Text>
          </Pressable>
          <View style={styles.aiChip}>
            <Text style={styles.aiChipText}>AI 스캔 활성</Text>
          </View>
        </View>

        <View style={styles.guide}>
          <Text style={styles.guideText}>
            {isBatch
              ? `함께 복용할 약 ${expectedCount}종${doseTime ? ` · ${doseTime}` : ''}`
              : `${med ? `[${med.drug_name}]` : '복용할 약'}${doseTime ? ` · 오늘 ${doseTime}` : ''}`}
          </Text>
          {isBatch && targetMeds.length > 0 ? (
            <View style={styles.batchDrugList}>
              {targetMeds.map((m) => {
                const c = infoMap[m.medication_id]?.chart;
                return (
                  <Text key={m.medication_id} style={styles.batchDrugItem} numberOfLines={1}>
                    • {m.drug_name}
                    {c ? ` (${c})` : ''}
                  </Text>
                );
              })}
            </View>
          ) : null}
          <Text style={styles.guideSubText}>
            {isBatch
              ? `총 ${expectedCount}알이 모두 보이게 촬영해 주세요 (개수 · 대략적인 모양/색깔 확인)`
              : info?.chart
                ? `1알의 개수와 대략적인 모양·색깔(${info.chart})을 확인해요`
                : '알약 개수와 대략적인 모양·색깔이 잘 보이게 비춰주세요'}
          </Text>
        </View>

        {/* 스캔 영역 */}
        <View style={styles.frame}>
          {Platform.OS === 'web' ? (
            <View style={styles.permBox}>
              <Text style={styles.permText}>
                웹 환경에서는 아래에서 알약·약봉투 사진을 선택해{'\n'}AI 판별을 사용하거나 시연용 샘플로 테스트할 수 있어요.
              </Text>
            </View>
          ) : !permission ? (
            <ActivityIndicator color={MINT} />
          ) : !permission.granted ? (
            <View style={styles.permBox}>
              <Text style={styles.permText}>
                사진으로 약을 확인하려면 카메라 권한이 필요해요.
              </Text>
              <Pressable
                onPress={requestPermission}
                accessibilityRole="button"
                style={styles.shutter}
              >
                <Text style={styles.shutterText}>카메라 권한 허용하기</Text>
              </Pressable>
            </View>
          ) : (
            <CameraView
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              facing="back"
              onCameraReady={() => setCameraReady(true)}
            />
          )}

          {/* 모서리 꺾쇠 + 가운데 점선 */}
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <View style={[styles.corner, styles.cTL]} />
            <View style={[styles.corner, styles.cTR]} />
            <View style={[styles.corner, styles.cBL]} />
            <View style={[styles.corner, styles.cBR]} />
            <View style={styles.scanLine} />
          </View>

          {matched && result ? (
            <View style={styles.matchChip}>
              <Text style={styles.matchChipText}>
                ✓ {targetTitle} 확인 ({Math.round(result.match_rate)}%)
              </Text>
            </View>
          ) : null}
        </View>

        {!matched ? (
          <View style={styles.captureArea}>
            {message ? (
              <View style={styles.mismatchBox}>
                <Text style={styles.mismatchTitle}>⚠ 등록된 약과 일치하지 않아요</Text>
                <Text style={styles.failText}>{message}</Text>
                {result?.detected_count !== null && result?.detected_count !== undefined ? (
                  <Text style={styles.mismatchMeta}>
                    예정 {result.expected_count ?? expectedCount}알 · 사진 인식 {result.detected_count}알
                    {result.detected_drug ? ` (${result.detected_drug})` : ''}
                  </Text>
                ) : result?.detected_drug ? (
                  <Text style={styles.mismatchMeta}>
                    인식된 대상: {result.detected_drug} (일치율 {Math.round(result.match_rate)}%)
                  </Text>
                ) : null}
              </View>
            ) : null}

            {Platform.OS !== 'web' && permission?.granted ? (
              <Pressable
                onPress={capture}
                disabled={!cameraReady || phase === 'checking'}
                accessibilityRole="button"
                accessibilityLabel="촬영해서 약 확인하기"
                style={[
                  styles.shutter,
                  (!cameraReady || phase === 'checking') && { opacity: 0.6 },
                ]}
              >
                {phase === 'checking' ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.shutterText}>
                    {phase === 'failed' ? '다시 촬영하기' : '촬영하기'}
                  </Text>
                )}
              </Pressable>
            ) : null}

            {/* 앨범에서 실제 약 사진 선택 (웹/모바일 공통 AI 판별) */}
            <Pressable
              onPress={pickFromLibrary}
              disabled={phase === 'checking'}
              accessibilityRole="button"
              style={[
                Platform.OS === 'web' ? styles.shutter : styles.demoBtn,
                phase === 'checking' && { opacity: 0.6 },
              ]}
            >
              {phase === 'checking' && Platform.OS === 'web' ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text
                  style={
                    Platform.OS === 'web'
                      ? styles.shutterText
                      : styles.demoBtnText
                  }
                >
                  앨범에서 알약 · 약봉투 사진 선택 (AI 판별)
                </Text>
              )}
            </Pressable>

            {/* 시연용 빠른 촬영 버튼 */}
            <Pressable
              onPress={captureDemo}
              disabled={phase === 'checking'}
              accessibilityRole="button"
              style={[
                styles.demoBtn,
                phase === 'checking' && { opacity: 0.6 },
              ]}
            >
              <Text style={styles.demoBtnText}>
                카메라 없이 시연용 샘플 판별 테스트
              </Text>
            </Pressable>
          </View>
        ) : (
          // 인식 결과 패널 (Figma 10 하단 흰 패널)
          <View style={styles.panel}>
            <View style={styles.okChip}>
              <Text style={styles.okChipText}>AI 인식 성공</Text>
            </View>
            <Text style={styles.panelName}>{targetTitle}</Text>
            <Text style={styles.panelSchedule}>
              처방 일정: {doseTime}
              {result?.detected_count !== null && result?.detected_count !== undefined
                ? ` · ${result.detected_count}알 확인`
                : ''}
              {result?.reason ? ` · ${result.reason}` : ''}
            </Text>

            {isBatch && targetMeds.length > 0 ? (
              <View style={styles.checkBox}>
                <Text style={styles.checkTitle}>함께 인증되는 약 ({targetMeds.length}종)</Text>
                {targetMeds.map((m) => (
                  <Text key={m.medication_id} style={styles.checkText}>
                    • {m.drug_name} ({formatDoseTime(m.dose_time)})
                  </Text>
                ))}
              </View>
            ) : info?.use_method ? (
              <View style={styles.checkBox}>
                <Text style={styles.checkTitle}>복용 전 확인사항</Text>
                <Text style={styles.checkText}>{info.use_method}</Text>
              </View>
            ) : null}

            {message ? (
              <Text style={[styles.failText, { color: colors.error, marginTop: 10 }]}>
                ⚠ {message}
              </Text>
            ) : null}

            <Pressable
              onPress={confirmDose}
              disabled={phase === 'saving'}
              accessibilityRole="button"
              style={[styles.confirmBtn, phase === 'saving' && { opacity: 0.7 }]}
            >
              {phase === 'saving' ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.confirmText}>
                  복용 완료 인증하고 +{expectedCount * 20}P 받기
                </Text>
              )}
            </Pressable>
          </View>
        )}
      </ScrollView>

      {/* 복용 인증 완료 앱 중앙 팝업 */}
      <Modal
        visible={donePoints !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setDonePoints(null);
          handleBack();
        }}
        statusBarTranslucent
      >
        <View style={styles.modalRoot}>
          <View style={styles.modalBackdrop} />
          <View style={styles.modalCard}>
            <View style={styles.modalCheckCircle}>
              <Text style={styles.modalCheckText}>✓</Text>
            </View>
            <Text style={styles.modalTitle}>복용 인증 완료!</Text>
            <Text style={styles.modalDesc}>
              {targetTitle} 복용이 확인되어{'\n'}+{donePoints ?? expectedCount * 20}P가 적립되었어요.
            </Text>
            <Pressable
              onPress={() => {
                setDonePoints(null);
                handleBack();
              }}
              style={({ pressed }) => [
                styles.modalOkBtn,
                pressed && { opacity: 0.88 },
              ]}
            >
              <Text style={styles.modalOkText}>확인</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const CORNER = 34;
const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: sizes.gutter,
    paddingTop: 20,
    minHeight: 68,
  },
  headTitle: { fontSize: 20, fontWeight: '800', color: colors.white },
  aiChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: MINT,
  },
  aiChipText: { fontSize: 13, fontWeight: '700', color: MINT },
  guide: {
    marginHorizontal: sizes.gutter,
    marginTop: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: PANEL_DARK,
  },
  guideText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  guideSubText: {
    marginTop: 6,
    fontSize: 12,
    fontWeight: '500',
    color: '#cbd5e1',
    textAlign: 'center',
    lineHeight: 17,
  },
  batchDrugList: {
    marginTop: 6,
    gap: 2,
  },
  batchDrugItem: {
    fontSize: 12,
    fontWeight: '600',
    color: MINT,
    textAlign: 'center',
  },
  frame: {
    marginHorizontal: sizes.gutter + 6,
    marginTop: 22,
    aspectRatio: 1,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: '#374151',
    backgroundColor: PANEL_DARK,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  corner: {
    position: 'absolute',
    width: CORNER,
    height: CORNER,
    borderColor: MINT,
  },
  cTL: { top: 18, left: 18, borderTopWidth: 4, borderLeftWidth: 4 },
  cTR: { top: 18, right: 18, borderTopWidth: 4, borderRightWidth: 4 },
  cBL: { bottom: 18, left: 18, borderBottomWidth: 4, borderLeftWidth: 4 },
  cBR: { bottom: 18, right: 18, borderBottomWidth: 4, borderRightWidth: 4 },
  scanLine: {
    position: 'absolute',
    top: '50%',
    left: 30,
    right: 30,
    borderTopWidth: 2,
    borderStyle: 'dashed',
    borderColor: MINT,
    opacity: 0.8,
  },
  matchChip: {
    position: 'absolute',
    bottom: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: '#2f7d6d',
  },
  matchChipText: { fontSize: 14, fontWeight: '700', color: colors.white },
  permBox: { padding: 24, alignItems: 'center', gap: 16 },
  permText: {
    fontSize: 14,
    color: '#e5e7eb',
    textAlign: 'center',
    lineHeight: 22,
  },
  captureArea: { paddingHorizontal: sizes.gutter, paddingVertical: 22, gap: 12 },
  mismatchBox: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(220, 38, 38, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.5)',
    gap: 4,
  },
  mismatchTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#fecaca',
    textAlign: 'center',
  },
  mismatchMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: '#fda4af',
    textAlign: 'center',
    marginTop: 2,
  },
  failText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#fecaca',
    textAlign: 'center',
    lineHeight: 19,
  },
  shutter: {
    height: 54,
    paddingHorizontal: 24,
    borderRadius: 16,
    backgroundColor: '#1E9886',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterText: { fontSize: 16, fontWeight: '800', color: colors.white },
  demoBtn: {
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#4B5563',
    backgroundColor: PANEL_DARK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  demoBtnText: { fontSize: 13, fontWeight: '700', color: '#D1D5DB' },
  panel: {
    flexGrow: 1,
    marginTop: 24,
    paddingHorizontal: sizes.gutter,
    paddingTop: 24,
    paddingBottom: 32,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    backgroundColor: colors.white,
  },
  okChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#e4f6f2',
  },
  okChipText: { fontSize: 13, fontWeight: '800', color: colors.tealDark },
  panelName: {
    marginTop: 12,
    fontSize: 20,
    fontWeight: '800',
    color: colors.ink,
  },
  panelSchedule: { marginTop: 6, fontSize: 14, color: colors.ink4 },
  checkBox: {
    marginTop: 16,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.field,
  },
  checkTitle: { fontSize: 14, fontWeight: '800', color: colors.ink },
  checkText: { marginTop: 6, fontSize: 13, lineHeight: 20, color: colors.ink3 },
  confirmBtn: {
    marginTop: 20,
    height: 56,
    borderRadius: 16,
    backgroundColor: '#1E9886',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmText: { fontSize: 16, fontWeight: '800', color: colors.white },
  modalRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
  },
  modalCard: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 20,
    alignItems: 'center',
  },
  modalCheckCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#E6F7F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  modalCheckText: { fontSize: 24, fontWeight: '800', color: '#0F766E' },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 8,
  },
  modalDesc: {
    fontSize: 14,
    color: '#64748B',
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 20,
  },
  modalOkBtn: {
    alignSelf: 'stretch',
    height: 48,
    borderRadius: 14,
    backgroundColor: '#1E9886',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOkText: { fontSize: 15, fontWeight: '800', color: '#FFFFFF' },
});
