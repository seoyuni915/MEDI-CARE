import { Platform } from 'react-native';

// MEDI:CARE 디자인 시스템 색상 토큰 (WCAG AA 시니어 가독성 + 계층형 Surface)
export const colors = {
  bgMint: '#F2FBF9',
  canvas: '#F5F7FA', // 전 탭 공통 부드러운 오프화이트 캔버스
  ring: '#E5F5F2',
  teal: '#0D9488', // 브랜드 시그니처 메인 틸 (일관 통일)
  tealDark: '#0F766E',
  tealSoft: '#E6F7F4',
  tealBorder: '#BCEAE1',
  ink: '#0F172A', // 최상위 제목 (명도 대비 강화)
  ink2: '#1E293B',
  ink3: '#334155',
  ink4: '#475569',
  muted: '#64748B', // 보조 텍스트 WCAG AA 명도 대비 충족
  subtle: '#94A3B8', // 플레이스홀더 · 비활성 아이콘용
  faint: '#CBD5E1',
  line: '#E2E8F0',
  lineSoft: '#EEF2F6',
  field: '#F8FAFC',
  white: '#FFFFFF',
  kakao: '#FEE500',
  error: '#DC2626',
  errorSoft: '#FEF2F2',
  amber: '#D97706',
  amberSoft: '#FFFBEB',
  blue: '#2563EB',
  blueSoft: '#EFF6FF',
  navy: '#0F172A',

  // 응급수첩 (E-01-1 붉은색 계열)
  sosBg: '#FEF2F2',
  sosHeader: '#B91C1C',
  sosBorder: '#FECACA',
  sosRed: '#DC2626',
  sosDeep: '#991B1B',
  sosText: '#450A0A',
  sosDisabled: '#E7C3C3',
};

// 공통 소프트 그림자 (Surface Elevation)
export const shadows = {
  card: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  cardMd: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
  },
  cta: {
    shadowColor: '#0F766E',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 3,
  },
  pill: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.07,
    shadowRadius: 3,
    elevation: 1,
  },
} as const;

// 접근성: 본문 16pt 이상, 터치 영역 48dp 이상, 전 탭 20px 여백 통일
export const sizes = {
  frameWidth: 420,
  gutter: 20,
  touch: 48,
  inputHeight: 52,
  radius: 14,
  cardRadius: 20,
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
