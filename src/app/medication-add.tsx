import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
} from 'expo-camera';
import {
  BackHeader,
  ErrorText,
  FieldLabel,
  Input,
  PrimaryButton,
  Screen,
} from '@/components/ui';
import { colors, sizes } from '@/constants/theme';
import { ApiError } from '@/lib/api';
import { confirmDialog } from '@/lib/format';
import {
  checkDrugAllergy,
  createMedication,
  fetchMe,
  requestOcr,
  requestQr,
  searchDrugs,
  suggestDrugs,
} from '@/features/medication/api';
import {
  DOSE_WINDOW_MINUTES,
  addDaysKey,
  formatShortDate,
  toMinutes,
  todayKey,
} from '@/features/medication/schedule';
import { TimePickerModal } from '@/features/medication/TimePickerModal';
import { pickImageBase64 } from '@/features/insurance/components';
import type { DrugInfo, DrugSuggestion, RegMethod } from '@/features/medication/types';

type Step = 'choose' | 'photo' | 'qr' | 'form';

interface Entry {
  key: number;
  name: string;
  days: string;
  count: string;
  times: string[];
  method: RegMethod;
}

const MAX_DAYS = 365;
const MAX_COUNT = 6;
const ALLERGY_IGNORE = new Set(['없음', '없어요', '무', '해당없음', '특이사항없음', 'none', 'no', '-']);
const ALLERGY_SYNONYM_GROUPS = [
  ['페니실린', 'penicillin', '아목시실린', 'amoxicillin', '암피실린', '오구멘틴', '클라불란산', '아모크라'],
  ['세팔로스포린', '세파', '세파클러', '세픽심', '세프트리악손', '세파드록실', '세파렉신'],
  ['아스피린', 'aspirin', '아세틸살리실산', '아스트릭스'],
  ['소염진통제', 'nsaid', '이부프로펜', '나프록센', '덱시부프로펜', '케토프로펜', '디클로페낙', '록소프로펜', '애드빌', '이지엔', '탁센', '부루펜'],
  ['아세트아미노펜', 'acetaminophen', '타이레놀', '게보린', '펜잘'],
  ['설파', '설폰아미드', 'sulfa', '설파메톡사졸', '박트림', '설파살라진'],
  ['암로디핀', 'amlodipine', '노바스크', '아모디핀', '아모잘탄', '트윈스타', '엑스포지'],
  ['메트포르민', 'metformin', '글루코파지', '다이아벡스', '자누메트'],
  ['아토르바스타틴', 'atorvastatin', '리피토', '스타틴'],
];

function parseAllergyTokens(raw?: string | null): string[] {
  const s = String(raw ?? '').trim();
  if (!s) return [];
  return s
    .split(/[,/·;\n]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !ALLERGY_IGNORE.has(t.toLowerCase()));
}

function matchAllergyTokens(tokens: string[], text: string): string[] {
  const hay = text.toLowerCase();
  if (!hay || tokens.length === 0) return [];
  const hits: string[] = [];
  for (const token of tokens) {
    const lower = token.toLowerCase();
    const expanded = new Set<string>([lower]);
    for (const grp of ALLERGY_SYNONYM_GROUPS) {
      if (grp.some((g) => lower.includes(g.toLowerCase()) || g.toLowerCase().includes(lower))) {
        grp.forEach((g) => expanded.add(g.toLowerCase()));
      }
    }
    if (Array.from(expanded).some((t) => t.length >= 2 && hay.includes(t))) {
      hits.push(token);
    }
  }
  return hits;
}
const parseCount = (v: string) => (/^\d$/.test(v) ? Number(v) : NaN);
const isCount = (v: string) => {
  const n = parseCount(v);
  return n >= 1 && n <= MAX_COUNT;
};
const resizeTimes = (times: string[], count: number) =>
  Array.from({ length: count }, (_, i) => times[i] ?? '');
const parseDays = (v: string) => (/^\d{1,3}$/.test(v) ? Number(v) : NaN);
const isDays = (v: string) => {
  const n = parseDays(v);
  return Number.isInteger(n) && n >= 1 && n <= MAX_DAYS;
};
const isDateKey = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

const maskTime = (text: string) => {
  const d = text.replace(/\D/g, '').slice(0, 4);
  return d.length <= 2 ? d : `${d.slice(0, 2)}:${d.slice(2)}`;
};
const isTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

const METHODS: { key: RegMethod; step: Step; title: string; sub: string }[] = [
  {
    key: 'MANUAL',
    step: 'form',
    title: '직접 입력하기',
    sub: '약 이름과 복용 시간을 직접 적어요',
  },
  {
    key: 'OCR',
    step: 'photo',
    title: '처방전 · 약봉투 사진 찍기',
    sub: '사진에서 약 이름을 읽어와요',
  },
  {
    key: 'QR',
    step: 'qr',
    title: 'QR 코드 인식하기',
    sub: '처방전 · 약봉투의 QR 코드를 비춰요',
  },
];

export default function MedicationAdd() {
  const { date, drugName } = useLocalSearchParams<{
    date?: string;
    drugName?: string;
  }>();
  const dateStr = Array.isArray(date) ? date[0] : date;
  const initialDrugName = (
    Array.isArray(drugName) ? drugName[0] : drugName
  )?.trim();
  const fromDate = isDateKey(dateStr);
  const startDate = fromDate ? dateStr : todayKey();
  const defaultDays = fromDate ? '1' : '';

  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const scanningRef = useRef(false);

  const [step, setStep] = useState<Step>(initialDrugName ? 'form' : 'choose');
  const [method, setMethod] = useState<RegMethod>('MANUAL');
  const [busy, setBusy] = useState(false);

  const nextKey = useRef(1);
  const newEntry = (name = '', regMethod: RegMethod = 'MANUAL'): Entry => ({
    key: nextKey.current++,
    name,
    days: defaultDays,
    count: '1',
    times: [''],
    method: regMethod,
  });
  const [entries, setEntries] = useState<Entry[]>(() => [
    newEntry(initialDrugName || '', 'MANUAL'),
  ]);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [userAllergyRaw, setUserAllergyRaw] = useState<string | null>(null);
  const [entryIngredients, setEntryIngredients] = useState<Record<number, string>>({});

  useEffect(() => {
    fetchMe()
      .then((me) => setUserAllergyRaw(me.allergy ?? null))
      .catch(() => {});
  }, []);

  const userAllergyTokens = useMemo(
    () => parseAllergyTokens(userAllergyRaw),
    [userAllergyRaw],
  );

  // 식약처 약품 검색 모달 상태
  const [searchTargetKey, setSearchTargetKey] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<DrugInfo[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [searchDone, setSearchDone] = useState(false);

  // 약 이름 입력 실시간 자동완성 상태 ("타" -> "타"로 시작하는 약품 하단 표시)
  const [activeSuggestKey, setActiveSuggestKey] = useState<number | null>(null);
  const [suggestions, setSuggestions] = useState<DrugSuggestion[]>([]);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const suggestTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggestReqSeqRef = useRef(0);

  // 시/분 스크롤 타임피커 모달 상태
  const [timePickerTarget, setTimePickerTarget] = useState<{
    entryKey: number;
    timeIndex: number;
    value: string;
  } | null>(null);

  const triggerSuggest = (entryKey: number, text: string) => {
    const q = text.trim();
    if (suggestTimerRef.current) clearTimeout(suggestTimerRef.current);
    if (q.length < 1) {
      setActiveSuggestKey(null);
      setSuggestions([]);
      setSuggestLoading(false);
      return;
    }
    setActiveSuggestKey(entryKey);
    setSuggestLoading(true);
    const reqSeq = ++suggestReqSeqRef.current;
    suggestTimerRef.current = setTimeout(async () => {
      try {
        const items = await suggestDrugs(q);
        if (suggestReqSeqRef.current !== reqSeq) return;
        setSuggestions(items ?? []);
      } catch {
        if (suggestReqSeqRef.current !== reqSeq) return;
        setSuggestions([]);
      } finally {
        if (suggestReqSeqRef.current === reqSeq) {
          setSuggestLoading(false);
        }
      }
    }, 240);
  };

  useEffect(() => {
    return () => {
      if (suggestTimerRef.current) clearTimeout(suggestTimerRef.current);
    };
  }, []);

  const pickSuggestion = (entryKey: number, item: DrugSuggestion) => {
    if (item.item_name) {
      updateEntry(entryKey, { name: item.item_name.slice(0, 100) });
      if (item.ingredients) {
        setEntryIngredients((prev) => ({ ...prev, [entryKey]: item.ingredients! }));
      }
    }
    setActiveSuggestKey(null);
    setSuggestions([]);
  };

  const openDrugSearch = (entry: Entry) => {
    setSearchTargetKey(entry.key);
    setSearchQuery(entry.name.trim());
    setSearchResults([]);
    setSearchError('');
    setSearchDone(false);
    if (entry.name.trim().length >= 1) {
      void runDrugSearch(entry.name.trim());
    }
  };

  const runDrugSearch = async (overrideQuery?: string) => {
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
          : '식약처 약품 검색에 실패했어요. 잠시 후 다시 시도해 주세요.',
      );
    } finally {
      setSearching(false);
    }
  };

  const selectSearchedDrug = (item: DrugInfo) => {
    if (searchTargetKey !== null && item.item_name) {
      updateEntry(searchTargetKey, { name: item.item_name.slice(0, 100) });
      const ingrText = [item.ingredients, item.atpn_warn].filter(Boolean).join(' ');
      if (ingrText) {
        setEntryIngredients((prev) => ({ ...prev, [searchTargetKey]: ingrText }));
      }
    }
    setSearchTargetKey(null);
  };

  const nameErrorOf = (e: Entry) =>
    touched && !e.name.trim() ? '약 이름을 입력해 주세요.' : undefined;
  const timeErrorOf = (e: Entry) =>
    touched && !e.times.every(isTime)
      ? '복용 시간을 모두 HH:MM 형식으로 입력해 주세요. (예: 08:00)'
      : undefined;
  const daysErrorOf = (e: Entry) =>
    touched && !isDays(e.days)
      ? `기간을 1~${MAX_DAYS}일로 입력해 주세요.`
      : undefined;
  const countErrorOf = (e: Entry) =>
    touched && !isCount(e.count)
      ? `1일 복용 횟수를 1~${MAX_COUNT}회로 입력해 주세요.`
      : undefined;

  const canSave = entries.every(
    (e) =>
      e.name.trim().length > 0 &&
      e.name.trim().length <= 100 &&
      isDays(e.days) &&
      isCount(e.count) &&
      e.times.length === parseCount(e.count) &&
      e.times.every(isTime),
  );

  const updateEntry = (key: number, patch: Partial<Entry>) =>
    setEntries((list) =>
      list.map((e) => (e.key === key ? { ...e, ...patch } : e)),
    );
  const setCount = (key: number, text: string) =>
    setEntries((list) =>
      list.map((e) => {
        if (e.key !== key) return e;
        const count = text.replace(/\D/g, '').slice(0, 1);
        return isCount(count)
          ? { ...e, count, times: resizeTimes(e.times, parseCount(count)) }
          : { ...e, count };
      }),
    );
  const setTime = (key: number, index: number, text: string) =>
    setEntries((list) =>
      list.map((e) =>
        e.key === key
          ? {
              ...e,
              times: e.times.map((t, i) => (i === index ? maskTime(text) : t)),
            }
          : e,
      ),
    );
  const addEntry = () => setEntries((list) => [...list, newEntry()]);
  const removeEntry = (key: number) =>
    setEntries((list) => list.filter((e) => e.key !== key));

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/medication');
  };

  const handleBack = () => {
    if (step === 'choose') leave();
    else {
      setError('');
      setTouched(false);
      setStep('choose');
    }
  };

  const choose = (m: (typeof METHODS)[number]) => {
    setMethod(m.key);
    setError('');
    setTouched(false);
    setCameraReady(false);
    scanningRef.current = false;
    if (m.key === 'MANUAL') setEntries([newEntry()]);
    setStep(m.step);
  };

  const DEFAULT_TIMES = ['08:00', '12:30', '19:00', '22:00', '10:00', '15:00'];

  const runOcr = async (base64: string) => {
    setError('');
    setBusy(true);
    try {
      const res = await requestOcr(base64);
      const items = res.items && res.items.length > 0
        ? res.items
        : res.drug_name
          ? [{ drug_name: res.drug_name, days: null, count: null }]
          : [];
      if (items.length === 0) {
        setError('사진에서 약 이름을 찾지 못했어요. 다시 촬영해 주세요.');
        return;
      }
      setEntries(
        items.map((it) => {
          const cnt = it.count && it.count >= 1 && it.count <= MAX_COUNT ? it.count : 1;
          return {
            key: nextKey.current++,
            name: it.drug_name,
            days: it.days ? String(it.days) : defaultDays,
            count: String(cnt),
            times: Array.from({ length: cnt }, (_, idx) => DEFAULT_TIMES[idx] ?? '08:00'),
            method: 'OCR',
          };
        }),
      );
      setStep('form');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : '사진을 읽지 못했어요. 다시 촬영해 주세요.',
      );
    } finally {
      setBusy(false);
    }
  };

  const pickPhotoFromLibrary = async () => {
    if (busy) return;
    setError('');
    try {
      const b64 = await pickImageBase64('library');
      if (!b64) return;
      await runOcr(b64);
    } catch {
      setError('앨범에서 사진을 불러오지 못했어요.');
    }
  };

  const capturePhoto = async () => {
    if (!cameraRef.current || !cameraReady || busy) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({
        base64: true,
        quality: 0.5,
      });
      const base64 =
        photo?.base64 ??
        photo?.uri?.replace(/^data:image\/\w+;base64,/, '') ??
        '';
      if (!base64) throw new Error('no image');
      await runOcr(base64);
    } catch {
      setError('사진을 촬영하지 못했어요. 다시 시도해 주세요.');
    }
  };

  const runQr = async (qrData: string) => {
    setError('');
    setBusy(true);
    try {
      const res = await requestQr(qrData);
      setEntries([newEntry(res.drug_name ?? '', 'QR')]);
      setStep('form');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'QR 코드를 읽지 못했어요. 다시 비춰 주세요.',
      );
      setTimeout(() => {
        scanningRef.current = false;
      }, 1500);
    } finally {
      setBusy(false);
    }
  };

  const onQrScanned = ({ data }: BarcodeScanningResult) => {
    if (scanningRef.current || !data) return;
    scanningRef.current = true;
    void runQr(data);
  };

  const save = async () => {
    setTouched(true);
    if (!canSave || saving) return;
    setSaving(true);
    setError('');

    // 알러지 성분 대조 확인 (직접 입력 + 식약처 주성분 DB 검사)
    try {
      const checkRes = await checkDrugAllergy(entries.map((e) => e.name.trim()));
      if (checkRes.warnings.length > 0) {
        const lines = checkRes.warnings.map(
          (w) => `• ${w.drug_name} (등록 알러지: ${w.matched_allergies.join(', ')})`,
        );
        const proceed = await confirmDialog(
          '알러지 성분 주의',
          `등록하신 알러지 성분과 관련된 약물이 포함되어 있어요.\n\n${lines.join('\n')}\n\n복용 전 반드시 의사·약사와 확인해 주세요. 그래도 추가할까요?`,
          '주의하고 추가',
        );
        if (!proceed) {
          setSaving(false);
          return;
        }
      }
    } catch {
      // 서버 알러지 조회 실패 시 클라이언트 로컬 체크 폴백
      const localHits = entries
        .map((e) => ({
          name: e.name.trim(),
          hits: matchAllergyTokens(
            userAllergyTokens,
            `${e.name} ${entryIngredients[e.key] ?? ''}`,
          ),
        }))
        .filter((r) => r.hits.length > 0);
      if (localHits.length > 0) {
        const lines = localHits.map(
          (w) => `• ${w.name} (등록 알러지: ${w.hits.join(', ')})`,
        );
        const proceed = await confirmDialog(
          '알러지 성분 주의',
          `등록하신 알러지 성분과 관련된 약물이 포함되어 있어요.\n\n${lines.join('\n')}\n\n그래도 추가할까요?`,
          '주의하고 추가',
        );
        if (!proceed) {
          setSaving(false);
          return;
        }
      }
    }

    const saved: number[] = [];
    let current: { key: number; savedIdx: number[] } | null = null;
    const today = todayKey();
    const nowObj = new Date();
    const nowMin = nowObj.getHours() * 60 + nowObj.getMinutes();
    const isExpiredToday = (hhmm: string) =>
      toMinutes(hhmm) + DOSE_WINDOW_MINUTES < nowMin;

    try {
      for (const e of entries) {
        current = { key: e.key, savedIdx: [] };
        const totalDays = parseDays(e.days);
        const hasValidSlotToday =
          startDate !== today || e.times.some((t) => !isExpiredToday(t));

        for (const [i, time] of e.times.entries()) {
          const expired = startDate === today && isExpiredToday(time);

          // 1일 등록 시: 오늘 유효한 시간이 하나라도 있으면 이미 2시간 지난 오전 시간은 당일에서 제외
          if (expired && totalDays === 1 && hasValidSlotToday) {
            current.savedIdx.push(i);
            continue;
          }

          // 2일 이상 등록 시: 이미 2시간 지난 시간은 오늘만 빼고 내일~(종료일 동일)로 등록
          // 1일 등록인데 모든 시간이 이미 2시간 지났을 때만 내일 1일로 등록
          const effectiveStartDate = expired ? addDaysKey(startDate, 1) : startDate;
          const effectiveDuration =
            expired && totalDays > 1 ? totalDays - 1 : totalDays;

          await createMedication({
            drug_name: e.name.trim(),
            dose_time: time,
            reg_method: e.method,
            start_date: effectiveStartDate,
            duration_days: effectiveDuration,
          });
          current.savedIdx.push(i);
        }
        saved.push(e.key);
      }
      leave();
    } catch (err) {
      const partial = current;
      setEntries((list) =>
        list
          .filter((e) => !saved.includes(e.key))
          .map((e) => {
            if (!partial || e.key !== partial.key || partial.savedIdx.length === 0)
              return e;
            const times = e.times.filter((_, i) => !partial.savedIdx.includes(i));
            return { ...e, times, count: String(times.length) };
          }),
      );
      const reason =
        err instanceof ApiError
          ? err.message
          : '약을 저장하지 못했어요. 다시 시도해 주세요.';
      setError(
        saved.length > 0
          ? `${saved.length}개는 저장했어요. 남은 약: ${reason}`
          : reason,
      );
    } finally {
      setSaving(false);
    }
  };

  const sub =
    step === 'choose'
      ? '등록할 방법을 골라 주세요'
      : step === 'photo'
        ? '처방전이나 약봉투를 비추고 촬영해 주세요'
        : step === 'qr'
          ? '처방전이나 약봉투의 QR 코드를 비춰 주세요'
          : `${formatShortDate(startDate)}부터 먹을 약의 시간과 기간을 정해 주세요`;

  const cameraBox = (
    <View style={styles.frame}>
      {Platform.OS === 'web' ? (
        <View style={styles.permBox}>
          <Text style={styles.permText}>
            {step === 'qr'
              ? '웹 환경에서는 아래 시연용 버튼으로\nQR 인식을 바로 테스트할 수 있어요.'
              : '웹 환경에서는 아래에서 처방전·약봉투 사진을 선택해\nAI 인식을 사용하거나 시연용 샘플로 테스트할 수 있어요.'}
          </Text>
        </View>
      ) : !permission ? (
        <ActivityIndicator color={colors.teal} />
      ) : !permission.granted ? (
        <View style={styles.permBox}>
          <Text style={styles.permText}>카메라 권한이 필요해요.</Text>
          <PrimaryButton
            label="카메라 권한 허용하기"
            onPress={requestPermission}
          />
        </View>
      ) : step === 'qr' ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={onQrScanned}
        />
      ) : (
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing="back"
          onCameraReady={() => setCameraReady(true)}
        />
      )}
      {busy ? (
        <View style={styles.busy}>
          <ActivityIndicator color={colors.white} />
        </View>
      ) : null}
    </View>
  );

  return (
    <Screen>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <BackHeader title="복용할 약 추가" sub={sub} onBack={handleBack} />

        <ScrollView
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
        >
          {step === 'choose' ? (
            METHODS.map((m) => (
              <Pressable
                key={m.key}
                onPress={() => choose(m)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.method,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={styles.methodTitle}>{m.title}</Text>
                <Text style={styles.methodSub}>{m.sub}</Text>
              </Pressable>
            ))
          ) : step === 'photo' ? (
            <>
              {cameraBox}
              <ErrorText>{error}</ErrorText>
              {Platform.OS !== 'web' && permission?.granted ? (
                <PrimaryButton
                  label="촬영하기"
                  onPress={capturePhoto}
                  disabled={!cameraReady}
                  loading={busy}
                  style={{ marginTop: 16 }}
                />
              ) : null}
              <PrimaryButton
                label="앨범에서 처방전 · 약봉투 선택"
                onPress={pickPhotoFromLibrary}
                loading={busy}
                style={{ marginTop: 12 }}
              />
              <Pressable
                onPress={() => void runOcr('DEMO_OCR_IMAGE_BASE64')}
                disabled={busy}
                accessibilityRole="button"
                style={styles.retake}
              >
                <Text style={styles.retakeText}>시연용 샘플 처방전으로 테스트</Text>
              </Pressable>
            </>
          ) : step === 'qr' ? (
            <>
              {cameraBox}
              <ErrorText>{error}</ErrorText>
              <PrimaryButton
                label="시연용 처방전 QR 인식하기"
                onPress={() =>
                  void runQr(JSON.stringify({ drug_name: '아모디핀정 5mg' }))
                }
                loading={busy}
                style={{ marginTop: 16 }}
              />
            </>
          ) : (
            <>
              {entries.map((entry, index) => (
                <View key={entry.key} style={styles.entry}>
                  <View style={styles.entryHead}>
                    <Text style={styles.entryTitle}>약 {index + 1}</Text>
                    {entries.length > 1 ? (
                      <Pressable
                        onPress={() => removeEntry(entry.key)}
                        accessibilityRole="button"
                        accessibilityLabel={`약 ${index + 1} 삭제`}
                        hitSlop={8}
                        style={styles.remove}
                      >
                        <Text style={styles.removeText}>삭제</Text>
                      </Pressable>
                    ) : null}
                  </View>

                  <View style={styles.field}>
                    <View style={styles.nameLabelRow}>
                      <FieldLabel>약 이름</FieldLabel>
                      <Pressable
                        onPress={() => openDrugSearch(entry)}
                        accessibilityRole="button"
                        style={({ pressed }) => [
                          styles.mfdsBtn,
                          pressed && { opacity: 0.8 },
                        ]}
                      >
                        <Text style={styles.mfdsBtnText}>🔍 식약처 검색</Text>
                      </Pressable>
                    </View>
                    <Input
                      value={entry.name}
                      onChangeText={(t) => {
                        updateEntry(entry.key, { name: t });
                        triggerSuggest(entry.key, t);
                      }}
                      onFocus={() => {
                        if (entry.name.trim().length >= 1) {
                          triggerSuggest(entry.key, entry.name);
                        }
                      }}
                      placeholder="예: 타이레놀, 메트포르민정 500mg"
                      maxLength={100}
                      invalid={!!nameErrorOf(entry)}
                      accessibilityLabel={`약 ${index + 1} 이름`}
                    />
                    {activeSuggestKey === entry.key &&
                    (suggestLoading || suggestions.length > 0) ? (
                      <View style={styles.suggestBox}>
                        {suggestLoading && suggestions.length === 0 ? (
                          <View style={styles.suggestLoadingRow}>
                            <ActivityIndicator size="small" color={colors.teal} />
                            <Text style={styles.suggestLoadingText}>
                              &apos;{entry.name.trim()}&apos;로 시작하는 의약품 찾는 중...
                            </Text>
                          </View>
                        ) : (
                          <ScrollView
                            nestedScrollEnabled
                            keyboardShouldPersistTaps="handled"
                            style={styles.suggestScroll}
                          >
                            {suggestions.map((item, sIdx) => (
                              <Pressable
                                key={`${item.item_name ?? 's'}-${sIdx}`}
                                onPress={() => pickSuggestion(entry.key, item)}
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
                    {(() => {
                      const hits = matchAllergyTokens(
                        userAllergyTokens,
                        `${entry.name} ${entryIngredients[entry.key] ?? ''}`,
                      );
                      if (hits.length === 0) return null;
                      return (
                        <View style={styles.allergyWarnBox}>
                          <Text style={styles.allergyWarnTitle}>
                            ⚠ 알러지 성분 주의 ({hits.join(', ')})
                          </Text>
                          <Text style={styles.allergyWarnText}>
                            응급수첩에 등록된 알러지 성분과 관련이 있는 약품이에요. 복용 전 의사·약사와 꼭 확인해 주세요.
                          </Text>
                        </View>
                      );
                    })()}
                    <ErrorText>{nameErrorOf(entry)}</ErrorText>
                  </View>

                  <View style={styles.timeRow}>
                    <View style={{ flex: 1 }}>
                      <FieldLabel>기간</FieldLabel>
                      <View>
                        <Input
                          value={entry.days}
                          onChangeText={(t) =>
                            updateEntry(entry.key, {
                              days: t.replace(/\D/g, '').slice(0, 3),
                            })
                          }
                          placeholder="7"
                          keyboardType="number-pad"
                          maxLength={3}
                          invalid={!!daysErrorOf(entry)}
                          style={{ paddingRight: 44 }}
                          accessibilityLabel={`약 ${index + 1} 복용 기간`}
                        />
                        <Text style={styles.daysUnit}>일</Text>
                      </View>
                    </View>
                    <View style={{ flex: 1 }}>
                      <FieldLabel>1일 복용 횟수</FieldLabel>
                      <View>
                        <Input
                          value={entry.count}
                          onChangeText={(t) => setCount(entry.key, t)}
                          placeholder="1"
                          keyboardType="number-pad"
                          maxLength={1}
                          invalid={!!countErrorOf(entry)}
                          style={{ paddingRight: 44 }}
                          accessibilityLabel={`약 ${index + 1} 하루 복용 횟수`}
                        />
                        <Text style={styles.daysUnit}>회</Text>
                      </View>
                    </View>
                  </View>
                  <ErrorText>
                    {daysErrorOf(entry) ?? countErrorOf(entry)}
                  </ErrorText>

                  <View style={{ marginTop: 12 }}>
                    <FieldLabel>복용 시간 (눌러서 시·분 선택)</FieldLabel>
                    <View style={styles.timesGrid}>
                      {entry.times.map((time, ti) => {
                        const invalid = touched && !isTime(time);
                        const fallbackDefault =
                          DEFAULT_TIMES[ti] ?? '08:00';
                        return (
                          <Pressable
                            key={ti}
                            onPress={() =>
                              setTimePickerTarget({
                                entryKey: entry.key,
                                timeIndex: ti,
                                value: isTime(time) ? time : fallbackDefault,
                              })
                            }
                            accessibilityRole="button"
                            accessibilityLabel={`약 ${index + 1} ${ti + 1}번째 복용 시간 선택`}
                            style={({ pressed }) => [
                              styles.timePickerBtn,
                              isTime(time) && styles.timePickerBtnFilled,
                              invalid && styles.timePickerBtnInvalid,
                              pressed && { opacity: 0.82 },
                            ]}
                          >
                            <Text style={styles.timePickerIcon}>🕐</Text>
                            <Text
                              style={[
                                styles.timePickerText,
                                !isTime(time) && styles.timePickerPlaceholder,
                              ]}
                            >
                              {isTime(time) ? time : `${ti + 1}회차 선택`}
                            </Text>
                            <Text style={styles.timePickerChev}>▾</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <ErrorText>{timeErrorOf(entry)}</ErrorText>
                  </View>

                  {isDays(entry.days) ? (
                    <Text style={styles.period}>
                      {parseDays(entry.days) === 1
                        ? `${formatShortDate(startDate)} 하루만`
                        : `${formatShortDate(startDate)} ~ ${formatShortDate(
                            addDaysKey(startDate, parseDays(entry.days) - 1),
                          )} (${parseDays(entry.days)}일)`}
                      {isCount(entry.count) ? ` · 1일 ${entry.count}회` : ''}
                    </Text>
                  ) : null}
                  {(() => {
                    const today = todayKey();
                    if (startDate !== today) return null;
                    const nowObj = new Date();
                    const nowMin = nowObj.getHours() * 60 + nowObj.getMinutes();
                    const expiredTimes = entry.times.filter(
                      (t) =>
                        isTime(t) && toMinutes(t) + DOSE_WINDOW_MINUTES < nowMin,
                    );
                    if (expiredTimes.length === 0) return null;
                    const validTimes = entry.times.filter(
                      (t) =>
                        isTime(t) && toMinutes(t) + DOSE_WINDOW_MINUTES >= nowMin,
                    );
                    const totalDays = parseDays(entry.days);
                    if (totalDays === 1 && validTimes.length > 0) {
                      return (
                        <Text style={styles.passedHint}>
                          ℹ 복용 가능 시간(2시간)이 지난 {expiredTimes.join(', ')}은
                          제외하고 오늘 남은 시간({validTimes.join(', ')})만 등록돼요.
                        </Text>
                      );
                    }
                    return (
                      <Text style={styles.passedHint}>
                        ℹ 복용 가능 시간(2시간)이 지난 {expiredTimes.join(', ')}은
                        오늘에서 빼고 내일({formatShortDate(addDaysKey(today, 1))}
                        )부터 등록돼요.
                      </Text>
                    );
                  })()}
                </View>
              ))}

              <Pressable
                onPress={addEntry}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.addRow,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={styles.addRowText}>+ 약 추가</Text>
              </Pressable>

              <ErrorText>{error}</ErrorText>
              <PrimaryButton
                label={
                  entries.length > 1
                    ? `${entries.length}개 저장하기`
                    : '저장하기'
                }
                onPress={save}
                loading={saving}
                style={{ marginTop: 16 }}
              />

              {method !== 'MANUAL' ? (
                <Pressable
                  onPress={() =>
                    choose(METHODS.find((m) => m.key === method)!)
                  }
                  accessibilityRole="button"
                  style={styles.retake}
                >
                  <Text style={styles.retakeText}>
                    {method === 'QR' ? '다시 인식하기' : '다시 촬영하기'}
                  </Text>
                </Pressable>
              ) : null}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* 복용 시간 시/분 스크롤 피커 모달 */}
      <TimePickerModal
        visible={timePickerTarget !== null}
        value={timePickerTarget?.value}
        title={
          timePickerTarget
            ? `${timePickerTarget.timeIndex + 1}회차 복용 시간`
            : '복용 시간 선택'
        }
        onClose={() => setTimePickerTarget(null)}
        onConfirm={(hhmm) => {
          if (timePickerTarget) {
            setTime(timePickerTarget.entryKey, timePickerTarget.timeIndex, hhmm);
          }
          setTimePickerTarget(null);
        }}
      />

      {/* 식약처 e약은요 약품 검색 모달 */}
      <Modal
        visible={searchTargetKey !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSearchTargetKey(null)}
        statusBarTranslucent
      >
        <View style={styles.searchModalRoot}>
          <Pressable
            style={styles.searchModalBackdrop}
            onPress={() => setSearchTargetKey(null)}
          />
          <View style={styles.searchModalCard}>
            <View style={styles.searchModalHeader}>
              <Text style={styles.searchModalTitle}>식약처 의약품 검색</Text>
              <Pressable
                onPress={() => setSearchTargetKey(null)}
                hitSlop={10}
                style={styles.searchCloseBtn}
                accessibilityRole="button"
              >
                <Text style={styles.searchCloseText}>✕</Text>
              </Pressable>
            </View>
            <Text style={styles.searchModalSub}>
              식약처 공식 의약품 DB(e약은요 · 제품 허가정보)에서 정확한 약 이름을 선택해 등록하세요.
            </Text>

            <View style={styles.searchInputRow}>
              <Input
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="약 이름 입력 (예: 타이레놀, 노바스크)"
                returnKeyType="search"
                onSubmitEditing={() => void runDrugSearch()}
                style={styles.searchInput}
              />
              <Pressable
                onPress={() => void runDrugSearch()}
                disabled={searching}
                style={({ pressed }) => [
                  styles.searchRunBtn,
                  (pressed || searching) && { opacity: 0.85 },
                ]}
                accessibilityRole="button"
              >
                {searching ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.searchRunBtnText}>검색</Text>
                )}
              </Pressable>
            </View>

            <View style={styles.quickChipRow}>
              {['타이레놀', '노바스크', '메트포르민', '리피토'].map((kw) => (
                <Pressable
                  key={kw}
                  onPress={() => {
                    setSearchQuery(kw);
                    void runDrugSearch(kw);
                  }}
                  style={styles.quickChip}
                  accessibilityRole="button"
                >
                  <Text style={styles.quickChipText}>{kw}</Text>
                </Pressable>
              ))}
            </View>

            {searchError ? <ErrorText>{searchError}</ErrorText> : null}

            <ScrollView
              style={styles.searchList}
              contentContainerStyle={styles.searchListContent}
              keyboardShouldPersistTaps="handled"
            >
              {searching ? (
                <View style={styles.searchStateBox}>
                  <ActivityIndicator color={colors.teal} />
                  <Text style={styles.searchStateText}>
                    식약처에서 약품을 찾는 중...
                  </Text>
                </View>
              ) : searchResults.length > 0 ? (
                searchResults.map((item, idx) => (
                  <Pressable
                    key={`${item.item_name ?? 'drug'}-${idx}`}
                    onPress={() => selectSearchedDrug(item)}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.searchResultRow,
                      pressed && { opacity: 0.82 },
                    ]}
                  >
                    {item.item_image ? (
                      <Image
                        source={{ uri: item.item_image }}
                        style={styles.searchThumb}
                        contentFit="contain"
                      />
                    ) : (
                      <View style={styles.searchThumbPlaceholder}>
                        <Text style={{ fontSize: 18 }}>💊</Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.searchResultName} numberOfLines={2}>
                        {item.item_name}
                      </Text>
                      {item.entp_name ? (
                        <Text style={styles.searchResultEntp} numberOfLines={1}>
                          {item.entp_name}
                        </Text>
                      ) : null}
                      {item.efcy ? (
                        <Text style={styles.searchResultEfcy} numberOfLines={2}>
                          {item.efcy}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.searchSelectTag}>선택</Text>
                  </Pressable>
                ))
              ) : searchDone ? (
                <View style={styles.searchStateBox}>
                  <Text style={styles.searchStateText}>
                    일치하는 약품을 찾지 못했어요.{'\n'}다른 키워드로 다시
                    검색해 보세요.
                  </Text>
                </View>
              ) : (
                <View style={styles.searchStateBox}>
                  <Text style={styles.searchStateText}>
                    약 이름을 입력하고 검색 버튼을 눌러주세요.
                  </Text>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: sizes.gutter, paddingTop: 12, paddingBottom: 40 },
  field: { marginBottom: 16 },
  entry: {
    marginBottom: 14,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  entryHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  entryTitle: { fontSize: 16, fontWeight: '800', color: colors.tealDark },
  timeRow: { flexDirection: 'row', gap: 10 },
  timesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  timeInput: { width: 96, paddingHorizontal: 0, textAlign: 'center' },
  daysUnit: {
    position: 'absolute',
    right: 18,
    top: 16,
    fontSize: 16,
    fontWeight: '700',
    color: colors.ink3,
  },
  period: {
    marginTop: 8,
    marginLeft: 4,
    fontSize: 14,
    fontWeight: '600',
    color: colors.tealDark,
  },
  remove: {
    minHeight: 40,
    minWidth: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeText: { fontSize: 14, fontWeight: '700', color: colors.error },
  addRow: {
    minHeight: 54,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.teal,
    backgroundColor: colors.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addRowText: { fontSize: 16, fontWeight: '700', color: colors.tealDark },
  method: {
    marginBottom: 14,
    padding: 20,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#d6ece8',
    backgroundColor: colors.tealSoft,
  },
  methodTitle: { fontSize: 17, fontWeight: '800', color: colors.tealDark },
  methodSub: { marginTop: 4, fontSize: 14, color: colors.ink4 },
  frame: {
    aspectRatio: 3 / 4,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.field,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  busy: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  permBox: { padding: 24, gap: 16, alignSelf: 'stretch' },
  permText: {
    fontSize: 15,
    color: colors.ink3,
    textAlign: 'center',
    lineHeight: 22,
  },
  retake: {
    marginTop: 12,
    minHeight: sizes.touch,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retakeText: { fontSize: 15, fontWeight: '700', color: colors.ink4 },
  nameLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  mfdsBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: '#E6F7F2',
    borderWidth: 1,
    borderColor: '#CBECE3',
    marginBottom: 4,
  },
  mfdsBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.tealDark,
  },
  searchModalRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 32,
  },
  searchModalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
  },
  searchModalCard: {
    width: '100%',
    maxWidth: 368,
    maxHeight: '84%',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 18,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 16,
  },
  searchModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  searchModalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  searchCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchCloseText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#475569',
  },
  searchModalSub: {
    marginTop: 4,
    marginBottom: 12,
    fontSize: 13,
    color: '#64748B',
  },
  searchInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    height: 46,
    fontSize: 15,
    paddingHorizontal: 14,
  },
  searchRunBtn: {
    height: 46,
    paddingHorizontal: 16,
    borderRadius: sizes.radius,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchRunBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  quickChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
    marginBottom: 8,
  },
  quickChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
  },
  quickChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  searchList: {
    marginTop: 6,
    maxHeight: 320,
  },
  searchListContent: {
    gap: 8,
    paddingBottom: 6,
  },
  searchStateBox: {
    paddingVertical: 28,
    alignItems: 'center',
    gap: 10,
  },
  searchStateText: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
  },
  searchResultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  searchThumb: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
  },
  searchThumbPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#E6F7F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchResultName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  searchResultEntp: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  searchResultEfcy: {
    marginTop: 3,
    fontSize: 12,
    color: '#475569',
    lineHeight: 16,
  },
  searchSelectTag: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.tealDark,
    backgroundColor: '#E6F7F2',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    overflow: 'hidden',
  },
  allergyWarnBox: {
    marginTop: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    gap: 4,
  },
  allergyWarnTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#B91C1C',
  },
  allergyWarnText: {
    fontSize: 12,
    lineHeight: 17,
    color: '#991B1B',
  },
  passedHint: {
    marginTop: 6,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
    color: '#0F766E',
  },
  timePickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minWidth: 136,
    height: 48,
    paddingHorizontal: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    gap: 6,
  },
  timePickerBtnFilled: {
    borderColor: '#1E9886',
    backgroundColor: '#EEFBF7',
  },
  timePickerBtnInvalid: {
    borderWidth: 1.5,
    borderColor: colors.error,
  },
  timePickerIcon: { fontSize: 14 },
  timePickerText: { fontSize: 16, fontWeight: '800', color: '#0F172A', flex: 1 },
  timePickerPlaceholder: { fontSize: 14, fontWeight: '600', color: colors.muted },
  timePickerChev: { fontSize: 13, color: '#64748B' },
  suggestBox: {
    marginTop: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 4,
  },
  suggestScroll: { maxHeight: 220 },
  suggestLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  suggestLoadingText: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  suggestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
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
  suggestPick: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.tealDark,
    backgroundColor: '#E6F7F2',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
    overflow: 'hidden',
  },
});
