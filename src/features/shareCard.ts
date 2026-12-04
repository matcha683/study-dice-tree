// 勉強記録カード: a 9:16 image (1080×1920) for Instagram stories / X, drawn on a canvas.
// Only the user's own record is shown (no comparison with others); sharing is always
// the user's choice through the share sheet.

export type CardStyle = 'white' | 'dark' | 'note';
export const CARD_STYLES: Record<CardStyle, string> = { white: 'ミニマル白', dark: 'ダーク', note: '手帳風' };
export const isCardStyle = (s: string): s is CardStyle => s in CARD_STYLES;

export interface CardData {
  /** e.g. 今日の勉強 / 先週のまとめ */
  title: string;
  /** the big number, e.g. 85分 ('' to hide the time) */
  big: string;
  /** short lines under it, e.g. 連続12日 / Lv.5 若木 */
  lines: string[];
  /** SVG markup of the tree */
  treeSvg: string;
  /** label at the bottom, e.g. 2026/12/05 */
  date: string;
}

const W = 1080,
  H = 1920;
const FONT = "'Zen Maru Gothic', 'Hiragino Maru Gothic ProN', sans-serif";

const PALETTE: Record<CardStyle, { bg: [string, string]; tx: string; mut: string; ac: string }> = {
  white: { bg: ['#fbfaf6', '#eef3ec'], tx: '#1f2a22', mut: '#6b766d', ac: '#2a7d4f' },
  dark: { bg: ['#141a17', '#1f2b24'], tx: '#eef5ef', mut: '#9fb2a6', ac: '#6fd39a' },
  note: { bg: ['#fff8e6', '#fdf0cf'], tx: '#3b2f1e', mut: '#8a7a5c', ac: '#c0692a' },
};

/**
 * An SVG drawn as an image does not see the page's CSS variables (they would render black),
 * so replace every var(--name) with its current value.
 */
export function resolveCssVars(svg: string, get: (name: string) => string): string {
  return svg.replace(/var\((--[\w-]+)\)/g, (m, name: string) => get(name).trim() || m);
}

/** Give the tree SVG an explicit size so every browser can draw it as an image. */
export function sizedSvg(svg: string, size: number): string {
  let s = svg.replace(/<svg\b([^>]*?)\swidth="[^"]*"/, '<svg$1').replace(/<svg\b([^>]*?)\sheight="[^"]*"/, '<svg$1');
  if (!/xmlns=/.test(s)) s = s.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  return s.replace('<svg', `<svg width="${size}" height="${size}"`);
}

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('木の画像を読み込めませんでした'));
    img.src = src;
  });

function background(g: CanvasRenderingContext2D, style: CardStyle): void {
  const p = PALETTE[style],
    grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, p.bg[0]);
  grad.addColorStop(1, p.bg[1]);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  if (style === 'note') {
    // ruled lines like a notebook
    g.strokeStyle = 'rgba(160,130,80,.18)';
    g.lineWidth = 2;
    for (let y = 260; y < H - 120; y += 72) {
      g.beginPath();
      g.moveTo(80, y);
      g.lineTo(W - 80, y);
      g.stroke();
    }
  }
}

/** Draw the card; resolves to a PNG data URL. */
export async function renderCard(d: CardData, style: CardStyle): Promise<string> {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  if (!g) throw new Error('この端末では画像を作れませんでした');
  // Font subsets load only when used: ask for the weights and characters the card needs.
  if (document.fonts?.load) {
    const text = [d.title, d.big, ...d.lines, d.date].join('') + 'Study Dice Tree';
    await Promise.all(['400 40px', '700 64px', '900 180px'].map((w) => document.fonts.load(`${w} 'Zen Maru Gothic'`, text).catch(() => [])));
  }
  const p = PALETTE[style];
  background(g, style);
  g.textAlign = 'center';
  g.fillStyle = p.mut;
  g.font = `700 52px ${FONT}`;
  g.fillText(d.title, W / 2, 230);
  const tree = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sizedSvg(resolveCssVars(d.treeSvg, (n) => getComputedStyle(document.documentElement).getPropertyValue(n)), 640)));
  g.drawImage(tree, (W - 640) / 2, 300, 640, 640);
  let y = 1080;
  if (d.big) {
    g.fillStyle = p.ac;
    g.font = `900 180px ${FONT}`;
    g.fillText(d.big, W / 2, y + 150);
    y += 250;
  }
  g.fillStyle = p.tx;
  g.font = `700 64px ${FONT}`;
  for (const line of d.lines.slice(0, 4)) {
    y += 100;
    g.fillText(line, W / 2, y);
  }
  g.fillStyle = p.mut;
  g.font = `400 40px ${FONT}`;
  g.fillText(`${d.date}　Study Dice Tree`, W / 2, H - 110);
  const url = c.toDataURL('image/png');
  c.width = c.height = 0; // free the canvas memory right away (iOS)
  return url;
}
