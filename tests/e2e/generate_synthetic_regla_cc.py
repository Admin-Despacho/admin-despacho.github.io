#!/usr/bin/env python3
"""Informes Cianbox FICTICIOS · regla «cuenta corriente supera la factura» (07/12/2026). Clientes, CUIT y comprobantes inventados.
Escribe las tres planillas del Constructor y datos_regla.json con los MISMOS saldos para la base real (QA/regla_cc/puente_regla.mjs).
Uso: python3 tests/e2e/generate_synthetic_regla_cc.py <carpeta> [estado]   (estado: «Facturado» → transporte interno · «Facturado UCO» → despachar)"""
import sys, json
from pathlib import Path
src = Path(__file__).with_name('generate_synthetic_excel.py').read_text(encoding='utf-8')
ns = {'__name__': 'gen'}; exec(src.split('# Campos reales reconocidos')[0], ns)
write_xlsx, OUT = ns['write_xlsx'], Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
EST = sys.argv[2] if len(sys.argv) > 2 else 'Facturado'
def cuit(b):
    w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; s = sum(x * int(d) for x, d in zip(w, b)); v = 11 - s % 11
    return b + str(0 if v == 11 else 9 if v == 10 else v)
# pedido: cliente, cuit, cuenta corriente, facturas [(comp, importe original, saldo, saldada?, cuotas)], envío (pedido, NDP, importe) | None, NOC [(comp, importe)], plan (comp) | None
P = {
  '27889': ('QA HOJA 59', cuit('2099102788'), 4750712.41, [('FAC [A] 0020-00002452', 39528.00, 39528.00, False, None)], ('27891', 'NDP [X] 0020-00009053', 18000.00),
            [('NOC [A] 0020-00000444', 10253.00), ('NOC [A] 0020-00000445', 13100.40)], None),
  '30001': ('QA PAGO PARCIAL', cuit('2099103000'), 150000.00, [('FAC [A] 0020-00003001', 100000.00, 60000.00, False, None)], None, [('NOC [A] 0020-00000601', 15000.00)], None),
  '31001': ('QA UN CENTAVO MAS', cuit('2099103100'), 100000.01, [('FAC [A] 0020-00003101', 100000.00, 100000.00, False, None)], None, [('NOC [A] 0020-00000611', 5000.00)], None),
  '32001': ('QA CC IGUAL', cuit('2099103200'), 100000.00, [('FAC [A] 0020-00003201', 100000.00, 100000.00, False, None)], None, [('NOC [A] 0020-00000621', 5000.00)], None),
  '33001': ('QA SALDADA', cuit('2099103300'), 250000.00, [('FAC [A] 0020-00003301', 50000.00, 0.00, False, None)], ('33002', 'NDP [X] 0020-00009301', 4000.00), [('NOC [A] 0020-00000631', 3000.00)], None),
  '33101': ('QA SALDADA ENVIO COBRADO', cuit('2099103310'), 250000.00, [('FAC [A] 0020-00003311', 50000.00, 0.00, False, None)], ('33102', 'NDP [X] 0020-00009311', 4000.00), [], None),
  '34001': ('QA DOS FACTURAS', cuit('2099103400'), 200000.00, [('FAC [A] 0020-00003401', 50000.00, 50000.00, False, None), ('FAC [A] 0020-00003402', 300000.00, 120000.00, False, None)], None, [('NOC [A] 0020-00000641', 7000.00)], None),
  '36001': ('QA NOC VALIDA', cuit('2099103600'), 100000.00, [('FAC [A] 0020-00003601', 100000.00, 80000.00, False, None)], None, [('NOC [A] 0020-00000661', 20000.00)], None),
  '36101': ('QA CAMBIO DE SALDO', cuit('2099103610'), 100000.00, [('FAC [A] 0020-00003611', 100000.00, 80000.00, False, None)], None, [('NOC [A] 0020-00000671', 20000.00)], None),   # CC sube a $100.000,01 antes del clic
  '37001': ('QA MERCADERIA COBRADA', cuit('2099103700'), 500000.00, [('FAC [A] 0020-00003701', 60000.00, 60000.00, False, None)], ('37002', 'NDP [X] 0020-00009371', 4000.00), [], None),
}
MARCAS = {'33101': {'cobradoShip': 'Sí'}, '37001': {'cobradoMain': 'Sí'}}   # marcas del operario
import os
if os.environ.get('REPRO') == '04-000024':   # réplica FICTICIA de la hoja 04-000024 (VASCA, 07/12): tres pedidos marcados «Mercadería cobrada»
    P = {'27902': ('QA MALARGUE', cuit('2099202790'), 500402.51, [('NDP [X] 0020-00009100', 565057.30, 565057.30, False, None)], None, [('NOC [A] 0013-00003393', 35581.80)], None),
         '27925': ('QA SAN RAFAEL', cuit('2099202792'), 204583.99, [('NDP [X] 0020-00009105', 204583.99, 204583.99, False, None)], None, [], None),
         '27901': ('QA SAN RAFAEL 2', cuit('2099202790'[:9] + '1'), 152824.00, [('FAC [A] 0020-00002461', 152824.00, 152824.00, False, None)], None, [], None),
         # 09/12 · V3: envío con cuenta corriente MENOR que el envío, y envío + importe cargado a mano
         '27950': ('QA ENVIO CORTO', cuit('2099202795'), 5000.00, [('FAC [A] 0020-00002495', 100000.00, 100000.00, False, None)], ('27951', 'NDP [X] 0020-00009195', 10000.00), [], None),
         '27960': ('QA CARGA MANUAL', cuit('2099202796'), 90000.00, [('FAC [A] 0020-00002496', 100000.00, 100000.00, False, None)], ('27961', 'NDP [X] 0020-00009196', 10000.00), [], None)}
    MARCAS = {'27925': {'cobradoMain': 'Sí'}, '27901': {'cobradoMain': 'Sí'}}   # 27902 (Lucero) SIN marcar, como en la hoja real
    # V4 · movimientos contables del cliente en el Saldo comprobante (créditos = saldo negativo), como en los datos reales de Lucero (07/12)
    EXTRA = {'27902': [('NDP [X] 0020-00007443', 797410.40, 401.00), ('REC [X] 0013-00115725', 832128.11, -28121.00), ('REC [X] 0013-00118262', 241087.00, -1103.59)],
             '27950': [('REC [X] 0013-00119500', 105000.00, -105000.00)], '27960': [('REC [X] 0013-00119600', 20000.00, -20000.00)]}
    # 27970 · INCONSISTENCIA: la cuenta corriente ($60.000) es menor que la factura ($100.000) y NO hay créditos que lo expliquen
    P['27970'] = ('QA CC INCONSISTENTE', cuit('2099202797'), 60000.00, [('FAC [A] 0020-00002497', 100000.00, 100000.00, False, None)], None, [], None)
    if os.environ.get('REPRO_ESCENARIO') == 'hoy':   # 09/12: pago REP $500.402,51 → NDP con saldo $64.654,79, créditos $64.806,39, cuenta corriente $0
        P['27902'] = ('QA MALARGUE', cuit('2099202790'), 0.00, [('NDP [X] 0020-00009100', 565057.30, 64654.79, False, None)], None, [('NOC [A] 0013-00003393', 35581.80)], None)
        EXTRA['27902'].append(('REP [X] 0014-00003862', 500402.51, 0.00))
if os.environ.get('REPRO') == 'definitivos':   # 10/12/2026 · publicación con importes definitivos y «Guardar importe» (todo FICTICIO)
    P = {'28021': ('QA SIN CUENTA', cuit('2099302802'), None, [('FAC [A] 0020-00028021', 94941.00, 94941.00, False, None)], None, [], None),   # falta en la cuenta corriente
         '28022': ('QA OTRA CUENTA', cuit('2099302803'), None, [('FAC [A] 0020-00028022', 50000.00, 50000.00, False, None)], None, [], None),   # CUIT distinto en la cuenta corriente
         '28023': ('QA SIN FACTURA', cuit('2099302804'), 30000.00, [('', 30000.00, None, False, None)], None, [], None),                        # pedido sin factura ni saldo
         '28030': ('QA DECISIVA', cuit('2099302805'), 110000.00, [('FAC [A] 0020-00028030', 100000.00, 100000.00, False, None)], ('28031', 'NDP [X] 0020-00028031', 10000.00), [], None),
         '27902': ('QA MALARGUE', cuit('2099202790'), 500402.51, [('NDP [X] 0020-00009100', 565057.30, 565057.30, False, None)], None, [('NOC [A] 0013-00003393', 35581.80)], None)}
    MARCAS = {}
    EXTRA = {'27902': [('NDP [X] 0020-00007443', 797410.40, 401.00), ('REC [X] 0013-00115725', 832128.11, -28121.00), ('REC [X] 0013-00118262', 241087.00, -1103.59)]}
    EXTRA_CC = [('QA OTRA CUENTA', cuit('2099302809'), 50000.00)]   # la cuenta corriente trae OTRO cliente con el mismo nombre (otro CUIT)
ph = ["Fecha","Pedido Nº","Vendedor","Estado","Cliente","Zona","Categoría Cl.","Producto","Marca","Categoría","Cant.","Moneda","Cotización","Neto U.","IVA Unit.","Subtotal Pesos","Observaciones","Factura"]
orders = [ph]
saldo = [["Cliente","Nombre fantasía","CUIT","F. Emisión","F. Vencimiento","Comprobante","Moneda","Tasa de cambio","Monto original","Ventas","Cobros","Saldo Comp.","Saldo","Vendedor","Zona"]]
ctacte = [["Cliente","Nombre fantasía","CUIT","Saldo Anterior","Ventas","Cobros","Saldo","Vendedor Asignado","Localidad","Provincia","Teléfono"]]
srv = {'clientes': {}, 'docs': [], 'indice': {}, 'planes': [], 'marcas': MARCAS}
EXTRA = globals().get('EXTRA', {})
obs = "M/Pago : Transferencia bancaria directa | Dirección: Calle Ficticia 123, Junín | Método de Envio : Envío a domicilio"
for num, (name, doc, cc, facs, env, nocs, plan) in P.items():
    if cc is not None: srv['clientes'][doc] = {'nombre': name, 'cc': cc}
    for fac, imp, sal, saldada, cuotas in facs:
        orders.append(["2026-12-05", int(num), "Web", EST, name, "01 ZONA ESTE - QA", None, f"[QA{num}] PRODUCTO DE PRUEBA", "QA", "Accesorios", 1, "$", 1, imp, 0, imp, obs, fac or None])
        if not fac: continue   # pedido SIN factura: no figura en el Saldo comprobante ni en el índice
        if not saldada:   # factura saldada: figura en el Saldo comprobante con Saldo Comp. $0 (cobros = monto)
            for vto, s in (cuotas or [("2026-12-05", sal)]):   # Cianbox repite el MONTO ORIGINAL en cada cuota
                saldo.append([name, name, doc, "2026-11-25", vto, fac, "Peso", 1, imp, imp, imp - sal if not cuotas else 0, s, 0, "Web", "ZONA ESTE"])
        for vto, s in (cuotas or [("2026-12-05", sal if not saldada else imp)]):
            srv['docs'].append({'cuit': doc, 'comp': fac, 'imp': imp, 'saldo': s, 'due': vto, 'saldada': saldada})
        srv['indice'].setdefault(num, []).append(fac)
    if env:
        orders.append(["2026-12-05", int(env[0]), "Web", EST, name, "01 ZONA ESTE - QA", None, "[ENVIO - QA] ENVIO A DOMICILIO", "QA", "Envíos", 1, "$", 1, env[2], 0, env[2], f"ENVIO DEL PEDIDO {num}", env[1]])
        saldo.append([name, name, doc, "2026-11-25", "2026-12-05", env[1], "Peso", 1, env[2], env[2], 0, env[2], 0, "Web", "ZONA ESTE"])
        srv['docs'].append({'cuit': doc, 'comp': env[1], 'imp': env[2], 'saldo': env[2], 'due': '2026-12-05', 'saldada': False}); srv['indice'][env[0]] = [env[1]]
    for comp, n in nocs:   # NOC abierta en el Saldo comprobante y NO reflejada en la cuenta corriente
        saldo.append([name, name, doc, "2026-11-20", "2026-11-30", comp, "Peso", 1, -n, -n, 0, -n, 0, "Web", "ZONA ESTE"])
        srv['docs'].append({'cuit': doc, 'comp': comp, 'imp': -n, 'saldo': -n, 'due': '2026-11-30', 'saldada': False})
    for comp, imp, sal in EXTRA.get(num, []):   # otros comprobantes del cliente (V4: créditos documentados y saldos menores)
        saldo.append([name, name, doc, "2026-11-20", "2026-11-30", comp, "Peso", 1, imp, imp if sal >= 0 else 0, imp - sal if sal >= 0 else imp - sal, sal, 0, "Web", "ZONA ESTE"])
        srv['docs'].append({'cuit': doc, 'comp': comp, 'imp': imp, 'saldo': sal, 'due': '2026-11-30', 'saldada': False})
    if plan:
        f = next(x for x in facs if x[0] == plan); srv['planes'].append({'cuit': doc, 'comp': plan, 'saldo': f[2], 'cuotas': f[4]})
    if cc is not None: ctacte.append([name, name, doc, 0, cc, 0, cc, "Web", "Junín", "Mendoza", "2610000000"])
for name, doc, cc in globals().get('EXTRA_CC', []):
    srv['clientes'][doc] = {'nombre': name, 'cc': cc}; ctacte.append([name, name, doc, 0, cc, 0, cc, "Web", "Junín", "Mendoza", "2610000000"])
write_xlsx(OUT / "informe_pedidos_cc.xlsx", {"pedidos": orders})
write_xlsx(OUT / "saldo_comprobante_cc.xlsx", {"Clientes": saldo})
write_xlsx(OUT / "saldo_cuenta_corriente_cc.xlsx", {"Clientes": ctacte})
(OUT / "datos_regla.json").write_text(json.dumps(srv, ensure_ascii=False), encoding='utf-8')
print("informes ficticios (regla CC > factura) en", OUT, "·", EST)
