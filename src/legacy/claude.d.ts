// Ambient types for the optional `claude` runtime that exists only when the page
// runs inside claude.ai. In the iOS app / a normal browser it is undefined and
// every caller falls back gracefully (same as the original HTML).

interface ClaudeSampler {
  // AI responses are free-form JSON; callers validate every field.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  json(prompt: string, opts?: Record<string, unknown>): Promise<any>;
  limits(): Promise<{ images?: { maxCount?: number } } | null>;
}

interface ClaudeSnapshot {
  exists: boolean;
  data(): { s: string; ts: number };
}

interface ClaudeDocRef {
  set(v: { s: string; ts: number | undefined }): Promise<void>;
  onSnapshot(cb: (sn: ClaudeSnapshot) => void, err?: () => void): void;
}

interface ClaudeRuntime {
  use(name: 'sample'): Promise<ClaudeSampler | null>;
  use(name: 'db'): Promise<{ collection(path: string): { doc(id: string): ClaudeDocRef } } | null>;
  use(name: 'user'): Promise<{ id(): Promise<string | null> } | null>;
}

declare var claude: ClaudeRuntime | undefined;
