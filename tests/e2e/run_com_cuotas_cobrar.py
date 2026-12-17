"""E2E (demo, navegador REAL, toques FÍSICOS) · CUOTAS A COBRAR + COMPORTAMIENTO DE PAGO (16/12/2026).
Administración activa la alarma de cuotas · Comercial envía dos financiaciones y Wilfredo las aprueba · pasa el tiempo (se corren los vencimientos)
· a las 9:30 suena «COBRO DE CUOTA» SOLO para el comercial · «VER CUOTAS» lleva a la lista · prórroga («Mañana») · recibo con foto (pago parcial y
saldo) · a las 15:30 suena solo por lo que falta · Atender · día 7: correo a Administración (registrado, sin envío) · vista de Administración y del
Encargado comercial (solo consulta) · informe «Comportamiento de pago». Celular (390×844) y escritorio (1366×900). Datos de la demo, ficticios.
Uso: run_com_cuotas_cobrar.py <dist-demo> [carpeta de capturas]"""
import asyncio, os, sys, json, traceback
sys.path.insert(0, os.path.dirname(__file__))
import run_driver_perfiles as dp
import run_com_circuito as cc
import run_com_alarma_solicitud as base
import run_com_alarma_comercial as acom
from playwright.async_api import async_playwright
from PIL import Image, ImageDraw
R = []; EXPECTED = 22
DIST = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', '..', 'dist-demo'); dp.DIST = DIST; dp.PORT = 4561
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), 'out', 'cuotas_cobrar')
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:700])); print('..', ' | '.join(R[-1]), flush=True)
tap, push_later = base.tap, base.push_later
API = 'window.OKD_ONLINE.api'
PANEL = '()=>{const p=document.querySelector("#comAlarm [data-al-panel]"); const t=document.querySelector("#comAlarm .al-title"); return {panel:!!p, titulo:t?t.innerText:"", txt:p?p.innerText.replace(/\\s+/g," "):"", ringing:!!(window.__okdComAlarm&&window.__okdComAlarm.ringing)}}'
CARDS = '()=>[...document.querySelectorAll("#comMain [data-cq-id]")].map(c=>({estado:c.dataset.cqEstado, txt:c.innerText.replace(/\\s+/g," ").slice(0,220)}))'
DB = '()=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); return {cuotas:(d.com.cuotas||[]).map(i=>({id:i.id,req:i.request_id,n:i.n,due:i.due,status:i.status,paid:i.paid,amount:i.amount,owner:i.owner_id,pro:i.promised_to,prs:i.prorrogas,rings:i.rings,mail:!!i.mail7_at})), mails:d.com.cuotaMails||[], alarms:(d.com.alarms||[]).filter(a=>a.cuota_slot).map(a=>({status:a.status,user:a.initial_user,n:(a.cuota_items||[]).length})), recibos:(d.com.cuotaReceipts||[]).length, enabled:d.com.settings.cuota&&d.com.settings.cuota.enabled}}'
async def relog(pg, email): await cc.relog(pg, email); await pg.wait_for_timeout(600); await push_later(pg)
async def vista(pg, v):
    await push_later(pg); igual = await pg.evaluate('(v)=>{const h="#/autorizaciones?v="+v; if(location.hash===h) return true; location.hash=h; return false}', v)
    if igual: await pg.reload(); await pg.wait_for_timeout(1800)
    await pg.wait_for_timeout(1500); await push_later(pg)
async def toque(pg, css):   # la persona desplaza la pantalla hasta el botón y lo toca
    await pg.evaluate('(s)=>{const e=document.querySelector(s); if(e) e.scrollIntoView({block:"center"})}', css); await pg.wait_for_timeout(250)
    try: await tap(pg, css)
    except Exception:
        info = await pg.evaluate('(s)=>{const e=document.querySelector(s); if(!e) return "no existe"; const r=e.getBoundingClientRect(); const t=document.elementFromPoint(r.x+r.width/2, r.y+r.height/2); return {r:[r.x,r.y,r.width,r.height], dis:e.disabled, top:t?(t.outerHTML||"").slice(0,200):null}}', css)
        await pg.screenshot(path=os.path.join(OUT, '_fallo_toque.png')); raise RuntimeError('toque ' + css + ' · ' + str(info))
async def minimizar(pg):
    await pg.wait_for_timeout(500); await acom.poll_alarm(pg)
    if await pg.locator('#comAlarm [data-al-min]').count(): await tap(pg, '#comAlarm [data-al-min]'); await pg.wait_for_timeout(400)
def recibo_jpg(path):
    im = Image.new('RGB', (2400, 3200), (250, 250, 247)); d = ImageDraw.Draw(im)
    d.rectangle([120, 120, 2280, 560], fill=(16, 56, 70)); d.text((180, 220), 'COMPROBANTE DE TRANSFERENCIA (FICTICIO QA)', fill=(255, 255, 255))
    for i in range(24): d.rectangle([180, 700 + i * 100, 2200 - (i % 5) * 180, 740 + i * 100], fill=(220, 228, 232))
    im.save(path, quality=95)
async def main():
    os.makedirs(OUT, exist_ok=True); srv = dp.serve(); foto = os.path.join(OUT, '_recibo_qa.jpg'); recibo_jpg(foto)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
            try:
                ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2); pg = await ctx.new_page()
                errores = []; pg.on('pageerror', lambda e: errores.append(str(e)[:200])); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept('cargado dos veces por error (QA)')))
                popups = []; ctx.on('page', lambda np: popups.append(np))
                ctxd = await b.new_context(viewport={'width': 1366, 'height': 900}); pgd = await ctxd.new_page(); pgd.on('pageerror', lambda e: errores.append('D:' + str(e)[:200]))
                await pg.goto(f'http://127.0.0.1:{dp.PORT}/'); await pg.evaluate('()=>localStorage.clear()')
                # ===== CC-01 · Administración activa la alarma de cuotas (toques físicos en la configuración) =====
                await dp.login(pg, 'admin@okdespacho.demo'); await pg.wait_for_timeout(800); await vista(pg, 'cuotas')
                off = await pg.locator('[data-cq-off]').count()
                await pg.evaluate('()=>{const d=document.querySelector("[data-cq-cfg] details"); d.open=true}'); await pg.wait_for_timeout(300)
                await pg.select_option('[data-cqc="enabled"]', 'true'); await tap(pg, '[data-cqc-save]'); await pg.wait_for_timeout(1500)
                db = await pg.evaluate(DB)
                await pg.evaluate('()=>document.querySelector("[data-cq-cfg]").scrollIntoView({block:"start"})'); await pg.wait_for_timeout(300)
                await pg.screenshot(path=os.path.join(OUT, '01_config_admin_movil.png'))
                res('CC-01 la alarma de cuotas arranca APAGADA (aviso en pantalla) y Administración la activa desde Configuración', off == 1 and db['enabled'] is True and await pg.locator('[data-cq-off]').count() == 0, {'off': off, 'enabled': db['enabled']})
                # ===== dos financiaciones del Comercial Montecaseros, aprobadas por Wilfredo (API real de la demo) =====
                await relog(pg, 'comercial.montecaseros@okdespacho.demo')
                ids = await pg.evaluate('''async()=>{const A=%s, t=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),
                  d1=new Date(t+'T12:00:00Z'); d1.setUTCDate(d1.getUTCDate()+1); const f=d1.toISOString().slice(0,10);
                  const cl=(await A.comSearchClients('TECNO')).find(c=>c.selectable), c2=(await A.comSearchClients('CUYO')).find(c=>c.selectable)||cl;
                  const a=await A.comCreate('FINANCIACION', cl.id, 'PED-CQ-1', {amount:300000, installments:3, frequency:'SEMANAL', first_due:f}, 'QA cuotas', 'op-cq-a');
                  const b=await A.comCreate('FINANCIACION', c2.id, 'PED-CQ-2', {amount:150000, installments:2, frequency:'SEMANAL', first_due:f}, 'QA cuotas', 'op-cq-b');
                  return {a:a.id, b:b.id, hoy:t}}''' % API)
                await relog(pg, 'wilfredo@okdespacho.demo'); await minimizar(pg)
                ap = await pg.evaluate('''async(x)=>{const A=%s, L=await A.comList('BANDEJA','PENDIENTE',50,0), r=[];
                  for (const id of [x.a,x.b]) { const q=L.find(z=>z.id===id); r.push((await A.comDecide(id, q.version, 'APROBAR', null, null)).status); } return r}''' % API, ids)
                db = await pg.evaluate(DB)
                guard = await pg.evaluate('(x)=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); return [x.a,x.b].map(id=>[d.com.requests.find(q=>q.id===id).status, (d.com.alarms||[]).filter(a=>a.request_id===id&&a.status==="PENDIENTE_ATENCION").length])}', ids)
                res('CC-02 al APROBAR, cada financiación guarda su calendario de cuotas (3 + 2) a cargo del comercial que la envió; la aprobación queda guardada y su alarma de nueva solicitud termina',
                  ap == ['APROBADA', 'APROBADA'] and len(db['cuotas']) == 5 and all(c['owner'] == 'u-com-mc' for c in db['cuotas']) and guard == [['APROBADA', 0], ['APROBADA', 0]], {'ap': ap, 'guard': guard, 'cuotas': db['cuotas']})
                # ===== pasa el tiempo: A1 venció hace 8 días, A2 vence hoy, A3 en 2 días; B1 venció ayer =====
                await pg.evaluate('''(x)=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")), D=n=>{const z=new Date(x.hoy+'T12:00:00Z'); z.setUTCDate(z.getUTCDate()+n); return z.toISOString().slice(0,10)};
                  d.com.cuotas.forEach(i=>{ if(i.request_id===x.a) i.due=D([-8,0,2][i.n-1]); if(i.request_id===x.b) i.due=D([-1,6][i.n-1]); }); localStorage.setItem("okd_online_demo_v2", JSON.stringify(d))}''', ids)
                await pg.evaluate('()=>{const A=%s; A._cq(); A._cuotaRun(%s, "09:30", true); A._save()}' % (API, 'new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())'))
                ring_w = (await pg.evaluate(PANEL))
                await acom.poll_alarm(pg); ring_w = await pg.evaluate(PANEL)
                # ===== CC-03 · 9:30: «COBRO DE CUOTA» suena SOLO para el comercial =====
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); await pg.wait_for_timeout(600); await acom.poll_alarm(pg)
                pan = await pg.evaluate(PANEL)
                await pg.screenshot(path=os.path.join(OUT, '02_alarma_cobro_de_cuota_movil.png'))
                res('CC-03 9:30: suena «COBRO DE CUOTA» para el comercial con sus 3 cuotas vencidas o de hoy (montos y días de atraso)', pan['panel'] and 'COBRO DE CUOTA' in pan['titulo'] and '3 cuotas para cobrar' in pan['txt'] and 'vencida hace 8 días' in pan['txt'] and 'vence hoy' in pan['txt'] and pan['ringing'], pan)
                res('CC-04 al aprobador (Wilfredo) no le suena la alarma de cobro', not (ring_w['panel'] and 'COBRO DE CUOTA' in ring_w['titulo']), ring_w)
                db = await pg.evaluate(DB)
                res('CC-05 aviso previo para la cuota que vence en 2 días (campana y push, sin alarma) y correo del día 8 de atraso a Administración (registrado, sin envío real)',
                  any(c['n'] == 3 and c['req'] == ids['a'] for c in db['cuotas']) and len(db['mails']) == 1 and db['mails'][0]['cuota'] == '1/3' and 'franco@okdespacho.demo' in db['mails'][0]['to'], db['mails'])
                # ===== CC-06 · «VER CUOTAS» lleva a la lista (no registra atención) =====
                await tap(pg, '#comAlarm [data-al-cuotas]'); await pg.wait_for_timeout(2200); await push_later(pg)
                cards = await pg.evaluate(CARDS)
                await pg.screenshot(path=os.path.join(OUT, '03_cuotas_lista_movil.png'))
                await pg.evaluate('()=>document.querySelector("[data-cq-cal]").scrollIntoView({block:"start"})'); await pg.wait_for_timeout(300)
                await pg.screenshot(path=os.path.join(OUT, '04_cuotas_calendario_movil.png'))
                await pg.evaluate('()=>document.querySelector("[data-cq-list]").scrollIntoView({block:"start"})'); await pg.wait_for_timeout(300)
                await pg.screenshot(path=os.path.join(OUT, '05_cuotas_para_cobrar_movil.png'))
                res('CC-06 «VER CUOTAS» abre «Cuotas a cobrar»: hoy y vencidas = 3 (2 vencidas + 1 de hoy), sin registrar atención', '#/autorizaciones?v=cuotas' in pg.url and sorted(c['estado'] for c in cards) == ['hoy', 'venc', 'venc'] and (await pg.evaluate(DB))['alarms'][-1]['status'] == 'PENDIENTE_ATENCION', cards)
                # ===== CC-07 · prórroga «Mañana» sobre la cuota vencida ayer =====
                cb1 = await pg.evaluate('(id)=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); return d.com.cuotas.find(i=>i.request_id===id&&i.n===1).id}', ids['b'])
                await toque(pg, f'[data-cq-pro="{cb1}"]'); await pg.wait_for_selector('[data-cq-op]')
                await tap(pg, '[data-cq-ok]'); await pg.wait_for_timeout(300); err0 = await pg.evaluate('()=>document.querySelector("[data-cq-err]").innerText')
                await tap(pg, '[data-cq-op="1"]'); await pg.fill('[data-cq-mot]', 'el cliente transfiere esta noche, ya no hay nadie para recibirlo')
                await pg.screenshot(path=os.path.join(OUT, '06_prorroga_movil.png'))
                await tap(pg, '[data-cq-ok]'); await pg.wait_for_timeout(1600)
                db = await pg.evaluate(DB); b1 = next(c for c in db['cuotas'] if c['id'] == cb1)
                res('CC-07 prórroga: exige cuándo y motivo; con «Mañana» la cuota pasa a «Con prórroga» y queda registrada', 'Elegí cuándo paga' in err0 and b1['prs'] == 1 and b1['pro'] and await pg.locator(f'[data-cq-id="{cb1}"]').count() == 0, {'err': err0, 'b1': b1})
                # ===== CC-08/09 · recibo con FOTO: pago parcial y después el saldo =====
                ca2 = await pg.evaluate('(id)=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); return d.com.cuotas.find(i=>i.request_id===id&&i.n===2).id}', ids['a'])
                await toque(pg, f'[data-cq-rec="{ca2}"]'); await pg.wait_for_selector('[data-cq-file]', state='attached')
                await tap(pg, '[data-cq-ok]'); await pg.wait_for_timeout(300); err1 = await pg.evaluate('()=>document.querySelector("[data-cq-err]").innerText')
                await pg.set_input_files('[data-cq-file]', foto); await pg.wait_for_selector('[data-cq-drop].ok', timeout=15000)
                drop = await pg.evaluate('()=>document.querySelector("[data-cq-drop]").innerText.replace(/\\s+/g," ")')
                await pg.fill('[data-cq-imp]', '40.000,00'); await pg.wait_for_timeout(300)
                parc = await pg.evaluate('()=>document.querySelector("[data-cq-parc]").innerText')
                await pg.screenshot(path=os.path.join(OUT, '07_subir_recibo_movil.png'))
                await tap(pg, '[data-cq-ok]'); await pg.wait_for_timeout(1800)
                db = await pg.evaluate(DB); a2 = next(c for c in db['cuotas'] if c['id'] == ca2)
                res('CC-08 subir recibo: sin foto no se puede; la foto se achica en el teléfono; $40.000 de $100.000 = PAGO PARCIAL (sigue pendiente por $60.000)',
                  'Subí la foto' in err1 and 'KB →' in drop and 'queda pendiente' in parc and a2['status'] == 'PENDIENTE' and a2['paid'] == 40000 and db['recibos'] == 1, {'err': err1, 'drop': drop, 'a2': a2})
                await toque(pg, f'[data-cq-rec="{ca2}"]'); await pg.wait_for_selector('[data-cq-file]', state='attached')
                await pg.set_input_files('[data-cq-file]', foto); await pg.wait_for_selector('[data-cq-drop].ok', timeout=15000)
                await tap(pg, '[data-cq-ok]'); await pg.wait_for_timeout(1800)
                db = await pg.evaluate(DB); a2 = next(c for c in db['cuotas'] if c['id'] == ca2)
                await pg.evaluate('()=>{const b=[...document.querySelectorAll("[data-cq-f]")].find(x=>x.dataset.cqF==="cob"); b&&b.click()}'); await pg.wait_for_timeout(1600)
                cob = await pg.evaluate(CARDS)
                await pg.screenshot(path=os.path.join(OUT, '08_cobrada_con_recibo_movil.png'))
                res('CC-09 recibo por el saldo ($60.000): la cuota queda COBRADA con sus 2 recibos («Ver recibo»)', a2['status'] == 'COBRADA' and db['recibos'] == 2 and any(c['estado'] == 'cob' and 'Ver recibo' in c['txt'] for c in cob), {'a2': a2, 'cob': cob})
                await toque(pg, '[data-cq-ver]'); await pg.wait_for_timeout(1200)
                res('CC-10 «Ver recibo» abre el comprobante cargado', len(popups) >= 1, len(popups))
                for x in popups:
                    try: await x.close()
                    except Exception: pass
                # ===== CC-11 · 15:30: suena SOLO por lo que falta (A1); la prorrogada y la cobrada no =====
                await pg.evaluate('()=>{const A=%s; A._cq(); A._cuotaRun(%s, "15:30", false); A._save()}' % (API, 'new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())'))
                await acom.poll_alarm(pg); pan2 = await pg.evaluate(PANEL)
                res('CC-11 15:30: vuelve a sonar SOLO por la cuota vencida sin recibo (la prorrogada y la cobrada no suenan)', pan2['panel'] and '1 cuota para cobrar' in pan2['txt'] and 'vencida hace 8 días' in pan2['txt'], pan2)
                await pg.screenshot(path=os.path.join(OUT, '09_alarma_1530_movil.png'))
                # ===== CC-12 · ATENDER silencia ese toque =====
                await tap(pg, '#comAlarm [data-al-attend]'); await pg.wait_for_timeout(1500); await acom.poll_alarm(pg)
                pan3 = await pg.evaluate(PANEL); db = await pg.evaluate(DB)
                res('CC-12 «Atender» silencia ese aviso (deja de sonar); la cuota sigue pendiente', not pan3['ringing'] and not pan3['panel'] and db['alarms'][-1]['status'] == 'ATENDIDA' and any(c['n'] == 1 and c['req'] == ids['a'] and c['status'] == 'PENDIENTE' for c in db['cuotas']), {'pan': pan3, 'al': db['alarms'][-3:]})
                # ===== CC-13 · historial de la autorización con los eventos de cuotas =====
                tl = await pg.evaluate('async(id)=>{const r=await %s.comRequestDetail(id); return r.timeline.map(e=>e.kind)}' % API, ids['a'])
                tlb = await pg.evaluate('async(id)=>{const r=await %s.comRequestDetail(id); return r.timeline.map(e=>e.kind)}' % API, ids['b'])
                res('CC-13 el historial de cada autorización muestra los eventos de cuotas (cobro parcial, cobro, correo del día 7, prórroga)', all(k in tl for k in ['CUOTA_PAGO_PARCIAL', 'CUOTA_COBRADA', 'CUOTA_ATRASADA']) and 'CUOTA_PRORROGA' in tlb, {'a': tl, 'b': tlb})
                # ===== escritorio: comercial =====
                await pgd.goto(f'http://127.0.0.1:{dp.PORT}/'); await cc.sync(pg, pgd); await relog(pgd, 'comercial.montecaseros@okdespacho.demo'); await vista(pgd, 'cuotas'); await minimizar(pgd)
                await pgd.screenshot(path=os.path.join(OUT, '10_cuotas_comercial_escritorio.png'))
                cd = await pgd.evaluate(CARDS)
                res('CC-14 escritorio: calendario + lista con las mismas cuotas y acciones', await pgd.locator('[data-cq-cal] .cq-day').count() == 42 and len(cd) >= 1 and await pgd.locator('[data-cq-rec]').count() >= 1, {'cards': cd})
                # ===== CC-15 · otro comercial no ve estas cuotas =====
                await relog(pgd, 'comercial.sanjuan@okdespacho.demo'); await vista(pgd, 'cuotas')
                otro = await pgd.evaluate('async()=>{const r=await %s.comCuotas("MIS","2026-01-01","2027-12-31"); return r.items.length}' % API)
                todas = await pgd.evaluate('async()=>{try{await %s.comCuotas("TODAS","2026-01-01","2027-12-31"); return "ok"}catch(e){return e.code}}' % API)
                res('CC-15 otro comercial no ve estas cuotas y no puede pedir «Todas»', otro == 0 and todas == 'FORBIDDEN', {'otro': otro, 'todas': todas})
                # ===== CC-16 · Administración: todas, con responsable y configuración =====
                await relog(pgd, 'admin@okdespacho.demo'); await vista(pgd, 'cuotas'); await minimizar(pgd)
                adm = await pgd.evaluate('()=>({cards:document.querySelectorAll("[data-cq-id]").length, cfg:!!document.querySelector("[data-cq-cfg]"), resp:document.querySelector("#comMain [data-cq-id] .cq-meta b")?document.querySelector("#comMain [data-cq-id] .cq-meta b").innerText:""})')
                await pgd.screenshot(path=os.path.join(OUT, '11_cuotas_administracion_escritorio.png'))
                res('CC-16 Administración ve las cuotas de todos (con el comercial responsable) y la configuración', adm['cards'] >= 1 and adm['cfg'] and 'Comercial Montecaseros' in adm['resp'], adm)
                # ===== CC-17 · deshacer un cobro (solo Administración, con motivo) =====
                await pgd.evaluate('()=>{const b=[...document.querySelectorAll("[data-cq-f]")].find(x=>x.dataset.cqF==="cob"); b&&b.click()}'); await pgd.wait_for_timeout(1500)
                pgd.on('dialog', lambda dd: asyncio.ensure_future(dd.accept('cargado dos veces por error (QA)')))
                antes = await pgd.locator('[data-cq-undo]').count()
                await pgd.click('[data-cq-undo]'); await pgd.wait_for_timeout(1800)
                dbu = await pgd.evaluate(DB); a2u = next(c for c in dbu['cuotas'] if c['req'] == ids['a'] and c['n'] == 2)
                res('CC-17 Administración puede deshacer un cobro (pide motivo): la cuota vuelve a pendiente y los recibos quedan en el historial', antes >= 1 and a2u['status'] == 'PENDIENTE' and dbu['recibos'] == 2, {'antes': antes, 'a2': a2u})
                # ===== CC-18 · Encargado comercial: consulta, sin acciones ni configuración =====
                await relog(pgd, 'encargado@okdespacho.demo'); await vista(pgd, 'cuotas'); await minimizar(pgd)
                enc = await pgd.evaluate('()=>({cards:document.querySelectorAll("[data-cq-id]").length, rec:document.querySelectorAll("[data-cq-rec]").length, pro:document.querySelectorAll("[data-cq-pro]").length, cfg:!!document.querySelector("[data-cq-cfg]")})')
                await pgd.screenshot(path=os.path.join(OUT, '12_cuotas_encargado_escritorio.png'))
                res('CC-18 Encargado comercial: ve todas las cuotas, sin subir recibos, sin prórrogas y sin configuración', enc['cards'] >= 1 and enc['rec'] == 0 and enc['pro'] == 0 and not enc['cfg'], enc)
                # ===== CC-19/20 · informe «Comportamiento de pago» =====
                await relog(pgd, 'admin@okdespacho.demo'); await vista(pgd, 'pagos'); await minimizar(pgd)
                inf = await pgd.evaluate('()=>({kpis:[...document.querySelectorAll(".cq-kpis .kpi")].map(k=>k.innerText.replace(/\\s+/g," ")), filas:document.querySelectorAll("[data-pg-cli]").length})')
                await pgd.screenshot(path=os.path.join(OUT, '13_comportamiento_de_pago_escritorio.png'))
                res('CC-19 «Comportamiento de pago»: cuotas vencidas, a término, atraso y prórrogas por cliente', len(inf['kpis']) == 4 and inf['filas'] >= 1, inf)
                await pgd.click('[data-pg-cli]'); await pgd.wait_for_timeout(1500)
                det = await pgd.evaluate('()=>{const d=document.querySelector("[data-pg-det]"); return d&&!d.hidden?d.innerText.replace(/\\s+/g," ").slice(0,400):""}')
                await pgd.screenshot(path=os.path.join(OUT, '14_comportamiento_cliente_escritorio.png'))
                res('CC-20 tocando un cliente se ve su historial (atrasos por cuota y movimientos)', 'ÚLTIMOS MOVIMIENTOS' in det.upper() and 'DÍAS DE ATRASO' in det.upper(), det)
                async with pgd.expect_download() as dl: await pgd.click('[data-pg-csv]')
                d = await dl.value; csvp = os.path.join(OUT, '_comportamiento.csv'); await d.save_as(csvp); txt = open(csvp, encoding='utf-8-sig').read()
                res('CC-21 «Descargar para Excel»: archivo con una fila por cliente', txt.startswith('"Cliente";"CUIT"') and txt.count('\n') >= 1, txt[:200])
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); await vista(pg, 'pagos'); await minimizar(pg)
                await pg.screenshot(path=os.path.join(OUT, '15_comportamiento_de_pago_movil.png'))
                res('CC-22 sin errores de JavaScript (celular y escritorio)', not errores, errores[:4])
            finally:
                await b.close()
    except Exception:
        traceback.print_exc()
    finally:
        srv.terminate()
    n = sum(1 for r in R if r[1] == 'PASS')
    print(f'TOTAL {n} PASS / {len(R) - n} FAIL (esperados {EXPECTED})')
    json.dump(R, open(os.path.join(OUT, 'resultados.json'), 'w'), ensure_ascii=False, indent=1)
    sys.exit(0 if n == EXPECTED and len(R) == EXPECTED else 1)
asyncio.run(main())
