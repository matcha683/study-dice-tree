// Native (iOS) branches of the notification modules, with Capacitor mocked.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ln = vi.hoisted(() => ({
  pending: [] as { id: number }[],
  schedule: vi.fn(async (_o: { notifications: Record<string, unknown>[] }) => ({ notifications: [] })),
  cancel: vi.fn(async (_o: { notifications: { id: number }[] }) => undefined),
  getPending: vi.fn(async () => ({ notifications: ln.pending })),
  checkPermissions: vi.fn(async () => ({ display: 'granted' })),
  requestPermissions: vi.fn(async () => ({ display: 'granted' })),
}));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: ln }));

import { ALARM_GAP_MS, ALARM_REPEATS, ALARM_SOUND, cancelTimer, scheduleTimer, silenceDueTimers } from '../src/native/timerNotifications';
import { buildReminderNotifications, syncStudyReminders } from '../src/native/studyReminderNotifications';

beforeEach(() => {
  vi.clearAllMocks();
  ln.pending = [];
  ln.checkPermissions.mockResolvedValue({ display: 'granted' });
});

describe('timer alarm notifications (iOS)', () => {
  it('schedules a series of alarm-sound notifications and cancels all of them', async () => {
    const at = Date.now() + 60_000;
    expect(await scheduleTimer('pomo', { at, title: 'T', body: 'B' })).toBe(true);
    const sent = ln.schedule.mock.calls[0][0].notifications;
    expect(sent).toHaveLength(ALARM_REPEATS);
    expect(sent.map((n) => n.id)).toEqual([1001, 1002, 1003]);
    expect(sent.every((n) => n.sound === ALARM_SOUND)).toBe(true);
    expect(sent.map((n) => (n.schedule as { at: Date }).at.getTime())).toEqual([at, at + ALARM_GAP_MS, at + 2 * ALARM_GAP_MS]);

    await cancelTimer('pomo');
    expect(ln.cancel).toHaveBeenLastCalledWith({ notifications: [{ id: 1001 }, { id: 1002 }, { id: 1003 }] });
  });

  it('silenceDueTimers stops only timers that already ended', async () => {
    const now = Date.now();
    await scheduleTimer('pomo', { at: now + 1_000, title: 'T', body: 'B' });
    await scheduleTimer('dice', { at: now + 600_000, title: 'T', body: 'B' });
    ln.cancel.mockClear();
    silenceDueTimers(now + 5_000); // pomo is ringing, dice still counting down
    await vi.waitFor(() => expect(ln.cancel).toHaveBeenCalledTimes(1));
    expect(ln.cancel.mock.calls[0][0].notifications[0].id).toBe(1001);
  });

  it('does not schedule when permission is denied', async () => {
    ln.checkPermissions.mockResolvedValue({ display: 'denied' });
    expect(await scheduleTimer('dice', { at: Date.now() + 60_000, title: 'T', body: 'B' })).toBe(false);
    expect(ln.schedule).not.toHaveBeenCalled();
  });
});

describe('study reminders as weekly notifications (iOS)', () => {
  const rem = { id: 1, on: true, l: '通学（行き）', tm: '07:30', dy: [1, 2, 3, 4, 5], m: '問題を5問解きましょう。' };

  it('creates one weekly notification per selected weekday (1 = Sunday)', () => {
    const list = buildReminderNotifications([rem, { ...rem, id: 2, on: false }, { ...rem, id: 3, tm: '' }]);
    expect(list).toHaveLength(5);
    expect(list[0]).toMatchObject({ id: 2000, title: '通学（行き）', body: '問題を5問解きましょう。', schedule: { on: { weekday: 2, hour: 7, minute: 30 } } });
    expect(list.map((n) => (n.schedule as { on: { weekday: number } }).on.weekday)).toEqual([2, 3, 4, 5, 6]);
  });

  it('caps the number of notifications below the iOS limit', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ ...rem, id: i, dy: [0, 1, 2, 3, 4, 5, 6] }));
    expect(buildReminderNotifications(many).length).toBeLessThanOrEqual(52);
  });

  it('replaces previously scheduled reminder notifications but leaves timers alone', async () => {
    ln.pending = [{ id: 1001 }, { id: 2000 }, { id: 2003 }];
    expect(await syncStudyReminders([rem])).toBe('scheduled');
    expect(ln.cancel).toHaveBeenCalledWith({ notifications: [{ id: 2000 }, { id: 2003 }] });
    expect(ln.schedule.mock.calls[0][0].notifications).toHaveLength(5);
  });

  it('only clears when nothing is enabled', async () => {
    ln.pending = [{ id: 2000 }];
    expect(await syncStudyReminders([{ ...rem, on: false }])).toBe('none');
    expect(ln.schedule).not.toHaveBeenCalled();
    expect(ln.cancel).toHaveBeenCalledTimes(1);
  });
});
