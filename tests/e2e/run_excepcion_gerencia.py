"""E2E (demo, navegador REAL, toques FÍSICOS) · AUTORIZACIÓN EXCEPCIONAL DE GERENCIA POR WHATSAPP (23/12/2026).
Comercial: botón verde SOLO en rechazadas/devueltas · sin número configurado avisa · abre WhatsApp (wa.me interceptado, sin red) con el mensaje real y
el enlace individual · reenvío sin duplicar. Administración: campo «WhatsApp para autorizaciones excepcionales» SOLO en la edición de Andrea (valida,
normaliza, persiste). Andrea: el enlace abre DIRECTO la solicitud, SIN PIN; aprueba o rechaza con un toque (doble toque protegido); resultado
inmediato. Trazabilidad, Despacho, enlace sin efecto, acceso restringido, regreso al enlace después de ingresar, PIN intacto para los demás.
Celular (390×844) y escritorio (1366×900). Datos de la demo, FICTICIOS: no se envía ningún mensaje.
Uso: run_excepcion_gerencia.py <dist-demo> [carpeta de capturas]"""
import asyncio, os, sys, json, traceback, urllib.parse
sys.path.insert(0, os.path.dirname(__file__))
import run_driver_perfiles as dp
import run_com_circuito as cc
import run_com_alarma_solicitud as base
from playwright.async_api import async_playwright
R = []; EXPECTED = 31
DIST = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', '..', 'dist-demo'); dp.DIST = DIST; dp.PORT = 4577
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), 'out', 'excepcion_gerencia')
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:900])); print('..', ' | '.join(R[-1]), flush=True)
tap, push_later = base.tap, base.push_later
API = 'window.OKD_ONLINE.api'; BASEURL = f'http://127.0.0.1:{dp.PORT}/'
COM = 'comercial.montecaseros@okdespacho.demo'; WIL = 'wilfredo@okdespacho.demo'; ADM = 'gabriela@okdespacho.demo'; AND = 'andrea@okdespacho.demo'; DES = 'despacho@okdespacho.demo'
VIS = '()=>[...document.querySelectorAll(".rc4side, #rc4LegacyNav, #comNav [data-tab], #btnPublish, #operario, #adNav, [data-exc-home]")].filter(e=>e.offsetParent!==null||getComputedStyle(e).position==="fixed"&&e.getClientRects().length).length'   # partes VISIBLES de la app de despacho
TXT = '(s)=>{const e=document.querySelector(s); return e?e.innerText.replace(/\\s+/g," "):""}'
DB = '()=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")), c=d.com||{}, x=(c.exc||{items:[],settings:{}}); return {exc:x.items.map(i=>({id:i.id,req:i.request_id,v:i.request_version,st:i.status,by:i.resolved_by,note:i.note})), wa:x.settings.whatsapp, req:(c.requests||[]).map(q=>({id:q.id,n:q.number,st:q.status,v:q.version,as:q.decided_as,by:q.decided_by})), ev:(c.events||[]).filter(e=>/EXCEPCION|GERENCIA/.test(e.kind)).map(e=>[e.request_id,e.kind,e.actor_id]), audit:(d.auditLog||[]).filter(a=>/COM_GERENCIA|COM_EXCEPCION/.test(a.action)).map(a=>[a.action,a.actor_id])}}'
async def relog(pg, email): await cc.relog(pg, email); await pg.wait_for_timeout(500); await push_later(pg); await minimizar(pg)
async def minimizar(pg):
    if await pg.locator('#comAlarm [data-al-min]').count():
        try: await tap(pg, '#comAlarm [data-al-min]'); await pg.wait_for_timeout(300)
        except Exception: pass
async def toque(pg, css):
    await pg.evaluate('(s)=>{const e=document.querySelector(s); if(e) e.scrollIntoView({block:"center"})}', css); await pg.wait_for_timeout(200)
    try: await tap(pg, css)
    except Exception:
        info = await pg.evaluate('(s)=>{const e=document.querySelector(s); if(!e) return "no existe"; const r=e.getBoundingClientRect(); const t=document.elementFromPoint(r.x+r.width/2, r.y+r.height/2); return {r:[r.x,r.y,r.width,r.height], dis:e.disabled, top:t?(t.outerHTML||"").slice(0,200):null}}', css)
        await pg.screenshot(path=os.path.join(OUT, '_fallo_toque.png')); raise RuntimeError('toque ' + css + ' · ' + str(info))
async def vista(pg, h):
    await push_later(pg); await pg.evaluate('(h)=>{location.hash=h}', h); await pg.wait_for_timeout(1600); await push_later(pg); await minimizar(pg)
async def abrir_sol(pg, rid):   # Comercial: «Nueva solicitud» → Recientes → elegir la solicitud
    await vista(pg, '#/autorizaciones?v=comercial'); await pg.wait_for_selector('#cRecent'); await toque(pg, f'#cRecent [data-select="{rid}"]'); await pg.wait_for_timeout(900)
async def entrar_por_enlace(pg, link, email):   # SIN sesión: el enlace lleva al ingreso y, después, de vuelta a la solicitud
    await pg.goto('about:blank'); await pg.goto(link); await pg.wait_for_timeout(2500)   # carga completa, como al tocar el enlace en WhatsApp   # carga completa (como al tocar el enlace en WhatsApp)
    if await pg.locator('#loginEmail').count() and await pg.is_visible('#loginEmail'):
        await pg.fill('#loginEmail', email); await pg.fill('#loginPass', 'demo'); await pg.click('#loginBtn'); await pg.wait_for_timeout(3000)
    await push_later(pg)
async def main():
    os.makedirs(OUT, exist_ok=True); srv = dp.serve()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
            pg = None
            try:
                ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2); pg = await ctx.new_page()
                errores = []; pg.on('pageerror', lambda e: errores.append(str(e)[:200])); dialogos = []; pg.on('dialog', lambda d: (dialogos.append(d.message), asyncio.ensure_future(d.accept())))
                wa = []
                async def wa_stub(route): wa.append(route.request.url); await route.fulfill(status=200, body='WhatsApp (simulado QA, sin red)', content_type='text/plain')
                await ctx.route('https://wa.me/**', wa_stub)
                await pg.goto(BASEURL); await pg.evaluate('()=>localStorage.clear()')
                # ===== datos ficticios: tres financiaciones del comercial; Wilfredo rechaza una, devuelve otra y aprueba otra =====
                await relog(pg, COM)
                ids = await pg.evaluate('''async()=>{const A=%s, t=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),
                  d1=new Date(t+'T12:00:00Z'); d1.setUTCDate(d1.getUTCDate()+7); const f=d1.toISOString().slice(0,10);
                  const cl=(await A.comSearchClients('TECNO')).find(c=>c.selectable); const r=[];
                  for (const [m,k] of [[1250000,3],[1500000,3],[300000,2],[800000,2],[450000,2]]) r.push((await A.comCreate('FINANCIACION', cl.id, 'PED-EX-'+m, {amount:m, installments:k, frequency:'SEMANAL', first_due:f}, 'Cliente habitual (QA)', 'op-ex-'+m)).id);
                  return {rech:r[0], dev:r[1], apr:r[2], mod:r[3], pend:r[4], f}}''' % API)
                await relog(pg, WIL)
                await pg.evaluate('''async(x)=>{const A=%s; const v=id=>JSON.parse(localStorage.getItem("okd_online_demo_v2")).com.requests.find(q=>q.id===id).version;
                  await A.comDecide(x.rech, v(x.rech), 'RECHAZAR', null, 'El cliente registra compromisos pendientes.');
                  await A.comDecide(x.dev, v(x.dev), 'DEVOLVER', {amount:900000, installments:2, frequency:'SEMANAL', first_due:x.f}, 'Revisar el plazo y proponer dos cuotas.');
                  await A.comDecide(x.mod, v(x.mod), 'DEVOLVER', {amount:500000, installments:2, frequency:'SEMANAL', first_due:x.f}, 'Bajar el importe.');
                  await A.comDecide(x.apr, v(x.apr), 'APROBAR', null, null)}''' % API, ids)
                # ===== EX-01 · usuario de Gerencia: uno solo, Administrador General; el permiso es SOLO suyo =====
                u = await pg.evaluate('''()=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); const a=d.users.filter(u=>/andrea/i.test(u.full_name+u.email));
                  return {n:a.length, role:a[0]&&a[0].role, otros:d.users.filter(x=>x.id!=='u-andrea'&&x.permission_overrides&&x.permission_overrides['com.gerencia_excepcion']).length}}''')
                res('EX-01 Andrea es UN solo usuario (Administrador General, rol sin cambios) y el permiso de excepciones es solo suyo', u['n'] == 1 and u['role'] == 'ADMIN' and u['otros'] == 0, u)
                # ===== EX-02 · Comercial: botón SOLO en rechazada/devuelta; sin número → aviso =====
                await relog(pg, COM)
                vis = {}
                for k in ['pend', 'apr', 'rech', 'dev']:
                    await abrir_sol(pg, ids[k]); vis[k] = await pg.locator('[data-exc-go]').count()
                await abrir_sol(pg, ids['rech']); await pg.evaluate('()=>document.querySelector("[data-exc-box]").scrollIntoView({block:"center"})'); await pg.wait_for_timeout(300); await pg.screenshot(path=os.path.join(OUT, '01_boton_comercial_rechazada_movil.png'))
                tabs = await pg.evaluate('()=>[...document.querySelectorAll("#comNav [data-tab]")].map(b=>b.dataset.tab)')
                res('EX-02 el botón verde «Solicitar excepción a Gerencia» aparece SOLO en la rechazada y en la devuelta (no en pendiente ni aprobada); sin pestañas nuevas',
                    vis == {'pend': 0, 'apr': 0, 'rech': 1, 'dev': 1} and 'Solicitar excepción a Gerencia' in await pg.evaluate(TXT, '[data-exc-go]') and tabs == ['comercial', 'historial', 'preaprob', 'cuotas', 'pagos'], {'vis': vis, 'tabs': tabs})
                await toque(pg, '[data-exc-go]'); await pg.wait_for_timeout(900); m0 = await pg.evaluate(TXT, '[data-exc-msg]'); db = await pg.evaluate(DB)
                res('EX-03 sin número configurado: «El número de WhatsApp de Gerencia aún no ha sido configurado. Contactá a Administración.»; no abre nada ni registra nada',
                    'El número de WhatsApp de Gerencia aún no ha sido configurado. Contactá a Administración.' in m0 and not wa and not db['exc'], {'m0': m0, 'wa': wa})
                # ===== EX-04..07 · Administración: campo en la edición de Andrea =====
                await relog(pg, ADM); await vista(pg, '#/usuarios'); await pg.wait_for_selector('[data-pick]')
                async def editar(uid):
                    await toque(pg, f'[data-pick="{uid}"]'); await pg.wait_for_timeout(1300)
                    if not await pg.locator('#editModal').count(): await toque(pg, f'[data-act="edit"][data-id="{uid}"]'); await pg.wait_for_timeout(900)
                    await pg.wait_for_timeout(700)
                await editar('u-franco'); en_otro = await pg.locator('#nuWa').count()
                await editar('u-andrea'); en_andrea = await pg.locator('#nuWa').count(); lbl = await pg.evaluate(TXT, '[data-exc-wa-field]'); ph = await pg.get_attribute('#nuWa', 'placeholder')
                await pg.evaluate('()=>document.querySelector("#nuWa").scrollIntoView({block:"center"})'); await pg.screenshot(path=os.path.join(OUT, '02_campo_whatsapp_usuario_andrea_movil.png'))
                res('EX-04 el campo «WhatsApp para autorizaciones excepcionales» aparece SOLO al editar a Andrea (no en otros usuarios), vacío y opcional, con el ejemplo +54 9 261 XXXXXXX',
                    en_otro == 0 and en_andrea == 1 and 'WhatsApp para autorizaciones excepcionales' in lbl and ph == '+54 9 261 XXXXXXX' and await pg.input_value('#nuWa') == '', {'otro': en_otro, 'andrea': en_andrea, 'lbl': lbl})
                await pg.fill('#nuWa', '+54 9 26'); await toque(pg, '#editModal [id$="Save"], #editModal footer .btn.go, #editModal footer button:last-child'); await pg.wait_for_timeout(900)
                err = await pg.evaluate(TXT, '#umErr'); db = await pg.evaluate(DB)
                res('EX-05 número inválido: lo explica y NO guarda nada', 'WhatsApp' in err and db['wa'] is None and await pg.locator('#editModal').count() == 1, err)
                await pg.fill('#nuWa', '261 555-0101'); await toque(pg, '#editModal footer button:last-child'); await pg.wait_for_timeout(1500); db = await pg.evaluate(DB)
                await pg.reload(); await pg.wait_for_timeout(2500); await push_later(pg); await vista(pg, '#/usuarios'); await pg.wait_for_selector('[data-pick]'); await editar('u-andrea')
                tras = await pg.input_value('#nuWa'); nota = await pg.evaluate(TXT, '[data-exc-wa-field]')
                res('EX-06 guardado con espacios y guion → normalizado +5492615550101; persiste después de recargar y muestra quién y cuándo lo cambió (auditoría)',
                    db['wa'] == '+5492615550101' and tras == '+5492615550101' and 'Gabriela' in nota and ['COM_GERENCIA_WHATSAPP', 'u-gabriela'] in db['audit'], {'db': db['wa'], 'tras': tras, 'nota': nota})
                await pg.fill('#nuWa', '+54 9 261 555-0202'); await toque(pg, '#editModal footer button:last-child'); await pg.wait_for_timeout(1500); db = await pg.evaluate(DB)
                sinperm = 'NO'
                await relog(pg, COM); sinperm = await pg.evaluate('async()=>{try{await %s.comExcSetWhatsapp("u-andrea","+5492610000000"); return "OK"}catch(e){return String(e.message).split(":")[0]}}' % API)
                res('EX-07 modificación posterior guardada; un usuario sin permiso no puede cambiar el número (FORBIDDEN)', db['wa'] == '+5492615550202' and sinperm == 'FORBIDDEN', {'wa': db['wa'], 'sinperm': sinperm})
                # ===== EX-08..10 · Comercial pide la excepción: WhatsApp con el mensaje real y el último número =====
                await abrir_sol(pg, ids['rech']); await toque(pg, '[data-exc-go]'); await pg.wait_for_timeout(1500)
                db = await pg.evaluate(DB); m1 = await pg.evaluate(TXT, '[data-exc-msg]')
                u1 = wa[-1] if wa else ''; q1 = urllib.parse.urlparse(u1); texto = urllib.parse.parse_qs(q1.query).get('text', [''])[0]
                link = [l for l in texto.split('\n') if 'excepcion=' in l]; X1 = db['exc'][0]['id'] if db['exc'] else None
                res('EX-08 al tocar el botón se abre WhatsApp (wa.me) al ÚLTIMO número guardado, sin formularios; se registra la excepción y «Excepción solicitada» (canal WhatsApp)',
                    q1.netloc == 'wa.me' and q1.path == '/5492615550202' and len(db['exc']) == 1 and [ids['rech'], 'EXCEPCION_SOLICITADA', 'u-com-mc'] in db['ev'] and 'tocá Enviar' in m1.replace('Enviar.', 'Enviar'), {'url': u1[:120], 'm1': m1})
                res('EX-09 el mensaje lleva los datos reales (número, cliente, comercial, importe argentino, condición, resolución y motivo) y el enlace individual a la app oficial, sin credenciales',
                    all(s in texto for s in ['Hola Andrea 👋', 'Solicito una autorización excepcional', '📋 *Solicitud:* AUT-', '👤 *Cliente:*', '🧑‍💼 *Comercial:* Comercial Montecaseros', '💰 *Importe:* $ 1.250.000', '📌 *Condición:* Financiación propia en 3 cuotas semanales',
                        '🔴 *Resolución de Administración:* Rechazada', '📝 *Motivo:*\nEl cliente registra compromisos pendientes.', '*OK Accesorios*']) and link and link[0] == BASEURL + '#/autorizaciones?excepcion=' + X1 and not any(k in texto.lower() for k in ['token', 'password', 'contraseña', 'access']),
                    texto)
                await pg.screenshot(path=os.path.join(OUT, '03_whatsapp_abierto_comercial_movil.png'))
                n_wa = len(wa); await abrir_sol(pg, ids['rech']); await toque(pg, '[data-exc-go]'); await pg.wait_for_timeout(1500); db2 = await pg.evaluate(DB)
                res('EX-10 reenviar: abre WhatsApp otra vez con el MISMO enlace, sin duplicar la excepción ni el evento', len(wa) == n_wa + 1 and len(db2['exc']) == 1 and len(db2['ev']) == len(db['ev']) and X1 in urllib.parse.unquote(wa[-1]), {'exc': len(db2['exc'])})
                pend = await pg.evaluate(TXT, '[data-exc-estado]')
                res('EX-11 mientras la excepción está pendiente se ve «Excepción pendiente de Gerencia»: la operación sigue SIN autorización y se conserva la resolución original', 'Excepción pendiente de Gerencia' in pend and 'NO está autorizada' in pend and 'Motivo del rechazo' in await pg.evaluate(TXT, '.az'), pend)
                # ===== EX-12 · otro usuario con el enlace: acceso restringido =====
                await relog(pg, ADM); await pg.goto('about:blank'); await pg.goto(BASEURL + '#/autorizaciones?excepcion=' + X1); await pg.wait_for_timeout(2500); await push_later(pg); await minimizar(pg)
                rG = await pg.evaluate(TXT, 'body'); menuG = await pg.evaluate(VIS); await pg.screenshot(path=os.path.join(OUT, '04_enlace_reenviado_otro_admin_restringido.png'))
                res('EX-12 el enlace abierto por OTRO Administrador General: SOLO «Acceso restringido» (sin la app de despacho, sin datos comerciales ni botones)', menuG == 0 and 'Acceso restringido' in rG and 'compromisos pendientes' not in rG and await pg.locator('[data-exc-dec]').count() == 0, rG[:200])
                # ===== EX-13..16 · Andrea: enlace sin sesión → ingreso → DIRECTO a la solicitud, SIN PIN =====
                await pg.evaluate('async()=>{try{await window.OKD_ONLINE.api.signOut()}catch(e){}}')
                await entrar_por_enlace(pg, BASEURL + '#/autorizaciones?excepcion=' + X1, AND)
                pin = await pg.locator('#pinGate').count(); h = await pg.evaluate('()=>location.hash'); vista_a = await pg.evaluate(TXT, '[data-exc-view]')
                menu = await pg.evaluate(VIS)
                await pg.screenshot(path=os.path.join(OUT, '05_andrea_solicitud_directa_movil.png'), full_page=True)
                res('EX-13 primer ingreso de Andrea desde el enlace: después de la contraseña vuelve SOLA a la solicitud; NO configura ni pide PIN; SOLO la autorización excepcional (sin la app de despacho)', pin == 0 and 'excepcion=' + X1 in h and 'AUT-' in vista_a and menu == 0, {'pin': pin, 'h': h, 'menu': menu})
                res('EX-14 la vista muestra número, fecha, cliente, comercial, sucursal, importe, condición, cuotas, motivo destacado y los dos botones grandes',
                    all(s in vista_a for s in ['AUT-', 'Fecha', 'Comercial Montecaseros', 'Montecaseros', '$ 1.250.000', 'Financiación propia en 3 cuotas', 'Cuotas', 'Rechazada por Administración', 'El cliente registra compromisos pendientes.', 'APROBAR EXCEPCIONALMENTE', 'RECHAZAR']), vista_a[:600])
                bb = await pg.evaluate('()=>[...document.querySelectorAll("[data-exc-dec]")].map(b=>{const r=b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]})')
                res('EX-15 botones cómodos para una mano en el celular (ancho completo, ≥ 56 px de alto)', all(w >= 330 and hh >= 56 for w, hh in bb), bb)
                await pg.evaluate('()=>{localStorage.setItem("okd_pin_v1_u-andrea_last", JSON.stringify({at:Date.now()-3*864e5, day:"2000-01-01"}))}')
                await pg.reload(); await pg.wait_for_timeout(2500); pin2 = await pg.locator('#pinGate').count(); still = await pg.locator('[data-exc-view]').count()
                res('EX-16 «cerrar y volver a abrir Chrome», días después y tras inactividad: la sesión sigue y NO hay PIN (otros admins sí lo tienen, ver EX-27)', pin2 == 0 and still == 1, {'pin2': pin2, 'still': still})
                # ===== EX-17..19 · aprobar: dos toques, doble toque protegido, resultado inmediato =====
                await pg.evaluate('()=>{const b=document.querySelector("[data-exc-dec=APROBAR]"); b.scrollIntoView({block:"center"}); b.click(); b.click(); document.querySelector("[data-exc-dec=RECHAZAR]").click()}')
                await pg.wait_for_timeout(1500); r_and = await pg.evaluate(TXT, '[data-exc-resultado]'); db = await pg.evaluate(DB)
                await pg.screenshot(path=os.path.join(OUT, '06_andrea_aprobada_resultado_movil.png'))
                ex = [e for e in db['exc'] if e['id'] == X1][0]; rq = [q for q in db['req'] if q['id'] == ids['rech']][0]
                res('EX-17 Andrea APRUEBA con un toque: sin «¿Está segura?», resultado inmediato «APROBADA POR EXCEPCIÓN DE GERENCIA» con su nombre y hora',
                    'APROBADA POR EXCEPCIÓN DE GERENCIA' in r_and and 'Andrea Atencio' in r_and and not dialogos, {'r': r_and, 'dialogos': dialogos})
                res('EX-18 doble toque (y un toque en «Rechazar» al mismo tiempo): UNA sola decisión registrada', ex['st'] == 'APROBADA' and len([e for e in db['ev'] if e[0] == ids['rech'] and e[1] == 'APROBADA_EXCEPCION_GERENCIA']) == 1 and len([e for e in db['ev'] if e[0] == ids['rech'] and e[1] == 'EXCEPCION_RECHAZADA_GERENCIA']) == 0, db['ev'])
                res('EX-19 la solicitud queda APROBADA (GERENCIA_EXCEPCION, a nombre de Andrea), versión nueva; queda en la auditoría', rq['st'] == 'APROBADA' and rq['as'] == 'GERENCIA_EXCEPCION' and rq['by'] == 'u-andrea' and ['COM_EXCEPCION_APROBADA', 'u-andrea'] in db['audit'], rq)
                await pg.reload(); await pg.wait_for_timeout(2500); ya = await pg.evaluate(TXT, '[data-exc-view]')
                res('EX-20 si vuelve a abrir el enlace ya resuelto: muestra el resultado, la fecha y quién resolvió, SIN botones', 'APROBADA POR EXCEPCIÓN DE GERENCIA' in ya and await pg.locator('[data-exc-dec]').count() == 0, ya[-300:])
                # ===== EX-21..22 · Comercial y Despacho ven la aprobación; trazabilidad completa =====
                await relog(pg, COM); await abrir_sol(pg, ids['rech'])
                det = await pg.evaluate(TXT, '.az'); evs = await pg.evaluate('()=>[...document.querySelectorAll(".az-tl [data-ev]")].map(e=>e.dataset.ev)')
                pill = await pg.evaluate(TXT, '.az .pill'); boton = await pg.locator('[data-exc-go]').count()
                await pg.evaluate('()=>document.querySelector(".az-tl").scrollIntoView({block:"start"})'); await pg.screenshot(path=os.path.join(OUT, '07_trazabilidad_comercial_movil.png'))
                res('EX-21 Comercial ve «Aprobada por excepción de Gerencia» (Andrea, fecha y hora) y la trazabilidad completa en orden; el rechazo original se conserva; ya no hay botón',
                    'Aprobada por excepción de Gerencia' in pill and 'APROBADA POR EXCEPCIÓN DE GERENCIA' in det and 'Andrea Atencio' in det and evs[:5] == ['ENVIADA', 'PENDIENTE', 'RECHAZADA', 'EXCEPCION_SOLICITADA', 'APROBADA_EXCEPCION_GERENCIA'] and 'Motivo del rechazo (resolución original de Administración)' in det and boton == 0,
                    {'pill': pill, 'evs': evs})
                alerta = await pg.evaluate('async(id)=>{const A=%s; const q=JSON.parse(localStorage.getItem("okd_online_demo_v2")).com.requests.find(x=>x.id===id); return await A.comOrderAlerts([q.order_ref], [])}' % API, ids['rech'])
                await relog(pg, ADM); await vista(pg, '#/autorizaciones?v=despacho'); await pg.wait_for_timeout(1200)
                seg = await pg.evaluate(TXT, '#comMain'); await pg.screenshot(path=os.path.join(OUT, '08_seguimiento_despacho_admin.png'))
                a0 = (alerta or [{}])[0] if isinstance(alerta, list) else {}
                res('EX-22 Despacho la reconoce como autorización válida (sin «CONSULTAR APROBACIÓN», con condiciones) y Seguimiento la muestra distinguida', a0.get('status') == 'APROBADA' and not a0.get('alert') and 'Aprobada por excepción de Gerencia' in seg, {'alerta': a0, 'seg': seg[:300]})
                # ===== EX-23..24 · devuelta: Andrea RECHAZA con observación; solicitud modificada: enlace sin efecto =====
                await relog(pg, COM); await abrir_sol(pg, ids['dev']); await toque(pg, '[data-exc-go]'); await pg.wait_for_timeout(1400)
                texto2 = urllib.parse.parse_qs(urllib.parse.urlparse(wa[-1]).query).get('text', [''])[0]
                await abrir_sol(pg, ids['mod']); await toque(pg, '[data-exc-go]'); await pg.wait_for_timeout(1400)
                await pg.evaluate('async(id)=>{const A=%s; const q=JSON.parse(localStorage.getItem("okd_online_demo_v2")).com.requests.find(x=>x.id===id); await A.comRespond(id, q.version, true, "Acepto (QA)")}' % API, ids['mod'])
                db = await pg.evaluate(DB); X2 = [e for e in db['exc'] if e['req'] == ids['dev']][0]['id']; X3 = [e for e in db['exc'] if e['req'] == ids['mod']][0]['id']
                await relog(pg, AND); await pg.goto('about:blank'); await pg.goto(BASEURL + '#/autorizaciones?excepcion=' + X2); await pg.wait_for_timeout(2800)
                v2 = await pg.evaluate(TXT, '[data-exc-view]')
                await pg.fill('#excNote', 'Mantengo la propuesta de Administración.'); await toque(pg, '[data-exc-dec="RECHAZAR"]'); await pg.wait_for_timeout(1500)
                r2 = await pg.evaluate(TXT, '[data-exc-resultado]'); db = await pg.evaluate(DB); rq2 = [q for q in db['req'] if q['id'] == ids['dev']][0]
                await pg.screenshot(path=os.path.join(OUT, '09_andrea_rechaza_devuelta_movil.png'))
                res('EX-23 devuelta: el mensaje dice «Devuelta a Comercial» y pide las condiciones ORIGINALES; Andrea RECHAZA con observación opcional: sigue sin autorización (DEVUELTA)',
                    '🟠 *Resolución de Administración:* Devuelta a Comercial' in texto2 and '$ 1.500.000' in texto2 and 'Propuesta de Administración' in v2 and 'EXCEPCIÓN RECHAZADA POR GERENCIA' in r2 and 'Mantengo la propuesta' in r2 and rq2['st'] == 'DEVUELTA' and rq2['as'] is None,
                    {'r2': r2, 'st': rq2})
                await pg.goto('about:blank'); await pg.goto(BASEURL + '#/autorizaciones?excepcion=' + X3); await pg.wait_for_timeout(2800); v3 = await pg.evaluate(TXT, '[data-exc-view]')
                res('EX-24 enlace de una solicitud corregida y reenviada después: «Este enlace ya no es válido», sin botones', 'ya no es válido' in v3 and await pg.locator('[data-exc-dec]').count() == 0, v3[-250:])
                await relog(pg, COM); await abrir_sol(pg, ids['dev']); dev_det = await pg.evaluate(TXT, '.az'); boton2 = await pg.locator('[data-exc-go]').count()
                res('EX-25 Comercial ve «EXCEPCIÓN RECHAZADA POR GERENCIA» y ya no puede pedir otra para esa versión (sigue pudiendo aceptar o retirar como siempre)', 'EXCEPCIÓN RECHAZADA POR GERENCIA' in dev_det and boton2 == 0 and await pg.locator('#rAccept').count() == 1, {'boton': boton2})
                # ===== EX-26 · sin conexión: nunca se informa una aprobación no confirmada =====
                await relog(pg, WIL); await pg.evaluate('async(x)=>{const A=%s; const q=JSON.parse(localStorage.getItem("okd_online_demo_v2")).com.requests.find(q=>q.id===x); await A.comDecide(x, q.version, "RECHAZAR", null, "Sin cupo disponible (QA)")}' % API, ids['pend'])
                await relog(pg, COM); await abrir_sol(pg, ids['pend']); await toque(pg, '[data-exc-go]'); await pg.wait_for_timeout(1400)
                db = await pg.evaluate(DB); X4 = [e for e in db['exc'] if e['req'] == ids['pend']][0]['id']
                await relog(pg, AND); await pg.goto('about:blank'); await pg.goto(BASEURL + '#/autorizaciones?excepcion=' + X4); await pg.wait_for_timeout(2800)
                await ctx.set_offline(True)
                await pg.evaluate('()=>{const A=%s; A.__orig=A.comExcResolve; A.comExcResolve=async()=>{throw new TypeError("Failed to fetch")}}' % API)
                await toque(pg, '[data-exc-dec="APROBAR"]'); await pg.wait_for_timeout(900)
                off_err = await pg.evaluate(TXT, '[data-exc-err]'); off_res = await pg.locator('[data-exc-resultado]').count(); en = await pg.evaluate('()=>[...document.querySelectorAll("[data-exc-dec]")].every(b=>!b.disabled)')
                db = await pg.evaluate(DB); st4 = [e for e in db['exc'] if e['id'] == X4][0]['st']
                await pg.screenshot(path=os.path.join(OUT, '10_andrea_sin_conexion_movil.png'))
                await ctx.set_offline(False); await pg.evaluate('()=>{const A=%s; A.comExcResolve=A.__orig}' % API)
                res('EX-26 sin conexión (simulado): «la decisión NO se registró», no muestra aprobación, los botones vuelven a habilitarse y nada queda en cola', 'NO se registró' in off_err and off_res == 0 and en and st4 == 'PENDIENTE', {'err': off_err})
                # ===== EX-27 · los demás conservan su PIN =====
                await pg.evaluate('async()=>{try{await window.OKD_ONLINE.api.signOut()}catch(e){}}'); await pg.goto(BASEURL); await pg.reload(); await pg.wait_for_timeout(1500)
                await pg.fill('#loginEmail', ADM); await pg.fill('#loginPass', 'demo'); await pg.click('#loginBtn'); await pg.wait_for_timeout(2500)
                if await pg.locator('#pinA').count() and await pg.is_visible('#pinA'): await pg.fill('#pinA', '123456'); await pg.fill('#pinB', '123456'); await pg.click('#pinGo'); await pg.wait_for_timeout(900)
                await pg.evaluate('()=>localStorage.setItem("okd_pin_v1_u-gabriela_last", JSON.stringify({at:Date.now()-5*3600e3, day:"2000-01-01"}))')
                await pg.reload(); await pg.wait_for_timeout(2500); pinG = await pg.evaluate(TXT, '#pinGate')
                await pg.screenshot(path=os.path.join(OUT, '13_otro_admin_conserva_pin_movil.png'))
                res('EX-27 otro Administrador General (Gabriela) conserva su PIN: tras 5 horas, «SESIÓN BLOQUEADA» como siempre', 'SESIÓN BLOQUEADA' in pinG, pinG[:120])
                # ===== EX-28 · vista previa / GET del enlace no cambia nada =====
                db0 = await pg.evaluate(DB); r = await ctx.request.get(BASEURL + '#/autorizaciones?excepcion=' + X4); db1 = await pg.evaluate(DB)
                res('EX-28 la vista previa del enlace (pedido GET sin la app) recibe la página estática: no aprueba ni cambia nada', r.status == 200 and json.dumps(db0) == json.dumps(db1), r.status)
                # ===== EX-29 · escritorio =====
                ctxd = await b.new_context(viewport={'width': 1366, 'height': 900}); pgd = await ctxd.new_page(); pgd.on('pageerror', lambda e: errores.append('D:' + str(e)[:200]))
                await ctxd.route('https://wa.me/**', wa_stub)
                await pgd.goto(BASEURL); await cc.sync(pg, pgd)
                await entrar_por_enlace(pgd, BASEURL + '#/autorizaciones?excepcion=' + X4, AND); await pgd.wait_for_timeout(800)
                lay = await pgd.evaluate('()=>{const v=document.querySelector(".az-exc-view"); return v?{w:Math.round(v.getBoundingClientRect().width), sc:document.documentElement.scrollWidth<=innerWidth}:null}')
                await pgd.screenshot(path=os.path.join(OUT, '11_andrea_escritorio.png'), full_page=True)
                await pgd.click('#np-logout'); await pgd.wait_for_timeout(3500)
                fuera = await pgd.locator('#loginEmail').is_visible() if await pgd.locator('#loginEmail').count() else False
                await pgd.goto('about:blank'); await pgd.goto(BASEURL + '#/autorizaciones?excepcion=' + X4); await pgd.wait_for_timeout(2500)
                pide = await pgd.locator('#loginEmail').is_visible() if await pgd.locator('#loginEmail').count() else False; sin_datos = 'AUT-' not in await pgd.evaluate(TXT, 'body')
                res('EX-31 «Cerrar sesión» manual de Andrea funciona: vuelve al ingreso y el enlace pide ingresar de nuevo sin mostrar datos', fuera and pide and sin_datos, {'fuera': fuera, 'pide': pide})
                await relog(pgd, COM); await abrir_sol(pgd, ids['pend']); await pgd.evaluate('()=>{const b=document.querySelector("[data-exc-box]"); if(b) b.scrollIntoView({block:"center"})}'); await pgd.wait_for_timeout(300); await pgd.screenshot(path=os.path.join(OUT, '12_comercial_boton_escritorio.png'))
                b2 = await pgd.locator('[data-exc-go]').count()
                res('EX-29 escritorio: la vista de Gerencia queda centrada y sin desborde; el botón del Comercial se ve en el detalle', lay and lay['w'] <= 600 and lay['sc'] and b2 == 1, {'lay': lay, 'b2': b2})
                await ctxd.close()
                res('EX-30 sin errores de JavaScript ni ventanas del navegador', not errores and not dialogos, {'err': errores, 'dlg': dialogos})
            except Exception:
                try:
                    if pg: await pg.screenshot(path=os.path.join(OUT, '_excepcion.png')); print('PANTALLA', (await pg.evaluate('()=>document.body.innerText.slice(0,600)')))
                except Exception: pass
                raise
            finally: await b.close()
    except Exception:
        res('EX-XX excepción', False, traceback.format_exc()[-1500:])
    finally: srv.terminate()
    ok = sum(1 for r in R if r[1] == 'PASS'); print(f'\nRESULTADO: {ok}/{EXPECTED} PASS' + ('' if len(R) == EXPECTED else f' (se registraron {len(R)})'))
    os.makedirs(os.path.join(os.path.dirname(__file__), '..', '..', 'QA', 'results'), exist_ok=True)
    json.dump([{'id': r[0], 'resultado': r[1], 'detalle': r[2]} for r in R], open(os.path.join(os.path.dirname(__file__), '..', '..', 'QA', 'results', 'excepcion_e2e.json'), 'w'), ensure_ascii=False, indent=1)
    sys.exit(0 if ok == EXPECTED and len(R) == EXPECTED else 1)
asyncio.run(main())
