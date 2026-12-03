// Small physics-based effects for the dice page (and other `.squish` buttons).
//
// Model: every effect is a damped spring  x'' = -k (x - target) - c x'
// integrated with semi-implicit Euler, plus gravity for falling objects.
// Deformation preserves area like a soft body: a vertical scale sy is always
// paired with a horizontal scale sx = 1 / sy, so a pressed button gets wider
// as it gets flatter, and overshoots tall-and-thin when released.
//
// Everything is skipped (final state shown at once) for prefers-reduced-motion.
import { tick } from '../native/haptics';

/* ------------------------------------------------------------- pure math */

export interface SpringParams {
  /** stiffness (1/s²) */
  k: number;
  /** damping (1/s) */
  c: number;
}

/** One semi-implicit Euler step of a damped spring. Returns [position, velocity]. */
export function stepSpring(x: number, v: number, target: number, p: SpringParams, dt: number): [number, number] {
  const a = -p.k * (x - target) - p.c * v;
  const nv = v + a * dt;
  return [x + nv * dt, nv];
}

/** Damping ratio ζ of a spring (ζ < 1 wobbles, ζ = 1 is critical). */
export const dampingRatio = (p: SpringParams): number => p.c / (2 * Math.sqrt(p.k));

/** Area-preserving scale for a vertical scale sy: [sx, sy] with sx * sy = 1. */
export function squash(sy: number): [number, number] {
  const y = Math.min(1.6, Math.max(0.45, sy));
  return [1 / y, y];
}

export const squashTransform = (sy: number, ty = 0): string => {
  const [sx, y] = squash(sy);
  return `translateY(${ty.toFixed(2)}px) scale(${sx.toFixed(4)},${y.toFixed(4)})`;
};

/** Spring presets. PRESS is near-critical (firm push), RELEASE wobbles (ζ ≈ 0.22). */
export const PRESS: SpringParams = { k: 1400, c: 70 };
export const RELEASE: SpringParams = { k: 900, c: 13 };
/** How flat a pressed button gets (vertical scale). */
export const PRESS_DEPTH = 0.84;

const reduced = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------ squishy buttons */

interface SquishState {
  sy: number;
  v: number;
  target: number;
  p: SpringParams;
  raf: number;
  last: number;
}
const states = new WeakMap<HTMLElement, SquishState>();

function run(el: HTMLElement, st: SquishState): void {
  if (st.raf) return;
  st.last = performance.now();
  const frame = (now: number): void => {
    const dt = Math.min(1 / 30, (now - st.last) / 1000);
    st.last = now;
    // Integrate in 4 sub-steps for stability with stiff springs.
    for (let i = 0; i < 4; i++) [st.sy, st.v] = stepSpring(st.sy, st.v, st.target, st.p, dt / 4);
    const depth = Math.max(0, Math.min(1, (1 - st.sy) / (1 - PRESS_DEPTH)));
    el.style.transform = squashTransform(st.sy);
    // The "key travel": the drop shadow shrinks as the button goes down.
    el.style.boxShadow = `0 ${(5 * (1 - depth)).toFixed(1)}px 0 rgba(0,0,0,.28)`;
    const settled = Math.abs(st.sy - st.target) < 0.0015 && Math.abs(st.v) < 0.02;
    if (settled && st.target === 1) {
      el.style.transform = '';
      el.style.boxShadow = '';
      st.raf = 0;
      return;
    }
    st.raf = requestAnimationFrame(frame);
  };
  st.raf = requestAnimationFrame(frame);
}

function press(el: HTMLElement, down: boolean): void {
  if (reduced() || (el as HTMLButtonElement).disabled) return;
  let st = states.get(el);
  if (!st) {
    st = { sy: 1, v: 0, target: 1, p: RELEASE, raf: 0, last: 0 };
    states.set(el, st);
  }
  st.target = down ? PRESS_DEPTH : 1;
  st.p = down ? PRESS : RELEASE;
  if (down) tick('light');
  run(el, st);
}

let installed = false;
/**
 * Make every element with class `squish` behave like a soft push button.
 * Uses event delegation, so buttons re-rendered by the engine keep working.
 */
export function installSquish(doc: Document = document): void {
  if (installed) return;
  installed = true;
  let active: HTMLElement | null = null;
  doc.addEventListener(
    'pointerdown',
    (e) => {
      const el = (e.target as Element | null)?.closest?.('.squish') as HTMLElement | null;
      if (!el) return;
      active = el;
      press(el, true);
    },
    { passive: true },
  );
  const up = (): void => {
    if (active) press(active, false);
    active = null;
  };
  doc.addEventListener('pointerup', up, { passive: true });
  doc.addEventListener('pointercancel', up, { passive: true });
}

/* ------------------------------------------------- falling result number */

export interface DropOptions {
  /** final number */
  value: number;
  /** text after the number, e.g. 分 */
  unit: string;
  /** drop height in px */
  height?: number;
  /** called on the first impact (sound, etc.) */
  onLand?: () => void;
}

/** Gravity (px/s²), restitution, and the squash spring for the landing. */
export const G = 2600;
export const RESTITUTION = 0.42;
const LAND: SpringParams = { k: 700, c: 11 };
const LEAF_COLORS = ['#4aa872', '#2f8d57', '#c58a1f', '#e58aae', '#58b77f'];

/**
 * Drop the study amount onto the card: it falls, counts up while falling,
 * squashes on impact (area-preserving), bounces a few times with energy loss,
 * and bursts a few leaves. `el` should be a block element showing the number.
 */
export function dropIn(el: HTMLElement, o: DropOptions): void {
  const text = (n: number): string => `${n}${o.unit}`;
  if (reduced()) {
    el.textContent = text(o.value);
    o.onLand?.();
    return;
  }
  const h = o.height ?? 150;
  let y = -h,
    vy = 0,
    sy = 1,
    sv = 0,
    landed = false,
    resting = false,
    t = 0,
    last = performance.now();
  el.style.transformOrigin = '50% 100%';
  el.style.willChange = 'transform';
  el.textContent = text(0);
  const frame = (now: number): void => {
    const dt = Math.min(1 / 30, (now - last) / 1000);
    last = now;
    t += dt;
    if (!resting) {
      vy += G * dt;
      y += vy * dt;
      if (y >= 0 && vy > 0) {
        const impact = vy;
        y = 0;
        vy = -impact * RESTITUTION;
        // Kick the squash spring in proportion to the impact speed.
        sv -= impact * 0.0011;
        if (!landed) {
          landed = true;
          burst(el);
          tick('medium');
          o.onLand?.();
        } else if (impact > 300) tick('light');
        if (Math.abs(vy) < 140) {
          vy = 0;
          resting = true;
        }
      }
    }
    for (let i = 0; i < 3; i++) [sy, sv] = stepSpring(sy, sv, 1, LAND, dt / 3);
    // Count up while falling, finishing just after the first landing.
    const p = Math.min(1, t / 0.55);
    el.textContent = text(Math.round(o.value * (1 - (1 - p) ** 3)));
    el.style.transform = squashTransform(sy, y);
    const done = resting && p >= 1 && Math.abs(sy - 1) < 0.002 && Math.abs(sv) < 0.02;
    if (done) {
      el.style.transform = '';
      el.textContent = text(o.value);
      return;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** A few leaves fly out from the landing point, with gravity and fading. */
function burst(anchor: HTMLElement): void {
  const host = anchor.parentElement;
  if (!host) return;
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  const W = host.clientWidth / 2,
    H = anchor.offsetTop + anchor.offsetHeight;
  const N = 14;
  for (let i = 0; i < N; i++) {
    const s = document.createElement('i');
    const size = 6 + Math.random() * 6;
    s.style.cssText = `position:absolute;left:${W}px;top:${H}px;width:${size}px;height:${size * 0.6}px;border-radius:50%;pointer-events:none;background:${LEAF_COLORS[i % LEAF_COLORS.length]}`;
    host.appendChild(s);
    const ang = -Math.PI * (0.15 + 0.7 * Math.random()); // upward fan, -27°…-153°
    const sp = 300 + Math.random() * 380;
    let x = 0,
      yy = 0,
      vx = Math.cos(ang) * sp,
      vyy = Math.sin(ang) * sp,
      rot = Math.random() * 360,
      life = 0,
      last = performance.now();
    const spin = (Math.random() - 0.5) * 720;
    const f = (now: number): void => {
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      life += dt;
      vyy += 1500 * dt;
      vx *= 1 - 1.2 * dt; // air drag
      x += vx * dt;
      yy += vyy * dt;
      rot += spin * dt;
      s.style.transform = `translate(${x}px,${yy}px) rotate(${rot}deg)`;
      s.style.opacity = String(Math.max(0, 1 - life / 0.9));
      if (life < 0.9) requestAnimationFrame(f);
      else s.remove();
    };
    requestAnimationFrame(f);
  }
}
