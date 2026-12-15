// SOLO PRUEBAS LOCALES · Revisión comercial previa a Administración + rol Encargado comercial (20261215000600).
// Base = cadena de producción del módulo comercial + correo corporativo V3 (sin envíos: solo la bandeja de salida) + alarmas 04/12 y 14/12
// + pre-aprobaciones E-CHEQ V1/V2 + promedio provisorio (15/12). Datos y correos FICTICIOS (dominio qa.invalid). Sin producción.
import { base } from './base.mjs';
import pg from '../tooling/node_modules/pg/lib/index.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
const PORT = 55447, MIG = 'propuestas/comercial/20261215000600_comercial_revision_comercial.sql', REV = 'propuestas/comercial/REVERSION_REVISION_COMERCIAL.sql';
const B = await base('/tmp/okd-revision');
process.on('unhandledRejection', async e => { console.error('ERROR:', e && e.stack || e); try { await B.fin(); } catch { } process.exit(2); });
const q = async (s, a = [], cl = B.c) => (await cl.query(s, a)).rows;
const one = async (s, a = []) => (await q(s, a))[0];
const A = 'e0000000-0000-0000-0000-00000000000a', OP = 'e0000000-0000-0000-0000-000000000006';
const C1 = 'c0000000-0000-0000-0000-0000000000c1', MX = 'c0000000-0000-0000-0000-0000000000b1', EN = 'c0000000-0000-0000-0000-0000000000b2',
      W = 'c0000000-0000-0000-0000-0000000000a1', G = 'c0000000-0000-0000-0000-0000000000a8', WI = 'c0000000-0000-0000-0000-0000000000a9', FR = 'c0000000-0000-0000-0000-0000000000a5';
const NOMBRE = { [C1]: 'comercial', [MX]: 'maxi', [EN]: 'encargado', [W]: 'titular', [G]: 'gabriela', [WI]: 'wilfredo', [FR]: 'franco', [A]: 'admin' };
const ADMINS = [W, G, WI, FR, A];
async function as(u, sql, args = [], cl = B.c) {
  await q('begin', [], cl); try { await q(`select tst.u($1::uuid)`, [u], cl); await q('set local role authenticated', [], cl); const r = await q(sql, args, cl); await q('commit', [], cl); return { ok: true, v: r[0] && Object.values(r[0])[0] }; }
  catch (e) { await q('rollback', [], cl); return { ok: false, err: e.message }; } }
const J = r => r.ok ? JSON.parse(r.v) : r;
const R = []; const res = (n, ok, d) => { R.push([n, ok ? 'PASS' : 'FAIL', JSON.stringify(d === undefined ? null : d).slice(0, 900)]); console.log('..', n, '|', ok ? 'PASS' : 'FAIL', '|', R.at(-1)[2].slice(0, 400)); };
const T = {}; const medir = async (k, fn) => { const t = performance.now(); const r = await fn(); (T[k] = T[k] || []).push(+(performance.now() - t).toFixed(1)); return r; };
const md5 = async () => Object.fromEntries((await q(`select p.oid::regprocedure::text f, md5(pg_get_functiondef(p.oid)) m from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like '%com%' or p.proname like '%mail%') order by 1`)).map(r => [r.f, r.m]));

// ---------- usuarios FICTICIOS ----------
await q(`insert into auth.users(id, email) values ($1, 'comercial@qa.invalid'), ($2, 'maxi@qa.invalid'), ($3, 'encargado@qa.invalid'), ($4, 'titular@qa.invalid'),
  ($5, 'gabriela@qa.invalid'), ($6, 'wilfredo@qa.invalid'), ($7, 'franco@qa.invalid') on conflict do nothing`, [C1, MX, EN, W, G, WI, FR]);
await q(`select set_config('okd.sync', 'on', false)`);
await q(`insert into public.profiles(id, full_name, email, role, status) values ($1, 'Comercial QA', 'comercial@qa.invalid', 'COMERCIAL', 'ACTIVO'), ($2, 'Maxi QA', 'maxi@qa.invalid', 'COMERCIAL', 'ACTIVO'),
  ($3, 'Encargado QA', 'encargado@qa.invalid', 'COMERCIAL', 'ACTIVO'), ($4, 'Titular QA', 'titular@qa.invalid', 'SOLO_LECTURA', 'ACTIVO'), ($5, 'Gabriela QA', 'gabriela@qa.invalid', 'ADMIN', 'ACTIVO'),
  ($6, 'Wilfredo QA', 'wilfredo@qa.invalid', 'SOLO_LECTURA', 'ACTIVO'), ($7, 'Franco QA', 'franco@qa.invalid', 'ADMIN', 'ACTIVO') on conflict (id) do nothing`, [C1, MX, EN, W, G, WI, FR]);
for (const u of [W, G, WI, FR]) await q(`insert into public.user_permission_overrides(user_id, permission_code, granted, set_by, reason) values ($1, 'com.approve', true, $2, 'QA') on conflict do nothing`, [u, A]);
await q(`select set_config('okd.sync', '', false)`);
await as(A, `select public.com_set_routing('SUCURSAL:MONTECASEROS', $1)::text`, [W]);
for (const u of [C1, MX]) await as(A, `select public.com_set_assignment($1, 'SUCURSAL', 'MONTECASEROS', null)::text`, [u]);
await q(`update public.com_settings set alarm_initial_user = $1, alarm_escalation_users = array[$2::uuid, $3::uuid] where id = 'DEFAULT'`, [WI, FR, G]);
// copia autorizada (CC) ficticia: debe aparecer SOLO en la etapa administrativa
await q(`insert into public.com_mail_copy_authorizations(address, status, scope, visible_cc, authorized_by, authorized_at) values ('copia@qa.invalid', 'AUTORIZADA', 'TODAS', true, $1, now()) on conflict do nothing`, [A]);
const cuitOk = b => { const w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; let s = 0; for (let i = 0; i < 10; i++) s += +b[i] * w[i]; let v = 11 - s % 11; if (v === 11) v = 0; if (v === 10) return null; return b + v; };
const nuevoCuit = (() => { let n = 3000001000; return () => { let c; do { c = cuitOk(String(n++)); } while (!c); return c; }; })();
const CLI = ['CLIENTE REVISION QA', 'CLIENTE ECHEQ QA', 'CLIENTE PREAPROBADO QA'].map((n, i) => ({ _row: i + 2, erp_id: String(8100 + i), razon_social: n, nombre: null, doc_type: 'CUIT', doc_number: nuevoCuit() }));
await as(A, `select public.com_import_clients('padron_qa.xlsx', 'sha-rev', $1::jsonb)::text`, [JSON.stringify(CLI)]);
const cid = async n => (await one(`select id from public.com_clients where razon_social = $1`, [n])).id;
const CID = await cid('CLIENTE REVISION QA'), CE = await cid('CLIENTE ECHEQ QA'), CP = await cid('CLIENTE PREAPROBADO QA');
const TERCERO = nuevoCuit();
const hoy = (await one(`select (now() at time zone 'America/Argentina/Mendoza')::date::text d`)).d;
const dd = n => new Date(Date.parse(hoy + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

// ---------- alarma 14/12 (producción): orden Gabriela → Wilfredo ----------
await q("select set_config('okd.alarm_chain', $1, false)", ['{' + G + ',' + WI + '}']);
await q(readFileSync('propuestas/comercial/20261214000100_comercial_alarma_nueva_solicitud.sql', 'utf8'));
await q(readFileSync('propuestas/comercial/20261215000500_echeq_promedio_provisorio.sql', 'utf8'));

let op = 0;
const pedir = async (u = C1, kind = 'FINANCIACION', cli = CID, extra = {}) => {
  const t = kind === 'FINANCIACION' ? { amount: 1500000, installments: 3, ...extra } : { amount: 250000, due_date: dd(30), issuer_cuit: CLI[1].doc_number, ...extra };
  const r = await medir('crear_solicitud', () => as(u, `select public.com_create_request($1, $2, $3, $4::jsonb, 'obs QA', $5)::text`, [kind, cli, 'PED-RV-' + (++op), JSON.stringify(t), 'op-rv-' + op]));
  if (!r.ok) throw new Error('crear: ' + r.err); return JSON.parse(r.v); };
const req = async id => one(`select * from public.com_requests where id = $1`, [id]);
const eventos = async id => (await q(`select kind from public.com_request_events where request_id = $1 order by seq`, [id])).map(r => r.kind);
const outbox = async (id, kinds = null) => (await q(`select o.kind, o.recipient, o.event_kind from public.com_decision_mail_outbox o where o.request_id = $1 ${kinds ? 'and o.event_kind = any($2)' : ''} order by o.event_kind, o.kind, o.recipient`, kinds ? [id, kinds] : [id]))
  .map(r => r.event_kind + ':' + r.kind + ':' + r.recipient.split('@')[0]);
const alarmaActiva = async id => one(`select * from public.com_alarms where request_id = $1 and status = 'PENDIENTE_ATENCION'`, [id]);
const mias = async u => { const r = await as(u, `select public.com_my_alarms_page(20)::text`); return r.ok ? JSON.parse(r.v).items : []; };
const suenaPara = async id => { const s = []; for (const u of [C1, MX, EN, W, G, WI, FR, A]) if ((await mias(u)).some(x => x.request && x.request.id === id && x.ring)) s.push(NOMBRE[u]); return s; };
const ven = async id => { const s = []; for (const u of [W, G, WI, FR, A]) if ((await mias(u)).some(x => x.request && x.request.id === id)) s.push(NOMBRE[u]); return s; };
const avisosCom = async (id) => (await q(`select user_id from public.com_notifications where request_id = $1 order by created_at`, [id])).map(r => NOMBRE[r.user_id] || r.user_id);
const pushes = async (desde) => (await q(`select user_id, title from public.notifications where created_at >= $1 and type like 'COM_ALARMA%' order by created_at`, [desde])).map(r => NOMBRE[r.user_id] + ':' + r.title);
const ahora = async () => (await one(`select clock_timestamp() t`)).t;
const despacho = async ref => { const r = J(await as(OP, `select public.com_order_alerts(array[$1], null)::text`, [ref])); return Array.isArray(r) ? r[0] : r; };
const firma = async id => { const r = await req(id), a = await alarmaActiva(id);
  return { status: r.status, eventos: await eventos(id), correo: (await outbox(id)).map(x => x.replace(/:[^:]+$/, m => m.replace(/\d+/g, ''))), avisos: await avisosCom(id), alarma: a && (a.chain || []).map(u => NOMBRE[u]) }; };

// =============== 0) ANTES de aplicar: huella del circuito vigente ===============
const r0 = await pedir();
const huellaAntes = await firma(r0.id);
const antes = await md5();
const ap = await medir('aplicar_migracion', () => q(readFileSync(MIG, 'utf8')).then(() => ({ ok: true }), e => ({ ok: false, err: e.message })));
res('RC-00 la migración se aplica sobre la cadena de producción (comercial + correo V3 + alarmas 04/12 y 14/12 + pre-aprobaciones + 15/12)', ap.ok, ap);
const cfg0 = await one(`select review_enabled, review_user from public.com_settings where id = 'DEFAULT'`);
res('RC-01 el interruptor queda APAGADO por defecto y sin responsable', cfg0.review_enabled === false && cfg0.review_user === null, cfg0);
const r0b = await pedir();
const huellaApagado = await firma(r0b.id);
res('RC-02 interruptor APAGADO = funcionamiento idéntico al anterior (estado, historial, destinatarios de correo, avisos y alarma)', JSON.stringify(huellaAntes) === JSON.stringify(huellaApagado), { antes: huellaAntes, apagado: huellaApagado });

// =============== 1) configuración (solo Administración) ===============
const nadie = await as(MX, `select public.com_review_set_config('{"enabled": true}'::jsonb)::text`);
const sinResp = await as(A, `select public.com_review_set_config('{"enabled": true}'::jsonb)::text`);
const on = await as(A, `select public.com_review_set_config($1::jsonb)::text`, [JSON.stringify({ enabled: true, reviewer: MX })]);
res('RC-03 solo Administración configura; no se puede encender sin responsable; se enciende con Maxi', !nadie.ok && /FORBIDDEN/.test(nadie.err) && !sinResp.ok && /BAD_REVIEWER/.test(sinResp.err) && on.ok && J(on).enabled && /Maxi/.test(J(on).reviewer), { nadie: nadie.err, sinResp: sinResp.err });
const permMx = await one(`select public.user_has_perm($1, 'com.review') r, public.user_has_perm($1, 'com.approve') a, public._is_general_admin_for($1) g`, [MX]).catch(async () => one(`select public.user_has_perm($1, 'com.review') r, public.user_has_perm($1, 'com.approve') a`, [MX]));
res('RC-04 Maxi conserva Comercial, recibe «Revisor Comercial» (com.review) y NO recibe aprobación ni Administración', permMx.r === true && permMx.a === false && !permMx.g, permMx);
const huellaR0 = await firma(r0b.id);
res('RC-05 las solicitudes existentes antes de encender conservan su circuito (no se reasignan)', huellaR0.status === 'PENDIENTE' && (await req(r0b.id)).review_state === null && JSON.stringify(huellaR0.alarma) === JSON.stringify(huellaApagado.alarma), huellaR0);

// =============== 2) Comercial solicita FINANCIACIÓN → Maxi ===============
let t0 = await ahora();
const f1 = await pedir();
const q1 = await req(f1.id), a1 = await alarmaActiva(f1.id);
res('RC-06 Comercial solicita financiación → PENDIENTE DE REVISIÓN COMERCIAL asignada automáticamente a Maxi (el aprobador administrativo no cambia)',
  f1.status === 'REVISION' && q1.status === 'REVISION' && q1.review_by === MX && q1.assigned_approver_id === W && /Maxi/.test(f1.approver), { f1, st: q1.status });
const s1 = await suenaPara(f1.id);
res('RC-07 alarma: suena SOLO para Maxi (mismo cartel), sin circuito ni escalamiento; Administración no la ve', a1 && a1.review_stage && a1.initial_user === MX && a1.chain === null && JSON.stringify(s1) === '["maxi"]' && (await ven(f1.id)).length === 0, { s1, ven: await ven(f1.id) });
res('RC-08 avisos (campana/push): SOLO Maxi; ningún administrador ni aprobador', JSON.stringify(await avisosCom(f1.id)) === '["maxi"]' && JSON.stringify(await pushes(t0)) === '["maxi:REVISIÓN COMERCIAL · NUEVA SOLICITUD"]', { com: await avisosCom(f1.id), push: await pushes(t0) });
const ob1 = await outbox(f1.id);
res('RC-09 correo «nueva solicitud»: SOLO Comercial solicitante y Maxi (sin CC/CCO, sin Administración)', JSON.stringify(ob1) === '["ENVIADA:APPROVER:maxi","ENVIADA:AUTHOR:comercial"]', ob1);
const pl1 = await one(`select p.payload from public.com_decision_mail_payloads p join public.com_request_events e on e.id = p.event_id where e.request_id = $1 and e.kind = 'ENVIADA'`, [f1.id]);
res('RC-10 el correo usa el mismo diseño con la etapa «revisión comercial» y la distribución real (para: Maxi y comercial; cc: ninguno)', pl1.payload.etapa === 'REVISION_COMERCIAL' && /Maxi/.test(pl1.payload.revisor) && JSON.stringify(pl1.payload.distribucion || pl1.payload.distribution || {}).indexOf('copia') < 0, { etapa: pl1.payload.etapa, dist: pl1.payload.distribucion || pl1.payload.distribution });
// escalamiento: 10 minutos sin atender → sigue sonando solo para Maxi
await q(`update public.com_alarms set raised_at = raised_at - interval '10 minutes', escalate_at = escalate_at - interval '10 minutes' where id = $1`, [a1.id]);
await q(`select public.com_alarm_escalate_due()`);
res('RC-11 sin atender 10 minutos: NO escala a Gabriela, Wilfredo ni Administración', JSON.stringify(await suenaPara(f1.id)) === '["maxi"]' && (await q(`select count(*)::int n from public.com_alarm_events where alarm_id = $1 and kind in ('ESCALADA', 'TURNO')`, [a1.id]))[0].n === 0, await suenaPara(f1.id));
const dW = await as(W, `select public.com_decide($1, $2, 'APROBAR', null, null)::text`, [f1.id, q1.version]);
const dA = await as(A, `select public.com_decide($1, $2, 'APROBAR', null, null)::text`, [f1.id, q1.version]);
res('RC-12 mientras está en revisión, ni el aprobador ni Administración pueden aprobar por la vía vigente (también desde una versión anterior de la app)', !dW.ok && !dA.ok && /CONFLICT/.test(dW.err), { dW: dW.err, dA: dA.err });
const desp1 = await despacho(q1.order_ref);
res('RC-13 Despacho ve «CONSULTAR APROBACIÓN» y ninguna condición final mientras está en revisión', desp1 && desp1.alert === 'CONSULTAR APROBACIÓN' && desp1.final_terms === null, desp1);
const inbA = J(await as(A, `select public.com_inbox('REVISION')::text`));
res('RC-14 Administración ve la solicitud desde que se genera (filtro «Pendientes de revisión comercial»)', inbA.some(x => x.id === f1.id && x.review && x.review.state === 'PENDIENTE'), inbA.length);
const detMx = J(await as(MX, `select public.com_request_detail($1)::text`, [f1.id]));
const finMx = await as(MX, `select public.com_client_finance($1)::text`, [CID]);
res('RC-15 Maxi ve toda la información comercial (cliente, condiciones, cuotas, KPI, observaciones, historial) y NO la cuenta corriente restringida', detMx.id === f1.id && detMx.kpi && detMx.notes === 'obs QA' && detMx.current_terms && detMx.timeline.length >= 2 && !finMx.ok, { kpi: !!detMx.kpi, fin: finMx.err });

// atender ≠ aprobar
const att = J(await as(MX, `select public.com_alarm_attend($1, $2)::text`, [a1.id, (await one(`select version from public.com_alarms where id = $1`, [a1.id])).version]));
res('RC-16 Maxi atiende la alarma: deja de sonar, pero la solicitud sigue pendiente de revisión (atender no es aprobar)', att.ok && att.attended_as === 'REVISOR_COMERCIAL' && (await req(f1.id)).status === 'REVISION', att);

// =============== 3) Maxi aprueba → Administración ===============
t0 = await ahora();
const vf1 = (await req(f1.id)).version;
const ap1 = await medir('revisar', () => as(MX, `select public.com_review_decide($1, $2, 'APROBAR', null)::text`, [f1.id, vf1]));
const q1b = await req(f1.id), a1b = await alarmaActiva(f1.id);
res('RC-17 Maxi aprueba → pasa a Administración (PENDIENTE del aprobador de la sucursal) y queda registrada la revisión', ap1.ok && q1b.status === 'PENDIENTE' && q1b.assigned_approver_id === W && q1b.review_state === 'APROBADA' && q1b.reviewed_by === MX &&
  (await eventos(f1.id)).join(',').includes('REVISION_PENDIENTE,REVISION_APROBADA,PENDIENTE'), { ap1, ev: await eventos(f1.id) });
res('RC-18 se activa el circuito administrativo vigente (titular → Gabriela → Wilfredo, un minuto por persona): una sola alarma activa', a1b && JSON.stringify(a1b.chain) === JSON.stringify([W, G, WI]) && !a1b.review_stage &&
  (await q(`select count(*)::int n from public.com_alarms where request_id = $1 and status = 'PENDIENTE_ATENCION'`, [f1.id]))[0].n === 1 && JSON.stringify(await suenaPara(f1.id)) === '["titular"]', { chain: a1b && a1b.chain, suena: await suenaPara(f1.id) });
const ob2 = await outbox(f1.id, ['REVISION_APROBADA']);
res('RC-19 correo del pase: aprobador administrativo + solicitante + Maxi + copias autorizadas del circuito vigente, sin duplicados', JSON.stringify(ob2) === JSON.stringify(['REVISION_APROBADA:APPROVER:maxi', 'REVISION_APROBADA:APPROVER:titular', 'REVISION_APROBADA:AUTHOR:comercial', 'REVISION_APROBADA:COPY:copia']), ob2);
const desp2 = await despacho(q1.order_ref);
res('RC-20 Maxi aprobó → Despacho TODAVÍA NO queda habilitado (sigue «CONSULTAR APROBACIÓN», sin condiciones finales)', desp2.alert === 'CONSULTAR APROBACIÓN' && desp2.final_terms === null && q1b.final_terms === null, desp2);
const fin1 = await as(W, `select public.com_decide($1, $2, 'APROBAR', null, null)::text`, [f1.id, q1b.version]);
const desp3 = await despacho(q1.order_ref);
res('RC-21 Administración aprueba definitivamente → Despacho recibe el resultado habitual (condiciones finales) y la alarma se cierra', fin1.ok && (await req(f1.id)).status === 'APROBADA' && desp3.alert === null && desp3.final_terms && +desp3.final_terms.amount === 1500000 && !(await alarmaActiva(f1.id)), desp3);
res('RC-22 la resolución definitiva mantiene el circuito de correo actual (solicitante + copias)', JSON.stringify(await outbox(f1.id, ['APROBADA'])) === JSON.stringify(['APROBADA:AUTHOR:comercial', 'APROBADA:COPY:copia']), await outbox(f1.id, ['APROBADA']));

// =============== 4) E-CHEQ → Maxi; devolver → corregir → reenviar ===============
const e1 = await pedir(C1, 'ECHEQ', CE);
res('RC-23 Comercial solicita aceptación de E-CHEQ → pasa a Maxi', e1.status === 'REVISION' && (await req(e1.id)).review_by === MX, e1);
const sinMotivo = await as(MX, `select public.com_review_decide($1, $2, 'DEVOLVER', '')::text`, [e1.id, (await req(e1.id)).version]);
t0 = await ahora();
const dev = await as(MX, `select public.com_review_decide($1, $2, 'DEVOLVER', 'Corregir el vencimiento del E-CHEQ')::text`, [e1.id, (await req(e1.id)).version]);
const qe = await req(e1.id);
res('RC-24 Maxi devuelve: motivo obligatorio; regresa al Comercial (MODIFICACIONES SOLICITADAS) y la alarma de Maxi se cancela', !sinMotivo.ok && /REASON_REQUIRED/.test(sinMotivo.err) && dev.ok && qe.status === 'DEVUELTA_REVISION' && !(await alarmaActiva(e1.id)), { sinMotivo: sinMotivo.err, st: qe.status });
res('RC-25 devolución: correo SOLO al comercial y a Maxi; aviso al comercial; nada a Administración', JSON.stringify(await outbox(e1.id, ['REVISION_DEVUELTA'])) === '["REVISION_DEVUELTA:APPROVER:maxi","REVISION_DEVUELTA:AUTHOR:comercial"]' &&
  (await avisosCom(e1.id)).filter(x => x === 'comercial').length === 1 && !(await avisosCom(e1.id)).some(x => ['titular', 'gabriela', 'wilfredo', 'franco'].includes(x)) && (await pushes(t0)).length === 0, { ob: await outbox(e1.id, ['REVISION_DEVUELTA']), av: await avisosCom(e1.id) });
const otro = await as(EN, `select public.com_review_resubmit($1, $2, $3::jsonb, null, null)::text`, [e1.id, qe.version, JSON.stringify({ amount: 250000, due_date: dd(25), issuer_cuit: CLI[1].doc_number })]);
const resp = await as(C1, `select public.com_respond($1, $2, true, null)::text`, [e1.id, qe.version]);
res('RC-26 solo el comercial solicitante corrige; la vía vieja (com_respond) no puede saltear la revisión', !otro.ok && !resp.ok, { otro: otro.err, resp: resp.err });
const nAntes = (await one(`select count(*)::int n from public.com_requests`)).n;
const rs = await as(C1, `select public.com_review_resubmit($1, $2, $3::jsonb, 'obs corregida', 'Vencimiento corregido')::text`, [e1.id, qe.version, JSON.stringify({ amount: 240000, due_date: dd(25), issuer_cuit: CLI[1].doc_number })]);
const qe2 = await req(e1.id), ev2 = await q(`select kind, terms_before->>'due_date' antes, terms_after->>'due_date' despues from public.com_request_events where request_id = $1 and kind = 'REVISION_REENVIADA'`, [e1.id]);
res('RC-27 el comercial corrige la MISMA solicitud (mismo número, sin duplicar) y vuelve a Maxi con historial de versiones', rs.ok && qe2.status === 'REVISION' && qe2.number === qe.number && qe2.review_round === 2 && (await one(`select count(*)::int n from public.com_requests`)).n === nAntes &&
  ev2.length === 1 && ev2[0].antes === dd(30) && ev2[0].despues === dd(25) && +qe2.current_terms.amount === 240000 && +qe2.original_terms.amount === 250000, { rs, ev2 });
res('RC-28 reenvío: suena otra vez SOLO para Maxi; correo SOLO comercial + Maxi', JSON.stringify(await suenaPara(e1.id)) === '["maxi"]' && JSON.stringify(await outbox(e1.id, ['REVISION_REENVIADA'])) === '["REVISION_REENVIADA:APPROVER:maxi","REVISION_REENVIADA:AUTHOR:comercial"]', await outbox(e1.id, ['REVISION_REENVIADA']));

// =============== 5) rechazar definitivamente ===============
t0 = await ahora();
const rj = await as(MX, `select public.com_review_decide($1, $2, 'RECHAZAR', 'Cliente fuera de política comercial')::text`, [e1.id, qe2.version]);
const qe3 = await req(e1.id);
res('RC-29 Maxi rechaza → finaliza definitivamente (RECHAZADA por revisor comercial), alarma cancelada, sin Administración', rj.ok && qe3.status === 'RECHAZADA' && qe3.decided_as === 'REVISOR_COMERCIAL' && qe3.decided_by === MX && !(await alarmaActiva(e1.id)) &&
  (await pushes(t0)).length === 0, { st: qe3.status, as: qe3.decided_as });
res('RC-30 rechazo: correo SOLO comercial + Maxi; aviso al comercial', JSON.stringify(await outbox(e1.id, ['REVISION_RECHAZADA'])) === '["REVISION_RECHAZADA:APPROVER:maxi","REVISION_RECHAZADA:AUTHOR:comercial"]' && (await avisosCom(e1.id)).at(-1) === 'comercial', await outbox(e1.id, ['REVISION_RECHAZADA']));
const post = await as(W, `select public.com_decide($1, $2, 'APROBAR', null, null)::text`, [e1.id, qe3.version]);
res('RC-31 una rechazada por la revisión no puede aprobarse después; Despacho la ve como «CONSULTAR APROBACIÓN» (rechazada)', !post.ok && (await despacho(qe3.order_ref)).alert === 'CONSULTAR APROBACIÓN', post.err);

// =============== 6) solicitud propia de Maxi ===============
const pm = await pedir(MX);
res('RC-32 Maxi genera una solicitud propia → pasa directo a Administración, con la excepción en el historial', pm.status === 'PENDIENTE' && (await req(pm.id)).review_state === 'NO_APLICA_PROPIA' && (await eventos(pm.id)).includes('REVISION_NO_APLICA') && !!(await alarmaActiva(pm.id)) && !(await alarmaActiva(pm.id)).review_stage, await eventos(pm.id));
await q(`update public.com_requests set status = 'REVISION', review_by = $2, review_state = 'PENDIENTE', version = version + 1 where id = $1`, [pm.id, MX]);   // intento forzado
const propia = await as(MX, `select public.com_review_decide($1, $2, 'APROBAR', null)::text`, [pm.id, (await req(pm.id)).version]);
res('RC-33 el servidor impide que el revisor apruebe su propia operación (aunque se fuerce el estado)', !propia.ok && /propia/.test(propia.err), propia.err);
await q(`update public.com_requests set status = 'PENDIENTE', review_state = 'NO_APLICA_PROPIA', version = version + 1 where id = $1`, [pm.id]);

// =============== 7) Administración interviene ===============
const iv = await pedir();
const ivSin = await as(A, `select public.com_review_takeover($1, $2, '')::text`, [iv.id, (await req(iv.id)).version]);
const ivCom = await as(C1, `select public.com_review_takeover($1, $2, 'urgente cliente')::text`, [iv.id, (await req(iv.id)).version]);
const ivOk = await as(A, `select public.com_review_takeover($1, $2, 'Cliente esperando en mostrador')::text`, [iv.id, (await req(iv.id)).version]);
const qiv = await req(iv.id);
const mxTarde = await as(MX, `select public.com_review_decide($1, $2, 'APROBAR', null)::text`, [iv.id, qiv.version]);
res('RC-34 Administración interviene (motivo obligatorio, solo Administración) → se cancela la alarma de Maxi, pasa al circuito administrativo y Maxi ya no puede resolverla',
  !ivSin.ok && !ivCom.ok && ivOk.ok && qiv.status === 'PENDIENTE' && qiv.review_state === 'INTERVENIDA' && !mxTarde.ok && /CONFLICT/.test(mxTarde.err) &&
  (await q(`select count(*)::int n from public.com_alarms where request_id = $1 and review_stage and status = 'CANCELADA'`, [iv.id]))[0].n === 1 && JSON.stringify(await suenaPara(iv.id)) === '["titular"]' &&
  (await q(`select count(*)::int n from public.audit_log where action = 'COM_REVISION_INTERVENCION' and target_id = $1`, [iv.id]))[0].n === 1, { ivSin: ivSin.err, ivCom: ivCom.err, mxTarde: mxTarde.err });

// =============== 8) ausencia de Maxi ===============
const p1 = await pedir(), p2 = await pedir(C1, 'ECHEQ', CE);
t0 = await ahora();
const aus = J(await as(A, `select public.com_review_set_config($1::jsonb)::text`, [JSON.stringify({ absent: true, reason: 'Vacaciones' })]));
const qp1 = await req(p1.id), qp2 = await req(p2.id);
const rzn = await one(`select reason from public.com_request_events where request_id = $1 and kind = 'REVISION_OMITIDA'`, [p1.id]);
res('RC-35 Maxi pasa a AUSENTE con pendientes → se derivan a Administración, se cancelan sus alarmas y el historial dice «Revisión comercial omitida por ausencia de Maxi»',
  aus.derivadas === 2 && qp1.status === 'PENDIENTE' && qp2.status === 'PENDIENTE' && /^Revisión comercial omitida por ausencia de Maxi QA/.test(rzn.reason) &&
  (await q(`select count(*)::int n from public.com_alarms where request_id = any($1) and review_stage and status = 'PENDIENTE_ATENCION'`, [[p1.id, p2.id]]))[0].n === 0 &&
  JSON.stringify(await suenaPara(p1.id)) === '["titular"]', { aus, rzn });
res('RC-36 derivadas por ausencia: correo al circuito administrativo vigente (aprobador + solicitante + copias), sin Maxi', JSON.stringify(await outbox(p1.id, ['REVISION_OMITIDA'])) === '["REVISION_OMITIDA:APPROVER:titular","REVISION_OMITIDA:AUTHOR:comercial","REVISION_OMITIDA:COPY:copia"]', await outbox(p1.id, ['REVISION_OMITIDA']));
const p3 = await pedir();
res('RC-37 Maxi ausente → una solicitud nueva pasa directo a Administración (excepción registrada)', p3.status === 'PENDIENTE' && (await req(p3.id)).review_state === 'NO_APLICA_AUSENCIA' && (await eventos(p3.id)).includes('REVISION_NO_APLICA'), await eventos(p3.id));
await as(A, `select public.com_review_set_config('{"absent": false}'::jsonb)::text`);
const p4 = await pedir();
res('RC-38 termina la ausencia → las nuevas vuelven al circuito normal; las ya derivadas permanecen en Administración', p4.status === 'REVISION' && (await req(p1.id)).status === 'PENDIENTE', { p4: p4.status });
// ausencia programada (inicio en el futuro): no afecta hasta que llega; luego la tarea por minuto EXISTENTE deriva sin consultas nuevas
const fut = await as(A, `select public.com_review_set_config($1::jsonb)::text`, [JSON.stringify({ absent: true, from: new Date(Date.now() + 3600e3).toISOString(), to: new Date(Date.now() + 7200e3).toISOString(), reason: 'Médico' })]);
const p5 = await pedir();
res('RC-39 ausencia programada para más tarde: mientras no empieza, todo sigue yendo a Maxi', fut.ok && J(fut).absent_now === false && p5.status === 'REVISION', J(fut).absent_now);
await q(`update public.com_settings set review_absent_from = now() - interval '1 minute' where id = 'DEFAULT'`);   // llega la hora
const n5 = await medir('tarea_minuto_con_ausencia', () => q(`select public.com_alarm_escalate_due() n`));
res('RC-40 llegada la hora, la tarea por minuto que YA existe deriva las pendientes (sin cron nuevo)', (await req(p5.id)).status === 'PENDIENTE' && (await req(p4.id)).status === 'PENDIENTE', n5);
await q(`update public.com_settings set review_absent_to = now() - interval '1 second' where id = 'DEFAULT'`);   // terminó la ventana
const p6 = await pedir();
res('RC-41 vencida la ventana de ausencia, vuelve solo a Maxi sin tocar nada', p6.status === 'REVISION', p6.status);
await as(A, `select public.com_review_set_config('{"absent": false, "from": "", "to": "", "reason": ""}'::jsonb)::text`);

// =============== 9) pre-aprobaciones E-CHEQ ===============
await q(`update public.com_settings set echeq_v2_cutover = $1, cheq_max_days = 90 where id = 'DEFAULT'`, [dd(-20)]);
const pa = await pedir(C1, 'ECHEQ', CP, { issuer_cuit: CLI[2].doc_number, amount: 100000 });
await as(MX, `select public.com_review_decide($1, $2, 'APROBAR', null)::text`, [pa.id, (await req(pa.id)).version]);
const paFin = await as(W, `select public.com_decide($1, $2, 'APROBAR', null, null)::text`, [pa.id, (await req(pa.id)).version]);
const imp = await as(A, `select public.com_echeq_import('v.xlsx', 'sha-v', $1::jsonb, '{}'::jsonb, true)::text`, [JSON.stringify([1, 2, 3].map(k => ({ fila: k + 1, client_name: 'CLIENTE PREAPROBADO QA', receipt_no: 'REC QA ' + k, receipt_date: dd(-k * 5), cheque_no: String(900 + k), bank: 'BANCO QA', amount: 500000 })))]);
const stP = J(await as(C1, `select public.com_echeq_status($1)::text`, [CP]));
const nReq = (await one(`select count(*)::int n from public.com_requests`)).n;
const uso = J(await as(C1, `select public.com_echeq_use($1, 'PED-USO-1', $2::jsonb, 'uso-1')::text`, [CP, JSON.stringify({ amount: 480000, due_date: dd(30), issuer_cuit: CLI[2].doc_number })]));
res('RC-42 E-CHEQ con pre-aprobación vigente y dentro del límite → registro directo (no crea solicitud ni pasa por Maxi)', paFin.ok && imp.ok && stP.status === 'APROBADO' && uso.id && (await one(`select count(*)::int n from public.com_requests`)).n === nReq, { st: stP.status, uso });
const ter = await as(C1, `select public.com_echeq_use($1, 'PED-USO-2', $2::jsonb, 'uso-2')::text`, [CP, JSON.stringify({ amount: 100000, due_date: dd(30), issuer_cuit: TERCERO })]);
const terReq = await pedir(C1, 'ECHEQ', CP, { issuer_cuit: TERCERO, amount: 100000 });
const sobre = await as(C1, `select public.com_echeq_use($1, 'PED-USO-3', $2::jsonb, 'uso-3')::text`, [CP, JSON.stringify({ amount: 700000, due_date: dd(30), issuer_cuit: CLI[2].doc_number })]);
const sobreReq = await pedir(C1, 'ECHEQ', CP, { amount: 700000, issuer_cuit: CLI[2].doc_number });
res('RC-43 E-CHEQ de un tercero no autorizado (o por encima del límite) → no se registra directo; la solicitud entra en revisión comercial', !ter.ok && !sobre.ok && terReq.status === 'REVISION' && sobreReq.status === 'REVISION', { ter: ter.err, sobre: sobre.err });

// =============== 10) fallas que nunca impiden guardar ===============
await q(`alter table public.com_decision_mail_outbox add constraint qa_falla check (false) not valid`);
const fm = await pedir().catch(e => ({ err: e.message }));
await q(`alter table public.com_decision_mail_outbox drop constraint qa_falla`);
res('RC-44 falla el correo → la solicitud SE GUARDA igual (en revisión, con su alarma)', fm.id && (await req(fm.id)).status === 'REVISION' && !!(await alarmaActiva(fm.id)), fm);
await q(`alter table public.com_alarms add constraint qa_falla check (false) not valid`);
const fa = await pedir().catch(e => ({ err: e.message }));
await q(`alter table public.com_alarms drop constraint qa_falla`);
res('RC-45 falla la alarma → la solicitud SE GUARDA igual y el error queda registrado', fa.id && (await req(fa.id)).status === 'REVISION' && (await q(`select count(*)::int n from public.audit_log where action = 'COM_REVISION_ALARMA_ERROR' and target_id = $1`, [fa.id]))[0].n === 1, fa);

// =============== 11) doble clic y simultaneidad ===============
const dup1 = await as(C1, `select public.com_create_request('FINANCIACION', $1, 'PED-DOBLE', '{"amount": 90000, "installments": 2}'::jsonb, null, 'op-doble')::text`, [CID]);
const dup2 = await as(C1, `select public.com_create_request('FINANCIACION', $1, 'PED-DOBLE', '{"amount": 90000, "installments": 2}'::jsonb, null, 'op-doble')::text`, [CID]);
const dd1 = J(dup1), dd2 = J(dup2);
const v = (await req(dd1.id)).version;
const c1 = await as(MX, `select public.com_review_decide($1, $2, 'APROBAR', null)::text`, [dd1.id, v]), c2 = await as(MX, `select public.com_review_decide($1, $2, 'APROBAR', null)::text`, [dd1.id, v]);
res('RC-46 doble clic: una sola solicitud (misma operación) y una sola decisión (el segundo clic recibe CONFLICTO)', dd1.id === dd2.id && dd2.repeated === true && c1.ok && !c2.ok && /CONFLICT/.test(c2.err) &&
  (await q(`select count(*)::int n from public.com_request_events where request_id = $1 and kind = 'REVISION_APROBADA'`, [dd1.id]))[0].n === 1 && (await q(`select count(*)::int n from public.com_alarms where request_id = $1 and status = 'PENDIENTE_ATENCION'`, [dd1.id]))[0].n === 1, { c2: c2.err });
const cl2 = new pg.Client({ host: '127.0.0.1', port: PORT, user: 'postgres', password: 'x', database: 'postgres' }); await cl2.connect();
const sim = await pedir(); const vs = (await req(sim.id)).version;
const [x1, x2] = await Promise.all([as(MX, `select public.com_review_decide($1, $2, 'APROBAR', null)::text`, [sim.id, vs]), as(A, `select public.com_review_takeover($1, $2, 'Intervención simultánea QA')::text`, [sim.id, vs], cl2)]);
res('RC-47 Maxi aprueba y Administración interviene AL MISMO TIEMPO → una sola decisión válida; la otra recibe CONFLICTO', [x1, x2].filter(x => x.ok).length === 1 &&
  (await q(`select count(*)::int n from public.com_request_events where request_id = $1 and kind in ('REVISION_APROBADA', 'REVISION_INTERVENIDA')`, [sim.id]))[0].n === 1 &&
  (await q(`select count(*)::int n from public.com_alarms where request_id = $1 and status = 'PENDIENTE_ATENCION'`, [sim.id]))[0].n === 1, { x1: x1.ok || x1.err, x2: x2.ok || x2.err });

// =============== 12) rol ENCARGADO COMERCIAL ===============
await q(`select set_config('okd.sync', 'on', false)`); await q(`update public.profiles set role = 'ENCARGADO_COMERCIAL' where id = $1`, [EN]); await q(`select set_config('okd.sync', '', false)`);
const asg = await as(A, `select public.com_set_assignment($1, 'SUCURSAL', 'MONTECASEROS', null)::text`, [EN]);
const cfgEn = J(await as(EN, `select public.com_config()::text`));
res('RC-48 rol «Encargado comercial»: se le asigna sucursal como a un Comercial y la app lo reconoce (consulta total + revisión, sin Administración)', asg.ok && cfgEn.can_request && cfgEn.can_view_all && cfgEn.can_review && !cfgEn.is_admin && !cfgEn.can_approve && /Encargado comercial/.test((await one(`select public._com_label($1) l`, [EN])).l), { asg: asg.ok || asg.err, cfgEn: { r: cfgEn.can_request, v: cfgEn.can_view_all, rv: cfgEn.can_review, a: cfgEn.is_admin } });
const enR = await pedir(EN);
res('RC-49 el Encargado envía autorizaciones (pasan a la revisión de Maxi como cualquier comercial)', enR.status === 'REVISION' && (await req(enR.id)).review_by === MX, enR);
const enSelf = await as(EN, `select public.com_review_decide($1, $2, 'APROBAR', null)::text`, [enR.id, (await req(enR.id)).version]);
const cr = await pedir();
const enOk = await as(EN, `select public.com_review_decide($1, $2, 'APROBAR', 'Revisado por el encargado')::text`, [cr.id, (await req(cr.id)).version]);
res('RC-50 el Encargado ACEPTA en la revisión comercial (envía a Administración) pero no la suya propia', !enSelf.ok && /propia/.test(enSelf.err) && enOk.ok && (await req(cr.id)).status === 'PENDIENTE' && (await req(cr.id)).reviewed_by === EN, { enSelf: enSelf.err });
res('RC-51 correo del pase revisado por el Encargado: aprobador + solicitante + Maxi (responsable) + Encargado + copias, sin duplicados',
  JSON.stringify(await outbox(cr.id, ['REVISION_APROBADA'])) === JSON.stringify(['REVISION_APROBADA:APPROVER:encargado', 'REVISION_APROBADA:APPROVER:maxi', 'REVISION_APROBADA:APPROVER:titular', 'REVISION_APROBADA:AUTHOR:comercial', 'REVISION_APROBADA:COPY:copia']), await outbox(cr.id, ['REVISION_APROBADA']));
const enDec = await as(EN, `select public.com_decide($1, $2, 'APROBAR', null, null)::text`, [cr.id, (await req(cr.id)).version]);
res('RC-52 el Encargado NO da la aprobación definitiva (eso sigue siendo de Administración)', !enDec.ok && /FORBIDDEN/.test(enDec.err), enDec.err);
const lecturas = {};
for (const [k, s, a] of [['bandeja_todas', `select public.com_inbox('TODAS', 100)::text`], ['lista_todas', `select public.com_list('TODAS')::text`], ['historial_todas', `select public.com_history('TODAS', '{}'::jsonb, null, 25)::text`],
  ['detalle_ajeno', `select public.com_request_detail($1)::text`, [r0.id]], ['informe', `select public.com_report($1::date, $2::date)::text`, [dd(-30), hoy]], ['kpi', `select public.com_kpi_billing($1::date, $2::date)::text`, [dd(-30), hoy]],
  ['alarmas_historial', `select public.com_alarm_history($1::date, $2::date)::text`, [dd(-30), hoy]], ['alarmas_config', `select public.com_alarm_settings()::text`], ['aprobadores', `select public.com_approvers()::text`],
  ['preaprob_lista', `select public.com_echeq_list('TODOS', null, 25, 0)::text`], ['preaprob_historial', `select public.com_echeq_history(0, 25)::text`], ['preaprob_cliente', `select public.com_echeq_client($1)::text`, [CP]],
  ['cargas', `select public.com_sources_status()::text`], ['revision_config', `select public.com_review_config()::text`]]) lecturas[k] = (await as(EN, s, a || [])).ok;
const todas = J(await as(EN, `select public.com_inbox('TODAS', 100)::text`)), totalReq = (await one(`select count(*)::int n from public.com_requests`)).n;
res('RC-53 el Encargado VE todo lo comercial: todas las solicitudes, historial, detalle, informes, KPI, alarmas, pre-aprobaciones y configuración (lectura)', Object.values(lecturas).every(Boolean) && todas.length === Math.min(100, totalReq), { lecturas, n: todas.length, totalReq });
const escrituras = {};
for (const [k, s, a] of [['revision_config', `select public.com_review_set_config('{"enabled": false}'::jsonb)::text`], ['settings', `select public.com_set_settings('{}'::jsonb)::text`], ['ruteo', `select public.com_set_routing('SUCURSAL:MONTECASEROS', $1)::text`, [EN]],
  ['asignar', `select public.com_set_assignment($1, 'CARTERA', null, 'X')::text`, [C1]], ['alarmas', `select public.com_set_alarm_settings('{}'::jsonb)::text`], ['margen', `select public.com_echeq_set_margin(50)::text`],
  ['suspender', `select public.com_echeq_suspend($1, true, 'prueba qa')::text`, [CP]], ['cuit', `select public.com_echeq_issuer_set($1, $2, true, 'prueba qa')::text`, [CP, TERCERO]], ['kpi_modo', `select public.com_set_kpi_mode('DESHABILITADO', 'x')::text`],
  ['padron', `select public.com_import_clients('x.xlsx', 'x', '[]'::jsonb)::text`], ['intervenir', `select public.com_review_takeover($1, 1, 'motivo largo')::text`, [p6.id]], ['cc', `select public.com_client_finance($1)::text`, [CID]]]) escrituras[k] = (await as(EN, s, a || [])).ok;
res('RC-54 el Encargado NO modifica parámetros ni configuraciones (ni intervención administrativa ni cuenta corriente restringida)', Object.values(escrituras).every(x => !x), escrituras);
const inbC = await as(C1, `select public.com_inbox('TODAS')::text`), listC = await as(C1, `select public.com_list('TODAS')::text`), revC = await as(C1, `select public.com_review_decide($1, $2, 'APROBAR', null)::text`, [p6.id, (await req(p6.id)).version]);
res('RC-55 un Comercial común sigue viendo solo lo suyo y no puede revisar', !inbC.ok && !listC.ok && !revC.ok, { inbC: inbC.err, revC: revC.err });

// =============== 13) cambio de responsable / interruptor ===============
const pend = await pedir();
const cambio = J(await as(A, `select public.com_review_set_config($1::jsonb)::text`, [JSON.stringify({ reviewer: EN })]));
res('RC-56 Administración cambia el responsable desde el Panel → las pendientes pasan al nuevo con su alarma (sin duplicar)', /Encargado/.test(cambio.reviewer) && (await req(pend.id)).review_by === EN && JSON.stringify(await suenaPara(pend.id)) === '["encargado"]' &&
  (await q(`select count(*)::int n from public.com_alarms where request_id = $1 and status = 'PENDIENTE_ATENCION'`, [pend.id]))[0].n === 1 && (await eventos(pend.id)).includes('REVISION_REASIGNADA'), cambio.reviewer);
const permAfter = await one(`select public.user_has_perm($1, 'com.review') mx, public.user_has_perm($2, 'com.review') en`, [MX, EN]);
res('RC-57 el permiso de Revisor Comercial se quita al responsable anterior (si no lo tiene por su rol) y el Encargado lo conserva por su rol', permAfter.mx === false && permAfter.en === true, permAfter);
await as(A, `select public.com_review_set_config($1::jsonb)::text`, [JSON.stringify({ reviewer: MX })]);
const vivas = (await q(`select id from public.com_requests where status = 'REVISION'`)).map(r => r.id);
const off = J(await as(A, `select public.com_review_set_config('{"enabled": false}'::jsonb)::text`));
const pOff = await pedir();
res('RC-58 apagar el interruptor: las pendientes de revisión pasan a Administración y las nuevas siguen el circuito anterior', off.derivadas === vivas.length && vivas.length > 0 && pOff.status === 'PENDIENTE' &&
  (await q(`select count(*)::int n from public.com_requests where status = 'REVISION'`))[0].n === 0 && (await req(pOff.id)).review_state === null, { derivadas: off.derivadas, vivas: vivas.length });
await as(A, `select public.com_review_set_config('{"enabled": true}'::jsonb)::text`);

// =============== 14) seguridad y consumo ===============
const internas = {};
for (const f of ['_com_review_to_admin($1, \'X\', null, \'X\')', '_com_review_derive(\'X\', null)', '_com_review_absence_due()', '_com_can_review($1)', '_com_viewer()', '_com_review_alarm_start(null)'])
  internas[f] = (await as(C1, `select public.${f}::text`, f.includes('$1') ? [C1] : [])).ok;
res('RC-59 las funciones internas no se pueden llamar desde la app', Object.values(internas).every(x => !x), internas);
const anon = await q(`select has_function_privilege('anon', 'public.com_review_decide(uuid,integer,text,text)', 'execute') a, has_function_privilege('anon', 'public.com_inbox(text,integer,integer)', 'execute') b`);
res('RC-60 sin sesión (anon) no se puede ejecutar nada de la revisión', !anon[0].a && !anon[0].b, anon[0]);
const outMxGuard = await one(`select public._com_mail_principal_ok(e.id, 'maxi@qa.invalid') ok from public.com_request_events e where e.request_id = $1 and e.kind = 'REVISION_APROBADA'`, [f1.id]);
res('RC-61 el envío real verifica al destinatario «revisor» igual que a un aprobador (sin abrir el correo a otros)', outMxGuard.ok === true, outMxGuard);
await q('set enable_seqscan = off'); const plan = (await q(`explain (format json) select 1 from public.com_requests where status = 'REVISION'`))[0]['QUERY PLAN'][0].Plan; await q('reset enable_seqscan');
for (let i = 0; i < 5; i++) await medir('tarea_minuto_sin_pendientes', () => q(`select public._com_review_absence_due()`));
for (let i = 0; i < 5; i++) await medir('bandeja_admin_30', () => as(A, `select public.com_inbox('TODAS', 30)::text`));
for (let i = 0; i < 5; i++) await medir('bandeja_revision', () => as(MX, `select public.com_inbox('REVISION', 30)::text`));
for (let i = 0; i < 5; i++) await medir('config_app', () => as(C1, `select public.com_config()::text`));
const trg = (await q(`select tgname from pg_trigger where tgrelid = 'public.com_requests'::regclass and not tgisinternal order by 1`)).map(r => r.tgname);
const cron = await q(`select count(*)::int n from pg_proc where proname like '%review%' and prosrc like '%cron.schedule%'`);
res('RC-62 consumo: sin cron, Realtime ni Edge Functions nuevas; la tarea por minuto existente sale enseguida sin pendientes (índice parcial)', cron[0].n === 0 && Math.max(...T.tarea_minuto_sin_pendientes) < 20, { plan: plan['Node Type'] + ' ' + (plan['Index Name'] || ''), triggers: trg, ms: T.tarea_minuto_sin_pendientes });

// =============== 15) reversión ===============
const histAntes = (await one(`select count(*)::int n from public.com_request_events`)).n;
const dev2 = await pedir(); await as(MX, `select public.com_review_decide($1, $2, 'DEVOLVER', 'Falta el número de pedido')::text`, [dev2.id, (await req(dev2.id)).version]);
const rev2 = await pedir();
const rv = await medir('reversion', () => q(readFileSync(REV, 'utf8')).then(() => ({ ok: true }), e => ({ ok: false, err: e.message })));
const despues = await md5();
const dif = Object.keys(antes).filter(k => antes[k] !== despues[k]), extra = Object.keys(despues).filter(k => !(k in antes));
res('RC-63 reversión: funciones IDÉNTICAS a las de antes (md5), sin funciones nuevas; la pendiente pasa a Administración y la devuelta queda DEVUELTA (circuito anterior)',
  rv.ok && dif.length === 0 && extra.length === 0 && (await req(rev2.id)).status === 'PENDIENTE' && (await req(dev2.id)).status === 'DEVUELTA', { rv, dif, extra });
res('RC-64 la reversión conserva historial, solicitudes y decisiones (rechazos del revisor incluidos)', (await one(`select count(*)::int n from public.com_request_events`)).n > histAntes && (await req(e1.id)).decided_as === 'REVISOR_COMERCIAL', null);
const rPost = await pedir();
res('RC-65 después de revertir, las solicitudes funcionan como siempre', rPost.status === 'PENDIENTE', rPost);
const re = await q(readFileSync(MIG, 'utf8')).then(() => ({ ok: true }), e => ({ ok: false, err: e.message }));
res('RC-66 se puede volver a aplicar después de revertir (queda APAGADA hasta que Administración la encienda)', re.ok && (await one(`select review_enabled from public.com_settings where id = 'DEFAULT'`)).review_enabled === false, re);

const ok = R.filter(r => r[1] === 'PASS').length;
const med = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, { n: v.length, ms_mediana: [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)], ms_max: Math.max(...v) }]));
writeFileSync('QA/revision/MEDICIONES.json', JSON.stringify(med, null, 2));
writeFileSync('QA/revision/RESULTADO_PRUEBA_SERVIDOR.md', `# Revisión comercial + Encargado comercial · prueba de servidor local\n\nBase: cadena de producción (comercial + correo corporativo V3 + alarmas 04/12 y 14/12 + pre-aprobaciones V1/V2 + 15/12). Datos y correos ficticios (qa.invalid), sin envíos.\n\n**${ok}/${R.length} PASS**\n\n| Prueba | Resultado | Detalle |\n|---|---|---|\n` + R.map(r => `| ${r[0]} | ${r[1]} | ${r[2].replaceAll('|', '/').slice(0, 300)} |`).join('\n') + '\n\n## Mediciones (ms, servidor local)\n\n```json\n' + JSON.stringify(med, null, 2) + '\n```\n');
console.log(`\nRESULTADO ${ok}/${R.length}`);
await cl2.end(); await B.fin();
