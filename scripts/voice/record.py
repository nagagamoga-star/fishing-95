"""Records the announcer from manifest.json. Voice: Kokoro-82M "George" (Apache 2.0), deepened and mastered with ffmpeg.
Usage: VOICE_OUT=manifest.json npx vitest run tests/voice.manifest.test.ts; python3 record.py manifest.json MODEL_DIR WORK_DIR"""
import json, os, re, subprocess, sys, hashlib
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
man, models, work = json.load(open(sys.argv[1])), sys.argv[2], sys.argv[3]; os.makedirs(work, exist_ok=True)
RETAKES = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'retakes.json')))  # phrases that came out clearer said another way: key -> [text, speed]
VOICE, LANG = 'bm_george', 'en-gb'
# speed, pitch, loudness
MOOD = {'calm': (1.08, .955, -17), 'show': (1.02, .93, -16), 'big': (.97, .91, -15), 'huge': (.92, .885, -15), 'awe': (.86, .89, -21), 'alert': (1.15, .96, -14)}
SAY = [(r'\bohhh\b', 'oh'), (r'\bshhh?\b', 'shush'), (r'un-barra-lievable', 'un barra leevable'), (r'marlin-ificent', 'marlin niffiscent'), (r'o-fish-(al|ally)', r'oh fish \1'), (r'jack-pot', 'jackpot'), (r'pipis', 'pippies'), (r'dugongs', 'doogongs'), (r"g'day", 'gidday'), (r'fin-tastic', 'fin tastic'), (r'purr-fect', 'purrfect'), (r'rock-wallabies', 'rock wallabies')]
def words(t):
    t = t.lower()
    for a, b in SAY: t = re.sub(a, b, t)
    t = re.sub(r"\bi\b", 'I', t); return t[0].upper() + t[1:]
def trim(a, sr, lim=.012):
    i = np.where(np.abs(a) > lim * np.abs(a).max())[0]; return a[max(0, i[0] - int(.015 * sr)):i[-1] + int(.06 * sr)]
k = Kokoro(models + '/kokoro-v1.0.onnx', models + '/voices-v1.0.bin'); done = 0
for n, x in enumerate(man):
    loud = x['mood'] == 'awe' and x['text'].endswith('!'); sp, pitch, lufs = MOOD['huge' if loud else x['mood']]; text = words(x['text'])
    if x['key'] in RETAKES: text, sp = RETAKES[x['key']]
    f = f"{work}/{hashlib.md5((VOICE + x['mood'] + str(sp) + str(pitch) + text).encode()).hexdigest()[:16]}"; x['file'] = f
    if os.path.exists(f + '.ogg'): continue
    a, sr = k.create(text, voice=VOICE, speed=sp, lang=LANG); a = trim(a, sr); a = a / np.abs(a).max() * .85; sf.write(f + '.wav', a, sr)
    # one fixed gain per mood, worked out from the clip's own level: loudness meters need longer clips than these
    rms = np.sqrt(np.mean(a[np.abs(a) > .02] ** 2)); gain = lufs + 1 - 20 * np.log10(rms)
    chain = f"asetrate={int(sr * pitch)},aresample=24000,atempo={1 / pitch ** .5:.4f},highpass=f=65,equalizer=f=125:t=q:w=1:g=4.5,equalizer=f=3000:t=q:w=1.2:g=2.5,acompressor=threshold=-20dB:ratio=4:attack=4:release=90:makeup=2,volume={gain:.2f}dB,alimiter=limit=0.92:level=0"
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f + '.wav', '-ac', '1', '-af', chain, '-ar', '24000', '-c:a', 'libopus', '-b:a', '18k', '-vbr', 'on', '-application', 'voip', '-frame_duration', '60', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', f + '.ogg'], check=True); done += 1
    if done % 50 == 0: print(n + 1, '/', len(man), flush=True)
json.dump(man, open(work + '/index.json', 'w')); print('ok', len(man), sum(os.path.getsize(x['file'] + '.ogg') for x in man) // 1024, 'KB')
