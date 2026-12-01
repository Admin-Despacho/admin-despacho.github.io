"""Ayudas comunes de las pruebas de PUBLICAR EN UN CLIC (ingreso a la demo y carga de las planillas en el Constructor)."""
import os
PORT = 4599; FIX = os.environ.get('OKD_FIXTURES_UNCLIC', '/tmp/un_clic_fix'); KEY = 'okd_online_demo_v2'
FILES = ['informe_pedidos_un_clic.xlsx', 'saldo_comprobante_un_clic.xlsx', 'saldo_cuenta_corriente_un_clic.xlsx']
async def login(pg, email):
    await pg.goto(f'http://127.0.0.1:{PORT}/'); await pg.wait_for_load_state('networkidle'); await pg.wait_for_timeout(500)
    for _ in range(4):
        await pg.fill('#loginEmail', email); await pg.fill('#loginPass', 'demo')
        if await pg.input_value('#loginEmail') == email: break
        await pg.wait_for_timeout(300)
    await pg.click('#loginBtn'); await pg.wait_for_timeout(2500)
    if await pg.locator('#pinA').count() and await pg.is_visible('#pinA'): await pg.fill('#pinA', '123456'); await pg.fill('#pinB', '123456'); await pg.click('#pinGo'); await pg.wait_for_timeout(900)
    for _ in range(3):
        if await pg.locator('#pushLater').count() and await pg.is_visible('#pushLater'): await pg.click('#pushLater'); await pg.wait_for_timeout(300)
async def builder(pg):
    await pg.evaluate('()=>{location.hash="#/despacho"}'); await pg.wait_for_timeout(1800)
    if not await pg.evaluate('()=>typeof OrderIndex!=="undefined" && OrderIndex.size()>0 && !!(RouteStore.data.sc && RouteStore.data.cc)'):
        await pg.set_input_files('.file[data-kind="pedidos"] input', [os.path.join(FIX, f) for f in FILES])
        for _ in range(150):
            await pg.wait_for_timeout(300)
            if await pg.evaluate('()=>typeof OrderIndex!=="undefined" && OrderIndex.size()>0 && !!(RouteStore.data.sc && RouteStore.data.cc)'): break
        await pg.wait_for_timeout(1500)
