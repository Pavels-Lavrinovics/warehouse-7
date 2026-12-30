#!/usr/bin/env python3
"""Cuts a recording with several takes into single short sounds for the game (macOS, needs afconvert).

  python3 tools/cut-sound.py steps.mp3 sounds/step --max 0.36
  python3 tools/cut-sound.py steps.mp3 sounds/step --max 0.36 --keep 1,3,4   only some of the takes

Takes are separated by silence. A sound starts at the first loud moment, not at the first noise,
otherwise it would come late in the game. All takes get the same loudness.
"""
import argparse, array, math, os, subprocess, tempfile, wave

p = argparse.ArgumentParser()
p.add_argument('source')
p.add_argument('out', help='path without a number, e.g. sounds/step')
p.add_argument('--max', type=float, default=0.4, help='longest sound, seconds')
p.add_argument('--start', type=float, default=0.4, help='a sound starts at this share of its peak')
p.add_argument('--lead', type=float, default=0.006, help='seconds kept before the start')
p.add_argument('--gap', type=float, default=0.08, help='this much silence separates two takes, seconds')
p.add_argument('--quiet', type=float, default=-37, help='silence, dB below the loudest moment')
p.add_argument('--fade', type=float, default=0.08, help='fade out, seconds')
p.add_argument('--rms', type=float, default=0.106, help='loudness of the loudest 50 ms')
p.add_argument('--keep', help='numbers of takes to keep, from 1')
a = p.parse_args()

RATE, OUT_RATE = 44100, 22050  # the microphone of the game passes nothing above 9.5 kHz
HOP = RATE // 200  # 5 ms

with tempfile.TemporaryDirectory() as tmp:
    raw = os.path.join(tmp, 'in.wav')
    subprocess.run(['afconvert', '-f', 'WAVE', '-d', f'LEI16@{RATE}', a.source, raw], check=True)
    with wave.open(raw) as w:
        ch = w.getnchannels()
        d = array.array('h', w.readframes(w.getnframes()))
    x = [sum(d[i : i + ch]) / ch / 32768 for i in range(0, len(d), ch)]
    env = [max(map(abs, x[i : i + HOP])) for i in range(0, len(x), HOP)]
    quiet = max(env) * 10 ** (a.quiet / 20)

    takes, first, last = [], None, None  # in hops
    for i, v in enumerate(env):
        if v < quiet:
            continue
        if first is not None and (i - last) * HOP > a.gap * RATE:
            takes.append((first, last))
            first = None
        first, last = i if first is None else first, i
    if first is not None:
        takes.append((first, last))

    keep = {int(k) for k in a.keep.split(',')} if a.keep else None
    os.makedirs(os.path.dirname(a.out) or '.', exist_ok=True)
    number = n = 0
    for f, l in takes:
        peak = max(env[f : l + 1])
        s = next(i for i in range(f, l + 1) if env[i] >= peak * a.start)
        length = min((l + 1 - s) * HOP / RATE + a.lead, a.max)
        if peak < max(env) * 0.1 or length < 0.03:
            continue  # noise between the takes
        number += 1
        if keep and number not in keep:
            continue
        b = max(0, int(s * HOP - a.lead * RATE))
        y = x[b : b + int(length * RATE)]
        fade, rise = min(int(a.fade * RATE), len(y) // 2), int(0.002 * RATE)
        for i in range(fade):
            y[-1 - i] *= (i / fade) ** 1.5
        for i in range(rise):
            y[i] *= i / rise
        win = RATE // 20
        loud = max(math.sqrt(sum(v * v for v in y[i : i + win]) / win) for i in range(0, max(1, len(y) - win), win // 5))
        gain = min(a.rms / loud, 0.95 / max(map(abs, y)))
        n += 1
        cut = os.path.join(tmp, 'cut.wav')
        with wave.open(cut, 'w') as w:
            w.setparams((1, 2, RATE, 0, 'NONE', ''))
            w.writeframes(array.array('h', (round(v * gain * 32767) for v in y)).tobytes())
        subprocess.run(['afconvert', '-f', 'WAVE', '-d', f'LEI16@{OUT_RATE}', cut, f'{a.out}-{n}.wav'], check=True)
        print(f'{a.out}-{n}.wav  take {number} at {b / RATE:6.2f} s  {len(y) / RATE * 1000:4.0f} ms  gain {gain:5.1f}  loudness {loud * gain:.3f}')
