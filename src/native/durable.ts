// [app] Keep the study data safe on the iPhone.
//
// 1. Mirror: every save also writes "sdt" to Capacitor Preferences (UserDefaults), which
//    WebKit's website-data cleanup does not touch. If localStorage comes back empty or
//    broken, the app restores from the mirror.
// 2. Daily snapshot: once a day a backup file is written to Documents/StudyDiceTree
//    (visible in the Files app under 「このiPhone内」), keeping the last 7.
// Neither survives deleting the app: for that the user still saves a backup to iCloud Drive.
// Everything is a no-op on the web.
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';

export const MIRROR_KEY = 'sdt';
export const SNAPSHOT_DIR = 'StudyDiceTree';
export const SNAPSHOT_KEEP = 7;
/** Remind the user to save a backup outside the iPhone after this many days. */
export const BACKUP_REMIND_DAYS = 14;

const isNative = (): boolean => Capacitor.isNativePlatform();

interface Saved {
  ts?: number;
  xp?: number;
  logs?: unknown[];
}
const parse = (raw: string | null): Saved | null => {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as unknown;
    return o && typeof o === 'object' && typeof (o as Saved).xp === 'number' && Array.isArray((o as Saved).logs) ? (o as Saved) : null;
  } catch {
    return null;
  }
};
/** No study recorded yet (a fresh or wiped state). */
const isEmpty = (s: Saved): boolean => !s.xp && !(s.logs && s.logs.length);

/**
 * Decide whether the mirror should replace what localStorage holds.
 * Restore when localStorage is missing/broken, or holds an empty state while the mirror has
 * study data (WebKit wiped it and the app started fresh). Never overwrite real data.
 */
export function shouldRestore(localRaw: string | null, mirrorRaw: string | null): boolean {
  const m = parse(mirrorRaw);
  if (!m || isEmpty(m)) return false;
  const l = parse(localRaw);
  return !l || isEmpty(l);
}

let pending: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
/**
 * Writes wait until recoverState() has looked at the mirror: otherwise an empty state saved
 * at startup (after WebKit lost the data) could overwrite the only good copy.
 */
let checked = false;
/** Write the state to the mirror (debounced; the latest text wins). */
export function mirrorState(json: string): void {
  if (!isNative()) return;
  pending = json;
  clearTimeout(timer);
  if (checked) timer = setTimeout(flushMirror, 800);
}
/** Write a pending mirror now (e.g. when the app goes to the background). */
export function flushMirror(): Promise<void> {
  clearTimeout(timer);
  if (!checked) return Promise.resolve();
  const v = pending;
  pending = null;
  if (!isNative() || v === null) return Promise.resolve();
  return Preferences.set({ key: MIRROR_KEY, value: v }).catch(() => undefined);
}

/** The mirrored state when it should replace localStorage, else null. */
export async function recoverState(localRaw: string | null): Promise<string | null> {
  if (!isNative()) return null;
  try {
    const { value } = await Preferences.get({ key: MIRROR_KEY });
    if (shouldRestore(localRaw, value)) {
      pending = null; // the empty startup state must not reach the mirror
      return value;
    }
    return null;
  } catch {
    return null;
  } finally {
    checked = true;
    if (pending !== null) timer = setTimeout(flushMirror, 800);
  }
}

export const snapshotName = (day: string): string => `backup-${day.replace(/-/g, '')}.json`;
/** Snapshot files to delete so that only the newest `keep` remain. */
export function snapshotsToPrune(names: string[], keep = SNAPSHOT_KEEP): string[] {
  return names
    .filter((n) => /^backup-\d{8}\.json$/.test(n))
    .sort()
    .reverse()
    .slice(keep);
}

/** Write today's snapshot and prune old ones. Resolves true when a file was written. */
export async function writeSnapshot(day: string, text: string): Promise<boolean> {
  if (!isNative()) return false;
  try {
    await Filesystem.writeFile({ path: `${SNAPSHOT_DIR}/${snapshotName(day)}`, data: text, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true });
    const { files } = await Filesystem.readdir({ path: SNAPSHOT_DIR, directory: Directory.Documents });
    await Promise.all(snapshotsToPrune(files.map((f) => f.name)).map((n) => Filesystem.deleteFile({ path: `${SNAPSHOT_DIR}/${n}`, directory: Directory.Documents }).catch(() => undefined)));
    return true;
  } catch {
    return false;
  }
}
