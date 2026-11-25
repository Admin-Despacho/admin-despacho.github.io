"""E2E (demo, navegador REAL, vista MÓVIL) · cliente identificado por DNI en Autorizaciones comerciales (dato FICTICIO de la demo: PEREZ JUAN · DNI 30111222).
Buscar con puntos → elegir → el documento se muestra «DNI 30111222» → enviar la solicitud → recargar y volver a abrirla: conserva DNI, sin CUIT inventado."""
import asyncio, os, sys, traceback
sys.path.insert(0, os.path.dirname(__file__))
import run_driver_perfiles as dp
from playwright.async_api import async_playwright
R = []; EXPECTED = 2
DIST = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', '..', 'dist-demo'); dp.DIST = DIST; dp.PORT = 4560
OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp/okd_com_dni'
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:400])); print('..', ' | '.join(R[-1]), flush=True)
AR = '(n)=>{const t=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Argentina/Mendoza"}).format(new Date()); const d=new Date(t+"T12:00:00Z"); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10)}'
async def main():
    os.makedirs(OUT, exist_ok=True); srv = dp.serve()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
            try:
                pg = await (await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)).new_page()
                await pg.goto(f'http://127.0.0.1:{dp.PORT}/'); await pg.evaluate('()=>localStorage.clear()')
                await dp.login(pg, 'comercial.montecaseros@okdespacho.demo'); await pg.wait_for_selector('#cSearch', timeout=20000)
                await pg.fill('#cSearch', '30.111.222'); await pg.wait_for_timeout(900)
                sug = await pg.evaluate('()=>[...document.querySelectorAll("#cSugg button")].map(b=>({t:b.innerText.replace(/\\s+/g," "),dis:b.disabled}))')
                await pg.locator('#cSugg button', has_text='PEREZ JUAN').first.click(); await pg.wait_for_timeout(700)
                campo = await pg.input_value('#cCuit'); rotulo = await pg.evaluate('()=>document.getElementById("cCuit").closest(".field").querySelector("span").innerText')
                await pg.screenshot(path=os.path.join(OUT, 'cliente_dni_movil.png'), full_page=True)
                res('DNI-E01 [móvil] buscar «30.111.222» sugiere el cliente como «DNI 30111222»; al elegirlo el documento se muestra «DNI 30111222» (no «Sin CUIT»), rótulo «CUIT O DNI DEL CLIENTE»',
                    any('DNI 30111222' in s['t'] and not s['dis'] for s in sug) and campo == 'DNI 30111222' and rotulo == 'CUIT O DNI DEL CLIENTE', {'sugerencias': sug[:2], 'campo': campo, 'rotulo': rotulo})
                await pg.fill('#cAmount', '150000'); await pg.fill('#cFirst', await pg.evaluate(AR, 7)); await pg.wait_for_timeout(300)
                await pg.click('#cSend'); await pg.wait_for_timeout(1500)
                await pg.reload(); await pg.wait_for_timeout(1500)
                g = await pg.evaluate('''()=>{const d=JSON.parse(localStorage.getItem("okd_online_demo_v2")); const q=(d.com&&d.com.requests||[]).find(x=>x.client&&x.client.razon_social==="PEREZ JUAN"); return q?{status:q.status, doc_type:q.client.doc_type, doc_number:q.client.doc_number, cuit:q.client.cuit}:null}''')
                res('DNI-E02 [móvil] se envía la solicitud SIN CUIT y, al recargar y volver a abrirla, conserva DNI 30111222 (cuit vacío: nada inventado)',
                    g and g['status'] == 'PENDIENTE' and g['doc_type'] == 'DNI' and g['doc_number'] == '30111222' and not g['cuit'], g)
            finally: await b.close()
    finally: srv.terminate()
    print('TOTAL', sum(1 for r in R if r[1] == 'PASS'), 'PASS /', sum(1 for r in R if r[1] == 'FAIL'), 'FAIL · esperados', EXPECTED)
    return R
if __name__ == '__main__':
    try: rr = asyncio.run(main())
    except Exception as e: traceback.print_exc(); print('ERROR:', repr(e)); sys.exit(2)
    if len(rr) != EXPECTED: print('ERROR: se ejecutaron %d de %d' % (len(rr), EXPECTED)); sys.exit(2)
    sys.exit(1 if any(r[1] != 'PASS' for r in rr) else 0)
