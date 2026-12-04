// App-level native events for the focus features.
//
// - studydicetree://… links (iOS Shortcuts automation 「Instagramを開いたとき → URLを開く」
//   brings the user back here). Needs CFBundleURLTypes in ios/App/App/Info.plist.
// - Taps on our local notifications (a study reminder opens the 2-minute start, etc.).
// - The gentle 「木が待っています」 notification after leaving a focus session (ID 1021).
// Everything is a no-op on the web.
import { App } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { enqueue, isNative } from './timerNotifications';

/** One notification only, cancelled when the user comes back. */
export const AWAY_ID = 1021;
export const APP_SCHEME = 'studydicetree';

export type AppLink = 'focus' | 'start' | 'quiz' | 'unknown';

/** studydicetree://focus → 'focus' (exported for tests). */
export function parseAppLink(url: string): AppLink {
  const m = /^studydicetree:\/\/([a-z]+)/i.exec(url.trim());
  const k = m ? m[1].toLowerCase() : '';
  return k === 'focus' || k === 'start' || k === 'quiz' ? k : 'unknown';
}

export type NotificationTap = 'reminder' | 'review' | 'away' | 'other';

/** Map a notification's `extra` to what the app should open (exported for tests). */
export function tapKind(extra: unknown): NotificationTap {
  const k = extra && typeof extra === 'object' ? (extra as { kind?: unknown }).kind : undefined;
  if (k === 'studyReminder') return 'reminder';
  if (k === 'review') return 'review';
  if (k === 'away') return 'away';
  return 'other';
}

/** Listen for links and notification taps (call once at startup). */
export function listenAppEvents(onLink: (l: AppLink) => void, onTap: (t: NotificationTap) => void): void {
  if (!isNative()) return;
  void App.addListener('appUrlOpen', (e) => onLink(parseAppLink(e.url)));
  void LocalNotifications.addListener('localNotificationActionPerformed', (a) => onTap(tapKind(a.notification.extra)));
}

/** Schedule the single 「戻ってきて」 notification (permission was asked when timers were set). */
export function scheduleAwayNotice(at: number, body: string): Promise<unknown> {
  if (!isNative()) return Promise.resolve();
  return enqueue(async () => {
    // One bridge call only: the WebView may be suspended right after going to the background.
    // Scheduling the same id replaces any older one.
    await LocalNotifications.schedule({
      notifications: [{ id: AWAY_ID, title: '集中タイム中です', body, schedule: { at: new Date(at), allowWhileIdle: true }, extra: { kind: 'away' } }],
    });
  });
}

export function cancelAwayNotice(): Promise<unknown> {
  if (!isNative()) return Promise.resolve();
  return enqueue(() => LocalNotifications.cancel({ notifications: [{ id: AWAY_ID }] }));
}
