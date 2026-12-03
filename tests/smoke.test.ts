import { beforeAll, describe, expect, it, vi } from 'vitest';
import { exposeOn, mountEngine, _state } from '../src/legacy/engine';
import { REMINDER_GUIDE_EVENT } from '../src/native/reminders';

type G = Record<string, (...a: unknown[]) => unknown>;
const g = () => window as unknown as G;
const main = () => document.getElementById('main') as HTMLElement;
const click = (sel: string) => (document.querySelector(sel) as HTMLElement).click();

beforeAll(() => {
  localStorage.clear();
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
    expect(document.querySelectorAll('#nav button')).toHaveLength(9);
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
