// Pure logic of the new features: review schedule, physics, haptic mapping, backup format.
import { describe, expect, it } from 'vitest';
import { REVIEW_INTERVALS, addDays, applyReview, dueCount, isDue, type ReviewRecord } from '../src/features/review';
import { PRESS, PRESS_DEPTH, RELEASE, dampingRatio, squash, stepSpring } from '../src/features/physics';
import { patternToSteps } from '../src/native/haptics';
import { bezier, particleCount } from '../src/features/xpFx';
import { BACKUP_APP, makeBackup, parseBackup } from '../src/native/backup';

describe('review schedule', () => {
  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-02-27', 3)).toBe('2027-03-02');
  });

  it('wrong → tomorrow, then 3 / 7 / 14 / 30 days, then graduates', () => {
    const r: ReviewRecord = { w: 1, m: false };
    applyReview(r, false, '2026-12-01');
    expect(r).toMatchObject({ n: 0, due: '2026-12-02' });
    let day = '2026-12-02';
    for (let i = 1; i < REVIEW_INTERVALS.length; i++) {
      applyReview(r, true, day);
      expect(r.due).toBe(addDays(day, REVIEW_INTERVALS[i]));
      day = r.due as string;
    }
    applyReview(r, true, day);
    expect(r.due).toBeUndefined();
    expect(isDue(r, '2030-01-01')).toBe(false);
  });

  it('a correct answer before the due date changes nothing; a wrong one resets', () => {
    const r: ReviewRecord = { w: 1, m: true, n: 2, due: '2026-12-10' };
    applyReview(r, true, '2026-12-05');
    expect(r).toMatchObject({ n: 2, due: '2026-12-10' });
    applyReview(r, false, '2026-12-05');
    expect(r).toMatchObject({ n: 0, due: '2026-12-06' });
  });

  it('never-missed questions are not reviewed', () => {
    const r: ReviewRecord = { w: 0, m: true };
    applyReview(r, true, '2026-12-01');
    expect(r.due).toBeUndefined();
  });

  it('counts due questions', () => {
    const recs = { a: { w: 1, m: false, due: '2026-12-01' }, b: { w: 1, m: false, due: '2026-12-03' }, c: { w: 0, m: true } };
    expect(dueCount(recs, ['a', 'b', 'c', 'x'], '2026-12-02')).toBe(1);
    expect(dueCount(recs, ['a', 'b', 'c'], '2026-12-03')).toBe(2);
  });
});

describe('physics', () => {
  it('squash preserves area (sx * sy = 1)', () => {
    for (const sy of [0.5, 0.84, 1, 1.2, 1.5]) {
      const [sx, y] = squash(sy);
      expect(sx * y).toBeCloseTo(1, 10);
    }
  });

  it('the release spring wobbles and the press spring is near-critical', () => {
    expect(dampingRatio(RELEASE)).toBeLessThan(0.5);
    expect(dampingRatio(PRESS)).toBeGreaterThan(0.85);
  });

  it('a released button overshoots (gets taller than 1) and settles at 1', () => {
    let x = PRESS_DEPTH,
      v = 0,
      max = 0;
    for (let i = 0; i < 4000; i++) {
      [x, v] = stepSpring(x, v, 1, RELEASE, 1 / 1000);
      max = Math.max(max, x);
    }
    expect(max).toBeGreaterThan(1.05);
    expect(x).toBeCloseTo(1, 3);
  });
});

describe('XP particles', () => {
  it('curves end exactly at the bar tip', () => {
    const p0 = { x: 0, y: 0 },
      c = { x: 50, y: -80 },
      tip = { x: 200, y: 120 };
    expect(bezier(p0, c, tip, 0)).toEqual(p0);
    expect(bezier(p0, c, tip, 1)).toEqual(tip);
  });

  it('more XP, more particles (4–18)', () => {
    expect(particleCount(0)).toBe(4);
    expect(particleCount(0.5)).toBe(11);
    expect(particleCount(5)).toBe(18);
  });
});

describe('haptics pattern mapping', () => {
  it('maps on-durations to strength and keeps timing', () => {
    expect(patternToSteps(30)).toEqual([{ at: 0, kind: 'light' }]);
    expect(patternToSteps([80, 40, 80])).toEqual([
      { at: 0, kind: 'heavy' },
      { at: 120, kind: 'heavy' },
    ]);
    expect(patternToSteps([400, 150, 400]).map((s) => s.kind)).toEqual(['long', 'long']);
  });
});

describe('backup format', () => {
  const state = { xp: 42, logs: [{ d: '2026-12-01' }], q: {} };

  it('round-trips', () => {
    const b = parseBackup(JSON.stringify(makeBackup(state, { 'x@2026-12-01': 1 })));
    expect(b.app).toBe(BACKUP_APP);
    expect(b.sdt).toEqual(state);
    expect(b.sdf).toEqual({ 'x@2026-12-01': 1 });
  });

  it('rejects other files with a readable message', () => {
    expect(() => parseBackup('not json')).toThrow('JSON');
    expect(() => parseBackup('{"a":1}')).toThrow('Study Dice Tree');
    expect(() => parseBackup(JSON.stringify({ ...makeBackup(state, {}), v: 99 }))).toThrow('新しい形式');
    expect(() => parseBackup(JSON.stringify({ ...makeBackup(state, {}), sdt: { xp: 'x' } }))).toThrow('壊れて');
  });
});
