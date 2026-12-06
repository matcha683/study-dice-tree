// Pure logic of the new features: review schedule, physics, haptic mapping, backup format.
import { describe, expect, it } from 'vitest';
import { REVIEW_INTERVALS, REVIEW_NUDGE_DAYS, addDays, applyReview, dueCount, isDue, reviewNoticePlan, scheduleLegacy, type ReviewRecord } from '../src/features/review';
import { cleanState } from '../src/features/stateGuard';
import { answerNo, cleanField, importQuestions, mergeQuestions, parseDelimited } from '../src/features/importQuestions';
import { PRESS, PRESS_DEPTH, RELEASE, dampingRatio, squash, stepSpring } from '../src/features/physics';
import { patternToSteps } from '../src/native/haptics';
import { bezier, particleCount } from '../src/features/xpFx';
import { DAY_START_HOUR, appDay, appDayTime } from '../src/features/day';
import { EXTRA } from '../src/legacy/extraQuestions';
import { BASE } from '../src/legacy/data';
import { BACKUP_APP, makeBackup, parseBackup } from '../src/native/backup';
import { GOLD_MAX, LEAF_MAX, MARKS, blobPath, leafShow, seasonAt, skyAt, treeSvg } from '../src/features/treeArt';
import { fiscalYear, monthLabel, monthSlot, yearMondays, yearStats, yearSubjects, yearTreeSvg, yearsWithData } from '../src/features/yearTree';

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
  const count = (svg: string): number => (svg.match(/<(circle|ellipse|path|rect)\b/g) || []).length;
  const strip = (s: string): string => s.replace(/tr\d+/g, 'ID');

  it('picks the sky from the clock and the season from the month', () => {
    expect([skyAt(5), skyAt(12), skyAt(18), skyAt(23), skyAt(2)]).toEqual(['dawn', 'day', 'dusk', 'night', 'night']);
    expect([seasonAt(3), seasonAt(6), seasonAt(9), seasonAt(0)]).toEqual(['spring', 'summer', 'autumn', 'winter']);
  });

  it('layers the ground like paper and adds grouped accents as the tree grows', () => {
    const path = 'M97 163 Q93 176', pond = 'cx="184" cy="187"', strip = 'M0 186 Q50 180';
    // every scene: a lit top edge and a darker strip in front
    expect(treeSvg(0, { sky: 'day' })).toContain(strip);
    expect(treeSvg(0, { sky: 'day' })).toMatch(/fill="url\(#tr\d+e\)"/);
    // small trees keep the ground calm; the path comes with 大樹, the pond at Lv.40
    expect(treeSvg(2, { sky: 'day' })).not.toContain('l1.2 -4.2');
    expect(treeSvg(4, { sky: 'day' })).not.toContain(path);
    expect(treeSvg(5, { sky: 'day' })).toContain(path);
    expect(treeSvg(38, { sky: 'day' })).not.toContain(pond);
    expect(treeSvg(39, { sky: 'day' })).toContain(pond);
    // no path on snow; fallen leaves in autumn but not at night
    expect(treeSvg(60, { sky: 'day', season: 'winter' })).not.toContain(path);
    expect(treeSvg(60, { sky: 'day', season: 'autumn' })).toContain('fill="#c9773f"');
    expect(treeSvg(60, { sky: 'night', season: 'autumn' })).not.toContain('fill="#c9773f"');
    // no scene, no accents
    expect(treeSvg(60, { sky: 'none' })).not.toContain(strip);
  });

  it('draws square corners when the tree spans the screen (home), rounded ones elsewhere', () => {
    expect(treeSvg(20, { sky: 'day' })).toContain('rx="24"');
    expect(treeSvg(20, { sky: 'day', edge: true })).not.toContain('rx="24"');
  });

  it('changes shape up to Lv.8, then gathers one more mark every 10 levels (they stay)', () => {
    const shapes = [0, 1, 2, 3, 4, 5, 6, 7].map((l) => strip(treeSvg(l, { sky: 'day' }).replace(/aria-label="[^"]*"/, '')));
    expect(new Set(shapes).size).toBe(8);
    const marks = (l: number, sky: 'day' | 'night' = 'day'): number[] => [...treeSvg(l, { sky }).matchAll(/data-mk="(\d)"/g)].map((x) => Number(x[1])).sort();
    expect([7, 17, 27, 37, 47, 57, 67, 77, 87, 97].map((l) => marks(l).length)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 8]);
    expect(marks(87)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]); // earlier marks stay
    expect(marks(87, 'night')).not.toContain(3); // the butterfly sleeps at night
    expect(strip(treeSvg(12, { sky: 'day' })).replace(/Lv\.\d+/, '')).toBe(strip(treeSvg(8, { sky: 'day' })).replace(/Lv\.\d+/, ''));
    expect(MARKS.length).toBe(10);
  });

  it('stays calm: few shapes, at most three blossoms or fruit', () => {
    for (const sky of ['day', 'night'] as const) expect(count(treeSvg(99, { sky, fruit: true, season: 'winter', leaves: 99 }))).toBeLessThan(190);
    expect((treeSvg(7, { fruit: true }).match(/class="fruit"/g) || []).length).toBe(3);
    expect(treeSvg(7, { fruit: true })).not.toContain('#f4b6c8'); // blossoms turn into fruit, not both
  });

  it('draws each mark with few shapes; the animals have shadows on the ground and sleep at night', () => {
    const day = treeSvg(97, { sky: 'day' }),
      night = treeSvg(97, { sky: 'night' });
    const parts = day.split('<g data-mk=').slice(1);
    expect(parts).toHaveLength(8);
    for (const p of parts) expect((p.match(/<(circle|ellipse|path|rect)/g) || []).length).toBeLessThanOrEqual(12);
    expect(day).toContain('mk-tail');
    expect(day).toContain('mk-ear');
    // a contact shadow sits outside the moving group, so it stays put when the bird flies up
    expect(day).toMatch(/opacity="0\.14"\/><\/g><g class="mk mk-bd"/);
    // night: closed eyes, and the animals keep still
    expect(night).toContain('mk-sleep');
    expect(night).not.toMatch(/class="mk mk-(bd|rb)/);
    expect(night).not.toContain('fill="#2b2f3a"');
    expect(day).toContain('fill="#2b2f3a"');
  });

  it('shows collected leaves on the crown, capped so it stays calm', () => {
    const lf = (svg: string): number => ((svg.match(/class="tree-leaf" d="([^"]*)"/) || ['', ''])[1].match(/M/g) || []).length;
    expect(lf(treeSvg(7, { leaves: 0 }))).toBe(0);
    expect(lf(treeSvg(7, { leaves: 5 }))).toBe(5);
    expect(lf(treeSvg(7, { leaves: 11 }))).toBe(11);
    expect(lf(treeSvg(7, { leaves: 300 }))).toBe(LEAF_MAX);
    expect(lf(treeSvg(2, { leaves: 300 }))).toBe(2); // a small tree shows fewer
    expect(lf(treeSvg(0, { leaves: 300 }))).toBe(0); // the seed has no crown
  });

  it('ripens every 12 collected leaves into a golden fruit, so the crown never turns all yellow', () => {
    expect(leafShow(11, 7)).toEqual({ leaves: 11, gold: 0 });
    expect(leafShow(12, 7)).toEqual({ leaves: 0, gold: 1 });
    expect(leafShow(29, 7)).toEqual({ leaves: 5, gold: 2 });
    expect(leafShow(60, 7)).toEqual({ leaves: 0, gold: GOLD_MAX });
    expect(leafShow(999, 7)).toEqual({ leaves: LEAF_MAX, gold: GOLD_MAX }); // full, never more
    expect(leafShow(999, 3)).toEqual({ leaves: 3, gold: 2 }); // small trees show fewer
    expect(leafShow(999, 1)).toEqual({ leaves: 0, gold: 0 }); // no crown yet
    expect(leafShow(-3, 7)).toEqual({ leaves: 0, gold: 0 });
    const gf = (n: number): number => (treeSvg(97, { leaves: n }).match(/class="gold-fruit"/g) || []).length;
    expect([0, 12, 36, 200].map(gf)).toEqual([0, 1, 3, GOLD_MAX]);
  });

  it('keeps winter quiet: snow on the top clumps, no blossoms; clumps grow with the stage', () => {
    const w = treeSvg(7, { season: 'winter' });
    expect(w).toContain('#fbfdff');
    expect(w).not.toContain('#f4b6c8');
    expect(treeSvg(7, { season: 'summer' })).not.toContain('#fbfdff');
    const clumps = (l: number): number => (treeSvg(l).match(/fill="#2a7d4f"/g) || []).length;
    expect([2, 3, 4, 5, 6, 7].map(clumps)).toEqual([3, 4, 5, 7, 7, 7]);
    expect(treeSvg(7, { sky: 'day' })).toContain('stroke-opacity="0.5"'); // the middle hill's lit ridge
  });

  it('unlocks the sky with levels: shooting stars, far mountains, the Milky Way, a seasonal sky', () => {
    const night = (l: number, season: 'summer' | 'autumn' | 'winter' = 'summer'): string => treeSvg(l, { sky: 'night', season });
    expect(night(5)).not.toContain('class="ss');
    expect(night(9)).toContain('class="ss"');
    expect(night(18)).not.toContain('Q132');
    expect(night(19)).toContain('Q132'); // far mountains
    expect(night(28)).not.toContain('#c9d4f0');
    expect(night(29)).toContain('#c9d4f0'); // the Milky Way
    expect(night(59, 'winter')).toContain('#7fe0b4'); // aurora
    expect((night(59, 'autumn').match(/class="ss/g) || []).length).toBe(2);
    // the shooting star is invisible in a still picture (the share card)
    expect(night(39)).toMatch(/class="ss ss-often"[^>]*opacity="0"/);
    // the sun, the moon and the low sun stay on the left, like the light on the crown
    expect(treeSvg(20, { sky: 'dusk' })).toContain('cx="40"');
  });

  it('every level, sky and season: hex colors only, local ids only, no animation on a transformed group', () => {
    for (const sky of ['day', 'dawn', 'dusk', 'night', 'none'] as const)
      for (const season of ['spring', 'summer', 'autumn', 'winter'] as const)
        for (const L of [0, 3, 9, 19, 29, 39, 49, 59, 69, 89, 99])
          for (const dark of [false, true]) {
            const svg = treeSvg(L, { sky, season, dark, fruit: L % 2 === 1, leaves: 12 });
            expect(svg).not.toMatch(/var\(|rgba?\(/);
            const ids = new Set([...svg.matchAll(/ id="([^"]+)"/g)].map((x) => x[1]));
            for (const [, ref] of svg.matchAll(/url\(#([^)]+)\)/g)) expect(ids.has(ref)).toBe(true);
            // CSS animations replace a transform attribute, so animated elements must not have one
            expect(svg).not.toMatch(/<[a-z]+ [^>]*class="(?:mk |mk-wing|mk-glow|ss|tw)[^"]*"[^>]*transform=/);
            expect(svg).not.toMatch(/<[a-z]+ [^>]*transform="[^"]*"[^>]*class="(?:mk |mk-wing|mk-glow|ss|tw)/);
          }
  });

  it('is deterministic apart from the unique ids', () => {
    expect(strip(treeSvg(30, { sky: 'night', fruit: true }))).toBe(strip(treeSvg(30, { sky: 'night', fruit: true })));
    expect(treeSvg(5)).not.toBe(treeSvg(5)); // ids differ, so two trees on one screen never share a gradient
  });

  it('draws a smooth closed crown shape', () => {
    const d = blobPath(100, 80, 40, 30, 6);
    expect(d.startsWith('M')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    expect((d.match(/C/g) || []).length).toBe(24);
  });

  it('has no CSS variables (the share card draws it as an image) and every sky is valid SVG', () => {
    for (const sky of ['day', 'dawn', 'dusk', 'night', 'none'] as const) {
      const svg = treeSvg(7, { sky, fruit: true, dark: true });
      expect(svg).not.toContain('var(');
      expect(new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror')).toBeNull();
    }
    expect(treeSvg(7, { sky: 'night' })).toContain('#f1ead0'); // the moon
  });
});

describe('year tree (April start)', () => {
  it('counts the school year from April, using app days', () => {
    expect([fiscalYear('2026-04-01'), fiscalYear('2027-03-31'), fiscalYear('2026-03-31')]).toEqual([2026, 2026, 2025]);
    expect([monthSlot('2026-04-10'), monthSlot('2027-03-01')]).toEqual([0, 11]);
    expect([monthLabel(0), monthLabel(8), monthLabel(11)]).toEqual(['4月', '12月', '3月']);
  });

  it('sums the year and finds the busiest month and subject', () => {
    const dm = { '2026-04-02': 30, '2026-04-03': 60, '2026-06-01': 20, '2027-03-31': 10, '2027-04-01': 99, '2026-03-31': 50 };
    const st = yearStats(dm, 2026);
    expect([st.days, st.total, st.best]).toEqual([4, 120, 0]);
    expect(yearsWithData(dm, 2026)).toEqual([2027, 2026, 2025]);
    expect(yearSubjects({ '2026-05-01': { 英語: 30, 数学: 10 }, '2026-06-01': { 数学: 40 }, '2025-06-01': { 国語: 99 } }, 2026)).toEqual([['数学', 50], ['英語', 30]]);
  });

  it('lists the Mondays of the year up to today', () => {
    const ws = yearMondays(2026);
    expect(ws[0]).toBe('2026-04-06');
    expect(ws.every((w) => fiscalYear(w) === 2026)).toBe(true);
    expect(yearMondays(2026, '2026-04-20')).toEqual(['2026-04-06', '2026-04-13', '2026-04-20']);
  });

  it('draws one leaf per study day, blossoms and fruit, as valid SVG without CSS variables', () => {
    const dm: Record<string, number> = {};
    for (let d = 1; d <= 28; d++) dm[`2026-05-${String(d).padStart(2, '0')}`] = d * 5;
    const svg = yearTreeSvg(dm, 2026, { flowers: ['2026-05-03'], fruitWeeks: ['2026-05-04'], today: '2026-05-28' });
    expect(svg).not.toContain('var(');
    expect((svg.match(/M[\d.]+ [\d.]+Q/g) || []).length).toBe(28); // leaves
    expect(svg).toContain('#f4b6c8'); // blossom
    expect(svg).toContain('#e2574c'); // fruit
    expect(new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror')).toBeNull();
    // an empty year is still a tree (bare branches), nothing withers
    expect(yearTreeSvg({}, 2026, { today: '2026-05-28' })).toContain('stroke-opacity="0.15"');
  });
});

describe('saved data check (stateGuard)', () => {
  const defaults = { xp: 0, logs: [], q: {}, exam: '', sess: null, todo: [] };
  it('drops prototype keys at every depth', () => {
    const raw = JSON.parse('{"xp":3,"__proto__":{"evil":1},"q":{"a":{"w":0,"m":true,"constructor":{"x":1}}}}');
    const out = cleanState(raw, defaults);
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(Object.keys(out)).toEqual(['xp', 'q']);
    expect(Object.keys((out.q as Record<string, object>).a)).toEqual(['w', 'm']);
  });
  it('drops fields of the wrong type, keeps unknown optional ones, and lets null-default fields hold objects', () => {
    const out = cleanState({ xp: '9', logs: {}, q: [], exam: 5, sess: { t: 1 }, lf: 4 }, defaults);
    expect(out).toEqual({ sess: { t: 1 }, lf: 4 });
  });
  it('drops list items whose id is not a plain number or word (ids go into onclick handlers)', () => {
    const out = cleanState({ todo: [{ id: 1 }, { id: 'i3f9' }, { id: '1);alert(1)//' }, { id: '<b>' }, { id: Infinity }, { t: 'no id' }] }, defaults);
    expect(out.todo).toEqual([{ id: 1 }, { id: 'i3f9' }, { t: 'no id' }]);
    expect(cleanState(null, defaults)).toEqual({});
    expect(cleanState([1, 2], defaults)).toEqual({});
  });
});

describe('review notices', () => {
  const rec = (due: string): ReviewRecord => ({ w: 0, m: true, n: 1, due });
  const today = '2026-12-06';
  it('plans the next review day and one follow-up a few days later', () => {
    const q = { a: rec('2026-12-10'), b: rec('2026-12-20') };
    expect(reviewNoticePlan(q, ['a', 'b'], today, { cap: 20, leftToday: 20, todayOpen: true })).toEqual([
      { day: '2026-12-10', count: 1, nudge: false },
      { day: addDays('2026-12-10', REVIEW_NUDGE_DAYS), count: 1, nudge: true },
    ]);
  });
  it('uses today while its time has not passed, otherwise tomorrow for what is left', () => {
    const q = { a: rec('2026-12-01'), b: rec('2026-12-06') };
    expect(reviewNoticePlan(q, ['a', 'b'], today, { cap: 20, leftToday: 1, todayOpen: true })[0]).toEqual({ day: today, count: 1, nudge: false });
    expect(reviewNoticePlan(q, ['a', 'b'], today, { cap: 20, leftToday: 20, todayOpen: false })[0]).toEqual({ day: '2026-12-07', count: 2, nudge: false });
  });
  it('plans nothing when nothing is in review, and caps the count', () => {
    expect(reviewNoticePlan({}, [], today, { cap: 20, leftToday: 20, todayOpen: true })).toEqual([]);
    const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => ['q' + i, rec('2026-12-07')]));
    expect(reviewNoticePlan(many, Object.keys(many), today, { cap: 20, leftToday: 20, todayOpen: false })[0].count).toBe(20);
  });
});

describe('import fixes', () => {
  it('reads answers 1–4 and A–D (half or full width)', () => {
    expect(['1', '4', 'A', 'd', 'Ｂ', '３', ' 2 '].map(answerNo)).toEqual([1, 4, 1, 4, 2, 3, 2]);
    expect(['0', '5', 'E', '', undefined, '12'].map(answerNo)).toEqual([0, 0, 0, 0, 0, 0]);
  });
  it('skips a four-choice row with a wrong answer number instead of making a card with a wrong answer', () => {
    const r = importQuestions(['問1,ア,イ,ウ,エ,5', '問2,ア,イ,ウ,エ,B', '表,裏'].join('\n'), 'x');
    expect(r.skipped).toBe(1);
    expect(r.questions.map((q) => q.k)).toEqual(['mc', 'card']);
    expect(r.questions[0].a).toBe(1);
  });
  it('keeps an Anki card whose last column is a short tag', () => {
    const r = importQuestions('食べる,to eat,例文,補足,メモ,N5', 'x');
    expect(r.skipped).toBe(0);
    expect(r.questions[0]).toMatchObject({ k: 'card', back: 'to eat' });
  });
  it('keeps formulas with < and > but removes HTML tags', () => {
    expect(cleanField('<ruby>漢字<rt>かんじ</rt></ruby>と<anki-mathjax>x^2</anki-mathjax>')).toBe('漢字かんじとx^2');
    expect(cleanField('x < 5 かつ y > 3')).toBe('x < 5 かつ y > 3');
    expect(cleanField('<b>太字</b><br>次の行<span style="x">s</span>')).toBe(['太字', '次の行s'].join('\n'));
  });
});
