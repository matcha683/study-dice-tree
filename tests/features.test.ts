// Pure logic of the new features: review schedule, physics, haptic mapping, backup format.
import { describe, expect, it } from 'vitest';
import { REVIEW_INTERVALS, addDays, applyReview, dueCount, isDue, type ReviewRecord } from '../src/features/review';
import { PRESS, PRESS_DEPTH, RELEASE, dampingRatio, squash, stepSpring } from '../src/features/physics';
import { patternToSteps } from '../src/native/haptics';
import { bezier, particleCount } from '../src/features/xpFx';
import { DAY_START_HOUR, appDay, appDayTime } from '../src/features/day';
import { EXTRA } from '../src/legacy/extraQuestions';
import { BASE } from '../src/legacy/data';
import { BACKUP_APP, makeBackup, parseBackup } from '../src/native/backup';

describe('app day (4:00 – 27:59)', () => {
  it('starts at 4:00', () => {
    expect(DAY_START_HOUR).toBe(4);
    expect(appDay(new Date(2026, 11, 5, 3, 59))).toBe('2026-12-04'); // 27:59 of the 4th
    expect(appDay(new Date(2026, 11, 5, 4, 0))).toBe('2026-12-05');
    expect(appDay(new Date(2026, 11, 5, 23, 59))).toBe('2026-12-05');
    expect(appDay(new Date(2027, 0, 1, 2, 0))).toBe('2026-12-31'); // across the year end
  });

  it('places wall-clock times inside an app day', () => {
    expect(appDayTime('2026-12-04', 19, 0)).toEqual(new Date(2026, 11, 4, 19, 0));
    expect(appDayTime('2026-12-04', 1, 30)).toEqual(new Date(2026, 11, 5, 1, 30)); // 25:30
    expect(appDayTime('2026-12-31', 3, 0)).toEqual(new Date(2027, 0, 1, 3, 0));
  });
});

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

describe('built-in questions (簿記3級・2級・基本情報・AI・統計学)', () => {
  it('every question is well-formed', () => {
    const ids = new Set(BASE.map((q) => q.id));
    for (const q of EXTRA) {
      expect(ids.has(q.id), q.id).toBe(false); // unique across all built-in questions
      ids.add(q.id);
      expect(q.c, q.id).toHaveLength(4);
      expect(new Set(q.c).size, q.id).toBe(4); // no duplicate choices
      expect(Number.isInteger(q.a) && (q.a as number) >= 0 && (q.a as number) < 4, q.id).toBe(true);
      expect(['q', 'd']).toContain(q.t);
      expect([1, 2, 3]).toContain(q.d);
      expect(q.q.length && q.e?.length && q.sub?.length, q.id).toBeTruthy();
    }
  });

  it('covers each requested subject with at least 10 questions', () => {
    for (const cat of ['簿記3級', '簿記2級', '基本情報', 'AI', '統計学']) {
      expect(EXTRA.filter((q) => q.cat === cat).length, cat).toBeGreaterThanOrEqual(10);
    }
  });
});
