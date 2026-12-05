/**
 * 「年度の木」: one tree per school year (April to March), drawn from the daily minutes (S.dm).
 * Pure: everything is computed from the saved records, so past years can be drawn too.
 *
 * - 12 branches, one per month (April at the bottom, March at the top).
 * - One leaf per study day; longer days give bigger leaves. Leaf colors follow that month's season.
 * - A blossom on days with a focus run that never left the app (from the recent logs).
 * - Fruit for each week whose study-day goal was reached.
 * - Days without study are simply empty: nothing withers.
 *
 * Day keys are app days (4:00 boundary, features/day.ts), so 1 April 0:00–3:59 still belongs to March.
 */
import { seasonAt } from './treeArt';

/** The school year starts in April. */
export const YEAR_START_MONTH = 4;

/** School year (年度) of an app-day key 'YYYY-MM-DD': April 2026 – March 2027 is 2026. */
export function fiscalYear(dayKey: string): number {
  const y = Number(dayKey.slice(0, 4)),
    m = Number(dayKey.slice(5, 7));
  return m >= YEAR_START_MONTH ? y : y - 1;
}

/** Month slot within the school year: 0 = April … 11 = March. */
export const monthSlot = (dayKey: string): number => (Number(dayKey.slice(5, 7)) - YEAR_START_MONTH + 12) % 12;
/** Calendar month name for a slot. */
export const monthLabel = (slot: number): string => `${((slot + YEAR_START_MONTH - 1) % 12) + 1}月`;

const inYear = (dayKey: string, fy: number): boolean => /^\d{4}-\d{2}-\d{2}$/.test(dayKey) && fiscalYear(dayKey) === fy;

export interface YearStats {
  /** days with any study */
  days: number;
  /** minutes in total */
  total: number;
  /** minutes per month slot (0 = April) */
  months: number[];
  /** the month slot with the most minutes, or null */
  best: number | null;
}

export function yearStats(dm: Record<string, number>, fy: number): YearStats {
  const months = Array<number>(12).fill(0);
  let days = 0,
    total = 0;
  for (const [k, v] of Object.entries(dm)) {
    if (!(v > 0) || !inYear(k, fy)) continue;
    days++;
    total += v;
    months[monthSlot(k)] += v;
  }
  const max = Math.max(...months);
  return { days, total, months, best: max > 0 ? months.indexOf(max) : null };
}

/** School years that have any study, newest first (the current one is always included). */
export function yearsWithData(dm: Record<string, number>, current: number): number[] {
  const ys = new Set<number>([current]);
  for (const [k, v] of Object.entries(dm)) if (v > 0 && /^\d{4}-\d{2}-\d{2}$/.test(k)) ys.add(fiscalYear(k));
  return [...ys].sort((a, b) => b - a);
}

/** Subject minutes summed over the school year, largest first. */
export function yearSubjects(agg: Record<string, Record<string, number>>, fy: number): [string, number][] {
  const sum: Record<string, number> = {};
  for (const [k, o] of Object.entries(agg)) if (inYear(k, fy)) for (const [s, m] of Object.entries(o || {})) sum[s] = (sum[s] || 0) + (m || 0);
  return Object.entries(sum).sort((a, b) => b[1] - a[1]);
}

const pad = (n: number): string => String(n).padStart(2, '0');
const key = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Monday keys of every week that starts within the school year (up to `until`, inclusive). */
export function yearMondays(fy: number, until?: string): string[] {
  const d = new Date(fy, YEAR_START_MONTH - 1, 1);
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7)); // first Monday on or after 1 April
  const out: string[] = [];
  while (fiscalYear(key(d)) === fy && (!until || key(d) <= until)) {
    out.push(key(d));
    d.setDate(d.getDate() + 7);
  }
  return out;
}

export interface YearTreeOptions {
  /** days that had a focus run without leaving the app (a blossom each) */
  flowers?: string[];
  /** Monday keys of weeks whose goal was reached (a fruit each) */
  fruitWeeks?: string[];
  /** today's app day: months after it are drawn as faint, not-yet-grown branches */
  today?: string;
  dark?: boolean;
}

const f = (n: number): string => (Math.round(n * 10) / 10).toString();
const GROUND = 182;
/** The trunk stops just above the top (March) branch. */
const TOP = 166 - 11 * 10.4 - 6;
const LEAF_COLORS: Record<ReturnType<typeof seasonAt>, string> = { spring: '#8fcf8a', summer: '#4f9e68', autumn: '#df9a4c', winter: '#7fa696' };

interface Branch {
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
}
/** Branch of a month slot: alternating sides, longer near the bottom. */
function branchOf(slot: number): Branch {
  const side = slot % 2 ? 1 : -1,
    y0 = 166 - slot * 10.4,
    len = 52 * Math.sin((Math.PI * (slot + 1)) / 13) + 10, // a round crown, not a cone
    x1 = 100 + side * len,
    y1 = y0 - 14 - len * 0.18;
  return { x0: 100, y0, cx: 100 + side * len * 0.55, cy: y0 + 2, x1, y1 };
}
/** Point and direction at t (0–1) on a branch's curve. */
function along(b: Branch, t: number): { x: number; y: number; a: number } {
  const u = 1 - t,
    x = u * u * b.x0 + 2 * u * t * b.cx + t * t * b.x1,
    y = u * u * b.y0 + 2 * u * t * b.cy + t * t * b.y1,
    dx = 2 * u * (b.cx - b.x0) + 2 * t * (b.x1 - b.cx),
    dy = 2 * u * (b.cy - b.y0) + 2 * t * (b.y1 - b.cy);
  return { x, y, a: Math.atan2(dy, dx) };
}
/** One pointed leaf as a path segment. */
function leaf(x: number, y: number, a: number, len: number): string {
  const ux = Math.cos(a),
    uy = Math.sin(a),
    w = len * 0.42,
    mx = x + ux * len * 0.5,
    my = y + uy * len * 0.5;
  return `M${f(x)} ${f(y)}Q${f(mx - uy * w)} ${f(my + ux * w)} ${f(x + ux * len)} ${f(y + uy * len)}Q${f(mx + uy * w)} ${f(my - ux * w)} ${f(x)} ${f(y)}Z`;
}
/** Where the i-th of n study days of a month sits: spread evenly along the branch, so rest days leave no gap. */
function daySpot(slot: number, i: number, n: number): { x: number; y: number; a: number; up: boolean } {
  const span = Math.min(0.78, 0.2 + n * 0.03); // a few leaves stay near the trunk, a full month reaches the tip
  return { ...along(branchOf(slot), 0.18 + (span * (i + 0.5)) / n), up: i % 2 === 0 };
}

let seq = 0;

/** The school-year tree (viewBox 200×200, same size rules as the level tree). */
export function yearTreeSvg(dm: Record<string, number>, fy: number, o: YearTreeOptions = {}): string {
  const id = `yt${++seq}`,
    dark = !!o.dark,
    bg: [string, string] = dark ? ['#1f2b36', '#2b3a44'] : ['#eef5ef', '#f8faf5'],
    ground: [string, string] = dark ? ['#3d5243', '#33473a'] : ['#d6e8c8', '#bcd7ac'],
    lastSlot = o.today && fiscalYear(o.today) === fy ? monthSlot(o.today) : o.today && o.today < `${fy}-04-01` ? -1 : 11;
  let s = `<svg viewBox="0 0 200 200" class="tree yeartree" role="img" aria-label="${fy}年度の木"><defs><clipPath id="${id}c"><rect width="200" height="200" rx="24"/></clipPath><linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></linearGradient></defs><g clip-path="url(#${id}c)"><rect width="200" height="200" fill="url(#${id}b)"/><path d="M0 ${GROUND} Q100 ${GROUND - 8} 200 ${GROUND} V200 H0 Z" fill="${ground[0]}"/><path d="M0 ${GROUND + 10} Q100 ${GROUND + 4} 200 ${GROUND + 10} V200 H0 Z" fill="${ground[1]}"/>`;
  // trunk
  s += `<path d="M93 ${GROUND - 2} Q95 ${GROUND - 8} 95.5 ${GROUND - 16} L98.5 ${TOP} L101.5 ${TOP} L104.5 ${GROUND - 16} Q105 ${GROUND - 8} 107 ${GROUND - 2} Z" fill="#8b6b52"/><path d="M100 ${GROUND - 2} L100.4 ${TOP} L101.5 ${TOP} L104.5 ${GROUND - 16} Q105 ${GROUND - 8} 107 ${GROUND - 2} Z" fill="#6a4f3c"/>`;
  // branches: grown months in bark color; the months still ahead are only short faint buds
  for (let m = 0; m < 12; m++) {
    const b = branchOf(m),
      grown = m <= lastSlot,
      e = grown ? b : { ...b, cx: b.x0 + (b.cx - b.x0) * 0.3, cy: b.y0 + (b.cy - b.y0) * 0.3, x1: b.x0 + (b.x1 - b.x0) * 0.25, y1: b.y0 + (b.y1 - b.y0) * 0.25 };
    s += `<path d="M${f(e.x0)} ${f(e.y0)} Q${f(e.cx)} ${f(e.cy)} ${f(e.x1)} ${f(e.y1)}" stroke="${grown ? '#8b6b52' : dark ? '#ffffff' : '#000000'}" stroke-opacity="${grown ? 1 : 0.15}" stroke-width="${f(3.2 - m * 0.12)}" fill="none" stroke-linecap="round"/>`;
  }
  // leaves, grouped into one path per season color
  const groups: Record<string, string> = {};
  const days = Object.entries(dm)
    .filter(([k, v]) => v > 0 && inYear(k, fy))
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const spot: Record<string, ReturnType<typeof daySpot>> = {},
    count = Array<number>(12).fill(0),
    nth = Array<number>(12).fill(0);
  for (const [k] of days) count[monthSlot(k)]++;
  for (const [k] of days) spot[k] = daySpot(monthSlot(k), nth[monthSlot(k)]++, count[monthSlot(k)]);
  for (const [k, v] of days) {
    const p = spot[k],
      len = v < 30 ? 5 : v < 90 ? 7 : 9,
      a = p.a + (p.up ? -1 : 1) * (Math.PI / 3),
      c = LEAF_COLORS[seasonAt(Number(k.slice(5, 7)) - 1)];
    groups[c] = (groups[c] || '') + leaf(p.x, p.y, a, len);
  }
  for (const [c, d] of Object.entries(groups)) s += `<path d="${d}" fill="${c}"/>`;
  // blossoms on days with a focus run that never left the app
  for (const k of [...new Set(o.flowers || [])].filter((k) => spot[k])) {
    const p = spot[k],
      a = p.a + (p.up ? -1 : 1) * (Math.PI / 3),
      x = p.x + Math.cos(a) * 7,
      y = p.y + Math.sin(a) * 7;
    s += `<circle cx="${f(x)}" cy="${f(y)}" r="2.4" fill="#f4b6c8"/><circle cx="${f(x)}" cy="${f(y)}" r=".9" fill="#fff4c4"/>`;
  }
  // fruit for weeks that reached the goal, hanging under that month's branch
  const perMonth: Record<number, number> = {};
  for (const w of (o.fruitWeeks || []).filter((w) => inYear(w, fy))) {
    const m = monthSlot(w),
      n = (perMonth[m] = (perMonth[m] || 0) + 1),
      p = along(branchOf(m), Math.min(0.95, 0.3 + n * 0.17));
    s += `<circle cx="${f(p.x)}" cy="${f(p.y + 4.5)}" r="2.8" fill="#e2574c"/><circle cx="${f(p.x - 0.8)}" cy="${f(p.y + 3.7)}" r=".8" fill="#ffffff" opacity=".6"/>`;
  }
  return s + '</g></svg>';
}
