"""E2E (demo, navegador REAL, toques FÍSICOS) · RECIBOS DIGITALES · Recibo X (23/12/2026).
Interruptor apagado = todo igual · Administración elige Tesorería y enciende · solapa «+» con dos acciones (solicitud REAL / recibo) · varios borradores
que sobreviven a la recarga · padrón con correo sugerido editable · pago mixto en centavos y en letras · firmas con aclaración (se invalidan al cambiar datos)
· comprobante · correo inválido · doble toque al enviar · alarma SOLO para Tesorería · devolver (motivo obligatorio) · corregir con el mismo número ·
comparación antes / ahora · aprobar (PDF definitivo, correo una sola vez) · PDF pendiente vs aprobado (texto real del PDF) · WhatsApp con y sin menú nativo
· rechazo definitivo · concurrencia · permisos · reintento de correo · escritorio. Datos de la demo, ficticios: no se envía nada.
Uso: run_recibos.py <dist-demo> [carpeta de capturas]"""
import asyncio, os, sys, json, traceback, io
sys.path.insert(0, os.path.dirname(__file__))
import run_driver_perfiles as dp
import run_com_circuito as cc
import run_com_alarma_solicitud as base
import run_com_alarma_comercial as acom
from playwright.async_api import async_playwright
from PIL import Image, ImageDraw
R = []; EXPECTED = 31
DIST = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', '..', 'dist-demo'); dp.DIST = DIST; dp.PORT = 4573
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), 'out', 'recibos')
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:900])); print('..', ' | '.join(R[-1]), flush=True)
tap, push_later = base.tap, base.push_later
API = 'window.OKD_ONLINE.api'; K = 'okd_online_demo_v2'
COM = 'comercial.montecaseros@okdespacho.demo'; WIL = 'wilfredo@okdespacho.demo'; ADM = 'gabriela@okdespacho.demo'; MAXI = 'maxi@okdespacho.demo'
DB = '()=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")), R=d.rec||{}; return {settings:R.settings, recs:(R.receipts||[]).map(r=>({id:r.id,n:r.number,st:r.status,v:r.version,tot:r.total_cents,cur:r.currency,email:r.email,signed:r.signed,pdf:!!r.pdf_path})), vers:(R.versions||[]).length, sigs:(R.signatures||[]).length, jobs:(R.jobs||[]).map(j=>({st:j.status,to:j.recipient})), alarms:((d.com||{}).alarms||[]).filter(a=>a.sheet_key==="RECIBO").map(a=>({st:a.status,user:a.initial_user,ref:a.order_ref,esc:a.escalated_to})), notifs:(d.notifs||[]).filter(n=>n.type==="RECIBO"||/RECIBO/.test(n.title||"")).map(n=>({u:n.user_id,t:n.title}))}}'
TXT = '(s)=>{const e=document.querySelector(s); return e?e.innerText.replace(/\\s+/g," "):""}'
async def relog(pg, email): await cc.relog(pg, email); await pg.wait_for_timeout(600); await push_later(pg); await minimizar(pg)
async def minimizar(pg):
    await pg.wait_for_timeout(300)
    if await pg.locator('#comAlarm [data-al-min]').count():
        try: await tap(pg, '#comAlarm [data-al-min]'); await pg.wait_for_timeout(300)
        except Exception: pass
async def vista(pg, v='recibos'):
    await push_later(pg); igual = await pg.evaluate('(v)=>{const h="#/autorizaciones?v="+v; if(location.hash===h) return true; location.hash=h; return false}', v)
    if igual: await pg.reload(); await pg.wait_for_timeout(1500)
    await pg.wait_for_timeout(1300); await push_later(pg)
    if v == 'recibos' and await pg.locator('[data-tab="recibos"]').count() and not await pg.locator('[data-tab="recibos"].active').count(): await toque(pg, '[data-tab="recibos"]'); await pg.wait_for_timeout(900)
async def toque(pg, css):
    await pg.evaluate('(s)=>{const e=document.querySelector(s); if(e) e.scrollIntoView({block:"center"})}', css); await pg.wait_for_timeout(200)
    try: await tap(pg, css)
    except Exception:
        info = await pg.evaluate('(s)=>{const e=document.querySelector(s); if(!e) return "no existe"; const r=e.getBoundingClientRect(); const t=document.elementFromPoint(r.x+r.width/2, r.y+r.height/2); return {r:[r.x,r.y,r.width,r.height], dis:e.disabled, top:t?(t.outerHTML||"").slice(0,200):null}}', css)
        await pg.screenshot(path=os.path.join(OUT, '_fallo_toque.png')); raise RuntimeError('toque ' + css + ' · ' + str(info))
async def escribir(pg, css, txt):
    await toque(pg, css); await pg.fill(css, ''); await pg.type(css, txt, delay=8); await pg.wait_for_timeout(150)
async def firmar(pg, rol, k=0):   # k cambia el trazo (una persona nunca firma dos veces con los mismos píxeles)
    if rol == 'ENTREGA' and not await pg.input_value('[data-acl="ENTREGA"]'):
        await escribir(pg, '[data-acl="ENTREGA"]', 'Firmante QA')
    await toque(pg, f'[data-rx-sign="{rol}"]'); await pg.wait_for_selector('.drv-sign-modal canvas'); await pg.wait_for_timeout(300)
    b = await pg.locator('.drv-sign-modal canvas').bounding_box(); x, y, w, h = b['x'], b['y'], b['width'], b['height']
    await pg.mouse.move(x + w * .2, y + h * .6); await pg.mouse.down()
    for i in range(1, 16): await pg.mouse.move(x + w * (.2 + i * .04), y + h * (.6 - ((.25 + k * .03) if i % 2 else 0)) + (rol == 'RECIBE') * 7 + k * 3 * (i % 3), steps=2)
    await pg.mouse.up(); await pg.wait_for_timeout(200); await toque(pg, '.drv-sign-modal [data-sigok]'); await pg.wait_for_timeout(700)
async def toast(pg): return await pg.evaluate('()=>(document.getElementById("comToast")||{}).innerText||""')
async def pdf_txt(pg, sel):
    async with pg.expect_download() as dl: await toque(pg, sel)
    d = await dl.value; p = os.path.join(OUT, d.suggested_filename); await d.save_as(p)
    import pdfplumber   # texto DERECHO (sin la marca de agua diagonal) + marca de agua aparte
    with pdfplumber.open(p) as f:
        txt = ' '.join((x.filter(lambda o: o.get('object_type') != 'char' or o.get('upright', True)).extract_text() or '') for x in f.pages).replace('\n', ' ')
        marca = ''.join(c['text'] for x in f.pages for c in x.chars if not c.get('upright', True))
    return d.suggested_filename, txt + ' ¦MARCA¦ ' + marca, len(f.pages)
def png_b64(k):   # firma PNG real (distinta por k) para el recibo cargado por API
    im = Image.new('RGBA', (300, 120), (0, 0, 0, 0)); d = ImageDraw.Draw(im); d.line([(10, 90), (80, 20 + k * 7), (150, 95), (220, 25), (290, 80 - k * 5)], fill=(0, 14, 24, 255), width=4)
    b = io.BytesIO(); im.save(b, 'PNG'); import base64; return base64.b64encode(b.getvalue()).decode()
def comprobante(path):
    im = Image.new('RGB', (1800, 2400), (250, 250, 247)); d = ImageDraw.Draw(im); d.rectangle([90, 90, 1710, 420], fill=(11, 61, 145)); d.text((140, 200), 'COMPROBANTE DE TRANSFERENCIA (FICTICIO QA)', fill=(255, 255, 255))
    for i in range(18): d.rectangle([140, 520 + i * 100, 1600 - (i % 4) * 150, 560 + i * 100], fill=(220, 228, 232))
    im.save(path, quality=92)
async def main():
    os.makedirs(OUT, exist_ok=True); srv = dp.serve(); foto = os.path.join(OUT, '_comprobante_qa.jpg'); comprobante(foto)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
            try:
                ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2, accept_downloads=True); pg = await ctx.new_page()
                errores = []; pg.on('pageerror', lambda e: errores.append(str(e)[:200])); dialogos = []; pg.on('dialog', lambda d: (dialogos.append(d.message), asyncio.ensure_future(d.dismiss())))
                popups = []; ctx.on('page', lambda np: popups.append(np)); wa_urls = []
                async def wa_stub(route): wa_urls.append(route.request.url); await route.fulfill(status=200, body='WhatsApp (simulado QA, sin red)', content_type='text/plain')
                await ctx.route('https://wa.me/**', wa_stub)   # sin salir a internet: se registra la dirección que abriría WhatsApp
                await pg.goto(f'http://127.0.0.1:{dp.PORT}/'); await pg.evaluate('()=>localStorage.clear()')
                # ===== RX-01 · interruptor APAGADO: el comercial ve Autorizaciones exactamente como hoy =====
                await relog(pg, COM); await vista(pg, 'comercial')
                tabs_off = await pg.evaluate('()=>[...document.querySelectorAll("#comNav [data-tab]")].map(b=>b.dataset.tab)')
                res('RX-01 con el interruptor apagado (estado inicial) no hay solapa «+» ni pestaña Recibos: las pestañas son las de siempre',
                    await pg.locator('#comPlus').count() == 0 and 'recibos' not in tabs_off and tabs_off[:1] == ['comercial'], tabs_off)
                # ===== RX-02 · Administración: sin Tesorería elegida avisa qué falta; elige Wilfredo y enciende (toques) =====
                await relog(pg, ADM); await vista(pg, 'general'); await pg.wait_for_selector('[data-rec-admin]')
                await pg.select_option('#rxTes', ''); await toque(pg, '#rxSave'); await pg.wait_for_timeout(900)
                prob = await pg.evaluate(TXT, '[data-rx-problem]')
                opts = await pg.evaluate('()=>[...document.querySelectorAll("#rxTes option")].map(o=>o.textContent)'); firmas_def = await pg.input_value('#rxReq')
                await pg.select_option('#rxTes', 'u-wilfredo'); await pg.check('#rxOn'); await toque(pg, '#rxSave'); await pg.wait_for_timeout(1000)
                db = await pg.evaluate(DB); await pg.evaluate('()=>document.querySelector("[data-rec-admin]").scrollIntoView({block:"start"})'); await pg.screenshot(path=os.path.join(OUT, '01_panel_general_recibos_movil.png'))
                res('RX-02 Panel General: firmas OBLIGATORIAS por defecto; sin Tesorería dice qué configurar; la lista ofrece SOLO usuarios activos con «rec.treasury» (Wilfredo); queda encendido con Wilfredo',
                    'Falta elegir el usuario de Tesorería' in prob and firmas_def == '1' and len(opts) == 2 and 'Wilfredo' in opts[1] and db['settings']['enabled'] is True and db['settings']['treasurer_id'] == 'u-wilfredo', {'prob': prob, 'firmas': firmas_def, 'opts': opts, 's': db['settings']})
                # ===== RX-03 · «+» del comercial: exactamente dos acciones; «Cargar nueva solicitud» abre el formulario REAL =====
                await relog(pg, COM); await vista(pg, 'comercial')
                await toque(pg, '#comPlus'); await pg.wait_for_selector('[data-rx-menu]')
                menu = await pg.evaluate('()=>[...document.querySelectorAll("[data-rx-menu] .modal > button")].map(b=>b.innerText.trim())')
                await pg.screenshot(path=os.path.join(OUT, '02_menu_mas_movil.png'))
                await toque(pg, '[data-rx-sol]'); await pg.wait_for_timeout(900)
                sol = await pg.evaluate('()=>({tab:(document.querySelector("#comNav .tab.active")||{}).dataset, form:!!document.querySelector("#cSearch")&&!!document.querySelector("#cOrder")})')
                res('RX-03 «+» abre «¿Qué querés cargar?» con exactamente «Cargar nueva solicitud» y «Cargar nuevo recibo»; la solicitud es el formulario comercial de siempre',
                    menu == ['Cargar nueva solicitud', 'Cargar nuevo recibo'] and sol['form'] and sol['tab'].get('tab') == 'comercial', {'menu': menu, 'sol': sol})
                # ===== RX-04 · «Cargar nuevo recibo»: padrón, correo sugerido editable, pago mixto en centavos y en letras =====
                await toque(pg, '#comPlus'); await toque(pg, '[data-rx-rec]'); await pg.wait_for_selector('[data-rx-send]')
                await escribir(pg, '[data-fa="numero"]', '0001-00000001'); await escribir(pg, '[data-fa="importe"]', '100')
                await escribir(pg, '[data-p="entrega"]', 'Martín'); await pg.wait_for_selector('[data-sugg="entrega"] button', timeout=5000); await toque(pg, '[data-sugg="entrega"] button')
                await pg.wait_for_timeout(500); mail_sug = await pg.input_value('[data-f="email"]')
                assert await pg.input_value('[data-p="recibe"][readonly]'); await pg.wait_for_timeout(500)
                await pg.evaluate('()=>{const b=document.querySelector("[data-sugg=recibe]"); if(b) b.innerHTML=""}')
                largo = 'Rendición de caja de la semana del 16 al 22 de diciembre, incluye cobranzas de mostrador, señas de pedidos especiales y cambio chico de la sucursal Montecaseros (texto largo de prueba QA)'
                await escribir(pg, '[data-f="concepto"]', largo)
                await escribir(pg, '[data-rx-line="0"] [data-k="importe"]', '150.000')
                await toque(pg, '[data-rx-addline]'); await pg.select_option('[data-rx-line="1"] [data-k="medio"]', 'TRANSFERENCIA'); await pg.wait_for_timeout(300)
                await escribir(pg, '[data-rx-line="1"] [data-k="importe"]', '75000,50'); await escribir(pg, '[data-rx-line="1"] [data-k="detalle"]', 'Banco Nación'); await escribir(pg, '[data-rx-line="1"] [data-k="referencia"]', 'OP 99812-QA')
                await toque(pg, '[data-rx-addline]'); await pg.select_option('[data-rx-line="2"] [data-k="medio"]', 'ECHEQ'); await pg.wait_for_timeout(300)
                await escribir(pg, '[data-rx-line="2"] [data-k="importe"]', '20.000,25'); await escribir(pg, '[data-rx-line="2"] [data-k="detalle"]', 'Banco Galicia'); await escribir(pg, '[data-rx-line="2"] [data-k="referencia"]', 'E-CHEQ 0001-QA')
                tot = await pg.evaluate(TXT, '[data-rx-total]'); letras = await pg.evaluate(TXT, '[data-rx-letras]')
                await escribir(pg, '[data-f="email"]', 'martin.gomez.corregido@ejemplo.com')
                padron = await pg.evaluate('async()=>(await %s.recSearch("Martín","COLABORADOR"))[0].email' % API)
                res('RX-04 padrón de colaboradores con correo sugerido (corregible sin tocar el padrón); pago mixto 150.000 + 75.000,50 + 20.000,25 = $ 245.000,75 en números y letras',
                    mail_sug == 'martin.gomez@ejemplo.com' and padron == 'martin.gomez@ejemplo.com' and tot == '$ 245.000,75' and letras == 'doscientos cuarenta y cinco mil pesos con 75/100',
                    {'sug': mail_sug, 'padron': padron, 'tot': tot, 'letras': letras})
                # ===== RX-05 · firmas con aclaración; cambiar un dato firmado las quita; comprobante adjunto =====
                assert await pg.locator('[data-rx-pdf]:disabled, [data-rx-wa]:disabled').count() == 2
                assert await pg.input_value('[data-acl="ENTREGA"]') == ''
                assert await pg.input_value('[data-acl="RECIBE"]') == await pg.input_value('[data-p="recibe"]')
                await firmar(pg, 'ENTREGA'); await firmar(pg, 'RECIBE')
                assert await pg.locator('[data-rx-pdf]:disabled, [data-rx-wa]:disabled').count() == 0
                f1 = await pg.evaluate('()=>[...document.querySelectorAll("[data-rx-sign]")].map(b=>b.innerText)')
                img1 = await pg.locator('[data-rx-paper] .rx-sig img').count()
                await escribir(pg, '[data-rx-line="0"] [data-k="importe"]', '150.000,00'); await pg.wait_for_timeout(200)
                await escribir(pg, '[data-rx-line="0"] [data-k="importe"]', '151.000'); await pg.wait_for_timeout(400)
                assert await pg.locator('[data-rx-pdf]:disabled, [data-rx-wa]:disabled').count() == 2
                t1 = await toast(pg); f2 = await pg.evaluate('()=>[...document.querySelectorAll("[data-rx-sign]")].map(b=>b.innerText)'); img2 = await pg.locator('[data-rx-paper] .rx-sig img').count()
                await escribir(pg, '[data-rx-line="0"] [data-k="importe"]', '150.000'); await firmar(pg, 'ENTREGA'); await firmar(pg, 'RECIBE')
                await pg.evaluate('()=>{const d=[...document.querySelectorAll(".rx-det")].find(x=>/Comprobantes/.test(x.innerText)); d.open=true}')
                await pg.set_input_files('[data-rx-file]', foto); await pg.wait_for_timeout(1500)
                adj = await pg.locator('.rx-adj').count()
                res('RX-05 firmas en pantalla con aclaración (se ven en la vista del recibo); al cambiar un importe firmado se quitan y hay que volver a firmar; comprobante adjunto (foto achicada)',
                    all('Firmado' in x for x in f1) and img1 == 2 and 'volver a firmar' in t1 and all('Firmar' in x for x in f2) and img2 == 0 and adj == 1, {'f1': f1, 'img1': img1, 't1': t1, 'f2': f2, 'img2': img2, 'adj': adj})
                await pg.evaluate('()=>document.querySelector("[data-rx-right]").scrollIntoView({block:"start"})'); await pg.screenshot(path=os.path.join(OUT, '03_vista_borrador_movil.png'), full_page=False)
                # ===== RX-06 · borradores: un SEGUNDO recibo desde «+» y ambos sobreviven a la recarga =====
                await toque(pg, '#comPlus'); await toque(pg, '[data-rx-rec]'); await pg.wait_for_selector('[data-rx-send]')
                await escribir(pg, '[data-fa="numero"]', '0001-00000001'); await escribir(pg, '[data-fa="importe"]', '100')
                await escribir(pg, '[data-p="entrega"]', 'Cliente Mostrador QA'); assert await pg.input_value('[data-p="recibe"][readonly]'); await escribir(pg, '[data-f="concepto"]', 'Pago a cuenta en dólares')
                await pg.select_option('[data-f="moneda"]', 'USD'); await escribir(pg, '[data-rx-line="0"] [data-k="importe"]', '1.250'); await pg.wait_for_timeout(600)
                await pg.reload(); await pg.wait_for_timeout(2200); await push_later(pg); await minimizar(pg); await vista(pg)
                if await pg.locator('[data-rx-back]').count(): await toque(pg, '[data-rx-back]'); await pg.wait_for_timeout(600)
                nd = await pg.locator('[data-rx-draft]').count(); await pg.screenshot(path=os.path.join(OUT, '04_borradores_movil.png'))
                res('RX-06 dos borradores a la vez: ninguno se pierde al navegar ni al recargar (quedan en este dispositivo, sin servidor)', nd == 2, nd)
                # ===== RX-07 · correo inválido y doble toque al enviar: un solo recibo, número correlativo del servidor =====
                usd_id = await pg.evaluate('()=>[...document.querySelectorAll("[data-rx-draft]")].find(x=>/USD|dólares|US\\$/.test(x.innerText)).dataset.rxDraft')
                peso_id = await pg.evaluate('(u)=>[...document.querySelectorAll("[data-rx-draft]")].find(x=>x.dataset.rxDraft!==u).dataset.rxDraft', usd_id)
                await toque(pg, f'[data-rx-open="{peso_id}"]'); await pg.wait_for_selector('[data-rx-send]')
                firmas_ok = await pg.locator('[data-rx-paper] .rx-sig img').count()
                await escribir(pg, '[data-f="email"]', 'martin@@ejemplo'); await toque(pg, '[data-rx-send]'); await pg.wait_for_timeout(500)
                err = await pg.evaluate(TXT, '[data-rx-err]')
                await escribir(pg, '[data-f="email"]', 'martin.gomez.corregido@ejemplo.com'); await pg.wait_for_timeout(300)
                await pg.evaluate('()=>{const b=document.querySelector("[data-rx-send]"); b.click(); b.click();}'); await pg.wait_for_timeout(2500)
                sobre = pg.locator('[data-rx-sobre]')
                await sobre.wait_for()
                aviso = await sobre.text_content()
                assert 'ES OBLIGATORIO' in aviso and '0000001' in aviso and 'Martín' in aviso
                await toque(pg, '[data-rx-entendido]')
                assert await sobre.count() == 0
                db = await pg.evaluate(DB); t = aviso
                res('RX-07 correo mal escrito: no envía y lo explica; con doble toque se crea UN solo recibo Nº 0000001 (las firmas siguen tras recargar)',
                    'correo del destinatario no es válido' in err and len(db['recs']) == 1 and db['recs'][0]['n'] == 1 and db['recs'][0]['tot'] == 24500075 and db['recs'][0]['signed'] and firmas_ok == 2 and '0000001' in t,
                    {'err': err, 'recs': db['recs'], 't': t, 'firmas': firmas_ok})
                rid = db['recs'][0]['id']
                # ===== RX-08 · PDF ANTES de aprobar: dice PENDIENTE, nunca aprobado; WhatsApp habilitado =====
                await pg.wait_for_selector('[data-rx-pdf]'); wa_dis = await pg.evaluate('()=>document.querySelector("[data-rx-wa]").disabled')
                fn, txt, npag = await pdf_txt(pg, '[data-rx-pdf]')
                res('RX-08 el PDF antes de aprobar dice «PENDIENTE DE VALIDACIÓN POR TESORERÍA» y no dice aprobado; trae los 3 medios, el total en letras y el concepto largo; WhatsApp habilitado',
                    'PENDIENTE DE VALIDACIÓN POR TESORERÍA' in txt and 'APROBADO POR' not in txt and 'Nº 0000001' in txt and 'Transferencia' in txt and 'E-CHEQ' in txt and 'doscientos cuarenta y cinco mil pesos con 75/100' in txt and 'Montecaseros (texto largo de prueba QA)' in txt and not wa_dis,
                    {'fn': fn, 'pags': npag, 'txt': txt[:600], 'wa_dis': wa_dis})
                await pg.screenshot(path=os.path.join(OUT, '05_enviado_pendiente_movil.png'))
                # ===== RX-09 · alarma SOLO para Tesorería (circuito existente, sin escalar ni pasar por Maxi) =====
                db = await pg.evaluate(DB)
                await cc.relog(pg, MAXI); await push_later(pg); await acom.poll_alarm(pg); maxi = await pg.evaluate('()=>({panel:!!document.querySelector("#comAlarm [data-al-panel]"), t:(document.querySelector("#comAlarm .al-title")||{}).innerText||""})')
                maxi_tes = await pg.evaluate('async()=>{try{await %s.recList("TESORERIA",null,null,10,null); return "OK"}catch(e){return String(e.message)}}' % API)
                maxi_tabs = await pg.evaluate('()=>[...document.querySelectorAll("[data-rx-sub]")].map(b=>b.dataset.rxSub)');
                await cc.relog(pg, WIL); await pg.wait_for_timeout(600); await push_later(pg); await acom.poll_alarm(pg)
                pan = await pg.evaluate('()=>({t:(document.querySelector("#comAlarm .al-title")||{}).innerText||"", txt:(document.querySelector("#comAlarm [data-al-panel]")||{}).innerText||""})')
                await pg.screenshot(path=os.path.join(OUT, '06_alarma_tesoreria_movil.png'))
                res('RX-09 la alarma «RECIBO PARA TESORERÍA» suena SOLO para Wilfredo (sin escalamiento); a Maxi no le suena y el servidor le niega la bandeja de Tesorería',
                    'RECIBO PARA TESORERÍA' in pan['t'] and 'RECIBO X 0000001' in pan['txt'] and db['alarms'] == [{'st': 'PENDIENTE_ATENCION', 'user': 'u-wilfredo', 'ref': 'RECIBO X 0000001', 'esc': []}] and not ('RECIBO' in maxi['t']) and 'FORBIDDEN' in maxi_tes,
                    {'pan': pan['t'], 'alarms': db['alarms'], 'maxi': maxi, 'maxi_tes': maxi_tes})
                # ===== RX-10 · ABRIR RECIBOS → bandeja con contador y detalle (medios, comprobante, firmas) =====
                await toque(pg, '#comAlarm [data-al-rec]'); await pg.wait_for_timeout(1800); await minimizar(pg)
                await pg.wait_for_selector('[data-rx-res]'); det = await pg.evaluate(TXT, '[data-rx-right]'); cnt = await pg.evaluate(TXT, '[data-rx-pend]')
                filas = await pg.locator('[data-rx-sel]').count()
                await pg.evaluate('()=>document.querySelector("[data-rx-right]").scrollIntoView({block:"start"})'); await pg.screenshot(path=os.path.join(OUT, '07_bandeja_tesoreria_detalle_movil.png'))
                res('RX-10 «ABRIR RECIBOS» lleva a la bandeja de Tesorería (contador ● 1) con el detalle: medios, banco/referencia, comprobante, dos firmas y acciones',
                    '● 1' in cnt and filas == 1 and 'OP 99812-QA' in det and 'E-CHEQ 0001-QA' in det and 'Comprobantes' in det and await pg.locator('[data-rx-right] .rx-sig img').count() == 2 and 'Aprobar recibo' in det,
                    {'cnt': cnt, 'filas': filas, 'det': det[:500]})
                # ===== RX-11 · Devolver: motivo obligatorio; con motivo vuelve al autor, que recibe el aviso =====
                await toque(pg, '[data-rx-act="DEVOLVER"]'); await pg.wait_for_timeout(400); e1 = await pg.evaluate(TXT, '[data-rx-rerr]')
                await escribir(pg, '[data-rx-why]', 'Revisar el importe en efectivo: contamos $ 148.000'); await toque(pg, '[data-rx-act="DEVOLVER"]'); await pg.wait_for_selector('[data-si]')
                cf = await pg.evaluate(TXT, '[data-rx-cftxt]'); await toque(pg, '[data-si]'); await pg.wait_for_timeout(1600)
                db = await pg.evaluate(DB)
                res('RX-11 devolver sin motivo no se puede; con motivo y confirmación queda DEVUELTO, se avisa al autor y la alarma termina',
                    'motivo' in e1 and 'mismo número' in cf and db['recs'][0]['st'] == 'DEVUELTO' and any(n['u'] == 'u-com-mc' and 'devuelto' in n['t'] for n in db['notifs']) and db['alarms'][0]['st'] == 'CANCELADA',
                    {'e1': e1, 'cf': cf, 'st': db['recs'][0]['st'], 'notifs': db['notifs'], 'alarms': db['alarms']})
                # ===== RX-12 · el autor corrige: mismo número, versión 2, firmas NUEVAS obligatoriamente (no se reutilizan) =====
                await relog(pg, COM); await vista(pg); hist_tab = await pg.evaluate(TXT, '[data-rx-sub="historial"]')
                await toque(pg, '[data-rx-sub="historial"]'); await pg.wait_for_timeout(900); await toque(pg, f'[data-rx-sel="{rid}"]'); await pg.wait_for_selector('[data-rx-fix]')
                dev = await pg.evaluate(TXT, '[data-rx-dev]'); await toque(pg, '[data-rx-fix]'); await pg.wait_for_selector('[data-rx-send]')
                h2 = await pg.evaluate(TXT, '[data-rx-left] .sectionhead h2'); sin_firmas = await pg.locator('[data-rx-paper] .rx-sig img').count()
                await escribir(pg, '[data-rx-line="0"] [data-k="importe"]', '148.000'); await firmar(pg, 'ENTREGA'); await firmar(pg, 'RECIBE')   # MISMOS trazos que la versión 1
                await toque(pg, '[data-rx-send]'); await pg.wait_for_timeout(1800); reuso = await pg.evaluate(TXT, '[data-rx-err]'); reuso_db = await pg.evaluate(DB)
                await firmar(pg, 'ENTREGA', 1); await firmar(pg, 'RECIBE', 1)
                await toque(pg, '[data-rx-send]'); await pg.wait_for_timeout(2200); db = await pg.evaluate(DB); err12 = await pg.evaluate(TXT, '[data-rx-err]')
                res('RX-12 el autor ve el motivo, corrige con el MISMO número (versión 2), las firmas anteriores no se copian y una firma idéntica a la anterior se RECHAZA (hay que firmar de nuevo); reenviado queda PENDIENTE con 4 firmas guardadas (2 por versión)',
                    'ya se usó' in reuso and reuso_db['recs'][0]['st'] == 'DEVUELTO' and 'Revisar el importe' in dev and '0000001' in h2 and 'versión 2' in h2 and sin_firmas == 0 and len(db['recs']) == 1 and db['recs'][0]['v'] == 2 and db['recs'][0]['st'] == 'PENDIENTE' and db['recs'][0]['tot'] == 24300075 and db['vers'] == 2 and db['sigs'] == 4 and 'devuelto' in hist_tab,
                    {'reuso': reuso, 'err': err12, 'dev': dev, 'h2': h2, 'recs': db['recs'], 'vers': db['vers'], 'sigs': db['sigs'], 'tab': hist_tab})
                # ===== RX-13 · Tesorería compara antes / ahora con el motivo y el historial =====
                await relog(pg, WIL); await vista(pg); await toque(pg, f'[data-rx-sel="{rid}"]'); await pg.wait_for_selector('[data-rx-cmp]')
                cmp = await pg.evaluate(TXT, '[data-rx-cmp]'); dv = await pg.evaluate(TXT, '[data-rx-dev]')
                ev = await pg.evaluate('()=>{const d=[...document.querySelectorAll(".rx-det")].find(x=>/Historial del recibo/.test(x.innerText)); d.open=true; return d.innerText.replace(/\\s+/g," ")}')
                await pg.evaluate('()=>document.querySelector("[data-rx-cmp]").scrollIntoView({block:"start"})'); await pg.screenshot(path=os.path.join(OUT, '08_comparacion_versiones_movil.png'))
                res('RX-13 Wilfredo ve «Cambios de la versión 1 a la 2» (antes $ 150.000,00 → ahora $ 148.000,00), el motivo de la devolución y el historial completo',
                    'versión 1 a la 2' in cmp and '150.000,00' in cmp and '148.000,00' in cmp and 'Revisar el importe' in dv and 'enviado' in ev and 'devuelto' in ev and 'reenviado' in ev, {'cmp': cmp, 'dv': dv, 'ev': ev})
                # ===== RX-14 · Aprobar con correo: PDF definitivo una vez, correo (simulado) una sola vez; concurrencia y reintentos no duplican =====
                v2 = await pg.evaluate('(id)=>JSON.parse(localStorage.getItem("okd_online_demo_v2")).rec.receipts.find(r=>r.id===id).version', rid)
                await toque(pg, '[data-rx-act="APROBAR"]'); await pg.wait_for_selector('[data-si]'); cf = await pg.evaluate(TXT, '[data-rx-cftxt]')
                await toque(pg, '[data-si]'); await pg.wait_for_timeout(3500); db = await pg.evaluate(DB)
                otra = await pg.evaluate('async(a)=>{try{await %s.recResolve(a.id,a.v,"RECHAZAR","segundo revisor",null,"op-qa-otro"); return "OK"}catch(e){return String(e.message)}}' % API, {'id': rid, 'v': v2})
                reg2 = await pg.evaluate('async(id)=>(await %s.recRegisterPdf(id, new Blob(["x"],{type:"application/pdf"}))).repeated' % API, rid)
                db2 = await pg.evaluate(DB)
                res('RX-14 aprobado con confirmación: PDF definitivo guardado, correo al destinatario UNA vez (simulado); un segundo revisor recibe CONFLICT y registrar el PDF de nuevo no duplica nada',
                    'Confirmás que recibiste $ 243.000,75' in cf and db['recs'][0]['st'] == 'APROBADO' and db['recs'][0]['pdf'] and db['jobs'] == [{'st': 'SENT', 'to': 'martin.gomez.corregido@ejemplo.com'}] and 'CONFLICT' in otra and reg2 is True and db2['jobs'] == db['jobs'],
                    {'cf': cf, 'recs': db['recs'], 'jobs': db['jobs'], 'otra': otra, 'reg2': reg2})
                await vista(pg); await toque(pg, '[data-rx-sub="tesoreria"]'); await pg.wait_for_timeout(600)
                await pg.select_option('[data-rx-st]', ''); await pg.wait_for_timeout(900); await toque(pg, f'[data-rx-sel="{rid}"]'); await pg.wait_for_selector('[data-rx-mailst]')
                # ===== RX-15 · PDF APROBADO (el definitivo guardado) =====
                fn, txt, npag = await pdf_txt(pg, '[data-rx-pdf]')
                tam = os.path.getsize(os.path.join(OUT, fn))
                res('RX-15 el PDF aprobado dice «APROBADO POR TESORERÍA · Wilfredo Guzmán», versión 2, sin marca de pendiente; trae logo, firmas y los 3 medios',
                    'APROBADO POR TESORERÍA' in txt and 'Wilfredo Guzmán' in txt and 'PENDIENTE' not in txt and 'Versión 2' in txt and 'Nº 0000001' in txt and '148.000,00' in txt and 'APROBADO' in fn and tam < 400000, {'fn': fn, 'bytes': tam, 'txt': txt[:700]})
                await pg.evaluate('()=>document.querySelector("[data-rx-right]").scrollIntoView({block:"start"})'); await pg.screenshot(path=os.path.join(OUT, '09_aprobado_movil.png'))
                # ===== RX-16 · Compartir por WhatsApp con menú nativo (archivo PDF) =====
                await pg.evaluate('()=>{window.__shared=null; navigator.canShare=(d)=>!!(d&&d.files&&d.files.length); navigator.share=async(d)=>{window.__shared={n:d.files.length,name:d.files[0].name,type:d.files[0].type,size:d.files[0].size,text:d.text}}}')
                await toque(pg, '[data-rx-wa]'); await pg.wait_for_timeout(1200)
                sh = await pg.evaluate('()=>window.__shared'); nota = await pg.evaluate(TXT, '[data-rx-share-note]')
                res('RX-16 «Compartir por WhatsApp» con menú nativo: comparte el ARCHIVO PDF (no un enlace) y aclara que el envío no se puede verificar',
                    sh and sh['n'] == 1 and sh['type'] == 'application/pdf' and sh['size'] > 3000 and 'APROBADO' in sh['name'] and 'no puede verificar' in nota, {'sh': sh, 'nota': nota})
                # ===== RX-17 · sin menú nativo: descarga + WhatsApp con texto; explica adjuntar a mano =====
                await pg.evaluate('()=>{navigator.canShare=undefined; navigator.share=undefined;}'); popups.clear()
                async with pg.expect_download() as dl: await toque(pg, '[data-rx-wa]')
                d = await dl.value; await pg.wait_for_timeout(1200); nota = await pg.evaluate(TXT, '[data-rx-share-note]')
                urls = wa_urls[:]
                res('RX-17 sin menú nativo: descarga el PDF y abre WhatsApp con el texto preparado (wa.me, sin subir archivos a enlaces públicos); explica que hay que adjuntarlo a mano',
                    d.suggested_filename.endswith('.pdf') and any('wa.me' in u and 'Recibo%20X' in u for u in urls) and 'Adjuntá el PDF a mano' in nota, {'fn': d.suggested_filename, 'urls': urls, 'nota': nota})
                for x in popups:
                    try: await x.close()
                    except Exception: pass
                # ===== RX-18 · el recibo aprobado es inmutable =====
                inm = await pg.evaluate('async(id)=>{const A=%s; const r=[]; for (const f of [()=>A.recSubmit(id,2,{},[],null,null,"op-qa-inm"), ()=>A.recResolve(id,2,"DEVOLVER","x",null,"op-qa-inm2")]) { try{await f(); r.push("OK")}catch(e){r.push(String(e.message).split(":")[0])} } return r}' % API, rid)
                res('RX-18 un recibo aprobado no se puede modificar, reenviar ni devolver', all(x != 'OK' for x in inm), inm)
                # ===== RX-19 · segundo recibo: USD, sin correo; SIN FIRMAS no se envía (obligatorias); rechazo definitivo con motivo y confirmación =====
                await relog(pg, COM); await vista(pg); await toque(pg, '[data-rx-sub="carga"]'); await pg.wait_for_timeout(700)
                if await pg.locator('[data-rx-back]').count(): await toque(pg, '[data-rx-back]'); await pg.wait_for_timeout(500)
                await toque(pg, f'[data-rx-open="{usd_id}"]'); await pg.wait_for_selector('[data-rx-send]')
                vis = await pg.evaluate(TXT, '[data-rx-paper]'); await toque(pg, '[data-rx-send]'); await pg.wait_for_timeout(800); sin_firmas = await pg.evaluate(TXT, '[data-rx-err]'); n_antes = len((await pg.evaluate(DB))['recs'])
                assert 'correo del destinatario es obligatorio' in sin_firmas
                await escribir(pg, '[data-f="email"]', 'qa@example.org')
                await firmar(pg, 'ENTREGA', 2); await firmar(pg, 'RECIBE', 2); await toque(pg, '[data-rx-send]'); await pg.wait_for_timeout(2200); db = await pg.evaluate(DB)
                r2 = [r for r in db['recs'] if r['cur'] == 'USD']; vis2 = await pg.evaluate(TXT, '[data-rx-right]')
                await relog(pg, WIL); await vista(pg); await toque(pg, f'[data-rx-sel="{r2[0]["id"]}"]'); await pg.wait_for_selector('[data-rx-res]')
                await toque(pg, '[data-rx-act="RECHAZAR"]'); await pg.wait_for_timeout(300); e1 = await pg.evaluate(TXT, '[data-rx-rerr]')
                await escribir(pg, '[data-rx-why]', 'No ingresó el dinero a caja'); await toque(pg, '[data-rx-act="RECHAZAR"]'); await pg.wait_for_selector('[data-si]')
                await toque(pg, '[data-no]'); await pg.wait_for_timeout(500); st_cancel = (await pg.evaluate(DB))['recs']
                await toque(pg, '[data-rx-act="RECHAZAR"]'); await pg.wait_for_selector('[data-si]'); cf = await pg.evaluate(TXT, '[data-rx-cftxt]'); await toque(pg, '[data-si]'); await pg.wait_for_timeout(1800)
                db = await pg.evaluate(DB); r2b = [r for r in db['recs'] if r['cur'] == 'USD'][0]
                await relog(pg, COM); await vista(pg); await toque(pg, '[data-rx-sub="historial"]'); await pg.wait_for_timeout(800); await toque(pg, f'[data-rx-sel="{r2b["id"]}"]'); await pg.wait_for_timeout(1200)
                fix = await pg.locator('[data-rx-fix]').count(); det = await pg.evaluate(TXT, '[data-rx-right]')
                await pg.screenshot(path=os.path.join(OUT, '10_rechazado_autor_movil.png'))
                res('RX-19 recibo USD con correo obligatorio: sin las dos firmas NO se envía (obligatorias); firmado sale Nº 0000002; rechazar exige motivo y confirmación (cancelar no cambia nada); el autor lo ve rechazado, sin poder editarlo; sin PDF por rechazo',
                    'BORRADOR' in vis and 'Faltan las firmas' in sin_firmas and n_antes == 1 and r2 and r2[0]['n'] == 2 and r2[0]['signed'] and 'motivo' in e1 and all(r['st'] == 'PENDIENTE' for r in st_cancel if r['cur'] == 'USD') and 'DEFINITIVAMENTE' in cf and r2b['st'] == 'RECHAZADO' and fix == 0 and 'No ingresó el dinero' in det and 'US$ 1.250,00' in det and len(db['jobs']) == 1,
                    {'sin_firmas': sin_firmas, 'r2': r2, 'e1': e1, 'cf': cf, 'r2b': r2b, 'fix': fix, 'jobs': db['jobs']})
                # ===== RX-20 · permisos: Administración audita TODO y tiene la bandeja de Tesorería (reemplazo); transportista y depósito sin acceso =====
                await relog(pg, ADM); await vista(pg); subs = await pg.evaluate('()=>[...document.querySelectorAll("[data-rx-sub]")].map(b=>b.dataset.rxSub)')
                await toque(pg, '[data-rx-sub="historial"]'); await pg.wait_for_timeout(800)
                await pg.select_option('[data-rx-scope]', 'TODOS'); await pg.wait_for_timeout(1000); n_all = await pg.locator('[data-rx-sel]').count()
                await toque(pg, f'[data-rx-sel="{rid}"]'); await pg.wait_for_timeout(1200); no_res = await pg.locator('[data-rx-res]').count()
                adm_ap = await pg.evaluate('async()=>{try{await %s.recResolve("%s",1,"APROBAR",null,null,"op-qa-adm"); return "OK"}catch(e){return String(e.message)}}' % (API, r2b['id']))
                await pg.screenshot(path=os.path.join(OUT, '11_auditoria_admin_movil.png'))
                await relog(pg, 'gabriel@okdespacho.demo'); tr = await pg.evaluate('async()=>{const A=%s; const r=[]; for (const f of [()=>A.recConfig(), ()=>A.recList("MIS",null,null,10,null), ()=>A.recDetail("%s")]) { try{ const x=await f(); r.push(x&&x.can?("cfg:"+x.can.create+x.can.treasury+x.can.audit):"OK:"+JSON.stringify(x).slice(0,40)) }catch(e){ r.push(String(e.message).split(":")[0]) } } return r}' % (API, rid))
                await relog(pg, 'operario@okdespacho.demo'); op = await pg.evaluate('async()=>{try{await %s.recSubmit("11111111-1111-4111-8111-111111111111",null,{},[],null,null,"op-qa-op"); return "OK"}catch(e){return String(e.message).split(":")[0]}}' % API)
                res('RX-20 Administración General ve «Todos (auditoría)» y la bandeja de Tesorería; un recibo cerrado no se resuelve de nuevo (CONFLICT); un transportista no ve ni abre recibos ajenos; Depósito no puede cargar',
                    'tesoreria' in subs and n_all == 2 and no_res == 0 and 'CONFLICT' in adm_ap and tr[0] == 'cfg:falsefalsefalse' and tr[1].startswith('OK:[]') and tr[2] == 'FORBIDDEN' and op == 'FORBIDDEN',
                    {'subs': subs, 'n': n_all, 'no_res': no_res, 'adm': adm_ap, 'tr': tr, 'op': op})
                # ===== RX-21 · correo con error: Tesorería ve el error y reintenta sin duplicar =====
                await pg.evaluate('()=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); const j=d.rec.jobs[0]; j.status="ERROR"; j.error="Proveedor de correo no disponible (simulado)"; j.retry_count=3; j.sent_at=null; localStorage.setItem("okd_online_demo_v2", JSON.stringify(d))}')
                await relog(pg, WIL); await vista(pg); await toque(pg, '[data-rx-sub="tesoreria"]'); await pg.select_option('[data-rx-st]', 'APROBADO'); await pg.wait_for_timeout(900)
                await toque(pg, f'[data-rx-sel="{rid}"]'); await pg.wait_for_selector('[data-rx-retry]'); ms = await pg.evaluate(TXT, '[data-rx-mailst]')
                await toque(pg, '[data-rx-retry]'); await pg.wait_for_timeout(1500); db = await pg.evaluate(DB); ms2 = await pg.evaluate(TXT, '[data-rx-mailst]')
                res('RX-21 correo con error: se ve el error y «Reintentar envío» lo vuelve a poner en cola (mismo trabajo, sin duplicar)',
                    'con error' in ms and 'no disponible' in ms and db['jobs'] == [{'st': 'QUEUED', 'to': 'martin.gomez.corregido@ejemplo.com'}] and 'en cola' in ms2, {'ms': ms, 'ms2': ms2, 'jobs': db['jobs']})
                # ===== RX-22 · un recibo aprobado sin PDF registrado (falla de red al aprobar) se completa con «Generar PDF definitivo» =====
                await relog(pg, COM); nid = await pg.evaluate('async()=>{const A=%s; const r=await A.recSubmit("22222222-2222-4222-8222-222222222222", null, {tipo:"COLABORADOR",moneda:"ARS",concepto:"Fondo fijo QA",entrega:{nombre:"Sofía Herrera"},recibe:{nombre:"Comercial Montecaseros"},lineas:[{medio:"CHEQUE",detalle:"Banco Macro",referencia:"CH 123",importe_cents:5000000}],factura:{numero:"A-0001-00001234",fecha:"2026-12-20",importe_cents:5000000},adjuntos:[]}, [{rol:"ENTREGA",aclaracion:"Sofía Herrera",png_b64:"%s"},{rol:"RECIBE",aclaracion:"Comercial Montecaseros",png_b64:"%s"}], "sofia@example.org", "DIAMANTE", "op-qa-22"); return r.id}' % (API, png_b64(1), png_b64(2)))
                await relog(pg, WIL); await pg.evaluate('async(id)=>{const A=%s; const d=await A.recDetail(id); await A.recResolve(id,d.version,"APROBAR",null,"sofia@example.org","op-qa-22b")}' % API, nid)
                await vista(pg); await toque(pg, '[data-rx-sub="tesoreria"]'); await pg.select_option('[data-rx-st]', 'APROBADO'); await pg.wait_for_timeout(900)
                await toque(pg, f'[data-rx-sel="{nid}"]'); await pg.wait_for_selector('[data-rx-genpdf]'); ms = await pg.evaluate(TXT, '[data-rx-mailst]')
                await toque(pg, '[data-rx-genpdf]'); await pg.wait_for_timeout(2500); db = await pg.evaluate(DB); r3 = [r for r in db['recs'] if r['id'] == nid][0]
                ms2 = await pg.evaluate(TXT, '[data-rx-mailst]'); fac = await pg.evaluate(TXT, '[data-rx-paper]')
                res('RX-22 aprobado sin PDF registrado: «Generar PDF definitivo» lo guarda; el correo esperaba el PDF y, se envía en la demo; muestra la factura y la sucursal Diamante',
                    'espera el PDF' in ms and r3['pdf'] and any(j['to'] == 'sofia@example.org' and j['st'] == 'SENT' for j in db['jobs']) and 'enviado' in ms2 and 'A-0001-00001234' in fac and 'Diamante' in fac, {'ms': ms, 'ms2': ms2, 'r3': r3, 'jobs': db['jobs']})
                # ===== RX-23 · ESCRITORIO (1366×900): «+», formulario y bandeja =====
                ctxd = await b.new_context(viewport={'width': 1366, 'height': 900}, accept_downloads=True); pgd = await ctxd.new_page(); pgd.on('pageerror', lambda e: errores.append('D:' + str(e)[:200]))
                await pgd.goto(f'http://127.0.0.1:{dp.PORT}/'); await cc.sync(pg, pgd)
                await relog(pgd, COM); await vista(pgd, 'comercial'); await toque(pgd, '#comPlus'); await pgd.wait_for_selector('[data-rx-menu]'); await pgd.screenshot(path=os.path.join(OUT, '12_menu_mas_escritorio.png'))
                await toque(pgd, '[data-rx-rec]'); await pgd.wait_for_selector('[data-rx-send]')
                await escribir(pgd, '[data-fa="numero"]', '0001-00000001'); await escribir(pgd, '[data-fa="importe"]', '100')
                await escribir(pgd, '[data-p="entrega"]', 'Lucía'); await pgd.wait_for_selector('[data-sugg="entrega"] button'); await toque(pgd, '[data-sugg="entrega"] button')
                assert await pgd.input_value('[data-p="recibe"][readonly]'); await escribir(pgd, '[data-f="concepto"]', 'Rendición de cobranzas (escritorio)')
                await escribir(pgd, '[data-rx-line="0"] [data-k="importe"]', '98.765,43'); await toque(pgd, '[data-rx-addline]'); await pgd.select_option('[data-rx-line="1"] [data-k="medio"]', 'OTRO'); await pgd.wait_for_timeout(300)
                await escribir(pgd, '[data-rx-line="1"] [data-k="importe"]', '1.234,57'); await toque(pgd, '[data-rx-send]'); await pgd.wait_for_timeout(500); e_otro = await pgd.evaluate(TXT, '[data-rx-err]')
                await escribir(pgd, '[data-rx-line="1"] [data-k="detalle"]', 'Mercado Pago'); await firmar(pgd, 'ENTREGA'); await firmar(pgd, 'RECIBE')
                lay = await pgd.evaluate('()=>{const l=document.querySelector("[data-rx-left]").getBoundingClientRect(), r=document.querySelector("[data-rx-right]").getBoundingClientRect(); return {lado:r.left>l.right-2, ancho:document.documentElement.scrollWidth<=innerWidth}}')
                await pgd.evaluate('()=>{scrollTo(0,0); document.querySelector("[data-rx-left]").scrollIntoView({block:"start"})}'); await pgd.wait_for_timeout(300); await pgd.screenshot(path=os.path.join(OUT, '13_formulario_escritorio.png'))
                await pgd.locator('.rx-grid').screenshot(path=os.path.join(OUT, '13b_formulario_y_vista_escritorio_completo.png'))
                await toque(pgd, '[data-rx-send]'); await pgd.wait_for_timeout(2200); dbd = await pgd.evaluate(DB)
                await relog(pgd, WIL); await vista(pgd); await pgd.wait_for_timeout(600); n_pend = await pgd.evaluate(TXT, '[data-rx-pend]')
                last = [r for r in dbd['recs'] if r['n'] == 4]
                if last: await toque(pgd, f'[data-rx-sel="{last[0]["id"]}"]'); await pgd.wait_for_selector('[data-rx-res]')
                await pgd.evaluate('()=>document.querySelector(".rx-subs").scrollIntoView({block:"start"})'); await pgd.wait_for_timeout(300); await pgd.screenshot(path=os.path.join(OUT, '14_bandeja_tesoreria_escritorio.png'))
                res('RX-23 escritorio: «+» con las dos acciones, formulario y vista lado a lado sin desborde, «Otro» exige indicar el medio, Nº 0000004 = $ 100.000,00 llega a la bandeja de Wilfredo',
                    lay['lado'] and lay['ancho'] and 'indicá el medio' in e_otro and last and last[0]['tot'] == 10000000 and '● 1' in n_pend, {'lay': lay, 'e': e_otro, 'last': last, 'pend': n_pend})
                # ===== RX-24 · numeración correlativa y única =====
                nums = sorted(r['n'] for r in dbd['recs'])
                res('RX-24 numeración correlativa y única asignada al enviar (los borradores no consumen números)', nums == [1, 2, 3, 4], nums)
                # ===== RX-31 · Administración General aprueba en reemplazo de Tesorería (escritorio) =====
                await relog(pgd, ADM); await vista(pgd); await toque(pgd, '[data-rx-sub="tesoreria"]'); await pgd.wait_for_timeout(900)
                tit = await pgd.evaluate(TXT, '[data-rx-left] .sectionhead h2'); await toque(pgd, f'[data-rx-sel="{last[0]["id"]}"]'); await pgd.wait_for_selector('[data-rx-res]')
                await toque(pgd, '[data-rx-act="APROBAR"]'); await pgd.wait_for_selector('[data-si]'); await toque(pgd, '[data-si]'); await pgd.wait_for_timeout(3500)
                rA = await pgd.evaluate('(id)=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); const r=d.rec.receipts.find(x=>x.id===id); return {st:r.status, by:r.resolved_by, as:r.resolved_as, pdf:!!r.pdf_path}}', last[0]['id'])
                await toque(pgd, '[data-rx-sub="tesoreria"]'); await pgd.select_option('[data-rx-st]', 'APROBADO'); await pgd.wait_for_timeout(900); await toque(pgd, f'[data-rx-sel="{last[0]["id"]}"]'); await pgd.wait_for_timeout(1500)
                banda = await pgd.evaluate(TXT, '[data-rx-paper] .rx-band.ok')
                fnA, txtA, _ = await pdf_txt(pgd, '[data-rx-pdf]')
                await pgd.evaluate('()=>document.querySelector(".rx-subs").scrollIntoView({block:"start"})'); await pgd.wait_for_timeout(300); await pgd.screenshot(path=os.path.join(OUT, '15_aprobado_por_administracion_escritorio.png'))
                res('RX-31 Administración General (Gabriela) aprueba en reemplazo de Tesorería: queda APROBADO con su usuario y «APROBADO POR ADMINISTRACIÓN GENERAL (EN REEMPLAZO DE TESORERÍA)» en pantalla y en el PDF',
                    'Administración General' in tit and rA == {'st': 'APROBADO', 'by': 'u-gabriela', 'as': 'ADMINISTRACION', 'pdf': True} and 'ADMINISTRACIÓN GENERAL (EN REEMPLAZO DE TESORERÍA)' in banda and 'Gabriela' in banda and 'Administrador General' not in banda and 'ADMINISTRACIÓN GENERAL' in txtA and 'Gabriela Brandani' in txtA, {'tit': tit, 'rA': rA, 'banda': banda, 'pdf': txtA[-400:]})
                # ===== RX-25 · apagar el interruptor: desaparece la entrada y los recibos se conservan =====
                await relog(pgd, ADM); await vista(pgd, 'general'); await pgd.wait_for_selector('[data-rec-admin]'); await pgd.uncheck('#rxOn'); await toque(pgd, '#rxSave'); await pgd.wait_for_timeout(1000)
                await relog(pgd, COM); await vista(pgd, 'comercial'); off = await pgd.evaluate('()=>({plus:!!document.querySelector("#comPlus"), tab:!!document.querySelector("[data-tab=recibos]")})')
                dbo = await pgd.evaluate(DB); off_api = await pgd.evaluate('async()=>{try{await %s.recList("MIS",null,null,5,null); return "OK"}catch(e){return String(e.message).split(":")[0]}}' % API)
                res('RX-25 al apagar: sin «+» ni pestaña Recibos y el servidor no registra nada (REC_DISABLED); los recibos y adjuntos quedan guardados', not off['plus'] and not off['tab'] and len(dbo['recs']) == 4 and off_api == 'REC_DISABLED', {'off': off, 'n': len(dbo['recs']), 'api': off_api})
                await ctxd.close()
                # ===== RX-26..30 · generales =====
                res('RX-26 la app no usa ventanas del navegador (confirm/prompt/alert): todo con ventanas propias', not dialogos, dialogos)
                res('RX-27 sin errores de JavaScript en celular ni escritorio', not errores, errores)
                ls = await pg.evaluate('()=>({n:Object.keys(localStorage).filter(k=>/recib|okd_rec/i.test(k)).length})')
                res('RX-28 los borradores viven en IndexedDB de este dispositivo (no en el almacenamiento de la demo del servidor)', ls['n'] == 0, ls)
                idb = await pg.evaluate('()=>new Promise(ok=>{const r=indexedDB.open("okd_recibos_v1"); r.onsuccess=()=>{const t=r.result.transaction("drafts","readonly").objectStore("drafts").getAll(); t.onsuccess=()=>ok(t.result.length)}; r.onerror=()=>ok(-1)})')
                res('RX-29 al enviar, cada borrador se borra del dispositivo: en este celular no queda ninguno (los dos se enviaron)', idb == 0, idb)
                res('RX-30 capturas generadas', len([f for f in os.listdir(OUT) if f.endswith('.png') and not f.startswith('_')]) >= 16, sorted(os.listdir(OUT)))
            except Exception:
                try: await pg.screenshot(path=os.path.join(OUT, '_excepcion.png')); print('ERRORES', errores); print('PANTALLA', (await pg.evaluate('()=>document.querySelector("#comMain")?document.querySelector("#comMain").innerText.slice(0,800):document.body.innerText.slice(0,800)')))
                except Exception: pass
                raise
            finally: await b.close()
    except Exception:
        res('RX-XX excepción', False, traceback.format_exc()[-1500:])
    finally: srv.terminate()
    ok = sum(1 for r in R if r[1] == 'PASS'); print(f'\nRESULTADO: {ok}/{EXPECTED} PASS' + ('' if len(R) == EXPECTED else f' (se registraron {len(R)})'))
    os.makedirs(os.path.join(os.path.dirname(__file__), '..', '..', 'QA', 'results'), exist_ok=True)
    json.dump([{'id': r[0], 'resultado': r[1], 'detalle': r[2]} for r in R], open(os.path.join(os.path.dirname(__file__), '..', '..', 'QA', 'results', 'recibos_e2e.json'), 'w'), ensure_ascii=False, indent=1)
    sys.exit(0 if ok == EXPECTED and len(R) == EXPECTED else 1)
asyncio.run(main())
