"""E2E (demo, navegador REAL) · KPI de Autorizaciones Comerciales V5 = financiación propia OTORGADA en el mes calendario anterior.
V5: ningún mes puede demostrarse completo con el Saldo comprobante → siempre capital IDENTIFICADO con cobertura parcial, sin piso ni techo; la solicitud guarda su KPI;
la cantidad de archivos no certifica. Una cuota cuenta con CUALQUIER carga válida que la contenga (primera, intermedia o última).
Datos FICTICIOS relativos a la fecha del navegador. Uso: run_com_kpi_financiacion.py <dist-demo>"""
import asyncio, os, sys, traceback
sys.path.insert(0, os.path.dirname(__file__))
import run_driver_perfiles as dp
from playwright.async_api import async_playwright
R = []; EXPECTED = 20
dp.DIST = sys.argv[1] if len(sys.argv) > 1 else 'dist-demo'; dp.PORT = 4598
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:400])); print('..', ' | '.join(R[-1]), flush=True)
KEY = 'okd_online_demo_v2'
# modo: 'ventana' (un Saldo comprobante por día, ventana de emisión de ~4 meses hasta ese día, lista ventas canceladas)
#       'junago' (UN archivo subido después del cierre con movimientos del mes anterior y del siguiente, NINGUNO del mes, y una venta saldada de otro cliente)
#       '31' (31 archivos DISTINTOS, todos subidos después del cierre, cada uno con su última emisión en un día distinto del mes: ninguno generado después del cierre)
# extras: duplicado/fallida · aparente (cuotas nunca juntas) · siguiente (vista solo el 1.º del mes siguiente) · intermedia (juntas solo en una carga intermedia; primera y última no válidas)
SEED = '''(a)=>{const [k, modo, extras]=a; const d=JSON.parse(localStorage.getItem(k)); const c=d.com;
  const ymd=x=>x.toISOString().slice(0,10), add=(s,n)=>{const t=new Date(s+'T12:00:00Z'); t.setUTCDate(t.getUTCDate()+n); return ymd(t)};
  const hoy=new Date(); const p0=ymd(new Date(Date.UTC(hoy.getFullYear(), hoy.getMonth()-1, 1, 12))), p1=ymd(new Date(Date.UTC(hoy.getFullYear(), hoy.getMonth(), 0, 12)));
  c.settings.kpi_mode='PROVISORIO'; c.settings.kpi_source_verified=true;
  c.ingests=[]; let id=0; const ing={};
  const carga=(subida, dmax, hash, st, salvo)=>{ const dias={}; for(let x=add(p0,-120); x<=dmax; x=add(x,1)) if(!(salvo&&salvo(x))) dias[x]=true;   // = com_sc_cobertura_dia (días de emisión que trae el archivo)
    c.ingests.push({id:++id, kind:'SC', hash, file_name:'saldo_'+dmax+'.xlsx', loaded_at:subida+'T03:00:00.000Z', at:subida+'T03:00:00.000Z', by:'u-admin', batches:1, done:[1], status:st||'OK', stats:{}, date_min:add(p0,-120), date_max:dmax, dias}); if(!st) ing[dmax]=ing[dmax]||id; return id; };
  if (modo==='junago') carga(add(p1,1), add(p1,1), 'H-junago', null, x=>x>=p0 && x<=p1);
  else if (modo==='31') { for(let s=add(p0,-2); s<=p1; s=add(s,1)) carga(add(p1,1), s, 'H-'+s); }
  else for(let s=add(p0,-2); s<=ymd(hoy); s=add(s,1)) carga(s, s, 'H-'+s);
  if (extras.includes('duplicado')) { carga(ymd(hoy), add(p0,10), 'H-'+add(p0,10)); carga(ymd(hoy), ymd(hoy), 'H-falla', 'ERROR'); }   // MISMO Excel re-subido + carga FALLIDA
  const cl=c.clients.find(x=>x.cuit==='30500010912'), otro=c.clients.find(x=>x.cuit && x.cuit!=='30500010912' && x.status==='ACTIVO');
  for(const kk of Object.keys(c.docs)) if([cl.cuit, otro.cuit].includes(c.docs[kk].cuit) || c.docs[kk].cuit==='30799999990') delete c.docs[kk];
  const op=(cli, comp, fecha, imp, cuotas)=>{ const n=comp.toUpperCase().replace(/[\\s[\\]\\-_.()]/g,''); for(const [v,s,pres] of cuotas) c.docs[cli.cuit+'|'+n+'|V'+v]={key:cli.cuit+'|'+n+'|V'+v, cuit:cli.cuit, client_name:cli.razon_social||cli.c, comp, prefix:comp.slice(0,3), class:'VENTA', date:fecha, amount:imp, saldo:s, first:pres[0], last:pres[pres.length-1], seen:pres.length, pres, status:'OK'}; };
  const vis=ing[add(p0,5)], vis2=ing[add(p0,20)];
  if (modo!=='junago') {
  op(cl, 'FAC [A] 0001-00000201', add(p0,4), 300000, [[add(p0,18),100000,[vis]],[add(p0,32),100000,[vis]],[add(p0,46),100000,[vis]]]);   // plan en 3 cuotas
  op(cl, 'NDP [X] 0001-00000202', add(p0,19), 100000, [[add(p0,26),0,[vis2]],[add(p0,33),0,[vis2]]]);                               // ya CANCELADA
  op(cl, 'FAC [A] 0001-00000203', add(p0,21), 70000, [[add(p0,21),70000,[vis]]]);                                                    // venta común
  if (extras.includes('aparente')) op(cl, 'FAC [A] 0001-00000204', add(p0,6), 90000, [[add(p0,20),45000,[1,3]],[add(p0,34),45000,[2]]]);   // A en 1 y 3; B solo en 2
  if (extras.includes('intermedia')) { const e1=carga(add(p0,7), add(p0,7), 'H-err1', 'ERROR'), e2=carga(add(p0,9), add(p0,9), 'H-err2', 'EN_PROCESO');
    op(cl, 'FAC [A] 0001-00000205', add(p0,7), 80000, [[add(p0,21),40000,[e1, ing[add(p0,8)], e2]],[add(p0,35),40000,[e1, ing[add(p0,8)], e2]]]); }   // juntas SOLO en la intermedia válida
  }
  if (extras.includes('aceptacion')) { for(const kk of Object.keys(c.docs)) if(c.docs[kk].cuit===cl.cuit) delete c.docs[kk];   // CASO DE ACEPTACIÓN: capital identificado $478.389,00 (2 cuotas)
    op(cl, 'FAC [A] 0099-00000374', add(p0,23), 478389, [[add(p0,37),239194.5,[vis2]],[add(p0,51),239194.5,[vis2]]]); }
  if (extras.includes('siguiente')) op(otro, 'FAC [A] 0001-00000301', add(p1,-2), 613949.25, [[add(p1,12),204649.75,[ing[add(p1,1)]]],[add(p1,26),204649.75,[ing[add(p1,1)]]],[add(p1,40),204649.75,[ing[add(p1,1)]]]]);
  const ult=Math.max(...Object.entries(ing).sort((x,y)=>x[0]<y[0]?1:-1).slice(0,1).map(x=>x[1]));   // la carga de contenido más reciente (un archivo más viejo subido después no toma la «última carga»)
  op({cuit:'30799999990', c:'QA OTRO CLIENTE'}, 'FAC [C] 0009-00000001', modo==='junago'?add(p1,1):add(p0,-30), 1000, [[modo==='junago'?add(p1,1):add(p0,-30),0,[ult]]]);   // una venta saldada de OTRO cliente   // una venta CANCELADA listada (saldo 0)
  d.orderInvoices=[{order_number:'55001', invoices:['FAC [A] 0001-00000201']}];
  localStorage.setItem(k, JSON.stringify(d));
  const MES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  return {mes:MES[Number(p0.slice(5,7))-1]+' de '+p0.slice(0,4), p0, p1, f1:add(p0,4), f2:add(p0,19), otro:otro.razon_social}; }'''
# PRUEBA OBLIGATORIA (fechas FIJAS, reloj del navegador simulado): $600.000 emitidos el 10/10/2026 en 3 cuotas de $200.000, repetidos en 6 cargas, cancelados el 20/11
SEED_OBL = '''(k)=>{const d=JSON.parse(localStorage.getItem(k)); const c=d.com; c.settings.kpi_mode='PROVISORIO'; c.settings.kpi_source_verified=true; c.settings.coverage_gap_days=4;
  const add=(s,n)=>{const t=new Date(s+'T12:00:00Z'); t.setUTCDate(t.getUTCDate()+n); return t.toISOString().slice(0,10)};
  c.ingests=[]; const L=[['2026-10-15',0],['2026-10-25',0],['2026-11-05',0],['2026-11-15',0],['2026-11-20',1],['2026-12-01',1],['2026-12-02',1]].map(([s,canc],i)=>{ const dias={}; for(let x='2026-06-01'; x<add(s,0); x=add(x,1)) dias[x]=true;
    c.ingests.push({id:i+1, kind:'SC', hash:'OBL-'+s, file_name:'saldo_'+s+'.xlsx', at:s+'T10:00:00.000Z', loaded_at:s+'T10:00:00.000Z', by:'u-admin', batches:1, done:[1], status:'OK', stats:{}, date_min:'2026-06-01', date_max:add(s,-1), dias}); return [i+1, canc]; });
  const cl=c.clients.find(x=>x.cuit==='30500010912'); for(const kk of Object.keys(c.docs)) if(c.docs[kk].cuit===cl.cuit) delete c.docs[kk];
  for (const v of ['2026-11-09','2026-12-09','2027-01-08']) { const key=cl.cuit+'|FACA007000000001|V'+v; c.docs[key]={key, cuit:cl.cuit, client_name:cl.razon_social, comp:'FAC [A] 0070-00000001', prefix:'FAC', class:'VENTA', date:'2026-10-10', amount:600000, saldo:0, first:1, last:L.length, seen:L.length, pres:L.map(x=>x[0]), status:'OK'}; }
  d.orderInvoices=[]; localStorage.setItem(k, JSON.stringify(d)); }'''
KPI = '()=>{const b=document.querySelector("#cKpi"); const li=sel=>[...b.querySelectorAll(sel)].map(l=>[l.dataset.f||"",l.dataset.p||"",l.dataset.c||"",l.dataset.q||"",l.dataset.i||"",l.dataset.m||""]); return b?{txt:b.innerText.replace(/\\s+/g," "), todo:b.textContent.replace(/\\s+/g," "), estado:(b.querySelector("[data-kpi-base]")||{dataset:{}}).dataset.kpiEstado||null, importe:(b.querySelector("[data-kpi-importe]")||{}).textContent||null, ident:(b.querySelector("[data-kpi-identificado]")||{}).textContent||null, filas:li(".kpi-ref-list:not([data-kpi-averificar]) [data-kpi-op]"), av:li("[data-kpi-averificar] [data-kpi-op]").map(r=>[r[0],r[2],r[3],r[4],r[5]])}:null}'
fmt = lambda d: d[8:10] + '/' + d[5:7] + '/' + d[0:4]
async def elegir(pg, texto, nombre):
    await pg.fill('#cSearch', texto); await pg.wait_for_timeout(900)
    await pg.locator('#cSugg button', has_text=nombre).first.click(); await pg.wait_for_timeout(1500)
async def ver(pg, modo, extras, cliente='TECNO', nombre='TECNOLOGIA DEL NORTE'):
    info = await pg.evaluate(SEED, [KEY, modo, extras]); await pg.reload(); await pg.wait_for_selector('#cSearch', timeout=20000)
    if cliente == 'OTRO': cliente, nombre = info['otro'][:6], info['otro']
    await elegir(pg, cliente, nombre); return info, await pg.evaluate(KPI)
TEXTOS = {}
async def guardar(pg, nombre, k):   # evidencia: texto EXACTO que ve Comercial y captura del recuadro
    os.makedirs('tests/e2e/out', exist_ok=True); TEXTOS[nombre] = await pg.evaluate('()=>document.querySelector("#cKpi").innerText')
    await pg.locator('#cKpi').screenshot(path='tests/e2e/out/kpi_ref_' + nombre + '.png')
async def main():
    srv = dp.serve()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
            try:
                pg = await (await b.new_context(viewport={'width': 1280, 'height': 1000}, locale='es-AR', timezone_id='America/Argentina/Mendoza')).new_page()
                await pg.goto(f'http://127.0.0.1:{dp.PORT}/'); await pg.evaluate('()=>localStorage.clear()')
                await dp.login(pg, 'comercial.montecaseros@okdespacho.demo'); await pg.wait_for_selector('#cSearch', timeout=20000)
                PARC = lambda k: k and k['estado'] == 'COBERTURA_PARCIAL' and 'No bloquea solicitudes' in k['txt'] and 'Venta sugerida' in k['txt'] and (('PISO · 125%' in k['txt'].upper()) == bool(k['ident'])) and not k['importe'] and 'no permiten demostrar que el mes esté completo' in k['todo']
                vista = lambda info, monto: 'Financiación propia identificada en ' + info['mes'].split(' de ')[0] + ' $' + monto   # diseño aprobado 03/12
                ident = lambda info, monto: 'Financiación identificada en ' + info['mes'].split(' de ')[0] + ': $' + monto + ' · cobertura parcial'
                info, k = await ver(pg, 'ventana', []); await guardar(pg, 'parcial_con_importe', k)
                res('KF-01 cargas diarias habituales (ventana completa, ventas canceladas): el mes NO puede demostrarse completo → «' + ident(info, '400.000,00') + '» (plan en 3 cuotas UNA vez + NDP ya cancelada; la venta común no suma), con referencia comercial',
                    PARC(k) and vista(info, '400.000,00') in k['txt'] and k['ident'] and '400.000' in k['ident'] and '500.000,00' in k['txt'] and '600.000,00' in k['txt'], k and k['txt'][:400])
                f = k['filas'] if k else []
                res('KF-02 detalle CONCILIABLE: ' + fmt(info['f1']) + ' · pedido 55001 · plan 3 cuotas · $ 300.000 y ' + fmt(info['f2']) + ' · NDP 2 cuotas · $ 100.000',
                    len(f) == 2 and f[0][0] == fmt(info['f1']) and f[0][1] == '55001' and f[0][3] == '3' and '300.000' in f[0][4] and f[1][0] == fmt(info['f2']) and f[1][3] == '2' and '100.000' in f[1][4], f)
                info, k = await ver(pg, 'ventana', ['duplicado'])
                res('KF-03 un Excel YA CARGADO subido de nuevo y una carga FALLIDA posterior no cambian nada: sigue $ 400.000 identificados', PARC(k) and k['ident'] and '400.000' in k['ident'] and '500.000,00' in k['txt'] and '600.000,00' in k['txt'], k and k['txt'][:200])
                info, k = await ver(pg, '31', [])
                res('KF-04 31 archivos DISTINTOS subidos después del cierre: «' + ident(info, '400.000,00') + '», con referencia comercial', PARC(k) and vista(info, '400.000,00') in k['txt'], k and k['txt'][:300])
                info, k = await ver(pg, 'ventana', ['aparente'])
                res('KF-05 cuotas en cargas válidas pero NUNCA juntas: «A verificar (no suma)» con el motivo; el capital identificado sigue en $ 400.000',
                    PARC(k) and len(k['av']) == 1 and 'FAC [A] 0001-00000204' in k['av'][0][1] and 'ninguna carga conservada contiene dos de sus cuotas juntas' in k['av'][0][4] and k['ident'] and '400.000' in k['ident'] and '500.000,00' in k['txt'] and '600.000,00' in k['txt'], {'av': k and k['av'], 'ident': k and k['ident']})
                info, k = await ver(pg, 'ventana', [], 'OTRO'); await guardar(pg, 'parcial_sin_financiacion', k)
                res('KF-06 cliente SIN financiación identificada: «Sin financiación identificada en las cargas disponibles» (nunca $ 0 certificado)', PARC(k) and 'Sin financiación identificada en las cargas disponibles' in k['txt'] and not k['ident'], k and k['txt'][:200])
                info, k = await ver(pg, 'ventana', ['siguiente'], 'OTRO')
                res('KF-07 financiación del mes vista SOLO en la carga del 1.º del mes siguiente (tres cuotas de $ 204.649,75): cuenta UNA vez = $ 613.949,25 identificados',
                    PARC(k) and k['ident'] and '613.949' in k['ident'] and len(k['filas']) == 1, k and k['txt'][:200])
                info, k = await ver(pg, 'ventana', ['intermedia'])
                res('KF-08 cuotas juntas SOLO en una carga intermedia válida (la primera con error y la última incompleta): suma $ 80.000 UNA vez → $ 480.000 identificados',
                    PARC(k) and k['ident'] and '480.000' in k['ident'] and any('0001-00000205' in r[2] for r in k['filas']), k and k['txt'][:300])
                info, k = await ver(pg, 'junago', [], 'OTRO')
                res('KF-12 un archivo con movimientos del mes anterior y del siguiente (ninguno del mes) y una venta saldada de otro cliente: «Sin financiación identificada en las cargas disponibles», sin piso ni techo',
                    PARC(k) and 'Sin financiación identificada en las cargas disponibles' in k['txt'], k and k['txt'][:300])
                snap_js = '(k)=>{const d=JSON.parse(localStorage.getItem(k)); const q=(d.com.requests||[]).slice(-1)[0]; const s=q?(q.kpi_snapshot||q.kpi||{}):{}; return q?{id:q.id, n:(d.com.requests||[]).length, base:s.base, status:s.status, amount:s.amount, identificado:s.identificado, resumen:s.resumen, ops:(s.ops||[]).length}:null}'
                async def enviar(pedido):
                    await pg.fill('#cAmount', '450000'); await pg.fill('#cOrder', pedido); await pg.wait_for_timeout(400)
                    if await pg.locator('#cFirst').count(): await pg.fill('#cFirst', await pg.evaluate("()=>{const t=new Date(); t.setDate(t.getDate()+3); return t.toISOString().slice(0,10)}"))
                    habil = await pg.locator('#cSend').is_enabled(); await pg.locator('#cSend').click(); await pg.wait_for_timeout(2200)
                    return habil, await pg.evaluate(snap_js, KEY)
                info, k = await ver(pg, 'ventana', [])
                h, snap = await enviar('55002')
                res('KF-09 con COBERTURA PARCIAL y capital identificado la solicitud se ENVÍA normalmente (botón habilitado, sin confirmaciones) y guarda «' + ident(info, '400.000,00') + '»',
                    h and snap and snap['base'] == 'FINANCIACION_OTORGADA' and snap['status'] == 'COBERTURA_PARCIAL' and snap['identificado'] == 400000 and snap['resumen'] == ident(info, '400.000,00') and snap['ops'] == 2, snap)
                # PUNTO 2 · cargas POSTERIORES que cambian el IMPORTE y la FECHA (conflicto) de las operaciones de esa solicitud
                await pg.evaluate("""(k)=>{const d=JSON.parse(localStorage.getItem(k)); const c=d.com; const hoy=new Date().toISOString().slice(0,10);
                  c.ingests.push({id:Math.max(...c.ingests.map(i=>i.id))+1, kind:'SC', hash:'H-cambio', file_name:'cambio.xlsx', at:new Date().toISOString(), loaded_at:new Date().toISOString(), status:'OK', done:[1], batches:1, stats:{}, date_min:null, date_max:hoy});
                  for (const kk of Object.keys(c.docs)) { const x=c.docs[kk]; if (x.comp==='NDP [X] 0001-00000202') { x.status='CONFLICTO'; x.amount=110000; } if (x.comp==='FAC [A] 0001-00000201') { x.status='CONFLICTO'; } }   // importe cambiado + conflicto de fecha
                  localStorage.setItem(k, JSON.stringify(d)); }""", KEY)
                await pg.reload(); await pg.wait_for_selector('#cSearch', timeout=20000)
                despues = await pg.evaluate(snap_js, KEY)
                await elegir(pg, 'TECNO', 'TECNOLOGIA DEL NORTE'); vivo = await pg.evaluate(KPI)
                res('KF-13 PUNTO 2 · una carga posterior CAMBIA el importe y otra deja un CONFLICTO: el KPI vivo pasa a «A verificar»; la solicitud ya enviada conserva su KPI guardado',
                    despues and despues['identificado'] == snap['identificado'] == 400000 and despues['resumen'] == snap['resumen'] and len(vivo['av']) == 2 and not vivo['ident'], {'guardado': despues, 'vivo': vivo and vivo['txt'][:200]})
                # al REABRIRLA (Gerencia: bandeja y detalle) se usa el KPI guardado al enviarla
                await pg.evaluate('async()=>{try{await window.OKD_ONLINE.api.signOut()}catch(e){}}'); await pg.goto(f'http://127.0.0.1:{dp.PORT}/'); await dp.login(pg, 'wilfredo@okdespacho.demo'); await pg.wait_for_timeout(1500)
                await pg.wait_for_selector('[data-select="' + snap['id'] + '"]', timeout=15000); await pg.click('[data-select="' + snap['id'] + '"]'); await pg.wait_for_timeout(1200)
                det = await pg.evaluate('()=>{const d=document.querySelector("#gDetail")||document.querySelector("#comMain .grid.two section:last-child"); return d?d.innerText:""}')
                os.makedirs('tests/e2e/out', exist_ok=True); await pg.screenshot(path='tests/e2e/out/kpi_ref_reabierta_gerencia.png', full_page=True); TEXTOS['reabierta_gerencia'] = det
                res('KF-16 PUNTO 2 · al REABRIR la solicitud (Gerencia) se muestra el KPI guardado al enviarla: «' + vista(info, '400.000,00') + '», piso $500.000,00 y techo $600.000,00, sus 2 comprobantes, sin «A verificar»',
                    'KPI al momento de la solicitud' in det and vista(info, '400.000,00') in det and 'A verificar' not in det and ('Ver comprobantes de ' + info['mes'].split(' de ')[0] + ' (2)') in det and '$500.000,00' in det and '$600.000,00' in det, det[det.find('KPI al momento'):][:400])
                await pg.evaluate('async()=>{try{await window.OKD_ONLINE.api.signOut()}catch(e){}}'); await pg.goto(f'http://127.0.0.1:{dp.PORT}/'); await dp.login(pg, 'comercial.montecaseros@okdespacho.demo'); await pg.wait_for_selector('#cSearch', timeout=20000)
                info, k = await ver(pg, '31', [])
                h, snap2 = await enviar('55003')
                res('KF-10 31 archivos sin certificación: Comercial PUEDE enviar la solicitud; guarda el capital identificado ($ 400.000) con el estado parcial',
                    h and snap2 and snap2['status'] == 'COBERTURA_PARCIAL' and snap2['identificado'] == 400000 and 'cobertura parcial' in (snap2['resumen'] or ''), snap2)
                info, k = await ver(pg, '31', [], 'OTRO')
                h, snap3 = await enviar('55004')
                res('KF-11 sin financiación identificada: también se puede enviar; guarda «Sin financiación identificada en las cargas disponibles»',
                    h and snap3 and snap3['status'] == 'COBERTURA_PARCIAL' and snap3['resumen'] == 'Sin financiación identificada en las cargas disponibles', snap3)
                # ===== DISEÑO APROBADO 03/12 · caso de aceptación: capital $478.389,00 → piso 125% $597.986,25 · techo 150% $717.583,50 =====
                info, k = await ver(pg, 'ventana', ['aceptacion'])
                geo = await pg.evaluate('()=>{const b=document.querySelector("#cKpi"), p=b.querySelector("[data-kpi-piso]"), t=b.querySelector("[data-kpi-techo]"); return {piso:p&&p.textContent, techo:t&&t.textContent, xp:p&&p.getBoundingClientRect().left, xt:t&&t.getBoundingClientRect().right, ancho:b.getBoundingClientRect().width, abierto:b.querySelector("details").open, rotulos:[...b.querySelectorAll(".kpi-ref-cell .label")].map(x=>x.innerText)}}')
                res('KF-17 «Venta sugerida» con el mes y el capital identificado ($478.389,00); piso a la IZQUIERDA y techo a la DERECHA con porcentajes y centavos; «No bloquea solicitudes» visible; detalle plegado',
                    PARC(k) and vista(info, '478.389,00') in k['txt'] and geo['piso'] == '$597.986,25' and geo['techo'] == '$717.583,50' and geo['xp'] < geo['xt'] and [r.upper() for r in geo['rotulos']] == ['PISO · 125%', 'TECHO · 150%'] and geo['abierto'] is False
                    and ('KPI ORIENTATIVO · ' + info['mes'].split(' de ')[0].upper() + ' ' + info['mes'][-4:]) in k['txt'].upper() and 'Cobertura parcial · Referencia calculada sobre el capital identificado.' in k['txt'], geo)
                # el detalle abierto NO se cierra al escribir (actualización en el lugar) y no hay otra consulta del KPI
                await pg.evaluate('()=>{const a=window.OKD_ONLINE&&window.OKD_ONLINE.api; window.__kpiCalls=0; if(a&&a.comKpi&&!a.__orig){a.__orig=a.comKpi; a.comKpi=function(){window.__kpiCalls++; return a.__orig.apply(this,arguments)}} document.querySelector("#cKpi details").open=true}')
                casos = [('600000,00', 'Solicitado: $600.000,00 · Dentro del rango sugerido'), ('597986,24', 'Solicitado: $597.986,24 · Por debajo del piso sugerido'), ('597986,25', 'Solicitado: $597.986,25 · Dentro del rango sugerido'),
                         ('717583,50', 'Solicitado: $717.583,50 · Dentro del rango sugerido'), ('717583,51', 'Solicitado: $717.583,51 · Por encima del techo sugerido'), ('', 'Ingresá el monto para compararlo con el rango.'), ('600.000', 'Solicitado: $600.000,00 · Dentro del rango sugerido')]
                vistos = []
                for v, esperado in casos:
                    await pg.fill('#cAmount', v)
                    vistos.append(await pg.evaluate('()=>{const b=document.querySelector("#cKpi"); return [b.querySelector("[data-kpi-rango]").textContent, b.querySelector("[data-kpi-barra]").style.width, b.querySelector("details").open]}'))
                llamadas = await pg.evaluate('()=>window.__kpiCalls')
                anchos = [x[1] for x in vistos]
                res('KF-18 al escribir el monto la barra y el texto cambian EN EL MOMENTO, sin otra consulta: $600.000,00 dentro · un centavo debajo del piso · piso exacto · techo exacto · un centavo encima del techo · campo vacío',
                    all(x[0] == e for x, (v, e) in zip(vistos, casos)) and anchos[3] == '100%' and anchos[4] == '100%' and anchos[5] == '0%' and 83 < float(anchos[0][:-1]) < 84 and all(x[2] for x in vistos) and llamadas == 0,
                    {'vistos': vistos, 'consultas_kpi': llamadas})
                await pg.fill('#cAmount', '600000,00'); await pg.fill('#cOrder', '55010'); await pg.wait_for_timeout(300)
                if await pg.locator('#cFirst').count(): await pg.fill('#cFirst', await pg.evaluate("()=>{const t=new Date(); t.setDate(t.getDate()+3); return t.toISOString().slice(0,10)}"))
                await pg.wait_for_timeout(300); hab = await pg.locator('#cSend').is_enabled()
                os.makedirs('tests/e2e/out', exist_ok=True); await pg.locator('#cKpi').screenshot(path='tests/e2e/out/kpi_ref_escritorio_recuadro.png')
                await pg.screenshot(path='tests/e2e/out/kpi_ref_escritorio.png', full_page=False); TEXTOS['escritorio'] = await pg.evaluate('()=>document.querySelector("#cKpi").innerText')
                await pg.locator('#cSend').click(); await pg.wait_for_timeout(2200)
                env = await pg.evaluate('(k)=>{const d=JSON.parse(localStorage.getItem(k)); const q=(d.com.requests||[]).slice(-1)[0]; const s=q.kpi_snapshot||q.kpi||{}; return {orden:q.order_ref, monto:(q.current_terms||q.original_terms||{}).amount, ident:s.identificado, ref:s.referencia_comercial}}', KEY)
                res('KF-19 con los requisitos habituales del formulario el envío sigue disponible; la solicitud guarda $600.000,00 (los centavos no multiplican el monto) y el KPI con su referencia',
                    hab and env['orden'] == '55010' and env['monto'] == 600000 and env['ident'] == 478389 and env['ref'] and env['ref']['piso'] == 597986.25 and env['ref']['techo'] == 717583.5, env)
                # ===== pantalla del ancho de Android (Pixel 5 · 393 px) =====
                ctxm = await b.new_context(**p.devices['Pixel 5'], locale='es-AR', timezone_id='America/Argentina/Mendoza'); pm = await ctxm.new_page()
                await pm.goto(f'http://127.0.0.1:{dp.PORT}/'); await pm.evaluate('()=>localStorage.clear()')
                await dp.login(pm, 'comercial.montecaseros@okdespacho.demo'); await pm.wait_for_selector('#cSearch', timeout=20000)
                await pm.evaluate(SEED, [KEY, 'ventana', ['aceptacion']]); await pm.reload(); await pm.wait_for_selector('#cSearch', timeout=20000)
                await elegir(pm, 'TECNO', 'TECNOLOGIA DEL NORTE'); await pm.fill('#cAmount', '600000,00'); await pm.wait_for_timeout(300)
                mov = await pm.evaluate('()=>{const b=document.querySelector("#cKpi .kpi-ref"); const r=b.getBoundingClientRect(); const cel=[...b.querySelectorAll(".kpi-ref-cell b,[data-kpi-identificado],[data-kpi-rango]")].map(e=>({t:e.textContent, cabe:e.scrollWidth<=e.clientWidth+1 && e.getBoundingClientRect().right<=r.right+1})); return {vw:innerWidth, izq:r.left, der:r.right, scroll:document.documentElement.scrollWidth, cel}}')
                await pm.locator('#cKpi').scroll_into_view_if_needed(); await pm.locator('#cKpi').screenshot(path='tests/e2e/out/kpi_ref_movil_recuadro.png'); await pm.screenshot(path='tests/e2e/out/kpi_ref_movil.png')
                await ctxm.close()
                res('KF-20 Android (393 px): el recuadro entra en la pantalla sin desplazamiento horizontal y los importes completos se leen sin cortes ($478.389,00 · $597.986,25 · $717.583,50)',
                    mov['der'] <= mov['vw'] and mov['izq'] >= 0 and mov['scroll'] <= mov['vw'] and all(c['cabe'] for c in mov['cel']) and {'$597.986,25', '$717.583,50', '$478.389,00'} <= {c['t'] for c in mov['cel']}, mov)
                # ===== regla ya probada de los $600.000, con el reloj del navegador en noviembre y en diciembre =====
                import datetime
                for cuando, nombre in (('2026-11-21T12:00:00-03:00', 'noviembre'), ('2026-12-05T12:00:00-03:00', 'diciembre')):
                    ctx = await b.new_context(viewport={'width': 1280, 'height': 1000}, locale='es-AR', timezone_id='America/Argentina/Mendoza')
                    await ctx.clock.set_fixed_time(datetime.datetime.fromisoformat(cuando)); p2 = await ctx.new_page()
                    await p2.goto(f'http://127.0.0.1:{dp.PORT}/'); await p2.evaluate('()=>localStorage.clear()')
                    await dp.login(p2, 'comercial.montecaseros@okdespacho.demo'); await p2.wait_for_selector('#cSearch', timeout=20000)
                    await p2.evaluate(SEED_OBL, KEY); await p2.reload(); await p2.wait_for_selector('#cSearch', timeout=20000)
                    await elegir(p2, 'TECNO', 'TECNOLOGIA DEL NORTE'); k = await p2.evaluate(KPI)
                    if nombre == 'noviembre':
                        await guardar(p2, 'obligatoria_noviembre', k)
                        res('KF-14 [regla ya probada] solicitud de NOVIEMBRE (21/11/2026): $ 600.000 emitidos el 10/10 (3 cuotas de $ 200.000, 7 cargas, cancelada el 20/11) se muestran UNA vez: «Financiación propia identificada en octubre $600.000,00»',
                            PARC(k) and 'Financiación propia identificada en octubre $600.000,00' in k['txt'] and k['ident'] and '600.000' in k['ident'] and len(k['filas']) == 1 and k['filas'][0][3] == '3', k and k['txt'][:300])
                    else:
                        await guardar(p2, 'obligatoria_diciembre', k)
                        res('KF-15 [regla ya probada] solicitud de DICIEMBRE (05/12/2026): período noviembre; esa operación suma $ 0: «Sin financiación identificada en las cargas disponibles»',
                            PARC(k) and 'KPI ORIENTATIVO · NOVIEMBRE 2026' in k['txt'].upper() and 'Sin financiación identificada en las cargas disponibles' in k['txt'] and not k['filas'], k and k['txt'][:300])
                    await ctx.close()
            finally:
                await b.close()
                import json; json.dump(TEXTOS, open('tests/e2e/out/kpi_ref_textos.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    finally: srv.terminate()
    print('TOTAL', sum(1 for r in R if r[1] == 'PASS'), 'PASS /', sum(1 for r in R if r[1] == 'FAIL'), 'FAIL · esperados', EXPECTED)
    return R
if __name__ == '__main__':
    try: rr = asyncio.run(main())
    except Exception as e: traceback.print_exc(); print('ERROR:', repr(e)); sys.exit(2)
    if len(rr) != EXPECTED: print('ERROR: se ejecutaron %d de %d' % (len(rr), EXPECTED)); sys.exit(2)
    sys.exit(1 if any(r[1] != 'PASS' for r in rr) else 0)
