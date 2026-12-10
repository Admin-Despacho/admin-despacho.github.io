"""PUBLICACIÓN CON IMPORTES DEFINITIVOS (10/12/2026) · NAVEGADOR REAL (Chromium) · Constructor + SERVIDOR REAL (base idéntica a producción, por
QA/regla_cc/puente_regla.mjs: «sin» = 03 a 07 = producción hoy · «definitivos» = + 08 + 09 + 10). Datos FICTICIOS (generate_synthetic_regla_cc.py, REPRO=definitivos).
Recorrido del operario, todo con clics y campos reales:
  · 28021 (cliente sin cuenta corriente) y 28022 (otro CUIT en la cuenta corriente): «Guardar importe» en «Revisar» ($94.941,00 y $50.000,00);
    28023 (pedido sin factura ni importe): se carga el importe en «Revisar» ($30.000,00) y se sigue con el mismo borrador.
  · Recalcular, cerrar y reabrir el borrador (recarga de la página), y el detalle de la fila: el importe sigue reconocido, sin volver a marcar «Revisado».
  · Cartel rojo de un intento anterior: desaparece cuando la hoja ya se puede publicar.
  · UN clic (doble) en «Publicar hoja» / «Despachar e imprimir»; durante el clic la cuenta corriente de 28030 baja de $110.000 a $80.000.
Se compara al centavo: servidor (route_stops), registro del ajuste, PDF guardado (texto), impresión directa, «Ver hoja» (pantalla), Excel y lo que ve el transportista.
Uso: run_publicar_definitivo.py <dist-demo> <publicar|despachar> <salida> [definitivos|sin] [escritorio|celular]"""
import asyncio, os, sys, json, re, io, base64, subprocess, traceback, urllib.request
sys.path.insert(0, os.path.dirname(__file__)); sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'tools', 'instructivos'))
import un_clic_helpers as u
from servidor import servir
from playwright.async_api import async_playwright
from pypdf import PdfReader
DIST, MODO, OUT = sys.argv[1], sys.argv[2], sys.argv[3]; SRV = sys.argv[4] if len(sys.argv) > 4 else 'definitivos'; VISTA = sys.argv[5] if len(sys.argv) > 5 else 'escritorio'
os.makedirs(OUT, exist_ok=True); TAG = f'{MODO}_{SRV}_{VISTA}'
FIX = f'/tmp/definitivo_{MODO}_{VISTA}'
subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), 'generate_synthetic_regla_cc.py'), FIX, 'Facturado ZONA ESTE' if MODO == 'publicar' else 'Facturado-VASCA'],
               check=True, stdout=subprocess.DEVNULL, env={**os.environ, 'REPRO': 'definitivos'})
u.PORT = {('publicar', 'escritorio'): 4691, ('despachar', 'escritorio'): 4692, ('publicar', 'celular'): 4693, ('despachar', 'celular'): 4694}[(MODO, VISTA)]
u.FIX = FIX; u.FILES = ['informe_pedidos_cc.xlsx', 'saldo_comprobante_cc.xlsx', 'saldo_cuenta_corriente_cc.xlsx']
PUENTE = u.PORT + 50850
D = json.load(open(os.path.join(FIX, 'datos_regla.json')))
_src = open(os.path.join(os.path.dirname(__file__), 'run_regla_cc.py'), encoding='utf-8').read(); HOOK = _src[_src.index("HOOK = '''") + 10: _src.index("'''", _src.index("HOOK = '''") + 10)]
# la publicación del servidor REAL vuelve al Constructor (sheet_snapshot con models_stale y las paradas GUARDADAS); la demo refleja lo guardado
HOOK = HOOK.replace("""  R0.publish = async pl => { window.__c.publish++; await call('/publish',{mode:'publish', payload:pl}); return pub0(pl); };              // servidor REAL primero
  if (dis0) R0.dispatchExternal = async pl => { window.__c.dispatch++; await call('/publish',{mode:'dispatch', payload:pl}); return dis0(pl); };""",
"""  const espejo = async (f, mode, pl) => { const real = await call('/publish',{mode, payload:pl}); const sn = real.sheet_snapshot || {}; window.__real = real;
    const d = await f(Object.assign({}, pl, sn.stops ? {stops: sn.stops} : {}, {models_stale: !!sn.models_stale}));
    d.sheet_snapshot = Object.assign({}, d.sheet_snapshot || {}, {models_stale: !!sn.models_stale, stops: sn.stops}); return d; };
  R0.publish = async pl => { window.__c.publish++; return espejo(pub0, 'publish', pl); };
  if (dis0) R0.dispatchExternal = async pl => { window.__c.dispatch++; return espejo(dis0, 'dispatch', pl); };
  const rf0 = R0.refreshModels ? R0.refreshModels.bind(R0) : null; window.__c.refresh = [];
  R0.refreshModels = async (id, mm) => { const r = await call('/refresh', {sheet_key: RouteStore.sheetId, models: mm}); window.__c.refresh.push(r); return rf0 ? rf0(id, mm) : r; };""")
assert 'espejo' in HOOK
ORD = ['28021', '28022', '28023', '28030', '27902']
EXP = {'28021': (94941.0, 0.0), '28022': (50000.0, 0.0), '28023': (30000.0, 0.0), '28030': (70000.0, 10000.0), '27902': (500402.51, 0.0)}
TOTAL = round(sum(a + b for a, b in EXP.values()), 2)
MANUAL = [('28021', '94.941,00'), ('28022', '50000'), ('28023', '30.000')]
ars = lambda v: '$ ' + f'{v:,.2f}'.replace(',', 'X').replace('.', ',').replace('X', '.')
PROHIBIDO = {'28030': ['100.000,00', '110.000,00', '90.000,00'], '27902': ['565.057,30']}
R = []; EXPECTED = 13 if MODO == 'despachar' else 12
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:1500])); print('..', ' | '.join(R[-1]), flush=True)
def norm(t): return re.sub(r'\s+', ' ', (t or '').replace('—', '-')).strip()
r2 = lambda x: round(float(x or 0) + 1e-9, 2)
def puente(path, body):
    j = json.loads(urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{PUENTE}/{path}', data=json.dumps(body).encode(), headers={'content-type': 'application/json'}), timeout=60).read())
    if not j['ok']: raise RuntimeError(j['error'])
    return j['data']
def pdf_txt(by): return norm(' '.join((p.extract_text() or '') for p in PdfReader(io.BytesIO(by)).pages))
def html_txt(h): return norm(re.sub(r'<[^>]+>', ' ', re.sub(r'</span>', ' </span>', h or '')).replace('&nbsp;', ' ').replace('&amp;', '&'))
def fila(t, o):
    i = t.find(o)
    if i < 0: return ''
    nxt = [t.find(x, i + 5) for x in ORD if x != o and t.find(x, i + 5) > 0] + [t.find('TOTAL A COBRAR', i + 5)]
    return t[i: min([j for j in nxt if j > 0] or [len(t)])]
def revisar_texto(t):
    mal = {}
    for o, (m, e) in EXP.items():
        seg = fila(t, o); falt = []
        if not seg: mal[o] = 'fila no encontrada'; continue
        if ars(m + e) not in seg: falt.append('total ' + ars(m + e))
        if e > 0 and ('ENVÍO: ' + ars(e)) not in seg: falt.append('ENVÍO: ' + ars(e))
        sob = [x for x in PROHIBIDO.get(o, []) if x in seg]
        if falt or sob: mal[o] = {'faltan': falt, 'sobran': sob, 'fila': seg[:260]}
    if ars(TOTAL) not in t: mal['TOTAL'] = 'no figura ' + ars(TOTAL)
    return mal
def modelo_txt(mm):   # texto de un modelo guardado (pantalla / Excel): celdas de cada fila + total
    out = []
    for it in (mm or {}).get('data', []):
        out.append(' '.join(' '.join(((c.get('label') or '') + ' ' + (c.get('value') or '')) for c in cell) for cell in it.get('cells', [])))
    return norm(' '.join(out) + ' TOTAL A COBRAR ' + ars(float((mm or {}).get('total') or 0)))
ESTADO = '''()=>Object.fromEntries(RouteStore.rows.filter(r=>r.sale).map(r=>{const n=Money.net(r); return [String(r.mainOrder), [n.main==null?null:Math.round(n.main*100)/100, Math.round((n.ship||0)*100)/100, baseStatus(r).label]]}))'''
CC = '''(P)=>{ const nb=window.OKD_BRIDGE.noc, f0=nb.floors; window.__toasts=[]; const t0=window.toast; window.toast=(m,ms)=>{ window.__toasts.push(String(m)); return t0(m,ms); };
  nb.floors = async p => { const r = await f0(p); const m = window.__cc; if (m) { window.__cc = null;   // la cuenta corriente cambia JUSTO después de la revisión, durante el clic
      await fetch(P+'/cc',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(m)}); } return r; }; }'''
async def esperar_impresion(pg):
    for _ in range(24):
        if await pg.evaluate('()=>!!window.__impreso'): return await pg.evaluate('()=>window.__impreso')
        await pg.wait_for_timeout(500)
    return ''
async def abrir_constructor(pg):
    await pg.evaluate('()=>{location.hash="#/despacho"}'); await pg.wait_for_timeout(800); await u.builder(pg)
    url = f'http://127.0.0.1:{PUENTE}'; await pg.evaluate(HOOK, url); await pg.evaluate(CC, url)
async def main():
    env = {**os.environ, 'PUENTE_DIR': f'/tmp/okd-puente-def-{MODO}-{VISTA}', 'PUENTE_PG_PORT': '55449' if MODO == 'publicar' else '55447'}
    pp = subprocess.Popen(['node', 'QA/regla_cc/puente_regla.mjs', FIX, str(PUENTE), SRV], stdout=subprocess.PIPE, stderr=open(f'/tmp/puente_def_{MODO}_{VISTA}.log', 'w'), text=True, env=env)
    for _ in range(300):
        if 'PUENTE LISTO' in pp.stdout.readline(): break
        if pp.poll() is not None: raise RuntimeError(open(f'/tmp/puente_def_{MODO}_{VISTA}.log').read()[-1500:])
    srv = servir(DIST, u.PORT)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch()
            try:
                vp = {'width': 1366, 'height': 900} if VISTA == 'escritorio' else {'width': 390, 'height': 844}
                ctx = await b.new_context(viewport=vp, locale='es-AR', timezone_id='America/Argentina/Mendoza', accept_downloads=True, is_mobile=VISTA == 'celular', has_touch=VISTA == 'celular')
                pg = await ctx.new_page(); dialogos = []; errores = []
                pg.on('dialog', lambda d: (dialogos.append(d.message), asyncio.ensure_future(d.accept())))
                pg.on('pageerror', lambda e: errores.append(str(e)[:200]))
                await pg.goto(f'http://127.0.0.1:{u.PORT}/'); await pg.evaluate('()=>localStorage.clear()'); await u.login(pg, 'admin@okdespacho.demo')
                await abrir_constructor(pg)
                await pg.fill('#ids', ' '.join(ORD)); await pg.click('#btnSearch'); await pg.wait_for_timeout(3500)
                antes = await pg.evaluate(ESTADO)
                res('DF-01 ANTES de corregir (reproducción): 28021 y 28022 sin cuenta corriente identificada y 28023 sin factura quedan sin importe y piden revisión',
                    all(antes[o][0] is None for o in ['28021', '28022', '28023']), antes)
                # resto de avisos tildables (no de cobranza) marcados como hace el operario; los tres de cobranza NO
                # avisos tildables que NO son de cobranza (p. ej. «ENVÍO NO ENCONTRADO») marcados como hace el operario; los de cobranza no se tocan
                await pg.evaluate('''async()=>{ RouteStore.rows.forEach(r=>{ r.acks=r.acks||{}; baseStatus(r).issues.filter(canAck).filter(i=>!SALDO_AUSENTE.has(i.code)).forEach(i=>{ r.acks[ackKey(i)]=new Date().toISOString(); }); }); await RouteStore.flush(); }''')
                acks0 = await pg.evaluate('''()=>RouteStore.rows.filter(r=>['28021','28022','28023'].includes(String(r.mainOrder))).map(r=>Object.keys(r.acks||{}).length)''')
                await pg.evaluate('''()=>{ window.print=()=>{ window.__impreso=(document.getElementById("printArea")||{innerHTML:""}).innerHTML; }; }''')
                await pg.evaluate('()=>Publisher.open()'); await pg.wait_for_selector('#publishModal', timeout=20000); await pg.wait_for_timeout(4000)
                # cartel rojo de un intento ANTERIOR (p. ej. un rechazo del servidor): queda visible mientras la hoja todavía no se puede publicar
                await pg.evaluate('()=>{ const e=document.getElementById("pubErr"); e.hidden=false; e.textContent="NO SE PUBLICÓ · control de integridad del servidor: NOC_PISO (intento anterior)"; }')
                await pg.screenshot(path=os.path.join(OUT, f'{TAG}_01_revisar_antes.png'))
                for o, v in MANUAL:
                    rid = await pg.evaluate(f'()=>RouteStore.rows.find(r=>String(r.mainOrder)==="{o}").id')
                    pr = pg.locator(f'#pubPend .pendrow[data-pid="{rid}"]')
                    if not await pr.count(): continue
                    await pr.locator('[data-pamt]').fill(v); await pr.locator('[data-psave]').click(); await pg.wait_for_timeout(1200)
                    pr = pg.locator(f'#pubPend .pendrow[data-pid="{rid}"]')
                    if await pr.locator('[data-ppay]').count():   # pedido sin factura: también se completa la forma de pago, en el mismo panel
                        await pr.locator('[data-ppay]').fill('Efectivo'); await pr.locator('[data-psavepay]').click(); await pg.wait_for_timeout(1200)
                await pg.screenshot(path=os.path.join(OUT, f'{TAG}_02_revisar_guardado.png'))
                go = await pg.evaluate('()=>{const g=document.getElementById("pubGo"); return g && !g.disabled}')
                pend = await pg.evaluate('()=>[...document.querySelectorAll("#pubPend .pendrow")].map(x=>x.innerText.slice(0,80))')
                rojo = await pg.evaluate('()=>{const e=document.getElementById("pubErr"); return e&&!e.hidden?e.innerText:null}')
                ack = await pg.evaluate('''()=>RouteStore.rows.filter(r=>['28021','28022','28023'].includes(String(r.mainOrder))).map(r=>Object.keys(r.acks||{}).length)''')
                res('DF-02 «Guardar importe» da la revisión por hecha: la hoja queda publicable sin tildar «Revisado» y el cartel rojo del intento anterior desaparece',
                    go and not pend and rojo is None and ack == acks0, {'publicable': go, 'pendientes': pend, 'cartel_rojo': rojo, 'revisados_tildados_antes_despues': [acks0, ack]})
                # persistencia: recalcular, cerrar, reabrir (recarga) y detalle de la fila
                await pg.click('#pubCancel'); await pg.wait_for_timeout(500)
                await pg.evaluate('async()=>{ CalculationEngine.computeAll(RouteStore.rows); if (UI.renderTable) UI.renderTable(); await RouteStore.flush(); }'); await pg.wait_for_timeout(600)
                tras_recalc = await pg.evaluate(ESTADO); sid = await pg.evaluate('()=>RouteStore.sheetId')
                await pg.reload(); await pg.wait_for_load_state('networkidle'); await pg.wait_for_timeout(2500)
                if await pg.locator('#loginEmail').count() and await pg.is_visible('#loginEmail'): await u.login(pg, 'admin@okdespacho.demo')
                await abrir_constructor(pg)
                if await pg.evaluate('()=>RouteStore.sheetId') != sid:
                    await pg.evaluate('(k)=>typeof SheetTabs!=="undefined" && SheetTabs.open ? SheetTabs.open(k) : null', sid); await pg.wait_for_timeout(2000)
                await pg.evaluate('''()=>{ window.print=()=>{ window.__impreso=(document.getElementById("printArea")||{innerHTML:""}).innerHTML; }; }''')
                reab = await pg.evaluate(ESTADO)
                rid = await pg.evaluate('()=>RouteStore.rows.find(r=>String(r.mainOrder)==="28021").id')
                tr = pg.locator(f'tr.main-row[data-id="{rid}"]').first
                det = ''
                if await tr.count():
                    await tr.locator('[data-act="detail"]').first.click(); await pg.wait_for_timeout(900)
                    det = norm(await pg.evaluate('(id)=>{ const d=document.querySelector(\'tr.detail[data-for="\'+id+\'"]\'); return d?d.innerText:""; }', rid))
                ok_p = all(tras_recalc[o][0] == EXP[o][0] and reab.get(o, [None])[0] == EXP[o][0] and reab[o][2] not in ('ERR', 'REVISAR') and 'CUENTA CORRIENTE NO IDENTIFICADA' != reab[o][2] for o in ['28021', '28022', '28023'])
                res('DF-03 recalcular · cerrar y reabrir el borrador · detalle: los importes guardados siguen reconocidos (sin error ni «REVISAR»)',
                    ok_p and ('SALDO REVISADO' in det or 'IMPORTE MANUAL' in det or '94.941' in det), {'recalculo': {o: tras_recalc[o] for o in ['28021', '28022', '28023']}, 'reabierto': {o: reab.get(o) for o in ['28021', '28022', '28023']}, 'detalle': det[:200]})
                # UN clic con la cuenta corriente que baja durante la publicación
                cu = next(k for k, v in D['clientes'].items() if v['nombre'] == 'QA DECISIVA')
                await pg.evaluate('()=>Publisher.open()'); await pg.wait_for_selector('#publishModal', timeout=20000); await pg.wait_for_timeout(4500)
                previa = await pg.evaluate(ESTADO)
                await pg.screenshot(path=os.path.join(OUT, f'{TAG}_03_ventana_publicar.png'))
                await pg.evaluate('(m)=>{ window.__cc = m; }', {'cambios': {cu: 80000}})
                d0 = len(dialogos)
                await pg.evaluate('()=>{ const g=document.getElementById("pubGo"); g.click(); g.click(); }')
                for _ in range(160):
                    await pg.wait_for_timeout(500)
                    if not await pg.locator('#publishModal').count(): break
                await pg.wait_for_timeout(3500)
                err = await pg.evaluate('()=>{const e=document.getElementById("pubErr"); return e&&!e.hidden?e.innerText:null}')
                c = await pg.evaluate('()=>window.__c'); toasts = ' · '.join(await pg.evaluate('()=>window.__toasts||[]'))
                h = puente('hoja', {'sheet_key': sid}) if True else {}
                res(f'DF-04 «{"PUBLICAR HOJA" if MODO == "publicar" else "DESPACHAR E IMPRIMIR"}» con UN clic (doble): una sola hoja, ningún rechazo del servidor, ninguna pregunta',
                    h['hojas'] == 1 and not err and len(dialogos) == d0 and not c['rechazos'], {'hojas': h['hojas'], 'error': err, 'rechazos': c['rechazos'], 'previa_28030': previa.get('28030')})
                if not h['hojas']: raise RuntimeError('la hoja no se publicó: ' + str(err))
                par = {next(x for x in s['o'] if x in EXP): (r2(s['m']), r2(s['e'])) for s in h['paradas'] if any(x in EXP for x in s['o'])}
                res('DF-05 SERVIDOR (route_stops): 28030 = $70.000 + $10.000 = $80.000 (la CC bajó durante el clic) · Lucero $500.402,51 · importes de «Guardar importe» · total ' + ars(TOTAL),
                    par == EXP, {'guardado': par, 'esperado': EXP})
                reg = [x['action'] for x in h.get('registro') or []]
                res('DF-06 la MISMA operación guardó los importes definitivos y dejó registro (COBRANZA_AJUSTADA_AL_PUBLICAR); no hay advertencia con el importe viejo',
                    'COBRANZA_AJUSTADA_AL_PUBLICAR' in reg and 'COBRANZA_DIFERENCIA_PUBLICADA' not in reg, reg)
                desp = await pg.evaluate(ESTADO)
                res('DF-07 CONSTRUCTOR después de publicar = hoja guardada (aviso del importe guardado)', all(tuple(desp[o][:2]) == EXP[o] for o in ORD) and 'importe guardado' in toasts,
                    {'constructor': desp, 'aviso': re.findall(r'Pedido 28030: importe guardado[^·]*', toasts)[:1]})
                b64 = await pg.evaluate('''async(m)=>{ const by=await window.OKD_LEGACY.pdfBytes(m); const u8=new Uint8Array(by); let t=''; for(let i=0;i<u8.length;i+=0x8000) t+=String.fromCharCode(...u8.subarray(i,i+0x8000)); return btoa(t); }''', h['pdf_model'])
                open(os.path.join(OUT, f'{TAG}_pdf_guardado_servidor.pdf'), 'wb').write(base64.b64decode(b64))
                mal = revisar_texto(pdf_txt(base64.b64decode(b64)))
                res('DF-08 PDF GUARDADO en el servidor (route_refresh_models aceptado, models_stale = false): mismos importes que la hoja guardada', not mal and h.get('stale') is False and (c.get('refresh') or [{}])[0].get('ok'), {'mal': mal, 'stale': h.get('stale'), 'refresh': c.get('refresh')})
                if MODO == 'despachar':
                    mal = revisar_texto(html_txt(await esperar_impresion(pg)))
                    res('DF-09 IMPRESIÓN DIRECTA de «Despachar e imprimir» = versión guardada', not mal, mal)
                await pg.evaluate('()=>{ window.__impreso=null; document.getElementById("btnPrint").click(); }')
                mal = revisar_texto(html_txt(await esperar_impresion(pg)))
                res('DF-10 REIMPRESIÓN después de publicar = versión guardada', not mal, mal)
                ruta = await pg.evaluate(f'()=>{{const r=((window.OKD_ONLINE.api.db||{{}}).routes2||[]).find(x=>x.sheet_key==="{sid}"); return r?{{id:r.id, stops:r.stops.map(s=>[s.order_numbers, s.merchandise_amount, s.shipping_fee]), snap:r.sheet_snapshot}}:null}}')
                pantalla, excel = modelo_txt(ruta['snap'].get('screen_model')), modelo_txt(ruta['snap'].get('xlsx_model'))
                mal_p, mal_x = revisar_texto(pantalla), revisar_texto(excel)
                res('DF-11 «Ver hoja» (pantalla) y Excel guardados = versión guardada', not mal_p and not mal_x, {'pantalla': mal_p, 'excel': mal_x})
                vis = {next(x for x in s[0] if x in EXP): (r2(s[1]), r2(s[2])) for s in ruta['stops'] if any(x in EXP for x in s[0])}
                res('DF-12 lo que ve el transportista / Cristian (paradas de la hoja) = versión guardada', vis == EXP, vis)
                res('DF-13 sin errores de JavaScript', not errores, errores[:3])
                await pg.screenshot(path=os.path.join(OUT, f'{TAG}_04_publicada.png'))
            finally:
                await b.close()
    except Exception:
        traceback.print_exc()
    finally:
        srv.shutdown(); pp.terminate()
    n = sum(1 for r in R if r[1] == 'PASS')
    print(f'TOTAL {n} PASS / {len(R) - n} FAIL · esperados {EXPECTED} · {TAG}')
    json.dump(R, open(os.path.join(OUT, f'{TAG}_resultados.json'), 'w'), ensure_ascii=False, indent=1)
    sys.exit(0 if n == EXPECTED and len(R) == EXPECTED else 1)
asyncio.run(main())
