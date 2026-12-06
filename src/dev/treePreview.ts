/**
 * Development-only page: every growth stage of the tree with each sky and season.
 * Open http://localhost:5173/tree-preview.html while `npm run dev` runs (not part of the app build).
 */
import '../styles/index.css';
import { MARKS, treeSvg, type Season, type Sky } from '../features/treeArt';
import { yearTreeSvg } from '../features/yearTree';

const LEVELS = [0, 1, 2, 3, 4, 5, 6, 7, 17, 27, 37, 47, 57, 67, 77, 87, 97, 99];

/** A sample school year: studied on most days until today, longer on weekends. */
function sampleYear(): Record<string, number> {
  const dm: Record<string, number> = {};
  const d = new Date(2026, 3, 1);
  for (let i = 0; i < 250; i++, d.setDate(d.getDate() + 1)) {
    if ((i * 7) % 10 < 3) continue;
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    dm[k] = [20, 45, 120, 60, 15][i % 5];
  }
  return dm;
}
const NAMES = ['種', '芽', '若葉', '苗木', '若木', '大樹', '花の大樹', '世界樹'];
const SKIES: [Sky, string][] = [['day', '昼'], ['dawn', '朝焼け'], ['dusk', '夕焼け'], ['night', '夜'], ['none', 'なし']];
const SEASONS: [Season, string][] = [['spring', '春'], ['summer', '夏'], ['autumn', '秋'], ['winter', '冬']];

const state = { sky: 'day' as Sky, season: 'summer' as Season, dark: false, fruit: false, leaves: 0 };

function seg<T extends string>(items: [T, string][], cur: T, key: 'sky' | 'season'): string {
  return `<div class="seg">${items.map(([k, l]) => `<button data-k="${key}" data-v="${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
}

function render(): void {
  const root = document.getElementById('root');
  if (!root) return;
  document.documentElement.style.colorScheme = state.dark ? 'dark' : 'light';
  document.body.style.background = state.dark ? '#141916' : '#fbfbf8';
  document.body.style.color = state.dark ? '#e9eeea' : '#1b1f1c';
  root.innerHTML = `<h1>木のプレビュー</h1>${seg(SKIES, state.sky, 'sky')}${seg(SEASONS, state.season, 'season')}
<label class="row"><input type="checkbox" id="dk" ${state.dark ? 'checked' : ''}>ダークモード</label>
<label class="row"><input type="checkbox" id="fr" ${state.fruit ? 'checked' : ''}>実（週の目標達成）</label>
<label class="row">集めた葉 <input type="range" id="lfN" min="0" max="12" value="${state.leaves}"> ${state.leaves}枚</label>
<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:16px;margin-top:16px">${LEVELS.map(
    (l) => `<figure style="margin:0;text-align:center">${treeSvg(l, state).replace('class="tree"', 'class="tree" style="width:200px;height:200px"')}<figcaption class="mut">Lv.${l + 1} ${NAMES[Math.min(l, 7)]}${l > 7 && MARKS[Math.min(9, Math.floor((l - 7) / 10))] ? '・' + MARKS[Math.min(9, Math.floor((l - 7) / 10))] : ''}</figcaption></figure>`,
  ).join('')}</div><h2 style="margin-top:24px">年度の木（見本：2026年度・12月まで）</h2>${yearTreeSvg(sampleYear(), 2026, { today: '2026-12-06', flowers: ['2026-04-10', '2026-06-02', '2026-09-15'], fruitWeeks: ['2026-04-13', '2026-05-11', '2026-07-06', '2026-10-05', '2026-11-02'], dark: state.dark }).replace('class="tree yeartree"', 'class="tree yeartree" style="width:320px;height:320px"')}`;
  root.querySelectorAll<HTMLButtonElement>('button[data-k]').forEach((b) =>
    b.addEventListener('click', () => {
      if (b.dataset.k === 'sky') state.sky = b.dataset.v as Sky;
      else state.season = b.dataset.v as Season;
      render();
    }),
  );
  document.getElementById('dk')?.addEventListener('change', (e) => {
    state.dark = (e.target as HTMLInputElement).checked;
    render();
  });
  document.getElementById('lfN')?.addEventListener('change', (e) => {
    state.leaves = Number((e.target as HTMLInputElement).value);
    render();
  });
  document.getElementById('fr')?.addEventListener('change', (e) => {
    state.fruit = (e.target as HTMLInputElement).checked;
    render();
  });
}
render();
