// Spaced repetition for every answered question.
//
// A wrong answer schedules it for tomorrow; a first correct answer for 3 days later
// (7 days when the user was sure). Each correct answer on/after its due date moves it one
// step further: 1 → 3 → 7 → 14 → 30 → 60 → 120 → 240 days, then it stays at 240 days —
// there is no "graduation", because exams can be months away (Cepeda et al. 2008: the best
// gap grows with how long the memory must last). A wrong answer sends it back to step 0.
// The fields live in the existing per-question record (S.q[id]) as optional
// `n` (step) and `due` (YYYY-MM-DD), so older saved data stays valid.

export const REVIEW_INTERVALS = [1, 3, 7, 14, 30, 60, 120, 240];
const LAST = REVIEW_INTERVALS.length - 1;

export interface ReviewRecord {
  w: number;
  m: boolean;
  /** review step (index into REVIEW_INTERVALS) */
  n?: number;
  /** next review date YYYY-MM-DD; undefined = not in review */
  due?: string;
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** YYYY-MM-DD of `day` + `n` days (local calendar). */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const x = new Date(y, m - 1, d + n);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}

/** How sure the user was before answering (optional). */
export type Confidence = 'sure' | 'maybe' | 'guess';

/**
 * Update a record after an answer given on `today`.
 * Confidence adjusts the schedule:
 * - wrong although 'sure' → due again today (hypercorrection: confident errors corrected soon stick best)
 * - correct by 'guess' → not learned yet: reviewed tomorrow, without counting as a mistake
 */
export function applyReview(r: ReviewRecord, correct: boolean, today: string, conf?: Confidence): void {
  if (!correct) {
    r.n = 0;
    r.due = conf === 'sure' ? today : addDays(today, REVIEW_INTERVALS[0]);
    return;
  }
  if (conf === 'guess') {
    r.n = 0;
    r.due = addDays(today, REVIEW_INTERVALS[0]);
    return;
  }
  // First correct answer (or an old record without a schedule): start the schedule.
  if (r.due === undefined) {
    r.n = conf === 'sure' ? 2 : 1;
    r.due = addDays(today, REVIEW_INTERVALS[r.n]);
    return;
  }
  // Answered before it was due: nothing changes.
  if (r.due > today) return;
  const n = Math.min(LAST, (r.n ?? 0) + 1);
  r.n = n;
  r.due = addDays(today, REVIEW_INTERVALS[n]);
}

/**
 * Records saved before every question was scheduled (no `due`): give them one, spread over
 * the coming days so they do not all come back at once. Returns how many were scheduled.
 */
export function scheduleLegacy(records: Record<string, ReviewRecord>, today: string): number {
  let k = 0;
  for (const id of Object.keys(records)) {
    const r = records[id];
    if (!r || r.due !== undefined) continue;
    if ((r.n ?? 0) >= 5) {
      r.n = 4; // finished the old 30-day schedule: next is 30 → 60 days
      r.due = addDays(today, 7 + (k % 21));
    } else {
      r.n = r.w && !r.m ? 0 : 1;
      r.due = addDays(today, 1 + (k % 7));
    }
    k++;
  }
  return k;
}

export const isDue = (r: ReviewRecord | undefined, day: string): boolean => !!(r && r.due && r.due <= day);

/** Number of questions (by id) due on or before `day`. */
export function dueCount(records: Record<string, ReviewRecord>, ids: string[], day: string): number {
  return ids.filter((id) => isDue(records[id], day)).length;
}

/** Human label for the step, e.g. 「次は3日後」. */
export function nextLabel(r: ReviewRecord | undefined): string {
  if (!r || r.due === undefined) return '';
  return `次の復習 ${r.due.slice(5).replace('-', '/')}`;
}
