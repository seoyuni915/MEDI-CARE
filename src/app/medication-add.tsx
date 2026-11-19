import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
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
import {
  createMedication,
  requestOcr,
  requestQr,
} from '@/features/medication/api';
import {
  addDaysKey,
  formatShortDate,
  todayKey,
} from '@/features/medication/schedule';
import type { RegMethod } from '@/features/medication/types';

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
  const { date } = useLocalSearchParams<{ date?: string }>();
  const dateStr = Array.isArray(date) ? date[0] : date;
  const fromDate = isDateKey(dateStr);
  const startDate = fromDate ? dateStr : todayKey();
  const defaultDays = fromDate ? '1' : '';

  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const scanningRef = useRef(false);

  const [step, setStep] = useState<Step>('choose');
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
  const [entries, setEntries] = useState<Entry[]>(() => [newEntry()]);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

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

  const runOcr = async (base64: string) => {
    setError('');
    setBusy(true);
    try {
      const res = await requestOcr(base64);
      setEntries([newEntry(res.drug_name ?? '', 'OCR')]);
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
    const saved: number[] = [];
    let current: { key: number; savedIdx: number[] } | null = null;
    try {
      for (const e of entries) {
        current = { key: e.key, savedIdx: [] };
        for (const [i, time] of e.times.entries()) {
          await createMedication({
            drug_name: e.name.trim(),
            dose_time: time,
            reg_method: e.method,
            start_date: startDate,
            duration_days: parseDays(e.days),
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
            웹 환경에서는 아래 시연용 버튼으로{'\n'}
            {step === 'qr' ? 'QR 인식' : '처방전 사진 인식'}을 바로 테스트할 수 있어요.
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
                label="시연용 처방전 사진 인식하기"
                onPress={() => void runOcr('DEMO_OCR_IMAGE_BASE64')}
                loading={busy}
                style={{ marginTop: 12 }}
              />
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
                    <FieldLabel>약 이름</FieldLabel>
                    <Input
                      value={entry.name}
                      onChangeText={(t) => updateEntry(entry.key, { name: t })}
                      placeholder="예: 메트포르민정 500mg"
                      maxLength={100}
                      invalid={!!nameErrorOf(entry)}
                      accessibilityLabel={`약 ${index + 1} 이름`}
                    />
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
                    <FieldLabel>복용 시간</FieldLabel>
                    <View style={styles.timesGrid}>
                      {entry.times.map((time, ti) => (
                        <Input
                          key={ti}
                          value={time}
                          onChangeText={(t) => setTime(entry.key, ti, t)}
                          placeholder={
                            [
                              '08:00',
                              '12:30',
                              '19:00',
                              '22:00',
                              '10:00',
                              '15:00',
                            ][ti] ?? '08:00'
                          }
                          keyboardType="number-pad"
                          maxLength={5}
                          invalid={touched && !isTime(time)}
                          style={styles.timeInput}
                          accessibilityLabel={`약 ${index + 1} ${ti + 1}번째 복용 시간`}
                        />
                      ))}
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
});
