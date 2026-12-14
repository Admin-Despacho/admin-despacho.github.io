# Alarma de nueva solicitud en circuito · prueba de servidor local

28/28 PASS

| Prueba | Resultado | Detalle |
|---|---|---|
| AN-00 la migración se aplica sobre la cadena de producción (con la alarma desde Comercial del 04/12) | PASS | {"ok":true} |
| AN-01 orden configurado por id: Gabriela → Wilfredo (destinatario inicial de la alarma actual); 60 s por persona; encendida | PASS | {"alarm_new_request":true,"alarm_request_step_seconds":60,"alarm_request_chain":["c0000000-0000-0000-0000-0000000000a8","c0000000-0000-0000-0000-0000000000a9"]} |
| AN-02 Comercial envía la solicitud → se crea la alarma automática (circuito titular → Gabriela → Wilfredo) y suena SOLO para el titular | PASS | {"chain":["c0000000-0000-0000-0000-0000000000a1","c0000000-0000-0000-0000-0000000000a8","c0000000-0000-0000-0000-0000000000a9"],"s0":["titular"]} |
| AN-03 aviso (campana + push) SOLO al titular al crearse; Gabriela y Wilfredo todavía no reciben nada | PASS | {"W":["NUEVA SOLICITUD COMERCIAL"],"G":[]} |
| AN-04 la pantalla informa a quién le toca, quién sigue y cuándo cambia | PASS | {"turno":"Titular QA","segundos":60,"siguiente":"Gabriela QA — Administrador General","cambia_a_las":"2026-12-14T19:48:56.312449+00:00","nueva_solicitud":true} |
| AN-05 a los 59 s sigue sonando el titular; al minuto pasa a Gabriela y deja de sonar en el titular | PASS | {"s59":["titular"],"s61":["gabriela"]} |
| AN-06 la tarea por minuto que ya existe avisa a Gabriela (campana + push) y registra el TURNO | PASS | ["NUEVA SOLICITUD COMERCIAL"] |
| AN-07 al segundo minuto pasa a Wilfredo (último) | PASS | ["wilfredo"] |
| AN-08 nadie atendió → el circuito VUELVE A EMPEZAR por el titular, con aviso «SIN ATENDER» | PASS | {"s181":["titular"],"n":["NUEVA SOLICITUD COMERCIAL · SIN ATENDER"]} |
| AN-09 segunda vuelta: vuelve a Gabriela | PASS | ["gabriela"] |
| AN-10 repetir la tarea dentro del mismo minuto NO duplica avisos | PASS | 4 |
| AN-11 si la tarea se demoró 5 minutos (de 4:01 a 9:01), suena para quien corresponde AHORA (minuto 9 = titular, 4.ª vuelta) y se avisa una sola vez | PASS | {"turn_antes":4} |
| AN-12 Gabriela la atiende aunque el turno sea de Wilfredo → ATENDIDA, deja de sonar en TODOS | PASS | {"att":{"ok":true,"v":"{\"id\": \"ba1068d5-91e4-48af-93cc-707682d0a417\", \"ok\": true, \"number\": \"ALR-000001\", \"status\": \"ATENDIDA\", \"request_id\": \"acd94dad-5d1c-4374-bb5c-d5911e549775\", \"attended_as\": \"ESCALAMIENTO\", \"seconds_to_attend\": 0}"},"st":"ATENDIDA"} |
| AN-13 atendida: el circuito no avanza más ni manda avisos | PASS | 5 |
| AN-14 Comercial ve quién la tomó | PASS | {"at":"Gabriela QA — Administrador General"} |
| AN-15 titular y Wilfredo tocan ATENDER a la vez → una sola atención; el otro recibe «ya fue atendida por…» | PASS | {"x1":{"ok":true,"v":"{\"id\": \"4cf01eca-38b0-4ae5-9bf2-4f63cca6219b\", \"ok\": true, \"number\": \"ALR-000002\", \"status\": \"ATENDIDA\", \"request_id\": \"83eb7264-2bf5-49a9-a3b2-a2bdbeacd1b8\", \"attended_as\": \"DESTINATARIO_INICIAL\", \"seconds_to_attend\": 0}"},"x2":{"ok":false,"err":"CONFLI |
| AN-16 el titular aprueba sin tocar ATENDER → la alarma se cierra sola y no suena más | PASS | {"d3":true,"st":"CANCELADA"} |
| AN-17 Comercial pide además «urgencia» → no se duplica: es la misma alarma activa | PASS | {"ok":true,"v":"{\"id\": \"9b433031-e782-421e-adeb-ea225ebf625a\", \"ok\": true, \"number\": \"ALR-000004\", \"status\": \"PENDIENTE_ATENCION\", \"existing\": true, \"repeated\": false, \"raised_at\": \"2026-12-14T19:47:56.450225+00:00\", \"raised_by\": \"Comercial QA — Comercial\", \"escalated_at\" |
| AN-18 si cambia el aprobador de una solicitud pendiente, el circuito vuelve a empezar por el nuevo titular (Franco → Gabriela → Wilfredo) | PASS | {"chain":["c0000000-0000-0000-0000-0000000000a5","c0000000-0000-0000-0000-0000000000a8","c0000000-0000-0000-0000-0000000000a9"],"s4":["franco"]} |
| AN-19 si la titular es Gabriela, no se repite: Gabriela → Wilfredo | PASS | ["c0000000-0000-0000-0000-0000000000a8","c0000000-0000-0000-0000-0000000000a9"] |
| AN-20 titular dado de baja (o sin permiso de aprobar) → el circuito empieza por Gabriela y sigue Wilfredo, sin repetir | PASS | ["c0000000-0000-0000-0000-0000000000a8","c0000000-0000-0000-0000-0000000000a9"] |
| AN-21 si la alarma falla, la solicitud SE GUARDA igual y el error queda en el registro | PASS | "3e86eaab-3a85-42fb-b0f0-aa41ea6ea874" |
| AN-22 interruptor apagado → la solicitud se guarda sin alarma automática | PASS | null |
| AN-23 la urgencia manual de siempre sigue igual (sin circuito: suena para su destinatario como hoy) | PASS | {"m8":{"ok":true,"v":"{\"id\": \"cfee728a-01d1-4dbf-86fb-5001f7fff4e8\", \"ok\": true, \"number\": \"ALR-000008\", \"status\": \"PENDIENTE_ATENCION\", \"delivery\": {\"push\": \"QUEUED\", \"origen\": \"APROBADOR_ASIGNADO\", \"campana\": \"REGISTRADA\", \"push_error\": null, \"destinatario\": \"Titul |
| AN-24 el minuto por persona no puede bajarse a menos de 30 s ni pasar de 10 min (configuración protegida) | PASS | "rechazado" |
| AN-25 las funciones internas no se pueden llamar desde la app | PASS | "permission denied for function _com_alarm_rotate_due" |
| AN-26 reversión: todas las funciones quedan IDÉNTICAS a las de antes (md5), sin disparadores, y las solicitudes siguen funcionando | PASS | {"rv":{"ok":true},"dif":[],"trg":0} |
| AN-27 se puede volver a aplicar después de revertir | PASS | {"ok":true} |
