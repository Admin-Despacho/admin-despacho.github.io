"""E2E (demo, navegador REAL, toques FÍSICOS) · ALARMA AUTOMÁTICA EN CIRCUITO al llegar una solicitud comercial (14/12/2026).
Comercial envía su solicitud → suena SOLO para el titular (aprobador asignado; aquí Franco) → al minuto Gabriela → luego Wilfredo → vuelve a empezar.
Quien la ATIENDE la apaga para todos. El paso del tiempo se simula ubicando el inicio del circuito N minutos (+5 s) antes de ahora, antes de cada mirada (= servidor). Datos de prueba; sin envíos reales.
Uso: run_com_alarma_nueva.py <dist-demo> [carpeta de capturas]"""
import asyncio, os, sys, traceback
sys.path.insert(0, os.path.dirname(__file__))
import run_driver_perfiles as dp
import run_com_circuito as cc
import run_com_alarma_solicitud as base
import run_com_alarma_comercial as acom
from playwright.async_api import async_playwright
R = []; EXPECTED = 7
DIST = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', '..', 'dist-demo'); dp.DIST = DIST; dp.PORT = 4537
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), 'out', 'alarma_nueva')
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:520])); print('..', ' | '.join(R[-1]), flush=True)
tap, push_later, relog = base.tap, base.push_later, base.relog
PASAR = '''(seg)=>{const corre=L=>(L||[]).filter(a=>a.chain&&a.status==="PENDIENTE_ATENCION").forEach(a=>{a.chain_start=new Date(Date.now()-seg*1000).toISOString()});
  const A=window.OKD_ONLINE&&window.OKD_ONLINE.api; if(A&&A.db&&A.db.com){corre(A.db.com.alarms); A._save();} else {const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); corre(d.com.alarms); localStorage.setItem("okd_online_demo_v2", JSON.stringify(d))}}'''
PANEL = '()=>{const p=document.querySelector("#comAlarm [data-al-panel]"); const t=document.querySelector("#comAlarm .al-title"); return {panel:!!p, titulo:t?t.innerText:"", txt:p?p.innerText.replace(/\\s+/g," "):"", ringing:!!(window.__okdComAlarm&&window.__okdComAlarm.ringing)}}'
async def ver(pg, email, minuto=None):   # mira la pantalla de esa persona en el minuto indicado del circuito
    if minuto is not None: await pg.evaluate(PASAR, minuto * 60 + 5)
    await relog(pg, email); await pg.wait_for_timeout(1000); await acom.poll_alarm(pg); return await pg.evaluate(PANEL)
async def main():
    os.makedirs(OUT, exist_ok=True); srv = dp.serve()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
            try:
                ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2); pg = await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
                await pg.goto(f'http://127.0.0.1:{dp.PORT}/'); await pg.evaluate('()=>localStorage.clear()')
                await dp.login(pg, 'admin@okdespacho.demo'); await pg.wait_for_timeout(1000)
                # titular de Montecaseros = Franco; orden aprobado: Gabriela → Wilfredo
                await pg.evaluate('''async()=>{const A=window.OKD_ONLINE.api; await A.comSetAlarmSettings({initial_user:"u-wilfredo", escalation_users:["u-franco","u-gabriela"]}); await A.comSetRouting("SUCURSAL:MONTECASEROS","u-franco");
                  const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); d.com.alarmCfg.request_chain=["u-gabriela","u-wilfredo"]; localStorage.setItem("okd_online_demo_v2", JSON.stringify(d))}''')
                await relog(pg, 'comercial.montecaseros@okdespacho.demo')
                s = await acom.crear(pg, 'e2e-nueva-1', 'ECHEQ')
                db = await pg.evaluate('(id)=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); return (d.com.alarms||[]).filter(a=>a.request_id===id).map(a=>({chain:a.chain,status:a.status}))}', s['id'])
                res('NS-01 Comercial envía la solicitud como siempre → se crea UNA alarma automática con el circuito Franco (titular) → Gabriela → Wilfredo', len(db) == 1 and db[0]['chain'] == ['u-franco', 'u-gabriela', 'u-wilfredo'], db)
                fr = await ver(pg, 'franco@okdespacho.demo', 0); await pg.screenshot(path=os.path.join(OUT, '1_titular_suena_movil.png'))
                ga = await ver(pg, 'gabriela@okdespacho.demo', 0); wi = await ver(pg, 'wilfredo@okdespacho.demo', 0)
                res('NS-02 minuto 0: suena SOLO para el titular, con título «NUEVA SOLICITUD COMERCIAL», el número de la autorización y a quién pasa si no la atiende',
                    fr['ringing'] and 'NUEVA SOLICITUD COMERCIAL' in fr['titulo'] and s['number'] in fr['txt'] and 'Te toca a vos' in fr['txt'] and 'Gabriela' in fr['txt'] and not ga['ringing'] and not wi['ringing'], {'fr': fr['txt'][:260], 'ga': ga['ringing'], 'wi': wi['ringing']})
                ga = await ver(pg, 'gabriela@okdespacho.demo', 1); await pg.screenshot(path=os.path.join(OUT, '2_gabriela_suena_movil.png'))
                fr = await ver(pg, 'franco@okdespacho.demo', 1)
                res('NS-03 al minuto sin atender pasa a Gabriela y deja de sonar en el titular', ga['ringing'] and 'Wilfredo' in ga['txt'] and not fr['ringing'], {'ga': ga['txt'][:200], 'fr': fr['ringing']})
                wi = await ver(pg, 'wilfredo@okdespacho.demo', 2); ga2 = await ver(pg, 'gabriela@okdespacho.demo', 2)
                res('NS-04 al segundo minuto pasa a Wilfredo (último) y deja de sonar en Gabriela', wi['ringing'] and not ga2['ringing'], {'wi': wi['txt'][:200]})
                fr = await ver(pg, 'franco@okdespacho.demo', 3); wi2 = await ver(pg, 'wilfredo@okdespacho.demo', 3)
                res('NS-05 nadie atendió → el circuito vuelve a empezar por el titular', fr['ringing'] and not wi2['ringing'], fr['txt'][:160])
                # 2.ª vuelta, minuto 4: le toca a Gabriela y la ATIENDE → se apaga para todos
                ga = await ver(pg, 'gabriela@okdespacho.demo', 4)
                alarm = await pg.evaluate('(id)=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); return (d.com.alarms||[]).find(a=>a.request_id===id).id}', s['id'])
                await pg.evaluate('()=>{const x=document.querySelector("#comAlarm [data-al-expand]"); if(x) x.click()}'); await pg.wait_for_timeout(300)
                await tap(pg, f'#comAlarm [data-al-attend="{alarm}"]'); await pg.wait_for_timeout(1500); await pg.screenshot(path=os.path.join(OUT, '3_gabriela_atiende_movil.png'))
                st = await pg.evaluate('(id)=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); const a=(d.com.alarms||[]).find(a=>a.request_id===id); return {status:a.status, by:a.attended_by, req:(d.com.requests.find(q=>q.id===id)||{}).status}}', s['id'])
                fr = await ver(pg, 'franco@okdespacho.demo', 6); wi = await ver(pg, 'wilfredo@okdespacho.demo', 7)
                res('NS-06 en la 2.ª vuelta Gabriela toca ATENDER (toque físico) → ATENDIDA por Gabriela; no vuelve a sonar para nadie aunque pasen los minutos; la solicitud sigue PENDIENTE (atender no decide)',
                    st['status'] == 'ATENDIDA' and st['by'] == 'u-gabriela' and st['req'] == 'PENDIENTE' and not fr['ringing'] and not wi['ringing'], st)
                await relog(pg, 'comercial.montecaseros@okdespacho.demo'); await acom.mis(pg, s['id']); e = await pg.evaluate(base.ESTADO)
                await pg.screenshot(path=os.path.join(OUT, '4_comercial_ve_atendida_movil.png'))
                res('NS-07 Comercial ve en su solicitud que la alarma fue atendida y por quién', e['estado'] == 'ATENDIDA' and 'Gabriela' in e['texto'], e['texto'][:200])
            finally: await b.close()
    except Exception as ex: traceback.print_exc(); print('ERROR:', repr(ex))
    finally: srv.terminate()
    ok = sum(1 for r in R if r[1] == 'PASS'); print(f'TOTAL {ok} PASS / {len(R) - ok} FAIL · esperados {EXPECTED}'); sys.exit(0 if ok == EXPECTED and len(R) == EXPECTED else 1)
if __name__ == '__main__': asyncio.run(main())
