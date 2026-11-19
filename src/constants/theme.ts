import { Platform } from 'react-native';

// Figma(MEDI-CARE 최종본) 색상 토큰
export const colors = {
  bgMint: '#f2fbf9',
  ring: '#e5f5f2',
  teal: '#2a9d8f',
  tealDark: '#0f766e',
  tealSoft: '#eaf8f6',
  ink: '#1e293b',
  ink2: '#334155',
  ink3: '#475569',
  ink4: '#64748b',
  muted: '#94a3b8',
  faint: '#cbd5e1',
  line: '#e2e8f0',
  field: '#f8fafc',
  white: '#ffffff',
  kakao: '#fee500',
  error: '#dc2626',

  // 응급수첩 (E-01-1 붉은색 계열)
  sosBg: '#fef2f2',
  sosHeader: '#b91c1c',
  sosBorder: '#fecaca',
  sosRed: '#dc2626',
  sosDeep: '#991b1b',
  sosText: '#450a0a',
  sosDisabled: '#e7c3c3',
};

// 접근성: 본문 16pt 이상, 터치 영역 48dp 이상 (PRD 6)
export const sizes = {
  frameWidth: 402,
  gutter: 30,
  touch: 48,
  inputHeight: 54,
  radius: 14,
};

export const Colors = {
  light: {
    text: '#000000',
    background: '#ffffff',
    backgroundElement: '#F0F0F3',
    backgroundSelected: '#E0E1E6',
    textSecondary: '#60646C',
  },
  dark: {
    text: '#ffffff',
    background: '#000000',
    backgroundElement: '#212225',
    backgroundSelected: '#2E3135',
    textSecondary: '#B0B4BA',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
