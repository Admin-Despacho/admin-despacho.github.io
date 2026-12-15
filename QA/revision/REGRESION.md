# Regresión · revisión comercial + Encargado comercial (15/12/2026)

## Unitarias y compilación

- `npx vitest run`: **495/495** (491 existentes + 4 nuevas de la plantilla de correo).
- `deno test supabase/functions/admin-users`: **57/57** (usa `_shared/rules.js` con el rol nuevo).
- `vite build` (demo y producción): OK.

## Servidor (PostgreSQL local, cadena de producción)

- `QA/revision/prueba_servidor.mjs`: **67/67**.
- `QA/revision/compat_horarios.mjs` (Horarios V2 no publicado, ambos órdenes): **6/6**.
- `QA/alarma_nueva/prueba_servidor.mjs`: 28/28. `QA/preaprobaciones/prueba_servidor.mjs`: 21/21.
- `QA/preaprobaciones/prueba_servidor_v2.mjs`: 18/19 — **PV-18 falla igual en `main` sin modificar** (895ae93; no usa esta entrega).

## Navegador (demo)

| Prueba | Resultado |
|---|---|
| run_com_revision | TOTAL 16 PASS / 0 FAIL · esperados 16 |
| run_com_circuito | TOTAL 11 PASS / 0 FAIL · esperados 11 |
| run_com_cuotas | TOTAL 7 PASS / 0 FAIL · esperados 7 |
| run_com_alarma | TOTAL 17 PASS / 0 FAIL · esperados 17 |
| run_com_alarma_avisos | TOTAL 20 PASS / 0 FAIL · esperados 20 |
| run_com_alarma_solicitud | TOTAL 10 PASS / 0 FAIL · esperados 10 |
| run_com_alarma_comercial | TOTAL 12 PASS / 0 FAIL · esperados 12 |
| run_com_alarma_nueva | TOTAL 7 PASS / 0 FAIL · esperados 7 |
| run_com_preaprob_v2 | TOTAL 13 PASS / 0 FAIL · esperados 13 |
| run_com_consultar_aprobacion | TOTAL 6 PASS / 0 FAIL · esperados 6 |
| run_com_seguimiento_v2 | 13 PASS, 0 FAIL y corte en C4 (espera `[data-alarma-sol]`) — **falla igual en `main` sin modificar** (mismo error y mismo paso) |
| run_com_v5 | TOTAL 6 PASS / 0 FAIL · esperados 6 |
| run_invite_access | TOTAL 8 PASS / 0 FAIL |
| run_transportista_nuevo | TOTAL 8 PASS / 0 FAIL · esperados 8 |
| run_usuarios_v3 | 5 PASS / 1 FAIL — UV-05 actualizado a 8 roles (rol nuevo) y en PASS; **UV-06 falla igual en `main` sin modificar** |
| run_logout_comercial | PASS (cierre de sesión y recarga) |

Comparación con `main` sin modificar: worktree limpio de 895ae93, mismo comando y la misma demo compilada desde ese commit.
