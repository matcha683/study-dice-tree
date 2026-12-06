// 学習リマインダー (home tab) as repeating iOS local notifications.
//
// Each enabled reminder gets one notification per selected weekday, repeating
// every week at the set time, so it fires even when the app is closed.
// Whenever the reminders change, every previously scheduled reminder
// notification is cancelled and the current set is scheduled again.
// On the web this is a no-op: the page keeps its original in-app check.
import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications';
import { enqueue, ensureNotificationPermission, isNative } from './timerNotifications';

/** IDs 2000–2999 belong to study reminders (timers use 1001–1013). */
const BASE_ID = 2000;
const ID_RANGE = 1000;
/** iOS keeps at most 64 pending notifications per app; leave room for the timers. */
export const MAX_REMINDER_NOTIFICATIONS = 52;

export interface StudyReminder {
  id: number;
  on: boolean;
  /** label, e.g. 通学（行き） */
  l: string;
  /** "HH:MM" */
  tm: string;
  /** weekdays, 0 = Sunday … 6 = Saturday (same as Date#getDay) */
  dy: number[];
  /** message */
  m: string;
}

export type ReminderSyncResult = 'scheduled' | 'none' | 'denied' | 'web';

/** Build the notifications for the enabled reminders (exported for tests). */
export function buildReminderNotifications(rems: StudyReminder[]): LocalNotificationSchema[] {
  const out: LocalNotificationSchema[] = [];
  for (const r of rems) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(r.tm || '');
    if (!r.on || !m) continue;
    const hour = Number(m[1]),
      minute = Number(m[2]);
    for (const d of [...new Set(r.dy)].sort()) {
      if (d < 0 || d > 6) continue;
      out.push({
        id: BASE_ID + out.length,
        title: r.l || '学習リマインダー',
        body: r.m || '勉強の時間です。',
        // `on` becomes a repeating calendar trigger on iOS (weekday: 1 = Sunday).
        schedule: { on: { weekday: d + 1, hour, minute }, allowWhileIdle: true },
        extra: { kind: 'studyReminder', rid: r.id },
      });
    }
  }
  return out.slice(0, MAX_REMINDER_NOTIFICATIONS);
}

/** Replace all scheduled reminder notifications with the given reminders. */
export function syncStudyReminders(rems: StudyReminder[]): Promise<ReminderSyncResult | undefined> {
  if (!isNative()) return Promise.resolve('web');
  const list = buildReminderNotifications(rems);
  return enqueue(async (): Promise<ReminderSyncResult> => {
    const pending = await LocalNotifications.getPending();
    const old = pending.notifications.filter((n) => n.id >= BASE_ID && n.id < BASE_ID + ID_RANGE).map((n) => ({ id: n.id }));
    if (old.length) await LocalNotifications.cancel({ notifications: old });
    if (!list.length) return 'none';
    if (!(await ensureNotificationPermission())) return 'denied';
    await LocalNotifications.schedule({ notifications: list });
    return 'scheduled';
  });
}

/* ------------------------------------------------ [app] review reminder */

/** 「今日の復習」 notices: the next review day (ID 3000) and one follow-up a few days later (ID 3001). */
const REVIEW_IDS = [3000, 3001];

export interface ReviewNotice {
  /** epoch ms to notify */
  at: number;
  /** questions due at that time */
  count: number;
  /** the gentle follow-up when the app stayed closed */
  nudge?: boolean;
}

/**
 * Replace the pending review notices with `next` (or just clear them when empty).
 * The page recomputes this after every answer and when the app goes to the background.
 */
export function syncReviewNotification(next: ReviewNotice[]): Promise<ReminderSyncResult | undefined> {
  if (!isNative()) return Promise.resolve('web');
  return enqueue(async (): Promise<ReminderSyncResult> => {
    await LocalNotifications.cancel({ notifications: REVIEW_IDS.map((id) => ({ id })) });
    const list = next.filter((n) => n.count > 0 && n.at > Date.now()).slice(0, REVIEW_IDS.length);
    if (!list.length) return 'none';
    if (!(await ensureNotificationPermission())) return 'denied';
    await LocalNotifications.schedule({
      notifications: list.map((n, i) => ({
        id: REVIEW_IDS[i],
        title: '今日の復習',
        body: n.nudge ? `復習する問題が${n.count}問たまっています。1問だけでも解き直してみませんか。` : `復習する問題が${n.count}問あります。忘れる前に解き直しましょう。`,
        schedule: { at: new Date(n.at), allowWhileIdle: true },
        extra: { kind: 'review' },
      })),
    });
    return 'scheduled';
  });
}
