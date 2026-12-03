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
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, sizes } from '@/constants/theme';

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
        style={styles.headerBack}
      >
        <Text style={[styles.headerTitle, { color }]}>← {title}</Text>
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
      placeholderTextColor={colors.muted}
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
  header: { paddingHorizontal: sizes.gutter, paddingTop: 20, paddingBottom: 12 },
  headerBack: { minHeight: sizes.touch, justifyContent: 'center', alignSelf: 'flex-start' },
  headerTitle: { fontSize: 20, fontWeight: '700' },
  headerSub: { fontSize: 16, lineHeight: 22 },
  label: { marginBottom: 8, marginLeft: 4, fontSize: 16, fontWeight: '700', color: colors.ink2 },
  error: { marginTop: 6, marginLeft: 4, fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.error },
  input: {
    height: sizes.inputHeight,
    minWidth: 0,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: sizes.radius,
    backgroundColor: colors.field,
    fontSize: 17,
    fontWeight: '700',
    color: colors.ink,
  },
  inputFocused: { borderWidth: 1.5, borderColor: colors.teal },
  inputInvalid: { borderWidth: 1.5, borderColor: colors.error },
  inputLocked: { color: colors.ink3, backgroundColor: colors.tealSoft },
  primary: {
    height: 56,
    borderRadius: sizes.radius,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryOff: { backgroundColor: colors.faint },
  pressed: { opacity: 0.85 },
  primaryText: { fontSize: 17, fontWeight: '700', color: colors.white },
  checkRow: { flexDirection: 'row', alignItems: 'center', minHeight: sizes.touch, gap: 10 },
  checkBox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.faint,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  checkMark: { color: colors.white, fontSize: 14, fontWeight: '700' },
  checkLabel: { flexShrink: 1, fontSize: 16, fontWeight: '700' },
});
