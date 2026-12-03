// Light particles that fly into the XP bar and are absorbed at its tip.
//
// Each particle starts somewhere on the home card, follows a curved path
// (quadratic Bézier) and accelerates toward the bar tip, which is re-read every
// frame so the particles chase the bar while it grows. Nothing happens when
// animation frames are unavailable (tests) or the user prefers reduced motion.

export interface Point {
  x: number;
  y: number;
}

export interface AbsorbOptions {
  /** positioned container the particles are drawn in (the home card) */
  host: HTMLElement;
  /** current bar tip in host coordinates; null when the bar is gone */
  target: () => Point | null;
  /** number of particles */
  count: number;
  /** ms over which the particles are launched */
  spread: number;
  /** called whenever a particle reaches the bar */
  onHit?: () => void;
}

const reduced = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Point on a quadratic Bézier curve (exported for tests). */
export function bezier(p0: Point, c: Point, p1: Point, t: number): Point {
  const u = 1 - t;
  return { x: u * u * p0.x + 2 * u * t * c.x + t * t * p1.x, y: u * u * p0.y + 2 * u * t * c.y + t * t * p1.y };
}

/** Particle count for a gain: more XP, more light (4–18). */
export const particleCount = (gainRatio: number): number => Math.max(4, Math.min(18, Math.round(4 + 14 * gainRatio)));

/** Launch the particles; resolves when every one has been absorbed. */
export function absorb(o: AbsorbOptions): Promise<void> {
  if (typeof requestAnimationFrame !== 'function' || reduced() || o.count <= 0) return Promise.resolve();
  const W = o.host.clientWidth,
    H = o.host.clientHeight;
  return new Promise((resolve) => {
    let left = o.count;
    const finish = (): void => {
      if (--left <= 0) resolve();
    };
    const launch = (): void => {
      const dot = document.createElement('span');
      dot.className = 'xp-dot';
      dot.setAttribute('aria-hidden', 'true');
      o.host.appendChild(dot);
      const p0 = { x: W * (0.08 + 0.84 * Math.random()), y: H * (0.08 + 0.5 * Math.random()) },
        c = { x: p0.x + (Math.random() - 0.5) * W * 0.7, y: p0.y - 30 - Math.random() * 70 },
        dur = 520 + Math.random() * 320,
        t0 = performance.now();
      const frame = (now: number): void => {
        const tg = o.target();
        if (!tg || !dot.isConnected) {
          dot.remove();
          finish();
          return;
        }
        const p = Math.min(1, (now - t0) / dur),
          e = p * p * p, // slow start, sucked in at the end
          pos = bezier(p0, c, tg, e),
          s = p < 0.15 ? 0.4 + (p / 0.15) * 0.9 : 1.3 - 0.7 * p; // pop in, shrink while absorbed
        dot.style.transform = `translate(${(pos.x - 5).toFixed(1)}px,${(pos.y - 5).toFixed(1)}px) scale(${s.toFixed(3)})`;
        dot.style.opacity = String(p < 0.1 ? p * 10 : 1);
        if (p >= 1) {
          dot.remove();
          o.onHit?.();
          finish();
          return;
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    };
    for (let i = 0; i < o.count; i++) setTimeout(launch, o.count > 1 ? (i * o.spread) / (o.count - 1) : 0);
  });
}
