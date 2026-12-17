// SOLO PRUEBAS LOCALES · Cuotas a cobrar: base = cadena de producción del módulo comercial (la de la revisión comercial) + las migraciones
// posteriores del módulo (alarma 14/12, promedio E-CHEQ, revisión comercial, USD 15/12). Usuarios y datos FICTICIOS (qa.invalid).
import { CADENA_REV } from '../revision/base.mjs';
import { base as kbase } from '../kpi_fin/base.mjs';
import { readFileSync } from 'node:fs';
export const POSTERIORES = ['propuestas/comercial/20261214000100_comercial_alarma_nueva_solicitud.sql', 'propuestas/comercial/20261215000500_echeq_promedio_provisorio.sql',
  'propuestas/comercial/20261215000600_comercial_revision_comercial.sql', 'propuestas/comercial/20261215000700_revision_solo_financiacion_usd.sql',
  'propuestas/comercial/20261215000800_com_history_usd_solo_financiacion.sql'];
// usuarios ficticios fijos (los mismos ids que las pruebas de la revisión comercial)
export const U = { C1: 'c0000000-0000-0000-0000-0000000000c1', C2: 'c0000000-0000-0000-0000-0000000000c2', EN: 'c0000000-0000-0000-0000-0000000000b2',
  W: 'c0000000-0000-0000-0000-0000000000a1', G: 'c0000000-0000-0000-0000-0000000000a8', WI: 'c0000000-0000-0000-0000-0000000000a9', FR: 'c0000000-0000-0000-0000-0000000000a5',
  A: 'e0000000-0000-0000-0000-00000000000a' };
export async function base(dir = '/tmp/okd-cuotas', extra = []) {
  const B = await kbase({ dir, aplicar: CADENA_REV });
  const q = (s, a) => B.c.query(s, a);
  await q(`insert into auth.users(id, email) values ($1, 'comercial@qa.invalid'), ($2, 'comercial2@qa.invalid'), ($3, 'encargado@qa.invalid'), ($4, 'titular@qa.invalid'),
    ($5, 'gabriela@qa.invalid'), ($6, 'wilfredo@qa.invalid'), ($7, 'franco@qa.invalid') on conflict do nothing`, [U.C1, U.C2, U.EN, U.W, U.G, U.WI, U.FR]);
  await q(`select set_config('okd.sync', 'on', false)`);
  await q(`insert into public.profiles(id, full_name, email, role, status) values ($1, 'Comercial QA', 'comercial@qa.invalid', 'COMERCIAL', 'ACTIVO'), ($2, 'Comercial Dos QA', 'comercial2@qa.invalid', 'COMERCIAL', 'ACTIVO'),
    ($3, 'Encargado QA', 'encargado@qa.invalid', 'COMERCIAL', 'ACTIVO'), ($4, 'Titular QA', 'titular@qa.invalid', 'SOLO_LECTURA', 'ACTIVO'), ($5, 'Gabriela QA', 'gabriela@qa.invalid', 'ADMIN', 'ACTIVO'),
    ($6, 'Wilfredo QA', 'wilfredo@qa.invalid', 'SOLO_LECTURA', 'ACTIVO'), ($7, 'Franco QA', 'franco@qa.invalid', 'ADMIN', 'ACTIVO') on conflict (id) do nothing`, [U.C1, U.C2, U.EN, U.W, U.G, U.WI, U.FR]);
  for (const u of [U.W, U.G, U.WI, U.FR]) await q(`insert into public.user_permission_overrides(user_id, permission_code, granted, set_by, reason) values ($1, 'com.approve', true, $2, 'QA') on conflict do nothing`, [u, U.A]);
  await q(`select set_config('okd.sync', '', false)`);
  await q(`select set_config('okd.alarm_chain', $1, false)`, ['{' + U.G + ',' + U.WI + '}']);
  for (const f of [...POSTERIORES, ...extra]) { try { await q(readFileSync(f, 'utf8')); } catch (e) { throw new Error(f + ': ' + e.message); } }
  return B;
}
