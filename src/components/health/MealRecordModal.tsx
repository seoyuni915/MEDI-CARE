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
import type { DietLog } from '../../../types/database';
import { colors, sizes } from '@/constants/theme';
import { ApiError, request } from '@/lib/api';
import { pickImageBase64 } from '@/features/insurance/components';
import { MEAL_PRESETS } from './constants';

export type MealType = '아침' | '점심' | '저녁' | '간식';

interface MealRecordModalProps {
  visible: boolean;
  initialMealType: MealType;
  existingDiets: DietLog[];
  saving?: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    meal_type: MealType;
    menu_summary: string;
    intake_kcal: number;
    nutrition_info?: string;
  }) => void;
  onDelete: (dietId: number) => void;
}

const MEAL_TABS: MealType[] = ['아침', '점심', '저녁', '간식'];

export default function MealRecordModal({
  visible,
  initialMealType,
  existingDiets,
  saving = false,
  onClose,
  onSubmit,
  onDelete,
}: MealRecordModalProps) {
  const [mealType, setMealType] = useState<MealType>(initialMealType);
  const [menu, setMenu] = useState('');
  const [kcal, setKcal] = useState('');
  const [nutrition, setNutrition] = useState('');
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [aiNote, setAiNote] = useState('');

  useEffect(() => {
    if (visible) {
      setMealType(initialMealType);
      setMenu('');
      setKcal('');
      setNutrition('');
      setError('');
      setAiNote('');
    }
  }, [visible, initialMealType]);

  const handleScanMeal = async (source: 'camera' | 'library') => {
    if (scanning) return;
    setError('');
    setAiNote('');
    try {
      const b64 = await pickImageBase64(source);
      if (!b64) return;
      setScanning(true);
      const res = await request<{
        recognized: boolean;
        menu_summary: string | null;
        intake_kcal: number | null;
        nutrition_info: string | null;
      }>('/api/health/diets/scan', {
        method: 'POST',
        auth: true,
        body: { image_base64: b64 },
      });
      if (!res.recognized) {
        setError('사진에서 음식을 인식하지 못했어요. 직접 입력하거나 다시 촬영해 주세요.');
        return;
      }
      if (res.menu_summary) setMenu(res.menu_summary);
      if (res.intake_kcal) setKcal(String(res.intake_kcal));
      if (res.nutrition_info) setNutrition(res.nutrition_info);
      setAiNote('AI가 음식 사진을 분석해 자동으로 채웠어요. 필요하면 수정 후 저장하세요.');
    } catch (err) {
      setError(
        err instanceof Error && err.message === 'camera-permission'
          ? '카메라 권한이 필요해요.'
          : err instanceof ApiError
            ? err.message
            : '음식 사진 분석에 실패했어요. 직접 입력해 주세요.',
      );
    } finally {
      setScanning(false);
    }
  };

  const currentMealDiets = existingDiets.filter((d) => d.meal_type === mealType);

  const handleSelectPreset = (label: string, presetKcal: number, nut: string) => {
    setMenu(label);
    setKcal(String(presetKcal));
    setNutrition(nut);
    setError('');
  };

  const handleSave = () => {
    const trimmedMenu = menu.trim();
    const numericKcal = Number(kcal);
    if (!trimmedMenu) {
      setError('메뉴명을 입력하거나 아래 프리셋을 선택해 주세요.');
      return;
    }
    if (!Number.isFinite(numericKcal) || numericKcal <= 0 || numericKcal > 5000) {
      setError('칼로리를 1~5,000 사이의 숫자로 입력해 주세요.');
      return;
    }
    setError('');
    onSubmit({
      meal_type: mealType,
      menu_summary: trimmedMenu,
      intake_kcal: Math.round(numericKcal),
      nutrition_info: nutrition.trim() || undefined,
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
              <Text style={styles.title}>오늘의 식단 기록</Text>
              <Text style={styles.sub}>
                음식 사진 AI 분석, 한식 프리셋 또는 직접 입력으로 기록해요 (+5P)
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={12} style={styles.closeBtn}>
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          {/* 끼니 선택 탭 */}
          <View style={styles.mealTabs}>
            {MEAL_TABS.map((m) => {
              const active = mealType === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => setMealType(m)}
                  style={[styles.mealTab, active && styles.mealTabActive]}
                >
                  <Text
                    style={[
                      styles.mealTabText,
                      active && styles.mealTabTextActive,
                    ]}
                  >
                    {m}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <ScrollView
            style={styles.scroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* 이미 기록된 항목 */}
            {currentMealDiets.length > 0 ? (
              <View style={styles.existingBox}>
                <Text style={styles.sectionLabel}>기록된 {mealType} 식단</Text>
                {currentMealDiets.map((item) => (
                  <View key={item.diet_id} style={styles.existingRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.existingMenu}>{item.menu_summary}</Text>
                      <Text style={styles.existingKcal}>
                        {item.intake_kcal?.toLocaleString()} kcal
                        {item.nutrition_info ? ` · ${item.nutrition_info}` : ''}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => onDelete(item.diet_id)}
                      style={styles.delBtn}
                    >
                      <Text style={styles.delBtnText}>삭제</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}

            {/* 음식 사진 AI 자동 분석 */}
            <View style={styles.scanCard}>
              <Text style={styles.scanTitle}>📷 음식 사진으로 AI 칼로리 자동 입력</Text>
              <View style={styles.scanBtnRow}>
                <Pressable
                  onPress={() => void handleScanMeal('camera')}
                  disabled={scanning}
                  style={({ pressed }) => [styles.scanBtn, pressed && { opacity: 0.85 }]}
                >
                  <Text style={styles.scanBtnText}>사진 촬영</Text>
                </Pressable>
                <Pressable
                  onPress={() => void handleScanMeal('library')}
                  disabled={scanning}
                  style={({ pressed }) => [styles.scanBtn, pressed && { opacity: 0.85 }]}
                >
                  <Text style={styles.scanBtnText}>앨범에서 선택</Text>
                </Pressable>
              </View>
              {scanning ? (
                <View style={styles.scanLoadingRow}>
                  <ActivityIndicator size="small" color={colors.tealDark} />
                  <Text style={styles.scanLoadingText}>AI가 음식 메뉴와 칼로리를 분석 중이에요...</Text>
                </View>
              ) : null}
              {aiNote ? <Text style={styles.aiNoteText}>✓ {aiNote}</Text> : null}
            </View>

            {/* 빠른 한식 프리셋 */}
            <Text style={styles.sectionLabel}>자주 먹는 한식 빠른 선택</Text>
            <View style={styles.presetGrid}>
              {MEAL_PRESETS.map((p) => {
                const picked = menu === p.label && kcal === String(p.kcal);
                return (
                  <Pressable
                    key={p.label}
                    onPress={() => handleSelectPreset(p.label, p.kcal, p.nutrition)}
                    style={[styles.presetChip, picked && styles.presetChipActive]}
                  >
                    <Text
                      style={[
                        styles.presetLabel,
                        picked && styles.presetLabelActive,
                      ]}
                    >
                      {p.label}
                    </Text>
                    <Text
                      style={[
                        styles.presetKcal,
                        picked && styles.presetKcalActive,
                      ]}
                    >
                      {p.kcal} kcal
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* 직접 입력 */}
            <Text style={[styles.sectionLabel, { marginTop: 14 }]}>메뉴명</Text>
            <TextInput
              value={menu}
              onChangeText={(t) => {
                setMenu(t);
                setError('');
              }}
              placeholder="예: 잡곡밥·된장국"
              placeholderTextColor={colors.muted}
              style={styles.input}
            />

            <Text style={[styles.sectionLabel, { marginTop: 12 }]}>
              섭취 칼로리 (kcal)
            </Text>
            <TextInput
              value={kcal}
              onChangeText={(t) => {
                setKcal(t.replace(/\D/g, ''));
                setError('');
              }}
              placeholder="예: 550"
              placeholderTextColor={colors.muted}
              keyboardType="number-pad"
              style={styles.input}
            />

            <Text style={[styles.sectionLabel, { marginTop: 12 }]}>
              영양 메모 (선택)
            </Text>
            <TextInput
              value={nutrition}
              onChangeText={setNutrition}
              placeholder="예: 탄 60g · 단 22g · 지 14g"
              placeholderTextColor={colors.muted}
              style={styles.input}
            />

            {error ? <Text style={styles.error}>⚠ {error}</Text> : null}
          </ScrollView>

          <Pressable
            onPress={handleSave}
            disabled={saving}
            style={({ pressed }) => [
              styles.submitBtn,
              pressed && { opacity: 0.88 },
              saving && { opacity: 0.7 },
            ]}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.submitText}>
                {mealType} 식단 기록 저장하기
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
    maxHeight: '86%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 24,
  },
  handle: {
    width: 48,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  title: { fontSize: 19, fontWeight: '800', color: colors.ink, marginBottom: 3 },
  sub: { fontSize: 13, fontWeight: '500', color: colors.muted },
  closeBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 18, color: colors.muted },
  mealTabs: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  mealTab: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealTabActive: { backgroundColor: '#1E9886' },
  mealTabText: { fontSize: 14, fontWeight: '700', color: '#475569' },
  mealTabTextActive: { color: '#FFFFFF' },
  scroll: { flexGrow: 0, marginBottom: 14 },
  existingBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
    gap: 8,
  },
  existingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  existingMenu: { fontSize: 14, fontWeight: '700', color: colors.ink },
  existingKcal: { fontSize: 12, fontWeight: '600', color: '#0F766E', marginTop: 2 },
  delBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
  },
  delBtnText: { fontSize: 12, fontWeight: '700', color: colors.error },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.ink2,
    marginBottom: 8,
  },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  presetChipActive: {
    backgroundColor: '#E9F8F4',
    borderColor: '#1E9886',
  },
  presetLabel: { fontSize: 13, fontWeight: '700', color: colors.ink },
  presetLabelActive: { color: '#0F6B5E' },
  presetKcal: { fontSize: 11, fontWeight: '600', color: '#64748B', marginTop: 2 },
  presetKcalActive: { color: '#1E9886' },
  input: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 14,
    fontSize: 15,
    fontWeight: '600',
    color: colors.ink,
  },
  error: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: '600',
    color: colors.error,
  },
  submitBtn: {
    height: 52,
    borderRadius: 14,
    backgroundColor: '#1E9886',
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  aiNoteText: { fontSize: 12, fontWeight: '700', color: '#0F766E' },
});
