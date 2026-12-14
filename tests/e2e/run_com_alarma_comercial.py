"""E2E (demo, navegador REAL, toques FÍSICOS) · «SOLICITAR APROBACIÓN URGENTE» DESDE COMERCIAL (04/12/2026).
El Comercial envía su solicitud como siempre; si necesita respuesta urgente la abre desde «Mis solicitudes» (o el Historial) y toca el botón:
no elige destinatario ni recarga datos. Primer aviso: su APROBADOR ASIGNADO (Wilfredo); el destinatario configurado de Despacho (Franco) queda
como respaldo; escalamiento configurado (Gabriela). Financiación propia y aceptación de e-cheq. Datos y usuarios de prueba de la demo; sin envíos reales.
Uso: run_com_alarma_comercial.py <dist-demo> [carpeta de capturas]"""
import asyncio, os, sys, traceback
sys.path.insert(0, os.path.dirname(__file__))
import run_driver_perfiles as dp
import run_com_circuito as cc
import run_com_alarma_solicitud as base
from playwright.async_api import async_playwright
R = []; EXPECTED = 12
DIST = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', '..', 'dist-demo'); dp.DIST = DIST; dp.PORT = 4533   # después de importar la prueba base
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), 'out', 'alarma_comercial')
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:520])); print('..', ' | '.join(R[-1]), flush=True)
tap, push_later, relog, ESTADO = base.tap, base.push_later, base.relog, base.ESTADO
DB = '''(id)=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); const al=(d.com.alarms||[]).filter(a=>a.request_id===id);
  return {alarmas:al.map(a=>({id:a.id,status:a.status,raised_by:a.raised_by,initial:a.initial_user,escalated_to:a.escalated_to||[],attended_by:a.attended_by})),
    avisos:(d.com.alarmNotifs||[]).filter(n=>(d.com.alarmEvents||[]).some(e=>al.some(a=>a.id===e.alarm_id)&&e.notification_id===n.id)).map(n=>({u:n.user_id,t:n.type,body:n.body,read:!!n.read})),
    estado:(d.com.requests.find(q=>q.id===id)||{}).status}}'''
async def crear(pg, op, kind):   # el Comercial carga su solicitud «como siempre» (API real de la demo, sin pedido)
    return await pg.evaluate('''async(a)=>{const A=window.OKD_ONLINE.api, cl=(await A.comSearchClients("TECNO")).find(c=>c.selectable);
      const t=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Mendoza"}).format(new Date()); const d=new Date(t+"T12:00:00Z");
      d.setUTCDate(d.getUTCDate()+(a.kind==="ECHEQ"?20:7)); const f=d.toISOString().slice(0,10);
      const r=await A.comCreate(a.kind, cl.id, "", a.kind==="ECHEQ"?{amount:180000, due_date:f}:{amount:250000, installments:1, first_due:f}, null, a.op);
      return {id:r.id, number:r.number, cliente:cl.razon_social}}''', {'op': op, 'kind': kind})
async def mis(pg, rid):   # Comercial: «Nueva solicitud» → Mis solicitudes (recientes) → tocar SU solicitud
    await push_later(pg); await pg.evaluate('()=>{location.hash="#/autorizaciones?v=comercial"}'); await pg.wait_for_timeout(1500); await push_later(pg)
    await tap(pg, f'#cRecent [data-select="{rid}"]'); await pg.wait_for_timeout(1200)
async def poll_alarm(pg): await pg.evaluate('async()=>{ if(window.__okdComAlarm&&window.__okdComAlarm.poll) await window.__okdComAlarm.poll(); }'); await pg.wait_for_timeout(700)
async def pedir(pg, motivo):
    await tap(pg, '#rUrgentBtn'); await pg.wait_for_selector('#uReason')
    modal = await pg.evaluate('()=>{const m=document.querySelector("[data-urg-modal]"); return {txt:m.innerText.replace(/\\s+/g," "), selects:m.querySelectorAll("select").length, inputs:[...m.querySelectorAll("input,textarea")].map(x=>x.id)}}')
    await pg.fill('#uReason', motivo); await tap(pg, '#uGo'); await pg.wait_for_timeout(1400)
    toast = await pg.evaluate('()=>(document.getElementById("comToast")||{}).innerText||""')
    return modal, toast
async def main():
    os.makedirs(OUT, exist_ok=True); srv = dp.serve()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
            try:
                ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2); pg = await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
                await pg.goto(f'http://127.0.0.1:{dp.PORT}/'); await pg.evaluate('()=>localStorage.clear()')
                await dp.login(pg, 'admin@okdespacho.demo'); await pg.wait_for_timeout(1000)
                # destinatarios de PRUEBA: Franco = destinatario configurado (el que usa Despacho y el RESPALDO), Gabriela = escalamiento
                await pg.evaluate('async()=>{await window.OKD_ONLINE.api.comSetAlarmSettings({initial_user:"u-franco", escalation_users:["u-gabriela"]})}')
                # 14/12: estas pruebas cubren la URGENCIA MANUAL; la alarma automática de nueva solicitud se apaga aquí (interruptor alarm_new_request) y se prueba aparte en run_com_alarma_nueva.py
                await pg.evaluate('()=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); d.com.settings.alarm_new_request=false; localStorage.setItem("okd_online_demo_v2", JSON.stringify(d))}')
                await relog(pg, 'comercial.montecaseros@okdespacho.demo')
                fin = await crear(pg, 'e2e-com-fin', 'FINANCIACION'); chq = await crear(pg, 'e2e-com-chq', 'ECHEQ'); fin2 = await crear(pg, 'e2e-com-fin2', 'FINANCIACION'); otra = await crear(pg, 'e2e-com-otra', 'FINANCIACION')
                # ===== AC-01 · FINANCIACIÓN PROPIA: desde «Mis solicitudes», sin elegir destinatario ni recargar datos =====
                await mis(pg, fin['id']); e0 = await pg.evaluate(ESTADO)
                await pg.evaluate('()=>{const b=document.getElementById("rUrgentBtn"); if(b) b.scrollIntoView({block:"center"})}'); await pg.wait_for_timeout(300)
                await pg.screenshot(path=os.path.join(OUT, '0_comercial_boton_movil.png'))
                modal, toast = await pedir(pg, 'El cliente está en el mostrador esperando la mercadería')
                e1 = await pg.evaluate(ESTADO); db1 = await pg.evaluate(DB, fin['id'])
                await pg.screenshot(path=os.path.join(OUT, '1_comercial_solicitud_urgente_movil.png'))
                res('AC-01 FINANCIACIÓN PROPIA [móvil · toque físico]: el Comercial abre SU solicitud pendiente desde «Mis solicitudes» y toca «Solicitar aprobación urgente»; el único dato es el MOTIVO (mismo campo que Despacho), sin destinatario; la alarma queda Pendiente de atención con el aviso a su APROBADOR ASIGNADO',
                    e0['boton'] and modal['selects'] == 0 and modal['inputs'] == ['uReason'] and 'Wilfredo' in modal['txt'] and 'Alarma enviada · Pendiente de atención' in toast and 'Wilfredo' in toast
                    and e1['estado'] == 'PENDIENTE' and not e1['boton'] and 'Comercial Montecaseros (Comercial)' in e1['texto'] and 'Aviso a Wilfredo' in e1['texto']
                    and len(db1['alarmas']) == 1 and db1['alarmas'][0]['initial'] == 'u-wilfredo' and db1['alarmas'][0]['raised_by'] == 'u-com-mc'
                    and [a['u'] for a in db1['avisos'] if a['t'] == 'COM_ALARMA'] == ['u-wilfredo'], {'modal': modal['txt'][:200], 'toast': toast[:120], 'estado': e1['texto'][:220], 'db': db1})
                # ===== AC-02 · al REABRIRLA desde el Historial se ve la alarma activa (quién y cuándo) y no se ofrece otra =====
                await pg.evaluate('()=>{location.hash="#/autorizaciones?v=historial"}'); await pg.wait_for_timeout(1500); await push_later(pg)
                await tap(pg, f'[data-hid="{fin["id"]}"]'); await pg.wait_for_timeout(1500); e2 = await pg.evaluate(ESTADO)
                res('AC-02 al reabrirla desde el HISTORIAL («Mis solicitudes»): muestra la alarma ACTIVA, quién la pidió (Comercial) y cuándo; no ofrece otra',
                    e2['estado'] == 'PENDIENTE' and not e2['boton'] and 'pedida por Comercial Montecaseros (Comercial)' in e2['texto'], e2['texto'][:200])
                # ===== AC-03 · el APROBADOR recibe el aviso, abre la solicitud CORRECTA desde la alarma y la atiende (atender ≠ decidir) =====
                await relog(pg, 'wilfredo@okdespacho.demo'); await pg.wait_for_timeout(1200); await poll_alarm(pg)
                alarm1 = db1['alarmas'][0]['id']
                card = await pg.evaluate('(n)=>{const c=[...document.querySelectorAll("#comAlarm .al-card")].find(x=>x.innerText.includes(n)); return c?c.innerText.replace(/\\s+/g," "):null}', fin['number'])
                await pg.screenshot(path=os.path.join(OUT, '2_aprobador_recibe_alarma_movil.png'))
                await tap(pg, f'[data-al-open-req="{alarm1}"]'); await pg.wait_for_timeout(1500)
                abierta = await pg.evaluate('()=>{const s=document.querySelector("[data-alarma-sol]"); return s?{id:s.dataset.alarmaSol, txt:s.innerText.replace(/\\s+/g," ").slice(0,220)}:null}')
                await pg.screenshot(path=os.path.join(OUT, '3_aprobador_abre_solicitud_movil.png'))
                await pg.evaluate('()=>{const x=document.querySelector("#comAlarm [data-al-expand]"); if(x) x.click()}'); await pg.wait_for_timeout(400)
                await tap(pg, f'#comAlarm [data-al-attend="{alarm1}"]'); await pg.wait_for_timeout(1500); db3 = await pg.evaluate(DB, fin['id'])
                res('AC-03 el APROBADOR ASIGNADO (Wilfredo) recibe la alarma que nombra la autorización y quién la pidió, abre ESA solicitud desde el aviso y la ATIENDE; la solicitud sigue PENDIENTE (atender no decide) y el respaldo (Franco) no recibió nada',
                    bool(card) and ('autorización ' + fin['number']) in card and abierta and abierta['id'] == fin['id'] and db3['alarmas'][0]['status'] == 'ATENDIDA'
                    and db3['alarmas'][0]['attended_by'] == 'u-wilfredo' and db3['estado'] == 'PENDIENTE' and not any(a['u'] == 'u-franco' for a in db3['avisos']), {'aviso': (card or '')[:160], 'abierta': abierta, 'db': db3})
                # ===== AC-04 · el Comercial ve quién la atendió y cuándo =====
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); await mis(pg, fin['id']); e4 = await pg.evaluate(ESTADO)
                res('AC-04 el Comercial vuelve a su solicitud: «Alarma atendida · por Wilfredo · fecha y hora», pedida por él', e4['estado'] == 'ATENDIDA' and 'Wilfredo' in e4['texto'] and 'Comercial Montecaseros' in e4['texto'], e4['texto'][:200])
                # ===== AC-05 · E-CHEQ: urgencia y se APRUEBA con la alarma activa → la alarma FINALIZA y deja de sonar =====
                await mis(pg, chq['id']); m5, t5 = await pedir(pg, 'El cliente necesita depositar el e-cheq hoy')
                db5a = await pg.evaluate(DB, chq['id'])
                await relog(pg, 'wilfredo@okdespacho.demo'); await pg.wait_for_timeout(1000); await poll_alarm(pg)
                suena = await pg.evaluate('(n)=>[...document.querySelectorAll("#comAlarm .al-card")].some(x=>x.innerText.includes(n))', chq['number'])
                v = await pg.evaluate('(id)=>JSON.parse(localStorage.getItem("okd_online_demo_v2")).com.requests.find(q=>q.id===id).version', chq['id'])
                await pg.evaluate('async(a)=>await window.OKD_ONLINE.api.comDecide(a.id, a.v, "APROBAR", null, null)', {'id': chq['id'], 'v': v})
                await pg.evaluate('(id)=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); (d.com.alarms||[]).filter(a=>a.request_id===id).forEach(a=>{a.escalate_at=new Date(Date.now()-1000).toISOString()}); localStorage.setItem("okd_online_demo_v2", JSON.stringify(d));}', chq['id'])
                await poll_alarm(pg); await pg.wait_for_timeout(600)
                suena2 = await pg.evaluate('(n)=>[...document.querySelectorAll("#comAlarm .al-card")].some(x=>x.innerText.includes(n))', chq['number'])
                db5 = await pg.evaluate(DB, chq['id'])
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); await mis(pg, chq['id']); e5 = await pg.evaluate(ESTADO)
                res('AC-05 ACEPTACIÓN DE E-CHEQ: el Comercial pide la urgencia, el aviso le suena al aprobador asignado; al APROBARLA con la alarma activa la alarma FINALIZA: deja de sonar, NO escala aunque venza el plazo y el Comercial ve «Alarma finalizada» sin botón',
                    'Alarma enviada · Pendiente de atención' in t5 and db5a['alarmas'][0]['initial'] == 'u-wilfredo' and suena and not suena2 and db5['estado'] == 'APROBADA'
                    and db5['alarmas'][0]['status'] == 'CANCELADA' and db5['alarmas'][0]['escalated_to'] == [] and not any(a['t'] == 'COM_ALARMA_ESCALADA' for a in db5['avisos'])
                    and all(a['read'] for a in db5['avisos'] if a['t'] == 'COM_ALARMA') and e5['estado'] == 'FINALIZADA' and 'APROBADA' in e5['texto'] and not e5['boton'], {'estado': e5['texto'][:200], 'db': db5})
                # ===== AC-06 · ESCALAMIENTO con reloj simulado (financiación propia) =====
                await mis(pg, fin2['id']); await pedir(pg, 'Necesito la aprobación antes del cierre de caja')
                await pg.evaluate('(id)=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); (d.com.alarms||[]).filter(a=>a.request_id===id).forEach(a=>{a.escalate_at=new Date(Date.now()-1000).toISOString()}); localStorage.setItem("okd_online_demo_v2", JSON.stringify(d));}', fin2['id'])
                await relog(pg, 'gabriela@okdespacho.demo'); await pg.wait_for_timeout(1000); await poll_alarm(pg)
                card6 = await pg.evaluate('(n)=>{const c=[...document.querySelectorAll("#comAlarm .al-card")].find(x=>x.innerText.includes(n)); return c?c.innerText.replace(/\\s+/g," "):null}', fin2['number'])
                db6 = await pg.evaluate(DB, fin2['id'])
                await poll_alarm(pg); db6b = await pg.evaluate(DB, fin2['id'])
                res('AC-06 sin atención (reloj simulado): ESCALA a los destinatarios configurados (Gabriela) con aviso que nombra la autorización; consultar de nuevo no vuelve a escalar',
                    bool(card6) and db6['alarmas'][0]['escalated_to'] == ['u-gabriela'] and [a['u'] for a in db6['avisos'] if a['t'] == 'COM_ALARMA_ESCALADA'] == ['u-gabriela']
                    and len([a for a in db6b['avisos'] if a['t'] == 'COM_ALARMA_ESCALADA']) == 1, {'aviso': (card6 or '')[:140], 'db': db6})
                # ===== AC-07 · DESPACHO ve la alarma que pidió el Comercial (activa, quién y cuándo) y no crea otra; y viceversa =====
                await relog(pg, 'operario@okdespacho.demo'); await base.abrir(pg, fin2['id']); e7 = await pg.evaluate(ESTADO)
                await base.abrir(pg, otra['id']); await pedir(pg, 'Despacho la pide primero para el mismo cliente')
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); await mis(pg, otra['id']); e7b = await pg.evaluate(ESTADO)
                db7 = [await pg.evaluate(DB, x['id']) for x in (fin2, otra)]
                res('AC-07 UNA alarma por solicitud: Despacho ve ACTIVA la que pidió el Comercial (pedida por Comercial Montecaseros, con fecha) sin botón; si la pide Despacho, el Comercial la ve activa (pedida por Despacho) sin botón; la de Despacho va a SU destinatario configurado (Franco)',
                    e7['estado'] == 'PENDIENTE' and not e7['boton'] and 'Comercial Montecaseros (Comercial)' in e7['texto'] and e7b['estado'] == 'PENDIENTE' and not e7b['boton'] and '(Despacho)' in e7b['texto']
                    and len(db7[0]['alarmas']) == 1 and len(db7[1]['alarmas']) == 1 and db7[1]['alarmas'][0]['initial'] == 'u-franco', {'despacho_ve': e7['texto'][:160], 'comercial_ve': e7b['texto'][:160]})
                # ===== AC-08 · YA DECIDIDA: sin botón; el servidor responde NOT_PENDING =====
                r8 = await pg.evaluate('async(id)=>await window.OKD_ONLINE.api.comAlarmRaiseRequest(id, "Intento sobre una ya aprobada", "e2e-ac-08")', chq['id'])
                res('AC-08 solicitud YA DECIDIDA: no se ofrece el botón y un intento directo responde NOT_PENDING (no se envía nada)', r8.get('code') == 'NOT_PENDING' and not e5['boton'], r8)
                # ===== AC-09 · SOLICITUD AJENA: otro Comercial no puede pedir la urgencia (ni ver su alarma) =====
                await relog(pg, 'comercial.sanjuan@okdespacho.demo')
                r9 = await pg.evaluate('''async(id)=>{const A=window.OKD_ONLINE.api; let a,b; try{a=await A.comAlarmRaiseRequest(id,"Intento sobre una solicitud ajena","e2e-ac-09")}catch(e){a="ERR "+(e.code||e.message)}
                  try{b=await A.comRequestAlarm(id)}catch(e){b="ERR "+(e.code||e.message)} return {a:String(typeof a==="string"?a:JSON.stringify(a)),b:String(typeof b==="string"?b:JSON.stringify(b))}}''', fin2['id'])
                res('AC-09 SOLICITUD AJENA: otro Comercial recibe FORBIDDEN al pedir la urgencia y al consultar la alarma', 'FORBIDDEN' in r9['a'] and 'FORBIDDEN' in r9['b'], r9)
                # ===== AC-10 · RESPALDO: sin aprobador asignado activo, el aviso va al destinatario configurado de Despacho y la pantalla lo dice =====
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); resp = await crear(pg, 'e2e-com-resp', 'FINANCIACION')
                await pg.evaluate('(id)=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); d.com.requests.find(q=>q.id===id).assigned_approver_id=null; localStorage.setItem("okd_online_demo_v2", JSON.stringify(d));}', resp['id'])
                await pg.reload(); await pg.wait_for_timeout(1200); await mis(pg, resp['id']); m10, t10 = await pedir(pg, 'Solicitud sin aprobador asignado en este momento')
                e10 = await pg.evaluate(ESTADO); db10 = await pg.evaluate(DB, resp['id'])
                res('AC-10 sin aprobador asignado: se aplica el RESPALDO de Despacho (Franco) y la pantalla informa a quién se avisó y por qué',
                    db10['alarmas'][0]['initial'] == 'u-franco' and 'Franco' in t10 and 'respaldo configurado' in e10['texto'], {'toast': t10[:120], 'estado': e10['texto'][:200]})
                # ===== AC-11 · capturas de escritorio (Comercial y aprobador) =====
                await pg.set_viewport_size({'width': 1366, 'height': 900}); await mis(pg, fin2['id']); await pg.wait_for_timeout(600)
                await pg.evaluate('()=>{const b=document.getElementById("rUrgent"); if(b) b.scrollIntoView({block:"start"}); window.scrollBy(0,-120)}'); await pg.wait_for_timeout(300)
                await pg.screenshot(path=os.path.join(OUT, '4_comercial_detalle_escritorio.png'))
                await relog(pg, 'wilfredo@okdespacho.demo'); await pg.wait_for_timeout(1000); await poll_alarm(pg)
                await pg.screenshot(path=os.path.join(OUT, '5_aprobador_alarma_escritorio.png'))
                ring11 = await pg.evaluate('()=>document.querySelectorAll("#comAlarm .al-card").length')
                res('AC-11 escritorio: el Comercial ve el estado de su alarma; el aprobador (destinatario inicial de la financiación escalada) la ve sonar', ring11 >= 1, ring11)
                # ===== AC-12 · el Comercial NO puede atender su propia alarma =====
                r12 = await pg.evaluate('''async(id)=>{ await window.OKD_ONLINE.api.logout && 0; return null }''', None)
                await relog(pg, 'comercial.montecaseros@okdespacho.demo')
                a12 = (await pg.evaluate(DB, fin2['id']))['alarmas'][0]['id']
                r12 = await pg.evaluate('async(id)=>{try{return await window.OKD_ONLINE.api.comAlarmAttend(id, 1)}catch(e){return {err:e.code||e.message}}}', a12)
                res('AC-12 el Comercial que pidió la urgencia NO puede atenderla (la atención queda para el aprobador)', (r12 or {}).get('code') == 'FORBIDDEN', r12)
            finally: await b.close()
    finally: srv.terminate()
    ok = sum(1 for r in R if r[1] == 'PASS'); print('TOTAL', ok, 'PASS /', len(R) - ok, 'FAIL · esperados', EXPECTED)
    return R
if __name__ == '__main__':
    try: rr = asyncio.run(main())
    except Exception as e: traceback.print_exc(); print('ERROR:', repr(e)); sys.exit(2)
    if len(rr) != EXPECTED: print('ERROR: se ejecutaron %d de %d' % (len(rr), EXPECTED)); sys.exit(2)
    sys.exit(1 if any(r[1] != 'PASS' for r in rr) else 0)
