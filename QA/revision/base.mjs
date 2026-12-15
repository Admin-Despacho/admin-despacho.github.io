// SOLO PRUEBAS LOCALES · Revisión comercial: base con la MISMA cadena que producción del módulo comercial + correo corporativo (V3)
// + KPI V5 + alarmas 04/12 y 14/12 + pre-aprobaciones E-CHEQ V1/V2. Datos ficticios.
import { base as kbase } from '../kpi_fin/base.mjs';
export const CADENA_REV = ['QA/revision/vault_auth_stub.sql', 'propuestas/correo_corporativo/PANEL_SOLO.sql', 'propuestas/correo_corporativo/INSTALL.sql',
  'propuestas/correo_autorizaciones/20261202000100_correo_autorizaciones_v3.sql',
  'propuestas/comercial/20261202000500_comercial_kpi_financiacion_otorgada_v5.sql', 'propuestas/comercial/20261202000600_kpi_consulta_rapida.sql',
  'propuestas/comercial/20261202000700_kpi_observacion_comercial.sql', 'propuestas/comercial/HOTFIX_20261202_quitar_disparadores_presencia_sc.sql',
  'propuestas/comercial/20261204000100_comercial_alarma_desde_comercial.sql',
  'propuestas/preaprobaciones/20261211_preaprobaciones_echeq.sql', 'propuestas/preaprobaciones/20261212_preaprobaciones_echeq_v2.sql'];
export async function base(dir = '/tmp/okd-revision') { return kbase({ dir, aplicar: CADENA_REV }); }
