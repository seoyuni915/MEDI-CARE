import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { todayKey } from './schedule';
import type { MedicationItem } from './types';

// 복용 시간 알림 (M-01-6): 약마다 매일 dose_time에 로컬 알림. 웹은 지원하지 않는다.
const ID_PREFIX = 'medication-';
const CHANNEL_ID = 'medication';

let handlerSet = false;

export function setupNotificationHandler() {
  if (Platform.OS === 'web' || handlerSet) return;
  handlerSet = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldPlaySound: true,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
  } catch {
    // 일부 환경에서 무시
  }
}

async function ensurePermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: '복약 알림',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

export async function syncDoseReminders(meds: MedicationItem[]) {
  if (Platform.OS === 'web') return;
  try {
    if (meds.length > 0 && !(await ensurePermission())) return;

    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((n) => n.identifier.startsWith(ID_PREFIX))
        .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
    );

    const today = todayKey();
    for (const med of meds.filter(
      (m) => !m.end_date || m.end_date.slice(0, 10) >= today,
    )) {
      const [hour, minute] = med.dose_time.split(':').map(Number);
      await Notifications.scheduleNotificationAsync({
        identifier: `${ID_PREFIX}${med.medication_id}`,
        content: {
          title: '복약 알림',
          body: `${med.drug_name} 복용할 시간이에요`,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour,
          minute,
          ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
        },
      });
    }
  } catch {
    // 알림 설정 실패는 화면 동작에 영향을 주지 않는다
  }
}
