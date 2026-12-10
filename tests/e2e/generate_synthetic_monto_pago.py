#!/usr/bin/env python3
"""Informes Cianbox FICTICIOS para «Monto» vs «Modo de pago» (hoja 01-000059, pedido 27889). Clientes, CUIT y comprobantes inventados;
importes iguales a los del caso: mercadería $39.528,00 (ICBC) + envío $18.000,00 (SIMPLY) y dos NOC no reflejadas ($10.253,00 + $13.100,40 =
$23.353,40) que perforarían el piso exigible de la mercadería ($39.528,00).
Casos de control: mercadería cobrada + envío pendiente · ambos cobrados · NOC válida que deja el cobro JUSTO en el piso (con una segunda entrega
del mismo cliente: subtotal por cliente y por medio) · NOC que lo perforaría por UN centavo.
Uso: python3 tests/e2e/generate_synthetic_monto_pago.py <carpeta> [estado]   estado: «Facturado ZONA ESTE» (Cristian) o «Facturado-VASCA»"""
import sys, json
from pathlib import Path
src = Path(__file__).with_name('generate_synthetic_excel.py').read_text(encoding='utf-8')
ns = {'__name__': 'gen'}; exec(src.split('# Campos reales reconocidos')[0], ns)
write_xlsx, OUT = ns['write_xlsx'], Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
EST = sys.argv[2] if len(sys.argv) > 2 else 'Facturado ZONA ESTE'
HOY = '2026-12-05'
def cuit(b):
    w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; s = sum(x * int(d) for x, d in zip(w, b)); v = 11 - s % 11
    return b + str(0 if v == 11 else 9 if v == 10 else v)
# pedido: (cliente, cuit, factura, importe, envío (pedido, NDP, importe) | None, NOC [(comp, importe)], piso {pedido: importe})
P = {
  27889: ('CLIENTE QA JUNIN', cuit('2099002788'), 'FAC [A] 0020-00002452', 39528.00, (27891, 'NDP [X] 0020-00009053', 18000.00),
          [('NOC [A] 0020-00000444', 10253.00), ('NOC [A] 0020-00000445', 13100.40)], {'27889': 39528.00, '27891': 18000.00}),
  27901: ('CLIENTE QA COBRADA ENVIO', cuit('2099002790'), 'FAC [A] 0020-00002461', 25000.00, (27902, 'NDP [X] 0020-00009061', 4000.00), [], {'27902': 4000.00}),
  27903: ('CLIENTE QA AMBOS COBRADOS', cuit('2099002791'), 'FAC [A] 0020-00002463', 22000.00, (27904, 'NDP [X] 0020-00009063', 3000.00), [], {}),
  27905: ('CLIENTE QA NOC EN EL PISO', cuit('2099002792'), 'FAC [A] 0020-00002465', 30000.00, (27906, 'NDP [X] 0020-00009065', 5000.00),
          [('NOC [A] 0020-00000446', 5000.00)], {'27905': 25000.00, '27906': 5000.00, '27909': 10000.00}),
  27909: ('CLIENTE QA NOC EN EL PISO', cuit('2099002792'), 'FAC [A] 0020-00002469', 10000.00, None, [], {}),
  27907: ('CLIENTE QA NOC UN CENTAVO', cuit('2099002793'), 'FAC [A] 0020-00002467', 30000.00, (27908, 'NDP [X] 0020-00009067', 5000.00),
          [('NOC [A] 0020-00000447', 5000.01)], {'27907': 25000.00, '27908': 5000.00}),
}
ph = ["Fecha","Pedido Nº","Vendedor","Estado","Cliente","Zona","Categoría Cl.","Producto","Marca","Categoría","Cant.","Moneda","Cotización","Neto U.","IVA Unit.","Subtotal Pesos","Observaciones","Factura"]
orders = [ph]
saldo = [["Cliente","Nombre fantasía","CUIT","F. Emisión","F. Vencimiento","Comprobante","Moneda","Tasa de cambio","Monto original","Ventas","Cobros","Saldo Comp.","Saldo","Vendedor","Zona"]]
ctacte = [["Cliente","Nombre fantasía","CUIT","Saldo Anterior","Ventas","Cobros","Saldo","Vendedor Asignado","Localidad","Provincia","Teléfono"]]
deuda, pisos = {}, {}
for num, (name, doc, fac, imp, env, nocs, piso) in P.items():
    obs = "M/Pago : Transferencia bancaria directa | Dirección: Calle Ficticia 123, Junín | Método de Envio : Envío a domicilio"
    orders.append([HOY, num, "Web", EST, name, "01 ZONA ESTE - QA", None, f"[QA{num}] PRODUCTO DE PRUEBA", "QA", "Accesorios", 1, "$", 1, imp, 0, imp, obs, fac])
    saldo.append([name, name, doc, HOY, HOY, fac, "Peso", 1, imp, imp, 0, imp, 0, "Web", "ZONA ESTE"]); deuda[doc] = deuda.get(doc, 0) + imp
    if env:
        orders.append([HOY, env[0], "Web", EST, name, "01 ZONA ESTE - QA", None, "[ENVIO - QA] ENVIO A DOMICILIO", "QA", "Envíos", 1, "$", 1, env[2], 0, env[2], f"ENVIO DEL PEDIDO {num}", env[1]])
        saldo.append([name, name, doc, HOY, HOY, env[1], "Peso", 1, env[2], env[2], 0, env[2], 0, "Web", "ZONA ESTE"]); deuda[doc] += env[2]
    for comp, n in nocs:   # NOC abierta en el Saldo comprobante y NO reflejada en la cuenta corriente → se aplica sola (como en la hoja real)
        saldo.append([name, name, doc, "2026-11-20", "2026-11-30", comp, "Peso", 1, -n, -n, 0, -n, 0, "Web", "ZONA ESTE"])
    pisos.update(piso)
for num, (name, doc, *_r) in P.items():
    if doc in deuda: ctacte.append([name, name, doc, 0, deuda[doc], 0, deuda[doc], "Web", "Junín", "Mendoza", "2610000000"]); del deuda[doc]
write_xlsx(OUT / "informe_pedidos_mp.xlsx", {"pedidos": orders})
write_xlsx(OUT / "saldo_comprobante_mp.xlsx", {"Clientes": saldo})
write_xlsx(OUT / "saldo_cuenta_corriente_mp.xlsx", {"Clientes": ctacte})
json.dump(pisos, open(OUT / "pisos.json", "w"))   # = noc_sheet_floors del servidor (en la demo: db.qaFloors)
print("informes ficticios (monto vs modo de pago) en", OUT, "·", EST)
