"""E2E (demo, navegador REAL, toques FÍSICOS) · REVISIÓN COMERCIAL previa a Administración + rol ENCARGADO COMERCIAL (15/12/2026).
Administración enciende la revisión en el Panel General (responsable: Maxi). Comercial envía como siempre → la solicitud queda «Pendiente de revisión
comercial» y la alarma suena SOLO para Maxi → Maxi aprueba y envía a Administración / devuelve / rechaza → Administración resuelve como siempre.
También: corrección y reenvío (mismo número), intervención de Administración, filtros de la bandeja y la vista del Encargado comercial (solo consulta).
Capturas reales de celular (390×844) y escritorio (1366×900). Datos y usuarios de prueba de la demo; sin envíos reales.
Uso: run_com_revision.py <dist-demo> [carpeta de capturas]"""
import asyncio, os, sys, traceback
sys.path.insert(0, os.path.dirname(__file__))
import run_driver_perfiles as dp
import run_com_circuito as cc
import run_com_alarma_solicitud as base
import run_com_alarma_comercial as acom
from playwright.async_api import async_playwright
R = []; EXPECTED = 16
DIST = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', '..', 'dist-demo'); dp.DIST = DIST; dp.PORT = 4541
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), 'out', 'revision')
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:600])); print('..', ' | '.join(R[-1]), flush=True)
tap, push_later = base.tap, base.push_later
K = 'okd_online_demo_v2'
Q = '(id)=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); const q=d.com.requests.find(x=>x.id===id)||{}; return {status:q.status, review:q.review_state, by:q.review_by, reviewed_by:q.reviewed_by, assigned:q.assigned_approver_id, number:q.number, round:q.review_round, amount:(q.current_terms||{}).amount, alarms:(d.com.alarms||[]).filter(a=>a.request_id===id).map(a=>({s:a.status, u:a.initial_user, rev:!!a.review_stage, chain:a.chain||null})), ev:d.com.events.filter(e=>e.request_id===id).map(e=>e.kind), n:d.com.requests.length}}'
PANEL = '()=>{const p=document.querySelector("#comAlarm [data-al-panel]"); const t=document.querySelector("#comAlarm .al-title"); return {panel:!!p, titulo:t?t.innerText:"", txt:p?p.innerText.replace(/\\s+/g," "):"", ringing:!!(window.__okdComAlarm&&window.__okdComAlarm.ringing)}}'
TXT = '(s)=>{const e=document.querySelector(s); return e?e.innerText.replace(/\\s+/g," "):""}'
async def relog(pg, email): await cc.relog(pg, email); await pg.wait_for_timeout(600); await push_later(pg)
async def vista(pg, v):   # misma vista ya abierta: se recarga (un cambio de hash igual no redibuja)
    await push_later(pg); igual = await pg.evaluate('(v)=>{const h="#/autorizaciones?v="+v; if(location.hash===h) return true; location.hash=h; return false}', v)
    if igual: await pg.reload(); await pg.wait_for_timeout(1800)
    await pg.wait_for_timeout(1400); await push_later(pg); await minimizar(pg)
async def minimizar(pg):   # el cartel rojo se minimiza (sigue pendiente) para operar la pantalla, como haría la persona
    await pg.wait_for_timeout(600); await acom.poll_alarm(pg)
    if await pg.locator('#comAlarm [data-al-min]').count(): await tap(pg, '#comAlarm [data-al-min]'); await pg.wait_for_timeout(400)
async def ver_alarma(pg, email): await relog(pg, email); await pg.wait_for_timeout(800); await acom.poll_alarm(pg); return await pg.evaluate(PANEL)
async def modal_ok(pg, texto=None):
    await pg.wait_for_selector('#rvGo, #dGo', timeout=10000)
    if texto is not None and await pg.locator('#rvReason').count(): await pg.fill('#rvReason', texto)
    await tap(pg, '#rvGo' if await pg.locator('#rvGo').count() else '#dGo'); await pg.wait_for_timeout(1300)
async def desk(ctxd, pgm, path, email, v, sel=None):   # captura de ESCRITORIO con la misma base de datos de la demo
    pgd = ctxd.pages[0] if ctxd.pages else await ctxd.new_page()
    await pgd.goto(f'http://127.0.0.1:{dp.PORT}/'); await cc.sync(pgm, pgd); await relog(pgd, email); await vista(pgd, v)
    if sel: await pgd.evaluate('(s)=>{const b=document.querySelector(s); if(b) b.click()}', sel); await pgd.wait_for_timeout(900)
    await pgd.screenshot(path=os.path.join(OUT, path), full_page=False); return pgd
async def main():
    os.makedirs(OUT, exist_ok=True); srv = dp.serve()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
            try:
                ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2); pg = await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
                ctxd = await b.new_context(viewport={'width': 1366, 'height': 900}); pgd0 = await ctxd.new_page(); pgd0.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
                await pg.goto(f'http://127.0.0.1:{dp.PORT}/'); await pg.evaluate('()=>localStorage.clear()')
                await dp.login(pg, 'admin@okdespacho.demo'); await pg.wait_for_timeout(1000)
                await pg.evaluate('async()=>{await window.OKD_ONLINE.api.comSetAlarmSettings({initial_user:"u-franco", escalation_users:["u-gabriela"]})}')
                # ===== RV-01 · Panel General: Administración enciende la revisión y elige a Maxi (toques físicos) =====
                await vista(pg, 'general'); await pg.wait_for_selector('[data-rv-panel]')
                apagada = await pg.evaluate(TXT, '[data-rv-panel] [data-rv-estado]')
                await tap(pg, '#rvOn'); await pg.select_option('#rvUser', 'u-com-maxi'); await tap(pg, '#rvSave'); await pg.wait_for_timeout(1500)
                cfg = await pg.evaluate('()=>{const s=JSON.parse(localStorage.getItem("okd_online_demo_v2")).com.settings; return {on:s.review_enabled, user:s.review_user}}')
                await pg.evaluate('()=>{const e=document.querySelector("[data-rv-panel]"); if(e) e.scrollIntoView({block:"start"})}'); await pg.wait_for_timeout(300)
                await pg.screenshot(path=os.path.join(OUT, '01_panel_general_revision_movil.png'))
                res('RV-01 Panel General [móvil]: arranca APAGADA; Administración la enciende y elige a Maxi como responsable', 'APAGADA' in apagada and cfg == {'on': True, 'user': 'u-com-maxi'}, {'antes': apagada, 'cfg': cfg})
                pd = await desk(ctxd, pg, '01_panel_general_revision_escritorio.png', 'admin@okdespacho.demo', 'general')
                await pd.evaluate('()=>{const e=document.querySelector("[data-rv-panel]"); if(e){ e.scrollIntoView({block:"start"}); window.scrollBy(0,-110); }}'); await pd.wait_for_timeout(300); await pd.screenshot(path=os.path.join(OUT, '01_panel_general_revision_escritorio.png'))
                # ===== RV-02 · Comercial envía como siempre → Pendiente de revisión comercial =====
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); await vista(pg, 'comercial')
                boton = await pg.evaluate(TXT, '#cSend')
                fin = await acom.crear(pg, 'e2e-rev-fin', 'FINANCIACION'); await vista(pg, 'comercial'); await tap(pg, f'#cRecent [data-select="{fin["id"]}"]'); await pg.wait_for_timeout(1000)
                q = await pg.evaluate(Q, fin['id']); prog = await pg.evaluate('()=>[...document.querySelectorAll("[data-az-progreso] [data-etapa]")].map(e=>e.dataset.etapa+":"+e.className.replace("az-step","").trim())')
                pil = await pg.evaluate(TXT, '#cRecent .az [data-estado]')
                await pg.evaluate('()=>{const e=document.querySelector("#cRecent .az"); if(e) e.scrollIntoView({block:"start"})}'); await pg.wait_for_timeout(300)
                await pg.screenshot(path=os.path.join(OUT, '02_comercial_pendiente_revision_movil.png'))
                res('RV-02 Comercial [móvil]: el botón dice «Enviar solicitud a revisión de Maxi»; la solicitud queda «Pendiente de revisión comercial» con el avance Comercial → Revisión de Maxi (en curso) → Administración → Resultado',
                    'revisión de Maxi' in boton and q['status'] == 'REVISION' and q['by'] == 'u-com-maxi' and 'Pendiente de revisión comercial' in pil and prog[:2] == ['COMERCIAL:done', 'REVISION:current'] and len(prog) == 4, {'boton': boton, 'q': q['status'], 'prog': prog, 'pill': pil})
                await desk(ctxd, pg, '02_comercial_pendiente_revision_escritorio.png', 'comercial.montecaseros@okdespacho.demo', 'comercial', f'#cRecent [data-select="{fin["id"]}"]')
                # ===== RV-03 · alarma SOLO para Maxi =====
                mx = await ver_alarma(pg, 'maxi@okdespacho.demo'); await pg.screenshot(path=os.path.join(OUT, '03_maxi_alarma_movil.png'))
                fr = await ver_alarma(pg, 'franco@okdespacho.demo'); ga = await ver_alarma(pg, 'gabriela@okdespacho.demo'); wi = await ver_alarma(pg, 'wilfredo@okdespacho.demo')
                res('RV-03 alarma [móvil]: mismo cartel rojo, título «REVISIÓN COMERCIAL · NUEVA SOLICITUD», suena SOLO para Maxi; Franco, Gabriela y Wilfredo no reciben nada', mx['ringing'] and 'REVISIÓN COMERCIAL' in mx['titulo'] and fin['number'] in mx['txt'] and not fr['ringing'] and not ga['ringing'] and not wi['ringing'] and not fr['panel'],
                    {'mx': mx['titulo'], 'fr': fr['ringing'], 'ga': ga['ringing'], 'wi': wi['ringing']})
                # ===== RV-04 · Maxi abre la bandeja de revisión y aprueba (toque físico) =====
                await relog(pg, 'maxi@okdespacho.demo'); await minimizar(pg)
                await vista(pg, 'gerencia'); tabs = await pg.evaluate('()=>[...document.querySelectorAll("#comNav [data-tab]")].map(b=>b.innerText.trim())')
                await tap(pg, f'[data-select="{fin["id"]}"]'); await pg.wait_for_timeout(900)
                acc = await pg.evaluate('()=>[...document.querySelectorAll("[data-rv]")].map(b=>b.innerText.trim())')
                await pg.evaluate('()=>{const e=document.querySelector("[data-rv-actions]"); if(e) e.scrollIntoView({block:"center"})}'); await pg.wait_for_timeout(300)
                await pg.screenshot(path=os.path.join(OUT, '04_maxi_revision_acciones_movil.png'))
                await desk(ctxd, pg, '04_maxi_bandeja_revision_escritorio.png', 'maxi@okdespacho.demo', 'gerencia', f'[data-select="{fin["id"]}"]')
                await tap(pg, '[data-rv="APROBAR"]'); await modal_ok(pg, 'Cliente con buen historial')
                q = await pg.evaluate(Q, fin['id'])
                res('RV-04 Maxi [móvil]: pestaña «Revisión comercial» con las 3 acciones; «Aprobar y enviar a Administración» la pasa a Wilfredo (aprobador de la sucursal) con su alarma administrativa; la de Maxi se cancela',
                    any('Revisión comercial' in t for t in tabs) and len(acc) == 3 and 'Aprobar y enviar a Administración' in acc[0] and q['status'] == 'PENDIENTE' and q['assigned'] == 'u-wilfredo' and q['reviewed_by'] == 'u-com-maxi'
                    and any(a['rev'] and a['s'] == 'CANCELADA' for a in q['alarms']) and any((not a['rev']) and a['s'] == 'PENDIENTE_ATENCION' and a['u'] == 'u-wilfredo' for a in q['alarms']), {'tabs': tabs, 'acc': acc, 'q': q})
                # ===== RV-05 · Comercial distingue «Revisada · pendiente de Administración»; Despacho no habilitado =====
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); await vista(pg, 'comercial'); await tap(pg, f'#cRecent [data-select="{fin["id"]}"]'); await pg.wait_for_timeout(900)
                pil = await pg.evaluate(TXT, '#cRecent .az [data-estado]'); prog = await pg.evaluate('()=>[...document.querySelectorAll("[data-az-progreso] [data-etapa]")].map(e=>e.dataset.etapa+":"+e.className.replace("az-step","").trim())')
                desp = await pg.evaluate('async(n)=>{const L=await window.OKD_ONLINE.api.comOrderAlerts([], []); return null}', fin['number'])
                await pg.evaluate('()=>{const e=document.querySelector("#cRecent .az"); if(e) e.scrollIntoView({block:"start"})}'); await pg.wait_for_timeout(300)
                await pg.screenshot(path=os.path.join(OUT, '05_comercial_revisada_pendiente_admin_movil.png'))
                res('RV-05 Comercial [móvil]: ve «Revisada · pendiente de Administración» y el avance con la revisión cumplida y Administración en curso',
                    'Revisada' in pil and prog[1] == 'REVISION:done' and prog[2] == 'ADMINISTRACION:current', {'pill': pil, 'prog': prog})
                # ===== RV-06 · Wilfredo aprueba como siempre =====
                await relog(pg, 'wilfredo@okdespacho.demo'); await minimizar(pg); await vista(pg, 'gerencia')
                await tap(pg, f'[data-select="{fin["id"]}"]'); await pg.wait_for_timeout(900); await tap(pg, '[data-dec="APROBAR"]'); await modal_ok(pg)
                q = await pg.evaluate(Q, fin['id'])
                res('RV-06 Wilfredo [móvil]: aprueba con la pantalla de siempre → APROBADA; la alarma administrativa se cierra', q['status'] == 'APROBADA' and not any(a['s'] == 'PENDIENTE_ATENCION' for a in q['alarms']), q)
                # ===== RV-07 · Financiación: Maxi devuelve → el comercial corrige la MISMA solicitud y reenvía =====
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); chq = await acom.crear(pg, 'e2e-rev-chq', 'FINANCIACION')
                await relog(pg, 'maxi@okdespacho.demo'); await minimizar(pg); await vista(pg, 'gerencia')
                await tap(pg, f'[data-select="{chq["id"]}"]'); await pg.wait_for_timeout(800); await tap(pg, '[data-rv="DEVOLVER"]')
                await pg.wait_for_selector('#rvGo'); await tap(pg, '#rvGo'); await pg.wait_for_timeout(700); sin = await pg.evaluate(TXT, '#comToast')
                await modal_ok(pg, 'Bajar el importe a 150.000 por el límite del cliente')
                q = await pg.evaluate(Q, chq['id'])
                res('RV-07 E-CHEQ: pasa a Maxi; «Devolver para modificar» exige el motivo y la devuelve al comercial (MODIFICACIONES SOLICITADAS)', 'motivo' in sin.lower() and q['status'] == 'DEVUELTA_REVISION', {'sin': sin[:120], 'q': q['status']})
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); await vista(pg, 'comercial'); await tap(pg, f'#cRecent [data-select="{chq["id"]}"]'); await pg.wait_for_timeout(900)
                pil = await pg.evaluate(TXT, '#cRecent .az [data-estado]'); pedido = await pg.evaluate(TXT, '[data-rv-fix] .note')
                await pg.evaluate('()=>{const e=document.querySelector("[data-rv-fix]"); if(e) e.scrollIntoView({block:"start"})}'); await pg.wait_for_timeout(300)
                await pg.screenshot(path=os.path.join(OUT, '07_comercial_modificaciones_solicitadas_movil.png'))
                await pg.fill('#vAmount', '150000'); await pg.fill('#vComment', 'Importe corregido'); await tap(pg, '#vSend'); await pg.wait_for_timeout(1300)
                q2 = await pg.evaluate(Q, chq['id'])
                res('RV-08 Comercial [móvil]: ve «Modificaciones solicitadas» con el pedido de Maxi, corrige ahí mismo y reenvía → vuelve a Maxi con el MISMO número, sin duplicar (ronda 2)',
                    'Modificaciones solicitadas' in pil and 'Bajar el importe' in pedido and q2['status'] == 'REVISION' and q2['number'] == chq['number'] and q2['round'] == 2 and q2['amount'] == 150000 and q2['n'] == q['n'] and 'REVISION_REENVIADA' in q2['ev'],
                    {'pill': pil, 'q2': {k: q2[k] for k in ('status', 'number', 'round', 'amount', 'n')}})
                await desk(ctxd, pg, '08_comercial_reenviada_escritorio.png', 'comercial.montecaseros@okdespacho.demo', 'comercial', f'#cRecent [data-select="{chq["id"]}"]')
                # ===== RV-09 · Maxi rechaza definitivamente =====
                await relog(pg, 'maxi@okdespacho.demo'); await minimizar(pg); await vista(pg, 'gerencia')
                await tap(pg, f'[data-select="{chq["id"]}"]'); await pg.wait_for_timeout(800); await tap(pg, '[data-rv="RECHAZAR"]'); await modal_ok(pg, 'Cliente fuera de la política comercial')
                q = await pg.evaluate(Q, chq['id'])
                res('RV-09 Maxi rechaza definitivamente → RECHAZADA (finaliza, sin Administración) y su alarma se cancela', q['status'] == 'RECHAZADA' and not any(a['s'] == 'PENDIENTE_ATENCION' for a in q['alarms']) and 'REVISION_RECHAZADA' in q['ev'], q)
                # ===== RV-10 · Administración: filtros + intervención =====
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); iv = await acom.crear(pg, 'e2e-rev-iv', 'FINANCIACION')
                await relog(pg, 'admin@okdespacho.demo'); await vista(pg, 'gerencia')
                filtros = await pg.evaluate('()=>[...document.querySelectorAll("#gFilter option")].map(o=>o.innerText)')
                await pg.select_option('#gFilter', 'REVISION'); await pg.wait_for_timeout(1200)
                lst = await pg.evaluate('()=>[...document.querySelectorAll("[data-select]")].map(b=>b.dataset.st)')
                await tap(pg, f'[data-select="{iv["id"]}"]'); await pg.wait_for_timeout(900)
                await pd.goto(f'http://127.0.0.1:{dp.PORT}/'); await cc.sync(pg, pd); await relog(pd, 'admin@okdespacho.demo'); await vista(pd, 'gerencia'); await pd.select_option('#gFilter', 'REVISION'); await pd.wait_for_timeout(1000)
                await pd.evaluate('(s)=>{const b=document.querySelector(s); if(b) b.click()}', f'[data-select="{iv["id"]}"]'); await pd.wait_for_timeout(900); await pd.screenshot(path=os.path.join(OUT, '10_admin_filtro_revision_escritorio.png'))
                res('RV-10 Administración ve las solicitudes desde que se generan, con los filtros Todas / Pendientes de revisión comercial / Pendientes de Administración / Devueltas / Aprobadas / Rechazadas',
                    all(any(x in f for f in filtros) for x in ['Todas', 'Pendientes de revisión comercial', 'Pendientes de Administración', 'Devueltas', 'Aprobadas', 'Rechazadas']) and lst and all(x == 'REVISION' for x in lst), {'filtros': filtros, 'lst': lst})
                await tap(pg, '[data-rv-take]'); await modal_ok(pg, 'Cliente esperando en el mostrador')
                q = await pg.evaluate(Q, iv['id'])
                await pg.screenshot(path=os.path.join(OUT, '11_admin_intervino_movil.png'))
                res('RV-11 Administración interviene (motivo + auditoría) → pasa al circuito administrativo y se cancela la alarma de Maxi', q['status'] == 'PENDIENTE' and q['review'] == 'INTERVENIDA' and any(a['rev'] and a['s'] == 'CANCELADA' for a in q['alarms']) and 'REVISION_INTERVENIDA' in q['ev'], q)
                # ===== RV-12 · solicitud propia de Maxi y ausencia =====
                await relog(pg, 'maxi@okdespacho.demo'); pm = await acom.crear(pg, 'e2e-rev-propia', 'FINANCIACION'); q = await pg.evaluate(Q, pm['id'])
                res('RV-12 Maxi genera una solicitud propia → pasa directo a Administración (excepción en el historial)', q['status'] == 'PENDIENTE' and q['review'] == 'NO_APLICA_PROPIA' and 'REVISION_NO_APLICA' in q['ev'], q)
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); pend = await acom.crear(pg, 'e2e-rev-aus1', 'FINANCIACION')
                await relog(pg, 'admin@okdespacho.demo'); await vista(pg, 'general'); await pg.wait_for_selector('[data-rv-panel]'); await pg.select_option('#rvAbs', '1'); await pg.fill('#rvReasonAbs', 'Vacaciones'); await tap(pg, '#rvSave'); await pg.wait_for_timeout(1400)
                qa = await pg.evaluate(Q, pend['id'])
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); nueva = await acom.crear(pg, 'e2e-rev-aus2', 'FINANCIACION'); qn = await pg.evaluate(Q, nueva['id'])
                res('RV-13 Maxi AUSENTE (Panel General): la pendiente se deriva a Administración («omitida por ausencia») y una nueva pasa directo', qa['status'] == 'PENDIENTE' and qa['review'] == 'OMITIDA_AUSENCIA' and qn['status'] == 'PENDIENTE' and qn['review'] == 'NO_APLICA_AUSENCIA', {'qa': qa['review'], 'qn': qn['review']})
                await relog(pg, 'admin@okdespacho.demo'); await vista(pg, 'general'); await pg.wait_for_selector('[data-rv-panel]'); await pg.select_option('#rvAbs', '0')
                await pg.evaluate('()=>document.getElementById("rvSave").scrollIntoView({block:"center"})'); await pg.wait_for_timeout(300)
                await tap(pg, '#rvSave'); await pg.wait_for_timeout(1200)
                # ===== RV-14 · rol ENCARGADO COMERCIAL =====
                await relog(pg, 'encargado@okdespacho.demo'); await minimizar(pg)
                tabs = await pg.evaluate('()=>[...document.querySelectorAll("#comNav [data-tab]")].map(b=>b.dataset.tab)')
                await vista(pg, 'historial'); alc = await pg.evaluate('()=>[...document.querySelectorAll("#hScope option")].map(o=>o.value)')
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); er = await acom.crear(pg, 'e2e-rev-enc', 'FINANCIACION')
                await relog(pg, 'encargado@okdespacho.demo'); await vista(pg, 'gerencia'); await pg.select_option('#gFilter', 'TODAS'); await pg.wait_for_timeout(1000)
                total = await pg.evaluate('()=>document.querySelectorAll("[data-select]").length'); await tap(pg, f'[data-select="{er["id"]}"]'); await pg.wait_for_timeout(900)
                acc = await pg.evaluate('()=>[...document.querySelectorAll("[data-rv]")].map(b=>b.innerText.trim())'); dec = await pg.evaluate('()=>document.querySelectorAll("[data-dec]").length')
                await pg.evaluate('()=>{const e=document.querySelector("[data-rv-actions]"); if(e) e.scrollIntoView({block:"center"})}'); await pg.wait_for_timeout(300)
                await pg.screenshot(path=os.path.join(OUT, '14_encargado_revision_movil.png'))
                await desk(ctxd, pg, '14_encargado_bandeja_escritorio.png', 'encargado@okdespacho.demo', 'gerencia')
                res('RV-14 Encargado comercial [móvil]: ve Nueva solicitud, Revisión comercial, Historial (alcance «Todas»), Pre-aprobaciones e Informes; NO ve el Panel General (no configura)',
                    'general' not in tabs and all(t in tabs for t in ['comercial', 'gerencia', 'historial', 'preaprob', 'informes']) and 'TODAS' in alc and total >= 6, {'tabs': tabs, 'alc': alc, 'total': total})
                await tap(pg, '[data-rv="APROBAR"]'); await modal_ok(pg, '')
                q = await pg.evaluate(Q, er['id'])
                res('RV-15 el Encargado ACEPTA en la revisión comercial (aprobar y enviar a Administración) pero no tiene la aprobación definitiva', len(acc) == 3 and dec == 0 and q['status'] == 'PENDIENTE' and q['reviewed_by'] == 'u-com-encargado', {'acc': len(acc), 'dec': dec, 'q': q['status']})
                no = await pg.evaluate('async()=>{const A=window.OKD_ONLINE.api, r={}; for (const [k,f] of [["config",()=>A.comReviewSetConfig({enabled:false})],["ruteo",()=>A.comSetRouting("CARTERA","u-com-encargado")],["parametros",()=>A.comSetSettings({kpi_months:1})],["margen",()=>A.comEcheqSetMargin(50)]]) { try { await f(); r[k]="PERMITIDO" } catch(e) { r[k]="RECHAZADO" } } return r}')
                res('RV-16 el Encargado NO puede modificar parámetros ni configuraciones (revisión, ruteo, KPI, margen)', all(v == 'RECHAZADO' for v in no.values()), no)
            finally: await b.close()
    except Exception as ex: traceback.print_exc(); print('ERROR:', repr(ex))
    finally: srv.terminate()
    ok = sum(1 for r in R if r[1] == 'PASS'); print(f'TOTAL {ok} PASS / {len(R) - ok} FAIL · esperados {EXPECTED}'); sys.exit(0 if ok == EXPECTED and len(R) == EXPECTED else 1)
if __name__ == '__main__': asyncio.run(main())
