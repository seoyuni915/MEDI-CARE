import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type { WidgetId } from '../../../types/database';
import { colors, sizes } from '@/constants/theme';
import { WIDGET_CATALOG } from './constants';

interface WidgetEditorSheetProps {
  visible: boolean;
  activeWidgets: WidgetId[];
  saving?: boolean;
  onClose: () => void;
  onApply: (nextActive: WidgetId[]) => void;
}

// 프레임 7 — 맞춤 건강 위젯 추가 · 편집 (하단 슬라이드 바텀시트)
export default function WidgetEditorSheet({
  visible,
  activeWidgets,
  saving = false,
  onClose,
  onApply,
}: WidgetEditorSheetProps) {
  const [selected, setSelected] = useState<WidgetId[]>(activeWidgets);
  const translateY = useSharedValue(520);
  const backdropOpacity = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setSelected(activeWidgets);
      backdropOpacity.value = withTiming(1, { duration: 220 });
      translateY.value = withTiming(0, {
        duration: 280,
        easing: Easing.out(Easing.cubic),
      });
    } else {
      backdropOpacity.value = 0;
      translateY.value = 520;
    }
  }, [visible, activeWidgets, backdropOpacity, translateY]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const toggleWidget = (id: WidgetId) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.root}>
        {/* 배경 딤 */}
        <Animated.View style={[styles.backdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>

        {/* 하단 슬라이드 시트 */}
        <Animated.View style={[styles.sheet, sheetStyle]}>
          <View style={styles.handleBar} />

          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>맞춤 건강 위젯 추가 · 편집</Text>
              <Text style={styles.subtitle}>
                건강관리 화면에서 매일 확인할 항목을 골라주세요
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="닫기"
              style={styles.closeBtn}
            >
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            {WIDGET_CATALOG.map((item) => {
              const isActive = selected.includes(item.id);
              return (
                <Pressable
                  key={item.id}
                  onPress={() => toggleWidget(item.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isActive }}
                  style={({ pressed }) => [
                    styles.card,
                    isActive && styles.cardActive,
                    pressed && { opacity: 0.9 },
                  ]}
                >
                  <View style={styles.cardText}>
                    <Text
                      style={[
                        styles.cardTitle,
                        isActive && styles.cardTitleActive,
                      ]}
                    >
                      {item.sheetTitle}
                    </Text>
                    <Text style={styles.cardSub}>{item.sheetSub}</Text>
                  </View>

                  <View
                    style={[
                      styles.pill,
                      isActive ? styles.pillActive : styles.pillInactive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        isActive
                          ? styles.pillTextActive
                          : styles.pillTextInactive,
                      ]}
                    >
                      {isActive ? '사용 중' : '+ 추가'}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>

          <Pressable
            onPress={() => onApply(selected)}
            disabled={saving}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.applyBtn,
              pressed && { opacity: 0.88 },
              saving && { opacity: 0.7 },
            ]}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.applyBtnText}>선택한 위젯 적용 완료</Text>
            )}
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
  },
  sheet: {
    width: '100%',
    maxWidth: sizes.frameWidth,
    maxHeight: '84%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 28,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 14,
  },
  handleBar: {
    width: 48,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 18,
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
    color: colors.ink,
    letterSpacing: -0.4,
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.muted,
  },
  closeBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 18,
    color: colors.muted,
    fontWeight: '600',
  },
  list: {
    flexGrow: 0,
  },
  listContent: {
    gap: 10,
    paddingBottom: 18,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 15,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1.2,
    borderColor: '#F1F5F9',
    backgroundColor: '#F8FAFC',
    gap: 12,
  },
  cardActive: {
    borderColor: '#1E9886',
    backgroundColor: '#E9F8F4',
  },
  cardText: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.ink,
    marginBottom: 3,
  },
  cardTitleActive: {
    color: '#0F6B5E',
  },
  cardSub: {
    fontSize: 12,
    fontWeight: '500',
    color: '#64748B',
  },
  pill: {
    minWidth: 64,
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillActive: {
    backgroundColor: '#1E9886',
  },
  pillInactive: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  pillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  pillTextActive: {
    color: '#FFFFFF',
  },
  pillTextInactive: {
    color: '#475569',
  },
  applyBtn: {
    height: 52,
    borderRadius: 14,
    backgroundColor: '#1E9886',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  applyBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
