import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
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
import { Checkbox, ErrorText, Input, PrimaryButton, Screen } from '@/components/ui';
import { colors, shadows, sizes } from '@/constants/theme';
import { ApiError, request } from '@/lib/api';
import { fetchDiagnosis, runDiagnosis } from '@/features/insurance/api';
import { Chip, InsHeader, InsTabs, insStyles } from '@/features/insurance/components';
import {
  CONSENT_LABEL,
  CONSENT_TEXT,
  PRODUCT_NOTICE,
  TM_TEXT,
  formatDate,
  formatWonText,
  insColors,
  tagStyle,
} from '@/features/insurance/constants';
import type { Diagnosis, DiagnosisState, RecommendedProduct } from '@/features/insurance/types';

// 보험 통합 탭 (Figma 14 AI 보장 진단 + Figma 15 맞춤 상품 비교)
const MAX_DISCOUNT = 0.1;

export default function InsuranceScreen() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const [activeTab, setActiveTab] = useState<'diagnosis' | 'products'>(tab === 'products' ? 'products' : 'diagnosis');

  const [state, setState] = useState<DiagnosisState | null>(null);
  const [points, setPoints] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [running, setRunning] = useState(false);
  const [consent, setConsent] = useState(false);
  const [premiumText, setPremiumText] = useState('');

  // 맞춤 상품 비교 모달 상태
  const [selected, setSelected] = useState<RecommendedProduct | null>(null);
  const [tmOpen, setTmOpen] = useState(false);

  useEffect(() => {
    if (tab === 'products') setActiveTab('products');
    else if (tab === 'diagnosis') setActiveTab('diagnosis');
  }, [tab]);

  const load = useCallback(async () => {
    setError('');
    try {
      const [res, me] = await Promise.all([fetchDiagnosis(), request<PublicUser>('/api/users/me', { auth: true })]);
      setState(res);
      setPoints(me.points ?? 0);
    } catch {
      setError('보험 진단 정보를 불러오지 못했습니다.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const run = async () => {
    if (running) return;
    setRunning(true);
    setError('');
    try {
      const override = premiumText ? Number(premiumText.replace(/\D/g, '')) : undefined;
      const d = await runDiagnosis({ consent: true, current_premium_override: override });
      setState((prev) => (prev ? { ...prev, diagnosis: d } : prev));
      setPremiumText('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '진단하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setRunning(false);
    }
  };

  const d = state?.diagnosis ?? null;
  const products = d?.products ?? (state ? [] : null);

  return (
    <Screen background={colors.canvas}>
      <InsHeader
        title={activeTab === 'diagnosis' ? 'AI 보장 진단' : '맞춤 상품 비교'}
        sub={
          activeTab === 'diagnosis'
            ? '복약 이력과 건강검진 데이터로 진단해요'
            : '부족한 보장을 채우는 맞춤 플랜'
        }
        points={points}
      />
      <InsTabs active={activeTab} onChange={setActiveTab} />

      {activeTab === 'diagnosis' ? (
        <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
          {error ? <ErrorText>{error}</ErrorText> : null}
          {!state && !error ? <ActivityIndicator color={colors.teal} style={{ marginTop: 32 }} /> : null}

          {running ? (
            <View style={s.running}>
              <ActivityIndicator color={colors.teal} size="large" />
              <Text style={s.runningText}>AI가 보장 내역을 분석하고 있습니다...</Text>
            </View>
          ) : null}

          {/* Case A: 보험 0건 */}
          {state && !running && !d && state.insurance_count === 0 ? (
            <View style={s.empty}>
              <Text style={s.emptyIcon}>🛡️</Text>
              <Text style={s.emptyText}>
                아직 등록된 보험이 없어요. 가입하신 보험을 등록하면 AI가 과다·중복 보장과 부족한 특약을 분석해 드려요!
              </Text>
              <PrimaryButton
                label="내 보험 등록하고 진단받기"
                onPress={() => router.push('/insurance-my-edit')}
                style={{ alignSelf: 'stretch', marginTop: 20 }}
              />
              <Pressable
                onPress={() => router.push('/insurance-checkup')}
                accessibilityRole="button"
                style={insStyles.link}
              >
                <Text style={insStyles.linkText}>건강검진 결과도 함께 등록하면 더 정확한 맞춤 진단이 가능해요 ›</Text>
              </Pressable>
            </View>
          ) : null}

          {/* Case B: 보험은 있고 진단은 없음 */}
          {state && !running && !d && state.insurance_count > 0 ? (
            <>
              <View style={s.navy}>
                <Text style={s.navyMeta}>
                  보유 보험 {state.insurance_count}건 (월 {formatWonText(state.current_premium)})
                </Text>
                <Text style={s.navyTitle}>
                  등록된 보험과 건강 데이터를 바탕으로 AI 보장 분석을 시작할 준비가 되었어요.
                </Text>
              </View>
              <View style={s.consentBox}>
                <Checkbox checked={consent} onChange={setConsent} label={CONSENT_LABEL} labelColor={colors.ink} />
                <Text style={s.consentText}>{CONSENT_TEXT}</Text>
              </View>
              <ErrorText>{error}</ErrorText>
              <PrimaryButton label="AI 보장 진단 시작하기" onPress={run} disabled={!consent} style={{ marginTop: 12 }} />
              <DataLinks hasCheckup={state.has_checkup} />
            </>
          ) : null}

          {/* 진단 결과 */}
          {d && !running ? (
            <Report
              d={d}
              premiumText={premiumText}
              setPremiumText={setPremiumText}
              onRerun={run}
              hasCheckup={!!state?.has_checkup}
              onOpenProducts={() => setActiveTab('products')}
            />
          ) : null}
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
          <Pressable onPress={() => setTmOpen(true)} accessibilityRole="button" style={s.tm}>
            <Text style={s.tmTitle}>✓ 전화 영업 원천 차단 · 100% 비대면 안심 비교</Text>
            <Text style={s.tmSub}>가격을 조회해도 보험사나 설계사에게 연락처가 절대 넘어가지 않아요.</Text>
          </Pressable>

          {error ? <Text style={s.error}>⚠ {error}</Text> : null}
          {!products && !error ? <ActivityIndicator color={colors.teal} style={{ marginTop: 32 }} /> : null}

          {products && products.length === 0 ? (
            <View style={s.emptyProducts}>
              <Text style={s.emptyProductsText}>
                AI 보장 진단을 먼저 받으면 부족한 보장에 맞는 상품을 추천해 드려요.
              </Text>
              <PrimaryButton
                label="AI 보장 진단 받으러 가기"
                onPress={() => setActiveTab('diagnosis')}
                style={{ marginTop: 16 }}
              />
            </View>
          ) : null}

          {products?.map((p) => (
            <ProductCard key={p.product_id} p={p} onPress={() => setSelected(p)} />
          ))}

          {products && products.length > 0 ? <Text style={s.notice}>{PRODUCT_NOTICE}</Text> : null}
        </ScrollView>
      )}

      <DetailSheet product={selected} onClose={() => setSelected(null)} />

      <Modal visible={tmOpen} transparent animationType="fade" onRequestClose={() => setTmOpen(false)}>
        <Pressable style={s.center} onPress={() => setTmOpen(false)}>
          <View style={s.dialog}>
            <Text style={s.dialogTitle}>🔒 전화영업(TM) 100% 차단 안심 설계</Text>
            <Text style={s.dialogText}>{TM_TEXT}</Text>
            <PrimaryButton label="확인" onPress={() => setTmOpen(false)} style={{ marginTop: 16 }} />
          </View>
        </Pressable>
      </Modal>
    </Screen>
  );
}

function Report({
  d,
  premiumText,
  setPremiumText,
  onRerun,
  hasCheckup,
  onOpenProducts,
}: {
  d: Diagnosis;
  premiumText: string;
  setPremiumText: (v: string) => void;
  onRerun: () => void;
  hasCheckup: boolean;
  onOpenProducts: () => void;
}) {
  const cta = d.primary_gap_keyword
    ? `부족한 '${d.primary_gap_keyword}' 채우는 맞춤 상품 비교하기 >`
    : d.over_coverage_items.length > 0
      ? '보험료 절감 맞춤 상품 추천받기 >'
      : '내 조건에 맞는 추천 상품 보기 >';

  return (
    <>
      <Text style={s.date}>{formatDate(d.diagnosed_at)} 기준 분석</Text>

      <View style={s.navy}>
        <View style={s.navyTop}>
          <View style={s.navyChip}>
            <Text style={s.navyChipText}>건강검진 · 복약이력 연동 분석</Text>
          </View>
          <Text style={s.navyMeta}>
            보유 보험 {d.insurance_count ?? '-'}건 (월 {formatWonText(d.current_premium)})
          </Text>
        </View>
        {d.summary ? <Text style={s.navyTitle}>{d.summary}</Text> : null}
        <Text style={s.navySaving}>
          {d.saving_amount > 0 ? `매월 ${formatWonText(d.saving_amount)} 절감 가능해요` : '지금 보험료는 적정 수준이에요'}
        </Text>
        {d.analysis_basis ? <Text style={s.navyBasis}>근거: {d.analysis_basis}</Text> : null}
      </View>

      <Text style={[insStyles.sectionTitle, { marginTop: 24, marginBottom: 12 }]}>항목별 과잉 · 부족 진단 내역</Text>

      {d.over_coverage_items.map((it, i) => (
        <View key={`o${i}`} style={[insStyles.card, s.item]}>
          <View style={s.itemHead}>
            <Chip label="과잉 · 중복" bg={insColors.overBg} fg={insColors.overFg} />
            <Text style={s.itemTitle}>{it.title}</Text>
          </View>
          <Text style={s.itemDesc}>{it.description}</Text>
        </View>
      ))}
      {d.coverage_gap_items.map((it, i) => (
        <View key={`g${i}`} style={[insStyles.card, s.item, s.gapCard]}>
          <View style={s.itemHead}>
            <Chip label="보장 공백" bg={insColors.gapBg} fg={insColors.gapFg} />
            <Text style={s.itemTitle}>{it.title}</Text>
          </View>
          <Text style={[s.itemDesc, s.gapDesc]}>{it.description}</Text>
        </View>
      ))}
      {d.adequate_coverage_items.map((it, i) => (
        <View key={`a${i}`} style={[insStyles.card, s.item]}>
          <View style={s.itemHead}>
            <Chip label="적정 유지" bg={insColors.okBg} fg={insColors.okFg} />
            <Text style={s.itemTitle}>{it.title}</Text>
          </View>
          <Text style={s.itemDesc}>{it.description}</Text>
        </View>
      ))}

      <PrimaryButton label={cta} onPress={onOpenProducts} style={{ marginTop: 12 }} />

      <View style={s.rerun}>
        <Text style={s.rerunLabel}>월 보험료를 바꿔서 진단해 보기 (선택)</Text>
        <View>
          <Input
            value={premiumText ? Number(premiumText).toLocaleString('ko-KR') : ''}
            onChangeText={(t) => setPremiumText(t.replace(/\D/g, '').slice(0, 8))}
            placeholder={d.current_premium.toLocaleString('ko-KR')}
            keyboardType="number-pad"
            style={{ paddingRight: 48 }}
            accessibilityLabel="시뮬레이션 월 보험료"
          />
          <Text style={s.unit}>원</Text>
        </View>
        <Pressable onPress={onRerun} accessibilityRole="button" style={s.rerunBtn}>
          <Text style={s.rerunText}>다시 진단하기</Text>
        </Pressable>
        <Text style={s.small}>{CONSENT_TEXT}</Text>
      </View>

      <DataLinks hasCheckup={hasCheckup} />
    </>
  );
}

function DataLinks({ hasCheckup }: { hasCheckup: boolean }) {
  return (
    <View style={s.links}>
      <Pressable onPress={() => router.push('/insurance-my')} accessibilityRole="button" style={s.linkBtn}>
        <Text style={s.linkBtnText}>내 보험 관리</Text>
      </Pressable>
      <Pressable onPress={() => router.push('/insurance-checkup')} accessibilityRole="button" style={s.linkBtn}>
        <Text style={s.linkBtnText}>{hasCheckup ? '건강검진 수정' : '건강검진 등록'}</Text>
      </Pressable>
    </View>
  );
}

function ProductCard({ p, onPress }: { p: RecommendedProduct; onPress: () => void }) {
  const tag = tagStyle(p.tag_type);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${p.insurer_name} ${p.product_name} 자세히 보기`}
      style={({ pressed }) => [s.card, p.is_top && s.cardTop, pressed && { opacity: 0.9 }]}
    >
      <View style={s.cardHead}>
        <View style={s.chips}>
          {p.is_top ? <Chip label="BEST 추천" bg={colors.teal} fg={colors.white} /> : null}
          {p.curation_tag ? <Chip label={`진단 연계: ${p.curation_tag}`} bg={tag.bg} fg={tag.fg} /> : null}
        </View>
        <Text style={s.insurer}>{p.insurer_name}</Text>
      </View>
      <Text style={s.name}>{p.product_name}</Text>
      {p.summary ? <Text style={s.summary}>{p.summary}</Text> : null}
      <View style={s.divider} />
      {p.coverages.length > 0 ? <Text style={s.cov}>{p.coverages.map((c) => `#${c}`).join('  ')}</Text> : null}
      <View style={s.cardBottom}>
        <Text style={[s.discount, !p.is_discount_eligible && { color: colors.muted }]} numberOfLines={2}>
          {p.is_discount_eligible
            ? `할인 특약 적용 가능 (최대 10% 절감)${p.discount_reason ? ` · ${p.discount_reason}` : ''}`
            : '조건 충족 시 최대 10% 할인'}
        </Text>
        <Text style={s.price}>월 {formatWonText(p.base_monthly_premium)}</Text>
      </View>
    </Pressable>
  );
}

function DetailSheet({ product: p, onClose }: { product: RecommendedProduct | null; onClose: () => void }) {
  if (!p) return null;
  const tag = tagStyle(p.tag_type);
  const discounted = Math.round((p.base_monthly_premium * (1 - MAX_DISCOUNT)) / 100) * 100;

  const openOfficial = () => {
    if (!p.external_url) return;
    if (Platform.OS === 'web') {
      globalThis.open?.(p.external_url, '_blank', 'noopener,noreferrer');
    } else {
      void Linking.openURL(p.external_url);
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={s.sheet}>
          <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
            <Text style={s.insurer}>{p.insurer_name}</Text>
            <Text style={[s.name, { marginTop: 4 }]}>{p.product_name}</Text>
            {p.curation_tag ? (
              <View style={{ marginTop: 10 }}>
                <Chip label={`진단 연계: ${p.curation_tag}`} bg={tag.bg} fg={tag.fg} />
              </View>
            ) : null}
            <Text style={s.sheetPrice}>월 {formatWonText(p.base_monthly_premium)}</Text>
            {p.is_discount_eligible ? (
              <Text style={s.sheetDiscounted}>
                할인 적용 시 약 월 {formatWonText(discounted)} (최대 10% 할인 기준)
              </Text>
            ) : null}

            {p.ai_reason ? (
              <>
                <Text style={s.sheetSection}>AI 맞춤 추천 근거</Text>
                <Text style={s.sheetText}>{p.ai_reason}</Text>
              </>
            ) : null}

            <Text style={s.sheetSection}>핵심 보장 내역</Text>
            {p.coverages.map((c) => (
              <Text key={c} style={s.sheetText}>
                · {c}
              </Text>
            ))}

            {p.discount_benefits.length > 0 ? (
              <>
                <Text style={s.sheetSection}>할인 특약</Text>
                {p.discount_benefits.map((b) => (
                  <Text key={b} style={s.sheetText}>
                    {p.is_discount_eligible ? '✓ ' : '· '}
                    {b}
                  </Text>
                ))}
                {p.is_discount_eligible && p.discount_reason ? (
                  <Text style={[s.sheetText, { color: colors.tealDark, fontWeight: '700' }]}>
                    {p.discount_reason} → 건강관리 우대 할인 적용 가능
                  </Text>
                ) : null}
              </>
            ) : null}

            <View style={s.safe}>
              <Text style={s.safeText}>
                🔒 전화영업(TM) 차단 안심 이동 — 고객님의 연락처나 개인정보는 보험사에 절대 전달되지 않습니다
              </Text>
            </View>

            <PrimaryButton
              label="공식 다이렉트에서 보험료 직접 확인하기"
              onPress={openOfficial}
              disabled={!p.external_url}
              style={{ marginTop: 12 }}
            />
            {!p.external_url ? <Text style={s.noUrl}>이 보험사의 공식 페이지 주소는 확인 중이에요.</Text> : null}
            <Pressable onPress={onClose} accessibilityRole="button" style={s.close}>
              <Text style={s.closeText}>닫기</Text>
            </Pressable>
            <Text style={s.notice}>{PRODUCT_NOTICE}</Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  body: { paddingHorizontal: sizes.gutter, paddingTop: 6, paddingBottom: 36 },
  running: { alignItems: 'center', paddingVertical: 60, gap: 16 },
  runningText: { fontSize: 15, fontWeight: '600', color: colors.ink3 },
  empty: {
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 20,
    borderRadius: 22,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    ...shadows.card,
  },
  emptyIcon: { fontSize: 44 },
  emptyText: { marginTop: 14, fontSize: 15, lineHeight: 23, fontWeight: '600', color: colors.ink3, textAlign: 'center' },
  date: { marginBottom: 8, fontSize: 12, fontWeight: '600', color: colors.muted, textAlign: 'right' },
  navy: { padding: 22, borderRadius: 22, backgroundColor: colors.navy, ...shadows.cardMd },
  navyTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  navyChip: { paddingHorizontal: 11, paddingVertical: 5, borderRadius: 12, backgroundColor: '#1E293B', borderWidth: 1, borderColor: '#334155' },
  navyChipText: { fontSize: 12, fontWeight: '700', color: '#5EEAD4' },
  navyMeta: { fontSize: 13, fontWeight: '600', color: '#94A3B8', fontVariant: ['tabular-nums'] },
  navyTitle: { marginTop: 14, fontSize: 17, fontWeight: '700', color: colors.white, lineHeight: 24, letterSpacing: -0.2 },
  navySaving: { marginTop: 6, fontSize: 24, fontWeight: '800', color: insColors.mintText, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  navyBasis: { marginTop: 10, fontSize: 12, color: '#94A3B8', lineHeight: 18 },
  consentBox: {
    marginTop: 16,
    padding: 16,
    borderRadius: 18,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    ...shadows.card,
  },
  consentText: { marginTop: 6, fontSize: 13, lineHeight: 19, color: colors.muted },
  item: { marginBottom: 12 },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  itemTitle: { flex: 1, fontSize: 16, fontWeight: '800', color: colors.ink, letterSpacing: -0.2 },
  itemDesc: { marginTop: 8, fontSize: 14, lineHeight: 20, color: colors.ink4 },
  gapCard: { borderWidth: 1.5, borderColor: insColors.gapLine, backgroundColor: insColors.gapCard },
  gapDesc: { color: insColors.gapFg, fontWeight: '700' },
  rerun: {
    marginTop: 22,
    padding: 18,
    borderRadius: 20,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    gap: 10,
    ...shadows.card,
  },
  rerunLabel: { fontSize: 14, fontWeight: '800', color: colors.ink2 },
  unit: { position: 'absolute', right: 16, top: 15, fontSize: 16, fontWeight: '700', color: colors.ink3 },
  rerunBtn: {
    minHeight: sizes.touch,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.teal,
    backgroundColor: colors.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rerunText: { fontSize: 15, fontWeight: '800', color: colors.tealDark },
  small: { fontSize: 12, lineHeight: 17, color: colors.muted },
  links: { flexDirection: 'row', gap: 10, marginTop: 18 },
  linkBtn: {
    flex: 1,
    minHeight: sizes.touch,
    borderRadius: 14,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.pill,
  },
  linkBtnText: { fontSize: 14, fontWeight: '800', color: colors.ink3 },
  // Products styles
  tm: {
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.tealBorder,
    backgroundColor: colors.tealSoft,
  },
  tmTitle: { fontSize: 15, fontWeight: '800', color: colors.tealDark },
  tmSub: { marginTop: 4, fontSize: 13, color: colors.ink4, lineHeight: 18 },
  error: { marginTop: 16, fontSize: 15, color: colors.error },
  emptyProducts: {
    marginTop: 16,
    padding: 24,
    borderRadius: 20,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    alignItems: 'stretch',
    ...shadows.card,
  },
  emptyProductsText: { fontSize: 15, lineHeight: 22, color: colors.ink3, textAlign: 'center' },
  card: {
    marginTop: 12,
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    backgroundColor: colors.white,
    ...shadows.card,
  },
  cardTop: { borderWidth: 1.5, borderColor: colors.teal, backgroundColor: colors.white, ...shadows.cardMd },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  chips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  insurer: { fontSize: 13, fontWeight: '700', color: colors.muted },
  name: { marginTop: 10, fontSize: 18, fontWeight: '800', color: colors.ink, letterSpacing: -0.3 },
  summary: { marginTop: 4, fontSize: 13, lineHeight: 19, color: colors.ink4 },
  divider: { height: 1, backgroundColor: colors.lineSoft, marginVertical: 12 },
  cov: { fontSize: 13, fontWeight: '600', color: colors.ink3 },
  cardBottom: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8, marginTop: 10 },
  discount: { flex: 1, fontSize: 13, fontWeight: '700', color: colors.tealDark },
  price: { fontSize: 19, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  notice: { marginTop: 16, fontSize: 12, lineHeight: 17, color: colors.muted, textAlign: 'center' },
  center: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: { width: '100%', maxWidth: 360, padding: 20, borderRadius: 20, backgroundColor: colors.white },
  dialogTitle: { fontSize: 17, fontWeight: '700', color: colors.ink },
  dialogText: { marginTop: 10, fontSize: 15, lineHeight: 22, color: colors.ink3 },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: sizes.frameWidth,
    maxHeight: '90%',
    paddingHorizontal: sizes.gutter,
    paddingTop: 22,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: colors.white,
  },
  sheetPrice: { marginTop: 14, fontSize: 24, fontWeight: '800', color: colors.ink },
  sheetDiscounted: { marginTop: 4, fontSize: 15, fontWeight: '700', color: colors.tealDark },
  sheetSection: { marginTop: 20, marginBottom: 6, fontSize: 16, fontWeight: '700', color: colors.ink },
  sheetText: { fontSize: 15, lineHeight: 22, color: colors.ink3 },
  safe: { marginTop: 20, padding: 14, borderRadius: 12, backgroundColor: '#eef8f6' },
  safeText: { fontSize: 14, lineHeight: 20, color: colors.tealDark },
  noUrl: { marginTop: 6, fontSize: 13, color: colors.muted, textAlign: 'center' },
  close: { marginTop: 8, minHeight: sizes.touch, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 16, fontWeight: '700', color: colors.ink4 },
});
