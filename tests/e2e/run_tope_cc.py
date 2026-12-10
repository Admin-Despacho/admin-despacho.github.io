"""TOPE DE CUENTA CORRIENTE · V4 (09/12/2026) · NAVEGADOR REAL (Chromium) · Constructor + servidor REAL (base idéntica a producción + 08 + 09 con los
interruptores encendidos, por QA/regla_cc/puente_regla.mjs). Datos FICTICIOS que replican la hoja 04-000024 y agregan casos de envío e inconsistencia.
El operario hace lo de la hoja real: «Mercadería cobrada: Sí» en 27925 y 27901, $0 escrito en Monto de 27902 (Lucero), $100.000 a mano en 27960, y UN clic.
Entre la revisión y la publicación entra un movimiento contable de 27960 (recibo $5.000; CC $90.000 → $85.000): el servidor rechaza la primera
publicación (NOC_TOPE_CC) y el Constructor recalcula y reintenta SOLO, sin pedir nada.
Pantallas verificadas: Constructor · Revisar (vista previa y avisos) · Publicar hoja / Despachar e imprimir · impresión directa · reimpresión (también al
reabrir) · Historial (lista, detalle de la parada) · Ver hoja (PDF) · perfil del transportista Cristian Torres (sus hojas y paradas) · Informe de Cristian
(rendición: envíos informados, pantalla y Excel).
Uso: run_tope_cc.py <dist-demo> <publicar|despachar> <salida> [con|sin|apagado] [0712|hoy]"""
import asyncio, os, sys, json, re, io, base64, subprocess, traceback, urllib.request
sys.path.insert(0, os.path.dirname(__file__)); sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'tools', 'instructivos'))
import un_clic_helpers as u
from servidor import servir
from playwright.async_api import async_playwright
from pypdf import PdfReader
from openpyxl import load_workbook
DIST, MODO, OUT = sys.argv[1], sys.argv[2], sys.argv[3]; SRV = sys.argv[4] if len(sys.argv) > 4 else 'con'; ESC = sys.argv[5] if len(sys.argv) > 5 else '0712'
os.makedirs(OUT, exist_ok=True); TAG = f'{MODO}_{SRV}_{ESC}'
FIX = f'/tmp/tope_{MODO}_{ESC}'
subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), 'generate_synthetic_regla_cc.py'), FIX, 'Facturado ZONA ESTE' if MODO == 'publicar' else 'Facturado-VASCA'],
               check=True, stdout=subprocess.DEVNULL, env={**os.environ, 'REPRO': '04-000024', 'REPRO_ESCENARIO': ESC})
u.PORT = 4681 if MODO == 'publicar' else 4682; u.FIX = FIX; u.FILES = ['informe_pedidos_cc.xlsx', 'saldo_comprobante_cc.xlsx', 'saldo_cuenta_corriente_cc.xlsx']
PUENTE = 55481 if MODO == 'publicar' else 55482
D = json.load(open(os.path.join(FIX, 'datos_regla.json')))
_src = open(os.path.join(os.path.dirname(__file__), 'run_regla_cc.py'), encoding='utf-8').read(); HOOK = _src[_src.index("HOOK = '''") + 10: _src.index("'''", _src.index("HOOK = '''") + 10)]
ORD = ['27902', '27925', '27901', '27950', '27960', '27970']
EXP = {'27902': (500402.51 if ESC == '0712' else 0.0, 0.0), '27925': (0.0, 0.0), '27901': (0.0, 0.0), '27950': (0.0, 5000.0), '27960': (75000.0, 10000.0), '27970': (60000.0, 0.0)}   # 27970: regla 1 de Administración (CC válida manda, aviso informativo)
TOTAL = round(sum(a + b for a, b in EXP.values()), 2)
ars = lambda v: '$ ' + f'{v:,.2f}'.replace(',', 'X').replace('.', ',').replace('X', '.')
PROHIBIDO = {'27970': ['100.000,00'], '27902': ['565.057,30'] + (['500.402,51'] if ESC == 'hoy' else []), '27950': ['105.000,00', '110.000,00'], '27960': ['80.000,00', '90.000,00', '100.000,00', '110.000,00']}
R = []; EXPECTED = 14 if MODO == 'publicar' else 12
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:1600])); print('..', ' | '.join(R[-1]), flush=True)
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
    """Cada fila: total, mercadería y envío finales (con su concepto en «Modo de pago»); ningún importe anterior; total de la hoja."""
    mal = {}
    for o, (m, e) in EXP.items():
        seg = fila(t, o); falt = []
        if not seg: mal[o] = 'fila no encontrada'; continue
        if ars(m + e) not in seg: falt.append('total ' + ars(m + e))
        if m > 0 and e > 0 and ('MERCADERÍA: ' + ars(m)) not in seg: falt.append('MERCADERÍA: ' + ars(m))
        if e > 0 and ('ENVÍO: ' + ars(e)) not in seg: falt.append('ENVÍO: ' + ars(e))
        sob = [x for x in PROHIBIDO.get(o, []) if x in seg]
        if falt or sob: mal[o] = {'faltan': falt, 'sobran': sob, 'fila': seg[:300]}
    if ars(TOTAL) not in t: mal['TOTAL'] = 'no figura ' + ars(TOTAL)
    return mal
ESTADO = '''()=>Object.fromEntries(RouteStore.rows.filter(r=>r.sale).map(r=>{const n=Money.net(r); return [String(r.mainOrder), [Math.round((n.main||0)*100)/100, Math.round((n.ship||0)*100)/100]]}))'''
MOV = '''(P)=>{ const nb=window.OKD_BRIDGE.noc, f0=nb.floors; window.__toasts=[]; const t0=window.toast; window.toast=(m,ms)=>{ window.__toasts.push(String(m)); return t0(m,ms); };
  nb.floors = async p => { const r = await f0(p); const m = window.__mov; if (m) { window.__mov = null;   // movimiento contable que llega JUSTO después de la revisión
      await fetch(P+'/movimiento',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(m)}); } return r; }; }'''
async def esperar_impresion(pg):
    for _ in range(24):
        if await pg.evaluate('()=>!!window.__impreso'): return await pg.evaluate('()=>window.__impreso')
        await pg.wait_for_timeout(500)
    return ''
async def informe(pg):
    await pg.evaluate('()=>{location.hash="#/"}'); await pg.wait_for_timeout(700); await pg.evaluate('()=>{location.hash="#/informes"}'); await pg.wait_for_timeout(2800)
    t = await pg.locator('#rpTotal').inner_text() if await pg.locator('#rpTotal').count() else ''
    nn = re.search(r'([\d.]+)\s*envíos', t); mm = re.findall(r'\$\s*([\d.]+(?:,\d+)?)', t)
    return t, (int(nn.group(1).replace('.', '')) if nn else None), (float(mm[0].replace('.', '').replace(',', '.')) if mm else None)
async def main():
    env = {**os.environ, 'PUENTE_DIR': f'/tmp/okd-puente-tope-{MODO}', 'PUENTE_PG_PORT': '55449' if MODO == 'publicar' else '55447'}
    pp = subprocess.Popen(['node', 'QA/regla_cc/puente_regla.mjs', FIX, str(PUENTE), SRV], stdout=subprocess.PIPE, stderr=open(f'/tmp/puente_tope_{MODO}.log', 'w'), text=True, env=env)
    for _ in range(300):
        if 'PUENTE LISTO' in pp.stdout.readline(): break
        if pp.poll() is not None: raise RuntimeError(open(f'/tmp/puente_tope_{MODO}.log').read()[-1500:])
    srv = servir(DIST, u.PORT)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch()
            try:
                ctx = await b.new_context(viewport={'width': 1366, 'height': 900}, locale='es-AR', timezone_id='America/Argentina/Mendoza', accept_downloads=True)
                pg = await ctx.new_page(); dialogos = []
                pg.on('dialog', lambda d: (dialogos.append(d.message), asyncio.ensure_future(d.accept())))
                await pg.goto(f'http://127.0.0.1:{u.PORT}/'); await pg.evaluate('()=>localStorage.clear()'); await u.login(pg, 'admin@okdespacho.demo')
                inf0 = await informe(pg) if MODO == 'publicar' else None
                await pg.evaluate('()=>{location.hash="#/despacho"}'); await pg.wait_for_timeout(800); await u.builder(pg)
                url = f'http://127.0.0.1:{PUENTE}'; await pg.evaluate(HOOK, url); await pg.evaluate(MOV, url)
                await pg.fill('#ids', ' '.join(ORD)); await pg.click('#btnSearch'); await pg.wait_for_timeout(3000)
                async def fila_id(o): return await pg.evaluate(f'()=>RouteStore.rows.find(r=>String(r.mainOrder)==="{o}").id')
                for o in ['27925', '27901']: await pg.select_option(f'tr.main-row[data-id="{await fila_id(o)}"] select[data-f="cobradoMain"]', 'Sí'); await pg.wait_for_timeout(400)
                for o, v in [('27902', '0'), ('27960', '100000')]:
                    inp = pg.locator(f'tr.main-row[data-id="{await fila_id(o)}"] input[data-f="monto"]').first; await inp.click(); await inp.fill(v); await inp.press('Tab'); await pg.wait_for_timeout(700)
                await pg.evaluate('''async()=>{ RouteStore.rows.forEach(r=>{ r.acks=r.acks||{}; baseStatus(r).issues.filter(canAck).forEach(i=>{ r.acks[ackKey(i)]=new Date().toISOString(); }); }); await RouteStore.flush(); }''')
                antes = await pg.evaluate(ESTADO)
                await pg.evaluate('''()=>{ window.print=()=>{ window.__impreso=(document.getElementById("printArea")||{innerHTML:""}).innerHTML; }; }''')
                await pg.evaluate('()=>Publisher.open()'); await pg.wait_for_selector('#publishModal', timeout=20000); await pg.wait_for_timeout(5000)
                previa = await pg.evaluate(ESTADO); ventana = norm(await pg.evaluate('()=>(document.getElementById("publishModal")||{innerText:""}).innerText'))
                await pg.screenshot(path=os.path.join(OUT, f'{TAG}_01_revisar.png'))
                EXP_PREVIA = dict(EXP, **{'27960': (80000.0, 10000.0)})   # antes del movimiento contable de 27960
                res('MT-01 CONSTRUCTOR + REVISAR (antes del clic): la tabla ya muestra el importe final de cada parada; sin cálculos ni confirmaciones del operario',
                    all(tuple(previa[o]) == EXP_PREVIA[o] for o in ORD), {'antes': antes, 'previa': previa, 'esperado': EXP_PREVIA})
                res('MT-02 REVISAR: 27970 (CC válida $60.000, sin créditos que expliquen la diferencia) se cobra $60.000 (regla 1 de Administración) y queda un aviso INFORMATIVO; no bloquea',
                    'REVISAR · Pedido 27970' in ventana and tuple(previa['27970']) == (60000.0, 0.0), re.findall(r'REVISAR · Pedido 27970[^·]{0,170}', ventana)[:1])
                cu60 = next(k for k, v in D['clientes'].items() if v['nombre'] == 'QA CARGA MANUAL')
                await pg.evaluate('(m)=>{ window.__mov = m; }', {'cuit': cu60, 'comp': 'REC [X] 0013-00119601', 'saldo': -5000, 'cambios': {cu60: 85000}})
                sid = await pg.evaluate('()=>RouteStore.sheetId'); d0 = len(dialogos)
                await pg.evaluate('()=>{ const g=document.getElementById("pubGo"); g.click(); g.click(); }')
                for _ in range(160):
                    await pg.wait_for_timeout(500)
                    if not await pg.locator('#publishModal').count(): break
                await pg.wait_for_timeout(3000)
                err = await pg.evaluate('()=>{const e=document.getElementById("pubErr"); return e&&!e.hidden?e.innerText:null}')
                rech = await pg.evaluate('()=>window.__c.rechazos'); toasts = ' · '.join(await pg.evaluate('()=>window.__toasts||[]'))
                h = puente('hoja', {'sheet_key': sid})
                res(f'MT-03 «{"PUBLICAR HOJA" if MODO == "publicar" else "DESPACHAR E IMPRIMIR"}» en UN clic: el saldo cambió entre la revisión y la publicación → el servidor rechazó UNA vez (NOC_TOPE_CC), el Constructor recalculó y publicó solo; una sola hoja, sin confirmaciones',
                    h['hojas'] == 1 and not err and len(dialogos) == d0 and len(rech) == 1 and rech[0].startswith('NOC_TOPE_CC') and 'El saldo del cliente cambió mientras se publicaba' in toasts,
                    {'hojas': h['hojas'], 'error': err, 'rechazos': rech, 'aviso': re.findall(r'El saldo del cliente cambió[^·]*', toasts)[:1]})
                if not h['hojas']: raise RuntimeError('la hoja no se publicó')
                par = {next(x for x in s['o'] if x in EXP): (r2(s['m']), r2(s['e'])) for s in h['paradas'] if any(x in EXP for x in s['o'])}
                res('MT-04 BASE DE DATOS (route_stops: lo que leen transportista, cobranza, historial e informes): mercadería y envío por parada al centavo',
                    par == EXP and r2(sum(a + b for a, b in par.values())) == TOTAL, {'publicado': par, 'esperado': EXP})
                desp = await pg.evaluate(ESTADO)
                res('MT-05 CONSTRUCTOR después de publicar = hoja publicada', all(tuple(desp[o]) == EXP[o] for o in ORD), desp)
                b64 = await pg.evaluate('''async(m)=>{ const by=await window.OKD_LEGACY.pdfBytes(m); const u8=new Uint8Array(by); let t=''; for(let i=0;i<u8.length;i+=0x8000) t+=String.fromCharCode(...u8.subarray(i,i+0x8000)); return btoa(t); }''', h['pdf_model'])
                open(os.path.join(OUT, f'{TAG}_pdf_hoja_publicada.pdf'), 'wb').write(base64.b64decode(b64))
                mal = revisar_texto(pdf_txt(base64.b64decode(b64)))
                res('MT-06 PDF de la hoja publicada (texto extraído): importes y «Modo de pago» por concepto de cada fila; ningún importe anterior; total ' + ars(TOTAL), not mal, mal)
                if MODO == 'despachar':
                    mal = revisar_texto(html_txt(await esperar_impresion(pg)))
                    res('MT-07 IMPRESIÓN DIRECTA de «Despachar e imprimir»: la hoja publicada, ya recalculada', not mal, mal)
                await pg.evaluate('()=>{ window.__impreso=null; document.getElementById("btnPrint").click(); }')
                mal = revisar_texto(html_txt(await esperar_impresion(pg)))
                res('MT-08 REIMPRESIÓN (IMPRIMIR después de publicar): mismos importes', not mal, mal)
                ruta = await pg.evaluate(f'()=>{{const r=((window.OKD_ONLINE.api.db||{{}}).routes2||[]).find(x=>x.sheet_key==="{sid}"); return r?{{id:r.id, number:r.number, carrier:r.carrier_id, resp:r.responsable_id, stops:r.stops.map(s=>[s.order_numbers, s.merchandise_amount, s.shipping_fee, s.expected_amount])}}:null}}')
                num = ruta['number']
                await pg.evaluate('()=>{location.hash="#/historial"}'); await pg.wait_for_timeout(1500)
                await pg.fill('#hfNumber', num or ''); await pg.click('#hfGo'); await pg.wait_for_timeout(900)
                lista = norm(await pg.locator('#hList').inner_text())
                await pg.locator('#hList tr[data-rid]', has_text=num).locator('[data-view]').first.click(); await pg.wait_for_timeout(2000)
                await pg.screenshot(path=os.path.join(OUT, f'{TAG}_02_historial_ver_hoja.png'))
                await pg.click('#vhFullSec > summary'); await pg.wait_for_timeout(900)
                async with pg.expect_download(timeout=20000) as dl: await pg.locator('#hPdfs [data-pdf]').first.click()
                path = os.path.join(OUT, f'{TAG}_ver_hoja.pdf'); await (await dl.value).save_as(path)
                mal = revisar_texto(pdf_txt(open(path, 'rb').read()))
                res('MT-09 HISTORIAL (la hoja figura en la lista) → «Ver hoja» → PDF descargado: mismos importes y mismo «Modo de pago» por concepto', num in lista and not mal, mal or lista[:160])
                # detalle de la parada (pantalla del historial): sin cobranza registrada (los choferes no cobran: V4.16), pedidos correctos
                det = ''; btn = pg.locator('tr[data-stop]', has_text='QA ENVIO CORTO').locator('[data-delivery-detail]')
                if await btn.count():   # «VER ENTREGA» de la parada de 27950 (línea de tiempo y tarjetas de recepción / cobranza)
                    await btn.first.click(); await pg.wait_for_timeout(2000); det = norm(await pg.locator('#dtPane').inner_text())
                await pg.screenshot(path=os.path.join(OUT, f'{TAG}_02b_detalle_parada.png'))
                res('MT-10 DETALLE DE LA PARADA / COBRANZA (Historial → Ver entrega, 27950): muestra el pedido y NO una cobranza registrada ni un importe distinto (los choferes no cobran desde V4.16; lo que se cobra lo indica la hoja por concepto)',
                    bool(det) and '27950' in det and not re.search(r'Cobranza\s+(COBRAD|PARCIAL)', det) and '110.000' not in det and '105.000' not in det, det[:300] or 'no se encontró la pestaña de la parada')
                # reimpresión al volver a abrir la aplicación
                await pg.evaluate('()=>{location.hash="#/despacho"}'); await pg.reload(); await pg.wait_for_timeout(2500); await u.builder(pg)
                if await pg.evaluate('()=>RouteStore.sheetId') != sid: await pg.evaluate(f'async()=>{{ await SheetTabs.switchTo("{sid}"); }}'); await pg.wait_for_timeout(1500)
                await pg.evaluate('''()=>{ window.__impreso=null; window.print=()=>{ window.__impreso=(document.getElementById("printArea")||{innerHTML:""}).innerHTML; }; document.getElementById("btnPrint").click(); }''')
                mal = revisar_texto(html_txt(await esperar_impresion(pg)))
                res('MT-11 REIMPRESIÓN al volver a abrir la aplicación: mismos importes', not mal, mal)
                if MODO == 'publicar':
                    # INFORME DE CRISTIAN (rendición de envíos informados): +6 envíos y + $15.000 (envío de 27950 topeado a $5.000 + $10.000 de 27960)
                    t1, n1, m1 = await informe(pg); t0, n0, m0 = inf0
                    await pg.screenshot(path=os.path.join(OUT, f'{TAG}_03_informe_cristian.png'))
                    for _ in range(3):
                        if await pg.locator('#pushLater').count() and await pg.is_visible('#pushLater'): await pg.click('#pushLater'); await pg.wait_for_timeout(300)
                    async with pg.expect_download() as dl: await pg.click('#rpExcel')
                    fx = os.path.join(OUT, f'{TAG}_informe_cristian.xlsx'); await (await dl.value).save_as(fx)
                    ws = load_workbook(fx)['Resumen']; tot = next(r for r in [[c.value for c in r] for r in ws.iter_rows()] if r and r[0] == 'TOTAL')
                    envios = r2(sum(e for (_, e) in EXP.values()))
                    res(f'MT-12 INFORME DE CRISTIAN (rendición): +{len(ORD)} envíos y +{ars(envios)} de envío informado (el envío topeado de 27950 cuenta $5.000, no $10.000); pantalla = Excel',
                        n1 - n0 == len(ORD) and r2(m1 - m0) == envios and tot[1] == n1 and round(tot[6]) == round(m1), {'antes': t0, 'despues': t1, 'excel_total': tot})
                    # PERFIL DEL TRANSPORTISTA CRISTIAN TORRES: ve la hoja y sus paradas (la app del chofer no muestra importes por diseño, V4.16)
                    state = await ctx.storage_state()
                    cc = await b.new_context(storage_state=state, viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, geolocation={'latitude': -32.89, 'longitude': -68.84}, permissions=['geolocation'])
                    dp = await cc.new_page(); await u.login(dp, 'cristian@okdespacho.demo'); await dp.wait_for_timeout(1500)
                    lista_c = norm(await dp.locator('body').inner_text())
                    abre = dp.locator(f'[data-open="{ruta["id"]}"]')
                    vis = await abre.count() > 0
                    if vis: await abre.first.click(); await dp.wait_for_timeout(1500)
                    txt = norm(await dp.locator('body').inner_text()); await dp.screenshot(path=os.path.join(OUT, f'{TAG}_04_perfil_cristian.png'), full_page=True)
                    paradas = await dp.locator('.drv-stop').count()
                    clientes = [v['nombre'] for v in D['clientes'].values()]
                    res('MT-13 PERFIL DEL TRANSPORTISTA CRISTIAN TORRES: ve la hoja publicada con sus 6 paradas y clientes; ningún importe distinto (la app del chofer no muestra importes, por diseño V4.16)',
                        ruta['resp'] == 'u-cristian' and vis and paradas == len(ORD) and all(cn in txt for cn in clientes) and '565.057,30' not in txt and '$' not in txt,
                        {'responsable': ruta['resp'], 'hoja_visible': vis, 'paradas': paradas, 'lista': lista_c[:160]})
                    res('MT-14 IMPORTE ESPERADO que lleva Cristian por parada (expected_amount de su hoja) = total final de cada parada', all(r2(s[3]) == r2(sum(EXP[next(x for x in s[0] if x in EXP)])) for s in ruta['stops'] if any(x in EXP for x in s[0]) and r2(sum(EXP[next(x for x in s[0] if x in EXP)])) > 0)
                        and all(s[3] in (None, 0) for s in ruta['stops'] if any(x in EXP for x in s[0]) and r2(sum(EXP[next(x for x in s[0] if x in EXP)])) == 0), ruta['stops'])
                    await cc.close()
                res(f'MT-{15 if MODO == "publicar" else 12} sin diálogos del navegador en todo el recorrido', not dialogos, dialogos)
            finally: await b.close()
    finally:
        srv.shutdown(); pp.terminate()
        try: pp.wait(20)
        except Exception: pp.kill()
if __name__ == '__main__':
    try: asyncio.run(main())
    except Exception as e:
        traceback.print_exc(); print('ERROR:', repr(e))
        if not R: sys.exit(2)
    while len(R) < EXPECTED: res(f'MT-?? no se pudo verificar (la prueba se cortó antes) · {len(R) + 1}', False)
    print('TOTAL', sum(1 for r in R if r[1] == 'PASS'), 'PASS /', sum(1 for r in R if r[1] == 'FAIL'), 'FAIL · esperados', EXPECTED, '· servidor', SRV, '· escenario', ESC)
    json.dump(R, open(os.path.join(OUT, f'{TAG}_resultados.json'), 'w'), ensure_ascii=False, indent=1)
    sys.exit(1 if any(r[1] != 'PASS' for r in R) else 0)
