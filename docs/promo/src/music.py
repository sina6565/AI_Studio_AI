"""Code-generated trailer score + SFX (no samples; output is original, CC0).

music.py <out.wav> <total_s> <json list of hit times> <riser_end> [world_start world_end]
Writes a 48 kHz stereo 16-bit WAV.
"""
import json, sys, wave
import numpy as np

SR = 48000
rng = np.random.default_rng(7)


def t_arr(d):
    return np.arange(int(d * SR)) / SR


def onepole_lp(x, fc):
    a = np.exp(-2 * np.pi * fc / SR)
    y = np.empty_like(x)
    acc = 0.0
    # vectorised via lfilter-free recursion in chunks
    for i in range(len(x)):
        acc = (1 - a) * x[i] + a * acc
        y[i] = acc
    return y


def lp_fft(x, fc, order=2):
    """Zero-phase low-pass in the frequency domain (fast, good enough for sound design)."""
    n = len(x)
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(n, 1 / SR)
    X *= 1 / np.sqrt(1 + (f / fc) ** (2 * order))
    return np.fft.irfft(X, n)


def hp_fft(x, fc, order=2):
    n = len(x)
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(n, 1 / SR)
    with np.errstate(divide='ignore'):
        X *= 1 / np.sqrt(1 + (fc / np.maximum(f, 1e-3)) ** (2 * order))
    return np.fft.irfft(X, n)


def saw(freq, t):
    ph = (freq * t) % 1.0
    return 2 * ph - 1


def env_adsr(n, a, r):
    e = np.ones(n)
    na, nr = int(a * SR), int(r * SR)
    if na: e[:na] = np.linspace(0, 1, na)
    if nr: e[-nr:] *= np.linspace(1, 0, nr)
    return e


def place(buf, sig, at, gain=1.0, pan=0.0):
    i = int(at * SR)
    if i >= buf.shape[1]: return
    sig = sig[: buf.shape[1] - i]
    l = np.cos((pan + 1) * np.pi / 4)
    r = np.sin((pan + 1) * np.pi / 4)
    buf[0, i:i + len(sig)] += sig * gain * l * 1.414
    buf[1, i:i + len(sig)] += sig * gain * r * 1.414


def boom(d=2.8, f0=110, f1=34):
    t = t_arr(d)
    f = f1 + (f0 - f1) * np.exp(-t * 9)
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t * 2.2)
    click = rng.standard_normal(len(t)) * np.exp(-t * 60)
    click = lp_fft(click, 3500)
    rumble = lp_fft(rng.standard_normal(len(t)), 180) * np.exp(-t * 1.6) * 0.8
    return np.tanh(1.6 * (body + 0.35 * click + rumble))


def whoosh(d=1.2, rev=False):
    t = t_arr(d)
    n = rng.standard_normal(len(t))
    e = np.sin(np.pi * t / d) ** 2
    if rev: e = (t / d) ** 3 * (t < d)
    # sweep a band by mixing low/high passed copies with time-varying weights
    lo = lp_fft(n, 900)
    hi = hp_fft(lp_fft(n, 6000), 1500)
    w = t / d
    return (lo * (1 - w) + hi * w) * e


def shimmer(d=4.0, base=880):
    t = t_arr(d)
    parts = [1, 2.76, 5.40, 8.93, 13.34]
    s = sum(np.sin(2 * np.pi * base * p * t + rng.uniform(0, 6)) * np.exp(-t * (1.2 + i * 0.7)) / (i + 1)
            for i, p in enumerate(parts))
    return s * 0.5


def taiko(d=0.9):
    t = t_arr(d)
    f = 70 + 90 * np.exp(-t * 30)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.tanh(2 * np.sin(ph) * np.exp(-t * 7) + 0.3 * lp_fft(rng.standard_normal(len(t)), 1200) * np.exp(-t * 40))


def riser(d):
    t = t_arr(d)
    n = rng.standard_normal(len(t))
    e = (t / d) ** 2.2
    tone = sum(np.sin(2 * np.pi * (220 * k) * (1 + 0.5 * (t / d) ** 2) * t) for k in (1, 1.5, 2)) / 3
    return (hp_fft(n, 2000) * 0.6 + tone * 0.5) * e


def reverb(x, mix=0.25):
    """Tiny Schroeder-style reverb on a mono signal (comb filters via FFT convolution with a decaying IR)."""
    ir_len = int(2.2 * SR)
    t = np.arange(ir_len) / SR
    ir = rng.standard_normal(ir_len) * np.exp(-t * 3.0)
    ir = lp_fft(ir, 5000)
    ir /= np.sqrt(np.sum(ir ** 2))
    n = len(x) + ir_len
    nfft = 1 << (n - 1).bit_length()
    y = np.fft.irfft(np.fft.rfft(x, nfft) * np.fft.rfft(ir, nfft), nfft)[: len(x)]
    return (1 - mix) * x + mix * y


def main():
    out, total, hits, riser_end = sys.argv[1], float(sys.argv[2]), json.loads(sys.argv[3]), float(sys.argv[4])
    ws, we = (float(sys.argv[5]), float(sys.argv[6])) if len(sys.argv) > 6 else (10, 30)
    n = int(total * SR)
    t = np.arange(n) / SR
    mus = np.zeros((2, n))
    # 1) Drone: A1 + E2 + A2, swelling, with slow beating between channels.
    drone_env = np.clip(t / 6, 0, 1) * np.clip((total - t) / 3, 0, 1)
    for ch, det in ((0, 0.0), (1, 0.35)):
        d = (np.sin(2 * np.pi * (55 + det) * t) + 0.6 * np.sin(2 * np.pi * (82.41 + det) * t)
             + 0.35 * lp_fft(saw(110 + det, t), 700))
        mus[ch] += d * drone_env * 0.15
    # 2) Ostinato: filtered saw eighth notes (A minor) from the hero onwards, opening up over time.
    pattern = [220.0, 220.0, 261.63, 220.0, 329.63, 220.0, 293.66, 261.63]
    step = 0.25  # 8ths at 120 bpm
    ost = np.zeros(n)
    start = max(0.0, ws - 3.5)
    k = 0
    tt = start
    while tt < total - 2.5:
        f = pattern[k % 8] / 2
        nd = int(step * 0.9 * SR)
        tn = np.arange(nd) / SR
        note = saw(f, tn) * 0.6 + saw(f * 1.005, tn) * 0.4
        note *= np.exp(-tn * 5) * env_adsr(nd, 0.004, 0.02)
        i = int(tt * SR)
        ost[i:i + nd] += note[: max(0, min(nd, n - i))]
        tt += step
        k += 1
    # filter sweep: darker early, brighter during the worlds, settle for the end card
    seg = int(2 * SR)
    out_ost = np.zeros(n)
    for i in range(0, n, seg):
        mid = (i + seg / 2) / SR
        prog = np.clip((mid - start) / max(1, (riser_end - start)), 0, 1)
        fc = 500 + 3500 * prog
        block = ost[max(0, i - 2000): i + seg + 2000]
        fb = lp_fft(block, fc)
        off = i - max(0, i - 2000)
        out_ost[i:i + seg] = fb[off: off + seg][: len(out_ost[i:i + seg])]
    ost_env = np.clip((t - start) / 2, 0, 1) * np.clip((riser_end - t) / 0.3, 0, 1)
    mus[0] += out_ost * ost_env * 0.2
    mus[1] += np.roll(out_ost, int(0.012 * SR)) * ost_env * 0.2
    # 3) Taiko on beats during the six worlds, plus pickup 16ths into each cut.
    b = ws
    while b < we - 0.1:
        place(mus, taiko(), b, 0.30, pan=-0.2)
        place(mus, taiko() * 0.5, b + 0.5, 0.22, pan=0.25)
        b += 1.0
    # 4) Impacts + whooshes at every cut.
    for h in hits:
        place(mus, whoosh(0.7, rev=True), max(0, h - 0.7), 0.35)
        place(mus, boom(), h, 0.75)
    # 5) Riser into the end card, then the logo hit with shimmer.
    rd = 3.2
    place(mus, riser(rd), riser_end - rd, 0.30)
    place(mus, boom(4.5, 140, 30), riser_end, 1.0)
    place(mus, shimmer(4.5, 880), riser_end, 0.35, pan=-0.3)
    place(mus, shimmer(4.5, 1318.5), riser_end + 0.02, 0.28, pan=0.3)
    # end-card pad: A minor chord swelling
    pad_t = t - riser_end
    pad_env = np.clip(pad_t / 1.5, 0, 1) * np.clip((total - t) / 2.5, 0, 1) * (pad_t > 0)
    for f in (220, 261.63, 329.63, 440):
        mus[0] += lp_fft(saw(f, t), 1800) * pad_env * 0.05
        mus[1] += lp_fft(saw(f * 1.003, t), 1800) * pad_env * 0.05
    # reverb + master
    for ch in range(2):
        mus[ch] = reverb(mus[ch], 0.22)
    mus = hp_fft(mus[0], 28), hp_fft(mus[1], 28)
    mus = np.vstack(mus)
    fade = np.clip((total - t) / 1.2, 0, 1)
    mus *= fade
    peak = np.max(np.abs(mus))
    mus = np.tanh(mus / peak * 1.3) * 0.89
    pcm = (mus.T * 32767).astype(np.int16)
    with wave.open(out, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


if __name__ == '__main__':
    main()
