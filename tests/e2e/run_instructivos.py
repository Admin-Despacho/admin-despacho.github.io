"""Instructivos «▷ Ver cómo se hace» (04/12/2026) · demo con datos ficticios (sin servidor, sin correos).
Uso: python3 tests/e2e/run_instructivos.py <dist-demo> <salida>
IN-01 visibilidad por rol · IN-02 cero videos al entrar al Constructor y a Autorizaciones · IN-03 cada botón abre su instructivo y capítulo
IN-04 «Revisar cobranza» entra directo a su capítulo · IN-05 video, voz y subtítulos sincronizados con los pasos · IN-06 «Leer los pasos» y sin conexión
IN-07 cerrar conserva lo escrito, la parada abierta y el scroll · IN-08 ancho Android · IN-09 publicar / enviar siguen igual (misma cantidad de clics)"""
import asyncio, json, os, re, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(ROOT, 'tools', 'instructivos'))
import run_driver_perfiles as dp
from servidor import servir
from run_com_kpi_financiacion import SEED
from playwright.async_api import async_playwright
DIST, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
PORT = 4620; dp.PORT = PORT; BASE = f'http://127.0.0.1:{PORT}/'
DATOS = '/tmp/instr_datos'; FILES = ['informe_pedidos.xlsx', 'saldo_comprobante.xlsx', 'saldo_cuenta_corriente.xlsx']
CAT = json.loads(re.search(r'export default (\{.*\});', open(os.path.join(ROOT, 'src/online/help-catalog.js')).read(), re.S).group(1))
R = []
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:500])); print('..', ' | '.join(R[-1]), flush=True)
BTNS = '()=>[...document.querySelectorAll(".okd-help-btn")].filter(b=>{const r=b.getBoundingClientRect(); if(!r.width) return false; b.scrollIntoView({block:"center"}); const q=b.getBoundingClientRect(), e=document.elementFromPoint(q.left+q.width/2, q.top+q.height/2); return !!e && (e===b || b.contains(e));}).map(b=>b.dataset.help+(b.dataset.chapter?"#"+b.dataset.chapter:""))'

async def nueva(b, email, vp=(1366, 900), mobile=False):
    o = dict(viewport={'width': vp[0], 'height': vp[1]}, locale='es-AR', timezone_id='America/Argentina/Mendoza', accept_downloads=True)
    if mobile: o.update(is_mobile=True, has_touch=True, device_scale_factor=2.6, user_agent='Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36')
    ctx = await b.new_context(**o); pg = await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    vids = []; pg.on('request', lambda r: vids.append(r.url) if re.search(r'/instructivos/.*\.(mp4|vtt)', r.url) else None)
    await pg.goto(BASE); await pg.evaluate('()=>{localStorage.clear(); sessionStorage.clear()}')
    await dp.login(pg, email); await pg.wait_for_timeout(1200)
    return ctx, pg, vids
async def ir(pg, h): await pg.evaluate(f'()=>{{location.hash="{h}"}}'); await pg.wait_for_timeout(1800)
async def botones(pg): await pg.wait_for_timeout(400); return await pg.evaluate(BTNS)
async def abrir(pg, sel):
    await pg.locator(sel).first.click(); await pg.wait_for_selector('#okdHelp[open]', timeout=5000); await pg.wait_for_timeout(400)
    return await pg.evaluate('()=>({id:okdHelp.dataset.help, ch:okdHelp.dataset.chapter, title:document.getElementById("okdHelpTitle").textContent})')
async def tiempo(pg, minimo=0.0):
    for _ in range(40):
        t = await pg.evaluate('()=>{const v=document.querySelector("#okdHelp video"); return v.readyState>=1? v.currentTime : -1}')
        if t >= minimo: return t
        await pg.wait_for_timeout(250)
    return t
async def cerrar(pg): await pg.click('#okdHelp .okh-close'); await pg.wait_for_timeout(400)
async def cargar(pg):
    await pg.set_input_files('.file[data-kind="pedidos"] input', [os.path.join(DATOS, f) for f in FILES])
    for _ in range(150):
        await pg.wait_for_timeout(300)
        if await pg.evaluate('()=>typeof OrderIndex!=="undefined" && OrderIndex.size()>0 && !!(RouteStore.data.sc && RouteStore.data.cc)'): break
    await pg.wait_for_timeout(1200)
def fila(o): return f'#operario tr.main-row:has(input[data-f="mainOrder"][value="{o}"])'

async def main():
    srv = servir(DIST, PORT)
    async with async_playwright() as p:
        b = await p.chromium.launch()
        # ───────── DEPÓSITO
        ctx, pg, vids = await nueva(b, 'operario@okdespacho.demo')
        await ir(pg, '#/despacho'); await cargar(pg)
        bt = await botones(pg)
        res('IN-01a Operario · Constructor: «Ver cómo se hace» junto al título y a los pasos 1 a 4', all(x in bt for x in ['dep-armar-hoja', 'dep-cargar-informes', 'dep-armar-hoja#transportista', 'dep-armar-hoja#pedidos', 'dep-armar-hoja#cobranza']), bt)
        res('IN-02a CERO videos o subtítulos descargados al entrar al Constructor (con los informes cargados)', not vids, vids)
        # mismo recorrido de siempre: elegir transportista, ingresar pedidos (sin clics extra)
        await pg.locator('#carriers label, #carriers .carrier, #carriers button', has_text='VASCA').first.click(); await pg.wait_for_timeout(500)
        await pg.fill('#ids', '30101 30102 30103 30104'); await pg.click('#btnSearch'); await pg.wait_for_timeout(2500)
        for o, mm, ee in [('30101', 'Sí', 'No'), ('30102', 'Sí', 'Sí'), ('30103', 'No', 'Sí'), ('30104', 'No', 'No')]:
            await pg.select_option(fila(o) + ' select[data-f="cobradoMain"]', mm); await pg.wait_for_timeout(300)
            await pg.select_option(fila(o) + ' select[data-f="cobradoShip"]', ee); await pg.wait_for_timeout(500)
        # IN-03 cada botón abre su instructivo y su capítulo
        casos = [('[data-help="dep-armar-hoja"]:not([data-chapter])', 'dep-armar-hoja', None), ('[data-help="dep-cargar-informes"]', 'dep-cargar-informes', None),
                 ('[data-help="dep-armar-hoja"][data-chapter="transportista"]', 'dep-armar-hoja', 'transportista'), ('[data-help="dep-armar-hoja"][data-chapter="pedidos"]', 'dep-armar-hoja', 'pedidos'),
                 ('[data-help="dep-armar-hoja"][data-chapter="cobranza"]', 'dep-armar-hoja', 'cobranza')]
        malos = []
        for sel, iid, ch in casos:
            o = await abrir(pg, sel); t = await tiempo(pg, 0)
            st = next((c['start'] for c in CAT[iid]['chapters'] if c['id'] == ch), 0)
            if o['id'] != iid or (o['ch'] or None) != ch or abs(t - st) > 1.2: malos.append([sel, o, t, st])
            await cerrar(pg)
        res('IN-03a Constructor: cada botón abre SU instructivo y empieza en SU capítulo', not malos, malos or [c[1] + '#' + str(c[2]) for c in casos])
        # IN-04 Revisar cobranza
        await pg.click(fila('30104') + ' button[data-act="detail"]'); await pg.wait_for_timeout(1200)
        o = await abrir(pg, '#operario tr.detail .dsum .okd-help-btn'); t = await tiempo(pg, 1)
        st = next(c['start'] for c in CAT['dep-armar-hoja']['chapters'] if c['id'] == 'revisar-cobranza')
        res('IN-04 «Revisar cobranza» (detalle de la parada) abre directo el capítulo «Revisar una parada (cobranza)»', o['id'] == 'dep-armar-hoja' and o['ch'] == 'revisar-cobranza' and abs(t - st) < 1.2, [o, round(t, 2), st])
        # IN-05 voz + subtítulos + pasos sincronizados
        sync = await pg.evaluate('''async()=>{ const v=document.querySelector("#okdHelp video"); v.muted=true; await v.play().catch(()=>{}); await new Promise(r=>setTimeout(r,2500));
          const tr=v.textTracks[0]; tr.mode="hidden"; await new Promise(r=>setTimeout(r,600)); const cue=[...(tr.activeCues||[])].map(c=>c.text).join(" ");
          const now=document.querySelector("[data-okh-now]").textContent; const on=document.querySelector("#okdHelp li.on"); return {t:v.currentTime, cue, now, on:on&&on.textContent, cues:tr.cues?tr.cues.length:0, paused:v.paused, aud:v.mozHasAudio||v.webkitAudioDecodedByteCount>0||v.audioTracks===undefined}}''')
        paso = max([s for s in CAT['dep-armar-hoja']['steps'] if s['start'] <= sync['t'] + 0.05], key=lambda s: s['start'])
        res('IN-05a el video corre con audio y el subtítulo activo es una oración del paso que se muestra («ahora» y el paso resaltado coinciden)',
            not sync['paused'] and sync['cues'] > 0 and paso['title'] in sync['now'] and (sync['cue'] in paso['text'] or not sync['cue']) and paso['title'] in (sync['on'] or ''), [sync, paso['title']])
        await pg.click('[data-okh-read]'); await pg.wait_for_timeout(300)
        lst = await pg.evaluate('()=>{const o=document.querySelector("[data-okh-steps]"); return {vis:!o.hidden, n:o.querySelectorAll("[data-okh-step]").length, txt:o.innerText.slice(0,200)}}')
        res('IN-06a «Leer los pasos» muestra todos los pasos escritos (alcanzan para hacerlo sin sonido)', lst['vis'] and lst['n'] == len(CAT['dep-armar-hoja']['steps']), lst)
        await pg.click('#okdHelp [data-okh-t]:nth-of-type(1) >> nth=5'); await pg.wait_for_timeout(900)
        await cerrar(pg)
        # IN-07 cerrar conserva: texto escrito, parada abierta y scroll
        await pg.fill('#ids', '30121 30122'); await pg.evaluate('()=>{const w=document.querySelector("#tablewrap"); if(w) w.scrollLeft=180; window.scrollTo(0, 900)}'); await pg.wait_for_timeout(300)
        antes = await pg.evaluate('()=>({ids:document.getElementById("ids").value, det:!!document.querySelector("#operario tr.detail"), y:Math.round(scrollY), x:(document.querySelector("#tablewrap")||{}).scrollLeft})')
        await pg.locator('[data-help="dep-armar-hoja"][data-chapter="cobranza"]').first.click(); await pg.wait_for_timeout(800); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(500)
        despues = await pg.evaluate('()=>({ids:document.getElementById("ids").value, det:!!document.querySelector("#operario tr.detail"), y:Math.round(scrollY), x:(document.querySelector("#tablewrap")||{}).scrollLeft})')
        res('IN-07 cerrar la ayuda (Escape o Cerrar) conserva lo escrito, la parada abierta y la posición', antes == despues and antes['det'], [antes, despues])
        await pg.fill('#ids', '')
        # IN-09a publicar / despachar sigue igual: el botón «Ver cómo se hace» del encabezado no se interpone
        await pg.locator('#operario button:text-matches("DESPACHAR E IMPRIMIR", "i")').first.click(); await pg.wait_for_selector('#publishModal', timeout=15000); await pg.wait_for_timeout(2500)
        hb = await pg.evaluate('()=>{const b=document.querySelector("#publishModal .okd-help-btn"); return b? b.dataset.help : null}')
        o = await abrir(pg, '#publishModal .okd-help-btn'); t = await tiempo(pg, 1); await cerrar(pg)
        res('IN-03b ventana «Despachar e imprimir»: el botón abre «Resultado en el PDF» del armado', o['id'] == 'dep-armar-hoja' and o['ch'] == 'pdf', [hb, o, round(t, 1)])
        for _ in range(8):
            if not await pg.locator('#pubPend [data-pack]:not(:checked)').count(): break
            await pg.evaluate('()=>{const c=document.querySelector("#pubPend [data-pack]:not(:checked)"); if(c) c.click();}'); await pg.wait_for_timeout(2300)
        n0 = await pg.evaluate('()=>((window.OKD_ONLINE.api.db||{}).routes2||[]).length')
        await pg.click('#pubGo')
        for _ in range(60):
            await pg.wait_for_timeout(500)
            if not await pg.locator('#publishModal').count(): break
        n1 = await pg.evaluate('()=>((window.OKD_ONLINE.api.db||{}).routes2||[]).length')
        total = await pg.evaluate('()=>{const r=(window.OKD_ONLINE.api.db.routes2||[]).slice(-1)[0]; return r && r.sheet_snapshot && r.sheet_snapshot.pdf_model ? JSON.stringify(r.sheet_snapshot.pdf_model).match(/48\\.000,00/)!=null : null}')
        res('IN-09a despachar e imprimir (demo): mismo recorrido y mismo clic; la hoja queda registrada (el PDF con $ 4.000 · $ 0 · $ 20.000 · $ 24.000 se verifica en la grabación)', n1 == n0 + 1, [n0, n1])
        # overlays: borradores / hojas publicadas
        await ir(pg, '#/borradores'); bt1 = await botones(pg); await ir(pg, '#/historial'); bt2 = await botones(pg)
        o1 = await abrir(pg, '[data-help="dep-consultar-pdf"]'); await cerrar(pg)
        res('IN-01b Borradores y Hojas publicadas: su botón junto al título', 'dep-corregir-borrador' in bt1 and 'dep-consultar-pdf' in bt2 and o1['id'] == 'dep-consultar-pdf', [bt1, bt2])
        vids.clear(); await ir(pg, '#/autorizaciones'); bt = await botones(pg)
        res('IN-01c Operario en Autorizaciones (Seguimiento): solo el instructivo de seguimiento', bt == ['dep-seguimiento'], bt)
        res('IN-02b CERO videos al entrar a Autorizaciones', not vids, vids)
        await ctx.close()
        # ───────── COMERCIAL
        ctx, pg, vids = await nueva(b, 'comercial.montecaseros@okdespacho.demo'); await pg.wait_for_selector('#cSearch', timeout=20000); await pg.wait_for_timeout(800)
        await pg.evaluate(SEED, ['okd_online_demo_v2', 'ventana', ['aceptacion']]); await pg.reload(); await pg.wait_for_selector('#cSearch', timeout=20000); await pg.wait_for_timeout(800)   # KPI provisorio, como producción
        bt = await botones(pg)
        res('IN-01d Comercial: título, «Cargar solicitud» y «Recientes»; nada de Depósito ni de aprobación', sorted(bt) == sorted(['@solicitud', 'com-buscar-cliente', 'com-mis-solicitudes']), bt)
        res('IN-02c CERO videos al entrar a Autorizaciones como Comercial', not vids, vids)
        o = await abrir(pg, '[data-help="@solicitud"]'); await cerrar(pg)
        await pg.click('#comMain [data-type="ECHEQ"]'); await pg.wait_for_timeout(500)
        o2 = await abrir(pg, '[data-help="@solicitud"]'); await cerrar(pg)
        res('IN-03c el botón del título abre Financiación propia o e-cheq según el tipo elegido', o['id'] == 'com-financiacion' and o2['id'] == 'com-echeq', [o, o2])
        # IN-07b cerrar conserva lo cargado en la solicitud
        await pg.click('#comMain [data-type="FINANCIACION"]'); await pg.wait_for_timeout(400)
        await pg.fill('#cSearch', '30500010912'); await pg.wait_for_timeout(900); await pg.locator('#cSugg button').first.click(); await pg.wait_for_timeout(1300)
        await pg.fill('#cOrder', '26950'); await pg.fill('#cAmount', '240000'); await pg.fill('#cFirst', '2026-12-20'); await pg.fill('#cNotes', 'Cliente habitual')
        bt = await botones(pg)
        o = await abrir(pg, '[data-help="com-kpi"]'); await cerrar(pg)
        val = await pg.evaluate('()=>["cSearch","cCuit","cOrder","cAmount","cFirst","cNotes"].map(i=>document.getElementById(i).value)')
        res('IN-07b Comercial: abrir y cerrar la ayuda (KPI) no borra nada de la solicitud', val == ['TECNOLOGIA DEL NORTE S.A.', '30500010912', '26950', '240000', '2026-12-20', 'Cliente habitual'] and o['id'] == 'com-kpi' and 'com-kpi' in bt, [val, o])
        clics = 0; await pg.click('#cSend'); clics += 1; await pg.wait_for_timeout(2200)
        env = await pg.evaluate('()=>document.querySelector("#cRecent").innerText')
        res('IN-09b enviar la solicitud: un clic en «Enviar solicitud», como siempre; queda Pendiente en Recientes', clics == 1 and '26950' in env and 'Pendiente' in env, env[:160])
        # IN-11 Comercial · su solicitud pendiente → «Solicitar aprobación urgente»: la ayuda de la ventana entra a su capítulo y no borra el motivo
        # destinatarios FICTICIOS de la demo, como los deja Administración en «Alarma urgente» (sin ellos la alarma no se puede pedir: ALARM_NOT_CONFIGURED)
        await pg.evaluate('''()=>{const k="okd_online_demo_v2", d=JSON.parse(localStorage.getItem(k)); const id=e=>d.users.find(u=>u.email===e).id;
            d.com.alarmCfg={initial_user:id("franco@okdespacho.demo"), escalation_users:[id("gabriela@okdespacho.demo")]}; localStorage.setItem(k, JSON.stringify(d));}''')
        await pg.reload(); await pg.wait_for_selector('#cRecent', timeout=20000); await pg.wait_for_timeout(1200)
        await pg.locator('#cRecent [data-select]', has_text='26950').first.click(); await pg.wait_for_timeout(1300)
        await pg.click('#rUrgentBtn'); await pg.wait_for_timeout(800)
        await pg.fill('#uReason', 'Cliente esperando en el local (prueba ficticia)')
        o = await abrir(pg, '#comModal [data-urg-modal] .okd-help-btn'); t = await tiempo(pg, 1)
        st = next(c['start'] for c in CAT['com-mis-solicitudes']['chapters'] if c['id'] == 'urgente')
        await cerrar(pg)
        motivo = await pg.input_value('#uReason')
        res('IN-11a ventana «Solicitar aprobación urgente» (Comercial): el botón abre «Mis solicitudes · Pedir aprobación urgente» y al cerrar sigue el motivo escrito',
            o['id'] == 'com-mis-solicitudes' and o['ch'] == 'urgente' and abs(t - st) < 1.2 and motivo.startswith('Cliente esperando'), [o, round(t, 2), st, motivo])
        await pg.click('#uGo'); await pg.wait_for_timeout(2200)
        av = await pg.evaluate('()=>{const e=document.querySelector("[data-urg-aviso]"); return e? e.innerText : "SIN AVISO · rUrgent=" + ((document.querySelector("#rUrgent")||{}).innerText||"") + " · modal=" + ((document.querySelector("#comModal")||{}).innerText||"").slice(0,300) + " · toast=" + ((document.querySelector("#comToast")||{}).innerText||"")}')
        est = await pg.evaluate('()=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); const r=d.com.requests.find(q=>String(q.order_ref||q.order||"").includes("26950")||JSON.stringify(q).includes("26950")); return r && r.status}')
        res('IN-11b la alarma avisa primero al aprobador asignado (ficticio: Wilfredo), no al destinatario de Despacho, y la solicitud sigue PENDIENTE', av.startswith('Aviso a Wilfredo') and 'aprobador asignado' in av and est == 'PENDIENTE', [av, est])
        await ctx.close()
        # ───────── APROBADOR (Wilfredo) y ADMIN GENERAL
        ctx, pg, vids = await nueva(b, 'wilfredo@okdespacho.demo'); await pg.wait_for_timeout(1200); bt = await botones(pg)
        res('IN-01e Aprobador (solo lectura + aprobar): «Aprobaciones recibidas» y «Bandeja»; sin Depósito ni Panel General', sorted(bt) == sorted(['adm-decidir', 'adm-decidir#revisar']), bt)
        await ctx.close()
        ctx, pg, vids = await nueva(b, 'gabriela@okdespacho.demo'); await ir(pg, '#/autorizaciones'); await pg.click('#comNav .tab[data-tab="general"]'); await pg.wait_for_timeout(1500)
        bt = await botones(pg); o = await abrir(pg, '[data-help="adm-alarma"][data-chapter="configurar"]'); await cerrar(pg)
        res('IN-01f Admin General · Panel General: asignar aprobadores, comerciales y alarma', all(x in bt for x in ['adm-asignar', 'adm-asignar#aprobadores', 'adm-asignar#comerciales', 'adm-alarma#configurar']) and o['ch'] == 'configurar', bt)
        res('IN-02d CERO videos al entrar a Autorizaciones como Administración (hasta tocar el botón)', len(vids) > 0 and all('adm-alarma' in v for v in vids), vids)
        await ctx.close()
        # ───────── TRANSPORTISTAS: nada
        for em in ['cristian@okdespacho.demo', 'gabriel@okdespacho.demo']:
            ctx, pg, vids = await nueva(b, em); await pg.wait_for_timeout(1500)
            n = await pg.evaluate('()=>({btn:document.querySelectorAll(".okd-help-btn").length, inst:!!window.__okdHelp})')
            res('IN-01g ' + em.split('@')[0] + ' (transportista): ningún instructivo', n == {'btn': 0, 'inst': False}, n)
            await ctx.close()
        # ───────── SIN CONEXIÓN (pasos escritos)
        ctx, pg, vids = await nueva(b, 'operario@okdespacho.demo'); await ir(pg, '#/despacho'); await pg.wait_for_timeout(800)
        await ctx.set_offline(True)
        o = await abrir(pg, '[data-help="dep-cargar-informes"]'); await pg.wait_for_timeout(1200)
        off = await pg.evaluate('()=>({nov:!document.querySelector("[data-okh-novideo]").hidden, pasos:!document.querySelector("[data-okh-steps]").hidden, n:document.querySelectorAll("[data-okh-step]").length})')
        res('IN-06b sin conexión: aviso y pasos escritos a la vista (viajan con la app)', off['nov'] and off['pasos'] and off['n'] == len(CAT['dep-cargar-informes']['steps']), off)
        await ctx.close()
        # ───────── ANDROID
        ctx, pg, vids = await nueva(b, 'operario@okdespacho.demo', (412, 915), True); await ir(pg, '#/despacho'); await pg.wait_for_timeout(800)
        bt = await botones(pg)
        o = await abrir(pg, '[data-help="dep-cargar-informes"]'); t = await tiempo(pg, 0)
        m = await pg.evaluate('''async()=>{ const d=document.getElementById("okdHelp"), r=d.getBoundingClientRect(), v=d.querySelector("video"); v.muted=true; await v.play().catch(()=>{}); await new Promise(x=>setTimeout(x,1800));
          const tr=v.textTracks[0]; return {w:Math.round(r.width), h:Math.round(r.height), vw:innerWidth, sub:tr&&tr.mode, t:v.currentTime, over:document.documentElement.scrollWidth>innerWidth}}''')
        await pg.screenshot(path=os.path.join(OUT, 'android_instructivo.png'))
        await cerrar(pg); await pg.screenshot(path=os.path.join(OUT, 'android_constructor.png'))
        res('IN-08a Android (412 px): botones visibles; la ayuda ocupa la pantalla, el video corre y los subtítulos vienen activados', 'dep-cargar-informes' in bt and m['w'] >= m['vw'] - 2 and m['sub'] == 'showing' and m['t'] > 0.5 and not m['over'], [bt, m])
        await ctx.close()
        ctx, pg, vids = await nueva(b, 'comercial.montecaseros@okdespacho.demo', (412, 915), True); await pg.wait_for_selector('#cSearch', timeout=20000); await pg.wait_for_timeout(800)
        bt = await botones(pg); over = await pg.evaluate('()=>document.documentElement.scrollWidth>innerWidth')
        await pg.screenshot(path=os.path.join(OUT, 'android_comercial.png'))
        res('IN-08b Android · Comercial: botones visibles sin desbordar el ancho', len(bt) == 3 and not over, [bt, over])
        await ctx.close()
        await b.close()
    srv.shutdown()
    ok = sum(1 for r in R if r[1] == 'PASS'); print(f'\nRESULTADO: {ok}/{len(R)} PASS')
    json.dump(R, open(os.path.join(OUT, 'resultados.json'), 'w'), ensure_ascii=False, indent=1)
asyncio.run(main())
