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
import type { HealthMetricLog, HealthMetricType } from '../../../types/database';
import { colors, sizes } from '@/constants/theme';
import { CONDITION_TAGS } from './constants';

interface MetricRecordModalProps {
  visible: boolean;
  metricType: HealthMetricType | null;
  current?: HealthMetricLog;
  defaultHeightCm?: number | null;
  saving?: boolean;
  deleting?: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    metric_type: HealthMetricType;
    value_primary?: number;
    value_secondary?: number;
    memo?: string;
  }) => void;
  onDelete?: (metricType: HealthMetricType) => void;
}

const TITLES: Record<HealthMetricType, { title: string; sub: string }> = {
  BLOOD_SUGAR: {
    title: '혈당 수치 기록',
    sub: '공복·식후 혈당 수치를 기록하고 관리해요',
  },
  BLOOD_PRESSURE: {
    title: '혈압 수치 기록',
    sub: '수축기·이완기 혈압 수치를 기록하고 관리해요',
  },
  WATER: {
    title: '오늘 수분 섭취',
    sub: '하루 8잔 목표로 수분을 챙겨요',
  },
  CONDITION: {
    title: '복약 후 컨디션 · 증상 체크',
    sub: '오늘 컨디션을 기록하면 +10P 적립돼요',
  },
  WEIGHT: {
    title: '체중 · BMI 기록',
    sub: '체중과 키를 입력하면 BMI가 자동 계산돼요',
  },
  STEPS: {
    title: '오늘 걸음 수 · 운동 기록',
    sub: '6,000보 이상 달성 시 +10P 적립돼요',
  },
};

export default function MetricRecordModal({
  visible,
  metricType,
  current,
  defaultHeightCm,
  saving = false,
  deleting = false,
  onClose,
  onSubmit,
  onDelete,
}: MetricRecordModalProps) {
  const [v1, setV1] = useState('');
  const [v2, setV2] = useState('');
  const [memo, setMemo] = useState('');
  const [sugarTag, setSugarTag] = useState<'공복' | '식후 2시간'>('공복');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible || !metricType) return;
    setError('');
    if (metricType === 'BLOOD_SUGAR') {
      setV1(current?.value_primary ? String(Math.round(Number(current.value_primary))) : '');
      setV2('');
      setSugarTag(current?.memo === '식후 2시간' ? '식후 2시간' : '공복');
      setMemo('');
    } else if (metricType === 'BLOOD_PRESSURE') {
      setV1(current?.value_primary ? String(Math.round(Number(current.value_primary))) : '');
      setV2(current?.value_secondary ? String(Math.round(Number(current.value_secondary))) : '');
      setMemo('');
    } else if (metricType === 'WEIGHT') {
      setV1(current?.value_primary ? String(current.value_primary) : '');
      setV2(defaultHeightCm ? String(defaultHeightCm) : '');
      setMemo('');
    } else if (metricType === 'STEPS') {
      setV1(current?.value_primary ? String(Math.round(Number(current.value_primary))) : '');
      setV2(current?.value_secondary ? String(Math.round(Number(current.value_secondary))) : '');
      setMemo('');
    } else if (metricType === 'CONDITION') {
      setV1('');
      setV2('');
      setMemo(current?.memo || '');
    } else {
      setV1(current?.value_primary ? String(current.value_primary) : '');
      setV2('');
      setMemo('');
    }
  }, [visible, metricType, current, defaultHeightCm]);

  if (!metricType) return null;
  const info = TITLES[metricType];

  const computedBmi =
    metricType === 'WEIGHT' && Number(v1) > 20 && Number(v2) > 100
      ? Number((Number(v1) / ((Number(v2) / 100) * (Number(v2) / 100))).toFixed(1))
      : null;

  const handleSave = () => {
    setError('');
    if (metricType === 'BLOOD_SUGAR') {
      const n = Number(v1);
      if (!Number.isFinite(n) || n < 20 || n > 600) {
        setError('혈당 수치를 20~600 사이로 입력해 주세요.');
        return;
      }
      onSubmit({ metric_type: 'BLOOD_SUGAR', value_primary: n, memo: sugarTag });
      return;
    }
    if (metricType === 'BLOOD_PRESSURE') {
      const sys = Number(v1);
      const dia = Number(v2);
      if (!Number.isFinite(sys) || !Number.isFinite(dia) || sys < 50 || sys > 260 || dia < 30 || dia > 180) {
        setError('수축기(50~260)와 이완기(30~180) 혈압을 정확히 입력해 주세요.');
        return;
      }
      onSubmit({ metric_type: 'BLOOD_PRESSURE', value_primary: sys, value_secondary: dia });
      return;
    }
    if (metricType === 'CONDITION') {
      if (!memo.trim()) {
        setError('오늘 컨디션 태그를 선택하거나 메모를 입력해 주세요.');
        return;
      }
      onSubmit({ metric_type: 'CONDITION', memo: memo.trim() });
      return;
    }
    if (metricType === 'WEIGHT') {
      const w = Number(v1);
      if (!Number.isFinite(w) || w < 20 || w > 300) {
        setError('체중을 20~300 kg 사이로 입력해 주세요.');
        return;
      }
      onSubmit({
        metric_type: 'WEIGHT',
        value_primary: Number(w.toFixed(1)),
        value_secondary: computedBmi ?? undefined,
      });
      return;
    }
    if (metricType === 'STEPS') {
      const steps = Number(v1);
      const mins = Number(v2) || 0;
      if (!Number.isFinite(steps) || steps < 0 || steps > 100000) {
        setError('걸음 수를 올바르게 입력해 주세요.');
        return;
      }
      onSubmit({ metric_type: 'STEPS', value_primary: Math.round(steps), value_secondary: Math.round(mins) });
      return;
    }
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
              <Text style={styles.title}>{info.title}</Text>
              <Text style={styles.sub}>{info.sub}</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={12} style={styles.closeBtn}>
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          <ScrollView style={styles.body} keyboardShouldPersistTaps="handled">
            {metricType === 'BLOOD_SUGAR' ? (
              <>
                <View style={styles.chipRow}>
                  {(['공복', '식후 2시간'] as const).map((t) => (
                    <Pressable
                      key={t}
                      onPress={() => setSugarTag(t)}
                      style={[styles.chip, sugarTag === t && styles.chipActive]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          sugarTag === t && styles.chipTextActive,
                        ]}
                      >
                        {t}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.label}>혈당 수치 (mg/dL)</Text>
                <TextInput
                  value={v1}
                  onChangeText={(t) => setV1(t.replace(/\D/g, ''))}
                  keyboardType="number-pad"
                  placeholder="예: 108"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                />
              </>
            ) : null}

            {metricType === 'BLOOD_PRESSURE' ? (
              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>수축기 혈압 (mmHg)</Text>
                  <TextInput
                    value={v1}
                    onChangeText={(t) => setV1(t.replace(/\D/g, ''))}
                    keyboardType="number-pad"
                    placeholder="예: 124"
                    placeholderTextColor={colors.muted}
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>이완기 혈압 (mmHg)</Text>
                  <TextInput
                    value={v2}
                    onChangeText={(t) => setV2(t.replace(/\D/g, ''))}
                    keyboardType="number-pad"
                    placeholder="예: 80"
                    placeholderTextColor={colors.muted}
                    style={styles.input}
                  />
                </View>
              </View>
            ) : null}

            {metricType === 'CONDITION' ? (
              <>
                <Text style={styles.label}>증상 빠른 선택</Text>
                <View style={styles.chipRow}>
                  {CONDITION_TAGS.map((tag) => {
                    const active = memo === tag;
                    return (
                      <Pressable
                        key={tag}
                        onPress={() => setMemo(tag)}
                        style={[styles.chip, active && styles.chipActive]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            active && styles.chipTextActive,
                          ]}
                        >
                          {tag}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.label}>상세 메모</Text>
                <TextInput
                  value={memo}
                  onChangeText={setMemo}
                  placeholder="예: 오전 약 복용 후 속쓰림 없음"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                />
              </>
            ) : null}

            {metricType === 'WEIGHT' ? (
              <>
                <View style={styles.twoCol}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>체중 (kg)</Text>
                    <TextInput
                      value={v1}
                      onChangeText={(t) => setV1(t.replace(/[^0-9.]/g, ''))}
                      keyboardType="decimal-pad"
                      placeholder="예: 61.4"
                      placeholderTextColor={colors.muted}
                      style={styles.input}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>키 (cm, BMI 계산)</Text>
                    <TextInput
                      value={v2}
                      onChangeText={(t) => setV2(t.replace(/[^0-9.]/g, ''))}
                      keyboardType="decimal-pad"
                      placeholder="예: 164"
                      placeholderTextColor={colors.muted}
                      style={styles.input}
                    />
                  </View>
                </View>
                {computedBmi ? (
                  <View style={styles.previewPill}>
                    <Text style={styles.previewText}>
                      자동 계산 BMI: {computedBmi} kg/m²
                    </Text>
                  </View>
                ) : null}
              </>
            ) : null}

            {metricType === 'STEPS' ? (
              <View style={styles.twoCol}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>오늘 걸음 수 (보)</Text>
                  <TextInput
                    value={v1}
                    onChangeText={(t) => setV1(t.replace(/\D/g, ''))}
                    keyboardType="number-pad"
                    placeholder="예: 6200"
                    placeholderTextColor={colors.muted}
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>유산소 운동 (분)</Text>
                  <TextInput
                    value={v2}
                    onChangeText={(t) => setV2(t.replace(/\D/g, ''))}
                    keyboardType="number-pad"
                    placeholder="예: 30"
                    placeholderTextColor={colors.muted}
                    style={styles.input}
                  />
                </View>
              </View>
            ) : null}

            {error ? <Text style={styles.error}>⚠ {error}</Text> : null}
          </ScrollView>

          <View style={styles.footerActions}>
            {(metricType === 'BLOOD_SUGAR' || metricType === 'BLOOD_PRESSURE') &&
            current &&
            onDelete ? (
              <Pressable
                onPress={() => onDelete(metricType)}
                disabled={saving || deleting}
                style={({ pressed }) => [
                  styles.deleteBtn,
                  pressed && { opacity: 0.85 },
                  (saving || deleting) && { opacity: 0.6 },
                ]}
              >
                {deleting ? (
                  <ActivityIndicator color={colors.error} />
                ) : (
                  <Text style={styles.deleteText}>기록 삭제</Text>
                )}
              </Pressable>
            ) : null}

            <Pressable
              onPress={handleSave}
              disabled={saving || deleting}
              style={({ pressed }) => [
                styles.submitBtn,
                { flex: 1 },
                pressed && { opacity: 0.88 },
                (saving || deleting) && { opacity: 0.7 },
              ]}
            >
              {saving ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitText}>기록 저장하기</Text>
              )}
            </Pressable>
          </View>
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
  header: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 16 },
  title: { fontSize: 19, fontWeight: '800', color: colors.ink, marginBottom: 3 },
  sub: { fontSize: 13, fontWeight: '500', color: colors.muted },
  closeBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 18, color: colors.muted },
  body: { marginBottom: 16 },
  label: { fontSize: 13, fontWeight: '700', color: colors.ink2, marginBottom: 8 },
  input: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 14,
    fontSize: 16,
    fontWeight: '700',
    color: colors.ink,
  },
  twoCol: { flexDirection: 'row', gap: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipActive: { backgroundColor: '#E9F8F4', borderColor: '#1E9886' },
  chipText: { fontSize: 13, fontWeight: '700', color: '#475569' },
  chipTextActive: { color: '#0F6B5E' },
  previewPill: {
    marginTop: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#E6F7F2',
  },
  previewText: { fontSize: 13, fontWeight: '700', color: '#0F766E' },
  error: { marginTop: 10, fontSize: 13, fontWeight: '600', color: colors.error },
  footerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  deleteBtn: {
    height: 52,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteText: { fontSize: 14, fontWeight: '800', color: colors.error },
  submitBtn: {
    height: 52,
    borderRadius: 14,
    backgroundColor: '#1E9886',
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: { fontSize: 15, fontWeight: '800', color: '#FFFFFF' },
});
