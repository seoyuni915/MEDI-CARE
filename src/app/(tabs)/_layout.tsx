import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs, router } from 'expo-router';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, sizes } from '@/constants/theme';
import { svgToDataUri } from '@/lib/svg';

interface CustomTabBarProps {
  state: {
    index: number;
    routes: { key: string; name: string }[];
  };
  emitter?: {
    emit: (event: {
      type: 'tabPress';
      target: string;
      canPreventDefault: boolean;
    }) => { defaultPrevented: boolean };
  };
  navigateToTab?: (routeKey: string) => void;
}

type TabKey = 'home' | 'health' | 'medication' | 'claim' | 'insurance';
type TabHref = '/home' | '/health' | '/medication' | '/claim' | '/insurance';

const TAB_ITEMS: { key: TabKey; label: string; href: TabHref }[] = [
  { key: 'home', label: '홈', href: '/home' },
  { key: 'health', label: '건강', href: '/health' },
  { key: 'medication', label: '복약', href: '/medication' },
  { key: 'claim', label: '실비', href: '/claim' },
  { key: 'insurance', label: '보험', href: '/insurance' },
];

function makeTabIconSvg(key: TabKey, color: string, focused: boolean) {
  const fill = focused ? '#CCFBF1' : 'none';
  const sw = focused ? '2.2' : '1.9';
  const attrs = `stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"`;
  if (key === 'home') {
    return svgToDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24">` +
        `<path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" fill="${fill}" ${attrs}/>` +
        `<path d="M3 10.5L12 3l9 7.5" fill="none" ${attrs}/>` +
        `</svg>`,
    );
  }
  if (key === 'health') {
    return svgToDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24">` +
        `<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" fill="${fill}" ${attrs}/>` +
        `</svg>`,
    );
  }
  if (key === 'medication') {
    return svgToDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24">` +
        `<path d="M10.5 20.5l10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7z" fill="${fill}" ${attrs}/>` +
        `<path d="M8.5 8.5l7 7" fill="none" ${attrs}/>` +
        `</svg>`,
    );
  }
  if (key === 'claim') {
    return svgToDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24">` +
        `<path d="M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" fill="${fill}" ${attrs}/>` +
        `<path d="M9 9h6M9 13h6M9 17h3" fill="none" ${attrs}/>` +
        `</svg>`,
    );
  }
  return svgToDataUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24">` +
      `<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" fill="${fill}" ${attrs}/>` +
      `</svg>`,
  );
}

function CustomBottomTabBar({ state, emitter, navigateToTab }: CustomTabBarProps) {
  const insets = useSafeAreaInsets();
  const currentRoute = state.routes[state.index]?.name;

  // 홈 탭은 하단 탭 바 숨김
  if (currentRoute === 'home') {
    return null;
  }

  return (
    <View
      style={[
        styles.outer,
        { paddingBottom: Math.max(insets.bottom, 12) },
      ]}
    >
      <View style={styles.inner}>
        {TAB_ITEMS.map((item) => {
          const route = state.routes.find((r) => r.name === item.key);
          const isFocused = currentRoute === item.key;
          const color = isFocused ? colors.tealDark : '#64748B';

          const onPress = () => {
            if (isFocused) return;
            if (route && emitter && navigateToTab) {
              const event = emitter.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!event.defaultPrevented) {
                navigateToTab(route.key);
              }
              return;
            }
            router.navigate(item.href);
          };

          return (
            <Pressable
              key={item.key}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={item.label}
              style={({ pressed }) => [
                styles.tabBtn,
                pressed && { opacity: 0.7 },
              ]}
            >
              <View style={[styles.iconPill, isFocused && styles.iconPillFocused]}>
                <Image
                  source={{ uri: makeTabIconSvg(item.key, color, isFocused) }}
                  style={styles.icon}
                  contentFit="contain"
                />
              </View>
              <Text
                style={[
                  styles.label,
                  { color },
                  isFocused && styles.labelFocused,
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function AppTabsLayout() {
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => (
        <CustomBottomTabBar {...(props as unknown as CustomTabBarProps)} />
      )}
    >
      <Tabs.Screen name="home" options={{ title: '홈' }} />
      <Tabs.Screen name="health" options={{ title: '건강' }} />
      <Tabs.Screen name="medication" options={{ title: '복약' }} />
      <Tabs.Screen name="claim" options={{ title: '실비' }} />
      <Tabs.Screen name="insurance" options={{ title: '보험' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  outer: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E9EEF3',
    alignItems: 'center',
    paddingTop: 8,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 8,
  },
  inner: {
    width: '100%',
    maxWidth: sizes.frameWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 6,
  },
  tabBtn: {
    flex: 1,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  iconPill: {
    width: 48,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPillFocused: {
    backgroundColor: colors.tealSoft,
  },
  icon: {
    width: 21,
    height: 21,
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 15,
    letterSpacing: -0.1,
  },
  labelFocused: {
    fontWeight: '800',
  },
});
