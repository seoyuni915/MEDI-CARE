import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { colors, shadows } from '@/constants/theme';
import { svgToDataUri } from '@/lib/svg';
import type { CalendarCell } from './schedule';
import { WEEKDAY_LABELS, todayKey } from './schedule';
import type { DayDot } from './types';

export const medColors = {
  orange: '#D97706',
  cardBg: colors.white,
  cardLine: colors.lineSoft,
  chipMint: colors.tealSoft,
  myBg: '#EEF1F6',
  tabBg: '#E8EEF3',
  dotMissed: colors.error,
  dotTaken: colors.teal,
  ringTrack: '#E2E8F0',
};

const PILL_ICON_SVG = svgToDataUri(
  '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24">' +
    '<path d="M10.5 20.5l10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7z" fill="none" stroke="#1E9886" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M8.5 8.5l7 7" fill="none" stroke="#1E9886" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>',
);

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
      ? `<circle cx="${half}" cy="${half}" r="${r}" stroke="#1E9886" stroke-width="${stroke}" fill="none" stroke-dasharray="${dash} ${c}" stroke-linecap="round" transform="rotate(-90 ${half} ${half})"/>`
      : '';

  const ringUri = svgToDataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
      `<circle cx="${half}" cy="${half}" r="${r}" stroke="#E5E7EB" stroke-width="${stroke}" fill="none"/>` +
      progressCircle +
      `</svg>`,
  );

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
            hitSlop={6}
            style={({ pressed }) => [s.navCircleBtn, pressed && { opacity: 0.7 }]}
          >
            <Text style={s.navArrow}>‹</Text>
          </Pressable>
          <Pressable
            onPress={onNext}
            accessibilityRole="button"
            accessibilityLabel="다음 달"
            hitSlop={6}
            style={({ pressed }) => [s.navCircleBtn, pressed && { opacity: 0.7 }]}
          >
            <Text style={s.navArrow}>›</Text>
          </Pressable>
        </View>
      </View>

      <View style={s.week}>
        {WEEKDAY_LABELS.map((w, idx) => (
          <Text
            key={w}
            style={[
              s.weekText,
              idx === 0 && { color: '#EF4444' },
              idx === 6 && { color: '#3B82F6' },
            ]}
          >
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

      <View style={s.legendRow}>
        <View style={s.legendItem}>
          <View style={[s.legendDot, { backgroundColor: medColors.dotTaken }]} />
          <Text style={s.legendText}>복용 완료</Text>
        </View>
        <View style={s.legendItem}>
          <View
            style={[
              s.legendDot,
              { backgroundColor: medColors.dotTaken, opacity: 0.4 },
            ]}
          />
          <Text style={s.legendText}>일부 복용</Text>
        </View>
        <View style={s.legendItem}>
          <View style={[s.legendDot, { backgroundColor: medColors.dotMissed }]} />
          <Text style={s.legendText}>미복용</Text>
        </View>
      </View>
    </View>
  );
}

export const medStyles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: medColors.cardLine,
    backgroundColor: medColors.cardBg,
    ...shadows.card,
  },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.ink, letterSpacing: -0.3 },
  sectionSub: { marginTop: 4, fontSize: 13, color: colors.muted },
});

const s = StyleSheet.create({
  pillIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringCenter: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringText: { fontWeight: '800', color: colors.tealDark, fontVariant: ['tabular-nums'] },
  cal: {
    padding: 16,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    backgroundColor: colors.white,
    ...shadows.card,
  },
  calHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  calTitle: { fontSize: 17, fontWeight: '800', color: colors.ink, letterSpacing: -0.3 },
  calNav: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  navCircleBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navArrow: { fontSize: 18, fontWeight: '700', color: colors.ink3, lineHeight: 20 },
  todayChip: {
    marginRight: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: colors.tealSoft,
    borderWidth: 1,
    borderColor: colors.tealBorder,
  },
  todayChipText: { fontSize: 12, fontWeight: '800', color: colors.tealDark },
  week: { flexDirection: 'row', marginBottom: 6 },
  weekText: {
    width: `${100 / 7}%`,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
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
    borderWidth: 1.5,
    borderColor: colors.teal,
    backgroundColor: colors.tealSoft,
  },
  daySelected: { backgroundColor: colors.teal },
  dayText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.ink2,
    fontVariant: ['tabular-nums'],
  },
  dayOut: { color: colors.faint },
  dayTextToday: { color: colors.tealDark, fontWeight: '800' },
  dayTextSelected: { color: colors.white, fontWeight: '800' },
  todayLabel: {
    marginTop: 1,
    fontSize: 10,
    fontWeight: '800',
    color: colors.tealDark,
  },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 2 },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.lineSoft,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 7, height: 7, borderRadius: 3.5 },
  legendText: { fontSize: 11, fontWeight: '600', color: colors.muted },
});
