"""ARRANQUE E INGRESO (10/12/2026) · build de PRODUCCIÓN con el servidor SIMULADO en el navegador (ninguna llamada sale a Supabase real).
Red con demoras y fallos controlados, en escritorio y a ancho de celular:
  I-01 credenciales rechazadas → motivo real y INGRESAR habilitado        I-02 conexión cortada al ingresar → «sin conexión» (no «contraseña incorrecta»)
  I-03 servidor caído (503) → motivo y INGRESAR habilitado                  I-04 perfil que tarda 26 s → aviso «sigue cargando · etapa: perfil y permisos»
       y la app CONTINÚA SOLA (el aviso desaparece al abrir la pantalla)   I-05 perfil que falla → motivo + REINTENTAR (no vuelve al login en silencio)
  I-06 archivo del programa de una versión anterior que falta → motivo + ACTUALIZAR APLICACIÓN
  I-07 un aviso de un temporizador anterior no tapa una pantalla que ya abrió
Uso: run_arranque_ingreso.py <dist-produccion> <salida> [escritorio|celular]"""
import asyncio, os, sys, json, time, base64, re, subprocess, traceback
from playwright.async_api import async_playwright
DIST, OUT = sys.argv[1], sys.argv[2]; VISTA = sys.argv[3] if len(sys.argv) > 3 else 'escritorio'
os.makedirs(OUT, exist_ok=True); PORT = 4721 if VISTA == 'escritorio' else 4722; R = []; EXPECTED = 7
BR = None
SB = re.compile(r'.*uqwilzzeyfuatlmwzxna\.supabase\.co/.*')
UID = 'a0000000-0000-0000-0000-0000000000aa'
def b64(o): return base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
def jwt():
    now = int(time.time()); return b64({'alg': 'HS256', 'typ': 'JWT'}) + '.' + b64({'sub': UID, 'role': 'authenticated', 'iat': now, 'exp': now + 3600, 'aud': 'authenticated', 'email': 'qa@okdespacho.test'}) + '.firma'
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:700])); print('..', ' | '.join(R[-1]), flush=True)
def servir():
    return subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=DIST, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
PERFIL = {'id': UID, 'full_name': 'QA Ingreso', 'email': 'qa@okdespacho.test', 'role': 'ADMIN', 'status': 'ACTIVO', 'sessions_revoked_at': None}
PERMS = ['users.manage', 'routes.view_all', 'routes.publish', 'routes.create']
ESTADO = '''()=>({boot:window.OKD_BOOT||null, booted:!!window.OKD_BOOTED, etapa:window.OKD_BOOT_STAGE||null, panel:(document.getElementById("okdBootFail")||{innerText:null}).innerText,
  login:!!(document.getElementById("loginEmail")||{}).offsetParent, err:(document.querySelector("#auth .auth-err:not([hidden]), #loginErr:not([hidden])")||{innerText:null}).innerText,
  btn:(document.getElementById("loginBtn")||{disabled:null}).disabled, perm:(document.getElementById("np-msg")||{innerText:null}).innerText, pin:!!document.getElementById("pinGate")})'''
async def nuevo(p, esc):
    vp = {'width': 1366, 'height': 900} if VISTA == 'escritorio' else {'width': 390, 'height': 844}
    ctx = await BR.new_context(viewport=vp, is_mobile=VISTA == 'celular', has_touch=VISTA == 'celular', service_workers='block', locale='es-AR')
    async def sb(route):
        u, m = route.request.url, route.request.method
        if m == 'OPTIONS': return await route.fulfill(status=200, headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'})
        h = {'access-control-allow-origin': '*', 'content-type': 'application/json'}
        if '/auth/v1/token' in u:
            if esc.get('token') == 'rechazo': return await route.fulfill(status=400, headers=h, body=json.dumps({'code': 'invalid_credentials', 'error_code': 'invalid_credentials', 'msg': 'Invalid login credentials'}))
            if esc.get('token') == 'corte': return await route.abort('internetdisconnected')
            if esc.get('token') == '503': return await route.fulfill(status=503, headers=h, body=json.dumps({'message': 'Service Unavailable'}))
            return await route.fulfill(status=200, headers=h, body=json.dumps({'access_token': jwt(), 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': int(time.time()) + 3600,
                                                                       'refresh_token': 'r', 'user': {'id': UID, 'aud': 'authenticated', 'role': 'authenticated', 'email': 'qa@okdespacho.test'}}))
        if '/rest/v1/profiles' in u:
            if esc.get('perfil') == 'falla': return await route.abort('connectionreset')
            if esc.get('perfil_demora'): await asyncio.sleep(esc['perfil_demora'])
            return await route.fulfill(status=200, headers=h, body=json.dumps(PERFIL))
        if '/rpc/user_effective_permissions' in u: return await route.fulfill(status=200, headers=h, body=json.dumps(PERMS))
        if '/auth/v1/user' in u: return await route.fulfill(status=200, headers=h, body=json.dumps({'id': UID, 'email': 'qa@okdespacho.test', 'aud': 'authenticated', 'role': 'authenticated'}))
        if '/rest/v1/rpc/' in u: return await route.fulfill(status=200, headers=h, body='null')
        return await route.fulfill(status=200, headers=h, body='[]')
    await ctx.route(SB, sb)
    pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
    return ctx, pg, errs
async def ingresar(pg):
    await pg.goto(f'http://127.0.0.1:{PORT}/'); await pg.wait_for_selector('#loginEmail', state='visible', timeout=30000)
    await pg.fill('#loginEmail', 'qa@okdespacho.test'); await pg.fill('#loginPass', 'clave-qa-123'); await pg.click('#loginBtn')
async def main():
    srv = servir(); time.sleep(1)
    try:
        async with async_playwright() as p:
            global BR; BR = await p.chromium.launch()
            try:
                for n, esc, txt in [('I-01 credenciales rechazadas', {'token': 'rechazo'}, 'incorrectos'), ('I-02 conexión cortada al tocar INGRESAR', {'token': 'corte'}, 'conexión'),
                                    ('I-03 servidor caído (503)', {'token': '503'}, 'servidor no respondió')]:
                    ctx, pg, errs = await nuevo(p, esc); await ingresar(pg); await pg.wait_for_timeout(2500)
                    st = await pg.evaluate(ESTADO)
                    res(n + ': se muestra el motivo correcto y INGRESAR vuelve a habilitarse', bool(st['err']) and txt in st['err'].lower() and st['btn'] is False and st['login'], st)
                    await pg.screenshot(path=os.path.join(OUT, f'{VISTA}_{n[:4]}.png')); await ctx.close()
                ctx, pg, errs = await nuevo(p, {'perfil_demora': 26}); await ingresar(pg); await pg.wait_for_timeout(23500)
                durante = await pg.evaluate(ESTADO); await pg.screenshot(path=os.path.join(OUT, f'{VISTA}_I-04_durante.png'))
                await pg.wait_for_timeout(6000); despues = await pg.evaluate(ESTADO); await pg.screenshot(path=os.path.join(OUT, f'{VISTA}_I-04_despues.png'))
                res('I-04 perfil que tarda 26 s: a los 20 s aviso «sigue cargando» con la etapa (perfil y permisos); cuando responde, la app CONTINÚA SOLA (PIN o primera pantalla) y el aviso desaparece',
                    bool(durante['panel']) and 'perfil y permisos' in durante['panel'] and not despues['panel'] and (despues['booted'] or despues['pin']),
                    {'durante': durante, 'despues': despues})
                await ctx.close()
                ctx, pg, errs = await nuevo(p, {'perfil': 'falla'}); await ingresar(pg); await pg.wait_for_timeout(15000)
                st = await pg.evaluate(ESTADO); await pg.screenshot(path=os.path.join(OUT, f'{VISTA}_I-05.png'))
                res('I-05 perfil que falla (conexión cortada): motivo + REINTENTAR; no vuelve al login en silencio', bool(st['perm']) and 'perfil' in st['perm'].lower() and await pg.locator('#permRetry').count() == 1, st)
                await ctx.close()
                ctx, pg, errs = await nuevo(p, {})
                await ctx.route(re.compile(r'.*/assets/index-[^/]+\.js$'), lambda r: r.fulfill(status=404, body='no existe'))
                await pg.goto(f'http://127.0.0.1:{PORT}/'); await pg.wait_for_timeout(6000)
                st = await pg.evaluate(ESTADO); await pg.screenshot(path=os.path.join(OUT, f'{VISTA}_I-06.png'))
                res('I-06 falta un archivo del programa (versión anterior): motivo + ACTUALIZAR APLICACIÓN (sin borrar datos)', bool(st['panel']) and 'no se pudo cargar' in st['panel'] and 'ACTUALIZAR' in st['panel'], st)
                await ctx.close()
                ctx, pg, errs = await nuevo(p, {}); await ingresar(pg); await pg.wait_for_timeout(4000)
                await pg.evaluate('()=>window.OKD_BOOT_PANEL("la carga superó 20 s (temporizador anterior)")'); await pg.wait_for_timeout(1200)
                st = await pg.evaluate(ESTADO)
                res('I-07 un aviso de un temporizador anterior no tapa la pantalla que ya abrió (PIN o primera pantalla)', not st['panel'] and (st['booted'] or st['pin']), st)
                await ctx.close()
            finally:
                await BR.close()
    except Exception:
        traceback.print_exc()
    finally:
        srv.terminate()
    n = sum(1 for r in R if r[1] == 'PASS')
    print(f'TOTAL {n} PASS / {len(R) - n} FAIL · esperados {EXPECTED} · {VISTA}')
    json.dump(R, open(os.path.join(OUT, f'arranque_{VISTA}.json'), 'w'), ensure_ascii=False, indent=1)
    sys.exit(0 if n == EXPECTED and len(R) == EXPECTED else 1)
asyncio.run(main())
