import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { BackHeader, ErrorText, FieldLabel, Input, PrimaryButton, Screen } from '@/components/ui';
import { colors, sizes } from '@/constants/theme';
import { ApiError } from '@/lib/api';
import { fetchLatestCheckup, saveCheckup, scanCheckup } from '@/features/insurance/api';
import { pickImageBase64 } from '@/features/insurance/components';

// 건강검진 등록·수정 — 검진표 사진 자동 채움(원본 미저장) 또는 직접 입력
const OPINIONS = ['정상A', '정상B(경계)', '질환의심'];
const RISK_PRESETS = ['공복혈당 경계', '총콜레스테롤 주의', '혈압 주의', '간수치 주의', '비만 주의'];

interface Form {
  checkup_date: string;
  blood_pressure: string;
  fasting_blood_sugar: string;
  total_cholesterol: string;
  ast_alt: string;
  bmi: string;
  overall_opinion: string;
  risk_factors: string[];
}

const EMPTY: Form = {
  checkup_date: '',
  blood_pressure: '',
  fasting_blood_sugar: '',
  total_cholesterol: '',
  ast_alt: '',
  bmi: '',
  overall_opinion: '',
  risk_factors: [],
};

const maskDate = (t: string) => {
  const d = t.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return `${d.slice(0, 4)}-${d.slice(4)}`;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
};
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));

export default function HealthCheckup() {
  const [form, setForm] = useState<Form>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ title: string; body: string; leaveAfter?: boolean } | null>(null);

  const fill = (c: Partial<Record<keyof Form, unknown>>) =>
    setForm((f) => ({
      checkup_date: str(c.checkup_date) || f.checkup_date,
      blood_pressure: str(c.blood_pressure) || f.blood_pressure,
      fasting_blood_sugar: str(c.fasting_blood_sugar) || f.fasting_blood_sugar,
      total_cholesterol: str(c.total_cholesterol) || f.total_cholesterol,
      ast_alt: str(c.ast_alt) || f.ast_alt,
      bmi: str(c.bmi) || f.bmi,
      overall_opinion: str(c.overall_opinion) || f.overall_opinion,
      risk_factors:
        Array.isArray(c.risk_factors) && c.risk_factors.length ? (c.risk_factors as string[]) : f.risk_factors,
    }));

  useEffect(() => {
    fetchLatestCheckup()
      .then((c) => c && fill(c as unknown as Partial<Record<keyof Form, unknown>>))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const toggleRisk = (r: string) =>
    set(
      'risk_factors',
      form.risk_factors.includes(r) ? form.risk_factors.filter((x) => x !== r) : [...form.risk_factors, r],
    );

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/insurance');
  };

  const scan = async (source: 'camera' | 'library') => {
    setError('');
    try {
      const b64 = await pickImageBase64(source);
      if (!b64) return;
      setScanning(true);
      const r = await scanCheckup(b64);
      if (!r.recognized) {
        setNotice({ title: '안내', body: '검진표 인식에 실패했습니다. 아래 항목을 직접 입력해 주세요.' });
        return;
      }
      fill(r as unknown as Partial<Record<keyof Form, unknown>>);
    } catch (err) {
      setError(
        err instanceof Error && err.message === 'camera-permission'
          ? '카메라 권한이 필요해요.'
          : '사진을 읽지 못했어요. 직접 입력해 주세요.',
      );
    } finally {
      setScanning(false);
    }
  };

  const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(/[^\d.]/g, '')));

  const save = async () => {
    if (saving) return;
    if (form.checkup_date && !/^\d{4}-\d{2}-\d{2}$/.test(form.checkup_date)) {
      setError('검진일을 YYYY-MM-DD로 입력해 주세요.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await saveCheckup({
        checkup_date: form.checkup_date || null,
        blood_pressure: form.blood_pressure.trim() || null,
        fasting_blood_sugar: num(form.fasting_blood_sugar),
        total_cholesterol: num(form.total_cholesterol),
        ast_alt: form.ast_alt.trim() || null,
        bmi: num(form.bmi),
        overall_opinion: form.overall_opinion || null,
        risk_factors: form.risk_factors,
      });
      setNotice({
        title: '건강검진을 저장했어요',
        body: 'AI 보장 진단 화면에서 "다시 진단하기"를 누르면 반영돼요.',
        leaveAfter: true,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '저장하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <BackHeader title="건강검진 등록" sub="검진 결과로 더 정확한 맞춤 진단을 받아요" onBack={leave} />
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          {loading ? <ActivityIndicator color={colors.teal} style={{ marginVertical: 24 }} /> : null}

          <View style={s.scanBox}>
            <Text style={s.scanTitle}>검진표 사진으로 자동 채우기 (선택)</Text>
            <View style={s.scanRow}>
              <Pressable onPress={() => scan('camera')} accessibilityRole="button" style={s.scanBtn}>
                <Text style={s.scanBtnText}>촬영하기</Text>
              </Pressable>
              <Pressable onPress={() => scan('library')} accessibilityRole="button" style={s.scanBtn}>
                <Text style={s.scanBtnText}>앨범에서 선택</Text>
              </Pressable>
            </View>
            {scanning ? (
              <View style={s.scanning}>
                <ActivityIndicator color={colors.teal} />
                <Text style={s.small}>검진 수치를 읽는 중이에요…</Text>
              </View>
            ) : null}
            <Text style={s.small}>
              개인정보 비식별화 처리 안내: 사진은 수치 인식을 위해 Google Gemini로 전송되며 서버에 저장하지 않고, 인식한 수치만 저장해요.
            </Text>
          </View>

          <Field
            label="검진일"
            value={form.checkup_date}
            onChange={(t) => set('checkup_date', maskDate(t))}
            placeholder="2026-10-15"
            numeric
          />
          <Field
            label="혈압 (수축기/이완기)"
            value={form.blood_pressure}
            onChange={(t) => set('blood_pressure', t)}
            placeholder="135/85"
          />
          <Field
            label="공복혈당 (mg/dL)"
            value={form.fasting_blood_sugar}
            onChange={(t) => set('fasting_blood_sugar', t.replace(/\D/g, ''))}
            placeholder="112"
            numeric
          />
          <Field
            label="총콜레스테롤 (mg/dL)"
            value={form.total_cholesterol}
            onChange={(t) => set('total_cholesterol', t.replace(/\D/g, ''))}
            placeholder="215"
            numeric
          />
          <Field
            label="간수치 AST/ALT"
            value={form.ast_alt}
            onChange={(t) => set('ast_alt', t)}
            placeholder="28/32"
          />
          <Field
            label="체질량지수 BMI"
            value={form.bmi}
            onChange={(t) => set('bmi', t.replace(/[^\d.]/g, ''))}
            placeholder="24.8"
            numeric
          />

          <View style={s.field}>
            <FieldLabel>종합 판정</FieldLabel>
            <View style={s.chips}>
              {OPINIONS.map((o) => (
                <Pressable
                  key={o}
                  onPress={() => set('overall_opinion', form.overall_opinion === o ? '' : o)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: form.overall_opinion === o }}
                  style={[s.chip, form.overall_opinion === o && s.chipOn]}
                >
                  <Text style={[s.chipText, form.overall_opinion === o && s.chipTextOn]}>{o}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={s.field}>
            <FieldLabel>주의가 필요한 항목</FieldLabel>
            <View style={s.chips}>
              {Array.from(new Set([...RISK_PRESETS, ...form.risk_factors])).map((r) => {
                const on = form.risk_factors.includes(r);
                return (
                  <Pressable
                    key={r}
                    onPress={() => toggleRisk(r)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    style={[s.chip, on && s.chipOn]}
                  >
                    <Text style={[s.chipText, on && s.chipTextOn]}>
                      {on ? '✓ ' : ''}
                      {r}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <ErrorText>{error}</ErrorText>
          <PrimaryButton label="저장하기" onPress={save} loading={saving} style={{ marginTop: 12 }} />
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={!!notice} transparent animationType="fade" onRequestClose={() => setNotice(null)}>
        <View style={s.backdrop}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>{notice?.title}</Text>
            <Text style={s.modalBody}>{notice?.body}</Text>
            <PrimaryButton
              label="확인"
              onPress={() => {
                const shouldLeave = notice?.leaveAfter;
                setNotice(null);
                if (shouldLeave) leave();
              }}
              style={{ marginTop: 18 }}
            />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  numeric,
}: {
  label: string;
  value: string;
  onChange: (t: string) => void;
  placeholder: string;
  numeric?: boolean;
}) {
  return (
    <View style={s.field}>
      <FieldLabel>{label}</FieldLabel>
      <Input
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        keyboardType={numeric ? 'decimal-pad' : 'default'}
        accessibilityLabel={label}
      />
    </View>
  );
}

const s = StyleSheet.create({
  body: { paddingHorizontal: sizes.gutter, paddingTop: 12, paddingBottom: 40 },
  scanBox: { marginBottom: 20, padding: 16, borderRadius: 16, backgroundColor: colors.tealSoft, gap: 10 },
  scanTitle: { fontSize: 16, fontWeight: '700', color: colors.tealDark },
  scanRow: { flexDirection: 'row', gap: 10 },
  scanBtn: {
    flex: 1,
    minHeight: sizes.touch,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.teal,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanBtnText: { fontSize: 15, fontWeight: '700', color: colors.tealDark },
  scanning: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  small: { fontSize: 12, lineHeight: 17, color: colors.ink4 },
  field: { marginBottom: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.faint,
    backgroundColor: colors.white,
    justifyContent: 'center',
  },
  chipOn: { borderColor: colors.teal, backgroundColor: colors.teal },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.ink2 },
  chipTextOn: { color: colors.white },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: { width: '100%', maxWidth: 360, padding: 22, borderRadius: 22, backgroundColor: colors.white },
  modalTitle: { fontSize: 19, fontWeight: '700', color: colors.ink },
  modalBody: { marginTop: 10, fontSize: 15, lineHeight: 22, color: colors.ink3 },
});
