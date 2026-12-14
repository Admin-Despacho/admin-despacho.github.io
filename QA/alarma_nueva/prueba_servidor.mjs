// SOLO PRUEBAS LOCALES · Alarma automática EN CIRCUITO al llegar una solicitud comercial (20261214000100). Datos ficticios; sin correo; sin producción.
// El reloj se simula corriendo hacia atrás chain_start (equivale a que pase el tiempo).
import { base } from '../un_clic/base.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
const PORT = 55449, MIG = 'propuestas/comercial/20261214000100_comercial_alarma_nueva_solicitud.sql', REV = 'propuestas/comercial/REVERSION_ALARMA_NUEVA_SOLICITUD.sql';
const B = await base({ dir: '/tmp/okd-alnueva', port: PORT, aplicar: ['propuestas/comercial/20261204000100_comercial_alarma_desde_comercial.sql'] });
process.on('unhandledRejection', async e => { console.error('ERROR:', e && e.stack || e); try { await B.fin(); } catch { } process.exit(2); });
const q = async (s, a = [], cl = B.c) => (await cl.query(s, a)).rows;
const A = 'e0000000-0000-0000-0000-00000000000a', C1 = 'c0000000-0000-0000-0000-0000000000c1', W = 'c0000000-0000-0000-0000-0000000000a1',
      G = 'c0000000-0000-0000-0000-0000000000a8', WI = 'c0000000-0000-0000-0000-0000000000a9', FR = 'c0000000-0000-0000-0000-0000000000a5';
async function as(u, sql, args = [], cl = B.c) {
  await q('begin', [], cl); try { await q(`select tst.u($1::uuid)`, [u], cl); await q('set local role authenticated', [], cl); const r = await q(sql, args, cl); await q('commit', [], cl); return { ok: true, v: r[0] && Object.values(r[0])[0] }; }
  catch (e) { await q('rollback', [], cl); return { ok: false, err: e.message }; } }
const R = []; const res = (n, ok, d) => { R.push([n, ok ? 'PASS' : 'FAIL', JSON.stringify(d).slice(0, 700)]); console.log('..', n, '|', ok ? 'PASS' : 'FAIL', '|', R.at(-1)[2].slice(0, 400)); };
const md5 = async () => Object.fromEntries((await q(`select p.oid::regprocedure::text f, md5(pg_get_functiondef(p.oid)) m from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like '%alarm%' or p.proname like 'com_%') order by 1`)).map(r => [r.f, r.m]));

// usuarios ficticios: Comercial (C1), titular del canal (W), Gabriela (G, id ficticio), Wilfredo (WI = destinatario inicial), Franco (FR, escalamiento)
await q(`insert into auth.users(id, email) values ($1, 'com.mc@t'), ($2, 'titular@t'), ($3, 'gabriela@t'), ($4, 'wilfredo@t'), ($5, 'franco@t') on conflict do nothing`, [C1, W, G, WI, FR]);
await q(`select set_config('okd.sync', 'on', false)`);
await q(`insert into public.profiles(id, full_name, email, role, status) values ($1, 'Comercial QA', 'com.mc@t', 'COMERCIAL', 'ACTIVO'), ($2, 'Titular QA', 'titular@t', 'SOLO_LECTURA', 'ACTIVO'),
  ($3, 'Gabriela QA', 'gabriela@t', 'ADMIN', 'ACTIVO'), ($4, 'Wilfredo QA', 'wilfredo@t', 'SOLO_LECTURA', 'ACTIVO'), ($5, 'Franco QA', 'franco@t', 'ADMIN', 'ACTIVO') on conflict (id) do nothing`, [C1, W, G, WI, FR]);
for (const u of [W, G, WI, FR]) await q(`insert into public.user_permission_overrides(user_id, permission_code, granted, set_by, reason) values ($1, 'com.approve', true, $2, 'QA') on conflict do nothing`, [u, A]);
await q(`select set_config('okd.sync', '', false)`);
await as(A, `select public.com_set_routing('SUCURSAL:MONTECASEROS', $1)::text`, [W]); await as(A, `select public.com_set_assignment($1, 'SUCURSAL', 'MONTECASEROS', null)::text`, [C1]);
await q(`update public.com_settings set alarm_initial_user = $1, alarm_escalation_users = array[$2::uuid, $3::uuid] where id = 'DEFAULT'`, [WI, FR, G]);
await as(A, `select public.com_import_clients('padron_qa.xlsx', 'sha-al', $1::jsonb)::text`, [JSON.stringify([{ _row: 2, erp_id: '8001', razon_social: 'CLIENTE ALARMA QA', nombre: null, doc_type: 'CUIT', doc_number: '30712345671' }])]);
const CID = (await q(`select id from public.com_clients where razon_social = 'CLIENTE ALARMA QA'`))[0].id;

await q("select set_config('okd.alarm_chain', $1, false)", ['{' + G + ',' + WI + '}']);
const antes = await md5();
const ap = await q(readFileSync(MIG, 'utf8')).then(() => ({ ok: true }), e => ({ ok: false, err: e.message }));
res('AN-00 la migración se aplica sobre la cadena de producción (con la alarma desde Comercial del 04/12)', ap.ok, ap);
const cfg = (await q(`select alarm_new_request, alarm_request_step_seconds, alarm_request_chain from public.com_settings where id = 'DEFAULT'`))[0];
res('AN-01 orden configurado por id: Gabriela → Wilfredo (destinatario inicial de la alarma actual); 60 s por persona; encendida',
  cfg.alarm_new_request === true && cfg.alarm_request_step_seconds === 60 && JSON.stringify(cfg.alarm_request_chain) === JSON.stringify([G, WI]), cfg);

let op = 0;
const pedir = async () => { const r = await as(C1, `select public.com_create_request('ECHEQ', $1, $2, $3::jsonb, null, $4)::text`, [CID, 'PED-AL-' + (++op), JSON.stringify({ amount: 250000, due_date: '2026-12-30', issuer_cuit: '30712345671' }), 'op-al-' + op]); if (!r.ok) throw new Error(r.err); return JSON.parse(r.v).id; };
const alarma = async rid => (await q(`select * from public.com_alarms where request_id = $1 order by raised_at desc limit 1`, [rid]))[0];
const pasar = async (rid, seg) => q(`update public.com_alarms set chain_start = chain_start - make_interval(secs => $2) where request_id = $1 and status = 'PENDIENTE_ATENCION'`, [rid, seg]);
const mias = async u => { const r = await as(u, `select public.com_my_alarms_page(20)::text`); return r.ok ? JSON.parse(r.v).items : r; };
const suena = async (rid, u) => { const it = await mias(u); return Array.isArray(it) && it.some(x => x.request && x.request.id === rid && x.ring); };
const quienSuena = async rid => { const s = []; for (const [n, u] of [['titular', W], ['gabriela', G], ['wilfredo', WI], ['franco', FR], ['comercial', C1]]) if (await suena(rid, u)) s.push(n); return s; };
const notifs = async (u, desde) => (await q(`select title from public.notifications where user_id = $1 and created_at >= $2 order by created_at`, [u, desde])).map(r => r.title);

// ===== 1) llega la solicitud → suena SOLO el titular =====
const t0 = (await q(`select now() t`))[0].t;
const r1 = await pedir(); const a1 = await alarma(r1);
const s0 = await quienSuena(r1);
res('AN-02 Comercial envía la solicitud → se crea la alarma automática (circuito titular → Gabriela → Wilfredo) y suena SOLO para el titular',
  a1 && a1.chain !== null && JSON.stringify(a1.chain) === JSON.stringify([W, G, WI]) && JSON.stringify(s0) === '["titular"]', { chain: a1 && a1.chain, s0 });
res('AN-03 aviso (campana + push) SOLO al titular al crearse; Gabriela y Wilfredo todavía no reciben nada',
  (await notifs(W, t0)).includes('NUEVA SOLICITUD COMERCIAL') && (await notifs(G, t0)).length === 0 && (await notifs(WI, t0)).length === 0, { W: await notifs(W, t0), G: await notifs(G, t0) });
const vista = (await mias(W)).find(x => x.request && x.request.id === r1);
res('AN-04 la pantalla informa a quién le toca, quién sigue y cuándo cambia', vista.circuito && vista.circuito.turno === 'Titular QA' && vista.circuito.siguiente.startsWith('Gabriela QA') && vista.circuito.segundos === 60 && vista.circuito.nueva_solicitud === true, vista.circuito);

// ===== 2) rotación por minuto =====
await pasar(r1, 59); const s59 = await quienSuena(r1);
await pasar(r1, 2); const t1 = (await q(`select now() t`))[0].t; await q(`select public.com_alarm_escalate_due()`); const s61 = await quienSuena(r1);
res('AN-05 a los 59 s sigue sonando el titular; al minuto pasa a Gabriela y deja de sonar en el titular', JSON.stringify(s59) === '["titular"]' && JSON.stringify(s61) === '["gabriela"]', { s59, s61 });
res('AN-06 la tarea por minuto que ya existe avisa a Gabriela (campana + push) y registra el TURNO', (await notifs(G, t1)).includes('NUEVA SOLICITUD COMERCIAL') &&
  (await q(`select count(*)::int n from public.com_alarm_events where alarm_id = $1 and kind = 'TURNO' and recipient_id = $2`, [a1.id, G]))[0].n === 1, await notifs(G, t1));
await pasar(r1, 60); await q(`select public.com_alarm_escalate_due()`); const s121 = await quienSuena(r1);
res('AN-07 al segundo minuto pasa a Wilfredo (último)', JSON.stringify(s121) === '["wilfredo"]', s121);
const t3 = (await q(`select now() t`))[0].t;
await pasar(r1, 60); await q(`select public.com_alarm_escalate_due()`); const s181 = await quienSuena(r1);
res('AN-08 nadie atendió → el circuito VUELVE A EMPEZAR por el titular, con aviso «SIN ATENDER»', JSON.stringify(s181) === '["titular"]' && (await notifs(W, t3)).includes('NUEVA SOLICITUD COMERCIAL · SIN ATENDER'), { s181, n: await notifs(W, t3) });
await pasar(r1, 60); await q(`select public.com_alarm_escalate_due()`); const s241 = await quienSuena(r1);
res('AN-09 segunda vuelta: vuelve a Gabriela', JSON.stringify(s241) === '["gabriela"]', s241);
const nTurnos = (await q(`select count(*)::int n from public.com_alarm_events where alarm_id = $1 and kind = 'TURNO'`, [a1.id]))[0].n;
await q(`select public.com_alarm_escalate_due()`); await q(`select public.com_alarm_escalate_due()`);
res('AN-10 repetir la tarea dentro del mismo minuto NO duplica avisos', (await q(`select count(*)::int n from public.com_alarm_events where alarm_id = $1 and kind = 'TURNO'`, [a1.id]))[0].n === nTurnos, nTurnos);
const salto = await alarma(r1);
await q(`update public.com_alarms set chain_start = chain_start - interval '5 minutes' where id = $1`, [a1.id]); await q(`select public.com_alarm_escalate_due()`);
res('AN-11 si la tarea se demoró 5 minutos (de 4:01 a 9:01), suena para quien corresponde AHORA (minuto 9 = titular, 4.ª vuelta) y se avisa una sola vez', JSON.stringify(await quienSuena(r1)) === '["titular"]' &&
  (await q(`select count(*)::int n from public.com_alarm_events where alarm_id = $1 and kind = 'TURNO'`, [a1.id]))[0].n === nTurnos + 1, { turn_antes: salto.chain_turn });

// ===== 3) atender: la apaga para todos =====
const at = await alarma(r1);
const att = await as(G, `select public.com_alarm_attend($1, $2)::text`, [at.id, at.version]);
const fin = await alarma(r1);
res('AN-12 Gabriela la atiende aunque el turno sea de Wilfredo → ATENDIDA, deja de sonar en TODOS', att.ok && JSON.parse(att.v).ok && fin.status === 'ATENDIDA' && fin.attended_by === G && (await quienSuena(r1)).length === 0, { att, st: fin.status });
await pasar(r1, 600); const nAt = (await q(`select count(*)::int n from public.com_alarm_events where alarm_id = $1 and kind = 'TURNO'`, [a1.id]))[0].n;
await q(`update public.com_alarms set chain_start = chain_start - interval '10 minutes' where id = $1`, [a1.id]); await q(`select public.com_alarm_escalate_due()`);
res('AN-13 atendida: el circuito no avanza más ni manda avisos', (await q(`select count(*)::int n from public.com_alarm_events where alarm_id = $1 and kind = 'TURNO'`, [a1.id]))[0].n === nAt, nAt);
const lat = (await mias(C1)).find(x => x.request && x.request.id === r1);
res('AN-14 Comercial ve quién la tomó', lat && /Gabriela/.test(JSON.stringify(lat)), lat && { at: lat.attended_by_name || lat.atendio || lat.attended_by });

// ===== 4) atención simultánea =====
const r2 = await pedir(); const a2 = await alarma(r2);
const pg = (await import('../tooling/node_modules/pg/lib/index.js')).default;
const c2 = new pg.Client({ host: '127.0.0.1', port: PORT, user: 'postgres', password: 'x', database: 'postgres' }); await c2.connect();
const [x1, x2] = await Promise.all([as(W, `select public.com_alarm_attend($1, $2)::text`, [a2.id, a2.version]), as(WI, `select public.com_alarm_attend($1, $2)::text`, [a2.id, a2.version], c2)]);
await c2.end();
const okN = [x1, x2].filter(x => x.ok && JSON.parse(x.v).ok).length;
res('AN-15 titular y Wilfredo tocan ATENDER a la vez → una sola atención; el otro recibe «ya fue atendida por…»', okN === 1 && (await q(`select count(*)::int n from public.com_alarm_events where alarm_id = $1 and kind = 'ATENDIDA'`, [a2.id]))[0].n === 1, { x1, x2 });

// ===== 5) resolver la solicitud cierra la alarma =====
const r3 = await pedir(); await pasar(r3, 70); await q(`select public.com_alarm_escalate_due()`);
const d3 = await as(W, `select public.com_decide($1, 1, 'APROBAR', null, null)::text`, [r3]); const a3 = await alarma(r3);
res('AN-16 el titular aprueba sin tocar ATENDER → la alarma se cierra sola y no suena más', d3.ok && a3.status !== 'PENDIENTE_ATENCION' && (await quienSuena(r3)).length === 0, { d3: d3.ok || d3.err, st: a3.status });

// ===== 6) urgencia manual sobre una solicitud que ya tiene alarma automática =====
const r4 = await pedir();
const man = await as(C1, `select public.com_alarm_raise_request($1, 'urgente QA', 'op-man-1')::text`, [r4]);
res('AN-17 Comercial pide además «urgencia» → no se duplica: es la misma alarma activa', man.ok && (await q(`select count(*)::int n from public.com_alarms where request_id = $1`, [r4]))[0].n === 1, man);

// ===== 7) reasignación =====
await pasar(r4, 70); await q(`select public.com_alarm_escalate_due()`);
await q(`update public.com_requests set assigned_approver_id = $2 where id = $1`, [r4, FR]);
const a4 = await alarma(r4); const s4 = await quienSuena(r4);
res('AN-18 si cambia el aprobador de una solicitud pendiente, el circuito vuelve a empezar por el nuevo titular (Franco → Gabriela → Wilfredo)',
  JSON.stringify(a4.chain) === JSON.stringify([FR, G, WI]) && JSON.stringify(s4) === '["franco"]' && (await q(`select count(*)::int n from public.com_alarm_events where alarm_id = $1 and kind = 'CIRCUITO_REINICIADO'`, [a4.id]))[0].n === 1, { chain: a4.chain, s4 });
await as(FR, `select public.com_alarm_attend($1, $2)::text`, [a4.id, a4.version]);

// ===== 8) titular = Gabriela / titular inactivo =====
await as(A, `select public.com_set_routing('SUCURSAL:MONTECASEROS', $1)::text`, [G]);
const r5 = await pedir(); const a5 = await alarma(r5);
res('AN-19 si la titular es Gabriela, no se repite: Gabriela → Wilfredo', JSON.stringify(a5.chain) === JSON.stringify([G, WI]), a5.chain);
await as(G, `select public.com_alarm_attend($1, $2)::text`, [a5.id, a5.version]);
await as(A, `select public.com_set_routing('SUCURSAL:MONTECASEROS', $1)::text`, [W]);
const r6 = await pedir();
await q(`select set_config('okd.sync', 'on', false)`); await q(`update public.profiles set status = 'DESHABILITADO' where id = $1`, [W]); await q(`select set_config('okd.sync', '', false)`);
const ch6 = (await q(`select public._com_alarm_chain(q) c from public.com_requests q where id = $1`, [r6]))[0].c;
res('AN-20 titular dado de baja (o sin permiso de aprobar) → el circuito empieza por Gabriela y sigue Wilfredo, sin repetir', JSON.stringify(ch6) === JSON.stringify([G, WI]), ch6);
await q(`select set_config('okd.sync', 'on', false)`); await q(`update public.profiles set status = 'ACTIVO' where id = $1`, [W]); await q(`select set_config('okd.sync', '', false)`);
const a6 = await alarma(r6); await as(W, `select public.com_alarm_attend($1, $2)::text`, [a6.id, a6.version]);

// ===== 9) nunca bloquea la solicitud =====
await q(`alter function public._com_alarm_text(public.com_requests) rename to _com_alarm_text_ok`);
await q(`create function public._com_alarm_text(q public.com_requests) returns text language plpgsql as $$ begin raise exception 'FALLA SIMULADA'; end $$`);
const r7 = await pedir().catch(e => ({ err: e.message }));
await q(`drop function public._com_alarm_text(public.com_requests)`); await q(`alter function public._com_alarm_text_ok(public.com_requests) rename to _com_alarm_text`);
res('AN-21 si la alarma falla, la solicitud SE GUARDA igual y el error queda en el registro', typeof r7 === 'string' && (await q(`select count(*)::int n from public.com_requests where id = $1`, [r7]))[0].n === 1 &&
  (await q(`select count(*)::int n from public.audit_log where action = 'COM_ALARMA_NUEVA_ERROR' and target_id = $1`, [r7]))[0].n === 1, r7);

// ===== 10) interruptor y alarmas de siempre =====
await q(`update public.com_settings set alarm_new_request = false where id = 'DEFAULT'`);
const r8 = await pedir();
res('AN-22 interruptor apagado → la solicitud se guarda sin alarma automática', !(await alarma(r8)), null);
const m8 = await as(C1, `select public.com_alarm_raise_request($1, 'urgente QA', 'op-man-2')::text`, [r8]); const a8 = await alarma(r8);
res('AN-23 la urgencia manual de siempre sigue igual (sin circuito: suena para su destinatario como hoy)', m8.ok && a8 && a8.chain === null && (await quienSuena(r8)).includes('titular'), { m8, s: await quienSuena(r8) });
await q(`update public.com_settings set alarm_new_request = true where id = 'DEFAULT'`);
const st = await q(`update public.com_settings set alarm_request_step_seconds = 5 where id = 'DEFAULT'`).then(() => 'aceptado', e => 'rechazado');
res('AN-24 el minuto por persona no puede bajarse a menos de 30 s ni pasar de 10 min (configuración protegida)', st === 'rechazado', st);
const perm = await as(C1, `select public._com_alarm_rotate_due()::text`);
res('AN-25 las funciones internas no se pueden llamar desde la app', !perm.ok, perm.err);

// ===== 11) reversión exacta =====
const rv = await q(readFileSync(REV, 'utf8')).then(() => ({ ok: true }), e => ({ ok: false, err: e.message }));
const despues = await md5();
const dif = Object.keys(antes).filter(k => antes[k] !== despues[k]);
const trg = (await q(`select count(*)::int n from pg_trigger where tgname like 'com_requests_alarm_%'`))[0].n;
const r9 = await pedir();
res('AN-26 reversión: todas las funciones quedan IDÉNTICAS a las de antes (md5), sin disparadores, y las solicitudes siguen funcionando', rv.ok && dif.length === 0 && trg === 0 && !(await alarma(r9)), { rv, dif, trg });
const re = await q(readFileSync(MIG, 'utf8')).then(() => ({ ok: true }), e => ({ ok: false, err: e.message }));
res('AN-27 se puede volver a aplicar después de revertir', re.ok, re);

const ok = R.filter(r => r[1] === 'PASS').length;
writeFileSync('QA/alarma_nueva/RESULTADO_PRUEBA_SERVIDOR.md', `# Alarma de nueva solicitud en circuito · prueba de servidor local\n\n${ok}/${R.length} PASS\n\n| Prueba | Resultado | Detalle |\n|---|---|---|\n` + R.map(r => `| ${r[0]} | ${r[1]} | ${r[2].replaceAll('|', '/').slice(0, 300)} |`).join('\n') + '\n');
console.log(`\nRESULTADO ${ok}/${R.length}`);
await B.fin();
