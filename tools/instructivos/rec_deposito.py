"""Instructivos de DEPÓSITO grabados en la demo. Uso: python3 tools/instructivos/rec_deposito.py <dist-demo> <salida> [ids...]"""
import asyncio, os, sys, re, base64, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from grabador import Grabador, ROOT, VW as W, VH as H
import run_driver_perfiles as dp
from playwright.async_api import async_playwright
DIST, OUT = sys.argv[1], sys.argv[2]; SOLO = sys.argv[3:]
DATOS = '/tmp/instr_datos'; dp.DIST = DIST; dp.PORT = 4611
FILES = ['informe_pedidos.xlsx', 'saldo_comprobante.xlsx', 'saldo_cuenta_corriente.xlsx']
KEY = 'okd_online_demo_v2'

async def nueva(b, email='operario@okdespacho.demo'):
    ctx = await b.new_context(viewport={'width': W, 'height': H}, locale='es-AR', timezone_id='America/Argentina/Mendoza', accept_downloads=True)
    pg = await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto(f'http://127.0.0.1:{dp.PORT}/'); await pg.evaluate('()=>{localStorage.clear(); sessionStorage.clear()}')
    await dp.login(pg, email); await pg.wait_for_timeout(1500)
    await pg.add_style_tag(content='#demoBanner{display:none!important}')
    return ctx, pg
async def constructor(pg):
    await pg.evaluate('()=>{location.hash="#/despacho"}'); await pg.wait_for_timeout(1500)
    await pg.add_style_tag(content='#demoBanner{display:none!important}')
async def cargar(pg):
    await pg.set_input_files('.file[data-kind="pedidos"] input', [os.path.join(DATOS, f) for f in FILES])
    for _ in range(150):
        await pg.wait_for_timeout(300)
        if await pg.evaluate('()=>typeof OrderIndex!=="undefined" && OrderIndex.size()>0 && !!(RouteStore.data.sc && RouteStore.data.cc)'): break
    await pg.wait_for_timeout(1500)
async def transportista(pg, nombre):
    await pg.locator('#carriers label, #carriers .carrier, #carriers button', has_text=nombre).first.click(); await pg.wait_for_timeout(600)
async def pedidos(pg, ids):
    await pg.fill('#ids', ids); await pg.click('#btnSearch'); await pg.wait_for_timeout(2500)
def fila(orden): return f'#operario tr.main-row:has(input[data-f="mainOrder"][value="{orden}"])'
async def marca(pg, orden, campo, valor):
    await pg.select_option(fila(orden) + f' select[data-f="{campo}"]', valor); await pg.wait_for_timeout(700)

def cuadro_pdf(pdf, importes, out):
    """Primera página del PDF en un cuadro 1280x800 con los importes de cobranza recuadrados en cian."""
    import pdfplumber
    from PIL import Image, ImageDraw
    from grabador import W as FW, H as FH
    with pdfplumber.open(pdf) as d:
        p = d.pages[0]; im = p.to_image(resolution=150).original.convert('RGB'); k = 150 / 72
        ws = p.extract_words(); hx = {w['text']: w['x0'] for w in ws if w['text'] in ('MONTO', 'MODO')}
        x0, x1 = hx.get('MONTO', 0) - 4, hx.get('MODO', 1e9) - 4     # solo la columna MONTO (y el total)
        cajas = [w for w in ws if any(w['text'] == i for i in importes) and (x0 <= w['x0'] < x1 or w['text'] == importes[-1])]
    dr = ImageDraw.Draw(im)
    for w in cajas: dr.rounded_rectangle([w['x0']*k-6, w['top']*k-5, w['x1']*k+6, w['bottom']*k+5], radius=8, outline=(5, 204, 218), width=5)
    esc = min(FW / im.width, FH / im.height) if im.width > FW else FH / im.height
    if im.width * esc > FW: esc = FW / im.width
    im = im.resize((int(im.width * esc), int(im.height * esc)), Image.LANCZOS)
    if im.height > FH: im = im.crop((0, 0, im.width, FH))
    fondo = Image.new('RGB', (FW, FH), (60, 72, 78)); fondo.paste(im, ((FW - im.width) // 2, 0)); fondo.save(out)
    print('  PDF:', [w['text'] for w in cajas]); return out

async def g_cargar(b):
    ctx, pg = await nueva(b); await constructor(pg)
    g = Grabador(pg, 'dep-cargar-informes', 'Cargar los informes de Cianbox', OUT)
    g.capitulo('cargar', 'Cargar los informes')
    await g.paso('Abrí Despacho', 'En el menú, tocá Despacho. Arriba a la izquierda está el paso 1, Archivos.', sel='#operario h2:has(.n:text-is("1"))')
    await g.paso('Tené los tres informes', 'Necesitás tres informes de Cianbox del día: Informe pedidos, Saldo comprobante y Saldo cuenta corriente.', sel='#files')
    await pg.set_input_files('.file[data-kind="pedidos"] input', [os.path.join(DATOS, f) for f in FILES])
    await g.paso('Soltá los archivos', 'Arrastrá los tres archivos juntos sobre cualquier recuadro, o tocá un recuadro y elegilos. La app reconoce cada uno por sus columnas.', sel='.file[data-kind="pedidos"]', espera=300)
    for _ in range(150):
        await pg.wait_for_timeout(300)
        if await pg.evaluate('()=>typeof OrderIndex!=="undefined" && OrderIndex.size()>0 && !!(RouteStore.data.sc && RouteStore.data.cc)'): break
    await pg.wait_for_timeout(1800)
    g.capitulo('comprobar', 'Comprobar que la carga terminó bien')
    await g.paso('Revisá los tres recuadros', 'La carga terminó bien cuando los tres recuadros quedan en verde, con la fecha, la hora y la cantidad de filas de cada informe.', sel='#files')
    await g.paso('Mirá los transportistas', 'En el paso 2 aparece cuántos pedidos tiene cada transportista. Si ves los números, el informe de pedidos se leyó completo.', sel='#carriers')
    await g.paso('Confirmá el estado', 'Abajo, las barras de configuración y de financiación propia tienen que decir OK. Si alguna dice otra cosa, volvé a cargar los informes.', sel='#cfgSync:not([hidden]), #finSync:not([hidden])')
    g.guardar(['Operario Depósito', 'Superior Despacho', 'Administración'], 'Despacho · Constructor', 'Paso 1 «Archivos»')
    await ctx.close()

async def g_armar(b):
    ctx, pg = await nueva(b); await constructor(pg); await cargar(pg)
    g = Grabador(pg, 'dep-armar-hoja', 'Armar la hoja de ruta', OUT)
    g.capitulo('transportista', 'Elegir el transportista')
    await g.paso('Elegí el transportista', 'En el paso 2, tocá el transportista del reparto. En este ejemplo, Vasca.', sel='#carriers')
    await transportista(pg, 'VASCA')
    await g.paso('Quedó elegido', 'El transportista elegido queda marcado. Si el reparto lleva más de uno, podés marcar varios.', sel='#carriers')
    g.capitulo('pedidos', 'Ingresar varios pedidos')
    await pg.fill('#ids', '30101 30102 30103 30104')
    await g.paso('Escribí los pedidos', 'En el paso 3, escribí los números de pedido separados por espacio, coma o uno por línea. No hace falta escribir el pedido de envío: se suma solo.', voz='En el paso tres, escribí los números de pedido, separados por espacio, coma, o uno por línea. No hace falta escribir el pedido de envío: se suma solo.', sel='#ids')
    await g.paso('Tocá Buscar y agregar', 'Tocá Buscar y agregar. Cada pedido se transforma en una parada de la hoja.', sel='#btnSearch')
    await pg.click('#btnSearch'); await pg.wait_for_timeout(2800)
    await g.paso('Revisá las paradas', 'Cada fila es una parada: fecha, pedido, factura, cliente, domicilio, monto y modo de pago. El envío aparece junto a su pedido.', sel='#operario .sheethead ~ * table, #operario table.sheet, #operario table')
    g.capitulo('cobranza', 'Mercadería y envío: qué se cobra')
    await g.paso('Marcá por separado', 'En la columna Cobrado, la mercadería y el envío se indican por separado. Sí quiere decir que ya está cobrado; No, que el chofer lo tiene que cobrar.', voz='En la columna Cobrado, la mercadería y el envío se indican por separado. Sí quiere decir que ya está cobrado. No, que el chofer lo tiene que cobrar.', sel=fila('30101') + ' td.adm')
    await marca(pg, '30101', 'cobradoMain', 'Sí'); await marca(pg, '30101', 'cobradoShip', 'No')
    await g.paso('Mercadería cobrada, envío pendiente', 'Ejemplo de $20.000 de mercadería y $4.000 de envío. Mercadería cobrada y envío pendiente: se cobran $4.000, solo el envío.', voz='Ejemplo de veinte mil pesos de mercadería y cuatro mil de envío. Mercadería cobrada y envío pendiente: se cobran cuatro mil pesos, solo el envío.', sel=fila('30101'), centrar=True)
    await marca(pg, '30102', 'cobradoMain', 'Sí'); await marca(pg, '30102', 'cobradoShip', 'Sí')
    await g.paso('Las dos cobradas', 'Mercadería cobrada y envío cobrado: la entrega sale con $0 a cobrar.', voz='Mercadería cobrada y envío cobrado: la entrega sale con cero pesos a cobrar.', sel=fila('30102'))
    await marca(pg, '30103', 'cobradoMain', 'No'); await marca(pg, '30103', 'cobradoShip', 'Sí')
    await g.paso('Envío cobrado, mercadería a cobrar', 'Mercadería a cobrar y envío cobrado: se cobran $20.000, solo la mercadería.', voz='Mercadería a cobrar y envío cobrado: se cobran veinte mil pesos, solo la mercadería.', sel=fila('30103'))
    await marca(pg, '30104', 'cobradoMain', 'No'); await marca(pg, '30104', 'cobradoShip', 'No')
    await g.paso('Las dos a cobrar', 'Mercadería a cobrar y envío pendiente: se cobran $24.000.', voz='Mercadería a cobrar y envío pendiente: se cobran veinticuatro mil pesos.', sel=fila('30104'))
    g.capitulo('revisar-cobranza', 'Revisar una parada (cobranza)')
    await g.paso('Tocá el estado de la fila', 'Para revisar una parada, tocá el estado de la fila, en la columna Estado.', sel=fila('30104') + ' button[data-act="detail"]')
    await pg.click(fila('30104') + ' button[data-act="detail"]'); await pg.wait_for_timeout(1200)
    await g.paso('Revisá el cálculo', 'Se abre el detalle: qué comprobantes se cobran, el saldo de la cuenta corriente y qué pasa con la entrega.', sel=f'#operario tr.detail .dsum')
    await g.paso('Respetá el piso exigible', 'Cuando la mercadería sale a cobrar, el importe nunca baja del piso exigible de la cuenta corriente. Si algo no cierra, la fila queda en Revisar.', sel=f'#operario tr.detail')
    await pg.click(fila('30104') + ' button[data-act="detail"]'); await pg.wait_for_timeout(800)
    g.capitulo('pdf', 'Resultado en el PDF')
    g._pg_pdf = True
    await g.paso('Revisá el total', 'Arriba de la hoja ves el total a cobrar: $48.000, la suma de las cuatro entregas.', voz='Arriba de la hoja ves el total a cobrar: cuarenta y ocho mil pesos, la suma de las cuatro entregas.', sel='#cards')
    boton = '#operario button:text-matches("DESPACHAR E IMPRIMIR|PUBLICAR HOJA", "i")'
    await g.paso('Tocá Despachar e imprimir', 'Cuando la hoja está lista, tocá Despachar e imprimir.', sel=boton)
    await pg.locator(boton).first.click(); await pg.wait_for_selector('#publishModal', timeout=15000); await pg.wait_for_timeout(2500)
    for _ in range(8):
        if not await pg.locator('#pubPend [data-pack]:not(:checked)').count(): break
        await pg.evaluate('()=>{const c=document.querySelector("#pubPend [data-pack]:not(:checked)"); if(c) c.click();}'); await pg.wait_for_timeout(2300)
    await g.paso('Confirmá', 'Se abre el resumen de la hoja. Revisalo y tocá el botón de arriba para confirmar.', sel='#pubGo', oscurecer=False)
    n0 = await pg.evaluate('()=>Object.keys((window.OKD_ONLINE.api.db||{}).pdfStore||{}).length')
    await pg.click('#pubGo')
    for _ in range(90):
        await pg.wait_for_timeout(500)
        if not await pg.locator('#publishModal').count() and await pg.evaluate('()=>Object.keys((window.OKD_ONLINE.api.db||{}).pdfStore||{}).length') > n0: break
    b64 = await pg.evaluate('()=>{const s=(window.OKD_ONLINE.api.db||{}).pdfStore||{}; const k=Object.keys(s); return k.length?s[k[k.length-1]]:null}')
    assert b64, 'no se generó el PDF de la hoja'
    pdf = os.path.join(g.out, 'hoja.pdf'); open(pdf, 'wb').write(base64.b64decode(b64))
    png = cuadro_pdf(pdf, ['4.000,00', '0,00', '20.000,00', '24.000,00', '48.000,00'], os.path.join(g.out, '_pdf.png'))
    g.paso_imagen('Mirá el PDF', 'En el PDF de la hoja, cada entrega muestra lo que el chofer tiene que cobrar: $4.000, $0, $20.000 y $24.000. Total, $48.000. Si la mercadería ya está cobrada, dice MERCADERÍA COBRADA.',
                  png, voz='En el PDF de la hoja, cada entrega muestra lo que el chofer tiene que cobrar: cuatro mil, cero, veinte mil y veinticuatro mil pesos. Total, cuarenta y ocho mil. Si la mercadería ya está cobrada, dice mercadería cobrada.', pausa=2.5)
    g.guardar(['Operario Depósito', 'Superior Despacho', 'Administración'], 'Despacho · Constructor', 'Título «Despacho» y pasos 2, 3 y 4; detalle de la parada («Revisar cobranza»)')
    await ctx.close()

async def g_borrador_publicar_pdf(b):
    """Tres instructivos en una misma sesión de la demo: corregir el borrador → publicar la hoja (transporte interno) → consultar el PDF."""
    ctx, pg = await nueva(b); await constructor(pg); await cargar(pg)
    await transportista(pg, 'TRANSPORTE INTERNO'); await pedidos(pg, '30131')
    await pg.evaluate('async()=>{ await RouteStore.flush(); }')
    await pg.evaluate('()=>{location.hash="#/dashboard"}'); await pg.wait_for_timeout(1200)
    # ── CORREGIR UN BORRADOR
    g = Grabador(pg, 'dep-corregir-borrador', 'Corregir un borrador', OUT)
    g.capitulo('abrir', 'Abrir el borrador')
    await pg.evaluate('()=>{location.hash="#/borradores"}'); await pg.wait_for_timeout(1800); await g.ocultar()
    await g.paso('Abrí Borradores de despacho', 'En el menú, tocá Borradores de despacho. Ves las hojas que todavía no se publicaron, con su transportista y sus pedidos.', sel='a[data-nav="#/borradores"]')
    await g.paso('Tocá Abrir borrador', 'Buscá la hoja en la lista y tocá Abrir borrador.', sel='#usersPanel [data-open]')
    await pg.locator('#usersPanel [data-open]').first.click(); await pg.wait_for_timeout(2500); await g.ocultar()
    await g.paso('Se abre en Despacho', 'La hoja se abre en Despacho, con todas sus paradas tal como quedaron.', sel='#tablewrap', centrar=False)
    g.capitulo('corregir', 'Corregir y completar')
    dom = fila('30131') + ' [data-f="domicilio"]'
    await pg.fill(dom, 'Colón 230, piso 1, Las Heras'); await pg.locator(dom).blur(); await pg.wait_for_timeout(900)
    await g.paso('Corregí el dato', 'Tocá el campo que está mal y escribí el dato correcto. En el ejemplo, el domicilio del cliente.', sel=dom)
    await pg.fill('#ids', '30132')
    await g.paso('Agregá el pedido que faltó', 'Si faltó un pedido, escribilo en el paso 3 y tocá Buscar y agregar. Se suma como una parada más.', sel='#ids')
    await pg.click('#btnSearch'); await pg.wait_for_timeout(2500)
    await g.paso('Revisá la parada nueva', 'La parada nueva aparece en la tabla, con su cliente, su domicilio y su monto.', sel=fila('30132'))
    await g.paso('Mirá el estado', 'Si una fila dice Revisar, tocá el estado para ver el motivo y corregí lo que haga falta.', sel=fila('30131') + ' button[data-act="detail"]')
    await pg.click(fila('30131') + ' button[data-act="detail"]'); await pg.wait_for_timeout(1200)
    await g.paso('Leé el motivo', 'El detalle muestra el cálculo de la parada. El motivo del aviso está en la lista amarilla, arriba de la hoja: el estado del pedido no indica transportista y se asignó el elegido, que es el correcto.', sel='#operario tr.detail .dsum')
    await pg.click(fila('30131') + ' button[data-act="detail"]'); await pg.wait_for_timeout(700)
    await pg.evaluate('async()=>{ await RouteStore.flush(); }')
    g.capitulo('guardar', 'Se guarda solo')
    await g.paso('No hace falta guardar', 'Cada cambio se guarda solo en el borrador. Podés cerrar y seguir más tarde desde Borradores de despacho.', sel='#tablewrap', centrar=False, oscurecer=False)
    g.guardar(['Operario Depósito', 'Superior Despacho', 'Administración'], 'Borradores de despacho', 'Título «Borradores»')
    # ── PUBLICAR LA HOJA (transporte interno)
    g = Grabador(pg, 'dep-publicar', 'Publicar la hoja (transporte interno)', OUT)
    g.capitulo('publicar', 'Publicar la hoja')
    boton = '#operario button:text-matches("PUBLICAR HOJA", "i")'
    await g.paso('Tocá Publicar hoja', 'Con todas las filas en Listo, tocá Publicar hoja.', sel=boton)
    await pg.locator(boton).first.click(); await pg.wait_for_selector('#publishModal', timeout=15000); await pg.wait_for_timeout(2500)
    if await pg.locator('#pubPend [data-pack]').count():
        await g.paso('Confirmá los avisos', 'Si la ventana muestra avisos para revisar, leelos y marcá Revisado en cada uno.', sel='#pubPend', oscurecer=False)
    for _ in range(8):
        if not await pg.locator('#pubPend [data-pack]:not(:checked)').count(): break
        await pg.evaluate('()=>{const c=document.querySelector("#pubPend [data-pack]:not(:checked)"); if(c) c.click();}'); await pg.wait_for_timeout(2300)
    if await pg.locator('#pubResp').count(): await g.paso('Elegí el responsable', 'Elegí quién lleva la hoja.', sel='#pubResp', oscurecer=False)
    if await pg.locator('#pubVeh').count(): await g.paso('Elegí el vehículo', 'Elegí el vehículo. Es obligatorio para el transporte interno.', sel='#pubVeh', oscurecer=False)
    await g.paso('Revisá el resumen', 'Revisá el recuadro de estado: con Listo, o Listo con advertencias, se puede publicar. Abajo están las paradas; los bultos son opcionales.', sel='#publishModal .body', oscurecer=False)
    await g.paso('Confirmá', 'Tocá Publicar hoja, arriba o al pie de la ventana. Tocalo una sola vez.', sel='#pubGo', oscurecer=False)
    n0 = await pg.evaluate('()=>((window.OKD_ONLINE.api.db||{}).routes2||[]).length')
    await pg.click('#pubGo')
    for _ in range(90):
        await pg.wait_for_timeout(500)
        if not await pg.locator('#publishModal').count() and await pg.evaluate('()=>((window.OKD_ONLINE.api.db||{}).routes2||[]).length') > n0: break
    await pg.wait_for_timeout(1200); await g.ocultar()
    num = await pg.evaluate('()=>{const r=(window.OKD_ONLINE.api.db||{}).routes2||[]; return r.length? (r[r.length-1].number||r[r.length-1].sheet_number||""):""}')
    print('  hoja publicada (demo):', num)
    g.capitulo('listo', 'Cómo saber que salió bien')
    await g.paso('La hoja quedó publicada', 'Salió bien cuando el botón dice Publicada con el número de hoja y abajo aparece Hoja publicada y PDF generado. El transportista ya la ve en su celular.', sel='#operario .sheethead', centrar=False, oscurecer=False)
    g.guardar(['Operario Depósito', 'Superior Despacho', 'Administración'], 'Despacho · ventana «Publicar hoja»', 'Encabezado de la ventana «PUBLICAR HOJA»')
    # ── CONSULTAR EL PDF
    g = Grabador(pg, 'dep-consultar-pdf', 'Consultar una hoja y su PDF', OUT)
    g.capitulo('buscar', 'Buscar la hoja')
    await pg.evaluate('()=>{location.hash="#/historial"}'); await pg.wait_for_timeout(1800); await g.ocultar()
    await g.paso('Abrí Hojas publicadas', 'En el menú, tocá Hojas publicadas.', sel='a[data-nav="#/historial"]')
    if num: await pg.fill('#hfNumber', str(num))
    await g.paso('Buscá por número', 'Escribí el número de hoja, o usá los filtros de fecha y transportista, y tocá Buscar.', sel='#hfNumber')
    await pg.click('#hfGo'); await pg.wait_for_timeout(1000)
    await g.paso('Tocá Ver', 'En la fila de la hoja, tocá Ver.', sel='#hList [data-view]')
    await pg.locator('#hList [data-view]').first.click(); await pg.wait_for_timeout(2000); await g.ocultar()
    g.capitulo('pdf', 'Ver y descargar el PDF')
    await g.paso('Abrí el detalle completo', 'Abajo, tocá Acciones y detalle completo.', sel='#vhFullSec > summary')
    await pg.click('#vhFullSec > summary'); await pg.wait_for_timeout(900)
    await g.paso('Descargá el PDF', 'Tocá el PDF de la hoja. Es el mismo que se imprimió al publicar, con los mismos importes.', sel='#hPdfs [data-pdf]')
    g.guardar(['Operario Depósito', 'Superior Despacho', 'Administración'], 'Hojas publicadas', 'Título «Hojas publicadas»')
    await ctx.close()

async def main():
    srv = dp.serve()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(args=['--lang=es'], env={**os.environ, 'LANGUAGE': 'es_AR', 'LANG': 'es_AR.UTF-8'})   # fechas dd/mm/aaaa como en Argentina
            for name, fn in [('dep-cargar-informes', g_cargar), ('dep-armar-hoja', g_armar), ('dep-borrador', g_borrador_publicar_pdf)]:
                if SOLO and name not in SOLO: continue
                await fn(b)
            await b.close()
    finally: srv.terminate()
asyncio.run(main())
