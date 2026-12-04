// Focus-session logic (pure functions, no DOM): leave tracking, the unharmed bonus,
// and the weekly summary ("Study Wrapped").
//
// Leaving the app is detected by the page (visibilitychange). A screen lock looks the
// same as switching apps, so leaving is never punished: it is only counted, a short
// absence (≤ LEAVE_GRACE_SEC) is ignored, and the user can undo the last count.
import type { FocusRun, LogEntry } from '../legacy/types';
import { addDays } from './review';

/** Absences up to this many seconds are not counted (checking a notification, etc.). */
export const LEAVE_GRACE_SEC = 10;
/** The gentle 「木が待っています」 notification fires this long after leaving. */
export const AWAY_NOTICE_DELAY_SEC = 12;
/** Sessions at least this long without leaving earn a leaf. */
export const UNHARMED_MIN_SEC = 600;
/** Leaves starting this soon after launching the Focus-mode shortcut are ignored. */
export const SHORTCUT_GRACE_MS = 30_000;

export function newRun(intent: string, now: number, quick = false): FocusRun {
  const r: FocusRun = { t: now, in: intent.trim().slice(0, 60), lv: 0, aw: 0 };
  if (quick) r.q = true;
  return r;
}

/** The app went to the background. */
export function markHidden(r: FocusRun, now: number): void {
  if (r.la === undefined) r.la = now;
}

/**
 * The app is visible again. Returns the counted seconds away (0 when not counted:
 * within the grace period, or ignored because of the Focus-mode shortcut).
 */
export function markVisible(r: FocusRun, now: number): number {
  if (r.la === undefined) return 0;
  const sec = Math.round((now - r.la) / 1000),
    ignored = r.ig !== undefined && r.la < r.ig;
  delete r.la;
  if (ignored || sec <= LEAVE_GRACE_SEC) return 0;
  r.lv++;
  r.aw += sec;
  r.last = sec;
  return sec;
}

/** 「調べ物だった」: do not count the last leave. */
export function undoLeave(r: FocusRun): void {
  if (!r.last) return;
  r.lv = Math.max(0, r.lv - 1);
  r.aw = Math.max(0, r.aw - r.last);
  delete r.last;
}

/** Bonus minutes for a session finished without leaving (5% of the time, at least 1). */
export const unharmedBonus = (sec: number, leaves: number): number =>
  leaves === 0 && sec >= UNHARMED_MIN_SEC ? Math.max(1, Math.round((sec / 60) * 0.05)) : 0;

/* ------------------------------------------------------- weekly summary */

export interface StudyType {
  name: string;
  text: string;
}

export interface WeekSummary {
  /** Monday YYYY-MM-DD */
  start: string;
  /** minutes this week / the week before */
  total: number;
  prev: number;
  /** days with any study */
  days: number;
  best: { d: string; min: number } | null;
  /** top subjects by minutes */
  top: [string, number][];
  sessions: number;
  /** average self-rated focus (1–5), null when never rated */
  focusAvg: number | null;
  /** sessions finished without leaving the app */
  unharmed: number;
  type: StudyType;
}

const sum = (o?: Record<string, number>): number => Object.values(o || {}).reduce((a, b) => a + b, 0);
const weekDays = (start: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(start, i));

function studyType(total: number, days: number, best: number, weekend: number): StudyType {
  if (total <= 0) return { name: 'おやすみ週', text: '休んだ週も、木は生きています。今週は2分だけから始めましょう。' };
  if (days >= 6) return { name: 'コツコツ型', text: 'ほぼ毎日続けました。この習慣がいちばんの武器です。' };
  if (weekend >= total * 0.6) return { name: '週末まとめ型', text: '週末にまとめて進めました。平日に5分だけ足すと、記憶に残りやすくなります。' };
  if (days <= 3 && best >= total * 0.5) return { name: '一点集中型', text: '集中した日の勢いがすごい週でした。次は間の日にも少しだけ。' };
  return { name: 'バランス型', text: '無理のないペースで進められました。この調子です。' };
}

/** Summary of the week starting on Monday `start` (YYYY-MM-DD). */
export function weekSummary(agg: Record<string, Record<string, number>>, logs: LogEntry[], start: string): WeekSummary {
  const ds = weekDays(start),
    prevDs = weekDays(addDays(start, -7)),
    mins = ds.map((d) => sum(agg[d])),
    total = mins.reduce((a, b) => a + b, 0),
    prev = prevDs.reduce((a, d) => a + sum(agg[d]), 0),
    bi = mins.indexOf(Math.max(...mins)),
    subj: Record<string, number> = {};
  ds.forEach((d) => {
    for (const k in agg[d] || {}) subj[k] = (subj[k] || 0) + agg[d][k];
  });
  const inWeek = logs.filter((l) => l.d >= ds[0] && l.d <= ds[6]),
    rated = inWeek.filter((l) => typeof l.fc === 'number'),
    weekend = mins[5] + mins[6],
    days = mins.filter((m) => m > 0).length;
  return {
    start,
    total,
    prev,
    days,
    best: total > 0 ? { d: ds[bi], min: mins[bi] } : null,
    top: Object.entries(subj)
      .filter((x) => x[1] > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3),
    sessions: inWeek.length,
    focusAvg: rated.length ? Math.round((rated.reduce((a, l) => a + (l.fc as number), 0) / rated.length) * 10) / 10 : null,
    unharmed: inWeek.filter((l) => l.lv === 0 && l.sec >= UNHARMED_MIN_SEC).length,
    type: studyType(total, days, mins[bi] || 0, weekend),
  };
}

/** Days with study in the week starting `start` (for the 「週◯日」 goal). */
export const studyDaysInWeek = (dm: Record<string, number>, start: string): number =>
  weekDays(start).filter((d) => (dm[d] || 0) > 0).length;
