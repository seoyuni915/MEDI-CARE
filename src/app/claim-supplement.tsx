import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { BackHeader, ErrorText, PrimaryButton, Screen } from '@/components/ui';
import { colors, sizes } from '@/constants/theme';
import { ApiError } from '@/lib/api';
import { addSupplementDocuments, fetchClaim } from '@/features/claim/api';
import { PrivacyNote } from '@/features/claim/components';
import { DOC_TYPE_LABEL, claimColors, formatWon } from '@/features/claim/constants';
import DocumentCapture from '@/features/claim/DocumentCapture';
import type { AttachedDoc, Claim, DocType } from '@/features/claim/types';

// 보완 서류 등록 — C-02-2, C-02-5
const SUPPLEMENT_TYPES: DocType[] = ['DETAIL', 'PRESCRIPTION', 'RECEIPT'];

export default function ClaimSupplement() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const claimId = Number(id);
  const [claim, setClaim] = useState<Claim | null>(null);
  const [docs, setDocs] = useState<AttachedDoc[]>([]);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [doneOpen, setDoneOpen] = useState(false);

  useEffect(() => {
    fetchClaim(claimId)
      .then(setClaim)
      .catch(() => setError('청구 정보를 불러오지 못했습니다.'));
  }, [claimId]);

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/claim', params: { tab: 'history' } });
  };

  const submit = async () => {
    if (docs.length === 0 || saving) return;
    setSaving(true);
    setError('');
    try {
      await addSupplementDocuments(
        claimId,
        docs.map(({ type, url }) => ({ type, url })),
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
      <BackHeader title="서류 보완 등록" sub="요청받은 서류를 촬영하거나 앨범에서 골라 주세요" onBack={leave} />
      <ScrollView contentContainerStyle={s.body}>
        {!claim && !error ? <ActivityIndicator color={colors.teal} style={{ marginTop: 32 }} /> : null}

        {claim ? (
          <View style={s.card}>
            <Text style={s.facility}>{claim.facility_name}</Text>
            <Text style={s.amount}>{formatWon(claim.claim_amount)}</Text>
            {claim.supplement_reason ? <Text style={s.reason}>사유: {claim.supplement_reason}</Text> : null}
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
            <Image source={{ uri: d.preview }} style={s.thumb} />
            <Text style={s.docLabel}>{DOC_TYPE_LABEL[d.type]}</Text>
            <Pressable
              onPress={() => setDocs((list) => list.filter((_, j) => j !== i))}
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
          label="보완 서류 제출하기"
          onPress={submit}
          disabled={docs.length === 0 || claim?.claim_status !== 'SUP'}
          loading={saving}
          style={{ marginTop: 16 }}
        />
      </ScrollView>

      <DocumentCapture
        visible={captureOpen}
        types={SUPPLEMENT_TYPES}
        onClose={() => setCaptureOpen(false)}
        onAdded={({ doc }) => setDocs((list) => [...list, doc])}
      />

      <Modal visible={doneOpen} transparent animationType="fade" onRequestClose={() => setDoneOpen(false)}>
        <View style={s.backdrop}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>보완 서류가 제출되었습니다</Text>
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
  thumb: { width: 56, height: 56, borderRadius: 8, backgroundColor: colors.field },
  docLabel: { flex: 1, fontSize: 16, fontWeight: '600', color: colors.ink2 },
  remove: { minHeight: 44, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontSize: 15, fontWeight: '700', color: colors.error },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalCard: { width: '100%', maxWidth: 360, padding: 22, borderRadius: 22, backgroundColor: colors.white },
  modalTitle: { fontSize: 19, fontWeight: '700', color: colors.ink },
  modalBody: { marginTop: 10, fontSize: 15, lineHeight: 22, color: colors.ink3 },
});
