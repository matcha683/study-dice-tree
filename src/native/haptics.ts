// Vibration for the page engine.
//
// The original page used navigator.vibrate(pattern), which iOS does not support
// (neither in Safari nor in the app's WebView), so on iOS nothing vibrated.
// On a native platform the same patterns are played with Capacitor Haptics;
// elsewhere navigator.vibrate is used as before.
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

export type HapticStep = { at: number; kind: 'light' | 'medium' | 'heavy' | 'long' };

/**
 * Turn a vibrate pattern (ms on, ms off, ms on, …) into haptic taps.
 * Short pulses become impacts of increasing strength; long ones (≥ 200 ms)
 * use the system vibration, which is the closest iOS has to a buzz.
 */
export function patternToSteps(pattern: number | number[]): HapticStep[] {
  const p = Array.isArray(pattern) ? pattern : [pattern];
  const steps: HapticStep[] = [];
  let t = 0;
  p.forEach((ms, i) => {
    if (i % 2 === 0 && ms > 0) {
      const kind = ms >= 200 ? 'long' : ms >= 60 ? 'heavy' : ms >= 35 ? 'medium' : 'light';
      steps.push({ at: t, kind });
    }
    t += ms;
  });
  return steps;
}

function play(kind: HapticStep['kind']): void {
  const run =
    kind === 'long'
      ? Haptics.vibrate({ duration: 400 })
      : Haptics.impact({ style: kind === 'heavy' ? ImpactStyle.Heavy : kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light });
  run.catch(() => undefined);
}

/** Same signature as navigator.vibrate; never throws. */
export function vibrate(pattern: number | number[]): void {
  try {
    if (Capacitor.isNativePlatform()) {
      patternToSteps(pattern).forEach((s) => (s.at ? setTimeout(() => play(s.kind), s.at) : play(s.kind)));
      return;
    }
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch {
    /* not supported */
  }
}

/** One light tick (used by the physics effects on impact). */
export function tick(strength: 'light' | 'medium' | 'heavy' = 'light'): void {
  vibrate(strength === 'heavy' ? 80 : strength === 'medium' ? 40 : 20);
}
