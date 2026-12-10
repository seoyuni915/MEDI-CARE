import { Platform, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { AppTabHeader, SegmentedControl } from '@/components/ui';
import { colors, shadows, sizes } from '@/constants/theme';

// 보험 탭 공통: 전 탭 통일 헤더 · 세그먼트 컨트롤 · 카드/칩 스타일

export function InsHeader({ title, sub, points }: { title: string; sub: string; points: number | null }) {
  return <AppTabHeader title={title} sub={sub} points={points} />;
}

export function InsTabs({
  active,
  onChange,
}: {
  active: 'diagnosis' | 'products';
  onChange: (tab: 'diagnosis' | 'products') => void;
}) {
  return (
    <SegmentedControl
      value={active}
      onChange={onChange}
      options={[
        { key: 'diagnosis', label: 'AI 보장 진단' },
        { key: 'products', label: '맞춤 상품 비교' },
      ]}
    />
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
    borderColor: colors.lineSoft,
    backgroundColor: colors.white,
    ...shadows.card,
  },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.ink, letterSpacing: -0.3 },
  link: { minHeight: sizes.touch, justifyContent: 'center' },
  linkText: { fontSize: 14, fontWeight: '700', color: colors.tealDark },
});

const s = StyleSheet.create({
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, alignSelf: 'flex-start' },
  chipText: { fontSize: 12, fontWeight: '800' },
});
