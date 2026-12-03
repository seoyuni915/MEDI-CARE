import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { getItem, setItem } from '@/lib/storage';
import { addDaysKey, isActiveOn, todayKey } from './schedule';
import type { MedicationItem } from './types';

// 복용 시간 알림 (M-01-6):
// DAILY 무한 반복을 쓰지 않고, 실제 복용 기간(start_date ~ end_date)에 해당하는
// 정확한 날짜·시각(DATE 단발 트리거)만 예약해 미등록 날짜/기간 종료 후 알림 발송을 방지한다.
const ID_PREFIX = 'medication-';
const CHANNEL_ID = 'medication';
const REMINDER_ENABLED_KEY = 'medicare.dose_reminder_enabled';
const MAX_SCHEDULE_DAYS = 14; // 앞으로 최대 14일치만 예약
const MAX_NOTIFICATIONS = 50; // iOS 로컬 알림 상한(64개) 여유 확보

export async function getDoseReminderEnabled(): Promise<boolean> {
  const saved = await getItem(REMINDER_ENABLED_KEY);
  return saved !== 'false';
}

export async function setDoseReminderEnabled(enabled: boolean): Promise<void> {
  await setItem(REMINDER_ENABLED_KEY, enabled ? 'true' : 'false');
  if (!enabled) {
    await cancelAllDoseReminders();
  }
}

export async function cancelAllDoseReminders(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter(
          (n) =>
            n.identifier.startsWith(ID_PREFIX) ||
            n.content?.title === '복약 알림',
        )
        .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
    );
  } catch {
    // 무시
  }
}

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

function buildLocalDate(dateKey: string, hour: number, minute: number): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d, hour, minute, 0, 0);
}

/**
 * 등록된 약의 실제 복용 기간(start_date ~ end_date)에 해당하는
 * 미래 날짜·시각만 단발 DATE 알림으로 동기화한다.
 * @param meds 사용자의 처방약 목록
 * @param takenTodayIds 오늘 이미 복용 인증을 마친 medication_id 집합
 */
export async function syncDoseReminders(
  meds: MedicationItem[],
  takenTodayIds?: Set<number>,
) {
  if (Platform.OS === 'web') return;
  try {
    // 기존 DAILY 반복 알림 및 이전 예약 전체 정리
    await cancelAllDoseReminders();

    const enabled = await getDoseReminderEnabled();
    if (!enabled || meds.length === 0) return;
    if (!(await ensurePermission())) return;

    const now = new Date();
    const today = todayKey();

    const candidates: {
      identifier: string;
      fireDate: Date;
      drugName: string;
    }[] = [];

    for (let offset = 0; offset < MAX_SCHEDULE_DAYS; offset += 1) {
      const dateKey = addDaysKey(today, offset);

      for (const med of meds) {
        // 복용 기간(start_date ~ end_date)에 해당하지 않는 날짜는 절대 예약하지 않음
        if (!isActiveOn(med, dateKey)) continue;

        // 오늘 이미 복용 완료한 약은 오늘 알림 생략
        if (offset === 0 && takenTodayIds?.has(med.medication_id)) continue;

        const [hour, minute] = med.dose_time.split(':').map(Number);
        if (!Number.isInteger(hour) || !Number.isInteger(minute)) continue;

        const fireDate = buildLocalDate(dateKey, hour, minute);
        // 이미 지난 시각은 예약하지 않음
        if (fireDate.getTime() <= now.getTime()) continue;

        candidates.push({
          identifier: `${ID_PREFIX}${med.medication_id}-${dateKey}`,
          fireDate,
          drugName: med.drug_name,
        });
      }
    }

    // 가까운 시각 순으로 최대 MAX_NOTIFICATIONS개만 예약
    candidates.sort((a, b) => a.fireDate.getTime() - b.fireDate.getTime());
    const toSchedule = candidates.slice(0, MAX_NOTIFICATIONS);

    for (const item of toSchedule) {
      await Notifications.scheduleNotificationAsync({
        identifier: item.identifier,
        content: {
          title: '복약 알림',
          body: `${item.drugName} 복용할 시간이에요`,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: item.fireDate,
          ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
        },
      });
    }
  } catch {
    // 알림 설정 실패는 화면 동작에 영향을 주지 않는다
  }
}
