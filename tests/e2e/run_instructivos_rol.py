"""Instructivos y «⇄ Cambiar rol» (07/12/2026) · demo, datos y usuarios ficticios, sin servidor ni correos.
Depósito (con «Permitir asignación de hojas de ruta») → Cambiar rol → Transportista → volver a Depósito, en escritorio y a ancho de celular:
la ayuda desaparece en la vista Transportista, reaparece al volver y el borrador conserva lo escrito. Cristian Torres y el Transportista
Interno siguen sin botones. Uso: python3 tests/e2e/run_instructivos_rol.py <dist-demo> <salida>"""
import asyncio, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(ROOT, 'tools', 'instructivos'))
import run_driver_perfiles as dp
from servidor import servir
from playwright.async_api import async_playwright
DIST, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
PORT = 4640; dp.PORT = PORT; BASE = f'http://127.0.0.1:{PORT}/'; K = 'okd_online_demo_v2'
DATOS = '/tmp/instr_datos'; FILES = ['informe_pedidos.xlsx', 'saldo_comprobante.xlsx', 'saldo_cuenta_corriente.xlsx']
DOM = 'Colón 230, piso 1, depto B · prueba cambio de rol'
R = []
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:500])); print('..', ' | '.join(R[-1]), flush=True)
ESTADO = '''()=>({btn:[...document.querySelectorAll(".okd-help-btn")].filter(b=>b.getClientRects().length).length, total:document.querySelectorAll(".okd-help-btn").length,
  inst:!!window.__okdHelp, dlg:!!document.getElementById("okdHelp"), vista:(document.querySelector("[data-rolesw-now]")||{}).textContent||"", hash:location.hash})'''
def fila(o): return f'#operario tr.main-row:has(input[data-f="mainOrder"][value="{o}"])'

async def cambiar(pg, modo):
    up = await pg.evaluate('()=>{const u=document.getElementById("usersPanel"); return !!u && !u.hidden && !!u.querySelector("[data-rolesw-box]")}')
    await pg.locator(('#usersPanel:not([hidden]) ' if up else '') + '[data-rolesw-box]:visible [data-rolesw]').first.click(); await pg.wait_for_timeout(400)
    async with pg.expect_navigation(timeout=20000):
        await pg.locator(f'#roleswMenu [data-rolesw-go="{modo}"]').click()
    await pg.wait_for_timeout(3500)

async def recorrido(b, nombre, vp, mobile):
    o = dict(viewport={'width': vp[0], 'height': vp[1]}, locale='es-AR', timezone_id='America/Argentina/Mendoza')
    if mobile: o.update(is_mobile=True, has_touch=True, device_scale_factor=2.6, user_agent='Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36')
    ctx = await b.new_context(**o); pg = await ctx.new_page(); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    vids = []; pg.on('request', lambda r: vids.append(r.url) if '/instructivos/' in r.url else None)
    await pg.goto(BASE); await pg.evaluate('()=>{localStorage.clear(); sessionStorage.clear()}')
    await dp.login(pg, 'operario@okdespacho.demo'); await pg.wait_for_timeout(1200)
    # el Administrador le habilitó «Permitir asignación de hojas de ruta» (permiso por persona): aparece «⇄ Cambiar rol»
    await pg.evaluate('''(k)=>{const d=JSON.parse(localStorage.getItem(k)); const u=d.users.find(x=>x.email==="operario@okdespacho.demo");
        u.permission_overrides=Object.assign({}, u.permission_overrides||{}, {"routes.receive_internal":true}); localStorage.setItem(k, JSON.stringify(d));}''', K)
    await pg.reload(); await pg.wait_for_timeout(2500)
    await pg.evaluate('()=>{location.hash="#/despacho"}'); await pg.wait_for_timeout(1800)
    await pg.set_input_files('.file[data-kind="pedidos"] input', [os.path.join(DATOS, f) for f in FILES])
    for _ in range(150):
        await pg.wait_for_timeout(300)
        if await pg.evaluate('()=>typeof OrderIndex!=="undefined" && OrderIndex.size()>0 && !!(RouteStore.data.sc && RouteStore.data.cc)'): break
    await pg.locator('#carriers label, #carriers .carrier, #carriers button', has_text='TRANSPORTE INTERNO').first.click(); await pg.wait_for_timeout(500)
    await pg.fill('#ids', '30131 30132'); await pg.click('#btnSearch'); await pg.wait_for_timeout(2600)
    await pg.fill(fila('30131') + ' [data-f="domicilio"]', DOM); await pg.locator(fila('30131') + ' [data-f="domicilio"]').blur(); await pg.wait_for_timeout(900)
    a = await pg.evaluate(ESTADO)
    res(f'IR-01 {nombre} · Depósito: hay «Ver cómo se hace» y está el selector «⇄ Cambiar rol»', a['btn'] >= 4 and a['inst'] and 'Transportista' not in a['vista'], a)
    await pg.screenshot(path=os.path.join(OUT, f'{nombre}_1_deposito.png'))
    await cambiar(pg, 'TRANSPORTISTA')
    t = await pg.evaluate(ESTADO); await pg.screenshot(path=os.path.join(OUT, f'{nombre}_2_transportista.png'))
    res(f'IR-02 {nombre} · vista Transportista: la ayuda desaparece (ningún botón, sin instalar, sin ventana)', t['total'] == 0 and not t['inst'] and not t['dlg'] and 'Transportista' in t['vista'], t)
    await cambiar(pg, 'PERFIL')
    if await pg.evaluate('()=>location.hash') != '#/despacho': await pg.evaluate('()=>{location.hash="#/despacho"}'); await pg.wait_for_timeout(2000)
    rows = await pg.evaluate('()=>RouteStore.rows.map(r=>String(r.mainOrder))')
    if '30131' not in rows:   # si no se reabre solo, se abre desde Borradores (como lo haría la persona)
        await pg.evaluate('()=>{location.hash="#/borradores"}'); await pg.wait_for_timeout(1800)
        await pg.locator('#usersPanel [data-open]').first.click(); await pg.wait_for_timeout(2500)
    v = await pg.evaluate(ESTADO)
    dom = await pg.locator(fila('30131') + ' [data-f="domicilio"]').input_value() if await pg.locator(fila('30131')).count() else None
    rows = await pg.evaluate('()=>RouteStore.rows.map(r=>String(r.mainOrder))')
    await pg.screenshot(path=os.path.join(OUT, f'{nombre}_3_vuelta.png'))
    res(f'IR-03 {nombre} · vuelta a Depósito: la ayuda reaparece', v['btn'] >= 4 and v['inst'] and 'Transportista' not in v['vista'], v)
    res(f'IR-04 {nombre} · el borrador conserva lo escrito (paradas y domicilio corregido)', dom == DOM and {'30131', '30132'} <= set(rows), [dom, rows])
    abre = await pg.locator('[data-help="dep-armar-hoja"]:not([data-chapter])').first.click() or await pg.wait_for_selector('#okdHelp[open]', timeout=5000)
    await pg.click('#okdHelp .okh-close'); await pg.wait_for_timeout(300)
    res(f'IR-05 {nombre} · el instructivo vuelve a abrir y cerrar; ningún video bajado salvo el del botón tocado', all('dep-armar-hoja' in u for u in vids), vids)
    await ctx.close()

async def main():
    srv = servir(DIST, PORT)
    async with async_playwright() as p:
        b = await p.chromium.launch()
        await recorrido(b, 'escritorio', (1366, 900), False)
        await recorrido(b, 'celular', (412, 915), True)
        for em in ['cristian@okdespacho.demo', 'gabriel@okdespacho.demo']:
            for nombre, vp, mob in [('escritorio', (1366, 900), False), ('celular', (412, 915), True)]:
                o = dict(viewport={'width': vp[0], 'height': vp[1]}, locale='es-AR')
                if mob: o.update(is_mobile=True, has_touch=True)
                ctx = await b.new_context(**o); pg = await ctx.new_page()
                await pg.goto(BASE); await pg.evaluate('()=>{localStorage.clear(); sessionStorage.clear()}'); await dp.login(pg, em); await pg.wait_for_timeout(2500)
                n = await pg.evaluate(ESTADO)
                res(f'IR-06 {em.split("@")[0]} ({nombre}): sin botones de ayuda', n['total'] == 0 and not n['inst'], n)
                await ctx.close()
        await b.close()
    srv.shutdown()
    ok = sum(1 for r in R if r[1] == 'PASS'); print(f'\nRESULTADO: {ok}/{len(R)} PASS')
    json.dump(R, open(os.path.join(OUT, 'resultados_rol.json'), 'w'), ensure_ascii=False, indent=1)
asyncio.run(main())
