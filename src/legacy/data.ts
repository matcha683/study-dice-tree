// Static data copied verbatim from the original study-dice-tree.html.
import type { DiceMode, Question, Reminder } from './types';

export const TH0 = [0, 30, 90, 180, 360, 600, 1000, 1500];
export const MAXL = 99;
export const NM = ['種', '芽', '若葉', '苗木', '若木', '大樹', '花の大樹', '世界樹'];

export const UNIT: Record<string, string> = { time: '分', page: 'ページ', quiz: '問', pomo: '分' };
export const MODE: Record<DiceMode, string> = { time: '時間', page: 'ページ数', quiz: '問題数' };

export const BASE: Question[] = [
  { id: 'a1', cat: 'テクノロジ', t: 'q', q: '2進数の1011を10進数にすると？', c: ['9', '10', '11', '13'], a: 2, e: '8+0+2+1=11。' },
  { id: 'a2', cat: 'テクノロジ', t: 'q', q: 'IPアドレスをドメイン名と対応づける仕組みは？', c: ['DHCP', 'DNS', 'NAT', 'SMTP'], a: 1, e: 'DNSが名前解決を行う。' },
  { id: 'a3', cat: 'テクノロジ', t: 'q', q: 'データを複数のディスクに複製して耐障害性を高める構成は？', c: ['RAID0', 'RAID1', 'RAID5のみ', 'JBOD'], a: 1, e: 'RAID1はミラーリング。' },
  { id: 'a4', cat: 'マネジメント', t: 'q', q: 'プロジェクトの進捗を日程で表す棒グラフは？', c: ['ガントチャート', '散布図', 'パレート図', 'レーダチャート'], a: 0, e: '作業の期間を横棒で表す。' },
  { id: 'a5', cat: 'マネジメント', t: 'q', q: 'PDCAのCは？', c: ['Create', 'Check', 'Control', 'Change'], a: 1, e: 'Plan-Do-Check-Act。' },
  { id: 'a6', cat: 'ストラテジ', t: 'q', q: '自社の強みと弱み、機会と脅威を整理する分析手法は？', c: ['PEST', 'SWOT', 'ABC', '3C'], a: 1, e: 'SWOT分析。' },
  { id: 'a7', cat: 'ストラテジ', t: 'q', q: '個人情報の取得目的を本人に示すことは何の原則？', c: ['利用目的の特定・通知', '開示請求', '誤り訂正', '廃棄'], a: 0, e: '目的の特定と通知が必要。' },
  { id: 'd1', cat: 'テクノロジ', t: 'd', q: '社内の共有サーバに不正アクセスの疑いがある。最初に行うべき対応は？', c: ['直ちにサーバを再起動する', '該当ネットワークから切り離して被害拡大を防ぐ', 'ログをすべて削除する', '原因が分かるまで放置する'], a: 1, e: '証拠を保全しつつ隔離する。再起動やログ削除は証拠を失う。' },
  { id: 'd2', cat: 'マネジメント', t: 'd', q: '開発が遅れ、納期に間に合わない見込みになった。まず検討すべきことは？', c: ['品質テストを省略する', '遅延要因を分析し、スコープ・人員・日程を再計画する', '報告せず残業で乗り切る', '顧客に黙って納期を延ばす'], a: 1, e: '原因分析と関係者への報告、再計画が基本。' },
  { id: 'd3', cat: 'ストラテジ', t: 'd', q: '売上の80%を上位20%の商品が占めるという経験則を、商品分類に使う手法は？', c: ['ABC分析', '回帰分析', 'SWOT分析', '決定木'], a: 0, e: 'ABC分析はパレートの法則を使う。' },
];

const M: Record<string, [string, number]> = {
  a1: ['基礎理論', 1],
  a2: ['ネットワーク', 2],
  a3: ['ハードウェア', 2],
  a4: ['プロジェクトマネジメント', 1],
  a5: ['マネジメント手法', 1],
  a6: ['経営戦略', 1],
  a7: ['法務', 2],
  d1: ['セキュリティ', 3],
  d2: ['プロジェクトマネジメント', 3],
  d3: ['経営戦略', 3],
};
BASE.forEach((q) => {
  q.sub = M[q.id][0];
  q.d = M[q.id][1];
});

/** Dice faces: rotation to show each face, and pip positions on a 3x3 grid. */
export const FA: Record<number, [number, number]> = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };
export const PIP: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

export const DW = '日月火水木金土';
export const ALL = [0, 1, 2, 3, 4, 5, 6];
export const PRE: Omit<Reminder, 'id' | 'on'>[] = [
  { l: '通学（行き）', tm: '07:30', dy: [1, 2, 3, 4, 5], m: '通学時間です。移動中に問題を5問解きましょう。' },
  { l: '通学（帰り）', tm: '17:30', dy: [1, 2, 3, 4, 5], m: '帰りの通学時間です。今日の復習を1つ進めましょう。' },
  { l: '空き時間', tm: '12:30', dy: ALL, m: '空き時間です。10分だけ勉強しましょう。' },
];

export const COL = ['#2a7d4f', '#c58a1f', '#3a6fb0', '#b5493f', '#7a5aa6', '#2a9aa0', '#8a6a3a', '#d0709a', '#6a7f2a', '#5f6b73'];
