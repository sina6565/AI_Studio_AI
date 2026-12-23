import json, subprocess, sys, wave
s = json.load(open('script.json'))
voices = {'en': ('voices/en_US-joe-medium.onnx', 0.95), 'fa': ('voices/fa_IR-amir-medium.onnx', 1.0)}
for lang, lines in s.items():
    m, ls = voices[lang]
    for k, t in lines:
        out = f'build/vo/{lang}-{k}.wav'
        subprocess.run([sys.executable, '-m', 'piper', '-m', m, '--length-scale', str(ls), '-f', out], input=t.encode(), check=True, capture_output=True)
        w = wave.open(out); print(lang, k, round(w.getnframes()/w.getframerate(), 2), t)
