/**
 * Checks saved data before the app adopts it (backups, the mirrored copy, cloud sync, localStorage).
 * Pure: returns a cleaned copy and never touches the app state.
 *
 * - Keys that could replace an object's prototype (__proto__, constructor, prototype) are dropped.
 * - A field whose type differs from the default state is dropped, so the default fills in.
 * - Items whose `id` is not a plain number or a simple word are dropped: ids are written into
 *   inline handlers such as onclick="delT(3)", so they must never carry markup or code.
 */
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SAFE_ID = /^[\w.-]{1,64}$/;

const kind = (v: unknown): string => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

function safeId(v: unknown): boolean {
  return (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && SAFE_ID.test(v));
}

/** Drop list items with an unsafe id, at any depth. */
function dropUnsafeIds(v: unknown): unknown {
  if (Array.isArray(v))
    return v.filter((x) => !(x && typeof x === 'object' && !Array.isArray(x) && 'id' in x && !safeId((x as { id: unknown }).id))).map(dropUnsafeIds);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = dropUnsafeIds(x);
    return out;
  }
  return v;
}

/**
 * Clean raw saved data against the default state. Returns {} when the data is not an object.
 * Fields that the default state allows to be null (e.g. a running session) may be null or an object.
 */
export function cleanState(raw: unknown, defaults: object): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  // a deep copy without prototype keys (the reviver removes them at every depth)
  const copy = JSON.parse(JSON.stringify(raw), (k, v: unknown) => (UNSAFE_KEYS.has(k) ? undefined : v)) as Record<string, unknown>;
  const base = defaults as Record<string, unknown>,
    out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(copy)) {
    if (k in base) {
      const want = kind(base[k]),
        got = kind(v);
      // a field that defaults to null (a running session, a plan…) may hold an object
      const ok = got === want || (want === 'null' && (got === 'object' || got === 'null'));
      if (!ok) continue;
    }
    out[k] = dropUnsafeIds(v);
  }
  return out;
}
