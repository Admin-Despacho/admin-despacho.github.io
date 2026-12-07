"""Arma los instructivos a partir de lo grabado por rec_*.py:
  · voz pregenerada con Piper (es_AR · Daniela, high) → suena igual en Windows y Android;
  · cuadro final 1280x894 = captura 1280x800 + banda inferior con «n / N  TÍTULO» y el texto del paso (como la maqueta aprobada);
  · video H.264 + AAC (faststart), subtítulos WebVTT sincronizados por oración;
  · src/online/help-catalog.js (pasos escritos, capítulos y tiempos: viajan con la app) y public/instructivos/<id>.mp4|.vtt (se bajan SOLO al abrir).
Uso: python3 tools/instructivos/armar.py <grabaciones> <modelo.onnx> [ids...]"""
import json, os, re, sys, wave, subprocess, tempfile, shutil, textwrap
import numpy as np
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
REC, MODEL = sys.argv[1], sys.argv[2]; SOLO = sys.argv[3:]
PUB = os.path.join(ROOT, 'public', 'instructivos'); CAT = os.path.join(ROOT, 'src', 'online', 'help-catalog.js')
W, H, BAND = 1280, 800, 94
SR = 22050; LEAD, TAIL = 0.45, 0.35
F = '/usr/share/fonts/opentype/inter/'
def font(n, s): return ImageFont.truetype(F + n, s)
FT, FX, FXS = font('Inter-ExtraBold.otf', 20), font('Inter-Medium.otf', 19), font('Inter-Medium.otf', 16.5)

from piper import PiperVoice
from piper.config import SynthesisConfig
VOZ = PiperVoice.load(MODEL); CFG = SynthesisConfig(length_scale=1.04, noise_scale=0.55, noise_w_scale=0.7)
def decir(texto):
    """Audio float32 de una oración con la voz de Daniela."""
    out = []
    for ch in VOZ.synthesize(texto, syn_config=CFG): out.append(ch.audio_float_array)
    return np.concatenate(out) if out else np.zeros(1, np.float32)
def oraciones(t): return [x.strip() for x in re.split(r'(?<=[.:!?])\s+(?=[A-ZÁÉÍÓÚÑ¿¡$0-9])', t.strip()) if x.strip()]

def banda(png, n, total, titulo, texto, out):
    im = Image.open(png).convert('RGB').resize((W, H)); c = Image.new('RGB', (W, H + BAND), (7, 24, 32)); c.paste(im, (0, 0))
    d = ImageDraw.Draw(c); x = 28
    d.text((x, H + 12), f'{n} / {total}', font=FT, fill=(5, 204, 218)); x2 = x + d.textlength(f'{n} / {total}', font=FT) + 16
    d.text((x2, H + 12), titulo.upper(), font=FT, fill=(5, 204, 218))
    for f in (FX, FXS):
        ancho = int((W - 56) / (f.getlength('abcdefghij') / 10)); lin = textwrap.wrap(texto, ancho)
        if len(lin) <= 2: break
    lin = lin[:3] if f is FXS else lin
    y = H + 42 if len(lin) <= 2 else H + 38
    for l in lin: d.text((28, y), l, font=f, fill=(255, 255, 255)); y += (25 if f is FX else 19)
    c.save(out)

def ts(t): h, r = divmod(t, 3600); m, s = divmod(r, 60); return f'{int(h):02d}:{int(m):02d}:{s:06.3f}'

def armar(iid):
    g = json.load(open(os.path.join(REC, iid, 'guion.json'))); tmp = tempfile.mkdtemp(prefix='instr_')
    pasos = g['steps']; N = len(pasos); audio, cues, lista, t = [], [], [], 0.0
    for i, p in enumerate(pasos):
        vo, tx = oraciones(p['voice']), oraciones(p['text'])
        seg = [np.zeros(int(LEAD * SR), np.float32)]; t0 = t + LEAD; durs = []
        for k, o in enumerate(vo):
            a = decir(o); seg.append(a); durs.append(len(a) / SR)
            if k < len(vo) - 1: s = np.zeros(int(0.28 * SR), np.float32); seg.append(s); durs[-1] += 0.28
        seg.append(np.zeros(int((p.get('pause', 1.1) + TAIL) * SR), np.float32))
        a = np.concatenate(seg); dur = len(a) / SR; audio.append(a)
        # subtítulos: el texto en pantalla, oración por oración, con los tiempos de la voz
        partes = tx if len(tx) == len(vo) else [p['text']]; tiempos = durs if len(tx) == len(vo) else [sum(durs)]
        tt = t0
        for parte, d0 in zip(partes, tiempos):
            for trozo in (textwrap.wrap(parte, 84) if len(parte) > 84 and len(partes) == 1 else [parte]):
                dd = d0 * len(trozo) / max(1, len(parte)) if len(partes) == 1 and len(parte) > 84 else d0
                cues.append((tt, tt + dd, trozo)); tt += dd
        p['start'] = round(t, 2); fr = os.path.join(tmp, f'{i:02d}.png')
        banda(os.path.join(REC, iid, p['frame']), i + 1, N, p['title'], p['text'], fr); lista.append((fr, dur)); t += dur
    wav = os.path.join(tmp, 'voz.wav'); pcm = (np.clip(np.concatenate(audio), -1, 1) * 32767).astype('<i2')
    with wave.open(wav, 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
    cc = os.path.join(tmp, 'lista.txt')
    with open(cc, 'w') as f:
        for fr, d in lista: f.write(f"file '{fr}'\nduration {d:.3f}\n")
        f.write(f"file '{lista[-1][0]}'\n")
    os.makedirs(PUB, exist_ok=True); mp4 = os.path.join(PUB, iid + '.mp4')
    keys = ','.join(f'{p["start"]:.2f}' for p in pasos)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', cc, '-i', wav, '-vf', 'fps=12,format=yuv420p',
                    '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage', '-crf', '27', '-force_key_frames', keys, '-g', '48',
                    '-c:a', 'aac', '-b:a', '56k', '-ac', '1', '-ar', str(SR), '-shortest', '-movflags', '+faststart', mp4], check=True)
    with open(os.path.join(PUB, iid + '.vtt'), 'w') as f:
        f.write('WEBVTT\n\n'); [f.write(f'{k + 1}\n{ts(a)} --> {ts(b)}\n{x}\n\n') for k, (a, b, x) in enumerate(cues)]
    caps = [{'id': c['id'], 'title': c['title'], 'start': next(p['start'] for p in pasos if p['chapter'] == c['id'])} for c in g['chapters']]
    shutil.rmtree(tmp)
    print(f'  {iid}: {N} pasos · {t:.1f} s · {os.path.getsize(mp4) / 1e6:.2f} MB', flush=True)
    return {'title': g['title'], 'video': f'instructivos/{iid}.mp4', 'vtt': f'instructivos/{iid}.vtt', 'duration': round(t, 1),
            'roles': g['roles'], 'screen': g['screen'], 'button': g['button'], 'chapters': caps,
            'steps': [{'chapter': p['chapter'], 'title': p['title'], 'text': p['text'], 'start': p['start']} for p in pasos]}

def main():
    cat = {}
    if os.path.exists(CAT):
        m = re.search(r'export default (\{.*\});?\s*$', open(CAT).read(), re.S)
        if m and m.group(1).strip() != '{}': cat = json.loads(m.group(1))
    ids = sorted(d for d in os.listdir(REC) if os.path.exists(os.path.join(REC, d, 'guion.json')))
    for iid in ids:
        if SOLO and iid not in SOLO: continue
        cat[iid] = armar(iid)
    with open(CAT, 'w') as f:
        f.write('// GENERADO por tools/instructivos/armar.py: no editar a mano. Pasos escritos y tiempos de cada instructivo «Ver cómo se hace».\n'
                '// Los videos (public/instructivos/*.mp4) NO viajan con la app: se descargan solo al abrir el instructivo.\n')
        f.write('export default ' + json.dumps(dict(sorted(cat.items())), ensure_ascii=False, indent=1) + ';\n')
main()
