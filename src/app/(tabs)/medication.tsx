import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  fetchMedicationMemos,
  fetchMedications,
  fetchMonthLogs,
  searchDrugs,
  suggestDrugs,
  updateMedication,
} from '@/features/medication/api';
import {
  AdherenceRing,
  MonthCalendar,
  PillIcon,
  medColors,
  medStyles,
} from '@/features/medication/components';
import { DrugDetailModal } from '@/features/medication/DrugDetailModal';
import { TimePickerModal } from '@/features/medication/TimePickerModal';
import {
  setupNotificationHandler,
  syncDoseReminders,
} from '@/features/medication/notifications';
import {
  DOSE_WINDOW_MINUTES,
  buildCalendar,
  buildSchedule,
  dayDot,
  formatDayTitle,
  formatDoseTime,
  groupLogsByDay,
  isActiveOn,
  monthlyAdherence,
  toMinutes,
  todayKey,
  toMonthKey,
} from '@/features/medication/schedule';
import type {
  DoseLog,
  DrugInfo,
  DrugSuggestion,
  MedicationItem,
  MedicationMemoItem,
  ScheduleItem,
} from '@/features/medication/types';

setupNotificationHandler();

const TRASH_ICON_SVG =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="%2364748B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';

const TRASH_RED_SVG =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="%23DC2626" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';

const cleanSummarySource = (text: string) => {
  let s = text.replace(/\r\n?/g, '\n').trim();
  // 식약처 허가정보 섹션 제목 행 제거 (예: "3. 이상반응\n", "5. 상호작용\n", "1. 경고\n", "1. 다음 환자에게는 투여하지 말 것\n")
  s = s.replace(
    /^\s*\d+\.\s*(?:이상반응|부작용|상호작용|경고|일반적\s*주의|사용상의\s*주의사항|다음\s*환자에게는\s*투여하지\s*말\s*것\.?)\s*\n+/i,
    '',
  );
  // 앞쪽 목록 번호 표기 제거 (예: "1. ", "1) ", "(1) ", "ㆍ")
  s = s.replace(/^\s*(?:\(\d+\)|\d+[.)]|[ㆍ•·\-])\s*/, '');
  return s.replace(/\s+/g, ' ').trim();
};

const summarizeDrugText = (text: string, maxLen = 85) => {
  const flat = cleanSummarySource(text);
  if (!flat) return '';
  // 숫자 뒤 마침표("1. ")에서 끊기지 않도록 최소 12자 이상 + 숫자가 아닌 문자 뒤 마침표만 문장 종결로 인식
  const m = /^(.{12,}?[^\d][.。])(?:\s|$)/.exec(flat);
  const candidate = m ? m[1] : flat;
  if (candidate.length <= maxLen) return candidate;
  return `${candidate.slice(0, maxLen).trim()}…`;
};

const maskDateInput = (text: string) => {
  const d = text.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return `${d.slice(0, 4)}-${d.slice(4)}`;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
};
const diffDaysInclusive = (start?: string | null, end?: string | null) => {
  if (!start || !end) return 7;
  const s = new Date(`${start.slice(0, 10)}T00:00:00Z`).getTime();
  const e = new Date(`${end.slice(0, 10)}T00:00:00Z`).getTime();
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return 1;
  return Math.max(1, Math.min(365, Math.round((e - s) / 86400000) + 1));
};

const getTimePeriodLabel = (hhmm: string) => {
  const h = Number(hhmm.slice(0, 2));
  if (h >= 5 && h < 11) return '아침약';
  if (h >= 11 && h < 16) return '점심약';
  if (h >= 16 && h < 21) return '저녁약';
  return '취침전 약';
};

export default function MedicationTabScreen() {
  const [segment, setSegment] = useState<'calendar' | 'info'>('calendar');

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [selected, setSelected] = useState<string | null>(() => todayKey());

  const [meds, setMeds] = useState<MedicationItem[]>([]);
  const [logs, setLogs] = useState<DoseLog[]>([]);
  const [memos, setMemos] = useState<MedicationMemoItem[]>([]);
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

  // 복약 일정 수정 모달 상태 (단일 약 수정 + 묶음 약 일괄 수정 지원)
  const [editTarget, setEditTarget] = useState<
    | { mode: 'single'; item: MedicationItem }
    | { mode: 'group'; periodLabel: string; items: MedicationItem[] }
    | null
  >(null);
  const [editName, setEditName] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editDays, setEditDays] = useState('7');
  const [editError, setEditError] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editTimePickerOpen, setEditTimePickerOpen] = useState(false);
  const [editSuggestions, setEditSuggestions] = useState<DrugSuggestion[]>([]);
  const [editSuggestLoading, setEditSuggestLoading] = useState(false);
  const [editSuggestOpen, setEditSuggestOpen] = useState(false);
  const editSuggestTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editSuggestSeqRef = useRef(0);

  const triggerEditSuggest = (text: string) => {
    const q = text.trim();
    if (editSuggestTimerRef.current) clearTimeout(editSuggestTimerRef.current);
    if (q.length < 1) {
      setEditSuggestions([]);
      setEditSuggestOpen(false);
      setEditSuggestLoading(false);
      return;
    }
    setEditSuggestOpen(true);
    setEditSuggestLoading(true);
    const seq = ++editSuggestSeqRef.current;
    editSuggestTimerRef.current = setTimeout(async () => {
      try {
        const items = await suggestDrugs(q);
        if (editSuggestSeqRef.current !== seq) return;
        setEditSuggestions(items ?? []);
      } catch {
        if (editSuggestSeqRef.current !== seq) return;
        setEditSuggestions([]);
      } finally {
        if (editSuggestSeqRef.current === seq) {
          setEditSuggestLoading(false);
        }
      }
    }, 240);
  };

  // 복약 캘린더 묶음 카드 상세보기 펼침 상태 (key = HH:MM)
  const [expandedSlotTimes, setExpandedSlotTimes] = useState<Record<string, boolean>>({});

  // 약 정보 탭 아코디언 (선택한 약 종류만 펼쳐서 표시)
  const [expandedDrugKey, setExpandedDrugKey] = useState<string | null>(null);

  // 식약처 실시간 검색 + 자동완성 상태 (약 정보 탭)
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<DrugInfo[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [searchDone, setSearchDone] = useState(false);
  const [searchSuggestions, setSearchSuggestions] = useState<DrugSuggestion[]>([]);
  const [searchSuggestLoading, setSearchSuggestLoading] = useState(false);
  const [searchSuggestOpen, setSearchSuggestOpen] = useState(false);
  const searchSuggestTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchSuggestSeqRef = useRef(0);

  const triggerSearchSuggest = (text: string) => {
    const q = text.trim();
    if (searchSuggestTimerRef.current) clearTimeout(searchSuggestTimerRef.current);
    if (q.length < 1) {
      setSearchSuggestions([]);
      setSearchSuggestOpen(false);
      setSearchSuggestLoading(false);
      return;
    }
    setSearchSuggestOpen(true);
    setSearchSuggestLoading(true);
    const seq = ++searchSuggestSeqRef.current;
    searchSuggestTimerRef.current = setTimeout(async () => {
      try {
        const items = await suggestDrugs(q);
        if (searchSuggestSeqRef.current !== seq) return;
        setSearchSuggestions(items ?? []);
      } catch {
        if (searchSuggestSeqRef.current !== seq) return;
        setSearchSuggestions([]);
      } finally {
        if (searchSuggestSeqRef.current === seq) {
          setSearchSuggestLoading(false);
        }
      }
    }, 240);
  };

  useEffect(() => {
    return () => {
      if (searchSuggestTimerRef.current) clearTimeout(searchSuggestTimerRef.current);
      if (editSuggestTimerRef.current) clearTimeout(editSuggestTimerRef.current);
    };
  }, []);

  // 식약처 의약품 상세 모달
  const [detailModal, setDetailModal] = useState<{
    name?: string;
    info: DrugInfo | null;
    allowAdd?: boolean;
  } | null>(null);

  const runSearch = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? searchQuery).trim();
    setSearchSuggestOpen(false);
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
      const [me, medList, monthLogs, memoList] = await Promise.all([
        fetchMe(),
        fetchMedications(),
        fetchMonthLogs(toMonthKey(year, month)),
        fetchMedicationMemos().catch(() => []),
      ]);
      const safeMeds = medList ?? [];
      const safeLogs = monthLogs ?? [];
      setPoints(me.points ?? 0);
      setMeds(safeMeds);
      setLogs(safeLogs);
      setMemos(memoList ?? []);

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
  const nowScheduleItems = useMemo(
    () => schedule.filter((it) => it.status === 'now'),
    [schedule],
  );
  // 같은 시간대의 2개 이상 약은 이미 GroupedDoseCard 안에 일괄 AR 인증이 있으므로,
  // 상단 일괄 인증 배너는 '서로 다른 복용 시간대'의 복용 가능 약이 겹칠 때만 표시
  const nowTimeSlotCount = useMemo(
    () => new Set(nowScheduleItems.map((it) => formatDoseTime(it.medication.dose_time))).size,
    [nowScheduleItems],
  );

  // 같은 복용시간(HH:MM) 묶음 그룹 (2개 이상이면 '아침약/점심약/저녁약' 묶음 카드 + 상세보기)
  const scheduleGroups = useMemo(() => {
    const map = new Map<string, ScheduleItem[]>();
    for (const item of schedule) {
      const t = formatDoseTime(item.medication.dose_time);
      const list = map.get(t);
      if (list) list.push(item);
      else map.set(t, [item]);
    }
    return Array.from(map.entries()).map(([time, items]) => ({
      time,
      periodLabel: getTimePeriodLabel(time),
      items,
    }));
  }, [schedule]);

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
        lastMemo: string | null;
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
          lastMemo: m.last_memo ?? null,
          primaryId: m.medication_id,
        });
      } else {
        existing.items.push(m);
        if (!existing.times.includes(timeLabel)) existing.times.push(timeLabel);
        if (m.start_date && (!existing.startDate || m.start_date < existing.startDate)) {
          existing.startDate = m.start_date;
        }
        if (m.end_date && (!existing.endDate || m.end_date > existing.endDate)) {
          existing.endDate = m.end_date;
        }
        if (
          m.last_log_id &&
          (!existing.lastDosedAt ||
            (m.last_dosed_at && m.last_dosed_at > existing.lastDosedAt))
        ) {
          existing.lastLogId = m.last_log_id;
          existing.lastDosedAt = m.last_dosed_at ?? null;
          existing.lastMemo = m.last_memo ?? null;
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

  const jumpToday = () => {
    const t = new Date();
    setYear(t.getFullYear());
    setMonth(t.getMonth() + 1);
    setSelected(todayKey());
  };

  const openEditModal = (med: MedicationItem) => {
    setEditTarget({ mode: 'single', item: med });
    setEditName(med.drug_name);
    setEditTime(formatDoseTime(med.dose_time));
    setEditStartDate(med.start_date ? med.start_date.slice(0, 10) : todayKey());
    setEditDays(String(diffDaysInclusive(med.start_date, med.end_date)));
    setEditError('');
    setEditSuggestions([]);
    setEditSuggestOpen(false);
  };

  const openGroupEditModal = (periodLabel: string, items: MedicationItem[]) => {
    if (items.length === 0) return;
    const base = items[0];
    setEditTarget({ mode: 'group', periodLabel, items });
    setEditName('');
    setEditTime(formatDoseTime(base.dose_time));
    setEditStartDate(base.start_date ? base.start_date.slice(0, 10) : todayKey());
    setEditDays(String(diffDaysInclusive(base.start_date, base.end_date)));
    setEditError('');
    setEditSuggestions([]);
    setEditSuggestOpen(false);
  };

  const isSlotLockedMissed = (slot: MedicationItem) => {
    const today = todayKey();
    if (slot.end_date && slot.end_date.slice(0, 10) < today) return true;
    if (!isActiveOn(slot, today)) return false;
    const takenToday = Boolean(logsByDay.get(today)?.has(slot.medication_id));
    if (takenToday) return false;
    const nowObj = new Date();
    const nowMin = nowObj.getHours() * 60 + nowObj.getMinutes();
    return nowMin > toMinutes(slot.dose_time) + DOSE_WINDOW_MINUTES;
  };

  const handleSaveEdit = async () => {
    if (!editTarget || editSaving) return;
    const isGroup = editTarget.mode === 'group';
    const name = editName.trim();
    const time = editTime.trim();
    const start = editStartDate.trim();
    const days = Number(editDays);
    if (!isGroup && (!name || name.length > 100)) {
      setEditError('약 이름을 100자 이내로 입력해 주세요.');
      return;
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      setEditError('복용 시간을 HH:MM 형식으로 입력해 주세요. (예: 08:30)');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) {
      setEditError('시작일을 YYYY-MM-DD 형식으로 입력해 주세요.');
      return;
    }
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      setEditError('복용 기간은 1~365일 사이의 숫자로 입력해 주세요.');
      return;
    }

    setEditSaving(true);
    setEditError('');
    try {
      if (isGroup) {
        await Promise.all(
          editTarget.items.map((med) =>
            updateMedication(med.medication_id, {
              drug_name: med.drug_name,
              dose_time: time,
              start_date: start,
              duration_days: days,
            }),
          ),
        );
      } else {
        await updateMedication(editTarget.item.medication_id, {
          drug_name: name,
          dose_time: time,
          start_date: start,
          duration_days: days,
        });
      }
      setEditTarget(null);
      await load();
    } catch (err) {
      setEditError(
        err instanceof ApiError
          ? err.message
          : '복약 일정을 수정하지 못했어요. 다시 시도해 주세요.',
      );
    } finally {
      setEditSaving(false);
    }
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
            onToday={jumpToday}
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

              {nowScheduleItems.length >= 2 && nowTimeSlotCount >= 2 ? (
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: '/medication-scan',
                      params: {
                        ids: nowScheduleItems
                          .map((it) => it.medication.medication_id)
                          .join(','),
                      },
                    })
                  }
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.batchArCard,
                    pressed && { opacity: 0.88 },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.batchArOverline}>
                      한 번에 복용할 약 {nowScheduleItems.length}종 · 최대 +
                      {nowScheduleItems.length * 20}P
                    </Text>
                    <Text style={styles.batchArTitle} numberOfLines={1}>
                      {nowScheduleItems[0].medication.drug_name} 외{' '}
                      {nowScheduleItems.length - 1}종 한 번에 AR 인증
                    </Text>
                    <Text style={styles.batchArSub}>
                      약 {nowScheduleItems.length}알을 한꺼번에 촬영해 개수·모양으로 간편 인증해요
                    </Text>
                  </View>
                  <View style={styles.batchArPill}>
                    <Text style={styles.batchArPillText}>일괄 인증</Text>
                  </View>
                </Pressable>
              ) : null}

              {scheduleGroups.length === 0 ? (
                <View style={styles.emptyDayBox}>
                  <Text style={styles.emptyDayText}>
                    이 날 예정된 복약 일정이 없어요.
                  </Text>
                </View>
              ) : (
                scheduleGroups.map((group) => {
                  if (group.items.length === 1) {
                    const item = group.items[0];
                    return (
                      <DoseCard
                        key={item.medication.medication_id}
                        item={item}
                        onEdit={() => openEditModal(item.medication)}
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
                    );
                  }
                  const expanded = Boolean(expandedSlotTimes[group.time]);
                  return (
                    <GroupedDoseCard
                      key={`group-${group.time}`}
                      time={group.time}
                      periodLabel={group.periodLabel}
                      items={group.items}
                      expanded={expanded}
                      onToggle={() =>
                        setExpandedSlotTimes((prev) => ({
                          ...prev,
                          [group.time]: !prev[group.time],
                        }))
                      }
                      onBatchEdit={() =>
                        openGroupEditModal(
                          group.periodLabel,
                          group.items.map((it) => it.medication),
                        )
                      }
                      onEditItem={(med) => openEditModal(med)}
                      onDeleteItem={(med) =>
                        setDeleteTarget({
                          drugName: med.drug_name,
                          items: [med],
                        })
                      }
                      onOpenInfoItem={(med) =>
                        setDetailModal({
                          name: med.drug_name,
                          info: drugInfos[med.medication_id] ?? null,
                          allowAdd: false,
                        })
                      }
                    />
                  );
                })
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
                onChangeText={(t) => {
                  setSearchQuery(t);
                  triggerSearchSuggest(t);
                }}
                onFocus={() => {
                  if (searchQuery.trim().length >= 1) {
                    triggerSearchSuggest(searchQuery);
                  }
                }}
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

            {searchSuggestOpen &&
            (searchSuggestLoading || searchSuggestions.length > 0) ? (
              <View style={styles.suggestBox}>
                {searchSuggestLoading && searchSuggestions.length === 0 ? (
                  <View style={styles.suggestLoadingRow}>
                    <ActivityIndicator size="small" color={colors.teal} />
                    <Text style={styles.suggestLoadingText}>
                      &apos;{searchQuery.trim()}&apos;로 시작하는 약품 찾는 중...
                    </Text>
                  </View>
                ) : (
                  <ScrollView
                    nestedScrollEnabled
                    keyboardShouldPersistTaps="handled"
                    style={styles.suggestScroll}
                  >
                    {searchSuggestions.map((item, sIdx) => (
                      <Pressable
                        key={`${item.item_name ?? 'ms'}-${sIdx}`}
                        onPress={() => {
                          const picked = item.item_name ?? '';
                          setSearchQuery(picked);
                          setSearchSuggestOpen(false);
                          void runSearch(picked);
                        }}
                        style={({ pressed }) => [
                          styles.suggestRow,
                          sIdx > 0 && styles.suggestRowBorder,
                          pressed && { backgroundColor: '#F1F5F9' },
                        ]}
                        accessibilityRole="button"
                      >
                        {item.item_image ? (
                          <Image
                            source={{ uri: item.item_image }}
                            style={styles.suggestImg}
                            contentFit="contain"
                          />
                        ) : (
                          <View style={styles.suggestImgFallback}>
                            <Text style={{ fontSize: 13 }}>💊</Text>
                          </View>
                        )}
                        <View style={{ flex: 1 }}>
                          <Text style={styles.suggestName} numberOfLines={1}>
                            {item.item_name}
                          </Text>
                          <Text style={styles.suggestMeta} numberOfLines={1}>
                            {[item.etc_otc, item.entp_name]
                              .filter(Boolean)
                              .join(' · ')}
                          </Text>
                        </View>
                        <Text style={styles.suggestPick}>검색 ›</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                )}
              </View>
            ) : null}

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
                          {summarizeDrugText(item.efcy, 65)}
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
                              식약처 의약품 DB에서 이 약의 상세 정보를 찾지
                              못했어요. 위 의약품 검색에서 정식 약품명으로
                              찾아보실 수 있어요.
                            </Text>
                          </View>
                        )}

                        {/* 개별 복용 일정 관리 (수정 · 삭제) */}
                        <View style={styles.slotListBox}>
                          <Text style={styles.slotListTitle}>
                            등록된 복용 일정 ({group.items.length}건)
                          </Text>
                          {group.items.map((slot) => {
                            const lockedMissed = isSlotLockedMissed(slot);
                            return (
                              <View key={slot.medication_id} style={styles.slotRow}>
                                <View style={{ flex: 1 }}>
                                  <Text style={styles.slotTime}>
                                    {formatDoseTime(slot.dose_time)} 복용
                                  </Text>
                                  <Text style={styles.slotPeriod}>
                                    {slot.start_date && slot.end_date
                                      ? `${slot.start_date.slice(0, 10)} ~ ${slot.end_date.slice(0, 10)}`
                                      : '상시 복용'}
                                    {lockedMissed ? ' · 미복용 경과' : ''}
                                  </Text>
                                </View>
                                {!lockedMissed ? (
                                  <Pressable
                                    onPress={() => openEditModal(slot)}
                                    style={styles.slotActionBtn}
                                    accessibilityRole="button"
                                  >
                                    <Text style={styles.slotEditText}>수정</Text>
                                  </Pressable>
                                ) : null}
                                <Pressable
                                  onPress={() =>
                                    setDeleteTarget({
                                      drugName: slot.drug_name,
                                      items: [slot],
                                    })
                                  }
                                  style={[styles.slotActionBtn, styles.slotDeleteBtn]}
                                  accessibilityRole="button"
                                >
                                  <Text style={styles.slotDeleteText}>삭제</Text>
                                </Pressable>
                              </View>
                            );
                          })}
                        </View>

                        {/* 내가 기록한 부작용 · 불편 증상 메모 내역 (#10) */}
                        {(() => {
                          const drugMemos = memos.filter(
                            (mm) => mm.drug_name.trim() === group.key,
                          );
                          if (drugMemos.length === 0) return null;
                          return (
                            <View style={styles.memoHistoryBox}>
                              <Text style={styles.memoHistoryTitle}>
                                📝 기록한 부작용 · 증상 메모 ({drugMemos.length}건)
                              </Text>
                              {drugMemos.map((mm) => (
                                <Pressable
                                  key={mm.med_log_id}
                                  onPress={() =>
                                    router.push({
                                      pathname: '/medication-memo',
                                      params: {
                                        logId: String(mm.med_log_id),
                                        name: mm.drug_name,
                                        at: mm.dosed_at,
                                        memo: mm.discomfort_memo,
                                      },
                                    })
                                  }
                                  accessibilityRole="button"
                                  style={({ pressed }) => [
                                    styles.memoHistoryItem,
                                    pressed && { opacity: 0.8 },
                                  ]}
                                >
                                  <View style={styles.memoHistoryHead}>
                                    <Text style={styles.memoHistoryDate}>
                                      {mm.dosed_at.slice(0, 16)} 복용
                                    </Text>
                                    <Text style={styles.memoHistoryEdit}>수정 ›</Text>
                                  </View>
                                  <Text style={styles.memoHistoryBody}>
                                    {mm.discomfort_memo}
                                  </Text>
                                </Pressable>
                              ))}
                            </View>
                          );
                        })()}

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
                                memo: group.lastMemo ?? '',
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
                            {group.lastMemo
                              ? '최근 복약 부작용 · 증상 메모 수정하기'
                              : '내 부작용 · 불편 증상 기록하기'}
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

      {/* 복약 일정 수정 모달 */}
      <Modal
        visible={editTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!editSaving) setEditTarget(null);
        }}
        statusBarTranslucent
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => {
              if (!editSaving) setEditTarget(null);
            }}
          />
          <View style={styles.editModalCard}>
            <Text style={styles.editModalTitle}>
              {editTarget?.mode === 'group'
                ? `${editTarget.periodLabel} 일괄 수정 (${editTarget.items.length}종)`
                : '복약 일정 수정'}
            </Text>
            <Text style={styles.editModalSub}>
              {editTarget?.mode === 'group'
                ? '함께 복용하는 약들의 복용 시간과 기간을 한 번에 수정할 수 있어요.'
                : '약 이름, 복용 시간, 기간을 수정할 수 있어요.'}
            </Text>

            {editTarget?.mode === 'group' ? (
              <View style={styles.groupEditListBox}>
                <Text style={styles.groupEditListTitle}>
                  함께 수정되는 약 ({editTarget.items.length}종)
                </Text>
                {editTarget.items.map((med) => (
                  <Text
                    key={med.medication_id}
                    style={styles.groupEditListItem}
                    numberOfLines={1}
                  >
                    • {med.drug_name}
                  </Text>
                ))}
              </View>
            ) : (
              <>
                <Text style={styles.editLabel}>약 이름</Text>
                <TextInput
                  value={editName}
                  onChangeText={(t) => {
                    setEditName(t);
                    triggerEditSuggest(t);
                  }}
                  onFocus={() => {
                    if (editName.trim().length >= 1) {
                      triggerEditSuggest(editName);
                    }
                  }}
                  placeholder="예: 타이레놀, 노바스크정 5mg"
                  placeholderTextColor={colors.muted}
                  maxLength={100}
                  style={styles.editInput}
                />
                {editSuggestOpen &&
                (editSuggestLoading || editSuggestions.length > 0) ? (
                  <View style={styles.suggestBox}>
                    {editSuggestLoading && editSuggestions.length === 0 ? (
                      <View style={styles.suggestLoadingRow}>
                        <ActivityIndicator size="small" color={colors.teal} />
                        <Text style={styles.suggestLoadingText}>
                          &apos;{editName.trim()}&apos;로 시작하는 약품 찾는 중...
                        </Text>
                      </View>
                    ) : (
                      <ScrollView
                        nestedScrollEnabled
                        keyboardShouldPersistTaps="handled"
                        style={styles.suggestScroll}
                      >
                        {editSuggestions.map((item, sIdx) => (
                          <Pressable
                            key={`${item.item_name ?? 'es'}-${sIdx}`}
                            onPress={() => {
                              setEditName(item.item_name ?? editName);
                              setEditSuggestOpen(false);
                              setEditSuggestions([]);
                            }}
                            style={({ pressed }) => [
                              styles.suggestRow,
                              sIdx > 0 && styles.suggestRowBorder,
                              pressed && { backgroundColor: '#F1F5F9' },
                            ]}
                            accessibilityRole="button"
                          >
                            {item.item_image ? (
                              <Image
                                source={{ uri: item.item_image }}
                                style={styles.suggestImg}
                                contentFit="contain"
                              />
                            ) : (
                              <View style={styles.suggestImgFallback}>
                                <Text style={{ fontSize: 13 }}>💊</Text>
                              </View>
                            )}
                            <View style={{ flex: 1 }}>
                              <Text style={styles.suggestName} numberOfLines={1}>
                                {item.item_name}
                              </Text>
                              <Text style={styles.suggestMeta} numberOfLines={1}>
                                {[item.etc_otc, item.entp_name]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </Text>
                            </View>
                            <Text style={styles.suggestPick}>선택</Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                    )}
                  </View>
                ) : null}
              </>
            )}

            <View style={styles.editTwoCol}>
              <View style={{ flex: 1 }}>
                <Text style={styles.editLabel}>복용 시간</Text>
                <Pressable
                  onPress={() => setEditTimePickerOpen(true)}
                  accessibilityRole="button"
                  style={styles.editTimeBtn}
                >
                  <Text style={styles.editTimeText}>
                    🕐 {editTime || '08:00'}
                  </Text>
                  <Text style={styles.editTimeChev}>▾</Text>
                </Pressable>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.editLabel}>복용 기간 (일)</Text>
                <TextInput
                  value={editDays}
                  onChangeText={(t) => setEditDays(t.replace(/\D/g, '').slice(0, 3))}
                  placeholder="7"
                  placeholderTextColor={colors.muted}
                  keyboardType="number-pad"
                  maxLength={3}
                  style={styles.editInput}
                />
              </View>
            </View>

            <Text style={styles.editLabel}>복용 시작일 (YYYY-MM-DD)</Text>
            <TextInput
              value={editStartDate}
              onChangeText={(t) => setEditStartDate(maskDateInput(t))}
              placeholder="2026-12-03"
              placeholderTextColor={colors.muted}
              keyboardType="number-pad"
              maxLength={10}
              style={styles.editInput}
            />

            {editError ? (
              <Text style={styles.editErrorText}>⚠ {editError}</Text>
            ) : null}

            <View style={[styles.modalActions, { marginTop: 18 }]}>
              <Pressable
                onPress={() => setEditTarget(null)}
                disabled={editSaving}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.modalCancelBtn,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={styles.modalCancelText}>취소</Text>
              </Pressable>
              <Pressable
                onPress={handleSaveEdit}
                disabled={editSaving}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.editSaveBtn,
                  (pressed || editSaving) && { opacity: 0.85 },
                ]}
              >
                {editSaving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.editSaveText}>
                    {editTarget?.mode === 'group'
                      ? `${editTarget.items.length}종 한 번에 저장`
                      : '저장하기'}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* 일정 수정용 시/분 스크롤 피커 */}
      <TimePickerModal
        visible={editTimePickerOpen}
        value={editTime || '08:00'}
        title="복용 시간 변경"
        onClose={() => setEditTimePickerOpen(false)}
        onConfirm={(hhmm) => {
          setEditTime(hhmm);
          setEditTimePickerOpen(false);
        }}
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

function GroupedDoseCard({
  time,
  periodLabel,
  items,
  expanded,
  onToggle,
  onBatchEdit,
  onEditItem,
  onDeleteItem,
  onOpenInfoItem,
}: {
  time: string;
  periodLabel: string;
  items: ScheduleItem[];
  expanded: boolean;
  onToggle: () => void;
  onBatchEdit: () => void;
  onEditItem: (med: MedicationItem) => void;
  onDeleteItem: (med: MedicationItem) => void;
  onOpenInfoItem: (med: MedicationItem) => void;
}) {
  const takenCount = items.filter((i) => i.status === 'taken').length;
  const nowItems = items.filter((i) => i.status === 'now');
  const missedCount = items.filter((i) => i.status === 'missed').length;
  const allTaken = takenCount === items.length;
  const hasNow = nowItems.length > 0;
  // 미복용으로 넘어간 약이 없는 경우에만 일괄 수정 허용
  const canBatchEdit = missedCount === 0;

  const statusText = allTaken
    ? `복용 완료 (${takenCount}/${items.length}종 · +${takenCount * 20}P)`
    : hasNow
      ? takenCount > 0
        ? `지금 복용 시간 · ${items.length - takenCount}종 남음`
        : '지금 복용할 시간이에요'
      : missedCount > 0
        ? takenCount > 0
          ? `일부 복용 (${takenCount}/${items.length}종)`
          : '미복용'
        : '복용 예정';

  const statusColor = allTaken
    ? '#14806C'
    : hasNow
      ? medColors.orange
      : missedCount > 0
        ? colors.error
        : colors.muted;

  return (
    <View style={[styles.doseCard, hasNow && styles.doseCardNow]}>
      <View style={styles.doseTopRow}>
        <Text
          style={[
            styles.doseTime,
            hasNow && { color: colors.tealDark, fontWeight: '800' },
          ]}
        >
          {time}
        </Text>

        <Pressable
          style={{ flex: 1 }}
          onPress={onToggle}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
        >
          <View style={styles.groupTitleRow}>
            <Text style={styles.doseName}>{periodLabel}</Text>
            <View style={styles.groupCountChip}>
              <Text style={styles.groupCountText}>{items.length}종</Text>
            </View>
          </View>
          <Text style={[styles.doseStatus, { color: statusColor }]}>
            {statusText}
          </Text>
        </Pressable>

        {hasNow ? (
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/medication-scan',
                params:
                  nowItems.length > 1
                    ? { ids: nowItems.map((i) => i.medication.medication_id).join(',') }
                    : { id: String(nowItems[0].medication.medication_id) },
              })
            }
            accessibilityRole="button"
            accessibilityLabel={`${periodLabel} AR 인증`}
            style={styles.arBtn}
          >
            <Text style={styles.arBtnText}>AR 인증</Text>
          </Pressable>
        ) : (
          <View style={styles.tagBtn}>
            <Text style={styles.tagBtnText}>
              {allTaken ? '인증됨' : missedCount > 0 ? '미복용' : '알림 대기'}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.doseActionsRow}>
        <Pressable
          onPress={onToggle}
          accessibilityRole="button"
          style={[styles.doseActionBtn, styles.groupDetailBtn]}
        >
          <Text style={styles.groupDetailBtnText}>
            {expanded ? '상세 접기 ▴' : `상세보기 (${items.length}종) ▾`}
          </Text>
        </Pressable>
        {canBatchEdit ? (
          <Pressable
            onPress={onBatchEdit}
            accessibilityRole="button"
            style={styles.doseActionBtn}
          >
            <Text style={styles.doseActionText}>일괄 수정</Text>
          </Pressable>
        ) : null}
      </View>

      {expanded ? (
        <View style={styles.groupExpandedList}>
          {items.map((it) => {
            const st =
              it.status === 'taken'
                ? '완료'
                : it.status === 'now'
                  ? '복용 가능'
                  : it.status === 'missed'
                    ? '미복용'
                    : '예정';
            const stColor =
              it.status === 'taken'
                ? '#14806C'
                : it.status === 'now'
                  ? medColors.orange
                  : it.status === 'missed'
                    ? colors.error
                    : colors.muted;
            return (
              <View key={it.medication.medication_id} style={styles.groupSubRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.groupSubName} numberOfLines={2}>
                    • {it.medication.drug_name}
                  </Text>
                  <Text style={[styles.groupSubStatus, { color: stColor }]}>
                    {st}
                  </Text>
                </View>
                <Pressable
                  onPress={() => onOpenInfoItem(it.medication)}
                  style={styles.slotActionBtn}
                  accessibilityRole="button"
                >
                  <Text style={styles.slotEditText}>정보</Text>
                </Pressable>
                {it.status !== 'missed' ? (
                  <Pressable
                    onPress={() => onEditItem(it.medication)}
                    style={styles.slotActionBtn}
                    accessibilityRole="button"
                  >
                    <Text style={styles.slotEditText}>수정</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => onDeleteItem(it.medication)}
                  style={[styles.slotActionBtn, styles.slotDeleteBtn]}
                  accessibilityRole="button"
                >
                  <Text style={styles.slotDeleteText}>삭제</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

function DoseCard({
  item,
  onEdit,
  onDelete,
  onOpenInfo,
}: {
  item: ScheduleItem;
  onEdit: () => void;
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
      <View style={styles.doseTopRow}>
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
        ) : (
          <View style={styles.tagBtn}>
            <Text style={styles.tagBtnText}>
              {status === 'taken'
                ? '인증됨'
                : status === 'upcoming'
                  ? '알림 대기'
                  : '미복용'}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.doseActionsRow}>
        <Pressable
          onPress={onOpenInfo}
          accessibilityRole="button"
          style={styles.doseActionBtn}
        >
          <Text style={styles.doseActionText}>약 정보</Text>
        </Pressable>
        {status !== 'missed' ? (
          <Pressable
            onPress={onEdit}
            accessibilityRole="button"
            style={styles.doseActionBtn}
          >
            <Text style={styles.doseActionText}>일정 수정</Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={onDelete}
          accessibilityRole="button"
          style={[styles.doseActionBtn, styles.doseDeleteBtn]}
        >
          <Text style={styles.doseDeleteText}>삭제</Text>
        </Pressable>
      </View>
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
  batchArCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 15,
    borderRadius: 18,
    backgroundColor: '#0F766E',
    marginBottom: 12,
  },
  batchArOverline: {
    fontSize: 11,
    fontWeight: '700',
    color: '#99F6E4',
    marginBottom: 3,
  },
  batchArTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  batchArSub: {
    marginTop: 3,
    fontSize: 12,
    color: '#CCFBF1',
    lineHeight: 16,
  },
  batchArPill: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
  },
  batchArPillText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F766E',
  },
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
    marginBottom: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: medColors.cardLine,
    backgroundColor: medColors.cardBg,
    gap: 10,
  },
  doseTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  doseActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(148, 163, 184, 0.2)',
  },
  doseActionBtn: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  doseActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  doseDeleteBtn: {
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
  },
  doseDeleteText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.error,
  },
  slotListBox: {
    marginTop: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  slotListTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#475569',
  },
  slotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EEF2F6',
  },
  slotTime: { fontSize: 13, fontWeight: '800', color: '#0F172A' },
  slotPeriod: { fontSize: 11, color: '#64748B', marginTop: 1 },
  slotActionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  slotEditText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  slotDeleteBtn: { backgroundColor: '#FEF2F2' },
  slotDeleteText: { fontSize: 12, fontWeight: '700', color: colors.error },
  editModalCard: {
    width: '100%',
    maxWidth: 356,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 20,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 16,
  },
  editModalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  editModalSub: {
    fontSize: 12,
    color: '#64748B',
    marginBottom: 14,
  },
  editLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginTop: 10,
    marginBottom: 6,
  },
  editInput: {
    height: 44,
    minWidth: 0,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  editTwoCol: { flexDirection: 'row', gap: 10 },
  editErrorText: {
    marginTop: 10,
    fontSize: 12,
    fontWeight: '600',
    color: colors.error,
  },
  editSaveBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#1E9886',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editSaveText: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },
  editTimeBtn: {
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1E9886',
    backgroundColor: '#EEFBF7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  editTimeText: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  editTimeChev: { fontSize: 12, color: '#0F766E' },
  groupTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  groupCountChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: '#E6F7F2',
  },
  groupCountText: { fontSize: 11, fontWeight: '800', color: colors.tealDark },
  groupDetailBtn: {
    borderColor: '#99E2D0',
    backgroundColor: '#EEFBF7',
  },
  groupDetailBtnText: { fontSize: 12, fontWeight: '800', color: colors.tealDark },
  groupExpandedList: {
    marginTop: 2,
    gap: 6,
  },
  groupSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  groupSubName: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  groupSubStatus: { marginTop: 2, fontSize: 11, fontWeight: '700' },
  suggestBox: {
    marginTop: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  suggestScroll: { maxHeight: 220 },
  suggestLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
  suggestLoadingText: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  suggestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  suggestRowBorder: { borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  suggestImg: { width: 32, height: 32, borderRadius: 6, backgroundColor: '#F8FAFC' },
  suggestImgFallback: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: '#E6F7F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  suggestName: { fontSize: 13, fontWeight: '800', color: '#0F172A' },
  suggestMeta: { marginTop: 1, fontSize: 11, color: '#64748B' },
  suggestPick: { fontSize: 12, fontWeight: '800', color: colors.tealDark },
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
  memoHistoryBox: {
    marginTop: 10,
    backgroundColor: '#FFFBEB',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#FDE68A',
    padding: 14,
    gap: 8,
  },
  memoHistoryTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#92400E',
  },
  memoHistoryItem: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FEF3C7',
    padding: 11,
    gap: 4,
  },
  memoHistoryHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  memoHistoryDate: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400E',
  },
  memoHistoryEdit: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.tealDark,
  },
  memoHistoryBody: {
    fontSize: 13,
    lineHeight: 19,
    color: '#1E293B',
  },
  groupEditListBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#CCFBF1',
    gap: 4,
  },
  groupEditListTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.tealDark,
    marginBottom: 2,
  },
  groupEditListItem: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
});
