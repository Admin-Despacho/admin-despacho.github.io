# Devoluciones (beta) · estimación de consumo de Supabase

Supuestos (ajustables): 6 transportistas con la app abierta 9 h/día, 20 devoluciones por día, informe de pedidos de ~22.000 renglones / ~1.800 pedidos (como `informe_pedidos_38`), 2 destinatarios de copia oculta.

| Concepto | Con la beta APAGADA | Con la beta ENCENDIDA |
|---|---|---|
| Consultas periódicas / tareas programadas nuevas | **Ninguna** | **Ninguna** (los correos viajan en la acción `send_customer_queued` que ya corre; `_okd_mail_pending` solo la dispara si hay correos pendientes) |
| `dev_config` (¿está encendida?) | 1 por ingreso de Depósito/Admin/Montecaseros + transportista al abrir y como máximo cada 10 min con la app abierta (~330 llamadas/día de <1 KB) | igual |
| Catálogo para usar sin conexión (`dev_catalog`) | 0 | 1 por transportista cada 6 h o al abrir la solapa: ~200 KB sin comprimir (~50 KB comprimido) → ~0,6 MB/día |
| Mis devoluciones (`dev_list`) | 0 | solo al abrir la solapa Devoluciones (~10–30 KB) |
| Carga del informe de pedidos | 0 (no se guarda) | 5 llamadas de 400 pedidos por carga; ~22.000 filas reemplazadas en `dev_order_lines` (~4 MB de tabla) |
| Registro de una devolución | 0 | 1 llamada (firmas PNG ~15–30 KB c/u) |
| Base de datos (crecimiento) | 0 | firmas ~2,5 por caso × ~20 KB × 20/día ≈ **1 MB/día (~30 MB/mes)**; movimientos y renglones < 1 MB/mes |
| Correos | 0 | por caso: 1 constancia + 1 aceptada al cliente + 2 copias c/u = ~6 envíos (dentro del cupo del proveedor actual) |

Sobre el plan gratuito (500 MB de base, 5 GB de egreso/mes): la beta suma del orden de **30–35 MB/mes de base** y **< 50 MB/mes de egreso**. El ítem más pesado son las imágenes de las firmas, que son obligatorias para la trazabilidad pedida.
