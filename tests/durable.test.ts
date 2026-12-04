// Native side of src/native/durable.ts with Capacitor mocked (iOS behaviour).
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store: Record<string, string> = {};
const prefs = {
  get: vi.fn(async ({ key }: { key: string }) => ({ value: key in store ? store[key] : null })),
  set: vi.fn(async ({ key, value }: { key: string; value: string }) => {
    store[key] = value;
  }),
};
const files: Record<string, string> = {};
const fs = {
  writeFile: vi.fn(async ({ path, data }: { path: string; data: string }) => {
    files[path] = data;
    return { uri: 'file://' + path };
  }),
  readdir: vi.fn(async () => ({ files: Object.keys(files).map((p) => ({ name: p.split('/').pop() as string })) })),
  deleteFile: vi.fn(async ({ path }: { path: string }) => {
    delete files[path];
  }),
};
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock('@capacitor/preferences', () => ({ Preferences: prefs }));
vi.mock('@capacitor/filesystem', () => ({ Filesystem: fs, Directory: { Documents: 'DOCUMENTS' }, Encoding: { UTF8: 'utf8' } }));

const real = JSON.stringify({ xp: 300, logs: [{ d: '2026-12-01' }] });
const empty = JSON.stringify({ xp: 0, logs: [] });

describe('durable storage on iOS', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    Object.keys(store).forEach((k) => delete store[k]);
    prefs.set.mockClear();
  });

  it('never lets the empty startup state overwrite a good mirror, and restores it', async () => {
    store.sdt = real;
    const d = await import('../src/native/durable');
    d.mirrorState(empty); // the engine saved its fresh state at startup
    await vi.advanceTimersByTimeAsync(2000);
    expect(prefs.set).not.toHaveBeenCalled(); // waits for the check
    expect(await d.recoverState(null)).toBe(real);
    await vi.advanceTimersByTimeAsync(2000);
    expect(store.sdt).toBe(real);
  });

  it('mirrors saves after the check (debounced, latest wins)', async () => {
    const d = await import('../src/native/durable');
    expect(await d.recoverState(real)).toBeNull();
    d.mirrorState('{"xp":1,"logs":[]}');
    d.mirrorState(real);
    await vi.advanceTimersByTimeAsync(1000);
    expect(prefs.set).toHaveBeenCalledTimes(1);
    expect(store.sdt).toBe(real);
  });

  it('writes a daily snapshot and keeps 7', async () => {
    vi.useRealTimers();
    const d = await import('../src/native/durable');
    for (let i = 1; i <= 9; i++) expect(await d.writeSnapshot(`2026-12-0${i}`, real)).toBe(true);
    expect(Object.keys(files).sort()).toEqual(Array.from({ length: 7 }, (_, i) => `StudyDiceTree/backup-2026120${i + 3}.json`));
  });
});
