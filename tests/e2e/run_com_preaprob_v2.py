"""E2E (modo demo, Chromium notebook y Android) · PRE-APROBACIONES E-CHEQ V2: fichas plegadas, aviso amarillo, promedio y máximo,
margen (Administración), simulador LOCAL con CUIT del emisor, «Solicitar autorización» y «Registrar uso» desde la ficha, permisos
(Comercial, Operario de Depósito, transportista) y AUSENCIA de consultas en segundo plano. Datos FICTICIOS; sin envíos."""
import asyncio, os, sys, json, datetime, traceback
sys.path.insert(0, os.path.dirname(__file__))
import run_driver_perfiles as dp
from playwright.async_api import async_playwright
import openpyxl
dp.PORT = 4522; R = []; EXPECTED = 13
if len(sys.argv) > 1: dp.DIST = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp/okd_preaprob_v2'
K = 'okd_online_demo_v2'
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:600])); print('..', ' | '.join(R[-1]), flush=True)
OV = '()=>document.documentElement.scrollWidth-document.documentElement.clientWidth'
HOY = (datetime.datetime.utcnow() - datetime.timedelta(hours=3)).date()
def d(n): return HOY - datetime.timedelta(days=n)
def excel(path):
    wb = openpyxl.Workbook(); ws = wb.active
    ws.append(['Fecha', 'Numero', 'Entidad', 'Monto', 'Fecha Cobro', 'Emitido', 'CUIT', 'Estado', 'Cliente', 'Recibo', 'Fecha', 'Caja', 'No a la orden', 'Electronico', 'Cruzado'])
    n = [100]
    def row(cli, dias, monto, estado=None, ele='Si'):
        n[0] += 1; ws.append([d(dias + 1), n[0], 'BANCO FICTICIO S.A.', monto, d(dias - 40), 'EMISOR FICTICIO', '20-11111111-2', estado, cli, 'REC [X] 0001-%08d' % n[0], d(dias), 'Caja QA', 'No', ele, 'No'])
    row('TECNOLOGIA DEL NORTE S.A.', 40, 600000.0); row('TECNOLOGIA DEL NORTE S.A.', 20, 500000.0); row('TECNOLOGIA DEL NORTE S.A.', 5, 400000.0)
    row('TECNOLOGIA DEL NORTE S.A.', 4, 9000000.0, estado='Rechazado')          # rechazado: no cuenta en el promedio
    row('COMERCIAL CUYO S.R.L.', 70, 300000.0)                                  # histórico vencido (inicio hace 70 días)
    row('TECNICA INTEGRAL SAS', 10, 200000.0)
    row('PEREZ JUAN', 3, 50000.0, ele='No')                                     # físico: no se importa
    for r in ws.iter_rows(min_row=2):
        for c in (r[0], r[4], r[10]): c.number_format = 'dd-mm-yyyy'
    wb.save(path)
async def sync(src, dst): v = await src.evaluate('()=>localStorage.getItem("%s")' % K); await dst.evaluate('(v)=>localStorage.setItem("%s", v)' % K, v)
async def relog(pg, email):
    await pg.evaluate('async()=>{try{await window.OKD_ONLINE.api.signOut()}catch(e){}}'); await pg.goto(f'http://127.0.0.1:{dp.PORT}/'); await dp.login(pg, email); await pg.wait_for_timeout(1200)
async def tab(pg, v): await pg.evaluate('(v)=>{location.hash="#/autorizaciones?v="+v}', v); await pg.wait_for_selector('#comMain .heading', timeout=15000); await pg.wait_for_timeout(900)
CARDS = '()=>[...document.querySelectorAll("#paList [data-pa-id]")].map(r=>({n:r.querySelector("h3").innerText, st:r.querySelector("[data-pa-estado]").dataset.paEstado, open:r.querySelector("details").open, avg:r.querySelector("[data-pa-avg]").innerText, max:r.querySelector("[data-pa-max]").innerText, t:r.innerText.replace(/\\s+/g," ")}))'
COUNT = '''()=>{const a=window.OKD_ONLINE.api; if(!a.__paCount){a.__paCount={}; for(const k of Object.keys(Object.getPrototypeOf(a)).concat(Object.keys(a))) if(/^com(Echeq|Create)/.test(k)&&typeof a[k]==="function"&&!a[k].__w){const f=a[k]; a[k]=function(...x){a.__paCount[k]=(a.__paCount[k]||0)+1; return f.apply(this,x)}; a[k].__w=1;}} return a.__paCount}'''
def card(pg, nombre): return pg.locator('#paList [data-pa-id]').filter(has=pg.locator('h3', has_text=nombre))
async def abrir(pg, nombre):
    c = card(pg, nombre); await c.locator('summary').click(); await pg.wait_for_selector('[data-sim-monto]', timeout=10000); await pg.wait_for_timeout(300); return c
async def simular(c, cuit, monto):
    await c.locator('[data-sim-cuit]').fill(cuit); await c.locator('[data-sim-monto]').fill(monto); return await c.locator('[data-sim-res]').inner_text()
async def main():
    os.makedirs(OUT, exist_ok=True); X = os.path.join(OUT, 'valores_en_cartera_FICTICIO_v2.xlsx'); excel(X); srv = dp.serve()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
            try:
                nb = await b.new_context(viewport={'width': 1366, 'height': 1000}); pg = await nb.new_page(); pg.on('dialog', lambda dl: asyncio.ensure_future(dl.accept()))
                an = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); q = await an.new_page(); q.on('dialog', lambda dl: asyncio.ensure_future(dl.accept()))
                # ---- PV-E01 Administrador: importar, fichas PLEGADAS, aviso amarillo, promedio y máximo ----
                await dp.login(pg, 'admin@okdespacho.demo'); await pg.wait_for_timeout(1200); await tab(pg, 'preaprob')
                await pg.set_input_files('#paFile', X); await pg.wait_for_selector('[data-pa-preview]', timeout=15000); await pg.click('#paImpOk'); await pg.wait_for_timeout(1200)
                cs = await pg.evaluate(CARDS); by = {c['n']: c for c in cs}; tn = by.get('TECNOLOGIA DEL NORTE S.A.', {}); cu = by.get('COMERCIAL CUYO S.R.L.', {})
                aviso = await pg.evaluate('()=>(document.querySelector("[data-pa-aviso]")||{}).innerText||""')
                await pg.screenshot(path=os.path.join(OUT, '01_admin_fichas_plegadas_escritorio.png'), full_page=True)
                res('PV-E01 fichas PLEGADAS con cliente, código y CUIT, inicio, vigencia, promedio 60 días (sin el rechazado), cantidad de E-CHEQ, máximo (+20 %) y estado; aviso amarillo; histórico vencido → CONSULTAR',
                    all(not c['open'] for c in cs) and tn.get('st') == 'APROBADO' and tn.get('avg') == '$ 500.000,00' and tn.get('max') == '$ 600.000,00' and '3 E-CHEQ' in tn.get('t', '') and 'Hasta (+20 %)' in tn.get('t', '').replace('HASTA', 'Hasta')
                    and 'Inicio ' + d(40).strftime('%d/%m/%Y') in tn.get('t', '') and cu.get('st') == 'CONSULTAR' and 'IMPORTANTE — ACEPTACIÓN DE E-CHEQ' in aviso and 'tercero' in aviso, {'tn': tn.get('t'), 'cu': cu.get('t')})
                # ---- PV-E02 margen (solo Administración): 0 % → máximo = promedio; registra el cambio ----
                await pg.click('#paMargin'); await pg.wait_for_timeout(300); await pg.fill('#paPct', '0'); ej = await pg.evaluate('()=>document.getElementById("paPctEj").innerText')
                await pg.screenshot(path=os.path.join(OUT, '02_admin_configurar_margen.png')); await pg.click('#paPctOk'); await pg.wait_for_timeout(1000)
                tn0 = next((c for c in await pg.evaluate(CARDS) if c['n'] == 'TECNOLOGIA DEL NORTE S.A.'), {}); boton0 = await pg.evaluate('()=>document.getElementById("paMarginV").innerText')
                await pg.click('#paMargin'); await pg.fill('#paPct', '20'); await pg.click('#paPctOk'); await pg.wait_for_timeout(900)
                await pg.click('#paHist'); await pg.wait_for_timeout(600); his = await pg.evaluate('()=>document.getElementById("paModal").innerText'); await pg.click('#comModal [data-close]')
                res('PV-E02 CONFIGURAR MARGEN: 0 % → máximo igual al promedio; vuelve a 20 %; el historial muestra «De 20 % a 0 %» y «De 0 % a 20 %»',
                    'se acepta hasta $ 500.000,00' in ej and tn0.get('max') == '$ 500.000,00' and boton0 == '0 %' and 'Margen modificado' in his and 'De 20 % a 0 %' in his and 'De 0 % a 20 %' in his, {'ej': ej, 'max0': tn0.get('max')})
                # ---- PV-E03 suspender ----
                await card(pg, 'TECNICA INTEGRAL').locator('[data-pa-sus]').click(); await pg.fill('#paWhy', 'Prueba ficticia'); await pg.click('#paSusOk'); await pg.wait_for_timeout(900)
                ti = next((c for c in await pg.evaluate(CARDS) if c['n'] == 'TECNICA INTEGRAL SAS'), {})
                res('PV-E03 SUSPENDIDO (rojo) aunque tenga vigencia y promedio', ti.get('st') == 'SUSPENDIDO', ti.get('t'))
                await q.goto(f'http://127.0.0.1:{dp.PORT}/'); await sync(pg, q)
                # ---- PV-E04 Comercial (Android): desplegar = 1 consulta; simulador local sin consultas ----
                await dp.login(q, 'comercial.montecaseros@okdespacho.demo'); await q.wait_for_selector('#cSearch', timeout=20000); await tab(q, 'preaprob')
                c0 = dict(await q.evaluate(COUNT)); c = await abrir(q, 'TECNOLOGIA DEL NORTE'); c1 = dict(await q.evaluate(COUNT))
                await c.locator('[data-sim-own]').click()
                r480 = await simular(c, '30500010912', '480000'); r580 = await simular(c, '30500010912', '580000'); r600 = await simular(c, '30500010912', '600000'); r601 = await simular(c, '30500010912', '600000,01')
                r3 = await simular(c, '20111111112', '100000'); c2 = dict(await q.evaluate(COUNT))
                vals = await c.locator('[data-pa-valores]').inner_text(); calc = await c.locator('[data-pa-calc]').inner_text()
                await c.locator('[data-sim-cuit]').fill('30500010912'); await c.locator('[data-sim-monto]').fill('580000'); await q.wait_for_timeout(200)
                await c.locator('[data-sim-res]').scroll_into_view_if_needed(); await q.screenshot(path=os.path.join(OUT, '03_comercial_simulador_aceptado_android.png'))
                res('PV-E04 SIMULADOR (Comercial, Android): $480.000, $580.000 y $600.000 ACEPTADOS; $600.000,01 y tercero por $100.000 → REQUIERE AUTORIZACIÓN; valores, cálculo (rechazado excluido); desplegar = 1 consulta, escribir = 0',
                    'Aceptado' in r480 and 'Aceptado' in r580 and 'Aceptado' in r600 and 'Requiere autorización' in r601 and 'Excede el límite' in r601 and 'Requiere autorización' in r3 and 'tercero' in r3
                    and '$ 1.500.000,00 ÷ 3 = $ 500.000,00' in calc and 'Rechazado' in vals and c1.get('comEcheqDetail', 0) - c0.get('comEcheqDetail', 0) == 1 and c2 == c1, {'r601': r601, 'r3': r3, 'calc': calc, 'cuentas': [c0, c1, c2]})
                # ---- PV-E05 registrar uso (aceptado) sin renovar vigencia ----
                vig0 = next((x for x in await q.evaluate(CARDS) if x['n'] == 'TECNOLOGIA DEL NORTE S.A.'), {}).get('t', '')
                await c.locator('[data-sim-use]').click(); await c.locator('[data-sim-due]').fill((HOY + datetime.timedelta(days=15)).isoformat()); await c.locator('[data-sim-order]').fill('PED-QA-1'); await c.locator('[data-sim-send]').click(); await q.wait_for_timeout(1200)
                done = await c.locator('[data-sim-done]').inner_text(); vence = (d(40) + datetime.timedelta(days=60)).strftime('%d/%m/%Y')
                uses = await q.evaluate('()=>(JSON.parse(localStorage.getItem("okd_online_demo_v2")).com.pa.uses||[]).map(u=>[u.issuer_cuit,u.terms.amount,u.max_allowed,u.valid_until])')
                res('PV-E05 REGISTRAR USO de un importe aceptado: queda registrado con CUIT, importe y máximo vigente; la vigencia NO cambia', 'Uso registrado' in done and vence in done and len(uses) == 1 and uses[0][0] == '30500010912' and uses[0][1] == 580000 and vence in vig0, {'done': done, 'uses': uses})
                # ---- PV-E06 solicitar autorización desde la ficha (precargado; circuito existente) ----
                await c.locator('[data-sim-cuit]').fill('20111111112'); await c.locator('[data-sim-monto]').fill('100000'); await c.locator('[data-sim-ask]').click()
                recap = await c.locator('[data-sim-recap]').inner_text(); await c.locator('[data-sim-due]').fill((HOY + datetime.timedelta(days=20)).isoformat()); await c.locator('[data-sim-obs]').fill('Cheque del socio (ficticio)')
                await c.locator('form[data-sim-form]').scroll_into_view_if_needed(); await q.screenshot(path=os.path.join(OUT, '04_comercial_solicitar_autorizacion_android.png'))
                await c.locator('[data-sim-send]').click(); await q.wait_for_timeout(1200); sent = await c.locator('[data-sim-done]').inner_text()
                rq = await q.evaluate('()=>{const r=JSON.parse(localStorage.getItem("okd_online_demo_v2")).com.requests.slice(-1)[0]; return r?{k:r.kind,st:r.status,n:r.notes,c:(r.current_terms||{}).issuer_cuit,a:(r.current_terms||{}).amount,num:r.number}:null}')
                await q.screenshot(path=os.path.join(OUT, '05_comercial_solicitud_enviada_android.png')); ov = await q.evaluate(OV)
                ovi = await q.evaluate('()=>{const W=innerWidth; return [...document.querySelectorAll("#paList *")].filter(e=>{const r=e.getBoundingClientRect(); return r.width>0 && (r.right>W+1||r.left<-1) && !e.closest(".tablewrap")}).length}')
                res('PV-E06 SOLICITAR AUTORIZACIÓN desde la ficha: precarga cliente, CUIT, importe, tipo E-CHEQ, promedio, máximo y motivo; usa el circuito existente (queda PENDIENTE); sin desborde en celular (ni de la página ni dentro de la ficha)',
                    'TECNOLOGIA DEL NORTE' in recap and '100.000,00' in recap and 'tercero' in recap and 'enviada' in sent and rq and rq['k'] == 'ECHEQ' and rq['st'] == 'PENDIENTE' and rq['c'] == '20111111112' and rq['a'] == 100000
                    and 'promedio $ 500.000,00 (3 E-CHEQ)' in rq['n'] and 'máximo $ 600.000,00 (+20 %)' in rq['n'] and 'tercero' in rq['n'] and ov <= 0 and ovi == 0, {'recap': recap, 'rq': rq, 'ov': ov, 'desborde_interno': ovi})
                # ---- PV-E11 «Nueva solicitud» de E-CHEQ: al elegir el cliente se ve el estado V2 con promedio, máximo y aviso ----
                await tab(q, 'comercial'); await q.click('[data-type="ECHEQ"]'); await q.wait_for_timeout(400)
                async def pick(nombre, buscar):
                    await q.fill('#cSearch', buscar); await q.wait_for_timeout(900); await q.locator('#cSugg button', has_text=nombre).first.click(); await q.wait_for_timeout(900)
                    return await q.evaluate('()=>{const b=document.querySelector("#cPre [data-pre]"); return b ? {st:b.dataset.pre, t:b.innerText.replace(/\\s+/g," ")} : null}')
                ns = await pick('TECNOLOGIA DEL NORTE', 'TECNOLOGIA'); nc = await pick('COMERCIAL CUYO', 'COMERCIAL CUYO')
                await q.evaluate('()=>document.getElementById("cPre").scrollIntoView({block:"center"})'); await q.screenshot(path=os.path.join(OUT, '07_comercial_nueva_solicitud_consultar_android.png'))
                res('PV-E11 NUEVA SOLICITUD de E-CHEQ: APROBADO con promedio, máximo y aviso de CUIT aprobados; histórico vencido → CONSULTAR explicando el vencimiento',
                    ns and ns['st'] == 'APROBADO' and '$ 600.000,00' in ns['t'] and 'CUIT aprobados' in ns['t'] and nc and nc['st'] == 'CONSULTAR' and 'venció' in nc['t'], {'ns': ns, 'nc': nc})
                await tab(q, 'preaprob'); await sync(q, pg)
                # ---- PV-E07 la validación definitiva es del servidor (llamada directa con un tercero o excedido) ----
                srvv = await q.evaluate('''async()=>{const a=window.OKD_ONLINE.api, cl=JSON.parse(localStorage.getItem("okd_online_demo_v2")).com.clients.find(x=>x.razon_social==="TECNOLOGIA DEL NORTE S.A."), out=[], due=new Date(Date.now()+10*864e5).toISOString().slice(0,10);
                  for (const t of [{amount:100000,due_date:due,issuer_cuit:"20111111112"},{amount:600000.01,due_date:due,issuer_cuit:"30500010912"},{amount:1000,due_date:due,issuer_cuit:""}]) { try { await a.comEcheqUse(cl.id,"x",t,"op-"+Math.random()); out.push("OK") } catch(e) { out.push(e.code) } } return out}''')
                res('PV-E07 VALIDACIÓN DEFINITIVA al registrar (sin pasar por la pantalla): tercero, excedido y emisor vacío RECHAZADOS', srvv == ['ISSUER_NOT_APPROVED', 'OVER_LIMIT', 'ISSUER_REQUIRED'], srvv)
                # ---- PV-E08 Operario de Depósito (escritorio): consulta y simula; no envía ni registra; sin acciones de Administración ----
                await relog(pg, 'operario@okdespacho.demo'); await tab(pg, 'preaprob'); oc = await pg.evaluate(CARDS); co = await abrir(pg, 'TECNOLOGIA DEL NORTE')
                ro = await simular(co, '20111111112', '700000'); obtn = await co.locator('[data-sim-ask], [data-sim-use]').count(); oadm = await pg.locator('#paMargin, label[for="paFile"], [data-pa-sus], [data-pa-ant], [data-cuit-add]').count()
                oav = await pg.evaluate('()=>!!document.querySelector("[data-pa-aviso]")'); await pg.screenshot(path=os.path.join(OUT, '06_operario_deposito_simulador.png'), full_page=True)
                forb = await pg.evaluate('''async()=>{const a=window.OKD_ONLINE.api, out=[]; for (const f of [()=>a.comEcheqSetMargin(5), ()=>a.comEcheqImport("x","s",[],{},true), ()=>a.comEcheqUse("cli-101","x",{amount:1},"op"), ()=>a.comEcheqIssuerSet("cli-101","20111111112",true,"x")]) { try { await f(); out.push("OK") } catch(e) { out.push(String(e.code||e.message)) } } return out}''')
                res('PV-E08 OPERARIO DE DEPÓSITO: ve fichas, aviso, valores, promedio y límite y SIMULA; no ve «Solicitar»/«Registrar» ni acciones de Administración; el servidor rechaza margen, importación, uso y CUIT',
                    len(oc) >= 3 and 'Requiere autorización' in ro and obtn == 0 and oadm == 0 and oav and all(x == 'FORBIDDEN' for x in forb), {'forb': forb, 'obtn': obtn})
                # ---- PV-E09 sin consultas en segundo plano ----
                cA = dict(await pg.evaluate(COUNT)); await pg.wait_for_timeout(45000); cB = dict(await pg.evaluate(COUNT))
                await tab(pg, 'historial'); cC = dict(await pg.evaluate(COUNT)); await pg.wait_for_timeout(30000); cD = dict(await pg.evaluate(COUNT))
                res('PV-E09 SIN consultas recurrentes: 0 en 45 s con la pestaña abierta (ficha desplegada) y 0 en 30 s con otra pestaña', cA == cB and cC == cD, {'abierta': [cA, cB], 'cerrada': [cC, cD]})
                # ---- PV-E12 importación REPETIDA del mismo Excel (Administrador) ----
                await relog(pg, 'admin@okdespacho.demo'); await tab(pg, 'preaprob'); await pg.set_input_files('#paFile', X); await pg.wait_for_selector('[data-pa-preview]', timeout=15000)
                prev2 = await pg.evaluate('()=>Object.fromEntries([...document.querySelectorAll("[data-pa-preview] tr")].map(t=>[t.cells[0].innerText, +t.cells[1].innerText]))'); dis = await pg.evaluate('()=>document.getElementById("paImpOk").disabled')
                await pg.click('#comModal [data-close]'); tn2 = next((c for c in await pg.evaluate(CARDS) if c['n'] == 'TECNOLOGIA DEL NORTE S.A.'), {})
                res('PV-E12 importar OTRA VEZ el mismo Excel: todo duplicado, nada nuevo; promedio y vigencia sin cambios', prev2.get('Registros duplicados') == 6 and prev2.get('Nuevos antecedentes') == 0 and dis and tn2.get('avg') == '$ 500.000,00', prev2)
                # ---- PV-E13 Administración vincula cuentas del mismo titular; cliente con DNI acepta su CUIT de persona ----
                await relog(pg, 'admin@okdespacho.demo'); await tab(pg, 'preaprob'); ca = await abrir(pg, 'TECNOLOGIA DEL NORTE')
                await ca.locator('[data-link-code]').fill('106'); await ca.locator('[data-link-nota]').fill('Mismo titular (ficticio)'); await ca.locator('[data-link-add]').click(); await pg.wait_for_timeout(1200)
                ca = await abrir(pg, 'TECNOLOGIA DEL NORTE'); rl = await simular(ca, '30717780406', '100000'); chips = await ca.locator('.pa-cuits').inner_text()
                await ca.locator('.pa-cuits').scroll_into_view_if_needed(); await pg.screenshot(path=os.path.join(OUT, '08_admin_cuentas_vinculadas.png'))
                cy = await abrir(pg, 'COMERCIAL CUYO'); cyv = await cy.locator('[data-pa-calc]').inner_text(); cyst = next((x for x in await pg.evaluate(CARDS) if x['n'] == 'COMERCIAL CUYO S.R.L.'), {})
                pj = await pg.evaluate("async()=>{const a=window.OKD_ONLINE.api, cl=JSON.parse(localStorage.getItem('okd_online_demo_v2')).com.clients.find(x=>x.razon_social==='PEREZ JUAN'); const d=await a.comEcheqDetail(cl.id); return d.cuits_aprobados}")
                res('PV-E13 CUENTAS VINCULADAS: el CUIT de la otra cuenta se acepta y figura como «cuenta vinculada»; la otra cuenta suma los E-CHEQ al promedio pero conserva SU vigencia (vencida → CONSULTAR); PEREZ JUAN (DNI) muestra «CUIT con DNI»',
                    'Aceptado' in rl and 'cuenta vinculada: COMERCIAL CUYO' in chips and '÷ 3 = $ 500.000,00' in cyv and cyst.get('st') == 'CONSULTAR' and any(c.get('dni') == '30111222' for c in pj), {'rl': rl, 'cyv': cyv, 'pj': pj})
                # ---- PV-E10 transportista ----
                await relog(pg, 'cristian@okdespacho.demo'); tr = await pg.evaluate('async()=>{const a=window.OKD_ONLINE.api, o=[]; for (const f of [()=>a.comEcheqList("", "TODOS", 0, 25), ()=>a.comEcheqDetail("cli-101")]) { try { await f(); o.push("OK") } catch(e) { o.push(String(e.code||e.message)) } } return o}')
                res('PV-E10 TRANSPORTISTA: listado y ficha DENEGADOS', tr == ['FORBIDDEN', 'FORBIDDEN'], tr)
            finally: await b.close()
    except Exception: traceback.print_exc()
    finally: srv.terminate()
    pas = sum(1 for r in R if r[1] == 'PASS'); print(f'TOTAL {pas} PASS / {len(R) - pas} FAIL · esperados {EXPECTED}')
    json.dump(R, open(os.path.join(OUT, 'resultado.json'), 'w'), ensure_ascii=False, indent=1)
    sys.exit(0 if pas == EXPECTED and len(R) == EXPECTED else 1)
asyncio.run(main())
