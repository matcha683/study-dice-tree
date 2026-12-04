// The app's "day" runs from 4:00 to 27:59 (= 3:59 the next morning), so a late-night
// session still counts toward the day it started in (streaks, daily totals, review dates…).

/** Hour at which a new app day starts. */
export const DAY_START_HOUR = 4;
const SHIFT_MS = DAY_START_HOUR * 3600 * 1000;

/** Calendar date key YYYY-MM-DD of a Date as it is (no shift). */
export const ymd = (d: Date): string =>
  d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

/**
 * A Date moved back by DAY_START_HOUR: its calendar date and weekday are those of the app day.
 * Use for day arithmetic (setDate) and then read it with `ymd`, `getDay`, `getDate`.
 */
export const appNow = (now: Date = new Date()): Date => new Date(now.getTime() - SHIFT_MS);

/** App-day key of an instant: 2026-12-05 03:30 → "2026-12-04". */
export const appDay = (now: Date = new Date()): string => ymd(appNow(now));

/**
 * The real instant of a wall-clock time "HH:MM" inside app day `day`.
 * Times before DAY_START_HOUR belong to the next calendar date (e.g. 01:00 of 12-04 is 12-05 01:00).
 */
export function appDayTime(day: string, hour: number, minute: number): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d + (hour < DAY_START_HOUR ? 1 : 0), hour, minute);
}
