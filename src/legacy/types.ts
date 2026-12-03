// Types for the persisted state of Study Dice Tree.
// The shape (and the short keys) are kept identical to the original
// study-dice-tree.html so that existing localStorage data ("sdt") keeps working.

export type TabId = 'home' | 'goal' | 'pomo' | 'mat' | 'plan' | 'note' | 'quiz' | 'dice' | 'log';
export type DiceMode = 'time' | 'page' | 'quiz';
export type QuestionKind = 'mc' | 'img' | 'num' | 'table' | 'order';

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
}

export interface QRecord {
  w: number;
  m: boolean;
  /** [app] spaced-repetition step (src/features/review.ts) */
  n?: number;
  /** [app] next review date YYYY-MM-DD */
  due?: string;
}

export interface LogEntry {
  d: string;
  mode: string;
  target: number;
  sec: number;
  lab: string;
  k: string;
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
  ts?: number;
}
