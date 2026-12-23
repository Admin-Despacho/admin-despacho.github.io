"""Instructivos de las NOVEDADES publicadas después del 07/12/2026, grabados en la DEMO (diseño real, datos ficticios, sin servidor ni correos).
Mismo formato que los 14 publicados: un cuadro por paso con el control señalado → tools/instructivos/armar.py (voz Daniela, banda, subtítulos, capítulos).
Cada instructivo arranca con la demo limpia y arma su propio caso.
Los cambios de cuota (reducción, vencimiento, mercadería pendiente) no existen en la demo: se emulan SOLO al grabar con demo_ajustes.js.
dep-revisar-importe usa los informes ficticios de datos.py: antes, python3 tools/instructivos/datos.py /tmp/instr_datos <AAAA-MM-DD de hoy>.
Uso: python3 tools/instructivos/rec_novedades.py <dist-demo> <salida> [ids...]   (después: armar.py <salida> <voz.onnx>)"""
import asyncio, os, sys, datetime, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from grabador import Grabador, ROOT, VW, VH
import run_driver_perfiles as dp
from playwright.async_api import async_playwright
from PIL import Image, ImageDraw, ImageFont
DIST, OUT = sys.argv[1], sys.argv[2]; SOLO = sys.argv[3:]; dp.DIST = DIST; dp.PORT = 4617; os.makedirs(OUT, exist_ok=True)
KEY = 'okd_online_demo_v2'; API = 'window.OKD_ONLINE.api'
HOY = datetime.date.today()
d = lambda n: (HOY + datetime.timedelta(days=n)).isoformat()
dmy = lambda s: s[8:10] + '/' + s[5:7] + '/' + s[0:4]
OCULTAR = '#demoBanner,.demo-banner,[data-demo-banner]{display:none!important}'
HOYJS = 'new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())'

SHIM = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'demo_ajustes.js')
async def preparar(pg):
    await pg.add_style_tag(content=OCULTAR); await pg.add_script_tag(path=SHIM)
async def entrar(pg, email, hash_=None, espera=2200):
    await pg.evaluate('()=>sessionStorage.clear()'); await dp.login(pg, email); await preparar(pg)
    if hash_: await pg.evaluate(f'()=>{{location.hash="{hash_}"}}'); await pg.wait_for_timeout(espera)
async def ir(pg, hash_, espera=2200):
    await pg.evaluate(f'()=>{{location.hash="{hash_}"}}'); await pg.wait_for_timeout(espera)
async def recargar(pg, espera=2600):
    await pg.reload(); await pg.wait_for_timeout(espera); await preparar(pg)
async def poll(pg): await pg.evaluate('async()=>{ if(window.__okdComAlarm&&window.__okdComAlarm.poll) await window.__okdComAlarm.poll(); }'); await pg.wait_for_timeout(900)
async def pestaña(pg, tab):
    await pg.click(f'#comNav .tab[data-tab="{tab}"]'); await pg.wait_for_timeout(1600)
async def sin_alarmas(pg):
    """Las alarmas automáticas de nueva solicitud se atienden fuera de cámara (no son el tema de estos videos)."""
    await pg.evaluate('(k)=>{const x=JSON.parse(localStorage.getItem(k)); (x.com.alarms||[]).forEach(a=>{ if(a.status==="PENDIENTE_ATENCION"){ a.status="ATENDIDA"; a.attended_at=new Date().toISOString(); a.attended_by="Demo"; } }); localStorage.setItem(k, JSON.stringify(x));}', KEY)
async def minimizar(pg):
    await pg.wait_for_timeout(400)
    if await pg.locator('#comAlarm [data-al-min]').count():
        try: await pg.locator('#comAlarm [data-al-min]').first.click(timeout=3000); await pg.wait_for_timeout(400)
        except Exception: pass
async def ajustar(pg, js, arg=None):
    """Cambia la demo guardada (x = estado completo) y la guarda."""
    await pg.evaluate('([k, a])=>{const x=JSON.parse(localStorage.getItem(k)); (' + js + ')(x, a); localStorage.setItem(k, JSON.stringify(x));}', [KEY, arg])
async def api(pg, js, arg=None):
    return await pg.evaluate('async(x)=>{const A=%s; %s}' % (API, js), arg)
async def crear(pg, tipo, buscar, pedido, terms, nota='Instructivo (ficticio)'):
    return await api(pg, '''const cl=(await A.comSearchClients(x.b)).find(c=>c.selectable);
      return (await A.comCreate(x.t, cl.id, x.p, x.terms, x.n, 'op-'+x.p+'-'+Date.now())).id''', {'b': buscar, 't': tipo, 'p': pedido, 'terms': terms, 'n': nota})
async def aprobar(pg, rid):
    return await api(pg, '''const L=await A.comList('BANDEJA','PENDIENTE',100,0), q=L.find(z=>z.id===x);
      return q ? (await A.comDecide(x, q.version, 'APROBAR', null, null)).status : 'NO_EN_BANDEJA' ''', rid)

def recibo_jpg(path):
    """Comprobante de transferencia FICTICIO (no imita a ningún banco)."""
    im = Image.new('RGB', (1200, 1600), (250, 250, 247)); dr = ImageDraw.Draw(im)
    f = lambda s: ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-Bold.otf', s)
    dr.rectangle([60, 60, 1140, 300], fill=(16, 56, 70)); dr.text((100, 120), 'COMPROBANTE DE TRANSFERENCIA', font=f(44), fill=(255, 255, 255)); dr.text((100, 200), 'EJEMPLO FICTICIO · INSTRUCTIVO', font=f(32), fill=(160, 220, 228))
    for i, (a, b) in enumerate([('Importe', '$ 100.000,00'), ('Origen', 'TECNOLOGIA DEL NORTE S.A.'), ('Destino', 'OK ACCESORIOS (ejemplo)'), ('Operación', '000123456 (ficticia)')]):
        dr.text((100, 420 + i * 140), a, font=f(30), fill=(90, 100, 105)); dr.text((100, 465 + i * 140), b, font=f(42), fill=(20, 30, 35))
    im.save(path, quality=92)

async def nueva_pagina(b):
    ctx = await b.new_context(viewport={'width': VW, 'height': VH}, locale='es-AR', timezone_id='America/Argentina/Mendoza', permissions=['notifications'])
    pg = await ctx.new_page(); pg.on('dialog', lambda x: asyncio.ensure_future(x.accept('Cargado dos veces por error.')))
    await pg.goto(f'http://127.0.0.1:{dp.PORT}/'); await pg.evaluate('()=>{localStorage.clear(); sessionStorage.clear()}')
    return ctx, pg

# ───────────────────────────── CUOTAS A COBRAR · caso común ─────────────────────────────
async def caso_cuotas(pg, alarma=True):
    """Dos financiaciones aprobadas del Comercial Montecaseros con cuotas vencidas, de hoy y próximas; alarma de cuotas activada."""
    await entrar(pg, 'comercial.montecaseros@okdespacho.demo')
    t1 = await api(pg, 'return ' + HOYJS)
    a = await crear(pg, 'FINANCIACION', 'TECNO', '27101', {'amount': 300000, 'installments': 3, 'frequency': 'SEMANAL', 'first_due': d(1)})
    b = await crear(pg, 'FINANCIACION', 'CUYO', '27102', {'amount': 150000, 'installments': 2, 'frequency': 'SEMANAL', 'first_due': d(1)})
    await entrar(pg, 'wilfredo@okdespacho.demo'); await aprobar(pg, a); await aprobar(pg, b)
    await ajustar(pg, '''(x, a)=>{const D=n=>{const z=new Date(a.hoy+'T12:00:00Z'); z.setUTCDate(z.getUTCDate()+n); return z.toISOString().slice(0,10)};
      x.com.cuotas.forEach(i=>{ if(i.request_id===a.a) i.due=D([-3,0,7][i.n-1]); if(i.request_id===a.b) i.due=D([-1,2][i.n-1]); });
      if (a.on) { x.com.settings.cuota = Object.assign(x.com.settings.cuota||{}, {enabled:true}); }
      (x.com.alarms||[]).forEach(al=>{ if(al.status==="PENDIENTE_ATENCION"){ al.status="ATENDIDA"; al.attended_at=new Date().toISOString(); al.attended_by="Demo"; } });}''', {'a': a, 'b': b, 'hoy': t1, 'on': alarma})
    if alarma: await pg.evaluate('()=>{const A=%s; A._cq(); A._cuotaRun(%s, "09:30", true); A._save()}' % (API, HOYJS))
    return a, b, t1

async def g_com_cuotas(b):
    ctx, pg = await nueva_pagina(b); foto = os.path.join(OUT, '_recibo.jpg'); recibo_jpg(foto)
    a, bb, t1 = await caso_cuotas(pg)
    await entrar(pg, 'comercial.montecaseros@okdespacho.demo', '#/autorizaciones?v=comercial'); await poll(pg)
    cid = lambda req, n: pg.evaluate('([k,r,n])=>JSON.parse(localStorage.getItem(k)).com.cuotas.find(i=>i.request_id===r&&i.n===n).id', [KEY, req, n])
    g = Grabador(pg, 'com-cuotas', 'Cobrar las cuotas de financiación propia', OUT); await g.ocultar()
    g.capitulo('alarma', 'La alarma de cobro')
    await pg.wait_for_selector('#comAlarm [data-al-cuotas]', timeout=20000)
    await g.paso('Suena Cobro de cuota', 'A las 9:30 y a las 15:30, de lunes a sábado, suena la alarma Cobro de cuota con tus cuotas vencidas o que vencen hoy.', sel='#comAlarm [data-al-panel]', oscurecer=False, centrar=False)
    await g.paso('Tocá Ver cuotas', 'Tocá Ver cuotas para ir a la lista. Atender solo silencia este aviso: vuelve a sonar hasta que subas el recibo o pidas una prórroga.', sel='#comAlarm [data-al-cuotas]', oscurecer=False, centrar=False)
    await pg.click('#comAlarm [data-al-attend]'); await pg.wait_for_timeout(1200); await ir(pg, '#/autorizaciones?v=cuotas'); await pg.wait_for_timeout(4500)
    g.capitulo('ver', 'Ver lo que hay que cobrar')
    await g.paso('Cuotas a cobrar', 'También la abrís desde la pestaña Cuotas a cobrar. Ves tus cuotas de financiación propia aprobadas.', sel='#comNav .tab[data-tab="cuotas"]')
    await g.paso('Mirá el calendario', 'El calendario marca cada vencimiento con su importe: vencidas, de hoy y próximas. Tocá un día para ver solo ese día.', sel='[data-cq-cal]', oscurecer=False)
    await g.paso('Lista para cobrar', 'Debajo están las cuotas vencidas y las de hoy, con los días de atraso, el próximo aviso y el pedido.', sel='[data-cq-list]', oscurecer=False, centrar=True)
    g.capitulo('recibo', 'Subir el recibo')
    c2 = await cid(a, 2)
    await g.paso('Tocá Subir recibo', 'Cuando el cliente paga, tocá Subir recibo en la cuota.', sel=f'[data-cq-rec="{c2}"]')
    await pg.click(f'[data-cq-rec="{c2}"]'); await pg.wait_for_selector('[data-cq-file]', state='attached'); await pg.wait_for_timeout(500)
    await pg.set_input_files('[data-cq-file]', foto); await pg.wait_for_selector('[data-cq-drop].ok', timeout=15000); await pg.wait_for_timeout(400)
    await g.paso('Adjuntá el comprobante', 'Tocá el recuadro y elegí la foto o el PDF del recibo o de la transferencia. En la computadora también podés arrastrarlo o pegarlo con Control V.', sel='[data-cq-drop]', oscurecer=False)
    await g.paso('Fecha, medio e importe', 'Revisá la fecha de cobro, elegí el medio y confirmá el importe cobrado. Si cobraste menos, escribí lo que cobraste: queda como pago parcial.', sel='[data-cq-imp]', oscurecer=False)
    await g.paso('Tocá Guardar cobro', 'Tocá Guardar cobro. La cuota queda cobrada y su alarma se apaga.', sel='[data-cq-ok]', oscurecer=False)
    await pg.click('[data-cq-ok]'); await pg.wait_for_timeout(1800)
    await pg.evaluate('()=>{const b=[...document.querySelectorAll("[data-cq-f]")].find(x=>x.dataset.cqF==="cob"); b&&b.click()}'); await pg.wait_for_timeout(1500)
    await g.paso('Quedó cobrada', 'En Cobradas aparece con su recibo. Se confirma sola cuando la próxima carga del Saldo comprobante ya no la muestra pendiente.', sel=f'[data-cq-id="{c2}"]', oscurecer=False)
    g.capitulo('prorroga', 'Pedir prórroga')
    await pg.evaluate('()=>{const b=[...document.querySelectorAll("[data-cq-f]")].find(x=>x.dataset.cqF==="hoy"); b&&b.click()}'); await pg.wait_for_timeout(1500)
    b1 = await cid(bb, 1)
    await g.paso('Tocá Prórroga', 'Si el cliente promete pagar otro día, tocá Prórroga en la cuota vencida.', sel=f'[data-cq-pro="{b1}"]')
    await pg.click(f'[data-cq-pro="{b1}"]'); await pg.wait_for_selector('[data-cq-op]'); await pg.click('[data-cq-op="1"]')
    await pg.fill('[data-cq-mot]', 'El cliente transfiere mañana a primera hora.'); await pg.wait_for_timeout(300)
    await g.paso('Elegí cuándo paga y el motivo', 'Elegí cuándo paga, por ejemplo Mañana, y escribí el motivo. Hasta dos prórrogas por cuota, de hasta siete días.', sel='[data-cq-ok]', oscurecer=False)
    await pg.click('[data-cq-ok]'); await pg.wait_for_timeout(1700)
    await g.paso('Mientras tanto no suena', 'Hasta esa fecha la alarma no suena. Si ese día no subís el recibo, vuelve a sonar.', sel='[data-cq-cal]', oscurecer=False)
    g.capitulo('cambio', 'Modificar importe o vencimiento')
    c1 = await cid(a, 1)
    btn = pg.locator(f'[data-cq-id="{c1}"] button', has_text='Modificar importe o vencimiento')
    await g.paso('Tocá Modificar importe o vencimiento', 'Si la factura salió por otro importe, o hay que mover el vencimiento, tocá Modificar importe o vencimiento.', sel=btn)
    await btn.click(); await pg.wait_for_timeout(800)
    await pg.fill('[data-inv]', '0020-00031501'); await pg.fill('[data-new]', '90.000'); await pg.wait_for_timeout(400)
    await g.paso('Factura y nuevo importe', 'Escribí el número de factura y el nuevo importe, o la nueva fecha de vencimiento. Abajo ves cómo queda el saldo.', sel='[data-new]', oscurecer=False)
    await g.paso('Enviá a Administración', 'Tocá Enviar a Administración. El cambio se aplica recién cuando Administración lo aprueba.', sel='[data-do="SOLICITAR"]', oscurecer=False)
    await pg.click('[data-do="SOLICITAR"]'); await pg.wait_for_timeout(1800)
    await g.paso('Queda pendiente', 'La cuota muestra Cambio pendiente de Administración hasta que lo resuelvan. Mientras tanto sigue el importe vigente.', sel=pg.locator(f'[data-cq-id="{c1}"]'), oscurecer=False)
    g.capitulo('entrega', 'Mercadería pendiente de entrega')
    c3 = await cid(bb, 2)
    await pg.evaluate('()=>{const b=[...document.querySelectorAll("[data-cq-f]")].find(x=>x.dataset.cqF==="prox"); b&&b.click()}'); await pg.wait_for_timeout(1500)
    btn = pg.locator(f'[data-cq-id="{c3}"] button', has_text='Modificar importe o vencimiento')
    await btn.click(); await pg.wait_for_timeout(800); await pg.check('[data-wait]'); await pg.wait_for_timeout(400)
    await g.paso('Marcá Mercadería pendiente de entrega', 'Si el cliente todavía no recibió la mercadería, marcá Mercadería pendiente de entrega y enviá a Administración. Al aprobarse, se pausan los avisos y se revisa la facturación cada 48 horas.', sel='[data-wait-info]', oscurecer=False)
    await pg.click('[data-do="SOLICITAR"]'); await pg.wait_for_timeout(1800)
    await g.paso('Queda para Administración', 'Arriba aparece en Cambios de cuota pendientes. Hasta que Administración la apruebe, la cuota sigue con sus avisos.', sel='#comMain h2:text("Cambios de cuota pendientes")', oscurecer=False)
    g.guardar(['Comercial'], 'Autorizaciones · Cuotas a cobrar', 'Título «Cuotas a cobrar»')
    await ctx.close()

async def g_adm_cuotas(b):
    ctx, pg = await nueva_pagina(b); foto = os.path.join(OUT, '_recibo.jpg'); recibo_jpg(foto)
    a, bb, t1 = await caso_cuotas(pg, alarma=False)
    cid = lambda req, n: pg.evaluate('([k,r,n])=>JSON.parse(localStorage.getItem(k)).com.cuotas.find(i=>i.request_id===r&&i.n===n)', [KEY, req, n])
    # el comercial ya pidió dos cambios (fuera de cámara): reducción por factura y mercadería pendiente de entrega
    await entrar(pg, 'comercial.montecaseros@okdespacho.demo')
    c1, c3 = await cid(a, 1), await cid(bb, 2)
    await api(pg, 'return await A.comCuotaAjustar(x)', {'p_id': c1['id'], 'p_accion': 'SOLICITAR', 'p_version': c1['version'], 'p_factura': '0020-00031501', 'p_importe': 90000, 'p_motivo': None, 'p_vencimiento': None})
    await api(pg, 'return await A.comCuotaAjustar(x)', {'p_id': c3['id'], 'p_accion': 'SOLICITAR_ENTREGA', 'p_version': c3['version']})
    b1 = await cid(bb, 1)   # una cuota cobrada con atraso, para que el informe tenga historia
    await api(pg, '''const b=new Blob(["recibo"],{type:"image/jpeg"}); return (await A.comCuotaCobro(x, {blob:b, mime:"image/jpeg", sha256:"a".repeat(64), size:b.size}, {amount:x.amount-x.paid, paid_on:new Date().toISOString().slice(0,10), method:"TRANSFERENCIA", comment:"", op_id:"op-rec-1"})).status''', b1)
    c2 = await cid(a, 2)
    await entrar(pg, 'gabriela@okdespacho.demo', '#/autorizaciones?v=cuotas'); await sin_alarmas(pg); await recargar(pg); await minimizar(pg)
    g = Grabador(pg, 'adm-cuotas', 'Cuotas a cobrar: configurar y revisar cambios', OUT); await g.ocultar()
    g.capitulo('configurar', 'Activar y configurar la alarma')
    await g.paso('Abrí Cuotas a cobrar', 'En Autorizaciones comerciales, abrí Cuotas a cobrar. Administración ve las cuotas de todos los comerciales.', sel='#comNav .tab[data-tab="cuotas"]')
    await g.paso('La alarma arranca apagada', 'Mientras la alarma de cuotas está apagada, las cuotas se registran al aprobarse pero no suena nada ni se envían avisos.', sel='[data-cq-off]', oscurecer=False)
    await pg.evaluate('()=>{const d=document.querySelector("[data-cq-cfg] details"); d.open=true}'); await pg.wait_for_timeout(400)
    await pg.select_option('[data-cqc="enabled"]', 'true'); await pg.wait_for_timeout(300)
    await g.paso('Abrí la Configuración', 'Abajo, abrí Configuración de cuotas a cobrar y elegí Activada en Alarma de cuotas.', sel='[data-cqc="enabled"]', oscurecer=False)
    await g.paso('Horarios y plazos', 'Elegí los dos horarios de aviso, el aviso previo, el día del correo a Administración, los días que suena y cuántas prórrogas se permiten.', sel='[data-cq-cfg] .cq-cfg', oscurecer=False)
    await g.paso('Saldo comprobante', 'Con Cierra sola la cuota saldada, la cuota que el Saldo comprobante ya muestra pagada se cierra sin recibo y no suena.', sel='[data-cqc="sc_autoclose"]', oscurecer=False)
    await g.paso('Tocá Guardar configuración', 'Tocá Guardar configuración. Desde ese momento suenan los avisos.', sel='[data-cqc-save]', oscurecer=False)
    await pg.click('[data-cqc-save]'); await pg.wait_for_timeout(2000)
    g.capitulo('cambio', 'Revisar un cambio de importe o vencimiento')
    await pg.evaluate('()=>window.scrollTo(0,0)'); await pg.wait_for_timeout(300)
    await g.paso('Cambios de cuota pendientes', 'Arriba aparecen los cambios que pidieron los comerciales: el importe vigente, el nuevo y la factura.', sel='#comMain h2:text("Cambios de cuota pendientes")', oscurecer=False)
    rev = pg.locator('#comMain article.cq-card', has_text='0020-00031501').locator('[data-adjust]')
    await g.paso('Tocá Revisar solicitud', 'Tocá Revisar solicitud en el cambio.', sel=rev)
    await rev.click(); await pg.wait_for_timeout(800)
    await g.paso('Revisá y aprobá', 'Revisá la factura, el importe vigente y el nuevo. Para aprobar, tocá Aprobar cambio. Para rechazar, escribí el motivo y tocá Rechazar.', sel='[data-do="APROBAR"]', oscurecer=False)
    await pg.click('[data-do="APROBAR"]'); await pg.wait_for_timeout(2000)
    await g.paso('Cuota actualizada', 'El cambio se aplica a la cuota y queda en Resoluciones de cuotas, con tu nombre. El comercial ve el nuevo importe.', sel=pg.locator('[data-cq-id="%s"]' % c1['id']), oscurecer=False)
    g.capitulo('entrega', 'Mercadería pendiente de entrega')
    rev = pg.locator('#comMain article.cq-card', has_text='Mercadería pendiente de entrega').locator('[data-adjust]')
    await g.paso('Revisá la espera de entrega', 'Si el comercial marcó Mercadería pendiente de entrega, tocá Revisar solicitud.', sel=rev)
    await rev.click(); await pg.wait_for_timeout(800)
    await g.paso('Aprobá la espera', 'Al aprobar, se pausan los avisos de esa cuota y se consulta la facturación cada 48 horas. El importe y el vencimiento no cambian.', sel='[data-do="APROBAR"]', oscurecer=False)
    await pg.click('[data-do="APROBAR"]'); await pg.wait_for_timeout(2000); await pg.evaluate('()=>window.scrollTo(0,0)'); await pg.wait_for_timeout(300)
    await g.paso('Avisos pausados', 'La cuota pasa a Mercadería pendiente de entrega, con la próxima consulta. Cuando los informes muestran la factura, termina la espera y vuelven los avisos. Si hace falta antes, tocá Reanudar avisos.', sel='[data-resume]', oscurecer=False)
    g.capitulo('directo', 'Cambio directo de Administración')
    btn = pg.locator('[data-cq-id="%s"] button' % c2['id'], has_text='Modificar importe o vencimiento')
    await g.paso('Modificá una cuota', 'Administración también puede cambiar una cuota directamente: tocá Modificar importe o vencimiento.', sel=btn)
    await btn.click(); await pg.wait_for_timeout(800)
    await pg.fill('[data-inv]', '0020-00031502'); await pg.fill('[data-due]', d(5)); await pg.wait_for_timeout(400)
    await g.paso('Aprobar y aplicar', 'Completá la factura y el nuevo importe o vencimiento, y tocá Aprobar y aplicar. Se aplica al instante y queda registrado.', sel='[data-do="SOLICITAR"]', oscurecer=False)
    await pg.click('[data-do="SOLICITAR"]'); await pg.wait_for_timeout(2000)
    g.capitulo('informe', 'Comportamiento de pago')
    await ir(pg, '#/autorizaciones?v=pagos'); await pg.wait_for_timeout(800)
    await g.paso('Abrí Comportamiento de pago', 'En Comportamiento de pago ves cuándo paga cada cliente: a término, con atraso o con prórroga. Se arma solo con las cuotas.', sel='#comNav .tab[data-tab="pagos"]')
    await g.paso('Indicadores del período', 'Elegí el período. Arriba están las cuotas vencidas, el porcentaje pagado a término, el atraso promedio y las prórrogas cumplidas.', sel='.cq-kpis', oscurecer=False)
    fila = pg.locator('[data-pg-cli]').first
    if await fila.count():
        await g.paso('Por cliente', 'En la tabla, tocá un cliente para ver sus atrasos cuota por cuota y sus últimos movimientos. Con Descargar para Excel te llevás la tabla.', sel=fila, oscurecer=False)
    g.guardar(['Administración'], 'Autorizaciones · Cuotas a cobrar y Comportamiento de pago', 'Título «Cuotas a cobrar» y «Configuración de cuotas a cobrar»')
    await ctx.close()

# ───────────────────────────── REVISIÓN COMERCIAL (Maxi) ─────────────────────────────
async def revision_on(pg):
    await pg.evaluate('(k)=>{const x=JSON.parse(localStorage.getItem(k)); Object.assign(x.com.settings,{review_enabled:true, review_user:"u-com-maxi"}); localStorage.setItem(k, JSON.stringify(x));}', KEY)

async def g_com_revision(b):
    ctx, pg = await nueva_pagina(b)
    await entrar(pg, 'gabriela@okdespacho.demo')
    await pg.evaluate('async()=>{await window.OKD_ONLINE.api.comSetUsd(1200)}')
    await revision_on(pg)
    await entrar(pg, 'comercial.montecaseros@okdespacho.demo')
    f1 = await crear(pg, 'FINANCIACION', 'TECNO', '27201', {'amount': 450000, 'installments': 3, 'frequency': 'SEMANAL', 'first_due': d(7)})
    f2 = await crear(pg, 'FINANCIACION', 'CUYO', '27202', {'amount': 380000, 'installments': 2, 'frequency': 'QUINCENAL', 'first_due': d(10)})
    f3 = await crear(pg, 'FINANCIACION', 'PEREZ', '27203', {'amount': 900000, 'installments': 1, 'first_due': d(20)})
    num = lambda rid: pg.evaluate('([k,id])=>JSON.parse(localStorage.getItem(k)).com.requests.find(x=>x.id===id).number', [KEY, rid])
    await entrar(pg, 'maxi@okdespacho.demo', '#/autorizaciones?v=gerencia', espera=3000); await poll(pg)
    g = Grabador(pg, 'com-revision', 'Revisión comercial: aprobar, devolver o rechazar', OUT); await g.ocultar()
    g.capitulo('llega', 'Llega una solicitud a revisión')
    if await pg.locator('#comAlarm [data-al-attend]').count():
        await g.paso('Suena la alarma de revisión', 'Cuando la revisión comercial está encendida, cada solicitud de financiación propia llega primero a vos, con una alarma roja que suena solo para el responsable.', sel='#comAlarm [data-al-attend]', oscurecer=False, centrar=False)
        await pg.locator('#comAlarm [data-al-attend]').first.click(); await pg.wait_for_timeout(1200)
    await sin_alarmas(pg); await recargar(pg); await ir(pg, '#/autorizaciones?v=gerencia', 2500)
    await g.paso('Abrí Revisión comercial', 'En Autorizaciones comerciales, abrí la pestaña Revisión comercial. Ahí están las solicitudes pendientes de tu revisión.', sel='#comNav .tab[data-tab="gerencia"]')
    await pg.click(f'[data-select="{f1}"]'); await pg.wait_for_timeout(1300)
    await g.paso('Elegí la solicitud', 'Tocá la solicitud para ver el detalle: cliente, importe en pesos y dólares, cuotas, KPI y cupo del mes.', sel=f'[data-select="{f1}"]')
    g.capitulo('aprobar', 'Aprobar y enviar a Administración')
    await g.paso('Tocá Aprobar y enviar a Administración', 'Si está bien, tocá Aprobar y enviar a Administración. Tu aprobación no autoriza la financiación: la decide Administración.', sel='[data-rv="APROBAR"]')
    await pg.click('[data-rv="APROBAR"]'); await pg.wait_for_selector('#rvGo', timeout=10000)
    if await pg.locator('#rvReason').count(): await pg.fill('#rvReason', 'Cliente con buen historial de pago.')
    await g.paso('Confirmá', 'Podés agregar un comentario para Administración. Tocá Confirmar.', sel='#rvGo', oscurecer=False)
    await pg.click('#rvGo'); await pg.wait_for_timeout(1800)
    await g.paso('Pasa a Administración', 'La solicitud sale de tu bandeja y pasa al aprobador de Administración, con su alarma. El Comercial la ve como Revisada, pendiente de Administración.', sel=pg.locator('#comMain h2', has_text='Bandeja de solicitudes'), oscurecer=False)
    g.capitulo('devolver', 'Devolver para modificar')
    await pg.click(f'[data-select="{f2}"]'); await pg.wait_for_timeout(1300)
    await g.paso('Tocá Devolver para modificar', 'Si hay que cambiar algo, abrí la solicitud y tocá Devolver para modificar.', sel='[data-rv="DEVOLVER"]')
    await pg.click('[data-rv="DEVOLVER"]'); await pg.wait_for_selector('#rvGo', timeout=10000)
    await pg.fill('#rvReason', 'Bajar el importe a 300.000 por el límite del cliente.'); await pg.wait_for_timeout(300)
    await g.paso('Explicá qué cambiar', 'Escribí qué tiene que corregir el Comercial. Es obligatorio. Tocá Confirmar.', sel='#rvReason', oscurecer=False)
    await pg.click('#rvGo'); await pg.wait_for_timeout(1800)
    g.capitulo('rechazar', 'Rechazar definitivamente')
    await pg.click(f'[data-select="{f3}"]'); await pg.wait_for_timeout(1300)
    await g.paso('Tocá Rechazar definitivamente', 'Si no corresponde, tocá Rechazar definitivamente, escribí el motivo y confirmá. No llega a Administración.', sel='[data-rv="RECHAZAR"]')
    g.capitulo('corregir', 'El Comercial corrige y reenvía')
    await entrar(pg, 'comercial.montecaseros@okdespacho.demo', '#/autorizaciones?v=comercial', espera=2500)
    await pg.click(f'#cRecent [data-select="{f2}"]'); await pg.wait_for_timeout(1300)
    await g.paso('Modificaciones solicitadas', 'El Comercial ve su solicitud como Modificaciones solicitadas, con tu pedido arriba.', sel='[data-rv-fix] .note', oscurecer=False)
    await pg.fill('#vAmount', '300000'); await pg.fill('#vComment', 'Importe corregido.'); await pg.wait_for_timeout(300)
    await g.paso('Corrige y reenvía', 'Corrige ahí mismo el importe o las cuotas y toca Reenviar a revisión. Vuelve a vos con el mismo número.', sel='#vSend', oscurecer=False)
    await pg.click('#vSend'); await pg.wait_for_timeout(1800)
    g.guardar(['Revisión comercial (Maxi)', 'Encargado comercial'], 'Autorizaciones · Revisión comercial', 'Pestaña «Revisión comercial»')
    await ctx.close()

# ───────────────────────────── PANEL GENERAL · novedades de configuración ─────────────────────────────
async def g_adm_config(b):
    ctx, pg = await nueva_pagina(b)
    await entrar(pg, 'gabriela@okdespacho.demo', '#/autorizaciones?v=general', espera=3000); await minimizar(pg)
    g = Grabador(pg, 'adm-configurar', 'Panel General: revisión comercial, horarios, cupo y dólar', OUT); await g.ocultar()
    g.capitulo('revision', 'Revisión comercial')
    await g.paso('Revisión comercial previa', 'En Panel General, bajá hasta Revisión comercial previa a Administración. Arranca apagada: las solicitudes van directo a Administración.', sel='[data-rv-panel]', oscurecer=False)
    await pg.evaluate('()=>{const c=document.querySelector("#rvOn"); c.checked=true; c.dispatchEvent(new Event("change",{bubbles:true}))}'); await pg.select_option('#rvUser', 'u-com-maxi'); await pg.wait_for_timeout(300)
    await g.paso('Encendé y elegí el responsable', 'Marcá la revisión como encendida y elegí al responsable. Las financiaciones propias le llegan primero a él. El e-cheq sigue directo a Administración.', sel='#rvUser', oscurecer=False)
    await g.paso('Ausencias', 'Si el responsable no está, marcalo Ausente, con fechas y motivo: mientras tanto las solicitudes van directo a Administración.', sel='#rvAbs', oscurecer=False)
    await pg.click('#rvSave'); await pg.wait_for_timeout(1600)
    await g.paso('Tocá Guardar', 'Tocá Guardar. El cambio queda registrado.', sel='#rvSave', oscurecer=False)
    g.capitulo('horarios', 'Horarios y reemplazos de aprobadores')
    card = pg.locator('[data-hu="u-wilfredo"]')
    await card.locator('[data-h="lv_in"]').fill('08:30'); await card.locator('[data-h="lv_out"]').fill('17:30'); await card.locator('[data-h="sa_in"]').fill('09:00'); await card.locator('[data-h="sa_out"]').fill('13:00')
    await card.locator('[data-hsub]').select_option('u-gabriela'); await pg.wait_for_timeout(300)
    await g.paso('Cargá el horario', 'En Horarios y reemplazos, cargá el horario de cada aprobador de lunes a viernes y del sábado. Vacío quiere decir que ese día no trabaja.', sel=card.locator('[data-h="lv_in"]'), oscurecer=False)
    await g.paso('Elegí el reemplazo', 'Elegí quién lo reemplaza fuera de su horario. Si llega una solicitud cuando no está y el reemplazo sí, va al reemplazo; cuando vuelve, lo pendiente vuelve a él.', sel=card.locator('[data-hsub]'), oscurecer=False)
    await card.locator('[data-hsave]').click(); await pg.wait_for_timeout(1600)
    await g.paso('Guardá el horario', 'Tocá Guardar horario. Con el casillero Activado arriba, se aplica a las solicitudes nuevas.', sel=pg.locator('[data-hu="u-wilfredo"] [data-hsave]'), oscurecer=False)
    g.capitulo('cupo', 'Cupo de financiación propia')
    await pg.fill('#qSales', '300.000.000'); await pg.fill('#qPct', '10'); await pg.wait_for_timeout(300)
    await g.paso('Cargá las ventas del mes anterior', 'En Cupo de financiación propia, escribí las ventas del mes anterior y el porcentaje para financiación propia.', sel='#qSales', oscurecer=False)
    await pg.click('#qSave'); await pg.wait_for_timeout(1800)
    await g.paso('Cupo del mes', 'Tocá Cargar cupo del mes. Cada financiación propia aprobada lo descuenta. Es informativo: no bloquea. Comercial y los aprobadores lo ven al cargar y al decidir.', sel='[data-quota-panel]', oscurecer=False)
    g.capitulo('usd', 'Tipo de cambio')
    await pg.fill('#fxRate', '1200'); await pg.wait_for_timeout(300)
    await g.paso('Cargá la cotización', 'En Tipo de cambio, escribí cuántos pesos vale un dólar y tocá Guardar cotización. Se usa para mostrar el equivalente en dólares de las solicitudes nuevas.', sel='#fxSave', oscurecer=False)
    await pg.click('#fxSave'); await pg.wait_for_timeout(1500)
    g.guardar(['Administración'], 'Autorizaciones · Panel General', 'Títulos «Revisión comercial previa a Administración», «Horarios y reemplazos», «Cupo de financiación propia» y «Tipo de cambio · USD»')
    await ctx.close()

# ───────────────────────────── PRE-APROBACIONES E-CHEQ ─────────────────────────────
def excel_valores(path):
    """«Valores en cartera» FICTICIO (bancos, emisores y recibos inventados)."""
    import openpyxl
    wb = openpyxl.Workbook(); ws = wb.active; n = [100]
    ws.append(['Fecha', 'Numero', 'Entidad', 'Monto', 'Fecha Cobro', 'Emitido', 'CUIT', 'Estado', 'Cliente', 'Recibo', 'Fecha', 'Caja', 'No a la orden', 'Electronico', 'Cruzado'])
    D = lambda k: HOY - datetime.timedelta(days=k)
    def row(cli, dias, monto, estado=None):
        n[0] += 1; ws.append([D(dias + 1), n[0], 'BANCO DE EJEMPLO S.A.', monto, D(dias - 40), 'EMISOR DE EJEMPLO', '20-11111111-2', estado, cli, 'REC [X] 0001-%08d' % n[0], D(dias), 'Caja ejemplo', 'No', 'Si', 'No'])
    row('TECNOLOGIA DEL NORTE S.A.', 40, 600000.0); row('TECNOLOGIA DEL NORTE S.A.', 20, 500000.0); row('TECNOLOGIA DEL NORTE S.A.', 5, 400000.0)
    row('COMERCIAL CUYO S.R.L.', 70, 300000.0); row('TECNICA INTEGRAL SAS', 10, 200000.0)
    for r in ws.iter_rows(min_row=2):
        for c in (r[0], r[4], r[10]): c.number_format = 'dd-mm-yyyy'
    wb.save(path)

async def g_preaprob(b):
    ctx, pg = await nueva_pagina(b); X = os.path.join(OUT, 'valores_en_cartera_ejemplo.xlsx'); excel_valores(X)
    ficha = lambda nombre: pg.locator('#paList [data-pa-id]').filter(has=pg.locator('h3', has_text=nombre))
    await entrar(pg, 'gabriela@okdespacho.demo', '#/autorizaciones?v=preaprob', espera=3000); await minimizar(pg)
    g = Grabador(pg, 'com-preaprob', 'Pre-aprobaciones de e-cheq: consultar y usar', OUT); await g.ocultar()
    g.capitulo('cargar', 'Cargar los valores en cartera (Administración)')
    await g.paso('Abrí Pre-aprobaciones', 'En Autorizaciones comerciales, abrí Pre-aprobaciones. Cada cliente tiene una ficha con su promedio de e-cheq y hasta cuánto se acepta sin pedir autorización.', sel='#comNav .tab[data-tab="preaprob"]')
    await g.paso('Importá los valores en cartera', 'Administración toca Importar valores en cartera y elige el Excel de Cianbox. Solo cuentan los e-cheq; los rechazados no suman al promedio.', sel='label[for="paFile"]', oscurecer=False)
    await pg.set_input_files('#paFile', X); await pg.wait_for_selector('[data-pa-preview]', timeout=15000); await pg.wait_for_timeout(500)
    await g.paso('Revisá y confirmá', 'Antes de guardar ves cuántos valores se toman de cada cliente. Tocá Confirmar importación.', sel='#paImpOk', oscurecer=False)
    await pg.click('#paImpOk'); await pg.wait_for_timeout(1500)
    await g.paso('Margen', 'Con Configurar margen, Administración define cuánto por encima del promedio se acepta. En el ejemplo, 20 por ciento.', sel='#paMargin', oscurecer=False)
    g.capitulo('consultar', 'Consultar un cliente')
    await entrar(pg, 'comercial.montecaseros@okdespacho.demo', '#/autorizaciones?v=preaprob', espera=3000)
    await g.paso('Leé el aviso', 'Solo se aceptan e-cheq emitidos por los CUIT aprobados del cliente. Si es de un tercero, siempre hay que pedir autorización.', sel='[data-pa-aviso]', oscurecer=False)
    c = ficha('TECNOLOGIA DEL NORTE')
    await g.paso('Mirá la ficha', 'Cada ficha muestra la vigencia, el promedio de los últimos 60 días, la cantidad de e-cheq y el máximo aceptado. Aprobado en verde; Consultar si no tiene pre-aprobación vigente.', sel=c, oscurecer=False)
    await c.locator('summary').click(); await pg.wait_for_selector('[data-sim-monto]', timeout=10000); await pg.wait_for_timeout(500)
    await c.locator('[data-sim-own]').click(); await c.locator('[data-sim-monto]').fill('580000'); await pg.wait_for_timeout(400)
    await g.paso('Simulá el importe', 'Desplegá la ficha, elegí el CUIT del emisor y escribí el importe del e-cheq. Al instante dice si se acepta o si requiere autorización.', sel=c.locator('[data-sim-res]'), oscurecer=False)
    g.capitulo('usar', 'Registrar el uso o pedir autorización')
    await c.locator('[data-sim-use]').click(); await pg.wait_for_timeout(400)
    await c.locator('[data-sim-due]').fill(d(15)); await c.locator('[data-sim-order]').fill('27301'); await pg.wait_for_timeout(300)
    await g.paso('Registrá el uso', 'Si se acepta, tocá Registrar uso, completá el vencimiento y el pedido, y enviá. Queda registrado sin cambiar la vigencia.', sel=c.locator('[data-sim-send]'), oscurecer=False)
    await c.locator('[data-sim-send]').click(); await pg.wait_for_timeout(1500)
    await c.locator('[data-sim-cuit]').fill('20111111112'); await c.locator('[data-sim-monto]').fill('100000'); await pg.wait_for_timeout(400)
    await g.paso('Tercero o excedido', 'Si el emisor es un tercero o el importe supera el máximo, dice Requiere autorización.', sel=c.locator('[data-sim-res]'), oscurecer=False)
    await c.locator('[data-sim-ask]').click(); await pg.wait_for_timeout(500); await c.locator('[data-sim-due]').fill(d(20)); await c.locator('[data-sim-obs]').fill('Cheque de un socio del cliente.'); await pg.wait_for_timeout(300)
    await g.paso('Solicitá autorización', 'Tocá Solicitar autorización: se arma la solicitud de e-cheq con los datos precargados. Completá el vencimiento y enviá. Va directo a Administración.', sel=c.locator('[data-sim-send]'), oscurecer=False)
    await c.locator('[data-sim-send]').click(); await pg.wait_for_timeout(1500)
    g.guardar(['Comercial', 'Operario Depósito', 'Administración'], 'Autorizaciones · Pre-aprobaciones', 'Título «Pre-aprobaciones»')
    await ctx.close()

# ───────────────────────────── DEPÓSITO · importe a cobrar sin saldo en el informe ─────────────────────────────
DATOS = '/tmp/instr_datos'; DATOS2 = '/tmp/instr_datos_sin_saldo'
FILES = ['informe_pedidos.xlsx', 'saldo_comprobante.xlsx', 'saldo_cuenta_corriente.xlsx']
def datos_sin_saldo():
    """Los informes ficticios de tools/instructivos/datos.py, sin la factura de MERCERIA ROSITA en «Saldo comprobante»."""
    import openpyxl, shutil
    os.makedirs(DATOS2, exist_ok=True)
    for f in FILES: shutil.copy(os.path.join(DATOS, f), os.path.join(DATOS2, f))
    wb = openpyxl.load_workbook(os.path.join(DATOS2, 'saldo_comprobante.xlsx')); ws = wb.active
    for r in range(ws.max_row, 1, -1):
        if ws.cell(r, 1).value == 'MERCERIA ROSITA': ws.delete_rows(r)
    wb.save(os.path.join(DATOS2, 'saldo_comprobante.xlsx'))

async def g_dep_revisar(b):
    datos_sin_saldo()
    ctx, pg = await nueva_pagina(b)
    await entrar(pg, 'operario@okdespacho.demo', '#/despacho', espera=1800)
    await pg.set_input_files('.file[data-kind="pedidos"] input', [os.path.join(DATOS2, f) for f in FILES])
    for _ in range(150):
        await pg.wait_for_timeout(300)
        if await pg.evaluate('()=>typeof OrderIndex!=="undefined" && OrderIndex.size()>0 && !!(RouteStore.data.sc && RouteStore.data.cc)'): break
    await pg.wait_for_timeout(1500)
    await pg.locator('#carriers label, #carriers .carrier, #carriers button', has_text='TRANSPORTE INTERNO').first.click(); await pg.wait_for_timeout(600)
    fila = '#operario tr.main-row:has(input[data-f="mainOrder"][value="30132"])'
    g = Grabador(pg, 'dep-revisar-importe', 'Cargar el importe a cobrar cuando el informe no lo trae', OUT)
    g.capitulo('detectar', 'Detectar la parada sin saldo')
    await pg.fill('#ids', '30132'); await pg.click('#btnSearch'); await pg.wait_for_timeout(2800)
    await g.paso('Agregá el pedido como siempre', 'Escribí el pedido y tocá Buscar y agregar. Si su factura no está en el informe Saldo comprobante, la parada queda con el total a cobrar PENDIENTE.', sel=fila)
    await g.paso('Casos para revisar', 'Arriba, Casos para revisar suma esa parada: queda pendiente hasta que cargues el importe.', sel='#cards', oscurecer=False)
    g.capitulo('cargar', 'Cargar el importe a cobrar')
    await g.paso('Tocá el estado de la fila', 'Tocá el estado de la fila, en la columna Estado, para abrir el detalle.', sel=fila + ' button[data-act="detail"]')
    await pg.click(fila + ' button[data-act="detail"]'); await pg.wait_for_timeout(1200)
    await g.paso('Revisá el importe a cobrar', 'El detalle avisa que la factura no está en el Saldo comprobante. Pasa lo mismo con una refacturación pendiente. El importe nunca se toma del informe de Pedidos: lo cargás vos.', sel='#operario tr.detail .dfix')
    await pg.fill('#operario tr.detail [data-damt]', '18500'); await pg.wait_for_timeout(300)
    await g.paso('Escribí el importe de mercadería', 'En Importe de mercadería, escribí lo que el chofer tiene que cobrar. Vacío no es cero: si no hay que cobrar nada, escribí 0.', sel='#operario tr.detail [data-damt]', oscurecer=False)
    await pg.click('#operario tr.detail [data-act="dsave"]'); await pg.wait_for_timeout(3000)
    if await pg.locator('#operario tr.detail').count() > 1:   # al guardar, el detalle queda repetido en pantalla: se cierra la copia (como haría la persona)
        await pg.click(fila + ' button[data-act="detail"]'); await pg.wait_for_timeout(1000)
        if not await pg.locator('#operario tr.detail').count(): await pg.click(fila + ' button[data-act="detail"]'); await pg.wait_for_timeout(1500)
    await g.paso('Tocá Guardar importe', 'Tocá Guardar importe. La parada queda con Importe guardado por Despacho y el total a cobrar se actualiza.', sel='#operario tr.detail .dfix', oscurecer=False)
    await g.paso('Comprobá el total', 'Arriba, el total a cobrar ya incluye el importe que guardaste.', sel='#cards', oscurecer=False)
    await pg.locator('#operario button:text-matches("PUBLICAR HOJA|DESPACHAR E IMPRIMIR", "i")').first.click(); await pg.wait_for_selector('#publishModal', timeout=15000); await pg.wait_for_timeout(2500)
    await g.paso('Ya se puede publicar', 'Al publicar, el resumen dice que se puede publicar: la parada sale con el importe que cargaste. Mientras el importe esté vacío, la parada queda pendiente.', sel='#pubGo', oscurecer=False, centrar=False)
    g.guardar(['Operario Depósito', 'Superior Despacho', 'Administración'], 'Despacho · Constructor', 'Detalle de la parada («Revisá el importe a cobrar»)')
    await ctx.close()

async def main():
    srv = dp.serve()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(args=['--lang=es'], env={**os.environ, 'LANGUAGE': 'es_AR', 'LANG': 'es_AR.UTF-8'})
            for iid, fn in [('com-cuotas', g_com_cuotas), ('adm-cuotas', g_adm_cuotas), ('com-revision', g_com_revision), ('adm-configurar', g_adm_config), ('com-preaprob', g_preaprob), ('dep-revisar-importe', g_dep_revisar)]:
                if SOLO and iid not in SOLO: continue
                await fn(b)
            await b.close()
    finally: srv.terminate()
asyncio.run(main())
