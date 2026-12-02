// Timer-end notifications.
//
// iOS (Capacitor): the end of a timer is registered with the system as a local
// notification, so the sound plays even when the screen is locked or the app is
// closed. Pausing / resetting / cancelling removes the pending notification.
//
// Web (e.g. checking on Windows): falls back to setTimeout + the Web Notification
// API, and calls `onWebFire` so the page can play its own alarm sound.
//
// All operations are serialized through one queue so that a quick
// "start → pause" can never leave a stale notification behind
// (the cancel always runs after the schedule it is meant to undo).
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

export type TimerKind = 'pomo' | 'dice';

const IDS: Record<TimerKind, number> = { pomo: 1001, dice: 1002 };
const webTimers: Partial<Record<TimerKind, ReturnType<typeof setTimeout>>> = {};

let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(task: () => Promise<T>): Promise<T | undefined> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run.catch((e: unknown) => {
    console.warn('[timerNotifications]', e);
    return undefined;
  });
}

export const isNative = (): boolean => Capacitor.isNativePlatform();

/** Ask for notification permission. Resolves to true when notifications can be shown. */
export async function ensureNotificationPermission(): Promise<boolean> {
  if (isNative()) {
    const cur = await LocalNotifications.checkPermissions();
    if (cur.display === 'granted') return true;
    if (cur.display === 'denied') return false;
    const req = await LocalNotifications.requestPermissions();
    return req.display === 'granted';
  }
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try {
    return (await Notification.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

function clearWebTimer(kind: TimerKind): void {
  const h = webTimers[kind];
  if (h !== undefined) clearTimeout(h);
  delete webTimers[kind];
}

export interface ScheduleOptions {
  /** epoch milliseconds when the timer ends */
  at: number;
  title: string;
  body: string;
  /** Web only: called when the fallback timer fires (play a sound, etc.). */
  onWebFire?: () => void;
}

/**
 * Register the end-of-timer notification. Any notification already scheduled
 * for the same timer is replaced. Resolves to true when it was scheduled.
 */
export function scheduleTimer(kind: TimerKind, opts: ScheduleOptions): Promise<boolean | undefined> {
  return enqueue(async () => {
    await cancelNow(kind);
    if (opts.at <= Date.now()) return false;
    if (isNative()) {
      if (!(await ensureNotificationPermission())) return false;
      await LocalNotifications.schedule({
        notifications: [
          {
            id: IDS[kind],
            title: opts.title,
            body: opts.body,
            // No `sound` → iOS plays the default notification sound.
            schedule: { at: new Date(opts.at), allowWhileIdle: true },
          },
        ],
      });
      return true;
    }
    // Web fallback. Permission is requested but never required: the sound still plays.
    void ensureNotificationPermission();
    webTimers[kind] = setTimeout(() => {
      delete webTimers[kind];
      try {
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification(opts.title, { body: opts.body, tag: 'sdt-' + kind });
        }
      } catch {
        /* some browsers only allow notifications from a service worker */
      }
      opts.onWebFire?.();
    }, opts.at - Date.now());
    return true;
  });
}

async function cancelNow(kind: TimerKind): Promise<void> {
  clearWebTimer(kind);
  if (isNative()) {
    await LocalNotifications.cancel({ notifications: [{ id: IDS[kind] }] });
  }
}

/** Remove the pending notification of a timer (pause / reset / cancel / finish). */
export function cancelTimer(kind: TimerKind): Promise<void | undefined> {
  return enqueue(() => cancelNow(kind));
}
