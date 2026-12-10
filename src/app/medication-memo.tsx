import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  BackHeader,
  ErrorText,
  FieldLabel,
  Input,
  PrimaryButton,
  Screen,
} from '@/components/ui';
import { colors, sizes } from '@/constants/theme';
import { ApiError } from '@/lib/api';
import { saveMemo } from '@/features/medication/api';

const MAX = 500;

export default function MedicationMemo() {
  const { logId, name, at, memo: initialMemo } = useLocalSearchParams<{
    logId: string;
    name?: string;
    at?: string;
    memo?: string;
  }>();
  const isEditing = Boolean(initialMemo && initialMemo.trim().length > 0);
  const [memo, setMemo] = useState(initialMemo ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedModalOpen, setSavedModalOpen] = useState(false);

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/medication');
  };

  const save = async () => {
    if (!memo.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      await saveMemo(Number(logId), memo.trim());
      setSavedModalOpen(true);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : '기록하지 못했어요. 다시 시도해 주세요.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <BackHeader
          title={isEditing ? '부작용 · 불편 증상 수정' : '부작용 · 불편 증상 기록'}
          sub="불편했던 증상을 기록해 다음 진료 시 의사에게 보여줘요"
          onBack={handleBack}
        />
        <ScrollView
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
        >
          {name ? (
            <Text style={styles.target}>
              {name}
              {at ? ` · ${at.slice(0, 16)} 복용` : ''}
            </Text>
          ) : null}

          <FieldLabel>어떤 증상이 있었나요?</FieldLabel>
          <Input
            value={memo}
            onChangeText={setMemo}
            placeholder="예: 복용 후 속쓰림, 어지러움"
            multiline
            maxLength={MAX}
            textAlignVertical="top"
            style={styles.textarea}
            accessibilityLabel="불편 증상 메모"
          />
          <Text style={styles.count}>
            {memo.length} / {MAX}
          </Text>

          <ErrorText>{error}</ErrorText>
          <PrimaryButton
            label={isEditing ? '수정 저장하기' : '기록하기'}
            onPress={save}
            disabled={!memo.trim()}
            loading={saving}
            style={{ marginTop: 16 }}
          />
        </ScrollView>
      </KeyboardAvoidingView>

      {/* 저장 완료 앱 중앙 팝업 */}
      <Modal
        visible={savedModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setSavedModalOpen(false);
          handleBack();
        }}
        statusBarTranslucent
      >
        <View style={styles.modalRoot}>
          <View style={styles.modalBackdrop} />
          <View style={styles.modalCard}>
            <View style={styles.modalCheckCircle}>
              <Text style={styles.modalCheckText}>✓</Text>
            </View>
            <Text style={styles.modalTitle}>증상을 기록했어요</Text>
            <Text style={styles.modalDesc}>
              기록한 내용은 다음 진료 시{'\n'}의료진에게 바로 보여줄 수 있어요.
            </Text>
            <Pressable
              onPress={() => {
                setSavedModalOpen(false);
                handleBack();
              }}
              style={({ pressed }) => [
                styles.modalOkBtn,
                pressed && { opacity: 0.88 },
              ]}
            >
              <Text style={styles.modalOkText}>확인</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: sizes.gutter, paddingTop: 12, paddingBottom: 40 },
  target: {
    marginBottom: 20,
    fontSize: 16,
    fontWeight: '700',
    color: colors.tealDark,
  },
  textarea: { height: 180, paddingTop: 16, fontWeight: '500' },
  count: {
    marginTop: 6,
    alignSelf: 'flex-end',
    fontSize: 13,
    color: colors.muted,
  },
  modalRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
  },
  modalCard: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 20,
    alignItems: 'center',
  },
  modalCheckCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#E6F7F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  modalCheckText: { fontSize: 24, fontWeight: '800', color: '#0F766E' },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 8,
  },
  modalDesc: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 20,
  },
  modalOkBtn: {
    alignSelf: 'stretch',
    height: 48,
    borderRadius: 14,
    backgroundColor: '#1E9886',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOkText: { fontSize: 15, fontWeight: '800', color: '#FFFFFF' },
});
