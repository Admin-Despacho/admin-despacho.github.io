// SOLO PRUEBAS LOCALES · Recibos digitales: base = cadena de producción del módulo comercial (la de cuotas a cobrar) + TODAS las
// migraciones posteriores registradas en el repositorio hasta el main base. Usuarios y datos FICTICIOS (qa.invalid).
import { base as cbase, U } from '../cuotas/base.mjs';
export { U };
export const POSTERIORES_REC = ['propuestas/comercial/20261215000100_comercial_horarios_aprobadores.sql', 'propuestas/comercial/20261215000200_comercial_cupo_financiacion_beta.sql',
  'propuestas/comercial/20261216000100_comercial_cuotas_a_cobrar.sql', 'propuestas/comercial/20261218000100_correo_cotizacion_usd.sql',
  'propuestas/comercial/20261218000300_ajuste_cuota_factura.sql', 'propuestas/comercial/20261218000400_cuota_ajuste_directo_admin.sql',
  'supabase/migrations/20261222150608_cuota_vencimiento_con_aprobacion_admin.sql', 'supabase/migrations/20261222151513_cuota_espera_entrega_aprobada_48h.sql'];
export async function base(dir = '/tmp/okd-rec', extra = []) { return cbase(dir, [...POSTERIORES_REC, ...extra]); }
