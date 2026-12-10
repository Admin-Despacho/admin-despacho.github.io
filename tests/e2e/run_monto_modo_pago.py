"""«MONTO» vs «MODO DE PAGO» (hoja 01-000059 del 05/12/2026, pedido 27889) · demo, Chromium, datos FICTICIOS con los mismos importes.
Recorre EN ORDEN: borrador → notas aplicadas por la ventana de publicación (automáticas) → control de piso (Publisher.ajustarPisos) → parada
publicada → celdas «Monto» y «Modo de pago» del modelo de impresión → texto del PDF guardado → impresión directa de «Despachar e imprimir»
(#printArea) → PDF descargado desde «Ver hoja» → PDF regenerado desde lo publicado → borrador reabierto. También la salida del borrador
(DESCARGAR EXCEL, la única visible antes de publicar) leída del .xlsx.
Casos: 27889 (ICBC $39.528 + SIMPLY $18.000; NOC $10.253 + $13.100,40 que perforan el piso → se liberan) · 27901 mercadería cobrada + envío
pendiente · 27903 ambos cobrados · 27905 NOC $5.000 que deja la mercadería JUSTO en el piso (+ 27909, segunda entrega del mismo cliente) ·
27907 NOC $5.000,01 que lo perforaría por un centavo.
Uso: run_monto_modo_pago.py <dist-demo> <publicar|despachar> <salida>"""
import asyncio, os, sys, json, re, io, base64, subprocess, traceback
sys.path.insert(0, os.path.dirname(__file__)); sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..', 'tools', 'instructivos'))
import un_clic_helpers as u
from servidor import servir
from playwright.async_api import async_playwright
from pypdf import PdfReader
import openpyxl
DIST, MODO, OUT = sys.argv[1], sys.argv[2], sys.argv[3]; os.makedirs(OUT, exist_ok=True)
EST = 'Facturado ZONA ESTE' if MODO == 'publicar' else 'Facturado-VASCA'
FIX = '/tmp/mp_' + MODO
subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), 'generate_synthetic_monto_pago.py'), FIX, EST], check=True, stdout=subprocess.DEVNULL)
u.PORT = 4661 if MODO == 'publicar' else 4662; u.FIX = FIX; u.FILES = ['informe_pedidos_mp.xlsx', 'saldo_comprobante_mp.xlsx', 'saldo_cuenta_corriente_mp.xlsx']
ORD = ['27889', '27901', '27903', '27905', '27909', '27907']
# resultado que recibe el chofer: (mercadería, envío) por parada y texto de «Modo de pago»
EXP = {'27889': (39528.00, 18000.00), '27901': (0, 4000.00), '27903': (0, 0), '27905': (25000.00, 5000.00), '27909': (10000.00, 0), '27907': (30000.00, 5000.00)}
PAGO = {'27889': 'ICBC — MERCADERÍA: $ 39.528,00 | SIMPLY — ENVÍO: $ 18.000,00 | TOTAL: $ 57.528,00',
        '27901': 'MERCADERÍA COBRADA · $ 0,00 | SIMPLY — ENVÍO: $ 4.000,00 | TOTAL: $ 4.000,00',
        '27903': 'MERCADERÍA COBRADA · $ 0,00 | ENVÍO: COBRADO | TOTAL: $ 0,00',
        '27905': 'ICBC — MERCADERÍA: $ 25.000,00 | SIMPLY — ENVÍO: $ 5.000,00 | TOTAL: $ 30.000,00',
        '27909': 'ICBC $ 10.000,00',
        '27907': 'ICBC — MERCADERÍA: $ 30.000,00 | SIMPLY — ENVÍO: $ 5.000,00 | TOTAL: $ 35.000,00'}
ars = lambda v: '$ ' + f'{v:,.2f}'.replace(',', 'X').replace('.', ',').replace('X', '.')
TOTAL = round(sum(m + e for m, e in EXP.values()), 2)
FALLA = ['16.174,60', '34.174,60', '24.999,99', '29.999,99']   # importes con notas que el control de piso libera (no deben llegar al chofer)
R = []; EXPECTED = 12 if MODO == 'despachar' else 11
def res(n, ok, d=''): R.append((n, 'PASS' if ok else 'FAIL', str(d)[:1400])); print('..', ' | '.join(R[-1]), flush=True)
def norm(t): return re.sub(r'\s+', ' ', (t or '').replace('—', '-')).strip()   # el PDF dibuja «—» como «-» (fuente del PDF)
def pdf_txt(by): return norm(' '.join((p.extract_text() or '') for p in PdfReader(io.BytesIO(by)).pages))
def r2(x): return round(float(x or 0) + 1e-9, 2)
FILAS = '''()=>RouteStore.rows.filter(r=>r.sale).map(r=>{const p=Money.parts(r), n=Money.net(r); return {o:String(r.mainOrder), monto:r.monto, merc:n.main, envio:n.ship, total:n.total, bruto:p.total, noc:r.nocApplied||0, cm:r.cobradoMain, cs:r.hasShip?r.cobradoShip:null}})'''
# celdas del modelo de impresión (Monto · Modo de pago) + subtotales por cliente
MODELO = '''(m)=>{ m=m||ExportModel.build(); const i=m.idx; const t=l=>(l||[]).map(x=>(x.label?x.label+' ':'')+x.value).join(' | ');
  return {filas:Object.fromEntries((m.data||[]).map(d=>[String(d.r.mainOrder), {monto:t(d.cells[i.monto]), pago:t(d.cells[i.pago])}])), total:m.total,
    subs:(m.items||[]).filter(x=>x.type==='sub').map(x=>({cliente:x.g.name, total:x.g.total, medios:x.g.methods.map(e=>e.label+': '+e.amt)}))} }'''
def coherencia(filas):
    """«Monto» = TOTAL de «Modo de pago», y mercadería + envío de «Modo de pago» = su TOTAL (al centavo)."""
    malas = {}
    for o, c in filas.items():
        val = lambda s: [float(x.replace('.', '').replace(',', '.')) for x in re.findall(r'\$ ([\d.]+,\d{2})', s)]
        mo = val(c['monto']); pg = c['pago']; tot = re.search(r'TOTAL: \$ ([\d.]+,\d{2})', pg)
        partes = [float(x.replace('.', '').replace(',', '.')) for x in re.findall(r'(?:MERCADERÍA|ENVÍO): \$ ([\d.]+,\d{2})', pg)]
        t = float(tot.group(1).replace('.', '').replace(',', '.')) if tot else (val(pg)[0] if val(pg) else None)
        if not mo or t is None or round(mo[0] - t, 2) != 0 or (partes and round(sum(partes) - t, 2) != 0): malas[o] = c
    return malas
def excel_filas(path):
    """{pedido: {'monto': '$ x', 'pago': 'líneas | …'}} leído del .xlsx generado (lo que se imprime desde DESCARGAR EXCEL)."""
    ws = openpyxl.load_workbook(path).active; out = {}
    for row in ws.iter_rows():
        txt = [str(c.value) if c.value is not None else '' for c in row]
        o = next((x for x in ORD if any(re.search(r'(^|\D)' + x + r'(\D|$)', t) for t in txt[:3])), None)
        if not o or o in out: continue
        mo = next((c.value for c in row if isinstance(c.value, (int, float)) and '$' in (c.number_format or '')), None)
        pg_ = next((norm(t) for t in txt if 'TOTAL:' in t or t.startswith('ICBC $')), '')
        out[o] = {'monto': ars(mo) if mo is not None else '', 'pago': ' | '.join(x.strip() for x in re.split(r'\n', next((t for t in txt if 'TOTAL:' in t or t.startswith('ICBC $')), '')) if x.strip())}
    return out
async def excel_actual(pg, path):
    xl = await pg.evaluate('''async()=>{ const by=await ExcelExporter.bytesFromModel(ExportModel.build()); const u8=new Uint8Array(by); let t=''; for(let i=0;i<u8.length;i+=0x8000) t+=String.fromCharCode(...u8.subarray(i,i+0x8000)); return btoa(t); }''')
    open(path, 'wb').write(base64.b64decode(xl)); return excel_filas(path)
def esperado_modelo(m):
    falt = []
    for o in ORD:
        c = m['filas'].get(o, {}); me, en = EXP[o]
        if c.get('pago') != PAGO[o]: falt.append(f'{o} modo de pago «{c.get("pago")}» ≠ «{PAGO[o]}»')
        if c.get('monto') != ars(me + en): falt.append(f'{o} monto «{c.get("monto")}» ≠ «{ars(me + en)}»')
    if r2(m.get('total')) != TOTAL: falt.append(f'total {m.get("total")} ≠ {TOTAL}')
    sub = next((s for s in m.get('subs', []) if 'NOC EN EL PISO' in s['cliente']), None)
    if not sub or r2(sub['total']) != 40000 or sorted(sub['medios']) != sorted(['ICBC (facturas): 35000', 'SIMPLY (notas de pedido): 5000']):
        falt.append(f'subtotal CLIENTE QA NOC EN EL PISO {sub} ≠ total 40000 · ICBC 35000 · SIMPLY 5000')
    return falt
def esperado_texto(t):
    t = norm(t)
    falt = [norm(x) for x in ['ICBC — MERCADERÍA: $ 39.528,00', 'SIMPLY — ENVÍO: $ 18.000,00', 'TOTAL: $ 57.528,00', '$ 57.528,00', ars(TOTAL),
                        'ICBC — MERCADERÍA: $ 25.000,00', 'TOTAL: $ 30.000,00', 'ICBC — MERCADERÍA: $ 30.000,00', 'TOTAL: $ 35.000,00', 'MERCADERÍA COBRADA'] if norm(x) not in t]
    return falt, [x for x in FALLA if x in t]
async def main():
    srv = servir(DIST, u.PORT)
    try:
        async with async_playwright() as p:
          b = await p.chromium.launch()
          try:
            ctx = await b.new_context(viewport={'width': 1366, 'height': 900}, locale='es-AR', timezone_id='America/Argentina/Mendoza', accept_downloads=True)
            pg = await ctx.new_page(); dialogos = []
            pg.on('dialog', lambda d: (dialogos.append(d.message), asyncio.ensure_future(d.accept())))
            await pg.goto(f'http://127.0.0.1:{u.PORT}/'); await pg.evaluate('()=>localStorage.clear()'); await u.login(pg, 'admin@okdespacho.demo'); await u.builder(pg)
            await pg.fill('#ids', ' '.join(ORD)); await pg.click('#btnSearch'); await pg.wait_for_timeout(3000)
            for o, f in [('27901', 'cobradoMain'), ('27903', 'cobradoMain'), ('27903', 'cobradoShip')]:   # marcas del operario, con el selector de la fila
                rid = await pg.evaluate(f'()=>RouteStore.rows.find(r=>String(r.mainOrder)==="{o}").id')
                await pg.select_option(f'tr.main-row[data-id="{rid}"] select[data-f="{f}"]', 'Sí'); await pg.wait_for_timeout(300)
            pisos = json.load(open(os.path.join(FIX, 'pisos.json')))   # = noc_sheet_floors del servidor
            await pg.evaluate('(f)=>{ const k="okd_online_demo_v2", d=JSON.parse(localStorage.getItem(k)); d.qaFloors=f; localStorage.setItem(k, JSON.stringify(d)); window.OKD_ONLINE.api.db.qaFloors=f; }', pisos)
            await pg.evaluate('''async()=>{ RouteStore.rows.forEach(r=>{ r.acks=r.acks||{}; baseStatus(r).issues.filter(canAck).forEach(i=>{ r.acks[ackKey(i)]=new Date().toISOString(); }); });
                CalculationEngine.computeAll(RouteStore.rows); await RouteStore.flush(); }''')
            sid = await pg.evaluate('()=>RouteStore.sheetId')
            # (1) BORRADOR
            f0 = {x['o']: x for x in await pg.evaluate(FILAS)}
            res('MP-01 BORRADOR antes de las notas: 27889 = ICBC $39.528,00 + SIMPLY $18.000,00 = $57.528,00; marcas del operario guardadas',
                (r2(f0['27889']['merc']), r2(f0['27889']['envio']), r2(f0['27889']['monto'])) == (39528.0, 18000.0, 57528.0) and f0['27901']['cm'] == 'Sí' and f0['27903']['cs'] == 'Sí', f0)
            # (2) VENTANA DE PUBLICACIÓN: las notas se aplican solas (27905 la elige el operario: segunda entrega del mismo cliente)
            await pg.evaluate('''()=>{ window.print=()=>{ window.__impreso=(document.getElementById("printArea")||{innerText:""}).innerText; };
                const P=Publisher, o=P.ajustarPisos.bind(P); P.ajustarPisos=async(...a)=>{ const r=await o(...a); if(!a[3]) window.__piso={avisos:r, filas:RouteStore.rows.filter(x=>x.sale).map(x=>{const n=Money.net(x); return [String(x.mainOrder), n.main, n.ship, x.nocApplied||0]})}; return r; }; }''')
            await pg.evaluate('()=>Publisher.open()'); await pg.wait_for_selector('#publishModal', timeout=15000); await pg.wait_for_timeout(4500)
            if await pg.locator('.nocrow[data-comp*="0020-00000446"] [data-nocok]').count():
                await pg.locator('.nocrow[data-comp*="0020-00000446"] [data-nocok]').first.click(); await pg.wait_for_timeout(2500)
            for _ in range(8):
                if not await pg.locator('#pubPend [data-pack]:not(:checked)').count(): break
                await pg.evaluate('()=>{const c=document.querySelector("#pubPend [data-pack]:not(:checked)"); if(c) c.click();}'); await pg.wait_for_timeout(2300)
            f1 = {x['o']: x for x in await pg.evaluate(FILAS)}
            m_borr = await pg.evaluate(MODELO)
            xl_f = await excel_actual(pg, os.path.join(OUT, f'{MODO}_borrador.xlsx'))
            pdfb = await pg.evaluate('''()=>{ const by=PdfExporter.bytesFromModel(ExportModel.build()); const u8=new Uint8Array(by); let t=''; for(let i=0;i<u8.length;i+=0x8000) t+=String.fromCharCode(...u8.subarray(i,i+0x8000)); return btoa(t); }''')
            open(os.path.join(OUT, f'{MODO}_borrador.pdf'), 'wb').write(base64.b64decode(pdfb))
            botones = await pg.evaluate('()=>["btnPrint","btnPdf","btnExport"].map(i=>i+(document.getElementById(i).hidden?" oculto":" visible"))')
            mal = coherencia(m_borr['filas']); mal_xl = coherencia(xl_f)
            res('MP-02 SALIDA DEL BORRADOR con las notas ya aplicadas (DESCARGAR EXCEL, la única visible: ' + ', '.join(botones) + '): en cada fila «Monto» = TOTAL de «Modo de pago» y mercadería + envío = TOTAL (modelo y archivo .xlsx)',
                not mal and not mal_xl and len(xl_f) == len(ORD), {'modelo: filas que se contradicen': mal, 'EXCEL: filas que se contradicen': mal_xl, 'excel 27889': xl_f.get('27889'), 'notas aplicadas': {o: f1[o]['noc'] for o in f1}})
            # (3) UN CLIC
            n0 = await pg.evaluate('()=>((window.OKD_ONLINE.api.db||{}).routes2||[]).length'); d0 = len(dialogos)
            boton = await pg.evaluate('()=>({t:(document.getElementById("pubGo")||{}).textContent, ok:!(document.getElementById("pubGo")||{disabled:true}).disabled})')
            await pg.evaluate('()=>{ const g=document.getElementById("pubGo"); g.click(); g.click(); }')
            for _ in range(90):
                await pg.wait_for_timeout(500)
                if not await pg.locator('#publishModal').count(): break
            await pg.wait_for_timeout(2500)
            err = await pg.evaluate('()=>{const e=document.getElementById("pubErr"); return e&&!e.hidden?e.innerText:null}')
            n1 = await pg.evaluate('()=>((window.OKD_ONLINE.api.db||{}).routes2||[]).length')
            res(f'MP-03 «{"PUBLICAR HOJA" if MODO == "publicar" else "DESPACHAR E IMPRIMIR"}» en UN clic, sin avisos obligatorios, permisos ni pasos nuevos',
                boton['ok'] and n1 == n0 + 1 and not err and len(dialogos) == d0, {'boton': boton, 'hojas': [n0, n1], 'error': err, 'dialogos': dialogos[d0:]})
            piso = await pg.evaluate('()=>window.__piso')
            pf = {x[0]: x for x in (piso or {}).get('filas', [])}
            esp_piso = {o: [EXP[o][0], EXP[o][1]] for o in ORD}
            res('MP-04 CONTROL DE PISO: libera las notas de 27889 (perforaban el piso $39.528,00) y la de 27907 (un centavo); conserva la de 27905 (justo en el piso) · importes finales por parada',
                piso and all([r2(pf[o][1]), r2(pf[o][2])] == esp_piso[o] for o in ORD) and pf['27889'][3] == 0 and pf['27907'][3] == 0 and r2(pf['27905'][3]) == 5000,
                piso)
            det = await pg.evaluate(f'''async()=>{{ const db=window.OKD_ONLINE.api.db; const rs=(db.routes2||[]).filter(x=>x.sheet_key==="{sid}"); if(!rs.length) return null;
              const d=await window.OKD_ONLINE.api.routeDetail(rs[0].id); const r=d.route||d; return {{id:rs[0].id, number:rs[0].number,
              paradas:r.stops.map(s=>[String((s.order_numbers||[])[0]), Number(s.merchandise_amount||0), Number(s.shipping_fee||0)]), pm:r.sheet_snapshot.pdf_model}}; }}''')
            par = {x[0]: [r2(x[1]), r2(x[2])] for x in det['paradas']}
            res('MP-05 PARADA PUBLICADA: mercadería y envío por separado, al centavo (27889 = $39.528,00 + $18.000,00)', par == esp_piso, {'publicado': par, 'esperado': esp_piso})
            m_pub = await pg.evaluate(MODELO, det['pm'])
            falt = esperado_modelo(m_pub); mal = coherencia(m_pub['filas'])
            res('MP-06 MODELO DE IMPRESIÓN publicado: «Monto» y «Modo de pago» con los mismos importes finales; subtotal por cliente y por medio coherente', not falt and not mal, {'faltan': falt, 'contradicciones': mal, 'filas': m_pub['filas'], 'subs': m_pub['subs']})
            b64 = await pg.evaluate(f'''()=>{{const db=window.OKD_ONLINE.api.db; const k=Object.keys(db.pdfStore||{{}}).find(p=>p.startsWith("{det['id']}/")); return k?db.pdfStore[k]:null}}''')
            t_pub = pdf_txt(base64.b64decode(b64)) if b64 else ''; open(os.path.join(OUT, f'{MODO}_pdf_publicado.pdf'), 'wb').write(base64.b64decode(b64 or ''))
            falt, sob = esperado_texto(t_pub)
            res('MP-07 TEXTO DEL PDF GUARDADO: «ICBC — MERCADERÍA: $ 39.528,00 · SIMPLY — ENVÍO: $ 18.000,00 · TOTAL: $ 57.528,00» y ninguno de los importes con notas liberadas', bool(b64) and not falt and not sob, {'faltan': falt, 'sobran': sob})
            if MODO == 'despachar':   # impresión directa: la que se abre sola al despachar (camino distinto al PDF guardado)
                for _ in range(20):
                    if await pg.evaluate('()=>!!window.__impreso'): break
                    await pg.wait_for_timeout(500)
                imp = norm(await pg.evaluate('()=>window.__impreso||""'))
                filas_imp = await pg.evaluate('''()=>[...document.querySelectorAll("#printArea table.pt tbody tr")].filter(t=>!t.classList.contains("psub")).map(t=>[...t.children].map(c=>{
                    const sp=[...c.querySelectorAll(':scope > span[style*="block"]')]; if(!sp.length) return c.textContent.trim();
                    return sp.map(x=>{ const l=x.querySelector(".pl"); return l ? l.textContent+" "+x.textContent.slice(l.textContent.length) : x.textContent; }).join(" | "); }))''')
                pie = norm(await pg.evaluate('()=>{const f=document.querySelector("#printArea table.pt tfoot"); return f?f.textContent:""}'))
                # evidencia: la MISMA área de impresión (#printArea, con los estilos de la página) en un PDF aparte
                html = await pg.evaluate('''()=>'<!doctype html><html><head><meta charset="utf-8">'+[...document.querySelectorAll('style,link[rel="stylesheet"]')].map(x=>x.outerHTML).join('')+
                    '<style>@media print{body>*{display:none!important}#printArea{display:block!important}}#printArea{display:block!important}</style></head><body>'+document.getElementById('printArea').outerHTML+'</body></html>' ''')
                p2 = await ctx.new_page(); await p2.goto(f'http://127.0.0.1:{u.PORT}/'); await p2.set_content(html); await p2.wait_for_timeout(600)
                await p2.pdf(path=os.path.join(OUT, f'{MODO}_impresion_directa.pdf'), landscape=True, print_background=True); await p2.close()
                imp_m = {}
                for c in filas_imp:
                    o = next((x for x in ORD if x in ' '.join(c[:3])), None)
                    if o: imp_m[o] = {'monto': next((x for x in c if re.fullmatch(r'\$ [\d.]+,\d{2}', x)), ''), 'pago': next((x for x in c if 'TOTAL:' in x or x.startswith('ICBC $')), '')}
                ok = bool(imp) and all(imp_m.get(o, {}).get('monto') == ars(sum(EXP[o])) and imp_m.get(o, {}).get('pago') == PAGO[o] for o in ORD) and ars(TOTAL) in pie and not any(x in imp for x in FALLA)
                res('MP-08 IMPRESIÓN DIRECTA de «Despachar e imprimir»: en cada fila «Monto» y «Modo de pago» iguales a la parada publicada, y TOTAL A COBRAR ' + ars(TOTAL), ok,
                    {'filas impresas': imp_m, 'pie': pie, 'sobran': [x for x in FALLA if x in imp]})
            # VER HOJA → PDF descargado; y PDF regenerado desde lo publicado
            await pg.evaluate('()=>{location.hash="#/historial"}'); await pg.wait_for_timeout(1500)
            await pg.fill('#hfNumber', det['number']); await pg.click('#hfGo'); await pg.wait_for_timeout(900)
            await pg.locator('#hList tr[data-rid]', has_text=det['number']).locator('[data-view]').first.click(); await pg.wait_for_timeout(2000)
            await pg.click('#vhFullSec > summary'); await pg.wait_for_timeout(900)
            async with pg.expect_download(timeout=20000) as dl:
                await pg.locator('#hPdfs [data-pdf]').first.click()
            d = await dl.value; path = os.path.join(OUT, f'{MODO}_ver_hoja_{d.suggested_filename}'); await d.save_as(path)
            t_vh = pdf_txt(open(path, 'rb').read()); falt, sob = esperado_texto(t_vh)
            res('MP-09 «VER HOJA» → PDF descargado: igual al guardado, al centavo', not falt and not sob and t_vh == t_pub, {'faltan': falt, 'sobran': sob})
            b64r = await pg.evaluate(f'''async()=>{{ const s=await window.OKD_ONLINE.api.routePdfSnapshot("{det['id']}"); const by=await window.OKD_LEGACY.pdfBytes(s.pdf_model); const u8=new Uint8Array(by); let t=''; for(let i=0;i<u8.length;i+=0x8000) t+=String.fromCharCode(...u8.subarray(i,i+0x8000)); return btoa(t); }}''')
            t_re = pdf_txt(base64.b64decode(b64r)); falt, sob = esperado_texto(t_re)
            res('MP-10 PDF REGENERADO desde los datos publicados: mismos importes y textos', not falt and not sob, {'faltan': falt, 'sobran': sob})
            # BORRADOR REABIERTO
            await pg.reload(); await pg.wait_for_timeout(2500); await u.builder(pg)
            if await pg.evaluate('()=>RouteStore.sheetId') != sid: await pg.evaluate(f'async()=>{{ try {{ await SheetTabs.switchTo("{sid}"); }} catch(e) {{}} }}'); await pg.wait_for_timeout(1500)
            f2 = {x['o']: [r2(x['merc']), r2(x['envio'])] for x in await pg.evaluate(FILAS)}
            m_re = await pg.evaluate(MODELO); falt = esperado_modelo(m_re); mal = coherencia(m_re['filas'])
            xl_re = await excel_actual(pg, os.path.join(OUT, f'{MODO}_reabierto.xlsx'))
            falt_xl = [o for o in ORD if xl_re.get(o) != {'monto': ars(sum(EXP[o])), 'pago': PAGO[o].replace('—', '-')} and xl_re.get(o) != {'monto': ars(sum(EXP[o])), 'pago': PAGO[o]}]
            res('MP-11 BORRADOR REABIERTO: mismos importes que lo publicado; su modelo y su Excel (.xlsx) sin columnas contradictorias, fila por fila', f2 == esp_piso and not falt and not mal and not falt_xl,
                {'reabierto': f2, 'faltan': falt, 'contradicciones': mal, 'excel distinto en': {o: xl_re.get(o) for o in falt_xl}})
            res('MP-12 sin diálogos ni confirmaciones del navegador en todo el recorrido', not dialogos, dialogos)
          finally: await b.close()
    finally: srv.shutdown()
    print('TOTAL', sum(1 for r in R if r[1] == 'PASS'), 'PASS /', sum(1 for r in R if r[1] == 'FAIL'), 'FAIL · esperados', EXPECTED)
    json.dump(R, open(os.path.join(OUT, f'{MODO}_resultados.json'), 'w'), ensure_ascii=False, indent=1)
    return R
if __name__ == '__main__':
    try: rr = asyncio.run(main())
    except Exception as e: traceback.print_exc(); print('ERROR:', repr(e)); sys.exit(2)
    if len(rr) != EXPECTED: print('ERROR: se ejecutaron %d de %d' % (len(rr), EXPECTED)); sys.exit(2)
    sys.exit(1 if any(r[1] != 'PASS' for r in rr) else 0)
