"""Render the JustPlay gayageum bank with Python, NumPy, SciPy and ffmpeg."""
import subprocess

import numpy as np
from scipy import signal

RATE = 32000
ROOTS = [m for m in range(36, 97) if m % 12 in (0, 4, 7)]


def gayageum(midi):
    t = np.arange(3 * RATE) / RATE
    f = 440 * 2**((midi - 69) / 12)
    rng = np.random.default_rng(midi)

    # Initial string tension relaxes before a gentle left-hand bend (nonghyeon).
    age = np.maximum(0, t - .18)
    pressure = (1 - np.exp(-age / .16)) * np.exp(-age / .85)
    cents = 21 * np.exp(-t / .027) + pressure * (13 - 21 * np.cos(2 * np.pi * 4.7 * age))
    phase = np.cumsum(2 * np.pi * f / RATE * 2**(cents / 1200))

    # A near-bridge pluck excites several strong partials. Higher modes of
    # the silk string die away much faster than the lower ones.
    string = np.zeros_like(t)
    point = rng.uniform(.117, .151)
    for n in range(1, 49):
        ratio = n * np.sqrt(1 + .000085 * (n*n - 1))
        if ratio * f > .42 * RATE:
            break
        weight = np.sin(n * np.pi * point) / n**1.18
        decay = (1.56 + .22 * n**1.55) * (f / 260)**.21
        string += weight * np.sin(ratio * phase) * np.exp(-decay * t)

    # Finger contact excites a brief rustle and the wooden soundboard.
    noise = signal.sosfilt(signal.butter(2, [450, 5400], 'bandpass', fs=RATE, output='sos'),
                           rng.standard_normal(t.size))
    drive = string + .13 * noise * np.exp(-t / .009)
    sound = drive.copy()
    for hz, q, gain in [(128, 6, .95), (242, 5, .8), (430, 4, .72), (740, 3, .65), (1320, 4, .45)]:
        b, a = signal.iirpeak(hz, q, fs=RATE)
        sound += gain * signal.lfilter(b, a, drive)
    sound *= (1 - np.exp(-t / .0013)) * np.clip((3 - t) / .27, 0, 1)
    target = .157 * 2**(-max(-12, midi - 60) / 85)
    rms = np.sqrt(np.mean(sound[:6400]**2))
    return sound * min(target / rms, .83 / np.max(abs(sound)))


if __name__ == '__main__':
    bank = np.concatenate([gayageum(midi) for midi in ROOTS])
    subprocess.run([
        'ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-',
        '-b:a', '96k', '-y', 'public/sounds/keys-107.mp3',
    ], input=bank.astype(np.float32).tobytes(), check=True)
