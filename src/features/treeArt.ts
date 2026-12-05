/**
 * The growing tree (SVG). Pure: the same level and options always draw the same picture.
 *
 * - Lv.1–8 (index 0–7) change the shape: seed → sprout → sapling → branches → big tree → blossoms → world tree.
 * - From Lv.9 every level adds one small thing (flower, mushroom, bird…) at a fixed place,
 *   and every 10 levels the scenery grows (flower field, pond, fence, fireflies, rainbow, a second tree…).
 * - The sky behind it follows the clock (dawn / day / dusk / night) or is left out.
 *
 * Colors are written as hex (no CSS variables), so the same markup works on the home screen,
 * in the level-up overlay and inside the share-card image.
 */

export type Sky = 'day' | 'dawn' | 'dusk' | 'night' | 'none';
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export interface TreeOptions {
  /** weekly goal reached: fruit on the tree */
  fruit?: boolean;
  sky?: Sky;
  season?: Season;
  /** dark color scheme: a calmer day sky and darker grass */
  dark?: boolean;
}

/** Sky for a clock hour (the real time, not the app's 4:00 day boundary). */
export function skyAt(hour: number): Sky {
  if (hour >= 4 && hour < 6) return 'dawn';
  if (hour >= 6 && hour < 17) return 'day';
  if (hour >= 17 && hour < 19) return 'dusk';
  return 'night';
}

/** Season for a month index (0 = January). */
export function seasonAt(month: number): Season {
  if (month >= 2 && month <= 4) return 'spring';
  if (month >= 5 && month <= 7) return 'summer';
  if (month >= 8 && month <= 10) return 'autumn';
  return 'winter';
}

/** Levels whose shape is drawn; above this, ornaments are added instead. */
export const SHAPE_MAX = 7;
/** At most this many small ornaments are drawn (the rest is shown by the milestones). */
export const ORNAMENT_MAX = 12;
/** Above Lv.8 the crown keeps filling out: one more clump every 5 levels (up to Lv.38). */
const EXTRA_CLUMP_EVERY = 5;

const GROUND_Y = 162;
const HEIGHT = [0, 22, 40, 52, 64, 74, 80, 84];
const TRUNK_BASE = [0, 2.5, 7, 11, 14, 18, 20, 22];
const TRUNK_TOP = [0, 1.5, 3, 5, 6, 7, 7.5, 8];
const CROWN_SCALE = [0, 0, 0.45, 0.6, 0.72, 0.85, 0.92, 1];
const CROWN_COUNT = [0, 0, 3, 5, 6, 8, 9, 9];
/** Leaf clumps of the full crown: [dx, dy, r] around the crown center. */
const CLUMPS: [number, number, number][] = [
  [0, 0, 30], [-30, 10, 22], [30, 10, 22], [-14, -20, 22], [16, -22, 22],
  [-44, 24, 16], [44, 24, 16], [0, 18, 22], [-2, -36, 16],
];
/** Clumps added after Lv.8, widening and filling the crown. */
const MORE_CLUMPS: [number, number, number][] = [
  [-24, 32, 18], [24, 32, 18], [-56, 34, 14], [56, 34, 14], [-38, -8, 17], [38, -8, 17],
];
/** Low levels are drawn closer (seed and sprout are tiny otherwise). */
const ZOOM = [2.2, 1.9, 1.5, 1.25, 1.1, 1, 1, 1];
/** Clumps the branches reach for, by stage. */
const BRANCH_TO = [[], [], [], [2], [1, 2], [1, 2, 5], [1, 2, 5, 6], [1, 2, 5, 6]];

interface Palette {
  sky: [string, string];
  grass: [string, string];
  tuft: string;
  leafD: string;
  leaf: string;
  leafL: string;
  trunk: string;
  trunk2: string;
  flower: string;
}

const SKY: Record<Exclude<Sky, 'none'>, { light: [string, string]; dark: [string, string] }> = {
  day: { light: ['#8fd0f5', '#e3f4fc'], dark: ['#3d6a8f', '#7ba3bf'] },
  dawn: { light: ['#3a4a82', '#f6b58a'], dark: ['#2c3766', '#c98c6c'] },
  dusk: { light: ['#5560a0', '#f79a6b'], dark: ['#3e4678', '#c77a58'] },
  night: { light: ['#0d1b38', '#2b4372'], dark: ['#0b1730', '#24395f'] },
};

function palette(o: TreeOptions): Palette {
  const dark = !!o.dark,
    s = o.season || 'summer';
  const p: Palette = {
    sky: o.sky && o.sky !== 'none' ? SKY[o.sky][dark ? 'dark' : 'light'] : ['#000000', '#000000'],
    grass: dark ? ['#3f6b47', '#2c4d33'] : ['#a6da9c', '#6fb46f'],
    tuft: dark ? '#2a4a31' : '#5a9e5c',
    leafD: '#2b7a4b',
    leaf: '#46a86c',
    leafL: '#86d6a0',
    trunk: '#7a5230',
    trunk2: '#55371e',
    flower: '#f2a3bf',
  };
  if (s === 'spring') p.flower = '#f7b6cc';
  if (s === 'autumn') Object.assign(p, { leafD: '#b4462a', leaf: '#de7a35', leafL: '#f3b45a' });
  if (s === 'winter') Object.assign(p, { leafD: '#2f6a4e', leaf: '#4f8f6c', leafL: '#8cc0a2', grass: dark ? ['#7d8a91', '#5c6870'] : ['#f4f7fa', '#d5e0e8'], tuft: dark ? '#56636b' : '#b7c6d1' });
  return p;
}

/** Small deterministic random numbers (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f = (n: number): string => (Math.round(n * 10) / 10).toString();
/** Height of the hill surface at x. */
const hillY = (x: number): number => {
  const t = Math.min(1, Math.max(0, (x + 10) / 220));
  return 168 - 36 * t * (1 - t);
};

let seq = 0;

function skyLayer(sky: Sky, id: string, dec: number): string {
  if (sky === 'none') return '';
  let s = `<rect width="200" height="200" fill="url(#${id}s)"/>`;
  if (sky === 'day') {
    s += '<circle cx="36" cy="34" r="11" fill="#ffe38a"/><circle cx="36" cy="34" r="17" fill="#ffe38a" opacity=".25"/>';
    for (const [x, y, k] of [[148, 36, 1], [70, 64, 0.75], [178, 82, 0.6]] as const)
      s += `<g fill="#ffffff" opacity=".92"><circle cx="${x}" cy="${y}" r="${f(9 * k)}"/><circle cx="${f(x + 10 * k)}" cy="${f(y - 4 * k)}" r="${f(11 * k)}"/><circle cx="${f(x + 21 * k)}" cy="${y}" r="${f(8 * k)}"/><rect x="${x}" y="${y}" width="${f(21 * k)}" height="${f(8 * k)}"/></g>`;
    if (dec >= 6) s += '<g fill="none" stroke-width="3.2" opacity=".55"><path d="M10 150 A92 92 0 0 1 190 150" stroke="#e86b6b"/><path d="M14 150 A88 88 0 0 1 186 150" stroke="#f2c14e"/><path d="M18 150 A84 84 0 0 1 182 150" stroke="#6fbf73"/><path d="M22 150 A80 80 0 0 1 178 150" stroke="#5b9bd5"/></g>';
    return s;
  }
  if (sky === 'night' || sky === 'dawn') {
    const r = rng(7),
      n = sky === 'night' ? 18 : 6;
    for (let i = 0; i < n; i++) {
      const x = 8 + r() * 184,
        y = 8 + r() * 100,
        rad = 0.6 + r() * 0.7;
      s += `<circle${i % 3 === 0 ? ' class="tw"' : ''} cx="${f(x)}" cy="${f(y)}" r="${f(rad)}" fill="#ffffff" opacity="${sky === 'night' ? '.9' : '.5'}"/>`;
    }
  }
  if (sky === 'night') {
    s += `<circle cx="158" cy="40" r="12" fill="#f6efc8"/><circle cx="164" cy="35" r="11" fill="url(#${id}s)"/>`;
    if (dec >= 6) s += '<path d="M30 30 l26 10" stroke="#ffffff" stroke-width="1.4" stroke-linecap="round" opacity=".7"/>';
  }
  if (sky === 'dawn') s += '<circle cx="42" cy="160" r="15" fill="#ffd08a" opacity=".9"/>';
  if (sky === 'dusk') s += '<circle cx="164" cy="156" r="15" fill="#ffb36b" opacity=".9"/>';
  return s;
}

function ground(p: Palette, sky: Sky, id: string, stage: number): string {
  if (sky === 'none') return `<ellipse cx="100" cy="${GROUND_Y + 6}" rx="80" ry="12" fill="url(#${id}g)"/>`;
  let s = `<path d="M-10 168 Q100 132 210 168 L210 210 L-10 210 Z" fill="url(#${id}g)"/>`;
  for (const x of [28, 58, 140, 172]) {
    const y = hillY(x) + 6;
    s += `<path d="M${x} ${f(y)} l2 -6 l2 6 M${x + 3} ${f(y)} l3 -5" stroke="${p.tuft}" stroke-width="1.4" fill="none" stroke-linecap="round"/>`;
  }
  if (stage > 0) s += `<ellipse cx="100" cy="${GROUND_Y + 2}" rx="${16 + stage * 6}" ry="4" fill="#000000" opacity=".14"/>`;
  return s;
}

function trunk(stage: number, p: Palette, extra = 0): string {
  const h = HEIGHT[stage],
    wb = TRUNK_BASE[stage] / 2 + Math.min(extra, 40) * 0.08,
    wt = TRUNK_TOP[stage] / 2,
    yb = GROUND_Y,
    yt = yb - h,
    x = 100;
  if (stage === 1)
    return `<path d="M100 ${yb} C99 ${yb - 8} 101 ${yb - 14} 100 ${yt}" stroke="#4f9a5f" stroke-width="2.4" fill="none" stroke-linecap="round"/><ellipse cx="94" cy="${yt + 1}" rx="7" ry="3.6" fill="#5fb874" transform="rotate(-28 94 ${yt + 1})"/><ellipse cx="106" cy="${yt + 1}" rx="7" ry="3.6" fill="#8fd6a0" transform="rotate(28 106 ${yt + 1})"/>`;
  const fl = stage >= 3 ? 4 : 1.5;
  const body = `M${f(x - wb - fl)} ${yb} Q${f(x - wb)} ${yb - 3} ${f(x - wb)} ${yb - 9} C${f(x - wb)} ${f(yb - h * 0.5)} ${f(x - wt)} ${f(yt + h * 0.3)} ${f(x - wt)} ${yt} L${f(x + wt)} ${yt} C${f(x + wt)} ${f(yt + h * 0.3)} ${f(x + wb)} ${f(yb - h * 0.5)} ${f(x + wb)} ${yb - 9} Q${f(x + wb)} ${yb - 3} ${f(x + wb + fl)} ${yb} Z`;
  const shade = `M${f(x + wb * 0.15)} ${yb} C${f(x + wb * 0.15)} ${f(yb - h * 0.5)} ${f(x + wt * 0.1)} ${f(yt + h * 0.3)} ${f(x + wt * 0.1)} ${yt} L${f(x + wt)} ${yt} C${f(x + wt)} ${f(yt + h * 0.3)} ${f(x + wb)} ${f(yb - h * 0.5)} ${f(x + wb)} ${yb - 9} Q${f(x + wb)} ${yb - 3} ${f(x + wb + fl)} ${yb} Z`;
  return `<path d="${body}" fill="${p.trunk}"/><path d="${shade}" fill="${p.trunk2}" opacity=".55"/>`;
}

interface Clump {
  x: number;
  y: number;
  r: number;
}

function clumps(stage: number, extra: number): Clump[] {
  const k = CROWN_SCALE[stage],
    cy = GROUND_Y - HEIGHT[stage] - 8 * k,
    more = stage >= SHAPE_MAX ? MORE_CLUMPS.slice(0, Math.floor(extra / EXTRA_CLUMP_EVERY)) : [];
  return [...CLUMPS.slice(0, CROWN_COUNT[stage]), ...more].map(([dx, dy, r]) => ({ x: 100 + dx * k, y: cy + dy * k, r: r * k }));
}

function branches(stage: number, cs: Clump[], p: Palette): string {
  const h = HEIGHT[stage],
    yt = GROUND_Y - h,
    w = Math.max(2.5, TRUNK_TOP[stage] * 0.8);
  return BRANCH_TO[stage]
    .filter((i) => cs[i])
    .map((i, n) => {
      const c = cs[i],
        y0 = yt + h * 0.3 + n * 5;
      return `<path d="M100 ${f(y0)} Q${f((100 + c.x) / 2)} ${f(y0 - 2)} ${f(c.x)} ${f(c.y + c.r * 0.3)}" stroke="${p.trunk}" stroke-width="${f(w)}" fill="none" stroke-linecap="round"/>`;
    })
    .join('');
}

function crown(cs: Clump[], p: Palette, winter: boolean): string {
  let s = '';
  for (const c of cs) s += `<circle cx="${f(c.x + c.r * 0.1)}" cy="${f(c.y + c.r * 0.14)}" r="${f(c.r)}" fill="${p.leafD}"/>`;
  for (const c of cs) s += `<circle cx="${f(c.x)}" cy="${f(c.y)}" r="${f(c.r * 0.9)}" fill="${p.leaf}"/>`;
  for (const c of cs) s += `<circle cx="${f(c.x - c.r * 0.28)}" cy="${f(c.y - c.r * 0.3)}" r="${f(c.r * 0.5)}" fill="${p.leafL}" opacity=".85"/>`;
  if (winter) for (const c of cs) if (c.r > 8) s += `<ellipse cx="${f(c.x - c.r * 0.1)}" cy="${f(c.y - c.r * 0.72)}" rx="${f(c.r * 0.55)}" ry="${f(c.r * 0.2)}" fill="#ffffff" opacity=".95"/>`;
  return s;
}

/** Points inside the crown, the same for the same seed. */
function crownPoints(cs: Clump[], n: number, seed: number): [number, number][] {
  const r = rng(seed),
    out: [number, number][] = [];
  for (let i = 0; i < n && cs.length; i++) {
    const c = cs[Math.floor(r() * cs.length)],
      a = r() * Math.PI * 2,
      d = Math.sqrt(r()) * c.r * 0.75;
    out.push([c.x + Math.cos(a) * d, c.y + Math.sin(a) * d]);
  }
  return out;
}

const flower = (x: number, y: number, c: string, r = 2.6): string =>
  `<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${c}"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.38)}" fill="#fff3b0"/>`;

const FLOWER_COLORS = ['#f2a3bf', '#f6d365', '#b6a4f0', '#ffffff', '#f28b6b'];

/** Places on the ground for ornaments, spread left and right of the trunk: [x, depth below the hill line]. */
const GROUND_SLOTS: [number, number][] = [[62, 9], [136, 10], [74, 20], [124, 20], [52, 15], [112, 26]];

/** A small thing drawn around (0, 0) at 1.6x, so it still reads at phone size. */
function bit(kind: number, i: number): string {
  if (kind === 0) return `<path d="M0 0 v-6" stroke="#4f9a5f" stroke-width="1.1"/>${flower(0, -6.5, FLOWER_COLORS[i % FLOWER_COLORS.length], 2.6)}`;
  if (kind === 1) return '<rect x="-1.3" y="-4" width="2.6" height="4.5" fill="#f3ead8"/><path d="M-5 -3.6 A5 4.4 0 0 1 5 -3.6 Z" fill="#d9483b"/><circle cx="-1.6" cy="-5.6" r=".9" fill="#ffffff"/><circle cx="1.8" cy="-5.2" r=".8" fill="#ffffff"/>';
  if (kind === 2) {
    const c = i % 2 ? '#e07a3c' : '#5a7fd6';
    return `<ellipse cx="0" cy="0" rx="4.2" ry="3.1" fill="${c}"/><circle cx="3.6" cy="-2.3" r="2.3" fill="${c}"/><circle cx="4.2" cy="-2.7" r=".55" fill="#1b1f1c"/><path d="M5.7 -2.3 l2.2 .6 l-2.2 .6Z" fill="#f2c14e"/>`;
  }
  if (kind === 3) return '<ellipse cx="0" cy="0" rx="4.8" ry="3.4" fill="#f5f1ea"/><circle cx="3.6" cy="-2.4" r="2.4" fill="#f5f1ea"/><ellipse cx="3" cy="-5.6" rx=".9" ry="2.4" fill="#f5f1ea"/><ellipse cx="4.6" cy="-5.4" rx=".9" ry="2.3" fill="#f5f1ea"/><circle cx="4.6" cy="-2.6" r=".5" fill="#1b1f1c"/>';
  if (kind === 4) {
    const c = FLOWER_COLORS[i % FLOWER_COLORS.length];
    return `<ellipse cx="-2.6" cy="0" rx="2.8" ry="2" fill="${c}" transform="rotate(-25 -2.6 0)"/><ellipse cx="2.6" cy="0" rx="2.8" ry="2" fill="${c}" transform="rotate(25 2.6 0)"/><rect x="-.45" y="-2.2" width=".9" height="4.4" fill="#3b2f1e"/>`;
  }
  return '<ellipse cx="0" cy="2" rx="5.4" ry="2.8" fill="#8a5a2b"/><circle cx="-1.6" cy="0" r="1.5" fill="#e9f1f7"/><circle cx="1.6" cy="0" r="1.5" fill="#e9f1f7"/>';
}

/** Ornament i (one per level above Lv.8): flower, mushroom, bird, rabbit, butterfly, nest, in that order. */
function ornament(i: number, cs: Clump[]): { inCrown: boolean; svg: string } {
  const kind = i % 6,
    at = (x: number, y: number, b: string): string => `<g transform="translate(${f(x)} ${f(y)}) scale(1.6)">${b}</g>`;
  if (kind === 2 || kind === 5) {
    // on the crown's edge, so it is not hidden in the leaves (and it sways with them)
    const c = cs[(i * 3 + 1) % cs.length],
      a = -Math.PI / 2 + (i % 2 ? 0.9 : -0.9);
    return { inCrown: true, svg: at(c.x + Math.cos(a) * c.r * 0.8, c.y + Math.sin(a) * c.r * 0.8, bit(kind, i)) };
  }
  if (kind === 4) {
    const left = i % 2 === 0;
    return { inCrown: false, svg: at(left ? 22 + (i % 3) * 6 : 178 - (i % 3) * 6, 96 + (i % 4) * 10, bit(kind, i)) };
  }
  const n = Math.floor(i / 6) * 3 + [0, 1, 0, 2][kind],
    [x, d] = GROUND_SLOTS[n % GROUND_SLOTS.length];
  return { inCrown: false, svg: at(x, hillY(x) + d, bit(kind === 3 ? 3 : kind, i)) };
}

/** Scenery added every 10 levels above Lv.8 (dec = 1, 2, …). */
function milestones(dec: number, sky: Sky, p: Palette): string {
  let s = '';
  if (dec >= 1)
    for (let i = 0; i < 10; i++) {
      const x = 14 + i * 19 + (i % 2) * 4;
      if (x > 84 && x < 116) continue;
      s += flower(x, hillY(x) + 22 + (i % 3) * 3, FLOWER_COLORS[i % FLOWER_COLORS.length], 2);
    }
  if (dec >= 2) s += '<ellipse cx="40" cy="186" rx="24" ry="6.5" fill="#6fb7e0"/><ellipse cx="34" cy="184.5" rx="9" ry="1.6" fill="#ffffff" opacity=".6"/>';
  if (dec >= 3) {
    s += '<g stroke="#a7784a" stroke-width="2" stroke-linecap="round">';
    for (const x of [148, 160, 172, 184]) s += `<path d="M${x} ${f(hillY(x) + 12)} v-11"/>`;
    s += `<path d="M146 ${f(hillY(146) + 5)} L186 ${f(hillY(186) + 5)}"/></g>`;
  }
  if (dec >= 4) s += `<rect x="54" y="${f(hillY(60) + 2)}" width="16" height="3" fill="#a7784a"/><rect x="56" y="${f(hillY(60) + 5)}" width="2" height="4" fill="#7a5230"/><rect x="66" y="${f(hillY(60) + 5)}" width="2" height="4" fill="#7a5230"/>`;
  if (dec >= 5) {
    const r = rng(77);
    for (let i = 0; i < 8; i++) {
      const x = 30 + r() * 140,
        y = 70 + r() * 80;
      s += sky === 'night' || sky === 'dusk' ? `<circle class="tw" cx="${f(x)}" cy="${f(y)}" r="1.6" fill="#fff6a8"/>` : `<circle cx="${f(x)}" cy="${f(y)}" r="1.1" fill="#ffffff" opacity=".8"/>`;
    }
  }
  if (dec >= 7) {
    // a young tree on the left of the hill
    s += `<rect x="25" y="${f(hillY(27) - 18)}" width="4" height="20" fill="${p.trunk}"/><circle cx="27" cy="${f(hillY(27) - 24)}" r="10" fill="${p.leafD}"/><circle cx="26" cy="${f(hillY(27) - 25)}" r="9" fill="${p.leaf}"/><circle cx="23.5" cy="${f(hillY(27) - 28)}" r="4.5" fill="${p.leafL}" opacity=".85"/>`;
  }
  return s;
}

const sparkle = (x: number, y: number, r: number): string =>
  `<path class="tw" d="M${f(x)} ${f(y - r)} L${f(x + r * 0.28)} ${f(y - r * 0.28)} L${f(x + r)} ${f(y)} L${f(x + r * 0.28)} ${f(y + r * 0.28)} L${f(x)} ${f(y + r)} L${f(x - r * 0.28)} ${f(y + r * 0.28)} L${f(x - r)} ${f(y)} L${f(x - r * 0.28)} ${f(y - r * 0.28)} Z" fill="#f6cf5a"/>`;

function fruits(cs: Clump[], autumn: boolean): string {
  const c = autumn ? '#c8102e' : '#e0533d';
  return [0, 1, 2, 3, 4]
    .map((i) => {
      const k = cs[(i * 2 + 1) % cs.length],
        a = (i * 2.4) % (Math.PI * 2),
        x = k.x + Math.cos(a) * k.r * 0.45,
        y = k.y + Math.sin(a) * k.r * 0.45 + 2;
      return `<g class="fruit"><path d="M${f(x)} ${f(y - 5)} q1.2 -2.4 3.6 -2.4" stroke="#55371e" stroke-width="1.2" fill="none"/><circle cx="${f(x)}" cy="${f(y)}" r="5.4" fill="${c}" stroke="#7a1f14" stroke-width=".9"/><circle cx="${f(x - 1.8)}" cy="${f(y - 1.8)}" r="1.6" fill="#ffffff" opacity=".75"/></g>`;
    })
    .join('');
}

/** The tree for a level index (0 = Lv.1). */
export function treeSvg(level: number, o: TreeOptions = {}): string {
  const L = Math.max(0, Math.floor(level)),
    stage = Math.min(L, SHAPE_MAX),
    extra = Math.max(0, L - SHAPE_MAX),
    dec = Math.floor(extra / 10),
    sky = o.sky || 'none',
    season = o.season || 'summer',
    p = palette({ ...o, sky, season }),
    id = `tr${++seq}`;
  const cs = clumps(stage, extra),
    z = ZOOM[stage],
    orn = [...Array(Math.min(extra, ORNAMENT_MAX))].map((_, i) => ornament(i, cs));
  let s = `<svg viewBox="0 0 200 200" class="tree" role="img" aria-label="成長した木（Lv.${L + 1}）"><defs><clipPath id="${id}c"><rect width="200" height="200" rx="${sky === 'none' ? 0 : 26}"/></clipPath><linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="200" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${p.sky[0]}"/><stop offset="1" stop-color="${p.sky[1]}"/></linearGradient><linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.grass[0]}"/><stop offset="1" stop-color="${p.grass[1]}"/></linearGradient><radialGradient id="${id}h"><stop offset="0" stop-color="#f6cf5a" stop-opacity=".5"/><stop offset="1" stop-color="#f6cf5a" stop-opacity="0"/></radialGradient></defs><g clip-path="url(#${id}c)">`;
  s += skyLayer(sky, id, dec);
  s += z === 1 ? '' : `<g transform="translate(100 ${GROUND_Y}) scale(${z}) translate(-100 -${GROUND_Y})">`;
  s += ground(p, sky, id, stage);
  s += milestones(dec, sky, p);
  if (stage === 0) {
    s += `<ellipse cx="100" cy="${GROUND_Y + 1}" rx="16" ry="5" fill="#8a6a45"/><ellipse cx="100" cy="${GROUND_Y - 3}" rx="8" ry="6" fill="#8a5a2b"/><ellipse cx="97.5" cy="${GROUND_Y - 5}" rx="2.6" ry="1.6" fill="#c9935a"/>`;
  } else {
    if (stage >= SHAPE_MAX) s += `<circle cx="100" cy="${f(cs[0].y)}" r="78" fill="url(#${id}h)"/>`;
    s += trunk(stage, p, extra);
    s += `<g class="tree-crown">${branches(stage, cs, p)}${crown(cs, p, season === 'winter')}`;
    const blossoms = stage >= 6 ? 12 : season === 'spring' && stage >= 3 ? 7 : 0;
    s += crownPoints(cs, blossoms, 3)
      .map(([x, y]) => flower(x, y, p.flower))
      .join('');
    if (o.fruit && stage >= 2) s += fruits(cs, season === 'autumn');
    s += orn.filter((x) => x.inCrown).map((x) => x.svg).join('');
    if (stage >= SHAPE_MAX) {
      s += sparkle(100, cs[0].y - 52, 5);
      if (dec >= 9) s += crownPoints(cs, 8, 99).map(([x, y]) => sparkle(x, y, 3)).join('');
    }
    s += '</g>';
  }
  s += orn.filter((x) => !x.inCrown).map((x) => x.svg).join('');
  return s + (z === 1 ? '' : '</g>') + '</g></svg>';
}
