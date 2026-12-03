import { Platform, Alert } from 'react-native';

// 만 나이
export function manAge(birthDate: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const now = new Date();
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < mo || (now.getMonth() + 1 === mo && now.getDate() < d)) age -= 1;
  return age;
}

// 1962-10-15 → 1962년 10월 15일
export function formatBirth(birthDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate);
  if (!m) return birthDate;
  return `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일`;
}

// 01012345678 → 010-1234-5678
export function formatPhone(raw: string): string {
  const d = raw.replace(/\D/g, '');
  if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return raw;
}

// 입력 중 생년월일 자동 하이픈: 19621015 → 1962-10-15
export function maskBirthInput(text: string): string {
  const d = text.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return `${d.slice(0, 4)}-${d.slice(4)}`;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
}

// A+ → Rh+ A형
export function formatBloodType(v: string): string {
  const m = /^(A|B|O|AB)([+-])$/.exec(v);
  if (!m) return v;
  return `Rh${m[2]} ${m[1]}형`;
}

export interface DialogRequest {
  kind: 'alert' | 'confirm';
  title: string;
  message?: string;
  confirmLabel?: string;
  resolve: (confirmed: boolean) => void;
}

type DialogHandler = (req: DialogRequest) => void;
let dialogHandler: DialogHandler | null = null;

export function registerDialogHandler(handler: DialogHandler | null) {
  dialogHandler = handler;
}

// 앱 전역 커스텀 모달 우선, 미마운트 시에만 기본 Alert 폴백
export function confirmDialog(title: string, message: string, confirmLabel = '확인'): Promise<boolean> {
  if (dialogHandler) {
    return new Promise((resolve) => {
      dialogHandler!({ kind: 'confirm', title, message, confirmLabel, resolve });
    });
  }
  if (Platform.OS === 'web') {
    return Promise.resolve(globalThis.confirm?.(`${title}\n\n${message}`) ?? true);
  }
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: '취소', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmLabel, style: 'destructive', onPress: () => resolve(true) },
    ]);
  });
}

// 앱 전역 커스텀 모달 우선, 미마운트 시에만 기본 Alert 폴백
export function notify(title: string, message?: string) {
  if (dialogHandler) {
    dialogHandler({ kind: 'alert', title, message, confirmLabel: '확인', resolve: () => {} });
    return;
  }
  if (Platform.OS === 'web') {
    globalThis.alert?.(message ? `${title}\n\n${message}` : title);
    return;
  }
  Alert.alert(title, message);
}
