// SOLO PRUEBAS LOCALES · Consumo adicional de la revisión comercial: filas, bytes y llamadas por solicitud, con el interruptor APAGADO vs ENCENDIDO.
// Mismo recorrido en ambos casos: crear → (revisión: aprobar) → aprobación definitiva. Datos ficticios; sin correo real.
import { base } from './base.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
const B = await base('/tmp/okd-rev-consumo');
const q = async (s, a = []) => (await B.c.query(s, a)).rows;
async function as(u, sql, args = []) { await q('begin'); try { await q(`select tst.u($1::uuid)`, [u]); await q('set local role authenticated'); const r = await q(sql, args); await q('commit'); return r[0] && Object.values(r[0])[0]; } catch (e) { await q('rollback'); throw e; } }
const A = 'e0000000-0000-0000-0000-00000000000a', C1 = 'c0000000-0000-0000-0000-0000000000c1', MX = 'c0000000-0000-0000-0000-0000000000b1', W = 'c0000000-0000-0000-0000-0000000000a1',
      G = 'c0000000-0000-0000-0000-0000000000a8', WI = 'c0000000-0000-0000-0000-0000000000a9';
await q(`insert into auth.users(id, email) values ($1, 'c@qa.invalid'), ($2, 'm@qa.invalid'), ($3, 't@qa.invalid'), ($4, 'g@qa.invalid'), ($5, 'w@qa.invalid')`, [C1, MX, W, G, WI]);
await q(`select set_config('okd.sync', 'on', false)`);
await q(`insert into public.profiles(id, full_name, email, role, status) values ($1, 'Comercial QA', 'c@qa.invalid', 'COMERCIAL', 'ACTIVO'), ($2, 'Maxi QA', 'm@qa.invalid', 'COMERCIAL', 'ACTIVO'),
  ($3, 'Titular QA', 't@qa.invalid', 'SOLO_LECTURA', 'ACTIVO'), ($4, 'Gabriela QA', 'g@qa.invalid', 'ADMIN', 'ACTIVO'), ($5, 'Wilfredo QA', 'w@qa.invalid', 'SOLO_LECTURA', 'ACTIVO')`, [C1, MX, W, G, WI]);
for (const u of [W, G, WI]) await q(`insert into public.user_permission_overrides(user_id, permission_code, granted, set_by, reason) values ($1, 'com.approve', true, $2, 'QA')`, [u, A]);
await q(`select set_config('okd.sync', '', false)`);
await as(A, `select public.com_set_routing('SUCURSAL:MONTECASEROS', $1)::text`, [W]); await as(A, `select public.com_set_assignment($1, 'SUCURSAL', 'MONTECASEROS', null)::text`, [C1]);
await q(`insert into public.com_mail_copy_authorizations(address, status, scope, visible_cc, authorized_by, authorized_at) values ('copia@qa.invalid', 'AUTORIZADA', 'TODAS', true, $1, now())`, [A]);
await as(A, `select public.com_import_clients('p.xlsx', 's', '[{"_row":2,"erp_id":"8400","razon_social":"CLIENTE CONSUMO QA","nombre":null,"doc_type":"CUIT","doc_number":"30000010002"}]'::jsonb)::text`);
const CID = (await q(`select id from public.com_clients where erp_id = '8400'`))[0].id;
await q("select set_config('okd.alarm_chain', $1, false)", ['{' + G + ',' + WI + '}']);
await q(readFileSync('propuestas/comercial/20261214000100_comercial_alarma_nueva_solicitud.sql', 'utf8'));
await q(readFileSync('propuestas/comercial/20261215000600_comercial_revision_comercial.sql', 'utf8'));
await q(`update public.com_settings set review_user = $1 where id = 'DEFAULT'`, [MX]);
const T = ['com_requests', 'com_request_events', 'com_notifications', 'com_email_jobs', 'com_alarms', 'com_alarm_events', 'notifications', 'push_jobs', 'com_decision_mail_outbox', 'com_decision_mail_payloads', 'audit_log'];
const foto = async () => Object.fromEntries(await Promise.all(T.map(async t => { const r = (await q(`select count(*)::int n, coalesce(sum(pg_column_size(x.*)), 0)::bigint b from public.${t} x`))[0]; return [t, { n: r.n, b: +r.b }]; })));
const N = 20; let op = 0; const ms = { off: [], on: [] };
async function ronda(rev) {
  const a = await foto();
  for (let i = 0; i < N; i++) {
    const t0 = performance.now();
    const r = JSON.parse(await as(C1, `select public.com_create_request('FINANCIACION', $1, $2, '{"amount": 500000, "installments": 2, "frequency": "SEMANAL"}'::jsonb, 'obs', $3)::text`, [CID, 'PC-' + (++op), 'op-c-' + op]));
    if (rev) await as(MX, `select public.com_review_decide($1, $2, 'APROBAR', null)::text`, [r.id, (await q(`select version from public.com_requests where id = $1`, [r.id]))[0].version]);
    await as(W, `select public.com_decide($1, $2, 'APROBAR', null, null)::text`, [r.id, (await q(`select version from public.com_requests where id = $1`, [r.id]))[0].version]);
    ms[rev ? 'on' : 'off'].push(performance.now() - t0);
  }
  const b = await foto();
  return Object.fromEntries(T.map(t => [t, { filas: +((b[t].n - a[t].n) / N).toFixed(2), bytes: Math.round((b[t].b - a[t].b) / N) }]));
}
const off = await ronda(false);
await q(`update public.com_settings set review_enabled = true where id = 'DEFAULT'`);
const on = await ronda(true);
const tot = x => Object.values(x).reduce((s, v) => ({ filas: +(s.filas + v.filas).toFixed(2), bytes: s.bytes + v.bytes }), { filas: 0, bytes: 0 });
// tarea por minuto existente: costo agregado SIN pendientes de revisión (índice parcial)
const t1 = performance.now(); for (let i = 0; i < 200; i++) await q(`select public._com_review_absence_due()`); const tick = (performance.now() - t1) / 200;
const med = L => [...L].sort((a, b) => a - b)[Math.floor(L.length / 2)];
const R = { solicitudes_por_caso: N, apagada: { por_solicitud: off, total: tot(off), ms_circuito_mediana: +med(ms.off).toFixed(1) }, encendida: { por_solicitud: on, total: tot(on), ms_circuito_mediana: +med(ms.on).toFixed(1) },
  adicional_por_solicitud: { filas: +(tot(on).filas - tot(off).filas).toFixed(2), bytes: tot(on).bytes - tot(off).bytes },
  correos_por_solicitud: { apagada: off.com_decision_mail_outbox.filas, encendida: on.com_decision_mail_outbox.filas }, avisos_push_por_solicitud: { apagada: off.notifications.filas, encendida: on.notifications.filas },
  tarea_por_minuto_ms_sin_pendientes: +tick.toFixed(3) };
writeFileSync('QA/revision/MEDICION_CONSUMO.json', JSON.stringify(R, null, 2)); console.log(JSON.stringify(R, null, 1));
await B.fin();
