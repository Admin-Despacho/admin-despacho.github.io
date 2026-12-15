# Correos de la revisión comercial · ejemplos reales del servidor local (sin envío)

Distribución que generaría cada evento (bandeja de salida real; PARA = principales, CC = copias autorizadas). Direcciones ficticias.

| Solicitud | Evento | PARA | CC | Archivo |
|---|---|---|---|---|
| AUT-000001 | ENVIADA | revisor@qa.invalid, comercial@qa.invalid | — | nueva_solicitud_a_revision.html |
| AUT-000001 | REVISION_DEVUELTA | revisor@qa.invalid, comercial@qa.invalid | — | maxi_solicita_modificaciones.html |
| AUT-000001 | REVISION_REENVIADA | revisor@qa.invalid, comercial@qa.invalid | — | comercial_reenvia_corregida.html |
| AUT-000001 | REVISION_APROBADA | aprobador@qa.invalid, revisor@qa.invalid, comercial@qa.invalid | copia.autorizada@qa.invalid | maxi_aprueba_pase_a_administracion.html |
| AUT-000002 | ENVIADA | revisor@qa.invalid, comercial@qa.invalid | — | — |
| AUT-000002 | REVISION_RECHAZADA | revisor@qa.invalid, comercial@qa.invalid | — | maxi_rechaza_definitivamente.html |
| AUT-000003 | ENVIADA | revisor@qa.invalid, comercial@qa.invalid | — | — |
| AUT-000003 | REVISION_INTERVENIDA | aprobador@qa.invalid, revisor@qa.invalid, comercial@qa.invalid | copia.autorizada@qa.invalid | administracion_interviene.html |
| AUT-000004 | ENVIADA | revisor@qa.invalid, comercial@qa.invalid | — | — |
| AUT-000004 | REVISION_OMITIDA | aprobador@qa.invalid, comercial@qa.invalid | copia.autorizada@qa.invalid | omitida_por_ausencia.html |

CCO: la plantilla y el envío corporativo no usan CCO (verificado en la distribución: solo PARA y CC).
