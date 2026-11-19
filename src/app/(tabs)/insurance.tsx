import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '@/components/ui';

export default function InsuranceTab() {
  return (
    <Screen background="#FFFFFF">
      <View style={styles.wrap}>
        <Text style={styles.title}>보험 진단</Text>
        <Text style={styles.sub}>AI 보장 진단 및 맞춤 상품 비교 기능은 준비 중이에요.</Text>
        <TouchableOpacity style={styles.btn} onPress={() => router.replace('/home')}>
          <Text style={styles.btnText}>홈으로 돌아가기</Text>
        </TouchableOpacity>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { fontSize: 22, fontWeight: '800', color: '#1E293B', marginBottom: 8 },
  sub: { fontSize: 14, color: '#64748B', textAlign: 'center', marginBottom: 20 },
  btn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#1E9886',
  },
  btnText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
});
