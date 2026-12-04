// Backup / restore of all study data as a JSON file.
//
// iOS: the file is written to the app cache and handed to the share sheet,
//      where the user picks 「"ファイル"に保存」 (iCloud Drive, On My iPhone, …).
// Web: the file is downloaded by the browser.
// Restore reads a file chosen with <input type="file"> (works in both).
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const BACKUP_APP = 'study-dice-tree';
export const BACKUP_VERSION = 1;

export interface BackupFile {
  app: typeof BACKUP_APP;
  v: number;
  /** ISO time the backup was made */
  at: string;
  /** contents of localStorage "sdt" (the app state) */
  sdt: Record<string, unknown>;
  /** contents of localStorage "sdf" (reminders already shown today) */
  sdf?: Record<string, number>;
}

export function makeBackup(sdt: object, sdf: Record<string, number>, now: Date = new Date()): BackupFile {
  return { app: BACKUP_APP, v: BACKUP_VERSION, at: now.toISOString(), sdt: JSON.parse(JSON.stringify(sdt)), sdf };
}

export const backupFileName = (now: Date = new Date()): string =>
  `StudyDiceTree-backup-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}.json`;

/**
 * Parse and validate a backup file's text. Throws an Error with a Japanese
 * message the page can show when the file is not a usable backup.
 */
export function parseBackup(text: string): BackupFile {
  let o: unknown;
  try {
    o = JSON.parse(text);
  } catch {
    throw new Error('JSONとして読み込めませんでした');
  }
  if (!o || typeof o !== 'object') throw new Error('バックアップファイルではありません');
  const b = o as Partial<BackupFile>;
  if (b.app !== BACKUP_APP || !b.sdt || typeof b.sdt !== 'object') throw new Error('Study Dice Tree のバックアップファイルではありません');
  if (typeof b.v !== 'number' || b.v > BACKUP_VERSION) throw new Error('このアプリより新しい形式のバックアップです。アプリを更新してください');
  const s = b.sdt as Record<string, unknown>;
  if (typeof s.xp !== 'number' || !Array.isArray(s.logs)) throw new Error('バックアップの中身が壊れています');
  return b as BackupFile;
}

export type ExportResult = 'shared' | 'downloaded' | 'cancelled';

const isCancel = (e: unknown): boolean => String((e as Error)?.message || e).toLowerCase().includes('cancel');

/** [app] Share a PNG (勉強記録カード): share sheet on iOS, download in a browser. */
export async function sharePng(dataUrl: string, name: string): Promise<ExportResult> {
  if (Capacitor.isNativePlatform()) {
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    const { uri } = await Filesystem.writeFile({ path: name, data: base64, directory: Directory.Cache });
    try {
      await Share.share({ title: '勉強記録カード', files: [uri] });
      return 'shared';
    } catch (e) {
      if (isCancel(e)) return 'cancelled';
      throw e;
    }
  }
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return 'downloaded';
}

/** Save the backup: share sheet on iOS, download in a browser. */
export async function exportBackup(backup: BackupFile, now: Date = new Date()): Promise<ExportResult> {
  const name = backupFileName(now);
  const text = JSON.stringify(backup);
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    try {
      await Share.share({ title: 'Study Dice Tree のバックアップ', files: [uri] });
      return 'shared';
    } catch (e) {
      // The user closing the share sheet rejects with "Share canceled".
      if (String((e as Error)?.message || e).toLowerCase().includes('cancel')) return 'cancelled';
      throw e;
    }
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}
