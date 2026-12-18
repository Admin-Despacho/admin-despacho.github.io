"""E2E (modo demo, Chromium) · DEVOLUCIONES (BETA) 18/12. Datos SINTÉTICOS (pedidos 82001…, clientes QA, informe .xlsx generado en la prueba).
Recorre con controles reales: beta apagada (no se ve nada) → Admin la enciende y carga el informe de pedidos → transportista: NO ENTREGADO con
firma, ENTREGA PARCIAL con códigos y firmas, solapa DEVOLUCIONES con + (con y sin conexión) → Depósito recibe con diferencias → Devoluciones
Montecaseros controla → Administración ve trazabilidad, firmas y correos. Código de salida: 0 todo PASS · 1 alguna FAIL · 2 error de preparación.
Uso: python3 tests/e2e/run_devoluciones.py [dist-demo] [carpeta_capturas]"""
import asyncio, os, sys, json, traceback
sys.path.insert(0, os.path.dirname(__file__))
import run_driver_perfiles as dp
from playwright.async_api import async_playwright
from openpyxl import Workbook
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
dp.DIST = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'dist-demo'); SHOTS = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, 'tests', 'e2e', 'out', 'devoluciones')
dp.PORT = 4391; R = []
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:260])); print('..', ' | '.join(R[-1]), flush=True)
PUB = '''async()=>{const A=window.OKD_ONLINE.api;
  const mk=(n,extra)=>Object.assign({ready:true, client_name:'CLIENTE DEV QA '+n, client_key:'qa-'+n, address:'Calle Falsa '+n+', Mendoza', zone:'ESTE', order_numbers:[String(n)], merchandise_amount:1000, shipping_fee:0, bultos:3, task:'ENTREGA', stop_type:'PEDIDO'}, extra||{});
  const r = await A.publishRoute({sheet_key:'qa-dev-'+Date.now(), carrier_id:'CT-ESTE', responsable_id:'u-cristian', rules_version:1, routing_rules_version:1, stops:[mk(82001), mk(82002, {customer_email:'compras@ejemplo-qa.test'}), mk(82003), mk(82005, {order_numbers:['82005','82006'], client_name:'CLIENTE DEV QA 82005'})]});
  return r.id;}'''
DEV = '()=>JSON.parse(localStorage.getItem("okd_online_demo_dev_v1")||"null")'
async def draw(pg):
    await pg.wait_for_selector('.drv-sign-modal [data-sigpad]'); await pg.wait_for_timeout(150)
    b = await pg.locator('.drv-sign-modal [data-sigpad]').bounding_box()
    await pg.mouse.move(b['x'] + b['width'] * .15, b['y'] + b['height'] * .55); await pg.mouse.down()
    await pg.mouse.move(b['x'] + b['width'] * .45, b['y'] + b['height'] * .35, steps=8); await pg.mouse.move(b['x'] + b['width'] * .8, b['y'] + b['height'] * .6, steps=8); await pg.mouse.up()
    await pg.click('.drv-sign-modal [data-sigok]'); await pg.wait_for_selector('.drv-sign-modal', state='detached')
async def sign_in(pg, scope, sel):
    await pg.locator(scope + ' ' + sel).first.click(); await draw(pg)
async def sync(src, dst):   # demo: cada contexto tiene su propio almacenamiento; se copia la «base» como si fuera el servidor compartido
    v = await src.evaluate('()=>[localStorage.getItem("okd_online_demo_v2"), localStorage.getItem("okd_online_demo_dev_v1")]')
    await dst.evaluate('(v)=>{localStorage.setItem("okd_online_demo_v2", v[0]); if (v[1]) localStorage.setItem("okd_online_demo_dev_v1", v[1])}', v)
def informe(path):
    wb = Workbook(); ws = wb.active; ws.title = 'pedidos'
    ws.append(['Fecha', 'Pedido Nº', 'Vendedor', 'Estado', 'Cliente', 'Zona', 'Producto', 'Cant.', 'Subtotal Pesos'])
    rows = [('00082001', 'CLIENTE DEV QA 82001', '[Envio] : RETIRO SUCURSAL', 1), ('00082001', 'CLIENTE DEV QA 82001', '[QAFUN01] FUNDA QA IPHONE', 30), ('00082001', 'CLIENTE DEV QA 82001', '[QATEM02] TEMPLADO QA A54', 50),
            ('00082002', 'CLIENTE DEV QA 82002', '[QACAR03] CARGADOR QA 20W', 20), ('00082002', 'CLIENTE DEV QA 82002', '[QACAB04] CABLE QA USB-C', 40), ('00082002', 'CLIENTE DEV QA 82002', '[Descuento] Reglas comerciales', 1),
            ('00082005', 'CLIENTE DEV QA 82005', '[QACAB04] CABLE QA USB-C', 6),
            ('00082009', 'CLIENTE FALLA QA', '[QAAUR05] AURICULAR QA BT', 10), ('00082009', 'CLIENTE FALLA QA', '[QAPB06] POWER BANK QA', 2)]
    for p, c, pr, q in rows: ws.append(['2026-12-18', p, 'Web', 'COBRADO', c, 'ZONA QA', pr, q, 1000])
    wb.save(path)
async def main():
    if not os.path.isfile(os.path.join(dp.DIST, 'index.html')): raise RuntimeError('falta el build demo en ' + dp.DIST)
    os.makedirs(SHOTS, exist_ok=True); xl = os.path.join(SHOTS, 'informe_pedidos_qa.xlsx'); informe(xl)
    srv = dp.serve()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
            mob = dict(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=False, geolocation={'latitude': -32.89, 'longitude': -68.84}, permissions=['geolocation'])
            desk = dict(viewport={'width': 1366, 'height': 900})
            # ---------- beta apagada ----------
            actx = await b.new_context(**desk); adm = await actx.new_page()
            await adm.goto(f'http://127.0.0.1:{dp.PORT}/'); await adm.evaluate('()=>localStorage.clear()'); await dp.login(adm, 'admin@okdespacho.demo')
            rid = await adm.evaluate(PUB); state = await actx.storage_state()
            menu = await adm.locator('.rc4side a[href="#/devoluciones"]').count()
            await adm.evaluate('()=>{location.hash="#/devoluciones"}'); await adm.wait_for_timeout(1500)
            off = await adm.locator('.dv-off').count(); await adm.click('[data-v="CONFIG"]'); await adm.wait_for_timeout(800)
            res('DEV-01 Admin ve «Devoluciones (beta)» en el menú; arranca APAGADA', menu >= 1 and off == 1 and 'APAGADA' in await adm.inner_text('.dv-app'), {'menu': menu})
            cctx = await b.new_context(storage_state=state, **mob); drv = await cctx.new_page()
            drv.on('console', lambda m: m.type in ('error', 'warning') and print('CONSOLE', m.text[:300])); drv.on('pageerror', lambda e: print('PAGEERR', str(e)[:300]))
            await dp.login(drv, 'cristian@okdespacho.demo')
            tab0 = await drv.locator('[data-t="DEV"]').count()
            await dp.open_route(drv, rid); s1 = await dp.stop_id(drv, rid, 0); s2 = await dp.stop_id(drv, rid, 1)
            await dp.choose(drv, s1, 'NO_ENTREGADO'); sec0 = await drv.locator(f'.drv-stop[data-s="{s1}"] [data-dev]').count()
            res('DEV-02 beta apagada: el transportista no ve la solapa ni la sección de devoluciones (circuito de siempre)', tab0 == 0 and sec0 == 0, {'tab': tab0, 'sec': sec0})
            # ---------- Admin enciende y carga el informe ----------
            await adm.click('[data-toggle]'); await adm.wait_for_timeout(800)
            await adm.set_input_files('[data-file]', xl); await adm.wait_for_timeout(2500)
            d = await adm.evaluate(DEV)
            res('DEV-03 Admin enciende la beta y carga el informe: catálogo y detalle por pedido (sin Envío ni Descuento)', d['enabled'] and sorted(d['products'].keys()) == ['QAAUR05', 'QACAB04', 'QACAR03', 'QAFUN01', 'QAPB06', 'QATEM02'] and len(d['lines']['82001']) == 2 and '82006' not in d['lines'],
                {'prod': list(d['products'].keys()), 'lines': {k: len(v) for k, v in d['lines'].items()}})
            for m in ['control@ejemplo-qa.test', 'auditoria@ejemplo-qa.test', 'pausado@ejemplo-qa.test']:
                await adm.fill('[data-bnew]', m); await adm.click('[data-badd]'); await adm.wait_for_timeout(500)
            await adm.locator('[data-bcc]').filter(has=adm.locator('input[value="pausado@ejemplo-qa.test"]')).locator('[data-bon]').uncheck(); await adm.wait_for_timeout(600)
            await adm.fill('[data-bnew]', 'CONTROL@ejemplo-qa.test'); await adm.click('[data-badd]'); await adm.wait_for_timeout(500)
            dup = await adm.evaluate('()=>(document.getElementById("dvToast")||{}).textContent||""')
            bcc = (await adm.evaluate(DEV))['bcc']
            res('DEV-03b Admin administra «Destinatarios de copia oculta»: agrega, deshabilita y no duplica', sorted((b['email'], b['enabled']) for b in bcc) == [('auditoria@ejemplo-qa.test', True), ('control@ejemplo-qa.test', True), ('pausado@ejemplo-qa.test', False)] and 'ya está' in dup, {'bcc': bcc, 'dup': dup})
            await adm.screenshot(path=os.path.join(SHOTS, '01_config_admin.png'), full_page=True)
            # ---------- transportista: NO ENTREGADO ----------
            await sync(adm, drv); await drv.reload(); await drv.wait_for_timeout(2500); await dp.dismiss(drv)
            tab1 = await drv.locator('[data-t="DEV"]').count()
            await dp.open_route(drv, rid); await dp.choose(drv, s1, 'NO_ENTREGADO'); await drv.wait_for_timeout(800)
            sec = drv.locator(f'.drv-stop[data-s="{s1}"] [data-dev]'); txt = await sec.inner_text() if await sec.count() else ''
            res('DEV-04 con la beta encendida: solapa DEVOLUCIONES y, en NO ENTREGADO, el detalle del pedido que vuelve', tab1 == 1 and 'QAFUN01' in txt and 'QATEM02' in txt and 'BULTOS' in txt.upper(), txt[:200])
            await drv.locator(f'.drv-stop[data-s="{s1}"] [data-f="txt"]').fill('Cliente ausente')
            e0 = await dp.save(drv, s1)
            res('DEV-05 sin la firma del transportista no se guarda', e0 and 'firma' in e0.lower(), e0)
            await sign_in(drv, f'.drv-stop[data-s="{s1}"]', '[data-devsig="sigT"] .sig-open')
            await sec.scroll_into_view_if_needed(); await drv.screenshot(path=os.path.join(SHOTS, '02_no_entregado_movil.png'))
            e1 = await dp.save(drv, s1)
            d = await drv.evaluate(DEV); c1 = d['cases'][0] if d['cases'] else {}
            res('DEV-06 NO ENTREGADO registrado: va a Depósito con productos, bultos, motivo y firma del transportista', e1 is None and c1.get('kind') == 'NO_ENTREGADO' and c1.get('destino') == 'DEPOSITO' and len(c1.get('items', [])) == 2 and c1.get('bultos') == 3
                and c1.get('motivo') == 'Cliente ausente' and [f['rol'] for f in c1.get('firmas', [])] == ['TRANSPORTISTA'], {'err': e1, 'toast': await drv.evaluate('()=>(document.getElementById("drvToast")||{}).textContent'), 'case': {k: c1.get(k) for k in ('kind', 'destino', 'bultos', 'motivo')}})
            # ---------- transportista: ENTREGA PARCIAL ----------
            await dp.choose(drv, s2, 'ENTREGA_PARCIAL'); await drv.wait_for_timeout(800)
            sc = f'.drv-stop[data-s="{s2}"]'
            await drv.locator(sc + ' [data-f="recv"]').fill('Laura Cliente QA'); await drv.locator(sc + ' [data-f="cuil"]').fill('20123456786'); await drv.locator(sc + ' [data-f="cuil"]').press('Tab')
            await dp.sign(drv, s2)
            await drv.locator(sc + ' [data-f="txt"]').fill('Rechaza parte')
            optional = 'PRODUCTOS OPCIONALES' in await drv.locator(sc + ' [data-dev]').inner_text()
            pre = await drv.locator(sc + ' [data-demail]').input_value(); hint = await drv.locator(sc + ' [data-demailhint]').inner_text()
            res('DEV-07b PARCIAL: el correo del cliente se busca solo (cliente CON correo registrado) para confirmarlo o corregirlo', pre == 'compras@ejemplo-qa.test' and 'padrón' in hint, {'pre': pre, 'hint': hint})
            await drv.locator(sc + ' [data-dq="0"]').fill('5'); await drv.locator(sc + ' [data-dm="0"]').select_option('Falla de fábrica')
            await drv.locator(sc + ' [data-dadd]').fill('QAPB06'); await drv.locator(sc + ' [data-daddbtn]').click(); await drv.wait_for_timeout(300)
            await sign_in(drv, sc, '[data-devsig="sigT"] .sig-open')
            await drv.locator(sc + ' [data-demail]').fill('compras@mal'); e2m = await dp.save(drv, s2)
            await drv.locator(sc + ' [data-demail]').fill(''); e2v = await dp.save(drv, s2)
            res('DEV-07c PARCIAL: correo inválido o vacío → no se guarda (no es opcional)', e2m and 'no es válido' in e2m and e2v and 'Falta el email' in e2v, {'mal': e2m, 'vacio': e2v})
            await drv.locator(sc + ' [data-demail]').fill('reclamos@ejemplo-qa.test')
            await drv.locator(sc + ' [data-dev]').scroll_into_view_if_needed(); await drv.screenshot(path=os.path.join(SHOTS, '03_parcial_movil.png'))
            e2 = await dp.save(drv, s2); d = await drv.evaluate(DEV); c2 = next((c for c in d['cases'] if c['kind'] == 'PARCIAL'), {})
            res('DEV-07 PARCIAL: productos opcionales en beta', optional, e2)
            res('DEV-08 PARCIAL registrada: códigos del pedido y agregado, firma del cliente (de la entrega) y del transportista, constancia al cliente',
                e2 is None and [(i['code'], i['qty'], i['extra']) for i in c2.get('items', [])] == [('QACAR03', 5, False), ('QAPB06', 1, True)] and [f['rol'] for f in c2.get('firmas', [])] == ['CLIENTE', 'TRANSPORTISTA']
                and c2['firmas'][0]['nombre'] == 'Laura Cliente QA' and c2.get('email') == 'reclamos@ejemplo-qa.test', {'err': e2, 'items': c2.get('items')})
            cm = sorted((m['to'], bool(m.get('copia'))) for m in d['mails'] if m['kind'] == 'CONSTANCIA' and m['case'] == c2.get('id'))
            res('DEV-08a constancia al correo corregido + copia oculta solo a los destinatarios HABILITADOS', cm == [('auditoria@ejemplo-qa.test', True), ('control@ejemplo-qa.test', True), ('reclamos@ejemplo-qa.test', False)], cm)
            # ---------- NO ENTREGADO de un pedido SIN detalle en el informe: carga a mano ----------
            s3 = await dp.stop_id(drv, rid, 2); sc3 = f'.drv-stop[data-s="{s3}"]'
            await dp.choose(drv, s3, 'NO_ENTREGADO'); await drv.wait_for_timeout(900)
            warn = await drv.locator(sc3 + ' .drv-dev-warn').inner_text() if await drv.locator(sc3 + ' .drv-dev-warn').count() else ''
            await drv.locator(sc3 + ' [data-f="txt"]').fill('Local cerrado'); await sign_in(drv, sc3, '[data-devsig="sigT"] .sig-open')
            await drv.locator(sc3 + ' [data-dadd]').fill('QAFUN01'); await drv.locator(sc3 + ' [data-dqty]').fill('4'); await drv.locator(sc3 + ' [data-daddbtn]').click(); await drv.wait_for_timeout(300)
            await drv.locator(sc3 + ' [data-dadd]').fill('ZZ-REMITO-9'); await drv.locator(sc3 + ' [data-daddbtn]').click(); await drv.wait_for_timeout(300)
            toast3 = await drv.evaluate('()=>(document.getElementById("drvToast")||{}).textContent||""')
            await drv.locator(sc3 + ' [data-ddesc]').fill('Soporte de escritorio (remito)'); await drv.locator(sc3 + ' [data-dqty]').fill('2'); await drv.locator(sc3 + ' [data-daddbtn]').click(); await drv.wait_for_timeout(300)
            await drv.locator(sc3 + ' [data-dev]').scroll_into_view_if_needed(); await drv.screenshot(path=os.path.join(SHOTS, '03b_sin_detalle_a_mano.png'))
            e3 = await dp.save(drv, s3); d = await drv.evaluate(DEV); c4 = next((c for c in d['cases'] if c['kind'] == 'NO_ENTREGADO' and '82003' in c['orders']), {})
            res('DEV-08b pedido SIN detalle: aviso y carga a mano opcional; código fuera del catálogo pide descripción', 'no tiene detalle' in warn and 'opcional' in warn.lower() and 'descripción' in toast3, {'warn': warn[:80], 'err': e3, 'toast': toast3})
            res('DEV-08c NO ENTREGADO sin detalle registrado con lo cargado a mano (catálogo + escrito, marcado «a mano»)', e3 is None and c4.get('sin_detalle') and [(i['code'], i['qty'], i['manual']) for i in c4.get('items', [])] == [('QAFUN01', 4, False), ('ZZ-REMITO-9', 2, True)], {'err': e3, 'items': c4.get('items')})
            # ---------- parada con VARIOS pedidos y detalle incompleto (82005 con detalle · 82006 sin detalle) ----------
            s4 = await dp.stop_id(drv, rid, 3); sc4 = f'.drv-stop[data-s="{s4}"]'
            await dp.choose(drv, s4, 'NO_ENTREGADO'); await drv.wait_for_timeout(900)
            blocks = await drv.locator(sc4 + ' [data-ord]').all_inner_texts()
            await drv.locator(sc4 + ' [data-f="txt"]').fill('Cliente ausente'); await sign_in(drv, sc4, '[data-devsig="sigT"] .sig-open')
            b6 = drv.locator(sc4 + ' [data-ord="1"]')
            await b6.locator('[data-dadd]').fill(''); await b6.locator('[data-ddesc]').fill('Mochila sin código'); await b6.locator('[data-dqty]').fill('1'); await b6.locator('[data-daddbtn]').click(); await drv.wait_for_timeout(300)
            await drv.locator(sc4 + ' [data-dev]').scroll_into_view_if_needed(); await drv.screenshot(path=os.path.join(SHOTS, '03c_varios_pedidos.png'))
            e4 = await dp.save(drv, s4); d = await drv.evaluate(DEV); c5 = next((c for c in d['cases'] if '82006' in c['orders']), {})
            res('DEV-08d parada con 2 pedidos: 82005 trae su detalle y 82006 (sin detalle) permite carga a mano', len(blocks) == 2 and 'QACAB04' in blocks[0] and 'no tiene detalle' in blocks[1] and 'opcional' in blocks[1].lower(), {'blocks': [b[:60] for b in blocks], 'err': e4})
            res('DEV-08e registrado: cada producto con su pedido; lo escrito a mano como «S/C» marcado', e4 is None and [(i['order'].lstrip('0'), i['code'], i['manual']) for i in c5.get('items', [])] == [('82005', 'QACAB04', False), ('82006', 'S/C', True)] and c5.get('sin_detalle_orders') == ['82006'], {'err': e4, 'items': c5.get('items')})
            # ---------- solapa DEVOLUCIONES · botón + ----------
            await drv.click('#drvBack') if await drv.locator('#drvBack').count() else None; await drv.wait_for_timeout(600)
            await drv.click('[data-t="DEV"]'); await drv.wait_for_timeout(1200)
            mine = await drv.inner_text('#drv')
            res('DEV-09 la solapa DEVOLUCIONES muestra el botón + y las devoluciones del transportista', '+ NUEVA DEVOLUCIÓN POR FALLA' in mine.replace('\n', ' ') or 'NUEVA DEVOLUCIÓN POR FALLA' in mine, mine[:200])
            await drv.screenshot(path=os.path.join(SHOTS, '04_solapa_devoluciones.png'))
            await drv.click('[data-devnew]'); await drv.wait_for_timeout(500)
            await drv.fill('[data-fcli]', 'CLIENTE INVENTADO'); await drv.click('[data-fsave]'); await drv.wait_for_timeout(400)
            ebad = await drv.evaluate('()=>{const e=document.querySelector("#drv .shiperr"); return e&&!e.hidden?e.textContent:null}')
            res('DEV-10 el cliente tiene que salir de la lista precargada', ebad and 'lista' in ebad, ebad)
            await drv.fill('[data-fcli]', 'CLIENTE DEV QA 82002'); await drv.dispatch_event('[data-fcli]', 'change'); await drv.wait_for_timeout(500)
            m1 = await drv.input_value('[data-fmail]'); h1 = await drv.inner_text('[data-fmailhint]')
            await drv.fill('[data-fmail]', 'manual@ejemplo-qa.test')
            await drv.fill('[data-fcli]', 'CLIENTE FALLA QA'); await drv.dispatch_event('[data-fcli]', 'change'); await drv.wait_for_timeout(500)
            m2 = await drv.input_value('[data-fmail]'); h2 = await drv.inner_text('[data-fmailhint]')
            res('DEV-10b FALLA: cliente con correo → precargado; cliente sin correo → vacío y hay que ingresarlo', m1 == 'compras@ejemplo-qa.test' and 'padrón' in h1 and m2 == '' and 'ingresalo' in h2, {'con': [m1, h1], 'sin': [m2, h2]})
            await drv.fill('[data-fadd]', 'QAAUR05'); await drv.click('[data-faddbtn]'); await drv.wait_for_timeout(300)
            await drv.fill('[data-iq="0"]', '2'); await drv.fill('[data-id="0"]', 'No enciende')
            await drv.fill('[data-fname]', 'Martín Ríos QA'); await drv.fill('[data-fdoc]', '31222333')
            await sign_in(drv, '#drv', '[data-devsig="sigC"] .sig-open'); await sign_in(drv, '#drv', '[data-devsig="sigT"] .sig-open')
            await drv.click('[data-fsave]'); await drv.wait_for_timeout(500); ef = await drv.evaluate('()=>{const e=document.querySelector("#drv .shiperr"); return e&&!e.hidden?e.textContent:null}')
            res('DEV-10c FALLA: sin correo no se puede confirmar', ef and 'Falta el email' in ef, ef)
            await drv.fill('[data-fmail]', 'falla@ejemplo-qa.test')
            await drv.screenshot(path=os.path.join(SHOTS, '05_falla_movil.png'), full_page=True)
            await drv.click('[data-fsave]'); await drv.wait_for_timeout(2000); d = await drv.evaluate(DEV); c3 = next((c for c in d['cases'] if c['kind'] == 'FALLA'), {})
            res('DEV-11 FALLA con el +: cliente y producto precargados, qué falla tiene, firmas del cliente (con DNI) y del transportista', c3.get('client') == 'CLIENTE FALLA QA' and c3['items'][0]['detalle'] == 'No enciende'
                and [f['rol'] for f in c3['firmas']] == ['CLIENTE', 'TRANSPORTISTA'] and c3['firmas'][0]['doc'] == '31222333' and c3.get('route_number') is None, {k: c3.get(k) for k in ('client', 'route_number')})
            # sin conexión: queda en el celular y se envía una sola vez al volver
            await drv.evaluate('()=>{window.OKD_NET={offline:true}; window.dispatchEvent(new Event("okd-net"))}'); await drv.wait_for_timeout(500)
            await drv.click('[data-devnew]'); await drv.wait_for_timeout(400)
            await drv.fill('[data-fcli]', 'CLIENTE FALLA QA'); await drv.fill('[data-fadd]', 'QAPB06'); await drv.click('[data-faddbtn]'); await drv.wait_for_timeout(300)
            await drv.dispatch_event('[data-fcli]', 'change'); await drv.wait_for_timeout(300)
            await drv.fill('[data-id="0"]', 'No carga'); await drv.fill('[data-fname]', 'Martín Ríos QA'); await drv.fill('[data-fdoc]', '31222333'); await drv.fill('[data-fmail]', 'falla2@ejemplo-qa.test')
            await sign_in(drv, '#drv', '[data-devsig="sigC"] .sig-open'); await sign_in(drv, '#drv', '[data-devsig="sigT"] .sig-open')
            await drv.click('[data-fsave]'); await drv.wait_for_timeout(1500)
            q = await drv.evaluate('()=>{const k=Object.keys(localStorage).find(x=>x.startsWith("okd_drv_queue:")); return JSON.parse(localStorage.getItem(k)||"[]").filter(o=>o.kind==="dev").length}')
            pend = await drv.locator('text=SIN ENVIAR').count(); n0 = len((await drv.evaluate(DEV))['cases'])
            await drv.evaluate('()=>{window.OKD_NET={offline:false}; window.dispatchEvent(new Event("okd-net"))}'); await drv.wait_for_timeout(3500)
            n1 = len((await drv.evaluate(DEV))['cases']); q1 = await drv.evaluate('()=>{const k=Object.keys(localStorage).find(x=>x.startsWith("okd_drv_queue:")); return JSON.parse(localStorage.getItem(k)||"[]").length}')
            res('DEV-12 sin conexión: queda guardada en el celular («SIN ENVIAR») y se envía una sola vez al volver', q == 1 and pend >= 1 and n0 == 5 and n1 == 6 and q1 == 0, {'cola': q, 'pend': pend, 'antes': n0, 'despues': n1, 'cola_final': q1})
            # ---------- Depósito / Despacho ----------
            octx = await b.new_context(**desk); op = await octx.new_page(); await op.goto(f'http://127.0.0.1:{dp.PORT}/'); await sync(drv, op)
            await cctx.close()
            await dp.login(op, 'operario@okdespacho.demo'); await op.evaluate('()=>{location.hash="#/devoluciones"}'); await op.wait_for_timeout(1800)
            tabs = await op.locator('[data-v]').all_inner_texts(); txt = await op.inner_text('.dv-app')
            res('DEV-13 Depósito ve «Pedidos a recibir» con el n° de pedido, productos y cantidades (no ve Montecaseros)', 'Pedido 82001' in txt and 'QAFUN01' in txt and 'FUNDA QA IPHONE' in txt and not any('Montecaseros' in t for t in tabs), tabs)
            res('DEV-13b Depósito ve lo cargado a mano marcado y el aviso para controlarlo contra el remito', 'cargado a mano' in (await op.locator('.dv-card', has_text='Pedido 82003').inner_text()) and 'remito' in (await op.locator('.dv-card', has_text='Pedido 82003').inner_text()), None)
            await op.screenshot(path=os.path.join(SHOTS, '06_deposito_a_recibir.png'))
            c82 = next(c for c in (await op.evaluate(DEV))['cases'] if '82001' in c['orders'])
            manualTxt = await op.locator('.dv-card', has_text='Pedido 82003').inner_text()
            await op.locator(f'[data-act="{c82["id"]}"]').click(); await op.wait_for_timeout(500)
            await op.fill('[data-rq="2"]', '48'); await op.click('.dv-modal [data-ok]'); await op.wait_for_timeout(400)
            eobs = await op.inner_text('.dv-modal .dv-err')
            await op.fill('[data-robs]', 'Faltan 2 templados'); await op.click('.dv-modal [data-ok]'); await op.wait_for_timeout(400); esig = await op.inner_text('.dv-modal .dv-err')
            await op.click('.dv-modal .sig-open'); await draw(op); await op.screenshot(path=os.path.join(SHOTS, '07_deposito_recibir.png'))
            await op.click('.dv-modal [data-ok]'); await op.wait_for_timeout(1500)
            d = await op.evaluate(DEV); c1 = next(c for c in d['cases'] if c['id'] == c82['id'])
            dmails = [m['to'] for m in d['mails'] if m['kind'] == 'DIFERENCIA' and m['case'] == c1['id']]
            admins = await op.evaluate('()=>JSON.parse(localStorage.getItem("okd_online_demo_v2")).users.filter(u=>u.role==="ADMIN"&&u.status==="ACTIVO").map(u=>u.email)')
            res('DEV-14 recepción con diferencias: observación y firma obligatorias, queda RECIBIDO CON DIFERENCIAS', 'observación' in eobs and 'firma' in esig.lower() and c1['status'] == 'RECIBIDO_DIF' and [f['rol'] for f in c1['firmas']] == ['TRANSPORTISTA', 'DEPOSITO'], {'obs': eobs, 'sig': esig, 'st': c1['status']})
            res('DEV-15 correo de diferencias a TODOS los Administradores generales activos', sorted(dmails) == sorted(admins) and len(admins) >= 2, {'mails': dmails, 'admins': admins})
            await op.screenshot(path=os.path.join(SHOTS, '08_deposito_recibido.png'), full_page=True)
            # ---------- Devoluciones Montecaseros ----------
            mctx = await b.new_context(**desk); mc = await mctx.new_page(); await mc.goto(f'http://127.0.0.1:{dp.PORT}/'); await sync(op, mc)
            await dp.login(mc, 'devoluciones@okdespacho.demo'); await mc.wait_for_timeout(1200)
            home = await mc.locator('#devHome .dv-app').count(); tabs = await mc.locator('[data-v]').all_inner_texts(); txt = await mc.inner_text('.dv-app')
            res('DEV-16 Devoluciones Montecaseros entra directo a su bandeja: parciales y fallas (no ve Depósito)', home == 1 and tabs == ['Devoluciones Montecaseros 3'] and 'QACAR03' in txt and 'CLIENTE FALLA QA' in txt and 'Pedido 82001' not in txt, tabs)
            await mc.screenshot(path=os.path.join(SHOTS, '09_montecaseros_bandeja.png'), full_page=True)
            for k in range(3):
                await mc.locator('[data-act]').first.click(); await mc.wait_for_timeout(500)
                for sel in await mc.locator('.dv-modal select[data-rr]').all():
                    if not await sel.input_value(): await sel.select_option('Sin falla (vuelve a stock)')
                await mc.click('.dv-modal .sig-open'); await draw(mc)
                if k == 0: await mc.screenshot(path=os.path.join(SHOTS, '10_montecaseros_control.png'))
                await mc.click('.dv-modal [data-ok]'); await mc.wait_for_timeout(1500)
            d = await mc.evaluate(DEV); mv = [c for c in d['cases'] if c['destino'] == 'MONTECASEROS']
            acc = [m for m in d['mails'] if m['kind'] == 'ACEPTADA']
            res('DEV-17 Montecaseros controla y confirma: ACEPTADA con firma del control y «Devolución aceptada» al cliente (+ copia oculta)', all(c['status'] == 'ACEPTADA' and c['firmas'][-1]['rol'] == 'CONTROL' for c in mv) and len(mv) == 3
                and sorted(m['to'] for m in acc if not m.get('copia')) == sorted(['reclamos@ejemplo-qa.test', 'falla@ejemplo-qa.test', 'falla2@ejemplo-qa.test']) and sum(1 for m in acc if m.get('copia')) == 6, {'st': [c['status'] for c in mv], 'acc': [(m['to'], m.get('copia')) for m in acc]})
            # ---------- Administración: trazabilidad ----------
            await sync(mc, adm); await mctx.close(); await octx.close(); await adm.reload(); await adm.wait_for_timeout(1800); await adm.evaluate('()=>{location.hash="#/devoluciones"}'); await adm.wait_for_timeout(1500)
            await adm.click('[data-v="TODAS"]'); await adm.wait_for_timeout(1200)
            cpar = next(c for c in (await adm.evaluate(DEV))['cases'] if c['kind'] == 'PARCIAL')
            await adm.locator(f'[data-tr="{cpar["id"]}"]').click(); await adm.wait_for_timeout(1500)
            imgs = await adm.evaluate('()=>[...document.querySelectorAll(".dv-traza img[data-sig]")].map(i=>i.naturalWidth>0)')
            txt = await adm.inner_text('.dv-traza')
            res('DEV-18 Admin ve todo con trazabilidad: movimientos, firmas (imagen, huella, ubicación) y correos', len(imgs) >= 2 and all(imgs) and 'Huella' in txt and '📍' in txt and 'Correos' in txt.title() or ('CORREOS' in txt.upper() and all(imgs) and len(imgs) >= 2), {'imgs': imgs, 'txt': txt[:200]})
            await adm.locator('.dv-traza').first.scroll_into_view_if_needed(); await adm.screenshot(path=os.path.join(SHOTS, '11_admin_trazabilidad.png'))
            await adm.click('[data-v="CONFIG"]'); await adm.wait_for_timeout(600); await adm.click('[data-toggle]'); await adm.wait_for_timeout(800)
            await adm.click('[data-v="TODAS"]'); await adm.wait_for_timeout(800)
            res('DEV-19 al apagar la beta deja de verse (lo registrado queda guardado)', await adm.locator('.dv-off').count() == 1 and len((await adm.evaluate(DEV))['cases']) == 6, None)
            await b.close()
    finally:
        srv.terminate()
    ok = sum(1 for r in R if r[1] == 'PASS'); print(f'\nRESULTADO {ok}/{len(R)}')
    json.dump({'total': len(R), 'pass': ok, 'pruebas': R}, open(os.path.join(SHOTS, 'resultado.json'), 'w'), ensure_ascii=False, indent=1)
    return 0 if ok == len(R) and len(R) == 30 else 1
if __name__ == '__main__':
    try: sys.exit(asyncio.run(main()))
    except Exception: traceback.print_exc(); sys.exit(2)
