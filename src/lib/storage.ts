import { Platform } from 'react-native';

// 웹은 localStorage, 모바일은 localStorage 또는 메모리 스토리지 폴백
const memoryStore = new Map<string, string>();

export async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return memoryStore.get(key) ?? null;
    }
  }
  return memoryStore.get(key) ?? null;
}

export async function setItem(key: string, value: string): Promise<void> {
  memoryStore.set(key, value);
  if (Platform.OS === 'web') {
    try {
      globalThis.localStorage?.setItem(key, value);
    } catch {
      // 저장 불가(사생활 보호 모드 등) 시 무시
    }
  }
}

export async function deleteItem(key: string): Promise<void> {
  memoryStore.delete(key);
  if (Platform.OS === 'web') {
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      // 무시
    }
  }
}
