import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import type { RewardCoupon, RewardLog } from '../../types/database';
import { BackHeader, Screen } from '@/components/ui';
import { colors, sizes } from '@/constants/theme';
import { ApiError, NetworkError } from '@/lib/api';
import {
  fetchRewardSummary,
  markCouponUsed,
  redeemRewardItem,
} from '@/features/rewards/api';
import {
  buildBarcodeBars,
  CATEGORY_EMOJI,
  FALLBACK_REWARD_CATALOG,
  formatRewardDateTime,
  REWARD_CATEGORIES,
} from '@/features/rewards/constants';
import type {
  RewardCatalogItem,
  RewardCategory,
  RewardSummaryResponse,
} from '@/features/rewards/types';

type WalletTab = 'store' | 'coupons' | 'history';
type HistoryFilter = 'all' | 'earn' | 'spend';

export default function RewardsScreen() {
  const params = useLocalSearchParams<{ tab?: string }>();

  const [activeTab, setActiveTab] = useState<WalletTab>(() => {
    if (params.tab === 'coupons' || params.tab === 'history') return params.tab;
    return 'store';
  });
  const [selectedCategory, setSelectedCategory] =
    useState<RewardCategory>('전체');
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');

  const [summary, setSummary] = useState<RewardSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const hasLoadedRef = useRef(false);

  // 상품 교환 모달 상태
  const [confirmItem, setConfirmItem] = useState<RewardCatalogItem | null>(
    null,
  );
  const [redeeming, setRedeeming] = useState(false);
  const [redeemError, setRedeemError] = useState('');
  const [redeemedCoupon, setRedeemedCoupon] = useState<RewardCoupon | null>(
    null,
  );

  // 쿠폰 상세/사용 모달 상태
  const [selectedCoupon, setSelectedCoupon] = useState<RewardCoupon | null>(
    null,
  );
  const [usingCoupon, setUsingCoupon] = useState(false);
  const [couponError, setCouponError] = useState('');

  useEffect(() => {
    if (params.tab === 'store' || params.tab === 'coupons' || params.tab === 'history') {
      setActiveTab(params.tab);
    }
  }, [params.tab]);

  const loadSummary = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else if (!hasLoadedRef.current) setLoading(true);
    setError('');
    try {
      const res = await fetchRewardSummary();
      setSummary(res);
      hasLoadedRef.current = true;
    } catch (err) {
      setError(
        err instanceof NetworkError
          ? '네트워크에 연결할 수 없습니다.'
          : err instanceof ApiError
            ? err.message
            : '리워드 정보를 불러오지 못했습니다.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadSummary(false);
    }, [loadSummary]),
  );

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/home');
  };

  const points = summary?.points ?? 0;
  const totalEarned = summary?.total_earned ?? 0;
  const totalSpent = summary?.total_spent ?? 0;
  const catalog =
    summary?.catalog && summary.catalog.length > 0
      ? summary.catalog
      : FALLBACK_REWARD_CATALOG;
  const coupons = useMemo(() => summary?.coupons ?? [], [summary]);
  const logs = useMemo(() => summary?.logs ?? [], [summary]);

  const activeCouponCount = useMemo(
    () => coupons.filter((c) => c.status === 'ACTIVE').length,
    [coupons],
  );

  const filteredCatalog = useMemo(() => {
    if (selectedCategory === '전체') return catalog;
    return catalog.filter((item) => item.category === selectedCategory);
  }, [catalog, selectedCategory]);

  const filteredLogs = useMemo(() => {
    if (historyFilter === 'earn') return logs.filter((l) => l.point_delta > 0);
    if (historyFilter === 'spend') return logs.filter((l) => l.point_delta < 0);
    return logs;
  }, [logs, historyFilter]);

  const handleOpenRedeem = (item: RewardCatalogItem) => {
    setRedeemError('');
    setRedeemedCoupon(null);
    setConfirmItem(item);
  };

  const handleConfirmRedeem = async () => {
    if (!confirmItem || redeeming) return;
    setRedeeming(true);
    setRedeemError('');
    try {
      const result = await redeemRewardItem(confirmItem.item_id);
      setSummary((prev) =>
        prev
          ? {
              ...prev,
              points: result.points,
              total_spent: prev.total_spent + confirmItem.points,
              coupons: [result.coupon, ...prev.coupons],
              logs: [result.log, ...prev.logs],
            }
          : prev,
      );
      setRedeemedCoupon(result.coupon);
    } catch (err) {
      setRedeemError(
        err instanceof ApiError
          ? err.message
          : '상품 교환에 실패했습니다. 잠시 후 다시 시도해 주세요.',
      );
    } finally {
      setRedeeming(false);
    }
  };

  const handleCloseRedeemModal = () => {
    if (redeeming) return;
    setConfirmItem(null);
    setRedeemedCoupon(null);
    setRedeemError('');
  };

  const handleUseCoupon = async () => {
    if (!selectedCoupon || usingCoupon || selectedCoupon.status === 'USED') {
      return;
    }
    setUsingCoupon(true);
    setCouponError('');
    try {
      const updated = await markCouponUsed(selectedCoupon.coupon_id);
      setSummary((prev) =>
        prev
          ? {
              ...prev,
              coupons: prev.coupons.map((c) =>
                c.coupon_id === updated.coupon_id ? updated : c,
              ),
            }
          : prev,
      );
      setSelectedCoupon(updated);
    } catch (err) {
      setCouponError(
        err instanceof ApiError
          ? err.message
          : '쿠폰 사용 처리에 실패했습니다.',
      );
    } finally {
      setUsingCoupon(false);
    }
  };

  const renderLogItem = (log: RewardLog) => {
    const isEarn = log.point_delta >= 0;
    const title = isEarn
      ? log.earn_detail || '건강 활동 포인트 적립'
      : log.usage_detail || '리워드 상품 교환';

    return (
      <View key={log.reward_id} style={styles.logCard}>
        <View style={styles.logLeft}>
          <View style={styles.logTopRow}>
            <View
              style={[
                styles.logCatPill,
                isEarn ? styles.logCatEarn : styles.logCatSpend,
              ]}
            >
              <Text
                style={[
                  styles.logCatText,
                  isEarn ? styles.logCatTextEarn : styles.logCatTextSpend,
                ]}
              >
                {log.category || (isEarn ? '적립' : '사용')}
              </Text>
            </View>
            <Text style={styles.logDate}>
              {formatRewardDateTime(log.processed_at)}
            </Text>
          </View>
          <Text style={styles.logTitle}>{title}</Text>
        </View>
        <Text
          style={[
            styles.logDelta,
            isEarn ? styles.logDeltaEarn : styles.logDeltaSpend,
          ]}
        >
          {isEarn ? `+${log.point_delta.toLocaleString()}P` : `${log.point_delta.toLocaleString()}P`}
        </Text>
      </View>
    );
  };

  return (
    <Screen background="#F8FAFC">
      <BackHeader
        title="리워드 스토어 · 포인트 지갑"
        sub="건강 관리로 모은 포인트로 선물을 교환하세요"
        onBack={handleBack}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadSummary(true)}
            tintColor={colors.teal}
          />
        }
      >
        {/* 포인트 지갑 요약 카드 */}
        <View style={styles.walletCard}>
          <View style={styles.walletHeaderRow}>
            <Text style={styles.walletLabel}>내 보유 포인트</Text>
            <View style={styles.walletCouponBadge}>
              <Text style={styles.walletCouponBadgeText}>
                사용 가능 쿠폰 {activeCouponCount}장
              </Text>
            </View>
          </View>

          <View style={styles.walletBalanceRow}>
            <Text style={styles.walletPoints}>{points.toLocaleString()}</Text>
            <Text style={styles.walletUnit}>P</Text>
          </View>
        </View>

        {error ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>⚠ {error}</Text>
            <Pressable
              onPress={() => void loadSummary(false)}
              style={styles.retryChip}
              accessibilityRole="button"
            >
              <Text style={styles.retryChipText}>다시 시도</Text>
            </Pressable>
          </View>
        ) : null}

        {/* 3단 세그먼트 탭 */}
        <View style={styles.segmentWrap}>
          {(
            [
              { key: 'store', label: '리워드 상점' },
              { key: 'coupons', label: `쿠폰함 (${activeCouponCount})` },
              { key: 'history', label: '포인트 내역' },
            ] as { key: WalletTab; label: string }[]
          ).map((tab) => {
            const active = activeTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setActiveTab(tab.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    active && styles.segmentTextActive,
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {loading && !summary ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={colors.teal} />
            <Text style={styles.loadingText}>포인트 지갑을 불러오는 중...</Text>
          </View>
        ) : null}

        {/* 탭 1: 리워드 상점 */}
        {(!loading || summary) && activeTab === 'store' ? (
          <View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categoryScroll}
            >
              {REWARD_CATEGORIES.map((cat) => {
                const selected = selectedCategory === cat;
                return (
                  <Pressable
                    key={cat}
                    onPress={() => setSelectedCategory(cat)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={[
                      styles.categoryChip,
                      selected && styles.categoryChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.categoryChipText,
                        selected && styles.categoryChipTextActive,
                      ]}
                    >
                      {CATEGORY_EMOJI[cat] ?? ''} {cat}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.storeHintBox}>
              <Text style={styles.storeHintText}>
                💡 복약 인증(+20P), 식단·건강 기록(+10~20P)으로 매일 포인트를 모아
                원하는 건강 상품으로 교환할 수 있어요.
              </Text>
            </View>

            <View style={styles.itemList}>
              {filteredCatalog.map((item) => {
                const canAfford = points >= item.points;
                const deficit = item.points - points;

                return (
                  <View key={item.item_id} style={styles.itemCard}>
                    <View style={styles.itemTopRow}>
                      <View style={styles.itemEmojiBox}>
                        <Text style={styles.itemEmoji}>{item.emoji}</Text>
                      </View>
                      <View style={styles.itemInfo}>
                        <View style={styles.itemTagRow}>
                          <Text style={styles.itemCategoryTag}>
                            {item.category}
                          </Text>
                          {item.badge ? (
                            <View style={styles.itemBadge}>
                              <Text style={styles.itemBadgeText}>
                                {item.badge}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.itemBrand}>{item.brand}</Text>
                        <Text style={styles.itemName}>{item.name}</Text>
                      </View>
                    </View>

                    <Text style={styles.itemDesc}>{item.description}</Text>

                    <View style={styles.itemBottomRow}>
                      <View style={styles.priceWrap}>
                        <Text style={styles.priceValue}>
                          {item.points.toLocaleString()} P
                        </Text>
                        {!canAfford ? (
                          <Text style={styles.deficitText}>
                            {deficit.toLocaleString()}P 부족
                          </Text>
                        ) : null}
                      </View>

                      <Pressable
                        onPress={() => handleOpenRedeem(item)}
                        accessibilityRole="button"
                        style={({ pressed }) => [
                          styles.redeemBtn,
                          !canAfford && styles.redeemBtnDisabled,
                          pressed && { opacity: 0.85 },
                        ]}
                      >
                        <Text
                          style={[
                            styles.redeemBtnText,
                            !canAfford && styles.redeemBtnTextDisabled,
                          ]}
                        >
                          {canAfford ? '교환하기' : '포인트 부족'}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* 탭 2: 쿠폰 보관함 */}
        {(!loading || summary) && activeTab === 'coupons' ? (
          <View style={styles.sectionList}>
            {coupons.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyEmoji}>🎟️</Text>
                <Text style={styles.emptyTitle}>보관 중인 쿠폰이 없어요</Text>
                <Text style={styles.emptyDesc}>
                  리워드 상점에서 보유 포인트로{'\n'}건강식품이나 모바일 쿠폰을
                  교환해 보세요.
                </Text>
                <Pressable
                  onPress={() => setActiveTab('store')}
                  style={styles.emptyActionBtn}
                  accessibilityRole="button"
                >
                  <Text style={styles.emptyActionText}>
                    리워드 상점 둘러보기
                  </Text>
                </Pressable>
              </View>
            ) : (
              coupons.map((coupon) => {
                const isUsed = coupon.status === 'USED';
                return (
                  <Pressable
                    key={coupon.coupon_id}
                    onPress={() => {
                      setCouponError('');
                      setSelectedCoupon(coupon);
                    }}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.couponCard,
                      isUsed && styles.couponCardUsed,
                      pressed && { opacity: 0.88 },
                    ]}
                  >
                    <View style={styles.couponTopRow}>
                      <View
                        style={[
                          styles.couponStatusPill,
                          isUsed
                            ? styles.couponStatusUsed
                            : styles.couponStatusActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.couponStatusText,
                            isUsed
                              ? styles.couponStatusTextUsed
                              : styles.couponStatusTextActive,
                          ]}
                        >
                          {isUsed ? '사용 완료' : '사용 가능'}
                        </Text>
                      </View>
                      <Text style={styles.couponCategory}>{coupon.category}</Text>
                    </View>

                    <Text
                      style={[
                        styles.couponName,
                        isUsed && styles.couponNameUsed,
                      ]}
                    >
                      {coupon.item_name}
                    </Text>

                    <View style={styles.couponMetaRow}>
                      <Text style={styles.couponCode}>
                        교환번호 {coupon.barcode_code}
                      </Text>
                      <Text style={styles.couponExpiry}>
                        ~ {coupon.expires_at}
                      </Text>
                    </View>

                    <View style={styles.couponFooterRow}>
                      <Text style={styles.couponSpent}>
                        {coupon.points_spent.toLocaleString()}P 사용
                      </Text>
                      <Text style={styles.couponOpenLink}>
                        {isUsed ? '상세 보기 ›' : '바코드 열기 ›'}
                      </Text>
                    </View>
                  </Pressable>
                );
              })
            )}
          </View>
        ) : null}

        {/* 탭 3: 포인트 적립/사용 내역 */}
        {(!loading || summary) && activeTab === 'history' ? (
          <View>
            <View style={styles.historyStatCard}>
              <View style={styles.walletStatBox}>
                <Text style={styles.walletStatLabel}>누적 적립</Text>
                <Text style={styles.walletStatEarn}>
                  +{totalEarned.toLocaleString()}P
                </Text>
              </View>
              <View style={styles.walletStatDivider} />
              <View style={styles.walletStatBox}>
                <Text style={styles.walletStatLabel}>누적 사용</Text>
                <Text style={styles.walletStatSpend}>
                  -{totalSpent.toLocaleString()}P
                </Text>
              </View>
            </View>

            <View style={styles.filterRow}>
              {(
                [
                  { key: 'all', label: '전체' },
                  { key: 'earn', label: '적립 내역' },
                  { key: 'spend', label: '사용 내역' },
                ] as { key: HistoryFilter; label: string }[]
              ).map((f) => {
                const active = historyFilter === f.key;
                return (
                  <Pressable
                    key={f.key}
                    onPress={() => setHistoryFilter(f.key)}
                    style={[
                      styles.filterChip,
                      active && styles.filterChipActive,
                    ]}
                    accessibilityRole="button"
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        active && styles.filterChipTextActive,
                      ]}
                    >
                      {f.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {filteredLogs.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyEmoji}>🪙</Text>
                <Text style={styles.emptyTitle}>표시할 포인트 내역이 없어요</Text>
                <Text style={styles.emptyDesc}>
                  매일 약을 복용하거나 식단·건강 수치를 기록하면{'\n'}자동으로
                  포인트가 차곡차곡 쌓여요.
                </Text>
              </View>
            ) : (
              <View style={styles.sectionList}>
                {filteredLogs.map(renderLogItem)}
              </View>
            )}
          </View>
        ) : null}
      </ScrollView>

      {/* 상품 교환 확인 / 완료 모달 */}
      <Modal
        visible={!!confirmItem}
        transparent
        animationType="fade"
        onRequestClose={handleCloseRedeemModal}
        statusBarTranslucent
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={handleCloseRedeemModal}
          />
          {confirmItem ? (
            <View style={styles.modalCard}>
              {redeemedCoupon ? (
                <>
                  <View style={styles.modalSuccessCircle}>
                    <Text style={styles.modalBigEmoji}>🎉</Text>
                  </View>
                  <Text style={styles.modalTitle}>교환이 완료되었어요!</Text>
                  <Text style={styles.modalDesc}>
                    {redeemedCoupon.item_name}
                    {'\n'}교환번호가 쿠폰함에 안전하게 보관되었습니다.
                  </Text>

                  <View style={styles.modalSummaryBox}>
                    <View style={styles.modalSummaryRow}>
                      <Text style={styles.modalSummaryLabel}>교환번호</Text>
                      <Text style={styles.modalSummaryValue}>
                        {redeemedCoupon.barcode_code}
                      </Text>
                    </View>
                    <View style={styles.modalSummaryRow}>
                      <Text style={styles.modalSummaryLabel}>유효기간</Text>
                      <Text style={styles.modalSummaryValue}>
                        {redeemedCoupon.expires_at}까지
                      </Text>
                    </View>
                    <View style={styles.modalSummaryRow}>
                      <Text style={styles.modalSummaryLabel}>남은 포인트</Text>
                      <Text style={styles.modalSummaryAccent}>
                        {points.toLocaleString()}P
                      </Text>
                    </View>
                  </View>

                  <View style={styles.modalActions}>
                    <Pressable
                      onPress={handleCloseRedeemModal}
                      style={styles.modalCancelBtn}
                      accessibilityRole="button"
                    >
                      <Text style={styles.modalCancelText}>계속 쇼핑</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        const issued = redeemedCoupon;
                        handleCloseRedeemModal();
                        setActiveTab('coupons');
                        setSelectedCoupon(issued);
                      }}
                      style={styles.modalPrimaryBtn}
                      accessibilityRole="button"
                    >
                      <Text style={styles.modalPrimaryText}>쿠폰 바로 보기</Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.modalIconCircle}>
                    <Text style={styles.modalBigEmoji}>{confirmItem.emoji}</Text>
                  </View>
                  <Text style={styles.modalTitle}>
                    {points >= confirmItem.points
                      ? '이 상품으로 교환할까요?'
                      : '보유 포인트가 부족해요'}
                  </Text>
                  <Text style={styles.modalDesc}>{confirmItem.name}</Text>

                  <View style={styles.modalSummaryBox}>
                    <View style={styles.modalSummaryRow}>
                      <Text style={styles.modalSummaryLabel}>현재 보유</Text>
                      <Text style={styles.modalSummaryValue}>
                        {points.toLocaleString()}P
                      </Text>
                    </View>
                    <View style={styles.modalSummaryRow}>
                      <Text style={styles.modalSummaryLabel}>차감 포인트</Text>
                      <Text style={styles.modalSummarySpend}>
                        -{confirmItem.points.toLocaleString()}P
                      </Text>
                    </View>
                    <View style={styles.modalSummaryRow}>
                      <Text style={styles.modalSummaryLabel}>교환 후 잔액</Text>
                      <Text
                        style={[
                          styles.modalSummaryAccent,
                          points < confirmItem.points && { color: colors.error },
                        ]}
                      >
                        {(points - confirmItem.points).toLocaleString()}P
                      </Text>
                    </View>
                  </View>

                  {redeemError ? (
                    <Text style={styles.modalErrorText}>⚠ {redeemError}</Text>
                  ) : null}

                  <View style={styles.modalActions}>
                    <Pressable
                      onPress={handleCloseRedeemModal}
                      disabled={redeeming}
                      style={styles.modalCancelBtn}
                      accessibilityRole="button"
                    >
                      <Text style={styles.modalCancelText}>닫기</Text>
                    </Pressable>

                    {points >= confirmItem.points ? (
                      <Pressable
                        onPress={handleConfirmRedeem}
                        disabled={redeeming}
                        style={[
                          styles.modalPrimaryBtn,
                          redeeming && { opacity: 0.7 },
                        ]}
                        accessibilityRole="button"
                      >
                        {redeeming ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Text style={styles.modalPrimaryText}>교환 확정</Text>
                        )}
                      </Pressable>
                    ) : (
                      <Pressable
                        onPress={() => {
                          handleCloseRedeemModal();
                          router.push('/medication');
                        }}
                        style={styles.modalPrimaryBtn}
                        accessibilityRole="button"
                      >
                        <Text style={styles.modalPrimaryText}>복약 적립 가기</Text>
                      </Pressable>
                    )}
                  </View>
                </>
              )}
            </View>
          ) : null}
        </View>
      </Modal>

      {/* 쿠폰 바코드 상세 모달 */}
      <Modal
        visible={!!selectedCoupon}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!usingCoupon) setSelectedCoupon(null);
        }}
        statusBarTranslucent
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => {
              if (!usingCoupon) setSelectedCoupon(null);
            }}
          />
          {selectedCoupon ? (
            <View style={styles.modalCard}>
              <View
                style={[
                  styles.couponStatusPill,
                  selectedCoupon.status === 'USED'
                    ? styles.couponStatusUsed
                    : styles.couponStatusActive,
                  { marginBottom: 10 },
                ]}
              >
                <Text
                  style={[
                    styles.couponStatusText,
                    selectedCoupon.status === 'USED'
                      ? styles.couponStatusTextUsed
                      : styles.couponStatusTextActive,
                  ]}
                >
                  {selectedCoupon.status === 'USED' ? '사용 완료' : '모바일 교환권'}
                </Text>
              </View>

              <Text style={styles.modalTitle}>{selectedCoupon.item_name}</Text>
              <Text style={styles.modalDesc}>
                매장 직원에게 아래 바코드 번호를 보여주시거나{'\n'}온라인
                제휴처에 코드를 입력해 사용해 주세요.
              </Text>

              {/* 시각적 바코드 영역 */}
              <View
                style={[
                  styles.barcodeBox,
                  selectedCoupon.status === 'USED' && { opacity: 0.45 },
                ]}
              >
                <View style={styles.barcodeBars}>
                  {buildBarcodeBars(selectedCoupon.barcode_code).map(
                    (width, idx) => (
                      <View
                        key={`${idx}-${width}`}
                        style={[
                          styles.barcodeBar,
                          { width: width * 2, marginRight: idx % 2 === 0 ? 2 : 3 },
                        ]}
                      />
                    ),
                  )}
                </View>
                <Text style={styles.barcodeNumber}>
                  {selectedCoupon.barcode_code}
                </Text>
              </View>

              <View style={styles.modalSummaryBox}>
                <View style={styles.modalSummaryRow}>
                  <Text style={styles.modalSummaryLabel}>발급일</Text>
                  <Text style={styles.modalSummaryValue}>
                    {formatRewardDateTime(selectedCoupon.created_at)}
                  </Text>
                </View>
                <View style={styles.modalSummaryRow}>
                  <Text style={styles.modalSummaryLabel}>유효기간</Text>
                  <Text style={styles.modalSummaryValue}>
                    {selectedCoupon.expires_at}까지
                  </Text>
                </View>
                {selectedCoupon.used_at ? (
                  <View style={styles.modalSummaryRow}>
                    <Text style={styles.modalSummaryLabel}>사용 일시</Text>
                    <Text style={styles.modalSummaryValue}>
                      {formatRewardDateTime(selectedCoupon.used_at)}
                    </Text>
                  </View>
                ) : null}
              </View>

              {couponError ? (
                <Text style={styles.modalErrorText}>⚠ {couponError}</Text>
              ) : null}

              <View style={styles.modalActions}>
                <Pressable
                  onPress={() => setSelectedCoupon(null)}
                  disabled={usingCoupon}
                  style={styles.modalCancelBtn}
                  accessibilityRole="button"
                >
                  <Text style={styles.modalCancelText}>닫기</Text>
                </Pressable>
                {selectedCoupon.status === 'ACTIVE' ? (
                  <Pressable
                    onPress={handleUseCoupon}
                    disabled={usingCoupon}
                    style={[
                      styles.modalPrimaryBtn,
                      usingCoupon && { opacity: 0.7 },
                    ]}
                    accessibilityRole="button"
                  >
                    {usingCoupon ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.modalPrimaryText}>사용 완료 처리</Text>
                    )}
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 22,
    paddingTop: 8,
    paddingBottom: 40,
  },
  walletCard: {
    backgroundColor: '#EAF2FD',
    borderRadius: 22,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#D6E6FB',
  },
  walletHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  walletLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E3A8A',
  },
  walletCouponBadge: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  walletCouponBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1D56D8',
  },
  walletBalanceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  walletPoints: {
    fontSize: 34,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: -0.8,
  },
  walletUnit: {
    fontSize: 20,
    fontWeight: '800',
    color: '#1D56D8',
  },
  historyStatCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingVertical: 14,
    paddingHorizontal: 10,
    marginBottom: 14,
  },
  walletStatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  walletStatBox: {
    flex: 1,
    alignItems: 'center',
  },
  walletStatDivider: {
    width: 1,
    height: 28,
    backgroundColor: '#E2E8F0',
  },
  walletStatLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    marginBottom: 2,
  },
  walletStatEarn: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F766E',
  },
  walletStatSpend: {
    fontSize: 15,
    fontWeight: '800',
    color: '#DC2626',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: colors.error,
  },
  retryChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.error,
    marginLeft: 8,
  },
  retryChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.error,
  },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 14,
    padding: 4,
    marginBottom: 16,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  segmentTextActive: {
    color: '#0F172A',
    fontWeight: '800',
  },
  loadingBox: {
    paddingVertical: 48,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
  categoryScroll: {
    gap: 8,
    paddingBottom: 12,
  },
  categoryChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  categoryChipActive: {
    backgroundColor: '#1D56D8',
    borderColor: '#1D56D8',
  },
  categoryChipText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
  },
  categoryChipTextActive: {
    color: '#FFFFFF',
  },
  storeHintBox: {
    backgroundColor: '#E6F7F2',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 14,
  },
  storeHintText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F766E',
    lineHeight: 19,
  },
  itemList: {
    gap: 12,
  },
  itemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  itemEmojiBox: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemEmoji: {
    fontSize: 26,
  },
  itemInfo: {
    flex: 1,
  },
  itemTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 3,
  },
  itemCategoryTag: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F766E',
    backgroundColor: '#E6F7F2',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: 'hidden',
  },
  itemBadge: {
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  itemBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  itemBrand: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  itemName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 2,
  },
  itemDesc: {
    fontSize: 13,
    fontWeight: '500',
    color: '#475569',
    lineHeight: 19,
    marginBottom: 14,
  },
  itemBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  priceWrap: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  priceValue: {
    fontSize: 18,
    fontWeight: '900',
    color: '#1D56D8',
  },
  deficitText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
  },
  redeemBtn: {
    minWidth: 102,
    minHeight: 42,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#1D56D8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  redeemBtnDisabled: {
    backgroundColor: '#E2E8F0',
  },
  redeemBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  redeemBtnTextDisabled: {
    color: '#64748B',
  },
  sectionList: {
    gap: 10,
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingVertical: 36,
    paddingHorizontal: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyEmoji: {
    fontSize: 36,
    marginBottom: 10,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
  },
  emptyDesc: {
    fontSize: 14,
    fontWeight: '500',
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 21,
  },
  emptyActionBtn: {
    marginTop: 18,
    paddingHorizontal: 20,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyActionText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  couponCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  couponCardUsed: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  couponTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  couponStatusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  couponStatusActive: {
    backgroundColor: '#E6F7F2',
  },
  couponStatusUsed: {
    backgroundColor: '#E2E8F0',
  },
  couponStatusText: {
    fontSize: 12,
    fontWeight: '800',
  },
  couponStatusTextActive: {
    color: '#0F766E',
  },
  couponStatusTextUsed: {
    color: '#64748B',
  },
  couponCategory: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  couponName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 8,
  },
  couponNameUsed: {
    color: '#64748B',
  },
  couponMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  couponCode: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  couponExpiry: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  couponFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  couponSpent: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1D56D8',
  },
  couponOpenLink: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F766E',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  filterChipActive: {
    backgroundColor: '#0F766E',
    borderColor: '#0F766E',
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  logCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  logLeft: {
    flex: 1,
  },
  logTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 5,
  },
  logCatPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  logCatEarn: {
    backgroundColor: '#E6F7F2',
  },
  logCatSpend: {
    backgroundColor: '#FEF2F2',
  },
  logCatText: {
    fontSize: 11,
    fontWeight: '800',
  },
  logCatTextEarn: {
    color: '#0F766E',
  },
  logCatTextSpend: {
    color: '#DC2626',
  },
  logDate: {
    fontSize: 12,
    fontWeight: '500',
    color: '#94A3B8',
  },
  logTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  logDelta: {
    fontSize: 16,
    fontWeight: '900',
  },
  logDeltaEarn: {
    color: '#0F766E',
  },
  logDeltaSpend: {
    color: '#DC2626',
  },
  modalRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
  },
  modalCard: {
    width: '100%',
    maxWidth: 344,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 20,
    alignItems: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 16,
  },
  modalIconCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#EAF2FD',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  modalSuccessCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#E6F7F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  modalBigEmoji: {
    fontSize: 28,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 6,
  },
  modalDesc: {
    fontSize: 13,
    fontWeight: '500',
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 16,
  },
  modalSummaryBox: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 14,
    gap: 8,
    marginBottom: 16,
  },
  modalSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalSummaryLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  modalSummaryValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  modalSummarySpend: {
    fontSize: 14,
    fontWeight: '800',
    color: '#DC2626',
  },
  modalSummaryAccent: {
    fontSize: 15,
    fontWeight: '900',
    color: '#1D56D8',
  },
  modalErrorText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.error,
    marginBottom: 12,
    textAlign: 'center',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    alignSelf: 'stretch',
  },
  modalCancelBtn: {
    flex: 1,
    height: sizes.touch,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  modalPrimaryBtn: {
    flex: 1,
    height: sizes.touch,
    borderRadius: 14,
    backgroundColor: '#1D56D8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  barcodeBox: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    marginBottom: 14,
  },
  barcodeBars: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    marginBottom: 8,
  },
  barcodeBar: {
    height: '100%',
    backgroundColor: '#0F172A',
    borderRadius: 1,
  },
  barcodeNumber: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: 1.2,
  },
});
