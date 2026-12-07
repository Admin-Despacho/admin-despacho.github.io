#!/usr/bin/env python3
"""Informes de Cianbox FICTICIOS para grabar los instructivos (clientes, CUIT y comprobantes inventados).
Ejemplo de cobranza obligatorio: 4 entregas con $20.000 de mercadería exigible y $4.000 de envío (una por cada combinación de marcas).
Uso: python3 tools/instructivos/datos.py <carpeta>"""
import sys
from pathlib import Path
src = (Path(__file__).resolve().parents[2] / 'tests' / 'e2e' / 'generate_synthetic_excel.py').read_text(encoding='utf-8')
ns = {'__name__': 'gen'}; exec(src.split('# Campos reales reconocidos')[0], ns)
write_xlsx, OUT = ns['write_xlsx'], Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/instructivos_datos'); OUT.mkdir(parents=True, exist_ok=True)
def cuit(b):
    w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; s = sum(x * int(d) for x, d in zip(w, b)); v = 11 - s % 11
    return b + str(0 if v == 11 else 9 if v == 10 else v)
HOY = sys.argv[2] if len(sys.argv) > 2 else '2026-12-04'
# pedido: (cliente, cuit, estado (transportista), factura, importe, envío (pedido, NDP, importe) o None, domicilio)
P = {
  30101: ('KIOSCO LA ESQUINA', cuit('3071234501'), 'Facturado-VASCA', 'FAC [A] 0020-00031001', 20000.00, (30111, 'NDP [X] 0020-00041001', 4000.00), 'San Martín 120, Maipú'),
  30102: ('LIBRERIA SAN MARTIN', cuit('3071234502'), 'Facturado-VASCA', 'FAC [A] 0020-00031002', 20000.00, (30112, 'NDP [X] 0020-00041002', 4000.00), 'Belgrano 455, Godoy Cruz'),
  30103: ('ALMACEN DON PEDRO', cuit('3071234503'), 'Facturado-VASCA', 'FAC [A] 0020-00031003', 20000.00, (30113, 'NDP [X] 0020-00041003', 4000.00), 'Las Heras 88, Luján de Cuyo'),
  30104: ('FERRETERIA EL ALGARROBO', cuit('3071234504'), 'Facturado-VASCA', 'FAC [A] 0020-00031004', 20000.00, (30114, 'NDP [X] 0020-00041004', 4000.00), 'Mitre 1010, Guaymallén'),
  30121: ('DISTRIBUIDORA LOS ALAMOS', cuit('3071234505'), 'Facturado UCO', 'FAC [A] 0020-00031021', 85000.00, None, 'Ruta 40 km 3, Tunuyán'),
  30131: ('BAZAR LA PLAZA', cuit('3071234507'), 'Facturado', 'FAC [A] 0020-00031031', 32000.00, None, 'Colón 230, Las Heras'),
  30132: ('MERCERIA ROSITA', cuit('3071234508'), 'Facturado', 'FAC [A] 0020-00031032', 18500.00, None, 'España 1500, Ciudad'),
  30122: ('TECNO SUR SRL', cuit('3071234506'), 'Facturado UCO', 'NDP [X] 0020-00031022', 46500.00, None, 'Sarmiento 77, San Carlos'),
}
ph = ["Fecha","Pedido Nº","Vendedor","Estado","Cliente","Zona","Categoría Cl.","Producto","Marca","Categoría","Cant.","Moneda","Cotización","Neto U.","IVA Unit.","Subtotal Pesos","Observaciones","Factura"]
orders = [ph]
saldo = [["Cliente","Nombre fantasía","CUIT","F. Emisión","F. Vencimiento","Comprobante","Moneda","Tasa de cambio","Monto original","Ventas","Cobros","Saldo Comp.","Saldo","Vendedor","Zona"]]
ctacte = [["Cliente","Nombre fantasía","CUIT","Saldo Anterior","Ventas","Cobros","Saldo","Vendedor Asignado","Localidad","Provincia","Teléfono"]]
for num, (name, doc, est, fac, imp, env, dom) in P.items():
    obs = f"M/Pago : Transferencia bancaria directa | Dirección: {dom} | Método de Envio : Envío a domicilio"
    orders.append([HOY, num, "Web", est, name, "MENDOZA", None, f"[QA{num}] PRODUCTO DE PRUEBA", "QA", "Accesorios", 1, "$", 1, imp, 0, imp, obs, fac])
    saldo.append([name, name, doc, HOY, HOY, fac, "Peso", 1, imp, imp, 0, imp, 0, "Web", "MENDOZA"]); deuda = imp
    if env:
        orders.append([HOY, env[0], "Web", est, name, "MENDOZA", None, "[ENVIO - QA] ENVIO A DOMICILIO", "QA", "Envíos", 1, "$", 1, env[2], 0, env[2], f"ENVIO DEL PEDIDO {num}", env[1]])
        saldo.append([name, name, doc, HOY, HOY, env[1], "Peso", 1, env[2], env[2], 0, env[2], 0, "Web", "MENDOZA"]); deuda += env[2]
    ctacte.append([name, name, doc, 0, deuda, 0, deuda, "Web", dom.split(', ')[-1], "Mendoza", "2610000000"])
write_xlsx(OUT / "informe_pedidos.xlsx", {"pedidos": orders})
write_xlsx(OUT / "saldo_comprobante.xlsx", {"Clientes": saldo})
write_xlsx(OUT / "saldo_cuenta_corriente.xlsx", {"Clientes": ctacte})
print("informes ficticios en", OUT)
