import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { colors, sizes } from '@/constants/theme';

const ITEM_H = 44;
const VISIBLE_ROWS = 5;
const WHEEL_H = ITEM_H * VISIBLE_ROWS;
const SPACER_H = ITEM_H * 2;

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);

const QUICK_PRESETS = [
  { label: '아침 08:00', hour: 8, minute: 0 },
  { label: '점심 12:30', hour: 12, minute: 30 },
  { label: '저녁 19:00', hour: 19, minute: 0 },
  { label: '취침전 22:00', hour: 22, minute: 0 },
];

const pad = (n: number) => String(n).padStart(2, '0');

function parseHHMM(val?: string | null): { hour: number; minute: number } {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(val ?? '').trim());
  if (m) return { hour: Number(m[1]), minute: Number(m[2]) };
  return { hour: 8, minute: 0 };
}

interface TimePickerModalProps {
  visible: boolean;
  value?: string;
  title?: string;
  onClose: () => void;
  onConfirm: (hhmm: string) => void;
}

export function TimePickerModal({
  visible,
  value,
  title = '복용 시간 선택',
  onClose,
  onConfirm,
}: TimePickerModalProps) {
  const initial = parseHHMM(value);
  const [hour, setHour] = useState(initial.hour);
  const [minute, setMinute] = useState(initial.minute);

  const hourRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const minRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const programmaticRef = useRef(false);

  const scrollBoth = (h: number, m: number, animated: boolean) => {
    programmaticRef.current = true;
    hourRef.current?.scrollTo({ y: h * ITEM_H, animated });
    minRef.current?.scrollTo({ y: m * ITEM_H, animated });
    setTimeout(() => {
      programmaticRef.current = false;
    }, animated ? 260 : 60);
  };

  useEffect(() => {
    if (!visible) return;
    const parsed = parseHHMM(value);
    setHour(parsed.hour);
    setMinute(parsed.minute);
    const t = setTimeout(() => {
      scrollBoth(parsed.hour, parsed.minute, false);
    }, 40);
    return () => clearTimeout(t);
  }, [visible, value]);

  const handleHourScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (programmaticRef.current) return;
    const idx = Math.max(0, Math.min(23, Math.round(e.nativeEvent.contentOffset.y / ITEM_H)));
    if (idx !== hour) setHour(idx);
  };

  const handleMinuteScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (programmaticRef.current) return;
    const idx = Math.max(0, Math.min(59, Math.round(e.nativeEvent.contentOffset.y / ITEM_H)));
    if (idx !== minute) setMinute(idx);
  };

  const snapHour = (h: number) => {
    setHour(h);
    programmaticRef.current = true;
    hourRef.current?.scrollTo({ y: h * ITEM_H, animated: true });
    setTimeout(() => {
      programmaticRef.current = false;
    }, 240);
  };

  const snapMinute = (m: number) => {
    setMinute(m);
    programmaticRef.current = true;
    minRef.current?.scrollTo({ y: m * ITEM_H, animated: true });
    setTimeout(() => {
      programmaticRef.current = false;
    }, 240);
  };

  const periodLabel = hour < 12 ? '오전' : '오후';
  const displayHour12 = hour % 12 === 0 ? 12 : hour % 12;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={s.root}>
        <Pressable style={s.backdrop} onPress={onClose} />
        <View style={s.sheet}>
          <View style={s.handle} />
          <View style={s.header}>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>{title}</Text>
              <Text style={s.sub}>
                시와 분을 위아래로 스크롤하거나 눌러서 선택해 주세요
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="닫기"
              style={s.closeBtn}
            >
              <Text style={s.closeText}>✕</Text>
            </Pressable>
          </View>

          {/* 현재 선택 미리보기 */}
          <View style={s.previewBanner}>
            <Text style={s.previewPeriod}>{periodLabel}</Text>
            <Text style={s.previewTime}>
              {pad(hour)}:{pad(minute)}
            </Text>
            <Text style={s.previewSub}>
              ({periodLabel} {displayHour12}시 {minute === 0 ? '정각' : `${minute}분`})
            </Text>
          </View>

          {/* 빠른 시간 프리셋 */}
          <View style={s.presetRow}>
            {QUICK_PRESETS.map((p) => {
              const active = hour === p.hour && minute === p.minute;
              return (
                <Pressable
                  key={p.label}
                  onPress={() => {
                    setHour(p.hour);
                    setMinute(p.minute);
                    scrollBoth(p.hour, p.minute, true);
                  }}
                  style={[s.presetChip, active && s.presetChipActive]}
                  accessibilityRole="button"
                >
                  <Text style={[s.presetText, active && s.presetTextActive]}>
                    {p.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* 시 / 분 휠 피커 */}
          <View style={s.wheelHeaderRow}>
            <Text style={s.wheelColLabel}>시 (00~23)</Text>
            <View style={{ width: 24 }} />
            <Text style={s.wheelColLabel}>분 (00~59)</Text>
          </View>

          <View style={s.wheelWrap}>
            {/* 중앙 선택 하이라이트 밴드 */}
            <View pointerEvents="none" style={s.centerBand} />

            {/* 시 컬럼 */}
            <ScrollView
              ref={hourRef}
              style={s.wheelCol}
              contentContainerStyle={s.wheelContent}
              showsVerticalScrollIndicator={false}
              snapToInterval={ITEM_H}
              decelerationRate="fast"
              scrollEventThrottle={16}
              onScroll={handleHourScroll}
              onMomentumScrollEnd={handleHourScroll}
            >
              {HOURS.map((h) => {
                const selected = h === hour;
                return (
                  <Pressable
                    key={h}
                    onPress={() => snapHour(h)}
                    style={s.wheelItem}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                  >
                    <Text style={[s.wheelText, selected && s.wheelTextSelected]}>
                      {pad(h)}시
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Text style={s.colon}>:</Text>

            {/* 분 컬럼 */}
            <ScrollView
              ref={minRef}
              style={s.wheelCol}
              contentContainerStyle={s.wheelContent}
              showsVerticalScrollIndicator={false}
              snapToInterval={ITEM_H}
              decelerationRate="fast"
              scrollEventThrottle={16}
              onScroll={handleMinuteScroll}
              onMomentumScrollEnd={handleMinuteScroll}
            >
              {MINUTES.map((m) => {
                const selected = m === minute;
                return (
                  <Pressable
                    key={m}
                    onPress={() => snapMinute(m)}
                    style={s.wheelItem}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                  >
                    <Text style={[s.wheelText, selected && s.wheelTextSelected]}>
                      {pad(m)}분
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View style={s.footer}>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [s.cancelBtn, pressed && { opacity: 0.85 }]}
              accessibilityRole="button"
            >
              <Text style={s.cancelText}>취소</Text>
            </Pressable>
            <Pressable
              onPress={() => onConfirm(`${pad(hour)}:${pad(minute)}`)}
              style={({ pressed }) => [s.confirmBtn, pressed && { opacity: 0.88 }]}
              accessibilityRole="button"
            >
              <Text style={s.confirmText}>
                {pad(hour)}:{pad(minute)} 선택 완료
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  sheet: {
    width: '100%',
    maxWidth: sizes.frameWidth,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 26,
  },
  handle: {
    width: 48,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 12,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  title: { fontSize: 19, fontWeight: '800', color: colors.ink, marginBottom: 3 },
  sub: { fontSize: 12, color: colors.muted },
  closeBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 18, color: colors.muted, fontWeight: '700' },
  previewBanner: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: '#E6F7F2',
    marginBottom: 12,
  },
  previewPeriod: { fontSize: 14, fontWeight: '800', color: colors.tealDark },
  previewTime: { fontSize: 26, fontWeight: '900', color: '#0F172A', letterSpacing: -0.5 },
  previewSub: { fontSize: 12, fontWeight: '600', color: '#475569' },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'center',
    marginBottom: 12,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  presetChipActive: { backgroundColor: '#E6F7F2', borderColor: '#1E9886' },
  presetText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  presetTextActive: { color: colors.tealDark },
  wheelHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  wheelColLabel: {
    flex: 1,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  wheelWrap: {
    height: WHEEL_H,
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    marginBottom: 16,
  },
  centerBand: {
    position: 'absolute',
    left: 8,
    right: 8,
    top: SPACER_H,
    height: ITEM_H,
    borderRadius: 12,
    backgroundColor: '#E6F7F2',
    borderWidth: 1,
    borderColor: '#99E2D0',
  },
  wheelCol: { flex: 1, height: WHEEL_H },
  wheelContent: {
    paddingTop: SPACER_H,
    paddingBottom: SPACER_H,
  },
  wheelItem: {
    height: ITEM_H,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wheelText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#94A3B8',
  },
  wheelTextSelected: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F766E',
  },
  colon: {
    width: 24,
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '900',
    color: '#0F766E',
  },
  footer: { flexDirection: 'row', gap: 10 },
  cancelBtn: {
    width: 88,
    height: 50,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { fontSize: 15, fontWeight: '700', color: '#475569' },
  confirmBtn: {
    flex: 1,
    height: 50,
    borderRadius: 14,
    backgroundColor: '#1E9886',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmText: { fontSize: 15, fontWeight: '800', color: '#FFFFFF' },
});
