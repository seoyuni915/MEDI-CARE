import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import type { PublicUser } from '../../types/database';
import {
  BackHeader,
  ErrorText,
  FieldLabel,
  Input,
  PrimaryButton,
  Screen,
} from '@/components/ui';
import { colors, sizes } from '@/constants/theme';
import { ApiError, request } from '@/lib/api';
import { saveEmergencyCache } from '@/lib/auth';
import { formatBirth, formatPhone } from '@/lib/format';

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-', '모름'];
const DISEASE_PRESETS = ['고혈압', '당뇨', '고지혈증', '관절염', '심장질환'];
const RELATION_PRESETS = ['자녀', '배우자', '형제·자매', '간병인', '기타'];

export default function ProfileEditScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedModalOpen, setSavedModalOpen] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);

  const [birthDate, setBirthDate] = useState('');
  const [phone, setPhone] = useState('');

  const [name, setName] = useState('');
  const [gender, setGender] = useState<'M' | 'F' | ''>('');
  const [bloodType, setBloodType] = useState('');
  const [managedDisease, setManagedDisease] = useState('');
  const [allergy, setAllergy] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianRelation, setGuardianRelation] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [guardianAlert, setGuardianAlert] = useState(false);

  useEffect(() => {
    let active = true;
    request<PublicUser>('/api/users/me', { auth: true })
      .then((user) => {
        if (!active) return;
        setName(user.name || '');
        setGender(user.gender === 'M' || user.gender === 'F' ? user.gender : '');
        setBirthDate(user.birth_date || '');
        setPhone(user.phone || '');
        setBloodType(user.blood_type || '');
        setManagedDisease(user.managed_disease || '');
        setAllergy(user.allergy || '');
        setGuardianName(user.guardian_name || '');
        setGuardianRelation(user.guardian_relation || '');
        setGuardianPhone(user.guardian_phone ? formatPhone(user.guardian_phone) : '');
        setGuardianAlert(Boolean(user.guardian_alert_yn));
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : '내 정보를 불러오지 못했습니다.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/mypage');
  };

  const toggleDiseasePreset = (preset: string) => {
    const items = managedDisease
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (items.includes(preset)) {
      setManagedDisease(items.filter((i) => i !== preset).join(', '));
    } else {
      setManagedDisease([...items, preset].join(', '));
    }
  };

  const handlePhoneChange = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 11);
    if (digits.length === 0) {
      setGuardianPhone('');
      setGuardianAlert(false);
      return;
    }
    setError('');
    if (digits.length <= 3) setGuardianPhone(digits);
    else if (digits.length <= 7) setGuardianPhone(`${digits.slice(0, 3)}-${digits.slice(3)}`);
    else setGuardianPhone(`${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`);
  };

  const handleToggleGuardianAlert = (next: boolean) => {
    const digits = guardianPhone.replace(/\D/g, '');
    if (next && !digits) {
      setError('보호자 연락처를 먼저 입력해야 안심 알림을 켤 수 있어요.');
      setGuardianAlert(false);
      return;
    }
    setError('');
    setGuardianAlert(next);
  };

  const handleSubmit = async () => {
    setError('');
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('성함을 입력해 주세요.');
      return;
    }
    const rawPhoneDigits = guardianPhone.replace(/\D/g, '');
    if (rawPhoneDigits && !/^\d{10,11}$/.test(rawPhoneDigits)) {
      setError('보호자 연락처는 숫자 10~11자리로 입력해 주세요.');
      return;
    }
    if (guardianAlert && !rawPhoneDigits) {
      setError('보호자 연락처를 먼저 입력해야 안심 알림을 켤 수 있어요.');
      return;
    }

    setSaving(true);
    try {
      const updated = await request<PublicUser>('/api/users/me/profile', {
        method: 'PUT',
        auth: true,
        body: {
          name: trimmedName,
          gender: gender || null,
          blood_type: bloodType || null,
          managed_disease: managedDisease.trim() || null,
          allergy: allergy.trim() || null,
          guardian_name: guardianName.trim() || null,
          guardian_relation: guardianRelation.trim() || null,
          guardian_phone: rawPhoneDigits || null,
          guardian_alert_yn: guardianAlert,
        },
      });

      // 응급수첩 오프라인 캐시도 즉시 동기화
      await saveEmergencyCache({
        name: updated.name,
        birth_date: updated.birth_date,
        blood_type: updated.blood_type,
        allergy: updated.allergy,
        managed_disease: updated.managed_disease,
        guardian_name: updated.guardian_name,
        guardian_relation: updated.guardian_relation,
        guardian_phone: updated.guardian_phone,
      });

      setSavedModalOpen(true);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : '저장에 실패했습니다. 잠시 후 다시 시도해 주세요.',
      );
    } finally {
      setSaving(false);
    }
  };

  const selectedDiseases = managedDisease
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <Screen background="#F8FAFC">
      <BackHeader
        title="응급 의료정보 · 보호자 수정"
        sub="응급 수첩과 보호자 알림에 바로 반영돼요"
        onBack={handleBack}
      />

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.teal} />
          <Text style={styles.loadingText}>내 정보를 불러오는 중...</Text>
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* 기본 정보 */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>기본 회원 정보</Text>

              <FieldLabel>성함</FieldLabel>
              <Input
                value={name}
                onChangeText={setName}
                placeholder="홍길동"
                focused={focus === 'name'}
                onFocus={() => setFocus('name')}
                onBlur={() => setFocus(null)}
              />

              <View style={styles.spacer} />
              <FieldLabel>성별 (맞춤 권장 칼로리 계산 기준)</FieldLabel>
              <View style={styles.chipGrid}>
                {(
                  [
                    { value: 'M', label: '남성' },
                    { value: 'F', label: '여성' },
                  ] as const
                ).map((opt) => {
                  const selected = gender === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => setGender(opt.value)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      style={[
                        styles.chip,
                        { flex: 1 },
                        selected && styles.chipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selected && styles.chipTextActive,
                        ]}
                      >
                        {selected ? `✓ ${opt.label}` : opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.readonlyRow}>
                <View style={styles.readonlyItem}>
                  <Text style={styles.readonlyLabel}>생년월일</Text>
                  <Text style={styles.readonlyValue}>
                    {birthDate ? formatBirth(birthDate) : '-'}
                  </Text>
                </View>
                <View style={styles.readonlyItem}>
                  <Text style={styles.readonlyLabel}>휴대폰</Text>
                  <Text style={styles.readonlyValue}>
                    {phone ? formatPhone(phone) : '-'}
                  </Text>
                </View>
              </View>
            </View>

            {/* 응급 의료정보 */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>🩺 응급 의료정보</Text>
              <Text style={styles.cardSub}>
                비상 응급 수첩에 표시되어 의료진이 빠르게 확인할 수 있어요.
              </Text>

              <FieldLabel>혈액형</FieldLabel>
              <View style={styles.chipGrid}>
                {BLOOD_TYPES.map((bt) => {
                  const selected = bloodType === bt;
                  return (
                    <Pressable
                      key={bt}
                      onPress={() => setBloodType(selected ? '' : bt)}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      style={[styles.chip, selected && styles.chipActive]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selected && styles.chipTextActive,
                        ]}
                      >
                        {bt}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.spacer} />
              <FieldLabel>관리 중인 기저질환</FieldLabel>
              <View style={styles.presetRow}>
                {DISEASE_PRESETS.map((preset) => {
                  const on = selectedDiseases.includes(preset);
                  return (
                    <Pressable
                      key={preset}
                      onPress={() => toggleDiseasePreset(preset)}
                      style={[
                        styles.presetChip,
                        on && styles.presetChipActive,
                      ]}
                      accessibilityRole="button"
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          on && styles.presetChipTextActive,
                        ]}
                      >
                        {on ? `✓ ${preset}` : `+ ${preset}`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Input
                value={managedDisease}
                onChangeText={setManagedDisease}
                placeholder="예: 고혈압, 당뇨 (쉼표로 구분)"
                focused={focus === 'disease'}
                onFocus={() => setFocus('disease')}
                onBlur={() => setFocus(null)}
              />

              <View style={styles.spacer} />
              <FieldLabel>특이 알러지 · 약물 부작용</FieldLabel>
              <Input
                value={allergy}
                onChangeText={setAllergy}
                placeholder="예: 페니실린, 아스피린, 복숭아 (없으면 비워두세요)"
                focused={focus === 'allergy'}
                onFocus={() => setFocus('allergy')}
                onBlur={() => setFocus(null)}
              />
            </View>

            {/* 보호자 비상 연락망 */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>👨‍👩‍👧 보호자 비상 연락망</Text>
              <Text style={styles.cardSub}>
                응급 상황 시 원터치로 연락하거나 미복용 알림을 보낼 수 있어요.
              </Text>

              <FieldLabel>보호자 성함</FieldLabel>
              <Input
                value={guardianName}
                onChangeText={setGuardianName}
                placeholder="예: 김철수"
                focused={focus === 'gName'}
                onFocus={() => setFocus('gName')}
                onBlur={() => setFocus(null)}
              />

              <View style={styles.spacer} />
              <FieldLabel>보호자와의 관계</FieldLabel>
              <View style={styles.presetRow}>
                {RELATION_PRESETS.map((rel) => {
                  const selected = guardianRelation === rel;
                  return (
                    <Pressable
                      key={rel}
                      onPress={() => setGuardianRelation(rel)}
                      style={[
                        styles.presetChip,
                        selected && styles.presetChipActive,
                      ]}
                      accessibilityRole="button"
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          selected && styles.presetChipTextActive,
                        ]}
                      >
                        {rel}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Input
                value={guardianRelation}
                onChangeText={setGuardianRelation}
                placeholder="직접 입력 (예: 큰딸, 배우자)"
                focused={focus === 'gRel'}
                onFocus={() => setFocus('gRel')}
                onBlur={() => setFocus(null)}
              />

              <View style={styles.spacer} />
              <FieldLabel>보호자 연락처</FieldLabel>
              <Input
                value={guardianPhone}
                onChangeText={handlePhoneChange}
                placeholder="010-0000-0000"
                keyboardType="phone-pad"
                focused={focus === 'gPhone'}
                onFocus={() => setFocus('gPhone')}
                onBlur={() => setFocus(null)}
              />

              <View style={styles.toggleRow}>
                <View style={{ flex: 1, paddingRight: 12 }}>
                  <Text style={styles.toggleTitle}>보호자 안심 알림 켜기</Text>
                  <Text style={styles.toggleSub}>
                    복약 미완료나 응급 수첩 열람 시 보호자에게 알림을 전송해요
                  </Text>
                </View>
                <Switch
                  value={guardianAlert}
                  onValueChange={handleToggleGuardianAlert}
                  trackColor={{ false: '#CBD5E1', true: '#99F6E4' }}
                  thumbColor={guardianAlert ? colors.tealDark : '#F8FAFC'}
                />
              </View>
            </View>

            <ErrorText>{error}</ErrorText>

            <View style={styles.submitWrap}>
              <PrimaryButton
                label="수정 내용 저장하기"
                onPress={handleSubmit}
                loading={saving}
              />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      {/* 저장 완료 팝업 */}
      <Modal
        visible={savedModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setSavedModalOpen(false);
          handleBack();
        }}
        statusBarTranslucent
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => {
              setSavedModalOpen(false);
              handleBack();
            }}
          />
          <View style={styles.modalCard}>
            <View style={styles.modalIconCircle}>
              <Text style={styles.modalEmoji}>✅</Text>
            </View>
            <Text style={styles.modalTitle}>정보가 저장되었어요</Text>
            <Text style={styles.modalDesc}>
              변경하신 의료정보와 보호자 연락처가{'\n'}비상 응급 수첩에도 바로
              반영되었습니다.
            </Text>
            <Pressable
              onPress={() => {
                setSavedModalOpen(false);
                handleBack();
              }}
              style={styles.modalConfirmBtn}
              accessibilityRole="button"
            >
              <Text style={styles.modalConfirmText}>확인</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.ink4,
  },
  body: {
    paddingHorizontal: 22,
    paddingTop: 8,
    paddingBottom: 40,
    gap: 14,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.ink,
    marginBottom: 4,
  },
  cardSub: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.ink4,
    lineHeight: 19,
    marginBottom: 14,
  },
  readonlyRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  readonlyItem: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  readonlyLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    marginBottom: 2,
  },
  readonlyValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minWidth: 62,
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: colors.tealSoft,
    borderColor: colors.teal,
    borderWidth: 1.5,
  },
  chipText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink3,
  },
  chipTextActive: {
    color: colors.tealDark,
    fontWeight: '800',
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  presetChipActive: {
    backgroundColor: '#E6F7F2',
    borderColor: colors.teal,
  },
  presetChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  presetChipTextActive: {
    color: colors.tealDark,
  },
  spacer: {
    height: 16,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  toggleTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
  },
  toggleSub: {
    marginTop: 3,
    fontSize: 12,
    fontWeight: '500',
    color: colors.ink4,
    lineHeight: 17,
  },
  submitWrap: {
    marginTop: 8,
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
    maxWidth: 320,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 20,
    alignItems: 'center',
  },
  modalIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#E6F7F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  modalEmoji: {
    fontSize: 24,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 8,
  },
  modalDesc: {
    fontSize: 13,
    fontWeight: '500',
    color: '#64748B',
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 20,
  },
  modalConfirmBtn: {
    alignSelf: 'stretch',
    height: sizes.touch,
    borderRadius: 14,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalConfirmText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
