"""E2E (modo demo, Chromium notebook y Android) · PRE-APROBACIONES E-CHEQ: importación con vista previa, estados por color, suspensión,
antecedentes, historial, aviso en la nueva solicitud de E-CHEQ con uso SIN renovación, permisos y AUSENCIA de consultas en segundo plano.
Datos FICTICIOS (Excel generado con los encabezados reales de Cianbox); sin envíos."""
import asyncio, os, sys, json, datetime, traceback
sys.path.insert(0, os.path.dirname(__file__))
import run_driver_perfiles as dp
from playwright.async_api import async_playwright
import openpyxl
dp.PORT = 4521; R = []; EXPECTED = 9
if len(sys.argv) > 1: dp.DIST = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp/okd_preaprob'
K = 'okd_online_demo_v2'
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:520])); print('..', ' | '.join(R[-1]), flush=True)
OV = '()=>document.documentElement.scrollWidth-document.documentElement.clientWidth'
HOY = (datetime.datetime.utcnow() - datetime.timedelta(hours=3)).date()
def d(n): return HOY - datetime.timedelta(days=n)
def excel(path):
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'Valores'
    ws.append(['Fecha', 'Numero', 'Entidad', 'Monto', 'Fecha Cobro', 'Emitido', 'CUIT', 'Estado', 'Cliente', 'Recibo', 'Fecha', 'Caja', 'No a la orden', 'Electronico', 'Cruzado'])
    def row(cli, rec, dias, num, ele='Si', emisor='EMISOR FICTICIO'):
        ws.append([d(dias + 1), num, 'BANCO FICTICIO S.A.', 250000.0, d(dias - 40), emisor, '20-11111111-2', None, cli, rec, d(dias), 'Caja QA', 'No', ele, 'No'])
    row('TECNOLOGIA DEL NORTE S.A.', 'REC [X] 0001-00000101', 1, 11)
    row('TECNOLOGIA DEL NORTE S.A.', 'REC [X] 0001-00000101', 1, 12)            # mismo recibo, otro cheque
    row('COMERCIAL CUYO S.R.L.', 'REC [X] 0001-00000102', 59, 21, emisor='OTRA PERSONA QUE EMITE')   # emisor distinto del cliente
    row('ELECTRO ANDINO S.A.', 'REC [X] 0001-00000103', 61, 31)
    row('TECNICA INTEGRAL SAS', 'REC [X] 0001-00000104', 10, 41)
    row('PEREZ JUAN', 'REC [X] 0001-00000105', 3, 51, ele='No')                # cheque FÍSICO: no cuenta
    row('CLIENTE INEXISTENTE SA', 'REC [X] 0001-00000106', 2, 61)               # no está en el padrón
    ws.append([None, None, 'Totales', '=SUM(D2:D8)'] + [None] * 11)
    for r in ws.iter_rows(min_row=2):
        for c in (r[0], r[4], r[10]): c.number_format = 'dd-mm-yyyy'
    wb.save(path)
async def sync(src, dst): v = await src.evaluate('()=>localStorage.getItem("%s")' % K); await dst.evaluate('(v)=>localStorage.setItem("%s", v)' % K, v)
async def relog(pg, email):
    await pg.evaluate('async()=>{try{await window.OKD_ONLINE.api.signOut()}catch(e){}}'); await pg.goto(f'http://127.0.0.1:{dp.PORT}/'); await dp.login(pg, email); await pg.wait_for_timeout(1200)
async def tab(pg, v): await pg.evaluate('(v)=>{location.hash="#/autorizaciones?v="+v}', v); await pg.wait_for_selector('#comMain .heading', timeout=15000); await pg.wait_for_timeout(900)
ROWS = '()=>[...document.querySelectorAll("#paList [data-pa-id]")].map(r=>({n:r.querySelector(".pa-cli b").innerText, st:r.querySelector("[data-pa-estado]").dataset.paEstado, cls:r.className, t:r.innerText.replace(/\\s+/g," ")}))'
COUNT = '''()=>{const a=window.OKD_ONLINE.api; if(!a.__paCount){a.__paCount={}; for(const k of Object.keys(Object.getPrototypeOf(a)).concat(Object.keys(a))) if(/^comEcheq/.test(k)&&typeof a[k]==="function"&&!a[k].__w){const f=a[k]; a[k]=function(...x){a.__paCount[k]=(a.__paCount[k]||0)+1; return f.apply(this,x)}; a[k].__w=1;}} return a.__paCount}'''
async def main():
    os.makedirs(OUT, exist_ok=True); X = os.path.join(OUT, 'valores_en_cartera_FICTICIO.xlsx'); excel(X); srv = dp.serve()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
            try:
                nb = await b.new_context(viewport={'width': 1366, 'height': 1000}); pg = await nb.new_page(); pg.on('dialog', lambda dl: asyncio.ensure_future(dl.accept()))
                an = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); q = await an.new_page(); q.on('dialog', lambda dl: asyncio.ensure_future(dl.accept()))
                # ---- PA-E01 Administrador General: importar con VISTA PREVIA ----
                await dp.login(pg, 'admin@okdespacho.demo'); await pg.wait_for_timeout(1200); await tab(pg, 'preaprob')
                adm_btn = await pg.locator('label[for="paFile"]').count()
                await pg.set_input_files('#paFile', X); await pg.wait_for_selector('[data-pa-preview]', timeout=15000); await pg.wait_for_timeout(400)
                prev = await pg.evaluate('()=>Object.fromEntries([...document.querySelectorAll("[data-pa-preview] tr")].map(t=>[t.cells[0].innerText, +t.cells[1].innerText]))')
                modal_txt = await pg.evaluate('()=>document.getElementById("paModal").innerText')
                await pg.screenshot(path=os.path.join(OUT, '01_admin_vista_previa_importacion.png'))
                res('PA-E01 ADMIN: importar valores en cartera muestra VISTA PREVIA (registros, E-CHEQ válidos, físicos excluidos, clientes, nuevos, duplicados, descartados, errores de identificación) antes de guardar',
                    adm_btn == 1 and prev.get('Registros encontrados') == 7 and prev.get('E-CHEQ válidos') == 6 and prev.get('Cheques físicos (excluidos)') == 1 and prev.get('Clientes') == 5
                    and prev.get('Nuevos antecedentes') == 4 and prev.get('Errores de identificación') == 1 and 'CLIENTE INEXISTENTE SA' in modal_txt and 'no figura en el padrón' in modal_txt, prev)
                await pg.click('#paImpOk'); await pg.wait_for_timeout(1200)
                rows = await pg.evaluate(ROWS); by = {r['n']: r for r in rows}
                await pg.screenshot(path=os.path.join(OUT, '02_admin_preaprobaciones_escritorio.png'), full_page=True)
                tn = by.get('TECNOLOGIA DEL NORTE S.A.', {}); cc = by.get('COMERCIAL CUYO S.R.L.', {}); ea = by.get('ELECTRO ANDINO S.A.', {})
                vence = (d(1) + datetime.timedelta(days=60)).strftime('%d/%m/%Y')
                res('PA-E02 listado: APROBADO en VERDE (1 y 59 días), CONSULTAR en NARANJA (61 días y sin antecedentes), con último antecedente, origen, días y vigencia; los más recientes primero; aviso de pendientes',
                    tn.get('st') == 'APROBADO' and 'pa-ok' in tn.get('cls', '') and 'Último E-CHEQ recibido: ' + d(1).strftime('%d/%m/%Y') in tn.get('t', '') and vence in tn.get('t', '') and 'Cianbox' in tn.get('t', '')
                    and cc.get('st') == 'APROBADO' and ea.get('st') == 'CONSULTAR' and 'pa-warn' in ea.get('cls', '') and rows[0]['n'] == 'TECNOLOGIA DEL NORTE S.A.'
                    and await pg.locator('#paPendBtn').count() == 1, [(r['n'], r['st']) for r in rows[:6]])
                # ---- PA-E03 suspender (motivo obligatorio) · antecedentes · historial ----
                cuyo = pg.locator('#paList [data-pa-id]', has_text='COMERCIAL CUYO'); await cuyo.locator('[data-pa-sus]').click(); await pg.wait_for_timeout(300)
                await pg.click('#paSusOk'); await pg.wait_for_timeout(300); sin_motivo = await pg.evaluate('()=>[...document.querySelectorAll("#comToast .toast")].map(t=>t.textContent).join(" | ")')
                await pg.fill('#paWhy', 'Cheque rechazado por el banco (prueba ficticia)'); await pg.click('#paSusOk'); await pg.wait_for_timeout(900)
                cc2 = next((r for r in await pg.evaluate(ROWS) if r['n'] == 'COMERCIAL CUYO S.R.L.'), {})
                await pg.locator('#paList [data-pa-id]', has_text='TECNOLOGIA DEL NORTE').locator('[data-pa-ant]').click(); await pg.wait_for_timeout(900)
                ant = await pg.evaluate('()=>document.getElementById("paModal").innerText'); await pg.screenshot(path=os.path.join(OUT, '03_admin_antecedentes.png'))
                await pg.click('#comModal [data-close]'); await pg.click('#paHist'); await pg.wait_for_timeout(700); his = await pg.evaluate('()=>document.getElementById("paModal").innerText')
                await pg.screenshot(path=os.path.join(OUT, '04_admin_historial.png')); await pg.click('#comModal [data-close]')
                await pg.click('[data-paf="SUSPENDIDO"]'); await pg.wait_for_timeout(700); fs = await pg.evaluate(ROWS)
                await pg.screenshot(path=os.path.join(OUT, '05_admin_filtro_suspendidos.png')); await pg.click('[data-paf="TODOS"]'); await pg.wait_for_timeout(500)
                res('PA-E03 SUSPENDER exige motivo y pasa a ROJO; antecedentes (2 E-CHEQ del mismo recibo) e historial (importación y suspensión); filtro Suspendidos',
                    'motivo' in sin_motivo and cc2.get('st') == 'SUSPENDIDO' and 'pa-bad' in cc2.get('cls', '') and 'Cheque rechazado' in cc2.get('t', '') and ant.count('REC [X] 0001-00000101') == 2
                    and 'Importación' in his and 'Suspensión' in his and len(fs) == 1 and fs[0]['n'] == 'COMERCIAL CUYO S.R.L.', {'cc2': cc2.get('t'), 'fs': len(fs)})
                # ---- PA-E04 sin consultas en segundo plano: 45 s con la subpestaña ABIERTA y 45 s en OTRA subpestaña ----
                await pg.evaluate(COUNT); await pg.wait_for_timeout(45000); c_open = dict(await pg.evaluate(COUNT))
                await tab(pg, 'historial'); c_before = dict(await pg.evaluate(COUNT)); await pg.wait_for_timeout(45000); c_closed = dict(await pg.evaluate(COUNT))
                await tab(pg, 'preaprob'); await pg.fill('#paQ', 'tec'); await pg.wait_for_timeout(120); await pg.fill('#paQ', 'tecn'); await pg.wait_for_timeout(120); await pg.fill('#paQ', 'tecno'); await pg.wait_for_timeout(900)
                c_search = dict(await pg.evaluate(COUNT)); found = await pg.evaluate(ROWS)
                res('PA-E04 SIN consultas recurrentes: 0 consultas en 45 s con la subpestaña abierta y 0 con otra subpestaña; abrir = 1 consulta; tipear «tec→tecn→tecno» rápido = 1 consulta (debounce)',
                    c_open == {} and c_closed == c_before and c_search.get('comEcheqList', 0) - c_before.get('comEcheqList', 0) == 2 and all('TECN' in r['n'] for r in found), {'abierta': c_open, 'cerrada': [c_before, c_closed], 'busqueda': c_search})

                # ---- PA-E05 Comercial (Android): subpestaña, búsqueda, sin acciones de Administración ----
                await q.goto(f'http://127.0.0.1:{dp.PORT}/'); await sync(pg, q); await dp.login(q, 'comercial.montecaseros@okdespacho.demo'); await q.wait_for_selector('#cSearch', timeout=20000); await q.wait_for_timeout(600)
                tabs = await q.evaluate('()=>[...document.querySelectorAll("#comHome [data-tab]")].map(b=>b.dataset.tab)')
                await tab(q, 'preaprob'); await q.wait_for_timeout(500); crows = await q.evaluate(ROWS); ov = await q.evaluate(OV)
                adm_q = await q.locator('label[for="paFile"], [data-pa-sus], [data-pa-ant], #paHist, #paPendBtn').count()
                await q.screenshot(path=os.path.join(OUT, '06_comercial_preaprobaciones_android.png'), full_page=True)
                susp_c = next((r for r in crows if r['n'] == 'COMERCIAL CUYO S.R.L.'), {})
                res('PA-E05 COMERCIAL (Android): ve la subpestaña y los estados (sin importar, suspender, antecedentes ni motivos); sin desborde horizontal',
                    'preaprob' in tabs and len(crows) >= 5 and adm_q == 0 and susp_c.get('st') == 'SUSPENDIDO' and 'Cheque rechazado' not in susp_c.get('t', '') and ov <= 0, {'tabs': tabs, 'ov': ov})
                # ---- PA-E06 nueva solicitud de E-CHEQ: estado automático y uso SIN renovación ----
                await tab(q, 'comercial'); await q.click('[data-type="ECHEQ"]'); await q.wait_for_timeout(500)
                async def pick(nombre, buscar):
                    await q.fill('#cSearch', buscar); await q.wait_for_timeout(900); await q.locator('#cSugg button', has_text=nombre).first.click(); await q.wait_for_timeout(900)
                    return await q.evaluate('()=>{const b=document.querySelector("#cPre [data-pre]"); return b ? {st:b.dataset.pre, t:b.innerText.replace(/\\s+/g," ")} : null}')
                ok = await pick('TECNOLOGIA DEL NORTE', 'TECNOLOGIA')
                due = (HOY + datetime.timedelta(days=10)).isoformat()
                await q.fill('#cOrder', 'PED-QA-1'); await q.fill('#cAmount', '250000'); await q.fill('#cDue', due)
                await q.evaluate('()=>document.getElementById("cPre").scrollIntoView({block:"center"})'); await q.wait_for_timeout(300); await q.screenshot(path=os.path.join(OUT, '07_comercial_solicitud_echeq_aprobado_android.png'), full_page=True)
                await q.click('[data-pre-use]'); await q.wait_for_timeout(1200)
                used = await q.evaluate('()=>(document.querySelector("[data-pre-used]")||{}).innerText||""')
                st_after = await q.evaluate('async(n)=>{const c=JSON.parse(localStorage.getItem("okd_online_demo_v2")).com.clients.find(x=>x.razon_social===n); return await window.OKD_ONLINE.api.comEcheqStatus(c.id)}', 'TECNOLOGIA DEL NORTE S.A.')
                reqs = await q.evaluate('()=>JSON.parse(localStorage.getItem("okd_online_demo_v2")).com.requests.length')
                cons = await pick('PEREZ JUAN', 'PEREZ'); susp = await pick('COMERCIAL CUYO', 'COMERCIAL CUYO')
                await q.locator('#cPre').scroll_into_view_if_needed(); await q.wait_for_timeout(300); await q.screenshot(path=os.path.join(OUT, '08_comercial_solicitud_echeq_suspendido_android.png'), full_page=True)
                res('PA-E06 NUEVA SOLICITUD DE E-CHEQ: al elegir el cliente se ve APROBADO / CONSULTAR / SUSPENDIDO; «Registrar uso» NO crea otra solicitud y NO renueva el vencimiento',
                    ok and ok['st'] == 'APROBADO' and vence in ok['t'] and 'Registrado' in used.title() and vence in used and st_after['valid_until'] == (d(1) + datetime.timedelta(days=60)).isoformat()
                    and reqs == 0 and cons and cons['st'] == 'CONSULTAR' and susp and susp['st'] == 'SUSPENDIDO', {'ok': ok, 'used': used, 'cons': cons, 'susp': susp})
                # ---- PA-E07 Despacho (escritorio): consulta; NO modifica (ni por la interfaz ni llamando a la API) ----
                await relog(pg, 'operario@okdespacho.demo'); await tab(pg, 'preaprob'); drows = await pg.evaluate(ROWS)
                dadm = await pg.locator('label[for="paFile"], [data-pa-sus], [data-pa-ant], #paHist').count()
                forb = await pg.evaluate('''async()=>{const a=window.OKD_ONLINE.api, out=[]; for (const f of [()=>a.comEcheqImport("x","s",[],{},true), ()=>a.comEcheqSuspend("cli-101",true,"x"), ()=>a.comEcheqHistory(0,25), ()=>a.comEcheqClient("cli-101"), ()=>a.comEcheqUse("cli-101","x",{amount:1},"op")]) { try { await f(); out.push("OK") } catch(e) { out.push(String(e.code||e.message)) } } return out}''')
                await pg.screenshot(path=os.path.join(OUT, '09_despacho_preaprobaciones.png'), full_page=True)
                res('PA-E07 DESPACHO (Operario de Depósito, com.track): consulta estados; sin botones de Administración; importar, suspender, historial, antecedentes y uso RECHAZADOS', len(drows) >= 5 and dadm == 0 and all(x == 'FORBIDDEN' for x in forb), forb)
                # ---- PA-E08 usuario sin permisos (transportista): sin subpestaña ni acceso ----
                await relog(pg, 'cristian@okdespacho.demo'); tr = await pg.evaluate('async()=>{try{await window.OKD_ONLINE.api.comEcheqList("", "TODOS", 0, 25); return "OK"}catch(e){return String(e.code||e.message)}}')
                res('PA-E08 TRANSPORTISTA (sin permisos del módulo): la consulta se rechaza', tr == 'FORBIDDEN', tr)
                # ---- PA-E09 importación repetida del mismo Excel (Administrador) ----
                await relog(pg, 'admin@okdespacho.demo'); await tab(pg, 'preaprob'); await pg.set_input_files('#paFile', X); await pg.wait_for_selector('[data-pa-preview]', timeout=15000)
                prev2 = await pg.evaluate('()=>Object.fromEntries([...document.querySelectorAll("[data-pa-preview] tr")].map(t=>[t.cells[0].innerText, +t.cells[1].innerText]))')
                dis = await pg.evaluate('()=>document.getElementById("paImpOk").disabled')
                res('PA-E09 importar OTRA VEZ el mismo Excel: todo duplicado, nada nuevo para guardar', prev2.get('Registros duplicados') == 6 and prev2.get('Nuevos antecedentes') == 0 and dis, prev2)
            finally: await b.close()
    except Exception: traceback.print_exc()
    finally: srv.terminate()
    pas = sum(1 for r in R if r[1] == 'PASS'); print(f'TOTAL {pas} PASS / {len(R) - pas} FAIL · esperados {EXPECTED}')
    json.dump(R, open(os.path.join(OUT, 'resultado.json'), 'w'), ensure_ascii=False, indent=1)
    sys.exit(0 if pas == EXPECTED and len(R) == EXPECTED else 1)
asyncio.run(main())
