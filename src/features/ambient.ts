// Ambient sound for focus sessions, synthesized with Web Audio (no audio files).
// It plays only while the app is visible: the page pauses it in the background,
// so it never keeps the app alive with background audio.

export type AmbientKind = 'rain' | 'wave' | 'fire' | 'brown';
export const AMBIENT_LABEL: Record<AmbientKind, string> = { rain: '雨', wave: '波', fire: '焚き火', brown: 'ノイズ' };
export const isAmbientKind = (k: string): k is AmbientKind => k in AMBIENT_LABEL;

type Ctor = typeof AudioContext;
const AudioCtor = (): Ctor | undefined =>
  typeof window === 'undefined'
    ? undefined
    : window.AudioContext || (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;

let ctx: AudioContext | undefined;
let master: GainNode | undefined;
let sources: AudioScheduledSourceNode[] = [];
let crackle: ReturnType<typeof setInterval> | undefined;
let playing: AmbientKind | '' = '';

/** Noise buffer: white, pink (Paul Kellet's filter) or brown (integrated white noise). */
function noise(c: AudioContext, color: 'white' | 'pink' | 'brown', sec = 4): AudioBuffer {
  const b = c.createBuffer(1, Math.floor(c.sampleRate * sec), c.sampleRate),
    d = b.getChannelData(0);
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    last = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    if (color === 'white') d[i] = w;
    else if (color === 'pink') {
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
    } else {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    }
  }
  return b;
}

function loop(c: AudioContext, buf: AudioBuffer, ...chain: AudioNode[]): void {
  const s = c.createBufferSource();
  s.buffer = buf;
  s.loop = true;
  let n: AudioNode = s;
  for (const x of chain) {
    n.connect(x);
    n = x;
  }
  n.connect(master as GainNode);
  s.start();
  sources.push(s);
}

function filter(c: AudioContext, type: BiquadFilterType, f: number): BiquadFilterNode {
  const x = c.createBiquadFilter();
  x.type = type;
  x.frequency.value = f;
  return x;
}

function gain(c: AudioContext, v: number): GainNode {
  const g = c.createGain();
  g.gain.value = v;
  return g;
}

function build(c: AudioContext, kind: AmbientKind): void {
  if (kind === 'rain') loop(c, noise(c, 'pink'), filter(c, 'highpass', 400), filter(c, 'lowpass', 7000), gain(c, 0.5));
  else if (kind === 'brown') loop(c, noise(c, 'brown'), filter(c, 'lowpass', 1200), gain(c, 0.5));
  else if (kind === 'wave') {
    // Brown noise swelling slowly like waves (LFO on the gain).
    const g = gain(c, 0.35),
      lfo = c.createOscillator(),
      depth = gain(c, 0.3);
    lfo.frequency.value = 0.09;
    lfo.connect(depth).connect(g.gain);
    lfo.start();
    sources.push(lfo);
    loop(c, noise(c, 'brown'), filter(c, 'lowpass', 900), g);
  } else {
    // Fire: low rumble plus random crackles.
    loop(c, noise(c, 'brown'), filter(c, 'lowpass', 500), gain(c, 0.45));
    const white = noise(c, 'white', 0.2);
    crackle = setInterval(() => {
      if (!ctx || ctx.state !== 'running' || Math.random() < 0.45) return;
      const s = c.createBufferSource(),
        g = gain(c, 0.25 * Math.random());
      s.buffer = white;
      g.gain.setTargetAtTime(0, c.currentTime + 0.01, 0.015);
      s.connect(filter(c, 'bandpass', 1500 + Math.random() * 2500)).connect(g).connect(master as GainNode);
      s.start();
      s.stop(c.currentTime + 0.12);
    }, 140);
  }
}

/** Start (or switch) the ambient sound. Must be called from a user gesture on iOS. */
export function startAmbient(kind: AmbientKind): boolean {
  const C = AudioCtor();
  if (!C) return false;
  stopAmbient();
  try {
    ctx = ctx || new C();
    void ctx.resume();
    master = ctx.createGain();
    master.gain.value = 0;
    master.gain.setTargetAtTime(0.6, ctx.currentTime, 0.6); // fade in
    master.connect(ctx.destination);
    build(ctx, kind);
    playing = kind;
    return true;
  } catch {
    stopAmbient();
    return false;
  }
}

export function stopAmbient(): void {
  clearInterval(crackle);
  crackle = undefined;
  for (const s of sources) {
    try {
      s.stop();
    } catch {
      /* already stopped */
    }
  }
  sources = [];
  master?.disconnect();
  master = undefined;
  playing = '';
}

/** Pause while the app is hidden, resume when visible again. */
export function pauseAmbient(paused: boolean): void {
  if (!ctx || !playing) return;
  void (paused ? ctx.suspend() : ctx.resume());
}

export const ambientPlaying = (): AmbientKind | '' => playing;
