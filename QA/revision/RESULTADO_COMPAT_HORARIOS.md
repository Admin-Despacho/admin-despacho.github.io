# Compatibilidad con Horarios y reemplazos V2 (no publicado)

**6/6 PASS**

| Prueba | Resultado | Detalle |
|---|---|---|
| CH-REVISION→HORARIOS-01 ambos paquetes se aplican en este orden | PASS | [] |
| CH-REVISION→HORARIOS-02 en revisión: los horarios NO actúan todavía (sin reemplazo ni alarma administrativa) | PASS | {"status":"REVISION","assigned_approver_id":"c0000000-0000-0000-0000-0000000000a1","hours_titular":null} |
| CH-REVISION→HORARIOS-03 al aprobar Maxi se aplican los horarios vigentes: titular fuera de horario → reemplazo Wilfredo (registrado) y la alarma empieza por él | PASS | {"d":true,"q1":{"status":"PENDIENTE","assigned_approver_id":"c0000000-0000-0000-0000-0000000000a9","hours_titular":"c0000000-0000-0000-0000-0000000000a1","hours_return_at":null},"ev":["ENVIADA","REVISION_PENDIENTE","REVISION_APROBADA","ASIGNADA_POR_HORARIO","PENDIENTE"],"chain":["c0000000-0000-0000-0000-0000000000a9","c0000000-0000-0000-0000-0000000000a8"]} |
| CH-HORARIOS→REVISION-01 ambos paquetes se aplican en este orden | PASS | [] |
| CH-HORARIOS→REVISION-02 en revisión: los horarios NO actúan todavía (sin reemplazo ni alarma administrativa) | PASS | {"status":"REVISION","assigned_approver_id":"c0000000-0000-0000-0000-0000000000a1","hours_titular":null} |
| CH-HORARIOS→REVISION-03 al aprobar Maxi se aplican los horarios vigentes: titular fuera de horario → reemplazo Wilfredo (registrado) y la alarma empieza por él | PASS | {"d":true,"q1":{"status":"PENDIENTE","assigned_approver_id":"c0000000-0000-0000-0000-0000000000a9","hours_titular":"c0000000-0000-0000-0000-0000000000a1","hours_return_at":null},"ev":["ENVIADA","REVISION_PENDIENTE","REVISION_APROBADA","ASIGNADA_POR_HORARIO","PENDIENTE"],"chain":["c0000000-0000-0000-0000-0000000000a9","c0000000-0000-0000-0000-0000000000a8"]} |
