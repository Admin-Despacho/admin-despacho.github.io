# KPI comercial · base «financiación propia otorgada en el mes anterior» · DIAGNÓSTICO previo al cambio
Producción consultada solo en lectura (conteos agregados y código; sin datos de clientes) el 30/11/2026.

## 1. ¿Qué dato demuestra que la financiación se OTORGÓ?
| Fuente | ¿Prueba el otorgamiento? | Motivo |
|---|---|---|
| `com_requests` (Autorizaciones Comerciales, tipo FINANCIACION) | **NO** | Registra solicitud, términos aprobados (`final_terms`) y fecha de **decisión** (`decided_at`). No registra si se usó: no hay vínculo con factura, entrega ni cobro. En producción: 2 APROBADA, 1 APROBADA_MOD, 1 PENDIENTE, 3 RECHAZADA; **ninguna** aprobada tiene el pedido informado. Una aprobación puede quedar sin usar. |
| `financing_plans` | **NO** | Lo arma `sync_financing_plans` en cada importación del Saldo comprobante: su fecha es la de la **importación** y no guarda el capital otorgado (solo saldo pendiente y cuotas restantes). |
| `route_financing_snapshots` | **NO** | Copia, al publicar una hoja, las cuotas de planes ya existentes a **cobrar**: es cobranza, no otorgamiento. |
| **`com_sc_documents`** (Saldo comprobante de Cianbox, historial del módulo Comercial) | **SÍ** | Una **venta** (FAC o NDP) registrada por Cianbox en **dos o más cuotas**. El servidor guarda una fila por cuota (`part_key` = `V<vencimiento>`) del mismo comprobante (`comp_group`). Producción: 112 operaciones en cuotas, todas de clase VENTA, de 2 a 33 cuotas. |

## 2. ¿Qué fecha registra ese hecho?
La **fecha de emisión** del comprobante en Cianbox (`doc_date`, fecha calendario). Es única por operación (112 de 112).

## 3. ¿Qué importe se otorgó?
El **importe original** del comprobante (`amount`). Cianbox lo **repite igual en cada cuota** (112 de 112): se suma **una vez por operación**.

## 4. ¿Cómo se vincula con el cliente y el pedido?
- **Cliente:** por el documento del comprobante, CUIT (59 operaciones) o `DNI:<número>` (53). Se usa el mismo cruce exacto que ya usa el KPI (`_com_client_doc_key`; un DNI compartido no se atribuye).
- **Pedido:** el Saldo comprobante **no trae número de pedido**. La tabla `noc_order_invoices` existe pero está **vacía**. Única fuente disponible: las filas de las hojas publicadas (`routes.sheet_snapshot.pdf_model.rows`: `mainOrder` ↔ `mainDoc`), donde figuran **9 de las 112** operaciones. El pedido se muestra cuando se puede vincular; si no, «pedido no informado por Cianbox». El importe del KPI no depende del pedido.

## 5. Cobertura (por qué puede no haber datos verificables)
El Saldo comprobante lista solo lo que **todavía se debe**: una financiación ya pagada no figura en informes posteriores. Por eso un período solo se considera cubierto con **cargas casi diarias durante todo el mes**, sin huecos de más de `coverage_gap_days` (hoy 4). No alcanza con un informe que «abarque» las fechas (segundo camino de `_com_month_covered`).

Producción hoy tiene cargas del 18/11/2026 al 30/11/2026:
- **Solicitud del 30/11/2026 (período octubre):** **Sin datos verificables**, faltan cargas del 01/10 al 31/10.
- **Solicitud de diciembre (período noviembre):** **Sin datos verificables**, faltan cargas del 01/11 al 17/11.

**Límite aceptado:** una operación que nazca y se cancele en menos de `coverage_gap_days` días podría no verse.

## 6. Reglas adoptadas
- **Período:** el mes calendario anterior a la fecha de la solicitud, en `America/Argentina/Mendoza`. Para el 30/11/2026: del 01/10 al 31/10. De enero pasa a diciembre del año anterior.
- **Qué cuenta como operación otorgada:**
  - una VENTA del cliente, con fecha de emisión en el período;
  - con ≥ 2 cuotas de vencimiento distinto, **vistas juntas en una misma carga** (así no se confunde una venta común cuyo vencimiento Cianbox modificó);
  - importe original idéntico en todas sus cuotas, sumado una vez.
- **Si el importe original difiere entre cuotas:** la operación queda «a verificar» y el KPI pasa a «Sin datos verificables», nombrando el comprobante.
- **Qué queda afuera:** ventas comunes (una sola cuota), e‑cheq (no son comprobantes en cuotas), solicitudes pendientes, rechazadas o canceladas, aprobaciones sin otorgamiento y cuotas cobradas en el período de planes anteriores (cuentan por su **fecha de emisión**, no por el cobro).
- **Período cubierto sin financiación:** **$0**.
- **Sin cambios:** el modo (DESHABILITADO / PROVISORIO), piso y techo (% sobre la base), el circuito de autorizaciones y el cruce por documento. `kpi_months` y `kpi_partial_rule` dejan de intervenir en esta base (el período es siempre un mes).

## 7. Ajustes posteriores al diagnóstico (fuente = carga diaria de Depósito)
- **Fuentes de la carga diaria de Depósito:**
  - **Saldo comprobante**: es la base (operaciones en cuotas, fecha de emisión e importe original).
  - **Informe de pedidos**: da el pedido. El índice `noc_order_invoices` lo registra al cargar el informe en el Constructor; el 30/11 tenía **1 carga con 3.359 pedidos**.
  - **Saldo cuenta corriente**: trae **un saldo neto por cliente**, sin detalle de operaciones, así que no puede identificar ni medir una financiación. No interviene en el importe.
- **Solo cargas completas y válidas.** Una cuota cuenta si fue vista en al menos una carga `OK`. Si la última carga falló (`ERROR`) o quedó `EN_PROCESO`, se conserva lo visto en las cargas completas anteriores, y lo que trajo solo la carga inválida no cuenta. El KPI informa la última carga válida y la posterior no válida. En producción hoy hay 21 cargas OK, 1 con ERROR y 1 EN_PROCESO.
- **Mes de emisión y todas las cargas.** Cada operación se asigna a su mes de emisión aunque el archivo se haya cargado después, y se busca en **todas** las cargas completas, también las que ya no figuran en la última. Una financiación ya cancelada sigue contando en su mes.
- **Una vez por operación.** Que una fila aparezca en varios archivos no la convierte en varias cuotas: se cuentan vencimientos distintos de un mismo comprobante, y el capital original una sola vez.
- **Importe separado de la cobertura.** Si el período no está cubierto, se muestra «Financiación identificada: $X · cobertura parcial de [mes y año]», con el detalle y lo que falta; ese subtotal **no** se usa como KPI (no lleva piso ni techo). **$0 solo con el período cubierto.**
- **Pedido solo con vínculo inequívoco**, es decir, la factura en un único pedido del índice. En producción, de las 112 operaciones en cuotas: 38 con un pedido, 0 ambiguas y 74 sin pedido. La falta de pedido **no** excluye una financiación demostrada.

## 8. V2 · qué puede certificarse con las cargas históricas disponibles
- **Fecha de la captura:** la app no guarda la fecha en que Cianbox generó cada Saldo comprobante. Conserva:
  - el **contenido** de cada archivo (`content_hash`);
  - la **fecha máxima de emisión** que trae (`date_max`): la captura no puede ser anterior a esa fecha;
  - la fecha de importación, que **no** sirve. En producción, el 30/11 se importaron archivos con contenido del 25 al 28/11.
- **Cobertura V2:**
  - **qué cuenta:** solo cargas completas, cada archivo una vez, por la fecha de su contenido;
  - **qué no cuenta:** un Excel re‑subido no amplía nada, y una carga fallida no amplía ni invalida;
  - **total mensual verificable:** solo con una captura propia por cada día del mes.
- **Límite que ni la V2 puede superar:** el Saldo comprobante muestra lo que seguía pendiente al capturar. Una venta en cuotas otorgada y cancelada el mismo día, antes de esa captura, no puede verse.
- **Coexistencia de cuotas:** el histórico conserva solo la **primera** y la **última** carga en que apareció cada cuota (la ingesta solo suma un contador en las intermedias, y no avanza la «última» con archivos viejos subidos tarde). Una venta se acredita si dos cuotas distintas comparten una de esas cargas seguras. Si no, queda «A verificar» y no suma. Desde la V2, un disparador registra en `com_sc_presencia` cada carga en que aparece cada cuota, sin tocar la función de ingesta.
- **Producción hoy:**
  - las capturas por contenido van del **18/11 al 01/12**, con huecos;
  - **octubre no puede certificarse:** se muestra solo el capital identificado, con cobertura parcial;
  - **noviembre:** se certificará cuando haya una captura por día. Con las cargas actuales, del 01/11 al 17/11 no hay capturas.

## 9. V3 · revisión independiente: certificación del mes y evidencia intermedia

**Hallazgo 1 (certificación).** La V2 tomaba `date_max` (última emisión del contenido) como fecha de captura y certificaba el mes si había un archivo por día.
Contraejemplo reproducido: 31 archivos distintos subidos el 03/08, cada uno con `date_max` en un día distinto de julio → V2 `covered:true`.
Un archivo con última emisión del 15/07 no dice nada de lo emitido del 16/07 al 31/07, y la cantidad de archivos no lo corrige.

*Qué muestra la fuente (producción, solo lectura, 02/12/2026):* el «Saldo comprobante» de Cianbox es un listado **por ventana de emisión** (≈6 meses: p. ej. 02/06/2026–02/12/2026)
que **incluye comprobantes cancelados** (27.160 ventas con saldo 0 en la carga del 01/12). No trae fecha/hora de generación propia: el archivo no la contiene y el sistema no la guarda.
Lo que sí se puede demostrar con datos que ya existen:
- `date_max` (fecha de emisión más reciente del contenido) es una **cota inferior** de la generación: el archivo se generó ese día o después.
- `at` (hora en que Depósito lo subió) es una **cota superior**.
- Si `date_max` es **posterior** al último día del mes, el archivo se generó **después del cierre**: su ventana ya contenía todo el mes. Si además `date_min` ≤ día 1 y lista ventas con saldo 0, contiene **todas** las ventas emitidas en el mes, pagadas o no.

*Regla V3:* el mes es «total mensual verificable» solo si existe UNA carga OK (subida hasta el momento de la consulta) con `date_min` ≤ día 1, `date_max` > último día, `date_max` ≤ fecha de subida (dato coherente) y alguna venta cancelada vista por última vez en esa carga.
No se inventan fechas ni se pide re-importar: la primera carga diaria normal de Depósito posterior al cierre certifica el mes automáticamente.
Con los datos actuales de producción, septiembre, octubre y noviembre quedan certificados por la carga del 02/12 (ventana 02/06–02/12).

*Límites que quedan:* (a) un comprobante emitido con fecha retroactiva DESPUÉS de generado ese archivo; (b) un comprobante que Cianbox quite del listado (anulación) estando dentro de la ventana — la prueba K-10 muestra que en ese caso el total certificado lo omitiría; (c) la evidencia «lista canceladas» se apoya en `last_ingest_id`, así que una consulta retroactiva puede quedar en cobertura parcial aunque en su momento estuviera certificada (es conservador: nunca certifica de más).

**Hallazgo 2 (evidencia intermedia).** La V2 descartaba una cuota si ni su primera ni su última carga eran OK, aunque una carga intermedia OK la contuviera junto a otra cuota.
V3 usa **cualquier** carga OK que contenga la cuota (primera, intermedias registradas, última).

*Registro de presencia exacto:* la V2 atribuía la presencia a «la única importación EN_PROCESO», lo que atribuye por descarte (prueba P-05: el reintento de una carga fallida mientras otra queda en proceso le asignaba sus cuotas a la otra).
V3: cada cuota tocada (alta o `seen_count+1`) se anota en una tabla temporal de la sesión; al insertarse `com_ingest_batches` (o `com_recovery_progress`) en la MISMA transacción, se atribuye a ese `ingest_id`.
Transacción interrumpida → se deshace todo; reintento de un lote aplicado → no toca filas; importaciones simultáneas → transacciones separadas; filas tocadas fuera de una carga → no se atribuyen (incertidumbre conservada).
Sin historia previa: las cargas anteriores a la V3 solo aportan su primera y última carga (como en la V2).

*Costo (carga sintética de 61.700 filas en 31 lotes, como las de producción; `QA/kpi_fin/costo_presencia.mjs`):*

| modo | carga | WAL | filas de presencia | tamaño |
|---|---|---|---|---|
| producción | archivo nuevo / día siguiente | 31,3 MB / 61,1 MB | 0 | 0 |
| V2 | archivo nuevo / día siguiente | 46,0 MB / 75,8 MB | 56.100 / 112.200 | 8,7 MB / 17,4 MB |
| V3 | archivo nuevo / día siguiente | 33,9 MB / 61,1 MB | 5.726 / 5.727 | 1,6 MB / 1,6 MB |

V3 registra solo ventas FAC/NDP con dos o más cuotas y deja de registrar una cuota cuando ya figura junto a otra de su comprobante en una carga OK: las cargas diarias siguientes no agregan filas.

## 10. V4 · regla de imputación, consulta histórica y certificación con evidencia del mes

**Regla de negocio (sin cambios, ahora con prueba obligatoria).** Una venta FAC/NDP con financiación propia acreditada se imputa por TODO su capital original, UNA vez,
al mes de EMISIÓN del comprobante en Cianbox. Vencimientos, pagos, cancelación y fecha de importación no cambian ese mes.
Prueba (`QA/kpi_fin/kpi_fin_v4_obligatoria.mjs`, ingesta y solicitud REALES): $600.000 emitidos el 10/10 en 3 cuotas de $200.000, en 6 cargas (15/10 a 02/12), cancelada el 20/11 →
solicitud del 21/11: $600.000 en octubre (certificado); solicitud del 05/12: período noviembre, $0 por esa operación.

**Consulta histórica.** A la fecha de la consulta (`p_at`) solo se usa lo subido hasta ese momento: presencias de cuotas, cobertura, última carga, pedidos del informe y aprobaciones.
Si la única evidencia llegó el 15/11, la consulta al 04/11 muestra «Sin financiación identificada en las cargas disponibles».
La solicitud enviada conserva su KPI: `com_create_request` guarda la foto y ninguna otra función la modifica (producción: solo `com_create_request` y `_com_view` usan `kpi_snapshot`); la migración verifica ambas huellas.

**Falsa certificación de la V3.** La V3 aceptaba una carga con `date_min` ≤ día 1, `date_max` > fin de mes y alguna venta saldada vista por última vez en ella.
Un archivo con movimientos de junio y agosto y una venta saldada de otro cliente cumplía eso sin contener nada de julio. V4 exige evidencia DEL mes en la carga que certifica:
- (a) generada después del cierre: `date_max` > fin de mes y ≤ fecha de subida;
- (b) contiene emisiones del mes sin huecos de más de `coverage_gap_days` (4) días, y emisiones del mes anterior y del siguiente (bordes);
- (c) contiene TODOS los días de emisión del mes que conoce cualquier carga válida subida hasta la consulta;
- (d) trae alguna venta cancelada EMITIDA en el mes;
- (e) se subió después de la primera aparición de cada comprobante del mes conocido hasta la consulta (si un comprobante del mes aparece por primera vez después, esa carga no lo listaba: omisión o emisión retroactiva).
Los días que trae cada carga se registran EXACTOS al cerrar cada lote (`com_sc_cobertura_dia`, un registro por carga y día), con el mismo mecanismo que la presencia por cuota.
Producción (lectura, 02/12): entre junio y noviembre ningún mes tuvo más de 2 días seguidos sin emisiones, así que el margen de 4 días no rechaza meses reales.

**Qué sigue sin poder demostrarse.** El archivo de Cianbox no trae fecha de generación ni totales de control; la numeración tiene huecos legítimos (comprobantes sin CUIT que la ingesta no guarda).
Por eso la certificación es evidencia de consistencia y no una prueba absoluta:
- una omisión dentro de un día que sí tiene otras emisiones, nunca vista en otra carga, no se detecta;
- la certificación rige solo para cargas subidas después de aplicar la V4 (antes no hay días registrados): los meses anteriores quedan en cobertura parcial;
- una consulta histórica usa el estado actual del comprobante (importe, conflicto) con la presencia de esa fecha.

**Costo** (61.700 filas, 31 lotes, `costo_presencia.mjs`): V4 suma 183 filas (≈60 KB) por carga y +0,9 MB de WAL sobre la V3; 8,1–9,8 s por carga contra 6,9–7,6 s de producción en la base local.

## 11. V5 · omisión indetectable y KPI guardado en la solicitud

**Punto 1: no se puede demostrar que un mes esté completo.** Prueba O-04/O-05 (`QA/kpi_fin/kpi_fin_v5_obligatoria.mjs`):
- las cargas traen movimientos todos los días de octubre (31 de 31) y, el 14/10, ventas de otros clientes;
- omiten la financiación de $350.000 emitida ese día.

La V4 certificaba octubre para ese cliente: «$0» con piso y techo. Con las mismas cargas, ese cliente y uno que nunca operó dan exactamente el mismo resultado: los archivos no distinguen «no existe» de «se omitió».
El Saldo comprobante no trae totales de control ni fecha de generación, y la numeración tiene huecos legítimos. Ninguna regla aplicada a estos datos puede, entonces, demostrar que un mes esté completo.

V5: el KPI muestra siempre el capital identificado, con cobertura parcial y sin piso ni techo:
- «Financiación identificada en octubre: $X · cobertura parcial»;
- «Sin financiación identificada en las cargas disponibles», si no se identificó nada.

El detalle explica por qué y no pide archivos ni acciones. Se quita el registro de días por carga de la V4. La regla de los $600.000 se conserva: octubre una vez, y $0 en diciembre por esa operación.

**Punto 2: la solicitud enviada conserva su KPI.** `com_create_request` guarda la foto. Ninguna función de producción la reescribe (solo `com_create_request` y `_com_view` usan `kpi_snapshot`) y la vista de la solicitud devuelve esa foto.
Prueba O-08 a O-11, con ingesta y solicitud reales: después del envío, una carga cambia el importe de una cuota y otra cambia la fecha de emisión de la otra (2 conflictos).
- El KPI vivo pasa a «A verificar».
- La foto y la vista de la solicitud no cambian.
- La consulta histórica independiente a la hora del envío reconstruye el mismo resultado. La ingesta conserva importe y fecha originales y anota cada conflicto con su carga; V5 aplica solo los conflictos que ya existían a esa fecha.

**Lo que una consulta histórica no reconstruye** (se informa en `reconstruccion.limitacion`):
- el padrón de clientes (CUIT/DNI y estado);
- la clasificación de tipos de comprobante y los porcentajes, que son los vigentes;
- una cuota cuyo código cambió después.

Para lo que se mostró en una solicitud vale la foto guardada.
