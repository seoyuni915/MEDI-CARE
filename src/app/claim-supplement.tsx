import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
import { router, useLocalSearchParams } from 'expo-router';
import { BackHeader, ErrorText, FieldLabel, Input, PrimaryButton, Screen } from '@/components/ui';
import { colors, sizes } from '@/constants/theme';
import { ApiError } from '@/lib/api';
import { addSupplementDocuments, deleteUploadedDoc, fetchClaim, fetchClaimDocuments } from '@/features/claim/api';
import { PrivacyNote } from '@/features/claim/components';
import { DOC_TYPE_LABEL, claimColors, formatWon } from '@/features/claim/constants';
import DocumentCapture from '@/features/claim/DocumentCapture';
import type { AttachedDoc, Claim, ClaimDocument, DocType } from '@/features/claim/types';

// 보완 서류 등록 및 청구 내용 수정 — 반려/보완요청(SUP) 상태에서만 활성화
const SUPPLEMENT_TYPES: DocType[] = ['DETAIL', 'PRESCRIPTION', 'RECEIPT'];

export default function ClaimSupplement() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const claimId = Number(id);
  const [claim, setClaim] = useState<Claim | null>(null);
  const [keptDocs, setKeptDocs] = useState<ClaimDocument[]>([]);
  const [keptPreviews, setKeptPreviews] = useState<Record<string, string | null>>({});
  const [previewModal, setPreviewModal] = useState<{ label: string; uri: string } | null>(null);
  const [docs, setDocs] = useState<AttachedDoc[]>([]);
  const [facility, setFacility] = useState('');
  const [amount, setAmount] = useState('');
  const [detail, setDetail] = useState('');
  const [captureOpen, setCaptureOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [doneOpen, setDoneOpen] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchClaim(claimId),
      fetchClaimDocuments(claimId).catch(() => null),
    ])
      .then(([c, docRes]) => {
        if (!active) return;
        setClaim(c);
        setKeptDocs(c.document_urls ?? []);
        setFacility(c.facility_name ?? '');
        setAmount(String(c.claim_amount ?? ''));
        setDetail(c.claim_detail ?? '');
        if (docRes?.documents) {
          const map: Record<string, string | null> = {};
          for (const item of docRes.documents) {
            map[item.url] = item.data_uri ?? null;
          }
          setKeptPreviews(map);
        }
      })
      .catch(() => {
        if (active) setError('청구 정보를 불러오지 못했습니다.');
      });
    return () => {
      active = false;
    };
  }, [claimId]);

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/claim', params: { tab: 'history' } });
  };

  const handleRemoveNewDoc = (index: number) => {
    const target = docs[index];
    setDocs((list) => list.filter((_, j) => j !== index));
    if (target?.url) {
      void deleteUploadedDoc(target.url).catch(() => {});
    }
  };

  const amountNum = Number(amount.replace(/\D/g, ''));
  const totalDocs = keptDocs.length + docs.length;
  const canSubmit =
    claim?.claim_status === 'SUP' &&
    totalDocs > 0 &&
    facility.trim().length > 0 &&
    amountNum > 0;

  const submit = async () => {
    if (!canSubmit || saving) return;
    setSaving(true);
    setError('');
    try {
      await addSupplementDocuments(
        claimId,
        docs.map(({ type, url }) => ({ type, url })),
        {
          keep_document_urls: keptDocs.map((d) => d.url),
          facility_name: facility.trim(),
          claim_amount: amountNum,
          claim_detail: detail.trim(),
        },
      );
      setDoneOpen(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '제출하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <BackHeader
        title="서류 보완 · 내용 수정"
        sub="반려된 청구의 서류를 보완하거나 내용을 수정해 재제출해요"
        onBack={leave}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          {!claim && !error ? <ActivityIndicator color={colors.teal} style={{ marginTop: 32 }} /> : null}

          {claim ? (
            <View style={s.card}>
              <Text style={s.facility}>{claim.facility_name}</Text>
              <Text style={s.amount}>{formatWon(claim.claim_amount)}</Text>
              {claim.supplement_reason ? <Text style={s.reason}>사유: {claim.supplement_reason}</Text> : null}
            </View>
          ) : null}

          {claim ? (
            <View style={s.editBox}>
              <Text style={s.sectionTitle}>청구 내용 수정</Text>

              <View style={s.field}>
                <FieldLabel>병원 · 약국 이름</FieldLabel>
                <Input
                  value={facility}
                  onChangeText={setFacility}
                  placeholder="예: 서울내과의원"
                  maxLength={100}
                />
              </View>

              <View style={s.field}>
                <FieldLabel>청구 금액</FieldLabel>
                <View>
                  <Input
                    value={amount ? Number(amount.replace(/\D/g, '')).toLocaleString('ko-KR') : ''}
                    onChangeText={(t) => setAmount(t.replace(/\D/g, '').slice(0, 9))}
                    placeholder="0"
                    keyboardType="number-pad"
                    style={{ paddingRight: 48 }}
                  />
                  <Text style={s.unit}>원</Text>
                </View>
              </View>

              <View style={s.field}>
                <FieldLabel>진료 내역</FieldLabel>
                <Input
                  value={detail}
                  onChangeText={setDetail}
                  placeholder="예: 외래 진료비 / 약제비"
                  maxLength={200}
                />
              </View>
            </View>
          ) : null}

          {keptDocs.length > 0 ? (
            <View style={{ marginTop: 18 }}>
              <Text style={s.sectionTitle}>기존 첨부 서류 ({keptDocs.length}장)</Text>
              {keptDocs.map((d, i) => {
                const uri = keptPreviews[d.url] ?? null;
                return (
                  <View key={`${d.url}-${i}`} style={s.docRow}>
                    <Pressable
                      onPress={() => {
                        if (uri) {
                          setPreviewModal({
                            label: `기존 · ${DOC_TYPE_LABEL[d.type]}`,
                            uri,
                          });
                        }
                      }}
                      disabled={!uri}
                      accessibilityRole="button"
                      style={s.docMainPress}
                    >
                      {uri ? (
                        <Image source={{ uri }} style={s.thumb} />
                      ) : (
                        <View style={s.docBadge}>
                          <Text style={s.docBadgeText}>기존</Text>
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={s.docLabel}>{DOC_TYPE_LABEL[d.type]}</Text>
                        <Text style={s.docSub}>
                          {uri ? '기존 제출 · 눌러서 확대 보기' : '기존 제출 서류'}
                        </Text>
                      </View>
                    </Pressable>
                    <Pressable
                      onPress={() => setKeptDocs((list) => list.filter((_, j) => j !== i))}
                      accessibilityRole="button"
                      hitSlop={8}
                      style={s.remove}
                    >
                      <Text style={s.removeText}>빼기</Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ) : null}

          <Pressable
            onPress={() => setCaptureOpen(true)}
            accessibilityRole="button"
            style={({ pressed }) => [s.add, pressed && { opacity: 0.85 }]}
          >
            <Text style={s.addText}>+ 보완 서류 추가하기</Text>
          </Pressable>
          <PrivacyNote />

          {docs.map((d, i) => (
            <View key={d.url} style={s.docRow}>
              <Pressable
                onPress={() =>
                  setPreviewModal({
                    label: `신규 · ${DOC_TYPE_LABEL[d.type]}`,
                    uri: d.preview,
                  })
                }
                accessibilityRole="button"
                style={s.docMainPress}
              >
                <Image source={{ uri: d.preview }} style={s.thumb} />
                <View style={{ flex: 1 }}>
                  <Text style={s.docLabel}>{DOC_TYPE_LABEL[d.type]} (신규)</Text>
                  <Text style={s.docSub}>눌러서 확대 보기</Text>
                </View>
              </Pressable>
              <Pressable
                onPress={() => handleRemoveNewDoc(i)}
                accessibilityRole="button"
                hitSlop={8}
                style={s.remove}
              >
                <Text style={s.removeText}>빼기</Text>
              </Pressable>
            </View>
          ))}

          <ErrorText>{error}</ErrorText>
          <PrimaryButton
            label="수정 · 보완 서류 재제출하기"
            onPress={submit}
            disabled={!canSubmit}
            loading={saving}
            style={{ marginTop: 18 }}
          />
        </ScrollView>
      </KeyboardAvoidingView>

      <DocumentCapture
        visible={captureOpen}
        types={SUPPLEMENT_TYPES}
        onClose={() => setCaptureOpen(false)}
        onAdded={({ doc }) => setDocs((list) => [...list, doc])}
      />

      <Modal
        visible={!!previewModal}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewModal(null)}
      >
        <View style={s.backdrop}>
          <View style={s.previewCard}>
            <View style={s.previewHead}>
              <Text style={s.modalTitle}>{previewModal?.label}</Text>
              <Pressable
                onPress={() => setPreviewModal(null)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="닫기"
                style={s.previewCloseBtn}
              >
                <Text style={s.previewCloseText}>✕</Text>
              </Pressable>
            </View>
            {previewModal?.uri ? (
              <Image
                source={{ uri: previewModal.uri }}
                style={s.previewImage}
                resizeMode="contain"
              />
            ) : null}
            <PrimaryButton
              label="닫기"
              onPress={() => setPreviewModal(null)}
              style={{ marginTop: 14 }}
            />
          </View>
        </View>
      </Modal>

      <Modal visible={doneOpen} transparent animationType="fade" onRequestClose={() => setDoneOpen(false)}>
        <View style={s.backdrop}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>수정 · 보완 서류가 제출되었습니다</Text>
            <Text style={s.modalBody}>다시 심사 중 상태로 바뀌었어요.</Text>
            <PrimaryButton
              label="확인"
              onPress={() => {
                setDoneOpen(false);
                router.replace({ pathname: '/claim', params: { tab: 'history' } });
              }}
              style={{ marginTop: 18 }}
            />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const s = StyleSheet.create({
  body: { paddingHorizontal: sizes.gutter, paddingTop: 12, paddingBottom: 40 },
  card: {
    padding: 18,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: claimColors.redLine,
    backgroundColor: claimColors.redSoft,
  },
  facility: { fontSize: 19, fontWeight: '700', color: colors.ink },
  amount: { marginTop: 4, fontSize: 17, fontWeight: '700', color: colors.ink2 },
  reason: { marginTop: 8, fontSize: 15, fontWeight: '700', color: claimColors.red },
  editBox: { marginTop: 20 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: 10 },
  field: { marginBottom: 14 },
  unit: { position: 'absolute', right: 18, top: 16, fontSize: 17, fontWeight: '700', color: colors.ink3 },
  add: {
    marginTop: 20,
    minHeight: 60,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.teal,
    backgroundColor: colors.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addText: { fontSize: 17, fontWeight: '700', color: colors.tealDark },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 10,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
  },
  docBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#E6F7F2',
  },
  docBadgeText: { fontSize: 12, fontWeight: '800', color: colors.tealDark },
  docMainPress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 56, height: 56, borderRadius: 8, backgroundColor: colors.field },
  docLabel: { fontSize: 16, fontWeight: '600', color: colors.ink2 },
  docSub: { marginTop: 2, fontSize: 12, fontWeight: '600', color: colors.tealDark },
  remove: { minHeight: 44, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontSize: 15, fontWeight: '700', color: colors.error },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalCard: { width: '100%', maxWidth: 360, padding: 22, borderRadius: 22, backgroundColor: colors.white },
  previewCard: { width: '100%', maxWidth: 380, padding: 20, borderRadius: 22, backgroundColor: colors.white },
  previewHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  previewCloseBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  previewCloseText: { fontSize: 15, fontWeight: '700', color: '#475569' },
  previewImage: { width: '100%', height: 340, borderRadius: 12, backgroundColor: colors.field },
  modalTitle: { fontSize: 19, fontWeight: '700', color: colors.ink },
  modalBody: { marginTop: 10, fontSize: 15, lineHeight: 22, color: colors.ink3 },
});
