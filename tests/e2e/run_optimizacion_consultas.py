"""OPTIMIZACIÓN · consultas del navegador (11/12/2026). Build de PRODUCCIÓN con el servidor SIMULADO (ninguna llamada sale a Supabase real) y el
reloj del navegador acelerado. Se cuentan las solicitudes por ruta durante 10 min con la pestaña VISIBLE y 10 min OCULTA, y al volver.
Servidor simulado: con okd_my_session y opt_front_poll ENCENDIDO («on»), APAGADO («off») o SIN la función («sin», como hoy).
Uso: run_optimizacion_consultas.py <dist-produccion> <salida> <on|off|sin> [escritorio|celular]"""
import asyncio, os, sys, json, time, base64, re, subprocess, traceback, collections
from playwright.async_api import async_playwright
DIST, OUT, MODO = sys.argv[1], sys.argv[2], sys.argv[3]; VISTA = sys.argv[4] if len(sys.argv) > 4 else 'escritorio'
os.makedirs(OUT, exist_ok=True); PORT = {'on': 4731, 'off': 4732, 'sin': 4733}[MODO] + (10 if VISTA == 'celular' else 0)
SB = re.compile(r'.*uqwilzzeyfuatlmwzxna\.supabase\.co/.*'); UID = 'a0000000-0000-0000-0000-0000000000aa'
def b64(o): return base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
def jwt():
    now = int(time.time()); return b64({'alg': 'HS256'}) + '.' + b64({'sub': UID, 'role': 'authenticated', 'iat': now, 'exp': now + 360000, 'aud': 'authenticated'}) + '.f'
PERFIL = {'id': UID, 'full_name': 'QA Optimización', 'email': 'qa@okdespacho.test', 'role': 'SUPERVISOR_DESPACHO', 'status': 'ACTIVO', 'sessions_revoked_at': None, 'disabled_modules': []}
PERMS = ['routes.view_all', 'routes.publish', 'routes.create']
CUENTA = collections.Counter(); FASE = {'v': 'arranque'}; REVOCADO = {'v': False}
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=DIST, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    R = {}
    try:
        async with async_playwright() as p:
            br = await p.chromium.launch()
            vp = {'width': 1366, 'height': 900} if VISTA == 'escritorio' else {'width': 390, 'height': 844}
            ctx = await br.new_context(viewport=vp, is_mobile=VISTA == 'celular', service_workers='block', locale='es-AR')
            async def sb(route):
                u, m = route.request.url, route.request.method
                h = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json'}
                if m == 'OPTIONS': return await route.fulfill(status=200, headers=h)
                path = re.sub(r'^https://[^/]+', '', u.split('?')[0]); CUENTA[(FASE['v'], m + ' ' + path)] += 1
                perms = [] if REVOCADO['v'] else PERMS
                if '/auth/v1/token' in u: return await route.fulfill(status=200, headers=h, body=json.dumps({'access_token': jwt(), 'token_type': 'bearer', 'expires_in': 360000, 'expires_at': int(time.time()) + 360000, 'refresh_token': 'r', 'user': {'id': UID, 'aud': 'authenticated', 'role': 'authenticated', 'email': 'qa@okdespacho.test'}}))
                if '/rpc/okd_my_session' in u:
                    if MODO == 'sin': return await route.fulfill(status=404, headers=h, body=json.dumps({'code': 'PGRST202', 'message': 'Could not find the function public.okd_my_session'}))
                    return await route.fulfill(status=200, headers=h, body=json.dumps({'profile': PERFIL, 'carriers': [], 'permissions': perms, 'opt': {'front_poll': MODO == 'on'}}))
                if '/rest/v1/profiles' in u: return await route.fulfill(status=200, headers=h, body=json.dumps(PERFIL))
                if '/rpc/user_effective_permissions' in u: return await route.fulfill(status=200, headers=h, body=json.dumps(perms))
                if '/auth/v1/user' in u: return await route.fulfill(status=200, headers=h, body=json.dumps({'id': UID}))
                if '/rest/v1/rpc/' in u: return await route.fulfill(status=200, headers=h, body='{}')
                return await route.fulfill(status=200, headers=h, body='[]')
            await ctx.route(SB, sb)
            pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
            await pg.clock.install()
            await pg.goto(f'http://127.0.0.1:{PORT}/'); await pg.clock.run_for(3000)
            await pg.wait_for_selector('#loginEmail', state='visible', timeout=30000)
            await pg.fill('#loginEmail', 'qa@okdespacho.test'); await pg.fill('#loginPass', 'clave-qa-123'); await pg.click('#loginBtn')
            for _ in range(20): await pg.clock.run_for(500)
            pin = await pg.evaluate('()=>!!document.getElementById("pinGate")')
            if pin:   # PIN inicial: se crea uno de prueba en la misma pantalla del operario (6 dígitos y repetición)
                await pg.fill('#pinA', '258025')
                if await pg.locator('#pinB').count() and await pg.locator('#pinConfirmWrap').is_visible(): await pg.fill('#pinB', '258025')
                await pg.click('#pinGo'); await pg.clock.run_for(1500)
                try:
                    if await pg.locator('#pinGate').count() and await pg.locator('#pinConfirmWrap').is_visible():
                        await pg.fill('#pinB', '258025', timeout=3000); await pg.click('#pinGo', timeout=3000)
                except Exception: pass
                for _ in range(20): await pg.clock.run_for(500)
            R['pantalla'] = await pg.evaluate('()=>({boot:window.OKD_BOOT, booted:!!window.OKD_BOOTED, pin:!!document.getElementById("pinGate"), hash:location.hash, opt:window.OKD_OPT||null})')
            FASE['v'] = 'visible_10min'; await pg.clock.run_for(600000)
            FASE['v'] = 'oculta_10min'
            await pg.evaluate('()=>{ Object.defineProperty(document,"hidden",{configurable:true,get:()=>true}); Object.defineProperty(document,"visibilityState",{configurable:true,get:()=>"hidden"}); document.dispatchEvent(new Event("visibilitychange")); }')
            await pg.clock.run_for(600000)
            FASE['v'] = 'al_volver_5s'; REVOCADO['v'] = True   # mientras estaba oculta, Administración le quitó los permisos
            await pg.evaluate('()=>{ Object.defineProperty(document,"hidden",{configurable:true,get:()=>false}); Object.defineProperty(document,"visibilityState",{configurable:true,get:()=>"visible"}); document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); }')
            await pg.clock.run_for(5000); await pg.wait_for_timeout(1500)
            R['tras_volver'] = await pg.evaluate('()=>({perms:(window.OKD_ME||{}).effective_permissions||null, hash:location.hash})')
            R['errores_js'] = errs[:5]
            await br.close()
    except Exception:
        traceback.print_exc()
    finally:
        srv.terminate()
    por = collections.defaultdict(dict)
    for (f, k), n in CUENTA.items(): por[f][k] = n
    R['por_fase'] = {f: dict(sorted(v.items(), key=lambda x: -x[1])) for f, v in por.items()}
    R['totales'] = {f: sum(v.values()) for f, v in por.items()}
    json.dump(R, open(os.path.join(OUT, f'consultas_{MODO}_{VISTA}.json'), 'w'), ensure_ascii=False, indent=1)
    print(json.dumps({'modo': MODO, 'vista': VISTA, 'pantalla': R.get('pantalla'), 'totales': R['totales'], 'tras_volver': R.get('tras_volver'), 'errores': R.get('errores_js')}, ensure_ascii=False))
    for f in ['visible_10min', 'oculta_10min', 'al_volver_5s']: print(f, json.dumps(R['por_fase'].get(f, {}), ensure_ascii=False)[:700])
asyncio.run(main())
