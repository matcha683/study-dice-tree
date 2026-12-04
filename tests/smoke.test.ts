import { beforeAll, describe, expect, it, vi } from 'vitest';
import { exposeOn, mountEngine, restoreState, _state } from '../src/legacy/engine';
import { makeBackup } from '../src/native/backup';
import { addDays } from '../src/features/review';
import { appDay } from '../src/features/day';
import { REMINDER_GUIDE_EVENT } from '../src/native/reminders';

type G = Record<string, (...a: unknown[]) => unknown>;
const g = () => window as unknown as G;
const main = () => document.getElementById('main') as HTMLElement;
const click = (sel: string) => (document.querySelector(sel) as HTMLElement).click();

beforeAll(() => {
  localStorage.clear();
  // Skip the once-a-day 「今日の教材」 question here; it has its own test below.
  const today = appDay();
  localStorage.setItem('sdt', JSON.stringify({ tdq: today }));
  document.body.innerHTML = '<div id="root"></div>';
  mountEngine(document.getElementById('root') as HTMLElement);
  // jsdom evaluates inline onclick="…" in its own inner global (a real browser uses window).
  // Bridge the engine globals into it once through an element property.
  const bridge = document.createElement('button') as HTMLButtonElement & { __g?: object };
  const g0: Record<string, unknown> = {};
  exposeOn(g0);
  bridge.__g = g0;
  bridge.setAttribute('onclick', 'Object.defineProperties(globalThis, Object.getOwnPropertyDescriptors(this.__g))');
  bridge.click();
});

describe('Study Dice Tree engine', () => {
  it('renders the home tab with the tree and nav', () => {
    expect(main().querySelector('h1')?.textContent).toBe('ホーム');
    expect(main().querySelector('svg.tree')).not.toBeNull();
    // ノート (photo grading) needs Claude, so it is hidden outside claude.ai while there are no notes.
    const tabs = [...document.querySelectorAll('#nav button')].map((b) => b.textContent);
    expect(tabs).toHaveLength(8);
    expect(tabs).not.toContain('ノート');
  });

  it.each([
    ['goal', '目標'],
    ['pomo', '集中'],
    ['mat', '教材'],
    ['plan', '計画'],
    ['note', 'ノート'],
    ['quiz', '問題'],
    ['dice', 'サイコロで決める'],
    ['log', '記録'],
    ['home', 'ホーム'],
  ])('renders tab %s', (id, title) => {
    g().go(id);
    expect(main().querySelector('h1')?.textContent).toBe(title);
  });

  it('answers a quiz question and grows xp', () => {
    g().go('quiz');
    const tot = _state().tot;
    click('#o0');
    expect(_state().tot).toBe(tot + 1);
    expect(document.getElementById('fb')?.textContent).toMatch(/正解|不正解/);
  });

  it('inline handlers can reach state (S / tab)', () => {
    g().go('goal');
    (document.getElementById('nt') as HTMLInputElement).value = '過去問を解く';
    g().addTodo();
    expect(_state().todo.at(-1)?.t).toBe('過去問を解く');
    expect(main().textContent).toContain('リマインダー');
  });

  it('first reminder tap opens the guide with the task text', () => {
    const seen: unknown[] = [];
    window.addEventListener(REMINDER_GUIDE_EVENT, (e) => seen.push((e as CustomEvent).detail));
    click('button[data-t]');
    expect(seen).toEqual([{ text: '過去問を解く' }]);
  });

  it('pomodoro start schedules the web fallback timer and pause cancels it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    g().go('pomo');
    g().pTog(); // start
    expect(_state().pm.run).toBe(true);
    await vi.waitFor(() => expect(vi.getTimerCount()).toBeGreaterThan(0));
    const withTimer = vi.getTimerCount();
    g().pTog(); // pause
    expect(_state().pm.run).toBe(false);
    await vi.waitFor(() => expect(vi.getTimerCount()).toBeLessThan(withTimer));
    g().pRes();
    vi.useRealTimers();
  });

  it('study reminders can be added, toggled by weekday and deleted from the home tab', () => {
    g().go('home');
    const add = [...document.querySelectorAll<HTMLButtonElement>('#main button.alt')].find((b) => b.textContent === '＋通学（行き）');
    add?.click();
    expect(_state().rem).toHaveLength(1);
    expect(_state().rem[0]).toMatchObject({ on: true, tm: '07:30', dy: [1, 2, 3, 4, 5] });
    g().remDay(0, 6); // add Saturday
    expect(_state().rem[0].dy).toContain(6);
    g().remDel(0);
    expect(_state().rem).toHaveLength(0);
  });

  it('offers the new subjects as quiz categories and can quiz only 簿記2級', () => {
    g().go('quiz');
    const tags = [...main().querySelectorAll('button.tg')];
    for (const c of ['簿記3級', '簿記2級', '基本情報', 'AI', '統計学']) expect(tags.map((b) => b.textContent)).toContain(c);
    (tags.find((b) => b.textContent === '簿記2級') as HTMLElement).click();
    const z = (window as unknown as { Z: { cur: { cat: string } } }).Z;
    expect(z.cur.cat).toBe('簿記2級');
    expect(main().textContent).toContain('簿記2級');
    (main().querySelector('button.tg.on') as HTMLElement).click(); // back to all subjects
    expect(_state().focus).toHaveLength(0);
  });

  it('hides Claude-only features outside claude.ai', () => {
    g().go('quiz');
    expect(main().textContent).not.toContain('問題をClaudeに作ってもらう');
    expect(main().textContent).toContain('マイ問題を追加');
    g().go('plan');
    expect(main().textContent).not.toContain('Claudeと計画を相談する');
    expect(main().textContent).toContain('claude.ai でこのアプリを開いたときだけ');
    expect(main().textContent).toContain('カレンダー連携');
    g().go('note');
    expect(main().textContent).not.toContain('ノートを撮影');
  });

  it('a wrong answer is scheduled for review tomorrow and shown on home', () => {
    g().go('quiz');
    const before = Object.keys(_state().q).length;
    const z = (window as unknown as { Z: { cur: { id: string; a: number } } }).Z;
    const wrong = z.cur.a === 0 ? 1 : 0;
    const id = z.cur.id;
    click('#o' + wrong);
    expect(Object.keys(_state().q).length).toBeGreaterThanOrEqual(before);
    const today = appDay();
    expect(_state().q[id].due).toBe(addDays(today, 1));
    expect(document.getElementById('fb')?.textContent).toContain('次の復習');
    // Make it due today: the quiz must pick it first and home must count it.
    _state().q[id].due = today;
    g().go('home');
    expect(main().textContent).toContain('今日の復習');
    expect(main().textContent).toMatch(/[1-9]\d*問/);
    (z as { cur: unknown }).cur = null; // the quiz never repeats the question just shown
    g().go('quiz');
    expect(z.cur.id).toBe(id);
    expect(document.getElementById('qc')?.textContent).toContain('復習');
  });

  it('home shows the XP gain from where the bar was last shown', () => {
    _state().hx = Math.max(0, _state().xp - 5);
    g().go('home');
    expect(_state().hx).toBe(_state().xp); // the gain is consumed once
    expect(document.getElementById('hxBar')).not.toBeNull();
    expect(document.getElementById('hxHi')).not.toBeNull(); // highlighted gain
    expect(document.getElementById('hxGain')?.textContent).toMatch(/^\+\d+分の経験値$/);
  });

  it("asks once a day whether today's material is decided; 決まっていない opens the roulette tab", () => {
    _state().tdq = '';
    document.dispatchEvent(new Event('visibilitychange'));
    const pop = document.getElementById('pop');
    expect(pop?.textContent).toContain('今日の教材は決まっていますか');
    const no = [...(pop as HTMLElement).querySelectorAll('button')].find((b) => b.textContent === '決まっていない') as HTMLElement;
    no.click();
    expect(document.getElementById('pop')).toBeNull();
    expect(main().querySelector('h1')?.textContent).toBe('教材');
    // asked already today: no second time
    document.dispatchEvent(new Event('visibilitychange'));
    expect(document.getElementById('pop')).toBeNull();
  });

  it('restores a backup', () => {
    restoreState(makeBackup({ ...JSON.parse(JSON.stringify(_state())), xp: 777, streak: 9 }, {}).sdt, {});
    expect(_state().xp).toBe(777);
    expect(_state().hx).toBe(777); // a restore is not shown as a gain
    expect(main().querySelector('h1')?.textContent).toBe('ホーム');
    expect(main().textContent).toContain('9日');
    g().go('log');
    expect(main().textContent).toContain('データのバックアップ');
  });

  it('dice session start / abort', () => {
    g().go('dice');
    g().setF(0, 3);
    g().start();
    expect(_state().sess?.target).toBe(_state().dv.time[2]);
    expect(main().querySelector('h1')?.textContent).toBe('勉強中');
    g().abortSess();
    expect(_state().sess).toBeNull();
  });
});
