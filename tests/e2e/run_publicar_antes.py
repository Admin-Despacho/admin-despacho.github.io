"""MEDICIÓN «ANTES» · mismo borrador, mismos datos y mismos pasos de armado que run_publicar_servidor_real.py, sobre `main` SIN el cambio (demo).
El operario toca el botón y resuelve cada bloqueo como hoy (NO APLICAR nota por nota, LIBERARLOS Y REINTENTAR) hasta que sale la hoja.
Uso: run_publicar_antes.py <dist-demo de main> <publicar|despachar>"""
import asyncio, os, sys, time, json, subprocess
sys.path.insert(0, os.path.dirname(__file__))
import un_clic_helpers as u
from playwright.async_api import async_playwright
DIST = sys.argv[1]; MODO = sys.argv[2]; u.PORT = 4601; u.FIX = '/tmp/un_clic_int' if MODO == 'publicar' else '/tmp/un_clic_fix'
ORD = ['27564', '27691', '27692', '27603', '27650', '27655', '27716', '27607'] if MODO == 'publicar' else ['27564', '27691', '27692', '27603', '27655', '27650', '27716', '27607']
PISO = {'27564': 244944.00, '27691': 248131.70, '27692': 80000.00, '27603': 80000.00, '27650': 0.00, '27655': 20000.00, '27716': 431389.00, '27607': 104625.80}
async def monto(pg, oid, txt):
    rid = await pg.evaluate(f'()=>RouteStore.rows.find(r=>String(r.mainOrder)==="{oid}").id')
    inp = pg.locator(f'tr.main-row[data-id="{rid}"] input[data-f="monto"]').first; await inp.click(); await inp.fill(txt); await inp.press('Tab'); await pg.wait_for_timeout(700)
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(u.PORT), '-d', DIST], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
            pg = await (await b.new_context(viewport={'width': 1366, 'height': 900}, locale='es-AR', timezone_id='America/Argentina/Mendoza')).new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
            await pg.goto(f'http://127.0.0.1:{u.PORT}/'); await pg.evaluate('()=>localStorage.clear()'); await u.login(pg, 'admin@okdespacho.demo'); await u.builder(pg)
            await pg.fill('#ids', ' '.join(ORD)); await pg.click('#btnSearch'); await pg.wait_for_timeout(2500)
            await monto(pg, '27692', '100000'); await monto(pg, '27603', '100000')
            await pg.evaluate('''(a)=>{ const [ord, interno]=a; const r=RouteStore.rows.find(x=>String(x.mainOrder)==="27650"); r.cobradoMain="Sí";
              if (interno) RouteStore.rows.forEach(x=>{ x.transportista="TRANSPORTE INTERNO"; x.carrierOrig="TRANSPORTE INTERNO"; });
              RouteStore.rows.sort((x,y)=>ord.indexOf(String(x.mainOrder))-ord.indexOf(String(y.mainOrder))); }''', [ORD, MODO == 'publicar'])
            await pg.evaluate('async()=>{ await RouteStore.flush(); }'); sid = await pg.evaluate('()=>RouteStore.sheetId')
            await pg.evaluate('async(s)=>{ await window.OKD_BRIDGE.orders.reserve(s, ["27608"]); await RouteStore.flush(); }', sid)
            await pg.reload(); await pg.wait_for_timeout(2500); await u.builder(pg)
            if await pg.evaluate('()=>RouteStore.sheetId') != sid: await pg.evaluate(f'async()=>{{ await SheetTabs.switchTo("{sid}"); }}'); await pg.wait_for_timeout(1500)
            await pg.evaluate('()=>Publisher.open()'); await pg.wait_for_selector('#publishModal', timeout=15000); await pg.wait_for_timeout(2500)
            for comp in ('0021-00000910', '0021-00000902'):   # mismas decisiones del operario al armar
                await pg.evaluate('(c)=>{const e=[...document.querySelectorAll(".nocrow")].find(x=>x.innerText.includes(c)); const b=e&&e.querySelector("[data-nocok]"); if(b) b.click();}', comp); await pg.wait_for_timeout(1800)
            clics, bloqueos, t0 = 0, [], time.time()
            for _ in range(14):
                if not await pg.locator('#publishModal').count(): break
                if await pg.evaluate('()=>(document.getElementById("pubGo")||{}).disabled'):   # botón deshabilitado: hay que resolver notas a mano
                    bloqueos.append('PUBLICAR deshabilitado: ' + (await pg.evaluate('()=>{const n=document.getElementById("pubNocWait"); return n&&!n.hidden?n.innerText:"(sin aviso)"}'))[:80])
                else:
                    await pg.evaluate('()=>document.getElementById("pubGo").click()'); clics += 1; await pg.wait_for_timeout(2500)
                    if not await pg.locator('#publishModal').count(): break
                    err = await pg.evaluate('()=>{const e=document.getElementById("pubErr"); return e&&!e.hidden?e.innerText:""}')
                    if err: bloqueos.append(err[:110])
                    if await pg.locator('#pubFreeOrf').count(): await pg.evaluate('()=>document.getElementById("pubFreeOrf").click()'); clics += 1; await pg.wait_for_timeout(2500); continue
                nos = await pg.evaluate('()=>[...document.querySelectorAll(".nocrow")].filter(e=>["pending","failed"].includes(e.dataset.nocstate)||(!e.dataset.nocstate&&e.querySelector("[data-nocno]")&&!e.querySelector("[data-nocno]").disabled)).length')
                for _i in range(nos):
                    await pg.evaluate('()=>{const e=[...document.querySelectorAll(".nocrow")].find(e=>{const b=e.querySelector("[data-nocno]"); return b&&!b.disabled&&!e.classList.contains("nocdone")}); const b=e&&e.querySelector("[data-nocno]"); if(b) b.click();}'); clics += 1; await pg.wait_for_timeout(1200)
                if not nos and not bloqueos: break
            for _ in range(20):
                if await pg.evaluate(f'()=>((window.OKD_ONLINE.api.db||{{}}).routes2||[]).some(x=>x.sheet_key==="{sid}")'): break
                await pg.wait_for_timeout(500)
            pub = await pg.evaluate(f'''()=>{{const r=((window.OKD_ONLINE.api.db||{{}}).routes2||[]).find(x=>x.sheet_key==="{sid}"); if(!r) return null; return r.stops.map(s=>[String((s.order_numbers||[])[0]), Math.round((Number(s.merchandise_amount||0)+Number(s.shipping_fee||0))*100)/100]);}}''')
            debajo = [x for x in (pub or []) if x[1] < PISO[x[0]] - 0.004]
            print('ANTES', json.dumps({'modo': MODO, 'clics': clics, 'segundos': round(time.time() - t0, 1), 'bloqueos': bloqueos, 'publicada': pub is not None, 'paradas': len(pub or []), 'debajo_del_piso': debajo}, ensure_ascii=False))
            await b.close()
    finally: srv.terminate()
asyncio.run(main())
