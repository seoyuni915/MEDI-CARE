import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, sizes } from '@/constants/theme';
import { registerDialogHandler, type DialogRequest } from '@/lib/format';

// 앱 전역 커스텀 중앙 알림/확인 팝업 (브라우저 alert/confirm 대체)
export function DialogHost() {
  const [queue, setQueue] = useState<DialogRequest[]>([]);

  useEffect(() => {
    registerDialogHandler((req) => {
      setQueue((prev) => [...prev, req]);
    });
    return () => registerDialogHandler(null);
  }, []);

  const current = queue[0] ?? null;

  const closeWith = (confirmed: boolean) => {
    if (!current) return;
    const target = current;
    setQueue((prev) => prev.slice(1));
    target.resolve(confirmed);
  };

  if (!current) return null;

  const isConfirm = current.kind === 'confirm';

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => closeWith(false)}
      statusBarTranslucent
    >
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={() => closeWith(false)} />
        <View style={styles.card}>
          <Text style={styles.title}>{current.title}</Text>
          {current.message ? (
            <Text style={styles.message}>{current.message}</Text>
          ) : null}

          <View style={styles.actions}>
            {isConfirm ? (
              <Pressable
                onPress={() => closeWith(false)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.cancelBtn,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={styles.cancelText}>취소</Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={() => closeWith(true)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.confirmBtn,
                isConfirm && styles.confirmDangerBtn,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text style={styles.confirmText}>
                {current.confirmLabel || '확인'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
  },
  card: {
    width: '100%',
    maxWidth: 336,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 20,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  message: {
    marginTop: 10,
    fontSize: 14,
    fontWeight: '500',
    color: '#475569',
    lineHeight: 21,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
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
    fontSize: 15,
    fontWeight: '700',
    color: '#475569',
  },
  confirmBtn: {
    flex: 1,
    height: sizes.touch,
    borderRadius: 14,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmDangerBtn: {
    backgroundColor: colors.error,
  },
  confirmText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
