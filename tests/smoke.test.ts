import { beforeAll, describe, expect, it, vi } from 'vitest';
import { dueCheck, exposeOn, mountEngine, onNotificationTap, restoreState, _state } from '../src/legacy/engine';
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

const closeAnyPop = () => document.getElementById('pop')?.remove();

describe('Study Dice Tree engine', () => {
  it('renders the home tab with the tree and nav', () => {
    expect(main().querySelector('h1')?.textContent).toBe('ホーム');
    expect(main().querySelector('svg.tree')).not.toBeNull();
    // ノート (photo grading) needs Claude, so it is hidden outside claude.ai while there are no notes.
    const tabs = [...document.querySelectorAll('#nav button')].map((b) => b.textContent);
    expect(tabs).toEqual(['ホーム', '問題', '集中', '記録', '目標']); // five places that never change
    expect(tabs).not.toContain('ノート');
    expect(tabs).not.toContain('計画'); // only on claude.ai (the calendar is under 目標)
    expect(main().querySelector('#hxTree svg')).not.toBeNull();
    expect(main().querySelector('#hxTree svg')?.innerHTML).not.toContain('rx="24"'); // edge to edge on home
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
    g().pTog(); // start → the 10-second ritual first
    expect(document.getElementById('pop')?.textContent).toContain('集中の準備');
    g().rtGo('pomo');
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
    expect(main().textContent).toContain('復習の予定と通知');
    expect(main().textContent).toMatch(/[1-9]\d*問/);
    (z as { cur: unknown }).cur = null; // the quiz never repeats the question just shown
    (z as unknown as { rc: string[] }).rc = []; // nor one answered in the last 3 questions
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
    expect(document.getElementById('hxGain')?.textContent).toMatch(/^経験値 \+\d+$/);
  });

  it("asks once a day in the next-step card whether today's material is decided; 決まっていない opens the roulette tab", () => {
    closeAnyPop();
    const st = _state();
    const keep = { mat: st.mat, q: st.q, nx: st.nx, dm: st.dm, todo: st.todo };
    st.todo = [];
    st.mat = [{ id: 1, sub: '簿記2級', name: 'テキスト' } as (typeof st.mat)[number]];
    st.q = {}; // no reviews due
    delete st.nx;
    st.dm = {};
    st.tdq = '';
    g().go('home');
    expect(main().textContent).toContain('今日の教材は決まっていますか');
    expect(document.getElementById('pop')).toBeNull(); // no pop: asked inside the card
    const no = [...main().querySelectorAll('button')].find((b) => b.textContent?.startsWith('決まっていない')) as HTMLElement;
    no.click();
    expect(main().querySelector('h1')?.textContent).toBe('教材');
    expect(st.tdq).toBe(appDay());
    g().go('home');
    expect(main().textContent).not.toContain('今日の教材は決まっていますか'); // once a day
    Object.assign(st, keep);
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
    g().rtGo('dice'); // after the ritual
    expect(_state().sess?.target).toBe(_state().dv.time[2]);
    expect(main().querySelector('h1')?.textContent).toBe('勉強中');
    g().abortSess();
    expect(_state().sess).toBeNull();
    expect(_state().fr).toBeNull();
  });

  it('focus session: ritual, full-screen view, gentle leave count, あとで箱 and the reflection', () => {
    g().go('pomo');
    g().pTog();
    (document.getElementById('rtIn') as HTMLInputElement).value = '仕訳を10問';
    g().rtGo('pomo');
    expect(_state().fr?.in).toBe('仕訳を10問');
    expect(document.body.classList.contains('focusing')).toBe(true); // tab bar hidden
    expect(main().textContent).toContain('今やること');
    expect(main().textContent).toContain('先週の同じ曜日のあなた');

    // leave for 30 s → counted once; 「調べ物だった」 undoes it
    const hidden = (v: boolean) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => v });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    hidden(true);
    expect(_state().fr?.la).toBeTypeOf('number');
    (_state().fr as { la: number }).la = Date.now() - 30_000;
    hidden(false);
    expect(_state().fr?.lv).toBe(1);
    expect(main().textContent).toContain('アプリを離れた回数 1回');
    g().lvUndo();
    expect(_state().fr?.lv).toBe(0);
    // a 5-second absence is not counted
    hidden(true);
    (_state().fr as { la: number }).la = Date.now() - 5_000;
    hidden(false);
    expect(_state().fr?.lv).toBe(0);

    (document.getElementById('bx') as HTMLInputElement).value = 'インスタ見たい';
    g().boxAdd();
    expect(_state().box).toContain('インスタ見たい');

    // finish after 2 minutes → reflection
    _state().pm.st = Date.now() - 120_000;
    g().pNext(false);
    const pop = document.getElementById('pop') as HTMLElement;
    expect(pop.textContent).toContain('30秒ふり返り');
    expect(pop.textContent).toContain('インスタ見たい'); // あとで箱 is shown here
    // 「次はここから」 is always visible; only the rating sits in the 「もっと書く」 fold
    expect(document.getElementById('fc4')?.closest('details')).not.toBeNull();
    expect(document.getElementById('rfNx')).not.toBeNull();
    expect(document.getElementById('rfNx')?.closest('details')).toBeNull();
    g().fcSet(4);
    (document.getElementById('rfRc') as HTMLTextAreaElement).value = '仕入は費用';
    (document.getElementById('rfNx') as HTMLInputElement).value = 'p.36の例題3から';
    g().refSave(0);
    expect(_state().logs[0]).toMatchObject({ in: '仕訳を10問', lv: 0, fc: 4, rc: '仕入は費用' });
    expect(_state().fr).toBeNull();
    // a pomodoro: back to the timer, and the break starts by itself (not a focus session)
    expect(main().querySelector('h1')?.textContent).toBe('集中');
    expect(_state().pm).toMatchObject({ run: true, ph: 'b' });
    expect(document.body.classList.contains('focusing')).toBe(false);
    g().pRes();
    _state().pm.ph = 'w';
    // 「次はここから」 leads the home card and fills the next ritual
    expect(_state().nx).toBe('p.36の例題3から');
    _state().q = Object.fromEntries(Object.entries(_state().q).map(([k, v]) => [k, { ...v, due: '2999-01-01' }]));
    g().go('home');
    expect(main().textContent).toContain('次はここから');
    g().nxDone(); // 「これは済んだ」
    expect(_state().nx).toBeUndefined();
    _state().nx = 'p.36の例題3から';
    g().pTog();
    expect((document.getElementById('rtIn') as HTMLInputElement).value).toBe('p.36の例題3から');
    g().rtGo('pomo'); // used up as this session's intention
    expect(_state().fr?.in).toBe('p.36の例題3から');
    expect(_state().nx).toBeUndefined();
    g().pRes(); // reset within 10 seconds: nothing recorded, so the note comes back
    expect(_state().nx).toBe('p.36の例題3から');
    // on a review day the note still shows under the review card
    const q0 = _state().q;
    _state().q = Object.fromEntries(Object.entries(q0).map(([k, v]) => [k, { ...v, due: '2000-01-01', n: 1 }]));
    closeAnyPop();
    g().go('home');
    expect(main().textContent).toContain('そのあと：p.36の例題3から');
    _state().q = q0;
    delete _state().nx;
    closeAnyPop();
    g().go('log');
    expect(main().textContent).toContain('集中のふり返り');
    expect(main().textContent).toContain('勉強記録カード');
  });

  it('2分だけ starts a quick session and offers to keep going', () => {
    g().go('home');
    g().qk2();
    expect(_state().sess).toMatchObject({ mode: 'time', target: 2, q: 1 });
    expect(main().querySelector('h1')?.textContent).toBe('勉強中');
    _state().sess!.t = Date.now() - 130_000;
    g().finish();
    expect(document.getElementById('pop')?.textContent).toContain('もう少し続ける');
    expect(document.getElementById('rfNx')).not.toBeNull(); // 「次はここから」 here too
    g().refSave(10);
    expect(_state().sess?.target).toBe(10);
    g().abortSess();
  });

  it('「ここでおわる」 after 2分だけ keeps what was written as 「次はここから」', () => {
    closeAnyPop();
    g().go('home');
    g().qk2();
    _state().sess!.t = Date.now() - 130_000;
    g().finish();
    (document.getElementById('rfNx') as HTMLInputElement).value = '単語の続きから';
    g().refSave(0);
    expect(_state().nx).toBe('単語の続きから');
    expect(document.getElementById('pop')).toBeNull();
    delete _state().nx;
  });

  it('picking ポモドーロ on the dice page opens a paused timer as it is', () => {
    closeAnyPop();
    const pm = _state().pm,
      before = { ...pm };
    try {
      g().pgGo('dice');
      Object.assign(pm, { act: 1, run: false, mode: 'c' });
      g().pgGo('p');
      expect(g().tab).toBe('pomo');
      expect(main().querySelector('h1')?.textContent).toBe('集中'); // the screen follows the tab
      expect(pm.mode).toBe('c'); // a paused timer keeps its mode
    } finally {
      Object.assign(pm, before);
      g().go('home');
    }
  });

  it('「集中タイムで始める」 opens the 10-second ritual at once, and a started focus ends with 「終了して記録」', () => {
    closeAnyPop();
    g().go('home');
    const rtOff = _state().rtOff;
    delete _state().rtOff;
    try {
      g().nextGo('pomo');
      expect(g().tab).toBe('pomo');
      expect(document.getElementById('rtIn')).not.toBeNull(); // the ritual, without pressing 開始
      g().rtGo('pomo');
      expect(_state().pm.run).toBe(true);
      expect(main().textContent).toContain('終了して記録');
      expect(main().textContent).not.toContain('スキップ');
      // already running: the card only shows it again, no second ritual
      g().nextGo('pomo');
      expect(document.getElementById('rtIn')).toBeNull();
    } finally {
      g().pRes();
      closeAnyPop();
      _state().pm.ph = 'w';
      if (rtOff) _state().rtOff = rtOff;
      g().go('home');
    }
  });

  it('a review notification opens the question tab, not 1問だけ', () => {
    closeAnyPop();
    g().go('home');
    onNotificationTap('review');
    expect(g().tab).toBe('quiz');
    expect((window as unknown as { Z: { one?: boolean } }).Z.one).toBeFalsy();
    g().go('home');
  });

  it('after a dice session the reflection sits on the home screen and ignores a background tap', () => {
    g().qk2();
    expect(document.body.classList.contains('focusing')).toBe(true);
    _state().sess!.t = Date.now() - 130_000;
    g().finish();
    expect(main().querySelector('h1')?.textContent).toBe('ホーム'); // not the stale 勉強中 view
    expect(document.body.classList.contains('focusing')).toBe(false); // tab bar back
    const pop = document.getElementById('pop') as HTMLElement;
    pop.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(document.getElementById('pop')).not.toBeNull(); // unsaved recall text is kept
    expect(_state().hx).toBeLessThan(_state().xp); // the XP waits while the record is open
    expect(document.getElementById('hxGain')?.textContent ?? '').toBe('');
    g().refSkip();
    expect(document.getElementById('pop')).toBeNull();
    expect(_state().hx).toBe(_state().xp); // closed → the gain plays on home
    expect(document.getElementById('hxGain')?.textContent).toMatch(/^経験値 \+\d+$/);
  });

  it('1問だけ lets the user stop after one answer', () => {
    g().qk1();
    expect(main().textContent).toContain('1問だけモード');
    click('#o0');
    expect(document.getElementById('fb')?.textContent).toContain('ここでおわる');
    g().oneStop();
    expect(main().querySelector('h1')?.textContent).toBe('ホーム');
  });

  it('a confident wrong answer comes back the same day', () => {
    _state().cfOn = true; // opt-in
    g().go('quiz');
    const z = (window as unknown as { Z: { cur: { id: string; a: number } } }).Z;
    g().cfSet('sure');
    expect(document.getElementById('cf-sure')?.classList.contains('on')).toBe(true);
    const id = z.cur.id;
    click('#o' + (z.cur.a === 0 ? 1 : 0));
    expect(_state().q[id].due).toBe(appDay());
    expect(document.getElementById('fb')?.textContent).toContain('今日のうちにもう一度');
    _state().cfOn = false;
  });

  it('reminder text from 「いつ・何を」 and the weekly day goal', () => {
    g().go('home');
    g().remAdd(0);
    g().remTpl(0);
    (document.getElementById('rtW') as HTMLSelectElement).value = '寝る前に';
    (document.getElementById('rtA') as HTMLSelectElement).value = '問題を1問だけ解く';
    g().remTplSet(0);
    expect(_state().rem[0].m).toBe('寝る前に、問題を1問だけ解く。');
    g().remDel(0);
    g().wdSet('3');
    expect(_state().wd).toBe(3);
    expect(main().textContent).toMatch(/\d \/ 3日/);
  });

  it('first-run setup: subjects, a reminder from 「いつ」, then one question', () => {
    closeAnyPop();
    const st = _state();
    const before = { ob: st.ob, focus: st.focus, rem: st.rem, exam: st.exam, mat: st.mat, sel: { ...st.sel } };
    st.mat = [];
    st.sel.m = '';
    st.ob = false;
    st.sess = null;
    st.pm.run = false;
    document.dispatchEvent(new Event('visibilitychange'));
    let pop = document.getElementById('pop') as HTMLElement;
    expect(pop.textContent).toContain('はじめての設定 1/3');
    pop.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(document.getElementById('pop')).not.toBeNull(); // not closed by a background tap
    g().obCat(0);
    g().obNext(2);
    pop = document.getElementById('pop') as HTMLElement;
    expect(pop.textContent).toContain('いつ勉強しますか');
    (document.getElementById('obW') as HTMLSelectElement).value = '寝る前に';
    (document.getElementById('obTm') as HTMLInputElement).value = '22:30';
    const nRem = _state().rem.length;
    g().obNext(3);
    expect(_state().focus.length).toBe(1);
    // the chosen subject is also a material (and selected), so the first record is not 「未設定」
    expect(_state().mat.map((m) => m.sub)).toEqual(_state().focus);
    expect(_state().sel.m).toBe(_state().mat[0].id);
    expect(_state().rem.length).toBe(nRem + 1);
    expect(_state().rem[nRem]).toMatchObject({ tm: '22:30', m: '寝る前に、問題を1問だけ解く。', on: true });
    g().obDone(true);
    expect(_state().ob).toBe(true);
    expect(main().textContent).toContain('1問だけモード');
    Object.assign(_state(), before);
    (window as unknown as { Z: { one: boolean } }).Z.one = false;
  });

  it('only one pop per launch: an open pop is never replaced', () => {
    closeAnyPop();
    _state().ob = true;
    _state().tdq = '';
    _state().wk = '';
    g().go('home');
    document.dispatchEvent(new Event('visibilitychange'));
    const first = document.getElementById('pop')?.textContent || '';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(document.getElementById('pop')?.textContent || '').toBe(first);
    closeAnyPop();
    _state().wk = '9999-12-31';
    _state().tdq = '9999-12-31';
  });

  it('home leads with one next step and folds the rest', () => {
    g().go('home');
    const card = main().querySelector('.card') as HTMLElement;
    expect(card.textContent).toMatch(/次にやること|今日は\d+分勉強しました/);
    expect(main().querySelectorAll('details').length).toBeGreaterThanOrEqual(4);
    expect(main().textContent).not.toContain('合格予測率');
    expect(main().textContent).toContain('直近の正答率');
    g().hOpen('rem', true);
    g().render();
    const rem = [...main().querySelectorAll('details')].find((d) => d.querySelector('summary')?.textContent?.startsWith('学習リマインダー')) as HTMLDetailsElement;
    expect(rem.open).toBe(true);
    g().hOpen('rem', false);
  });

  it('records recent answers for 直近の正答率 and shows it after answering', () => {
    g().go('quiz');
    const n = (_state().ra || []).length;
    click('#o0');
    expect((_state().ra || []).length).toBe(Math.min(20, n + 1));
    expect(document.getElementById('fb')?.textContent).toMatch(/直近\d+問の正答率 \d+%/);
  });

  it('ritual checklist only the first time; the away notice is opt-in', () => {
    closeAnyPop();
    _state().rtSeen = false;
    g().go('pomo');
    g().pRes();
    closeAnyPop();
    _state().pm.ph = 'w'; // an earlier test left the timer in a break
    g().pTog();
    expect(document.getElementById('pop')?.textContent).toContain('この確認は初回だけ');
    g().rtGo('pomo');
    g().pRes();
    closeAnyPop();
    _state().pm.ph = 'w';
    g().pTog();
    expect(document.getElementById('pop')?.textContent).toContain('集中の準備');
    expect(document.getElementById('pop')?.textContent).not.toContain('この確認は初回だけ');
    closeAnyPop();
    expect(_state().awOn).toBe(false);
    g().go('pomo');
    expect(main().textContent).toContain('1回だけ通知する');
  });

  it('reminds to save a backup after 14 days', () => {
    _state().bk = '2000-01-01';
    g().go('home');
    expect(main().textContent).toMatch(/最後のバックアップから\d+日たちました/);
    _state().bk = appDay();
    g().go('home');
    expect(main().textContent).not.toContain('最後のバックアップから');
  });

  it('multiple choice: recall first, then the choices; a mistake asks for a one-line explanation', () => {
    _state().rcOff = false;
    _state().sxOn = true; // opt-in
    _state().focus = [];
    g().go('quiz');
    g().qSetup();
    const z = (window as unknown as { Z: { cur: { id: string; a: number; k?: string } } }).Z;
    if ((z.cur.k || 'mc') === 'mc') {
      expect(document.getElementById('chs')?.hasAttribute('hidden')).toBe(true);
      g().qReveal();
      expect(document.getElementById('chs')?.hasAttribute('hidden')).toBe(false);
      const id = z.cur.id;
      click('#o' + (z.cur.a === 0 ? 1 : 0));
      (document.getElementById('sx') as HTMLInputElement).value = '仕入は費用なので借方';
      g().sxSave();
      expect(_state().q[id].x).toBe('仕入は費用なので借方');
    }
  });

  it('imports flashcards, practises them and deletes the deck', () => {
    g().go('quiz');
    (document.getElementById('imC') as HTMLInputElement).value = '英単語';
    (document.getElementById('imT') as HTMLTextAreaElement).value = 'apple\tりんご\nbook\t本';
    g().impRun();
    expect(_state().custom.filter((q) => q.cat === '英単語')).toHaveLength(2);
    expect(_state().focus).toEqual(['英単語']);
    expect(main().textContent).toContain('英単語　2問');
    g().qSetup();
    expect(document.getElementById('qc')?.textContent).toContain('答えを見る');
    g().cardShow();
    expect(document.getElementById('cb')?.textContent).toMatch(/りんご|本/);
    const z = (window as unknown as { Z: { cur: { id: string } } }).Z;
    const id = z.cur.id;
    g().cardRate(1); // あやふや → tomorrow
    expect(_state().q[id].due).toBe(addDays(appDay(), 1));
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    g().impDel(0);
    confirmSpy.mockRestore();
    expect(_state().custom.filter((q) => q.cat === '英単語')).toHaveLength(0);
    expect(_state().focus).toEqual([]);
  });

  it('a broken streak does not shrink the tree', () => {
    const xp = _state().xp;
    _state().last = addDays(appDay(), -5);
    _state().dropped = '';
    g().go('home');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(_state().xp).toBe(xp);
    expect(_state().streak).toBe(0);
  });

  it('home review count matches the selected subjects and is capped per day', () => {
    closeAnyPop();
    const st = _state();
    const keep = { q: st.q, focus: st.focus, rvd: st.rvd, rvMax: st.rvMax };
    const today = appDay();
    g().go('quiz');
    const cats = [...main().querySelectorAll('#qset .tg')].map((b) => b.textContent as string);
    expect(cats.length).toBeGreaterThan(1);
    st.q = {};
    st.focus = [cats[0]];
    delete st.rvd;
    st.rvMax = 3;
    g().go('home');
    expect(main().textContent).not.toMatch(/復習 \d+問/);
    // make every question of the first subject due
    g().go('quiz');
    const z = (window as unknown as { Z: { cur: { id: string; cat: string } | null } }).Z;
    for (let i = 0; i < 6; i++) {
      g().qSetup();
      if (z.cur) st.q[z.cur.id] = { w: 1, m: false, n: 0, due: today };
    }
    const dueInFocus = Object.keys(st.q).length;
    g().go('home');
    expect(main().textContent).toContain(`復習 ${Math.min(3, dueInFocus)}問`); // capped at 3
    // answering a due review counts against the cap
    g().go('quiz');
    g().qSetup();
    click('#o0');
    expect(_state().rvd?.n).toBe(1);
    Object.assign(st, keep);
  });

  it('welcomes the user back after 3+ days without showing the backlog', () => {
    closeAnyPop();
    const st = _state();
    const keep = { last: st.last, wb: st.wb, rvd: st.rvd, lo: st.lo };
    st.ob = true;
    st.last = addDays(appDay(), -6);
    st.lo = addDays(appDay(), -6); // last opened 6 days ago
    st.wb = '';
    document.dispatchEvent(new Event('visibilitychange'));
    const pop = document.getElementById('pop') as HTMLElement;
    expect(pop.textContent).toContain('おかえりなさい');
    expect(pop.textContent).toContain('積み上げは消えていません');
    expect(st.rvd).toMatchObject({ d: appDay(), n: 0, lim: 5 });
    g().backGo('home');
    expect(document.getElementById('pop')).toBeNull();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(document.getElementById('pop')?.textContent || '').not.toContain('おかえりなさい'); // once a day
    closeAnyPop();
    Object.assign(st, keep);
  });

  it('after the exam: look back, how it felt, and the next goal', () => {
    closeAnyPop();
    const st = _state();
    const keep = { exam: st.exam, exd: st.exd, wd: st.wd, last: st.last, wb: st.wb };
    st.last = appDay();
    st.exam = addDays(appDay(), -2);
    st.exd = '';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(document.getElementById('pop')?.textContent).toContain('おつかれさまでした');
    const exam = st.exam;
    g().exFeel('ふつう');
    g().exFeel('ふつう'); // asked twice: recorded once
    expect(st.exh?.filter((x) => x.d === exam)).toEqual([{ d: exam, f: 'ふつう' }]);
    g().exNext('light');
    expect(st.wd).toBe(1);
    expect(st.exd).toBe(exam);
    expect(st.exam).toBe(''); // no 「試験まで：終了」 left
    document.dispatchEvent(new Event('visibilitychange'));
    expect(document.getElementById('pop')?.textContent || '').not.toContain('試験');
    closeAnyPop();
    Object.assign(st, keep);
  });

  it('the weekly goal leads the stats and puts fruit on the tree', () => {
    const st = _state();
    const keep = { wd: st.wd, dm: st.dm };
    st.wd = 1;
    st.dm = { ...st.dm, [appDay()]: 30 };
    g().go('home');
    expect(main().textContent).toContain('1 / 1日');
    expect(main().querySelectorAll('#hxTree .fruit').length).toBe(3);
    expect(main().textContent).toContain('木に実がなりました');
    st.wd = 7;
    st.dm = {};
    g().go('home');
    expect(main().querySelectorAll('#hxTree .fruit').length).toBe(0);
    Object.assign(st, keep);
  });

  it('the quiz screen shows only the question; settings are folded', () => {
    g().go('quiz');
    const det = document.getElementById('qset') as HTMLDetailsElement;
    expect(det.open).toBe(false);
    expect(det.textContent).toContain('出題する分野');
    expect(det.textContent).toContain('問題をまとめて取り込む');
    expect(det.textContent).toContain('1日の復習の上限');
    expect(document.getElementById('cf-sure')).toBeNull(); // confidence is opt-in
  });

  it('a dice session never starts a paused pomodoro break', () => {
    closeAnyPop();
    const st = _state();
    st.pm.ph = 'b';
    st.pm.run = false;
    g().qk2();
    st.sess!.t = Date.now() - 400_000; // 6+ minutes: the full reflection
    g().finish();
    g().refSkip();
    expect(main().querySelector('h1')?.textContent).toBe('ホーム');
    expect(st.pm.run).toBe(false);
    st.pm.ph = 'w';
  });

  it('says when today\u2019s reviews are done', () => {
    closeAnyPop();
    const st = _state();
    const keep = { q: st.q, rvd: st.rvd, focus: st.focus, rvMax: st.rvMax };
    st.focus = [];
    st.q = {};
    st.rvMax = 1;
    st.rvd = undefined;
    g().go('quiz');
    const z = (window as unknown as { Z: { cur: { id: string } | null; rc: string[] } }).Z;
    st.q[(z.cur as { id: string }).id] = { w: 1, m: false, n: 0, due: appDay() };
    z.cur = null; // the quiz never repeats the question on screen
    z.rc = [];
    g().qSetup(); // the due one comes first
    click('#o0');
    expect(document.getElementById('fb')?.textContent).toContain('今日の復習はおわりです');
    g().go('home');
    expect(main().textContent).toContain('今日の復習はおわりです');
    Object.assign(st, keep);
  });

  it('next-step card: soft after studying, 「十分」 when enough, and it can be folded for today', () => {
    closeAnyPop();
    const st = _state();
    const keep = { q: st.q, nx: st.nx, dm: st.dm, hd: st.hd, nudge: st.nudge, wd: st.wd, sess: st.sess, todo: st.todo, mat: st.mat };
    st.todo = [];
    st.mat = []; // (the first-run setup adds the chosen subjects as materials, which asks 「今日の教材」 first)
    st.q = {};
    delete st.nx;
    st.sess = null;
    st.wd = 7;
    const card = () => main().querySelector('.nxt') as HTMLElement;
    // before studying: one primary action, the alternatives do not repeat it
    st.dm = {};
    g().go('home');
    expect(card().querySelector('.nxt-go')?.textContent).toBe('2分だけやる');
    expect([...card().querySelectorAll('.nxt-alt button')].map((b) => b.textContent)).not.toContain('2分だけ');
    // studied a little: facts first, no big button, 「今日はここまで」 beside the option
    st.dm = { [appDay()]: 10 };
    g().go('home');
    expect(card().textContent).toContain('今日は10分。おつかれさまでした');
    expect(card().querySelector('.nxt-go')).toBeNull();
    expect(card().textContent).toContain('今日はここまで');
    // enough for today
    st.dm = { [appDay()]: 45 };
    g().go('home');
    expect(card().textContent).toContain('今日はここまでで十分です');
    // fold for the rest of the day
    g().hdSet(true);
    expect(card().textContent).toContain('今日 45分 ✓');
    expect(st.hd).toBe(appDay());
    g().hdSet(false);
    expect(card().textContent).toContain('今日はここまでで十分です');
    // 「勧めない」: one line right after studying
    st.nudge = 'off';
    st.dm = { [appDay()]: 5 };
    g().go('home');
    expect(card().textContent).toContain('今日 5分 ✓');
    expect(card().textContent).not.toContain('元に戻す'); // nothing the user chose, so nothing to undo
    // resting before studying: no check mark for 0 minutes
    st.nudge = undefined;
    st.dm = {};
    g().go('home');
    g().hdSet(true);
    expect(card().textContent).toContain('今日はお休み');
    expect(card().textContent).not.toContain('✓');
    // reviews due are never folded away
    g().go('quiz');
    const qid = (window as unknown as { Z: { cur: { id: string } } }).Z.cur.id;
    st.q = { [qid]: { a: 1, c: 1, due: appDay(), n: 1 } as never };
    g().go('home');
    expect(card().textContent).toContain('復習は明日に回ります'); // folded by the user's own choice
    delete st.hd;
    Object.assign(st, keep);
  });

  it('home stats skip an unset exam date and section titles are not repeated', () => {
    const st = _state();
    const keep = st.exam;
    st.exam = '';
    g().go('home');
    expect(main().textContent).not.toContain('試験まで');
    expect(main().textContent).toContain('今日の勉強');
    const rv = [...main().querySelectorAll('details')].find((d) => d.querySelector('summary')?.textContent === '復習の予定と通知') as HTMLElement;
    expect(rv.querySelector('h2')).toBeNull();
    st.exam = keep;
  });

  it('setting: after a pomodoro record, home shows the XP while the break starts', () => {
    closeAnyPop();
    const st = _state();
    const keep = { rtOff: st.rtOff, rfOff: st.rfOff, pmHome: st.pmHome, mode: st.pm.mode };
    st.rtOff = true;
    st.rfOff = false;
    st.pmHome = true;
    g().go('pomo');
    g().pRes();
    st.pm.mode = 'p';
    st.pm.ph = 'w';
    g().pTog();
    expect(st.pm.run).toBe(true);
    st.pm.st = Date.now() - 120_000;
    g().pNext(false);
    expect(st.hx).toBeLessThan(st.xp); // waits while the record is open
    g().refSkip();
    expect(main().querySelector('h1')?.textContent).toBe('ホーム');
    expect(st.pm).toMatchObject({ run: true, ph: 'b' });
    expect(st.hx).toBe(st.xp);
    expect(document.getElementById('hxGain')?.textContent).toMatch(/^経験値 \+\d+$/);
    g().pRes();
    Object.assign(st, { rtOff: keep.rtOff, rfOff: keep.rfOff, pmHome: keep.pmHome });
    st.pm.mode = keep.mode;
  });

  it('a todo for today leads the next-step card; old todos are carried over, not mixed into today', () => {
    closeAnyPop();
    const st = _state();
    const keep = { todo: st.todo, q: st.q, nx: st.nx, dm: st.dm, hd: st.hd, rtOff: st.rtOff };
    st.q = {};
    delete st.nx;
    delete st.hd;
    st.dm = {};
    st.todo = [
      { id: 501, t: '英単語50個', done: false, d: appDay(), dd: '' },
      { id: 502, t: '先週の宿題', done: false, d: '2020-01-01', dd: '' },
    ];
    g().go('home');
    const card = main().querySelector('.nxt') as HTMLElement;
    expect(card.textContent).toContain('英単語50個');
    expect(card.textContent).toContain('今日は休む');
    g().nextGo('todo');
    expect(st.nx).toBeUndefined(); // 「次はここから」 stays the user's own words
    st.rtOff = false;
    g().pRes();
    st.fr = null;
    st.sess = null;
    Object.assign(st.pm, { run: false, act: 0, ph: "w" });
    g().pTog(); // the 10-second ritual opens with the todo as the intention
    expect((document.getElementById('rtIn') as HTMLInputElement).value).toBe('英単語50個');
    g().closePop();
    g().go('home');
    // 「これは済んだ」 on the todo card completes it
    const done = [...(main().querySelector('.nxt') as HTMLElement).querySelectorAll('button')].find((b) => b.textContent === 'これは済んだ') as HTMLButtonElement;
    done.click();
    expect(st.todo.find((y) => y.id === 501)?.done).toBe(true);
    g().go('goal');
    expect(main().textContent).toContain('前の日からの持ち越し（1件）');
    expect(main().textContent).toContain('1/1 達成'); // done today still counts today
    g().todoMove(502);
    expect(main().textContent).toContain('1/2 達成');
    expect(main().textContent).toContain('合計の勉強時間');
    Object.assign(st, keep);
  });

  it('home shows today\'s missions and resting on a review day folds the card and keeps the reviews', () => {
    closeAnyPop();
    g().go('home');
    expect(main().textContent).toContain('今日のミッション');
    const st = _state();
    const keep = { q: st.q, hd: st.hd };
    g().go('quiz');
    const qid = (window as unknown as { Z: { cur: { id: string } } }).Z.cur.id;
    st.q = { [qid]: { a: 1, c: 1, due: appDay(), n: 1 } as never };
    g().go('home');
    const card = main().querySelector('.nxt') as HTMLElement;
    expect(card.textContent).toMatch(/復習 \d+問/);
    g().hdSet(true);
    expect((main().querySelector('.nxt') as HTMLElement).textContent).toContain('復習は明日に回ります');
    expect(st.q[qid].due).toBe(appDay()); // nothing is rescheduled
    g().hdSet(false);
    Object.assign(st, keep);
  });

  it('年度の木: home links to it, the log tab shows the year, months open their days', () => {
    closeAnyPop();
    const st = _state();
    const keep = { dm: st.dm, agg: st.agg };
    const fy = Number(appDay().slice(0, 4)) - (Number(appDay().slice(5, 7)) < 4 ? 1 : 0);
    st.dm = { ...st.dm, [`${fy}-04-02`]: 40, [`${fy}-04-03`]: 95 };
    st.agg = { ...st.agg, [`${fy}-04-02`]: { 英語: 40 }, [`${fy}-04-03`]: { 英語: 95 } };
    g().go('home');
    expect(main().textContent).toContain(`${fy}年度の木：勉強した日`);
    g().yrOpen();
    expect(main().querySelector('h1')?.textContent).toBe('記録');
    const card = document.getElementById('yrCard') as HTMLElement;
    expect(card.querySelector('svg.yeartree')).not.toBeNull();
    expect(card.textContent).toContain('多かった分野 英語');
    st.agg = { ...st.agg, [`${fy}-04-03`]: { '<img src=x onerror=alert(1)>': 999 } };
    g().yrSel(fy);
    expect(document.querySelector('#yrCard img')).toBeNull(); // subject names are escaped
    g().yrMon(0); // 4月
    expect((document.getElementById('yrCard') as HTMLElement).textContent).toMatch(/4\/2.*40分/);
    g().yrMon(0);
    Object.assign(st, keep);
  });

  it('a new school year shows last year\'s tree once, as the one pop of the launch', () => {
    closeAnyPop();
    const st = _state();
    const fy = Number(appDay().slice(0, 4)) - (Number(appDay().slice(5, 7)) < 4 ? 1 : 0);
    const keep = { yr: st.yr, dm: st.dm, lo: st.lo, wk: st.wk, exam: st.exam };
    st.lo = appDay(); // not a comeback
    st.exam = '';
    st.dm = { ...st.dm, [`${fy - 1}-05-10`]: 60 };
    st.yr = fy - 1;
    document.dispatchEvent(new Event('visibilitychange'));
    const pop = document.getElementById('pop') as HTMLElement;
    expect(pop.textContent).toContain(`${fy - 1}年度の木`);
    expect(pop.querySelector('svg.yeartree')).not.toBeNull();
    expect(st.yr).toBe(fy);
    g().closePop();
    document.dispatchEvent(new Event('visibilitychange')); // only once
    expect(document.getElementById('pop')?.textContent ?? '').not.toContain('年度の木');
    closeAnyPop();
    // first run of the feature: nothing to look back on
    st.yr = undefined;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(st.yr).toBe(fy);
    closeAnyPop();
    Object.assign(st, keep);
  });

  it('weekly summary story and the pull-back guide are sent to React', () => {
    const got: string[] = [];
    window.addEventListener('sdt:story', (e) => got.push(String((e as CustomEvent).detail.slides.length)));
    window.addEventListener('sdt:pullback-guide', () => got.push('guide'));
    g().wrapShow();
    g().pbGuide();
    expect(got).toEqual(['5', 'guide']);
  });

  it('puts the most used tabs first', () => {
    closeAnyPop();
    g().go('home');
    const tabs = [...document.querySelectorAll('#nav button')].map((b) => b.textContent);
    expect(tabs.slice(0, 5)).toEqual(['ホーム', '問題', '集中', '記録', '目標']);
  });

  it('groups pages under five tabs: the active one is marked, pages switch with the segment at the top', () => {
    closeAnyPop();
    g().go('home');
    const navBtn = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('#nav button')].find((b) => b.textContent === label)!;
    expect(navBtn('ホーム').getAttribute('aria-current')).toBe('page');
    expect(main().querySelector('.pgseg')).toBeNull(); // home has one page
    // 目標 holds 目標 and 教材 (計画 only on claude.ai or with a plan)
    navBtn('目標').click();
    expect(main().querySelector('h1')?.textContent).toBe('目標');
    const seg = () => [...main().querySelectorAll<HTMLButtonElement>('.pgseg button')];
    expect(seg().map((b) => b.textContent)).toEqual(['目標', '教材']);
    seg()[1].click();
    expect(main().querySelector('h1')?.textContent).toBe('教材');
    expect(navBtn('目標').classList.contains('on')).toBe(true);
    // leaving and coming back opens the page used last
    navBtn('ホーム').click();
    navBtn('目標').click();
    expect(main().querySelector('h1')?.textContent).toBe('教材');
    // the segment sits under the title
    expect(main().querySelector('h1 + .pgseg')).not.toBeNull();
    // 集中: one row of choices (the timer's two modes and the dice), no second switch below
    navBtn('集中').click();
    expect(seg().map((b) => b.textContent)).toEqual(['ポモドーロ', '時間指定', 'サイコロ']);
    expect(main().querySelector('.seg')).toBeNull();
    seg()[1].click();
    expect(_state().pm.mode).toBe('c');
    expect(seg()[1].getAttribute('aria-current')).toBe('true');
    seg()[0].click();
    expect(_state().pm.mode).toBe('p');
    seg()[2].click();
    expect(main().querySelector('h1')?.textContent).toBe('サイコロで決める');
    expect(navBtn('集中').getAttribute('aria-current')).toBe('page');
    g().go('home');
    navBtn('集中').click();
    expect(main().querySelector('h1')?.textContent).toBe('サイコロで決める'); // the page picked last
    seg()[0].click();
    g().go('home');
  });

  it('does not remember pages opened automatically, and ignores unknown places', () => {
    closeAnyPop();
    g().go('home');
    const navBtn = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('#nav button')].find((b) => b.textContent === label)!;
    navBtn('目標').click();
    [...main().querySelectorAll<HTMLButtonElement>('.pgseg button')][0].click(); // back to 目標
    (window as unknown as { tab: string }).tab = 'mat'; // e.g. the roulette opening 教材
    g().render();
    g().go('home');
    navBtn('目標').click();
    expect(main().querySelector('h1')?.textContent).toBe('目標');
    g().goNav('nope');
    expect(g().tab).toBe('goal');
    g().go('home');
  });

  it('shows 計画 in the 目標 segment once there is a plan', () => {
    closeAnyPop();
    const st = _state(),
      plan = st.plan;
    try {
      st.plan = { title: 'テスト', days: [] } as unknown as typeof st.plan;
      g().goNav('goal');
      expect([...main().querySelectorAll('.pgseg button')].map((b) => b.textContent)).toEqual(['目標', '教材', '計画']);
    } finally {
      st.plan = plan;
      g().go('home');
    }
  });

  it('opens the running dice session from the 集中 tab', () => {
    closeAnyPop();
    g().go('pomo');
    g().go('home');
    const st = _state(),
      sess = st.sess;
    try {
      st.sess = { mode: 'time', target: 30, t: Date.now(), n: 0, lab: '' };
      g().goNav('focus');
      expect(g().tab).toBe('dice');
    } finally {
      st.sess = sess;
      g().go('home');
    }
  });

  it('opens the running pomodoro from the 集中 tab even after the dice was picked', () => {
    closeAnyPop();
    const st = _state(),
      run = st.pm.run;
    try {
      g().pgGo('dice');
      g().go('home');
      st.pm.run = true;
      g().goNav('focus');
      expect(g().tab).toBe('pomo');
    } finally {
      st.pm.run = run;
      g().pgGo('p');
      g().go('home');
    }
  });

  it('shows a quiet dot on 問題 when reviews are due today, with a spoken label', () => {
    closeAnyPop();
    g().go('home');
    const q = _state().q,
      id = Object.keys(q)[0] || 'k1',
      before = q[id];
    q[id] = { ...(before || { w: 1, m: false }), due: '2000-01-01', n: 1 };
    g().render();
    const quiz = [...document.querySelectorAll<HTMLButtonElement>('#nav button')].find((b) => b.textContent === '問題')!;
    expect(quiz.querySelector('.nd')).not.toBeNull();
    expect(quiz.getAttribute('aria-label')).toBe('問題（今日の復習あり）');
    // not on the 問題 tab itself
    g().go('quiz');
    expect(document.querySelector('#nav button[aria-current] .nd')).toBeNull();
    g().go('home');
    if (before) q[id] = before;
    else delete q[id];
    g().render();
  });

  it('restores a backup only after cleaning it: unsafe ids, prototype keys and wrong types are dropped', () => {
    closeAnyPop();
    const keep = JSON.parse(JSON.stringify(_state()));
    const bad = JSON.parse(
      '{"xp":5,"logs":[],"q":null,"exam":"\\"><img src=x onerror=alert(1)>","todo":[{"id":"1);alert(1)//","t":"x","done":false,"d":"2026-12-06"},{"id":7,"t":"ok","done":false,"d":"2026-12-06"}],"__proto__":{"hd":"polluted"}}',
    );
    restoreState(bad, {});
    const st = _state();
    expect(st.todo.map((x) => x.id)).toEqual([7]); // the item with code in its id is gone
    expect(st.q).toEqual({}); // a wrong type falls back to the default
    expect(Object.getPrototypeOf(st)).toBe(Object.prototype);
    expect((st as unknown as { hd?: string }).hd).toBeUndefined();
    g().go('home');
    expect(document.querySelector('img[src="x"]')).toBeNull(); // the exam date is escaped in its value attribute
    restoreState(keep, {});
  });

  it('moves a finished pomodoro on even when its tab is not open', () => {
    closeAnyPop();
    const st = _state();
    const keep = JSON.parse(JSON.stringify(st.pm));
    g().go('home');
    Object.assign(st.pm, { run: true, mode: 'p', ph: 'b', st: Date.now() - 300000, end: Date.now() - 1000, act: 0 });
    dueCheck();
    expect(st.pm.run).toBe(false);
    expect(st.pm.ph).toBe('w'); // the break ended: the next focus is ready
    closeAnyPop();
    // while a pop is open (unsaved input) it waits
    Object.assign(st.pm, { run: true, ph: 'b', end: Date.now() - 1000 });
    const pop = document.createElement('div');
    pop.id = 'pop';
    document.body.appendChild(pop);
    dueCheck();
    expect(st.pm.run).toBe(true);
    pop.remove();
    st.pm = keep;
  });

  it('does not lose 「おかえりなさい」 when another pop is open on the first launch after a break', () => {
    closeAnyPop();
    const st = _state();
    const keep = { last: st.last, wb: st.wb, rvd: st.rvd, lo: st.lo };
    st.ob = true;
    st.last = addDays(appDay(), -6);
    st.lo = addDays(appDay(), -6);
    st.wb = '';
    const pop = document.createElement('div');
    pop.id = 'pop';
    document.body.appendChild(pop); // e.g. a reminder that was due
    document.dispatchEvent(new Event('visibilitychange'));
    expect(st.lo).toBe(addDays(appDay(), -6)); // not moved on yet
    pop.remove();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(document.getElementById('pop')?.textContent).toContain('おかえりなさい');
    closeAnyPop();
    Object.assign(st, keep);
  });
});
