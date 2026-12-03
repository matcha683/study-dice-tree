"""Generate public/alarm.wav: the iOS timer notification sound.

Same pattern as the in-app alarm() in src/legacy/engine.ts: three rising tones
(784 / 1176 / 1568 Hz, 0.16 s each) repeated every 1.3 s. iOS plays at most 30 s
of a notification sound, so the file is kept just under that.
Run: python scripts/make-alarm-sound.py
"""
import math
import struct
import wave

RATE = 22050
LENGTH_S = 28.0
PERIOD_S = 1.3
TONE_S = 0.16
FREQS = (784.0, 1176.0, 1568.0)
FADE_S = 0.008  # short fade in/out per tone to avoid clicks
VOLUME = 0.55

frames = bytearray()
n_total = int(RATE * LENGTH_S)
for n in range(n_total):
    t = n / RATE
    in_period = t % PERIOD_S
    k = int(in_period // TONE_S)
    v = 0.0
    if k < len(FREQS):
        local = in_period - k * TONE_S
        env = min(1.0, local / FADE_S, (TONE_S - local) / FADE_S)
        v = VOLUME * env * math.sin(2 * math.pi * FREQS[k] * t)
    frames += struct.pack('<h', int(max(-1.0, min(1.0, v)) * 32767))

with wave.open('public/alarm.wav', 'wb') as w:
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(RATE)
    w.writeframes(bytes(frames))
print('public/alarm.wav', len(frames), 'bytes,', LENGTH_S, 's')
