import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { colors, sizes } from '@/constants/theme';
import type { DrugInfo } from './types';

export function DrugDetailModal({
  visible,
  drugNameFallback,
  info,
  onClose,
  primaryActionLabel,
  onPrimaryAction,
}: {
  visible: boolean;
  drugNameFallback?: string;
  info: DrugInfo | null;
  onClose: () => void;
  primaryActionLabel?: string;
  onPrimaryAction?: (info: DrugInfo) => void;
}) {
  if (!visible) return null;

  const title = info?.item_name || drugNameFallback || '의약품 정보';
  const warnBody = [info?.atpn_warn, info?.atpn].filter(Boolean).join('\n\n');

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {info?.source || '식약처 공식 의약품 정보'}
                {info?.etc_otc ? ` · ${info.etc_otc}` : ''}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="닫기"
              style={styles.closeBtn}
            >
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {info?.item_image ? (
              <Image
                source={{ uri: info.item_image }}
                style={styles.pillImage}
                contentFit="contain"
              />
            ) : null}

            <Text style={styles.title}>{title}</Text>
            {info?.entp_name ? (
              <Text style={styles.entp}>{info.entp_name}</Text>
            ) : null}

            {!info ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>
                  식약처 의약품 DB(e약은요 · 제품 허가정보)에서 이 약과 일치하는 상세 정보를 찾지
                  못했어요.{'\n'}약 정보 탭 상단의 검색창에서 다른 이름으로
                  찾아보실 수 있어요.
                </Text>
              </View>
            ) : (
              <>
                {info.efcy ? (
                  <Section title="💊 효능 · 효과" body={info.efcy} />
                ) : null}
                {info.use_method ? (
                  <Section title="⏰ 복용 방법" body={info.use_method} />
                ) : null}
                {warnBody ? (
                  <Section
                    title="⚠️ 복약 주의사항"
                    body={warnBody}
                    tone="warn"
                  />
                ) : null}
                {info.intrc ? (
                  <Section
                    title="🚫 함께 복용 시 주의 (병용금기)"
                    body={info.intrc}
                    tone="warn"
                  />
                ) : null}
                {info.se ? (
                  <Section title="🩺 알려진 부작용" body={info.se} />
                ) : null}
              </>
            )}
          </ScrollView>

          <View style={styles.actions}>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.cancelBtn,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text style={styles.cancelText}>닫기</Text>
            </Pressable>
            {info && primaryActionLabel && onPrimaryAction ? (
              <Pressable
                onPress={() => onPrimaryAction(info)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.primaryBtn,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={styles.primaryText}>{primaryActionLabel}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

function Section({
  title,
  body,
  tone = 'normal',
}: {
  title: string;
  body: string;
  tone?: 'normal' | 'warn';
}) {
  return (
    <View style={[styles.section, tone === 'warn' && styles.sectionWarn]}>
      <Text
        style={[
          styles.sectionTitle,
          tone === 'warn' && styles.sectionTitleWarn,
        ]}
      >
        {title}
      </Text>
      <Text style={styles.sectionBody}>{body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 32,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.52)',
  },
  card: {
    width: '100%',
    maxWidth: 368,
    maxHeight: '86%',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 18,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  badge: {
    backgroundColor: '#E6F7F2',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.tealDark,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#475569',
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    paddingBottom: 12,
  },
  pillImage: {
    width: '100%',
    height: 112,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    marginBottom: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    lineHeight: 25,
  },
  entp: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  emptyBox: {
    marginTop: 16,
    padding: 16,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyText: {
    fontSize: 14,
    lineHeight: 21,
    color: '#475569',
    textAlign: 'center',
  },
  section: {
    marginTop: 14,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionWarn: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.tealDark,
    marginBottom: 6,
  },
  sectionTitleWarn: {
    color: '#B45309',
  },
  sectionBody: {
    fontSize: 13,
    lineHeight: 20,
    color: '#1E293B',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  cancelBtn: {
    flex: 1,
    height: sizes.touch,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  primaryBtn: {
    flex: 1.4,
    height: sizes.touch,
    borderRadius: 14,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
