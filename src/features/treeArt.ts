/**
 * The growing tree (SVG), drawn as flat cut paper: one crown shape in three tones, no outlines.
 * Pure: the same level and options always draw the same picture.
 *
 * Rules that keep it calm (see CLAUDE.md):
 * - the tree is the only hero; besides it at most two small things (fruit group + one mark);
 * - season, time of day and dark mode change colors, not the number of things;
 * - Lv.1–8 change the shape; from Lv.18 one "mark" is shown per 10 levels (it replaces the last one),
 *   and the crown's light side warms at Lv.50 and Lv.100.
 *
 * Colors are hex (no CSS variables) so the share card can draw the same markup as an image.
 */

export type Sky = 'day' | 'dawn' | 'dusk' | 'night' | 'none';
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export interface TreeOptions {
  /** weekly goal reached: the blossoms turn into fruit */
  fruit?: boolean;
  sky?: Sky;
  season?: Season;
  /** dark color scheme: a darker sky and ground */
  dark?: boolean;
  /** leaves collected by focusing without leaving the app: shown as small yellow leaves (up to LEAF_MAX) */
  leaves?: number;
}

/** At most this many collected leaves are drawn, so the crown never gets busy. */
export const LEAF_MAX = 12;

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

/** Levels whose shape is drawn; above this the shape stays and one mark per 10 levels is shown. */
export const SHAPE_MAX = 7;
/** Marks shown after Lv.8, one at a time (index = floor((level - 7) / 10)). */
export const MARKS = ['', '花の株', '小鳥', 'ちょう', '小さな木', 'ブランコ', 'うさぎ', '灯り', '二羽の小鳥', '金色の葉'] as const;

/** Ground line (the horizon sits about 20% above the bottom). */
export const GROUND_Y = 160;

interface Stage {
  h: number; // trunk height
  wb: number; // trunk width at the root
  wt: number; // trunk width at the top
  rx: number; // crown radius x
  ry: number; // crown radius y
  k: number; // bumps on the crown's edge
  branches: number; // visible branches (half hidden by the crown)
}
const STAGES: Stage[] = [
  { h: 0, wb: 0, wt: 0, rx: 0, ry: 0, k: 0, branches: 0 },
  { h: 0, wb: 0, wt: 0, rx: 0, ry: 0, k: 0, branches: 0 },
  { h: 30, wb: 5, wt: 3, rx: 18, ry: 16, k: 4, branches: 0 },
  { h: 40, wb: 8, wt: 4, rx: 28, ry: 24, k: 5, branches: 0 },
  { h: 48, wb: 11, wt: 5, rx: 38, ry: 31, k: 5, branches: 1 },
  { h: 54, wb: 14, wt: 6, rx: 48, ry: 38, k: 6, branches: 2 },
  { h: 58, wb: 16, wt: 6.5, rx: 56, ry: 43, k: 7, branches: 2 },
  { h: 60, wb: 18, wt: 7, rx: 62, ry: 47, k: 7, branches: 2 },
];
/** Seed and sprout are tiny: they are drawn closer. */
const ZOOM = [2, 1.8, 1.3, 1.1, 1, 1, 1, 1];

interface Leaves {
  light: string;
  mid: string;
  dark: string;
}
const LEAVES: Record<Season, Leaves> = {
  spring: { light: '#b8dca6', mid: '#74b67e', dark: '#3f8a58' },
  summer: { light: '#9fcf9f', mid: '#5fa874', dark: '#2a7d4f' },
  autumn: { light: '#f0c27a', mid: '#d98b4a', dark: '#a85a32' },
  winter: { light: '#b7d1c4', mid: '#7fa696', dark: '#4d7566' },
};
const TRUNK = '#8b6b52';
const TRUNK_SHADE = '#6a4f3c';
const BLOSSOM = '#f4b6c8';
const FRUIT: Record<Season, string> = { spring: '#e2574c', summer: '#e2574c', autumn: '#c8402f', winter: '#d9483b' };

const SKY: Record<Exclude<Sky, 'none'>, { light: [string, string]; dark: [string, string] }> = {
  day: { light: ['#b9dcf0', '#eef6f1'], dark: ['#2f4a5c', '#3e5866'] },
  dawn: { light: ['#c9cbe6', '#f7dcc8'], dark: ['#36385a', '#6b5a5e'] },
  dusk: { light: ['#d9c4dc', '#f8d2b4'], dark: ['#3e3450', '#6e5048'] },
  night: { light: ['#1f2b36', '#2d3c46'], dark: ['#1a2530', '#27343e'] },
};
function groundColors(season: Season, dark: boolean, sky: Sky): [string, string] {
  if (season === 'winter') return dark || sky === 'night' ? ['#5d6a72', '#4e5a62'] : ['#eef3f6', '#dbe5ec'];
  if (dark || sky === 'night') return ['#3d5243', '#33473a'];
  return season === 'autumn' ? ['#e2e2b4', '#c9d096'] : ['#cfe5bb', '#a9cf95'];
}

const f = (n: number): string => (Math.round(n * 10) / 10).toString();

/** Mix two hex colors (t = 0 → a, 1 → b). */
function mix(a: string, b: string, t: number): string {
  const ch = (h: string, i: number): number => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return '#' + [0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t).toString(16).padStart(2, '0')).join('');
}

/**
 * A soft closed shape: an ellipse whose edge rises and falls k times, smoothed into curves.
 * The second wave keeps the bumps from looking machine-even.
 */
export function blobPath(cx: number, cy: number, rx: number, ry: number, k: number, amp = 0.05, phase = 0.4): string {
  const n = Math.max(12, k * 4),
    pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2,
      wave = 1 + amp * Math.cos(k * a + phase) + amp * 0.45 * Math.cos((k + 2) * a + phase * 2.3),
      flat = Math.sin(a) > 0 ? 0.9 : 1; // a slightly flatter underside
    pts.push([cx + Math.cos(a) * rx * wave, cy + Math.sin(a) * ry * wave * flat]);
  }
  // Catmull-Rom → cubic Bézier, closed
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n],
      p1 = pts[i],
      p2 = pts[(i + 1) % n],
      p3 = pts[(i + 2) % n];
    d += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d + 'Z';
}

let seq = 0;

/** A flat cloud: a rounded bar with one soft bump. */
const cloud = (x: number, y: number, w: number, h: number, o: number): string =>
  `<g fill="#ffffff" opacity="${o}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}"/><circle cx="${f(x + w * 0.42)}" cy="${y}" r="${f(h * 0.75)}"/></g>`;

function skyLayer(sky: Sky, id: string): string {
  if (sky === 'none') return '';
  let s = `<rect width="200" height="200" fill="url(#${id}s)"/>`;
  if (sky === 'day')
    s +=
      '<circle cx="30" cy="28" r="15" fill="#fffbea" opacity=".6"/><circle cx="30" cy="28" r="9" fill="#f9d77e"/>' +
      cloud(128, 24, 30, 8, 0.9) +
      cloud(160, 40, 24, 7, 0.75);
  if (sky === 'dawn') s += `<circle cx="34" cy="${GROUND_Y - 10}" r="26" fill="#fde6c4" opacity=".55"/><circle cx="34" cy="${GROUND_Y - 10}" r="10" fill="#f9d29a"/>`;
  if (sky === 'dusk') s += `<circle cx="166" cy="${GROUND_Y - 10}" r="26" fill="#fbd6bd" opacity=".55"/><circle cx="166" cy="${GROUND_Y - 10}" r="10" fill="#f6b38a"/>`;
  if (sky === 'night') {
    s += `<circle cx="166" cy="30" r="9" fill="#f1ead0"/><circle cx="171" cy="26" r="8" fill="url(#${id}s)"/>`;
    const stars: [number, number, number][] = [[22, 22, 1.2], [46, 44, 0.8], [30, 76, 0.8], [62, 16, 0.8], [138, 18, 1.2], [182, 62, 0.8], [176, 96, 1.1], [18, 112, 0.8]];
    stars.forEach(([x, y, r], i) => (s += `<circle${i % 3 === 0 ? ' class="tw"' : ''} cx="${x}" cy="${y}" r="${r}" fill="#ffffff" opacity=".85"/>`));
  }
  return s;
}

function ground(id: string, sky: Sky, stage: number, far: string): string {
  if (sky === 'none') return `<ellipse cx="100" cy="${GROUND_Y + 4}" rx="76" ry="9" fill="url(#${id}g)"/>`;
  const G = GROUND_Y;
  // a far hill, half transparent so it takes the sky's color (depth without more things)
  let s = `<path d="M0 ${G - 12} C30 ${G - 30} 62 ${G - 24} 88 ${G - 14} C120 ${G - 2} 150 ${G - 30} 200 ${G - 20} V${G} H0 Z" fill="${far}" opacity=".55"/>`;
  s += `<path d="M0 ${G} Q100 ${G - 10} 200 ${G} V200 H0 Z" fill="url(#${id}g)"/>`;
  if (stage > 0) {
    const w = 10 + stage * 7;
    s += `<ellipse cx="100" cy="${G - 3.5}" rx="${w}" ry="2.6" fill="#000000" opacity=".1"/>`; // lies on the hill (its top is G-5)
  }
  return s;
}

function trunk(st: Stage): string {
  const G = GROUND_Y,
    yt = G - st.h,
    b = st.wb / 2,
    t = st.wt / 2;
  const body = `M${f(100 - b - 4)} ${G - 4} Q${f(100 - b)} ${G - 7} ${f(100 - b)} ${G - 12} L${f(100 - t)} ${yt} L${f(100 + t)} ${yt} L${f(100 + b)} ${G - 12} Q${f(100 + b)} ${G - 7} ${f(100 + b + 4)} ${G - 4} Z`;
  const shade = `M100 ${G - 4} L${f(100 + t * 0.15)} ${yt} L${f(100 + t)} ${yt} L${f(100 + b)} ${G - 12} Q${f(100 + b)} ${G - 7} ${f(100 + b + 4)} ${G - 4} Z`;
  return `<path d="${body}" fill="${TRUNK}"/><path d="${shade}" fill="${TRUNK_SHADE}"/><rect x="${f(100 - t - 2)}" y="${yt}" width="${f(t * 2 + 4)}" height="${f(st.h * 0.22)}" fill="#000000" opacity=".16"/>`;
}

function crownCenter(st: Stage): [number, number] {
  return [100, GROUND_Y - st.h - st.ry * 0.55];
}

function branches(st: Stage): string {
  const [, cy] = crownCenter(st),
    y0 = GROUND_Y - st.h * 0.65,
    w = Math.max(2, st.wt * 0.75);
  return [-1, 1]
    .slice(0, st.branches)
    .map((side) => `<path d="M100 ${f(y0)} Q${f(100 + side * st.rx * 0.2)} ${f(y0 - 6)} ${f(100 + side * st.rx * 0.5)} ${f(cy + st.ry * 0.3)}" stroke="${TRUNK}" stroke-width="${f(w)}" fill="none" stroke-linecap="round"/>`)
    .join('');
}

/**
 * Leaf clumps (dx, dy relative to the crown radii, r relative to rx), drawn back (top) to front (bottom).
 * They merge into one soft silhouette; each clump is lit from the top left, so the crown has volume
 * without outlines.
 */
const CLUMPS: Record<number, [number, number, number][]> = {
  2: [[0, -0.3, 0.6], [-0.42, 0.2, 0.5], [0.42, 0.22, 0.5]],
  3: [[0, -0.42, 0.55], [-0.46, 0.02, 0.5], [0.46, 0.04, 0.5], [0, 0.3, 0.5]],
  4: [[0, -0.46, 0.5], [-0.5, -0.12, 0.45], [0.5, -0.1, 0.45], [-0.25, 0.28, 0.48], [0.28, 0.3, 0.46]],
  5: [[0, -0.46, 0.5], [-0.5, -0.2, 0.45], [0.5, -0.2, 0.45], [-0.62, 0.22, 0.38], [0.62, 0.22, 0.38], [-0.22, 0.26, 0.48], [0.25, 0.28, 0.46]],
};
const clumpsOf = (stage: number): [number, number, number][] => CLUMPS[Math.min(5, Math.max(2, stage))];

/** gold: the topmost clump's highlight at Lv.100 (only one, so it reads as a glow, not a stain) */
function crown(st: Stage, stage: number, c: Leaves, highlight: string, winter: boolean, gold: string): string {
  const [cx, cy] = crownCenter(st),
    sq = 0.92; // clumps are a little wider than tall
  const list = clumpsOf(stage);
  // the silhouette first (all clumps in shade), then each clump's lit part in order back to front:
  // a front clump's shade edge falls over the clump behind it, which separates the clumps softly
  let s = list.map(([dx, dy, rr], i) => `<path d="${blobPath(cx + dx * st.rx, cy + dy * st.ry, rr * st.rx, rr * st.rx * sq, 5, 0.035, i * 1.3)}" fill="${c.dark}"/>`).join('');
  // the shade a front clump casts on the one behind: between dark and mid, so the seams never read as outlines
  const seam = mix(c.dark, c.mid, 0.5);
  let lit = 0;
  list.forEach(([dx, dy, rr], i) => {
    const x = cx + dx * st.rx,
      y = cy + dy * st.ry,
      r = rr * st.rx,
      top = dy < 0;
    // lower clumps repeat their shade so it covers the lit clumps behind them
    if (i >= 3) s += `<path d="${blobPath(x, y, r, r * sq, 5, 0.035, i * 1.3)}" fill="${seam}"/>`;
    // the lit part, shifted toward the light (stays inside the clump, so a crescent of shade remains)
    s += `<path d="${blobPath(x - r * 0.07, y - r * 0.09, r * 0.88, r * 0.88 * sq, 5, 0.035, i * 1.3 + 0.5)}" fill="${c.mid}"/>`;
    // a soft highlight only on the upper clumps, where the light falls
    // a soft highlight on the two upper clumps only, where the light falls
    if (top && lit++ < 2) s += `<path d="${blobPath(x - r * 0.3, y - r * 0.36, r * 0.42, r * 0.34, 3, 0.06, i)}" fill="${i === 0 && gold ? gold : highlight}" opacity="${i === 0 && gold ? 1 : 0.6}"/>`;
    if (winter && top && i < 3) s += `<path d="M${f(x - r * 0.62)} ${f(y - r * 0.5)} Q${f(x - r * 0.1)} ${f(y - r * 1.02)} ${f(x + r * 0.5)} ${f(y - r * 0.58)} Q${f(x + r * 0.2)} ${f(y - r * 0.5)} ${f(x)} ${f(y - r * 0.56)} Q${f(x - r * 0.3)} ${f(y - r * 0.44)} ${f(x - r * 0.62)} ${f(y - r * 0.5)} Z" fill="#fbfdff" opacity=".92"/>`;
  });
  return s;
}

/** Spots on the crown for collected leaves: spread over the clumps, the first ones in the most visible places. */
const LEAF_SPOTS: [number, number, number][] = [
  [-0.3, -0.5, -40], [0.38, -0.36, 30], [-0.62, 0.02, -70], [0.66, 0.08, 60], [0.05, -0.12, -10], [-0.28, 0.36, 200],
  [0.3, 0.42, 160], [-0.05, -0.75, 10], [0.6, -0.5, 45], [-0.68, -0.38, -50], [0.12, 0.5, 180], [-0.5, 0.44, 210],
];
function collected(st: Stage, n: number, color: string): string {
  const [cx, cy] = crownCenter(st),
    k = Math.min(1.2, st.rx / 50);
  let d = '';
  for (const [dx, dy, deg] of LEAF_SPOTS.slice(0, n)) {
    const x = cx + dx * st.rx,
      y = cy + dy * st.ry,
      a = (deg * Math.PI) / 180,
      len = 9 * k,
      ux = Math.sin(a),
      uy = -Math.cos(a),
      w = len * 0.45;
    d += `M${f(x)} ${f(y)}Q${f(x + ux * len * 0.5 - uy * w)} ${f(y + uy * len * 0.5 + ux * w)} ${f(x + ux * len)} ${f(y + uy * len)}Q${f(x + ux * len * 0.5 + uy * w)} ${f(y + uy * len * 0.5 - ux * w)} ${f(x)} ${f(y)}Z`;
  }
  return d ? `<path class="tree-leaf" d="${d}" fill="${color}"/>` : '';
}

/** Small round things in the crown (blossoms or fruit): fixed places, at most three so the crown stays calm. */
const SPOTS: [number, number][] = [[-0.45, 0.12], [0.22, -0.28], [0.52, 0.22], [-0.12, 0.46], [-0.18, -0.52]];
function spots(st: Stage, draw: (x: number, y: number, r: number) => string): string {
  const [cx, cy] = crownCenter(st),
    r = Math.min(1, st.rx / 30); // smaller crowns get smaller and fewer spots
  return SPOTS.slice(0, st.rx < 30 ? 2 : 3)
    .map(([dx, dy]) => draw(cx + dx * st.rx, cy + dy * st.ry, r))
    .join('');
}
const blossom = (x: number, y: number, k: number): string => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(2.8 * k)}" fill="${BLOSSOM}"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(1.1 * k)}" fill="#fff4c4"/>`;

const bird = (x: number, y: number, c: string, flip = false): string =>
  `<g transform="translate(${x} ${y})${flip ? ' scale(-1 1)' : ''}"><ellipse cx="0" cy="0" rx="5" ry="3.8" fill="${c}"/><circle cx="4" cy="-3" r="2.8" fill="${c}"/><circle cx="4.8" cy="-3.5" r=".7" fill="#22302a"/><path d="M6.6 -3 l2.6 .7 l-2.6 .7 Z" fill="#e7b65a"/></g>`;

/** Draw a mark 1.5× around its anchor point (marks are small at phone size). */
const big = (x: number, y: number, inner: string): string => `<g transform="translate(${f(x)} ${f(y)}) scale(1.5) translate(${f(-x)} ${f(-y)})">${inner}</g>`;

/** The one mark shown for this decade above Lv.8 (it replaces the previous one). Placed beside the crown, on the ground. */
function mark(m: number, st: Stage, night: boolean): string {
  const G = GROUND_Y,
    [, cy] = crownCenter(st),
    L = Math.max(30, 100 - st.rx - 10), // left of the crown
    R = Math.min(170, 100 + st.rx + 6); // right of the crown
  switch (m) {
    case 1:
      return big(L, G, [[L - 6, G + 1], [L, G - 1], [L + 6, G + 2]].map(([x, y], i) => `<path d="M${x} ${y} v-7" stroke="#5d9b62" stroke-width="1.6"/><circle cx="${x}" cy="${y - 8}" r="3.4" fill="${['#f4b6c8', '#f6d58a', '#f4b6c8'][i]}"/><circle cx="${x}" cy="${y - 8}" r="1.1" fill="#fff4c4"/>`).join(''));
    case 2:
      return big(R, G - 3, bird(R, G - 3, '#6b8fc9'));
    case 3:
      return big(L, cy + 10, `<g transform="translate(${f(L)} ${f(cy + 10)})"><ellipse cx="-3.4" cy="0" rx="3.8" ry="2.6" fill="#f2a5a0" transform="rotate(-20 -3.4 0)"/><ellipse cx="3.4" cy="0" rx="3.8" ry="2.6" fill="#f2a5a0" transform="rotate(20 3.4 0)"/><rect x="-.6" y="-3" width="1.2" height="6" rx=".6" fill="#5b4636"/></g>`);
    case 4:
      return big(R, G, `<rect x="${f(R - 2)}" y="${G - 14}" width="4" height="14" rx="1" fill="${TRUNK}"/><circle cx="${f(R)}" cy="${G - 20}" r="9" fill="#5fa874"/><circle cx="${f(R - 3)}" cy="${G - 23}" r="4.5" fill="#9fcf9f"/>`);
    case 5: {
      const top = cy + st.ry * 0.55;
      return `<path d="M68 ${f(top)} V${G - 16} M84 ${f(top)} V${G - 16}" stroke="#6a4f3c" stroke-width="1.4"/><rect x="64" y="${G - 17}" width="24" height="5" rx="2.5" fill="${TRUNK}"/>`;
    }
    case 6:
      return big(L, G, `<g transform="translate(${f(L)} ${G})"><ellipse cx="0" cy="-3" rx="6" ry="4.2" fill="#f5f1ea"/><circle cx="4.6" cy="-6" r="3" fill="#f5f1ea"/><ellipse cx="3.8" cy="-10" rx="1.1" ry="3" fill="#f5f1ea"/><ellipse cx="5.8" cy="-9.8" rx="1.1" ry="2.8" fill="#f5f1ea"/><circle cx="5.6" cy="-6.2" r=".6" fill="#22302a"/></g>`);
    case 7:
      return big(R, G, `<rect x="${f(R - 1)}" y="${G - 22}" width="2" height="22" fill="#5b4636"/><rect x="${f(R - 5)}" y="${G - 30}" width="10" height="9" rx="2" fill="${night ? '#ffe7a3' : '#f3e2b5'}"/>${night ? `<circle cx="${f(R)}" cy="${G - 25}" r="12" fill="#ffe7a3" opacity=".25"/>` : ''}`);
    case 8:
      return big(R - 6, G - 3, bird(R - 12, G - 3, '#6b8fc9') + bird(R, G - 2, '#e39a62', true));
    default:
      return '';
  }
}

/** The tree for a level index (0 = Lv.1). */
export function treeSvg(level: number, o: TreeOptions = {}): string {
  const L = Math.max(0, Math.floor(level)),
    stage = Math.min(L, SHAPE_MAX),
    m = L > SHAPE_MAX ? Math.min(MARKS.length - 1, Math.floor((L - SHAPE_MAX) / 10)) : 0,
    grow = 1 + Math.min(0.2, 0.03 * m), // after Lv.8 the crown still widens a little each decade
    st = { ...STAGES[stage], rx: STAGES[stage].rx * grow, ry: STAGES[stage].ry * (1 + (grow - 1) * 0.6) },
    sky = o.sky || 'none',
    season = o.season || 'summer',
    dark = !!o.dark,
    night = sky === 'night',
    // at night the leaves are a quarter darker, so the tree sits in the scene instead of glowing
    leaves = night ? { light: mix(LEAVES[season].light, '#1a2530', 0.25), mid: mix(LEAVES[season].mid, '#1a2530', 0.25), dark: mix(LEAVES[season].dark, '#1a2530', 0.25) } : LEAVES[season],
    // the light side warms at Lv.50 and turns golden at Lv.100 (and with the last mark)
    // the light side warms at Lv.50; at Lv.100 (and with the last mark) the top clump turns golden
    gold = L >= 99 || m === 9 ? '#f2cf72' : '',
    highlight = season === 'winter' ? '#e4ece8' : L >= 49 ? (season === 'autumn' ? '#f7d68e' : '#b8db92') : leaves.light,
    skyC = sky === 'none' ? SKY.day.light : SKY[sky][dark ? 'dark' : 'light'],
    gr = groundColors(season, dark, sky),
    // small trees show fewer collected leaves so the crown stays calm
    lf = Math.min(stage >= 5 ? LEAF_MAX : stage, Math.max(0, Math.floor(o.leaves || 0))),
    id = `tr${++seq}`,
    z = ZOOM[stage];
  let s = `<svg viewBox="0 0 200 200" class="tree" role="img" aria-label="成長した木（Lv.${L + 1}）"><defs><clipPath id="${id}c"><rect width="200" height="200" rx="${sky === 'none' ? 0 : 24}"/></clipPath><linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="200" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${skyC[0]}"/><stop offset="1" stop-color="${skyC[1]}"/></linearGradient><linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${gr[0]}"/><stop offset="1" stop-color="${gr[1]}"/></linearGradient></defs><g clip-path="url(#${id}c)">`;
  s += skyLayer(sky, id);
  if (z !== 1) s += `<g transform="translate(100 ${GROUND_Y}) scale(${z}) translate(-100 -${GROUND_Y})">`;
  // the far hill's color: night and dark are deep, otherwise a lighter version of the season's ground
  s += ground(id, sky, stage, sky === 'night' ? '#2c3d3a' : dark ? '#3a4f45' : season === 'winter' ? '#dfe8ee' : season === 'autumn' ? '#d8d6a6' : '#b4d4b0');
  if (stage === 0) {
    s += `<ellipse cx="100" cy="${GROUND_Y - 1}" rx="14" ry="4.5" fill="#b89a76"/><ellipse cx="100" cy="${GROUND_Y - 4}" rx="6" ry="4.5" fill="#8a5a2b"/><ellipse cx="98" cy="${GROUND_Y - 5.5}" rx="2" ry="1.2" fill="#a9774a"/>`;
  } else if (stage === 1) {
    const top = GROUND_Y - 22;
    s += `<g class="tree-body"><g class="tree-crown"><path d="M100 ${GROUND_Y - 2} C99 ${GROUND_Y - 10} 101 ${top + 8} 100 ${top}" stroke="#5d9b62" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M100 ${top} Q92 ${top - 7} 86 ${top - 2} Q93 ${top + 4} 100 ${top} Z" fill="#8cc98f"/><path d="M100 ${top} Q108 ${top - 7} 114 ${top - 2} Q107 ${top + 4} 100 ${top} Z" fill="#5fa874"/></g></g>`;
  } else {
    s += `<g class="tree-body">${trunk(st)}<g class="tree-crown">${branches(st)}${crown(st, stage, leaves, highlight, season === 'winter', gold)}${collected(st, lf, '#ffe27a')}`;
    // blossoms from 花の大樹 (or in spring); when the weekly goal is reached they become fruit
    if (o.fruit) s += spots(st, (x, y, k) => `<g class="fruit"><circle cx="${f(x)}" cy="${f(y)}" r="${f(4.6 * k)}" fill="${FRUIT[season]}"/><circle cx="${f(x - 1.5 * k)}" cy="${f(y - 1.5 * k)}" r="${f(1.3 * k)}" fill="#ffffff" opacity=".6"/></g>`);
    else if ((stage >= 6 && season !== 'winter') || (season === 'spring' && stage >= 3)) s += spots(st, blossom);
    s += '</g></g>';
  }
  s += mark(m, st, sky === 'night');
  if (z !== 1) s += '</g>';
  return s + '</g></svg>';
}
