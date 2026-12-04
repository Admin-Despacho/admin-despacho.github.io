#!/usr/bin/env python3
"""Informes Cianbox SINTÉTICOS · «MERCADERÍA COBRADA» en el PDF (casos de las hojas 04-000022 y 07-000010, clientes inventados).
Uso: python3 tests/e2e/generate_synthetic_cobrada.py [carpeta] [--interno]
--interno: TRANSPORTE INTERNO («PUBLICAR HOJA»); si no, «Facturado UCO» («DESPACHAR E IMPRIMIR»).
QA/un_clic/puente.mjs carga en el servidor real los MISMOS saldos (datos_servidor.json): todas las facturas con su saldo COMPLETO pendiente."""
import sys, json
from pathlib import Path
if len(sys.argv) < 2 or sys.argv[1].startswith('--'): sys.argv.insert(1, '/tmp/cobrada_fix')
INTERNO = '--interno' in sys.argv; ESTADO = 'Facturado' if INTERNO else 'Facturado UCO'
sys.argv = [x for x in sys.argv if x != '--interno']
src = Path(__file__).with_name('generate_synthetic_excel.py').read_text(encoding='utf-8')
ns = {'__name__': 'gen'}; exec(src.split('# Campos reales reconocidos')[0], ns)
write_xlsx, OUT = ns['write_xlsx'], Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
def cuit(b):   # CUIT válido (dígito verificador) a partir de 10 dígitos inventados
    w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; s = sum(x * int(d) for x, d in zip(w, b)); v = 11 - s % 11
    return b + str(0 if v == 11 else 9 if v == 10 else v)
ph = ["Fecha","Pedido Nº","Vendedor","Estado","Cliente","Zona","Categoría Cl.","Producto","Marca","Categoría","Cant.","Moneda","Cotización","Neto U.","IVA Unit.","Subtotal Pesos","Observaciones","Factura"]
A = ("FAC [A] 0020-00090101", 50000.00, 50000.00, [("2026-12-10", 25000.00), ("2027-01-10", 25000.00)]); B = ("FAC [A] 0020-00090102", 20000.00, 20000.00, None)
UNO, DOS, ENV1, ENV2, ORD_, MIX = (cuit(x) for x in ("3071110001", "3072220002", "3073330003", "3074440004", "3075550005", "3076660006"))
# pedido: cliente, documento, facturas [(comprobante, importe, saldo, cuotas)], NOC, envío (pedido, NDP, importe), factura financiada
P = {
  27809: ("QA CLIENTE UNO", UNO, [("FAC [A] 0020-00092444", 219989.00, 219989.00, None)], None, None, None),
  27787: ("QA CLIENTE DOS", DOS, [("NDP [X] 0020-00098983", 228460.00, 228460.00, None)], None, None, None),
  27803: ("QA CLIENTE DOS", DOS, [("NDP [X] 0020-00098987", 58433.60, 58433.60, None)], None, None, None),
  27810: ("QA ENVIO PENDIENTE", ENV1, [("FAC [A] 0020-00090010", 100000.00, 100000.00, None)], None, (27811, "NDP [X] 0020-00090011", 3500.00), None),
  27812: ("QA ENVIO PAGO", ENV2, [("FAC [A] 0020-00090012", 80000.00, 80000.00, None)], None, (27813, "NDP [X] 0020-00090013", 2500.00), None),
  27654: ("QA ORDINARIA", ORD_, [("FAC [A] 0020-00090054", 551226.06, 551226.06, None)], None, None, None),
  27820: ("QA MIXTO", MIX, [A, B], None, (27821, "NDP [X] 0020-00090021", 2000.00), A[0]),
  27608: ("QA SOBRANTE", cuit("3077770007"), [("FAC [A] 0020-00010071", 9000.00, 9000.00, None)], None, None, None),
  27609: ("QA OTRA HOJA", cuit("3078880008"), [("FAC [A] 0020-00010081", 7000.00, 7000.00, None)], None, None, None),
}
orders = [ph]; saldo = [["Cliente","Nombre fantasía","CUIT","F. Emisión","F. Vencimiento","Comprobante","Moneda","Tasa de cambio","Monto original","Ventas","Cobros","Saldo Comp.","Saldo","Vendedor","Zona"]]
ctacte = [["Cliente","Nombre fantasía","CUIT","Saldo Anterior","Ventas","Cobros","Saldo","Vendedor Asignado","Localidad","Provincia","Teléfono"]]
deuda = {}
for num, (name, doc, facs, noc, env, plan) in P.items():
    for fac, imp, sal, cuotas in facs:
        orders.append(["2026-12-03", num, "Web", ESTADO, name, "16 CONTRA - QA", None, f"[QA{num}] PRODUCTO DE PRUEBA", "QA", "Accesorios", 1, "$", 1, imp, 0, imp, "M/Pago : Transferencia bancaria directa", fac])
        for vto, s in (cuotas or [("2026-12-03", sal)]):
            saldo.append([name, name, doc, "2026-12-03", vto, fac, "Peso", 1, imp, imp, 0, s, 0, "Web", "ZONA QA"])
        deuda[doc] = deuda.get(doc, 0) + sal
    if env:
        orders.append(["2026-12-03", env[0], "Web", ESTADO, name, "16 CONTRA - QA", None, "[ENVIO - QA] ENVIO A DOMICILIO", "QA", "Envíos", 1, "$", 1, env[2], 0, env[2], f"ENVIO DEL PEDIDO {num}", env[1]])
        saldo.append([name, name, doc, "2026-12-03", "2026-12-03", env[1], "Peso", 1, env[2], env[2], 0, env[2], 0, "Web", "ZONA QA"]); deuda[doc] += env[2]
vistos = set()
for num, (name, doc, *_r) in P.items():
    if doc in vistos: continue
    vistos.add(doc); ctacte.append([name, name, doc, 0, deuda[doc], 0, deuda[doc], "Web", "San Rafael", "Mendoza", "0000000000"])
write_xlsx(OUT / "informe_pedidos_un_clic.xlsx", {"pedidos": orders})
write_xlsx(OUT / "saldo_comprobante_un_clic.xlsx", {"Clientes": saldo})
write_xlsx(OUT / "saldo_cuenta_corriente_un_clic.xlsx", {"Clientes": ctacte})
(OUT / "datos_servidor.json").write_text(json.dumps({str(k): {"doc": v[1], "facs": [{"fac": f[0], "saldo": f[2], "imp": f[1], "cuotas": f[3]} for f in v[2]], "env": v[4], "plan": v[5]} for k, v in P.items()}), encoding='utf-8')
print("3 informes sintéticos (mercadería cobrada) en", OUT)
