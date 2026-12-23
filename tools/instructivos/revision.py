"""Página de revisión de los instructivos: tabla rol · pantalla · procedimiento · ubicación del botón, y cada video con subtítulos y pasos.
Uso: python3 tools/instructivos/revision.py <salida.html>   (los videos se referencian como instructivos/<id>.mp4|.vtt)"""
import json, os, re, sys, html
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
CAT = json.loads(re.search(r'export default (\{.*\});', open(os.path.join(ROOT, 'src/online/help-catalog.js')).read(), re.S).group(1))
ORDEN = ['dep-cargar-informes', 'dep-armar-hoja', 'dep-revisar-importe', 'dep-corregir-borrador', 'dep-publicar', 'dep-consultar-pdf', 'dep-seguimiento',
         'com-buscar-cliente', 'com-financiacion', 'com-echeq', 'com-kpi', 'com-mis-solicitudes', 'com-cuotas', 'com-preaprob', 'com-revision',
         'adm-asignar', 'adm-decidir', 'adm-alarma', 'adm-cuotas', 'adm-configurar']
GRUPO = lambda i: 'Depósito' if i.startswith('dep') else 'Comercial' if i.startswith('com') else 'Administración y aprobación'
e = html.escape
mm = lambda t: f'{int(t // 60)}:{int(t % 60):02d}'
ids = [i for i in ORDEN if i in CAT] + [i for i in CAT if i not in ORDEN]
filas = ''.join(f'<tr><td>{e(", ".join(CAT[i]["roles"]))}</td><td>{e(CAT[i]["screen"])}</td><td><a href="#{i}">{e(CAT[i]["title"])}</a></td><td>{e(CAT[i]["button"])}</td><td class="n">{mm(CAT[i]["duration"])}</td></tr>' for i in ids)
bloques = ''
for g in ['Depósito', 'Comercial', 'Administración y aprobación']:
    bloques += f'<h2 class="grp">{g}</h2>'
    for i in [x for x in ids if GRUPO(x) == g]:
        it = CAT[i]
        caps = ''.join(f'<button type="button" class="cap" data-v="{i}" data-t="{c["start"]}">{e(c["title"])}</button>' for c in it['chapters'])
        pasos = ''
        for c in it['chapters']:
            if len(it['chapters']) > 1: pasos += f'<li class="ct">{e(c["title"])}</li>'
            pasos += ''.join(f'<li><button type="button" class="t" data-v="{i}" data-t="{s["start"]}">{mm(s["start"])}</button><b>{e(s["title"])}.</b> {e(s["text"])}</li>' for s in it['steps'] if s['chapter'] == c['id'])
        bloques += (f'<section class="inst" id="{i}"><h3>{e(it["title"])}</h3><p class="meta">{e(", ".join(it["roles"]))} · {e(it["screen"])} · botón: {e(it["button"])}</p>'
                    f'<video id="v-{i}" controls preload="none" playsinline src="instructivos/{i}.mp4"><track kind="subtitles" srclang="es-AR" label="Español (Argentina)" src="instructivos/{i}.vtt" default></video>'
                    f'<div class="caps">{caps}</div><details><summary>☰ Leer los pasos</summary><ol>{pasos}</ol></details></section>')
pagina = f'''<title>Instructivos OK Despacho</title><meta name="claude:viewport-fit-sides" content="cover">
<style>
:root{{--bg:#f2f6f7;--card:#fff;--ink:#0b2027;--mut:#4d626a;--line:#d5e3e6;--acc:#05bfcc;--acc2:#056c76;--head:#071820}}
@media (prefers-color-scheme:dark){{:root:not([data-theme="light"]){{--bg:#0b1519;--card:#122129;--ink:#e6f1f3;--mut:#9ab1b8;--line:#24404a;--acc:#22d3e0;--acc2:#5fdbe4;--head:#020a0d}}}}
:root[data-theme="dark"]{{--bg:#0b1519;--card:#122129;--ink:#e6f1f3;--mut:#9ab1b8;--line:#24404a;--acc:#22d3e0;--acc2:#5fdbe4;--head:#020a0d}}
*{{box-sizing:border-box;min-width:0}}body{{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 Inter,system-ui,Arial,sans-serif}}
header{{background:var(--head);color:#fff;padding-block:22px}}header .in,main{{max-width:1080px;margin:0 auto}}header,main{{padding-left:max(5vw,16px,env(safe-area-inset-left,0px));padding-right:max(5vw,16px,env(safe-area-inset-right,0px))}}header h1{{margin:0;font-size:24px}}header p{{margin:6px 0 0;color:#b9d3d8}}
main{{padding-block:16px}}h2.grp{{margin:28px 0 8px;font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:var(--acc2)}}
.tbl{{overflow-x:auto;background:var(--card);border:1px solid var(--line);border-radius:12px}}table{{border-collapse:collapse;width:100%;min-width:720px}}
th,td{{text-align:left;padding:9px 12px;border-bottom:1px solid var(--line);vertical-align:top;font-size:14px}}th{{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--mut)}}td.n{{font-variant-numeric:tabular-nums;white-space:nowrap}}
a{{color:var(--acc2)}}.inst{{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px;margin:12px 0}}.inst h3{{margin:0;font-size:19px}}.meta{{margin:4px 0 10px;color:var(--mut);font-size:13.5px}}
video{{width:100%;border-radius:8px;background:#091d25;display:block}}.caps{{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}}
.cap,.t{{font:700 12px Inter,Arial,sans-serif;padding:6px 10px;border-radius:999px;border:1px solid var(--line);background:transparent;color:var(--ink);cursor:pointer}}.t{{border-radius:5px;padding:2px 6px;margin-right:6px;font-family:ui-monospace,Menlo,monospace;color:var(--acc2)}}
details summary{{cursor:pointer;font-weight:800;margin:4px 0}}ol{{list-style:none;padding:0;margin:6px 0 0}}ol li{{padding:6px 0;border-bottom:1px dashed var(--line)}}ol li.ct{{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--mut);font-weight:800;padding-top:12px}}
.note{{background:var(--card);border-left:4px solid var(--acc);padding:10px 14px;border-radius:8px;margin:12px 0;font-size:14px}}
</style><header><div class="in"><h1>Instructivos «▷ Ver cómo se hace»</h1><p>OK Despacho · grabados en la demo con datos ficticios · voz Daniela (Piper es_AR) · {len(ids)} instructivos</p></div></header>
<main><div class="note">Cada video tiene controles, subtítulos sincronizados y los pasos escritos («Leer los pasos»). En la app, el video se descarga solo al tocar el botón.</div>
<h2 class="grp">Dónde está cada botón</h2><div class="tbl"><table><thead><tr><th>Rol</th><th>Pantalla</th><th>Procedimiento</th><th>Ubicación del botón</th><th>Video</th></tr></thead><tbody>{filas}</tbody></table></div>
{bloques}</main>
<script>document.addEventListener('click',ev=>{{const b=ev.target.closest('[data-v]');if(!b)return;const v=document.getElementById('v-'+b.dataset.v);const go=()=>{{v.currentTime=+b.dataset.t;v.play().catch(()=>{{}})}};if(v.readyState>=1)go();else{{v.addEventListener('loadedmetadata',go,{{once:true}});v.load()}}}});</script>
'''
open(sys.argv[1], 'w').write(pagina); print('ok', sys.argv[1], len(ids))
