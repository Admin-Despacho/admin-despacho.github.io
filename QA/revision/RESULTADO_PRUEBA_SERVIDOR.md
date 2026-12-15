# Revisión comercial + Encargado comercial · prueba de servidor local

Base: cadena de producción (comercial + correo corporativo V3 + alarmas 04/12 y 14/12 + pre-aprobaciones V1/V2 + 15/12). Datos y correos ficticios (qa.invalid), sin envíos.

**67/67 PASS**

| Prueba | Resultado | Detalle |
|---|---|---|
| RC-00 la migración se aplica sobre la cadena de producción (comercial + correo V3 + alarmas 04/12 y 14/12 + pre-aprobaciones + 15/12) | PASS | {"ok":true} |
| RC-01 el interruptor queda APAGADO por defecto y sin responsable | PASS | {"review_enabled":false,"review_user":null} |
| RC-02 interruptor APAGADO = funcionamiento idéntico al anterior (estado, historial, destinatarios de correo, avisos y alarma) | PASS | {"antes":{"status":"PENDIENTE","eventos":["ENVIADA","PENDIENTE"],"correo":["ENVIADA:APPROVER:titular","ENVIADA:AUTHOR:comercial","ENVIADA:COPY:copia"],"avisos":["titular"],"alarma":["titular","gabriela","wilfredo"]},"apagado":{"status":"PENDIENTE","eventos":["ENVIADA","PENDIENTE"],"correo":["ENVIADA |
| RC-03 solo Administración configura; no se puede encender sin responsable; se enciende con Maxi | PASS | {"nadie":"FORBIDDEN: solo Administración","sinResp":"BAD_REVIEWER: elegí el responsable de la revisión comercial"} |
| RC-04 Maxi conserva Comercial, recibe «Revisor Comercial» (com.review) y NO recibe aprobación ni Administración | PASS | {"r":true,"a":false} |
| RC-05 las solicitudes existentes antes de encender conservan su circuito (no se reasignan) | PASS | {"status":"PENDIENTE","eventos":["ENVIADA","PENDIENTE"],"correo":["ENVIADA:APPROVER:titular","ENVIADA:AUTHOR:comercial","ENVIADA:COPY:copia"],"avisos":["titular"],"alarma":["titular","gabriela","wilfredo"]} |
| RC-06 Comercial solicita financiación → PENDIENTE DE REVISIÓN COMERCIAL asignada automáticamente a Maxi (el aprobador administrativo no cambia) | PASS | {"f1":{"id":"973643e3-2c00-4661-a0c9-5966b4e9e254","stage":"REVISION_COMERCIAL","number":"AUT-000003","status":"REVISION","approver":"Maxi QA — Comercial","repeated":false},"st":"REVISION"} |
| RC-07 alarma: suena SOLO para Maxi (mismo cartel), sin circuito ni escalamiento; Administración no la ve | PASS | {"s1":["maxi"],"ven":[]} |
| RC-08 avisos (campana/push): SOLO Maxi; ningún administrador ni aprobador | PASS | {"com":["maxi"],"push":["maxi:REVISIÓN COMERCIAL · NUEVA SOLICITUD"]} |
| RC-09 correo «nueva solicitud»: SOLO Comercial solicitante y Maxi (sin CC/CCO, sin Administración) | PASS | ["ENVIADA:APPROVER:maxi","ENVIADA:AUTHOR:comercial"] |
| RC-10 el correo usa el mismo diseño con la etapa «revisión comercial» y la distribución real (para: Maxi y comercial; cc: ninguno) | PASS | {"etapa":"REVISION_COMERCIAL","dist":{"cc":[],"to":["maxi@qa.invalid","comercial@qa.invalid"]}} |
| RC-11 sin atender 10 minutos: NO escala a Gabriela, Wilfredo ni Administración | PASS | ["maxi"] |
| RC-12 mientras está en revisión, ni el aprobador ni Administración pueden aprobar por la vía vigente (también desde una versión anterior de la app) | PASS | {"dW":"CONFLICT: la solicitud ya fue resuelta o cambió (estado REVISION, por —)","dA":"CONFLICT: la solicitud ya fue resuelta o cambió (estado REVISION, por —)"} |
| RC-13 Despacho ve «CONSULTAR APROBACIÓN» y ninguna condición final mientras está en revisión | PASS | {"cuit":"30000010002","kind":"FINANCIACION","alert":"CONSULTAR APROBACIÓN","match":"PEDIDO","client":"CLIENTE REVISION QA","number":"AUT-000003","status":"REVISION","order_ref":"PED-RV-3","created_at":"2026-12-15T15:22:48.310538-03:00","decided_at":null,"final_terms":null} |
| RC-14 Administración ve la solicitud desde que se genera (filtro «Pendientes de revisión comercial») | PASS | 1 |
| RC-15 Maxi ve toda la información comercial (cliente, condiciones, cuotas, KPI, observaciones, historial) y NO la cuenta corriente restringida | PASS | {"kpi":true,"fin":"FORBIDDEN"} |
| RC-16 Maxi atiende la alarma: deja de sonar, pero la solicitud sigue pendiente de revisión (atender no es aprobar) | PASS | {"id":"75102e35-9b77-4a5a-a051-785644e06371","ok":true,"number":"ALR-000003","status":"ATENDIDA","request_id":"973643e3-2c00-4661-a0c9-5966b4e9e254","attended_as":"REVISOR_COMERCIAL","seconds_to_attend":600} |
| RC-17 Maxi aprueba → pasa a Administración (PENDIENTE del aprobador de la sucursal) y queda registrada la revisión | PASS | {"ap1":{"ok":true,"v":"{\"id\": \"973643e3-2c00-4661-a0c9-5966b4e9e254\", \"number\": \"AUT-000003\", \"status\": \"PENDIENTE\", \"version\": 2, \"approver\": \"Titular QA\"}"},"ev":["ENVIADA","REVISION_PENDIENTE","REVISION_APROBADA","PENDIENTE"]} |
| RC-18 se activa el circuito administrativo vigente (titular → Gabriela → Wilfredo, un minuto por persona): una sola alarma activa | PASS | {"chain":["c0000000-0000-0000-0000-0000000000a1","c0000000-0000-0000-0000-0000000000a8","c0000000-0000-0000-0000-0000000000a9"],"suena":["titular"]} |
| RC-19 correo del pase: aprobador administrativo + solicitante + Maxi + copias autorizadas del circuito vigente, sin duplicados | PASS | ["REVISION_APROBADA:APPROVER:maxi","REVISION_APROBADA:APPROVER:titular","REVISION_APROBADA:AUTHOR:comercial","REVISION_APROBADA:COPY:copia"] |
| RC-20 Maxi aprobó → Despacho TODAVÍA NO queda habilitado (sigue «CONSULTAR APROBACIÓN», sin condiciones finales) | PASS | {"cuit":"30000010002","kind":"FINANCIACION","alert":"CONSULTAR APROBACIÓN","match":"PEDIDO","client":"CLIENTE REVISION QA","number":"AUT-000003","status":"PENDIENTE","order_ref":"PED-RV-3","created_at":"2026-12-15T15:22:48.310538-03:00","decided_at":null,"final_terms":null} |
| RC-21 Administración aprueba definitivamente → Despacho recibe el resultado habitual (condiciones finales) y la alarma se cierra | PASS | {"cuit":"30000010002","kind":"FINANCIACION","alert":null,"match":"PEDIDO","client":"CLIENTE REVISION QA","number":"AUT-000003","status":"APROBADA","order_ref":"PED-RV-3","created_at":"2026-12-15T15:22:48.310538-03:00","decided_at":"2026-12-15T15:22:48.46629-03:00","final_terms":{"days":21,"amount":1 |
| RC-22 la resolución definitiva mantiene el circuito de correo actual (solicitante + copias) | PASS | ["APROBADA:AUTHOR:comercial","APROBADA:COPY:copia"] |
| RC-23 Comercial solicita aceptación de E-CHEQ → pasa a Maxi | PASS | {"id":"bd1573d4-ca09-4f18-ac1e-a4948a942484","stage":"REVISION_COMERCIAL","number":"AUT-000004","status":"REVISION","approver":"Maxi QA — Comercial","repeated":false} |
| RC-24 Maxi devuelve: motivo obligatorio; regresa al Comercial (MODIFICACIONES SOLICITADAS) y la alarma de Maxi se cancela | PASS | {"sinMotivo":"REASON_REQUIRED: indicá el motivo","st":"DEVUELTA_REVISION"} |
| RC-25 devolución: correo SOLO al comercial y a Maxi; aviso al comercial; nada a Administración | PASS | {"ob":["REVISION_DEVUELTA:APPROVER:maxi","REVISION_DEVUELTA:AUTHOR:comercial"],"av":["maxi","comercial"]} |
| RC-26 solo el comercial solicitante corrige; la vía vieja (com_respond) no puede saltear la revisión | PASS | {"otro":"FORBIDDEN","resp":"CONFLICT: la solicitud no está devuelta o cambió"} |
| RC-27 el comercial corrige la MISMA solicitud (mismo número, sin duplicar) y vuelve a Maxi con historial de versiones | PASS | {"rs":{"ok":true,"v":"{\"id\": \"bd1573d4-ca09-4f18-ac1e-a4948a942484\", \"round\": 2, \"number\": \"AUT-000004\", \"status\": \"REVISION\", \"version\": 3}"},"ev2":[{"kind":"REVISION_REENVIADA","antes":"2027-01-14","despues":"2027-01-09"}]} |
| RC-28 reenvío: suena otra vez SOLO para Maxi; correo SOLO comercial + Maxi | PASS | ["REVISION_REENVIADA:APPROVER:maxi","REVISION_REENVIADA:AUTHOR:comercial"] |
| RC-29 Maxi rechaza → finaliza definitivamente (RECHAZADA por revisor comercial), alarma cancelada, sin Administración | PASS | {"st":"RECHAZADA","as":"REVISOR_COMERCIAL"} |
| RC-30 rechazo: correo SOLO comercial + Maxi; aviso al comercial | PASS | ["REVISION_RECHAZADA:APPROVER:maxi","REVISION_RECHAZADA:AUTHOR:comercial"] |
| RC-31 una rechazada por la revisión no puede aprobarse después; Despacho la ve como «CONSULTAR APROBACIÓN» (rechazada) | PASS | "CONFLICT: la solicitud ya fue resuelta o cambió (estado RECHAZADA, por Maxi QA — Comercial)" |
| RC-32 Maxi genera una solicitud propia → pasa directo a Administración, con la excepción en el historial | PASS | ["ENVIADA","REVISION_NO_APLICA","PENDIENTE"] |
| RC-33 el servidor impide que el revisor apruebe su propia operación (aunque se fuerce el estado) | PASS | "FORBIDDEN: no podés revisar tu propia solicitud" |
| RC-34 Administración interviene (motivo obligatorio, solo Administración) → se cancela la alarma de Maxi, pasa al circuito administrativo y Maxi ya no puede resolverla | PASS | {"ivSin":"REASON_REQUIRED: indicá el motivo de la intervención","ivCom":"FORBIDDEN: solo un Administrador General puede intervenir","mxTarde":"CONFLICT: la solicitud ya no está pendiente de revisión o cambió (estado PENDIENTE)"} |
| RC-35 Maxi pasa a AUSENTE con pendientes → se derivan a Administración, se cancelan sus alarmas y el historial dice «Revisión comercial omitida por ausencia de Maxi» | PASS | {"aus":{"absence":{"to":null,"from":null,"manual":true,"reason":"Vacaciones"},"enabled":true,"pending":0,"can_edit":true,"returned":0,"reviewer":"Maxi QA — Comercial","derivadas":2,"absent_now":true,"candidates":[{"id":"c0000000-0000-0000-0000-0000000000c1","name":"Comercial QA — Comercial","email": |
| RC-36 derivadas por ausencia: correo al circuito administrativo vigente (aprobador + solicitante + copias), sin Maxi | PASS | ["REVISION_OMITIDA:APPROVER:titular","REVISION_OMITIDA:AUTHOR:comercial","REVISION_OMITIDA:COPY:copia"] |
| RC-37 Maxi ausente → una solicitud nueva pasa directo a Administración (excepción registrada) | PASS | ["ENVIADA","REVISION_NO_APLICA","PENDIENTE"] |
| RC-38 termina la ausencia → las nuevas vuelven al circuito normal; las ya derivadas permanecen en Administración | PASS | {"p4":"REVISION"} |
| RC-39 ausencia programada para más tarde: mientras no empieza, todo sigue yendo a Maxi | PASS | false |
| RC-40 llegada la hora, la tarea por minuto que YA existe deriva las pendientes (sin cron nuevo) | PASS | [{"n":2}] |
| RC-41 vencida la ventana de ausencia, vuelve solo a Maxi sin tocar nada | PASS | "REVISION" |
| RC-42 E-CHEQ con pre-aprobación vigente y dentro del límite → registro directo (no crea solicitud ni pasa por Maxi) | PASS | {"st":"APROBADO","uso":{"id":1,"terms":{"days":30,"amount":480000,"due_date":"2027-01-14","issuer_cuit":"30000010029","issuer_name":"(sin nombre)","issuer_is_client":false},"repeated":false,"max_allowed":600000,"valid_until":"2027-02-13","antecedent_date":"2026-12-15"}} |
| RC-43 E-CHEQ de un tercero no autorizado (o por encima del límite) → no se registra directo; la solicitud entra en revisión comercial | PASS | {"ter":"ISSUER_NOT_APPROVED: el CUIT 30000010037 no está aprobado para este cliente (E-CHEQ de tercero) · enviá la solicitud de autorización","sobre":"OVER_LIMIT: el importe supera el máximo permitido (600,000.00 ) por 100,000.00 · enviá la solicitud de autorización"} |
| RC-44 falla el correo → la solicitud SE GUARDA igual (en revisión, con su alarma) | PASS | {"id":"3aa8f07e-1d6a-471c-9af6-03d0b1c8f171","stage":"REVISION_COMERCIAL","number":"AUT-000016","status":"REVISION","approver":"Maxi QA — Comercial","repeated":false} |
| RC-45 falla la alarma → la solicitud SE GUARDA igual y el error queda registrado | PASS | {"id":"a9669a0c-78a6-42fe-b29c-5412824e70b4","stage":"REVISION_COMERCIAL","number":"AUT-000017","status":"REVISION","approver":"Maxi QA — Comercial","repeated":false} |
| RC-46 doble clic: una sola solicitud (misma operación) y una sola decisión (el segundo clic recibe CONFLICTO) | PASS | {"c2":"CONFLICT: la solicitud ya no está pendiente de revisión o cambió (estado PENDIENTE)"} |
| RC-47 Maxi aprueba y Administración interviene AL MISMO TIEMPO → una sola decisión válida; la otra recibe CONFLICTO | PASS | {"x1":true,"x2":"CONFLICT: la solicitud ya no está pendiente de revisión o cambió (estado PENDIENTE)"} |
| RC-48 rol «Encargado comercial»: se le asigna sucursal como a un Comercial y la app lo reconoce (consulta total + revisión, sin Administración) | PASS | {"asg":true,"cfgEn":{"r":true,"v":true,"rv":true,"a":false}} |
| RC-49 el Encargado envía autorizaciones (pasan a la revisión de Maxi como cualquier comercial) | PASS | {"id":"f91d0b35-a93f-4469-9c89-79bf84eec1f8","stage":"REVISION_COMERCIAL","number":"AUT-000020","status":"REVISION","approver":"Maxi QA — Comercial","repeated":false} |
| RC-50 el Encargado ACEPTA en la revisión comercial (envía a Administración) pero no la suya propia | PASS | {"enSelf":"FORBIDDEN: no podés revisar tu propia solicitud"} |
| RC-51 correo del pase revisado por el Encargado: aprobador + solicitante + Maxi (responsable) + Encargado + copias, sin duplicados | PASS | ["REVISION_APROBADA:APPROVER:encargado","REVISION_APROBADA:APPROVER:maxi","REVISION_APROBADA:APPROVER:titular","REVISION_APROBADA:AUTHOR:comercial","REVISION_APROBADA:COPY:copia"] |
| RC-52 el Encargado NO da la aprobación definitiva (eso sigue siendo de Administración) | PASS | "FORBIDDEN: no sos el aprobador asignado ni Administrador General activo" |
| RC-53 el Encargado VE todo lo comercial: todas las solicitudes, historial, detalle, informes, KPI, alarmas, pre-aprobaciones y configuración (lectura) | PASS | {"lecturas":{"bandeja_todas":true,"lista_todas":true,"historial_todas":true,"detalle_ajeno":true,"informe":true,"kpi":true,"alarmas_historial":true,"alarmas_config":true,"aprobadores":true,"preaprob_lista":true,"preaprob_historial":true,"preaprob_cliente":true,"cargas":true,"revision_config":true}," |
| RC-54 el Encargado NO modifica parámetros ni configuraciones (ni intervención administrativa ni cuenta corriente restringida) | PASS | {"revision_config":false,"settings":false,"ruteo":false,"asignar":false,"alarmas":false,"margen":false,"suspender":false,"cuit":false,"kpi_modo":false,"padron":false,"intervenir":false,"cc":false} |
| RC-55 un Comercial común sigue viendo solo lo suyo y no puede revisar | PASS | {"inbC":"FORBIDDEN","revC":"FORBIDDEN: no tenés permiso de revisión comercial"} |
| RC-56 Administración cambia el responsable desde el Panel → las pendientes pasan al nuevo con su alarma (sin duplicar) | PASS | "Encargado QA — Encargado comercial" |
| RC-57 el permiso de Revisor Comercial se quita al responsable anterior (si no lo tiene por su rol) y el Encargado lo conserva por su rol | PASS | {"mx":false,"en":true} |
| RC-58 apagar el interruptor: las pendientes de revisión pasan a Administración y las nuevas siguen el circuito anterior | PASS | {"derivadas":7,"vivas":7} |
| RC-59 las funciones internas no se pueden llamar desde la app | PASS | {"_com_review_to_admin($1, 'X', null, 'X')":false,"_com_review_derive('X', null)":false,"_com_review_absence_due()":false,"_com_can_review($1)":false,"_com_viewer()":false,"_com_review_alarm_start(null)":false} |
| RC-60 sin sesión (anon) no se puede ejecutar nada de la revisión | PASS | {"a":false,"b":false} |
| RC-61 el envío real verifica al destinatario «revisor» igual que a un aprobador (sin abrir el correo a otros) | PASS | {"ok":true} |
| RC-62 consumo: sin cron, Realtime ni Edge Functions nuevas; la tarea por minuto existente sale enseguida sin pendientes (índice parcial) | PASS | {"plan":"Index Only Scan com_requests_status_idx","triggers":["com_requests_a_review","com_requests_a_review_close","com_requests_alarm_new","com_requests_alarm_reassign","trg_com_alarm_close_on_resolution"],"ms":[0.3,0.1,0.1,0.1,0.1]} |
| RC-63 reversión: funciones IDÉNTICAS a las de antes (md5), sin funciones nuevas; la pendiente pasa a Administración y la devuelta queda DEVUELTA (circuito anterior) | PASS | {"rv":{"ok":true},"dif":[],"extra":[]} |
| RC-64 la reversión conserva historial, solicitudes y decisiones (rechazos del revisor incluidos) | PASS | null |
| RC-65 después de revertir, las solicitudes funcionan como siempre | PASS | {"id":"523c09c1-df55-42d4-a324-9507641995b0","number":"AUT-000026","status":"PENDIENTE","approver":"Titular QA","repeated":false} |
| RC-66 se puede volver a aplicar después de revertir (queda APAGADA hasta que Administración la encienda) | PASS | {"ok":true} |

## Mediciones (ms, servidor local)

```json
{
  "crear_solicitud": {
    "n": 25,
    "ms_mediana": 4.1,
    "ms_max": 18.6
  },
  "aplicar_migracion": {
    "n": 1,
    "ms_mediana": 24.4,
    "ms_max": 24.4
  },
  "revisar": {
    "n": 1,
    "ms_mediana": 11.5,
    "ms_max": 11.5
  },
  "tarea_minuto_con_ausencia": {
    "n": 1,
    "ms_mediana": 11.4,
    "ms_max": 11.4
  },
  "tarea_minuto_sin_pendientes": {
    "n": 5,
    "ms_mediana": 0.1,
    "ms_max": 0.3
  },
  "bandeja_admin_30": {
    "n": 5,
    "ms_mediana": 5.3,
    "ms_max": 6.3
  },
  "bandeja_revision": {
    "n": 5,
    "ms_mediana": 1.1,
    "ms_max": 6.3
  },
  "config_app": {
    "n": 5,
    "ms_mediana": 1.5,
    "ms_max": 4.6
  },
  "reversion": {
    "n": 1,
    "ms_mediana": 17.2,
    "ms_max": 17.2
  }
}
```
