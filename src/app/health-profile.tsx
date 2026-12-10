import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import {
  BackHeader,
  ErrorText,
  FieldLabel,
  Input,
  PrimaryButton,
  Screen,
} from '@/components/ui';
import type {
  HealthMetricLog,
  PublicUser,
  WidgetConfig,
} from '../../types/database';
import { colors, sizes } from '@/constants/theme';
import { ApiError, request } from '@/lib/api';
import { manAge } from '@/lib/format';
import {
  computeRecommendedKcal,
  evalBmi,
  getStandardWeight,
} from '@/components/health/constants';

export default function HealthProfileScreen() {
  const [userGender, setUserGender] = useState<'M' | 'F' | null>(null);
  const [userAge, setUserAge] = useState<number | null>(null);

  const [heightCm, setHeightCm] = useState('');
  const [weight, setWeight] = useState('');
  const [muscle, setMuscle] = useState('');
  const [fat, setFat] = useState('');
  const [targetKcal, setTargetKcal] = useState('');

  const [focus, setFocus] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [hasExistingProfile, setHasExistingProfile] = useState(false);

  // 회원가입 시 등록된 성별·생년월일(만 나이)과 기존 저장 신체정보(키·체중·체성분·목표칼로리) 불러오기
  useEffect(() => {
    let active = true;
    Promise.all([
      request<PublicUser>('/api/users/me', { auth: true }),
      request<{
        height_cm?: number | null;
        target_kcal?: number;
        widget_config?: WidgetConfig;
        metrics?: { WEIGHT?: HealthMetricLog };
      }>('/api/health/summary', { auth: true }).catch(() => null),
    ])
      .then(([me, sum]) => {
        if (!active) return;
        setUserGender(me.gender === 'M' || me.gender === 'F' ? me.gender : null);
        setUserAge(me.birth_date ? manAge(me.birth_date) : null);

        const savedHeight = me.height_cm ?? sum?.height_cm ?? null;
        const savedWeight = sum?.metrics?.WEIGHT?.value_primary ?? null;
        const cfg = sum?.widget_config;

        if (savedHeight != null) {
          setHasExistingProfile(true);
          setHeightCm((prev) => prev || String(savedHeight));
          if (cfg?.target_kcal) {
            setTargetKcal((prev) => prev || String(cfg.target_kcal));
          }
        }
        if (savedWeight != null) {
          setWeight((prev) => prev || String(Number(savedWeight)));
        }
        if (cfg?.baseline_muscle != null) {
          setMuscle((prev) => prev || String(cfg.baseline_muscle));
        }
        if (cfg?.baseline_fat != null) {
          setFat((prev) => prev || String(cfg.baseline_fat));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const numHeight = Number(heightCm);
  const numWeight = Number(weight);
  const validHeight =
    Number.isFinite(numHeight) && numHeight >= 100 && numHeight <= 250;
  const validWeight =
    Number.isFinite(numWeight) && numWeight >= 20 && numWeight <= 300;

  const stdWeight = validHeight
    ? getStandardWeight(numHeight, userGender)
    : null;
  const recommendedKcal = validHeight
    ? computeRecommendedKcal({
        heightCm: numHeight,
        weight: validWeight ? numWeight : null,
        age: userAge,
        gender: userGender,
      })
    : null;
  const computedBmi =
    validHeight && validWeight
      ? Number(
          (numWeight / ((numHeight / 100) * (numHeight / 100))).toFixed(1),
        )
      : null;
  const bmiEval = computedBmi ? evalBmi(computedBmi) : null;

  const basisLabel = [
    userAge !== null ? `만 ${userAge}세` : null,
    userGender === 'M' ? '남성' : userGender === 'F' ? '여성' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/health');
  };

  const handleSubmit = async () => {
    setError('');
    if (!validHeight) {
      setError('키를 100~250 cm 사이의 숫자로 입력해 주세요.');
      return;
    }
    if (!validWeight) {
      setError('체중을 20~300 kg 사이의 숫자로 입력해 주세요.');
      return;
    }

    setSaving(true);
    try {
      await request('/api/users/me/body-profile', {
        method: 'PUT',
        auth: true,
        body: {
          height_cm: Number(numHeight.toFixed(1)),
          weight: Number(numWeight.toFixed(1)),
          skeletal_muscle: muscle.trim() ? Number(muscle) : null,
          body_fat: fat.trim() ? Number(fat) : null,
          target_kcal: targetKcal.trim() ? Number(targetKcal) : undefined,
        },
      });
      handleBack();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : '신체 정보를 저장하지 못했습니다. 네트워크를 확인해 주세요.',
      );
    } finally {
      setSaving(false);
    }
  };

  const canSubmit = validHeight && validWeight;

  return (
    <Screen background="#FFFFFF">
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <BackHeader
          title="신체 정보 입력"
          sub="맞춤 권장 칼로리와 인바디 표준 점수를 계산해 드려요"
          onBack={handleBack}
        />

        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* 필수 신체 정보 */}
          <Text style={styles.sectionTitle}>필수 신체 정보</Text>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <FieldLabel>키 (cm)</FieldLabel>
              <Input
                value={heightCm}
                onChangeText={(t) => {
                  setHeightCm(t.replace(/[^0-9.]/g, '').slice(0, 5));
                  setError('');
                }}
                focused={focus === 'height'}
                onFocus={() => setFocus('height')}
                onBlur={() => setFocus(null)}
                placeholder="예: 165"
                keyboardType="decimal-pad"
                accessibilityLabel="키 센티미터"
              />
            </View>
            <View style={{ flex: 1 }}>
              <FieldLabel>현재 체중 (kg)</FieldLabel>
              <Input
                value={weight}
                onChangeText={(t) => {
                  setWeight(t.replace(/[^0-9.]/g, '').slice(0, 5));
                  setError('');
                }}
                focused={focus === 'weight'}
                onFocus={() => setFocus('weight')}
                onBlur={() => setFocus(null)}
                placeholder="예: 61.4"
                keyboardType="decimal-pad"
                accessibilityLabel="현재 체중 킬로그램"
              />
            </View>
          </View>

          {/* 실시간 자동 분석 카드 */}
          {stdWeight ? (
            <View style={styles.previewCard}>
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>내 키 기준 표준체중</Text>
                <Text style={styles.previewVal}>
                  {stdWeight.toFixed(1)} kg
                </Text>
              </View>
              {computedBmi && bmiEval ? (
                <View style={styles.previewRow}>
                  <Text style={styles.previewLabel}>자동 계산 BMI</Text>
                  <Text style={[styles.previewVal, { color: bmiEval.color }]}>
                    {computedBmi} kg/m² ({bmiEval.label})
                  </Text>
                </View>
              ) : null}
              {recommendedKcal ? (
                <View style={styles.previewRow}>
                  <Text style={styles.previewLabel}>
                    권장 일일 섭취량{basisLabel ? ` (${basisLabel})` : ''}
                  </Text>
                  <Text style={styles.previewVal}>
                    {recommendedKcal.toLocaleString()} kcal
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {/* 선택 체성분 정보 */}
          <Text style={[styles.sectionTitle, { marginTop: 24 }]}>
            체성분 · 목표 설정 (선택)
          </Text>
          <View style={styles.card}>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardLabel}>골격근량 (kg)</Text>
                <Input
                  value={muscle}
                  onChangeText={(t) =>
                    setMuscle(t.replace(/[^0-9.]/g, '').slice(0, 5))
                  }
                  focused={focus === 'muscle'}
                  onFocus={() => setFocus('muscle')}
                  onBlur={() => setFocus(null)}
                  placeholder={
                    stdWeight
                      ? `표준 ${(stdWeight * 0.4).toFixed(1)}`
                      : '예: 23.8'
                  }
                  keyboardType="decimal-pad"
                  style={styles.miniInput}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardLabel}>체지방량 (kg)</Text>
                <Input
                  value={fat}
                  onChangeText={(t) =>
                    setFat(t.replace(/[^0-9.]/g, '').slice(0, 5))
                  }
                  focused={focus === 'fat'}
                  onFocus={() => setFocus('fat')}
                  onBlur={() => setFocus(null)}
                  placeholder={
                    stdWeight
                      ? `표준 ${(stdWeight * 0.22).toFixed(1)}`
                      : '예: 15.2'
                  }
                  keyboardType="decimal-pad"
                  style={styles.miniInput}
                />
              </View>
            </View>

            <Text style={[styles.cardLabel, { marginTop: 14 }]}>
              일일 목표 칼로리 (kcal)
            </Text>
            <Input
              value={targetKcal}
              onChangeText={(t) => {
                setTargetKcal(t.replace(/\D/g, '').slice(0, 4));
              }}
              focused={focus === 'kcal'}
              onFocus={() => setFocus('kcal')}
              onBlur={() => setFocus(null)}
              placeholder={
                recommendedKcal
                  ? `예: ${recommendedKcal} (비워두면 권장량 자동 적용)`
                  : '예: 1800'
              }
              keyboardType="number-pad"
              style={styles.miniInput}
            />
            <Text style={styles.helperText}>
              골격근량·체지방량을 비워두시면 키 기준 표준 추정값으로 자동 세팅되며, 추후 언제든 수정할 수 있어요.
            </Text>
          </View>

          <ErrorText>{error}</ErrorText>
        </ScrollView>

        <View style={styles.cta}>
          <PrimaryButton
            label={
              hasExistingProfile
                ? '신체 정보 수정 저장하기'
                : '신체 정보 저장하고 시작하기'
            }
            onPress={handleSubmit}
            disabled={!canSubmit}
            loading={saving}
          />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingHorizontal: sizes.gutter,
    paddingTop: 8,
    paddingBottom: 32,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.ink,
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  previewCard: {
    marginTop: 14,
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#E6F7F2',
    gap: 8,
  },
  previewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  previewLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  previewVal: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F766E',
  },
  card: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.field,
  },
  cardLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.ink2,
    marginBottom: 6,
  },
  miniInput: {
    height: 48,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    fontSize: 15,
  },
  helperText: {
    marginTop: 10,
    fontSize: 12,
    lineHeight: 18,
    color: colors.ink4,
  },
  cta: {
    paddingHorizontal: sizes.gutter,
    paddingTop: 10,
    paddingBottom: 16,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EEF2F5',
  },
});
