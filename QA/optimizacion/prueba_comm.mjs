// SOLO PRUEBAS LOCALES · V2 (12): comm-dispatcher solo con trabajo + barrido cada 5 min; cron que recibe 401 sin invocar. Base local = producción
// (03 a 09) + definiciones reales (prod_defs_opt.sql, prod_defs_v2.sql) + 11 + 12. Se simula un día minuto a minuto (1.440 vueltas de los dos crons).
// Uso: node QA/optimizacion/prueba_comm.mjs
import { base } from '../un_clic/base.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const M = ['03_publicar_en_un_clic_piso', '04_piso_carga_fallida_financiacion_aprobada', '05_marca_cobrada_manda', '06_marca_cobrada_pedido_mixto', '07_cobranza_por_concepto',
  '08_regla_cc_supera_factura', '09_tope_saldo_a_favor'].map(f => `propuestas/noc_saldo/${f}.sql`);
const B = await base({ dir: '/tmp/okd-optv2', port: 55449, aplicar: M });
process.on('unhandledRejection', async e => { console.error('ERROR:', e && e.stack || e); try { await B.fin(); } catch { } process.exit(2); });
const q = async (s, a = []) => (await B.c.query(s, a)).rows;
await q(readFileSync('QA/optimizacion/prod_defs_opt.sql', 'utf8'));
await q(readFileSync('QA/optimizacion/prod_defs_v2.sql', 'utf8'));
for (const [k, v] of [['okd_project_url', 'https://proyecto-de-prueba.supabase.co'], ['okd_push_gateway_jwt', 'jwt.de.prueba'], ['okd_push_cron_secret', 'sec-push'], ['comm_cron_secret', 'sec-comm'], ['okd_cron_secret', 'sec-cron']])
  await q(`select vault.create_secret($1, $2, 'prueba')`, [v, k]);
await q(`insert into public.notification_settings(id) values ('DEFAULT') on conflict (id) do nothing;
  update public.notification_settings set sheet_email_enabled = true, sheet_email_via = 'RESEND', sheet_email_time = '21:00', sheet_email_recipients = array['informe@ejemplo.test'] where id = 'DEFAULT';
  insert into public.daily_dispatch_control(id, cutover_day, enabled, max_mime_bytes) values ('DEFAULT', '2026-12-01', true, 5000000) on conflict (id) do nothing;
  insert into public.ar_holiday_years values (2026) on conflict do nothing; insert into public.ar_national_holidays(day, name) values ('2026-12-08', 'Inmaculada Concepción') on conflict do nothing;`);
await q(readFileSync('propuestas/optimizacion/11_optimizacion_supabase_free.sql', 'utf8'));
await q(`update public.okd_feature_flags set enabled = true where key in ('opt_cron_mail', 'opt_cron_push')`);   // V1 activa (como en producción)
const conReloj = async () => { for (const f of ['public.comm_smtp_tick()', 'public.queue_sheet_emails(date)', 'public.okd_push_tick()', 'public._okd_mail_pending(text)', 'public._okd_comm_pending()', 'public.daily_dispatch_clock()', 'public.daily_dispatch_config()']) {
  if (!(await q(`select to_regprocedure($1) is not null e`, [f]))[0].e) continue;
  const d = (await q(`select pg_get_functiondef($1::regprocedure) d`, [f]))[0].d; await q(d.replace(/(?<!tst\.)\bnow\(\)/g, 'tst.now()')); } };
await conReloj();
let DIA = '2026-12-11';   // jueves hábil
const hora = m => `${DIA}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00-03:00`;
async function minuto(m) {
  await q(`update tst.reloj set t = $1::timestamptz`, [hora(m)]);
  await q(`select public.comm_smtp_tick()`);
  if (m % 5 === 0) { const c = (await q(`select command from cron.job where jobname = 'okd-comunicaciones-despachador'`))[0].command; await q(c.replace(/(?<!tst\.)\bnow\(\)/g, 'tst.now()')); }
}
const cuenta = async () => (await q(`select count(*) filter (where url like '%comm-dispatcher' and coalesce(body->>'action','') = '' ) total from net.llamadas`))[0].total * 1;
async function dia() { await q(`truncate net.llamadas`); for (let m = 0; m < 1440; m++) await minuto(m); return cuenta(); }
const R = []; const res = (n, ok, d) => { R.push([n, ok ? 'PASS' : 'FAIL', JSON.stringify(d).slice(0, 700)]); console.log('..', n, '|', ok ? 'PASS' : 'FAIL', '|', R.at(-1)[2]); };
await q(`delete from public.daily_dispatch_batches; insert into public.daily_dispatch_batches(report_day, state) values ('2026-12-11', 'SEALED')`);   // el informe de hoy ya salió (como un día normal)
// ── ANTES (11 sin 12) ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const antes = await dia();
const defAntes = (await q(`select md5(pg_get_functiondef('public.comm_smtp_tick()'::regprocedure)) m, (select command from cron.job where jobname='okd-comunicaciones-despachador') c`))[0];
await q(readFileSync('propuestas/optimizacion/12_optimizacion_v2_comunicaciones.sql', 'utf8')); await conReloj();
const apagado = await dia();
res('V2-01 con 12 aplicada y opt_cron_comm APAGADO: mismas invocaciones de comm-dispatcher que hoy (1.440 del tick + 288 del cron de 5 min)', apagado === antes && antes === 1728, { antes, apagado });
await q(`update public.okd_feature_flags set enabled = true where key = 'opt_cron_comm'`);
const despues = await dia();
res('V2-02 día sin trabajo: comm-dispatcher 1.728 → 288 (barrido cada 5 min; el cron que recibía 401 ya no se invoca)', despues === 288, { antes, despues });
// ── trabajo real: se invoca en el MISMO minuto ───────────────────────────────────────────────────────────────────────────────
const enMinuto = async (m, prep) => { await prep(); await q(`truncate net.llamadas`); await minuto(m); return cuenta(); };
const L = {};
L.decision = await enMinuto(611, () => q(`insert into public.com_decision_mail_outbox(event_id, recipient, kind, event_kind, request_number, state) values (1, 'aprob@ejemplo.test', 'TO', 'APROBADA', 'A-1', 'PENDING'); update public.com_decision_mail_outbox set next_at = '2026-12-11T10:00:00-03:00'`));
await q(`update public.com_decision_mail_outbox set state = 'SENT'`);
L.decision_reintento_espera = await enMinuto(612, () => q(`update public.com_decision_mail_outbox set state = 'ERROR', attempts = 1, next_at = tst.now() + interval '2 minutes'`));
L.decision_reintento_vence = await enMinuto(614, async () => { });
L.decision_agotada = await enMinuto(616, () => q(`update public.com_decision_mail_outbox set attempts = 4`));
await q(`update public.com_decision_mail_outbox set state = 'SENT'`);
L.comunicado_hora = await enMinuto(673, () => q(`insert into public.comm_messages(id, internal_name, subject, body_html, status, schedule, version) values (gen_random_uuid(), 'qa', 'Aviso', '<p>x</p>', 'ACTIVO', '{"kind":"DAILY","time":"11:13","start_date":"2026-12-01"}', 1)`));
L.comunicado_otra_hora = await enMinuto(674, async () => { });
L.informe_corte = await enMinuto(1261, () => q(`delete from public.daily_dispatch_batches`));   // 21:01: sin informe de hoy y pasado el corte de las 21:00
L.informe_antes_corte = await enMinuto(1259, async () => { });
L.informe_esperando_pdf = await enMinuto(1263, () => q(`insert into public.daily_dispatch_batches(report_day, state) values ('2026-12-11', 'WAIT_PDF')`));
L.informe_destinatario = await enMinuto(1264, () => q(`update public.daily_dispatch_batches set state = 'SEALED'; insert into public.daily_dispatch_recipients(batch_id, recipient, state, next_at) select id, 'informe@ejemplo.test', 'PENDING', tst.now() from public.daily_dispatch_batches`));
await q(`update public.daily_dispatch_recipients set state = 'SENT'`);
L.informe_enviado = await enMinuto(1266, async () => { });
res('V2-03 con trabajo se invoca en el MISMO minuto: decisión comercial, comunicado a su hora, informe al pasar el corte, lote esperando PDF, destinatario pendiente; reintento con espera, recién al vencer; sin trabajo, no',
  L.decision === 1 && L.decision_reintento_espera === 0 && L.decision_reintento_vence === 1 && L.decision_agotada === 0 && L.comunicado_hora === 1 && L.comunicado_otra_hora === 0
  && L.informe_corte === 1 && L.informe_antes_corte === 0 && L.informe_esperando_pdf === 1 && L.informe_destinatario === 1 && L.informe_enviado === 0, L);
// domingo y feriado: sin informe (solo el barrido de 5 min), como hoy
await q(`delete from public.daily_dispatch_batches; delete from public.daily_dispatch_recipients; update public.comm_messages set status = 'PAUSADO'`);
DIA = '2026-12-13'; const domingo = await enMinuto(1261, async () => { });
DIA = '2026-12-08'; const feriado = await enMinuto(1261, async () => { });
res('V2-04 domingo y feriado nacional: pasado el corte NO se invoca por el informe (se respeta la exclusión vigente)', domingo === 0 && feriado === 0, { domingo, feriado });
// el cron de 5 min con el interruptor APAGADO conserva su comando original
await q(`update public.okd_feature_flags set enabled = false where key = 'opt_cron_comm'`); DIA = '2026-12-11';
await q(`truncate net.llamadas`); await q(`select public.okd_comm_cron5()`);
const orig = (await q(`select count(*)::int n from net.llamadas where url like '%comm-dispatcher'`))[0].n;
const bk = (await q(`select v from public.okd_opt_backup where k = 'v2:cron:okd-comunicaciones-despachador'`))[0].v;
res('V2-05 interruptor apagado: el cron de 5 min ejecuta su comando ORIGINAL (respaldo = comando de producción)', orig === 1 && bk.includes("'x-comm-cron'") && !bk.includes('Authorization'), { llamadas: orig });
// interruptor encendido: con SMTP conectado no se invoca; con Gmail o SMTP desconectado se invoca AUTENTICADO (el 401 era la única vía en ese caso)
await q(`update public.okd_feature_flags set enabled = true where key = 'opt_cron_comm'`);
const prov = async (p, c) => { await q(`create or replace function public.comm_mail_runtime() returns jsonb language sql stable as $f$ select jsonb_build_object('provider','${p}','connected',${c},'available_slots',10) $f$`);
  await q(`truncate net.llamadas`); await q(`select public.okd_comm_cron5()`); await q(`select public.comm_smtp_tick()`);
  return (await q(`select count(*)::int n, bool_and(headers ? 'Authorization') auth, bool_or(headers ? 'x-mail-smtp-only') solo from net.llamadas where url like '%comm-dispatcher'`))[0]; };
const smtp = await prov('SMTP', true), gmail = await prov('GMAIL', true), desc = await prov('SMTP', false);
await prov('SMTP', true);
res('V2-07 cron de 5 min con interruptor: SMTP conectado → solo la tarea de cada minuto; Gmail o SMTP desconectado → el cron invoca AUTENTICADO (se recupera la función, no se elimina)',
  gmail.n === 1 && gmail.auth && !gmail.solo && desc.n === 1 && desc.auth && smtp.n <= 1, { smtp, gmail, desc });
// ── reversión ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
await q(readFileSync('propuestas/optimizacion/REVERTIR_12_optimizacion_v2_comunicaciones.sql', 'utf8')); await conReloj();
const defRev = (await q(`select md5(pg_get_functiondef('public.comm_smtp_tick()'::regprocedure)) m, (select command from cron.job where jobname='okd-comunicaciones-despachador') c, to_regprocedure('public._okd_comm_pending()') is null sin`))[0];
res('V2-06 reversión: comm_smtp_tick (de 11) y el cron de 5 min IDÉNTICOS; sin funciones de 12', defRev.m === defAntes.m && defRev.c === defAntes.c && defRev.sin, { antes: defAntes.m, revertida: defRev.m });
const pass = R.filter(r => r[1] === 'PASS').length;
console.log(`TOTAL ${pass} PASS / ${R.length - pass} FAIL · esperados 7`);
mkdirSync('QA/results', { recursive: true }); writeFileSync('QA/results/optimizacion_v2_comm.json', JSON.stringify({ R, antes, apagado, despues, latencia: L }, null, 1));
await B.fin();
