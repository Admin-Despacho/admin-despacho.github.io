"""ACEPTACIÓN · Constructor REAL (navegador) + SERVIDOR REAL (QA/un_clic/puente.mjs: base idéntica a producción + migración 03).
Borrador ANTIGUO de 8 paradas reabierto; UNA acción (doble clic) en «PUBLICAR HOJA» o «DESPACHAR E IMPRIMIR». Pisos = noc_sheet_floors real; publicación =
publish_route / dispatch_external_route reales con el MISMO payload. Compara al centavo: Constructor · hoja guardada (servidor) · Ver hoja · datos del
transportista (route_stops) · PDF · Excel. Uso: run_publicar_servidor_real.py <dist-demo> <publicar|despachar>"""
import asyncio, os, sys, json, time, subprocess, traceback, urllib.request
sys.path.insert(0, os.path.dirname(__file__))
import un_clic_helpers as u
from playwright.async_api import async_playwright
DIST = sys.argv[1]; MODO = sys.argv[2]; PREV = sys.argv[3] if len(sys.argv) > 3 else None   # PWA ANTERIOR: el borrador se arma y guarda con este build
u.PORT = 4603 if MODO == 'publicar' else 4604; PUENTE_PORT = 55463 if MODO == 'publicar' else 55464
FIX = '/tmp/un_clic_int' if MODO == 'publicar' else '/tmp/un_clic_fix'; u.FIX = FIX
ORD = ['27564', '27691', '27692', '27603', '27650', '27655', '27716', '27660']
if MODO == 'despachar': ORD = ['27564', '27691', '27692', '27603', '27655', '27650', '27716', '27660']   # VICE en el orden INVERSO
EXP = {'27564': (242944.00, 2000.00), '27691': (248131.70, 0), '27692': (80000.00, 0), '27603': (80000.00, 0), '27650': (0.00, 0), '27655': (20000.00, 0), '27716': (431389.00, 2000.00), '27660': (0.00, 2000.00)}
# 09/12/2026 · reglas definitivas de Administración: 27603 → se cobra el saldo $80.000 (nunca más de lo que se debe; diferencia resuelta sola);
# 27660 → «Mercadería cobrada: Sí» manda: la mercadería del pedido mixto no se cobra (solo el envío $2.000). Antes esperaba $100.000 y $20.000.
R = []; EXPECTED = 9
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:700])); print('..', ' | '.join(R[-1]), flush=True)
def puente(path, body):
    rq = urllib.request.Request(f'http://127.0.0.1:{PUENTE_PORT}/{path}', data=json.dumps(body).encode(), headers={'content-type': 'application/json'})
    return json.loads(urllib.request.urlopen(rq, timeout=30).read())
HOOK = '''(P)=>{ const B=window.OKD_BRIDGE; window.__c={floors:0, publish:0, dispatch:0, release:0, rechazos:[]};
  const call=async(path,body)=>{ const r=await fetch(P+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}); const j=await r.json();
    if(!j.ok){ window.__c.rechazos.push(j.error.slice(0,90)); const e=new Error(j.error); e.code=(j.error.match(/^[A-Z_]+/)||[''])[0]; throw e; } return j.data; };
  const filas=()=>RouteStore.rows.filter(r=>r.sale).map(r=>({mainOrder:r.mainOrder, mainDoc:r.mainDoc, shipOrder:r.shipOrder, shipDoc:r.shipDoc, shipCostOrig:r.shipCostOrig==null?null:r.shipCostOrig,
    shipConfirm:r.shipConfirm||null, cobradoMain:r.cobradoMain||null, cobradoMainOrig:r.cobradoMainOrig||null, cobradoShip:r.cobradoShip||null, src:{mainTotal:(r.src&&r.src.mainTotal!=null)?r.src.mainTotal:null, mainFacturas:(r.src&&r.src.mainFacturas)||[]}}));   // = borrador guardado en el servidor
  B.noc.floors = async p => { window.__c.floors++; return call('/floors', Object.assign({}, p, {rows: filas()})); };
  const R0=B.routes, pub0=R0.publish.bind(R0), dis0=R0.dispatchExternal?R0.dispatchExternal.bind(R0):null, rel0=B.orders.release.bind(B.orders);
  R0.publish = async pl => { window.__c.publish++; await call('/publish',{mode:'publish', payload:pl}); return pub0(pl); };              // servidor REAL primero
  if (dis0) R0.dispatchExternal = async pl => { window.__c.dispatch++; await call('/publish',{mode:'dispatch', payload:pl}); return dis0(pl); };
  B.orders.release = async (s, o) => { window.__c.release++; await call('/release',{sheet_key:s, orders:o}); return rel0(s, o); }; }'''
async def monto(pg, oid, txt):
    rid = await pg.evaluate(f'()=>RouteStore.rows.find(r=>String(r.mainOrder)==="{oid}").id')
    inp = pg.locator(f'tr.main-row[data-id="{rid}"] input[data-f="monto"]').first
    await inp.click(); await inp.fill(txt); await inp.press('Tab'); await pg.wait_for_timeout(700)
async def main():
    pp = subprocess.Popen(['node', 'QA/un_clic/puente.mjs', FIX, str(PUENTE_PORT)], stdout=subprocess.PIPE, stderr=open('/tmp/puente_err.log', 'w'), text=True)
    for _ in range(240):
        l = pp.stdout.readline()
        if 'PUENTE LISTO' in l: break
        if pp.poll() is not None: raise RuntimeError('el puente no arrancó: ' + l)
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(u.PORT), '-d', PREV or DIST], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    try:
        async with async_playwright() as p:
          b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
          try:
            pg = await (await b.new_context(viewport={'width': 1366, 'height': 900}, locale='es-AR', timezone_id='America/Argentina/Mendoza')).new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
            await pg.goto(f'http://127.0.0.1:{u.PORT}/'); await pg.evaluate('()=>localStorage.clear()'); await u.login(pg, 'admin@okdespacho.demo'); await u.builder(pg)
            await pg.fill('#ids', ' '.join(ORD)); await pg.click('#btnSearch'); await pg.wait_for_timeout(2500)
            # ARMAR LA HOJA como el operario: importes de mercadería escritos, «Mercadería cobrada» en el pedido financiado y orden de las paradas
            await monto(pg, '27692', '100000'); await monto(pg, '27603', '100000')
            await pg.evaluate('''(ord)=>{ for (const o of ["27650","27660"]) { const r=RouteStore.rows.find(x=>String(x.mainOrder)===o); r.cobradoMain="Sí"; }
              if (MODO_TRANSP) RouteStore.rows.forEach(x=>{ x.transportista="TRANSPORTE INTERNO"; x.carrierOrig="TRANSPORTE INTERNO"; });
              RouteStore.rows.sort((a,b)=>ord.indexOf(String(a.mainOrder))-ord.indexOf(String(b.mainOrder))); }'''.replace('MODO_TRANSP', 'true' if MODO == 'publicar' else 'false'), ORD)
            await pg.evaluate('async()=>{ await RouteStore.flush(); }')
            sid = await pg.evaluate('()=>RouteStore.sheetId')
            await pg.evaluate('async(s)=>{ await window.OKD_BRIDGE.orders.reserve(s, ["27608"]); await RouteStore.flush(); }', sid)   # reserva SOBRANTE en la demo (el servidor la tiene por el puente)
            # BORRADOR ANTIGUO REABIERTO (con PREV: la PWA se ACTUALIZA a la versión nueva en el mismo origen, con el borrador guardado)
            if PREV:
                srv.terminate(); srv.wait(5); srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(u.PORT), '-d', DIST], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
                await pg.evaluate('async()=>{ try { const rs = await navigator.serviceWorker.getRegistrations(); for (const r of rs) await r.update(); } catch (e) {} }')
            await pg.reload(); await pg.wait_for_timeout(2500); await u.builder(pg)
            if await pg.evaluate('()=>RouteStore.sheetId') != sid: await pg.evaluate(f'async()=>{{ await SheetTabs.switchTo("{sid}"); }}'); await pg.wait_for_timeout(1500)
            await pg.evaluate(HOOK, f'http://127.0.0.1:{PUENTE_PORT}')
            await pg.evaluate('()=>Publisher.open()'); await pg.wait_for_selector('#publishModal', timeout=15000); await pg.wait_for_timeout(2500)
            # decisión del operario AL ARMAR la hoja (no es parte de la acción de publicar): aplica las dos notas de los pedidos con importe escrito
            for comp in ('0021-00000910', '0021-00000902'):
                await pg.evaluate('(c)=>{const e=[...document.querySelectorAll(".nocrow")].find(x=>x.innerText.includes(c)); const b=e&&e.querySelector("[data-nocok]"); if(b) b.click();}', comp); await pg.wait_for_timeout(1800)
            # REVISIÓN VIGENTE del resumen (no es la acción de publicar): el operario marca «Revisado» en el pedido con más de un comprobante
            for _ in range(6):
                cb = pg.locator('#pubPend [data-pack]:not(:checked)').first
                if not await cb.count(): break
                await pg.evaluate('()=>{const c=document.querySelector("#pubPend [data-pack]:not(:checked)"); if(c) c.click();}'); await pg.wait_for_timeout(2300)
            aplicadas = await pg.evaluate('()=>RouteStore.rows.filter(r=>r.sale).map(r=>[String(r.mainOrder), r.nocApplied||0, Math.round(Money.net(r).total*100)/100])')
            print('ANTES DEL CLIC', aplicadas, flush=True)
            orden0 = await pg.evaluate('()=>RouteStore.rows.filter(r=>r.sale).map(r=>String(r.mainOrder))')
            boton = await pg.evaluate('()=>({t:(document.getElementById("pubGo")||{}).textContent, ok:!(document.getElementById("pubGo")||{disabled:true}).disabled})')
            t0 = time.time(); await pg.evaluate('()=>{ const g=document.getElementById("pubGo"); g.click(); g.click(); }')   # UNA acción (doble clic)
            for _ in range(90):
                await pg.wait_for_timeout(500)
                if not await pg.locator('#publishModal').count(): break
            seg = round(time.time() - t0, 1)
            err = await pg.evaluate('()=>{const e=document.getElementById("pubErr"); return e&&!e.hidden?e.innerText:null}')
            for _ in range(20):
                if await pg.evaluate(f'()=>((window.OKD_ONLINE.api.db||{{}}).routes2||[]).some(x=>x.sheet_key==="{sid}")'): break
                await pg.wait_for_timeout(500)
            srvh = puente('hoja', {'sheet_key': sid})['data']; c = await pg.evaluate('()=>window.__c')
            demo = await pg.evaluate(f'''async()=>{{ const db=window.OKD_ONLINE.api.db; const rs=(db.routes2||[]).filter(x=>x.sheet_key==="{sid}"); if(!rs.length) return {{n:0}};
              const det=await window.OKD_ONLINE.api.routeDetail(rs[0].id); const r=det.route||det;
              const nocs=Object.values(db.nocs||{{}}).map(n=>[String(n.comp||''), Number(n.reserved_amount||0), Number(n.consumed_amount||0)]);
              return {{n:rs.length, ver:r.stops.map(s=>[String((s.order_numbers||[])[0]), Math.round(Number(s.merchandise_amount||0)*100)/100, Math.round(Number(s.shipping_fee||0)*100)/100]), nocs}}; }}''')
            fin = await pg.evaluate('()=>RouteStore.rows.filter(r=>r.sale).map(r=>{const n=Money.net(r); return [String(r.mainOrder), Math.round((n.main||0)*100)/100, Math.round((n.ship||0)*100)/100]})')
            pdf = await pg.evaluate('(rs)=>(rs||[]).map(x=>{const n=Money.net(x); return [String(x.mainOrder), Math.round((n.main||0)*100)/100, Math.round((n.ship||0)*100)/100]})', srvh.get('pdf') or [])
            xls = await pg.evaluate('(rs)=>(rs||[]).map(x=>{const n=Money.net(x); return [String(x.mainOrder), Math.round((n.main||0)*100)/100, Math.round((n.ship||0)*100)/100]})', srvh.get('xls') or [])
            guardada = [[str(s['o'][0]), round(s['m'], 2), round(s['e'], 2)] for s in srvh['paradas']]
            boton_txt = 'PUBLICAR HOJA' if MODO == 'publicar' else 'DESPACHAR E IMPRIMIR'
            nueva = await pg.evaluate('()=>typeof Publisher.ajustarPisos==="function"')
            res(f'SR-01 «{boton_txt}» HABILITADO en la vista previa del borrador antiguo reabierto' + (' (armado con la PWA ANTERIOR y abierto con la NUEVA)' if PREV else '') + f', con las 8 paradas en su orden original {orden0}', boton['ok'] and boton_txt in (boton['t'] or '').upper() and orden0 == ORD and nueva, {**boton, 'version_nueva_cargada': nueva})
            res(f'SR-02 UNA acción (doble clic) → UNA sola hoja en el SERVIDOR REAL ({srvh.get("number")}) y una en la demo, con las 8 paradas en el MISMO orden ({seg} s)',
                not err and srvh['hojas'] == 1 and demo.get('n') == 1 and [g[0] for g in guardada] == ORD, {'error': err, 'servidor': srvh['hojas'], 'demo': demo.get('n'), 'orden': [g[0] for g in guardada], 'llamadas': c})
            esperado = [[o, EXP[o][0], EXP[o][1]] for o in ORD]
            res('SR-03 IMPORTES (servidor real): 27564 = $242.944,00 + $2.000,00 · 27691 = $248.131,70 · 27692 = $80.000 (NOC $20.000 aplicada) · 27603 = $80.000 (NOC $20.000,01 descartada; se cobra el saldo) · 27650 = $0 (financiación + «Mercadería cobrada») · 27655 = $20.000 (ordinario) · 27716 = $431.389,00 + $2.000 (total original del borrador + envío) · 27660 = $0 de mercadería («Mercadería cobrada: Sí», pedido mixto) + $2.000 de envío',
                guardada == esperado, {'servidor': guardada, 'esperado': esperado})
            iguales = {'Constructor': fin == esperado, 'Ver hoja': demo.get('ver') == esperado, 'transportista (route_stops)': guardada == esperado, 'PDF': pdf == esperado, 'Excel': xls == esperado}
            res('SR-04 AL CENTAVO: Constructor = hoja guardada = Ver hoja = datos del transportista = PDF = Excel', all(iguales.values()), {'iguales': iguales, 'pdf': pdf, 'ver': demo.get('ver'), 'constructor': fin})
            n960 = [x for x in demo.get('nocs', []) if '0021-00000960' in x[0]]; n916 = [x for x in demo.get('nocs', []) if '0021-00000916' in x[0]]
            n170 = [x for x in demo.get('nocs', []) if '0020-00000170' in x[0]]; n910 = [x for x in demo.get('nocs', []) if '0021-00000910' in x[0]]; n902 = [x for x in demo.get('nocs', []) if '0021-00000902' in x[0]]; n195 = [x for x in demo.get('nocs', []) if '0020-00000195' in x[0]]
            res('SR-05 NOTAS (demo): la que dejaba 27691 en $127.028,70 y la de $20.000,01 quedan con $0 reservado y $0 consumido; la válida de $20.000 se consume UNA vez; la nota de VICE en disputa entre dos entregas no se usa',
                all(x[1] == 0 and x[2] == 0 for x in n170 + n902 + n195 + n960 + n916) and bool(n960) and (not n910 or (n910[0][2] == 20000 and n910[0][1] == 0)) and bool(n910), {'170': n170, '902': n902, '910': n910, '195': n195, '960 (27660, dudosa)': n960, '916 (27716)': n916})
            import base64, io
            from pypdf import PdfReader
            b64 = await pg.evaluate(f'''()=>{{const db=window.OKD_ONLINE.api.db; const r=(db.routes2||[]).find(x=>x.sheet_key==="{sid}"); if(!r) return null; const k=Object.keys(db.pdfStore||{{}}).find(p=>p.startsWith(r.id+'/')); return k?db.pdfStore[k]:null}}''')
            texto = ' '.join((pg_.extract_text() or '') for pg_ in PdfReader(io.BytesIO(base64.b64decode(b64))).pages) if b64 else ''
            ars = lambda v: f'{v:,.2f}'.replace(',', 'X').replace('.', ',').replace('X', '.')
            faltan = [o for o in ORD if (EXP[o][0] + EXP[o][1]) > 0 and ars(EXP[o][0] + EXP[o][1]) not in texto]
            res('SR-09 PDF GENERADO (el archivo que recibe Despacho): imprime el total de cada parada ($244.944,00 · $248.131,70 · $80.000,00 · $80.000,00 · $20.000,00 · $433.389,00 · $2.000,00) y NO $127.028,70 ni $421.389,00 ni $79.999,99',
                bool(texto) and not faltan and not any(x in texto for x in ('127.028,70', '421.389,00', '79.999,99')), {'bytes_pdf': len(b64 or ''), 'faltan': faltan, 'muestra': texto[:200]})
            r608 = [x for x in srvh['reservas'] if x['order_id'] == '27608']; r609 = [x for x in srvh['reservas'] if x['order_id'] == '27609']
            res('SR-06 RESERVAS (servidor real): la SOBRANTE 27608 del propio borrador se liberó UNA vez; la 27609 de OTRA hoja se conserva', not r608 and len(r609) == 1 and r609[0]['sheet_key'] == 'OTRA-HOJA' and c['release'] == 1, {'reservas': srvh['reservas'], 'liberaciones': c['release']})
            res('SR-07 el servidor RECHAZÓ dentro de la publicación solo lo que correspondía (reserva sobrante) y el Constructor lo resolvió en la MISMA acción; ningún importe por debajo del piso llegó a guardarse',
                all(m >= EXP[o][0] - 0.004 and e >= EXP[o][1] - 0.004 for o, m, e in guardada) and all('NOC_PISO' not in x for x in c['rechazos']), c['rechazos'])
            res('SR-08 pisos de toda la hoja pedidos al servidor en lote (1 consulta por intento) y publicación enviada una vez por intento',
                1 <= c['floors'] <= 3 and (c['publish'] + c['dispatch']) <= 2, c)   # 03/12/2026: +1 consulta (de solo lectura) al abrir la vista previa si hay «Mercadería cobrada»
          finally: await b.close()
    finally:
        srv.terminate(); pp.terminate()
        try: pp.wait(timeout=20)
        except Exception: pp.kill()
    print('TOTAL', sum(1 for r in R if r[1] == 'PASS'), 'PASS /', sum(1 for r in R if r[1] == 'FAIL'), 'FAIL · esperados', EXPECTED)
    return R
if __name__ == '__main__':
    try: rr = asyncio.run(main())
    except Exception as e: traceback.print_exc(); print('ERROR:', repr(e)); sys.exit(2)
    if len(rr) != EXPECTED: print('ERROR: se ejecutaron %d de %d' % (len(rr), EXPECTED)); sys.exit(2)
    sys.exit(1 if any(r[1] != 'PASS' for r in rr) else 0)
