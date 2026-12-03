import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { colors, sizes } from '@/constants/theme';

// Figma 14·15 공통: 헤더(제목·설명 + 포인트 + MY), 탭(AI 보장 진단 / 맞춤 상품 비교)

export function InsHeader({ title, sub, points }: { title: string; sub: string; points: number | null }) {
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

export function InsTabs({
  active,
  onChange,
}: {
  active: 'diagnosis' | 'products';
  onChange: (tab: 'diagnosis' | 'products') => void;
}) {
  const tabs = [
    { key: 'diagnosis' as const, label: 'AI 보장 진단' },
    { key: 'products' as const, label: '맞춤 상품 비교' },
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

export function Chip({ label, bg, fg }: { label: string; bg: string; fg: string }) {
  return (
    <View style={[s.chip, { backgroundColor: bg }]}>
      <Text style={[s.chipText, { color: fg }]}>{label}</Text>
    </View>
  );
}

// 카메라 촬영 또는 앨범 선택 → base64 (증권·검진표 사진). 취소하면 null
export async function pickImageBase64(source: 'camera' | 'library'): Promise<string | null> {
  if (source === 'camera' && Platform.OS !== 'web') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new Error('camera-permission');
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], base64: true, quality: 0.6 };
  const res =
    source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (res.canceled || !res.assets?.[0]) return null;
  const a = res.assets[0];
  return a.base64 ?? a.uri.replace(/^data:image\/\w+;base64,/, '');
}

export const insStyles = StyleSheet.create({
  card: {
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#edf2f7',
    backgroundColor: colors.field,
  },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: colors.ink },
  link: { minHeight: sizes.touch, justifyContent: 'center' },
  linkText: { fontSize: 15, fontWeight: '700', color: colors.tealDark },
});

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
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, alignSelf: 'flex-start' },
  chipText: { fontSize: 14, fontWeight: '700' },
});
