import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { BackHeader, Checkbox, ErrorText, FieldLabel, Input, PrimaryButton, Screen } from '@/components/ui';
import { colors, sizes } from '@/constants/theme';
import { ApiError } from '@/lib/api';
import { createInsurance, fetchInsurances, scanPolicy, updateInsurance } from '@/features/insurance/api';
import { pickImageBase64 } from '@/features/insurance/components';
import { COVERAGE_PRESETS, INSURERS } from '@/features/insurance/constants';

// 내 보험 추가·수정 — 직접 입력 + (선택) 증권 사진 자동 채움
export default function MyInsuranceEdit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editId = id ? Number(id) : null;

  const [insurer, setInsurer] = useState('');
  const [insurerOpen, setInsurerOpen] = useState(false);
  const [product, setProduct] = useState('');
  const [coverages, setCoverages] = useState<string[]>([]);
  const [custom, setCustom] = useState('');
  const [premium, setPremium] = useState('');
  const [active, setActive] = useState(true);
  const [touched, setTouched] = useState(false);
  const [loading, setLoading] = useState(!!editId);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!editId) return;
    fetchInsurances()
      .then((list) => {
        const it = list.items.find((i) => i.insurance_id === editId);
        if (!it) return;
        setInsurer(it.insurer_name);
        setProduct(it.product_name);
        setCoverages(it.coverages);
        setPremium(String(it.monthly_premium));
        setActive(it.is_active);
      })
      .catch(() => setError('보험 정보를 불러오지 못했습니다.'))
      .finally(() => setLoading(false));
  }, [editId]);

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/insurance-my');
  };

  const toggleCoverage = (c: string) =>
    setCoverages((list) => (list.includes(c) ? list.filter((x) => x !== c) : [...list, c]));

  const addCustom = () => {
    const v = custom.trim();
    if (v && !coverages.includes(v)) setCoverages((list) => [...list, v]);
    setCustom('');
  };

  const scan = async (source: 'camera' | 'library') => {
    setError('');
    try {
      const b64 = await pickImageBase64(source);
      if (!b64) return;
      setScanning(true);
      const r = await scanPolicy(b64);
      if (!r.recognized) {
        setNotice('증권 인식에 실패했습니다. 아래 항목을 직접 입력해 주세요.');
        return;
      }
      if (r.insurer_name) setInsurer(r.insurer_name);
      if (r.product_name) setProduct(r.product_name);
      if (r.monthly_premium) setPremium(String(r.monthly_premium));
      if (r.coverages?.length) setCoverages((list) => Array.from(new Set([...list, ...r.coverages!])));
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

  const premiumNum = Number(premium.replace(/\D/g, ''));
  const canSave = !!insurer && !!product.trim() && premium !== '';

  const save = async () => {
    setTouched(true);
    if (!canSave || saving) return;
    setSaving(true);
    setError('');
    const body = {
      insurer_name: insurer,
      product_name: product.trim(),
      coverages,
      monthly_premium: premiumNum,
      is_active: active,
    };
    try {
      if (editId) await updateInsurance(editId, body);
      else await createInsurance(body);
      leave();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '저장하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <BackHeader
          title={editId ? '내 보험 수정' : '내 보험 추가하기'}
          sub="증권 사진을 올리면 자동으로 채워 드려요"
          onBack={leave}
        />
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          {loading ? <ActivityIndicator color={colors.teal} style={{ marginVertical: 24 }} /> : null}

          <View style={s.scanBox}>
            <Text style={s.scanTitle}>보험증권 사진으로 자동 채우기 (선택)</Text>
            <View style={s.scanRow}>
              <Pressable
                onPress={() => scan('camera')}
                disabled={scanning}
                accessibilityRole="button"
                style={({ pressed }) => [s.scanBtn, (pressed || scanning) && { opacity: 0.65 }]}
              >
                <Text style={s.scanBtnText}>촬영하기</Text>
              </Pressable>
              <Pressable
                onPress={() => scan('library')}
                disabled={scanning}
                accessibilityRole="button"
                style={({ pressed }) => [s.scanBtn, (pressed || scanning) && { opacity: 0.65 }]}
              >
                <Text style={s.scanBtnText}>앨범에서 선택</Text>
              </Pressable>
            </View>
            {scanning ? (
              <View style={s.scanning}>
                <ActivityIndicator color={colors.teal} />
                <Text style={s.small}>증권 내용을 읽는 중이에요…</Text>
              </View>
            ) : null}
            <Text style={s.small}>
              사진은 내용 인식을 위해 Google Gemini로 전송되며, 서버에 저장하지 않아요. 이름·주민등록번호는 읽어 오지 않아요.
            </Text>
          </View>

          <View style={s.field}>
            <FieldLabel>보험사</FieldLabel>
            <Pressable
              onPress={() => setInsurerOpen(true)}
              accessibilityRole="button"
              style={[s.select, touched && !insurer && s.selectInvalid]}
            >
              <Text style={[s.selectText, !insurer && { color: colors.muted }]}>
                {insurer || '보험사를 선택해 주세요'}
              </Text>
              <Text style={s.chev}>▾</Text>
            </Pressable>
            <ErrorText>{touched && !insurer ? '보험사를 선택해 주세요.' : undefined}</ErrorText>
          </View>

          <View style={s.field}>
            <FieldLabel>보험 상품명</FieldLabel>
            <Input
              value={product}
              onChangeText={setProduct}
              placeholder="예: 무배당 실손의료비보험"
              maxLength={100}
              invalid={touched && !product.trim()}
              accessibilityLabel="보험 상품명"
            />
            <ErrorText>{touched && !product.trim() ? '상품명을 입력해 주세요.' : undefined}</ErrorText>
          </View>

          <View style={s.field}>
            <FieldLabel>보장 특약</FieldLabel>
            <View style={s.chips}>
              {Array.from(new Set([...COVERAGE_PRESETS, ...coverages])).map((c) => {
                const on = coverages.includes(c);
                return (
                  <Pressable
                    key={c}
                    onPress={() => toggleCoverage(c)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    style={[s.chip, on && s.chipOn]}
                  >
                    <Text style={[s.chipText, on && s.chipTextOn]}>
                      {on ? '✓ ' : ''}
                      {c}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={s.customRow}>
              <Input
                value={custom}
                onChangeText={setCustom}
                placeholder="특약 직접 입력"
                maxLength={40}
                onSubmitEditing={addCustom}
                style={{ flex: 1 }}
                accessibilityLabel="특약 직접 입력"
              />
              <Pressable onPress={addCustom} accessibilityRole="button" style={s.addBtn}>
                <Text style={s.addBtnText}>추가</Text>
              </Pressable>
            </View>
          </View>

          <View style={s.field}>
            <FieldLabel>월 보험료</FieldLabel>
            <View>
              <Input
                value={premium ? premiumNum.toLocaleString('ko-KR') : ''}
                onChangeText={(t) => setPremium(t.replace(/\D/g, '').slice(0, 8))}
                placeholder="0"
                keyboardType="number-pad"
                invalid={touched && premium === ''}
                style={{ paddingRight: 48 }}
                accessibilityLabel="월 보험료, 원"
              />
              <Text style={s.unit}>원</Text>
            </View>
            <ErrorText>{touched && premium === '' ? '월 보험료를 입력해 주세요.' : undefined}</ErrorText>
          </View>

          <Checkbox checked={active} onChange={setActive} label="현재 유지 중인 보험이에요" />

          <ErrorText>{error}</ErrorText>
          <PrimaryButton label="저장하기" onPress={save} loading={saving} style={{ marginTop: 16 }} />
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={insurerOpen} transparent animationType="fade" onRequestClose={() => setInsurerOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setInsurerOpen(false)}>
          <View style={s.picker}>
            <Text style={s.pickerTitle}>보험사 선택</Text>
            <FlatList
              data={INSURERS as unknown as string[]}
              keyExtractor={(i) => i}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => {
                    setInsurer(item);
                    setInsurerOpen(false);
                  }}
                  accessibilityRole="button"
                  style={[s.pickerRow, item === insurer && s.pickerRowOn]}
                >
                  <Text style={[s.pickerText, item === insurer && s.pickerTextOn]}>
                    {item === insurer ? '✓ ' : ''}
                    {item}
                  </Text>
                </Pressable>
              )}
            />
          </View>
        </Pressable>
      </Modal>

      <Modal visible={!!notice} transparent animationType="fade" onRequestClose={() => setNotice(null)}>
        <View style={s.backdrop}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>안내</Text>
            <Text style={s.modalBody}>{notice}</Text>
            <PrimaryButton label="확인" onPress={() => setNotice(null)} style={{ marginTop: 18 }} />
          </View>
        </View>
      </Modal>
    </Screen>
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
  field: { marginBottom: 18 },
  select: {
    height: sizes.inputHeight,
    paddingHorizontal: 18,
    borderRadius: sizes.radius,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.field,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectInvalid: { borderWidth: 1.5, borderColor: colors.error },
  selectText: { fontSize: 17, fontWeight: '700', color: colors.ink },
  chev: { fontSize: 16, color: colors.ink4 },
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
  customRow: { flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'center' },
  addBtn: {
    height: sizes.inputHeight,
    paddingHorizontal: 16,
    borderRadius: sizes.radius,
    borderWidth: 1,
    borderColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnText: { fontSize: 16, fontWeight: '700', color: colors.tealDark },
  unit: { position: 'absolute', right: 18, top: 16, fontSize: 17, fontWeight: '700', color: colors.ink3 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  picker: { width: '100%', maxWidth: 360, maxHeight: '80%', padding: 16, borderRadius: 20, backgroundColor: colors.white },
  pickerTitle: { marginBottom: 8, fontSize: 18, fontWeight: '700', color: colors.ink },
  pickerRow: { minHeight: 52, paddingHorizontal: 12, borderRadius: 12, justifyContent: 'center' },
  pickerRowOn: { backgroundColor: colors.tealSoft },
  pickerText: { fontSize: 17, color: colors.ink2 },
  pickerTextOn: { fontWeight: '700', color: colors.tealDark },
  modalCard: { width: '100%', maxWidth: 360, padding: 22, borderRadius: 22, backgroundColor: colors.white },
  modalTitle: { fontSize: 19, fontWeight: '700', color: colors.ink },
  modalBody: { marginTop: 10, fontSize: 15, lineHeight: 22, color: colors.ink3 },
});
