"""E2E (demo, navegador REAL, toques FÍSICOS) · 15/12/2026
HORARIOS Y REEMPLAZOS DE APROBADORES + CUPO MENSUAL DE FINANCIACIÓN PROPIA (BETA) · V2 DEFINITIVA.
Administración carga horarios y el cupo en el Panel General; con el titular (Franco) fuera de horario y Wilfredo trabajando la solicitud va a Wilfredo;
cuando Franco ingresa, lo pendiente vuelve a él. Comercial y el aprobador ven el disponible; por encima se aprueba igual con motivo (beta).
El paso del tiempo se simula con los horarios relativos a la hora real. Datos de prueba; sin envíos reales. Uso: run_com_horarios_cupo.py <dist-demo> [capturas]"""
import asyncio, os, sys, traceback, datetime, zoneinfo
sys.path.insert(0, os.path.dirname(__file__))
import run_driver_perfiles as dp
import run_com_alarma_solicitud as base
import run_com_alarma_comercial as acom
from playwright.async_api import async_playwright
R = []; EXPECTED = 15
DIST = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', '..', 'dist-demo'); dp.DIST = DIST; dp.PORT = 4538
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), 'out', 'horarios_cupo')
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:520])); print('..', ' | '.join(R[-1]), flush=True)
tap, relog = base.tap, base.relog
AR = datetime.datetime.now(zoneinfo.ZoneInfo('America/Argentina/Buenos_Aires')); MIN = AR.hour * 60 + AR.minute; DOW = AR.isoweekday()
hm = lambda m: '%02d:%02d' % (max(0, min(m, 1439)) // 60, max(0, min(m, 1439)) % 60)
COL = 'sa' if DOW == 6 else 'lv'
DB = '()=>window.OKD_ONLINE.api.db.com'
async def go(pg, v): await pg.evaluate('(v)=>{location.hash="#/autorizaciones?v="+v}', v); await pg.wait_for_timeout(1800)
async def fila(pg, uid, i, o, sub):   # Panel General → fila del aprobador: horario del día de hoy + reemplazo + Guardar (toques físicos)
    tr = f'[data-hours-panel] [data-hu="{uid}"]'
    await pg.fill(f'{tr} [data-h="{COL}_in"]', i); await pg.fill(f'{tr} [data-h="{COL}_out"]', o)
    if sub: await pg.select_option(f'{tr} [data-hsub]', sub)
    await tap(pg, f'{tr} [data-hsave]'); await pg.wait_for_timeout(1500)
async def main():
    os.makedirs(OUT, exist_ok=True); srv = dp.serve()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
            try:
                ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2); pg = await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
                await pg.goto(f'http://127.0.0.1:{dp.PORT}/'); await pg.evaluate('()=>localStorage.clear()')
                await dp.login(pg, 'admin@okdespacho.demo'); await pg.wait_for_timeout(1000)
                # la sucursal de prueba queda con Franco de titular (en la empresa: las carteras); la alarma automática se prueba aparte
                await pg.evaluate('async()=>{const A=window.OKD_ONLINE.api; await A.comSetAlarmSettings({initial_user:"u-wilfredo", escalation_users:["u-franco","u-gabriela"]}); await A.comSetRouting("SUCURSAL:MONTECASEROS","u-franco"); A.db.com.settings.alarm_new_request=false; A._save()}')
                if DOW == 7: res('HQ-* domingo: nadie trabaja; la prueba con reloj real se omite', True, 'SKIP'); return
                # dos cargas del Saldo comprobante (campo «cuota» VACÍO, parte = vencimiento): A en 3 cuotas → hoy 2 pendientes; B en 2 cuotas → hoy 1 pendiente con pago parcial
                await relog(pg, 'operario@okdespacho.demo')
                await pg.evaluate('''async()=>{const A=window.OKD_ONLINE.api, cu="30000000015", cu2="30000000023", n=[];
                  for(let i=0;i<30;i++) n.push({c:"CLIENTE QA",cuit:cu2,comp:"FAC [A] 0007-0000"+String(1000+i),n:"",d:"2026-12-01",m:5000,s:0,due:"2026-12-31",q:""});
                  const fa=k=>({c:"CLIENTE QA",cuit:cu,comp:"FAC [A] 0009-00000001",n:"",d:"2026-12-01",m:300000,s:100000,due:["2026-12-08","2026-12-15","2026-12-22"][k],q:""});
                  const fb=(k,s)=>({c:"CLIENTE QA",cuit:cu2,comp:"FAC [A] 0009-00000002",n:"",d:"2026-12-02",m:200000,s,due:["2026-12-09","2026-12-16"][k],q:""});
                  await A.comIngest("SC",{hash:"qa-sc-1",file_name:"saldo_comprobante_qa_1.xlsx",loaded_at:"2026-12-10T08:00:00-03:00",batch:1,batches:1},[...n,fa(0),fa(1),fa(2),fb(0,100000),fb(1,100000)]);
                  await A.comIngest("SC",{hash:"qa-sc-2",file_name:"saldo_comprobante_qa_2.xlsx",loaded_at:"2026-12-15T08:00:00-03:00",batch:1,batches:1},[...n,fa(1),fa(2),fb(1,50000)]);}''')
                await relog(pg, 'admin@okdespacho.demo')
                await go(pg, 'general'); await pg.wait_for_selector('[data-hours-panel]')
                await fila(pg, 'u-franco', hm(MIN + 30), '23:59', 'u-wilfredo'); await fila(pg, 'u-wilfredo', hm(MIN - 60), hm(MIN + 300), 'u-franco')
                await pg.evaluate('()=>document.querySelector("[data-hours-panel]").scrollIntoView()'); await pg.screenshot(path=os.path.join(OUT, '1_admin_horarios_movil.png'))
                h = await pg.evaluate(DB + '.hours')
                txt = await pg.evaluate('()=>document.querySelector("[data-hours-panel]").innerText.replace(/\\s+/g," ")')
                res('HQ-01 Administración carga en el Panel General el horario de hoy y el reemplazo de Franco (Wilfredo) y de Wilfredo (Franco)',
                    h['u-franco'][COL + '_in'] == hm(MIN + 30) and h['u-franco']['substitute'] == 'u-wilfredo' and h['u-wilfredo']['substitute'] == 'u-franco' and 'fuera de horario' in txt and 'en horario' in txt, {k: (v[COL + '_in'], v[COL + '_out'], v['substitute']) for k, v in h.items()})
                # V2: Wilfredo con la cuenta INVITACION_PENDIENTE (como hoy en producción) → aviso en el panel y la solicitud no se le asigna
                await pg.evaluate('()=>{const A=window.OKD_ONLINE.api; A.db.users.find(u=>u.id==="u-wilfredo").status="INVITACION_PENDIENTE"; A._save()}')
                await pg.reload(); await pg.wait_for_timeout(1500); await go(pg, 'general'); await pg.wait_for_selector('[data-hours-panel]')
                av = await pg.evaluate('()=>{const f=document.querySelector(\'[data-hours-panel] [data-hu="u-franco"]\'), w=document.querySelector(\'[data-hours-panel] [data-hu="u-wilfredo"]\'); return {franco:(f.querySelector("[data-haviso]")||{}).innerText||"", wilfredo:(w&&w.querySelector("[data-hno]")||{}).innerText||"", correo:f.innerText.includes("@")}}')
                await pg.evaluate('()=>document.querySelector(\'[data-hours-panel] [data-hu="u-franco"]\').scrollIntoView({block:"center"})'); await pg.screenshot(path=os.path.join(OUT, '1b_reemplazo_no_habilitado_movil.png'))
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); si = await acom.crear(pg, 'e2e-hq-inact', 'FINANCIACION')
                qi = await pg.evaluate('(id)=>window.OKD_ONLINE.api.db.com.requests.find(x=>x.id===id).assigned_approver_id', si['id'])
                res('HQ-01b reemplazo no habilitado (cuenta INVITACION_PENDIENTE): el panel lo avisa y la solicitud se conserva con el titular habilitado (Franco)', 'no recibe solicitudes' in av['franco'] and 'INVITACION_PENDIENTE' in av['wilfredo'] and av['correo'] and qi == 'u-franco', {**av, 'asignada': qi})
                await pg.evaluate('()=>{const A=window.OKD_ONLINE.api; A.db.users.find(u=>u.id==="u-wilfredo").status="ACTIVO"; A._save()}')
                await relog(pg, 'admin@okdespacho.demo'); await go(pg, 'general'); await pg.wait_for_selector('[data-quota-panel]')
                await pg.fill('#qSales', '3.000.000'); await pg.fill('#qPct', '10'); await tap(pg, '#qSave'); await pg.wait_for_timeout(1800)
                await pg.evaluate('()=>document.querySelector("[data-quota-panel]").scrollIntoView()'); await pg.screenshot(path=os.path.join(OUT, '2_admin_cupo_movil.png'))
                qp = await pg.evaluate('()=>document.querySelector("[data-quota-panel]").innerText.replace(/\\s+/g," ")')
                res('HQ-02 Administración carga las ventas del mes anterior (× 10 %) y ve cupo, otorgado, deuda leída del Saldo comprobante y disponible', 'Cupo de' in qp and '$ 300.000' in qp and 'Disponible para financiación propia' in qp and 'Saldo comprobante' in qp, qp[:300])
                d0 = await pg.evaluate('async()=>{const s=await window.OKD_ONLINE.api.comFinQuotaStatus(); return {cianbox:s.debt.cianbox, status:s.debt.status, comp:s.debt.comprobantes, una:s.debt.una_cuota_pendiente, disp:s.available}}')
                res('HQ-02b deuda V2 con el campo «cuota» vacío: A (2 cuotas pendientes $200.000) + B (1 cuota pendiente con pago parcial $50.000) = $250.000, verificada; disponible = $300.000 − $250.000', d0['cianbox'] == 250000 and d0['status'] == 'VERIFICADA' and d0['comp'] == 2 and d0['una'] == 1 and d0['disp'] == 50000, d0)
                # ---- Comercial: ve el disponible al pedir; la solicitud va a Wilfredo (Franco todavía no ingresó) ----
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); await go(pg, 'comercial'); await base.push_later(pg)
                await tap(pg, '[data-type="FINANCIACION"]'); await pg.wait_for_timeout(1200)
                await pg.fill('#cAmount', '5000000'); await pg.wait_for_timeout(500)
                cq = await pg.evaluate('()=>{const b=document.querySelector("#cQuota [data-quota]"); return b?{estado:b.dataset.quota, txt:b.innerText.replace(/\\s+/g," ")}:null}')
                await pg.evaluate('()=>document.querySelector("#cQuota").scrollIntoView({block:"center"})'); await pg.screenshot(path=os.path.join(OUT, '3_comercial_ve_disponible_movil.png'))
                res('HQ-03 Comercial ve el disponible y la deuda (Cianbox) antes de pedir y, si escribe un importe mayor, el aviso «Excede lo disponible» (puede enviarla igual)', cq and cq['estado'] == 'EXCEDE' and 'Disponible para financiación propia: $ 50.000' in cq['txt'] and 'Cianbox $ 250.000' in cq['txt'] and 'Podés enviarla igual' in cq['txt'], cq)
                s1 = await acom.crear(pg, 'e2e-hq-1', 'FINANCIACION')
                s2 = await pg.evaluate('''async()=>{const A=window.OKD_ONLINE.api, cl=(await A.comSearchClients("TECNO")).find(c=>c.selectable); const t=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Mendoza"}).format(new Date()); const d=new Date(t+"T12:00:00Z"); d.setUTCDate(d.getUTCDate()+7);
                  const r=await A.comCreate("FINANCIACION", cl.id, "", {amount:999999, installments:1, first_due:d.toISOString().slice(0,10)}, null, "e2e-hq-2"); return {id:r.id, number:r.number, approver:r.approver}}''')
                q1 = await pg.evaluate('(id)=>{const q=window.OKD_ONLINE.api.db.com.requests.find(x=>x.id===id); return {asg:q.assigned_approver_id, tit:q.hours_titular, ret:q.hours_return_at}}', s1['id'])
                res('HQ-04 con Franco fuera de horario y Wilfredo trabajando, la solicitud se asigna a Wilfredo (recordando a Franco como titular)', q1['asg'] == 'u-wilfredo' and q1['tit'] == 'u-franco' and q1['ret'] and 'Wilfredo' in s2['approver'], {**q1, 'approver': s2['approver']})
                # ---- Wilfredo: la ve en su bandeja, con el motivo en el historial; aprueba por encima del cupo con motivo ----
                await relog(pg, 'wilfredo@okdespacho.demo'); await go(pg, 'gerencia'); await base.push_later(pg)
                await tap(pg, f'[data-select="{s2["id"]}"]'); await pg.wait_for_timeout(1200)
                det = await pg.evaluate('()=>document.querySelector("#gDetail").innerText.replace(/\\s+/g," ")')
                res('HQ-05 Wilfredo la tiene en su bandeja y el historial dice «Asignada al reemplazo por horario · Reemplazo de Franco fuera de horario (ingresa HH:MM…)»', 'Asignada al reemplazo por horario' in det and 'Reemplazo de Franco' in det and hm(MIN + 30) in det, det[det.find('Asignada'):][:200] if 'Asignada' in det else det[:200])
                await tap(pg, '[data-dec="APROBAR"]'); await pg.wait_for_selector('#dQuota [data-quota]', timeout=5000)
                mq = await pg.evaluate('()=>({estado:document.querySelector("#dQuota [data-quota]").dataset.quota, motivo:!document.querySelector("#dQuotaW").hidden})')
                await tap(pg, '#dGo'); await pg.wait_for_timeout(800); sigue = await pg.evaluate('()=>!!document.querySelector("#dGo")')
                await pg.fill('#dQuotaReason', 'Cliente estratégico, autorizado por Dirección'); await pg.screenshot(path=os.path.join(OUT, '4_aprobador_excede_cupo_movil.png'))
                await tap(pg, '#dGo'); await pg.wait_for_timeout(1500)
                u = await pg.evaluate('(id)=>{const c=window.OKD_ONLINE.api.db.com, q=c.requests.find(x=>x.id===id); return {st:q.status, use:(c.finUses||{})[id]||null}}', s2['id'])
                res('HQ-06 al aprobar $999.999 el aprobador ve que excede el cupo; sin motivo no confirma; con motivo se aprueba (beta: no bloquea) y queda «excede»', mq['estado'] == 'EXCEDE' and mq['motivo'] and sigue and u['st'] == 'APROBADA' and u['use'] and u['use']['exceeds'] is True, {**mq, 'sin_motivo_sigue_abierto': sigue, **u})
                nr = await pg.evaluate('async()=>{const s=await window.OKD_ONLINE.api.comFinQuotaStatus(); return {nr:s.debt.no_reflejadas.total, vig:s.debt.vigente, excess:s.excess, raw:s.available_raw}}')
                res('HQ-06b la aprobada que todavía no figura en Cianbox suma a la deuda («no reflejada») y el disponible negativo informa el importe excedido', nr['nr'] == 999999 and nr['vig'] == 250000 + 999999 and nr['excess'] > 0 and nr['raw'] < 0, nr)
                # servidor del cupo sin respuesta: Comercial y el aprobador pueden continuar
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); await go(pg, 'comercial'); await base.push_later(pg)
                await pg.evaluate('()=>{window.OKD_ONLINE.api.comFinQuotaStatus=()=>Promise.reject(new Error("NETWORK: sin respuesta"))}')
                await tap(pg, '[data-type="ECHEQ"]'); await pg.wait_for_timeout(500); await tap(pg, '[data-type="FINANCIACION"]'); await pg.wait_for_timeout(1200)
                ce = await pg.evaluate('()=>{const b=document.querySelector("#cQuota [data-quota]"); return b?b.innerText.replace(/\\s+/g," "):""}')
                s3 = await acom.crear(pg, 'e2e-hq-3', 'FINANCIACION')
                await relog(pg, 'wilfredo@okdespacho.demo'); await go(pg, 'gerencia'); await base.push_later(pg)
                await pg.evaluate('()=>{window.OKD_ONLINE.api.comFinQuotaStatus=()=>Promise.reject(new Error("NETWORK: sin respuesta"))}')
                await tap(pg, f'[data-select="{s3["id"]}"]'); await pg.wait_for_timeout(1000); await tap(pg, '[data-dec="APROBAR"]'); await pg.wait_for_selector('#dQuota [data-quota="ERROR"]', timeout=5000)
                await tap(pg, '#dGo'); await pg.wait_for_timeout(1500)
                st3 = await pg.evaluate('(id)=>window.OKD_ONLINE.api.db.com.requests.find(x=>x.id===id).status', s3['id'])
                res('HQ-06c servidor del cupo sin respuesta: Comercial ve «No se pudo consultar… podés continuar» y el aprobador APRUEBA igual (nunca bloquea)', 'Podés continuar' in ce and st3 == 'APROBADA', {'comercial': ce[:120], 'estado': st3})
                await pg.reload(); await pg.wait_for_timeout(1500)
                # ---- ingresa Franco: lo pendiente vuelve a él ----
                await pg.evaluate('(id)=>{const A=window.OKD_ONLINE.api, q=A.db.com.requests.find(x=>x.id===id); q.hours_return_at=new Date(Date.now()-1000).toISOString(); A._save()}', s1['id'])
                await relog(pg, 'franco@okdespacho.demo'); await go(pg, 'gerencia'); await base.push_later(pg)
                q1b = await pg.evaluate('(id)=>{const c=window.OKD_ONLINE.api.db.com, q=c.requests.find(x=>x.id===id); return {asg:q.assigned_approver_id, ev:c.events.filter(e=>e.request_id===id).map(e=>e.kind), aviso:c.notifs.some(n=>n.user_id==="u-franco"&&/vuelve a vos/.test(n.title))}}', s1['id'])
                await tap(pg, f'[data-select="{s1["id"]}"]'); await pg.wait_for_timeout(1200); await pg.screenshot(path=os.path.join(OUT, '5_vuelve_a_franco_movil.png'))
                det2 = await pg.evaluate('()=>document.querySelector("#gDetail").innerText.replace(/\\s+/g," ")')
                res('HQ-07 cuando Franco ingresa, lo que Wilfredo no resolvió VUELVE a Franco: está en su bandeja, con aviso «vuelve a vos» y el historial «Volvió al titular al ingresar»', q1b['asg'] == 'u-franco' and 'DEVUELTA_AL_TITULAR' in q1b['ev'] and q1b['aviso'] and 'Volvió al titular al ingresar' in det2, q1b)
                # ---- Administración: informe del mes ----
                await relog(pg, 'admin@okdespacho.demo'); await go(pg, 'general'); await pg.wait_for_selector('[data-quota-panel]')
                await pg.evaluate('()=>document.querySelector("[data-quota-panel]").scrollIntoView()'); await pg.screenshot(path=os.path.join(OUT, '6_admin_informe_cupo_movil.png'))
                qp2 = await pg.evaluate('()=>document.querySelector("[data-quota-panel]").innerText.replace(/\\s+/g," ")')
                res('HQ-08 el Panel General lista las aprobaciones del mes: «EXCEDE CUPO» con el motivo del aprobador y el otorgado actualizado', 'EXCEDE CUPO' in qp2 and 'Cliente estratégico, autorizado por Dirección' in qp2 and s2['number'] in qp2, qp2[qp2.find('Aprobaciones'):][:300] if 'Aprobaciones' in qp2 else qp2[:200])
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); await go(pg, 'general')
                vis = await pg.evaluate('()=>!!document.querySelector("[data-hours-panel],[data-quota-panel]")')
                res('HQ-09 Comercial no ve la configuración de horarios ni la carga del cupo (solo Administración)', not vis, vis)
                # compatibilidad: app nueva contra un servidor SIN estas funciones (todavía no aplicadas) → las pantallas siguen funcionando sin los paneles
                await relog(pg, 'admin@okdespacho.demo')
                await pg.evaluate('()=>{const A=window.OKD_ONLINE.api; for(const k of ["comHoursList","comFinQuotaStatus"]) A[k]=()=>Promise.reject(new Error("PGRST202: Could not find the function"))}')
                await go(pg, 'general'); ok_g = await pg.evaluate('()=>!!document.querySelector("#sSave") && !document.querySelector("[data-hours-panel],[data-quota-panel]")')
                res('HQ-10 compatibilidad: con el servidor todavía sin migrar, el Panel General funciona igual y no muestra los paneles nuevos', ok_g, ok_g)
                # capturas de computadora
                ctx2 = await b.new_context(viewport={'width': 1366, 'height': 900}); pc = await ctx2.new_page(); pc.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
                await pc.goto(f'http://127.0.0.1:{dp.PORT}/'); st_ls = await pg.evaluate('()=>localStorage.getItem("okd_online_demo_v2")')
                await pc.evaluate('(v)=>localStorage.setItem("okd_online_demo_v2", v)', st_ls); await pc.reload(); await pc.wait_for_timeout(1200)
                await dp.login(pc, 'admin@okdespacho.demo'); await pc.wait_for_timeout(1000); await go(pc, 'general'); await pc.wait_for_selector('[data-hours-panel]')
                await pc.evaluate('()=>document.querySelector("[data-hours-panel]").scrollIntoView()'); await pc.screenshot(path=os.path.join(OUT, '7_pc_horarios.png'))
                await pc.evaluate('()=>document.querySelector("[data-quota-panel]").scrollIntoView()'); await pc.screenshot(path=os.path.join(OUT, '8_pc_cupo.png'))
                pcw = await pc.evaluate('()=>document.documentElement.scrollWidth<=innerWidth+1'); mw = await pg.evaluate('()=>document.documentElement.scrollWidth<=innerWidth+1')
                res('HQ-11 computadora y celular: Panel General sin desborde horizontal', pcw and mw, {'pc': pcw, 'movil': mw})
                await ctx2.close()
            finally: await b.close()
    except Exception as ex: traceback.print_exc(); print('ERROR:', repr(ex))
    finally: srv.terminate()
    ok = sum(1 for r in R if r[1] == 'PASS'); skip = any(r[2] == 'SKIP' for r in R)
    print(f'TOTAL {ok} PASS / {len(R) - ok} FAIL · esperados {EXPECTED}'); sys.exit(0 if (skip and ok == len(R)) or (ok == EXPECTED and len(R) == EXPECTED) else 1)
if __name__ == '__main__': asyncio.run(main())
