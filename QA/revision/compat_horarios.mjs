// SOLO PRUEBAS LOCALES · Compatibilidad de la revisión comercial (20261215000600) con el paquete «Horarios y reemplazos + cupo beta V2»
// (todavía NO publicado; se toma del commit fb6f44b). Se prueba en los DOS órdenes de aplicación. Datos ficticios.
import { base } from './base.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
const MIG = readFileSync('propuestas/comercial/20261215000600_comercial_revision_comercial.sql', 'utf8');
const H = execSync('git show fb6f44b:propuestas/comercial/20261215000100_comercial_horarios_aprobadores.sql').toString();
const CU = execSync('git show fb6f44b:propuestas/comercial/20261215000200_comercial_cupo_financiacion_beta.sql').toString();
const A = 'e0000000-0000-0000-0000-00000000000a', C1 = 'c0000000-0000-0000-0000-0000000000c1', MX = 'c0000000-0000-0000-0000-0000000000b1',
      W = 'c0000000-0000-0000-0000-0000000000a1', G = 'c0000000-0000-0000-0000-0000000000a8', WI = 'c0000000-0000-0000-0000-0000000000a9';
const R = []; const res = (n, ok, d) => { R.push([n, ok ? 'PASS' : 'FAIL', JSON.stringify(d ?? null).slice(0, 400)]); console.log('..', n, '|', ok ? 'PASS' : 'FAIL', '|', R.at(-1)[2]); };
for (const orden of [['REVISION', 'HORARIOS'], ['HORARIOS', 'REVISION']]) {
  const B = await base('/tmp/okd-rev-compat');
  const q = async (s, a = []) => (await B.c.query(s, a)).rows;
  async function as(u, sql, args = []) { await q('begin'); try { await q(`select tst.u($1::uuid)`, [u]); await q('set local role authenticated'); const r = await q(sql, args); await q('commit'); return { ok: true, v: r[0] && Object.values(r[0])[0] }; } catch (e) { await q('rollback'); return { ok: false, err: e.message }; } }
  await q(`insert into auth.users(id, email) values ($1, 'c@qa.invalid'), ($2, 'm@qa.invalid'), ($3, 't@qa.invalid'), ($4, 'g@qa.invalid'), ($5, 'w@qa.invalid') on conflict do nothing`, [C1, MX, W, G, WI]);
  await q(`select set_config('okd.sync', 'on', false)`);
  await q(`insert into public.profiles(id, full_name, email, role, status) values ($1, 'Comercial QA', 'c@qa.invalid', 'COMERCIAL', 'ACTIVO'), ($2, 'Maxi QA', 'm@qa.invalid', 'COMERCIAL', 'ACTIVO'),
    ($3, 'Titular QA', 't@qa.invalid', 'SOLO_LECTURA', 'ACTIVO'), ($4, 'Gabriela QA', 'g@qa.invalid', 'ADMIN', 'ACTIVO'), ($5, 'Wilfredo QA', 'w@qa.invalid', 'SOLO_LECTURA', 'ACTIVO')`, [C1, MX, W, G, WI]);
  for (const u of [W, G, WI]) await q(`insert into public.user_permission_overrides(user_id, permission_code, granted, set_by, reason) values ($1, 'com.approve', true, $2, 'QA')`, [u, A]);
  await q(`select set_config('okd.sync', '', false)`);
  await as(A, `select public.com_set_routing('SUCURSAL:MONTECASEROS', $1)::text`, [W]); await as(A, `select public.com_set_assignment($1, 'SUCURSAL', 'MONTECASEROS', null)::text`, [C1]);
  await as(A, `select public.com_import_clients('p.xlsx', 's', '[{"_row":2,"erp_id":"8200","razon_social":"CLIENTE COMPAT QA","nombre":null,"doc_type":"CUIT","doc_number":"30000010002"}]'::jsonb)::text`);
  const CID = (await q(`select id from public.com_clients where razon_social = 'CLIENTE COMPAT QA'`))[0].id;
  await q("select set_config('okd.alarm_chain', $1, false)", ['{' + G + ',' + WI + '}']);
  await q(readFileSync('propuestas/comercial/20261214000100_comercial_alarma_nueva_solicitud.sql', 'utf8'));
  const errs = [];
  for (const p of orden) for (const sql of (p === 'REVISION' ? [MIG] : [H, CU])) await q(sql).catch(e => errs.push(p + ': ' + e.message));
  res(`CH-${orden.join('→')}-01 ambos paquetes se aplican en este orden`, errs.length === 0, errs);
  // titular fuera de horario TODO el día; Wilfredo reemplazo con horario completo
  await as(A, `select public.com_hours_set($1, '03:00', '03:01', '03:00', '03:01', $2)::text`, [W, WI]);
  await as(A, `select public.com_hours_set($1, '00:00', '23:59', '00:00', '23:59', null)::text`, [WI]);
  await as(A, `select public.com_hours_set_enabled(true)::text`);
  await as(A, `select public.com_review_set_config($1::jsonb)::text`, [JSON.stringify({ enabled: true, reviewer: MX })]);
  const c = await as(C1, `select public.com_create_request('FINANCIACION', $1, 'PED-C1', '{"amount": 100000, "installments": 2}'::jsonb, null, 'op-c1')::text`, [CID]);
  const r = JSON.parse(c.v);
  const q0 = (await q(`select status, assigned_approver_id, hours_titular from public.com_requests where id = $1`, [r.id]))[0];
  res(`CH-${orden.join('→')}-02 en revisión: los horarios NO actúan todavía (sin reemplazo ni alarma administrativa)`, q0.status === 'REVISION' && q0.hours_titular === null &&
    (await q(`select count(*)::int n from public.com_alarms where request_id = $1 and not review_stage`, [r.id]))[0].n === 0, q0);
  const v = (await q(`select version from public.com_requests where id = $1`, [r.id]))[0].version;
  const d = await as(MX, `select public.com_review_decide($1, $2, 'APROBAR', null)::text`, [r.id, v]);
  const q1 = (await q(`select status, assigned_approver_id, hours_titular, hours_return_at from public.com_requests where id = $1`, [r.id]))[0];
  const ev = (await q(`select kind from public.com_request_events where request_id = $1 order by seq`, [r.id])).map(x => x.kind);
  const al = (await q(`select chain from public.com_alarms where request_id = $1 and status = 'PENDIENTE_ATENCION'`, [r.id]))[0];
  res(`CH-${orden.join('→')}-03 al aprobar Maxi se aplican los horarios vigentes: titular fuera de horario → reemplazo Wilfredo (registrado) y la alarma empieza por él`,
    d.ok && q1.status === 'PENDIENTE' && q1.assigned_approver_id === WI && q1.hours_titular === W && ev.includes('ASIGNADA_POR_HORARIO') && al && al.chain[0] === WI, { d: d.ok || d.err, q1, ev, chain: al && al.chain });
  await B.fin();
}
const ok = R.filter(r => r[1] === 'PASS').length;
writeFileSync('QA/revision/RESULTADO_COMPAT_HORARIOS.md', `# Compatibilidad con Horarios y reemplazos V2 (no publicado)\n\n**${ok}/${R.length} PASS**\n\n| Prueba | Resultado | Detalle |\n|---|---|---|\n` + R.map(r => `| ${r[0]} | ${r[1]} | ${r[2].replaceAll('|', '/')} |`).join('\n') + '\n');
console.log(`RESULTADO ${ok}/${R.length}`);
