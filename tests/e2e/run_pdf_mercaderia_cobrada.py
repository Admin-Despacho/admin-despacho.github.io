"""ACEPTACIÓN · «MERCADERÍA COBRADA» en el PDF del transportista (hojas 04-000022 y 07-000010). Constructor REAL (navegador) + SERVIDOR REAL
(QA/un_clic/puente.mjs: base idéntica a producción del 03/12 = migraciones 03 + 04, más la corrección 05 si PUENTE_MIGS la incluye).
Datos FICTICIOS (tests/e2e/generate_synthetic_cobrada.py): el Saldo comprobante trae TODAS las facturas con su saldo completo pendiente.
Casos: tres paradas como VASCA (dos del mismo cliente) con «Mercadería: Sí» y sin envío · mercadería cobrada con envío pendiente · con envío
ya pago · entrega ordinaria (se cobra completa) · pedido con factura financiada + factura ordinaria · BORRADOR ANTIGUO (marca anulada por la
versión anterior, importe manual previo y texto manual de pago). UNA acción en «PUBLICAR HOJA» o «DESPACHAR E IMPRIMIR»; se lee el PDF
final (el que se guardó al publicar, el que se descarga desde Ver hoja y el que se regenera desde la app) y se compara al centavo con la
parada guardada, Ver hoja y el Constructor reabierto.
Uso: run_pdf_mercaderia_cobrada.py <dist-demo> <publicar|despachar>"""
import asyncio, os, sys, json, time, subprocess, traceback, urllib.request, base64, io, re
sys.path.insert(0, os.path.dirname(__file__))
import un_clic_helpers as u
from playwright.async_api import async_playwright
from pypdf import PdfReader
DIST = sys.argv[1]; MODO = sys.argv[2]
u.PORT = 4613 if MODO == 'publicar' else 4614; PUENTE_PORT = 55473 if MODO == 'publicar' else 55474
FIX = '/tmp/cobrada_int' if MODO == 'publicar' else '/tmp/cobrada_ext'; u.FIX = FIX
OUT = os.path.join(os.path.dirname(__file__), 'out'); os.makedirs(OUT, exist_ok=True)
ORD = ['27809', '27787', '27803', '27810', '27812', '27654', '27820']
MARCA = ['27809', '27787', '27803', '27810', '27812', '27820']          # «Mercadería: Sí» (el operario)
# esperado (mercadería, envío) por parada
EXP = {'27809': (0, 0), '27787': (0, 0), '27803': (0, 0), '27810': (0, 3500.00), '27812': (0, 0), '27654': (551226.06, 0), '27820': (20000.00, 2000.00)}
TOTAL = round(sum(m + e for m, e in EXP.values()), 2)
ANTES = ['219.989,00', '228.460,00', '58.433,60', '286.893,60', '103.500,00', '82.500,00', '100.000,00', '80.000,00']   # importes que la falla imprimía
R = []; EXPECTED = 10
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:900])); print('..', ' | '.join(R[-1]), flush=True)
def puente(path, body):
    rq = urllib.request.Request(f'http://127.0.0.1:{PUENTE_PORT}/{path}', data=json.dumps(body).encode(), headers={'content-type': 'application/json'})
    return json.loads(urllib.request.urlopen(rq, timeout=30).read())
ars = lambda v: '$ ' + f'{v:,.2f}'.replace(',', 'X').replace('.', ',').replace('X', '.')
HOOK = open(os.path.join(os.path.dirname(__file__), 'run_publicar_servidor_real.py'), encoding='utf-8').read().split("HOOK = '''")[1].split("'''")[0]
def pdf_texto(b64): return ' '.join((p.extract_text() or '') for p in PdfReader(io.BytesIO(base64.b64decode(b64))).pages) if b64 else ''
def revisar_pdf(texto):
    t = re.sub(r'\s+', ' ', texto)
    falt = []
    if t.count(ars(TOTAL)) < 2: falt.append('TOTAL A COBRAR ' + ars(TOTAL) + ' en encabezado y pie')
    if not re.search(r'TOTAL CLIENTE: QA CLIENTE DOS · 2 entregas \$ 0,00', t): falt.append('subtotal QA CLIENTE DOS = $ 0,00')
    if t.count('MERCADERÍA COBRADA') != len(MARCA) - 1: falt.append('«MERCADERÍA COBRADA» %d veces (esperadas %d)' % (t.count('MERCADERÍA COBRADA'), len(MARCA) - 1))
    for x in ('$ 3.500,00', '$ 551.226,06', '$ 22.000,00', '$ 20.000,00', '$ 2.000,00'):
        if x not in t: falt.append(x)
    sobran = [x for x in ANTES if x in t]
    return falt, sobran, t
async def main():
    pp = subprocess.Popen(['node', 'QA/un_clic/puente.mjs', FIX, str(PUENTE_PORT)], stdout=subprocess.PIPE, stderr=open('/tmp/puente_cobrada_err.log', 'w'), text=True,
                          env={**os.environ, 'PUENTE_DIR': '/tmp/okd-puente-' + MODO, 'PUENTE_PG_PORT': '55449'})
    for _ in range(240):
        l = pp.stdout.readline()
        if 'PUENTE LISTO' in l: break
        if pp.poll() is not None: raise RuntimeError('el puente no arrancó: ' + l + open('/tmp/puente_cobrada_err.log').read()[-800:])
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(u.PORT), '-d', DIST], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    try:
        async with async_playwright() as p:
          b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
          try:
            ctx = await b.new_context(viewport={'width': 1366, 'height': 900}, locale='es-AR', timezone_id='America/Argentina/Mendoza', accept_downloads=True)
            pg = await ctx.new_page(); dialogos = []
            pg.on('dialog', lambda d: (dialogos.append(d.message), asyncio.ensure_future(d.accept())))
            await pg.goto(f'http://127.0.0.1:{u.PORT}/'); await pg.evaluate('()=>localStorage.clear()'); await u.login(pg, 'admin@okdespacho.demo'); await u.builder(pg)
            await pg.fill('#ids', ' '.join(ORD)); await pg.click('#btnSearch'); await pg.wait_for_timeout(2500)
            # ARMAR LA HOJA como el operario: «Mercadería: Sí» con el selector de la fila; «Envío: Sí» en 27812
            for o in MARCA + ['27812S']:
                f, o = ('cobradoShip', o[:-1]) if o.endswith('S') else ('cobradoMain', o)
                rid = await pg.evaluate(f'()=>RouteStore.rows.find(r=>String(r.mainOrder)==="{o}").id')
                await pg.select_option(f'tr.main-row[data-id="{rid}"] select[data-f="{f}"]', 'Sí'); await pg.wait_for_timeout(250)
            # BORRADOR ANTIGUO (27787): lo que guardó la versión anterior al publicar = marca anulada por el piso, importe manual previo y texto manual de pago
            await pg.evaluate('''(ord)=>{ const r=RouteStore.rows.find(x=>String(x.mainOrder)==="27787");
                Object.assign(r,{cobradoMain:"No", cobradoMainOrig:"Sí", montoManual:true, montoMercaderiaManual:228460, payOverride:"SIMPLY $ 228.460,00",
                  saldoRevisado:{amount:228460, by:"saldo exigible (servidor)", at:"2026-12-03T19:58:01.154Z"}, monto:228460});
              const s=RouteStore.rows.find(x=>String(x.mainOrder)==="27803"); s.payOverride="SIMPLY $ 58.433,60";
              if (MODO_TRANSP) RouteStore.rows.forEach(x=>{ x.transportista="TRANSPORTE INTERNO"; x.carrierOrig="TRANSPORTE INTERNO"; });
              RouteStore.rows.sort((a,b)=>ord.indexOf(String(a.mainOrder))-ord.indexOf(String(b.mainOrder))); }'''.replace('MODO_TRANSP', 'true' if MODO == 'publicar' else 'false'), ORD)
            await pg.evaluate('async()=>{ await RouteStore.flush(); }')
            sid = await pg.evaluate('()=>RouteStore.sheetId')
            await pg.evaluate('async(s)=>{ await window.OKD_BRIDGE.orders.reserve(s, ["27608"]); await RouteStore.flush(); }', sid)
            await pg.reload(); await pg.wait_for_timeout(2500); await u.builder(pg)   # se REABRE el borrador guardado
            if await pg.evaluate('()=>RouteStore.sheetId') != sid: await pg.evaluate(f'async()=>{{ await SheetTabs.switchTo("{sid}"); }}'); await pg.wait_for_timeout(1500)
            await pg.evaluate(HOOK, f'http://127.0.0.1:{PUENTE_PORT}')
            marcas = await pg.evaluate('()=>RouteStore.rows.filter(r=>r.sale).map(r=>[String(r.mainOrder), r.cobradoMain, r.hasShip?r.cobradoShip:null])')
            await pg.evaluate('()=>Publisher.open()'); await pg.wait_for_selector('#publishModal', timeout=15000); await pg.wait_for_timeout(2500)
            # VISTA PREVIA (antes del clic): el importe final de cada parada ya está en la tabla del Constructor
            ctor0 = await pg.evaluate('()=>RouteStore.rows.filter(r=>r.sale).map(r=>{const n=Money.net(r); return [String(r.mainOrder), r.cobradoMain, Math.round((n.main||0)*100)/100, Math.round((n.ship||0)*100)/100]})')
            aviso_previa = await pg.evaluate('()=>(document.getElementById("pubPisos")||{innerText:""}).innerText')
            for _ in range(8):   # revisión vigente del resumen («Revisar»): la marca «Revisado» del operario, como en cualquier hoja
                if not await pg.locator('#pubPend [data-pack]:not(:checked)').count(): break
                await pg.evaluate('()=>{const c=document.querySelector("#pubPend [data-pack]:not(:checked)"); if(c) c.click();}'); await pg.wait_for_timeout(2300)
            boton = await pg.evaluate('()=>({t:(document.getElementById("pubGo")||{}).textContent, ok:!(document.getElementById("pubGo")||{disabled:true}).disabled})')
            modal_txt = await pg.evaluate('()=>document.getElementById("publishModal").innerText')
            await pg.screenshot(path=os.path.join(OUT, f'cobrada_{MODO}_vista_previa.png'))
            t0 = time.time(); await pg.evaluate('()=>{ const g=document.getElementById("pubGo"); g.click(); g.click(); }')   # UNA acción (doble clic)
            for _ in range(90):
                await pg.wait_for_timeout(500)
                if not await pg.locator('#publishModal').count(): break
            seg = round(time.time() - t0, 1)
            err = await pg.evaluate('()=>{const e=document.getElementById("pubErr"); return e&&!e.hidden?e.innerText:null}')
            for _ in range(30):
                if await pg.evaluate(f'()=>((window.OKD_ONLINE.api.db||{{}}).routes2||[]).some(x=>x.sheet_key==="{sid}") && Object.keys(window.OKD_ONLINE.api.db.pdfStore||{{}}).length>0'): break
                await pg.wait_for_timeout(500)
            srvh = puente('hoja', {'sheet_key': sid})['data']; c = await pg.evaluate('()=>window.__c')
            esperado = [[o, EXP[o][0], EXP[o][1]] for o in ORD]
            guardada = [[str(s['o'][0]), round(s['m'], 2), round(s['e'], 2)] for s in srvh['paradas']]
            boton_txt = 'PUBLICAR HOJA' if MODO == 'publicar' else 'DESPACHAR E IMPRIMIR'
            res(f'CB-01 «{boton_txt}» habilitado y UNA acción, sin aprobaciones, confirmaciones ni bloqueos nuevos (diálogos del navegador: {len(dialogos)})',
                boton['ok'] and boton_txt in (boton['t'] or '').upper() and not err and not dialogos and srvh['hojas'] == 1, {'boton': boton, 'error': err, 'dialogos': dialogos, 'hojas': srvh['hojas'], 'seg': seg, 'llamadas': c})
            res('CB-02 la marca del operario se conserva al reabrir el borrador (incluido el BORRADOR ANTIGUO con la marca anulada y el importe manual previo) y la VISTA PREVIA ya muestra el importe final de cada parada (27820: aviso de la factura ordinaria)',
                [[x[0], x[2], x[3]] for x in ctor0] == esperado and all(x[1] == 'Sí' for x in marcas if x[0] in MARCA) and '27820' in aviso_previa, {'marcas al reabrir': marcas, 'vista previa': ctor0, 'aviso': aviso_previa})
            res('CB-03 PARADA GUARDADA (servidor real, route_stops): 27809 · 27787 · 27803 = $ 0,00 · 27810 = solo envío $ 3.500,00 · 27812 = $ 0,00 (envío pago) · 27654 = $ 551.226,06 completa · 27820 = factura ordinaria $ 20.000,00 + envío $ 2.000,00 (la financiada con marca no se cobra)',
                guardada == esperado, {'servidor': guardada, 'esperado': esperado})
            pdfm = await pg.evaluate('(rs)=>(rs||[]).map(x=>{const n=Money.net(x); return [String(x.mainOrder), Math.round((n.main||0)*100)/100, Math.round((n.ship||0)*100)/100]})', srvh.get('pdf') or [])
            demo = await pg.evaluate(f'''async()=>{{ const db=window.OKD_ONLINE.api.db; const rs=(db.routes2||[]).filter(x=>x.sheet_key==="{sid}"); if(!rs.length) return {{n:0}};
              const det=await window.OKD_ONLINE.api.routeDetail(rs[0].id); const r=det.route||det;
              const pm=r.sheet_snapshot.pdf_model, i=pm.idx;
              const filas=(pm.data||[]).map(d=>[String(d.r.mainOrder), (d.cells[i.monto]||[]).map(l=>l.value).join(' '), (d.cells[i.pago]||[]).map(l=>(l.label?l.label+' ':'')+l.value).join(' | ')]);
              return {{n:rs.length, id:rs[0].id, number:rs[0].number, ver:r.stops.map(s=>[String((s.order_numbers||[])[0]), Math.round(Number(s.merchandise_amount||0)*100)/100, Math.round(Number(s.shipping_fee||0)*100)/100]), filas, total:pm.total}}; }}''')
            fin = await pg.evaluate('()=>RouteStore.rows.filter(r=>r.sale).map(r=>{const n=Money.net(r); return [String(r.mainOrder), Math.round((n.main||0)*100)/100, Math.round((n.ship||0)*100)/100]})')
            iguales = {'Constructor': fin == esperado, 'Ver hoja (paradas)': demo.get('ver') == esperado, 'parada guardada': guardada == esperado, 'modelo del PDF': pdfm == esperado, 'total del modelo': demo.get('total') == TOTAL}
            res(f'CB-04 AL CENTAVO: Constructor = parada guardada = Ver hoja = modelo del PDF · total {ars(TOTAL)}', all(iguales.values()), {'iguales': iguales, 'ver': demo.get('ver'), 'pdf': pdfm, 'total': demo.get('total')})
            fil = {f[0]: f for f in demo.get('filas', [])}
            textos_ok = all(fil.get(o, ['', '', ''])[2].startswith('MERCADERÍA COBRADA') for o in MARCA if o != '27820') and 'MERCADERÍA COBRADA' not in fil.get('27654', ['', '', 'MERCADERÍA COBRADA'])[2] \
                and fil.get('27810', ['', '', ''])[2].endswith('— ENVÍO: $ 3.500,00 | TOTAL: $ 3.500,00') and fil.get('27812', ['', '', ''])[2] == 'MERCADERÍA COBRADA | ENVÍO: COBRADO | TOTAL: $ 0,00' \
                and fil.get('27787', ['', '', ''])[2] == 'MERCADERÍA COBRADA | TOTAL: $ 0,00' and all(fil.get(o, ['', ''])[1] == ars(EXP[o][0] + EXP[o][1]) for o in ORD)
            res('CB-05 MONTO y MODO DE PAGO de cada fila: «MERCADERÍA COBRADA» y solo lo que queda por cobrar (el texto manual «SIMPLY $ 228.460,00» del borrador antiguo no vuelve)', textos_ok, demo.get('filas'))
            b64 = await pg.evaluate(f'''()=>{{const db=window.OKD_ONLINE.api.db; const r=(db.routes2||[]).find(x=>x.sheet_key==="{sid}"); if(!r) return null; const k=Object.keys(db.pdfStore||{{}}).find(p=>p.startsWith(r.id+'/')); return k?db.pdfStore[k]:null}}''')
            falt, sobran, t1 = revisar_pdf(pdf_texto(b64))
            open(os.path.join(OUT, f'cobrada_{MODO}_pdf_publicado.txt'), 'w').write(t1)
            res(f'CB-06 PDF PUBLICADO (el archivo que abre el operario): filas, subtotal del cliente con 2 entregas ($ 0,00) y TOTAL A COBRAR {ars(TOTAL)} en encabezado y pie; sin los importes que imprimía la falla',
                bool(b64) and not falt and not sobran, {'faltan': falt, 'sobran': sobran, 'muestra': t1[:300]})
            # VER HOJA desde la app (Historial → Ver hoja) y REIMPRESIÓN: descargar el PDF guardado y regenerarlo desde el snapshot publicado
            await pg.evaluate('()=>{location.hash="#/historial"}'); await pg.wait_for_timeout(1500)
            await pg.fill('#hfNumber', demo.get('number') or ''); await pg.click('#hfGo'); await pg.wait_for_timeout(900)
            await pg.locator('#hList tr[data-rid]', has_text=demo.get('number') or '').locator('[data-view]').first.click(); await pg.wait_for_timeout(2000)
            await pg.click('#vhFullSec > summary'); await pg.wait_for_timeout(900)   # «ACCIONES Y DETALLE COMPLETO»: la hoja publicada y sus PDF
            vh = re.sub(r'\s+', ' ', await pg.evaluate('()=>(document.querySelector("#hSheet")||{innerText:""}).innerText'))
            await pg.locator('#hSheet').screenshot(path=os.path.join(OUT, f'cobrada_{MODO}_ver_hoja.png'))
            vh_ok = vh.count('MERCADERÍA COBRADA') >= len(MARCA) - 1 and ars(551226.06) in vh and not any(x in vh for x in ANTES)
            res('CB-07 VER HOJA (app): las mismas filas con «MERCADERÍA COBRADA» y sin los importes de la falla', vh_ok, vh[:700])
            async with pg.expect_download(timeout=20000) as dl:
                await pg.locator('#hPdfs [data-pdf]').first.click()
            d = await dl.value; path = os.path.join(OUT, f'cobrada_{MODO}_{d.suggested_filename}'); await d.save_as(path)
            falt2, sobran2, t2 = revisar_pdf(base64.b64encode(open(path, 'rb').read()).decode() and ' '.join((p.extract_text() or '') for p in PdfReader(path).pages))
            res('CB-08 REIMPRESIÓN: el PDF descargado desde Ver hoja (botón PDF) imprime lo mismo, al centavo', not falt2 and not sobran2 and re.sub(r'\s+', ' ', t1) == re.sub(r'\s+', ' ', t2), {'archivo': d.suggested_filename, 'faltan': falt2, 'sobran': sobran2})
            b64r = await pg.evaluate(f'''async()=>{{ const s=await window.OKD_ONLINE.api.routePdfSnapshot("{demo.get('id')}"); const by=await window.OKD_LEGACY.pdfBytes(s.pdf_model); let t=''; const u8=new Uint8Array(by); for(let i=0;i<u8.length;i+=0x8000) t+=String.fromCharCode(...u8.subarray(i,i+0x8000)); return btoa(t); }}''')
            falt3, sobran3, t3 = revisar_pdf(pdf_texto(b64r))
            res('CB-09 PDF REGENERADO desde el snapshot publicado (misma función que «REINTENTAR PDF»): mismos importes y textos', not falt3 and not sobran3, {'faltan': falt3, 'sobran': sobran3})
            # el borrador publicado vuelve a abrirse en el Constructor con los mismos importes
            await pg.evaluate('()=>{location.hash="#/despacho"}'); await pg.wait_for_timeout(1500)
            if await pg.evaluate('()=>RouteStore.sheetId') != sid: await pg.evaluate(f'async()=>{{ try {{ await SheetTabs.switchTo("{sid}"); }} catch(e) {{}} }}'); await pg.wait_for_timeout(1500)
            re_ab = await pg.evaluate('()=>RouteStore.rows.filter(r=>r.sale).map(r=>{const n=Money.net(r); return [String(r.mainOrder), Math.round((n.main||0)*100)/100, Math.round((n.ship||0)*100)/100]})')
            res('CB-10 hoja reabierta en la app: mismos importes que el PDF y la parada guardada', re_ab == esperado, re_ab)
          finally: await b.close()
    finally:
        srv.terminate(); pp.terminate()
        try: pp.wait(timeout=20)
        except Exception: pp.kill()
    print('TOTAL', sum(1 for r in R if r[1] == 'PASS'), 'PASS /', sum(1 for r in R if r[1] == 'FAIL'), 'FAIL · esperados', EXPECTED)
    json.dump(R, open(os.path.join(OUT, f'cobrada_{MODO}_resultados.json'), 'w'), ensure_ascii=False, indent=1)
    return R
if __name__ == '__main__':
    try: rr = asyncio.run(main())
    except Exception as e: traceback.print_exc(); print('ERROR:', repr(e)); sys.exit(2)
    if len(rr) != EXPECTED: print('ERROR: se ejecutaron %d de %d' % (len(rr), EXPECTED)); sys.exit(2)
    sys.exit(1 if any(r[1] != 'PASS' for r in rr) else 0)
