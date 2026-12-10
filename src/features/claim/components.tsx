import { StyleSheet, Text, View } from 'react-native';
import { AppTabHeader, SegmentedControl } from '@/components/ui';
import { colors } from '@/constants/theme';
import { STATUS_BADGE } from './constants';
import type { ClaimStatus } from './types';

// 실비 탭 공통: 전 탭 통일 헤더 · 세그먼트 컨트롤 · 상태 배지

export function ClaimHeader({ title, sub, points }: { title: string; sub: string; points: number | null }) {
  return <AppTabHeader title={title} sub={sub} points={points} />;
}

export function ClaimTabs({
  active,
  onChange,
}: {
  active: 'new' | 'history';
  onChange: (tab: 'new' | 'history') => void;
}) {
  return (
    <SegmentedControl
      value={active}
      onChange={onChange}
      options={[
        { key: 'new', label: '새 청구' },
        { key: 'history', label: '진행 내역' },
      ]}
    />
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
  badge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, alignSelf: 'flex-start' },
  badgeText: { fontSize: 12, fontWeight: '800' },
  privacy: { marginTop: 10, fontSize: 12, lineHeight: 18, color: colors.muted },
});
