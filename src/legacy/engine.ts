/* Study Dice Tree – page engine.
 *
 * A typed port of the original study-dice-tree.html <script>. The original renders
 * every tab as an HTML string and wires buttons with inline `onclick="…"`
 * attributes, so the handlers (and the mutable state objects S / D / Z / W / tab)
 * are published on `window` by `exposeGlobals()` at the end of this file.
 *
 * Additions for the iOS app are marked with `// [app]`:
 *   - timer end notifications through src/native/timerNotifications.ts
 *   - "リマインダー" buttons through src/native/reminders.ts
 */
import { cleanState } from '../features/stateGuard';
import { BASE, COL, DW, FA, MAXL, MODE, NM, PIP, PRE, TH0, UNIT } from './data';
import { EXTRA } from './extraQuestions';
import type {
  AppState,
  CalEvent,
  DiceMode,
  PeriodGoal,
  Question,
  Suggestion,
  TabId,
  TableBlank,
  TodoItem,
} from './types';
import { cancelTimer, isNative, scheduleTimer, silenceDueTimers } from '../native/timerNotifications';
import { syncReviewNotification, syncStudyReminders, type ReviewNotice } from '../native/studyReminderNotifications';
import { vibrate } from '../native/haptics';
import { exportBackup, makeBackup, parseBackup, sharePng } from '../native/backup';
import {
  AWAY_NOTICE_DELAY_SEC, SHORTCUT_GRACE_MS, markHidden, markVisible, newRun, studyDaysInWeek, undoLeave, unharmedBonus, weekSummary,
  type WeekSummary,
} from '../features/focus';
import { BACKUP_REMIND_DAYS, flushMirror, mirrorState, recoverState, writeSnapshot } from '../native/durable';
import { cancelAwayNotice, listenAppEvents, scheduleAwayNotice, type AppLink, type NotificationTap } from '../native/appEvents';
import { AMBIENT_LABEL, isAmbientKind, pauseAmbient, startAmbient, stopAmbient } from '../features/ambient';
import { CARD_STYLES, isCardStyle, renderCard, type CardData, type CardStyle } from '../features/shareCard';
import { STORY_EVENT, type StoryDetail, type StorySlide } from '../components/StoryOverlay';
import { PULLBACK_GUIDE_EVENT } from '../components/PullBackGuideModal';
import { applyReview, addDays, dueCount, isDue, nextLabel, reviewNoticePlan, scheduleLegacy, type Confidence } from '../features/review';
import { IMPORT_MAX, importQuestions, mergeQuestions } from '../features/importQuestions';
import { dropIn, installSquish } from '../features/physics';
import { appDay, appDayTime, appNow, ymd } from '../features/day';
import { absorb, particleCount } from '../features/xpFx';
import { LEVEL_UP_EVENT, type LevelUpDetail } from '../components/LevelUpOverlay';
import { addToReminders, openExternalUrl, openReminderGuide } from '../native/reminders';
import { seasonAt, skyAt, treeSvg, type Sky, type TreeOptions } from '../features/treeArt';
import { fiscalYear, monthLabel, monthSlot, yearMondays, yearStats, yearSubjects, yearTreeSvg, yearsWithData } from '../features/yearTree';

/* ------------------------------------------------------------------ helpers */

// Elements looked up by id are always present when the handlers run (same as the original).
const $ = <T extends HTMLElement = HTMLElement>(s: string): T => document.querySelector(s) as T;
const $in = (s: string): HTMLInputElement => $<HTMLInputElement>(s);
const esc = (t: unknown): string =>
  String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

const def = (): AppState => ({
  xp: 0, streak: 0, last: '', fz: 0, logs: [], q: {}, cor: 0, tot: 0, exam: '', custom: [], sess: null, bonus: false,
  dm: {}, topics: [], focus: [], dn: 1, sug: null, rem: [], mat: [], sel: { m: '', t: '', k: 's' }, agg: {},
  ms: { d: '', c: [] }, scOn: false, scName: '勉強タイマー', dropped: '', plan: null, chat: [],
  pset: { n: 14, mpd: 90, k: {} }, cal: [], notes: [], gw: { k: '', h: 0, t: '', done: false },
  gm: { k: '', h: 0, t: '', done: false }, goal: { t: '', d: '', steps: [] }, todo: [],
  pm: { w: 25, b: 5, l: 15, ph: 'w', end: 0, left: 0, run: false, cnt: 0, pd: {}, c: 30, mode: 'p', act: 0, st: 0 },
  dv: { time: [10, 15, 20, 30, 45, 60], page: [1, 2, 3, 5, 8, 10], quiz: [5, 10, 15, 20, 25, 30] },
  rg: false,
  hx: -1,
  tdq: '',
  rvOn: true,
  rvTm: '19:00',
  fr: null,
  box: [],
  lf: 0,
  wk: '',
  wd: 5,
  rtOff: false,
  rfOff: false,
  fsc: '',
  amb: '',
  ob: false,
  awOn: false,
  rtSeen: false,
  ra: [],
});

let S: AppState;
function loadState(): AppState {
  try {
    return Object.assign(def(), cleanState(JSON.parse(localStorage.getItem('sdt') || '{}'), def()));
  } catch {
    return def();
  }
}
/**
 * [app] Replace the state with saved data, all or nothing: the data is cleaned first (types, safe ids),
 * and if repairing it still fails the previous state stays, so nothing broken is ever saved.
 */
function adopt(raw: unknown): void {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('保存データの形式が違います');
  const prev = S;
  try {
    S = Object.assign(def(), cleanState(raw, def()));
    fix();
  } catch (e) {
    S = prev;
    throw e;
  }
}
function fix(): void {
  S.pm = Object.assign({ c: 30, mode: 'p', act: 0, st: 0 }, S.pm);
  S.sel = Object.assign({ m: '', t: '', k: 's' }, S.sel);
  S.sel.k = 's';
  for (const d in S.dm) if (!S.agg[d]) S.agg[d] = { '未設定': S.dm[d] };
  // [app] Data saved before the XP animation existed: treat the current XP as already shown.
  if (!(typeof S.hx === 'number' && S.hx >= 0)) S.hx = S.xp;
  // [app] focus features: tolerate missing / broken fields
  if (!Array.isArray(S.box)) S.box = [];
  if (!(typeof S.wd === 'number' && S.wd >= 1 && S.wd <= 7)) S.wd = 5;
  if (S.fr && !S.sess && !S.pm.run && !S.pm.act) S.fr = null; // the session it belonged to is gone
  if (S.fr && !(typeof S.fr.t === 'number' && typeof S.fr.lv === 'number' && typeof S.fr.aw === 'number')) S.fr = null;
  if (S.fr) {
    S.fr.in = String(S.fr.in || '').slice(0, 60);
    if (typeof S.fr.last !== 'number') delete S.fr.last;
  }
  S.box = S.box.filter((b): b is string => typeof b === 'string');
  // [app] people who already use the app skip the first-run setup
  if (!S.ob && (S.logs.length || S.xp > 0 || S.mat.length || S.tot)) S.ob = true;
  if (!Array.isArray(S.ra)) S.ra = [];
  if (S.rvd && !(typeof S.rvd.d === 'string' && typeof S.rvd.n === 'number')) delete S.rvd;
  if (S.rvMax !== undefined && !(typeof S.rvMax === 'number' && S.rvMax > 0)) delete S.rvMax;
  if (S.nx !== undefined) S.nx = String(S.nx).slice(0, 60) || undefined;
  scheduleLegacy(S.q, appDay()); // [app] all answered questions are now spaced (older data had none)
  S.ra = S.ra.filter((x) => x === 0 || x === 1).slice(-RECENT_N);
  S.logs.forEach((L) => {
    if (L.lv !== undefined && typeof L.lv !== 'number') delete L.lv;
    if (L.fc !== undefined && typeof L.fc !== 'number') delete L.fc;
  });
}

/* ----------------------------------------------------- storage / cloud sync */

let CR: ClaudeDocRef | null = null;
let pT: ReturnType<typeof setTimeout> | undefined;
let busy = false;
let again = false;
const setSt = (t: string): void => {
  const e = document.getElementById('sy');
  if (e) e.textContent = t;
};
let storeWarned = false;
const store = (): void => {
  const json = JSON.stringify(S);
  try {
    localStorage.setItem('sdt', json);
  } catch {
    // [app] storage full / private mode: tell the user once (the mirror below may still work)
    if (!storeWarned) {
      storeWarned = true;
      setTimeout(() => toast('データを保存できませんでした。「記録」タブからバックアップを保存してください'), 0);
    }
  }
  mirrorState(json); // [app] second copy outside WebKit (iOS)
};
const save = (): void => {
  S.ts = Date.now();
  store();
  if (CR) {
    clearTimeout(pT);
    pT = setTimeout(push, 1200);
  }
};
async function push(): Promise<void> {
  if (!CR) return;
  if (busy) {
    again = true;
    return;
  }
  busy = true;
  try {
    await CR.set({ s: JSON.stringify(S), ts: S.ts });
    setSt(' 同期済み');
  } catch {
    setSt(' 同期できません（この端末には保存済み）');
  }
  busy = false;
  if (again) {
    again = false;
    void push();
  }
}
function applyRemote(d: { s: string; ts: number }): void {
  try {
    adopt(JSON.parse(d.s));
  } catch {
    return;
  }
  S.ts = d.ts;
  store();
  syncRem(); // [app]
  const a = document.activeElement;
  if (tab === 'quiz' || (a && /INPUT|SELECT|TEXTAREA/.test(a.tagName))) return;
  render();
}
async function startSync(): Promise<void> {
  setSt('この端末のみに保存中');
  if (typeof claude === 'undefined' || !claude) return;
  try {
    const db = await claude.use('db'),
      u = await claude.use('user');
    if (!db || !u) return;
    const id = await u.id();
    if (!id) return;
    const ref = db.collection('data/users/' + id).doc('state');
    CR = ref;
    ref.onSnapshot(
      (sn) => {
        const empty = !S.xp && !S.tot && !S.logs.length && !S.todo.length && !S.goal.t;
        if (!sn.exists) {
          if (!empty) {
            clearTimeout(pT);
            pT = setTimeout(push, 300);
          } else setSt(' 同期の準備ができました');
          return;
        }
        const d = sn.data();
        if (d.ts > (S.ts || 0) || (empty && d.ts !== S.ts)) {
          applyRemote(d);
          setSt(' 同期済み');
        } else if (d.ts < (S.ts || 0)) {
          clearTimeout(pT);
          pT = setTimeout(push, 300);
        } else setSt(' 同期済み');
      },
      () => setSt(' 同期エラー'),
    );
  } catch {
    /* not available */
  }
}

/* ------------------------------------------------------------ dates / level */

// [app] A day runs from 4:00 to 27:59 (src/features/day.ts). `day()` is the app day of an instant.
const day = (d: Date = new Date()): string => appDay(d);
const gap = (a: string, b: string): number => Math.round((new Date(a).getTime() - new Date(b).getTime()) / 864e5);
const thr = (l: number): number => (l < 8 ? TH0[l] : Math.round(1500 + 120 * (l - 7) + 4 * (l - 7) ** 2));
const nmL = (l: number): string => NM[Math.min(l, 7)];
const lv = (x: number): number => {
  let l = 0;
  while (l < MAXL && x >= thr(l + 1)) l++;
  return l;
};

const isM = (q: Question): boolean => !!(S.q[q.id] && S.q[q.id].m);
/** [app] Questions of the selected subjects (all when none is selected or none matches). */
const qPool = (): Question[] => {
  const P = pool();
  if (!S.focus.length) return P;
  const f = P.filter((q) => S.focus.includes(q.cat));
  return f.length ? f : P;
};
/** [app] Daily review cap: reviews never pile up into a wall (the rest moves to later days). */
const RV_MAX_DEFAULT = 20;
const rvLimit = (): number => (S.rvd && S.rvd.d === day() && S.rvd.lim ? S.rvd.lim : S.rvMax || RV_MAX_DEFAULT);
const rvLeft = (): number => Math.max(0, rvLimit() - (S.rvd && S.rvd.d === day() ? S.rvd.n : 0));
function rvCount(): void {
  const t = day();
  S.rvd = S.rvd && S.rvd.d === t ? { ...S.rvd, n: S.rvd.n + 1 } : { d: t, n: 1 };
}
const pool = (): Question[] => BASE.concat(EXTRA, S.custom); // [app] EXTRA: 簿記・基本情報・AI・統計
const cats = (): string[] => [...new Set(pool().map((q) => q.cat))];
// [app] Facts instead of the old 合格予測率 (it mixed every subject and counted one correct answer as mastered).
const RECENT_N = 20;
/** Accuracy of the last RECENT_N answers, or null before any answer. */
const recentAcc = (): { pct: number; n: number } | null => {
  const r = S.ra || [];
  return r.length ? { pct: Math.round((r.reduce((a, b) => a + b, 0) / r.length) * 100), n: r.length } : null;
};
const accText = (): string => {
  const a = recentAcc();
  return a ? `${a.pct}%` : '―';
};
/** Questions answered at least once / all questions in the selected subjects. */
const solvedText = (): string => {
  let P = pool();
  const F = S.focus.length ? P.filter((q) => S.focus.includes(q.cat)) : [];
  if (F.length) P = F;
  return `${P.filter((q) => S.q[q.id]).length}/${P.length}問`;
};

function touch(): void {
  const t = day();
  if (S.last === t) return;
  const g = S.last ? gap(t, S.last) : 9;
  if (g === 1) S.streak++;
  else if (g === 2 && S.fz > 0) {
    S.fz--;
    S.streak++;
  } else {
    S.streak = 1;
    if (S.last && S.dropped !== S.last) {
      S.dropped = S.last;
      drop();
    }
  }
  S.last = t;
}
function addXp(m: number, b = 0, lab?: string): void {
  const l0 = lv(S.xp);
  setTimeout(() => {
    const l1 = lv(S.xp);
    if (l1 > l0 && tab === 'quiz') toast('木がLv.' + (l1 + 1) + 'になりました。ホームで見てみましょう');
  }, 0);
  const o = Math.floor(S.xp / 120);
  S.xp += m + b;
  S.fz += Math.floor(S.xp / 120) - o;
  if (m > 0) {
    const t = day(),
      k = lab || selLabel();
    S.dm[t] = (S.dm[t] || 0) + m;
    const a = (S.agg[t] = S.agg[t] || {});
    a[k] = (a[k] || 0) + m;
    touch();
  }
  save();
  missions();
}

/* ------------------------------------------------------- sound / vibration */

let ac: AudioContext | undefined;
const AudioCtx: typeof AudioContext | undefined =
  typeof window !== 'undefined'
    ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    : undefined;
function beep(f: number, d = 0.12, n = 1, gn = 0.08): void {
  try {
    if (!AudioCtx) return;
    ac = ac || new AudioCtx();
    if (ac.state === 'suspended') void ac.resume();
    for (let i = 0; i < n; i++) {
      const o = ac.createOscillator(),
        g = ac.createGain();
      o.frequency.value = f * (1 + i * 0.5);
      o.connect(g);
      g.connect(ac.destination);
      g.gain.value = gn;
      const t = ac.currentTime + i * d;
      o.start(t);
      o.stop(t + d);
    }
  } catch {
    /* audio unavailable */
  }
}
let alT: ReturnType<typeof setTimeout> | undefined;
let wl: WakeLockSentinel | null = null;
let lastAlarm = 0; // [app] used to avoid double alarms from the web fallback timer
function stopAlarm(): void {
  clearTimeout(alT);
}
function alarm(): void {
  stopAlarm();
  lastAlarm = Date.now();
  let n = 0;
  const f = (): void => {
    beep(784, 0.16, 3, 0.3);
    vib([400, 150, 400, 150, 400]);
    if (++n < 6) alT = setTimeout(f, 1300);
  };
  f();
}
async function keep(on: boolean): Promise<void> {
  try {
    if (on && !wl && navigator.wakeLock) {
      wl = await navigator.wakeLock.request('screen');
      wl.addEventListener('release', () => {
        wl = null;
      });
    } else if (!on && wl) {
      await wl.release();
      wl = null;
    }
  } catch {
    /* not supported */
  }
}
// [app] navigator.vibrate does not exist on iOS; haptics.ts plays the pattern natively.
const vib = (p: number | number[]): void => vibrate(p);
let toastH: ReturnType<typeof setTimeout> | undefined;
function toast(t: string): void {
  const e = $('#toast');
  if (!e) return;
  e.textContent = t;
  e.style.display = 'block';
  clearTimeout(toastH);
  toastH = setTimeout(() => (e.style.display = 'none'), 2800);
}

/* -------------------------------------------------------------------- tree */

// [app] the tree art lives in features/treeArt.ts; the sky follows the clock (or 「なし」)
const prefersDark = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
function treeOpts(): TreeOptions {
  const n = new Date();
  return { sky: S.sky === 'off' ? 'none' : skyAt(n.getHours()), season: seasonAt(n.getMonth()), dark: prefersDark() };
}
function tree(L: number, fruit = false, edge = false): string {
  return treeSvg(L, { ...treeOpts(), fruit, leaves: S.lf || 0, edge }); // [app] edge: the home tree spans the screen
}
/** The share card keeps one sky per card style, whatever the time. */
const CARD_SKY: Record<CardStyle, Sky> = { white: 'day', dark: 'night', note: 'dusk' };
/** [app] 「年度の木」 (April–March) drawn from the daily minutes */
/**
 * Blossoms and fruit are kept once earned (S.yfl / S.yfr): the logs are capped at 200 and the weekly goal can
 * change later, so recomputing them would make old rewards disappear.
 */
function yrKeep(): { flowers: string[]; fruit: string[] } {
  const fl = new Set(S.yfl || []),
    fr = new Set(S.yfr || []),
    n = fl.size + fr.size;
  for (const x of S.logs) if (x.lv === 0 && x.sec >= 600) fl.add(x.d);
  const done = wkKey(); // only finished or current weeks that already reached the goal
  for (const w of yearMondays(fiscalYear(day()), done)) if (studyDaysInWeek(S.dm, w) >= (S.wd || 5)) fr.add(w);
  if (fl.size + fr.size !== n) {
    S.yfl = [...fl].sort();
    S.yfr = [...fr].sort();
    store();
  }
  return { flowers: [...fl], fruit: [...fr] };
}
const yrSvg = (fy: number, dark = prefersDark()): string => {
  const k = yrKeep();
  return yearTreeSvg(S.dm, fy, { flowers: k.flowers, fruitWeeks: k.fruit, today: day(), dark });
};
let yrSelFy: number | null = null;
let yrMonIdx: number | null = null;
function yrOpen(): void {
  yrSelFy = fiscalYear(day());
  yrMonIdx = null;
  tab = 'log';
  render();
  document.getElementById('yrCard')?.scrollIntoView?.({ block: 'start' });
}
function yrSel(fy: number): void {
  yrSelFy = fy;
  yrMonIdx = null;
  render();
}
function yrMon(m: number): void {
  yrMonIdx = yrMonIdx === m ? null : m;
  render();
}
/** Facts only: days, total, the busiest month and subject. Plain text: esc() it before putting it in HTML. */
function yrFacts(fy: number): string[] {
  const st = yearStats(S.dm, fy),
    top = yearSubjects(S.agg, fy)[0];
  const k = yrKeep(),
    fl = k.flowers.filter((d) => fiscalYear(d) === fy && S.dm[d] > 0).length,
    fr = k.fruit.filter((w) => fiscalYear(w) === fy).length;
  return [`勉強した日 ${st.days}日`, `合計 ${fmtMin(st.total)}`, fl ? `花 ${fl}` : '', fr ? `実 ${fr}` : '', st.best !== null ? `いちばん勉強した月 ${monthLabel(st.best)}` : '', top ? `多かった分野 ${top[0]}` : ''].filter(Boolean);
}
function vYear(): string {
  const cur = fiscalYear(day()),
    fy = yrSelFy ?? cur,
    ys = yearsWithData(S.dm, cur),
    st = yearStats(S.dm, fy),
    mi = yrMonIdx;
  const dayRows =
    mi === null
      ? ''
      : Object.keys(S.dm)
          .filter((k) => S.dm[k] > 0 && fiscalYear(k) === fy && monthSlot(k) === mi)
          .sort()
          .map((k) => {
            const top = Object.entries(S.agg[k] || {}).sort((a, b) => b[1] - a[1])[0];
            return `<div class="row sp" style="padding:4px 0;border-top:1px solid var(--bd)"><span>${dl(k)}</span><span class="mut">${fmtMin(S.dm[k])}${top ? '　' + esc(top[0]) : ''}</span></div>`;
          })
          .join('') || '<p class="mut">この月の記録はありません。</p>';
  return `<div class="card" id="yrCard"><h2>年度の木</h2><p class="mut">4月から3月までで1本。勉強した日に葉、離れずに集中できた日に花、週の目標を達成した週に実がつきます。</p>${
    ys.length > 1 ? `<div class="seg">${ys.map((y) => `<button class="${y === fy ? 'on' : ''}" onclick="yrSel(${y})">${y}年度</button>`).join('')}</div>` : ''
  }<div class="yrwrap">${yrSvg(fy)}</div><div class="mut" style="text-align:center">${yrFacts(fy).map(esc).join('・') || 'まだ葉はありません。最初の1枚は、今日の勉強から。'}</div><div class="chips" style="margin-top:8px">${st.months
    .slice(0, fy === cur ? monthSlot(day()) + 1 : 12)
    .map((m, i) => `<button class="tg ${mi === i ? 'on' : ''}" onclick="yrMon(${i})">${monthLabel(i)} ${m ? fmtMin(m) : '―'}</button>`)
    .join('')}</div>${dayRows}<div style="margin-top:8px"><button class="alt" onclick="yrCardMake(${fy})">この木を画像にする</button></div></div>`;
}
/** A new school year: show last year's tree once (one pop per launch, facts only). */
function yearCheck(): boolean {
  const cur = fiscalYear(day());
  if (S.yr === undefined || S.yr > cur) {
    S.yr = cur; // first run of this feature: nothing to look back on yet
    store();
    return false;
  }
  if (S.yr === cur) return false;
  const gap = cur - S.yr;
  S.yr = cur;
  store();
  if (gap !== 1) return false; // a clock set far ahead or a long break: no look back at the wrong year
  const prev = cur - 1;
  if (!yearStats(S.dm, prev).days) return false;
  popBox(`<div class="mut">新しい年度になりました</div><div class="big" style="margin:4px 0">${prev}年度の木</div><div class="yrwrap">${yrSvg(prev)}</div><p class="mut" style="text-align:center">${yrFacts(prev).map(esc).join('<br>')}</p><p class="mut">今年度の木は、今日から新しく育ちます。成長の木（レベル）はそのままです。</p><div class="row"><button onclick="yrCardMake(${prev})">画像にする</button><button class="alt" onclick="closePop()">閉じる</button></div>`);
  return true;
}
async function yrCardMake(fy: number): Promise<void> {
  const st = yearStats(S.dm, fy),
    top = yearSubjects(S.agg, fy)[0];
  const d: CardData = {
    title: `${fy}年度の木`,
    big: fmtMin(st.total),
    lines: [`${st.days}日 勉強しました`, st.best !== null ? `いちばん勉強した月 ${monthLabel(st.best)}` : '', top ? top[0] : ''].filter(Boolean),
    treeSvg: yrSvg(fy, cardSt === 'dark'),
    date: `${fy}/4〜${fy + 1}/3`,
  };
  try {
    const r = await sharePng(await renderCard(d, cardSt), `StudyDiceTree-${fy}nendo.png`);
    if (r === 'downloaded') toast('画像を保存しました');
  } catch (e) {
    toast((e as Error)?.message || '画像を作れませんでした');
  }
}
const cardTree = (l: number): string => treeSvg(l, { sky: S.sky === 'off' ? 'none' : CARD_SKY[cardSt], season: seasonAt(new Date().getMonth()), dark: cardSt === 'dark', leaves: S.lf || 0 });

/* ------------------------------------------------------------- navigation */

let tab: TabId = 'home';
let tm: ReturnType<typeof setInterval> | undefined;
function go(t: TabId): void {
  if (tab === 'quiz' && t !== 'quiz' && Z.n > 0) {
    S.bonus = true;
    save();
    const r = cats()
      .map((c): [string, number] => [c, pool().filter((q) => q.cat === c && !(S.q[q.id] && S.q[q.id].m)).length])
      .filter((x) => x[1] > 0)
      .sort((a, b) => a[1] - b[1])[0];
    toast(r ? `「${r[0]}」の未克服は残り${r[1]}問です` : '全問題を克服しました');
  }
  if (t !== 'quiz') Z.one = false; // [app]
  tab = t;
  render();
}
/* [app] the tab bar: five places that never change. Pages that belong together (集中・サイコロ, 記録・ノート,
   目標・教材・計画) share one place and switch with the page segment at the top (pageSeg). */
type NavId = 'home' | 'quiz' | 'focus' | 'log' | 'goal';
const NAV: [NavId, string, TabId[]][] = [
  ['home', 'ホーム', ['home']], ['quiz', '問題', ['quiz']], ['focus', '集中', ['pomo', 'dice']],
  ['log', '記録', ['log', 'note']], ['goal', '目標', ['goal', 'mat', 'plan']],
];
const PAGE_NAME: Record<TabId, string> = { home: 'ホーム', quiz: '問題', pomo: 'ポモドーロ', dice: 'サイコロ', log: '記録', note: 'ノート', goal: '目標', mat: '教材', plan: '計画' };
/** Cut-paper icons (24px, no outlines): one shape, holes cut with evenodd, a light piece from the top left (.hl, active only). */
const NAV_ICON: Record<NavId, string> = {
  home: '<path fill-rule="evenodd" d="M3.5 11.2 12 4l8.5 7.2V19a1.8 1.8 0 0 1-1.8 1.8H5.3A1.8 1.8 0 0 1 3.5 19ZM10.2 21.5v-5.3a1.8 1.8 0 0 1 3.6 0v5.3Z"/><path class="hl" d="M3.5 11.2 12 4v3l-6.6 5.6Z"/>',
  quiz: '<rect x="6.6" y="3" width="12.5" height="16" rx="2.5" opacity=".4" transform="rotate(8 6.6 19)"/><path fill-rule="evenodd" d="M6.5 5h8A2.5 2.5 0 0 1 17 7.5v11a2.5 2.5 0 0 1-2.5 2.5h-8A2.5 2.5 0 0 1 4 18.5v-11A2.5 2.5 0 0 1 6.5 5ZM7.2 9.6h6.6v1.8H7.2ZM7.2 13.6h4.4v1.8H7.2Z"/><path class="hl" d="M6.5 5h8L4 8.2v-.7A2.5 2.5 0 0 1 6.5 5Z"/>',
  focus: '<rect x="9.8" y="2.4" width="4.4" height="2.2" rx="1.1"/><path fill-rule="evenodd" d="M12 5.6a7.9 7.9 0 1 1 0 15.8 7.9 7.9 0 1 1 0-15.8ZM11.1 8.4h1.8v5.6h-1.8Z"/><path class="hl" d="M5.6 11.4a6.8 6.8 0 0 1 4-4.2l.5 1.3a5.4 5.4 0 0 0-3.2 3.3Z"/>',
  log: '<rect x="3.5" y="13" width="4.6" height="8" rx="1.6"/><rect x="9.7" y="8.6" width="4.6" height="12.4" rx="1.6"/><rect x="15.9" y="4" width="4.6" height="17" rx="1.6"/><path class="hl" d="M5.1 13h1.4a1.6 1.6 0 0 1 1.6 1.6v.9H3.5v-.9A1.6 1.6 0 0 1 5.1 13ZM11.3 8.6h1.4a1.6 1.6 0 0 1 1.6 1.6v.9H9.7v-.9a1.6 1.6 0 0 1 1.6-1.6ZM17.5 4h1.4a1.6 1.6 0 0 1 1.6 1.6v.9h-4.6v-.9A1.6 1.6 0 0 1 17.5 4Z"/>',
  goal: '<rect x="4.6" y="2.6" width="2.2" height="18.8" rx="1.1"/><path d="M6.8 4h11.6l-2.8 4.3 2.8 4.3H6.8Z"/><path class="hl" d="M6.8 4h11.6l-1.3 2H6.8Z"/>',
};
const navOf = (t: TabId): NavId => (NAV.find((n) => n[2].includes(t)) || NAV[0])[0];
/** 計画 and ノート only exist on claude.ai or once they hold something (never a dead end). */
const pageShown = (t: TabId): boolean =>
  (t !== 'note' || hasAI() || S.notes.length > 0 || tab === 'note') && (t !== 'plan' || hasAI() || !!S.plan || tab === 'plan');
const navPages = (n: NavId): TabId[] => (NAV.find((x) => x[0] === n) || NAV[0])[2].filter(pageShown);
/** the page last picked with the segment in each place, so 目標 → 教材 → (elsewhere) → 目標 returns to 教材
    (automatic jumps, e.g. the roulette opening 教材, are not remembered) */
const lastPage: Partial<Record<NavId, TabId>> = {};
let navShown: NavId | '' = '';
/** A tab in the bar: a running session wins (集中 opens the dice while the dice runs), then the page used last. */
function goNav(n: NavId): void {
  if (!NAV.some((x) => x[0] === n)) return;
  const pages = navPages(n),
    live: TabId | undefined = n === 'focus' ? (S.sess ? 'dice' : S.pm.run || S.pm.act ? 'pomo' : undefined) : undefined, // a paused timer counts
    want = live || lastPage[n];
  go(want && pages.includes(want) ? want : pages[0]);
}
function navBar(): string {
  const cur = navOf(tab),
    due = rvDue() > 0,
    pop = navShown !== '' && navShown !== cur; // the pill grows in only when the place changes, not on every render
  navShown = cur;
  return NAV.map(([id, label]) => {
    const on = id === cur,
      dot = id === 'quiz' && due && !on;
    return `<button data-nav="${id}" class="${on ? 'on' : ''}${on && pop ? ' pop' : ''}"${on ? ' aria-current="page"' : ''}${dot ? ` aria-label="${label}（今日の復習あり）"` : ''} onclick="goNav('${id}')"><span class="ni" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false">${NAV_ICON[id]}</svg></span><span class="nl">${label}</span>${dot ? '<i class="nd" aria-hidden="true"></i>' : ''}</button>`;
  }).join('');
}
/** The page segment: shown only in a place that has more than one page. In 集中 the timer's two modes are
    pages of their own (ポモドーロ｜時間指定｜サイコロ), so there is one row of choices, not two. */
function pageSeg(): string {
  const n = navOf(tab),
    pages = navPages(n);
  if (pages.length < 2) return '';
  const items: [string, string, boolean][] =
    n === 'focus'
      ? [
          ['p', 'ポモドーロ', tab === 'pomo' && S.pm.mode !== 'c'],
          ['c', '時間指定', tab === 'pomo' && S.pm.mode === 'c'],
          ['dice', 'サイコロ', tab === 'dice'],
        ]
      : pages.map((t): [string, string, boolean] => [t, PAGE_NAME[t], t === tab]);
  return `<div class="pgseg" role="group" aria-label="ページの切り替え">${items.map(([k, label, on]) => `<button data-pg="${k}" class="${on ? 'on' : ''}"${on ? ' aria-current="true"' : ''} onclick="pgGo('${k}')">${label}</button>`).join('')}</div>`;
}
/** A page picked with the segment ('p' / 'c' = the timer's modes). Remembered for the next tap on the tab. */
function pgGo(k: string): void {
  if (k === 'p' || k === 'c') {
    const same = (S.pm.mode === 'c') === (k === 'c');
    lastPage.focus = 'pomo';
    // from another page: open the timer first (a running or paused timer keeps its mode)
    if (tab !== 'pomo') {
      go('pomo');
      if (same || S.pm.run || S.pm.act) return;
    } else if (same) return;
    return pMode(k); // renders (or says to reset the timer first)
  }
  const t = k as TabId;
  if (!(t in PAGE_NAME)) return;
  lastPage[navOf(t)] = t;
  go(t);
}
const VIEWS: Record<TabId, () => string> = {
  home: () => vHome(), goal: () => vGoal(), pomo: () => vPomo(), mat: () => vMat(), plan: () => vPlan(),
  note: () => vNote(), quiz: () => vQuiz(), dice: () => vDice(), log: () => vLog(),
};
function render(): void {
  clearInterval(tm);
  // [app] a re-render replaces the controls: keep keyboard / VoiceOver focus on the tab or segment that was pressed
  const ae = document.activeElement as HTMLElement | null,
    held = ae && ae.dataset ? (ae.dataset.nav ? `[data-nav="${ae.dataset.nav}"]` : ae.dataset.pg ? `#main [data-pg="${ae.dataset.pg}"]` : '') : '';
  $('#nav').innerHTML = navBar();
  const v = VIEWS[tab](),
    seg = pageSeg();
  // the page segment sits under the title (iOS: title, then the control)
  $('#main').innerHTML = seg && v.includes('</h1>') ? v.replace('</h1>', '</h1>' + seg) : seg + v;
  if (held) (document.querySelector(held) as HTMLElement | null)?.focus();
  if (tab === 'dice' && S.sess) tick();
  void keep((tab === 'dice' && !!S.sess) || (tab === 'pomo' && S.pm.run));
  // [app] full-screen focus: hide the tab bar while a focus session runs on its tab
  document.body.classList.toggle('focusing', focusing() && (tab === 'pomo' || tab === 'dice'));
  if (tab === 'pomo') pTick();
  if (tab === 'quiz') qSetup();
  // [app] after-render effects
  if (tab === 'home' && S.hx < S.xp && !xpHold) void animateXp(S.hx, S.xp);
  else if (S.hx > S.xp) {
    S.hx = S.xp; // XP went down (streak broken): no animation
    store();
  }
  if (tab === 'dice' && D.fresh) {
    D.fresh = false;
    const el = document.getElementById('dtot'),
      t = dTot();
    if (el && t) dropIn(el, { value: t, unit: UNIT[D.mode], onLand: () => beep(660, 0.08, 3, 0.1) });
  }
}
/** [app] Claude-powered features exist only when the page runs inside claude.ai. */
const hasAI = (): boolean => typeof claude !== 'undefined' && !!claude;

/* -------------------------------------------------------------- home tab */

const vTree = (): string => {
  const P = pool(),
    cs = cats();
  return `<h2>分野別の学習内容</h2>${cs
    .map((c) => {
      const a = P.filter((q) => q.cat === c),
        m = a.filter(isM).length,
        subs = [...new Set(a.map((q) => q.sub || 'その他').concat(S.topics.filter((x) => x.cat === c).map((x) => x.sub)))];
      return `<details open class="br"><summary><b>${esc(c)}</b><span class="mut">　${m}/${a.length}問</span></summary>${subs
        .map((s) => {
          const b = a.filter((q) => (q.sub || 'その他') === s),
            mm = b.filter(isM).length,
            ts = S.topics.filter((x) => x.cat === c && x.sub === s);
          return `<details class="br"><summary>${esc(s)}<span class="mut">　${mm}/${b.length}問</span></summary>${ts
            .map((x) => `<div class="lf">${esc(x.t)}<span class="mut">　${x.d.slice(5)}</span><button class="x" onclick="delT(${x.id})">削除</button></div>`)
            .join('')}${b.map((q) => `<div class="lf ${isM(q) ? '' : 'dim'}">${isM(q) ? '克服　' : '未克服　'}${esc(q.q.slice(0, 34))}</div>`).join('')}</details>`;
        })
        .join('')}</details>`;
    })
    .join('')}
<div style="margin-top:18px"><div class="mut">勉強した内容を追加</div><input id="tc" list="cl" placeholder="分野（例：日商簿記2級）"><datalist id="cl">${cs
    .map((c) => `<option value="${esc(c)}">`)
    .join('')}</datalist><input id="ts" placeholder="単元（例：連結会計）"><input id="tt" placeholder="内容（例：のれんの償却）"><div style="margin-top:8px"><button onclick="addT()">記録する</button></div></div>`;
};
function addT(): void {
  const c = $in('#tc').value.trim(),
    s = $in('#ts').value.trim() || 'その他',
    t = $in('#tt').value.trim();
  if (!c || !t) return toast('分野と内容を入力してください');
  S.topics.push({ id: Date.now(), cat: c, sub: s, t, d: day() });
  save();
  render();
}
function delT(id: number): void {
  S.topics = S.topics.filter((x) => x.id !== id);
  save();
  render();
}
function togF(i: number): void {
  const c = cats()[i],
    k = S.focus.indexOf(c);
  if (k < 0) S.focus.push(c);
  else S.focus.splice(k, 1);
  save();
  render();
}
function vHome(): string {
  // [app] The bar starts from the XP already shown (S.hx) and animates up to S.xp after render.
  const X = Math.min(S.hx, S.xp),
    l = lv(X),
    ex = S.exam ? gap(S.exam, day()) : null;
  const wdN = studyDaysInWeek(S.dm, wkKey()),
    wdOk = wdN >= (S.wd || 5);
  const left = 7 - gap(day(), wkKey()) - (S.dm[day()] > 0 ? 1 : 0),
    need = (S.wd || 5) - wdN,
    stats: [string, string][] = [
      ['今日の勉強', `${Math.round(S.dm[day()] || 0)}分`],
      ['直近の正答率', accText()],
      ['解いた問題', solvedText()],
      ...(ex === null ? [] : ([['試験まで', ex >= 0 ? ex + '日' : '終了']] as [string, string][])),
    ];
  return `<h1>ホーム</h1>${vNext()}<div class="card" style="position:relative"><div class="mut">今週の目標（月曜から）</div><div class="row sp"><b style="font-size:20px">${wdN} / ${S.wd}日</b><span class="mut">${
    wdOk ? '達成！木に実がなりました' : need > left ? `今週は${wdN}日。できる日だけで大丈夫です` : `あと${need}日`
  }</span></div><div class="bar" style="margin-top:6px"><i style="width:${Math.min(100, (wdN / (S.wd || 5)) * 100)}%"></i></div><div id="hxTree">${tree(l, wdOk, true)}</div><div class="big" id="hxLv" style="text-align:center">${lvText(l)}</div><div class="mut" id="hxSum" style="text-align:center">${xpText(X)}</div>${S.lf ? `<div class="mut" style="text-align:center">集めた葉 ${S.lf}枚（離れずに集中できた回数。木に黄色い葉で出て、12枚ごとに金色の実になります）</div>` : ''}<div class="bar xpbar" id="hxTrack" style="margin-top:12px"><i id="hxBar" style="width:${xpPct(X)}%"></i><b id="hxHi"></b></div><div class="xp-gain" id="hxGain"></div><div style="text-align:center"><button class="x" onclick="yrOpen()">${fiscalYear(day())}年度の木：勉強した日 ${yearStats(S.dm, fiscalYear(day())).days}日 ›</button></div></div>
<div class="card">${msLine()}<div class="stats" style="grid-template-columns:repeat(${stats.length},1fr)">${stats.map(([k, v]) => `<div><span class="mut">${k}</span><b>${v}</b></div>`).join('')}</div></div>
<div class="card">${hSec('set', '目標と設定', `<p class="mut">連続学習 ${S.streak}日・フリーズ ${S.fz}個。120分勉強するごとに1つ獲得し、1日休んでも連続記録を保てます。1日の区切りは朝4時です（深夜0〜4時の勉強は前の日に記録されます）。</p><label class="mut">週の目標（勉強する日数）<select onchange="wdSet(this.value)">${[1, 2, 3, 4, 5, 6, 7].map((k) => `<option value="${esc(k)}" ${S.wd === k ? 'selected' : ''}>週${k}日</option>`).join('')}</select></label><label class="mut" style="display:block;margin-top:8px">勉強したあとの「もう1問」の勧め<select onchange="S.nudge=this.value;save();render()">${[
    ['', 'ふつう'],
    ['soft', '控えめ（今日はここまででOKと表示）'],
    ['off', '勧めない（1行だけ表示）'],
  ]
    .map(([k, t]) => `<option value="${esc(k)}" ${(S.nudge || '') === k ? 'selected' : ''}>${t}</option>`)
    .join('')}</select></label><label class="mut" style="display:block;margin-top:8px">木の背景<select onchange="S.sky=this.value;save();render()"><option value="" ${S.sky ? '' : 'selected'}>空（時刻に合わせて朝・昼・夕・夜）</option><option value="off" ${S.sky === 'off' ? 'selected' : ''}>なし</option></select></label><div style="margin:6px 0"><button class="alt" onclick="openSug(false)">今日やることのおすすめを見る</button></div><label class="mut" style="display:block;margin-top:8px">試験日<input type="date" value="${esc(S.exam)}" onchange="S.exam=this.value;save();render()"></label>`)}</div>
${calRecs().length ? `<div class="card"><h2>カレンダーからのおすすめ</h2>${calRecs().slice(0, 3).map((r) => `<div style="padding:4px 0">${esc(r)}</div>`).join('')}</div>` : ''}
<div class="card">${hSec('rv', '復習の予定と通知', vReview())}</div>
<div class="card">${hSec('ms', 'デイリーミッション', vMs())}</div>
<div class="card">${hSec('rem', `学習リマインダー（${S.rem.filter((r) => r.on).length}件）`, vRem())}</div>
<div class="card">${hSec('tree', '分野別の学習内容', vTree())}</div>`;
}

/* -------------------------------------------------------------- quiz tab */

const Z: {
  cur: Question | null; n: number; done: boolean; t0: number; d: number; ord: number[]; sh: string[];
  /** [app] 1問だけ mode / confidence before answering / recently answered ids */
  one: boolean; cf?: Confidence; rc: string[];
} = {
  cur: null, n: 0, done: false, t0: 0, d: 0, ord: [], sh: [], one: false, rc: [],
};
function pick(): Question {
  const h = new Date().getHours(),
    pt = h >= 6 && h < 18 ? 'q' : 'd';
  const P = qPool(); // [app] the same pool is used to count reviews on home
  const ab: Record<string, number> = {};
  P.forEach((q) => {
    if (isM(q)) ab[q.cat] = Math.max(ab[q.cat] || 0, q.d || 1);
  });
  const st = new Set(S.topics.map((x) => x.cat + '|' + x.sub));
  P.forEach((q) => {
    if (isM(q)) st.add(q.cat + '|' + (q.sub || 'その他'));
  });
  const cur = Z.cur && Z.cur.id;
  // [app] Questions due for review come first (oldest due date first).
  const today = day(),
    due = rvLeft() > 0 ? P.filter((q) => q.id !== cur && !Z.rc.includes(q.id) && isDue(S.q[q.id], today)) : []; // [app] daily cap
  if (due.length) return due.map((q): [string, number, Question] => [S.q[q.id].due as string, Math.random(), q]).sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] < b[0] ? -1 : 1))[0][2];
  let C = P.filter((q) => !isM(q) && q.id !== cur);
  if (!C.length) C = P.filter((q) => q.id !== cur);
  if (!C.length) C = P;
  const sc = (q: Question): number => {
    const s = (q.d || 1) - (ab[q.cat] || 0);
    let x = Math.random();
    x += s === 1 || s === 2 ? 3 : s <= 0 ? 0.5 : 0;
    if (st.has(q.cat + '|' + (q.sub || 'その他'))) x += 1.5;
    if (q.t === pt) x += 0.5;
    const r = S.q[q.id];
    if (r && r.w && !isM(q)) x += 1.2;
    return x;
  };
  return C.map((q): [number, Question] => [sc(q), q]).sort((x, y) => y[0] - x[0])[0][1];
}
function vQuiz(): string {
  const h = new Date().getHours(),
    m = h >= 6 && h < 18 ? '昼モード：一問一答' : '夜モード：じっくり問題';
  return `<h1>問題</h1>${Z.one ? '<div class="card"><b>1問だけモード</b>：1問解いたら、やめても大丈夫です。</div>' : ''}<div class="row sp mut"><span>${S.focus.length ? esc(S.focus.join('・')) : '全分野'}　${m}</span><span>今回 ${Z.n}問${rvDue() ? '　復習 ' + rvDue() + '問' : ''}</span></div><div class="card" id="qc"></div><div id="fb"></div>
<details class="card" id="qset" ${HO.qset ? 'open' : ''} ontoggle="hOpen('qset',this.open)"><summary><b>⋯ 出題の設定・問題の追加</b></summary><div class="mut">出題する分野（未選択の場合は全分野）</div><div style="margin:4px 0 10px">${cats()
    .map((c, i) => `<button class="tg ${S.focus.includes(c) ? 'on' : ''}" onclick="togF(${i})">${esc(c)}</button>`)
    .join('')}</div><div class="mut">これまでの理解度から、1〜2段階先の問題を優先して出題します。</div>
<label class="row mut" style="margin:6px 0"><input type="checkbox" ${S.cfOn ? 'checked' : ''} onchange="S.cfOn=this.checked;save();qSetup()">答える前に自信（確実／たぶん／勘）を選ぶ</label>
<label class="row mut" style="margin:6px 0"><input type="checkbox" ${S.sxOn ? 'checked' : ''} onchange="S.sxOn=this.checked;save()">間違えたら、なぜかを1行で書く</label>
<label class="mut">1日の復習の上限<select onchange="S.rvMax=+this.value;if(S.rvd)delete S.rvd.lim;save();render()">${[10, 20, 30, 50, 9999].map((k) => `<option value="${esc(k)}" ${(S.rvMax || RV_MAX_DEFAULT) === k ? 'selected' : ''}>${k === 9999 ? '上限なし' : k + '問'}</option>`).join('')}</select></label>
${hasAI() ? `<div class="card"><h2>問題をClaudeに作ってもらう</h2><textarea id="gp" rows="2" placeholder="例：日商簿記2級の問題を追加して"></textarea><div class="row" style="margin-top:6px"><button id="gb" onclick="gen()">生成して追加</button><button class="alt" onclick="if(confirm('追加した問題をすべて削除しますか？')){S.custom=[];save();render()}">追加分を全削除</button></div><div class="row" style="margin-top:6px"><button class="alt" onclick="$('#gf').click()">参考書を撮影して問題を作る</button><input id="gf" type="file" accept="image/*" multiple hidden onchange="genImg(this.files)"></div><div class="mut" id="gs">追加済み ${S.custom.length}問</div><p class="mut">内容に合わせて、四択・○×・数値入力・表埋め（仕訳など）・並べ替え・図の選択から出題方式を自動で選びます。内容は公式教材でも確認してください。</p></div>` : ''}
<label class="row mut" style="margin:6px 0"><input type="checkbox" ${S.rcOff ? '' : 'checked'} onchange="S.rcOff=!this.checked;save();qSetup()">選択肢を見る前に、答えを思い浮かべる（思い出す練習）</label>
${vImport()}
<details class="card"><summary><b>マイ問題を追加</b></summary><p class="mut">自分の参考書の内容を四択にして追加できます。</p><input id="nq" placeholder="問題文"><div style="height:6px"></div><input id="n0" placeholder="選択肢1（正解にする場合は下で選択）"><input id="n1" placeholder="選択肢2" style="margin-top:6px"><input id="n2" placeholder="選択肢3" style="margin-top:6px"><input id="n3" placeholder="選択肢4" style="margin-top:6px"><div class="row" style="margin-top:6px"><select id="na" style="flex:1"><option value="0">正解：1</option><option value="1">正解：2</option><option value="2">正解：3</option><option value="3">正解：4</option></select><button onclick="addQ()">追加</button></div></details></details>`;
}
const shuf = <T>(a: T[]): T[] =>
  a.map((x): [number, T] => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
const svgSrc = (c: string): string => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(c);
const isBlank = (c: unknown): c is TableBlank => typeof c !== 'string';
function qSetup(): void {
  keepSx(); // [app] keep a one-line explanation typed but not saved
  Z.cur = pick();
  Z.done = false;
  Z.t0 = Date.now();
  Z.ord = [];
  Z.cf = undefined;
  const q = Z.cur,
    k = q.k || 'mc',
    r = S.q[q.id];
  let b = '';
  if (k === 'mc') b = (q.c || []).map((c, i) => `<button class="opt" id="o${i}" onclick="ans(${i})">${esc(c)}</button>`).join('');
  else if (k === 'img')
    b = `<div class="imgs">${(q.c || []).map((c, i) => `<button class="opt imb" id="o${i}" onclick="ans(${i})"><img alt="選択肢${i + 1}" src="${svgSrc(c)}"></button>`).join('')}</div>`;
  else if (k === 'num')
    b = `<div class="row"><input id="nv" type="number" step="any" inputmode="decimal" style="flex:1" placeholder="答えを入力"><span>${esc(q.u || '')}</span><button onclick="chk()">回答</button></div>`;
  else if (k === 'table') {
    let n = 0;
    b = `<div style="overflow-x:auto"><table class="tb"><thead><tr>${(q.head || []).map((x) => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${(q.rows || [])
      .map(
        (rw) =>
          `<tr>${rw
            .map((c) =>
              typeof c === 'string'
                ? `<td>${esc(c)}</td>`
                : `<td><select class="sel" id="b${n++}"><option value="">選択</option>${shuf(c.o).map((o) => `<option>${esc(o)}</option>`).join('')}</select></td>`,
            )
            .join('')}</tr>`,
      )
      .join('')}</tbody></table></div><button onclick="chk()" style="margin-top:8px">答え合わせ</button>`;
  } else if (k === 'order') {
    Z.sh = shuf(q.items || []);
    b = '<div id="ob"></div>';
  } else if (k === 'card')
    b = `<div id="cb"><p class="mut">答えを頭の中で（または紙に）思い出してから、確かめてください。</p><button class="squish" style="width:100%;border-radius:12px" onclick="cardShow()">答えを見る</button></div>`;
  // [app] recall first: the choices stay hidden until the user has an answer in mind
  if ((k === 'mc' || k === 'img') && !S.rcOff)
    b = `<div id="rvw"><p class="mut">選択肢を見る前に、答えを頭の中で思い浮かべてください。</p><button class="alt" id="rvl" onclick="qReveal()">思い浮かべた → 選択肢を見る</button></div><div id="chs" hidden>${b}</div>`;
  $('#qc').innerHTML = `<div class="mut">${esc(q.cat)}${q.sub ? ' › ' + esc(q.sub) : ''}　難易度${q.d || 1}${isDue(r, day()) ? '　<b style="color:var(--ac2)">復習</b>' : r && r.w && !r.m ? '　前に間違えた問題' : ''}</div><p style="font-weight:700;margin:6px 0;white-space:pre-wrap">${esc(q.q)}</p>${S.cfOn ? cfHtml() : ''}${b}`;
  $('#fb').innerHTML = '';
  if (k === 'order') oR();
}
function oR(): void {
  const q = Z.cur as Question,
    o = Z.ord,
    items = q.items || [];
  $('#ob').innerHTML = `<div class="mut">正しい順にタップ（${o.length}/${items.length}）</div>${o
    .map((x, i) => `<div class="chip" style="margin:3px 0;display:block">${i + 1}. ${esc(Z.sh[x])}</div>`)
    .join('')}<div style="margin-top:6px">${Z.sh
    .map((x, i) => (o.includes(i) ? '' : `<button class="opt" onclick="Z.ord.push(${i});oR()">${esc(x)}</button>`))
    .join('')}</div><div class="row" style="margin-top:6px"><button class="alt" onclick="Z.ord=[];oR()">やり直す</button><button ${o.length < items.length ? 'disabled' : ''} onclick="chk()">答え合わせ</button></div>`;
}
function chk(): void {
  if (Z.done || !Z.cur) return;
  const q = Z.cur,
    k = q.k;
  if (k === 'num') {
    const v = parseFloat(String($in('#nv').value).replace(/,/g, ''));
    if (isNaN(v)) return toast('数値を入力してください');
    const a = q.a as number;
    return fin(Math.abs(v - a) <= Math.max(1e-9, Math.abs(a) * 1e-9), `正解：${esc(a)}${esc(q.u || '')}　`);
  }
  if (k === 'table') {
    const ex: string[] = [];
    (q.rows || []).forEach((rw) =>
      rw.forEach((c) => {
        if (isBlank(c)) ex.push(c.b);
      }),
    );
    const el = ex.map((_, i) => $<HTMLSelectElement>('#b' + i));
    if (el.some((e) => !e.value)) return toast('すべての空欄を選んでください');
    let ok = true;
    el.forEach((e, i) => {
      const g = e.value === ex[i];
      e.classList.add(g ? 'ok' : 'ng');
      if (!g) ok = false;
    });
    return fin(ok, ok ? '' : `正解：${ex.map((x) => esc(x)).join(' / ')}　`);
  }
  if (k === 'order') {
    const items = q.items || [];
    const ok = Z.ord.every((x, i) => Z.sh[x] === items[i]);
    return fin(ok, ok ? '' : `正しい順序：${items.map((x) => esc(x)).join(' → ')}　`);
  }
}
function ans(i: number): void {
  if (Z.done || !Z.cur) return;
  const q = Z.cur;
  document.getElementById('o' + q.a)?.classList.add('ok');
  if (i !== q.a) document.getElementById('o' + i)?.classList.add('ng');
  fin(i === q.a, '');
}
function fin(ok: boolean, extra: string): void {
  if (Z.done || !Z.cur) return;
  Z.done = true;
  const q = Z.cur,
    sec = Math.min(90, (Date.now() - Z.t0) / 1000),
    r = (S.q[q.id] = S.q[q.id] || { w: 0, m: false });
  let bonus = 0,
    msg = '';
  S.tot++;
  Z.n++;
  if (ok) {
    const crit = r.w > 0 && !r.m;
    S.cor++;
    r.m = true;
    if (crit) {
      bonus += 1;
      msg = '<div class="crit">前に間違えた問題を克服しました（経験値+1）</div>';
      beep(660, 0.09, 3);
      vib([30, 40, 60]);
    } else {
      beep(880, 0.1);
      vib(30);
    }
    if (S.bonus) {
      bonus += 1;
      S.bonus = false;
      msg += '<div class="mut">前回の続きの問題です（経験値+1）</div>';
    }
  } else {
    r.w++;
    beep(180, 0.25);
    vib([80, 40, 80]);
  }
  const wasDue = isDue(r, day());
  applyReview(r, ok, day(), Z.cf); // [app] confidence adjusts the schedule
  if (wasDue) {
    rvCount();
    if (rvDue() === 0)
      msg += `<div class="crit">今日の復習はおわりです。おつかれさまでした</div><button class="alt" style="margin:4px 0 8px" onclick="go('home')">ホームへ戻る</button>`;
  }
  Z.rc = [q.id, ...Z.rc].slice(0, 3);
  if (!ok && Z.cf === 'sure') msg += '<div class="mut">自信があったのに違った問題は、今が覚えどきです。今日のうちにもう一度出します。</div>';
  if (ok && Z.cf === 'guess') msg += '<div class="mut">勘で当たった問題は、明日もう一度出します。</div>';
  syncReview();
  addXp(sec / 60, bonus, q.cat);
  S.ra = [...(S.ra || []), ok ? 1 : 0].slice(-RECENT_N);
  save();
  const ra = recentAcc();
  $('#fb').innerHTML = `<div class="card">${msg}<b>${ok ? '正解' : '不正解'}</b>${ra ? `　直近${ra.n}問の正答率 ${ra.pct}%` : ''}<p class="mut">${extra || ''}${esc(q.e || '')}${nextLabel(r) ? `<br>${nextLabel(r)}` : ''}</p>${sxHtml(ok, r)}${Z.one ? '<div class="row" style="gap:8px"><button style="flex:1" onclick="oneStop()">ここでおわる</button><button class="alt" onclick="qSetup()">続けて解く</button></div>' : '<button onclick="qSetup()">次の問題</button>'}</div>`;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- validates untrusted AI JSON
function norm(r: any): Question | null {
  if (!r || typeof r !== 'object' || !r.q) return null;
  const k = r.k || 'mc';
  const o: Question = {
    id: 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    cat: String(r.cat || '生成問題').slice(0, 20),
    q: String(r.q).slice(0, 600),
    e: String(r.e || '').slice(0, 600),
    k,
    t: k === 'table' || k === 'order' ? 'd' : 'q',
    sub: String(r.sub || 'その他').slice(0, 30),
    d: Math.min(5, Math.max(1, Math.round(+r.d || 2))),
  };
  if (k === 'mc' || k === 'img') {
    if (!Array.isArray(r.c) || r.c.length !== 4 || !(r.a >= 0 && r.a < 4)) return null;
    o.c = r.c.map((x: unknown) => String(x).slice(0, k === 'img' ? 3000 : 200));
    o.a = +r.a;
    if (k === 'img' && !(o.c as string[]).every((x) => x.trim().startsWith('<svg'))) return null;
  } else if (k === 'tf') {
    o.k = 'mc';
    o.c = ['○ 正しい', '× 誤り'];
    o.a = r.a === true || r.a === 'true' ? 0 : 1;
  } else if (k === 'num') {
    if (!isFinite(r.a) || r.a === null || r.a === '') return null;
    o.a = +r.a;
    o.u = String(r.u || '').slice(0, 10);
  } else if (k === 'table') {
    if (!Array.isArray(r.head) || !Array.isArray(r.rows) || !r.rows.length) return null;
    o.head = r.head.map((x: unknown) => String(x).slice(0, 20));
    let nb = 0;
    o.rows = r.rows.slice(0, 12).map((rw: unknown) =>
      (Array.isArray(rw) ? rw : []).slice(0, 8).map((c: unknown) => {
        if (c && typeof c === 'object' && (c as { b?: unknown }).b !== undefined) {
          nb++;
          const cc = c as { b: unknown; o?: unknown };
          const op = Array.isArray(cc.o) ? cc.o.map(String).slice(0, 8) : [];
          if (!op.includes(String(cc.b))) op.push(String(cc.b));
          return { b: String(cc.b), o: op };
        }
        return String(c).slice(0, 40);
      }),
    );
    if (!nb) return null;
  } else if (k === 'order') {
    if (!Array.isArray(r.items) || r.items.length < 3) return null;
    o.items = r.items.slice(0, 8).map((x: unknown) => String(x).slice(0, 80));
  } else return null;
  return o;
}
async function getSampler(): Promise<ClaudeSampler | null> {
  try {
    return typeof claude !== 'undefined' && claude ? await claude.use('sample') : null;
  } catch {
    return null;
  }
}
async function gen(imgs?: Blob[]): Promise<void> {
  const v = $<HTMLTextAreaElement>('#gp').value.trim() || (imgs ? '添付した参考書のページの内容' : ''),
    gs = $('#gs');
  if (!v) return toast('どんな問題がほしいか入力してください');
  const sm = await getSampler();
  if (!sm) return toast('この環境では問題生成を使えません（claude.aiで開いてください）');
  const bt = $<HTMLButtonElement>('#gb');
  bt.disabled = true;
  gs.textContent = 'Claudeが問題を作っています…';
  const P = `あなたは資格試験・学習用の問題作成者です。依頼：「${v}」${imgs ? '\n添付画像は参考書や問題集のページの撮影です。ページに書かれた内容（用語、公式、例題、図表）だけに基づいて問題を作り、画像にない事実は追加しないでください。図表は表埋めや図の選択に活用して構いません。' : ''}
次のJSON配列だけを出力してください（説明文やコードフェンスは禁止）。問題数は依頼に数があればその数、なければ8（最大12）。分野やジャンルに最も適した出題方式を1問ごとに選びます。
- 四択: {"k":"mc","cat":"分野名","q":"問題文","c":["選択肢4つ"],"a":正解の番号(0-3),"e":"解説"}
  誤答は「正解と間違えやすいもの」だけにする。正解の語句・数値・符号・勘定科目・借方と貸方・計算途中の値・桁違い・似た用語など、正解と見た目や意味が近いものを使う。明らかに無関係な選択肢は禁止。正解の位置はランダムにする。
- ○×: {"k":"tf","cat":"","q":"","a":true,"e":""}
- 数値入力（計算問題）: {"k":"num","cat":"","q":"","a":数値,"u":"円など単位","e":"途中式つきの解説"}
- 表埋め（仕訳・精算表・帳簿・比較表など表形式）: {"k":"table","cat":"","q":"","head":["列名"],"rows":[["文字列のセル",{"b":"正解","o":["正解を含む4〜6個の選択肢（間違えやすいもの）"]}]],"e":""} 空欄は1〜6個。
- 並べ替え（手順・順序）: {"k":"order","cat":"","q":"","items":["正しい順序で3〜6個"],"e":""}
- 図の選択（図形・グラフ・構成図の判別）: {"k":"img","cat":"","q":"","c":["<svg viewBox='0 0 100 100' ...>…</svg>を4つ（script・外部参照禁止、図形と文字のみ）"],"a":0,"e":""}
全問に共通して、"cat"は大分野（科目名）、"sub"は単元名（細かい学習内容）、"d"は難易度（1=基礎〜5=応用の整数）を必ず付けてください。基礎から応用まで段階的に含めてください。
簿記なら、仕訳や帳簿は表埋め、計算は数値入力、概念は四択、というように適切に混ぜてください。内容は正確に。確信が持てない事項は出題しないでください。`;
  try {
    const arr = await sm.json(P, imgs ? { modelTier: 'complex', cache: false, images: imgs } : { modelTier: 'complex', cache: false });
    const L: unknown[] = Array.isArray(arr) ? arr : arr && Array.isArray(arr.questions) ? arr.questions : [],
      have = new Set(pool().map((x) => x.q));
    let n = 0;
    for (const r of L) {
      const o = norm(r);
      if (!o || have.has(o.q)) continue;
      if (JSON.stringify(S).length + JSON.stringify(o).length > 180000) {
        toast('保存容量の上限に近いため、これ以上追加できません');
        break;
      }
      S.custom.push(o);
      have.add(o.q);
      n++;
    }
    save();
    gs.textContent = n ? `${n}問を追加しました（追加済み ${S.custom.length}問）` : '追加できる問題が作れませんでした。依頼を具体的にして再度試してください';
    if (n) {
      toast(n + '問を追加しました');
      $<HTMLTextAreaElement>('#gp').value = '';
      Z.cur = null;
    }
  } catch (e) {
    gs.textContent = e && (e as { code?: string }).code === 'not_granted' ? '利用が許可されませんでした' : '生成に失敗しました。少し待ってもう一度お試しください';
  }
  bt.disabled = false;
}
function addQ(): void {
  const t = $in('#nq').value.trim(),
    c = [0, 1, 2, 3].map((i) => $in('#n' + i).value.trim());
  if (!t || c.some((x) => !x)) return toast('問題文と4つの選択肢を入力してください');
  S.custom.push({ id: 'c' + Date.now(), cat: 'マイ教材', t: 'q', q: t, c, a: +$<HTMLSelectElement>('#na').value, e: 'マイ問題', sub: '手入力', d: 2 });
  save();
  toast('追加しました');
  render();
}

/* ------------------------------------- [app] recall practice: cards, recall first */

function qReveal(): void {
  document.getElementById('rvw')?.remove();
  document.getElementById('chs')?.removeAttribute('hidden');
}
function cardShow(): void {
  const q = Z.cur;
  if (!q || Z.done) return;
  $('#cb').innerHTML = `<div class="card" style="white-space:pre-wrap;margin:8px 0"><b>${esc(q.back || '')}</b></div><div class="mut">思い出せましたか？</div><div class="row" style="margin-top:6px;flex-wrap:wrap"><button onclick="cardRate(2)">覚えていた</button><button class="alt" onclick="cardRate(1)">あやふや</button><button class="alt" onclick="cardRate(0)">忘れていた</button></div>`;
}
/** 2 = remembered, 1 = unsure (counts as a guess: tomorrow), 0 = forgot. */
function cardRate(k: number): void {
  if (!Z.cur || Z.done) return;
  if (k === 1) Z.cf = 'guess';
  fin(k > 0, '');
}

/* the user's own explanation after a mistake (self-explanation) */
const sxHtml = (ok: boolean, r: { x?: string }): string =>
  ok || !S.sxOn
    ? r.x
      ? `<div class="mut" style="margin-bottom:8px">前に書いた自分の説明：${esc(r.x)}</div>`
      : ''
    : `<div style="margin-bottom:10px"><label class="mut">なぜその答えになるのか、自分の言葉で1行（任意。次に間違えたときに見返せます）<input id="sx" maxlength="120" value="${esc(r.x || '')}" placeholder="例：仕入は費用なので借方"></label><button class="x" onclick="sxSave()">メモする</button></div>`;
function setX(id: string, v: string): void {
  const r = S.q[id];
  if (!r) return;
  const t = v.trim().slice(0, 120);
  if (t) r.x = t;
  else delete r.x;
  save();
}
function sxSave(): void {
  const el = document.getElementById('sx') as HTMLInputElement | null;
  if (!el || !Z.cur) return;
  setX(Z.cur.id, el.value);
  toast('説明をメモしました');
}
function keepSx(): void {
  const el = document.getElementById('sx') as HTMLInputElement | null;
  if (el && Z.cur && Z.done && el.value.trim() && el.value.trim() !== (S.q[Z.cur.id]?.x || '')) setX(Z.cur.id, el.value);
}

/* ---------------------------------------------- [app] bulk import (CSV / Anki) */

/** Imported decks: category → count (questions whose id starts with "i"). */
const impDecks = (): [string, number][] => {
  const m: Record<string, number> = {};
  S.custom.forEach((q) => {
    if (q.id.startsWith('i')) m[q.cat] = (m[q.cat] || 0) + 1;
  });
  return Object.entries(m);
};
const vImport = (): string => {
  const ds = impDecks();
  return `<details class="card"><summary><b>問題をまとめて取り込む（CSV・Anki）</b></summary><p class="mut">1行に1問です。<br>・4択：問題, 選択肢1, 選択肢2, 選択肢3, 選択肢4, 正解の番号(1〜4 か A〜D), 解説<br>・カード：表（問題）, 裏（答え）<br>カンマかタブで区切ります。Anki のデッキは、パソコンの Anki で「ファイル → 書き出す → ノートをプレーンテキストで」書き出した .txt が使えます（.apkg はそのままでは読めません）。</p><label class="mut">分野名<input id="imC" maxlength="30" placeholder="例：簿記2級 仕訳（空ならファイル名）"></label><textarea id="imT" rows="4" placeholder="ここに貼り付けるか、ファイルを選んでください"></textarea><div class="row" style="margin-top:6px"><button onclick="impRun()">貼り付けた内容を取り込む</button><button class="alt" onclick="$('#imF').click()">ファイルを選ぶ</button><input id="imF" type="file" accept=".csv,.tsv,.txt,text/plain,text/csv" hidden onchange="impFile(this.files)"></div>${
    ds.length
      ? `<div style="margin-top:10px"><div class="mut">取り込んだ問題</div>${ds.map(([c, n], i) => `<div class="row sp" style="padding:4px 0"><span>${esc(c)}　${n}問</span><button class="x" onclick="impDel(${i})">削除</button></div>`).join('')}</div>`
      : ''
  }</details>`;
};
function impText(text: string, fallbackName: string): void {
  const cat = (inputVal('imC').trim() || fallbackName || '取り込み').slice(0, 30),
    r = importQuestions(text, cat);
  if (!r.questions.length) return toast('取り込める問題がありませんでした。形式を確認してください');
  const m = mergeQuestions(S.custom, r.questions);
  S.custom = m.list;
  const c = r.questions[0].cat;
  if (!S.focus.includes(c)) S.focus = [c]; // practise the new deck next
  save();
  render();
  toast(
    `${m.added}問を取り込み、「${c}」を出題する分野にしました${m.added < r.questions.length ? `（${r.questions.length - m.added}問は取り込み済み）` : ''}${r.skipped ? `。${r.skipped}行は形式が合わないため飛ばしました` : ''}${r.truncated ? `。1回に取り込めるのは${IMPORT_MAX}問までです` : ''}`,
  );
}
function impRun(): void {
  const t = inputVal('imT');
  if (!t.trim()) return toast('問題を貼り付けるか、ファイルを選んでください');
  impText(t, '');
}
async function impFile(fl: FileList | null): Promise<void> {
  const f = fl && fl[0],
    inp = document.getElementById('imF') as HTMLInputElement | null;
  if (!f) return;
  if (inp) inp.value = '';
  if (/\.(apkg|colpkg)$/i.test(f.name)) return toast('.apkg は読めません。Anki で「ノートをプレーンテキストで」書き出した .txt を選んでください');
  if (f.size > 5_000_000) return toast('ファイルが大きすぎます（5MBまで）');
  try {
    impText(await f.text(), f.name.replace(/\.[^.]+$/, ''));
  } catch {
    toast('ファイルを読み込めませんでした');
  }
}
function impDel(i: number): void {
  const d = impDecks()[i];
  if (!d || !confirm(`「${d[0]}」の${d[1]}問を削除しますか？（解いた記録も出題されなくなります）`)) return;
  S.custom = S.custom.filter((q) => !(q.id.startsWith('i') && q.cat === d[0]));
  S.focus = S.focus.filter((c) => c !== d[0]);
  if (Z.cur && Z.cur.cat === d[0]) Z.cur = null;
  save();
  render();
}

/* -------------------------------------------------------------- dice tab */

let D: { mode: DiceMode; real: boolean; roll: boolean; res: string; n: number; vals: number[] | null; fresh: boolean };
const face = (n: number): string =>
  `<div class="face f${n}">${[...Array(9)].map((_, i) => `<i class="${PIP[n].includes(i) ? 'p' : ''}"></i>`).join('')}</div>`;
const cube = (v: number, i: number): string =>
  `<div class="dw"><div class="cube" id="c${i}" style="transform:rotateX(${FA[v][0]}deg) rotateY(${FA[v][1]}deg)">${[1, 2, 3, 4, 5, 6].map(face).join('')}</div></div>`;
const dTot = (): number =>
  D.vals && D.vals.length === D.n && D.vals.every((x) => x > 0) ? D.vals.reduce((s, x) => s + S.dv[D.mode][x - 1], 0) : 0;
function vDice(): string {
  if (S.sess)
    return `<h1>勉強中</h1><div class="card"><div class="mut" style="text-align:center">${MODE[S.sess.mode]}の目標：${S.sess.target}${UNIT[S.sess.mode]}</div><div class="timer" id="tm">00:00</div><div class="mut" id="tr" style="text-align:center"></div><div class="row" style="justify-content:center;margin-top:14px"><button onclick="finish()">終わった</button><button class="alt" onclick="if(confirm('記録せずに中止しますか？')){abortSess()}">中止</button></div></div>${vFocusBox()}`;
  const v = S.dv[D.mode],
    n = D.n,
    tot = dTot(),
    vs = [...Array(n)].map((_, i) => (D.vals && D.vals[i]) || 1);
  return `<h1>サイコロで決める</h1>${D.res ? `<div class="card"><b>${D.res}</b></div>` : ''}<div class="card"><div class="seg">${(Object.keys(MODE) as DiceMode[])
    .map((k) => `<button class="${D.mode === k ? 'on' : ''}" onclick="D.mode='${k}';render()">${MODE[k]}</button>`)
    .join('')}</div>
<div class="row" style="margin-top:14px"><span>サイコロの数</span><button class="alt" onclick="dn(-1)" aria-label="減らす">−</button><b>${n}</b><button class="alt" onclick="dn(1)" aria-label="増やす">＋</button></div>
<div class="scene" aria-live="polite"><div class="tray">${vs.map(cube).join('')}</div></div>
${tot ? `<div class="big" id="dtot" style="text-align:center;font-size:44px;line-height:1.2;display:inline-block;width:100%">${D.fresh ? '' : tot + UNIT[D.mode]}</div><div class="mut" style="text-align:center">出目 ${(D.vals as number[]).join('、')}</div>` : `<div class="mut" style="text-align:center">${D.real ? '出た目を選んでください' : 'サイコロを振ってください'}</div>`}
<label class="row mut" style="margin:14px 0"><input type="checkbox" ${D.real ? 'checked' : ''} onchange="D.real=this.checked;D.vals=null;render()">手持ちのサイコロを使う</label>
${D.real ? vs.map((_, i) => `<div class="mut" style="margin-top:8px">${n > 1 ? 'サイコロ' + (i + 1) : '出た目'}</div><div class="num">${[1, 2, 3, 4, 5, 6].map((k) => `<button class="${D.vals && D.vals[i] === k ? 'on' : ''}" onclick="setF(${i},${k})">${k}</button>`).join('')}</div>`).join('') : `<div class="row" style="justify-content:center"><button class="squish" ${D.roll ? 'disabled' : ''} onclick="roll()" style="padding:14px 44px;font-size:18px;border-radius:14px">振る</button></div>`}
${tot ? `<div style="margin-top:16px">${vPick()}</div><div class="row" style="justify-content:center;margin-top:16px"><button class="squish" onclick="start()" style="border-radius:12px">この目標で勉強を始める</button></div>` : ''}</div>
<details class="card"><summary><b>目の値を変更（${MODE[D.mode]}）</b></summary><p class="mut">出た目ごとの値です。複数のサイコロの場合は、各出目の値を合計します。</p><div class="num" style="margin-top:8px">${v.map((x, i) => `<input type="number" min="1" value="${esc(x)}" aria-label="目${i + 1}" onchange="S.dv[D.mode][${i}]=Math.max(1,+this.value||1);save();render()">`).join('')}</div></details>`;
}
function dn(d: number): void {
  D.n = Math.min(6, Math.max(1, D.n + d));
  S.dn = D.n;
  D.vals = null;
  D.res = '';
  save();
  render();
}
function setF(i: number, k: number): void {
  if (!D.vals) D.vals = Array(D.n).fill(0);
  (D.vals as number[])[i] = k;
  if (dTot()) D.fresh = true; // [app] drop the result in
  D.res = '';
  render();
}
function roll(): void {
  if (D.roll) return;
  D.roll = true;
  D.res = '';
  D.vals = [...Array(D.n)].map(() => 1 + Math.floor(Math.random() * 6));
  const fin = D.vals.slice();
  render();
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) {
    D.roll = false;
    D.fresh = true;
    render();
    return;
  }
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      fin.forEach((v, i) => {
        const c = document.getElementById('c' + i);
        if (!c) return;
        const du = 1500 + i * 160,
          w = c.parentNode as HTMLElement;
        w.animate(
          [
            { transform: 'translateY(0)', easing: 'cubic-bezier(.1,.7,.3,1)' },
            { transform: 'translateY(-170px)', offset: 0.42, easing: 'cubic-bezier(.7,0,.9,.4)' },
            { transform: 'translateY(0)', offset: 0.72, easing: 'cubic-bezier(.1,.7,.3,1)' },
            { transform: 'translateY(-26px)', offset: 0.86, easing: 'cubic-bezier(.7,0,.9,.4)' },
            { transform: 'translateY(0)' },
          ],
          { duration: du },
        );
        const x = FA[v][0] + 360 * (2 + Math.floor(Math.random() * 2)),
          y = FA[v][1] + 360 * (2 + Math.floor(Math.random() * 3));
        c.style.transition = `transform ${du * 0.85}ms cubic-bezier(.25,.6,.35,1)`;
        c.style.transform = `rotateX(${x}deg) rotateY(${y}deg)`;
      });
      setTimeout(() => {
        D.roll = false;
        D.fresh = true; // [app]
        vib(40);
        beep(220, 0.06);
        render();
      }, 1500 + D.n * 160 + 120);
    }),
  );
}
function start(): void {
  const t = dTot();
  if (!t) return;
  // [app] 10-second ritual first (intention, checklist); it calls start() again
  if (!S.fr) {
    if (!S.rtOff) return openRitual('dice');
    S.fr = newRun(intentText(), Date.now());
    useIntent();
    if (S.amb && isAmbientKind(S.amb)) startAmbient(S.amb);
  }
  S.sess = { mode: D.mode, target: t, t: Date.now(), n: D.n, lab: selLabel() };
  const skip = takeSkipSc();
  if (D.mode === 'time' && S.sel.k === 's' && !skip) openSc(t);
  D.res = '';
  D.vals = null;
  save();
  syncDiceTimer(); // [app]
  render();
}
function tick(): void {
  const f = (): void => {
    if (!S.sess) return;
    const el = Math.floor((Date.now() - S.sess.t) / 1000),
      m = String(Math.floor(el / 60)).padStart(2, '0'),
      s = String(el % 60).padStart(2, '0');
    const t = document.getElementById('tm');
    if (!t) return;
    t.textContent = m + ':' + s;
    if (S.sess.mode === 'time') {
      const r = S.sess.target * 60 - el;
      $('#tr').textContent = r > 0 ? `残り ${Math.floor(r / 60)}分${r % 60}秒` : '設定した時間になりました。終わったら「終わった」を押してください';
      if (r <= 0 && !S.sess.al) {
        S.sess.al = 1;
        save();
        alarm();
        toast('設定した時間になりました');
      }
    } else $('#tr').textContent = '目標を終えたら「終わった」を押してください';
  };
  f();
  tm = setInterval(f, 1000);
}
function finish(): void {
  const s = S.sess;
  if (!s) return;
  const sec = Math.max(1, Math.floor((Date.now() - s.t) / 1000)),
    mm = Math.floor(sec / 60),
    ss = sec % 60;
  S.sess = null;
  void cancelTimer('dice'); // [app]
  logSes(s.mode, s.target, sec, s.lab || selLabel());
  const ref = endFocus(sec); // [app]
  D.res =
    s.mode === 'time'
      ? `${s.target}分の目標に対し、${mm}分${ss}秒勉強しました。`
      : `${s.target}${UNIT[s.mode]}を ${mm}分${ss}秒で終えました（1${UNIT[s.mode]}あたり ${(sec / s.target).toFixed(0)}秒）。`;
  beep(660, 0.1, 3);
  showReflection(ref, D.res); // [app] then home, where the XP bar rises
}
// [app] 「中止」: originally an inline `S.sess=null;save();render()`; now also cancels the notification.
function abortSess(): void {
  S.sess = null;
  dropFocus(); // [app]
  void cancelTimer('dice');
  save();
  render();
}

/* --------------------------------------------------------------- log tab */

function vLog(): string {
  const t = day(),
    ym = t.slice(0, 7),
    sum = (o?: Record<string, number>): number => Object.values(o || {}).reduce((a, b) => a + b, 0),
    fm = (m: number): string => Math.floor(m / 60) + '時間' + Math.round(m % 60) + '分';
  let tmo = 0,
    tt = 0;
  const mo: Record<string, number> = {};
  Object.keys(S.agg).forEach((d) => {
    const s = sum(S.agg[d]);
    tt += s;
    if (d.slice(0, 7) === ym) {
      tmo += s;
      for (const k in S.agg[d]) mo[k] = (mo[k] || 0) + S.agg[d][k];
    }
  });
  const ds = [...Array(7)].map((_, i): [string, string, string] => {
      const d = appNow(); // [app]
      d.setDate(d.getDate() - 6 + i);
      return [ymd(d), '日月火水木金土'[d.getDay()], d.getMonth() + 1 + '/' + d.getDate()];
    }),
    keys = [...new Set(ds.flatMap((d) => Object.keys(S.agg[d[0]] || {})))],
    mxr = Math.ceil(Math.max(30, ...ds.map((d) => sum(S.agg[d[0]]))) / 30) * 30,
    W2 = 320,
    H = 150,
    L = 34,
    bw = (W2 - L - 8) / 7;
  let sv = `<svg viewBox="0 0 ${W2} ${H + 38}" width="100%" role="img" aria-label="直近7日の学習時間（教材・科目別）">`;
  [0, 0.5, 1].forEach((f) => {
    const y = H - f * (H - 10);
    sv += `<line x1="${L}" x2="${W2}" y1="${y}" y2="${y}" stroke="var(--bd)"/><text x="${L - 4}" y="${y + 4}" text-anchor="end" font-size="10" fill="var(--mut)">${Math.round(mxr * f)}</text>`;
  });
  ds.forEach((d, i) => {
    let y = H;
    const x = L + i * bw + bw * 0.2;
    keys.forEach((k) => {
      const v = (S.agg[d[0]] || {})[k] || 0;
      if (!v) return;
      const hh = (v / mxr) * (H - 10);
      y -= hh;
      sv += `<rect x="${x}" y="${y}" width="${bw * 0.6}" height="${hh}" fill="${colOf(k)}"/>`;
    });
    sv += `<text x="${x + bw * 0.3}" y="${H + 14}" text-anchor="middle" font-size="11" fill="var(--mut)">${d[1]}</text><text x="${x + bw * 0.3}" y="${H + 28}" text-anchor="middle" font-size="10" fill="var(--mut)">${d[2]}</text>`;
  });
  sv += `<text x="0" y="9" font-size="10" fill="var(--mut)">時間（分）</text><text x="0" y="${H + 14}" font-size="10" fill="var(--mut)">曜日</text><text x="0" y="${H + 28}" font-size="10" fill="var(--mut)">日付</text></svg>`;
  const leg = (ks: string[]): string =>
    ks.map((k) => `<span class="chip"><i style="display:inline-block;width:10px;height:10px;background:${colOf(k)};margin-right:6px"></i>${esc(k)}</span>`).join('');
  const me = Object.entries(mo).sort((a, b) => b[1] - a[1]),
    mt = me.reduce((s, x) => s + x[1], 0);
  let a0 = 0,
    pie = '';
  if (mt) {
    if (me.length === 1) pie = `<circle cx="80" cy="80" r="70" fill="${colOf(me[0][0])}"/>`;
    else
      me.forEach(([k, v]) => {
        const a1 = a0 + (v / mt) * 360,
          pt = (a: number): [number, number] => [80 + 70 * Math.sin((a * Math.PI) / 180), 80 - 70 * Math.cos((a * Math.PI) / 180)],
          p0 = pt(a0),
          p1 = pt(a1);
        pie += `<path d="M80 80 L${p0[0]} ${p0[1]} A70 70 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p1[0]} ${p1[1]}Z" fill="${colOf(k)}"/>`;
        a0 = a1;
      });
  }
  const st = S.goal.steps,
    r1 = st.length ? Math.round((st.filter((x) => x.done).length / st.length) * 100) : null,
    td = S.todo.filter((x) => !x.done || x.dd === t),
    r2 = td.length ? Math.round((td.filter((x) => x.done).length / td.length) * 100) : null,
    rb = (n: string, r: number | null): string =>
      `<div style="padding:6px 0"><div class="row sp"><span>${n}</span><b>${r === null ? '未設定' : r + '%'}</b></div><div class="bar"><i style="width:${r || 0}%"></i></div></div>`;
  const ML: Record<string, string> = { pomo: 'ポモドーロ', custom: '時間指定', time: 'サイコロ(時間)', page: 'サイコロ(ページ)', quiz: 'サイコロ(問題)' };
  return `<h1>記録</h1>${vYear()}<div class="card"><div class="stats" style="grid-template-columns:repeat(3,1fr)"><div><span class="mut">今日</span><b>${fm(sum(S.agg[t]))}</b></div><div><span class="mut">今月</span><b>${fm(tmo)}</b></div><div><span class="mut">累計</span><b>${fm(tt)}</b></div></div><p class="mut">実際に勉強した時間の合計です（ミッション報酬は含みません）。</p></div>
<div class="card"><h2>直近7日の学習時間</h2>${sv}<div class="chips">${leg(keys)}</div><table class="tb" style="margin-top:12px"><thead><tr><th>日付</th><th>学習時間</th></tr></thead><tbody>${ds.map((d) => `<tr><td>${d[2]}（${d[1]}）</td><td>${Math.round(sum(S.agg[d[0]]))}分</td></tr>`).join('')}</tbody></table></div>
<div class="card"><h2>今月の教材・科目の比率</h2>${mt ? `<div class="row"><svg viewBox="0 0 160 160" width="150" role="img" aria-label="今月の教材・科目の比率">${pie}</svg><div>${me.map(([k, v]) => `<div class="chip"><i style="display:inline-block;width:10px;height:10px;background:${colOf(k)};margin-right:6px"></i>${esc(k)}　${Math.round((v / mt) * 100)}%</div>`).join('')}</div></div>` : '<p class="mut">今月の記録がありません。</p>'}</div>
<div class="card"><h2>目標の達成率</h2>${rb('最終目標（マイルストーン）', r1)}${rb('今日やること', r2)}${rb('今週の勉強時間のめやす', gr('w'))}${rb('今月の勉強時間のめやす', gr('m'))}</div>
${vBackup()}
${vFocusLog()}${vCard()}
<div class="card"><h2>最近の記録</h2>${S.logs.length ? S.logs.slice(0, 20).map((l) => `<div class="row sp" style="border-top:1px solid var(--bd);padding:6px 0"><span>${dl(l.d)}　${esc(l.lab || '未設定')}<span class="mut">　${ML[l.mode] || ''}</span></span><b>${Math.floor(l.sec / 60)}分${l.sec % 60}秒</b></div>`).join('') : '<p class="mut">まだ記録がありません。</p>'}</div>`;
}

/* -------------------------------------------------------------- goal tab */

// [app] Button that sends a task to iOS Reminders (text travels in a data attribute).
const remBtn = (text: string): string =>
  `<button class="x" data-t="${esc(text)}" onclick="addRem(this.dataset.t)" aria-label="iOSリマインダーに追加">リマインダー</button>`;
const item = (k: 's' | 't', x: TodoItem): string =>
  `<div class="row sp" style="padding:6px 0;border-top:1px solid var(--bd)"><label class="row" style="flex:1"><input type="checkbox" style="width:auto" ${x.done ? 'checked' : ''} onchange="tg('${k}',${x.id})"><span style="${x.done ? 'text-decoration:line-through;color:var(--mut)' : ''}">${esc(x.t)}</span></label>${x.done ? '' : remBtn(k === 's' && S.goal.d ? `${x.t}（期限 ${S.goal.d}）` : x.t)}<button class="alt" style="padding:4px 10px" aria-label="削除" onclick="rm('${k}',${x.id})">✕</button></div>`;
function vGoal(): string {
  const g = S.goal,
    st = g.steps,
    dn = st.filter((x) => x.done).length,
    pc = st.length ? (dn / st.length) * 100 : 0,
    ex = g.d ? gap(g.d, day()) : null,
    t = day(),
    tl = S.todo.filter((x) => (x.d === t && (!x.done || x.dd === t)) || (x.done && x.dd === t)),
    old = S.todo.filter((x) => !x.done && x.d !== t),
    td = tl.filter((x) => x.done).length;
  const days = new Set(Object.keys(S.dm).filter((k) => S.dm[k] > 0));
  S.todo.concat(st).forEach((x) => x.dd && days.add(x.dd));
  const tlist = [...days].sort().reverse().slice(0, 10);
  return `<h1>目標</h1><div class="card"><h2>勉強時間のめやす</h2>${vPG()}</div><div class="card"><h2>最終目標</h2><input id="gt" placeholder="例：ITパスポートに合格する" value="${esc(g.t)}" onchange="S.goal.t=this.value;save()"><label class="mut">期限<input type="date" value="${esc(g.d)}" onchange="S.goal.d=this.value;save();render()"></label>${ex !== null ? `<div class="chip" style="display:inline-block;margin-top:6px">${ex >= 0 ? '期限まであと' + ex + '日' : '期限を過ぎました'}</div>` : ''}
<div class="row sp" style="margin-top:10px"><b>マイルストーン</b><span class="mut">${dn}/${st.length}</span></div><div class="bar"><i style="width:${pc}%"></i></div>${st.map((x) => item('s', x)).join('')}<div class="row" style="margin-top:8px"><input id="ns" placeholder="中間目標を追加（例：過去問を3年分解く）" style="flex:1"><button onclick="addStep()">追加</button></div></div>
<div class="card"><div class="row sp"><h2>今日やること</h2><span class="mut">${td}/${tl.length} 達成</span></div>${tl.length ? tl.map((x) => item('t', x)).join('') : '<p class="mut">今日やることを1つ追加しましょう。サイコロで決めた目標もここに書けます。</p>'}<div class="row" style="margin-top:8px"><input id="nt" placeholder="今日やること" style="flex:1"><button onclick="addTodo()">追加</button></div><div style="margin-top:6px"><button class="x" style="padding:0" onclick="remGuide()">「リマインダー」ボタンでiOSのリマインダーに登録する方法</button></div>${
    old.length
      ? `<details style="margin-top:10px"><summary class="mut">前の日からの持ち越し（${old.length}件）</summary>${old
          .map((x) => `<div class="row sp" style="padding:6px 0;border-top:1px solid var(--bd)"><span>${esc(x.t)}</span><span><button class="x" onclick="todoMove(${x.id})">今日やる</button><button class="x" onclick="rm('t',${x.id})">削除</button></span></div>`)
          .join('')}</details>`
      : ''
  }</div>
<div class="card"><h2>これまでの歩み</h2><div class="chips"><span class="chip">合計の勉強時間 ${fmtMin(Object.values(S.dm).reduce((a, m) => a + (m || 0), 0))}</span><span class="chip">勉強日数 ${[...Object.keys(S.dm)].filter((k) => S.dm[k] > 0).length}日</span><span class="chip">ポモドーロ ${S.pm.cnt}回</span><span class="chip">サイコロ学習 ${S.logs.filter((l) => l.mode !== 'pomo').length}回</span><span class="chip">解いた問題 ${S.tot}問（正答率 ${S.tot ? Math.round((S.cor / S.tot) * 100) : 0}%）</span><span class="chip">達成した目標 ${S.todo.filter((x) => x.done).length}件</span></div>
${tlist.length ? tlist.map((d) => { const dd = S.todo.concat(st).filter((x) => x.dd === d); return `<div style="border-top:1px solid var(--bd);margin-top:10px;padding-top:8px"><div class="row sp"><b>${d.slice(5)}</b><span class="mut">${Math.round(S.dm[d] || 0)}分${S.pm.pd[d] ? '　ポモドーロ' + S.pm.pd[d] + '回' : ''}</span></div>${dd.map((x) => `<div class="mut">${S.goal.steps.includes(x) ? '中間目標' : '達成'} ${esc(x.t)}</div>`).join('')}</div>`; }).join('') : '<p class="mut">勉強や目標達成を記録すると、ここに日ごとの歩みが並びます。</p>'}</div>${hasAI() || S.plan ? '' : calCard()}`;
}
const addStep = (): void => {
  const v = $in('#ns').value.trim();
  if (!v) return;
  S.goal.steps.push({ id: Date.now(), t: v, done: false, dd: '' });
  save();
  render();
};
const addTodo = (): void => {
  const v = $in('#nt').value.trim();
  if (!v) return;
  S.todo.push({ id: Date.now(), t: v, done: false, d: day(), dd: '' });
  save();
  render();
};
const tg = (k: 's' | 't', id: number): void => {
  const a = k === 's' ? S.goal.steps : S.todo,
    x = a.find((y) => y.id === id);
  if (!x) return;
  x.done = !x.done;
  x.dd = x.done ? day() : '';
  if (x.done) {
    beep(784, 0.08, 2);
    vib(30);
    if (k === 't' && S.todo.every((y) => y.done || y.d !== day())) toast('今日やることをすべて達成！');
  }
  save();
  render();
};
/** [app] bring a todo left from an earlier day to today */
const todoMove = (id: number): void => {
  const x = S.todo.find((y) => y.id === id);
  if (!x) return;
  x.d = day();
  save();
  render();
};
const rm = (k: 's' | 't', id: number): void => {
  if (k === 's') S.goal.steps = S.goal.steps.filter((y) => y.id !== id);
  else S.todo = S.todo.filter((y) => y.id !== id);
  save();
  render();
};

/* ------------------------------------------------------- pomodoro (集中) */

const pLen = (): number => {
  const p = S.pm;
  return p.mode === 'c' ? p.c : p.ph === 'w' ? p.w : p.ph === 'b' ? p.b : p.l;
};
function vPomo(): string {
  const p = S.pm,
    c = p.mode === 'c',
    nm = c ? '勉強' : { w: '集中', b: '休憩', l: '長い休憩' }[p.ph];
  if (!p.run && !p.left) p.left = pLen() * 60;
  // [app] the button records a started focus, so it says so; during a break (or before starting) it skips
  const endLabel = c || (p.ph === 'w' && (p.run || p.act > 0)) ? '終了して記録' : 'スキップ';
  // [app] full-screen focus layout while a focus phase runs
  if (focusing() && !S.sess)
    return `<h1>集中</h1><div class="card"><div class="row sp"><b>${nm}</b><span class="mut">${S.fr && S.fr.q ? '2分だけ' : ''}</span></div><div class="timer" id="pt">--:--</div><div class="bar"><i id="pb" style="width:0%"></i></div><div class="row" style="justify-content:center;margin-top:14px"><button onclick="pTog()">一時停止</button><button class="alt" onclick="pNext(false)">${endLabel}</button></div></div>${vFocusBox()}`;
  return `<h1>集中</h1>
<div class="card"><div class="row sp"><b>${nm}</b><span class="mut">${c ? '' : '今日 ' + (p.pd[day()] || 0) + '回'}</span></div><div class="timer" id="pt">--:--</div><div class="bar"><i id="pb" style="width:0%"></i></div>${S.scOn && (p.ph === 'w' || c) ? `<div style="text-align:center;margin-top:10px"><a href="${scUrl(Math.ceil(p.left / 60))}" target="_blank" rel="noopener">時計アプリのタイマーを開始（${Math.ceil(p.left / 60)}分）</a></div>` : ''}
<div class="row" style="justify-content:center;margin-top:14px"><button onclick="pTog()">${p.run ? '一時停止' : '開始'}</button><button class="alt" onclick="pNext(false)">${endLabel}</button><button class="alt" onclick="pRes()">リセット</button></div><p class="mut" style="text-align:center">${isNative() ? '終了時刻をiPhoneの通知に予約するので、画面ロック中やアプリを閉じていても約30秒のアラーム音が鳴ります（30秒おきに3回。アプリを開くと止まります）。iPhoneが消音モードのときは振動のみです。' : 'ブラウザでは、このページを開いている間に音と通知でお知らせします。'}</p></div>
${!p.run && !p.act && (p.ph === 'w' || c) ? `<div class="card">${vPick()}</div>` : ''}
${vFocusSettings()}<div class="card"><h2>設定（分）</h2>${c ? `<label class="mut">勉強時間<input type="number" min="1" value="${esc(p.c)}" onchange="pSet('c',this.value)"></label>` : `<div class="row"><label class="mut" style="flex:1">集中<input type="number" min="1" value="${esc(p.w)}" onchange="pSet('w',this.value)"></label><label class="mut" style="flex:1">休憩<input type="number" min="1" value="${esc(p.b)}" onchange="pSet('b',this.value)"></label><label class="mut" style="flex:1">長い休憩<input type="number" min="1" value="${esc(p.l)}" onchange="pSet('l',this.value)"></label></div>`}<p class="mut">開始から実際に経過した時間を記録します。途中で終了した場合も、その時間が記録されます。</p></div>
<details class="card"><summary><b>iOSの時計アプリと連動（ショートカット）</b></summary><label class="row" style="margin:10px 0"><input type="checkbox" ${S.scOn ? 'checked' : ''} onchange="S.scOn=this.checked;save()">開始時に時計アプリのタイマーも起動する</label><label class="mut">ショートカット名<input value="${esc(S.scName)}" onchange="S.scName=this.value;save()"></label><p class="mut">事前準備：ショートカットAppで新規ショートカットを作り、上の名前を付けます。「タイマーを開始」を追加し、時間を「ショートカットの入力」、単位を「分」にします。開始時には、分数をクリップボードにもコピーします。ショートカットの最初のブロックで「もし入力がない場合」を「クリップボードを取得」にしておくと、ショートカットを自分で実行したときも、その分数でタイマーが始まります。連動できるのは開始だけで、停止や一時停止は時計アプリ側でも操作が必要です。ショートカットが起動しないときは、「URLをコピー」でコピーし、Safariのアドレス欄に貼り付けて、ショートカット自体が動くか確認してください。</p><div class="row"><a href="${scUrl(1)}" target="_blank" rel="noopener">テスト（1分）：ここをタップ</a><button class="alt" onclick="copySc()">URLをコピー</button></div></details>`;
}
function pTick(): void {
  const f = (): void => {
    const p = S.pm,
      r = p.run ? Math.ceil((p.end - Date.now()) / 1000) : p.left;
    if (p.run && r <= 0) {
      pNext(true);
      return;
    }
    const t = document.getElementById('pt');
    if (!t) return;
    t.textContent = String(Math.floor(r / 60)).padStart(2, '0') + ':' + String(r % 60).padStart(2, '0');
    $('#pb').style.width = 100 - (r / (pLen() * 60)) * 100 + '%';
    document.title = t.textContent;
  };
  f();
  tm = setInterval(f, 500);
}
const scUrl = (m: number): string =>
  'shortcuts://run-shortcut?name=' + encodeURIComponent(S.scName || '勉強タイマー') + '&input=text&text=' + m;
function openSc(m: number): void {
  if (!S.scOn && m !== 1) return;
  try {
    navigator.clipboard.writeText(String(m)).catch(() => {});
  } catch {
    /* clipboard blocked */
  }
  // [app] window.open → openExternalUrl so it also works inside the iOS WebView.
  void openExternalUrl(scUrl(m)).then((r) => {
    if (r === 'unsupported') window.open(scUrl(m), '_blank');
  });
  setTimeout(() => {
    if (!document.hidden) toast(m + '分をコピーしました。ショートカット「' + (S.scName || '勉強タイマー') + '」を実行してください');
  }, 1500);
}
function copySc(): void {
  const u = scUrl(1);
  try {
    navigator.clipboard
      .writeText(u)
      .then(() => toast('コピーしました。Safariのアドレス欄に貼り付けて開いてください'))
      .catch(() => prompt('このURLをコピーしてください', u));
  } catch {
    prompt('このURLをコピーしてください', u);
  }
}
const pAct = (): number => {
  const p = S.pm;
  return p.act + (p.run ? (Date.now() - p.st) / 1000 : 0);
};
/** Record a focus session. Returns true when something was logged. */
let pomoRef: SessionResult | null = null;
function pRec(s: number): boolean {
  const p = S.pm;
  if ((p.ph === 'w' || p.mode === 'c') && s >= 10) {
    logSes(p.mode === 'c' ? 'custom' : 'pomo', pLen(), s, selLabel());
    pomoRef = endFocus(s); // [app]
    return true;
  }
  if (p.ph === 'w' || p.mode === 'c') dropFocus(); // [app] nothing recorded
  return false;
}
function pTog(): void {
  const p = S.pm,
    n = Date.now();
  if (p.run) {
    p.left = Math.max(1, Math.ceil((p.end - n) / 1000));
    p.act += (n - p.st) / 1000;
    p.run = false;
  } else {
    const work = p.ph === 'w' || p.mode === 'c';
    // [app] 10-second ritual before a new focus phase (not when resuming); it calls pTog() again
    if (work && !p.act && !S.fr) {
      if (!S.rtOff) return openRitual('pomo');
      S.fr = newRun(intentText(), n);
      useIntent();
      if (S.amb && isAmbientKind(S.amb)) startAmbient(S.amb);
    }
    p.end = n + p.left * 1000;
    p.st = n;
    p.run = true;
    const skip = takeSkipSc();
    if (work && S.sel.k === 's' && !skip) openSc(Math.ceil(p.left / 60));
  }
  pauseAmbient(!p.run); // [app]
  save();
  syncPomoTimer(); // [app] schedule on start, cancel on pause
  render();
}
function pNext(done: boolean): void {
  const p = S.pm;
  const logged = pRec(Math.round(done && p.run ? p.act + (p.end - p.st) / 1000 : pAct()));
  if (done) {
    alarm();
    toast(p.mode === 'c' ? '設定した時間になりました' : p.ph === 'w' ? '集中時間が終了しました。休憩してください' : '休憩時間が終了しました。次の集中に進みます');
  }
  if (p.mode === 'c') p.ph = 'w';
  else {
    if (done && p.ph === 'w') {
      p.cnt++;
      p.pd[day()] = (p.pd[day()] || 0) + 1;
    }
    p.ph = p.ph === 'w' ? (p.cnt % 4 === 0 && p.cnt > 0 && done ? 'l' : 'b') : 'w';
  }
  p.run = false;
  p.act = 0;
  p.left = pLen() * 60;
  save();
  void cancelTimer('pomo'); // [app]
  render();
  if (logged) showReflection(pomoRef, '', true); // [app] then the break (or home)
}
/** Something is being typed (a rebuild of the page would lose it). */
const isTyping = (): boolean => {
  const a = document.activeElement;
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT');
};
/**
 * [app] Timers keep going on any tab: the pomodoro moves on (and shows its record) and a dice time-up rings
 * even when their tab is not open, e.g. after a relaunch (the app always opens on home) or a break spent on home.
 * Waits while a pop is open so it never replaces unsaved input.
 */
export function dueCheck(now = Date.now()): void {
  if (document.getElementById('pop') || tab === 'quiz' || isTyping()) return; // never rebuild a question or a half-typed field
  if (S.pm.run && tab !== 'pomo' && now >= S.pm.end) return pNext(true);
  const s = S.sess;
  if (s && s.mode === 'time' && tab !== 'dice' && !s.al && now >= s.t + s.target * 60000) {
    s.al = 1;
    save();
    if (!isNative()) alarm(); // on iPhone the scheduled notification already rang
    toast('設定した時間になりました。サイコロのタブで「終わった」を押してください');
  }
}
function pRes(): void {
  const p = S.pm;
  const logged = pRec(Math.round(pAct()));
  p.run = false;
  p.act = 0;
  p.left = pLen() * 60;
  save();
  void cancelTimer('pomo'); // [app]
  render();
  if (logged) showReflection(pomoRef); // [app]
}
function pMode(m: 'p' | 'c'): void {
  const p = S.pm;
  if (p.run || p.act) return toast('タイマーをリセットしてから切り替えてください');
  p.mode = m;
  p.ph = 'w';
  p.left = pLen() * 60;
  save();
  render();
}
function pSet(k: 'c' | 'w' | 'b' | 'l', v: string): void {
  const p = S.pm;
  p[k] = Math.max(1, +v || 1);
  if (!p.run && !p.act) p.left = pLen() * 60;
  save();
  render();
}

/* ------------------------------------------- [app] native timer bridging */

/** Fire the in-page alarm from the web fallback timer unless the page already rang. */
function alarmOnce(msg: string): void {
  if (Date.now() - lastAlarm < 5000) return;
  alarm();
  toast(msg);
}
function pomoMessage(): string {
  const p = S.pm;
  return p.mode === 'c' ? '設定した時間になりました' : p.ph === 'w' ? '集中時間が終了しました。休憩してください' : '休憩時間が終了しました。次の集中に進みます';
}
/** Match the pending notification to the pomodoro state (scheduled while running). */
function syncPomoTimer(): void {
  const p = S.pm;
  if (p.run && p.end > Date.now()) {
    const body = pomoMessage();
    void scheduleTimer('pomo', { at: p.end, title: 'Study Dice Tree', body, onWebFire: () => alarmOnce(body) });
  } else void cancelTimer('pomo');
}
/** Match the pending notification to the dice session (time mode only). */
function syncDiceTimer(): void {
  const s = S.sess;
  if (s && s.mode === 'time' && !s.al) {
    const at = s.t + s.target * 60000,
      body = `設定した時間（${s.target}分）になりました`;
    void scheduleTimer('dice', {
      at,
      title: 'Study Dice Tree',
      body,
      onWebFire: () => {
        if (S.sess && !S.sess.al) {
          S.sess.al = 1;
          save();
        }
        alarmOnce('設定した時間になりました');
      },
    });
  } else void cancelTimer('dice');
}

/* ------------------------------------------------ [app] XP bar animation */

const lvText = (l: number): string => `Lv.${l + 1}　${nmL(l)}`;
const xpText = (x: number): string => {
  const l = lv(x),
    nx = l < MAXL ? thr(l + 1) : 0;
  return `経験値 ${Math.floor(x)}${nx ? '　次のレベルまで あと' + Math.ceil(nx - x) : '　最高レベル'}`;
};
const xpPct = (x: number): number => {
  const l = lv(x),
    nx = l < MAXL ? thr(l + 1) : 0;
  return nx ? Math.min(100, ((x - thr(l)) / (nx - thr(l))) * 100) : 100;
};
const nextFrame = (): Promise<number> =>
  new Promise((r) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(r) : setTimeout(() => r(performance.now()), 16)));
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
let xpAnimating = false;
/** Where the running animation is heading; raised if more XP arrives meanwhile. */
let xpTo = 0;
let xpFrom = 0;

/** Current bar tip (percent), for the particles to aim at. */
let xpTip = 0;
/** 「経験値 +N」 label of the running animation (re-applied if home re-renders). */
let xpGainText = '';
const showGain = (): void => {
  const g = document.getElementById('hxGain');
  if (g && xpGainText && g.textContent !== xpGainText) {
    g.textContent = xpGainText;
    g.classList.add('on');
  }
};
const motionOff = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Draw the home bar for XP `x`. The part gained in this segment (from `startPct`)
 * is drawn as a separate highlighted piece. `full` keeps it at 100% at a level boundary.
 * Returns false if home is gone.
 */
function paintXp(x: number, startPct: number, full = false): boolean {
  const bar = document.getElementById('hxBar'),
    hi = document.getElementById('hxHi'),
    sum = document.getElementById('hxSum');
  if (!bar || !hi || !sum) return false;
  const pct = full ? 100 : xpPct(x);
  bar.style.width = startPct + '%';
  hi.style.left = startPct + '%';
  hi.style.width = Math.max(0, pct - startPct) + '%';
  if (!hi.classList.contains('melt')) hi.classList.add('on');
  xpTip = pct;
  sum.textContent = xpText(x);
  showGain();
  return true;
}

/** Let the highlighted gain fade into the normal bar colour. */
async function meltXp(endPct: number): Promise<boolean> {
  const hi = document.getElementById('hxHi');
  if (!hi) return false;
  hi.classList.add('melt');
  await wait(motionOff() ? 0 : 800);
  const bar = document.getElementById('hxBar'),
    hi2 = document.getElementById('hxHi');
  if (!bar || !hi2) return false;
  bar.style.width = endPct + '%';
  hi2.className = '';
  hi2.style.width = '0';
  return true;
}

/** Bar tip in home-card coordinates. */
function xpTipPos(): { x: number; y: number } | null {
  const tr = document.getElementById('hxTrack'),
    card = tr?.parentElement;
  if (!tr || !card) return null;
  const a = tr.getBoundingClientRect(),
    b = card.getBoundingClientRect();
  return { x: a.left - b.left + (a.width * xpTip) / 100, y: a.top - b.top + a.height / 2 };
}

/** A small glow at the tip each time a particle is absorbed. */
function xpPulse(): void {
  const tr = document.getElementById('hxTrack');
  if (tr && typeof tr.animate === 'function')
    tr.animate([{ boxShadow: '0 0 12px 3px rgba(255,214,90,.85)' }, { boxShadow: '0 0 0 0 rgba(255,214,90,0)' }], { duration: 380, easing: 'ease-out' });
}

/**
 * Fill the home bar from `from` to `to`: light particles fly into the bar,
 * the gained part grows smoothly in yellow and then melts into the bar colour.
 * Every level crossed shows the level-up overlay.
 */
async function animateXp(from: number, to: number): Promise<void> {
  S.hx = to; // never replay the same gain, even if the user leaves the tab
  store();
  if (xpAnimating) {
    // Already filling (home was re-rendered or more XP arrived): aim further and keep the label.
    xpGainText = `経験値 +${Math.max(1, Math.round(to - xpFrom))}`;
    xpTo = Math.max(xpTo, to);
    showGain();
    return;
  }
  xpAnimating = true;
  xpTo = to;
  xpFrom = from;
  xpGainText = `経験値 +${Math.max(1, Math.round(to - from))}`;
  showGain();
  try {
    const still = motionOff();
    await wait(still ? 0 : 350);
    let x = from;
    while (x < xpTo) {
      const l = lv(x),
        nextT = l < MAXL ? thr(l + 1) : Infinity,
        segEnd = Math.min(xpTo, nextT),
        span = nextT === Infinity ? 1 : nextT - thr(l),
        ratio = Math.min(1, (segEnd - x) / span),
        dur = still ? 0 : 500 + 1100 * ratio,
        x0 = x,
        startPct = xpPct(x0),
        hi = document.getElementById('hxHi'),
        card = document.getElementById('hxTrack')?.parentElement;
      if (!hi || !card) return;
      hi.className = 'on';
      if (!paintXp(x0, startPct)) return;
      // Particles launch first; the bar starts growing as the first ones arrive.
      const flying = absorb({ host: card, target: xpTipPos, count: particleCount(ratio), spread: dur * 0.85, onHit: xpPulse });
      await wait(still ? 0 : 560);
      const t0 = performance.now();
      for (;;) {
        const now = dur ? await nextFrame() : t0 + 1;
        const p = dur ? Math.min(1, (now - t0) / dur) : 1,
          e = p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2; // smooth in and out
        x = x0 + (segEnd - x0) * e;
        if (!paintXp(x, startPct, p >= 1 && segEnd === nextT)) return;
        if (p >= 1) break;
      }
      x = segEnd;
      await flying;
      if (!(await meltXp(segEnd === nextT ? 100 : xpPct(x)))) return;
      if (segEnd === nextT) {
        await levelUp(l + 1);
        if (!paintXp(x, xpPct(x))) return;
      }
    }
    await wait(1200);
    document.getElementById('hxGain')?.classList.remove('on');
  } finally {
    xpAnimating = false;
    xpGainText = '';
  }
}

/** Grow the tree on the home card and show the React level-up overlay; resolves when it closes. */
function levelUp(l: number): Promise<void> {
  const t = document.getElementById('hxTree'),
    lvEl = document.getElementById('hxLv');
  if (t) {
    t.innerHTML = tree(l, false, true);
    t.classList.remove('grow');
    void t.offsetWidth; // restart the animation
    t.classList.add('grow');
  }
  if (lvEl) lvEl.textContent = lvText(l);
  beep(523, 0.14, 4, 0.12);
  vib([60, 60, 60, 60, 220]);
  return new Promise((resolve) => {
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      resolve();
    };
    const detail: LevelUpDetail = { level: l + 1, name: nmL(l), svg: tree(l), done: finish };
    window.dispatchEvent(new CustomEvent<LevelUpDetail>(LEVEL_UP_EVENT, { detail }));
    setTimeout(finish, 6000); // safety net if nothing shows the overlay
  });
}

/* ------------------------------------------------------- [app] review */

const rvIds = (): string[] => qPool().map((q) => q.id);
/** [app] Reviews to do today: due questions in the selected subjects, at most the daily cap. */
const rvDue = (): number => Math.min(dueCount(S.q, rvIds(), day()), rvLeft());
const vReview = (): string => {
  const n = rvDue(),
    raw = dueCount(S.q, rvIds(), day()),
    // the backlog is never shown as a wall: tomorrow is capped like today
    tomorrow = Math.min(dueCount(S.q, rvIds(), addDays(day(), 1)) - n, S.rvMax || RV_MAX_DEFAULT);
  return `<h2>今日の復習</h2>${
    n
      ? `<div class="row sp"><span class="big">${n}問</span><button class="squish" style="border-radius:12px" onclick="go('quiz')">復習する</button></div>`
      : raw || (S.rvd && S.rvd.d === day() && S.rvd.n > 0)
        ? `<p class="mut">今日の復習はおわりです。おつかれさまでした。${raw ? '残りは明日以降に出します。' : ''}</p>`
        : '<p class="mut">今日復習する問題はありません。</p>'
  }${tomorrow > 0 ? `<div class="mut">明日の復習 ${tomorrow}問</div>` : ''}<p class="mut">解いた問題はすべて、忘れかけたころに「問題」タブで優先して出題されます。正解するたびに 3日 → 7日 → 14日 → 30日 → 60日 → 120日 → 240日と間隔が広がり、間違えると翌日からやり直しです。</p>${
    isNative()
      ? `<label class="row mut"><input type="checkbox" ${S.rvOn ? 'checked' : ''} onchange="rvSet('on',this.checked)">復習がある日に通知する</label>${S.rvOn ? `<label class="mut">通知の時刻<input type="time" value="${esc(S.rvTm)}" onchange="rvSet('tm',this.value)"></label>` : ''}`
      : ''
  }`;
};
function rvSet(k: 'on' | 'tm', v: boolean | string): void {
  if (k === 'on') S.rvOn = !!v;
  else S.rvTm = String(v);
  save();
  syncReview();
  render();
}
/** The 「今日の復習」 notices to keep scheduled: the next review day, and one follow-up 3 days later. */
function reviewNext(now: Date = new Date()): ReviewNotice[] {
  const m = /^(\d{1,2}):(\d{2})$/.exec(S.rvTm || '');
  if (!S.rvOn || !m) return [];
  const at = (d: string): number => appDayTime(d, +m[1], +m[2]).getTime(),
    t = day(now);
  return reviewNoticePlan(S.q, rvIds(), t, { cap: S.rvMax || RV_MAX_DEFAULT, leftToday: rvLeft(), todayOpen: now.getTime() < at(t) }).map((p) => ({ at: at(p.day), count: p.count, nudge: p.nudge }));
}
function syncReview(): void {
  void syncReviewNotification(reviewNext());
}

/* ------------------------------------------ [app] today's material prompt */

/** 「今日の教材は決まっていますか？」 is answered in the 「次にやること」 card (once a day, S.tdq). */
function tdqYes(): void {
  S.tdq = day(); // [app] answered (now asked in the 「次にやること」 card)
  save();
  const el = document.getElementById('tdqSel') as HTMLSelectElement | null;
  if (el && el.value) {
    S.sel.m = +el.value;
    save();
    const m = S.mat.find((x) => x.id === S.sel.m);
    if (m) toast(`今日は「${mLabel(m)}」を勉強しましょう`);
  }
  closePop();
  render();
}
function tdqNo(): void {
  S.tdq = day();
  save();
  closePop();
  tab = 'mat';
  render();
  if (S.mat.length >= 2) setTimeout(spin, 500);
  else toast('教材・科目を2つ以上登録すると、ルーレットで決められます');
}

/* ------------------------------------------------------- [app] backup */

const vBackup = (): string =>
  `<div class="card"><h2>データのバックアップ</h2><p class="mut">勉強の記録はこの端末の中だけに保存されています。アプリを削除したり、入れ直しに失敗したりすると消えてしまうので、ときどきバックアップを保存してください。${
    isNative() ? '保存するときは、共有メニューの「"ファイル"に保存」を選びます（iCloud Drive がおすすめです）。' : ''
  }${isNative() ? '<br>このiPhoneの中にも毎日自動で保存しています（「ファイル」App → このiPhone内 → Study Dice Tree。7日分）。ただし、アプリを削除するとこれも消えるので、iCloud Drive への保存が安心です。' : ''}${S.bk ? `<br>最後にバックアップを保存した日：${dl(S.bk)}` : ''}</p><div class="row"><button class="squish" style="border-radius:12px" onclick="doExport()">バックアップを保存</button><button class="alt" onclick="$('#bkf').click()">バックアップから復元</button><input id="bkf" type="file" accept="application/json,.json" hidden onchange="doImport(this.files)"></div></div>`;
async function doExport(): Promise<void> {
  try {
    const r = await exportBackup(makeBackup(S, FIRED));
    if (r !== 'cancelled') {
      S.bk = day(); // [app] for the backup reminder
      save();
      render();
    }
    if (r === 'shared') toast('バックアップを保存しました');
    else if (r === 'downloaded') toast('バックアップをダウンロードしました');
  } catch {
    toast('バックアップを保存できませんでした');
  }
}
async function doImport(fl: FileList | null): Promise<void> {
  const f = fl && fl[0],
    inp = document.getElementById('bkf') as HTMLInputElement | null;
  if (!f) return;
  try {
    const b = parseBackup(await f.text()),
      w = new Date(b.at),
      when = isNaN(w.getTime()) ? '' : `${w.getMonth() + 1}/${w.getDate()} ${String(w.getHours()).padStart(2, '0')}:${String(w.getMinutes()).padStart(2, '0')} の`;
    if (confirm(`${when}バックアップで、今のデータを上書きしますか？\n今のデータは消えます。`)) {
      restoreState(b.sdt, b.sdf || {});
      toast('バックアップから復元しました');
    }
  } catch (e) {
    toast((e as Error)?.message || '復元できませんでした');
  }
  if (inp) inp.value = '';
}
/** Replace all data with a backup (exported for tests). */
export function restoreState(sdt: object, sdf: Record<string, number>): void {
  adopt(sdt); // throws (and keeps the current data) when the backup cannot be used
  S.hx = S.xp; // restored XP is not a new gain
  FIRED = { ...sdf };
  try {
    localStorage.setItem('sdf', JSON.stringify(FIRED));
  } catch {
    /* ignore */
  }
  D.n = Math.min(6, Math.max(1, S.dn || 1));
  D.vals = null;
  save();
  syncRem();
  syncReview();
  syncPomoTimer();
  syncDiceTimer();
  tab = 'home';
  render();
}

/* ------------------------------------------------- [app] focus sessions */
// Full-screen focus, the 10-second ritual, gentle leave detection, あとで箱,
// the 30-second reflection, 2分だけ / 1問だけ starts, ambient sound and the ghost.
// Pure logic lives in src/features/focus.ts.

/** A focus session is running (a dice session, or a focus phase of the timer). */
const focusing = (): boolean => !!S.sess || (S.pm.run && (S.pm.ph === 'w' || S.pm.mode === 'c'));
const fmtSec = (sec: number): string => (sec >= 60 ? `${Math.floor(sec / 60)}分${sec % 60 ? (sec % 60) + '秒' : ''}` : `${sec}秒`);
const fmtMin = (m: number): string => (m >= 60 ? `${Math.floor(m / 60)}時間${Math.round(m % 60)}分` : `${Math.round(m)}分`);
const inputVal = (id: string): string => (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null)?.value || '';
const checked = (id: string): boolean => !!(document.getElementById(id) as HTMLInputElement | null)?.checked;

/** Minutes left in the running session (null when open-ended). */
function minutesLeft(now = Date.now()): number | null {
  if (S.sess) return S.sess.mode === 'time' ? Math.max(0, Math.ceil((S.sess.t + S.sess.target * 60000 - now) / 60000)) : null;
  if (S.pm.run) return Math.max(0, Math.ceil((S.pm.end - now) / 60000));
  return null;
}

/* 10-second ritual */
let skipSc = false;
/** Skip the clock-timer shortcut once when the Focus-mode shortcut was just launched (one app switch only). */
const takeSkipSc = (): boolean => {
  const v = skipSc;
  skipSc = false;
  return v;
};
const RITUAL_CHECKS = ['スマホの通知を切った（集中モード・おやすみモード）', 'SNSのアプリを閉じた', '水と筆記用具を用意した'];
function openRitual(kind: 'pomo' | 'dice'): void {
  popBox(`<div class="mut">集中の準備（10秒）</div><div class="big" style="margin:6px 0">この時間で、何をやりますか？</div><input id="rtIn" maxlength="60" value="${esc(intentText())}" placeholder="例：仕訳を10問／教科書 p.30〜35">
${S.rtSeen ? '' : `<div class="mut" style="margin:12px 0 4px">できたらチェック（任意。この確認は初回だけです）</div>${RITUAL_CHECKS.map((t) => `<label class="row"><input type="checkbox">${t}</label>`).join('')}`}
${S.fsc ? `<label class="row" style="margin-top:6px"><input type="checkbox" id="rtFm" checked>iPhoneの集中モードもオンにする（ショートカット「${esc(S.fsc)}」）</label>` : ''}
<label class="row mut" style="margin-top:6px"><input type="checkbox" id="rtOff">次からこの準備を省略する</label>
<div class="row" style="margin-top:14px"><button class="squish" style="border-radius:12px" onclick="rtGo('${kind}')">始める</button><button class="alt" onclick="rtCancel()">やめる</button></div>`);
}
/** [app] closing the ritual: a todo picked on home must not become the intention of a later, unrelated session */
function rtCancel(): void {
  todoIntent = null;
  closePop();
}
/** [app] a todo chosen on home becomes the next focus's intention (S.nx is only what the user wrote as 「次はここから」) */
let todoIntent: { id: number; t: string } | null = null;
const intentText = (): string => (todoIntent ? todoIntent.t : S.nx || '');
/** 「次はここから」 taken by the running session: given back if the session is dropped without a record */
let nxUsed = '';
function useIntent(): void {
  if (todoIntent) {
    S.tdo = `${day()}|${todoIntent.id}`; // started today: the card moves on to the next todo
    todoIntent = null;
  } else if (S.nx) {
    nxUsed = S.nx;
    delete S.nx;
  }
}
function rtGo(kind: string): void {
  const now = Date.now();
  if (checked('rtOff')) S.rtOff = true;
  S.rtSeen = true;
  S.fr = newRun(inputVal('rtIn'), now);
  useIntent(); // [app] used as this session's intention
  if (checked('rtFm') && S.fsc) {
    S.fr.ig = now + SHORTCUT_GRACE_MS; // the shortcut switches apps: not a leave
    skipSc = true;
    const mins = kind === 'pomo' ? Math.ceil(S.pm.left / 60) : D.mode === 'time' ? dTot() : 30;
    void openExternalUrl('shortcuts://run-shortcut?name=' + encodeURIComponent(S.fsc) + '&input=text&text=' + mins);
  }
  if (S.amb && isAmbientKind(S.amb)) startAmbient(S.amb);
  closePop();
  if (kind === 'pomo') pTog();
  else start();
}

/* leave detection (never punished) */
function focusHidden(): void {
  pauseAmbient(true);
  if (!S.fr || !focusing()) return;
  const now = Date.now();
  markHidden(S.fr, now);
  store();
  if (!S.awOn || (S.fr.ig && now < S.fr.ig)) return; // the notice is opt-in
  const left = minutesLeft(now);
  void scheduleAwayNotice(now + AWAY_NOTICE_DELAY_SEC * 1000, left ? `集中タイムの残りは${left}分です。戻るときはタップしてください。` : '集中タイム中です。戻るときはタップしてください。');
}
function focusVisible(): void {
  void cancelAwayNotice();
  if (S.fr && focusing()) pauseAmbient(false);
  if (!S.fr || S.fr.la === undefined) return;
  // Locked the phone and studied on paper until the timer ended: that is not leaving.
  if (minutesLeft() === 0) S.fr.ig = Math.max(S.fr.ig || 0, Date.now());
  const sec = markVisible(S.fr, Date.now());
  save();
  if (sec && (tab === 'pomo' || tab === 'dice')) render();
}
function lvUndo(): void {
  if (!S.fr) return;
  undoLeave(S.fr);
  save();
  render();
}

/* あとで箱 */
function boxAdd(): void {
  const el = document.getElementById('bx') as HTMLInputElement | null,
    t = (el?.value || '').trim().slice(0, 80);
  if (!t) return toast('メモを入力してください');
  S.box = [...(S.box || []), t].slice(-30);
  save();
  if (el) el.value = '';
  const n = document.getElementById('bxN');
  if (n) n.textContent = `${S.box.length}件`;
  toast('あとで箱に入れました。終わったら見ましょう');
}
const boxList = (): string =>
  (S.box || []).map((b, i) => `<div class="row sp" style="padding:4px 0"><span>${esc(b)}</span><button class="x" onclick="boxDel(${i})">消す</button></div>`).join('');
function boxDel(i: number): void {
  S.box = (S.box || []).filter((_, k) => k !== i);
  save();
  const el = document.getElementById('rfBox');
  if (el) el.innerHTML = boxList() || '<span class="mut">空になりました</span>';
  else render();
}

/* the focus view */
function ghostHtml(): string {
  const lw = appNow();
  lw.setDate(lw.getDate() - 7);
  const past = Math.round(S.dm[ymd(lw)] || 0),
    el = S.sess ? (Date.now() - S.sess.t) / 60000 : pAct() / 60,
    nowM = Math.round((S.dm[day()] || 0) + el),
    mx = Math.max(past, nowM, 1),
    bar = (m: number, c: string): string => `<div class="bar" style="height:8px;margin:2px 0 6px"><i style="width:${(m / mx) * 100}%;background:${c}"></i></div>`;
  return `<div class="mut" style="margin-top:10px">今日のあなた ${nowM}分</div>${bar(nowM, 'var(--ac)')}<div class="mut">先週の同じ曜日のあなた ${past}分</div>${bar(past, 'var(--mut)')}`;
}
function vFocusBox(): string {
  const fr = S.fr,
    amb = S.amb || '';
  return `<div class="card">${fr && fr.in ? `<div class="mut">今やること</div><div style="font-weight:700;font-size:18px">${esc(fr.in)}</div>` : ''}${
    fr && fr.lv
      ? `<div class="row sp mut" style="margin-top:8px"><span>アプリを離れた回数 ${fr.lv}回${fr.last ? `（直近 ${fmtSec(fr.last)}）` : ''}</span>${fr.last ? '<button class="x" onclick="lvUndo()">直近のは調べ物だった</button>' : ''}</div>`
      : ''
  }${ghostHtml()}
<div class="mut" style="margin-top:10px">気になったことは「あとで箱」へ（<span id="bxN">${(S.box || []).length}件</span>）</div><div class="row"><input id="bx" maxlength="80" placeholder="例：インスタ見たい／あの件を調べる" style="flex:1"><button class="alt" onclick="boxAdd()">入れる</button></div>
<div class="mut" style="margin-top:10px">環境音（アプリを開いている間だけ）</div><div class="seg">${[['', 'なし'], ...Object.entries(AMBIENT_LABEL)].map(([k, l]) => `<button class="${amb === k ? 'on' : ''}" onclick="ambSet('${k}')">${l}</button>`).join('')}</div>
<p class="mut">画面は消えないようにしています。アプリを離れても10秒以内なら数えません（画面ロックも「離れた」に数えます）。</p></div>`;
}
function ambSet(k: string): void {
  S.amb = isAmbientKind(k) ? k : '';
  save();
  if (S.amb && isAmbientKind(S.amb)) startAmbient(S.amb);
  else stopAmbient();
  render();
}
const vFocusSettings = (): string =>
  `<details class="card"><summary><b>集中のサポート（SNSから戻す設定など）</b></summary>
<label class="row" style="margin-top:8px"><input type="checkbox" ${S.rtOff ? '' : 'checked'} onchange="S.rtOff=!this.checked;save()">開始前に10秒の準備（やることを一言）</label>
<label class="row"><input type="checkbox" ${S.rfOff ? '' : 'checked'} onchange="S.rfOff=!this.checked;save()">終わったら30秒ふり返る</label>
<label class="row"><input type="checkbox" ${S.pmHome ? 'checked' : ''} onchange="S.pmHome=this.checked;save()">ポモドーロの記録を閉じたら、ホームで経験値を見る（休憩は自動で始まります）</label>
<label class="row"><input type="checkbox" ${S.awOn ? 'checked' : ''} onchange="S.awOn=this.checked;save()">集中中にアプリを離れたら、1回だけ通知する</label>
<label class="mut">集中モードをオンにするショートカット名（任意）<input value="${esc(S.fsc || '')}" placeholder="例：勉強集中モード" onchange="S.fsc=this.value.trim();save()"></label>
<p class="mut">名前を入れると、開始前の準備で iPhone の集中モードもオンにできます。作り方は下のガイドにあります。</p>
<button class="alt" onclick="pbGuide()">SNSを開いたら、このアプリに戻す設定</button></details>`;
function pbGuide(): void {
  window.dispatchEvent(new CustomEvent(PULLBACK_GUIDE_EVENT));
}

/* end of a session: reflection */
interface SessionResult {
  sec: number;
  lv: number;
  bonus: number;
  quick: boolean;
}
/** Attach the focus run to the log entry just written and award the unharmed bonus. */
function endFocus(sec: number): SessionResult {
  const fr = S.fr,
    L = S.logs[0];
  nxUsed = ''; // recorded: the note was used
  S.fr = null;
  stopAmbient();
  void cancelAwayNotice();
  if (L) {
    L.h = new Date().getHours();
    if (fr && fr.in) L.in = fr.in;
    if (fr) L.lv = fr.lv;
  }
  const bonus = fr ? unharmedBonus(sec, fr.lv) : 0;
  if (bonus) {
    S.lf = (S.lf || 0) + 1;
    addXp(0, bonus);
  }
  save();
  return { sec, lv: fr ? fr.lv : 0, bonus, quick: !!(fr && fr.q) };
}
function dropFocus(): void {
  if (nxUsed && !S.nx) S.nx = nxUsed; // [app] not recorded: the note stays for next time
  nxUsed = '';
  S.fr = null;
  stopAmbient();
  void cancelAwayNotice();
}
let refFc = 0;
/** [app] The session record (reflection) is open: the XP gain waits until it is closed, then plays on home. */
let xpHold = false;
/** Where to go after the reflection: the timer when a pomodoro break is next, else home. */
let refPomo = false;
const breakNext = (): boolean => refPomo && S.pm.mode === 'p' && S.pm.ph !== 'w' && !S.pm.run && !S.sess;
function afterReflection(): void {
  const brk = breakNext();
  refPomo = false;
  if (brk) {
    const rest = S.pm.ph === 'l' ? '長い休憩です。目を閉じたり、少し歩いたりしましょう' : '休憩です。スマホから目を離して、目を休めましょう';
    if (S.pmHome) {
      // setting: show the XP on home; the break still starts (its timer is on the 集中 tab)
      tab = 'home';
      xpHold = true; // pTog renders once; the gain plays on the render below only
      pTog();
      xpHold = false;
      render();
      toast(rest + '（残り時間は「集中」タブ）');
      return;
    }
    tab = 'pomo';
    render();
    pTog(); // the break starts by itself; the next focus phase still starts with the user's tap
    toast(rest);
    return;
  }
  tab = 'home';
  render();
}
function showReflection(r: SessionResult | null, note = '', fromPomo = false): void {
  refPomo = fromPomo;
  refFc = 0; // [app] a rating from an earlier reflection must not leak into this log
  xpHold = !!r && ((r.quick && r.sec < 300) || !S.rfOff); // a record pop will open
  tab = breakNext() ? 'pomo' : 'home'; // the session view (and body.focusing) must not stay behind the reflection
  render();
  if (r && r.quick && r.sec < 300) {
    // [app] a 2-minute start gets a light 「続ける？」 instead of the 30-second reflection
    return popBox(
      `<div class="mut">おつかれさまでした</div><div class="big" style="margin:4px 0">${fmtSec(r.sec)} できました</div><p class="mut">始められたことが一番大事です。ここで終わっても大丈夫です。</p>${nxField()}<div class="row" style="margin-top:12px;gap:8px"><button style="flex:1" onclick="refSave(10)">もう少し続ける（10分）</button><button style="flex:1" onclick="refSave(0)">ここでおわる</button></div>`,
      true,
    );
  }
  if (!r || S.rfOff) {
    if (breakNext()) afterReflection();
    else refPomo = false;
    if (r && r.bonus) toast(`アプリを離れずに集中できました。葉が1枚増えました（経験値+${r.bonus}）`);
    else if (note) toast(note);
    return;
  }
  refFc = 0;
  popBox(`<div class="mut">おつかれさまでした</div><div class="big" style="margin:4px 0">${fmtSec(r.sec)} 集中しました</div>
<div class="mut">${r.lv ? `アプリを離れた回数：${r.lv}回` : 'アプリを離れずに集中できました'}${r.bonus ? `<br><b style="color:var(--ac)">葉が1枚増えました（経験値+${r.bonus}）</b>` : ''}</div>
<div style="margin-top:12px"><b>30秒ふり返り</b><span class="mut">（教材を見ずに）</span></div><textarea id="rfRc" rows="3" maxlength="300" placeholder="今覚えたことを、思い出して1〜3つ書く"></textarea>
${nxField()}
<details style="margin-top:8px"><summary class="mut">もっと書く（任意：集中できた度合い）</summary><div class="num" style="margin-top:8px">${[1, 2, 3, 4, 5].map((k) => `<button id="fc${k}" onclick="fcSet(${k})">${k}</button>`).join('')}</div></details>
${(S.box || []).length ? `<div style="margin-top:10px"><b>あとで箱</b><div id="rfBox">${boxList()}</div></div>` : ''}
<div class="row" style="margin-top:14px"><button class="squish" style="border-radius:12px" onclick="refSave(0)">記録する</button>${r.quick ? '<button class="alt" onclick="refSave(10)">もう少し続ける（10分）</button>' : ''}<button class="alt" onclick="refSkip()">スキップ</button></div>`, true);
}
/** [app] 「次はここから」: always shown after a session (the reflection and 「続ける？」), so the next start has a first step. */
function nxField(): string {
  return `<div class="mut" style="margin-top:10px">次はここから（次に始めるときの最初の一手・任意）</div><input id="rfNx" maxlength="60" value="${esc(S.nx || '')}" placeholder="例：p.36の例題3から／仕訳の問題の続き">`;
}
function fcSet(k: number): void {
  refFc = k;
  for (let i = 1; i <= 5; i++) document.getElementById('fc' + i)?.classList.toggle('on', i === k);
}
function refSave(more: number): void {
  const L = S.logs[0],
    rc = inputVal('rfRc').trim().slice(0, 300);
  if (L) {
    if (rc) L.rc = rc;
    if (refFc) L.fc = refFc;
  }
  if (document.getElementById('rfNx')) {
    const nx = inputVal('rfNx').trim().slice(0, 60);
    if (nx) S.nx = nx;
    else delete S.nx;
  }
  save();
  closePop();
  xpHold = false;
  if (more) return startQuick(more);
  afterReflection();
}
function refSkip(): void {
  closePop();
  xpHold = false;
  afterReflection();
}

/* 2分だけ / 1問だけ */
function startQuick(min: number): void {
  if (focusing() || S.pm.act) {
    tab = S.sess ? 'dice' : 'pomo';
    render();
    return;
  }
  const now = Date.now();
  S.fr = newRun(`${min}分だけ`, now, true);
  S.sess = { mode: 'time', target: min, t: now, n: 1, lab: selLabel(), q: 1 };
  if (S.amb && isAmbientKind(S.amb)) startAmbient(S.amb);
  save();
  syncDiceTimer();
  tab = 'dice';
  render();
}
function qk2(): void {
  closePop();
  startQuick(2);
}
function qk1(): void {
  closePop();
  Z.one = true;
  Z.cur = null;
  tab = 'quiz';
  render();
}
function oneStop(): void {
  Z.one = false;
  toast('1問できました。その一歩がえらいです');
  go('home');
}
function quickPop(): void {
  popBox(
    `<div class="mut">勉強の時間です</div><div class="big" style="margin:6px 0">まずは小さく始めましょう</div><p class="mut">2分だけ、または1問だけでOKです。</p><div class="row"><button class="squish" style="border-radius:12px" onclick="qk2()">2分だけやる</button><button class="alt" onclick="qk1()">1問だけ解く</button></div><div style="margin-top:10px"><button class="x" onclick="closePop()">あとで</button></div>`,
  );
}

/* confidence before answering */
const CF: [Confidence, string][] = [
  ['sure', '確実'],
  ['maybe', 'たぶん'],
  ['guess', '勘'],
];
const cfHtml = (): string =>
  `<div class="row mut" style="gap:6px;margin:4px 0 8px;flex-wrap:wrap"><span>自信：</span>${CF.map(([k, l]) => `<button class="tg" id="cf-${k}" onclick="cfSet('${k}')">${l}</button>`).join('')}<span style="font-size:12px">（任意。答える前に選ぶと、復習の間隔を調整します）</span></div>`;
function cfSet(k: string): void {
  if (Z.done) return;
  const c = CF.find((x) => x[0] === k);
  Z.cf = c && Z.cf !== c[0] ? c[0] : undefined;
  CF.forEach(([x]) => document.getElementById('cf-' + x)?.classList.toggle('on', Z.cf === x));
}

/* implementation intentions for reminders */
const TRIG = ['電車に乗ったら', '家に帰ったら', '夕ごはんのあと', 'お風呂から出たら', '寝る前に', '昼休みに', '授業が終わったら'];
/** [app] the usual time of each trigger, the first-run setup's suggested notification time */
const TRIG_TIME = ['08:00', '18:00', '20:00', '21:30', '22:30', '12:15', '16:30'];
const ACT = ['問題を1問だけ解く', '復習を5分だけやる', '教材を2分だけ開く', '仕訳を5問解く', '単語を10個見る', 'ノートを1ページ見直す'];
function remTpl(i: number): void {
  if (!S.rem[i]) return;
  const sel = (id: string, xs: string[]): string => `<select id="${id}">${xs.map((x) => `<option>${x}</option>`).join('')}</select>`;
  popBox(
    `<div class="mut">「${esc(S.rem[i].l)}」の通知</div><div class="big" style="margin:6px 0">いつ・何をやるかを決める</div><p class="mut">「〇〇したら、△△する」と決めておくと、行動に移しやすくなります。通知をタップすると「2分だけ」で始められます。</p><div class="mut">いつ</div>${sel('rtW', TRIG)}<div class="mut" style="margin-top:8px">何を</div>${sel('rtA', ACT)}<div class="row" style="margin-top:14px"><button onclick="remTplSet(${i})">この内容にする</button><button class="alt" onclick="closePop()">やめる</button></div>`,
  );
}
function remTplSet(i: number): void {
  const w = inputVal('rtW'),
    a = inputVal('rtA');
  if (!S.rem[i] || !w || !a) return closePop();
  S.rem[i].m = `${w}、${a}。`;
  save();
  syncRem();
  closePop();
  render();
}

/* weekly goal (days) */
function wdSet(v: string): void {
  S.wd = Math.min(7, Math.max(1, Math.round(+v) || 5));
  save();
  render();
}

/* weekly summary (story) */
let wrapTries = 0;
/** Show last week's summary once per week. True when it was shown (or will be shortly). */
function wrapCheck(): boolean {
  const cur = wkKey();
  if (S.wk === cur) return false;
  if (focusing() || document.getElementById('pop')) {
    if (wrapTries++ < 5) setTimeout(wrapCheck, 4000);
    return true;
  }
  S.wk = cur;
  save();
  const w = weekSummary(S.agg, S.logs, addDays(cur, -7));
  if (!(w.total > 0 || w.prev > 0)) return false;
  showWrap(w);
  return true;
}
/**
 * [app] At most one pop each time the app is opened, in this order:
 * first-run setup → last week's summary → today's material. The rest waits for the next open.
 * (A reminder that is due right now is shown first by chkRem and takes the slot.)
 */
function launchPop(): void {
  // [app] the last day the app was opened (for 「おかえりなさい」) moves on only when the pops can run,
  // so a reminder or a resumed focus on the first launch after a break does not hide the welcome back
  if (focusing() || document.getElementById('pop')) return;
  const prevOpen = S.lo;
  if (S.lo !== day()) {
    S.lo = day();
    store();
  }
  if (!S.ob) return openOnboard();
  if (backCheck(prevOpen)) return;
  if (yearCheck()) return;
  if (examCheck()) return;
  if (wrapCheck()) return;
  // [app] once, for people who knew the old tab bar (only when no pop covers the toast)
  if (!S.nv && !document.getElementById('pop')) {
    S.nv = 1;
    store();
    toast('サイコロは「集中」、教材は「目標」の中に移りました');
  }
  // today's material is asked inside the 「次にやること」 card (no extra pop)
}
function wrapShow(): void {
  showWrap(weekSummary(S.agg, S.logs, addDays(wkKey(), -7)));
}
function showWrap(w: WeekSummary): void {
  const diff = Math.round(w.total - w.prev),
    slides: StorySlide[] = [
      { kicker: `${dl(w.start)} からの1週間`, big: fmtMin(w.total), sub: w.prev ? `その前の週より ${diff >= 0 ? '+' : '−'}${fmtMin(Math.abs(diff))}` : 'あなたの1週間をふり返ります' },
      { kicker: '勉強した日', big: `${w.days}日`, sub: w.best ? `いちばん勉強したのは ${dl(w.best.d)}（${fmtMin(w.best.min)}）` : '今週は2分だけから始めましょう' },
      { kicker: 'よく勉強した科目', big: w.top[0] ? w.top[0][0] : '―', sub: w.top.map(([k, m]) => `${k}　${fmtMin(m)}`).join('\n') || '記録がありません' },
      { kicker: 'アプリを離れずにやりきった回数', big: `${w.unharmed}回`, sub: `勉強の記録 ${w.sessions}回${w.focusAvg !== null ? `\n集中できた度合いの平均 ${w.focusAvg} / 5` : ''}` },
      { kicker: '今週のあなたは', big: w.type.name, sub: `${w.type.text}\n月曜日は、新しいスタートの日です。` },
    ];
  const detail: StoryDetail = { slides, onShare: () => void cardMake('week', w) };
  window.dispatchEvent(new CustomEvent<StoryDetail>(STORY_EVENT, { detail }));
}

/* record card */
let cardSt: CardStyle = 'white';
function cdSt(k: string): void {
  if (isCardStyle(k)) cardSt = k;
  render();
}
const vCard = (): string =>
  `<div class="card"><h2>勉強記録カード</h2><p class="mut">今日の記録を、縦長の画像（インスタのストーリーなど向け）にします。共有するかどうかは、あなたが選べます。</p><div class="seg">${Object.entries(CARD_STYLES).map(([k, l]) => `<button class="${cardSt === k ? 'on' : ''}" onclick="cdSt('${k}')">${l}</button>`).join('')}</div><label class="row mut" style="margin:8px 0"><input type="checkbox" id="cdHide">勉強時間をのせない</label><div class="row"><button class="squish" style="border-radius:12px" onclick="cardMake('day')">カードを作る</button><button class="alt" onclick="wrapShow()">先週のまとめを見る</button></div></div>`;
async function cardMake(kind: string, w?: WeekSummary): Promise<void> {
  const hide = checked('cdHide'),
    l = lv(S.xp),
    t = day(),
    topOf = (o?: Record<string, number>): string => Object.entries(o || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  const ws = kind === 'week' ? w || weekSummary(S.agg, S.logs, addDays(wkKey(), -7)) : null;
  const d: CardData = ws
    ? { title: '先週のまとめ', big: hide ? '' : fmtMin(ws.total), lines: [`${ws.days}日 勉強しました`, ws.type.name, ws.top[0] ? ws.top[0][0] : ''].filter(Boolean), treeSvg: cardTree(l), date: `${dl(ws.start)}〜` }
    : { title: '今日の勉強', big: hide ? '' : fmtMin(S.dm[t] || 0), lines: [`連続 ${S.streak}日`, lvText(l), topOf(S.agg[t])].filter(Boolean), treeSvg: cardTree(l), date: t.replace(/-/g, '/') };
  try {
    const r = await sharePng(await renderCard(d, cardSt), `StudyDiceTree-${t}.png`);
    if (r === 'downloaded') toast('画像を保存しました');
  } catch (e) {
    toast((e as Error)?.message || '画像を作れませんでした');
  }
}

/* focus history in the log tab */
const vFocusLog = (): string => {
  const xs = S.logs.filter((x) => x.in || x.fc || x.rc || typeof x.lv === 'number').slice(0, 5);
  if (!xs.length) return '';
  return `<div class="card"><h2>集中のふり返り</h2>${xs
    .map(
      (x) =>
        `<div style="border-top:1px solid var(--bd);padding:8px 0"><div class="row sp"><b>${esc(x.in || x.lab || '勉強')}</b><span class="mut">${x.d.slice(5).replace('-', '/')}　${Math.round(x.sec / 60)}分</span></div><div class="mut">${x.fc ? `集中度 ${x.fc}/5　` : ''}${typeof x.lv === 'number' ? (x.lv ? `離れた回数 ${x.lv}回` : '離れずに集中') : ''}</div>${x.rc ? `<div style="white-space:pre-wrap;font-size:14px">${esc(x.rc)}</div>` : ''}</div>`,
    )
    .join('')}</div>`;
};

/* links (studydicetree://…) and notification taps */
function backToFocus(): void {
  tab = S.sess ? 'dice' : 'pomo';
  render();
  const m = minutesLeft();
  toast(m ? `おかえりなさい。あと${m}分です` : 'おかえりなさい。続けましょう');
}
const writingReflection = (): boolean => !!document.getElementById('rfRc');
function onAppLink(l: AppLink): void {
  if (writingReflection()) return;
  if (focusing()) return backToFocus();
  if (l === 'quiz') return qk1();
  quickPop();
}
export function onNotificationTap(t: NotificationTap): void {
  if (writingReflection()) return;
  if (t === 'away') {
    if (focusing()) backToFocus();
    return;
  }
  if (focusing()) return;
  if (t === 'review') go('quiz'); // [app] 「復習 n問」: the question tab serves today's reviews first
  else if (t === 'reminder') quickPop();
}

/* --------------------------------------- [app] home: next step and sections */

/** Which collapsible home sections are open (kept while the app runs). */
const HO: Record<string, boolean> = {};
const hSec = (k: string, title: string, body: string): string =>
  `<details ${HO[k] ? 'open' : ''} ontoggle="hOpen('${k}',this.open)"><summary><b>${title}</b></summary>${body.replace(/^<h2>[^<]*<\/h2>/, '')}</details>`;
function hOpen(k: string, open: boolean): void {
  HO[k] = open;
}

/** How strongly the card suggests more after studying (it never pushes before 「今日はここまで」). */
type Strength = 'main' | 'soft' | 'done';
interface NextStep {
  kicker: string;
  title: string;
  sub: string;
  btn: string;
  act: 'focus' | 'review' | 'pomo' | 'quick' | 'one' | 'mat' | 'todo';
  /** main = the one primary action; soft = studied today; done = enough for today */
  lv: Strength;
}
/** Minutes after which the day counts as 「十分」 even without other goals. */
const ENOUGH_MIN = 30;
const missionsDone = (): boolean => {
  const ms = msList();
  return S.ms.d === day() && ms.length > 0 && ms.every((m) => S.ms.c.includes(m.id)); // ms.c is from today only
};
/** Studied enough today: 30 min, every daily mission, or today's study is the day that reached the weekly goal. */
const enoughToday = (min: number): boolean =>
  min >= ENOUGH_MIN || (min > 0 && (missionsDone() || studyDaysInWeek(S.dm, wkKey()) === (S.wd || 5)));
/** Today's first open todo that has not been started from the card yet. */
const todayTodo = (): TodoItem | undefined => S.todo.find((y) => !y.done && y.d === day() && S.tdo !== `${day()}|${y.id}`);
/** The one thing to do now (review first: forgetting does not wait). */
function nextStep(): NextStep {
  if (focusing()) return { kicker: '集中タイム中', title: S.fr && S.fr.in ? S.fr.in : '集中を続けましょう', sub: '', btn: '集中に戻る', act: 'focus', lv: 'main' };
  const n = rvDue(),
    min = Math.round(S.dm[day()] || 0),
    m = S.mat.find((x) => x.id === S.sel.m);
  if (n) return { kicker: '次にやること', title: `復習 ${n}問`, sub: `忘れかけた今が、思い出しどきです。${S.nx ? `<br>そのあと：${esc(S.nx)}` : ''}`, btn: '復習を始める', act: 'review', lv: 'main' };
  if (S.nx) return { kicker: '次はここから（前回の自分が決めたこと）', title: S.nx, sub: '始めると、これが今回の「やること」になります。', btn: '集中タイムで始める', act: 'pomo', lv: 'main' };
  const td = todayTodo();
  if (td && !enoughToday(min)) return { kicker: '今日やること（目標タブ）', title: td.t, sub: '集中タイムで始めると、これが今回の「やること」になります。', btn: '集中タイムで始める', act: 'todo', lv: 'main' };
  if (!min && S.mat.length && S.tdq !== day()) return { kicker: '次にやること', title: '今日の教材は決まっていますか？', sub: '', btn: '', act: 'mat', lv: 'main' };
  if (!min && m) return { kicker: '次にやること', title: `${mLabel(m)}を${S.pm.w}分`, sub: '今日の教材です。集中タイムで始めましょう。', btn: '集中タイムを始める', act: 'pomo', lv: 'main' };
  if (!min) return { kicker: '次にやること', title: 'まずは2分だけ', sub: '始めてしまえば、続けやすくなります。', btn: '2分だけやる', act: 'quick', lv: 'main' };
  // after studying: facts first, more is only an option
  if (enoughToday(min))
    return { kicker: '', title: '今日はここまでで十分です', sub: `${min}分、よくがんばりました。休むのも勉強のうちです。`, btn: '1問だけ解く', act: 'one', lv: 'done' };
  if (S.nudge === 'soft') return { kicker: '', title: `今日は${min}分。ここで終えても大丈夫です`, sub: '', btn: '1問だけ解く', act: 'one', lv: 'done' };
  return { kicker: '', title: `今日は${min}分。おつかれさまでした`, sub: '余力があれば、1問だけ解けます。', btn: '1問だけ解く', act: 'one', lv: 'soft' };
}
const bkDue = (): boolean => S.logs.length > 0 && (!S.bk || gap(day(), S.bk) >= BACKUP_REMIND_DAYS);
/** The card is folded to one line: 「今日はここまで」 was tapped, or the user turned suggestions off after studying. */
const nextFolded = (x: NextStep): boolean => x.act !== 'focus' && (S.hd === day() || (S.nudge === 'off' && x.lv !== 'main'));
function vNext(): string {
  const x = nextStep(),
    min = Math.round(S.dm[day()] || 0),
    bk = bkDue()
      ? `<div class="mut nxt-bk">${S.bk ? `最後のバックアップから${gap(day(), S.bk)}日たちました。` : 'まだバックアップを保存していません。'}<button class="x" onclick="doExport()">バックアップを保存</button></div>`
      : '';
  if (nextFolded(x)) {
    const chose = S.hd === day(); // the user tapped it (「勧めない」 folds without asking, so nothing to undo)
    const line = x.act === 'review' ? `今日はお休み（復習は明日に回ります）${min ? `・今日 ${min}分` : ''}` : !min ? '今日はお休み' : chose ? `今日 ${min}分 ✓　今日はここまで` : `今日 ${min}分 ✓`;
    return `<div class="card nxt nxt-line"><div class="row sp"><span>${line}</span>${chose ? '<button class="x" onclick="hdSet(false)">元に戻す</button>' : ''}</div></div>${bk}`;
  }
  const head = `${x.kicker ? `<div class="mut">${esc(x.kicker)}</div>` : ''}<div class="${x.lv === 'main' ? 'big' : 'nxt-t'}">${esc(x.title)}</div>${x.sub ? `<div class="mut">${x.sub}</div>` : ''}`;
  if (x.lv !== 'main')
    return `<div class="card nxt nxt-${x.lv}">${head}<div class="row nxt-alt">${
      x.lv === 'soft' ? `<button class="alt" onclick="nextGo('one')">1問だけ解く</button>` : `<span class="mut">もう少しやりたいときは</span><button class="x" onclick="nextGo('one')">1問だけ</button>`
    }<button class="alt" onclick="hdSet(true)">${x.lv === 'done' ? '閉じる' : '今日はここまで'}</button></div></div>${bk}`;
  // main: one primary action; the alternatives never repeat it
  const alts: [string, string][] = [
    ['quick', '<button class="x" onclick="qk2()">2分だけ</button>'],
    ['one', '<button class="x" onclick="qk1()">1問だけ</button>'],
    ['dice', `<button class="x" onclick="go('dice')">サイコロ</button>`],
  ];
  return `<div class="card nxt">${head}${
    x.act === 'mat'
      ? `<select id="tdqSel" aria-label="今日の教材" style="margin-top:8px"><option value="">（教材を選ぶ）</option>${S.mat.map((mm) => `<option value="${esc(mm.id)}" ${S.sel.m === mm.id ? 'selected' : ''}>${esc(mLabel(mm))}</option>`).join('')}</select><div class="row" style="margin-top:10px"><button style="flex:1" onclick="tdqYes()">決まっている</button><button class="alt" onclick="tdqNo()">決まっていない（ルーレット）</button></div>`
      : `<button class="squish nxt-go" onclick="nextGo('${x.act}')">${x.btn}</button>`
  }${
    x.act === 'focus'
      ? ''
      : `<div class="row nxt-alt"><span class="mut">ほかには</span>${alts
          .filter(([k]) => k !== x.act)
          .slice(0, (x.act === 'pomo' && S.nx) || x.act === 'todo' ? 1 : 2)
          .map(([, b]) => b)
          .join('')}${x.act === 'pomo' && S.nx ? '<button class="x" onclick="nxDone()">これは済んだ</button>' : ''}${x.act === 'todo' ? `<button class="x" onclick="tg('t',${todayTodo()?.id ?? 0})">これは済んだ</button>` : ''}<button class="x" onclick="hdSet(true)">今日は休む</button></div>`
  }</div>${bk}`;
}
/** 「今日はここまで」: fold the card for the rest of the app day (back at 4:00). */
function hdSet(on: boolean): void {
  if (on) S.hd = day();
  else delete S.hd;
  save();
  render();
}
/** [app] 「集中タイムで始める」: open the timer and go straight to the 10-second ritual (no second 開始 tap).
    A running or paused session, or a pending break, is only shown, never restarted. */
function goStartPomo(): void {
  if (S.sess) return go('dice');
  go('pomo');
  const p = S.pm;
  if (!p.run && !p.act && !S.fr && (p.ph === 'w' || p.mode === 'c')) pTog();
}
function nextGo(a: string): void {
  if (a === 'focus') return go(S.sess ? 'dice' : 'pomo');
  if (a === 'review') return go('quiz');
  if (a === 'pomo') return goStartPomo();
  if (a === 'todo') {
    // the todo becomes the intent of the next focus (filled into the 10-second ritual)
    const td = todayTodo();
    todoIntent = td ? { id: td.id, t: td.t.slice(0, 60) } : null;
    return goStartPomo();
  }
  if (a === 'one') return qk1();
  qk2();
}

function nxDone(): void {
  delete S.nx;
  save();
  render();
}

/* ------------------------------------------ [app] coming back after a break */

/** Days since the last study day (0 when studied today or never). */
/** Days since the app was last opened (or, for older data, since the last study day). */
const awayDays = (prevOpen?: string): number => {
  const ref = prevOpen || S.last;
  return ref ? gap(day(), ref) : 0;
};
const BACK_AFTER_DAYS = 3;
const BACK_REVIEWS = 5;
/** 「おかえりなさい」 once on the first open after 3+ days: no debt shown, reviews capped at 5 today. */
function backCheck(prevOpen?: string): boolean {
  const t = day(),
    away = awayDays(prevOpen);
  if (away < BACK_AFTER_DAYS || S.wb === t) return false;
  S.wb = t;
  S.rvd = { d: t, n: 0, lim: BACK_REVIEWS };
  save();
  const mins = Object.values(S.dm).reduce((a, b) => a + b, 0),
    solved = Object.keys(S.q).length;
  popBox(
    `<div class="mut">${away}日ぶりですね</div><div class="big" style="margin:6px 0">おかえりなさい</div><p>これまでに <b>${fmtMin(mins)}</b> 勉強して、<b>${solved}問</b> を解いてきました。積み上げは消えていません。木もそのままです。</p>${
      S.nx ? `<p class="mut">前回の続き：${esc(S.nx)}</p>` : ''
    }<p class="mut">今日は軽く再開しましょう。復習は5問だけにしてあります（残りは明日から1日${S.rvMax && S.rvMax < 9999 ? S.rvMax : RV_MAX_DEFAULT}問までずつ出します）。</p><div class="row" style="margin-top:14px;flex-wrap:wrap"><button class="squish" style="border-radius:12px" onclick="backGo('review')">5問だけ復習する</button><button class="alt" onclick="backGo('quick')">2分だけやる</button><button class="x" onclick="backGo('home')">ホームを見る</button></div>`,
    true,
  );
  return true;
}
function backGo(a: string): void {
  closePop();
  if (a === 'review') return go('quiz');
  if (a === 'quick') return startQuick(2);
  render();
}

/* ------------------------------------------ [app] after the exam: look back, next goal */

/** Once after the exam date: what was done, how it felt, and what comes next. */
function examCheck(): boolean {
  if (!S.exam || day() <= S.exam || S.exd === S.exam) return false;
  const ds = Object.keys(S.dm).filter((d) => d <= S.exam && S.dm[d] > 0),
    mins = ds.reduce((a, d) => a + S.dm[d], 0);
  popBox(
    `<div class="mut">${dl(S.exam)} の試験</div><div class="big" style="margin:6px 0">おつかれさまでした</div><p>試験の日までに <b>${ds.length}日</b>、<b>${fmtMin(mins)}</b> 勉強しました。</p><div class="mut">手ごたえはどうでしたか？</div><div class="row" style="margin-top:6px;flex-wrap:wrap"><button class="alt" onclick="exFeel('よかった')">よかった</button><button class="alt" onclick="exFeel('ふつう')">ふつう</button><button class="alt" onclick="exFeel('むずかしかった')">むずかしかった</button></div><div style="margin-top:10px"><button class="x" onclick="closePop()">あとで</button></div>`,
    true,
  );
  return true;
}
function exFeel(f: string): void {
  if (!S.exam) return closePop();
  const ex = S.exam;
  S.exh = [...(S.exh || []).filter((x) => x.d !== ex), { d: ex, f: f.slice(0, 10) }].slice(-20);
  save();
  popBox(
    `<div class="big" style="margin:6px 0">次はどうしますか？</div><p class="mut">${f === 'むずかしかった' ? '挑戦したこと自体が前進です。' : 'ここまでの積み上げは、次の勉強にもつながります。'}</p><label class="mut">次の試験日<input type="date" id="exNx"></label><div class="row" style="margin-top:12px;flex-wrap:wrap"><button onclick="exNext('date')">この日を目標にする</button><button class="alt" onclick="exNext('light')">しばらく週1日のペースにする</button><button class="x" onclick="exNext('keep')">今のペースを続ける</button></div>`,
    true,
  );
}
function exNext(mode: string): void {
  const old = S.exam,
    nx = inputVal('exNx');
  if (mode === 'date' && (!nx || nx <= day())) return toast('これからの日付を選んでください');
  S.exd = old;
  if (mode === 'date') {
    S.exam = nx;
    S.exd = '';
  } else S.exam = ''; // no 「試験まで：終了」 left on home
  if (mode === 'light') S.wd = 1;
  save();
  closePop();
  render();
  toast(mode === 'date' ? `次の目標：${dl(nx)}` : mode === 'light' ? '週1日のペースにしました。ホームの「目標と設定」でいつでも変えられます' : 'このまま続けましょう');
}

/* ---------------------------------------------- [app] first-run setup (3 steps) */

let obCats: string[] = [];
let obStep = 1;
function openOnboard(): void {
  obStep = 1;
  obCats = [];
  obShow();
}
function obShow(): void {
  const cs = cats(),
    dots = `<div class="mut">はじめての設定 ${obStep}/3</div>`;
  if (obStep === 1)
    return popBox(
      `${dots}<div class="big" style="margin:6px 0">何の勉強をしますか？</div><p class="mut">問題タブで出す分野です（あとで変えられます）。</p><div>${cs
        .map((c, i) => `<button class="tg ${obCats.includes(c) ? 'on' : ''}" style="margin:2px" onclick="obCat(${i})">${esc(c)}</button>`)
        .join('')}</div><label class="mut" style="display:block;margin-top:10px">試験日（決まっていれば）<input type="date" id="obEx" value="${esc(S.exam)}"></label><div class="row" style="margin-top:14px"><button onclick="obNext(2)">次へ</button><button class="x" onclick="obDone(false)">あとで</button></div><p class="mut" style="margin-top:8px">あとで変えるときは、試験日と通知はホームの「目標と設定」、分野は問題タブの「設定」からどうぞ。</p>`,
      true,
    );
  if (obStep === 2)
    return popBox(
      `${dots}<div class="big" style="margin:6px 0">いつ勉強しますか？</div><p class="mut">「〇〇したら勉強する」と決めておくと、続けやすくなります。その時刻に通知します。</p><select id="obW" onchange="document.getElementById('obTm').value=this.selectedOptions[0].dataset.tm">${TRIG.map((t, i) => `<option data-tm="${TRIG_TIME[i]}">${t}</option>`).join('')}</select><label class="mut" style="display:block;margin-top:8px">通知する時刻（変えられます）<input type="time" id="obTm" value="${TRIG_TIME[0]}"></label><div class="row" style="margin-top:14px"><button onclick="obNext(3)">次へ</button><button class="alt" onclick="obNext(-3)">通知はいらない</button></div>`,
      true,
    );
  popBox(
    `${dots}<div class="big" style="margin:6px 0">準備ができました</div><p class="mut">まずは1問だけ解いてみましょう。解いた問題は、忘れかけたころに自動で復習に出てきます（間違えた問題は翌日）。</p><div class="row" style="margin-top:14px"><button class="squish" style="border-radius:12px" onclick="obDone(true)">1問だけ解いてみる</button><button class="alt" onclick="obDone(false)">ホームを見る</button></div>`,
    true,
  );
}
function obCat(i: number): void {
  const c = cats()[i];
  if (!c) return;
  obCats = obCats.includes(c) ? obCats.filter((x) => x !== c) : [...obCats, c];
  obShow();
}
/** Go to a step; a negative step skips creating the reminder. */
function obNext(step: number): void {
  if (obStep === 1) {
    const ex = inputVal('obEx');
    if (ex) S.exam = ex;
    S.focus = [...obCats];
    // [app] the chosen subjects also become materials, so records are not 「未設定」 from the first session
    const have = new Set(S.mat.map((m) => m.sub)),
      add = obCats.filter((c) => !have.has(c)).map((c, i) => ({ id: Date.now() + i, sub: c, name: '' }));
    S.mat = [...S.mat, ...add];
    if (S.sel.m === '' && S.mat.length === 1) S.sel.m = S.mat[0].id;
  }
  if (obStep === 2 && step > 0) {
    const w = inputVal('obW') || TRIG[0],
      tm = inputVal('obTm') || TRIG_TIME[0];
    S.rem = [...S.rem, { id: Date.now(), on: true, l: w.replace(/に$|たら$|のあと$/, ''), tm, dy: [0, 1, 2, 3, 4, 5, 6], m: `${w}、問題を1問だけ解く。` }];
    syncRem();
  }
  save();
  obStep = Math.abs(step);
  obShow();
}
function obDone(quiz: boolean): void {
  S.ob = true;
  S.nv = 1; // [app] new users never saw the old tab bar
  save();
  closePop();
  if (quiz) qk1();
  else render();
}

/* ------------------------------------------------ [app] data safety */

/** Replace the state with the mirrored copy (WebKit lost localStorage). */
function restoreFrom(raw: string | null): void {
  if (!raw) return;
  try {
    adopt(JSON.parse(raw));
  } catch {
    return;
  }
  store();
  // the recovered data replaces whatever the first launch showed (e.g. the first-run setup)
  if (document.getElementById('pop')) closePop();
  syncRem();
  syncReview();
  render();
  toast('保存データが見つからなかったため、予備のコピーから記録を戻しました');
}
/** Once a day, write a snapshot to Files (iOS). */
function snapDaily(): void {
  const t = day();
  if (S.snap === t || !S.logs.length) return;
  void writeSnapshot(t, JSON.stringify(makeBackup(S, FIRED))).then((ok) => {
    if (!ok) return;
    S.snap = t;
    store();
  });
}

/* -------------------------------------------------------- [app] reminders */

function remGuide(): void {
  openReminderGuide();
}
async function addRem(text: string | undefined): Promise<void> {
  if (!text) return;
  if (!S.rg) {
    // First use: show how to create the shortcut, then register from the guide.
    openReminderGuide({ text });
    return;
  }
  const r = await addToReminders(text);
  if (r === 'unsupported') toast('iPhoneでのみ登録できます（テキストをコピーしました）');
}
/** Called by the React guide modal once the user has read it. */
export function markReminderGuideSeen(): void {
  if (S.rg) return;
  S.rg = true;
  save();
}

/* --------------------------------------------------------- suggestions */

function sugCtx(): Record<string, unknown> {
  const t = day(),
    P = pool(),
    sub: Record<string, { 問題数: number; 克服: number; 間違い有: number }> = {};
  P.forEach((q) => {
    const k = q.cat + ' / ' + (q.sub || 'その他'),
      o = (sub[k] = sub[k] || { 問題数: 0, 克服: 0, 間違い有: 0 });
    o.問題数++;
    if (isM(q)) o.克服++;
    else if (S.q[q.id] && S.q[q.id].w) o.間違い有++;
  });
  const days = [...Array(7)].map((_, i) => {
    const d = appNow(); // [app]
    d.setDate(d.getDate() - i);
    return Math.round(S.dm[ymd(d)] || 0);
  });
  return {
    今日: t,
    最終目標: S.goal.t || '未設定',
    目標期限: S.goal.d || '未設定',
    試験まで日数: S.exam ? gap(S.exam, t) : '未設定',
    マイルストーン: S.goal.steps.map((x) => (x.done ? '[済]' : '[未]') + x.t),
    今日やること: S.todo.filter((x) => !x.done || x.dd === t).map((x) => (x.done ? '[済]' : '[未]') + x.t),
    連続日数: S.streak,
    直近7日の勉強分_今日から: days,
    単元別の克服状況: Object.fromEntries(Object.entries(sub).slice(0, 30)),
    最近記録した学習内容: S.topics.slice(-8).map((x) => x.cat + '/' + x.sub + '/' + x.t),
    出題分野: S.focus,
    直近の正答率: accText(),
    解いた問題: solvedText(),
    レベル: lv(S.xp) + 1,
  };
}
function localSug(): Suggestion {
  const t = S.todo.find((x) => !x.done);
  if (t) return { task: t.t, reason: '未完了の今日やることです。', minutes: 25, tab: 'goal', local: 1 };
  const w = pool().find((q) => S.q[q.id] && S.q[q.id].w && !isM(q));
  if (w) return { task: `「${w.sub || w.cat}」の間違えた問題を解き直す`, reason: '間違えた問題が未克服です。', minutes: 15, tab: 'quiz', local: 1 };
  return { task: '問題を10問解く', reason: '理解度に合わせた問題が出題されます。', minutes: 15, tab: 'quiz', local: 1 };
}
const sugWait = (): string =>
  `<div class="mut">今日の提案</div><p>${hasAI() ? 'Claudeが今日やることを考えています…' : '記録から今日やることを選んでいます…'}</p>`;
const popBox = (h: string, sticky = false): void => {
  let e = document.getElementById('pop');
  if (!e) {
    e = document.createElement('div');
    e.id = 'pop';
    const el = e;
    el.addEventListener('click', (ev) => {
      if (ev.target === el && !el.dataset.sticky) closePop();
    });
    document.body.appendChild(el);
  }
  e.dataset.sticky = sticky ? '1' : ''; // [app] sticky: only its own buttons close it
  e.innerHTML = `<div class="pp" role="dialog" aria-modal="true" aria-label="今日の提案">${h}</div>`;
};
const closePop = (): void => {
  const e = document.getElementById('pop');
  if (e) e.remove();
};
function showSug(r: Suggestion): void {
  if (!document.getElementById('pop')) return;
  popBox(
    `<div class="mut">今日の提案</div><div class="big" style="margin:8px 0">${esc(r.task)}</div><p>${esc(r.reason)}</p><div class="mut">目安 ${r.minutes}分${r.local ? (hasAI() ? '　（Claudeに接続できないため、記録から選びました）' : '　（これまでの記録から選びました）') : ''}</div><div class="row" style="margin-top:18px"><button onclick="sugGo()">これをやる</button><button class="alt" onclick="sugNew()">別の提案</button>${remBtn(r.task).replace('class="x"', 'class="alt"')}<button class="alt" onclick="closePop()">閉じる</button></div>`,
  );
}
async function openSug(auto: boolean): Promise<void> {
  if (auto && (S.sess || S.pm.run)) return;
  if (document.getElementById('pop')) return;
  popBox(sugWait());
  if (S.sug && S.sug.d === day()) return showSug(S.sug.cur);
  void sugNew();
}
async function sugNew(): Promise<void> {
  popBox(sugWait());
  let r: Suggestion | null = null;
  const prev = (S.sug && S.sug.d === day() && S.sug.prev) || [];
  try {
    const sm = await getSampler();
    if (sm) {
      const P = `あなたは学習コーチです。次の学習状況から、今日やることを1つだけ決めてください。迷わず実行できる具体的な内容にし、選択肢を並べないでください。優先順位は、期限が近い目標、未克服・間違いが多い単元、最近学習していない分野、連続記録の維持です。
JSONのみ出力してください：{"task":"やること（40字以内、具体的に）","reason":"理由（60字以内）","minutes":目安の分数,"tab":"quiz|pomo|dice|goal のいずれか（quiz=問題を解く、pomo=集中して取り組む、dice=サイコロで量を決めて勉強する、goal=目標を整理する）"}
${prev.length ? 'すでに提案した内容（これらとは別のものにする）：' + prev.join(' / ') + '\n' : ''}学習状況：${JSON.stringify(sugCtx())}`;
      const v = await sm.json(P, { modelTier: 'quick', cache: false });
      if (v && v.task)
        r = {
          task: String(v.task).slice(0, 80),
          reason: String(v.reason || '').slice(0, 120),
          minutes: Math.round(+v.minutes) || 20,
          tab: ['quiz', 'pomo', 'dice', 'goal'].includes(v.tab) ? v.tab : 'goal',
        };
    }
  } catch {
    /* fall back to local */
  }
  if (!r) r = localSug();
  S.sug = { d: day(), cur: r, prev: prev.concat(r.task).slice(-6) };
  save();
  showSug(r);
}
function sugGo(): void {
  const r = S.sug && S.sug.cur;
  if (!r) return closePop();
  if (!S.todo.some((x) => !x.done && x.t === r.task)) {
    S.todo.push({ id: Date.now(), t: r.task, done: false, d: day(), dd: '' });
    save();
  }
  closePop();
  tab = r.tab;
  render();
  toast('今日やることに追加しました');
}

/* --------------------------------------------------- in-app reminders */

const vRem = (): string =>
  `<h2>学習リマインダー</h2><p class="mut">${isNative() ? '設定した曜日・時刻をiPhoneの通知に登録します。アプリを閉じていても通知され、アプリを開いているときはメッセージも表示します。' : '設定した時刻にアプリを開いていると、メッセージを表示して音と振動で知らせます。アプリを閉じている間は通知されません。'}</p>${S.rem
    .map(
      (r, i) =>
        `<div style="border-top:1px solid var(--bd);padding:12px 0"><div class="row sp"><label class="row"><input type="checkbox" ${r.on ? 'checked' : ''} onchange="remF(${i},'on',this.checked)"><b>${esc(r.l)}</b></label><button class="x" onclick="remDel(${i})">削除</button></div><input type="time" value="${esc(r.tm)}" aria-label="時刻" onchange="remF(${i},'tm',this.value)"><div style="margin:6px 0">${[...DW]
          .map((d, k) => `<button class="tg ${r.dy.includes(k) ? 'on' : ''}" style="padding-right:12px" onclick="remDay(${i},${k})">${d}</button>`)
          .join('')}</div><input value="${esc(r.m)}" aria-label="メッセージ" onchange="remF(${i},'m',this.value)"><button class="x" onclick="remTpl(${i})">「いつ・何をやるか」で書く</button></div>`,
    )
    .join('')}<div class="row" style="margin-top:8px">${PRE.map((q, k) => `<button class="alt" onclick="remAdd(${k})">＋${q.l}</button>`).join('')}</div>${
    'Notification' in window
      ? `<div class="mut" style="margin-top:8px">ブラウザ通知：${Notification.permission === 'granted' ? '許可済み' : '未許可'}　<button class="x" onclick="Notification.requestPermission().then(()=>render())">許可する</button></div>`
      : ''
  }<div class="mut" style="margin-top:8px">iOSの「リマインダー」Appにも登録できます。<button class="x" onclick="remGuide()">設定方法</button></div>`;
function remF(i: number, k: 'on' | 'tm' | 'm', v: boolean | string): void {
  const r = S.rem[i];
  if (k === 'on') r.on = !!v;
  else r[k] = String(v);
  save();
  syncRem(); // [app]
}
function remDay(i: number, k: number): void {
  const d = S.rem[i].dy,
    x = d.indexOf(k);
  if (x < 0) d.push(k);
  else d.splice(x, 1);
  save();
  syncRem(); // [app]
  render();
}
function remDel(i: number): void {
  S.rem.splice(i, 1);
  save();
  syncRem(); // [app]
  render();
}
function remAdd(k: number): void {
  S.rem.push(Object.assign({ id: Date.now(), on: true }, JSON.parse(JSON.stringify(PRE[k]))));
  save();
  syncRem(); // [app]
  render();
}
// [app] Mirror 学習リマインダー into repeating iOS notifications (no-op on the web).
function syncRem(): void {
  void syncStudyReminders(S.rem).then((r) => {
    if (r === 'denied') toast('通知が許可されていません。設定アプリの「通知」で Study Dice Tree をオンにしてください');
  });
}
let FIRED: Record<string, number> = {};
function chkRem(): void {
  chkStreak();
  if (S.plan) resched(false);
  // reminders are set on the clock (weekday and time), so they are keyed by the calendar date, not the 4:00 app day
  // (a 3:30 reminder would otherwise fire again at 4:00, when the app day changes)
  const n = new Date(),
    t = ymd(n),
    dw = n.getDay(),
    nm = n.getHours() * 60 + n.getMinutes();
  Object.keys(FIRED).forEach((k) => {
    if (!k.endsWith('@' + t)) delete FIRED[k];
  });
  let hit: (typeof S.rem)[number] | null = null;
  S.rem.forEach((r) => {
    if (!r.on || !r.dy.includes(dw) || !r.tm) return;
    const a = r.tm.split(':').map(Number),
      rmn = a[0] * 60 + a[1],
      k = r.id + '@' + t;
    if (FIRED[k]) return;
    if (nm >= rmn && nm - rmn <= 30) {
      FIRED[k] = 1;
      hit = hit || r;
    }
  });
  if (hit) {
    try {
      localStorage.setItem('sdf', JSON.stringify(FIRED));
    } catch {
      /* ignore */
    }
    if (!S.sess && !S.pm.run) fireRem(hit);
  }
}
function fireRem(r: (typeof S.rem)[number]): void {
  if (document.getElementById('pop')) {
    toast(r.m); // [app] do not replace an open pop (unsaved input)
    if (!isNative()) alarm(); // on iPhone the notification already rang
    return;
  }
  popBox(
    `<div class="mut">${esc(r.l)}　${esc(r.tm)}</div><div class="big" style="margin:8px 0">${esc(r.m)}</div><div class="row" style="margin-top:18px"><button onclick="closePop();tab='quiz';render()">問題を解く</button><button class="alt" onclick="closePop();openSug(false)">今日の提案を見る</button><button class="alt" onclick="closePop()">閉じる</button></div>`,
  );
  if (!isNative()) alarm(); // [app] on iPhone the scheduled notification already rang (no second sound)
  try {
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) new Notification(r.l, { body: r.m });
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------ images */

const shrink = (f: Blob): Promise<Blob> =>
  new Promise((ok, ng) => {
    const im = new Image(),
      u = URL.createObjectURL(f);
    im.onload = () => {
      const s = Math.min(1, 1600 / Math.max(im.width, im.height)),
        c = document.createElement('canvas');
      c.width = Math.round(im.width * s);
      c.height = Math.round(im.height * s);
      c.getContext('2d')?.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u);
      c.toBlob((b) => (b ? ok(b) : ng()), 'image/jpeg', 0.85);
    };
    im.onerror = ng;
    im.src = u;
  });
async function imageLimit(inp: HTMLInputElement, msg: string): Promise<number | null> {
  try {
    const sm = await getSampler(),
      lm = sm ? await sm.limits() : null;
    if (!lm || !lm.images) {
      inp.value = '';
      toast(msg);
      return null;
    }
    return Math.min(3, lm.images.maxCount || 3);
  } catch {
    inp.value = '';
    toast(msg);
    return null;
  }
}
async function genImg(fl: FileList): Promise<void> {
  const gs = $('#gs'),
    inp = $in('#gf');
  const mx = await imageLimit(inp, 'この環境では画像から問題を作れません');
  if (mx === null) return;
  const a = [...fl].slice(0, mx);
  if (!a.length) return;
  gs.textContent = '画像を読み込んでいます…';
  try {
    const bl = await Promise.all(a.map(shrink));
    await gen(bl);
  } catch {
    gs.textContent = '画像を読み込めませんでした';
  }
  inp.value = '';
}

/* --------------------------------------------------- materials (教材) */

const mLabel = (m: { sub: string; name: string }): string => (m.name ? m.sub + ' / ' + m.name : m.sub);
const subs = (): string[] => [...new Set(S.mat.map((m) => m.sub))];
const selLabel = (): string => {
  const m = S.mat.find((x) => x.id === S.sel.m);
  return m ? mLabel(m) : S.sel.t.trim() || '未設定';
};
const colOf = (k: string): string => {
  let x = 0;
  for (const c of k) x = (x * 31 + c.charCodeAt(0)) % 997;
  return COL[x % COL.length];
};
function logSes(mode: string, target: number, sec: number, lab: string): void {
  S.logs.unshift({ d: day(), mode, target, sec, lab, k: S.sel.k });
  S.logs = S.logs.slice(0, 200);
  if (sec >= 10) addXp(sec / 60, 0, lab);
  else save();
}
function vPick(): string {
  const k = S.sel;
  return `<div class="mut">学習内容を選ぶ</div><select aria-label="教材・科目" onchange="selM(this.value)"><option value="">（選択しない・入力する）</option>${S.mat
    .map((m) => `<option value="${esc(m.id)}" ${k.m === m.id ? 'selected' : ''}>${esc(mLabel(m))}</option>`)
    .join('')}</select>${k.m ? '' : `<input placeholder="科目・教材名を入力" value="${esc(k.t)}" onchange="S.sel.t=this.value;save()">`}`;
}
function selM(v: string): void {
  S.sel.m = v ? +v : '';
  save();
  render();
}
// [app] A broken streak no longer shrinks the tree (no punishment): it just starts again.
function drop(): void {
  toast('連続記録は1からになりましたが、木も積み上げもそのままです');
}
function chkStreak(): void {
  if (!S.last) return;
  const g = gap(day(), S.last);
  if (g >= 2 && !(g === 2 && S.fz > 0) && S.dropped !== S.last) {
    S.dropped = S.last;
    S.streak = 0;
    drop();
    save();
  }
}

/* ------------------------------------------------------------ missions */

const hs = (s: string): number => {
  let x = 0;
  for (const c of s) x = (x * 31 + c.charCodeAt(0)) % 100003;
  return x;
};
interface Mission {
  id: string;
  n: number;
  r: number;
  txt: string;
  sub?: string;
  lab?: string;
}
function msList(): Mission[] {
  const t = day(),
    h = hs(t),
    T = [30, 45, 60, 90][h % 4],
    L: Mission[] = [{ id: 't', n: T, r: Math.round(T / 6), txt: `合計${T}分勉強する` }],
    ss = subs();
  if (ss.length) {
    const s = ss[h % ss.length],
      n = [15, 20, 30][h % 3];
    L.push({ id: 's', n, r: Math.round(n / 5), txt: `${s}を${n}分勉強する`, sub: s });
  }
  const mm = S.mat.filter((m) => m.name);
  if (mm.length) {
    const m = mm[(h >> 3) % mm.length],
      n = [15, 20, 25][(h >> 2) % 3];
    L.push({ id: 'm', n, r: Math.round(n / 5), txt: `${mLabel(m)}を${n}分勉強する`, lab: mLabel(m) });
  }
  return L;
}
function msProg(m: Mission): number {
  const a = S.agg[day()] || {};
  if (m.id === 't') return Object.values(a).reduce((x, y) => x + y, 0);
  if (m.id === 's')
    return Object.entries(a)
      .filter(([k]) => k === m.sub || k.startsWith(m.sub + ' / '))
      .reduce((x, y) => x + y[1], 0);
  return a[m.lab as string] || 0;
}
function missions(): void {
  const t = day();
  if (S.ms.d !== t) S.ms = { d: t, c: [] };
  let r = 0;
  msList().forEach((m) => {
    if (!S.ms.c.includes(m.id) && msProg(m) >= m.n) {
      S.ms.c.push(m.id);
      r += m.r;
    }
  });
  if (r) {
    S.xp += r;
    save();
    toast('ミッション達成：経験値+' + r);
  }
}
/** [app] one line on home: today's missions, so the reward is visible without opening the section */
function msLine(): string {
  missions();
  const ms = msList(),
    done = ms.filter((m) => S.ms.c.includes(m.id)).length,
    nx = ms.find((m) => !S.ms.c.includes(m.id));
  if (!ms.length) return '';
  return `<div class="mut" style="margin-bottom:10px">今日のミッション ${done}/${ms.length}${nx ? `　次：${esc(nx.txt)}（${Math.min(nx.n, Math.round(msProg(nx)))}/${nx.n}）` : '　すべて達成しました'}</div>`;
}
const vMs = (): string => {
  missions();
  return `<h2>デイリーミッション</h2>${msList()
    .map((m) => {
      const p = Math.min(m.n, Math.round(msProg(m))),
        d = S.ms.c.includes(m.id);
      return `<div style="padding:8px 0"><div class="row sp"><span>${esc(m.txt)}</span><span class="mut">${d ? '達成済み' : p + '/' + m.n + '分　報酬 経験値+' + m.r}</span></div><div class="bar"><i style="width:${(p / m.n) * 100}%"></i></div></div>`;
    })
    .join('')}<p class="mut">報酬の経験値は、学習時間の記録には含まれません。教材・科目を登録すると、特定の科目のミッションも出ます。</p>`;
};

/* ------------------------------------------------------------ roulette */

const W = { rot: 0, spin: false, res: '' };
function wheel(): string {
  const n = S.mat.length;
  if (n < 2) return '';
  const s = 360 / n,
    R = 100,
    pt = (a: number, r: number): [number, number] => [100 + r * Math.sin((a * Math.PI) / 180), 100 - r * Math.cos((a * Math.PI) / 180)];
  return `<svg viewBox="0 0 200 206" width="240" style="display:block;margin:0 auto" role="img" aria-label="教材ルーレット"><g id="wg" style="transform:rotate(${W.rot}deg);transform-origin:100px 100px">${S.mat
    .map((m, i) => {
      const a0 = i * s,
        a1 = a0 + s,
        p0 = pt(a0, R),
        p1 = pt(a1, R),
        tp = pt(a0 + s / 2, 64);
      return `<path d="M100 100 L${p0[0]} ${p0[1]} A100 100 0 ${s > 180 ? 1 : 0} 1 ${p1[0]} ${p1[1]}Z" fill="${colOf(mLabel(m))}"/><text x="${tp[0]}" y="${tp[1]}" font-size="9" fill="#fff" text-anchor="middle" transform="rotate(${a0 + s / 2 - 90} ${tp[0]} ${tp[1]})">${esc(mLabel(m).slice(0, 8))}</text>`;
    })
    .join('')}</g><path d="M91 0 L109 0 L100 16Z" fill="var(--tx)"/></svg>`;
}
function vMat(): string {
  return `<h1>教材</h1><div class="card"><h2>教材・科目を登録</h2><input id="ms" list="sl" placeholder="科目（例：数学）"><datalist id="sl">${subs()
    .map((s) => `<option value="${esc(s)}">`)
    .join('')}</datalist><input id="mn" placeholder="教材名（任意。例：青チャート）"><div style="margin-top:8px"><button onclick="matAdd()">追加</button></div>${S.mat
    .map(
      (m) =>
        `<div class="row sp" style="border-top:1px solid var(--bd);padding:8px 0;margin-top:6px"><span><i style="display:inline-block;width:10px;height:10px;background:${colOf(mLabel(m))};margin-right:8px"></i>${esc(mLabel(m))}</span><button class="x" onclick="matDel(${m.id})">削除</button></div>`,
    )
    .join('')}</div>
<div class="card"><h2>ルーレットで今日の教材を決める</h2>${wheel()}<div class="row" style="justify-content:center;margin-top:10px"><button ${S.mat.length < 2 ? 'disabled' : ''} onclick="spin()" class="squish" style="border-radius:12px">回す</button></div><div style="text-align:center;margin-top:10px">${W.res ? `<div class="big">${esc(W.res)}</div><button style="margin-top:8px" onclick="useW()">この教材で勉強する</button>` : `<span class="mut">${S.mat.length < 2 ? '教材・科目を2つ以上登録すると使えます' : '「回す」で教材を選びます'}</span>`}</div></div>`;
}
function matAdd(): void {
  const s = $in('#ms').value.trim(),
    n = $in('#mn').value.trim();
  if (!s) return toast('科目を入力してください');
  S.mat.push({ id: Date.now(), sub: s, name: n });
  save();
  render();
}
function matDel(id: number): void {
  S.mat = S.mat.filter((m) => m.id !== id);
  if (S.sel.m === id) S.sel.m = '';
  save();
  render();
}
function spin(): void {
  if (W.spin || S.mat.length < 2) return;
  W.spin = true;
  W.res = '';
  const n = S.mat.length,
    s = 360 / n,
    i = Math.floor(Math.random() * n),
    mid = i * s + s / 2 + (Math.random() - 0.5) * s * 0.6;
  W.rot = (Math.floor(W.rot / 360) + 6) * 360 + (360 - mid);
  const g = document.getElementById('wg');
  if (g) {
    g.style.transition = 'transform 4s cubic-bezier(.15,.7,.2,1)';
    g.style.transform = `rotate(${W.rot}deg)`;
  }
  setTimeout(
    () => {
      W.spin = false;
      W.res = mLabel(S.mat[i]);
      beep(660, 0.1, 2);
      vib(40);
      render();
    },
    g ? 4100 : 0,
  );
}
function useW(): void {
  const m = S.mat.find((x) => mLabel(x) === W.res);
  if (m) {
    S.sel.m = m.id;
    S.sel.k = 's';
    save();
  }
  tab = 'pomo';
  render();
}

/* ------------------------------------------------------------ plan tab */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- AI JSON, validated by callers
async function ask(P: string, o?: Record<string, unknown>): Promise<any> {
  const sm = await getSampler();
  if (!sm) throw new Error('no');
  return sm.json(P, Object.assign({ modelTier: 'complex', cache: false }, o || {}));
}
const dkey = (i: number): string => {
  const d = appNow(); // [app]
  d.setDate(d.getDate() + i);
  return ymd(d);
};
const dl = (d: string): string => {
  const a = d.split('-').map(Number),
    x = new Date(a[0], a[1] - 1, a[2]);
  return x.getMonth() + 1 + '/' + x.getDate() + '(' + DW[x.getDay()] + ')';
};
function planCtx(): Record<string, unknown> {
  const av = S.notes.filter((n) => n.score != null);
  return Object.assign(sugCtx(), {
    教材: S.mat.map(mLabel),
    日ごとの種類: S.pset.k,
    '1日の上限分': S.pset.mpd,
    期間日数: S.pset.n,
    予定: S.cal.filter((e) => e.d >= day()).slice(0, 15),
    正答率: S.tot ? Math.round((S.cor / S.tot) * 100) : null,
    ノート平均点: av.length ? Math.round(av.reduce((a, x) => a + (x.score as number), 0) / av.length) : null,
  });
}
function kc(d: string): void {
  const c = S.pset.k[d] || '',
    n = c === '' ? 'b' : c === 'b' ? 'r' : '';
  if (n) S.pset.k[d] = n;
  else delete S.pset.k[d];
  save();
  render();
}
function pdone(id: string, v: boolean): void {
  S.plan?.days.forEach((d) =>
    d.it.forEach((x) => {
      if (x.id === id) x.done = v;
    }),
  );
  save();
  render();
}
function planView(): string {
  const P = S.plan;
  if (!P) return '';
  const t = day(),
    all = P.days.flatMap((d) => d.it),
    dn = all.filter((x) => x.done).length;
  const KN: Record<string, string> = { s: '', b: '予備日', r: '休み' };
  return `<div class="card"><div class="row sp"><h2>現在の計画</h2><span class="mut">達成 ${dn}/${all.length}</span></div><div class="bar"><i style="width:${all.length ? (dn / all.length) * 100 : 0}%"></i></div>${P.days
    .map(
      (d) =>
        `<div style="padding:10px 0;border-top:1px solid var(--bd);${d.d < t ? 'opacity:.6' : ''}"><div class="row sp"><b>${dl(d.d)}${d.d === t ? '　今日' : ''}</b><span class="mut">${KN[d.k]}</span></div>${d.it
          .map(
            (x) =>
              `<div class="row sp" style="flex-wrap:nowrap"><label class="row" style="padding:3px 0;flex:1"><input type="checkbox" ${x.done ? 'checked' : ''} onchange="pdone('${x.id}',this.checked)"><span style="${x.done ? 'text-decoration:line-through;color:var(--mut)' : ''}">${esc(x.t)}　<span class="mut">${x.m}分${x.rs ? '　調整済み' : ''}</span></span></label>${x.done || d.d < t ? '' : remBtn(`【${dl(d.d)}】${x.t}（${x.m}分）`)}</div>`,
          )
          .join('')}</div>`,
    )
    .join('')}<div class="row" style="margin-top:10px"><button class="alt" onclick="resched(true)">今すぐ再調整</button><button class="alt" onclick="remGuide()">iOSリマインダーに登録する方法</button></div>${P.log.length ? `<div class="mut" style="margin-top:10px">調整の履歴</div>${P.log.slice(0, 5).map((l) => `<div class="mut">${l.d.slice(5)}　${esc(l.t)}</div>`).join('')}` : ''}</div>`;
}
const calCard = (): string =>
  `<div class="card"><h2>カレンダー連携</h2><p class="mut">iPhoneのカレンダーの予定を取り込み、テストや勉強の予定がある科目の勉強をすすめます。ショートカットAppで「日付を指定してカレンダーイベントを探す」→「テキストを結合」→「クリップボードにコピー」を作り、実行後に下へ貼り付けてください。.icsファイルの読み込みにも対応しています。</p><textarea id="ctx" rows="4" placeholder="予定を貼り付け（例：12/10 数学のテスト）"></textarea><div class="row" style="margin-top:6px"><button onclick="calImport($('#ctx').value)">取り込む</button><button class="alt" onclick="$('#cf').click()">.icsを選ぶ</button><input id="cf" type="file" accept=".ics,text/calendar,text/plain" hidden onchange="calFile(this.files[0])"><button class="alt" onclick="S.cal=[];save();render()">予定を消去</button></div><div class="mut" style="margin-top:8px">取り込み済み ${S.cal.length}件</div>${calRecs()
    .map((r) => `<div style="padding:6px 0;border-top:1px solid var(--bd)">${esc(r)}</div>`)
    .join('')}</div>`;
function vPlan(): string {
  const ps = S.pset,
    n = ps.n,
    ds = [...Array(n)].map((_, i) => dkey(i)),
    KL: Record<string, string> = { b: '予備日', r: '休み' };
  return `<h1>計画</h1>${hasAI() ? `<div class="card"><h2>設定</h2><div class="seg">${[7, 14]
    .map((k) => `<button class="${n === k ? 'on' : ''}" onclick="S.pset.n=${k};save();render()">${k}日間</button>`)
    .join('')}</div><label class="mut">1日の勉強時間の上限（分）<input type="number" min="10" value="${esc(ps.mpd)}" onchange="S.pset.mpd=Math.max(10,+this.value||90);save()"></label><div class="mut" style="margin-top:10px">日ごとの種類（タップで切り替え：通常 → 予備日 → 休み）</div><div style="display:flex;flex-wrap:wrap;gap:2px 12px">${ds
    .map((d) => `<button class="tg ${ps.k[d] ? 'on' : ''}" onclick="kc('${d}')">${dl(d)}${ps.k[d] ? '：' + KL[ps.k[d]] : ''}</button>`)
    .join('')}</div><p class="mut">予備日には予定を入れず、遅れた分の調整に使います。休みの日は何も予定を入れません。</p></div>
<div class="card"><h2>Claudeと計画を相談する</h2>${S.chat.length ? S.chat.map((m) => `<div style="padding:8px 0"><div class="mut">${m.r === 'u' ? 'あなた' : 'Claude'}</div><div style="white-space:pre-wrap">${esc(m.t)}</div></div>`).join('') : '<p class="mut">最終目標、使える時間、不安な科目などを伝えると、目標の達成に必要な勉強量を、一般的な目安と比べて助言します。</p>'}<textarea id="ct" rows="2" placeholder="例：最終目標までに何をどれだけやればよいか教えて"></textarea><div class="row" style="margin-top:6px"><button id="cb" onclick="chatSend()">送信</button><button class="alt" onclick="S.chat=[];save();render()">会話を消去</button></div><div class="mut" id="cs"></div></div>
<div class="card"><h2>計画を作成</h2><p class="mut">上の設定と相談内容から${n}日間の計画を作ります。作り直すと現在の計画は置き換わります。</p><button id="pb" onclick="planGen()">計画を作成</button><div class="mut" id="ps"></div></div>` : '<div class="card"><p class="mut">計画の自動作成とClaudeへの相談は、claude.ai でこのアプリを開いたときだけ使えます。ここでは、カレンダーの予定の取り込みと、作成済みの計画の進み具合を管理できます。</p></div>'}${planView()}${calCard()}`;
}
async function chatSend(): Promise<void> {
  const v = $<HTMLTextAreaElement>('#ct').value.trim();
  if (!v) return;
  S.chat.push({ r: 'u', t: v });
  S.chat = S.chat.slice(-20);
  $<HTMLButtonElement>('#cb').disabled = true;
  $('#cs').textContent = 'Claudeが考えています…';
  try {
    const P = `あなたは学習計画のコーチです。ユーザーの最終目標・期限・現在の学習状況を参照して助言してください。ほかの学習者との比較として、同様の目標（資格・試験など）を達成した人の一般的な学習時間や進め方の目安を示し、ユーザーの直近の勉強時間と比べて、不足している量、必要な1日あたりの時間、優先する科目や教材を具体的に伝えてください。目安は一般的な情報で個人差があること、確証のない数値は「目安」と明記してください。質問は1つまで。簡潔に答えてください。
JSONのみ出力：{"reply":"回答"}
学習状況：${JSON.stringify(planCtx())}
会話：
${S.chat.slice(-10).map((m) => (m.r === 'u' ? 'ユーザー：' : 'コーチ：') + m.t).join('\n')}`;
    const r = await ask(P);
    S.chat.push({ r: 'a', t: String(r.reply || '').slice(0, 1500) });
  } catch {
    S.chat.push({ r: 'a', t: 'Claudeに接続できませんでした。少し待ってからもう一度お試しください。' });
  }
  save();
  render();
}
async function planGen(): Promise<void> {
  const ps = S.pset,
    ds = [...Array(ps.n)].map((_, i) => dkey(i)),
    b = $<HTMLButtonElement>('#pb'),
    s = $('#ps');
  b.disabled = true;
  s.textContent = '計画を作成しています…';
  const KL: Record<string, string> = { b: '予備日', r: '休み' };
  try {
    const P = `次の期間の学習計画を作ってください。日付ごとの種類：${JSON.stringify(Object.fromEntries(ds.map((d) => [d, KL[ps.k[d]] || '通常'])))}
予備日と休みの日には予定を入れません。通常の日は合計が${ps.mpd}分以内で1〜4項目にし、各項目は「何を・どこまで」が分かる具体的な内容にします。最終目標と期限、カレンダーの予定（テスト前は該当科目を優先）、これまでの相談内容を反映してください。
JSONのみ出力：{"days":[{"d":"YYYY-MM-DD","items":[{"t":"内容","m":分}]}]}
学習状況：${JSON.stringify(planCtx())}
相談内容：${S.chat.slice(-10).map((m) => (m.r === 'u' ? 'ユーザー：' : 'コーチ：') + m.t).join(' / ')}`;
    const r = await ask(P),
      mp: Record<string, { t?: unknown; m?: unknown }[]> = {};
    (r.days || []).forEach((x: { d?: string; items?: { t?: unknown; m?: unknown }[] }) => {
      if (x && x.d) mp[x.d] = x.items || [];
    });
    S.plan = {
      days: ds.map((d) => {
        const k = ps.k[d] || 's';
        return {
          d,
          k,
          it:
            k === 's'
              ? (mp[d] || [])
                  .slice(0, 4)
                  .map((x, i) => ({ id: d + '-' + i, t: String(x.t || '').slice(0, 60), m: Math.min(ps.mpd, Math.max(5, Math.round(+(x.m as number) || 20))), done: false }))
                  .filter((x) => x.t)
              : [],
        };
      }),
      log: [],
      rd: day(),
    };
    save();
    render();
  } catch {
    s.textContent = '作成できませんでした。もう一度お試しください';
  }
  b.disabled = false;
}
function resched(manual: boolean): void {
  const P = S.plan,
    t = day();
  if (!P) return;
  if (!manual && P.rd === t) return;
  P.rd = t;
  const up = P.days.filter((d) => d.d >= t);
  if (!up.length) {
    if (manual) toast('計画の期間が終了しています。作り直してください');
    save();
    return;
  }
  const late: typeof P.days[number]['it'] = [];
  P.days.forEach((d) => {
    if (d.d < t && d.k !== 'r') {
      const u = d.it.filter((x) => !x.done);
      if (u.length) {
        late.push(...u);
        d.it = d.it.filter((x) => x.done);
      }
    }
  });
  if (!late.length) {
    if (manual) toast('遅れている項目はありません');
    save();
    return;
  }
  const bf = up.filter((d) => d.k === 'b'),
    st = up.filter((d) => d.k === 's'),
    tot = late.reduce((a, x) => a + x.m, 0),
    bd = bf.find((d) => d.it.reduce((a, x) => a + x.m, 0) + tot <= S.pset.mpd) || bf[0];
  let msg: string;
  if (bd) {
    late.forEach((x) => {
      x.rs = 1;
      bd.it.push(x);
    });
    msg = `未完了${late.length}件（${tot}分）を予備日 ${dl(bd.d)} に移しました`;
  } else if (st.length) {
    const tgd = st.slice(0, 5);
    late.forEach((x) => {
      const per = Math.max(5, Math.ceil(x.m / tgd.length));
      tgd.forEach((d, i) => d.it.push({ id: x.id + 'r' + i, t: x.t + '（持ち越し）', m: per, done: false, rs: 1 }));
    });
    msg = `未完了${late.length}件（${tot}分）を、残り${tgd.length}日に少しずつ上乗せしました`;
  } else {
    up[0].it.push(...late);
    msg = `未完了${late.length}件（${tot}分）を ${dl(up[0].d)} に移しました。予備日がないため、計画の見直しをおすすめします`;
  }
  P.log.unshift({ d: t, t: msg });
  P.log = P.log.slice(0, 20);
  save();
  vib([200, 100, 200]);
  if (document.getElementById('pop')) toast('計画を調整しました：' + msg);
  else
    popBox(
      `<div class="mut">計画を自動で調整しました</div><p>${esc(msg)}</p><div class="row" style="margin-top:14px"><button onclick="closePop();tab='plan';render()">計画を見る</button><button class="alt" onclick="closePop()">閉じる</button></div>`,
    );
  try {
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) new Notification('計画を調整しました', { body: msg });
  } catch {
    /* ignore */
  }
  if (tab === 'plan') render();
}
function parseCal(tx: string): CalEvent[] {
  const ev: { d: string; t: string }[] = [],
    y = new Date().getFullYear(),
    un = tx.replace(/\r?\n[ \t]/g, ''),
    z = (n: string | number): string => String(n).padStart(2, '0');
  if (/BEGIN:VEVENT/.test(un)) {
    (un.match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/g) || []).forEach((b) => {
      const m = b.match(/DTSTART[^:\n]*:(\d{4})(\d{2})(\d{2})/),
        s = b.match(/SUMMARY[^:\n]*:(.*)/);
      if (m && s) ev.push({ d: m[1] + '-' + m[2] + '-' + m[3], t: s[1].trim() });
    });
  } else
    un.split(/\n/).forEach((l) => {
      let d = '',
        m = l.match(/(\d{4})[/\-年](\d{1,2})[/\-月](\d{1,2})日?/);
      if (m) d = m[1] + '-' + z(m[2]) + '-' + z(m[3]);
      else {
        m = l.match(/(\d{1,2})[/月](\d{1,2})日?/);
        if (m) d = y + '-' + z(m[1]) + '-' + z(m[2]);
      }
      if (d && m) {
        const t = l.replace(m[0], '').replace(/^[\s:：\-・]+/, '').trim();
        if (t) ev.push({ d, t });
      }
    });
  return ev.map((e) => ({
    d: e.d,
    t: e.t.slice(0, 60),
    k: /テスト|試験|検定|模試|定期|test|exam|quiz/i.test(e.t) ? 'test' : /勉強|復習|学習|study/i.test(e.t) ? 'study' : 'other',
    sub: S.mat.map((m) => m.sub).find((s) => e.t.includes(s)) || '',
  }));
}
function calImport(tx: string): void {
  const r = parseCal(tx || '').slice(0, 100);
  if (!r.length) return toast('予定を読み取れませんでした');
  S.cal = r;
  save();
  toast(r.length + '件の予定を取り込みました');
  render();
}
function calFile(f: File | undefined): void {
  if (!f) return;
  const r = new FileReader();
  r.onload = () => calImport(String(r.result));
  r.readAsText(f);
}
function calRecs(): string[] {
  const t = day();
  return S.cal
    .filter((e) => e.k !== 'other' && e.d >= t && gap(e.d, t) <= 14)
    .sort((a, b) => a.d.localeCompare(b.d))
    .slice(0, 6)
    .map((e) => {
      const n = gap(e.d, t),
        s = e.sub || '関連する科目',
        m = e.k === 'test' ? (n <= 3 ? 60 : n <= 7 ? 40 : 25) : 20;
      return e.k === 'test' ? `${dl(e.d)}「${e.t}」まであと${n}日：${s}を今日${m}分` : `${dl(e.d)}に「${e.t}」の予定があります：${s}の準備を${m}分`;
    });
}

/* ------------------------------------------------------------ note tab */

function vNote(): string {
  const av = S.notes.filter((n) => n.score != null);
  return `<h1>ノート</h1>${hasAI() ? `<div class="card"><h2>ノートを採点する</h2><p class="mut">ノートの写真から内容を読み取り、100点満点で採点します。結果は記録され、あとから見返せます。採点はClaudeの知識に基づく目安です。</p>${vPick()}<textarea id="nk" rows="2" placeholder="模範解答や採点基準（任意）" style="margin-top:10px"></textarea><div class="row" style="margin-top:8px"><button onclick="$('#nf').click()">ノートを撮影・選択</button><input id="nf" type="file" accept="image/*" multiple hidden onchange="noteGo(this.files)"></div><div class="mut" id="ns"></div></div>` : '<div class="card"><p class="mut">ノートの写真の採点は、claude.ai でこのアプリを開いたときだけ使えます。これまでの採点の記録は下で見られます。</p></div>'}
<div class="card"><div class="row sp"><h2>採点の記録</h2><span class="mut">${av.length ? '平均 ' + Math.round(av.reduce((a, x) => a + (x.score as number), 0) / av.length) + '点' : ''}</span></div>${S.notes.length ? S.notes.map((n) => `<details class="br"><summary><b>${n.score == null ? '―' : n.score + '点'}</b>　${n.d.slice(5)}　${esc(n.lab)}</summary><div class="lf">${esc(n.sum)}</div>${([['良い点', n.good], ['誤り・不正確な点', n.bad], ['不足している点', n.miss]] as [string, string[]][]).map((x) => (x[1] && x[1].length ? `<div class="mut" style="margin-top:6px">${x[0]}</div>${x[1].map((y) => `<div class="lf">${esc(y)}</div>`).join('')}` : '')).join('')}<div class="lf" style="margin-top:6px">次にやること：${esc(n.next || '')}</div><button class="x" onclick="noteDel(${n.id})">削除</button></details>`).join('') : '<p class="mut">まだ記録がありません。</p>'}</div>`;
}
async function noteGo(fl: FileList): Promise<void> {
  const ns = $('#ns'),
    inp = $in('#nf'),
    ref = $<HTMLTextAreaElement>('#nk').value.trim();
  const mx = await imageLimit(inp, 'この環境では画像を読み取れません');
  if (mx === null) return;
  const a = [...fl].slice(0, mx);
  if (!a.length) return;
  ns.textContent = 'ノートを読み取って採点しています…';
  try {
    const bl = await Promise.all(a.map(shrink)),
      lab = selLabel(),
      P = `あなたは学習ノートの採点者です。添付画像はユーザーのノートです。科目・教材：${lab}。${ref ? '次の模範解答・採点基準に沿って採点してください：' + ref : 'あなたの知識に基づいて、内容の正確さと網羅性を採点してください。'}
JSONのみ出力：{"score":0〜100の整数（読み取れない場合はnull）,"summary":"ノートの内容の要約（80字以内）","good":["正しくまとめられている点"],"bad":["誤り・不正確な点（理由つき）"],"miss":["不足している点"],"next":"次にやること（1つ）"}`,
      r = await ask(P, { images: bl }),
      L = (x: unknown): string[] => (Array.isArray(x) ? x : []).slice(0, 5).map((y) => String(y).slice(0, 150));
    S.notes.unshift({
      id: Date.now(),
      d: day(),
      lab,
      score: r.score == null || isNaN(+r.score) ? null : Math.max(0, Math.min(100, Math.round(+r.score))),
      sum: String(r.summary || '').slice(0, 200),
      good: L(r.good),
      bad: L(r.bad),
      miss: L(r.miss),
      next: String(r.next || '').slice(0, 150),
    });
    S.notes = S.notes.slice(0, 40);
    save();
    render();
  } catch {
    ns.textContent = '採点できませんでした。画像が鮮明か確認して、もう一度お試しください';
  }
  inp.value = '';
}
function noteDel(id: number): void {
  S.notes = S.notes.filter((n) => n.id !== id);
  save();
  render();
}

/* ------------------------------------------------- weekly / monthly goal */

const wkKey = (): string => {
  const n = appNow(), // [app]
    x = new Date(n.getFullYear(), n.getMonth(), n.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return ymd(x);
};
const moKey = (): string => day().slice(0, 7);
const sm = (o?: Record<string, number>): number => Object.values(o || {}).reduce((a, b) => a + b, 0);
function perMin(kd: 'w' | 'm'): number {
  let s = 0;
  if (kd === 'w') {
    const a = wkKey().split('-').map(Number);
    for (let i = 0; i < 7; i++) s += sm(S.agg[ymd(new Date(a[0], a[1] - 1, a[2] + i))]);
  } else for (const d in S.agg) if (d.slice(0, 7) === moKey()) s += sm(S.agg[d]);
  return s;
}
function gcur(kd: 'w' | 'm'): PeriodGoal {
  const g = kd === 'w' ? S.gw : S.gm,
    k = kd === 'w' ? wkKey() : moKey();
  return g.k === k ? g : { k, h: g.h, t: '', done: false };
}
function gset(kd: 'w' | 'm', f: 'h' | 't' | 'done', v: string | boolean): void {
  const g = kd === 'w' ? S.gw : S.gm,
    k = kd === 'w' ? wkKey() : moKey();
  if (g.k !== k) {
    g.k = k;
    g.t = '';
    g.done = false;
  }
  if (f === 'h') g.h = Math.max(0, +v || 0);
  else if (f === 'done') g.done = !!v;
  else g.t = String(v);
  save();
  render();
}
const gr = (kd: 'w' | 'm'): number | null => {
  const g = gcur(kd);
  return g.h ? Math.min(100, Math.round((perMin(kd) / (g.h * 60)) * 100)) : null;
};
const vPG = (): string =>
  (['w', 'm'] as const)
    .map((kd) => {
      const g = gcur(kd),
        m = perMin(kd),
        r = gr(kd);
      return `<div style="padding:10px 0;border-top:1px solid var(--bd)"><div class="row sp"><b>${kd === 'w' ? '今週のめやす' : '今月のめやす'}</b><span class="mut">${kd === 'w' ? dl(wkKey()) + '（月）から' : day().slice(0, 4) + '年' + +day().slice(5, 7) + '月'}</span></div><label class="mut">勉強時間の目標（時間）<input type="number" min="0" step="0.5" value="${esc(g.h || '')}" onchange="gset('${kd}','h',this.value)"></label>${g.h ? `<div class="row sp" style="margin-top:6px"><span>${(m / 60).toFixed(1)} / ${g.h} 時間</span><b>${r}%</b></div><div class="bar"><i style="width:${r}%"></i></div>` : ''}<label class="mut" style="margin-top:8px;display:block">内容の目標（任意）<input value="${esc(g.t)}" placeholder="${kd === 'w' ? '例：過去問を1年分解く' : '例：第3章まで終える'}" onchange="gset('${kd}','t',this.value)"></label>${g.t ? `<label class="row" style="margin-top:6px"><input type="checkbox" ${g.done ? 'checked' : ''} onchange="gset('${kd}','done',this.checked)">達成した</label>` : ''}</div>`;
    })
    .join('');

/* ------------------------------------------------------------- mounting */

/** Publish what the inline onclick="…" attributes reference. */
function exposeGlobals(): void {
  exposeOn(window as unknown as Record<string, unknown>);
}
/** Publish the handler names on `w` (exported so jsdom tests can reach the handler global). */
export function exposeOn(w: Record<string, unknown>): void {
  Object.assign(w, {
    $, go, render, save, delT, addT, togF, openSug, gen, genImg, addQ, ans, chk, oR, qSetup, dn, setF, roll, start, finish,
    abortSess, tg, rm, addStep, addTodo, pMode, pTog, pNext, pRes, pSet, copySc, sugGo, sugNew, closePop, remF, remDel,
    remDay, remAdd, matAdd, matDel, spin, useW, calImport, calFile, kc, pdone, resched, chatSend, planGen, noteGo,
    noteDel, gset, selM, remGuide, addRem, tdqYes, tdqNo, doExport, doImport, rvSet,
    qReveal, cardShow, cardRate, sxSave, impRun, impFile, impDel,
    rtGo, lvUndo, boxAdd, boxDel, fcSet, refSave, refSkip, qk2, qk1, oneStop, quickPop, remTpl, remTplSet, cfSet, pbGuide,
    ambSet, wdSet, wrapShow, cardMake, cdSt,
    goNav, pgGo, rtCancel, hOpen, obNext, obCat, obDone, nextGo, hdSet, todoMove, yrOpen, yrSel, yrMon, yrCardMake, nxDone, backGo, exFeel, exNext,
  });
  // Mutable state objects are read (and `tab` assigned) from inline handlers.
  Object.defineProperty(w, 'S', { configurable: true, get: () => S });
  Object.defineProperty(w, 'D', { configurable: true, get: () => D });
  Object.defineProperty(w, 'Z', { configurable: true, get: () => Z });
  Object.defineProperty(w, 'W', { configurable: true, get: () => W });
  Object.defineProperty(w, 'tab', {
    configurable: true,
    get: () => tab,
    set: (v: TabId) => {
      tab = v;
    },
  });
}

let mounted = false;
/** Build the original page skeleton inside `root` and start the app. Safe to call twice. */
export function mountEngine(root: HTMLElement): void {
  if (mounted) return;
  mounted = true;
  S = loadState();
  fix();
  try {
    FIRED = JSON.parse(localStorage.getItem('sdf') || '{}');
  } catch {
    FIRED = {};
  }
  D = { mode: 'time', real: false, roll: false, res: '', n: Math.min(6, Math.max(1, S.dn || 1)), vals: null, fresh: false };
  tab = 'home'; // [app] home leads with the next step (it used to open the quiz when subjects were chosen)
  root.innerHTML =
    '<div id="sy" class="mut" style="text-align:right;padding-top:8px"></div><div id="main"></div><div id="toast"></div><nav><div id="nav"></div></nav>';
  exposeGlobals();
  void startSync();

  document.addEventListener(
    'pointerdown',
    () => {
      try {
        if (AudioCtx) {
          ac = ac || new AudioCtx();
          if (ac.state === 'suspended') void ac.resume();
        }
      } catch {
        /* ignore */
      }
      stopAlarm();
      silenceDueTimers(); // [app] stop the rest of a ringing notification series
    },
    { passive: true },
  );
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closePop();
  });
  setInterval(chkRem, 20000);
  setInterval(() => dueCheck(), 1000); // [app]
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      syncReview(); // [app] going to the background: refresh tomorrow's review notice
      void flushMirror(); // [app]
      focusHidden(); // [app]
      return;
    }
    focusVisible(); // [app]
    silenceDueTimers(); // [app]
    chkRem();
    launchPop(); // [app] the day or week may have changed while in the background
    snapDaily(); // [app]
  });
  let ty = 0;
  document.addEventListener('touchstart', (e) => (ty = e.touches[0].clientY), { passive: true });
  document.addEventListener('touchend', (e) => {
    if (tab === 'quiz' && Z.done && ty - e.changedTouches[0].clientY > 70) qSetup();
  });
  document.addEventListener('keydown', (e) => {
    if (tab === 'quiz' && Z.done && ['ArrowRight', 'ArrowDown'].includes(e.key) && !/INPUT|SELECT/.test((e.target as HTMLElement).tagName)) qSetup();
  });

  render();
  setTimeout(chkRem, 300);
  // [app] Re-arm timers restored from storage (a page reload drops web timeouts;
  // re-scheduling the native notification with the same id is harmless).
  syncPomoTimer();
  syncDiceTimer();
  syncRem();
  syncReview();
  installSquish();
  setTimeout(launchPop, 800); // [app] one pop: setup / weekly summary / today's material
  const localRaw = localStorage.getItem('sdt');
  void recoverState(localRaw).then(restoreFrom); // [app] WebKit lost the data: use the mirror
  setTimeout(snapDaily, 3000); // [app] daily snapshot in Files
  listenAppEvents(onAppLink, onNotificationTap); // [app]
  if (S.fr && S.fr.la !== undefined) focusVisible(); // [app] the app was closed while away
}

/** Test helper: the current state (read-only use). */
export const _state = (): AppState => S;
