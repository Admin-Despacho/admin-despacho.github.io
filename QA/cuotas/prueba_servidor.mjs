// SOLO PRUEBAS LOCALES · CUOTAS A COBRAR (20261216000100) sobre la cadena de producción del módulo comercial (correo V3, alarmas 04/12 y 14/12,
// pre-aprobaciones, revisión comercial y USD del 15/12). Usuarios, clientes y comprobantes FICTICIOS (qa.invalid · CUIT 30-0000xxxx-x). Sin producción.
// Las fechas se simulan corriendo los vencimientos ya registrados (el servidor usa la fecha argentina actual).
import { base, U } from './base.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
const MIG = 'propuestas/comercial/20261216000100_comercial_cuotas_a_cobrar.sql', REV = 'propuestas/comercial/REVERSION_CUOTAS_A_COBRAR.sql';
const B = await base('/tmp/okd-cuotas');
process.on('unhandledRejection', async e => { console.error('ERROR:', e && e.stack || e); try { await B.fin(); } catch { } process.exit(2); });
const q = async (s, a = []) => (await B.c.query(s, a)).rows;
const one = async (s, a = []) => (await q(s, a))[0];
const { C1, C2, EN, W, G, WI, FR, A } = U;
const NOM = { [C1]: 'comercial', [C2]: 'comercial2', [EN]: 'encargado', [W]: 'titular', [G]: 'gabriela', [WI]: 'wilfredo', [FR]: 'franco', [A]: 'admin' };
async function as(u, sql, args = []) {
  await q('begin'); try { await q(`select tst.u($1::uuid)`, [u]); await q('set local role authenticated'); const r = await q(sql, args); await q('commit'); return { ok: true, v: r[0] && Object.values(r[0])[0] }; }
  catch (e) { await q('rollback'); return { ok: false, err: e.message }; } }
const J = r => r.ok ? (typeof r.v === 'string' ? JSON.parse(r.v) : r.v) : r;
const R = []; const res = (n, ok, d) => { R.push([n, ok ? 'PASS' : 'FAIL', JSON.stringify(d === undefined ? null : d).slice(0, 900)]); console.log('..', n, '|', ok ? 'PASS' : 'FAIL', '|', R.at(-1)[2].slice(0, 300)); };
const T = {}; const medir = async (k, fn) => { const t = performance.now(); const r = await fn(); (T[k] = T[k] || []).push(+(performance.now() - t).toFixed(1)); return r; };
const hoy = (await one(`select (now() at time zone 'America/Argentina/Buenos_Aires')::date::text d`)).d;
const dd = n => new Date(Date.parse(hoy + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

// ---------- configuración comercial ficticia ----------
await as(A, `select public.com_set_routing('SUCURSAL:MONTECASEROS', $1)::text`, [W]);
for (const u of [C1, C2]) await as(A, `select public.com_set_assignment($1, 'SUCURSAL', 'MONTECASEROS', null)::text`, [u]);
await q(`select set_config('okd.sync', 'on', false)`); await q(`update public.profiles set role = 'ENCARGADO_COMERCIAL' where id = $1`, [EN]); await q(`select set_config('okd.sync', '', false)`);
const cuitOk = b => { const w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; let s = 0; for (let i = 0; i < 10; i++) s += +b[i] * w[i]; let v = 11 - s % 11; if (v === 11) v = 0; if (v === 10) return null; return b + v; };
const nuevoCuit = (() => { let n = 3000002000; return () => { let c; do { c = cuitOk(String(n++)); } while (!c); return c; }; })();
const CLI = ['CLIENTE CUOTAS UNO QA', 'CLIENTE CUOTAS DOS QA', 'CLIENTE CUOTAS TRES QA', 'CLIENTE CUOTAS CUATRO QA'].map((n, i) => ({ _row: i + 2, erp_id: String(9100 + i), razon_social: n, nombre: null, doc_type: 'CUIT', doc_number: nuevoCuit() }));
await as(A, `select public.com_import_clients('padron_qa.xlsx', 'sha-cuotas', $1::jsonb)::text`, [JSON.stringify(CLI)]);
const cid = async n => (await one(`select id from public.com_clients where razon_social = $1`, [n])).id;
const K1 = await cid(CLI[0].razon_social), K2 = await cid(CLI[1].razon_social), K3 = await cid(CLI[2].razon_social), K4 = await cid(CLI[3].razon_social);
let op = 0;
const pedir = async (u, cli, terms, ref) => { const r = await as(u, `select public.com_create_request('FINANCIACION', $1, $2, $3::jsonb, 'obs QA', $4)::text`, [cli, ref || ('PED-CQ-' + (++op)), JSON.stringify(terms), 'op-cq-' + (++op)]);
  if (!r.ok) throw new Error('crear: ' + r.err); return JSON.parse(r.v); };
const req = async id => one(`select * from public.com_requests where id = $1`, [id]);
const aprobar = async (id, decision = 'APROBAR', terms = null) => { const r0 = await req(id); return as(W, `select public.com_decide($1, $2, $3, $4::jsonb, $5)::text`, [id, r0.version, decision, terms && JSON.stringify(terms), decision === 'APROBAR' ? null : 'Motivo QA de la decisión']); };
const cuotas = async id => q(`select n, of_n, due::text due, amount::float8 amount, paid::float8 paid, status, owner_id, promised_to::text promised_to, prorrogas, rings, version, id from public.com_installments where request_id = $1 order by n`, [id]);
const correr = async (d, k, primero) => (await one(`select public._com_cuota_run($1::date, $2, $3)::text r`, [d, k, primero])).r;
const mias = async u => { const r = await as(u, `select public.com_my_alarms_page(20)::text`); return r.ok ? JSON.parse(r.v).items : []; };
const ahora = async () => (await one('select clock_timestamp() t')).t;
const cuotaAl = async u => (await mias(u)).filter(a => a.cuota_slot);
const fin3 = (first, amount = 300000, k = 3) => ({ amount, installments: k, frequency: 'SEMANAL', first_due: first });

// =============== 0) financiación aprobada ANTES de aplicar (para el alta de las que todavía no vencieron) ===============
const pre = await pedir(C1, K4, fin3(dd(1), 90000, 3), 'PED-ANTES');
await aprobar(pre.id);
const md5 = async () => Object.fromEntries((await q(`select k, md5(pg_get_functiondef(k::regprocedure)) m from unnest(array['public.com_alarm_escalate_due()', 'public._com_alarm_view(public.com_alarms,uuid)',
  'public._com_alarm_role(public.com_alarms,uuid)', 'public.push_recipient_allowed(uuid)', 'public.queue_notification_push()', 'public._com_mail_event()']) k`)).map(r => [r.k, r.m]));
const antes = await md5();
const ap = await medir('aplicar_migracion', () => q(readFileSync(MIG, 'utf8')).then(() => ({ ok: true }), e => ({ ok: false, err: e.message })));
res('CQ-00 la migración se aplica sobre la cadena de producción del módulo comercial', ap.ok, ap);
const cfg0 = await one(`select cuota_alarm_enabled e, cuota_ring_times t, cuota_notice_days nd, cuota_mail_day md, cuota_max_prorrogas mp, cuota_max_prorroga_days mpd from public.com_settings where id = 'DEFAULT'`);
res('CQ-01 interruptor APAGADO por defecto · 9:30 y 15:30 · aviso 2 días antes · correo día 7 · 2 prórrogas de hasta 7 días', cfg0.e === false && JSON.stringify(cfg0.t) === '["09:30","15:30"]' && cfg0.nd === 2 && cfg0.md === 7 && cfg0.mp === 2 && cfg0.mpd === 7, cfg0);
const cPre = await cuotas(pre.id);
res('CQ-02 financiaciones ya aprobadas: se cargan solo sus cuotas que todavía no vencieron (responsable: quien la envió)', cPre.length === 3 && cPre.every(c => c.owner_id === C1 && c.due >= hoy), cPre.map(c => [c.n, c.due]));
await q(`update public.com_installments set status = 'ANULADA' where request_id = $1`, [pre.id]);   // fuera del resto de la prueba

// =============== 1) alta al APROBAR ===============
const f1 = await pedir(C1, K1, fin3(dd(1)));
const c0 = await cuotas(f1.id);
res('CQ-03 una solicitud PENDIENTE no tiene cuotas', c0.length === 0, c0);
const d1 = await aprobar(f1.id);
const c1 = await cuotas(f1.id);
res('CQ-04 al APROBAR se guarda el calendario aprobado: 3 cuotas semanales de $100.000, a cargo del comercial que la envió',
  d1.ok && c1.length === 3 && c1.map(c => c.due).join() === [dd(1), dd(8), dd(15)].join() && c1.every(c => c.amount === 100000 && c.owner_id === C1 && c.status === 'PENDIENTE'), { d1, c1 });
const f2 = await pedir(C1, K2, fin3(dd(1), 200000, 2));
const d2 = await aprobar(f2.id, 'APROBAR_CON_CAMBIOS', fin3(dd(2), 150000, 3));
const c2 = await cuotas(f2.id);
res('CQ-05 aprobada CON CAMBIOS: se usan las condiciones AUTORIZADAS (3 cuotas de $50.000 desde ' + dd(2) + '), no las pedidas', d2.ok && c2.length === 3 && c2[0].due === dd(2) && c2.every(c => c.amount === 50000), { d2, c2 });
const f3 = await pedir(C1, K3, fin3(dd(1)));
await aprobar(f3.id, 'RECHAZAR');
const e1 = await as(C1, `select public.com_create_request('ECHEQ', $1, 'PED-EQ', $2::jsonb, 'obs', 'op-eq-1')::text`, [K3, JSON.stringify({ amount: 250000, due_date: dd(20) })]);
res('CQ-06 rechazada o e-cheq: no genera cuotas', (await cuotas(f3.id)).length === 0 && (e1.ok ? (await cuotas(JSON.parse(e1.v).id)).length === 0 : true), { e1: e1.ok || e1.err });
// simulación del paso del tiempo: f1 cuota 1 venció hace 8 días, cuota 2 vence hoy, cuota 3 en 2 días
await q(`update public.com_installments set due = case n when 1 then $2::date when 2 then $3::date else $4::date end where request_id = $1`, [f1.id, dd(-8), hoy, dd(2)]);

// =============== 2) interruptor apagado: nada suena ni se avisa ===============
const run0 = await one(`select public._com_cuota_due() n, (select count(*) from public.com_cuota_ticks)::int t`);
res('CQ-07 con el interruptor APAGADO la tarea por minuto no hace nada (ni horario registrado, ni alarmas, ni avisos)', run0.n === 0 && run0.t === 0 && (await cuotaAl(C1)).length === 0, run0);

// =============== 3) configuración (solo Administración) ===============
const sNo = await as(C1, `select public.com_cuota_set_settings('{"enabled": true}'::jsonb)::text`);
const sBad = await as(A, `select public.com_cuota_set_settings('{"ring_times": ["25:00"]}'::jsonb)::text`);
const sOk = await as(A, `select public.com_cuota_set_settings('{"enabled": true}'::jsonb)::text`);
const sEn = await as(EN, `select public.com_cuota_set_settings('{"enabled": false}'::jsonb)::text`);
res('CQ-08 solo Administración configura (Comercial y Encargado comercial no; horarios inválidos rechazados); queda auditado',
  !sNo.ok && /FORBIDDEN/.test(sNo.err) && !sBad.ok && /BAD_TIMES/.test(sBad.err) && sOk.ok && J(sOk).settings.enabled === true && !sEn.ok &&
  (await one(`select count(*)::int n from public.audit_log where action = 'COM_CUOTAS_CONFIG'`)).n === 1, { sNo: sNo.err, sBad: sBad.err, sEn: sEn.err });

// =============== 4) primer horario del día (9:30) ===============
const t930 = await ahora();
const r1 = JSON.parse(await medir('horario_930', () => correr(hoy, '09:30', true)));
const av = await q(`select user_id, type, title, body from public.notifications where type = 'COM_CUOTA_AVISO' order by created_at`);
res('CQ-09 aviso previo (2 días antes): campana + push al comercial, SIN alarma, uno solo', av.length === 1 && av[0].user_id === C1 && /por vencer/.test(av[0].title) && /CUOTAS UNO/.test(av[0].body) &&
  (await one(`select count(*)::int n from public.push_jobs j join public.notifications n on n.id = j.notification_id where n.type = 'COM_CUOTA_AVISO'`)).n === 1, { r1, av });
const al1 = await cuotaAl(C1);
res('CQ-10 9:30: UNA alarma para el comercial con sus 2 cuotas (vencida hace 8 días y la de hoy), suena para él', r1.alarmas === 1 && al1.length === 1 && al1[0].ring && al1[0].cuotas.length === 2 &&
  al1[0].cuotas.map(x => x.atraso).join() === '8,0' && al1[0].can_attend === true, { r1, al1: al1.map(a => ({ ring: a.ring, cuotas: a.cuotas, reason: a.reason })) });
const verAdm = []; for (const u of [W, G, FR, A, C2, EN]) if ((await mias(u)).some(a => a.cuota_slot)) verAdm.push(NOM[u]);
res('CQ-11 nadie más la ve ni le suena (aprobadores, Administradores, otro comercial, Encargado comercial)', verAdm.length === 0, verAdm);
const pj = await one(`select n.title, public.push_recipient_allowed(n.id)::text ok, (select count(*)::int from public.push_jobs j where j.notification_id = n.id) jobs from public.notifications n where n.type = 'COM_ALARMA' and n.user_id = $1 and n.created_at >= $2`, [C1, t930]);
res('CQ-12 push de la alarma: «COBRO DE CUOTA» al comercial y autorizado por el filtro de destinatarios (sin permiso de aprobar)', pj && pj.title === 'COBRO DE CUOTA' && JSON.parse(pj.ok).ok === true && pj.jobs === 1, pj);
const dup = JSON.parse(await correr(hoy, '09:30', true));
res('CQ-13 el aviso previo no se repite al día siguiente; la cuota vencida en día 8 dispara el correo una sola vez', (await q(`select 1 from public.notifications where type = 'COM_CUOTA_AVISO'`)).length === 1 && r1.correos === 1 && dup.correos === 0, { r1, dup });
// correo del día 7: a los Administradores activos, con el evento en el historial de la autorización
const ob = await q(`select o.kind, o.recipient, o.event_kind, o.state from public.com_decision_mail_outbox o where o.request_id = $1 and o.event_kind = 'CUOTA_ATRASADA' order by o.recipient`, [f1.id]);
const pl = await one(`select p.payload from public.com_decision_mail_payloads p join public.com_request_events e on e.id = p.event_id where e.request_id = $1 and e.kind = 'CUOTA_ATRASADA'`, [f1.id]);
const admins = (await q(`select lower(email) e from public.profiles where role = 'ADMIN' and status = 'ACTIVO' and not ('COMERCIAL' = any(coalesce(disabled_modules, '{}'))) order by 1`)).map(r => r.e);
const eff = pl && await one(`select public._com_decision_mail_effective(e.id, p.payload)::text x from public.com_decision_mail_payloads p join public.com_request_events e on e.id = p.event_id where e.request_id = $1 and e.kind = 'CUOTA_ATRASADA'`, [f1.id]);
const valido = e => /^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(e);
res('CQ-14 día 7 de atraso: correo a TODOS los Administradores activos (ni el comercial ni copias; sin correo válido queda omitido), con la foto del evento y la cuota', ob.length === admins.length && ob.every(o => o.kind === 'APPROVER' && o.state === (valido(o.recipient) ? 'PENDING' : 'SKIPPED')) &&
  JSON.stringify(ob.map(o => o.recipient).sort()) === JSON.stringify(admins) && !ob.some(o => /comercial/.test(o.recipient)) && pl && pl.payload.event.kind === 'CUOTA_ATRASADA' && pl.payload.event.terms_after.dias_atraso === 8 &&
  JSON.parse(eff.x).to.length === admins.filter(valido).length, { ob, admins, eff: eff && JSON.parse(eff.x) });
writeFileSync('/tmp/cuota_payload.json', JSON.stringify(pl && pl.payload));

// =============== 5) atender = silenciar ESE toque; a las 15:30 vuelve ===============
const al1b = (await cuotaAl(C1)).filter(a => a.ring);   // la corrida repetida reemplazó la alarma: se atiende la vigente
const at2 = await as(C2, `select public.com_alarm_attend($1, $2)::text`, [al1b[0].id, al1b[0].version]);
const at = await as(C1, `select public.com_alarm_attend($1, $2)::text`, [al1b[0].id, al1b[0].version]);
res('CQ-15 el comercial la atiende (deja de sonar ese toque); otro comercial no puede', at.ok && J(at).ok && J(at).attended_as === 'COMERCIAL_CUOTA' && (at2.ok ? J(at2).ok === false : true), { at: J(at), at2: J(at2) });
const r2 = JSON.parse(await correr(hoy, '15:30', false));
const al2 = await cuotaAl(C1);
res('CQ-16 15:30: vuelve a sonar porque las cuotas siguen sin recibo (sin aviso previo ni correo nuevos)', r2.alarmas === 1 && r2.avisos === 0 && r2.correos === 0 && al2.filter(a => a.ring).length === 1, { r2 });
const r2b = JSON.parse(await correr(hoy, '15:30', false));
const pend = await q(`select count(*)::int n from public.com_alarms where cuota_slot is not null and status = 'PENDIENTE_ATENCION' and initial_user = $1`, [C1]);
res('CQ-17 si la anterior quedó sin atender se REEMPLAZA (nunca se acumulan alarmas del mismo comercial)', pend[0].n === 1 && r2b.alarmas === 1, pend);

// =============== 6) prórroga ===============
const cu = await cuotas(f1.id), v1 = cu[0];
const pr = [
  await as(C1, `select public.com_cuota_prorroga($1, $2, $3, 'ab')::text`, [v1.id, v1.version, dd(1)]),
  await as(C1, `select public.com_cuota_prorroga($1, $2, $3, 'el cliente transfiere')::text`, [v1.id, v1.version, dd(8)]),
  await as(C1, `select public.com_cuota_prorroga($1, $2, $3, 'el cliente transfiere')::text`, [cu[2].id, cu[2].version, dd(3)]),
  await as(C2, `select public.com_cuota_prorroga($1, $2, $3, 'el cliente transfiere')::text`, [v1.id, v1.version, dd(1)]),
  await as(EN, `select public.com_cuota_prorroga($1, $2, $3, 'el cliente transfiere')::text`, [v1.id, v1.version, dd(1)])];
res('CQ-18 prórroga: motivo obligatorio, hasta 7 días, solo desde el vencimiento, solo el comercial responsable (ni otro comercial ni el Encargado)',
  /REASON_REQUIRED/.test(pr[0].err) && /BAD_DATE/.test(pr[1].err) && /NOT_DUE/.test(pr[2].err) && /FORBIDDEN/.test(pr[3].err) && /FORBIDDEN/.test(pr[4].err), pr.map(x => x.err));
const p1 = await as(C1, `select public.com_cuota_prorroga($1, $2, $3, 'el cliente transfiere esta noche')::text`, [v1.id, v1.version, dd(1)]);
const r3 = JSON.parse(await correr(hoy, '15:30', false));
const al3 = await cuotaAl(C1);
res('CQ-19 con prórroga hasta mañana: la alarma sigue SOLO por la cuota de hoy (la prorrogada no suena)', p1.ok && J(p1).promised_to === dd(1) && al3.filter(a => a.ring).length === 1 &&
  al3.find(a => a.ring).cuotas.length === 1 && al3.find(a => a.ring).cuotas[0].n === 2, { p1: J(p1).promised_to, items: al3.map(a => a.ring && a.cuotas) });
const ev = await q(`select kind, reason from public.com_request_events where request_id = $1 and kind like 'CUOTA_%' order by seq`, [f1.id]);
res('CQ-20 la prórroga queda en el historial de la autorización (quién, motivo, hasta cuándo)', ev.some(e => e.kind === 'CUOTA_PRORROGA' && /esta noche/.test(e.reason)), ev);
const r4 = JSON.parse(await correr(dd(1), '09:30', true));
const al4 = await cuotaAl(C1);
res('CQ-21 llegado el día prometido sin recibo, vuelve a sonar a las 9:30', al4.some(a => a.ring && a.cuotas.some(x => x.n === 1)), { r4, items: al4.map(a => a.ring && a.cuotas.map(x => x.n)) });
const v1b = (await cuotas(f1.id))[0];
const p2 = await as(C1, `select public.com_cuota_prorroga($1, $2, $3, 'segunda prórroga QA')::text`, [v1b.id, v1b.version, dd(2)]);
const v1c = (await cuotas(f1.id))[0];
const p3 = await as(C1, `select public.com_cuota_prorroga($1, $2, $3, 'tercera prórroga QA')::text`, [v1c.id, v1c.version, dd(3)]);
res('CQ-22 máximo 2 prórrogas por cuota', p2.ok && !p3.ok && /MAX_PRORROGAS/.test(p3.err), { p2: p2.ok || p2.err, p3: p3.err });

// =============== 7) cobro con RECIBO (almacenamiento privado) ===============
const sha = n => n.toString(16).padStart(64, 'a');
const sube = (u, path) => as(u, `insert into storage.objects(bucket_id, name) values ('com-receipts', $1) returning name`, [path]);
const v2 = (await cuotas(f1.id))[1];
const P1 = 'R/' + v2.id + '/' + sha(1) + '.jpg';
const s1 = await sube(C2, P1), s2 = await sube(C1, 'R/' + v2.id + '/../x.jpg'), s3 = await sube(C1, P1);
res('CQ-23 el recibo se sube al almacenamiento PRIVADO solo por el responsable de la cuota y con la ruta exacta', !s1.ok && !s2.ok && s3.ok, { s1: s1.err, s2: s2.err, s3: s3.ok });
const cobro = (u, v, path, imp, opid, fecha = hoy) => as(u, `select public.com_cuota_cobro($1, $2, $3, $4, 1234, 'image/jpeg', $5, $6, 'TRANSFERENCIA', 'transferencia QA', $7)::text`,
  [v.id, v.version, path, path.split('/')[2].split('.')[0], imp, fecha, opid]);
const sinArchivo = await cobro(C1, v2, 'R/' + v2.id + '/' + sha(2) + '.jpg', 100000, 'op-x');
const demas = await cobro(C1, v2, P1, 150000, 'op-y');
res('CQ-24 sin recibo subido no se puede marcar cobrada; tampoco por más que el saldo de la cuota', /RECEIPT_NOT_UPLOADED/.test(sinArchivo.err) && /BAD_AMOUNT/.test(demas.err), { a: sinArchivo.err, b: demas.err });
const parc = await medir('registrar_cobro', () => cobro(C1, v2, P1, 40000, 'op-parcial'));
const r5 = JSON.parse(await correr(dd(1), '15:30', false));
const al5 = await cuotaAl(C1);
res('CQ-25 PAGO PARCIAL ($40.000 de $100.000): queda registrado con su recibo y la alarma SIGUE por el saldo ($60.000)', parc.ok && J(parc).status === 'PENDIENTE' && J(parc).paid === 40000 &&
  al5.some(a => a.ring && a.cuotas.some(x => x.n === 2 && x.pending === 60000)), { parc: parc.ok ? J(parc).paid : parc.err, items: al5.map(a => a.ring && a.cuotas) });
const rep = await cobro(C1, v2, P1, 40000, 'op-parcial');
res('CQ-26 reintento de la MISMA operación: misma respuesta, sin duplicar el cobro', rep.ok && J(rep).repeated === true && (await one(`select count(*)::int n from public.com_installment_receipts where installment_id = $1`, [v2.id])).n === 1, rep.ok || rep.err);
const v2b = (await cuotas(f1.id))[1], P2 = 'R/' + v2b.id + '/' + sha(3) + '.pdf';
await as(C1, `insert into storage.objects(bucket_id, name) values ('com-receipts', $1)`, [P2]);
const tot = await as(C1, `select public.com_cuota_cobro($1, $2, $3, $4, 9999, 'application/pdf', 60000, $5, 'TRANSFERENCIA', null, 'op-total')::text`, [v2b.id, v2b.version, P2, sha(3), hoy]);
const pendC1 = await q(`select a.cuota_items from public.com_alarms a where a.initial_user = $1 and a.cuota_slot is not null and a.status = 'PENDIENTE_ATENCION'`, [C1]);
res('CQ-27 recibo por el saldo: la cuota queda COBRADA (quién, cuándo, medio) y en el historial de la autorización', tot.ok && J(tot).status === 'COBRADA' && J(tot).closed_source === 'RECIBO' && J(tot).receipts.length === 2 &&
  (await q(`select 1 from public.com_request_events where request_id = $1 and kind = 'CUOTA_COBRADA'`, [f1.id])).length === 1, tot.ok ? { st: J(tot).status, rec: J(tot).receipts.length } : tot.err);
const ver = async (u, path) => (await as(u, `select count(*)::int from storage.objects where bucket_id = 'com-receipts' and name = $1`, [path])).v;
res('CQ-28 el recibo lo ven el comercial responsable, Administración y el Encargado comercial; otro comercial NO', (await ver(C1, P2)) === 1 && (await ver(A, P2)) === 1 && (await ver(EN, P2)) === 1 && (await ver(C2, P2)) === 0, null);
const ins = await as(C1, `insert into storage.objects(bucket_id, name) values ('com-receipts', $1) returning name`, ['R/' + v2b.id + '/' + sha(4) + '.jpg']);
res('CQ-29 una cuota ya cobrada no acepta más recibos', !ins.ok, ins.err);
// cuota 1 (vencida, con prórroga hasta pasado mañana) sin cobrar · alarma pendiente cuando la otra se cobró
res('CQ-30 al cobrarse la única cuota que sonaba, la alarma del horario termina sola', pendC1.length === 0, pendC1);

// =============== 8) visibilidad y acciones por rol ===============
const lst = async (u, sc) => as(u, `select public.com_cuotas($1, $2, $3)::text`, [sc, dd(-60), dd(60)]);
const L1 = J(await lst(C1, 'MIS')), L2 = J(await lst(C2, 'MIS')), LT = await lst(C1, 'TODAS'), LA = J(await lst(A, 'TODAS')), LE = J(await lst(EN, 'TODAS'));
res('CQ-31 cada comercial ve SOLO sus cuotas; «Todas» solo Administración y Encargado comercial (este último sin poder actuar)',
  L1.items.length >= 6 && L1.items.every(i => i.mine) && L2.items.length === 0 && !LT.ok && LA.items.length === L1.items.length && LE.items.length === L1.items.length && LE.items.every(i => i.can_act === false) && LA.items.every(i => i.can_act),
  { c1: L1.items.length, c2: L2.items.length, todas: LT.err, adm: LA.items.length, enc: LE.items.length });
const dNo = await as(C1, `select public.com_cuota_deshacer($1, $2, 'motivo QA')::text`, [v2b.id, J(tot).version]);
const dOk = await as(A, `select public.com_cuota_deshacer($1, $2, 'cargado por error QA')::text`, [v2b.id, J(tot).version]);
res('CQ-32 deshacer un cobro: solo Administración y con motivo; los recibos quedan en el historial', /FORBIDDEN/.test(dNo.err) && dOk.ok && J(dOk).status === 'PENDIENTE' && J(dOk).receipts.length === 2, { dNo: dNo.err, dOk: dOk.ok ? J(dOk).status : dOk.err });
const imm = await q(`update public.com_installment_events set kind = 'X' where id = (select min(id) from public.com_installment_events)`).then(() => 'ok', e => e.message);
const imm2 = await q(`delete from public.com_installment_receipts where installment_id = $1`, [v2b.id]).then(() => 'ok', e => e.message);
res('CQ-33 historial de cuotas y recibos INMUTABLE (ni modificar ni borrar)', /IMMUTABLE/.test(imm) && /IMMUTABLE/.test(imm2), { imm, imm2 });

// =============== 9) Saldo comprobante: cierre automático de una cuota ya saldada ===============
const f4 = await pedir(C2, K3, fin3(dd(1), 300000, 3), '00045123');
await aprobar(f4.id);
await q(`update public.com_installments set due = due - 10 where request_id = $1`, [f4.id]);
const ingest = async (rows) => { const g = (await one(`insert into public.com_ingests(kind, content_hash, file_name, loaded_at, status, batches, batches_done, rows, by_user) values ('SC', md5(random()::text), 'sc_qa.xlsx', now(), 'OK', 1, 1, 1, $1) returning id`, [A])).id;
  for (const r of rows) await q(`insert into public.com_sc_documents(doc_key, cuit, client_name, comp, comp_n, prefix, class, doc_date, due, amount, last_saldo, first_ingest_id, last_ingest_id, status)
    values ($1, $2, 'CLIENTE QA', $3, $4, 'FAC', 'VENTA', $5, $5, $6, $7, $8, $8, 'OK') on conflict (doc_key) do update set last_saldo = excluded.last_saldo, last_ingest_id = excluded.last_ingest_id`,
    [r.k, CLI[2].doc_number, 'FAC [A] 0099-00045123', 'FACA009900045123', r.due, r.m, r.s, g]); return g; };
const sinIdx = JSON.parse(await correr(dd(0), '09:30', true));
res('CQ-34 sin el informe de Pedidos (pedido → factura) no se da por cobrada ninguna cuota', (await cuotas(f4.id)).every(c => c.status === 'PENDIENTE'), sinIdx);
const imp = (await one(`insert into public.noc_order_imports(file_hash, imported_by) values (repeat('c', 64), $1) returning id`, [A])).id;
await q(`insert into public.noc_order_invoices(import_id, order_number, invoices) values ($1, '45123', array['FAC [A] 0099-00045123'])`, [imp]);
await ingest([{ k: 'K1', due: dd(-10), m: 100000, s: 0 }, { k: 'K2', due: dd(-3), m: 100000, s: 100000 }, { k: 'K3', due: dd(4), m: 100000, s: 100000 }]);
await q(`delete from public.com_cuota_ticks`);
const r6 = JSON.parse(await correr(hoy, '09:30', true));
const c4 = await cuotas(f4.id);
res('CQ-35 la última carga completa muestra la 1.ª cuota saldada → se cierra sola («Saldo comprobante») y no suena; las otras siguen', r6.cerradas_saldo_comprobante === 1 &&
  c4[0].status === 'COBRADA' && c4[1].status === 'PENDIENTE' && !((await cuotaAl(C2)).find(a => a.ring) || { cuotas: [] }).cuotas.some(x => x.n === 1 && x.number === f4.number), { r6, c4: c4.map(c => c.status) });
await ingest([{ k: 'K1', due: dd(-10), m: 100000, s: null }, { k: 'K2', due: dd(-3), m: 100000, s: 0 }, { k: 'K3', due: dd(4), m: 100000, s: 100000 }]);
await q(`delete from public.com_cuota_ticks`);
await correr(hoy, '09:30', true);
res('CQ-36 si algún saldo de la factura viene sin informar, no se da por cobrado nada', (await cuotas(f4.id))[1].status === 'PENDIENTE', (await cuotas(f4.id)).map(c => c.status));

// =============== 10) comercial inactivo → la cuota pasa a quien hoy tiene esa sucursal ===============
await q(`select set_config('okd.sync', 'on', false)`); await q(`update public.profiles set status = 'DESHABILITADO' where id = $1`, [C2]); await q(`select set_config('okd.sync', '', false)`);
await q(`delete from public.com_cuota_ticks`);
const r7 = JSON.parse(await correr(hoy, '09:30', true));
const c4b = await cuotas(f4.id);
res('CQ-37 comercial DESHABILITADO: sus cuotas pasan al comercial ACTIVO de la misma sucursal (nunca quedan en una cuenta inactiva)', r7.reasignadas >= 1 && c4b.filter(c => c.status === 'PENDIENTE').every(c => c.owner_id === C1), { r7, owners: c4b.map(c => NOM[c.owner_id]) });
await q(`select set_config('okd.sync', 'on', false)`); await q(`update public.profiles set status = 'ACTIVO' where id = $1`, [C2]); await q(`select set_config('okd.sync', '', false)`);

// =============== 11) informe «Comportamiento de pago» ===============
const rp = await as(C1, `select public.com_cuota_report($1, $2, null)::text`, [dd(-60), dd(30)]);
const rpA = J(await as(A, `select public.com_cuota_report($1, $2, null)::text`, [dd(-60), dd(30)]));
const rpC = J(await as(A, `select public.com_cuota_report($1, $2, $3)::text`, [dd(-60), dd(30), K1]));
res('CQ-38 informe por cliente: cuotas vencidas, a término, atraso, prórrogas pedidas y cumplidas, pendientes; con historial del cliente',
  rp.ok && J(rp).clientes.length >= 1 && rpA.totales.cuotas >= 4 && rpA.totales.prorrogas >= 2 && rpC.clientes.length === 1 && rpC.movimientos.some(m => m.kind === 'PRORROGA') && rpC.movimientos.every(m => m.kind !== 'TOQUE'),
  { tot: rpA.totales, cli: rpC.clientes });
const rpN = await as(WI, `select public.com_cuota_report($1, $2, null)::text`, [dd(-60), dd(30)]);
res('CQ-39 el informe lo ven Comercial (lo suyo), Administración y Encargado comercial; un aprobador sin esos permisos no', !rpN.ok && /FORBIDDEN/.test(rpN.err), rpN.err);

// =============== 12) la tarea por minuto: una consulta por minuto, el trabajo una vez por horario ===============
const ar = await one(`select to_char(now() at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI') hm`);
await q(`update public.com_settings set cuota_ring_times = array[$1] where id = 'DEFAULT'`, [ar.hm]);
await q(`delete from public.com_cuota_ticks`);
const k1 = await medir('tarea_minuto_con_trabajo', () => one(`select public.com_alarm_escalate_due() n`));
const k2 = await medir('tarea_minuto_sin_trabajo', () => one(`select public.com_alarm_escalate_due() n`));
const tk = await q(`select slot, stats from public.com_cuota_ticks`);
const dom = (await one(`select extract(isodow from (now() at time zone 'America/Argentina/Buenos_Aires')::date)::int d`)).d === 7;
res('CQ-40 la tarea por minuto EXISTENTE procesa el horario UNA sola vez (el siguiente minuto es una sola consulta y no repite nada)',
  dom || (tk.length === 1 && tk[0].stats && !tk[0].stats.error), { tk, k1, k2, dom });
for (let i = 0; i < 20; i++) await medir('tarea_minuto_sin_trabajo', () => one(`select public.com_alarm_escalate_due() n`));
await q(`update public.com_settings set cuota_ring_times = '{09:30,15:30}' where id = 'DEFAULT'`);

// =============== 13) el resto del módulo sigue igual ===============
const f5 = await pedir(C1, K2, fin3(dd(1)));
const ring5 = []; for (const u of [W, G, WI, FR, A]) if ((await mias(u)).some(a => a.request && a.request.id === f5.id && a.ring)) ring5.push(NOM[u]);
res('CQ-41 una solicitud nueva sigue con su alarma de siempre (circuito de aprobadores), sin cuotas hasta aprobarse', ring5.length === 1 && (await cuotas(f5.id)).length === 0, ring5);

// =============== 14) reversión EXACTA y reaplicación ===============
const conCuotas = await one(`select count(*)::int n from public.com_installments`);
const rv = await q(readFileSync(REV, 'utf8')).then(() => 'ok', e => e.message);
const despues = await md5();
const alPend = await one(`select count(*)::int n from public.com_alarms where cuota_slot is not null and status = 'PENDIENTE_ATENCION'`);
const f6 = await pedir(C1, K2, fin3(dd(1))); const a6 = await aprobar(f6.id);
res('CQ-42 reversión: las 6 funciones quedan EXACTAMENTE como antes (md5), no se generan cuotas nuevas, alarmas de cobro canceladas, historial conservado',
  rv === 'ok' && JSON.stringify(antes) === JSON.stringify(despues) && alPend.n === 0 && a6.ok && (await cuotas(f6.id)).length === 0 && (await one(`select count(*)::int n from public.com_installments`)).n === conCuotas.n,
  { rv, iguales: JSON.stringify(antes) === JSON.stringify(despues) });
const re = await q(readFileSync(MIG, 'utf8')).then(() => 'ok', e => e.message);
res('CQ-43 se puede volver a aplicar después de revertir (conserva las cuotas y su historial)', re === 'ok' && (await one(`select count(*)::int n from public.com_installments`)).n >= conCuotas.n, re);

const pass = R.filter(r => r[1] === 'PASS').length;
console.log(`TOTAL ${pass} PASS / ${R.length - pass} FAIL`);
const med = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, { n: v.length, ms_mediana: v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)], ms_max: Math.max(...v) }]));
console.log(JSON.stringify(med));
mkdirSync('QA/cuotas', { recursive: true });
writeFileSync('QA/cuotas/RESULTADO_PRUEBA_SERVIDOR.md', '# Cuotas a cobrar · prueba de servidor (datos ficticios)\n\n' + `**${pass} PASS / ${R.length - pass} FAIL**\n\n| Caso | Resultado | Detalle |\n|---|---|---|\n` +
  R.map(r => `| ${r[0]} | ${r[1]} | ${r[2].replace(/\|/g, '/').slice(0, 300)} |`).join('\n') + '\n\n## Mediciones (ms)\n\n```json\n' + JSON.stringify(med, null, 1) + '\n```\n');
writeFileSync('QA/cuotas/MEDICIONES.json', JSON.stringify(med, null, 1));
await B.fin();
process.exit(pass === R.length ? 0 : 1);
