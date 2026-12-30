"""Pack sustained voices with pitch-preserving Web Audio loop points.

Run from the project root with Python, NumPy, SciPy and ffmpeg on PATH:
    python scripts/pack-sustained-keys.py work/fluid
FluidR3 inputs are <GM program>-<MIDI key>.mp3, e.g. 73-60.mp3 is the
FluidR3_GM/flute-mp3/C4.mp3 recording credited in public/sounds/LICENSE.txt.
The GM 75 pan flute is packed as bank 128 to preserve the original daegeum bank.
The daegeum and the struck and plucked meditation voices are synthesized here.
"""
import argparse
from pathlib import Path
import subprocess
from textwrap import fill

import numpy as np
from scipy import signal

RATE = 32000
START = 33600
SLOT = RATE * 3
ROOTS = [m for m in range(36, 97) if m % 12 in (0, 4, 7)]
LEVEL = {16: .116, 21: .095, 40: .098, 42: .110, 48: .126, 65: .093, 68: .086, 73: .116, 79: .115, 89: .15, 128: .112}
MEDITATION = {14: .135, 114: .15, 98: .111, 46: .146}


def decode(path):
    pcm = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-i', str(path), '-ar', str(RATE), '-ac', '1', '-f', 'f32le', '-'
    ])
    return np.frombuffer(pcm, np.float32).astype(float)


def loop_end(x):
    # Move the splice, never the playback speed. Match both phase and level
    # over the final 80 ms, leaving room for an identical post-loop guard.
    width = 2560
    first, last = 2 * RATE, SLOT - 6400
    early = x[START - width:START]
    search = x[first - width:last]
    dot = signal.correlate(search, early, mode='valid', method='fft')
    energy = signal.correlate(search**2, np.ones(width), mode='valid', method='fft')
    score = 2 * dot / (energy + np.sum(early**2))
    index = np.argmax(score)
    end = first + int(index)
    mix = .5 - .5 * np.cos(np.linspace(0, np.pi, width))
    x[end-width:end] = ((1-mix) * x[end-width:end] + mix * early) / np.sqrt(
        1 - 2 * (1 - score[index]) * mix * (1-mix)
    )
    # The decoder can introduce a small offset. Keep the audio on both
    # sides of the boundary continuous even if the player starts a bit late.
    x[end:end+6400] = x[START:START+6400]
    x[end+3200:end+6400] *= np.linspace(1, 0, 3200)
    x[end+6400:] = 0
    return end


def resonance(program, midi):
    """Keep the dry attack, then sustain only the quieter resonant modes."""
    t = np.arange(SLOT) / RATE
    f = 440 * 2**((midi-69)/12)
    rng = np.random.default_rng(program*128+midi)
    blend = .5 - .5*np.cos(np.pi*np.clip((t-.2)/.65, 0, 1))

    def noise(low, high):
        sos = signal.butter(2, [low, high], fs=RATE, btype='bandpass', output='sos')
        n = signal.sosfilt(sos, rng.normal(size=SLOT))
        return n / np.mean(n*n)**.5

    def wave(hz, phase=0):
        return np.sin(2*np.pi*hz*t + phase) if hz < .43*RATE else 0

    def attack(seconds):
        return 1 - np.exp(-t/seconds)

    def modes(parts, age):
        y = np.zeros_like(t)
        for ratio, strength, life, split in parts:
            hz = f*ratio
            rate = (f/260)**.18 / life
            d = split * (f/261.6)**.47
            strike = wave(hz)
            if split:
                strike = .74*wave(hz-.26*d) + .26*wave(hz+.74*d, .32)
            # Let the split attack resolve to the tuned partial. Align its
            # phase with the stronger mode at the middle of the transition.
            held = wave(hz, -2*np.pi*.26*d*.525) * np.exp(-age*rate)
            y += strength * ((1-blend)*strike*np.exp(-t*rate) + blend*held)
        return y

    if program == 14:  # Singing bowl
        x = modes([(1, 1, 1.25, .66), (2.706, .31, .84, 1.3), (5.13, .105, .36, 2.4),
                   (8.32, .042, .24, 3.1), (12.15, .012, .11, 4.8)], .9)
        x = x*attack(.012) + .037*noise(120, 930)*attack(.002)*np.exp(-t/.024)
    elif program == 114:  # Handpan
        x = modes([(1, 1, .70, .94), (2.001, .58, .39, 1.25), (2.998, .39, .3, 1.1),
                   (4.61, .087, .097, 0), (5.932, .048, .12, 0), (7.17, .029, .072, 0)], .64)
        hand = .30*wave(122+f*.09, -1.9*np.exp(-t/.008)) + .128*noise(290, 2600)
        x = x*attack(.0035) + hand*attack(.0016)*np.exp(-t/.018)
    elif program == 98:  # Crystal bell
        x = attack(.004)*modes([(1, 1, .92, .23), (2.004, .22, .62, .55), (3.012, .099, .29, 0),
                               (4.098, .30, .47, 1.5), (6.22, .11, .28, 2.3), (8.49, .058, .13, 0)], .72)
    else:  # Harp
        parts = [(n*np.sqrt(1+.000035*(n*n-1)), np.sin(n*.207*np.pi)/n**1.34, .91/(.91+.075*n**1.65), 0)
                 for n in range(1, 24)]
        x = attack(.0018)*(modes(parts, .62) + .038*noise(1400, 4900)*np.exp(-t/.012))
    x[:48] *= np.linspace(0, 1, 48)
    rms = np.mean(x[:6400]**2)**.5
    target = MEDITATION[program] * 2**(-max(-12, midi-60)/85)
    return x * min(.8/np.max(abs(x)), target/rms)


def daegeum(midi):
    """A breath-driven bamboo bore with a buzzing reed membrane (cheong)."""
    rng = np.random.default_rng(75 * 128 + midi)
    t = np.arange(SLOT) / RATE
    f = 440 * 2**((midi - 69) / 12)
    register = np.clip((midi - 52) / 24, 0, 1)

    def noise(low, high):
        sos = signal.butter(2, [low, high], fs=RATE, btype='bandpass', output='sos')
        x = signal.sosfilt(sos, rng.standard_normal(SLOT))
        return x / np.sqrt(np.mean(x*x))

    # Breath precedes the note. Let the pitch settle before adding a slow,
    # slightly irregular vibrato shared by the bore and the membrane.
    breath = 1 - np.exp(-t / .005)
    pressure = 1 - np.exp(-t / (.036 - .014 * register))
    vibrato = np.sin(2*np.pi*4.65*t + .33*np.sin(2*np.pi*1.12*t))
    cents = -42*np.exp(-t/.032) + 16*vibrato*(1-np.exp(-t/.26)) + 2*noise(3, 17)
    phase = np.cumsum(2*np.pi*f/RATE * 2**(cents/1200))
    bore = np.sin(phase) + (.28 + .14*register)*np.sin(2*phase + .4)
    bore += .18*np.sin(3*phase - .7) + .09*np.sin(4*phase + 1.2)
    jet = (.047 - .018*register + .16*np.exp(-t/.048)) * noise(420, 5300)
    jet += .053 * noise(.82*f, 1.19*f)

    # The membrane adds a band of bright, fluttering harmonics. It responds
    # more strongly to the higher blowing pressure in the upper register.
    buzz = np.zeros_like(t)
    for n in range(3, 64):
        hz = n * f
        if hz > 11000:
            break
        response = np.exp(-.5 * (np.log(hz/3400) / .41)**2)
        buzz += response * np.sin(n*phase + rng.uniform(-np.pi, np.pi))
    buzz /= np.sqrt(np.mean(buzz*buzz))
    flutter = 1 + .19*noise(24, 115) + .11*vibrato
    membrane = (.048 + .146*register) * pressure**2 * flutter * buzz
    x = breath*jet + pressure*(1 + .037*vibrato + .016*noise(5, 28))*bore + membrane
    target = .106 * 2**(-max(-12, midi - 62) / 85)
    return x, target / np.sqrt(np.mean(x[7200:81600]**2))


def recording(folder, program, midi):
    source = 75 if program == 128 else program
    x = decode(folder / f'{source}-{midi}.mp3')
    x = signal.sosfilt(signal.butter(2, 26, fs=RATE, btype='highpass', output='sos'), x)
    onset = np.flatnonzero(abs(x) > .023 * np.max(abs(x)))[0]
    offset = max(0, onset - 95)
    x = x[offset:offset+SLOT]
    if len(x) != SLOT:
        raise ValueError(f'Short recording for {program}-{midi}')
    x[:80] *= np.linspace(0, 1, 80)
    rms = np.mean(x[7200:81600]**2)**.5
    target = LEVEL[program] * 2**(-max(-12, midi-62) / 85)
    return x, target / rms


def pack(folder, program, midi):
    if program == 75:
        x, gain = daegeum(midi)
    elif program in MEDITATION:
        x, gain = resonance(program, midi), 1
    else:
        x, gain = recording(folder, program, midi)
    original = x.copy()
    end = loop_end(x)
    x *= min(gain, .91 / np.max(abs(x)))
    return x, end, original


def main(folder):
    metadata = [
        '// Generated by scripts/pack-sustained-keys.py. End frames in keyboard root order at 32 kHz.',
        'export const loopEndFrames: Partial<Record<number, number[]>> = {',
    ]
    for program in [*LEVEL, 75, *MEDITATION]:
        roots = ROOTS[:13] if program == 65 else ROOTS
        samples, ends, originals = zip(*(pack(folder, program, midi) for midi in roots))
        path = Path(f'public/sounds/keys-{program}.mp3')
        subprocess.run([
            'ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-',
            '-b:a', '96k', '-y', str(path)
        ], input=np.concatenate(samples).astype(np.float32).tobytes(), check=True)
        decoded = decode(path).reshape(len(roots), SLOT)
        for midi, x, source, end in zip(roots, decoded, originals, ends):
            # Check timing throughout the sustain, as well as the decoded seam.
            body = slice(START, end-2560)
            if np.corrcoef(x[body], source[body])[0, 1] < .98:
                raise ValueError(f'Sustain changed for {program}-{midi}')
            if np.corrcoef(x[START:START+1024], x[end:end+1024])[0, 1] < .98:
                raise ValueError(f'Loop mismatch for {program}-{midi}')
            if program in MEDITATION:
                ratio = np.mean(x[body]**2) / np.mean(x[:6400]**2)
                if not .03 < ratio < .64:
                    raise ValueError(f'Unexpected resonance level for {program}-{midi}')
        numbers = ", ".join(map(str, ends))
        line = f'  {program}: [{numbers}],'
        if len(line) > 112:
            rows = fill(numbers + ',', width=112, initial_indent='    ', subsequent_indent='    ')
            line = f'  {program}: [\n{rows}\n  ],'
        metadata.append(line)
        print(f'{program}: checked {len(roots)} notes', flush=True)
    Path('src/keyboardLoops.ts').write_text('\n'.join(metadata + ['}', '']), encoding='utf8', newline='\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    main(parser.parse_args().folder)
