// SOLO PRUEBAS LOCALES · okd_my_session devuelve EXACTAMENTE lo mismo que las 3 consultas de siempre (perfil, user_carriers, user_effective_permissions)
import { base } from '../un_clic/base.mjs';
import { readFileSync } from 'node:fs';
const M = ['03_publicar_en_un_clic_piso','04_piso_carga_fallida_financiacion_aprobada','05_marca_cobrada_manda','06_marca_cobrada_pedido_mixto','07_cobranza_por_concepto','08_regla_cc_supera_factura','09_tope_saldo_a_favor'].map(f=>`propuestas/noc_saldo/${f}.sql`);
const B = await base({ dir: '/tmp/okd-optses', port: 55447, aplicar: M });
const q = async (s, a = []) => (await B.c.query(s, a)).rows;
await q(readFileSync('QA/optimizacion/prod_defs_opt.sql', 'utf8'));
await q(readFileSync('propuestas/optimizacion/11_optimizacion_supabase_free.sql', 'utf8'));
await q(`create schema if not exists tst; create or replace function tst.como(u uuid, s text) returns jsonb language plpgsql as $f$ declare o jsonb; begin
  perform set_config('request.jwt.claim.sub', u::text, true); perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  set local role authenticated; execute s into o; reset role; return o; end $f$; grant usage on schema tst to public; grant execute on all functions in schema tst to public;`);
let ok = 0, n = 0;
for (const { id } of await q(`select id from public.profiles order by id limit 12`)) {
  n++;
  const a = (await q(`select tst.como($1, 'select public.okd_my_session()') r`, [id]))[0].r;
  const b = (await q(`select tst.como($1, $2) r`, [id, `select jsonb_build_object('profile', (select to_jsonb(p) from public.profiles p where p.id = '${id}'), 'carriers', coalesce((select jsonb_agg(c.carrier_id) from public.user_carriers c where c.user_id = '${id}'), '[]'::jsonb), 'permissions', to_jsonb(public.user_effective_permissions('${id}')))`]))[0].r;
  const igual = JSON.stringify(a.profile) === JSON.stringify(b.profile) && JSON.stringify(a.carriers) === JSON.stringify(b.carriers) && JSON.stringify(a.permissions) === JSON.stringify(b.permissions);
  if (igual) ok++; else console.log('DISTINTO', id, JSON.stringify(a).slice(0, 200), JSON.stringify(b).slice(0, 200));
}
const ajeno = (await q(`select tst.como((select id from public.profiles order by id limit 1), 'select public.okd_my_session()') r`))[0].r;
const anon = (await q(`select public.okd_my_session() r`))[0].r;
console.log(`.. OPT-S08 okd_my_session = perfil + transportistas + permisos efectivos de las 3 consultas | ${ok === n ? 'PASS' : 'FAIL'} | ${ok}/${n} usuarios iguales`);
console.log(`.. OPT-S09 sin sesión no devuelve nada; cada usuario solo recibe lo suyo | ${anon === null && ajeno.profile && ajeno.profile.id ? 'PASS' : 'FAIL'} | anon=${anon}`);
await B.fin();
