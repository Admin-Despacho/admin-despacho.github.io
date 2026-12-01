#!/usr/bin/env python3
"""Informes Cianbox SINTÉTICOS para PUBLICAR EN UN CLIC: borrador de OCHO paradas con los casos de la aceptación (clientes inventados).
Uso: python3 tests/e2e/generate_synthetic_un_clic.py [carpeta] [--interno]
--interno: estado SIN regla de transportista (TRANSPORTE INTERNO → «PUBLICAR HOJA»; facturas de 27660 en orden A,B); si no, «Facturado UCO» →
«DESPACHAR E IMPRIMIR» (facturas de 27660 en orden INVERSO B,A). QA/un_clic/puente.mjs carga en el servidor real los MISMOS saldos, salvo 27716."""
import sys, json
from pathlib import Path
if len(sys.argv) < 2 or sys.argv[1].startswith('--'): sys.argv.insert(1, '/tmp/un_clic_fix')
INTERNO = '--interno' in sys.argv; ESTADO = 'Facturado' if INTERNO else 'Facturado UCO'
sys.argv = [x for x in sys.argv if x != '--interno']
src = Path(__file__).with_name('generate_synthetic_excel.py').read_text(encoding='utf-8')
ns = {'__name__': 'gen'}; exec(src.split('# Campos reales reconocidos')[0], ns)
write_xlsx, OUT = ns['write_xlsx'], Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
ph = ["Fecha","Pedido Nº","Vendedor","Estado","Cliente","Zona","Categoría Cl.","Producto","Marca","Categoría","Cant.","Moneda","Cotización","Neto U.","IVA Unit.","Subtotal Pesos","Observaciones","Factura"]
# pedido: cliente, documento, facturas [(comprobante, importe del pedido, saldo, cuotas [(vto, saldo)] o None)], NOC o None, envío (pedido, NDP, importe) o None, plan (factura financiada) o None
A = ("FAC [A] 0020-00040001", 50000.00, 50000.00, [("2026-12-10", 25000.00), ("2027-01-10", 25000.00)]); B = ("FAC [A] 0020-00040002", 20000.00, 20000.00, None)
P = {
  27564: ("QA CENTAVOS", "30711000017", [("FAC [A] 0020-00010001", 242944.00, 242944.00, None)], None, (27565, "NDP [X] 0020-00010002", 2000.00), None),
  27691: ("QA DECISIVO", "30710000010", [("FAC [A] 0020-00002395", 248131.70, 248131.70, None)], ("NOC [A] 0020-00000170", 121103.00), None, None),
  27692: ("QA LIMITE EXACTO", "30720000020", [("FAC [A] 0020-00020200", 100000.00, 80000.00, None)], ("NOC [A] 0021-00000910", 20000.00), None, None),
  27603: ("QA UN CENTAVO", "30733000037", [("FAC [A] 0020-00010021", 100000.00, 80000.00, None)], ("NOC [A] 0021-00000902", 20000.01), None, None),
  27650: ("VICE QA", "30790000097", [("NDP [X] 0020-00008826", 1363125.00, 1363125.00, None)], ("NOC [A] 0020-00000195", 2236.35), None, "NDP [X] 0020-00008826"),
  27655: ("VICE QA", "30790000097", [("FAC [A] 0020-00010101", 20000.00, 20000.00, None)], None, None, None),
  27716: ("QA BORRADOR ANTIGUO", "30800000008", [("FAC [A] 0020-00020016", 431389.00, 431389.00, None)], ("NOC [A] 0021-00000916", 10000.00), (27717, "NDP [X] 0020-00020017", 2000.00), None),
  27660: ("QA VARIAS FACTURAS", "30860000068", [A, B] if INTERNO else [B, A], ("NOC [A] 0021-00000960", 1500.00), (27661, "NDP [X] 0020-00040003", 2000.00), A[0]),
  27608: ("QA SOBRANTE", "30777000077", [("FAC [A] 0020-00010071", 9000.00, 9000.00, None)], None, None, None),
  27609: ("QA OTRA HOJA", "30788000087", [("FAC [A] 0020-00010081", 7000.00, 7000.00, None)], None, None, None),
}
CC = {"30711000017": 244940.43}
orders = [ph]; saldo = [["Cliente","Nombre fantasía","CUIT","F. Emisión","F. Vencimiento","Comprobante","Moneda","Tasa de cambio","Monto original","Ventas","Cobros","Saldo Comp.","Saldo","Vendedor","Zona"]]
ctacte = [["Cliente","Nombre fantasía","CUIT","Saldo Anterior","Ventas","Cobros","Saldo","Vendedor Asignado","Localidad","Provincia","Teléfono"]]
deuda = {}
for num, (name, doc, facs, noc, env, plan) in P.items():
    for fac, imp, sal, cuotas in facs:
        orders.append(["2026-11-25", num, "Operador QA", ESTADO, name, "04 VALLE DE UCO - QA", None, f"[QA{num}] PRODUCTO DE PRUEBA", "QA", "Accesorios", 1, "$", 1, imp, 0, imp, "", fac])
        for vto, s in (cuotas or [("2026-12-05", sal)]):   # Cianbox repite el MONTO ORIGINAL en cada cuota
            saldo.append([name, name, doc, "2026-11-25", vto, fac, "Peso", 1, imp, imp, imp - sal if not cuotas else 0, s, 0, "Operador QA", "ZONA ESTE"])
        deuda[doc] = deuda.get(doc, 0) + sal
    if env:
        orders.append(["2026-11-25", env[0], "Operador QA", ESTADO, name, "04 VALLE DE UCO - QA", None, "[ENVIO - UCO] ENVIO A DOMICILIO", "QA", "Envíos", 1, "$", 1, env[2], 0, env[2], f"ENVIO DEL PEDIDO {num}", env[1]])
        saldo.append([name, name, doc, "2026-11-25", "2026-12-05", env[1], "Peso", 1, env[2], env[2], 0, env[2], 0, "Operador QA", "ZONA ESTE"]); deuda[doc] += env[2]
    if noc: saldo.append([name, name, doc, "2026-11-20", "2026-11-30", noc[0], "Peso", 1, -noc[1], -noc[1], 0, -noc[1], 0, "Operador QA", "ZONA ESTE"])
vistos = set()
for num, (name, doc, *_r) in P.items():
    if doc in vistos: continue
    vistos.add(doc); cc = CC.get(doc, deuda[doc]); ctacte.append([name, name, doc, 0, cc, 0, cc, "Operador QA", "San Martín", "Mendoza", "0000000000"])
write_xlsx(OUT / "informe_pedidos_un_clic.xlsx", {"pedidos": orders})
write_xlsx(OUT / "saldo_comprobante_un_clic.xlsx", {"Clientes": saldo})
write_xlsx(OUT / "saldo_cuenta_corriente_un_clic.xlsx", {"Clientes": ctacte})
(OUT / "datos_servidor.json").write_text(json.dumps({str(k): {"doc": v[1], "facs": [{"fac": f[0], "saldo": f[2], "imp": f[1], "cuotas": f[3]} for f in v[2]], "env": v[4], "plan": v[5]} for k, v in P.items()}), encoding='utf-8')
print("3 informes sintéticos (un clic) en", OUT)
