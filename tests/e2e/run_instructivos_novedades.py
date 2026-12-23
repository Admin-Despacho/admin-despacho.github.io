"""E2E (demo, navegador real) · INSTRUCTIVOS DE LAS NOVEDADES (23/12/2026): cada pantalla nueva muestra su «▷ Ver cómo se hace»
según el rol, el botón abre el instructivo y capítulo correctos, el video NO se descarga hasta tocarlo y los transportistas no ven nada.
Datos ficticios de la demo. Uso: run_instructivos_novedades.py <dist-demo> [carpeta]"""
import asyncio, os, sys, json, re
sys.path.insert(0, os.path.dirname(__file__)); sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'tools', 'instructivos'))
import run_driver_perfiles as dp
from servidor import servir   # con Range (206), como GitHub Pages: el video se adelanta al capítulo
from playwright.async_api import async_playwright
R = []
DIST = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', '..', 'dist-demo'); dp.DIST = DIST; dp.PORT = 4579
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), 'out', 'instructivos_novedades')
CAT = json.loads(re.search(r'export default (\{.*\});', open(os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'online', 'help-catalog.js')).read(), re.S).group(1))
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:500])); print('..', ' | '.join(R[-1]), flush=True)
BOT = '()=>[...document.querySelectorAll(".okd-help-btn")].filter(b=>b.getClientRects().length).map(b=>b.dataset.help+(b.dataset.chapter?"#"+b.dataset.chapter:""))'
async def nueva(b, email):
    ctx = await b.new_context(viewport={'width': 1366, 'height': 900}); pg = await ctx.new_page(); pg.on('dialog', lambda x: asyncio.ensure_future(x.accept()))
    vids = []; pg.on('request', lambda r: vids.append(r.url) if re.search(r'/instructivos/.*\.(mp4|vtt)', r.url) else None)
    await pg.goto(f'http://127.0.0.1:{dp.PORT}/'); await pg.evaluate('()=>{localStorage.clear(); sessionStorage.clear()}'); await dp.login(pg, email); await pg.wait_for_timeout(1500)
    return ctx, pg, vids
async def tab(pg, v): await pg.evaluate('(v)=>{location.hash="#/autorizaciones?v="+v}', v); await pg.wait_for_timeout(2500)
async def abrir(pg, ident):
    await pg.locator('.okd-help-btn[data-help="%s"]' % ident.split('#')[0]).first.click(); await pg.wait_for_timeout(1200)
    o = await pg.evaluate('()=>{const d=document.getElementById("okdHelp"); const v=d&&d.querySelector("video"); return {open:!!(d&&d.open), title:d?d.querySelector("#okdHelpTitle").innerText:"", src:v?v.getAttribute("src")||"":"", t:v?v.currentTime:0}}')
    await pg.evaluate('()=>{const d=document.getElementById("okdHelp"); if(d) d.close()}'); return o
async def main():
    os.makedirs(OUT, exist_ok=True); srv = servir(DIST, dp.PORT)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
            res('NV-00 catálogo: 6 instructivos nuevos con video, subtítulos, capítulos y pasos', all(i in CAT for i in ['com-cuotas', 'adm-cuotas', 'com-revision', 'adm-configurar', 'com-preaprob', 'dep-revisar-importe']) and len(CAT) == 20, sorted(CAT))
            # Comercial: Cuotas a cobrar y Pre-aprobaciones
            ctx, pg, vids = await nueva(b, 'comercial.montecaseros@okdespacho.demo')
            await tab(pg, 'cuotas'); bc = await pg.evaluate(BOT); await tab(pg, 'preaprob'); bp = await pg.evaluate(BOT)
            res('NV-01 Comercial: «Cuotas a cobrar» → com-cuotas · «Pre-aprobaciones» → com-preaprob; sin descargar videos', 'com-cuotas' in bc and 'com-preaprob' in bp and not vids, [bc, bp, vids])
            o = await abrir(pg, 'com-preaprob'); res('NV-02 el botón abre «Pre-aprobaciones de e-cheq» y recién ahí pide el video', o['open'] and 'Pre-aprobaciones' in o['title'] and o['src'].endswith('com-preaprob.mp4'), o)
            await ctx.close()
            # Maxi: Revisión comercial (con la revisión encendida)
            ctx, pg, vids = await nueva(b, 'maxi@okdespacho.demo')
            await pg.evaluate('()=>{const x=JSON.parse(localStorage.getItem("okd_online_demo_v2")); Object.assign(x.com.settings,{review_enabled:true, review_user:"u-com-maxi"}); localStorage.setItem("okd_online_demo_v2", JSON.stringify(x))}')
            await pg.reload(); await pg.wait_for_timeout(1500); await tab(pg, 'gerencia'); bm = await pg.evaluate(BOT)
            res('NV-03 Revisión comercial (Maxi): «Revisión comercial previa a Administración» → com-revision', 'com-revision' in bm, bm)
            await ctx.close()
            # Administración: Panel General, Cuotas, Comportamiento de pago
            ctx, pg, vids = await nueva(b, 'gabriela@okdespacho.demo')
            await tab(pg, 'general'); bg = await pg.evaluate(BOT); await tab(pg, 'cuotas'); bq = await pg.evaluate(BOT); await tab(pg, 'pagos'); bpg = await pg.evaluate(BOT)
            res('NV-04 Panel General: revisión, horarios, cupo y dólar (adm-configurar) además de los de siempre', all(x in bg for x in ['adm-configurar#revision', 'adm-configurar#horarios', 'adm-configurar#cupo', 'adm-configurar#usd', 'adm-asignar', 'adm-alarma#configurar']), bg)
            res('NV-05 Administración: Cuotas a cobrar → adm-cuotas (y su configuración); Comportamiento de pago → adm-cuotas#informe', 'adm-cuotas' in bq and 'adm-cuotas#configurar' in bq and 'adm-cuotas#informe' in bpg, [bq, bpg])
            await tab(pg, 'general'); await pg.locator('.okd-help-btn[data-chapter="cupo"]').first.click(); await pg.wait_for_timeout(4000)
            t = await pg.evaluate('()=>{const v=document.querySelector("#okdHelp video"); return v?v.currentTime:-1}')
            res('NV-06 el botón de «Cupo» abre adm-configurar en su capítulo', 0 <= t - next(c['start'] for c in CAT['adm-configurar']['chapters'] if c['id'] == 'cupo') < 5, t)   # arranca en el capítulo y sigue reproduciendo
            await ctx.close()
            # transportista: nada
            ctx, pg, vids = await nueva(b, 'cristian@okdespacho.demo')
            n = await pg.evaluate('()=>document.querySelectorAll(".okd-help-btn").length')
            res('NV-07 transportista: ningún instructivo', n == 0, n); await ctx.close()
            await b.close()
    finally: srv.shutdown()
    ok = sum(1 for r in R if r[1] == 'PASS'); print('TOTAL', ok, 'PASS /', len(R) - ok, 'FAIL'); sys.exit(0 if ok == len(R) else 1)
asyncio.run(main())
