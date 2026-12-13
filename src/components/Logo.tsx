import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { colors } from '@/constants/theme';
import { svgToDataUri } from '@/lib/svg';

const PILL_MARK_SVG = svgToDataUri(
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="45" viewBox="0 0 80.34 44.8841" fill="none">' +
    '<path d="M24.57 0.342053H45.37V44.5421H24.57C11.6467 44.5421 1.17 34.0654 1.17 22.4421C1.17 10.8188 11.6467 0.342053 24.57 0.342053Z" fill="#4DB6AC"/>' +
    '<path d="M45.37 0.342053H63.57C72.1851 0.342053 79.17 7.32695 79.17 15.9421V28.9421C79.17 37.5572 72.1851 44.5421 63.57 44.5421H45.37V0.342053Z" fill="#29B6F6"/>' +
    '<path d="M44.72 0.342053C48.62 14.6421 48.62 30.2421 44.72 44.5421" fill="none" stroke-width="2.6" stroke="#FFFFFF"/>' +
    '<path d="M1.17 25.0421H15.47L18.72 19.8421L22.62 28.9421L27.82 14.6421L32.37 30.2421L37.57 9.44205L42.12 31.5421L46.02 21.1421L51.22 23.0921L55.77 19.8421L59.67 26.3421L64.87 12.0421L70.07 25.0421H79.17" fill="none" stroke-width="2.34" stroke-linecap="round" stroke-linejoin="round" stroke="#FFFFFF"/>' +
    '</svg>',
);

// Figma Logo_Group: 알약 + 심전도 마크
export function PillMark({ width = 78 }: { width?: number }) {
  const height = (width * 44.8841) / 80.34;
  return <Image source={{ uri: PILL_MARK_SVG }} style={{ width, height }} contentFit="contain" />;
}

interface LogoProps {
  size?: number; // 바깥 원 지름 (Splash 192, Landing 168)
  titleSize?: number;
}

export default function Logo({ size = 192, titleSize = 24 }: LogoProps) {
  const inner = size * (128 / 192);
  return (
    <View style={styles.wrap}>
      <View style={[styles.ring, { width: size, height: size, borderRadius: size / 2 }]}>
        <View style={[styles.circle, { width: inner, height: inner, borderRadius: inner / 2 }]}>
          <PillMark width={inner * 0.61} />
        </View>
      </View>
      <View style={[styles.texts, { marginTop: -size * 0.12 }]}>
        <Text style={[styles.title, { fontSize: titleSize }]}>MEDI:CARE</Text>
        <Text style={styles.slogan}>내 건강의 든든한 스마트 파트너</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  ring: { backgroundColor: colors.ring, alignItems: 'center', justifyContent: 'center' },
  circle: { backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  texts: { alignItems: 'center' },
  title: { fontWeight: '700', color: colors.ink },
  slogan: { marginTop: 4, fontSize: 16, fontWeight: '700', color: colors.teal },
});
