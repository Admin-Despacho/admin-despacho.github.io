"""REGLA «CUENTA CORRIENTE SUPERA LA FACTURA» (07/12/2026) · Constructor REAL (demo, Chromium) + SERVIDOR REAL (base idéntica a producción, por
QA/regla_cc/puente_regla.mjs): notas de crédito, pisos y publicación van a la base real. Datos FICTICIOS (tests/e2e/generate_synthetic_regla_cc.py).
PRUEBA DECISIVA: un borrador ANTIGUO con las dos notas que producían el descuento incorrecto en 27889 (hoja 01-000059) se reabre y se publica con UN
clic. En la hoja publicada, el texto del PDF generado, la impresión directa, la reimpresión y el PDF de «Ver hoja» debe leerse, EN LA FILA 27889:
ICBC · mercadería $39.528,00 · Simply · envío $18.000,00 · total $57.528,00. Falla si cualquiera de los tres difiere aunque el total general coincida.
Uso: run_regla_cc.py <dist-demo> <publicar|despachar> <salida> [con|sin]   (sin = servidor de producción sin la 08: debe FALLAR)"""
import asyncio, os, sys, json, re, io, base64, subprocess, time, traceback, urllib.request
sys.path.insert(0, os.path.dirname(__file__)); sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'tools', 'instructivos'))
import un_clic_helpers as u
from servidor import servir
from playwright.async_api import async_playwright
from pypdf import PdfReader
DIST, MODO, OUT = sys.argv[1], sys.argv[2], sys.argv[3]; SRV = sys.argv[4] if len(sys.argv) > 4 else 'con'; os.makedirs(OUT, exist_ok=True)
FIX = '/tmp/regla_' + ('int' if MODO == 'publicar' else 'ext')
subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), 'generate_synthetic_regla_cc.py'), FIX, 'Facturado ZONA ESTE' if MODO == 'publicar' else 'Facturado-VASCA'], check=True, stdout=subprocess.DEVNULL)
u.PORT = 4671 if MODO == 'publicar' else 4672; u.FIX = FIX; u.FILES = ['informe_pedidos_cc.xlsx', 'saldo_comprobante_cc.xlsx', 'saldo_cuenta_corriente_cc.xlsx']
PUENTE = 55471 if MODO == 'publicar' else 55472
D = json.load(open(os.path.join(FIX, 'datos_regla.json')))
ORD = ['27889', '30001', '31001', '32001', '33001', '33101', '34001', '36001', '36101', '37001']
# resultado que recibe el chofer (mercadería, envío) por parada
EXP = {'27889': (39528.00, 18000.00), '30001': (60000.00, 0), '31001': (100000.00, 0), '32001': (100000.00, 0), '33001': (0, 4000.00), '33101': (0, 0),
       '34001': (170000.00, 0), '36001': (80000.00, 0), '36101': (80000.00, 0), '37001': (0, 4000.00)}
TOTAL = round(sum(a + b for a, b in EXP.values()), 2)
ars = lambda v: '$ ' + f'{v:,.2f}'.replace(',', 'X').replace('.', ',').replace('X', '.')
# «Modo de pago» por parada (formato de la hoja; el PDF dibuja «—» como «-»)
PAGO = {'27889': 'ICBC — MERCADERÍA: $ 39.528,00 | SIMPLY — ENVÍO: $ 18.000,00 | TOTAL: $ 57.528,00',
        '33001': None, '33101': None,   # factura saldada: ver EXP (mercadería $0)
        '37001': 'MERCADERÍA COBRADA · $ 0,00 | SIMPLY — ENVÍO: $ 4.000,00 | TOTAL: $ 4.000,00'}
INCORRECTOS = ['16.174,60', '34.174,60']   # lo que mandaba a cobrar la nota (no puede reaparecer en ninguna salida)
R = []; EXPECTED = 13 if MODO == 'despachar' else 12
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:1600])); print('..', ' | '.join(R[-1]), flush=True)
def norm(t): return re.sub(r'\s+', ' ', (t or '').replace('—', '-')).strip()
def r2(x): return round(float(x or 0) + 1e-9, 2)
def puente(path, body):
    rq = urllib.request.Request(f'http://127.0.0.1:{PUENTE}/{path}', data=json.dumps(body).encode(), headers={'content-type': 'application/json'})
    j = json.loads(urllib.request.urlopen(rq, timeout=60).read())
    if not j['ok']: raise RuntimeError(j['error'])
    return j['data']
def pdf_txt(by): return norm(' '.join((p.extract_text() or '') for p in PdfReader(io.BytesIO(by)).pages))
def fila_texto(t, o):
    """Texto de la FILA de un pedido en el PDF (desde su número hasta el próximo pedido de la hoja): ahí se verifican los tres importes."""
    i = t.find('MERCADERÍA: ' + o) if ('MERCADERÍA: ' + o) in t else t.find(o)
    if i < 0: return ''
    nxt = [t.find(x, i + 5) for x in ORD if x != o and t.find(x, i + 5) > 0] + [t.find('TOTAL A COBRAR', i + 5)]
    return t[i: min([j for j in nxt if j > 0] or [len(t)])]
def tres_importes(seg):
    """La fila 27889 debe decir los TRES importes (mercadería ICBC, envío Simply, total) y nunca los de la nota."""
    falt = [x for x in ['ICBC - MERCADERÍA: $ 39.528,00', 'SIMPLY - ENVÍO: $ 18.000,00', 'TOTAL: $ 57.528,00'] if x not in seg]
    return falt, [x for x in INCORRECTOS if x in seg]
HOOK = '''(P)=>{ const B=window.OKD_BRIDGE; window.__c={floors:0, publish:0, dispatch:0, apply:[], review:0, rechazos:[]};
  const call=async(path,body)=>{ const r=await fetch(P+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}); const j=await r.json();
    if(!j.ok){ window.__c.rechazos.push(j.error.slice(0,120)); const e=new Error(j.error); e.code=(j.error.match(/^[A-Z_]+/)||[''])[0]; throw e; } return j.data; };
  const filas=()=>RouteStore.rows.filter(r=>r.sale).map(r=>({mainOrder:r.mainOrder, mainDoc:r.mainDoc, shipOrder:r.shipOrder, shipDoc:r.shipDoc, shipCostOrig:r.shipCostOrig==null?null:r.shipCostOrig,
    shipConfirm:r.shipConfirm||null, cobradoMain:r.cobradoMain||null, cobradoMainOrig:r.cobradoMainOrig||null, cobradoShip:r.cobradoShip||null, saldoRevisado:r.saldoRevisado||null,
    src:{mainTotal:(r.src&&r.src.mainTotal!=null)?r.src.mainTotal:null, mainFacturas:(r.src&&r.src.mainFacturas)||[]}}));   // = borrador guardado en el servidor
  const ords=()=>[...new Set(RouteStore.rows.filter(r=>r.sale).flatMap(r=>[r.mainOrder,r.shipOrder]).filter(Boolean).map(String))];
  B.noc.floors = async p => { window.__c.floors++; return call('/floors', Object.assign({}, p, {rows: filas()})); };
  B.noc.detect = async (k, items) => call('/detect', {sheet_key:k, items, rows: filas(), orders: ords()});
  B.noc.apply = async p => { const r = await call('/apply', {p, rows: filas(), orders: ords()}); window.__c.apply.push([p.comp, r.ok, r.code||'', r.applied]); return r; };
  B.noc.release = async (k, fp) => call('/noc_release', {sheet_key:k, fp});
  B.noc.review = async k => { window.__c.review++; return call('/review', {sheet_key:k, rows: filas(), orders: ords()}); };
  const R0=B.routes, pub0=R0.publish.bind(R0), dis0=R0.dispatchExternal?R0.dispatchExternal.bind(R0):null, rel0=B.orders.release.bind(B.orders);
  R0.publish = async pl => { window.__c.publish++; await call('/publish',{mode:'publish', payload:pl}); return pub0(pl); };              // servidor REAL primero
  if (dis0) R0.dispatchExternal = async pl => { window.__c.dispatch++; await call('/publish',{mode:'dispatch', payload:pl}); return dis0(pl); };
  B.orders.release = async (s, o) => { await call('/orders_release',{sheet_key:s, orders:o}); return rel0(s, o); }; }'''
FILAS = '''()=>Object.fromEntries(RouteStore.rows.filter(r=>r.sale).map(r=>{const n=Money.net(r); return [String(r.mainOrder), {m:n.main, e:n.ship, t:n.total, noc:r.nocApplied||0, notas:(r.nocList||[]).map(x=>x.comp), pago:Txt.pago(r).replace(/\\n/g,' | ')}]}))'''
async def main():
    env = {**os.environ, 'PUENTE_DIR': '/tmp/okd-puente-regla-' + MODO, 'PUENTE_PG_PORT': '55449' if MODO == 'publicar' else '55447'}
    pp = subprocess.Popen(['node', 'QA/regla_cc/puente_regla.mjs', FIX, str(PUENTE), SRV], stdout=subprocess.PIPE, stderr=open(f'/tmp/puente_regla_{MODO}.log', 'w'), text=True, env=env)
    for _ in range(300):
        l = pp.stdout.readline()
        if 'PUENTE LISTO' in l: break
        if pp.poll() is not None: raise RuntimeError('el puente no arrancó: ' + open(f'/tmp/puente_regla_{MODO}.log').read()[-1500:])
    srv = servir(DIST, u.PORT)
    try:
        async with async_playwright() as p:
          b = await p.chromium.launch()
          try:
            ctx = await b.new_context(viewport={'width': 1366, 'height': 900}, locale='es-AR', timezone_id='America/Argentina/Mendoza', accept_downloads=True)
            pg = await ctx.new_page(); dialogos = []
            pg.on('dialog', lambda d: (dialogos.append(d.message), asyncio.ensure_future(d.accept())))
            enganche = lambda: pg.evaluate(HOOK, f'http://127.0.0.1:{PUENTE}')
            await pg.goto(f'http://127.0.0.1:{u.PORT}/'); await pg.evaluate('()=>localStorage.clear()'); await u.login(pg, 'admin@okdespacho.demo'); await u.builder(pg); await enganche()
            await pg.fill('#ids', ' '.join(ORD)); await pg.click('#btnSearch'); await pg.wait_for_timeout(3000)
            for o, marcas in D['marcas'].items():   # marcas del operario, con el selector de su fila
                rid = await pg.evaluate(f'()=>RouteStore.rows.find(r=>String(r.mainOrder)==="{o}").id')
                for f, v in marcas.items(): await pg.select_option(f'tr.main-row[data-id="{rid}"] select[data-f="{f}"]', v); await pg.wait_for_timeout(300)
            for o in ['36001', '36101']:   # el operario escribe el importe de la factura ($100.000) y la nota lo baja al saldo ($80.000): NOC válida por la regla vigente
                rid = await pg.evaluate(f'()=>RouteStore.rows.find(r=>String(r.mainOrder)==="{o}").id'); inp = pg.locator(f'tr.main-row[data-id="{rid}"] input[data-f="monto"]').first
                await inp.click(); await inp.fill('100000'); await inp.press('Tab'); await pg.wait_for_timeout(700)
            await pg.evaluate('''async()=>{ RouteStore.rows.forEach(r=>{ r.acks=r.acks||{}; baseStatus(r).issues.filter(canAck).forEach(i=>{ r.acks[ackKey(i)]=new Date().toISOString(); }); });
                CalculationEngine.computeAll(RouteStore.rows); await RouteStore.flush(); }''')
            sid = await pg.evaluate('()=>RouteStore.sheetId')
            f0 = await pg.evaluate(FILAS)
            # ── BORRADOR ANTIGUO: las dos notas reservadas con la versión anterior (como el 05/12 a las 09:52) y aplicadas a 27889 en el borrador
            r27889 = await pg.evaluate('()=>{const r=RouteStore.rows.find(x=>String(x.mainOrder)==="27889"); return {cuit:(r.calc&&r.calc.cuit)||null, monto:r.monto}}')
            cu = next(k for k, v in D['clientes'].items() if v['nombre'] == 'QA HOJA 59')
            viejas = []
            for comp, n in [('NOC [A] 0020-00000444', 10253.00), ('NOC [A] 0020-00000445', 13100.40)]:
                v = puente('apply_vieja', {'p': {'sheet_key': sid, 'cuit': cu, 'comp': comp, 'issued_date': '2026-11-20', 'original_amount': n, 'available_amount': n, 'amount': n, 'order_numbers': ['27889', '27891'],
                        'order_amount': 57528, 'cc_saldo': 4750712.41, 'op_id': 'noc-' + sid + '-' + comp, 'accept': True}, 'orders': ORD})
                viejas.append({'fingerprint': v['fingerprint'], 'comp': comp, 'applied': v['applied']})
            await pg.evaluate('''async(v)=>{ const r=RouteStore.rows.find(x=>String(x.mainOrder)==="27889"); r.nocList=v; r.nocApplied=Math.round(v.reduce((t,x)=>t+x.applied,0)*100)/100; await RouteStore.flush(); }''', viejas)
            fv = (await pg.evaluate(FILAS))['27889']
            res('MRC-00 el borrador antiguo reproduce el defecto: 27889 manda a cobrar ICBC $16.174,60 + Simply $18.000,00 = $34.174,60 (notas aplicadas)',
                (r2(fv['m']), r2(fv['e']), r2(fv['t'])) == (16174.60, 18000.0, 34174.60), fv)
            try:   # muestra del «antes»: el PDF que salía del borrador antiguo (Exportar PDF del Constructor)
                b0 = await pg.evaluate('''async()=>{ const by=await window.OKD_LEGACY.pdfBytes(ExportModel.build()); const u8=new Uint8Array(by); let t=''; for(let i=0;i<u8.length;i+=0x8000) t+=String.fromCharCode(...u8.subarray(i,i+0x8000)); return btoa(t); }''')
                open(os.path.join(OUT, f'{MODO}_{SRV}_pdf_borrador_antiguo.pdf'), 'wb').write(base64.b64decode(b0))
            except Exception as e: print('sin PDF del borrador:', e)
            # ── REABRIR el borrador (otra sesión del Constructor)
            await pg.reload(); await pg.wait_for_timeout(2500); await u.builder(pg); await enganche()
            if await pg.evaluate('()=>RouteStore.sheetId') != sid: await pg.evaluate(f'async()=>{{ await SheetTabs.switchTo("{sid}"); }}')
            else: await pg.evaluate('()=>{ if (Publisher.nocRevisarAlAbrir) Publisher.nocRevisarAlAbrir(RouteStore.sheetId); }')   # el enganche se instala después del arranque: misma llamada que hace show()
            await pg.wait_for_timeout(2500)
            f1 = await pg.evaluate(FILAS)
            res('MRC-01 al REABRIR el borrador antiguo, 27889 ya muestra ICBC $39.528,00 + Simply $18.000,00 = $57.528,00 y las dos notas quedan sin aplicar',
                (r2(f1['27889']['m']), r2(f1['27889']['e']), r2(f1['27889']['t'])) == (39528.0, 18000.0, 57528.0) and not f1['27889']['notas'], f1['27889'])
            # ── VENTANA DE PUBLICACIÓN (notas automáticas) y cambio de saldo de 36101 antes del clic
            await pg.evaluate('''()=>{ window.print=()=>{ window.__impreso=(document.getElementById("printArea")||{innerText:""}).innerHTML; }; }''')
            await pg.evaluate('()=>Publisher.open()'); await pg.wait_for_selector('#publishModal', timeout=20000); await pg.wait_for_timeout(5000)
            for comp in ('0020-00000661', '0020-00000671'):   # decisión del operario AL ARMAR la hoja (como en run_publicar_servidor_real): aplica la nota al pedido con importe escrito
                await pg.evaluate('(c)=>{const e=[...document.querySelectorAll(".nocrow")].find(x=>x.innerText.includes(c)); const b=e&&e.querySelector("[data-nocok]"); if(b&&!b.disabled) b.click();}', comp); await pg.wait_for_timeout(1800)
            for _ in range(8):
                if not await pg.locator('#pubPend [data-pack]:not(:checked)').count(): break
                await pg.evaluate('()=>{const c=document.querySelector("#pubPend [data-pack]:not(:checked)"); if(c) c.click();}'); await pg.wait_for_timeout(2300)
            f2 = await pg.evaluate(FILAS); ap = await pg.evaluate('()=>window.__c.apply')
            notas_txt = norm(await pg.evaluate('()=>{const n=document.getElementById("pubNoc"); return n?n.innerText:""}'))
            res('MRC-02 BORRADOR desde el principio: cada pedido con CC > factura queda en su saldo pendiente exacto (las notas no se reservan); la NOC válida y la de CC igual siguen la regla vigente',
                all(r2(f2[o]['m']) == EXP[o][0] for o in ['27889', '30001', '31001']) and all(c[1] is False and c[2] == 'NOC_REGLA_CC' for c in ap if c[0] in ('NOC [A] 0020-00000601', 'NOC [A] 0020-00000611', 'NOC [A] 0020-00000631'))
                and any(c[0] == 'NOC [A] 0020-00000661' and c[1] is True for c in ap) and any(c[0] == 'NOC [A] 0020-00000621' and c[1] is True for c in ap),
                {'borrador': {o: [f2[o]['m'], f2[o]['e'], f2[o]['noc']] for o in ORD}, 'reservas pedidas': ap, 'ventana': notas_txt[:300], 'ventana_valida': notas_txt[notas_txt.find('QA NOC VALIDA'):][:600]})
            puente('cc', {'cambios': {next(k for k, v in D['clientes'].items() if v['nombre'] == 'QA CAMBIO DE SALDO'): 100000.01}})   # nueva carga COMPLETA de cuenta corriente antes del clic
            # ── UN CLIC (doble clic incluido)
            d0 = len(dialogos); n0 = await pg.evaluate('()=>((window.OKD_ONLINE.api.db||{}).routes2||[]).length')
            await pg.evaluate('()=>{ const g=document.getElementById("pubGo"); g.click(); g.click(); }')
            for _ in range(120):
                await pg.wait_for_timeout(500)
                if not await pg.locator('#publishModal').count(): break
            await pg.wait_for_timeout(3000)
            err = await pg.evaluate('()=>{const e=document.getElementById("pubErr"); return e&&!e.hidden?e.innerText:null}')
            diag = await pg.evaluate('()=>{const m=document.getElementById("publishModal"); const g=document.getElementById("pubGo"); return {abierto:!!m, go:g?[g.disabled,g.innerText]:null, txt:(document.getElementById("pubReady")||{innerText:""}).innerText.slice(0,1500), malos:Publisher.problems().map(r=>[r.mainOrder,r.monto,r.shipPending,baseStatus(r).issues.map(i=>i.level+":"+i.title)]), toasts:[...document.querySelectorAll(".toast,#toast")].map(t=>t.innerText).slice(-5)}}')
            c = await pg.evaluate('()=>window.__c'); h = puente('hoja', {'sheet_key': sid})
            res(f'MRC-03 «{"PUBLICAR HOJA" if MODO == "publicar" else "DESPACHAR E IMPRIMIR"}» en UN clic (doble clic incluido): una sola hoja, sin confirmaciones, permisos ni pasos nuevos',
                h['hojas'] == 1 and not err and len(dialogos) == d0 and (c['publish'] + c['dispatch']) >= 1, {'hojas': h['hojas'], 'error': err, 'dialogos': dialogos[d0:], 'rechazos': c['rechazos'], 'diag': diag})
            par = {str(next(x for x in s['o'] if x in EXP)): (r2(s['m']), r2(s['e'])) for s in h['paradas'] if any(x in EXP for x in s['o'])}
            res('MRC-04 HOJA PUBLICADA (servidor real): mercadería y envío de cada parada, al centavo', par == {o: (r2(a), r2(b)) for o, (a, b) in EXP.items()}, {'publicado': par, 'esperado': EXP})
            N = {n['comp']: n for n in h['notas']}
            def sin_aplicar(comp): n = N.get(comp); return n is None or (r2(n['res']) == 0 and r2(n['cons']) == 0 and r2(n['disp']) == r2(n['orig']))
            ok_n = all(sin_aplicar(c_) for c_ in ['NOC [A] 0020-00000444', 'NOC [A] 0020-00000445', 'NOC [A] 0020-00000601', 'NOC [A] 0020-00000611', 'NOC [A] 0020-00000631', 'NOC [A] 0020-00000671']) \
                and r2((N.get('NOC [A] 0020-00000661') or {}).get('cons')) == 20000
            res('MRC-05 NOTAS: las descartadas por la regla quedan sin aplicar ($0 reservado y $0 consumido, disponible intacto; también la de 36101 al cambiar el saldo antes del clic); la NOC válida se consume como siempre',
                ok_n, {c_: [n['disp'], n['res'], n['cons'], [a['st'] for a in n['apps']]] for c_, n in N.items()})
            # ── PDF GENERADO por la publicación (servidor: pdf_model publicado → PDF) y PDF guardado de la app
            if not h['hojas']: raise RuntimeError('la hoja no se publicó')
            b64r = await pg.evaluate('''async(m)=>{ const by=await window.OKD_LEGACY.pdfBytes(m); const u8=new Uint8Array(by); let t=''; for(let i=0;i<u8.length;i+=0x8000) t+=String.fromCharCode(...u8.subarray(i,i+0x8000)); return btoa(t); }''', h['pdf_model'])
            open(os.path.join(OUT, f'{MODO}_{SRV}_pdf_hoja_publicada.pdf'), 'wb').write(base64.b64decode(b64r))
            t_pub = pdf_txt(base64.b64decode(b64r)); seg = fila_texto(t_pub, '27889'); falt, sob = tres_importes(seg)
            res('MRC-06 TEXTO DEL PDF de la hoja publicada, FILA 27889: ICBC mercadería $39.528,00 · Simply envío $18.000,00 · total $57.528,00 (y el total de la hoja ' + ars(TOTAL) + ')',
                not falt and not sob and ars(TOTAL) in t_pub, {'fila 27889': seg[:400], 'faltan': falt, 'sobran': sob})
            seg37 = fila_texto(t_pub, '37001')
            res('MRC-07 «MERCADERÍA COBRADA · $ 0,00» y el envío por separado según su marca (37001: Simply envío $4.000,00; 33101: envío cobrado → $0,00)',
                'MERCADERÍA COBRADA · $ 0,00' in seg37 and 'SIMPLY - ENVÍO: $ 4.000,00' in seg37 and 'TOTAL: $ 4.000,00' in seg37 and 'TOTAL: $ 0,00' in fila_texto(t_pub, '33101'),
                {'37001': seg37[:300], '33101': fila_texto(t_pub, '33101')[:300]})
            # ── IMPRESIÓN DIRECTA (despachar) y REIMPRESIÓN desde la hoja publicada
            def celdas_html(html):
                t = norm(re.sub(r'<[^>]+>', ' ', re.sub(r'</span>', ' </span>', html)).replace('&nbsp;', ' ').replace('&amp;', '&'))
                return t
            if MODO == 'despachar':
                for _ in range(20):
                    if await pg.evaluate('()=>!!window.__impreso'): break
                    await pg.wait_for_timeout(500)
                imp = celdas_html(await pg.evaluate('()=>window.__impreso||""')); s1 = fila_texto(imp, '27889'); falt, sob = tres_importes(s1)
                res('MRC-08 IMPRESIÓN DIRECTA de «Despachar e imprimir», fila 27889: los tres importes de la hoja publicada', bool(imp) and not falt and not sob and ars(TOTAL) in imp, {'total esperado': ars(TOTAL), 'totales impresos': re.findall(r'TOTAL[^$]{0,30}\$ [\d.]+,\d\d', imp)[-3:], 'fila': s1[:400], 'faltan': falt, 'sobran': sob})
            await pg.evaluate('()=>{ window.__impreso=null; }'); await pg.evaluate('()=>document.getElementById("btnPrint").click()')
            for _ in range(20):
                if await pg.evaluate('()=>!!window.__impreso'): break
                await pg.wait_for_timeout(500)
            rep = celdas_html(await pg.evaluate('()=>window.__impreso||""')); s2 = fila_texto(rep, '27889'); falt, sob = tres_importes(s2)
            res('MRC-09 REIMPRESIÓN (IMPRIMIR después de publicar): sale la hoja publicada, fila 27889 con los tres importes', bool(rep) and not falt and not sob and ars(TOTAL) in rep, {'total esperado': ars(TOTAL), 'totales impresos': re.findall(r'TOTAL[^$]{0,30}\$ [\d.]+,\d\d', rep)[-3:], 'fila': s2[:400], 'faltan': falt, 'sobran': sob})
            # ── «VER HOJA» → PDF descargado
            num = await pg.evaluate(f'()=>{{const r=((window.OKD_ONLINE.api.db||{{}}).routes2||[]).find(x=>x.sheet_key==="{sid}"); return r?r.number:null}}')
            await pg.evaluate('()=>{location.hash="#/historial"}'); await pg.wait_for_timeout(1500)
            await pg.fill('#hfNumber', num or ''); await pg.click('#hfGo'); await pg.wait_for_timeout(900)
            await pg.locator('#hList tr[data-rid]', has_text=num).locator('[data-view]').first.click(); await pg.wait_for_timeout(2000)
            await pg.click('#vhFullSec > summary'); await pg.wait_for_timeout(900)
            async with pg.expect_download(timeout=20000) as dl:
                await pg.locator('#hPdfs [data-pdf]').first.click()
            dd = await dl.value; path = os.path.join(OUT, f'{MODO}_{SRV}_ver_hoja.pdf'); await dd.save_as(path)
            t_vh = pdf_txt(open(path, 'rb').read()); s3 = fila_texto(t_vh, '27889'); falt, sob = tres_importes(s3)
            res('MRC-10 «VER HOJA» → PDF descargado, fila 27889 con los tres importes', not falt and not sob and ars(TOTAL) in t_vh, {'fila': s3[:400], 'faltan': falt, 'sobran': sob})
            # ── REIMPRESIÓN tras reabrir la aplicación (lee la hoja publicada guardada)
            await pg.evaluate('()=>{location.hash="#/despacho"}'); await pg.reload(); await pg.wait_for_timeout(2500); await u.builder(pg)
            if await pg.evaluate('()=>RouteStore.sheetId') != sid: await pg.evaluate(f'async()=>{{ await SheetTabs.switchTo("{sid}"); }}'); await pg.wait_for_timeout(1500)
            await pg.evaluate('''()=>{ window.__impreso=null; window.print=()=>{ window.__impreso=(document.getElementById("printArea")||{innerHTML:""}).innerHTML; }; document.getElementById("btnPrint").click(); }''')
            for _ in range(20):
                if await pg.evaluate('()=>!!window.__impreso'): break
                await pg.wait_for_timeout(500)
            rep2 = celdas_html(await pg.evaluate('()=>window.__impreso||""')); s4 = fila_texto(rep2, '27889'); falt, sob = tres_importes(s4)
            res('MRC-11 REIMPRESIÓN al volver a abrir la aplicación: misma hoja publicada, fila 27889 con los tres importes', bool(rep2) and not falt and not sob, {'fila': s4[:400], 'faltan': falt, 'sobran': sob})
            res('MRC-12 sin diálogos ni confirmaciones del navegador en todo el recorrido', not dialogos, dialogos)
          finally: await b.close()
    finally:
        srv.shutdown(); pp.terminate()
        try: pp.wait(20)
        except Exception: pp.kill()
    print('TOTAL', sum(1 for r in R if r[1] == 'PASS'), 'PASS /', sum(1 for r in R if r[1] == 'FAIL'), 'FAIL · esperados', EXPECTED, '· servidor', SRV)
    json.dump(R, open(os.path.join(OUT, f'{MODO}_{SRV}_resultados.json'), 'w'), ensure_ascii=False, indent=1)
    return R
if __name__ == '__main__':
    try: rr = asyncio.run(main())
    except Exception as e:
        traceback.print_exc(); print('ERROR:', repr(e))
        if not R: sys.exit(2)
        while len(R) < EXPECTED: res(f'MRC-{len(R):02d} no se pudo verificar (la prueba se cortó antes: {type(e).__name__})', False)
        print('TOTAL', sum(1 for r in R if r[1] == 'PASS'), 'PASS /', sum(1 for r in R if r[1] == 'FAIL'), 'FAIL · esperados', EXPECTED, '· servidor', SRV); rr = R
        json.dump(R, open(os.path.join(OUT, f'{MODO}_{SRV}_resultados.json'), 'w'), ensure_ascii=False, indent=1)
    if len(rr) != EXPECTED: print('ERROR: se ejecutaron %d de %d' % (len(rr), EXPECTED)); sys.exit(2)
    sys.exit(1 if any(r[1] != 'PASS' for r in rr) else 0)
