// [app] Bulk import of questions (pure functions).
//
// Accepted text (pasted or from a .csv / .tsv / .txt file):
//  - 4択:   問題, 選択肢1, 選択肢2, 選択肢3, 選択肢4, 正解(1〜4), 解説(任意)
//  - カード: 表(問題), 裏(答え)[, 解説] — e.g. Anki 「ノートをプレーンテキストで書き出す」 (.txt, tab separated)
// Comma or tab separated; "quoted, fields" and "" escapes work; Anki's #header lines and
// simple HTML (<br>, <b>, &nbsp; …) are cleaned. A header row (問題 / front …) is skipped.
// Anki .apkg packages are not read: export the deck as plain text in Anki instead.
import type { Question } from '../legacy/types';

export const IMPORT_MAX = 3000;
const MAX_FIELD = 600;

/** Split delimited text into rows of fields (RFC 4180 quotes; \r\n or \n). */
export function parseDelimited(text: string, sep: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [],
    f = '',
    q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          f += '"';
          i++;
        } else q = false;
      } else f += c;
    } else if (c === '"' && f === '') q = true;
    else if (c === sep) {
      row.push(f);
      f = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(f);
      rows.push(row);
      row = [];
      f = '';
    } else f += c;
  }
  if (f !== '' || row.length) {
    row.push(f);
    rows.push(row);
  }
  return rows;
}

const ENT: Record<string, string> = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
/** Plain text from Anki's simple HTML. */
export function cleanField(s: string): string {
  return s
    .replace(/<br\s*\/?>|<\/div>|<\/p>/gi, '\n')
    // only real HTML tags (Anki exports): a formula such as 「x < 5 かつ y > 3」 keeps its text
    .replace(/<\/?(?:a|b|i|u|s|em|strong|span|div|p|br|font|sub|sup|small|big|code|pre|ul|ol|li|img|hr|h[1-6]|table|thead|tbody|tr|td|th|ruby|rt|rp|rb|mark|del|ins|blockquote|center|section|article|svg|path|style|[a-z]+-[a-z-]+)\b[^>]*>/gi, '')
    .replace(/&nbsp;|&amp;|&lt;|&gt;|&quot;|&#39;/g, (m) => ENT[m])
    .replace(/\[sound:[^\]]*\]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_FIELD);
}

/** The answer column of a four-choice row: 1–4 or A–D (half or full width). 0 when it is not one of them. */
export function answerNo(v: string | undefined): number {
  const t = (v || '').trim().replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).toUpperCase();
  const i = ['1', '2', '3', '4'].indexOf(t) + 1 || ['A', 'B', 'C', 'D'].indexOf(t) + 1;
  return i;
}
/** Looks like an answer number (one digit), so the row was meant as a four-choice question. Letters are not
 * counted: a short Anki tag such as 「N5」 in that column is a card, not a broken four-choice row. */
const SHORT_ANSWER = /^\s*[0-9０-９]\s*$/;

/** Small stable hash, so importing the same file twice does not duplicate questions. */
const hash = (s: string): string => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
};

const HEADER = /^(問題|問題文|question|front|表|表面|おもて)$/i;

export interface ImportResult {
  questions: Question[];
  /** rows that could not be used (too few fields / bad answer number) */
  skipped: number;
  /** more rows than IMPORT_MAX were given */
  truncated: boolean;
}

/** Turn pasted / file text into questions of category `cat`. */
export function importQuestions(text: string, cat: string): ImportResult {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const meta = lines.filter((l) => l.startsWith('#'));
  const body = lines.filter((l) => !l.startsWith('#')).join('\n');
  const sepMeta = meta.map((l) => /^#separator:(.*)$/i.exec(l)?.[1].trim().toLowerCase()).find(Boolean);
  const sep = sepMeta === 'comma' ? ',' : sepMeta === 'semicolon' ? ';' : sepMeta === 'tab' || body.includes('\t') ? '\t' : ',';
  const rows = parseDelimited(body, sep)
    .map((r) => r.map(cleanField))
    .filter((r) => r.some((x) => x));
  if (rows.length && HEADER.test(rows[0][0])) rows.shift();
  const c = cleanField(cat) || '取り込み';
  const out: Question[] = [];
  let skipped = 0;
  for (const r of rows.slice(0, IMPORT_MAX)) {
    const [q, ...rest] = r;
    const ans = answerNo(rest[4]);
    if (q && rest.length >= 5 && rest.slice(0, 4).every(Boolean) && ans) {
      out.push({ id: 'i' + hash(c + '|' + q + '|' + rest.slice(0, 4).join('|')), cat: c, sub: '取り込み', t: 'q', d: 2, k: 'mc', q, c: rest.slice(0, 4), a: ans - 1, e: rest[5] || '' });
    } else if (q && rest.length >= 5 && rest.slice(0, 4).every(Boolean) && SHORT_ANSWER.test(rest[4] || '')) {
      skipped++; // a four-choice row whose answer is not 1–4: skipped, never turned into a card with a wrong answer
    } else if (q && rest[0]) {
      out.push({ id: 'i' + hash(c + '|' + q + '|' + rest[0]), cat: c, sub: '取り込み', t: 'q', d: 2, k: 'card', q, e: rest.slice(1).filter(Boolean).join('\n'), back: rest[0] });
    } else skipped++;
  }
  return { questions: out, skipped, truncated: rows.length > IMPORT_MAX };
}

/** Add new questions, skipping ids already present. Returns the merged list and how many were new. */
export function mergeQuestions(existing: Question[], add: Question[]): { list: Question[]; added: number } {
  const have = new Set(existing.map((q) => q.id));
  const fresh = add.filter((q) => !have.has(q.id) && (have.add(q.id), true));
  return { list: [...existing, ...fresh], added: fresh.length };
}
