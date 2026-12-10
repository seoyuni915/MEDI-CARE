import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs, router } from 'expo-router';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, sizes } from '@/constants/theme';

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
  const stroke = encodeURIComponent(color);
  const fill = focused ? encodeURIComponent('#CCFBF1') : 'none';
  const sw = focused ? '2.2' : '1.9';
  if (key === 'home') {
    return `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/></svg>`;
  }
  if (key === 'health') {
    return `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;
  }
  if (key === 'medication') {
    return `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"><rect x="7.5" y="2.5" width="9" height="19" rx="4.5" transform="rotate(-45 12 12)"/><line x1="8.8" y1="15.2" x2="15.2" y2="8.8"/></svg>`;
  }
  if (key === 'claim') {
    return `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2"/><line x1="9" y1="9" x2="15" y2="9"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="12" y2="17"/></svg>`;
  }
  return `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`;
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
