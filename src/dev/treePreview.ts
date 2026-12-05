/**
 * Development-only page: every growth stage of the tree with each sky and season.
 * Open http://localhost:5173/tree-preview.html while `npm run dev` runs (not part of the app build).
 */
import '../styles/index.css';
import { treeSvg, type Season, type Sky } from '../features/treeArt';

const LEVELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 17, 27, 37, 47, 57, 67, 77, 87, 99];
const NAMES = ['種', '芽', '若葉', '苗木', '若木', '大樹', '花の大樹', '世界樹'];
const SKIES: [Sky, string][] = [['day', '昼'], ['dawn', '朝焼け'], ['dusk', '夕焼け'], ['night', '夜'], ['none', 'なし']];
const SEASONS: [Season, string][] = [['spring', '春'], ['summer', '夏'], ['autumn', '秋'], ['winter', '冬']];

const state = { sky: 'day' as Sky, season: 'summer' as Season, dark: false, fruit: false };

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
<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:16px;margin-top:16px">${LEVELS.map(
    (l) => `<figure style="margin:0;text-align:center">${treeSvg(l, state).replace('class="tree"', 'class="tree" style="width:200px;height:200px"')}<figcaption class="mut">Lv.${l + 1} ${NAMES[Math.min(l, 7)]}</figcaption></figure>`,
  ).join('')}</div>`;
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
  document.getElementById('fr')?.addEventListener('change', (e) => {
    state.fruit = (e.target as HTMLInputElement).checked;
    render();
  });
}
render();
