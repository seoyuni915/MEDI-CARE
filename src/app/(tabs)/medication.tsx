import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import { Screen } from '@/components/ui';
import { colors } from '@/constants/theme';
import { ApiError } from '@/lib/api';
import {
  deleteMedication,
  fetchDrugInfo,
  fetchMe,
  fetchMedications,
  fetchMonthLogs,
  searchDrugs,
} from '@/features/medication/api';
import {
  AdherenceRing,
  MonthCalendar,
  PillIcon,
  medColors,
  medStyles,
} from '@/features/medication/components';
import { DrugDetailModal } from '@/features/medication/DrugDetailModal';
import {
  setupNotificationHandler,
  syncDoseReminders,
} from '@/features/medication/notifications';
import {
  buildCalendar,
  buildSchedule,
  dayDot,
  formatDayTitle,
  formatDoseTime,
  groupLogsByDay,
  monthlyAdherence,
  todayKey,
  toMonthKey,
} from '@/features/medication/schedule';
import type {
  DoseLog,
  DrugInfo,
  MedicationItem,
  ScheduleItem,
} from '@/features/medication/types';

setupNotificationHandler();

const TRASH_ICON_SVG =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="%2364748B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';

const TRASH_RED_SVG =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="%23DC2626" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';

const firstSentence = (text: string) =>
  text.split(/(?<=[.。])\s/)[0].replace(/\.$/, '');

const summarizeDrugText = (text: string, maxLen = 85) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return '';
  const first = firstSentence(flat);
  if (first.length <= maxLen) return first;
  return `${first.slice(0, maxLen).trim()}…`;
};

export default function MedicationTabScreen() {
  const [segment, setSegment] = useState<'calendar' | 'info'>('calendar');

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [selected, setSelected] = useState<string | null>(null);

  const [meds, setMeds] = useState<MedicationItem[]>([]);
  const [logs, setLogs] = useState<DoseLog[]>([]);
  const [drugInfos, setDrugInfos] = useState<Record<number, DrugInfo | null>>({});
  const [points, setPoints] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // 약 삭제 확인 모달 (캘린더에서는 1건, 약 정보 탭에서는 같은 약 전체 시간 삭제)
  const [deleteTarget, setDeleteTarget] = useState<{
    drugName: string;
    items: MedicationItem[];
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // 약 정보 탭 아코디언 (선택한 약 종류만 펼쳐서 표시)
  const [expandedDrugKey, setExpandedDrugKey] = useState<string | null>(null);

  // 식약처 실시간 검색 상태 (약 정보 탭)
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<DrugInfo[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [searchDone, setSearchDone] = useState(false);

  // 식약처 의약품 상세 모달
  const [detailModal, setDetailModal] = useState<{
    name?: string;
    info: DrugInfo | null;
    allowAdd?: boolean;
  } | null>(null);

  const runSearch = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? searchQuery).trim();
    if (!q) {
      setSearchError('검색할 약 이름을 입력해 주세요.');
      return;
    }
    setSearching(true);
    setSearchError('');
    setSearchDone(false);
    try {
      const items = await searchDrugs(q);
      setSearchResults(items ?? []);
      setSearchDone(true);
    } catch (err) {
      setSearchError(
        err instanceof ApiError
          ? err.message
          : '식약처 검색에 실패했어요. 잠시 후 다시 시도해 주세요.',
      );
    } finally {
      setSearching(false);
    }
  };

  const load = useCallback(async () => {
    setError('');
    try {
      const [me, medList, monthLogs] = await Promise.all([
        fetchMe(),
        fetchMedications(),
        fetchMonthLogs(toMonthKey(year, month)),
      ]);
      const safeMeds = medList ?? [];
      const safeLogs = monthLogs ?? [];
      setPoints(me.points ?? 0);
      setMeds(safeMeds);
      setLogs(safeLogs);

      const today = todayKey();
      const takenTodayIds = new Set(
        safeLogs
          .filter((l) => l.dosed_at.slice(0, 10) === today)
          .map((l) => l.medication_id),
      );
      void syncDoseReminders(safeMeds, takenTodayIds);

      // 약 정보 비동기 로드 (같은 약 이름은 1회만 식약처 API 호출 후 공유)
      if (safeMeds.length > 0) {
        const repByName = new Map<string, MedicationItem>();
        for (const m of safeMeds) {
          const key = m.drug_name.trim();
          if (!repByName.has(key)) repByName.set(key, m);
        }
        const infoByName = new Map<string, DrugInfo | null>();
        await Promise.all(
          Array.from(repByName.entries()).map(async ([key, rep]) => {
            const info = await fetchDrugInfo(rep.medication_id).catch(() => null);
            infoByName.set(key, info);
          }),
        );
        const map: Record<number, DrugInfo | null> = {};
        for (const m of safeMeds) {
          map[m.medication_id] = infoByName.get(m.drug_name.trim()) ?? null;
        }
        setDrugInfos(map);
      } else {
        setDrugInfos({});
      }
    } catch {
      setError('복약 정보를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [year, month]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const cells = useMemo(() => buildCalendar(year, month), [year, month]);
  const logsByDay = useMemo(() => groupLogsByDay(logs), [logs]);
  const adherence = useMemo(
    () => monthlyAdherence(year, month, meds, logsByDay),
    [year, month, meds, logsByDay],
  );
  const schedule = useMemo(
    () => (selected ? buildSchedule(selected, meds, logsByDay) : []),
    [selected, meds, logsByDay],
  );

  // 약 정보 탭용: 같은 이름의 약(예: 1일 3회 등록)은 한 종류로 묶어서 표시
  const groupedMeds = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        drugName: string;
        items: MedicationItem[];
        times: string[];
        startDate: string | null;
        endDate: string | null;
        lastLogId: number | null;
        lastDosedAt: string | null;
        primaryId: number;
      }
    >();

    for (const m of meds) {
      const key = m.drug_name.trim();
      const timeLabel = formatDoseTime(m.dose_time);
      const existing = groups.get(key);
      if (!existing) {
        groups.set(key, {
          key,
          drugName: m.drug_name,
          items: [m],
          times: [timeLabel],
          startDate: m.start_date ?? null,
          endDate: m.end_date ?? null,
          lastLogId: m.last_log_id ?? null,
          lastDosedAt: m.last_dosed_at ?? null,
          primaryId: m.medication_id,
        });
      } else {
        existing.items.push(m);
        if (!existing.times.includes(timeLabel)) existing.times.push(timeLabel);
        if (
          m.last_log_id &&
          (!existing.lastDosedAt ||
            (m.last_dosed_at && m.last_dosed_at > existing.lastDosedAt))
        ) {
          existing.lastLogId = m.last_log_id;
          existing.lastDosedAt = m.last_dosed_at ?? null;
        }
      }
    }

    return Array.from(groups.values());
  }, [meds]);

  const moveMonth = (delta: number) => {
    const d = new Date(year, month - 1 + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth() + 1);
    setSelected(null);
  };

  const onSelectDate = (dateKey: string) =>
    setSelected((cur) => (cur === dateKey ? null : dateKey));

  const goAdd = () => {
    if (selected && segment === 'calendar') {
      router.push({ pathname: '/medication-add', params: { date: selected } });
    } else {
      router.push('/medication-add');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      for (const item of deleteTarget.items) {
        await deleteMedication(item.medication_id);
      }
      setDeleteTarget(null);
      setExpandedDrugKey(null);
      await load();
    } catch (err) {
      setDeleteTarget(null);
      setError(
        err instanceof ApiError
          ? err.message
          : '약을 삭제하지 못했습니다. 잠시 후 다시 시도해 주세요.',
      );
    } finally {
      setDeleting(false);
    }
  };

  const addButton = (
    <Pressable
      onPress={goAdd}
      accessibilityRole="button"
      style={({ pressed }) => [styles.addCard, pressed && { opacity: 0.85 }]}
    >
      <View style={styles.addIcon}>
        <Text style={styles.addIconText}>+</Text>
      </View>
      <Text style={styles.addText}>복용할 약 새로 추가하기</Text>
    </Pressable>
  );

  return (
    <Screen background="#FFFFFF">
      <StatusBar barStyle="dark-content" />

      {/* 상단 헤더 (건강 탭과 동일 구조) */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>
            {segment === 'calendar' ? '복약 캘린더' : '약 정보 · 부작용'}
          </Text>
          <Text style={styles.headerSub}>
            {segment === 'calendar'
              ? '복약 일정을 확인하고 먹을 약을 등록·인증해요'
              : '복용 중인 약을 관리하고 부작용을 확인해요'}
          </Text>
        </View>

        <View style={styles.headerRight}>
          <TouchableOpacity
            style={styles.pointPill}
            activeOpacity={0.8}
            onPress={() => router.push('/rewards?tab=history')}
            accessibilityRole="button"
            accessibilityLabel="보유 포인트 내역 보기"
          >
            <Text style={styles.pointPillText}>
              {points.toLocaleString()}P
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.myButton}
            activeOpacity={0.8}
            onPress={() => router.push('/mypage')}
            accessibilityRole="button"
            accessibilityLabel="마이페이지"
          >
            <Text style={styles.myButtonText}>MY</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 상단 세그먼트 토글 (건강 탭과 동일 스타일) */}
      <View style={styles.segmentWrap}>
        <View style={styles.segmentTrack} accessibilityRole="tablist">
          <Pressable
            onPress={() => setSegment('calendar')}
            accessibilityRole="tab"
            accessibilityState={{ selected: segment === 'calendar' }}
            style={[
              styles.segmentBtn,
              segment === 'calendar' && styles.segmentBtnActive,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                segment === 'calendar' && styles.segmentTextActive,
              ]}
            >
              복약 캘린더
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setSegment('info')}
            accessibilityRole="tab"
            accessibilityState={{ selected: segment === 'info' }}
            style={[
              styles.segmentBtn,
              segment === 'info' && styles.segmentBtnActive,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                segment === 'info' && styles.segmentTextActive,
              ]}
            >
              약 정보 · 부작용
            </Text>
          </Pressable>
        </View>
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>⚠ {error}</Text>
          <Pressable onPress={load} style={styles.retryBtn}>
            <Text style={styles.retryText}>다시 시도</Text>
          </Pressable>
        </View>
      ) : null}

      {loading && meds.length === 0 ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.teal} />
        </View>
      ) : segment === 'calendar' ? (
        /* ═══════════════ 세그먼트 1: 복약 캘린더 ═══════════════ */
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <MonthCalendar
            year={year}
            month={month}
            cells={cells}
            selected={selected}
            dotOf={(key) => dayDot(key, meds, logsByDay)}
            onSelect={onSelectDate}
            onPrev={() => moveMonth(-1)}
            onNext={() => moveMonth(1)}
          />

          {!selected ? (
            <>
              <View style={[medStyles.card, styles.adherenceCard]}>
                <Text style={medStyles.sectionTitle}>
                  {month}월 복약 순응도
                </Text>
                {adherence === null ? (
                  <Text style={styles.empty}>
                    {meds.length === 0
                      ? '등록된 약이 없어요.'
                      : '아직 복약 인증 기록이 없어요.'}
                  </Text>
                ) : (
                  <View style={{ marginTop: 16 }}>
                    <AdherenceRing percent={adherence} />
                  </View>
                )}
              </View>
              <View style={{ marginTop: 14 }}>{addButton}</View>
            </>
          ) : (
            <View style={{ marginTop: 22 }}>
              <View style={styles.dayHead}>
                <Text style={medStyles.sectionTitle}>
                  {formatDayTitle(selected)} 복약 일정
                </Text>
                <Text style={styles.dayCount}>
                  총 {schedule.length}회 · 최대 +{schedule.length * 20}P
                </Text>
              </View>

              {schedule.length === 0 ? (
                <View style={styles.emptyDayBox}>
                  <Text style={styles.emptyDayText}>
                    이 날 예정된 복약 일정이 없어요.
                  </Text>
                </View>
              ) : (
                schedule.map((item) => (
                  <DoseCard
                    key={item.medication.medication_id}
                    item={item}
                    onDelete={() =>
                      setDeleteTarget({
                        drugName: item.medication.drug_name,
                        items: [item.medication],
                      })
                    }
                    onOpenInfo={() =>
                      setDetailModal({
                        name: item.medication.drug_name,
                        info: drugInfos[item.medication.medication_id] ?? null,
                        allowAdd: false,
                      })
                    }
                  />
                ))
              )}

              <View style={{ marginTop: 6 }}>{addButton}</View>
            </View>
          )}
        </ScrollView>
      ) : (
        /* ═══════════════ 세그먼트 2: 약 정보 · 부작용 ═══════════════ */
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* 식약처 e약은요 실시간 검색 박스 */}
          <View style={styles.mfdsSearchCard}>
            <View style={styles.mfdsHeadRow}>
              <Text style={styles.mfdsHeadTitle}>🔍 식약처 의약품 검색</Text>
              <View style={styles.mfdsLiveBadge}>
                <Text style={styles.mfdsLiveBadgeText}>전문·일반의약품</Text>
              </View>
            </View>
            <Text style={styles.mfdsHeadSub}>
              처방약(전문의약품)부터 일반약까지 효능·복용법·부작용·병용금기를 바로 확인하세요
            </Text>

            <View style={styles.mfdsInputRow}>
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="예: 타이레놀, 노바스크, 메트포르민"
                placeholderTextColor={colors.muted}
                returnKeyType="search"
                onSubmitEditing={() => void runSearch()}
                style={styles.mfdsInput}
              />
              <Pressable
                onPress={() => void runSearch()}
                disabled={searching}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.mfdsRunBtn,
                  (pressed || searching) && { opacity: 0.85 },
                ]}
              >
                {searching ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.mfdsRunBtnText}>검색</Text>
                )}
              </Pressable>
            </View>

            <View style={styles.mfdsChipRow}>
              {['타이레놀', '노바스크', '메트포르민', '리피토'].map((kw) => (
                <Pressable
                  key={kw}
                  onPress={() => {
                    setSearchQuery(kw);
                    void runSearch(kw);
                  }}
                  style={styles.mfdsQuickChip}
                  accessibilityRole="button"
                >
                  <Text style={styles.mfdsQuickChipText}>{kw}</Text>
                </Pressable>
              ))}
              {searchDone || searchResults.length > 0 ? (
                <Pressable
                  onPress={() => {
                    setSearchQuery('');
                    setSearchResults([]);
                    setSearchDone(false);
                    setSearchError('');
                  }}
                  style={styles.mfdsClearChip}
                  accessibilityRole="button"
                >
                  <Text style={styles.mfdsClearChipText}>초기화</Text>
                </Pressable>
              ) : null}
            </View>

            {searchError ? (
              <Text style={styles.mfdsError}>⚠ {searchError}</Text>
            ) : null}

            {searchResults.length > 0 ? (
              <View style={styles.mfdsResultList}>
                {searchResults.map((item, idx) => (
                  <Pressable
                    key={`${item.item_name ?? 'res'}-${idx}`}
                    onPress={() =>
                      setDetailModal({
                        name: item.item_name ?? undefined,
                        info: item,
                        allowAdd: true,
                      })
                    }
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.mfdsResultItem,
                      pressed && { opacity: 0.82 },
                    ]}
                  >
                    {item.item_image ? (
                      <Image
                        source={{ uri: item.item_image }}
                        style={styles.mfdsResultImg}
                        contentFit="contain"
                      />
                    ) : (
                      <View style={styles.mfdsResultImgFallback}>
                        <Text style={{ fontSize: 16 }}>💊</Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.mfdsResultName} numberOfLines={2}>
                        {item.item_name}
                      </Text>
                      {item.entp_name ? (
                        <Text style={styles.mfdsResultEntp} numberOfLines={1}>
                          {item.entp_name}
                        </Text>
                      ) : null}
                      {item.efcy ? (
                        <Text style={styles.mfdsResultEfcy} numberOfLines={1}>
                          {firstSentence(item.efcy)}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.mfdsResultMore}>상세 ›</Text>
                  </Pressable>
                ))}
              </View>
            ) : searchDone && !searching ? (
              <Text style={styles.mfdsEmpty}>
                검색 결과가 없어요. 다른 약 이름으로 다시 찾아보세요.
              </Text>
            ) : null}
          </View>

          <View style={styles.myMedsHeaderRow}>
            <Text style={styles.myMedsHeading}>
              내 등록 의약품 ({groupedMeds.length})
            </Text>
            <Pressable
              onPress={goAdd}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.addBtn,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text style={styles.addBtnText}>+ 약 추가</Text>
            </Pressable>
          </View>

          {groupedMeds.length === 0 ? (
            <View style={styles.medCard}>
              <PillIcon />
              <Text style={[styles.medName, { flex: 1 }]}>
                등록된 약이 없어요
              </Text>
            </View>
          ) : (
            <View style={styles.medListWrap}>
              {groupedMeds.map((group) => {
                const info = drugInfos[group.primaryId] ?? null;
                const expanded = expandedDrugKey === group.key;
                const timesText =
                  group.times.length > 1
                    ? `1일 ${group.times.length}회 (${group.times.join(' · ')})`
                    : `${group.times[0]} 복용`;
                return (
                  <View key={group.key} style={styles.medAccordionItem}>
                    <View
                      style={[
                        styles.medCard,
                        expanded && styles.medCardExpanded,
                      ]}
                    >
                      <Pressable
                        style={styles.medCardMain}
                        onPress={() =>
                          setExpandedDrugKey((cur) =>
                            cur === group.key ? null : group.key,
                          )
                        }
                        accessibilityRole="button"
                        accessibilityState={{ expanded }}
                      >
                        <PillIcon />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.medName} numberOfLines={2}>
                            {group.drugName}
                          </Text>
                          <Text style={styles.medSub} numberOfLines={2}>
                            {timesText}
                            {group.startDate && group.endDate
                              ? ` · ${group.startDate.slice(5)} ~ ${group.endDate.slice(5)}`
                              : ''}
                          </Text>
                          <Text style={styles.medDetailLink}>
                            {expanded ? '정보 접기 ▴' : '약 정보 · 부작용 보기 ▾'}
                          </Text>
                        </View>
                      </Pressable>

                      <Pressable
                        onPress={() =>
                          setDeleteTarget({
                            drugName: group.drugName,
                            items: group.items,
                          })
                        }
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={`${group.drugName} 삭제`}
                        style={styles.trashBtn}
                      >
                        <Image
                          source={{ uri: TRASH_ICON_SVG }}
                          style={{ width: 18, height: 18 }}
                          contentFit="contain"
                        />
                      </Pressable>
                    </View>

                    {expanded ? (
                      <View style={styles.medExpandedBody}>
                        {info ? (
                          <View style={styles.summaryBox}>
                            <View style={styles.expandedTopBar}>
                              <View style={styles.mfdsLiveBadge}>
                                <Text style={styles.mfdsLiveBadgeText}>
                                  {info.source || '식약처 공식 정보'}
                                  {info.etc_otc ? ` · ${info.etc_otc}` : ''}
                                </Text>
                              </View>
                              <Pressable
                                onPress={() =>
                                  setDetailModal({
                                    name: group.drugName,
                                    info,
                                    allowAdd: false,
                                  })
                                }
                                accessibilityRole="button"
                                style={styles.popupDetailBtn}
                              >
                                <Text style={styles.popupDetailBtnText}>
                                  자세히 보기 ›
                                </Text>
                              </Pressable>
                            </View>

                            {info.efcy ? (
                              <SummaryRow
                                label="효능"
                                text={summarizeDrugText(info.efcy, 80)}
                              />
                            ) : null}
                            {info.use_method ? (
                              <SummaryRow
                                label="복용법"
                                text={summarizeDrugText(info.use_method, 80)}
                              />
                            ) : null}
                            {info.se ? (
                              <SummaryRow
                                label="부작용"
                                text={summarizeDrugText(info.se, 80)}
                              />
                            ) : null}
                            {info.atpn_warn || info.atpn ? (
                              <SummaryRow
                                label="주의사항"
                                text={summarizeDrugText(
                                  info.atpn_warn || info.atpn || '',
                                  80,
                                )}
                                warn
                              />
                            ) : null}
                            {info.intrc ? (
                              <SummaryRow
                                label="병용금기"
                                text={summarizeDrugText(info.intrc, 75)}
                                warn
                              />
                            ) : null}
                          </View>
                        ) : (
                          <View style={[medStyles.card, styles.infoCard]}>
                            <Text style={styles.infoText}>
                              식약처 e약은요 DB에서 이 약의 상세 정보를 찾지
                              못했어요. 위 의약품 검색에서 정식 약품명으로
                              찾아보실 수 있어요.
                            </Text>
                          </View>
                        )}

                        {/* 부작용 · 불편 증상 메모 (M-04) */}
                        <Pressable
                          onPress={() => {
                            if (!group.lastLogId) return;
                            router.push({
                              pathname: '/medication-memo',
                              params: {
                                logId: String(group.lastLogId),
                                name: group.drugName,
                                at: group.lastDosedAt ?? '',
                              },
                            });
                          }}
                          disabled={!group.lastLogId}
                          accessibilityRole="button"
                          accessibilityState={{ disabled: !group.lastLogId }}
                          style={({ pressed }) => [
                            styles.memoBtn,
                            !group.lastLogId && { opacity: 0.6 },
                            pressed && { opacity: 0.85 },
                          ]}
                        >
                          <Text style={styles.memoTitle}>
                            내 부작용 · 불편 증상 기록하기
                          </Text>
                          <Text style={styles.memoSub}>
                            {group.lastLogId
                              ? '불편했던 증상을 기록해 다음 진료 시 의사에게 보여줘요'
                              : '복용 인증을 한 뒤에 기록할 수 있어요'}
                          </Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          )}
        </ScrollView>
      )}

      {/* 식약처 의약품 상세 모달 */}
      <DrugDetailModal
        visible={detailModal !== null}
        drugNameFallback={detailModal?.name}
        info={detailModal?.info ?? null}
        onClose={() => setDetailModal(null)}
        primaryActionLabel={
          detailModal?.allowAdd ? '내 복약 일정에 추가하기' : undefined
        }
        onPrimaryAction={
          detailModal?.allowAdd
            ? (selectedInfo) => {
                setDetailModal(null);
                router.push({
                  pathname: '/medication-add',
                  params: { drugName: selectedInfo.item_name ?? '' },
                });
              }
            : undefined
        }
      />

      {/* 약 삭제 확인 중앙 팝업 모달 */}
      <Modal
        visible={deleteTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        statusBarTranslucent
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => {
              if (!deleting) setDeleteTarget(null);
            }}
          />
          <View style={styles.modalCard}>
            <View style={styles.modalIconCircle}>
              <Image
                source={{ uri: TRASH_RED_SVG }}
                style={styles.modalIcon}
                contentFit="contain"
              />
            </View>

            <Text style={styles.modalTitle}>등록된 약을 삭제할까요?</Text>
            <Text style={styles.modalDesc}>
              {deleteTarget
                ? deleteTarget.items.length > 1
                  ? `'${deleteTarget.drugName}'의 복용 일정 ${deleteTarget.items.length}건(${deleteTarget.items.map((i) => formatDoseTime(i.dose_time)).join(' · ')})을 모두 삭제할까요?\n이 약의 복약 기록도 함께 삭제돼요.`
                  : `'${deleteTarget.drugName}' (${formatDoseTime(deleteTarget.items[0].dose_time)})을 삭제하면\n이 약의 복약 기록도 함께 삭제돼요.`
                : ''}
            </Text>

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setDeleteTarget(null)}
                disabled={deleting}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.modalCancelBtn,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={styles.modalCancelText}>취소</Text>
              </Pressable>

              <Pressable
                onPress={handleConfirmDelete}
                disabled={deleting}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.modalDeleteBtn,
                  (pressed || deleting) && { opacity: 0.85 },
                ]}
              >
                {deleting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalDeleteText}>삭제하기</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function SummaryRow({
  label,
  text,
  warn = false,
}: {
  label: string;
  text: string;
  warn?: boolean;
}) {
  return (
    <View style={styles.summaryRow}>
      <View
        style={[styles.summaryTag, warn && styles.summaryTagWarn]}
      >
        <Text
          style={[styles.summaryTagText, warn && styles.summaryTagTextWarn]}
        >
          {label}
        </Text>
      </View>
      <Text style={styles.summaryText} numberOfLines={2}>
        {text}
      </Text>
    </View>
  );
}

function DoseCard({
  item,
  onDelete,
  onOpenInfo,
}: {
  item: ScheduleItem;
  onDelete: () => void;
  onOpenInfo: () => void;
}) {
  const { medication, status, log } = item;
  const isNow = status === 'now';

  const statusText =
    status === 'taken'
      ? `복용 완료 (+${log?.earned_points ?? 20}P)`
      : status === 'now'
        ? '지금 복용할 시간이에요'
        : status === 'upcoming'
          ? '복용 예정'
          : '미복용';
  const statusColor =
    status === 'taken'
      ? '#14806C'
      : status === 'now'
        ? medColors.orange
        : status === 'missed'
          ? colors.error
          : colors.muted;

  return (
    <View style={[styles.doseCard, isNow && styles.doseCardNow]}>
      <Text
        style={[
          styles.doseTime,
          isNow && { color: colors.tealDark, fontWeight: '800' },
        ]}
      >
        {formatDoseTime(medication.dose_time)}
      </Text>
      <Pressable
        style={{ flex: 1 }}
        onPress={onOpenInfo}
        accessibilityRole="button"
        accessibilityLabel={`${medication.drug_name} 식약처 상세 정보 보기`}
      >
        <Text style={styles.doseName} numberOfLines={2}>
          {medication.drug_name}
        </Text>
        <Text style={[styles.doseStatus, { color: statusColor }]}>
          {statusText}
        </Text>
      </Pressable>

      {status === 'now' ? (
        <Pressable
          onPress={() =>
            router.push({
              pathname: '/medication-scan',
              params: { id: String(medication.medication_id) },
            })
          }
          accessibilityRole="button"
          accessibilityLabel={`${medication.drug_name} AR 인증`}
          style={styles.arBtn}
        >
          <Text style={styles.arBtnText}>AR 인증</Text>
        </Pressable>
      ) : status === 'taken' || status === 'upcoming' ? (
        <View style={styles.tagBtn}>
          <Text style={styles.tagBtnText}>
            {status === 'taken' ? '인증됨' : '알림 대기'}
          </Text>
        </View>
      ) : (
        <Pressable
          onPress={onDelete}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`${medication.drug_name} 삭제`}
          style={styles.trashBtn}
        >
          <Image
            source={{ uri: TRASH_ICON_SVG }}
            style={{ width: 18, height: 18 }}
            contentFit="contain"
          />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 14,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#1E293B',
    letterSpacing: -0.5,
    marginBottom: 4,
  },
  headerSub: {
    fontSize: 13,
    fontWeight: '500',
    color: '#94A3B8',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  pointPill: {
    backgroundColor: '#E6F6F2',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
  },
  pointPillText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F766E',
  },
  myButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  myButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  segmentWrap: {
    paddingHorizontal: 22,
    marginBottom: 16,
  },
  segmentTrack: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    padding: 4,
  },
  segmentBtn: {
    flex: 1,
    height: 40,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: '#1E9886',
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#64748B',
  },
  segmentTextActive: {
    color: '#FFFFFF',
  },
  errorBox: {
    marginHorizontal: 22,
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  errorText: { fontSize: 13, fontWeight: '600', color: colors.error, flex: 1 },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.error,
  },
  retryText: { fontSize: 12, fontWeight: '700', color: colors.error },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 22,
    paddingBottom: 32,
  },
  adherenceCard: { marginTop: 16, padding: 20, alignItems: 'center' },
  empty: { marginTop: 12, fontSize: 14, color: colors.ink4 },
  dayHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    gap: 8,
  },
  dayCount: { fontSize: 13, fontWeight: '700', color: '#1E9886' },
  emptyDayBox: {
    padding: 20,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    marginBottom: 12,
  },
  emptyDayText: { fontSize: 13, color: '#64748B', fontWeight: '600' },
  doseCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 76,
    marginBottom: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: medColors.cardLine,
    backgroundColor: medColors.cardBg,
  },
  doseCardNow: {
    borderWidth: 1.5,
    borderColor: '#1E9886',
    backgroundColor: '#E9F8F4',
  },
  doseTime: { width: 48, fontSize: 14, fontWeight: '700', color: colors.muted },
  doseName: { fontSize: 15, fontWeight: '800', color: colors.ink },
  doseStatus: { marginTop: 3, fontSize: 12, fontWeight: '700' },
  arBtn: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#1E9886',
    alignItems: 'center',
    justifyContent: 'center',
  },
  arBtnText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },
  tagBtn: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagBtnText: { fontSize: 12, fontWeight: '700', color: colors.ink2 },
  addCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 64,
    paddingHorizontal: 18,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#CBECE3',
    backgroundColor: '#EEFBF7',
  },
  addIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#CBECE3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addIconText: { fontSize: 20, fontWeight: '800', color: '#0F766E' },
  addText: { fontSize: 15, fontWeight: '800', color: '#0F766E' },
  // 약 정보 탭
  medBlockNext: {
    marginTop: 26,
    paddingTop: 22,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  medCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 20,
    backgroundColor: '#E9F8F4',
  },
  medName: { fontSize: 16, fontWeight: '800', color: colors.ink },
  medSub: { marginTop: 3, fontSize: 12, color: '#475569', lineHeight: 17 },
  medCardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  addBtn: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#1E9886',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnText: { fontSize: 12, fontWeight: '800', color: '#FFFFFF' },
  trashBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoCard: { marginTop: 10, padding: 16 },
  infoText: { fontSize: 13, lineHeight: 20, color: colors.ink2 },
  memoBtn: {
    marginTop: 16,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DBE7F5',
    backgroundColor: '#F1F6FC',
  },
  memoTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  memoSub: { marginTop: 4, fontSize: 12, color: colors.ink4 },
  // 삭제 확인 모달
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
    maxWidth: 332,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 20,
    alignItems: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 16,
  },
  modalIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  modalIcon: { width: 24, height: 24 },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.4,
    marginBottom: 8,
    textAlign: 'center',
  },
  modalDesc: {
    fontSize: 13,
    fontWeight: '500',
    color: '#64748B',
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 22,
  },
  modalActions: { flexDirection: 'row', gap: 10, alignSelf: 'stretch' },
  modalCancelBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: { fontSize: 14, fontWeight: '700', color: '#475569' },
  modalDeleteBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalDeleteText: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },
  // 식약처 실시간 검색 카드
  mfdsSearchCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 20,
  },
  mfdsHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  mfdsHeadTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  mfdsLiveBadge: {
    backgroundColor: '#E6F7F2',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 10,
  },
  mfdsLiveBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.tealDark,
  },
  mfdsHeadSub: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 18,
    marginBottom: 12,
  },
  mfdsInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mfdsInput: {
    flex: 1,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  mfdsRunBtn: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#1E9886',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mfdsRunBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  mfdsChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  mfdsQuickChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  mfdsQuickChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  mfdsClearChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: '#FEE2E2',
  },
  mfdsClearChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B91C1C',
  },
  mfdsError: {
    marginTop: 10,
    fontSize: 12,
    fontWeight: '600',
    color: colors.error,
  },
  mfdsEmpty: {
    marginTop: 12,
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    paddingVertical: 8,
  },
  mfdsResultList: {
    marginTop: 12,
    gap: 8,
  },
  mfdsResultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  mfdsResultImg: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
  },
  mfdsResultImgFallback: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: '#E6F7F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mfdsResultName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  mfdsResultEntp: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  mfdsResultEfcy: {
    marginTop: 2,
    fontSize: 12,
    color: '#475569',
  },
  mfdsResultMore: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.tealDark,
  },
  myMedsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  myMedsHeading: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  medListWrap: {
    gap: 10,
  },
  medAccordionItem: {
    borderRadius: 20,
    overflow: 'hidden',
  },
  medCardMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  medCardExpanded: {
    borderWidth: 1.5,
    borderColor: '#1E9886',
  },
  medExpandedBody: {
    marginTop: 8,
    paddingHorizontal: 2,
    paddingBottom: 6,
  },
  summaryBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    gap: 10,
  },
  expandedTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  summaryTag: {
    minWidth: 54,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: '#E6F7F2',
    alignItems: 'center',
    marginTop: 1,
  },
  summaryTagWarn: {
    backgroundColor: '#FEF3C7',
  },
  summaryTagText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.tealDark,
  },
  summaryTagTextWarn: {
    color: '#B45309',
  },
  summaryText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: '#334155',
  },
  popupDetailBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: '#E6F7F2',
  },
  popupDetailBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.tealDark,
  },
  medDetailLink: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: '800',
    color: colors.tealDark,
  },
});
