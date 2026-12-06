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
  /** leaves collected by focusing without leaving the app: small yellow leaves; every LEAF_MAX of them ripen into a golden fruit */
  leaves?: number;
  /** [app] drawn edge to edge (home): square corners instead of the rounded card */
  edge?: boolean;
}

/** At most this many collected leaves are drawn, so the crown never gets busy. */
export const LEAF_MAX = 12;
/** Golden fruit hanging under the crown: one per LEAF_MAX collected leaves, at most this many. */
export const GOLD_MAX = 5;

/**
 * How collected leaves show on a tree: every LEAF_MAX leaves ripen into one golden fruit and the crown
 * starts over, so the yellow never covers the tree. Past GOLD_MAX fruit the leaves stay at LEAF_MAX.
 * Small trees show fewer (stage = growth stage 0–7; no crown at 0–1).
 */
export function leafShow(n: number, stage: number): { leaves: number; gold: number } {
  const all = Math.max(0, Math.floor(n || 0)),
    big = stage >= 5,
    gold = Math.min(big ? GOLD_MAX : stage >= 3 ? 2 : 0, Math.floor(all / LEAF_MAX)),
    rest = Math.min(LEAF_MAX, all - gold * LEAF_MAX);
  return { leaves: stage < 2 ? 0 : Math.min(big ? LEAF_MAX : stage, rest), gold };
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

/** Levels whose shape is drawn; above this the shape stays and one more mark per 10 levels joins the scene. */
export const SHAPE_MAX = 7;
/** Marks gathered after Lv.8, one more every 10 levels (all marks up to floor((level - 7) / 10) are shown). */
export const MARKS = ['', '花の株', '小鳥', 'ちょう', '遠くの若木', 'ブランコ', 'うさぎ', 'ランタン', '小鳥のつがい', '金色の葉'] as const;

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

/** Sky colors: top / middle / horizon (light scheme). Everything else in the background is mixed from these. */
const SKY: Record<Exclude<Sky, 'none'>, [string, string, string]> = {
  dawn: ['#8f9cc9', '#d6c2da', '#fbe2c6'],
  day: ['#8cc4e6', '#c3e1f1', '#eef6f1'],
  dusk: ['#6e68a4', '#d79fb0', '#f8c890'],
  night: ['#111b29', '#1c2b3b', '#2c3f4e'],
};
/** Each season tints the lower sky a little (haze, clear blue, amber, grey blue). */
const SEASON_TINT: Record<Season, string> = { spring: '#f6d7e0', summer: '#bfe3f2', autumn: '#f2d3a6', winter: '#dfe7ef' };
function skyColors(sky: Exclude<Sky, 'none'>, season: Season, dark: boolean): [string, string, string] {
  let [t, m, h] = SKY[sky];
  if (sky !== 'night') {
    m = mix(m, SEASON_TINT[season], 0.15);
    h = mix(h, SEASON_TINT[season], 0.15);
    if (dark) [t, m, h] = [t, m, h].map((c) => mix(c, '#16202a', 0.55)) as [string, string, string];
  }
  return [t, m, h];
}
function groundColors(season: Season, dark: boolean, sky: Sky): [string, string] {
  if (season === 'winter') return dark || sky === 'night' ? ['#6b7a90', '#566477'] : ['#eef3f6', '#dbe5ec'];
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

/**
 * Background unlocked by level (level index L): the reward is seeing farther, not more things.
 * Lv.10 more stars + shooting stars, Lv.20 far mountains, Lv.30 the Milky Way (day: a thin high cloud),
 * Lv.40 a moon halo / light rays at dawn and dusk, Lv.50 a warmer glow, Lv.60 a seasonal sky.
 */
export const SKY_UNLOCKS = [9, 19, 29, 39, 49, 59] as const;
const [U_STARS, U_FAR, U_MILKY, U_HALO, U_WARM, U_SEASON] = SKY_UNLOCKS;

interface Scene {
  sky: Exclude<Sky, 'none'>;
  season: Season;
  dark: boolean;
  L: number;
  c: [string, string, string];
  id: string;
}

/** Stars: the first 8 always, 3 more (one bright) from Lv.10. Kept away from the moon. */
const STARS: [number, number, number][] = [[64, 16, 0.8], [96, 10, 0.9], [138, 18, 1.2], [182, 34, 0.8], [178, 92, 1.1], [16, 64, 0.8], [62, 52, 0.7], [150, 60, 0.8], [118, 30, 1.6], [190, 120, 0.8], [12, 104, 0.7]];

function skyLayer(sc: Scene): string {
  const { sky, season, dark, L, c, id } = sc,
    G = GROUND_Y;
  let s = `<rect width="200" height="200" fill="url(#${id}s)"/>`;
  // a soft glow over the horizon, where the light comes from
  s += `<ellipse cx="100" cy="${G - 8}" rx="120" ry="28" fill="${c[2]}" opacity="${L >= U_WARM ? 0.45 : 0.35}"/>`;
  if (sky === 'night') {
    if (L >= U_MILKY) {
      // the Milky Way: two faint bands across the sky (the crown hides the middle)
      // a blurred band with a fine dust of stars (no hard edges)
      const k = season === 'summer' && L >= U_SEASON ? 1.4 : 1;
      s += `<filter id="${id}b" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="7"/></filter><g filter="url(#${id}b)" opacity="${(0.16 * k).toFixed(2)}"><path d="M-10 92 Q90 52 212 6" stroke="#c9d4f0" stroke-width="30" fill="none"/><path d="M-10 92 Q90 52 212 6" stroke="${L >= U_WARM ? '#f3d9b0' : '#e8ecf8'}" stroke-width="12" fill="none"/></g>`;
      for (let i = 0; i < 24; i++) {
        const t = (i * 0.618) % 1,
          x = -6 + t * 214,
          y = 92 - t * 86 + Math.sin(i * 2.3) * 7; // along the band, a little scattered
        s += `<circle cx="${f(x)}" cy="${f(y)}" r="${i % 4 ? 0.45 : 0.75}" fill="#ffffff" opacity=".55"/>`;
      }
    }
    if (season === 'winter' && L >= U_SEASON)
      s += `<linearGradient id="${id}a" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7fe0b4"/><stop offset="1" stop-color="#7fb8e0"/></linearGradient><path d="M60 70 C96 42 128 72 160 46 C178 32 196 46 206 38 L206 56 C190 66 176 54 160 66 C128 92 96 64 60 86 Z" fill="url(#${id}a)" opacity=".3"/><path d="M90 50 C118 30 142 52 170 30 C186 20 200 28 206 24 L206 34 C192 40 182 34 170 42 C142 62 118 42 90 62 Z" fill="url(#${id}a)" opacity=".2"/>`;
    STARS.slice(0, L >= U_STARS ? 11 : 8).forEach(([x, y, r], i) => (s += `<circle${i % 3 === 0 ? ' class="tw"' : ''} cx="${x}" cy="${y}" r="${r}" fill="#ffffff" opacity=".85"/>`));
    // the moon, top left like the light on the crown
    if (L >= U_HALO) {
      const r = season === 'spring' && L >= U_SEASON ? 24 : 18; // a soft halo: two faint rings, not a flat disc
      s += `<circle cx="36" cy="30" r="${r}" fill="#f1ead0" opacity=".05"/><circle cx="36" cy="30" r="${r * 0.7}" fill="#f1ead0" opacity=".07"/>`;
    }
    s += `<mask id="${id}n"><rect width="200" height="200" fill="#ffffff"/><circle cx="41" cy="26" r="8" fill="#000000"/></mask><circle cx="36" cy="30" r="9" fill="#f1ead0" mask="url(#${id}n)"/>`;
    // shooting stars (only on the live home tree: invisible until the animation runs)
    if (L >= U_STARS) {
      s += `<linearGradient id="${id}m" x1="168" y1="18" x2="148" y2="31" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>`;
      s += `<path class="ss${L >= U_HALO ? ' ss-often' : ''}" d="M168 18 L148 31" stroke="url(#${id}m)" stroke-width="1.1" stroke-linecap="round" opacity="0"/>`;
      if (season === 'autumn' && L >= U_SEASON) s += `<g transform="translate(-30 14)"><path class="ss ss-2" d="M168 18 L148 31" stroke="url(#${id}m)" stroke-width="1" stroke-linecap="round" opacity="0"/></g>`;
    }
    return s;
  }
  if (sky === 'day') {
    s += `<circle cx="30" cy="28" r="19" fill="#fff3c4" opacity="${dark ? 0.06 : 0.14}"/><circle cx="30" cy="28" r="13.5" fill="#fff3c4" opacity="${dark ? 0.15 : 0.3}"/><circle cx="30" cy="28" r="9" fill="#f9d77e"/>`;
    if (L >= U_MILKY) s += `<ellipse cx="118" cy="54" rx="30" ry="1.6" fill="#ffffff" opacity=".35"/><ellipse cx="134" cy="58" rx="18" ry="1.2" fill="#ffffff" opacity=".3"/>`;
    const o = season === 'winter' ? 0.7 : 0.9;
    s += cloud(128, 24, 30, 8, o) + cloud(160, 40, 24, 7, o * 0.83);
    return s;
  }
  // dawn and dusk: a low sun on the left, so the light agrees with the lit side of the crown
  const [x, y, core, glow] = sky === 'dawn' ? [36, G - 14, '#fff1d6', '#fde6c4'] : [40, G - 8, '#f6a86a', '#fbd6bd'];
  if (L >= U_HALO) [-0.5, -0.25, 0].forEach((a) => (s += `<path d="M${x} ${y} L${f(x + 220 * Math.cos(a - 0.12))} ${f(y + 220 * Math.sin(a - 0.12))} L${f(x + 220 * Math.cos(a))} ${f(y + 220 * Math.sin(a))} Z" fill="${c[2]}" opacity=".08"/>`));
  s += `<circle cx="${x}" cy="${y}" r="30" fill="${glow}" opacity=".5"/><circle cx="${x}" cy="${y}" r="10" fill="${core}"/>`;
  return s;
}

/** Distance: far mountains (from Lv.20), a haze, the middle hill, then the near ground. Farther = closer to the sky color. */
function landscape(sc: Scene | null, id: string, stage: number, gr: [string, string]): string {
  const G = GROUND_Y;
  if (!sc) return `<ellipse cx="100" cy="${G + 4}" rx="76" ry="9" fill="url(#${id}g)"/>`;
  const { sky, season, L, c } = sc,
    night = sky === 'night';
  let s = '';
  if (L >= U_FAR) {
    const far = night ? mix(c[2], '#0f1a20', 0.45) : sc.dark ? '#4a5868' : mix(mix(c[2], gr[0], 0.3), c[0], 0.12);
    s += `<path d="M0 ${G - 22} Q20 ${G - 46} 38 ${G - 48} Q66 ${G - 48} 100 ${G - 32} Q132 ${G - 46} 158 ${G - 44} Q182 ${G - 42} 200 ${G - 26} V${G} H0 Z" fill="${far}"/>`;
    if (season === 'winter' && !night) s += `<path d="M24 ${G - 44} Q38 ${G - 50} 52 ${G - 46} Q44 ${G - 43} 38 ${G - 45} Q31 ${G - 42} 24 ${G - 44} Z M146 ${G - 43} Q158 ${G - 46} 170 ${G - 43} Q163 ${G - 41} 158 ${G - 42} Q152 ${G - 40} 146 ${G - 43} Z" fill="#f4f7fa"/>`;
  }
  s += `<linearGradient id="${id}h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c[2]}" stop-opacity="0"/><stop offset="1" stop-color="${c[2]}" stop-opacity=".45"/></linearGradient><rect x="0" y="${G - 28}" width="200" height="28" fill="url(#${id}h)"/>`;
  const mid = night ? '#22332e' : sc.dark ? '#3f5048' : mix(c[2], gr[0], 0.55);
  s += `<path d="M0 ${G - 12} C30 ${G - 30} 62 ${G - 24} 88 ${G - 14} C120 ${G - 2} 150 ${G - 30} 200 ${G - 20} V${G} H0 Z" fill="${mid}" stroke="${c[2]}" stroke-width=".8" stroke-opacity="${night ? 0.25 : 0.5}"/>`;
  s += `<path d="M0 ${G} Q100 ${G - 10} 200 ${G} V200 H0 Z" fill="url(#${id}g)"/>`;
  s += groundDetail(sc, stage);
  if (stage > 0) s += `<ellipse cx="100" cy="${G - 3.5}" rx="${10 + stage * 7}" ry="2.6" fill="#000000" opacity=".1"/>`; // lies on the hill
  return s;
}

/** Ground accents in the colors of the ground itself (value changes only, no new hues). */
interface GroundTones {
  edge: string;
  front: string;
  path: string;
  tuft: string;
  stone: [string, string];
  dot: string;
}
function groundTones(season: Season, dim: boolean): GroundTones {
  if (season === 'winter')
    return dim
      ? { edge: '#dde6f0', front: '#4d5a6c', path: '', tuft: '#8a8170', stone: ['#c9d4e3', '#56647a'], dot: '#465264' }
      : { edge: '#ffffff', front: '#c9d5e1', path: '', tuft: '#b8a98a', stone: ['#ffffff', '#c9d4e3'], dot: '#b9c6d4' };
  if (dim) return { edge: '#5a7360', front: '#2c3d33', path: '#475a49', tuft: '#2b3f33', stone: ['#55645b', '#26332c'], dot: '#23332a' };
  if (season === 'autumn') return { edge: '#f3efcc', front: '#aeb487', path: '#ece2bd', tuft: '#b3ad72', stone: ['#e4e4d8', '#959c99'], dot: '#9da57a' };
  return { edge: '#eaf2d0', front: '#93b68c', path: '#ebe2c2', tuft: '#86b878', stone: ['#e3e7df', '#8f9aa8'], dot: '#82a67c' };
}
const tuft = (x: number, y: number, c: string): string =>
  `<path d="M${x} ${y} l1.2 -4.2 l1 3 l1.2 -5 l1 5 l1.1 -3.4 l1 4.6 Z" fill="${c}"/>`;
const stone = (x: number, y: number, r: number, [top, shade]: [string, string]): string =>
  `<ellipse cx="${f(x + 0.6)}" cy="${f(y + 0.7)}" rx="${r}" ry="${f(r * 0.55)}" fill="${shade}"/><ellipse cx="${x}" cy="${y}" rx="${r}" ry="${f(r * 0.5)}" fill="${top}"/>`;
/**
 * The near ground, like stacked paper: a lit top edge (brighter on the left, where the light comes from), a darker
 * strip in front, and a few grouped accents that arrive as the tree grows: tufts (Lv.4), stones (Lv.5), a path to
 * the tree (Lv.6), then one step per sky unlock: stepping stones and specks (Lv.20), a small pond (Lv.40), a warm
 * edge (Lv.50), more seasonal ground (Lv.60). Accents stay out of the props' spots (flowers x 22–51, rabbit
 * x 114–134, birds x 140–180 above y 166) and below the hill, so nothing overlaps at any level.
 */
function groundDetail(sc: Scene, stage: number): string {
  const G = GROUND_Y,
    { sky, season, L, id } = sc,
    dim = sky === 'night' || sc.dark,
    t = groundTones(season, dim),
    edge = !dim && L >= U_WARM ? mix(t.edge, '#fff6dc', 0.45) : t.edge;
  let s = `<linearGradient id="${id}e" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${edge}" stop-opacity=".95"/><stop offset="1" stop-color="${edge}" stop-opacity=".3"/></linearGradient>`;
  s += `<path d="M0 ${G} Q100 ${G - 10} 200 ${G} L200 ${G + 1.6} Q100 ${G - 8} 0 ${G + 2.2} Z" fill="url(#${id}e)"/>`;
  s += `<path d="M0 186 Q50 180 110 184 T200 182 V200 H0 Z" fill="${t.front}"/>`;
  if (stage >= 3) s += tuft(8, 172, t.tuft) + tuft(186, 177, t.tuft) + (stage >= 4 ? tuft(106, 181, t.tuft) : '');
  if (stage >= 4) s += stone(58, 176, 3.4, t.stone) + stone(152, 181, 2.8, t.stone);
  // a path from the tree toward the viewer (not on snow)
  if (stage >= 5 && t.path) {
    s += `<path d="M97 163 Q93 176 72 189 Q62 196 59 200 H83 Q87 191 100 178 Q105 170 103 163 Z" fill="${t.path}"/>`;
    if (L >= U_FAR) s += [[96.5, 171, 2.2], [86, 182, 2.8], [74, 193, 3.4]].map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${f(r * 0.45)}" fill="${t.stone[0]}"/>`).join('');
  }
  if (L >= U_FAR)
    s += [[30, 193], [34, 196], [38, 192], [128, 191], [133, 195], [170, 194]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".7" fill="${t.dot}"/>`).join('');
  if (L >= U_HALO) {
    // a small pond (ice in winter) that mirrors the sky
    const water = season === 'winter' ? (dim ? '#8796ab' : '#dfe9f2') : dim ? '#2a3a4e' : mix(sc.c[1], '#ffffff', 0.15);
    s += `<ellipse cx="184" cy="187" rx="12" ry="3" fill="${water}"/><ellipse cx="180" cy="186.2" rx="6" ry=".6" fill="#ffffff" opacity="${dim ? 0.25 : 0.6}"/>`;
  }
  if (!dim && stage >= 5) {
    const full = L >= U_SEASON;
    if (season === 'autumn')
      s += [[8, 190, '#e0a35a', -20], [14, 195, '#c9773f', 25], [118, 188, '#d9b04a', 10], ...(full ? [[124, 194, '#e0a35a', -30], [20, 192, '#d9b04a', 40]] : [])]
        .map(([x, y, c, r]) => `<ellipse cx="${x}" cy="${y}" rx="2.2" ry="1" fill="${c}" transform="rotate(${r} ${x} ${y})"/>`)
        .join('');
    if (season === 'spring')
      s += [[64, 184], [116, 190], [142, 196], ...(full ? [[12, 182], [160, 190]] : [])].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".9" fill="#f4c6cf"/>`).join('');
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

/** Where golden fruit hang: along the crown's lower edge, clear of the swing and lantern ropes. */
const GOLD_SPOTS: [number, number][] = [[-0.14, 0.7], [0.2, 0.72], [0.4, 0.6], [-0.02, 0.8], [-0.44, 0.62]];
function goldFruit(st: Stage, n: number): string {
  const [cx, cy] = crownCenter(st),
    k = Math.min(1.1, st.rx / 50);
  return GOLD_SPOTS.slice(0, n)
    .map(([dx, dy]) => {
      const x = cx + dx * st.rx,
        y = cy + dy * st.ry,
        r = 3.6 * k;
      // a short stem from the leaves, the fruit lit from the top left (shade, body, warm highlight)
      return `<g class="gold-fruit"><path d="M${f(x)} ${f(y - r - 3 * k)} V${f(y - r + 0.5)}" stroke="#6a4f3c" stroke-width="${f(0.9 * k)}" stroke-linecap="round"/><circle cx="${f(x + 0.5 * k)}" cy="${f(y + 0.5 * k)}" r="${f(r)}" fill="#c99a2e"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.9)}" fill="#f2c94c"/><circle cx="${f(x - r * 0.35)}" cy="${f(y - r * 0.35)}" r="${f(r * 0.3)}" fill="#fff4c4"/></g>`;
    })
    .join('');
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

/** A moving part: the CSS animation goes on this inner group (never on one with a transform attribute). */
const moving = (cls: string, ox: number, oy: number, inner: string, delay = 0): string =>
  `<g class="mk ${cls}" style="transform-origin:${f(ox)}px ${f(oy)}px${delay ? `;animation-delay:${delay}s` : ''}">${inner}</g>`;
/** Scale a mark around its anchor (marks are small at phone size). */
const sized = (x: number, y: number, k: number, inner: string): string => `<g transform="translate(${f(x)} ${f(y)}) scale(${k}) translate(${f(-x)} ${f(-y)})">${inner}</g>`;

/**
 * Props are drawn like the tree: light from the top left, a blue-violet shade and a warm highlight on the
 * largest shape only, no outlines (only ropes and stems are lines), a small contact shadow on the ground,
 * dot eyes. At most about ten shapes each, and never brighter than the crown's light side.
 */
const shadeOf = (c: string): string => mix(c, '#3d4a6b', 0.28);
const lightOf = (c: string): string => mix(c, '#fff6dc', 0.4);
const contact = (x: number, y: number, rx: number, night: boolean): string =>
  `<ellipse cx="${f(x + 1)}" cy="${f(y)}" rx="${rx}" ry="1.1" fill="#2a3a2e" opacity="${night ? 0.22 : 0.14}"/>`;
/** An eye: a dot by day, a short closed line at night (asleep). */
const eye = (x: number, y: number, r: number, night: boolean): string =>
  night ? `<path d="M${f(x - r)} ${f(y)} h${f(r * 2)}" stroke="#2b2f3a" stroke-width=".6" stroke-linecap="round"/>` : `<circle cx="${x}" cy="${y}" r="${r}" fill="#2b2f3a"/>`;

/** A small round bird, standing at (x, y), facing right (flip: left). Head and body are one egg shape. */
function bird(x: number, y: number, base: string, belly: string, night: boolean, flip = false, crest = false): string {
  const sh = shadeOf(base);
  return `<g transform="translate(${x} ${y})${flip ? ' scale(-1 1)' : ''}">${moving('mk-tail', -4.2, -5, `<path d="M-4.2 -5 L-8.6 -7.4 L-7.4 -3.6 Z" fill="${sh}"/>`)}<ellipse cx="0" cy="-4.6" rx="${crest ? 4.8 : 5.2}" ry="4.6" fill="${base}"/>${
    crest ? `<path d="M-.4 -9 Q.4 -11.6 2 -10.6 Q.8 -10 .8 -9 Z" fill="${sh}"/>` : `<ellipse cx="-1.6" cy="-7" rx="2.6" ry="1.5" fill="${lightOf(base)}" transform="rotate(-15 -1.6 -7)"/>`
  }<ellipse cx="1.8" cy="-2.8" rx="3" ry="2.2" fill="${belly}"/><path d="M-3.2 -5.6 Q.8 -6.8 2.2 -4 Q-1 -3.4 -3.2 -5.6 Z" fill="${sh}"/>${eye(2.8, -6, 1, night)}<circle cx="3.8" cy="-4.4" r="1" fill="#f2a7a0" opacity=".7"/><path d="M5 -5.8 l2 .7 l-2 .7 Z" fill="#e7b65a"/></g>`;
}

/** A white rabbit sitting at (x, y), facing left (toward the tree; drawn facing right, then mirrored, so its highlight sits at +x). Its front ear twitches now and then. */
function rabbit(x: number, y: number, night: boolean): string {
  const base = '#f2ede5',
    sh = '#ddd5ca';
  return `<g transform="translate(${x} ${y}) scale(-1 1)"><circle cx="-5.6" cy="-3.4" r="1.7" fill="#fffdf9"/><ellipse cx="0" cy="-4.2" rx="5.2" ry="4.2" fill="${base}"/><ellipse cx="1.2" cy="-1.6" rx="4.4" ry="1.6" fill="${sh}"/><ellipse cx="1.6" cy="-6.6" rx="2.4" ry="1.3" fill="#fffdf9"/><ellipse cx="2.4" cy="-14.4" rx="1.4" ry="4.2" fill="${sh}" transform="rotate(-12 2.4 -14.4)"/>${moving(
    'mk-ear',
    4.6,
    -11.2,
    `<ellipse cx="5.2" cy="-14.2" rx="1.5" ry="4.2" fill="${base}" transform="rotate(10 5.2 -14.2)"/><ellipse cx="5.2" cy="-14" rx=".65" ry="2.7" fill="#f6c9cf" transform="rotate(10 5.2 -14)"/>`,
  )}<circle cx="3.6" cy="-8.4" r="4.4" fill="${base}"/>${eye(5.5, -8.9, 0.9, night)}<circle cx="6.5" cy="-7.2" r="1.05" fill="#f4b6c8" opacity=".9"/></g>`;
}

/** A pink butterfly; bigger upper wings, darker lower ones. */
const butterfly = (x: number, y: number): string =>
  `<g transform="translate(${x} ${y}) scale(1.8)"><g class="mk-wing" style="transform-origin:0px 0px"><ellipse cx="-2.2" cy="1.8" rx="2.2" ry="1.8" fill="#e48aa6"/><ellipse cx="2.2" cy="1.8" rx="2.2" ry="1.8" fill="#e48aa6"/><ellipse cx="-3" cy="-1.4" rx="3.6" ry="2.8" fill="#f4b6c8" transform="rotate(-20 -3 -1.4)"/><ellipse cx="3" cy="-1.4" rx="3.6" ry="2.8" fill="#f4b6c8" transform="rotate(20 3 -1.4)"/><ellipse cx="-3.8" cy="-2.2" rx="1.6" ry="1" fill="#fbd6e0" transform="rotate(-20 -3.8 -2.2)"/><ellipse cx="2.4" cy="-2.2" rx="1.4" ry=".9" fill="#fbd6e0" transform="rotate(20 2.4 -2.2)"/></g><rect x="-.45" y="-3" width=".9" height="6.4" rx=".45" fill="#6a4f3c"/><path d="M-.3 -3 Q-1.4 -5 -2.2 -5.4 M.3 -3 Q1.4 -5 2.2 -5.4" stroke="#5b4636" stroke-width=".4" fill="none" stroke-linecap="round"/></g>`;

/** One flower (or a bud) on a stem rising from (x, y). */
const flower = (x: number, y: number, c: string, bud: boolean): string =>
  `<path d="M${x} ${y} Q${x - 0.5} ${y - 4} ${x} ${y - 8}" stroke="#4f8a5a" stroke-width="1.4" fill="none" stroke-linecap="round"/>${
    bud
      ? `<ellipse cx="${x}" cy="${y - 8.6}" rx="1.6" ry="2.4" fill="${c}"/><ellipse cx="${x + 0.5}" cy="${y - 7.8}" rx="1.1" ry="1.4" fill="${shadeOf(c)}"/>`
      : `<circle cx="${x + 0.5}" cy="${y - 7.5}" r="3.6" fill="${shadeOf(c)}"/><circle cx="${x}" cy="${y - 8}" r="3.4" fill="${c}"/><circle cx="${x - 0.6}" cy="${y - 8.6}" r="1.2" fill="#fff4c4"/>`
  }`;

/**
 * Marks gathered from Lv.18, one more every 10 levels; they stay (the scene fills up like a garden).
 * Each has a fixed place so they never overlap: left gap (butterfly, swing), right gap (far sapling, lantern),
 * the near strip of ground (flowers, birds, rabbit). Colors are limited to pink, gold, blue and orange.
 */
function marks(m: number, st: Stage, night: boolean, farColor: string): string {
  const [, cy] = crownCenter(st),
    under = cy + st.ry * 0.62; // just inside the crown's lower edge (ropes start hidden in the leaves)
  const out: string[] = [];
  // at night every mark but the lantern takes on the night's color, so the lantern stays the brightest thing
  const dim = (svg: string): string => svg.replace(/(fill|stroke)="(#[0-9a-f]{6})"/g, (_, a: string, c: string) => `${a}="${mix(c, '#24304a', 0.3)}"`);
  const add = (i: number, svg: string): void => {
    if (m >= i) out.push(`<g data-mk="${i}">${night && i !== 7 ? dim(svg) : svg}</g>`);
  };
  const far = (c: string): string => mix(c, farColor, 0.4);
  // 4: a young tree far away on the hill (behind everything else): little contrast, no shadow
  add(4, moving('mk-tr', 176, 146, sized(176, 146, 0.8, `<rect x="174.8" y="134" width="2.4" height="12" rx="1" fill="${far(TRUNK)}"/><circle cx="177" cy="131" r="7.6" fill="${far('#3f7f5a')}"/><circle cx="181" cy="134" r="5" fill="${far('#3f7f5a')}"/><circle cx="176" cy="130" r="7.2" fill="${far('#5fa874')}"/><circle cx="173.5" cy="127.5" r="3" fill="${far('#9fcf9f')}"/>`)));
  // 5: a swing hanging from the left branch; its shadow stays on the ground
  add(5, `<ellipse cx="74" cy="156" rx="8" ry="1" fill="#2a3a2e" opacity="${night ? 0.22 : 0.12}"/>` + moving('mk-sw', 73, under, `<path d="M66 ${f(under)} V139 M80 ${f(under)} V139" stroke="#6a4f3c" stroke-width="1" stroke-linecap="round"/><rect x="62" y="138.8" width="22" height="2.4" rx="1" fill="#b08560"/><rect x="62" y="141" width="22" height="2.4" rx="1" fill="#8a6347"/><circle cx="66" cy="139.6" r="1" fill="#5b4636"/><circle cx="80" cy="139.6" r="1" fill="#5b4636"/>`));
  // 7: a lantern hanging from the right branch; at night it glows and lights a little pool on the ground
  add(
    7,
    (night ? '<ellipse cx="136" cy="156" rx="10" ry="1.5" fill="#ffe7a3" opacity=".12"/>' : '') +
      moving(
        'mk-lt',
        134,
        under,
        `<path d="M134 ${f(under)} V121" stroke="#5b4636" stroke-width="1" stroke-linecap="round"/>${night ? '<g class="mk-glow" opacity=".25"><circle cx="134" cy="128" r="14" fill="#ffd77a" opacity=".4"/><circle cx="134" cy="128" r="8" fill="#ffd77a" opacity=".6"/></g>' : ''}<path d="M129.5 121 H138.5 L137.5 123.4 H130.5 Z" fill="#5b4636"/><rect x="130.5" y="123.4" width="7" height="9" rx="2.5" fill="${night ? '#ffe7a3' : '#f2cf72'}"/><rect x="135.2" y="124.4" width="2.3" height="7" rx="1" fill="${night ? '#f2c869' : '#d9a94e'}"/><rect x="131.4" y="125" width="1.2" height="6" rx=".6" fill="#fff4c4"/><rect x="130" y="132.2" width="8" height="1.8" rx=".9" fill="#5b4636"/>`,
      ),
  );
  // 3: a butterfly in the left gap (asleep at night)
  if (!night) add(3, moving('mk-bf', 24, 92, butterfly(24, 92)));
  // 1: flowers on the near ground, left: two open, one bud, a tuft of leaves at their feet
  add(
    1,
    sized(
      36,
      184,
      1.4,
      `<path d="M33 186 Q29.6 181 26.6 182.4 Q29.6 186.4 33 186 Z M39 186 Q42.4 180.4 46 181.6 Q43 186.4 39 186 Z" fill="#5d9b62"/>` +
        [[30, 185, '#f4b6c8', false], [36, 183, '#f2cf72', false], [42, 186, '#f4b6c8', true]].map(([x, y, c, b], i) => moving('mk-fl', x as number, y as number, flower(x as number, y as number, c as string, b as boolean), -1.8 * i)).join(''),
    ),
  );
  // 6: a rabbit on the near ground, right of the trunk, facing the tree
  // shadows stay on the ground while the animals move; at night they sleep (no motion)
  const zz = (cls: string): string => (night ? 'mk-sleep' : cls);
  add(6, sized(124, 170, 1.25, contact(123, 170, 6.5, night)) + moving(zz('mk-rb'), 124, 170, sized(124, 170, 1.25, rabbit(124, 170, night))));
  // 2 and 8: a blue bird, later joined by an orange one; they face each other
  add(2, sized(150, 160, 1.2, contact(150, 160, 5, night)) + moving(zz('mk-bd'), 150, 160, sized(150, 160, 1.2, bird(150, 160, '#8fa6c8', '#e6edf5', night))));
  add(8, sized(170, 164, 1.1, contact(170, 164, 5, night)) + moving(zz('mk-bd mk-bd2'), 170, 164, sized(170, 164, 1.1, bird(170, 164, '#e3a77a', '#fbe6d0', night, true, true))));
  return out.join('');
}

/** The tree for a level index (0 = Lv.1). */
export function treeSvg(level: number, o: TreeOptions = {}): string {
  const L = Math.max(0, Math.floor(level)),
    stage = Math.min(L, SHAPE_MAX),
    m = L > SHAPE_MAX ? Math.min(MARKS.length - 1, Math.floor((L - SHAPE_MAX) / 10)) : 0,
    grow = 1 + Math.min(0.08, 0.01 * m), // after Lv.8 the crown widens a little (capped, the gaps beside it hold the marks)
    st = { ...STAGES[stage], rx: STAGES[stage].rx * grow, ry: STAGES[stage].ry * (1 + (grow - 1) * 0.6) },
    sky = o.sky || 'none',
    season = o.season || 'summer',
    dark = !!o.dark,
    night = sky === 'night',
    // at night the leaves are a quarter darker, so the tree sits in the scene instead of glowing
    leaves = night ? { light: mix(LEAVES[season].light, '#1a2530', 0.25), mid: mix(LEAVES[season].mid, '#1a2530', 0.25), dark: mix(LEAVES[season].dark, '#1a2530', 0.25) } : LEAVES[season],
    // the light side warms at Lv.50; at Lv.100 (and with the last mark) the top clump turns golden
    gold = L >= 99 || m === 9 ? '#f2cf72' : '',
    highlight = season === 'winter' ? '#e4ece8' : L >= 49 ? (season === 'autumn' ? '#f7d68e' : '#b8db92') : leaves.light,
    gr = groundColors(season, dark, sky),
    id = `tr${++seq}`,
    sc: Scene | null = sky === 'none' ? null : { sky, season, dark, L, c: skyColors(sky, season, dark), id },
    skyC = sc ? sc.c : SKY.day,
    farColor = sc ? (night ? '#22332e' : mix(sc.c[2], gr[0], 0.55)) : gr[0],
    // collected leaves: every 12 ripen into a golden fruit, so the crown never turns all yellow
    lf = leafShow(o.leaves || 0, stage),
    z = ZOOM[stage];
  let s = `<svg viewBox="0 0 200 200" class="tree" role="img" aria-label="成長した木（Lv.${L + 1}）"><defs><clipPath id="${id}c"><rect width="200" height="200" rx="${sky === 'none' || o.edge ? 0 : 24}"/></clipPath><linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="200" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${skyC[0]}"/><stop offset=".55" stop-color="${skyC[1]}"/><stop offset=".8" stop-color="${skyC[2]}"/></linearGradient><linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${gr[0]}"/><stop offset=".6" stop-color="${gr[1]}"/><stop offset="1" stop-color="${mix(gr[1], '#3d4a6b', 0.14)}"/></linearGradient></defs><g clip-path="url(#${id}c)">`;
  if (sc) s += skyLayer(sc);
  if (z !== 1) s += `<g transform="translate(100 ${GROUND_Y}) scale(${z}) translate(-100 -${GROUND_Y})">`;
  s += landscape(sc, id, stage, gr);
  if (stage === 0) {
    s += `<ellipse cx="100" cy="${GROUND_Y - 1}" rx="14" ry="4.5" fill="#b89a76"/><ellipse cx="100" cy="${GROUND_Y - 4}" rx="6" ry="4.5" fill="#8a5a2b"/><ellipse cx="98" cy="${GROUND_Y - 5.5}" rx="2" ry="1.2" fill="#a9774a"/>`;
  } else if (stage === 1) {
    const top = GROUND_Y - 22;
    s += `<g class="tree-body"><g class="tree-crown"><path d="M100 ${GROUND_Y - 2} C99 ${GROUND_Y - 10} 101 ${top + 8} 100 ${top}" stroke="#5d9b62" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M100 ${top} Q92 ${top - 7} 86 ${top - 2} Q93 ${top + 4} 100 ${top} Z" fill="#8cc98f"/><path d="M100 ${top} Q108 ${top - 7} 114 ${top - 2} Q107 ${top + 4} 100 ${top} Z" fill="#5fa874"/></g></g>`;
  } else {
    s += `<g class="tree-body">${trunk(st)}<g class="tree-crown">${branches(st)}${crown(st, stage, leaves, highlight, season === 'winter', gold)}${collected(st, lf.leaves, '#ffe27a')}${goldFruit(st, lf.gold)}`;
    // blossoms from 花の大樹 (or in spring); when the weekly goal is reached they become fruit
    if (o.fruit) s += spots(st, (x, y, k) => `<g class="fruit"><circle cx="${f(x)}" cy="${f(y)}" r="${f(4.6 * k)}" fill="${FRUIT[season]}"/><circle cx="${f(x - 1.5 * k)}" cy="${f(y - 1.5 * k)}" r="${f(1.3 * k)}" fill="#ffffff" opacity=".6"/></g>`);
    else if ((stage >= 6 && season !== 'winter') || (season === 'spring' && stage >= 3)) s += spots(st, blossom);
    s += '</g></g>';
  }
  s += marks(m, st, night, farColor);
  if (z !== 1) s += '</g>';
  return s + '</g></svg>';
}
