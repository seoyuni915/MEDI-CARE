import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import type { PublicUser } from '../../../types/database';
import { ErrorText, FieldLabel, Input, PrimaryButton, Screen } from '@/components/ui';
import { colors, sizes } from '@/constants/theme';
import { ApiError, request } from '@/lib/api';
import { createClaim, fetchClaims } from '@/features/claim/api';
import { ClaimHeader, ClaimTabs, PrivacyNote, StatusBadge } from '@/features/claim/components';
import {
  DOC_TYPE_LABEL,
  INSURERS,
  claimColors,
  formatClaimDate,
  formatWon,
} from '@/features/claim/constants';
import DocumentCapture, { type CaptureResult } from '@/features/claim/DocumentCapture';
import type { AttachedDoc, Claim, ClaimList, DocType } from '@/features/claim/types';

// 실비 청구 통합 탭 (Figma 12 새로 청구하기 + Figma 13 청구 진행 내역)
const ALL_TYPES: DocType[] = ['RECEIPT', 'DETAIL', 'PRESCRIPTION'];
const ITEMS: { type: DocType; no: number; title: string; sub: string }[] = [
  { type: 'RECEIPT', no: 1, title: '진료비 · 약제비 영수증', sub: '병원 및 약국 결제 영수증 (필수)' },
  { type: 'DETAIL', no: 2, title: '진료비 세부내역서', sub: '비급여 · 검사 · 처치 항목 확인용' },
];

export default function ClaimScreen() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const [activeTab, setActiveTab] = useState<'new' | 'history'>(tab === 'history' ? 'history' : 'new');
  const [points, setPoints] = useState<number | null>(null);

  // ── 새 청구 상태 ──
  const [step, setStep] = useState<'docs' | 'form'>('docs');
  const [captureOpen, setCaptureOpen] = useState(false);
  const [docs, setDocs] = useState<AttachedDoc[]>([]);
  const [insurer, setInsurer] = useState('');
  const [insurerOpen, setInsurerOpen] = useState(false);
  const [facility, setFacility] = useState('');
  const [amount, setAmount] = useState('');
  const [detail, setDetail] = useState('');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // ── 진행 내역 상태 ──
  const [historyData, setHistoryData] = useState<ClaimList | null>(null);
  const [historyError, setHistoryError] = useState('');

  // ── 인앱 안내 모달 ──
  const [notice, setNotice] = useState<{ title: string; message?: string; onConfirm?: () => void } | null>(null);

  useEffect(() => {
    if (tab === 'history') setActiveTab('history');
    else if (tab === 'new') setActiveTab('new');
  }, [tab]);

  const loadPointsAndHistory = useCallback(async (withHistory: boolean) => {
    try {
      const me = await request<PublicUser>('/api/users/me', { auth: true });
      setPoints(me.points ?? 0);
    } catch {
      // ignore
    }
    if (withHistory) {
      setHistoryError('');
      try {
        setHistoryData(await fetchClaims());
      } catch {
        setHistoryError('청구 내역을 불러오지 못했습니다.');
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadPointsAndHistory(activeTab === 'history');
    }, [activeTab, loadPointsAndHistory]),
  );

  const handleTabChange = (next: 'new' | 'history') => {
    setActiveTab(next);
    if (next === 'history') {
      void loadPointsAndHistory(true);
    }
  };

  const hasReceipt = docs.some((d) => d.type === 'RECEIPT');
  const countOf = (t: DocType) => docs.filter((d) => d.type === t).length;

  const onAdded = ({ doc, ocr }: CaptureResult) => {
    setDocs((list) => [...list, doc]);
    if (ocr) {
      if (ocr.facility_name) setFacility((v) => v || ocr.facility_name!);
      if (ocr.claim_amount) setAmount((v) => v || String(ocr.claim_amount));
      if (ocr.claim_detail) setDetail((v) => v || ocr.claim_detail!);
    } else if (doc.type === 'RECEIPT') {
      setNotice({
        title: '직접 입력 안내',
        message: '서류 글자 인식에 실패했습니다. 다음 단계에서 내용을 직접 입력해 주세요.',
      });
    }
  };

  const amountNum = Number(amount.replace(/\D/g, ''));
  const insurerError = touched && !insurer ? '보험사를 선택해 주세요.' : undefined;
  const facilityError = touched && !facility.trim() ? '병원·약국 이름을 입력해 주세요.' : undefined;
  const amountError = touched && !(amountNum > 0) ? '청구 금액을 입력해 주세요.' : undefined;
  const canSubmit = !!insurer && !!facility.trim() && amountNum > 0 && hasReceipt;

  const resetForm = () => {
    setStep('docs');
    setDocs([]);
    setInsurer('');
    setFacility('');
    setAmount('');
    setDetail('');
    setTouched(false);
    setFormError('');
  };

  const submit = async () => {
    setTouched(true);
    if (!canSubmit || saving) return;
    setSaving(true);
    setFormError('');
    try {
      const res = await createClaim({
        insurer_name: insurer,
        facility_name: facility.trim(),
        claim_amount: amountNum,
        claim_detail: detail.trim(),
        documents: docs.map(({ type, url }) => ({ type, url })),
      });
      resetForm();
      setNotice({
        title: '실비 청구 접수 완료',
        message:
          res.points_awarded > 0
            ? '실비 청구가 접수되었습니다. (+10P 적립)'
            : '실비 청구가 접수되었습니다. (일일 포인트 적립 한도 초과)',
        onConfirm: () => {
          setActiveTab('history');
          void loadPointsAndHistory(true);
        },
      });
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : '청구하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <ClaimHeader
        title={activeTab === 'new' ? '새로 청구하기' : '청구 진행 내역'}
        sub={
          activeTab === 'new'
            ? '영수증이나 진료비 내역을 찍어서 간편 청구해요'
            : '심사 상태와 추가 서류 보완 요청을 한눈에 확인해요'
        }
        points={points}
      />
      <ClaimTabs active={activeTab} onChange={handleTabChange} />

      {activeTab === 'new' ? (
        step === 'docs' ? (
          <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
            <Pressable
              onPress={() => setCaptureOpen(true)}
              accessibilityRole="button"
              style={({ pressed }) => [s.upload, pressed && { opacity: 0.85 }]}
            >
              <View style={s.plus}>
                <Text style={s.plusText}>+</Text>
              </View>
              <Text style={s.uploadTitle}>영수증 · 진료비 세부내역서 추가</Text>
              <Text style={s.uploadSub}>카메라 촬영(OCR 자동 인식) 또는 앨범 선택 (+10P)</Text>
            </Pressable>
            <PrivacyNote />

            <Text style={s.section}>청구할 필수 · 선택 항목</Text>
            {ITEMS.map((it) => {
              const n = countOf(it.type);
              return (
                <View key={it.type} style={s.item}>
                  <View style={[s.num, it.no === 1 ? s.num1 : s.num2]}>
                    <Text style={[s.numText, { color: it.no === 1 ? claimColors.num1Fg : claimColors.num2Fg }]}>
                      {it.no}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.itemTitle}>{it.title}</Text>
                    <Text style={s.itemSub}>{it.sub}</Text>
                  </View>
                  {n > 0 ? <Text style={s.itemCount}>✓ {n}장</Text> : null}
                </View>
              );
            })}

            {docs.length > 0 ? (
              <>
                <Text style={s.section}>추가한 서류</Text>
                {docs.map((d, i) => (
                  <View key={d.url} style={s.docRow}>
                    <Image source={{ uri: d.preview }} style={s.thumb} />
                    <Text style={s.docLabel}>{DOC_TYPE_LABEL[d.type]}</Text>
                    <Pressable
                      onPress={() => setDocs((list) => list.filter((_, j) => j !== i))}
                      accessibilityRole="button"
                      accessibilityLabel={`${DOC_TYPE_LABEL[d.type]} 빼기`}
                      hitSlop={8}
                      style={s.remove}
                    >
                      <Text style={s.removeText}>빼기</Text>
                    </Pressable>
                  </View>
                ))}
              </>
            ) : null}

            <View style={s.warn}>
              <Text style={s.warnTitle}>개인정보가 포함된 서류는 안전하게 보호됩니다.</Text>
              <Text style={s.warnText}>서류 등록 전 주민등록번호 뒷자리를 가려 주세요.</Text>
            </View>

            {!hasReceipt ? <Text style={s.hint}>진료비 · 약제비 영수증을 먼저 추가해 주세요.</Text> : null}
            <PrimaryButton
              label="서류 확인하고 실비 청구하기"
              onPress={() => setStep('form')}
              disabled={!hasReceipt}
              style={{ marginTop: 12 }}
            />
          </ScrollView>
        ) : (
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Pressable onPress={() => setStep('docs')} accessibilityRole="button" hitSlop={8} style={s.back}>
                <Text style={s.backText}>← 서류로 돌아가기</Text>
              </Pressable>
              <Text style={s.formTitle}>청구 내용 확인</Text>
              <Text style={s.formSub}>인식한 내용이 맞는지 확인하고, 틀린 곳은 고쳐 주세요.</Text>

              <View style={s.field}>
                <FieldLabel>보험사</FieldLabel>
                <Pressable
                  onPress={() => setInsurerOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel={`보험사 선택, ${insurer || '선택 안 함'}`}
                  style={[s.select, !!insurerError && s.selectInvalid]}
                >
                  <Text style={[s.selectText, !insurer && { color: colors.muted }]}>
                    {insurer || '보험사를 선택해 주세요'}
                  </Text>
                  <Text style={s.chev}>▾</Text>
                </Pressable>
                <ErrorText>{insurerError}</ErrorText>
              </View>

              <View style={s.field}>
                <FieldLabel>병원 · 약국 이름</FieldLabel>
                <Input
                  value={facility}
                  onChangeText={setFacility}
                  placeholder="예: 서울내과의원"
                  maxLength={100}
                  invalid={!!facilityError}
                  accessibilityLabel="병원 또는 약국 이름"
                />
                <ErrorText>{facilityError}</ErrorText>
              </View>

              <View style={s.field}>
                <FieldLabel>청구 금액</FieldLabel>
                <View>
                  <Input
                    value={amount ? Number(amount.replace(/\D/g, '')).toLocaleString('ko-KR') : ''}
                    onChangeText={(t) => setAmount(t.replace(/\D/g, '').slice(0, 9))}
                    placeholder="0"
                    keyboardType="number-pad"
                    invalid={!!amountError}
                    style={{ paddingRight: 48 }}
                    accessibilityLabel="청구 금액, 원"
                  />
                  <Text style={s.unit}>원</Text>
                </View>
                <ErrorText>{amountError}</ErrorText>
              </View>

              <View style={s.field}>
                <FieldLabel>진료 내역</FieldLabel>
                <Input
                  value={detail}
                  onChangeText={setDetail}
                  placeholder="예: 외래 진료비 / 약제비"
                  maxLength={200}
                  accessibilityLabel="진료 내역"
                />
              </View>

              <ErrorText>{formError}</ErrorText>
              <PrimaryButton label="실비 청구하기" onPress={submit} loading={saving} style={{ marginTop: 8 }} />
            </ScrollView>
          </KeyboardAvoidingView>
        )
      ) : (
        <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
          {historyError ? (
            <View style={s.errorBox}>
              <Text style={s.errorText}>⚠ {historyError}</Text>
              <Pressable onPress={() => void loadPointsAndHistory(true)} accessibilityRole="button" style={s.retry}>
                <Text style={s.retryText}>다시 시도</Text>
              </Pressable>
            </View>
          ) : null}

          {!historyData && !historyError ? <ActivityIndicator color={colors.teal} style={{ marginTop: 32 }} /> : null}

          {historyData ? (
            <>
              <View style={s.summary}>
                <View style={s.summaryTop}>
                  <Text style={s.summaryLabel}>이번 달 총 청구 금액 (총 {historyData.month_count}건)</Text>
                  {historyData.supplement_count > 0 ? (
                    <View style={s.supChip}>
                      <Text style={s.supChipText}>보완 요청 {historyData.supplement_count}건</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={s.summaryAmount}>{formatWon(historyData.month_amount)}</Text>
              </View>

              <Text style={s.section}>최근 청구 내역</Text>
              {historyData.items.length === 0 ? <Text style={s.empty}>아직 청구한 내역이 없어요.</Text> : null}
              {historyData.items.map((c) => (
                <ClaimCard key={c.claim_id} claim={c} />
              ))}

              <View style={s.note}>
                <Text style={s.noteText}>추가 서류 등록 시 보험사 심사 부서로 즉시 자동 재전송됩니다</Text>
              </View>
            </>
          ) : null}
        </ScrollView>
      )}

      <DocumentCapture
        visible={captureOpen}
        types={ALL_TYPES}
        onClose={() => setCaptureOpen(false)}
        onAdded={onAdded}
      />

      {/* 보험사 선택 모달 */}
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

      {/* 인앱 안내 모달 */}
      <Modal visible={!!notice} transparent animationType="fade" onRequestClose={() => setNotice(null)}>
        <View style={s.backdrop}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>{notice?.title}</Text>
            {notice?.message ? <Text style={s.modalBody}>{notice.message}</Text> : null}
            <PrimaryButton
              label="확인"
              onPress={() => {
                const cb = notice?.onConfirm;
                setNotice(null);
                cb?.();
              }}
              style={{ marginTop: 18 }}
            />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function ClaimCard({ claim }: { claim: Claim }) {
  const sup = claim.claim_status === 'SUP';
  return (
    <View style={[s.card, sup && s.cardSup]}>
      <View style={s.cardTop}>
        <Text style={s.meta} numberOfLines={1}>
          {formatClaimDate(claim.claimed_at)}
          {claim.insurer_name ? ` · ${claim.insurer_name}` : ''}
        </Text>
        <StatusBadge status={claim.claim_status} />
      </View>
      <View style={s.cardMid}>
        <Text style={s.facility} numberOfLines={2}>
          {claim.facility_name}
        </Text>
        {sup ? <Text style={s.amount}>{formatWon(claim.claim_amount)}</Text> : null}
      </View>

      {sup ? (
        <>
          {claim.supplement_reason ? <Text style={s.reason}>사유: {claim.supplement_reason}</Text> : null}
          <Pressable
            onPress={() => router.push({ pathname: '/claim-supplement', params: { id: String(claim.claim_id) } })}
            accessibilityRole="button"
            style={({ pressed }) => [s.supBtn, pressed && { opacity: 0.85 }]}
          >
            <Text style={s.supBtnText}>+ 누락된 추가 서류 지금 촬영·등록하기</Text>
          </Pressable>
        </>
      ) : (
        <View style={s.cardBottom}>
          <Text style={s.detail} numberOfLines={2}>
            {claim.claim_detail ?? ''}
          </Text>
          <Text style={s.amount}>{formatWon(claim.claim_amount)}</Text>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  body: { paddingHorizontal: sizes.gutter, paddingTop: 18, paddingBottom: 36 },
  upload: {
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 16,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#dbe9e6',
    backgroundColor: '#f2f8f7',
  },
  plus: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#ddf0ec',
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusText: { fontSize: 24, fontWeight: '700', color: colors.teal },
  uploadTitle: { marginTop: 16, fontSize: 18, fontWeight: '700', color: colors.ink, textAlign: 'center' },
  uploadSub: { marginTop: 6, fontSize: 15, color: colors.muted, textAlign: 'center' },
  section: { marginTop: 28, marginBottom: 12, fontSize: 18, fontWeight: '700', color: colors.ink },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    minHeight: 84,
    marginBottom: 12,
    paddingHorizontal: 20,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#edf2f7',
    backgroundColor: colors.field,
  },
  num: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  num1: { backgroundColor: claimColors.num1Bg },
  num2: { backgroundColor: claimColors.num2Bg },
  numText: { fontSize: 16, fontWeight: '700' },
  itemTitle: { fontSize: 18, fontWeight: '700', color: colors.ink },
  itemSub: { marginTop: 4, fontSize: 15, color: colors.muted },
  itemCount: { fontSize: 15, fontWeight: '700', color: colors.teal },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
  },
  thumb: { width: 56, height: 56, borderRadius: 8, backgroundColor: colors.field },
  docLabel: { flex: 1, fontSize: 16, fontWeight: '600', color: colors.ink2 },
  remove: { minHeight: 44, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontSize: 15, fontWeight: '700', color: colors.error },
  warn: {
    marginTop: 20,
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: claimColors.warnLine,
    backgroundColor: claimColors.warnBg,
  },
  warnTitle: { fontSize: 15, fontWeight: '700', color: claimColors.warnTitle },
  warnText: { marginTop: 4, fontSize: 15, color: claimColors.warnText },
  hint: { marginTop: 16, fontSize: 15, color: colors.ink4, textAlign: 'center' },
  back: { minHeight: 40, justifyContent: 'center', alignSelf: 'flex-start' },
  backText: { fontSize: 16, fontWeight: '700', color: colors.ink4 },
  formTitle: { marginTop: 8, fontSize: 20, fontWeight: '700', color: colors.ink },
  formSub: { marginTop: 4, marginBottom: 20, fontSize: 15, color: colors.muted },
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
  unit: { position: 'absolute', right: 18, top: 16, fontSize: 17, fontWeight: '700', color: colors.ink3 },
  // History styles
  errorBox: { marginBottom: 12, padding: 14, borderRadius: 12, backgroundColor: '#fef2f2', gap: 8 },
  errorText: { fontSize: 16, fontWeight: '600', color: colors.error },
  retry: {
    height: sizes.touch,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.error,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: { fontSize: 16, fontWeight: '700', color: colors.error },
  summary: { padding: 22, borderRadius: 24, backgroundColor: '#eaf6f3' },
  summaryTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  summaryLabel: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.ink4 },
  supChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: '#fde2e2' },
  supChipText: { fontSize: 14, fontWeight: '700', color: claimColors.red },
  summaryAmount: { marginTop: 10, fontSize: 32, fontWeight: '800', color: colors.ink },
  empty: { fontSize: 16, color: colors.ink4 },
  card: {
    marginBottom: 14,
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#edf2f7',
    backgroundColor: colors.field,
  },
  cardSup: { borderWidth: 1.5, borderColor: claimColors.redLine, backgroundColor: claimColors.redSoft },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  meta: { flex: 1, fontSize: 14, color: colors.muted },
  cardMid: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, gap: 8 },
  facility: { flex: 1, fontSize: 19, fontWeight: '700', color: colors.ink },
  amount: { fontSize: 19, fontWeight: '800', color: colors.ink },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, gap: 8 },
  detail: { flex: 1, fontSize: 15, color: colors.ink4 },
  reason: { marginTop: 8, fontSize: 15, fontWeight: '700', color: claimColors.red },
  supBtn: {
    marginTop: 12,
    minHeight: sizes.touch,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: claimColors.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  supBtnText: { fontSize: 15, fontWeight: '700', color: colors.white, textAlign: 'center' },
  note: {
    marginTop: 12,
    padding: 18,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  noteText: { fontSize: 14, color: colors.ink4, textAlign: 'center' },
  // Modal styles
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'center', alignItems: 'center', padding: 24 },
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
