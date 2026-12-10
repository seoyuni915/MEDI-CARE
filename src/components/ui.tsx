import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, shadows, sizes } from '@/constants/theme';

// 402px Figma 프레임 폭을 넘지 않도록 가운데 정렬한 화면 틀
export function Screen({
  children,
  background = colors.white,
  style,
}: {
  children: ReactNode;
  background?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: background }]} edges={['top', 'bottom']}>
      <View style={[styles.frame, style]}>{children}</View>
    </SafeAreaView>
  );
}

// 전 탭 공통 상단 헤더 — 20px 여백 · 포인트 칩 · MY 아바타 픽셀 단위 통일
export function AppTabHeader({
  title,
  sub,
  points,
  background = 'transparent',
}: {
  title: string;
  sub?: string;
  points: number | null;
  background?: string;
}) {
  return (
    <View style={[styles.tabHeader, { backgroundColor: background }]}>
      <View style={styles.tabHeaderLeft}>
        <Text style={styles.tabHeaderTitle} numberOfLines={1}>
          {title}
        </Text>
        {sub ? (
          <Text style={styles.tabHeaderSub} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>

      <View style={styles.tabHeaderRight}>
        <Pressable
          onPress={() => router.push('/rewards?tab=history')}
          accessibilityRole="button"
          accessibilityLabel="보유 포인트 내역 보기"
          style={({ pressed }) => [
            styles.pointPill,
            pressed && styles.pressedScale,
          ]}
        >
          <View style={styles.pointDot} />
          <Text style={styles.pointPillText}>
            {points === null ? '-' : points.toLocaleString()}P
          </Text>
        </Pressable>
        <Pressable
          onPress={() => router.push('/mypage')}
          accessibilityRole="button"
          accessibilityLabel="마이페이지"
          style={({ pressed }) => [
            styles.myButton,
            pressed && styles.pressedScale,
          ]}
        >
          <Text style={styles.myButtonText}>MY</Text>
        </Pressable>
      </View>
    </View>
  );
}

// 전 탭 공통 세그먼트 컨트롤 — 플로팅 화이트 활성 탭 + 부드러운 음영
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.segWrap, style]}>
      <View style={styles.segTrack} accessibilityRole="tablist">
        {options.map((opt) => {
          const active = opt.key === value;
          return (
            <Pressable
              key={opt.key}
              onPress={() => !active && onChange(opt.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={({ pressed }) => [
                styles.segBtn,
                active && styles.segBtnActive,
                !active && pressed && { opacity: 0.7 },
              ]}
            >
              <Text
                style={[styles.segText, active && styles.segTextActive]}
                numberOfLines={1}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// "← 제목" + 보조 문구 헤더 (Figma 03·04·17·18)
export function BackHeader({
  title,
  sub,
  onBack,
  color = colors.ink,
  subColor = colors.muted,
}: {
  title: string;
  sub?: string;
  onBack: () => void;
  color?: string;
  subColor?: string;
}) {
  return (
    <View style={styles.header}>
      <Pressable
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel={`뒤로 가기, ${title}`}
        hitSlop={8}
        style={({ pressed }) => [styles.headerBack, pressed && { opacity: 0.7 }]}
      >
        <Text style={[styles.headerTitle, { color }]}>‹ {title}</Text>
      </Pressable>
      {sub ? <Text style={[styles.headerSub, { color: subColor }]}>{sub}</Text> : null}
    </View>
  );
}

export function FieldLabel({ children }: { children: ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function ErrorText({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <Text style={styles.error} accessibilityLiveRegion="polite">
      ⚠ {children}
    </Text>
  );
}

export function Input({ invalid, focused, style, ...props }: TextInputProps & { invalid?: boolean; focused?: boolean }) {
  return (
    <TextInput
      placeholderTextColor={colors.subtle}
      {...props}
      style={[
        styles.input,
        focused && styles.inputFocused,
        invalid && styles.inputInvalid,
        props.editable === false && styles.inputLocked,
        style,
      ]}
    />
  );
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
  loading,
  style,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const off = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off }}
      style={({ pressed }) => [styles.primary, off && styles.primaryOff, pressed && !off && styles.pressed, style]}
    >
      {loading ? <ActivityIndicator color={colors.white} /> : <Text style={styles.primaryText}>{label}</Text>}
    </Pressable>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  disabled,
  labelColor = colors.ink2,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
  labelColor?: string;
}) {
  return (
    <Pressable
      onPress={() => !disabled && onChange(!checked)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled: !!disabled }}
      style={[styles.checkRow, disabled && { opacity: 0.45 }]}
    >
      <View style={[styles.checkBox, checked && styles.checkBoxOn]}>
        {checked ? <Text style={styles.checkMark}>✓</Text> : null}
      </View>
      <Text style={[styles.checkLabel, { color: labelColor }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center' },
  frame: { flex: 1, width: '100%', maxWidth: sizes.frameWidth },
  tabHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: sizes.gutter,
    paddingTop: 14,
    paddingBottom: 12,
    gap: 10,
  },
  tabHeaderLeft: {
    flex: 1,
    minWidth: 0,
  },
  tabHeaderTitle: {
    fontSize: 23,
    fontWeight: '800',
    color: colors.ink,
    letterSpacing: -0.6,
  },
  tabHeaderSub: {
    marginTop: 3,
    fontSize: 13,
    fontWeight: '500',
    color: colors.muted,
    letterSpacing: -0.1,
  },
  tabHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pointPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingHorizontal: 13,
    borderRadius: 18,
    backgroundColor: colors.tealSoft,
    borderWidth: 1,
    borderColor: colors.tealBorder,
  },
  pointDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: colors.teal,
  },
  pointPillText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.tealDark,
    fontVariant: ['tabular-nums'],
  },
  myButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.pill,
  },
  myButtonText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.ink3,
    letterSpacing: -0.2,
  },
  pressedScale: {
    opacity: 0.85,
    transform: [{ scale: 0.96 }],
  },
  segWrap: {
    paddingHorizontal: sizes.gutter,
    paddingBottom: 12,
  },
  segTrack: {
    flexDirection: 'row',
    backgroundColor: '#E8EEF3',
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  segBtn: {
    flex: 1,
    height: 40,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBtnActive: {
    backgroundColor: colors.white,
    ...shadows.pill,
  },
  segText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.muted,
    letterSpacing: -0.2,
  },
  segTextActive: {
    color: colors.tealDark,
    fontWeight: '800',
  },
  header: { paddingHorizontal: sizes.gutter, paddingTop: 14, paddingBottom: 10 },
  headerBack: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  headerTitle: { fontSize: 21, fontWeight: '800', letterSpacing: -0.5 },
  headerSub: { marginTop: 2, fontSize: 14, lineHeight: 20, fontWeight: '500' },
  label: { marginBottom: 8, marginLeft: 2, fontSize: 15, fontWeight: '700', color: colors.ink2 },
  error: { marginTop: 6, marginLeft: 2, fontSize: 14, lineHeight: 20, fontWeight: '600', color: colors.error },
  input: {
    height: sizes.inputHeight,
    minWidth: 0,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: sizes.radius,
    backgroundColor: colors.white,
    fontSize: 16,
    fontWeight: '600',
    color: colors.ink,
  },
  inputFocused: { borderWidth: 1.5, borderColor: colors.teal, backgroundColor: colors.white },
  inputInvalid: { borderWidth: 1.5, borderColor: colors.error },
  inputLocked: { color: colors.ink3, backgroundColor: colors.tealSoft },
  primary: {
    height: 54,
    borderRadius: 15,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.cta,
  },
  primaryOff: {
    backgroundColor: colors.faint,
    shadowOpacity: 0,
    elevation: 0,
  },
  pressed: { opacity: 0.9, transform: [{ scale: 0.985 }] },
  primaryText: { fontSize: 16, fontWeight: '800', color: colors.white, letterSpacing: -0.2 },
  checkRow: { flexDirection: 'row', alignItems: 'center', minHeight: sizes.touch, gap: 10 },
  checkBox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: colors.faint,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  checkMark: { color: colors.white, fontSize: 14, fontWeight: '800' },
  checkLabel: { flexShrink: 1, fontSize: 15, fontWeight: '700' },
});
