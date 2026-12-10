import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors, sizes } from '@/constants/theme';
import { ApiError, request } from '@/lib/api';
import { pickImageBase64 } from '@/features/insurance/components';
import { evalBmi, getStandardWeight } from './constants';

export interface ReportPreviewValues {
  gender?: 'M' | 'F' | null;
  height_cm: number | null;
  weight: number | null;
  skeletal_muscle: number | null;
  body_fat: number | null;
  bmi: number | null;
  est_hba1c: number | null;
  monthly_adherence: number | null;
  cost_points: number;
}

interface ReportCreateModalProps {
  visible: boolean;
  currentPoints: number;
  preview: ReportPreviewValues | null;
  saving?: boolean;
  onClose: () => void;
  onCreate: (payload: {
    height_cm: number;
    weight: number;
    skeletal_muscle: number;
    body_fat: number;
    bmi: number;
    est_hba1c: number;
    monthly_adherence: number;
  }) => void;
}

export default function ReportCreateModal({
  visible,
  currentPoints,
  preview,
  saving = false,
  onClose,
  onCreate,
}: ReportCreateModalProps) {
  const [heightCm, setHeightCm] = useState('');
  const [weight, setWeight] = useState('');
  const [muscle, setMuscle] = useState('');
  const [fat, setFat] = useState('');
  const [hba1c, setHba1c] = useState('');
  const [adherence, setAdherence] = useState('');
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanMsg, setScanMsg] = useState('');

  const handleScanInbody = async (source: 'camera' | 'library') => {
    if (scanning) return;
    setError('');
    setScanMsg('');
    try {
      const b64 = await pickImageBase64(source);
      if (!b64) return;
      setScanning(true);
      const res = await request<{
        recognized: boolean;
        height_cm: number | null;
        weight: number | null;
        skeletal_muscle: number | null;
        body_fat: number | null;
        bmi: number | null;
      }>('/api/health/inbody/scan', {
        method: 'POST',
        auth: true,
        body: { image_base64: b64 },
      });
      if (!res.recognized) {
        setError('인바디 결과지 수치를 인식하지 못했어요. 직접 입력해 주세요.');
        return;
      }
      if (res.height_cm) setHeightCm(String(res.height_cm));
      if (res.weight) setWeight(String(res.weight));
      if (res.skeletal_muscle) setMuscle(String(res.skeletal_muscle));
      if (res.body_fat) setFat(String(res.body_fat));
      setScanMsg('인바디 결과지 수치를 자동으로 채웠어요. 확인 후 생성해 주세요.');
    } catch (err) {
      setError(
        err instanceof Error && err.message === 'camera-permission'
          ? '카메라 권한이 필요해요.'
          : err instanceof ApiError
            ? err.message
            : '인바디 사진 인식에 실패했어요. 수치를 직접 입력해 주세요.',
      );
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    if (visible && preview) {
      const toField = (v: number | null | undefined) =>
        v !== null && v !== undefined && Number.isFinite(Number(v))
          ? String(v)
          : '';
      setHeightCm(toField(preview.height_cm));
      setWeight(toField(preview.weight));
      setMuscle(toField(preview.skeletal_muscle));
      setFat(toField(preview.body_fat));
      setHba1c(toField(preview.est_hba1c));
      setAdherence(toField(preview.monthly_adherence));
      setError('');
      setScanMsg('');
    }
  }, [visible, preview]);

  const cost = preview?.cost_points ?? 250;
  const enoughPoints = currentPoints >= cost;

  const numHeight = Number(heightCm);
  const numWeight = Number(weight);
  const validHeight = Number.isFinite(numHeight) && numHeight >= 100 && numHeight <= 250;
  const computedBmi =
    validHeight && Number.isFinite(numWeight) && numWeight > 20
      ? Number((numWeight / ((numHeight / 100) * (numHeight / 100))).toFixed(1))
      : null;
  const stdWeight = validHeight
    ? Number(getStandardWeight(numHeight, preview?.gender).toFixed(1))
    : null;
  const bmiEval = computedBmi ? evalBmi(computedBmi) : null;

  const handleConfirm = () => {
    if (!enoughPoints) {
      setError(
        `보유 포인트가 부족합니다. (필요: ${cost}P, 현재: ${currentPoints.toLocaleString()}P)`,
      );
      return;
    }
    const h = Number(heightCm);
    const w = Number(weight);
    const m = Number(muscle);
    const f = Number(fat);
    const hb = Number(hba1c);
    const a = Number(adherence);
    if (!Number.isFinite(h) || h < 100 || h > 250) {
      setError('키는 100~250 cm 사이로 입력해 주세요.');
      return;
    }
    if (
      !weight.trim() ||
      !muscle.trim() ||
      !fat.trim() ||
      !hba1c.trim() ||
      !adherence.trim() ||
      !Number.isFinite(w) ||
      w <= 0 ||
      !Number.isFinite(m) ||
      m <= 0 ||
      !Number.isFinite(f) ||
      f <= 0 ||
      !Number.isFinite(hb) ||
      hb <= 0 ||
      !Number.isFinite(a) ||
      a < 0 ||
      a > 100
    ) {
      setError('모든 건강 지표를 올바른 숫자로 입력해 주세요. (순응도 0~100%)');
      return;
    }
    const calcBmi = Number((w / ((h / 100) * (h / 100))).toFixed(1));
    setError('');
    onCreate({
      height_cm: Number(h.toFixed(1)),
      weight: w,
      skeletal_muscle: m,
      body_fat: f,
      bmi: calcBmi,
      est_hba1c: hb,
      monthly_adherence: Math.max(0, Math.min(100, a)),
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.backdrop} onPress={onClose} />

        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>인바디 건강리포트 생성</Text>
              <Text style={styles.sub}>
                저장된 신체 정보와 누적 건강 데이터를 기본으로 채웠어요. 수치를 수정하면 맞춤 표준값으로 점수가 계산돼요.
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={12} style={styles.closeBtn}>
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          <View style={styles.pointBanner}>
            <Text style={styles.pointBannerLabel}>사용 포인트 / 현재 보유</Text>
            <Text
              style={[
                styles.pointBannerVal,
                !enoughPoints && { color: colors.error },
              ]}
            >
              -{cost}P · 보유 {currentPoints.toLocaleString()}P
            </Text>
          </View>

          <ScrollView style={styles.body} keyboardShouldPersistTaps="handled">
            <View style={styles.scanCard}>
              <Text style={styles.scanTitle}>📷 인바디 결과지 사진으로 자동 채우기</Text>
              <View style={styles.scanBtnRow}>
                <Pressable
                  onPress={() => void handleScanInbody('camera')}
                  disabled={scanning}
                  style={({ pressed }) => [styles.scanBtn, pressed && { opacity: 0.85 }]}
                >
                  <Text style={styles.scanBtnText}>사진 촬영</Text>
                </Pressable>
                <Pressable
                  onPress={() => void handleScanInbody('library')}
                  disabled={scanning}
                  style={({ pressed }) => [styles.scanBtn, pressed && { opacity: 0.85 }]}
                >
                  <Text style={styles.scanBtnText}>앨범에서 선택</Text>
                </Pressable>
              </View>
              {scanning ? (
                <View style={styles.scanLoadingRow}>
                  <ActivityIndicator size="small" color={colors.tealDark} />
                  <Text style={styles.scanLoadingText}>AI가 인바디 수치를 읽고 있어요...</Text>
                </View>
              ) : null}
              {scanMsg ? <Text style={styles.scanOkText}>✓ {scanMsg}</Text> : null}
            </View>

            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>키 (cm)</Text>
                <TextInput
                  value={heightCm}
                  onChangeText={(t) => setHeightCm(t.replace(/[^0-9.]/g, ''))}
                  keyboardType="decimal-pad"
                  placeholder="예: 165"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>체중 (kg)</Text>
                <TextInput
                  value={weight}
                  onChangeText={(t) => setWeight(t.replace(/[^0-9.]/g, ''))}
                  keyboardType="decimal-pad"
                  placeholder="예: 61.4"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                />
              </View>
            </View>

            {computedBmi && stdWeight && bmiEval ? (
              <View style={styles.autoCalcBanner}>
                <Text style={styles.autoCalcText}>
                  표준체중 {stdWeight}kg · 자동 BMI{' '}
                  <Text style={{ color: bmiEval.color, fontWeight: '800' }}>
                    {computedBmi} ({bmiEval.label})
                  </Text>
                </Text>
              </View>
            ) : null}

            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>골격근량 (kg)</Text>
                <TextInput
                  value={muscle}
                  onChangeText={(t) => setMuscle(t.replace(/[^0-9.]/g, ''))}
                  keyboardType="decimal-pad"
                  placeholder={
                    stdWeight ? `표준 ${(stdWeight * 0.4).toFixed(1)}` : '예: 23.8'
                  }
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>체지방량 (kg)</Text>
                <TextInput
                  value={fat}
                  onChangeText={(t) => setFat(t.replace(/[^0-9.]/g, ''))}
                  keyboardType="decimal-pad"
                  placeholder={
                    stdWeight ? `표준 ${(stdWeight * 0.22).toFixed(1)}` : '예: 18.2'
                  }
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                />
              </View>
            </View>

            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>추정 HbA1c (%)</Text>
                <TextInput
                  value={hba1c}
                  onChangeText={(t) => setHba1c(t.replace(/[^0-9.]/g, ''))}
                  keyboardType="decimal-pad"
                  placeholder="예: 5.8"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>월간 복약 순응도 (%)</Text>
                <TextInput
                  value={adherence}
                  onChangeText={(t) => setAdherence(t.replace(/[^0-9.]/g, ''))}
                  keyboardType="decimal-pad"
                  placeholder="예: 90"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                />
              </View>
            </View>

            {error ? <Text style={styles.error}>⚠ {error}</Text> : null}
          </ScrollView>

          <Pressable
            onPress={handleConfirm}
            disabled={saving || !enoughPoints}
            style={({ pressed }) => [
              styles.submitBtn,
              !enoughPoints && styles.submitDisabled,
              pressed && enoughPoints && { opacity: 0.88 },
            ]}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.submitText}>
                {enoughPoints
                  ? `${cost}P 사용하여 리포트 생성하기`
                  : `포인트가 부족합니다 (${cost}P 필요)`}
              </Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
  },
  sheet: {
    width: '100%',
    maxWidth: sizes.frameWidth,
    maxHeight: '88%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 26,
  },
  handle: {
    width: 48,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 14,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  title: { fontSize: 19, fontWeight: '800', color: colors.ink, marginBottom: 3 },
  sub: { fontSize: 13, fontWeight: '500', color: colors.muted, lineHeight: 18 },
  closeBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 18, color: colors.muted },
  pointBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#E6F7F2',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  pointBannerLabel: { fontSize: 12, fontWeight: '700', color: '#334155' },
  pointBannerVal: { fontSize: 13, fontWeight: '800', color: '#0F766E' },
  body: { marginBottom: 14 },
  row: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  label: { fontSize: 12, fontWeight: '700', color: colors.ink2, marginBottom: 6 },
  input: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 12,
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
  },
  autoCalcBanner: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  autoCalcText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
    textAlign: 'center',
  },
  error: { marginTop: 4, fontSize: 13, fontWeight: '600', color: colors.error },
  submitBtn: {
    height: 52,
    borderRadius: 14,
    backgroundColor: '#1E9886',
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitDisabled: { backgroundColor: '#CBD5E1' },
  submitText: { fontSize: 15, fontWeight: '800', color: '#FFFFFF' },
  scanCard: {
    backgroundColor: '#E9F8F4',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#CBECE3',
    marginBottom: 14,
    gap: 8,
  },
  scanTitle: { fontSize: 13, fontWeight: '800', color: colors.tealDark },
  scanBtnRow: { flexDirection: 'row', gap: 8 },
  scanBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#99E0D0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanBtnText: { fontSize: 13, fontWeight: '700', color: colors.tealDark },
  scanLoadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  scanLoadingText: { fontSize: 12, fontWeight: '600', color: colors.tealDark },
  scanOkText: { fontSize: 12, fontWeight: '700', color: '#0F766E' },
});
