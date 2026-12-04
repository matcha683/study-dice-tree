// Spaced repetition for questions the user got wrong.
//
// A question enters review when it is answered incorrectly (due tomorrow).
// Each correct answer on/after its due date moves it one step further:
// 1 → 3 → 7 → 14 → 30 days, and after that it "graduates" (no more reviews).
// A wrong answer at any time sends it back to the first step.
// The fields live in the existing per-question record (S.q[id]) as optional
// `n` (step) and `due` (YYYY-MM-DD), so older saved data stays valid.

export const REVIEW_INTERVALS = [1, 3, 7, 14, 30];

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
  // Correct, but not in review, or answered before it was due: nothing changes.
  if (r.due === undefined || r.due > today) return;
  const n = (r.n ?? 0) + 1;
  r.n = n;
  if (n >= REVIEW_INTERVALS.length) delete r.due;
  else r.due = addDays(today, REVIEW_INTERVALS[n]);
}

export const isDue = (r: ReviewRecord | undefined, day: string): boolean => !!(r && r.due && r.due <= day);

/** Number of questions (by id) due on or before `day`. */
export function dueCount(records: Record<string, ReviewRecord>, ids: string[], day: string): number {
  return ids.filter((id) => isDue(records[id], day)).length;
}

/** Human label for the step, e.g. 「次は3日後」. */
export function nextLabel(r: ReviewRecord | undefined): string {
  if (!r || r.due === undefined) return r && (r.n ?? 0) >= REVIEW_INTERVALS.length ? '復習完了' : '';
  return `次の復習 ${r.due.slice(5).replace('-', '/')}`;
}
