import { useCallback, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { BackHeader, PrimaryButton, Screen } from '@/components/ui';
import { colors, sizes } from '@/constants/theme';
import { ApiError } from '@/lib/api';
import { deleteInsurance, fetchInsurances } from '@/features/insurance/api';
import { Chip } from '@/features/insurance/components';
import { formatWonText } from '@/features/insurance/constants';
import type { InsuranceList } from '@/features/insurance/types';

// 내 보험 관리 — 목록, 유지 중 합계, 수정·삭제
export default function MyInsurances() {
  const [data, setData] = useState<InsuranceList | null>(null);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await fetchInsurances());
    } catch {
      setError('내 보험을 불러오지 못했습니다.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/insurance');
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await deleteInsurance(deleteTarget.id);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setDeleteTarget(null);
      setError(err instanceof ApiError ? err.message : '삭제하지 못했어요.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Screen>
      <BackHeader title="내 보험 관리" sub="가입한 보험을 등록하면 AI가 보장을 분석해요" onBack={leave} />
      <ScrollView contentContainerStyle={s.body}>
        {error ? <Text style={s.error}>⚠ {error}</Text> : null}
        {!data && !error ? <ActivityIndicator color={colors.teal} style={{ marginTop: 32 }} /> : null}

        {data ? (
          <>
            <View style={s.total}>
              <Text style={s.totalLabel}>유지 중인 보험 {data.active_count}건</Text>
              <Text style={s.totalAmount}>월 {formatWonText(data.current_premium)}</Text>
            </View>

            {data.items.length === 0 ? <Text style={s.empty}>아직 등록된 보험이 없어요.</Text> : null}

            {data.items.map((it) => (
              <View key={it.insurance_id} style={[s.card, !it.is_active && { opacity: 0.6 }]}>
                <View style={s.cardHead}>
                  <Text style={s.insurer}>{it.insurer_name}</Text>
                  <Chip
                    label={it.is_active ? '유지중' : '해지'}
                    bg={it.is_active ? '#e4f6f2' : '#eef1f5'}
                    fg={it.is_active ? colors.tealDark : colors.ink4}
                  />
                </View>
                <Text style={s.name}>{it.product_name}</Text>
                {it.coverages.length > 0 ? <Text style={s.cov}>{it.coverages.map((c) => `#${c}`).join('  ')}</Text> : null}
                <View style={s.cardBottom}>
                  <Text style={s.premium}>월 {formatWonText(it.monthly_premium)}</Text>
                  <View style={s.actions}>
                    <Pressable
                      onPress={() =>
                        router.push({ pathname: '/insurance-my-edit', params: { id: String(it.insurance_id) } })
                      }
                      accessibilityRole="button"
                      style={s.actionBtn}
                    >
                      <Text style={s.actionText}>수정</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setDeleteTarget({ id: it.insurance_id, name: it.product_name })}
                      accessibilityRole="button"
                      style={s.actionBtn}
                    >
                      <Text style={[s.actionText, { color: colors.error }]}>삭제</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            ))}
          </>
        ) : null}

        <PrimaryButton
          label="+ 내 보험 추가하기"
          onPress={() => router.push('/insurance-my-edit')}
          style={{ marginTop: 16 }}
        />
        <Text style={s.hint}>보험을 추가·수정했다면 AI 보장 진단 화면에서 "다시 진단하기"를 눌러 주세요.</Text>
      </ScrollView>

      {/* 인앱 삭제 확인 모달 */}
      <Modal
        visible={!!deleteTarget}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      >
        <View style={s.backdrop}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>보험을 삭제할까요?</Text>
            <Text style={s.modalBody}>
              {deleteTarget?.name}을(를) 목록에서 지웁니다. 삭제 후에는 복구할 수 없어요.
            </Text>
            <View style={s.modalActions}>
              <Pressable
                onPress={() => setDeleteTarget(null)}
                disabled={deleting}
                accessibilityRole="button"
                style={s.modalCancel}
              >
                <Text style={s.modalCancelText}>취소</Text>
              </Pressable>
              <Pressable
                onPress={confirmDelete}
                disabled={deleting}
                accessibilityRole="button"
                style={s.modalDanger}
              >
                <Text style={s.modalDangerText}>{deleting ? '삭제 중...' : '삭제'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const s = StyleSheet.create({
  body: { paddingHorizontal: sizes.gutter, paddingTop: 12, paddingBottom: 40 },
  error: { fontSize: 16, color: colors.error, marginBottom: 10 },
  total: { padding: 20, borderRadius: 20, backgroundColor: '#eaf6f3' },
  totalLabel: { fontSize: 15, fontWeight: '600', color: colors.ink4 },
  totalAmount: { marginTop: 6, fontSize: 26, fontWeight: '800', color: colors.ink },
  empty: { marginTop: 20, fontSize: 16, color: colors.ink4, textAlign: 'center' },
  card: {
    marginTop: 14,
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#edf2f7',
    backgroundColor: colors.field,
  },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  insurer: { fontSize: 14, fontWeight: '700', color: colors.ink4 },
  name: { marginTop: 6, fontSize: 18, fontWeight: '700', color: colors.ink },
  cov: { marginTop: 8, fontSize: 14, color: colors.ink3 },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  premium: { fontSize: 18, fontWeight: '800', color: colors.ink },
  actions: { flexDirection: 'row', gap: 4 },
  actionBtn: { minHeight: 44, minWidth: 52, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontSize: 15, fontWeight: '700', color: colors.ink3 },
  hint: { marginTop: 12, fontSize: 13, lineHeight: 19, color: colors.muted, textAlign: 'center' },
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
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 20 },
  modalCancel: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.field,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: { fontSize: 16, fontWeight: '700', color: colors.ink3 },
  modalDanger: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: colors.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalDangerText: { fontSize: 16, fontWeight: '700', color: colors.white },
});
