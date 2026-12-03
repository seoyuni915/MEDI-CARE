import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { colors, sizes } from '@/constants/theme';
import { STATUS_BADGE } from './constants';
import type { ClaimStatus } from './types';

// Figma 12·13 공통: 헤더(제목·설명 + 포인트 칩 + MY), 탭(새 청구 / 진행 내역), 상태 배지

export function ClaimHeader({ title, sub, points }: { title: string; sub: string; points: number | null }) {
  return (
    <View style={s.head}>
      <View style={{ flex: 1 }}>
        <Text style={s.title}>{title}</Text>
        <Text style={s.sub}>{sub}</Text>
      </View>
      <View style={s.headRight}>
        <Pressable
          onPress={() => router.push('/rewards?tab=history')}
          accessibilityRole="button"
          accessibilityLabel="보유 포인트 내역 보기"
          style={s.points}
        >
          <Text style={s.pointsText}>{points === null ? '-' : points.toLocaleString()}P</Text>
        </Pressable>
        <Pressable
          onPress={() => router.push('/mypage')}
          accessibilityRole="button"
          accessibilityLabel="마이페이지"
          style={s.my}
        >
          <Text style={s.myText}>MY</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function ClaimTabs({
  active,
  onChange,
}: {
  active: 'new' | 'history';
  onChange: (tab: 'new' | 'history') => void;
}) {
  const tabs = [
    { key: 'new' as const, label: '새 청구' },
    { key: 'history' as const, label: '진행 내역' },
  ];
  return (
    <View style={s.tabs} accessibilityRole="tablist">
      {tabs.map((t) => {
        const on = t.key === active;
        return (
          <Pressable
            key={t.key}
            onPress={() => !on && onChange(t.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[s.tab, on && s.tabOn]}
          >
            <Text style={[s.tabText, on && s.tabTextOn]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function StatusBadge({ status }: { status: ClaimStatus }) {
  const b = STATUS_BADGE[status] ?? STATUS_BADGE.REQ;
  return (
    <View style={[s.badge, { backgroundColor: b.bg }]}>
      <Text style={[s.badgeText, { color: b.fg }]}>{b.label}</Text>
    </View>
  );
}

// 촬영·업로드 화면 하단 비식별화 안내 (PRD #30)
export function PrivacyNote() {
  return (
    <Text style={s.privacy}>
      개인정보 비식별화 처리 안내: 올린 서류는 글자 인식을 위해 Google Gemini로 전송되고, 주민등록번호 등 민감정보를
      자동으로 가린 이미지만 저장됩니다. 원본 사진은 저장하지 않습니다.
    </Text>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: sizes.gutter, paddingTop: 18, gap: 8 },
  title: { fontSize: 22, fontWeight: '800', color: '#1E293B', letterSpacing: -0.5 },
  sub: { marginTop: 4, fontSize: 13, fontWeight: '500', color: '#94A3B8' },
  headRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  points: { height: 36, paddingHorizontal: 16, borderRadius: 18, backgroundColor: '#e4f6f2', justifyContent: 'center' },
  pointsText: { fontSize: 15, fontWeight: '700', color: colors.tealDark },
  my: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#eef1f6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  myText: { fontSize: 14, fontWeight: '700', color: colors.ink3 },
  tabs: {
    flexDirection: 'row',
    gap: 4,
    marginHorizontal: sizes.gutter,
    marginTop: 18,
    padding: 4,
    borderRadius: 16,
    backgroundColor: '#f1f6f8',
  },
  tab: { flex: 1, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: colors.teal },
  tabText: { fontSize: 16, fontWeight: '700', color: colors.ink3 },
  tabTextOn: { color: colors.white },
  badge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, alignSelf: 'flex-start' },
  badgeText: { fontSize: 14, fontWeight: '700' },
  privacy: { marginTop: 10, fontSize: 13, lineHeight: 19, color: colors.muted },
});
