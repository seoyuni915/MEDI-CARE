import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { colors } from '@/constants/theme';
import type { CalendarCell } from './schedule';
import { WEEKDAY_LABELS, todayKey } from './schedule';
import type { DayDot } from './types';

export const medColors = {
  orange: '#d97706',
  cardBg: colors.field,
  cardLine: '#edf2f7',
  chipMint: '#e4f6f2',
  myBg: '#eef1f6',
  tabBg: '#f1f5f9',
  dotMissed: colors.error,
  dotTaken: colors.teal,
  ringTrack: '#e5e7eb',
};

const PILL_ICON_SVG =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26" fill="none"><rect x="3" y="8.5" width="20" height="9" rx="4.5" stroke="%231E9886" stroke-width="2.2" transform="rotate(-45 13 13)"/><line x1="10" y1="10" x2="16" y2="16" stroke="%231E9886" stroke-width="2.2"/></svg>';

export function PillIcon() {
  return (
    <View style={s.pillIcon}>
      <Image
        source={{ uri: PILL_ICON_SVG }}
        style={{ width: 24, height: 24 }}
        contentFit="contain"
      />
    </View>
  );
}

// 월간 복약 순응도 원형 링 (expo-image SVG Data URI — react-native-svg 미사용)
export function AdherenceRing({
  percent,
  size = 140,
}: {
  percent: number;
  size?: number;
}) {
  const stroke = Number((size * 0.09).toFixed(2));
  const r = Number(((size - stroke) / 2).toFixed(2));
  const c = Number((2 * Math.PI * r).toFixed(2));
  const p = Math.max(0, Math.min(100, Math.round(percent)));
  const dash = Number(((c * p) / 100).toFixed(2));
  const half = size / 2;

  const progressCircle =
    p > 0
      ? `<circle cx="${half}" cy="${half}" r="${r}" stroke="%231E9886" stroke-width="${stroke}" fill="none" stroke-dasharray="${dash} ${c}" stroke-linecap="round" transform="rotate(-90 ${half} ${half})"/>`
      : '';

  const ringUri =
    `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<circle cx="${half}" cy="${half}" r="${r}" stroke="%23E5E7EB" stroke-width="${stroke}" fill="none"/>` +
    progressCircle +
    `</svg>`;

  return (
    <View
      style={{ width: size, height: size }}
      accessibilityLabel={`월간 복약 순응도 ${p}퍼센트`}
    >
      <Image
        source={{ uri: ringUri }}
        style={{ width: size, height: size }}
        contentFit="contain"
      />
      <View style={s.ringCenter}>
        <Text style={[s.ringText, { fontSize: size * 0.22 }]}>{p}%</Text>
      </View>
    </View>
  );
}

// 월 달력 (Figma 09)
export function MonthCalendar({
  year,
  month,
  cells,
  selected,
  dotOf,
  onSelect,
  onPrev,
  onNext,
  onToday,
}: {
  year: number;
  month: number;
  cells: CalendarCell[];
  selected: string | null;
  dotOf: (dateKey: string) => DayDot;
  onSelect: (dateKey: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onToday?: () => void;
}) {
  const today = todayKey();
  return (
    <View style={s.cal}>
      <View style={s.calHead}>
        <Text style={s.calTitle}>
          {year}년 {month}월
        </Text>
        <View style={s.calNav}>
          {onToday ? (
            <Pressable
              onPress={onToday}
              accessibilityRole="button"
              accessibilityLabel="오늘 날짜로 이동"
              hitSlop={8}
              style={s.todayChip}
            >
              <Text style={s.todayChipText}>오늘</Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={onPrev}
            accessibilityRole="button"
            accessibilityLabel="이전 달"
            hitSlop={8}
          >
            <Text style={s.calNavText}>이전</Text>
          </Pressable>
          <Text style={s.calNavText}> · </Text>
          <Pressable
            onPress={onNext}
            accessibilityRole="button"
            accessibilityLabel="다음 달"
            hitSlop={8}
          >
            <Text style={s.calNavText}>다음</Text>
          </Pressable>
        </View>
      </View>

      <View style={s.week}>
        {WEEKDAY_LABELS.map((w) => (
          <Text key={w} style={s.weekText}>
            {w}
          </Text>
        ))}
      </View>

      <View style={s.grid}>
        {cells.map((cell) => {
          const isSel = cell.dateKey === selected;
          const isToday = cell.inMonth && cell.dateKey === today;
          const dot = cell.inMonth ? dotOf(cell.dateKey) : 'none';
          return (
            <Pressable
              key={cell.dateKey}
              disabled={!cell.inMonth}
              onPress={() => onSelect(cell.dateKey)}
              accessibilityRole="button"
              accessibilityState={{ selected: isSel }}
              accessibilityLabel={`${cell.day}일${isToday ? ', 오늘' : ''}`}
              style={s.cell}
            >
              <View
                style={[
                  s.dayCircle,
                  isToday && !isSel && s.dayToday,
                  isSel && s.daySelected,
                ]}
              >
                <Text
                  style={[
                    s.dayText,
                    !cell.inMonth && s.dayOut,
                    isToday && !isSel && s.dayTextToday,
                    isSel && s.dayTextSelected,
                  ]}
                >
                  {cell.day}
                </Text>
              </View>
              {isToday ? (
                <Text style={s.todayLabel}>오늘</Text>
              ) : (
                <View
                  style={[
                    s.dot,
                    dot === 'missed' && { backgroundColor: medColors.dotMissed },
                    dot === 'partial' && {
                      backgroundColor: medColors.dotTaken,
                      opacity: 0.4,
                    },
                    dot === 'all' && { backgroundColor: medColors.dotTaken },
                  ]}
                />
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export const medStyles = StyleSheet.create({
  card: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: medColors.cardLine,
    backgroundColor: medColors.cardBg,
  },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  sectionSub: { marginTop: 4, fontSize: 13, color: colors.muted },
});

const s = StyleSheet.create({
  pillIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringCenter: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringText: { fontWeight: '800', color: '#1E9886' },
  cal: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: medColors.cardLine,
    backgroundColor: medColors.cardBg,
  },
  calHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  calTitle: { fontSize: 17, fontWeight: '800', color: colors.ink },
  calNav: { flexDirection: 'row', alignItems: 'center' },
  calNavText: { fontSize: 14, fontWeight: '600', color: colors.muted },
  todayChip: {
    marginRight: 10,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: '#E6F7F2',
    borderWidth: 1,
    borderColor: '#99E2D0',
  },
  todayChipText: { fontSize: 12, fontWeight: '800', color: colors.tealDark },
  week: { flexDirection: 'row', marginBottom: 4 },
  weekText: {
    width: `${100 / 7}%`,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
    color: colors.muted,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: {
    width: `${100 / 7}%`,
    alignItems: 'center',
    paddingVertical: 3,
    minHeight: 48,
  },
  dayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayToday: {
    borderWidth: 2,
    borderColor: '#1E9886',
    backgroundColor: '#E6F7F2',
  },
  daySelected: { backgroundColor: '#1E9886' },
  dayText: { fontSize: 14, fontWeight: '600', color: colors.ink2 },
  dayOut: { color: colors.faint },
  dayTextToday: { color: '#0F766E', fontWeight: '800' },
  dayTextSelected: { color: colors.white, fontWeight: '800' },
  todayLabel: {
    marginTop: 1,
    fontSize: 10,
    fontWeight: '800',
    color: '#0F766E',
  },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 2 },
});
