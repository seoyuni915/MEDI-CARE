import type { DayDot, DoseLog, MedicationItem, ScheduleItem } from './types';

// 날짜·일정 계산 (기기 시간 기준)
const pad = (n: number) => String(n).padStart(2, '0');
export const DOSE_WINDOW_MINUTES = 120; // 복용 예정 시각 기준 2시간(120분) 경과 시 미복용 처리

export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.slice(0, 5).split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
};

export const currentTimeHHMM = (now = new Date()) =>
  `${pad(now.getHours())}:${pad(now.getMinutes())}`;

export const toDateKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toMonthKey = (year: number, month: number) => `${year}-${pad(month)}`;
export const todayKey = () => toDateKey(new Date());

export function addDaysKey(dateKey: string, days: number) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return toDateKey(new Date(y, m - 1, d + days));
}

export function formatShortDate(dateKey: string) {
  const [, m, d] = dateKey.split('-').map(Number);
  return `${m}월 ${d}일`;
}

export const formatDoseTime = (t: string) => t.slice(0, 5);

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
export const WEEKDAY_LABELS = WEEKDAYS;

export function formatDayTitle(dateKey: string) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const w = new Date(y, m - 1, d).getDay();
  return `${m}월 ${d}일 ${WEEKDAYS[w]}요일`;
}

export interface CalendarCell {
  dateKey: string;
  day: number;
  inMonth: boolean;
}

export function buildCalendar(year: number, month: number): CalendarCell[] {
  const first = new Date(year, month - 1, 1);
  const daysInMonth = new Date(year, month, 0).getDate();
  const cells: CalendarCell[] = [];
  for (let i = first.getDay(); i > 0; i -= 1) {
    const d = new Date(year, month - 1, 1 - i);
    cells.push({ dateKey: toDateKey(d), day: d.getDate(), inMonth: false });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({ dateKey: `${year}-${pad(month)}-${pad(day)}`, day, inMonth: true });
  }
  return cells;
}

export function groupLogsByDay(logs: DoseLog[]) {
  const map = new Map<string, Map<number, DoseLog>>();
  for (const log of logs) {
    const key = log.dosed_at.slice(0, 10);
    if (!map.has(key)) map.set(key, new Map());
    map.get(key)!.set(log.medication_id, log);
  }
  return map;
}

export const isActiveOn = (med: MedicationItem, dateKey: string) =>
  (!med.start_date || dateKey >= med.start_date.slice(0, 10)) &&
  (!med.end_date || dateKey <= med.end_date.slice(0, 10));

const activeMeds = (meds: MedicationItem[], dateKey: string) =>
  meds.filter((m) => isActiveOn(m, dateKey));

function takenCount(meds: MedicationItem[], dayLogs: Map<number, DoseLog> | undefined) {
  if (!dayLogs) return 0;
  return meds.filter((m) => dayLogs.has(m.medication_id)).length;
}

export function dayDot(
  dateKey: string,
  meds: MedicationItem[],
  logsByDay: Map<string, Map<number, DoseLog>>,
  now = new Date(),
): DayDot {
  const today = toDateKey(now);
  if (dateKey > today) return 'none';
  const active = activeMeds(meds, dateKey);
  if (active.length === 0) return 'none';
  const dayLogs = logsByDay.get(dateKey);
  const taken = takenCount(active, dayLogs);
  if (taken >= active.length) return 'all';
  if (taken > 0) return 'partial';
  if (dateKey === today) {
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const hasMissed = active.some(
      (m) => !dayLogs?.has(m.medication_id) && nowMin > toMinutes(m.dose_time) + DOSE_WINDOW_MINUTES,
    );
    return hasMissed ? 'missed' : 'none';
  }
  return 'missed';
}

export function monthlyAdherence(
  year: number,
  month: number,
  meds: MedicationItem[],
  logsByDay: Map<string, Map<number, DoseLog>>,
): number | null {
  const today = todayKey();
  const daysInMonth = new Date(year, month, 0).getDate();
  let sum = 0;
  let days = 0;
  for (let day = 1; day <= daysInMonth; day += 1) {
    const key = `${year}-${pad(month)}-${pad(day)}`;
    if (key > today) break;
    const active = activeMeds(meds, key);
    if (active.length === 0) continue;
    sum += takenCount(active, logsByDay.get(key)) / active.length;
    days += 1;
  }
  if (days === 0) return null;
  return Math.round((sum / days) * 100);
}

export function buildSchedule(
  dateKey: string,
  meds: MedicationItem[],
  logsByDay: Map<string, Map<number, DoseLog>>,
  now = new Date(),
): ScheduleItem[] {
  const today = toDateKey(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const dayLogs = logsByDay.get(dateKey);

  return activeMeds(meds, dateKey)
    .sort((a, b) => a.dose_time.localeCompare(b.dose_time))
    .map((medication) => {
      const log = dayLogs?.get(medication.medication_id) ?? null;
      let status: ScheduleItem['status'];
      if (log) {
        status = 'taken';
      } else if (dateKey < today) {
        status = 'missed';
      } else if (dateKey > today) {
        status = 'upcoming';
      } else {
        const doseMin = toMinutes(medication.dose_time);
        if (nowMin < doseMin) status = 'upcoming';
        else if (nowMin <= doseMin + DOSE_WINDOW_MINUTES) status = 'now';
        else status = 'missed';
      }
      return { medication, status, log };
    });
}
