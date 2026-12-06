// Types for the persisted state of Study Dice Tree.
// The shape (and the short keys) are kept identical to the original
// study-dice-tree.html so that existing localStorage data ("sdt") keeps working.

export type TabId = 'home' | 'goal' | 'pomo' | 'mat' | 'plan' | 'note' | 'quiz' | 'dice' | 'log';
export type DiceMode = 'time' | 'page' | 'quiz';
/** [app] 'card' = flashcard (recall the answer, then rate yourself) */
export type QuestionKind = 'mc' | 'img' | 'num' | 'table' | 'order' | 'card';

export interface TableBlank {
  b: string;
  o: string[];
}
export type TableCell = string | TableBlank;

export interface Question {
  id: string;
  cat: string;
  /** 'q' = 一問一答 (day), 'd' = じっくり (night) */
  t: 'q' | 'd';
  q: string;
  e?: string;
  sub?: string;
  d?: number;
  k?: QuestionKind;
  /** choices for mc / img */
  c?: string[];
  /** answer index (mc/img) or numeric answer (num) */
  a?: number;
  u?: string;
  head?: string[];
  rows?: TableCell[][];
  items?: string[];
  /** [app] answer side of a flashcard (k = 'card') */
  back?: string;
}

export interface QRecord {
  w: number;
  m: boolean;
  /** [app] spaced-repetition step (src/features/review.ts) */
  n?: number;
  /** [app] next review date YYYY-MM-DD */
  due?: string;
  /** [app] the user's own one-line explanation after a mistake */
  x?: string;
}

export interface LogEntry {
  d: string;
  mode: string;
  target: number;
  sec: number;
  lab: string;
  k: string;
  /** [app] intention typed before the session */
  in?: string;
  /** [app] self-rated focus 1–5 */
  fc?: number;
  /** [app] times the app was left (> grace) during the session */
  lv?: number;
  /** [app] what the user recalled right after the session */
  rc?: string;
  /** [app] hour the session ended (0–23) */
  h?: number;
}

/** [app] The focus session in progress (leave tracking etc.). */
export interface FocusRun {
  /** started at (epoch ms) */
  t: number;
  /** intention */
  in: string;
  /** counted leaves */
  lv: number;
  /** seconds away (counted leaves only) */
  aw: number;
  /** left the app at (epoch ms) while hidden */
  la?: number;
  /** leaves that start before this time are ignored (e.g. the Focus-mode shortcut) */
  ig?: number;
  /** length in seconds of the last counted leave (for 「調べ物だった」) */
  last?: number;
  /** quick 2-minute start */
  q?: boolean;
}

export interface Topic {
  id: number;
  cat: string;
  sub: string;
  t: string;
  d: string;
}

export interface DiceSession {
  mode: DiceMode;
  target: number;
  t: number;
  n: number;
  lab: string;
  al?: number;
  /** [app] 「2分だけ」 quick start */
  q?: number;
}

export interface Suggestion {
  task: string;
  reason: string;
  minutes: number;
  tab: TabId;
  local?: number;
}

export interface Reminder {
  id: number;
  on: boolean;
  l: string;
  tm: string;
  dy: number[];
  m: string;
}

export interface Material {
  id: number;
  sub: string;
  name: string;
}

export interface TodoItem {
  id: number;
  t: string;
  done: boolean;
  d?: string;
  dd: string;
}

export interface PlanItem {
  id: string;
  t: string;
  m: number;
  done: boolean;
  rs?: number;
}

export interface PlanDay {
  d: string;
  k: string;
  it: PlanItem[];
}

export interface Plan {
  days: PlanDay[];
  log: { d: string; t: string }[];
  rd: string;
}

export interface CalEvent {
  d: string;
  t: string;
  k: 'test' | 'study' | 'other';
  sub: string;
}

export interface NoteRecord {
  id: number;
  d: string;
  lab: string;
  score: number | null;
  sum: string;
  good: string[];
  bad: string[];
  miss: string[];
  next: string;
}

export interface PeriodGoal {
  k: string;
  h: number;
  t: string;
  done: boolean;
}

export interface Pomodoro {
  w: number;
  b: number;
  l: number;
  ph: 'w' | 'b' | 'l';
  end: number;
  left: number;
  run: boolean;
  cnt: number;
  pd: Record<string, number>;
  c: number;
  mode: 'p' | 'c';
  act: number;
  st: number;
}

export interface AppState {
  xp: number;
  streak: number;
  last: string;
  fz: number;
  logs: LogEntry[];
  q: Record<string, QRecord>;
  cor: number;
  tot: number;
  exam: string;
  custom: Question[];
  sess: DiceSession | null;
  bonus: boolean;
  dm: Record<string, number>;
  topics: Topic[];
  focus: string[];
  dn: number;
  sug: { d: string; cur: Suggestion; prev: string[] } | null;
  rem: Reminder[];
  mat: Material[];
  sel: { m: number | ''; t: string; k: string };
  agg: Record<string, Record<string, number>>;
  ms: { d: string; c: string[] };
  scOn: boolean;
  scName: string;
  dropped: string;
  plan: Plan | null;
  chat: { r: 'u' | 'a'; t: string }[];
  pset: { n: number; mpd: number; k: Record<string, string> };
  cal: CalEvent[];
  notes: NoteRecord[];
  gw: PeriodGoal;
  gm: PeriodGoal;
  goal: { t: string; d: string; steps: TodoItem[] };
  todo: TodoItem[];
  pm: Pomodoro;
  dv: Record<DiceMode, number[]>;
  /** iOSリマインダー連携ガイドを表示済みか（アプリ版で追加） */
  rg: boolean;
  /** [app] XP already shown on the home bar (the bar animates from here to xp). -1 = unknown */
  hx: number;
  /** [app] day the 「今日の教材は決まっていますか？」 question was last asked */
  tdq: string;
  /** [app] daily review notification on/off and time (HH:MM) */
  rvOn: boolean;
  rvTm: string;
  /** [app] focus session in progress */
  fr?: FocusRun | null;
  /** [app] 「あとで箱」: thoughts parked during focus */
  box?: string[];
  /** [app] leaves collected by finishing sessions without leaving the app */
  lf?: number;
  /** [app] week (Monday key) whose summary was last shown */
  wk?: string;
  /** [app] weekly goal: number of study days */
  wd?: number;
  /** [app] skip the 10-second ritual / the reflection */
  rtOff?: boolean;
  rfOff?: boolean;
  /** [app] shortcut that turns on an iOS Focus mode at the start */
  fsc?: string;
  /** [app] ambient sound during focus: '' | rain | wave | fire | brown */
  amb?: string;
  /** [app] first-run setup done (existing users are marked done automatically) */
  ob?: boolean;
  /** [app] notify once when leaving during focus (opt-in) */
  awOn?: boolean;
  /** [app] the ritual checklist was shown once */
  rtSeen?: boolean;
  /** [app] last answers, 1 = correct (for 直近の正答率) */
  ra?: number[];
  /** [app] day the last backup was saved outside the app */
  bk?: string;
  /** [app] day of the last automatic snapshot in Files */
  snap?: string;
  /** [app] hide the choices until the user has recalled an answer (default on) */
  rcOff?: boolean;
  /** [app] ask confidence before answering / ask for a one-line explanation after a mistake (opt-in) */
  cfOn?: boolean;
  sxOn?: boolean;
  /** [app] reviews done today and an optional lower cap for today (after a break) */
  rvd?: { d: string; n: number; lim?: number };
  /** [app] daily review cap (default 20) */
  rvMax?: number;
  /** [app] 「次はここから」: the first step for next time */
  nx?: string;
  /** [app] day the 「おかえりなさい」 screen was shown */
  wb?: string;
  /** [app] last day the app was opened */
  lo?: string;
  /** [app] day the user chose 「今日はここまで」 on home */
  hd?: string;
  /** [app] after-study suggestion strength: '' (normal) | 'soft' | 'off' */
  nudge?: string;
  /** [app] after a pomodoro record, go home to see the XP (the break still starts) */
  pmHome?: boolean;
  /** [app] tree background: '' = sky that follows the clock, 'off' = none */
  sky?: string;
  /** [app] `${day}|${todoId}`: the todo started from home today (the card moves on) */
  tdo?: string;
  /** [app] school year (April start) whose start was already greeted with last year's tree */
  yr?: number;
  /** [app] 1 = told once that サイコロ・教材 moved into 集中・目標 (the five-tab bar) */
  nv?: number;
  /** [app] 年度の木: days that earned a blossom (kept even after the logs roll over) */
  yfl?: string[];
  /** [app] 年度の木: Monday keys of weeks that earned fruit (kept even if the weekly goal changes) */
  yfr?: string[];
  /** [app] exam date already looked back on, and how past exams felt */
  exd?: string;
  exh?: { d: string; f: string }[];
  ts?: number;
}
