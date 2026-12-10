"""REPRODUCCIÓN hoja 04-000024 (VASCA, 07/12/2026) con datos FICTICIOS: tres pedidos marcados «Mercadería cobrada» por el operario;
el de LUCERO (NDP $565.057,30, cuenta corriente $500.402,51, NOC abierta $35.581,80) salió impreso por $565.057,30.
Constructor real (demo) + servidor real (base idéntica a producción, por QA/regla_cc/puente_regla.mjs).
Uso: repro_04_000024.py <dist-demo> <salida> [sin|con]"""
import asyncio, os, sys, json, re, subprocess, traceback
sys.path.insert(0, os.path.dirname(__file__)); sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'tools', 'instructivos'))
import un_clic_helpers as u
from servidor import servir
from playwright.async_api import async_playwright
DIST, OUT = sys.argv[1], sys.argv[2]; SRV = sys.argv[3] if len(sys.argv) > 3 else 'sin'; os.makedirs(OUT, exist_ok=True)
FIX = '/tmp/repro24'
subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), 'generate_synthetic_regla_cc.py'), FIX, 'Facturado-VASCA'], check=True, stdout=subprocess.DEVNULL, env={**os.environ, 'REPRO': '04-000024'})
u.PORT = 4675; u.FIX = FIX; u.FILES = ['informe_pedidos_cc.xlsx', 'saldo_comprobante_cc.xlsx', 'saldo_cuenta_corriente_cc.xlsx']
_src = open(os.path.join(os.path.dirname(__file__), 'run_regla_cc.py'), encoding='utf-8').read(); HOOK = _src[_src.index("HOOK = '''") + 10: _src.index("'''", _src.index("HOOK = '''") + 10)]   # mismo enganche al servidor real
PUENTE = 55475; ORD = ['27902', '27925', '27901']
ESTADO = '''()=>RouteStore.rows.filter(r=>r.sale).map(r=>({o:String(r.mainOrder), cob:r.cobradoMain, orig:r.cobradoMainOrig||null, manual:!!r.montoManual, mm:r.montoMercaderiaManual??null, monto:r.monto, neto:Money.net(r).total, rev:r.saldoRevisado?r.saldoRevisado.by:null, pago:Txt.pago(r).replace(/\\n/g,' | ')}))'''
async def main():
    env = {**os.environ, 'PUENTE_DIR': '/tmp/okd-puente-repro24', 'PUENTE_PG_PORT': '55447'}
    pp = subprocess.Popen(['node', 'QA/regla_cc/puente_regla.mjs', FIX, str(PUENTE), SRV], stdout=subprocess.PIPE, stderr=open('/tmp/puente_repro24.log', 'w'), text=True, env=env)
    for _ in range(300):
        if 'PUENTE LISTO' in pp.stdout.readline(): break
        if pp.poll() is not None: raise RuntimeError(open('/tmp/puente_repro24.log').read()[-1500:])
    srv = servir(DIST, u.PORT); pasos = {}
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch()
            try:
                pg = await (await b.new_context(viewport={'width': 1366, 'height': 900}, locale='es-AR', timezone_id='America/Argentina/Mendoza')).new_page()
                pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
                await pg.goto(f'http://127.0.0.1:{u.PORT}/'); await pg.evaluate('()=>localStorage.clear()'); await u.login(pg, 'admin@okdespacho.demo'); await u.builder(pg)
                await pg.evaluate(HOOK, f'http://127.0.0.1:{PUENTE}')
                await pg.fill('#ids', ' '.join(ORD)); await pg.click('#btnSearch'); await pg.wait_for_timeout(3000)
                pasos['1 al cargar'] = await pg.evaluate(ESTADO)
                for o in ORD:   # el operario elige «Sí» en «Mercadería cobrada» de cada fila (REPRO_MONTO0: en 27902 escribe $0 en «Monto»)
                    rid = await pg.evaluate(f'()=>RouteStore.rows.find(r=>String(r.mainOrder)==="{o}").id')
                    if o == '27902' and os.environ.get('REPRO_MONTO0'):
                        inp = pg.locator(f'tr.main-row[data-id="{rid}"] input[data-f="monto"]').first; await inp.click(); await inp.fill('0'); await inp.press('Tab'); await pg.wait_for_timeout(700); continue
                    await pg.select_option(f'tr.main-row[data-id="{rid}"] select[data-f="cobradoMain"]', 'Sí'); await pg.wait_for_timeout(400)
                await pg.evaluate('''async()=>{ RouteStore.rows.forEach(r=>{ r.acks=r.acks||{}; baseStatus(r).issues.filter(canAck).forEach(i=>{ r.acks[ackKey(i)]=new Date().toISOString(); }); }); await RouteStore.flush(); }''')
                pasos['2 marcados'] = await pg.evaluate(ESTADO)
                await pg.evaluate('''()=>{ window.print=()=>{ window.__impreso=(document.getElementById("printArea")||{innerHTML:""}).innerHTML; }; }''')
                await pg.evaluate('()=>Publisher.open()'); await pg.wait_for_selector('#publishModal', timeout=20000); await pg.wait_for_timeout(5000)
                pasos['3 ventana abierta'] = await pg.evaluate(ESTADO)
                pasos['3b ventana (notas)'] = re.sub(r'\s+', ' ', await pg.evaluate('()=>{const n=document.getElementById("pubNoc"); return n?n.innerText:""}'))[:900]
                await pg.evaluate('()=>document.getElementById("pubGo").click()')
                for _ in range(120):
                    await pg.wait_for_timeout(500)
                    if not await pg.locator('#publishModal').count(): break
                await pg.wait_for_timeout(3000)
                pasos['4 después del clic'] = await pg.evaluate(ESTADO)
                pasos['4a avisos'] = await pg.evaluate('()=>[...document.querySelectorAll(".toast,#toast")].map(t=>t.innerText).slice(-3)')
                import urllib.request
                sid = await pg.evaluate('()=>RouteStore.sheetId')
                hj = json.loads(urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{PUENTE}/hoja', data=json.dumps({'sheet_key': sid}).encode(), headers={'content-type': 'application/json'}), timeout=60).read())['data']
                pasos['4b hoja publicada (servidor)'] = hj['paradas']
                imp = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', await pg.evaluate('()=>window.__impreso||""')).replace('&nbsp;', ' '))
                pasos['5 impresión directa'] = imp[imp.find('27902'):][:900]
            finally: await b.close()
    finally:
        srv.shutdown(); pp.terminate()
        try: pp.wait(20)
        except Exception: pp.kill()
    json.dump(pasos, open(os.path.join(OUT, f'repro_{SRV}{"_monto0" if os.environ.get("REPRO_MONTO0") else ""}.json'), 'w'), ensure_ascii=False, indent=1)
    for k, v in pasos.items(): print('==', k, '::', json.dumps(v, ensure_ascii=False)[:1500])
asyncio.run(main())
