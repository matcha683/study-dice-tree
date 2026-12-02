// iOS Reminders integration via the Shortcuts URL scheme.
// The user creates a shortcut named `StudyDiceAddReminder` on the iPhone
// (see ReminderGuideModal); this module only builds and opens the URL.
import { Capacitor } from '@capacitor/core';
import { AppLauncher } from '@capacitor/app-launcher';

export const REMINDER_SHORTCUT = 'StudyDiceAddReminder';

/** Event the page dispatches to open the React guide modal. */
export const REMINDER_GUIDE_EVENT = 'sdt:reminder-guide';
export interface ReminderGuideDetail {
  /** Task text waiting to be registered once the user has read the guide. */
  text?: string;
}

export function openReminderGuide(detail: ReminderGuideDetail = {}): void {
  window.dispatchEvent(new CustomEvent<ReminderGuideDetail>(REMINDER_GUIDE_EVENT, { detail }));
}

export const reminderUrl = (text: string): string =>
  'shortcuts://run-shortcut?name=' + encodeURIComponent(REMINDER_SHORTCUT) + '&input=text&text=' + encodeURIComponent(text);

const isAppleMobile = (): boolean =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export type OpenResult = 'opened' | 'unsupported';

/** Open an external URL (shortcuts://…) from the app or from a browser. */
export async function openExternalUrl(url: string): Promise<OpenResult> {
  if (Capacitor.isNativePlatform()) {
    try {
      await AppLauncher.openUrl({ url });
      return 'opened';
    } catch {
      /* fall through to plain navigation */
    }
  }
  if (!Capacitor.isNativePlatform() && !isAppleMobile()) return 'unsupported';
  window.location.href = url;
  return 'opened';
}

/**
 * Send one task to iOS Reminders through the shortcut.
 * On a non-iOS browser the text is copied to the clipboard instead.
 */
export async function addToReminders(text: string): Promise<OpenResult> {
  const t = text.trim().slice(0, 300);
  const r = await openExternalUrl(reminderUrl(t));
  if (r === 'unsupported') {
    try {
      await navigator.clipboard.writeText(t);
    } catch {
      /* clipboard may be blocked; the caller shows a message either way */
    }
  }
  return r;
}
