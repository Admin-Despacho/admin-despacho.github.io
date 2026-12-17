// SOLO PRUEBAS LOCALES · Horarios y reemplazos de aprobadores (20261215000100) + Cupo mensual de financiación propia beta (20261215000200).
// Datos ficticios; sin correo; sin producción. Se aplica sobre la cadena real: alarma desde Comercial (04/12) + alarma de nueva solicitud (14/12).
import { base } from '../kpi_fin/base.mjs';   // cadena del módulo comercial IGUAL a producción (ingesta, DNI, pedidos, _com_apply_row)
import { readFileSync, writeFileSync } from 'node:fs';
const PORT = 55447, H = 'propuestas/comercial/20261215000100_comercial_horarios_aprobadores.sql', HR = 'propuestas/comercial/REVERSION_HORARIOS_APROBADORES.sql',
      Q = 'propuestas/comercial/20261215000200_comercial_cupo_financiacion_beta.sql', QR = 'propuestas/comercial/REVERSION_CUPO_FINANCIACION_BETA.sql';
const B = await base({ dir: '/tmp/okd-horcupo', port: PORT, aplicar: ['propuestas/comercial/20261202000500_comercial_kpi_financiacion_otorgada_v5.sql', 'propuestas/comercial/20261202000600_kpi_consulta_rapida.sql',
  'propuestas/comercial/20261202000700_kpi_observacion_comercial.sql', 'propuestas/comercial/HOTFIX_20261202_quitar_disparadores_presencia_sc.sql', 'propuestas/comercial/20261204000100_comercial_alarma_desde_comercial.sql'] });
process.on('unhandledRejection', async e => { console.error('ERROR:', e && e.stack || e); try { await B.fin(); } catch { } process.exit(2); });
const q = async (s, a = [], cl = B.c) => (await cl.query(s, a)).rows;
const A = 'e0000000-0000-0000-0000-00000000000a', CC = 'c0000000-0000-0000-0000-0000000000c2', CS = 'c0000000-0000-0000-0000-0000000000c1',
      FR = 'c0000000-0000-0000-0000-0000000000a5', WI = 'c0000000-0000-0000-0000-0000000000a9', G = 'c0000000-0000-0000-0000-0000000000a8';
async function as(u, sql, args = []) {
  await q('begin'); try { await q(`select tst.u($1::uuid)`, [u]); await q('set local role authenticated'); const r = await q(sql, args); await q('commit'); return { ok: true, v: r[0] && Object.values(r[0])[0] }; }
  catch (e) { await q('rollback'); return { ok: false, err: e.message }; } }
const R = []; const res = (n, ok, d) => { R.push([n, ok ? 'PASS' : 'FAIL', JSON.stringify(d ?? null).slice(0, 600)]); console.log('..', n, '|', ok ? 'PASS' : 'FAIL', '|', R.at(-1)[2].slice(0, 300)); };
const md5 = async () => Object.fromEntries((await q(`select p.oid::regprocedure::text f, md5(pg_get_functiondef(p.oid)) m from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like '%com%' or p.proname like '%alarm%') order by 1`)).map(r => [r.f, r.m]));
const J = v => typeof v === 'string' ? JSON.parse(v) : v;

// ---------- usuarios ficticios: Comercial de cartera (CC), Comercial de sucursal (CS), Franco (FR, ADMIN), Wilfredo (WI), Gabriela (G, ADMIN) ----------
await q(`insert into auth.users(id, email) values ($1, 'com.cartera@t'), ($2, 'com.suc@t'), ($3, 'franco@t'), ($4, 'wilfredo@t'), ($5, 'gabriela@t') on conflict do nothing`, [CC, CS, FR, WI, G]);
await q(`select set_config('okd.sync', 'on', false)`);
await q(`insert into public.profiles(id, full_name, email, role, status) values ($1, 'Comercial Cartera QA', 'com.cartera@t', 'COMERCIAL', 'ACTIVO'), ($2, 'Comercial Sucursal QA', 'com.suc@t', 'COMERCIAL', 'ACTIVO'),
  ($3, 'Franco QA', 'franco@t', 'ADMIN', 'ACTIVO'), ($4, 'Wilfredo QA', 'wilfredo@t', 'SOLO_LECTURA', 'ACTIVO'), ($5, 'Gabriela QA', 'gabriela@t', 'ADMIN', 'ACTIVO') on conflict (id) do nothing`, [CC, CS, FR, WI, G]);
for (const u of [FR, WI, G]) await q(`insert into public.user_permission_overrides(user_id, permission_code, granted, set_by, reason) values ($1, 'com.approve', true, $2, 'QA') on conflict do nothing`, [u, A]);
await q(`select set_config('okd.sync', '', false)`);
await as(A, `select public.com_set_routing('CARTERA', $1)::text`, [FR]); await as(A, `select public.com_set_routing('SUCURSAL:MONTECASEROS', $1)::text`, [WI]);
await as(A, `select public.com_set_assignment($1, 'CARTERA', null, 'Cartera Norte')::text`, [CC]); await as(A, `select public.com_set_assignment($1, 'SUCURSAL', 'MONTECASEROS', null)::text`, [CS]);
await q(`update public.com_settings set alarm_initial_user = $1, alarm_escalation_users = array[$2::uuid] where id = 'DEFAULT'`, [WI, G]);
await as(A, `select public.com_import_clients('padron_qa.xlsx', 'sha-hc', $1::jsonb)::text`, [JSON.stringify([{ _row: 2, erp_id: '9001', razon_social: 'CLIENTE HORARIO QA', nombre: null, doc_type: 'CUIT', doc_number: '30000000015' }])]);
const CID = (await q(`select id from public.com_clients where razon_social = 'CLIENTE HORARIO QA'`))[0].id;
// alarma del 14/12 tal como está en main (circuito Gabriela → Wilfredo)
await q("select set_config('okd.alarm_chain', $1, false)", ['{' + G + ',' + WI + '}']);
await q(readFileSync('propuestas/comercial/20261214000100_comercial_alarma_nueva_solicitud.sql', 'utf8'));

const antes = await md5();
globalThis.TRG_ANTES = (await q(`select count(*)::int n from pg_trigger t where t.tgrelid in ('public.com_sc_documents'::regclass, 'public.com_ingests'::regclass, 'public.com_ingest_batches'::regclass) and not t.tgisinternal`))[0].n;
const apH = await q(readFileSync(H, 'utf8')).then(() => ({ ok: true }), e => ({ ok: false, err: e.message }));
const apQ = await q(readFileSync(Q, 'utf8')).then(() => ({ ok: true }), e => ({ ok: false, err: e.message }));
res('HC-00 las dos migraciones se aplican sobre la cadena actual (alarmas del 04/12 y 14/12)', apH.ok && apQ.ok, { apH, apQ });

// ===================== HORARIOS =====================
const ahora = (await q(`select (now() at time zone 'America/Argentina/Buenos_Aires') t, extract(isodow from now() at time zone 'America/Argentina/Buenos_Aires')::int d`))[0];
const minNow = ahora.t.getHours() * 60 + ahora.t.getMinutes(), hm = m => String(Math.floor(Math.max(0, Math.min(m, 1439)) / 60)).padStart(2, '0') + ':' + String(Math.max(0, Math.min(m, 1439)) % 60).padStart(2, '0');
const dia = ahora.d === 6 ? 'sa' : 'lv', domingo = ahora.d === 7;
const setH = (u, i, o, sub) => as(A, `select public.com_hours_set($1, $2, $3, $4, $5, $6)::text`, dia === 'lv' ? [u, i, o, '', '', sub] : [u, '', '', i, o, sub]);
let op = 0;
const pedir = async (u, amount = 250000) => { const r = await as(u, `select public.com_create_request('FINANCIACION', $1, $2, $3::jsonb, null, $4)::text`, [CID, 'PED-HC-' + (++op), JSON.stringify({ amount, installments: 1, first_due: (await q(`select ((now() at time zone 'America/Argentina/Buenos_Aires')::date + 7)::text d`))[0].d }), 'op-hc-' + op]); if (!r.ok) throw new Error(r.err); return J(r.v); };
const req = async id => (await q(`select * from public.com_requests where id = $1`, [id]))[0];
const evs = async id => (await q(`select kind, reason from public.com_request_events where request_id = $1 order by seq`, [id]));
const notif = async (u, id) => (await q(`select title from public.notifications where user_id = $1 and body is not null and (title like '%' || (select number from public.com_requests where id = $2) || '%' or title like 'NUEVA SOLICITUD%' or title like 'SOLICITUD COMERCIAL%') and created_at >= (select created_at from public.com_requests where id = $2) order by created_at`, [u, id])).map(r => r.title);
const alarma = async id => (await q(`select * from public.com_alarms where request_id = $1 and status = 'PENDIENTE_ATENCION'`, [id]))[0];

if (domingo) res('HC-H* (domingo: las pruebas con reloj real se omiten; el domingo nadie trabaja)', true, 'SKIP');
else {
  // Franco ingresa dentro de 30 min; Wilfredo ya está trabajando; reemplazo de Franco = Wilfredo
  const s1 = await setH(FR, hm(minNow + 30), '23:59', WI), s2 = await setH(WI, hm(minNow - 60), hm(minNow + 300), FR);
  res('HC-01 Administración carga horario y reemplazo de cada aprobador', s1.ok && s2.ok, { s1, s2 });
  const l = await as(A, `select public.com_hours_list()::text`); const L = J(l.v);
  res('HC-02 la lista muestra a los aprobadores con su horario, reemplazo y si están en horario ahora', l.ok && L.enabled === true && L.items.find(x => x.user_id === WI).ahora_en_horario === true && L.items.find(x => x.user_id === FR).ahora_en_horario === false, L.items.map(x => [x.name, x.lv_in, x.lv_out, x.sa_in, x.substitute_name, x.ahora_en_horario]));
  const r1 = await pedir(CC); const q1 = await req(r1.id);
  res('HC-03 solicitud de CARTERA con Franco fuera de horario y Wilfredo trabajando → se asigna a Wilfredo, recordando que el titular es Franco', q1.assigned_approver_id === WI && q1.hours_titular === FR && q1.hours_return_at !== null && /Wilfredo/.test(r1.approver), { approver: r1.approver, ret: q1.hours_return_at });
  const e1 = await evs(r1.id);
  res('HC-04 el historial lo explica: «Reemplazo de Franco fuera de horario (ingresa HH:MM; si sigue pendiente vuelve a él)»', e1.some(e => e.kind === 'ASIGNADA_POR_HORARIO' && /Reemplazo de Franco QA fuera de horario \(ingresa \d\d:\d\d/.test(e.reason)), e1);
  res('HC-05 el aviso interno «pendiente» (campana de Autorizaciones) le llega a Wilfredo, no a Franco', (await q(`select count(*)::int n from public.com_notifications where user_id = $1 and title = $2`, [WI, 'Autorización ' + q1.number + ' pendiente']))[0].n === 1 && (await q(`select count(*)::int n from public.com_notifications where user_id = $1 and title = $2`, [FR, 'Autorización ' + q1.number + ' pendiente']))[0].n === 0, null);
  const a1 = await alarma(r1.id);
  res('HC-06 la alarma arranca por Wilfredo (circuito Wilfredo → Gabriela, sin repetir)', a1 && JSON.stringify(a1.chain) === JSON.stringify([WI, G]), a1 && a1.chain);
  const w1 = await as(WI, `select public.com_my_alarms_page(20)::text`);
  res('HC-07 en la pantalla de Wilfredo suena', w1.ok && J(w1.v).items.some(x => x.request && x.request.id === r1.id && x.ring), null);
  // ---- ingresa Franco: vuelve a él ----
  await q(`update public.com_requests set hours_return_at = now() - interval '1 second' where id = $1`, [r1.id]);
  const v0 = (await req(r1.id)).version;
  await q(`select public.com_alarm_escalate_due()`);
  const q1b = await req(r1.id), a1b = await alarma(r1.id);
  res('HC-08 cuando ingresa Franco, la tarea por minuto que ya existe la DEVUELVE a Franco (asignada a él, versión nueva)', q1b.assigned_approver_id === FR && q1b.hours_returned_at !== null && q1b.version === v0 + 1, { asg: q1b.assigned_approver_id, v: [v0, q1b.version] });
  res('HC-09 historial «vuelve al titular» + aviso a Franco «Autorización … vuelve a vos»', (await evs(r1.id)).some(e => e.kind === 'DEVUELTA_AL_TITULAR' && /vuelve al titular porque Wilfredo QA no la resolvió/.test(e.reason)) &&
    (await q(`select count(*)::int n from public.com_notifications where user_id = $1 and title = $2`, [FR, 'Autorización ' + q1.number + ' vuelve a vos']))[0].n === 1, await evs(r1.id));
  res('HC-10 la alarma vuelve a arrancar por Franco (Franco → Gabriela → Wilfredo)', a1b && JSON.stringify(a1b.chain) === JSON.stringify([FR, G, WI]), a1b && a1b.chain);
  const dw = await as(WI, `select public.com_decide($1, $2, 'APROBAR', null, null)::text`, [r1.id, q1b.version]);
  res('HC-11 Wilfredo ya no puede resolverla (ahora es de Franco)', !dw.ok && /FORBIDDEN/.test(dw.err), dw.err);
  const n0 = (await q(`select count(*)::int n from public.com_request_events where request_id = $1`, [r1.id]))[0].n; await q(`select public.com_alarm_escalate_due()`);
  res('HC-12 repetir la tarea no la mueve otra vez ni duplica avisos', (await q(`select count(*)::int n from public.com_request_events where request_id = $1`, [r1.id]))[0].n === n0, n0);
  // ---- Wilfredo la resolvió antes: no vuelve ----
  const r2 = await pedir(CC); const q2 = await req(r2.id);
  const d2 = await as(WI, `select public.com_decide($1, $2, 'APROBAR', null, null)::text`, [r2.id, q2.version]);
  await q(`update public.com_requests set hours_return_at = now() - interval '1 second' where id = $1`, [r2.id]); await q(`select public.com_alarm_escalate_due()`);
  const q2b = await req(r2.id);
  res('HC-13 si Wilfredo la resolvió antes de las 9, queda resuelta por él y no vuelve', d2.ok && q2b.status === 'APROBADA' && q2b.decided_by === WI && q2b.assigned_approver_id === WI && !(await evs(r2.id)).some(e => e.kind === 'DEVUELTA_AL_TITULAR'), { d2: d2.ok || d2.err, st: q2b.status });
  // ---- Franco en horario ----
  await setH(FR, hm(minNow - 30), '23:59', WI); const r3 = await pedir(CC);
  res('HC-14 Franco en horario → va a Franco como siempre', (await req(r3.id)).assigned_approver_id === FR && (await req(r3.id)).hours_titular === null, null);
  // ---- fuera del horario laboral: ninguno trabaja → asignación de siempre ----
  await setH(FR, hm(minNow + 60), '23:59', WI); await setH(WI, hm(minNow + 30), '23:59', FR); const r4 = await pedir(CC);
  res('HC-15 nadie en horario (descanso / antes de ingresar todos) → se respeta la asignación de siempre (Franco)', (await req(r4.id)).assigned_approver_id === FR && (await req(r4.id)).hours_titular === null, null);
  // ---- el titular ya se retiró (sucursal de Wilfredo; Franco trabajando) → queda con Franco, sin regreso ----
  if (minNow >= 61) {
    await setH(WI, '00:00', hm(minNow - 1), FR); await setH(FR, hm(minNow - 30), '23:59', WI); const r5 = await pedir(CS); const q5 = await req(r5.id);
    res('HC-16 sucursal con Wilfredo ya retirado y Franco trabajando → va a Franco y QUEDA con él (no vuelve al día siguiente)', q5.assigned_approver_id === FR && q5.hours_titular === WI && q5.hours_return_at === null &&
      (await evs(r5.id)).some(e => /ya se retiró/.test(e.reason || '')), { asg: q5.assigned_approver_id, ret: q5.hours_return_at });
  } else res('HC-16 (antes de la 01:01: se omite)', true, 'SKIP');
  // ---- sin horario cargado / interruptor ----
  await q(`delete from public.com_approver_hours where user_id = $1`, [FR]); const r6 = await pedir(CC);
  res('HC-17 titular sin horario cargado → nada cambia', (await req(r6.id)).assigned_approver_id === FR, null);
  await setH(FR, hm(minNow + 30), '23:59', WI); await setH(WI, hm(minNow - 60), hm(minNow + 300), FR);
  const off = await as(A, `select public.com_hours_set_enabled(false)::text`); const r7 = await pedir(CC);
  res('HC-18 interruptor apagado → asignación de siempre', off.ok && (await req(r7.id)).assigned_approver_id === FR, null);
  await as(A, `select public.com_hours_set_enabled(true)::text`);
  // ---- nunca bloquea ----
  await q(`alter function public._com_hours_pick(uuid, timestamptz) rename to _com_hours_pick_ok`);
  await q(`create function public._com_hours_pick(uuid, timestamptz) returns jsonb language plpgsql as $$ begin raise exception 'FALLA SIMULADA'; end $$`);
  const r8 = await pedir(CC).catch(e => ({ err: e.message }));
  await q(`drop function public._com_hours_pick(uuid, timestamptz)`); await q(`alter function public._com_hours_pick_ok(uuid, timestamptz) rename to _com_hours_pick`);
  res('HC-19 si el cálculo de horario falla, la solicitud SE GUARDA con la asignación de siempre y el error queda en el registro', r8.id && (await req(r8.id)).assigned_approver_id === FR && (await q(`select count(*)::int n from public.audit_log where action = 'COM_HORARIO_ERROR'`))[0].n >= 1, r8);
}
// ---- V2: reemplazo NO habilitado (cuenta INVITACION_PENDIENTE, como Wilfredo hoy en producción) ----
if (!domingo) {
  await q(`select set_config('okd.sync', 'on', false)`); await q(`update public.profiles set status = 'INVITACION_PENDIENTE' where id = $1`, [WI]); await q(`select set_config('okd.sync', '', false)`);
  const sv = await setH(FR, hm(minNow + 30), '23:59', WI), L2 = J((await as(A, `select public.com_hours_list()::text`)).v), fw = L2.items.find(x => x.user_id === FR), ww = L2.items.find(x => x.user_id === WI);
  res('HC-28 Administración PUEDE configurar a Wilfredo de reemplazo aunque su cuenta esté INVITACION_PENDIENTE, con aviso claro; Franco y Wilfredo se distinguen por nombre y correo',
    sv.ok && /todavía no recibe solicitudes \(cuenta INVITACION_PENDIENTE/.test(J(sv.v).aviso) && ww && ww.status === 'INVITACION_PENDIENTE' && ww.habilitado === false && /no recibe solicitudes/.test(fw.aviso) && fw.email === 'franco@t' && ww.email === 'wilfredo@t', { aviso: J(sv.v).aviso, fw: fw.aviso, ww: [ww.status, ww.email] });
  const ri = await pedir(CC); const qi = await req(ri.id);
  res('HC-29 con el reemplazo no habilitado la solicitud NO se le asigna: se conserva la asignación válida (Franco)', qi.assigned_approver_id === FR && qi.hours_titular === null, { asg: qi.assigned_approver_id });
  await q(`select set_config('okd.sync', 'on', false)`); await q(`update public.profiles set status = 'ACTIVO' where id = $1`, [WI]); await q(`select set_config('okd.sync', '', false)`);
  const ra = await pedir(CC); const qa = await req(ra.id);
  res('HC-30 cuando Wilfredo activa su cuenta, entra solo al circuito configurado (sin volver a configurar)', qa.assigned_approver_id === WI && qa.hours_titular === FR, { asg: qa.assigned_approver_id });
  await q(`select set_config('okd.sync', 'on', false)`); await q(`update public.profiles set status = 'DESHABILITADO' where id = $1`, [WI]); await q(`select set_config('okd.sync', '', false)`);
  await q(`select public.com_alarm_escalate_due()`); const qa2 = await req(ra.id), ev2 = await evs(ra.id), al2 = await alarma(ra.id);
  res('HC-31 si el reemplazo deja de estar habilitado con la solicitud en sus manos, vuelve ENSEGUIDA al titular habilitado (nunca queda solo en un usuario inactivo) y la alarma arranca por Franco',
    qa2.assigned_approver_id === FR && ev2.some(e => e.kind === 'DEVUELTA_AL_TITULAR' && /ya no está habilitado/.test(e.reason)) && al2 && al2.chain[0] === FR, { asg: qa2.assigned_approver_id, ev: ev2.at(-1), chain: al2 && al2.chain });
  await q(`select set_config('okd.sync', 'on', false)`); await q(`update public.profiles set status = 'ACTIVO' where id = $1`, [WI]); await q(`select set_config('okd.sync', '', false)`);
}
// ---- cálculo por día con horas fijas (independiente del reloj) ----
await q(`insert into public.com_approver_hours(user_id, lv_in, lv_out, sa_in, sa_out, substitute) values ($1, '09:00', '18:00', '09:00', '13:00', $2), ($2, '08:00', '17:00', '08:00', '13:00', $1)
         on conflict (user_id) do update set lv_in = excluded.lv_in, lv_out = excluded.lv_out, sa_in = excluded.sa_in, sa_out = excluded.sa_out, substitute = excluded.substitute`, [FR, WI]);
const pk = async t => J((await q(`select public._com_hours_pick($1, $2::timestamptz)::text p`, [FR, t]))[0].p);
const [m1, m2, m3, m4, m5, m6] = await Promise.all(['2026-12-15 08:30-03', '2026-12-15 09:00-03', '2026-12-15 07:30-03', '2026-12-19 08:15-03', '2026-12-19 14:00-03', '2026-12-20 08:30-03'].map(pk));
res('HC-20 martes 08:30 → Wilfredo, vuelve a Franco a las 09:00', m1.approver === WI && new Date(m1.return_at).toISOString() === new Date('2026-12-15T09:00:00-03:00').toISOString(), m1);
res('HC-21 martes 09:00 → Franco · martes 07:30 (nadie trabaja) → Franco', m2.approver === FR && m3.approver === FR, [m2, m3]);
res('HC-22 sábado 08:15 → Wilfredo con regreso a las 09:00 (horario de sábado) · sábado 14:00 (nadie) → Franco', m4.approver === WI && new Date(m4.return_at).toISOString() === new Date('2026-12-19T09:00:00-03:00').toISOString() && m5.approver === FR, [m4, m5]);
res('HC-23 domingo → asignación de siempre', m6.approver === FR, m6);
const bad = await as(A, `select public.com_hours_set($1, '18:00', '09:00', '', '', null)::text`, [FR]), bad2 = await as(A, `select public.com_hours_set($1, '09:00', '', '', '', null)::text`, [FR]);
const nadm = await as(WI, `select public.com_hours_set($1, '09:00', '18:00', '', '', null)::text`, [WI]), nadm2 = await as(CC, `select public.com_hours_list()::text`);
res('HC-24 validación: ingreso después de la salida o incompleto se rechaza; solo Administración configura', !bad.ok && /BAD_HOURS/.test(bad.err) && !bad2.ok && !nadm.ok && /FORBIDDEN/.test(nadm.err) && !nadm2.ok, [bad.err, bad2.err, nadm.err]);
const intr = await as(CC, `select public._com_hours_return_due()::text`);
res('HC-25 las funciones internas no se pueden llamar desde la app', !intr.ok, intr.err);

await import('./cupo_v2.mjs').then(m => m.cupo({ q, as, res, req, pedir, J, A, FR, WI, G, CC, CS, CID, PORT, B }));

// ===================== REVERSIÓN =====================
const rq = await q(readFileSync(QR, 'utf8')).then(() => ({ ok: true }), e => ({ ok: false, err: e.message }));
const rh = await q(readFileSync(HR, 'utf8')).then(() => ({ ok: true }), e => ({ ok: false, err: e.message }));
const despues = await md5(), dif = Object.keys(antes).filter(k => antes[k] !== despues[k]), extra = Object.keys(despues).filter(k => !(k in antes));
const trg = (await q(`select count(*)::int n from pg_trigger where tgname in ('com_requests_hours_assign', 'com_requests_fin_quota')`))[0].n;
const r10 = await pedir(CC);
res('HC-26 reversión de las dos: funciones IDÉNTICAS a las de antes (md5), sin disparadores ni funciones nuevas, solicitudes funcionando; el historial del cupo se conserva',
  rq.ok && rh.ok && dif.length === 0 && extra.length === 0 && trg === 0 && r10.id && (await q(`select count(*)::int n from public.com_fin_quota_uses`))[0].n >= 2, { rq, rh, dif, extra, trg });
const re1 = await q(readFileSync(H, 'utf8')).then(() => ({ ok: true }), e => ({ ok: false, err: e.message })), re2 = await q(readFileSync(Q, 'utf8')).then(() => ({ ok: true }), e => ({ ok: false, err: e.message }));
res('HC-27 se pueden volver a aplicar después de revertir', re1.ok && re2.ok, { re1, re2 });

const ok = R.filter(r => r[1] === 'PASS').length;
writeFileSync('QA/horarios_cupo/RESULTADO_PRUEBA_SERVIDOR.md', `# Horarios de aprobadores + Cupo de financiación propia (beta) · prueba de servidor local\n\n${ok}/${R.length} PASS\n\n| Prueba | Resultado | Detalle |\n|---|---|---|\n` + R.map(r => `| ${r[0]} | ${r[1]} | ${r[2].replaceAll('|', '/').slice(0, 300)} |`).join('\n') + '\n');
console.log(`\nRESULTADO ${ok}/${R.length}`);
await B.fin();
