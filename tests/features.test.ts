// Pure logic of the new features: review schedule, physics, haptic mapping, backup format.
import { describe, expect, it } from 'vitest';
import { REVIEW_INTERVALS, addDays, applyReview, dueCount, isDue, scheduleLegacy, type ReviewRecord } from '../src/features/review';
import { cleanField, importQuestions, mergeQuestions, parseDelimited } from '../src/features/importQuestions';
import { PRESS, PRESS_DEPTH, RELEASE, dampingRatio, squash, stepSpring } from '../src/features/physics';
import { patternToSteps } from '../src/native/haptics';
import { bezier, particleCount } from '../src/features/xpFx';
import { DAY_START_HOUR, appDay, appDayTime } from '../src/features/day';
import { EXTRA } from '../src/legacy/extraQuestions';
import { BASE } from '../src/legacy/data';
import { BACKUP_APP, makeBackup, parseBackup } from '../src/native/backup';
import { ORNAMENT_MAX, seasonAt, skyAt, treeSvg } from '../src/features/treeArt';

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

  it('wrong → tomorrow, then 3 / 7 / … / 240 days, and never graduates', () => {
    const r: ReviewRecord = { w: 1, m: false };
    applyReview(r, false, '2026-12-01');
    expect(r).toMatchObject({ n: 0, due: '2026-12-02' });
    let day = '2026-12-02';
    for (let i = 1; i < REVIEW_INTERVALS.length; i++) {
      applyReview(r, true, day);
      expect(r.due).toBe(addDays(day, REVIEW_INTERVALS[i]));
      day = r.due as string;
    }
    applyReview(r, true, day); // stays at the longest interval
    expect(r.due).toBe(addDays(day, 240));
    expect(isDue(r, '2035-01-01')).toBe(true);
  });

  it('a correct answer before the due date changes nothing; a wrong one resets', () => {
    const r: ReviewRecord = { w: 1, m: true, n: 2, due: '2026-12-10' };
    applyReview(r, true, '2026-12-05');
    expect(r).toMatchObject({ n: 2, due: '2026-12-10' });
    applyReview(r, false, '2026-12-05');
    expect(r).toMatchObject({ n: 0, due: '2026-12-06' });
  });

  it('a first correct answer is scheduled too (3 days, or 7 when sure)', () => {
    const r: ReviewRecord = { w: 0, m: true };
    applyReview(r, true, '2026-12-01');
    expect(r).toMatchObject({ n: 1, due: '2026-12-04' });
    const s: ReviewRecord = { w: 0, m: false };
    applyReview(s, true, '2026-12-01', 'sure');
    expect(s).toMatchObject({ n: 2, due: '2026-12-08' });
  });

  it('gives old records without a date a spread-out schedule', () => {
    const recs: Record<string, ReviewRecord> = {
      a: { w: 0, m: true },
      b: { w: 2, m: false },
      c: { w: 1, m: true, n: 5 }, // finished the old 30-day schedule
      d: { w: 1, m: false, n: 0, due: '2026-12-03' },
    };
    expect(scheduleLegacy(recs, '2026-12-01')).toBe(3);
    expect(recs.a).toMatchObject({ n: 1, due: '2026-12-02' });
    expect(recs.b).toMatchObject({ n: 0, due: '2026-12-03' });
    expect(recs.c.n).toBe(4);
    expect(recs.c.due! >= '2026-12-08').toBe(true);
    expect(recs.d.due).toBe('2026-12-03'); // untouched
    expect(scheduleLegacy(recs, '2026-12-01')).toBe(0); // runs once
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

import { LEAVE_GRACE_SEC, markHidden, markVisible, newRun, studyDaysInWeek, undoLeave, unharmedBonus, weekSummary } from '../src/features/focus';
import { parseAppLink, tapKind } from '../src/native/appEvents';
import { resolveCssVars, sizedSvg } from '../src/features/shareCard';

describe('confidence-aware review', () => {
  it('a confident mistake is due again today, a lucky guess tomorrow', () => {
    const a: ReviewRecord = { w: 0, m: false };
    applyReview(a, false, '2026-12-05', 'sure');
    expect(a).toMatchObject({ n: 0, due: '2026-12-05' });
    const b: ReviewRecord = { w: 0, m: false };
    applyReview(b, true, '2026-12-05', 'guess');
    expect(b).toMatchObject({ n: 0, due: '2026-12-06' });
    const c: ReviewRecord = { w: 1, m: false, n: 1, due: '2026-12-05' };
    applyReview(c, true, '2026-12-05', 'maybe'); // normal step
    expect(c.due).toBe('2026-12-12');
  });
});

describe('focus session (leave tracking)', () => {
  it('ignores short absences and the Focus-mode shortcut, counts and undoes real ones', () => {
    const r = newRun('  仕訳を10問  ', 0);
    expect(r.in).toBe('仕訳を10問');
    markHidden(r, 1000);
    expect(markVisible(r, 1000 + LEAVE_GRACE_SEC * 1000)).toBe(0); // within grace
    markHidden(r, 20_000);
    expect(markVisible(r, 50_000)).toBe(30);
    expect(r).toMatchObject({ lv: 1, aw: 30, last: 30 });
    undoLeave(r);
    expect(r).toMatchObject({ lv: 0, aw: 0 });
    r.ig = 100_000;
    markHidden(r, 90_000);
    expect(markVisible(r, 200_000)).toBe(0); // started during the shortcut grace
    expect(markVisible(r, 300_000)).toBe(0); // not hidden: nothing to do
  });

  it('gives the unharmed bonus only for 10+ minutes without leaving', () => {
    expect(unharmedBonus(599, 0)).toBe(0);
    expect(unharmedBonus(600, 0)).toBe(1);
    expect(unharmedBonus(3600, 0)).toBe(3);
    expect(unharmedBonus(3600, 1)).toBe(0);
  });
});

describe('weekly summary', () => {
  const agg = {
    '2026-11-30': { 簿記2級: 60 },
    '2026-12-01': { 簿記2級: 30, 統計学: 20 },
    '2026-12-05': { 統計学: 15 },
    '2026-11-24': { 簿記2級: 40 }, // previous week
  };
  const logs = [
    { d: '2026-12-01', mode: 'pomo', target: 25, sec: 1500, lab: 'x', k: 's', lv: 0, fc: 4 },
    { d: '2026-12-05', mode: 'pomo', target: 25, sec: 900, lab: 'x', k: 's', lv: 2, fc: 2 },
    { d: '2026-11-20', mode: 'pomo', target: 25, sec: 900, lab: 'x', k: 's', lv: 0 },
  ];
  it('sums the week and compares with the week before', () => {
    const w = weekSummary(agg, logs, '2026-11-30');
    expect(w).toMatchObject({ total: 125, prev: 40, days: 3, sessions: 2, unharmed: 1, focusAvg: 3 });
    expect(w.best).toEqual({ d: '2026-11-30', min: 60 });
    expect(w.top[0]).toEqual(['簿記2級', 90]);
    expect(w.type.name).toBe('バランス型'); // best day 60 < half of 125
  });
  it('is kind about an empty week', () => {
    expect(weekSummary({}, [], '2026-11-30').type.name).toBe('おやすみ週');
  });
  it('counts study days for the weekly goal', () => {
    expect(studyDaysInWeek({ '2026-11-30': 10, '2026-12-02': 0, '2026-12-06': 5 }, '2026-11-30')).toBe(2);
  });
});

describe('links, notification taps and the card', () => {
  it('parses studydicetree:// links', () => {
    expect(parseAppLink('studydicetree://focus')).toBe('focus');
    expect(parseAppLink('StudyDiceTree://QUIZ?x=1')).toBe('quiz');
    expect(parseAppLink('https://example.com')).toBe('unknown');
  });
  it('maps notification taps', () => {
    expect(tapKind({ kind: 'studyReminder', rid: 1 })).toBe('reminder');
    expect(tapKind({ kind: 'review' })).toBe('review');
    expect(tapKind(undefined)).toBe('other');
  });
  it('replaces CSS variables in the tree SVG with real colors', () => {
    const vars: Record<string, string> = { '--soil': ' #6b4b2e', '--leaf': '#3c9' };
    expect(resolveCssVars('<path fill="var(--soil)"/><circle fill="var(--leaf)" stroke="var(--none)"/>', (n) => vars[n] || '')).toBe(
      '<path fill="#6b4b2e"/><circle fill="#3c9" stroke="var(--none)"/>',
    );
  });
  it('gives the tree SVG an explicit size', () => {
    const s = sizedSvg('<svg class="tree" viewBox="0 0 10 10" width="5"><g/></svg>', 640);
    expect(s).toContain('width="640" height="640"');
    expect(s).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(s).not.toContain('width="5"');
  });
});

import { shouldRestore, snapshotName, snapshotsToPrune } from '../src/native/durable';

describe('data safety (mirror and snapshots)', () => {
  const real = JSON.stringify({ xp: 120, logs: [{ d: '2026-12-01' }], ts: 5 });
  const empty = JSON.stringify({ xp: 0, logs: [], ts: 9 });
  it('restores from the mirror only when localStorage lost the data', () => {
    expect(shouldRestore(null, real)).toBe(true); // wiped
    expect(shouldRestore('{broken', real)).toBe(true); // corrupt
    expect(shouldRestore(empty, real)).toBe(true); // started fresh after a wipe
    expect(shouldRestore(real, real)).toBe(false); // normal case
    expect(shouldRestore(real, empty)).toBe(false); // never overwrite real data
    expect(shouldRestore(null, null)).toBe(false); // first launch
    expect(shouldRestore(null, empty)).toBe(false);
  });
  it('names daily snapshots and keeps the newest 7', () => {
    expect(snapshotName('2026-12-05')).toBe('backup-20261205.json');
    const names = Array.from({ length: 9 }, (_, i) => `backup-202612${String(i + 1).padStart(2, '0')}.json`).concat(['other.txt']);
    expect(snapshotsToPrune(names)).toEqual(['backup-20261202.json', 'backup-20261201.json']);
  });
});

describe('bulk import (CSV / Anki text)', () => {
  it('parses quoted CSV fields', () => {
    expect(parseDelimited('a,"b,c","say ""hi"""\r\nx,y,z', ',')).toEqual([
      ['a', 'b,c', 'say "hi"'],
      ['x', 'y', 'z'],
    ]);
  });
  it('reads 4-choice rows and skips a header', () => {
    const r = importQuestions('問題,1,2,3,4,正解,解説\n仕入は？,資産,負債,費用,収益,3,費用の勘定\n壊れた行', '簿記');
    expect(r.questions).toHaveLength(1);
    expect(r.questions[0]).toMatchObject({ k: 'mc', cat: '簿記', q: '仕入は？', c: ['資産', '負債', '費用', '収益'], a: 2, e: '費用の勘定' });
    expect(r.skipped).toBe(1);
  });
  it('reads an Anki plain-text export as flashcards', () => {
    const anki = '#separator:tab\n#html:true\napple\t<b>りんご</b><br>名詞\ttag1\n"two\tlines"\tback';
    const r = importQuestions(anki, '英単語');
    expect(r.questions[0]).toMatchObject({ k: 'card', q: 'apple', back: 'りんご\n名詞' });
    expect(r.questions[1]).toMatchObject({ q: 'two\tlines', back: 'back' });
  });
  it('cleans HTML and sound tags', () => {
    expect(cleanField('A&nbsp;&amp;&lt;B&gt;<div>x</div>[sound:a.mp3]')).toBe('A &<B>x');
  });
  it('does not duplicate a re-imported file', () => {
    const a = importQuestions('表,裏\nQ1,A1\nQ2,A2', 'デッキ').questions;
    const m1 = mergeQuestions([], a);
    const m2 = mergeQuestions(m1.list, importQuestions('Q1,A1\nQ3,A3', 'デッキ').questions);
    expect([m1.added, m2.added, m2.list.length]).toEqual([2, 1, 3]);
  });
});

describe('tree art', () => {
  const count = (svg: string): number => (svg.match(/<(circle|ellipse|path|rect|g)\b/g) || []).length;

  it('picks the sky from the clock and the season from the month', () => {
    expect([skyAt(5), skyAt(12), skyAt(18), skyAt(23), skyAt(2)]).toEqual(['dawn', 'day', 'dusk', 'night', 'night']);
    expect([seasonAt(3), seasonAt(6), seasonAt(9), seasonAt(0)]).toEqual(['spring', 'summer', 'autumn', 'winter']);
  });

  it('grows in shape up to Lv.8, then keeps adding things every level', () => {
    const sizes = [0, 1, 2, 3, 4, 5, 6, 7].map((l) => count(treeSvg(l, { sky: 'day' })));
    for (let i = 1; i < sizes.length; i++) expect(sizes[i]).toBeGreaterThan(sizes[i - 1]);
    expect(count(treeSvg(8, { sky: 'day' }))).toBeGreaterThan(count(treeSvg(7, { sky: 'day' })));
    expect(count(treeSvg(19, { sky: 'day' }))).toBeGreaterThan(count(treeSvg(18, { sky: 'day' }))); // one more ornament
    expect(count(treeSvg(22, { sky: 'day' }))).toBeGreaterThan(count(treeSvg(21, { sky: 'day' }))); // one more leaf clump
    expect(count(treeSvg(27, { sky: 'day' }))).toBeGreaterThan(count(treeSvg(26, { sky: 'day' }))); // a new milestone
  });

  it('is deterministic apart from the unique ids, and stays small enough to draw', () => {
    const strip = (s: string): string => s.replace(/tr\d+/g, 'ID');
    expect(strip(treeSvg(30, { sky: 'night', fruit: true }))).toBe(strip(treeSvg(30, { sky: 'night', fruit: true })));
    expect(treeSvg(5)).not.toBe(treeSvg(5)); // ids differ, so two trees on one screen never share a gradient
    expect(count(treeSvg(99, { sky: 'day', fruit: true, season: 'winter' }))).toBeLessThan(400);
    expect(ORNAMENT_MAX).toBeLessThanOrEqual(30);
  });

  it('has no CSS variables (the share card draws it as an image) and draws each sky', () => {
    for (const sky of ['day', 'dawn', 'dusk', 'night', 'none'] as const) {
      const svg = treeSvg(7, { sky, fruit: true, dark: true });
      expect(svg).not.toContain('var(');
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg.endsWith('</svg>')).toBe(true);
      expect(new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror')).toBeNull();
    }
    expect(treeSvg(7, { sky: 'night' })).toContain('#f6efc8'); // the moon
    expect(treeSvg(7, { fruit: true })).toContain('class="fruit"');
  });
});
