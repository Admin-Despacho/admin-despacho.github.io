// SOLO PRUEBAS LOCALES · optimización 11 (tareas programadas). Base local idéntica a producción (03 a 09) + definiciones REALES de producción de
// comm_smtp_tick, queue_sheet_emails y el cron de push (QA/optimizacion/prod_defs_opt.sql). cron/net/vault SIMULADOS: cada invocación de Edge
// Function queda registrada (net.llamadas). Se simula un DÍA completo minuto a minuto (1.440 vueltas) ANTES y DESPUÉS, con los mismos datos.
// Uso: node QA/optimizacion/prueba_cron.mjs
import { base } from '../un_clic/base.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const M = ['03_publicar_en_un_clic_piso', '04_piso_carga_fallida_financiacion_aprobada', '05_marca_cobrada_manda', '06_marca_cobrada_pedido_mixto', '07_cobranza_por_concepto',
  '08_regla_cc_supera_factura', '09_tope_saldo_a_favor'].map(f => `propuestas/noc_saldo/${f}.sql`);
const B = await base({ dir: '/tmp/okd-optim', port: 55449, aplicar: M });
const falla = async e => { console.error('ERROR:', e && e.stack || e); try { await B.fin(); } catch { } process.exit(2); };
process.on('unhandledRejection', falla);
const q = async (s, a = []) => (await B.c.query(s, a)).rows;
await q(readFileSync('QA/optimizacion/prod_defs_opt.sql', 'utf8'));
for (const [k, v] of [['okd_project_url', 'https://proyecto-de-prueba.supabase.co'], ['okd_push_gateway_jwt', 'jwt.de.prueba'], ['okd_push_cron_secret', 'sec-push'], ['comm_cron_secret', 'sec-comm'], ['okd_cron_secret', 'sec-cron']])
  await q(`select vault.create_secret($1, $2, 'prueba')`, [v, k]);
await q(`insert into public.notification_settings(id) values ('DEFAULT') on conflict (id) do nothing`);
// el reloj de la prueba: cada función que mira la hora usa tst.now() (la MISMA transformación antes y después)
const conReloj = async firmas => { for (const f of firmas) {
  const r = await q(`select to_regprocedure($1) is not null e`, [f]); if (!r[0].e) continue;
  const d = (await q(`select pg_get_functiondef($1::regprocedure) d`, [f]))[0].d; await q(d.replace(/(?<!tst\.)\bnow\(\)/g, 'tst.now()')); } };
const FIRMAS = ['public.comm_smtp_tick()', 'public.queue_sheet_emails(date)', 'public.okd_push_tick()', 'public._okd_mail_pending(text)'];
await conReloj(FIRMAS);
const DIA = '2026-12-11';   // día simulado (hora de Mendoza)
const hora = m => `${DIA}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00-03:00`;
async function minuto(m) {
  await q(`update tst.reloj set t = $1::timestamptz`, [hora(m)]);
  await q(`select public.comm_smtp_tick()`);
  const cmd = (await q(`select command from cron.job where jobname = 'okd-push-notificaciones'`))[0].command;
  await q(cmd.replace(/(?<!tst\.)\bnow\(\)/g, 'tst.now()'));
}
async function dia() {
  await q(`truncate net.llamadas`);
  for (let m = 0; m < 1440; m++) await minuto(m);
  const r = await q(`select regexp_replace(url, '^.*/functions/v1/', '') || coalesce(' · ' || (body->>'action'), '') k, count(*)::int n from net.llamadas group by 1 order by 1`);
  const tot = r.reduce((t, x) => t + x.n, 0); return { total: tot, detalle: Object.fromEntries(r.map(x => [x.k, x.n])) };
}
const R = []; const res = (n, ok, d) => { R.push([n, ok ? 'PASS' : 'FAIL', JSON.stringify(d).slice(0, 900)]); console.log('..', n, '|', ok ? 'PASS' : 'FAIL', '|', R.at(-1)[2]); };
await q(`set session_replication_role = replica`);   // filas de prueba sin depender de hojas/vehículos reales (datos FICTICIOS)
// Datos como producción el 10/12: 4 aprobaciones y 1 correo a cliente en ERROR permanente (miles de reintentos), nada más pendiente
const ins = async () => {
  await q(`delete from public.approval_email_jobs; delete from public.customer_email_jobs; delete from public.sheet_email_jobs; delete from public.report_emails; delete from public.push_jobs; delete from public.vehicle_service_email_jobs; delete from public.vehicle_inspection_email_requests`);
  for (const [i, r] of [[1, 30414], [2, 23116], [3, 74], [4, 14]].entries())
    await q(`insert into public.approval_email_jobs(id, route_id, route_version, kind, recipient, idempotency_key, status, error, retry_count) values (gen_random_uuid(), gen_random_uuid(), 2, 'INTERNAL_ROUTE_APPROVAL_REQUEST', 'qa@ejemplo.test', 'qa-ap-' || $1, 'ERROR', 'SMTP_REJECTED', $2)`, [i, r[1]]);
  await q(`insert into public.customer_email_jobs(id, route_id, stop_id, kind, recipient, idempotency_key, status, error, retry_count) values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'DELIVERED', 'cli@ejemplo.test', 'qa-cu-1', 'ERROR', 'SMTP_POR_VERIFICAR', 7539)`);
};
await ins();
// ── ANTES: producción tal cual ───────────────────────────────────────────────────────────────────────────────────────────────────
const antes = await dia();
const defAntes = (await q(`select md5(pg_get_functiondef('public.comm_smtp_tick()'::regprocedure)) m, (select command from cron.job where jobname='okd-push-notificaciones') c`))[0];
// ── se aplica 11 (interruptores APAGADOS) ────────────────────────────────────────────────────────────────────────────────────────
await q(`set session_replication_role = origin`);
await q(readFileSync('propuestas/optimizacion/11_optimizacion_supabase_free.sql', 'utf8'));
await conReloj(FIRMAS); await q(`set session_replication_role = replica`);
const apagado = await dia();
res('OPT-S01 con 11 aplicada y los interruptores APAGADOS: exactamente las mismas invocaciones que hoy', JSON.stringify(apagado) === JSON.stringify(antes), { antes: antes.total, apagado: apagado.total });
// ── interruptores ENCENDIDOS ─────────────────────────────────────────────────────────────────────────────────────────────────────
await q(`update public.okd_feature_flags set enabled = true where key in ('opt_cron_mail', 'opt_cron_push')`);
const despues = await dia();
res('OPT-S02 día sin trabajo pendiente (con los 5 errores permanentes de producción): invocaciones antes → después', despues.total < antes.total * 0.30, { antes, despues });
res('OPT-S03 sin cambios: comm-dispatcher cada minuto (1.440) e informe programado cada 15 min (96)',
  despues.detalle['comm-dispatcher'] === 1440 && despues.detalle['commercial-reports · scheduled'] === 96, despues.detalle);
res('OPT-S04 barrido de recuperación cada 15 min (96 por día) para hojas, inspecciones, service, informe y push; aprobaciones y clientes con solo correos de 10+ fallas: NINGUNA invocación (fin de los reintentos infinitos)',
  ['internal-approvals · send_sheet_emails', 'internal-approvals · send_inspection_emails', 'internal-approvals · send_service_alerts', 'commercial-reports · drain_corporate', 'push-notifications'].every(k => despues.detalle[k] === 96)
  && !despues.detalle['internal-approvals · send_queued'] && !despues.detalle['internal-approvals · send_customer_queued'], despues.detalle);
// ── latencia: con trabajo pendiente se invoca EN EL MISMO MINUTO (como hoy) ─────────────────────────────────────────────────────
const enMinuto = async (m, prep, k) => { await prep(); await q(`truncate net.llamadas`); await minuto(m);
  const n = (await q(`select count(*)::int n from net.llamadas where regexp_replace(url, '^.*/functions/v1/', '') || coalesce(' · ' || (body->>'action'), '') = $1`, [k]))[0].n; return n; };
const L = {};
L.aprobacion = await enMinuto(607, () => q(`insert into public.approval_email_jobs(id, route_id, route_version, kind, recipient, idempotency_key, status) values (gen_random_uuid(), gen_random_uuid(), 1, 'INTERNAL_ROUTE_APPROVAL_REQUEST', 'sup@ejemplo.test', 'qa-ap-nuevo', 'QUEUED')`), 'internal-approvals · send_queued');
L.cliente = await enMinuto(608, () => q(`insert into public.customer_email_jobs(id, route_id, stop_id, kind, recipient, idempotency_key, status) values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'DELIVERED', 'c2@ejemplo.test', 'qa-cu-nuevo', 'QUEUED')`), 'internal-approvals · send_customer_queued');
L.informe = await enMinuto(609, () => q(`insert into public.report_emails(id, report_id, recipient, idempotency_key, status) values (gen_random_uuid(), gen_random_uuid(), 'inf@ejemplo.test', 'qa-rep-1', 'QUEUED')`), 'commercial-reports · drain_corporate');
L.inspeccion = await enMinuto(611, () => q(`insert into public.vehicle_inspection_email_requests(inspection_id, requested_by, recipients, subject, body, status) values (gen_random_uuid(), gen_random_uuid(), array['i@ejemplo.test'], 's', 'b', 'PENDIENTE_ENVIO')`), 'internal-approvals · send_inspection_emails');
L.service = await enMinuto(612, () => q(`update public.notification_settings set service_email_enabled = true where id = 'DEFAULT'; insert into public.vehicle_service_email_jobs(id, vehicle_id, cycle_base_km, alert_level, alert_bucket, recipient, idempotency_key, status) values (gen_random_uuid(), gen_random_uuid(), 0, 'UPCOMING', 0, 'v@ejemplo.test', 'qa-sv-1', 'QUEUED')`), 'internal-approvals · send_service_alerts');
L.push = await enMinuto(613, () => q(`insert into public.push_jobs(id, notification_id, user_id, status) values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'QUEUED')`), 'push-notifications');
L.push_reintento_espera = await enMinuto(614, () => q(`update public.push_jobs set status = 'ERROR', attempt_count = 1, next_attempt_at = tst.now() + interval '4 minutes'`), 'push-notifications');
L.push_reintento_vence = await enMinuto(619, async () => { }, 'push-notifications');
res('OPT-S05 con trabajo pendiente se invoca en el MISMO minuto: aprobación, cliente, informe, inspección, service, push; un reintento de push con espera se invoca cuando vence (no antes)',
  L.aprobacion === 1 && L.cliente === 1 && L.informe === 1 && L.inspeccion === 1 && L.service === 1 && L.push === 1 && L.push_reintento_espera === 0 && L.push_reintento_vence === 1, L);
// hojas del día: se encolan desde el horario configurado y se invocan ese mismo minuto (antes: nunca; desde las 18:00: sí)
await q(`delete from public.sheet_email_jobs; update public.notification_settings set sheet_email_enabled = true, sheet_email_via = 'RESEND', sheet_email_time = '18:07', sheet_email_recipients = array['hojas@ejemplo.test'] where id = 'DEFAULT'`);
await q(`insert into public.route_pdfs(route_id, route_version, route_number, storage_path, file_name, status, generated_at) values (gen_random_uuid(), 1, '01-000001', 'x/y.pdf', 'y.pdf', 'OK', $1::timestamptz)`, [hora(600)]);
const s1759 = await enMinuto(1086, async () => { }, 'internal-approvals · send_sheet_emails');
const dbg = (await q(`select (select row_to_json(n) from public.notification_settings n where id='DEFAULT')::text ns, (select count(*) from public.route_pdfs)::int pdfs, (select count(*) from public.daily_dispatch_control)::int ctl`))[0];
const s1800 = await enMinuto(1087, async () => { }, 'internal-approvals · send_sheet_emails');
const enc = (await q(`select count(*)::int n from public.sheet_email_jobs where status = 'QUEUED'`))[0].n;
res('OPT-S06 correo diario de hojas: 18:06 no se invoca; 18:07 (horario configurado, fuera de los barridos) se encola (en SQL, igual que hacía la función) y se invoca ESE minuto', s1759 === 0 && s1800 === 1 && enc === 1, { '18:06': s1759, '18:07': s1800, encolados: enc, dbg });
// ── reversión ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
await q(`set session_replication_role = origin`);
await q(readFileSync('propuestas/optimizacion/REVERTIR_11_optimizacion_supabase_free.sql', 'utf8'));
await conReloj(FIRMAS);
const defRev = (await q(`select md5(pg_get_functiondef('public.comm_smtp_tick()'::regprocedure)) m, (select command from cron.job where jobname='okd-push-notificaciones') c,
  to_regprocedure('public.okd_push_tick()') is null sin_push, (select count(*)::int from public.okd_feature_flags where key like 'opt_%') flags`))[0];
res('OPT-S07 reversión: comm_smtp_tick y el comando del cron de push quedan IDÉNTICOS a producción; no quedan funciones ni interruptores nuevos',
  defRev.m === defAntes.m && defRev.c === defAntes.c && defRev.sin_push && defRev.flags === 0, { md5_antes: defAntes.m, md5_revertida: defRev.m, cron_igual: defRev.c === defAntes.c });
const pass = R.filter(r => r[1] === 'PASS').length;
console.log(`TOTAL ${pass} PASS / ${R.length - pass} FAIL · esperados 7`);
mkdirSync('QA/results', { recursive: true }); writeFileSync('QA/results/optimizacion_cron.json', JSON.stringify({ R, antes, apagado, despues, latencia: L }, null, 1));
await B.fin();
