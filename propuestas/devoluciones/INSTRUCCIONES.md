# Devoluciones (BETA) V2 · 18/12/2026 · LISTA PARA PUBLICAR (no publicada, sin SQL aplicado en producción)

Mercadería que vuelve y devoluciones por falla, con firma y trazabilidad completa. **Entra APAGADA**: hasta que Administración la encienda, nadie ve nada y el servidor no registra nada.

## Qué hace
| Caso | Quién lo carga | Firmas | Lo recibe / controla | Correos |
|---|---|---|---|---|
| **NO ENTREGADO** (pedido completo) | Transportista, al marcar NO ENTREGADO: bultos + «vuelve completo» | Transportista | **Depósito / Despacho** (Operario Depósito, Superior Despacho): controla producto por producto y bultos, firma | Diferencias → todos los Admin generales activos |
| **ENTREGA PARCIAL** | Transportista: lo que vuelve **por código** (del pedido o del catálogo), cantidad y motivo | Cliente (la misma firma de la entrega, con nombre y documento) + transportista | **Devoluciones Montecaseros**: controla, elige resultado por producto, firma | Constancia de retiro y «Devolución aceptada» al cliente · diferencias → Admin |
| **DEVOLUCIÓN POR FALLA** | Transportista, en la **solapa DEVOLUCIONES** con el botón **+** (no es una parada de la hoja): cliente y productos de los datos precargados, cantidad y qué falla tiene | Cliente (nombre, DNI) + transportista | **Devoluciones Montecaseros** | Igual que la parcial |

- Durante la beta los productos son opcionales. Si falta el detalle se controla contra el remito. El informe sigue completando lo disponible en NO ENTREGADO.
- **V2 · Correo del cliente obligatorio** en entrega parcial y devolución por falla (no en NO ENTREGADO). Se busca solo en el **padrón de correos que ya usa OK Despacho para las entregas** (correo de la hoja o padrón por CUIT / nombre): si existe aparece precargado para confirmarlo o corregirlo; si no, hay que escribirlo. Se valida el formato en el celular y **en el servidor** (`EMAIL_REQUIRED` / `BAD_EMAIL`). El correo queda en la operación y **no modifica el padrón**. Sin conexión: el correo del padrón viene en la copia guardada en el celular.
- **V2 · Destinatarios de copia oculta** (Devoluciones → Configuración, solo Administradores generales): agregar, editar, eliminar, habilitar o deshabilitar. Reciben la constancia y «Devolución aceptada». El transporte de correo de OK Despacho envía **un destinatario por mensaje** (no admite CC/CCO): por eso cada copia es un envío propio dirigido solo a ese destinatario; el cliente nunca ve esas direcciones y la copia dice «Copia de control». Las diferencias van a todos los Administradores generales activos (sin copia oculta).
- **V2 · Pedidos agrupados**: el detalle se busca **por número de pedido**. En una parada con varios pedidos, los que tienen detalle traen sus productos y los que no tienen exigen carga a mano (catálogo, o código y descripción; código opcional «S/C»). Cada producto queda con su pedido, lo cargado a mano marcado, sin duplicados. Lo registrado es una foto: si el detalle aparece después, no se reescribe. En la entrega parcial solo entra lo que el transportista informa como devuelto.
- **Correos** con la estética institucional: logo, n.º de devolución, cliente, fecha y hora, transportista, pedido, comprobante de venta (si el índice de pedidos lo tiene), productos, códigos, cantidades y motivos, estado y constancia de firmas. Cola con reintento limitado (10 intentos, después queda en ERROR visible); una falla de envío nunca impide guardar la devolución. Ejemplos en `ejemplos_correos/`.
- Cada firma guarda la imagen, nombre, documento (cliente), fecha y hora, ubicación del celular y huella SHA-256. **Firmas y movimientos no se pueden modificar ni borrar** (disparador en la base).
- Funciona **sin conexión**: el transportista registra igual y se envía una sola vez al volver la señal.
- Los correos al cliente **no** llevan DNI, firma ni ubicación (misma regla que el Recibido Conforme).
- **Datos precargados**: el *informe de pedidos* (el que tiene un renglón por producto, como `informe_pedidos_38.xlsx`) arma el detalle de cada pedido, el catálogo de productos y la lista de clientes. Se actualiza solo cada vez que Despacho carga ese informe en el constructor de hojas (con la beta encendida), y también se puede cargar desde **Devoluciones → Configuración**.
- Rol nuevo: **Devoluciones Montecaseros** (`DEVOLUCIONES_MONTECASEROS`). Al ingresar va directo a su bandeja.

## Archivos
- `propuestas/devoluciones/20261218000200_devoluciones_beta.sql` · migración (numerada 000200 para quedar DESPUÉS de `20261218000100_correo_cotizacion_usd.sql` del main vigente) (tablas `dev_*`, funciones `dev_*`, permisos `dev.*`, rol nuevo). **No toca** `set_stop_outcome` ni el circuito de entregas. Si está instalada la optimización del cron (`_okd_mail_pending`), la amplía para que vea la cola de devoluciones (con respaldo exacto).
- `propuestas/devoluciones/REVERSION_DEVOLUCIONES_BETA.sql` · **reversión segura**: saca funciones, permisos y rol y restaura `_okd_mail_pending`, pero **conserva todos los registros** (casos, firmas, movimientos, correos y destinatarios en las tablas `dev_*`; las firmas siguen inalterables). Se detiene si hay usuarios con el rol nuevo. Volver a aplicar la migración la reinstala apagada sin duplicar nada (la migración es idempotente).
- Edge Functions: `internal-approvals` (envía la cola `dev_email_jobs` junto con los correos a clientes, sin cron nuevo; si la tabla no existe, sigue igual) y `admin-users` (acepta el rol nuevo, por `_shared/rules.js`). Nuevo `_shared/devolucion-mail.js`.
- App: `src/online/dev-api.js`, `dev-ui.js`, `driver-dev.js`, `src/styles/dev.css` + cambios chicos en `driver-ui.js`, `main.js`, `rc4-ui.js`, `api.js`, `demo-api.js`, `online.css`, `rules.js`.

## Orden para publicar
1. **Aplicar la migración** en Supabase (SQL Editor) con autorización. Con la beta apagada no cambia nada para nadie.
2. **Redesplegar** `internal-approvals` y `admin-users`.
3. **Publicar la app**.
4. Asignar el rol **Devoluciones Montecaseros** a quien corresponda (Usuarios y permisos).
5. Cuando quieran empezar: **Devoluciones (beta) → Configuración → ENCENDER LA BETA** y cargar el informe de pedidos (o cargarlo en el constructor).

Sin la migración, la app publicada funciona igual que hoy: el menú de Devoluciones muestra un error de carga solo para Admin, y el transportista no ve nada.

## Pruebas (datos ficticios, sin producción ni envíos reales)
- Servidor (PostgreSQL local, base de Work + cadena de producción): `node QA/devoluciones/prueba_servidor.mjs` → **103/103**
- Correos y Edge Function: `npx vitest run tests/unit/devolucion-mail.test.js` (8/8), `deno test internal-approvals/` (44/44), `deno test admin-users/` (57/57)
- E2E demo (Chromium): `python3 tests/e2e/run_devoluciones.py <dist-demo>` → **30/30**
- Unitarias completas: 521/521
- Regresión: suites existentes ejecutadas sobre main sin cambios y sobre esta versión; ver `REGRESION.md`.
- Consumo de Supabase: ver `CONSUMO_SUPABASE.md`.
