// SOLO PRUEBAS LOCALES · PRE-APROBACIONES E-CHEQ V2 sobre la base local (módulo comercial real) + V1 + V2. Datos FICTICIOS.
// Uso: node QA/preaprobaciones/prueba_servidor_v2.mjs
import { base } from '../un_clic/base.mjs';
import pg from '../tooling/node_modules/pg/lib/index.js';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const PORT = 55447;
const B = await base({ dir: '/tmp/okd-pa2', port: PORT, aplicar: ['propuestas/preaprobaciones/20261211_preaprobaciones_echeq.sql', 'propuestas/preaprobaciones/20261212_preaprobaciones_echeq_v2.sql'] });
process.on('unhandledRejection', async e => { console.error('ERROR:', e && e.stack || e); try { await B.fin(); } catch { } process.exit(2); });
const q = async (s, a = [], cl = B.c) => (await cl.query(s, a)).rows;
const A = 'e0000000-0000-0000-0000-00000000000a', SUP = 'e0000000-0000-0000-0000-000000000005', OP = 'e0000000-0000-0000-0000-000000000006', TR = 'e0000000-0000-0000-0000-000000000007',
      C1 = 'c0000000-0000-0000-0000-0000000000c1', W = 'c0000000-0000-0000-0000-0000000000a1';
async function as(u, sql, args = [], cl = B.c) {
  await q('begin', [], cl); try { await q(`select tst.u($1::uuid)`, [u], cl); await q('set local role authenticated', [], cl); const r = await q(sql, args, cl); await q('commit', [], cl); return { ok: true, v: r[0] && Object.values(r[0])[0] }; }
  catch (e) { await q('rollback', [], cl); return { ok: false, err: e.message }; } }
const R = []; const res = (n, ok, d) => { R.push([n, ok ? 'PASS' : 'FAIL', JSON.stringify(d).slice(0, 900)]); console.log('..', n, '|', ok ? 'PASS' : 'FAIL', '|', R.at(-1)[2].slice(0, 500)); };
const hoy = (await q(`select (now() at time zone 'America/Argentina/Mendoza')::date::text d`))[0].d;
const dd = n => new Date(Date.parse(hoy + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const CORTE = dd(-20);
await q(`update public.com_settings set echeq_v2_cutover = $1, cheq_max_days = 90 where id = 'DEFAULT'`, [CORTE]);   // 90 días = producción

// usuarios (Comercial con sucursal → aprobador W)
await q(`insert into auth.users(id, email) values ($1, 'com.mc@t'), ($2, 'wguzman@t') on conflict do nothing`, [C1, W]);
await q(`select set_config('okd.sync', 'on', false)`);
await q(`insert into public.profiles(id, full_name, email, role, status) values ($1, 'Comercial Montecaseros', 'com.mc@t', 'COMERCIAL', 'ACTIVO'), ($2, 'Wilfredo Guzmán', 'wguzman@t', 'SOLO_LECTURA', 'ACTIVO') on conflict (id) do nothing`, [C1, W]);
await q(`insert into public.user_permission_overrides(user_id, permission_code, granted, set_by, reason) values ($1, 'com.approve', true, $2, 'Gerencia') on conflict do nothing`, [W, A]);
await q(`select set_config('okd.sync', '', false)`);
await as(A, `select public.com_set_routing('SUCURSAL:MONTECASEROS', $1)::text`, [W]); await as(A, `select public.com_set_assignment($1, 'SUCURSAL', 'MONTECASEROS', null)::text`, [C1]);
// padrón ficticio con CUIT válidos (dígito verificador calculado)
const cuitOk = base10 => { const w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; let s = 0; for (let i = 0; i < 10; i++) s += +base10[i] * w[i]; let v = 11 - s % 11; if (v === 11) v = 0; if (v === 10) return null; return base10 + v; };
const nuevoCuit = (() => { let n = 3071234000; return () => { let c; do { c = cuitOk(String(n++)); } while (!c); return c; }; })();
const NOMBRES = ['TITULAR CUENTA A SAS', 'TITULAR CUENTA B', 'PROMEDIO QUINIENTOS SA', 'SUSPENDIDA SA', 'VENCIDA SA', 'SIN VALORES SA', 'INTERMEDIA SA', 'HISTORICA SA', 'HISTORICA POST CORTE SA', 'RECHAZADO SA', 'MARGEN CERO SA', 'CONCURRENTE SA'];
const padron = NOMBRES.map((n, i) => { const c = nuevoCuit(); return { _row: i + 2, erp_id: String(7000 + i), razon_social: n, nombre: null, doc_type: 'CUIT', doc_number: c }; });
padron.push({ _row: 90, erp_id: '91060', razon_social: 'CLIENTE DNI QA', nombre: 'COMERCIO QA', doc_type: 'DNI', doc_number: '11111111' },
  { _row: 91, erp_id: '91004', razon_social: 'CUENTA A QA', nombre: 'CUENTA A QA', doc_type: 'CUIT', doc_number: '30712345671' },
  { _row: 92, erp_id: '91077', razon_social: 'CUENTA B QA', nombre: 'COMERCIO B QA', doc_type: 'CUIT', doc_number: '27222222228' });
const imp = await as(A, `select public.com_import_clients('padron_qa.xlsx', 'sha-qa2', $1::jsonb)::text`, [JSON.stringify(padron)]);
if (!imp.ok) console.log('padrón', imp.err);
const cid = async n => (await q(`select id from public.com_clients where razon_social = $1`, [n]))[0].id;
const ccuit = async n => (await q(`select cuit from public.com_clients where razon_social = $1`, [n]))[0].cuit;
const TERCERO = nuevoCuit();
const st = async (u, n) => { const r = await as(u, `select public.com_echeq_status($1)::text`, [await cid(n)]); return r.ok ? JSON.parse(r.v) : r; };
const det = async (u, n) => { const r = await as(u, `select public.com_echeq_detail($1)::text`, [await cid(n)]); return r.ok ? JSON.parse(r.v) : r; };
const importar = async (rows, confirm = true) => { const r = await as(A, `select public.com_echeq_import('v.xlsx', 'sha', $1::jsonb, '{}'::jsonb, $2)::text`, [JSON.stringify(rows), confirm]); return r.ok ? JSON.parse(r.v) : r; };
let k = 0; const ch = (n, fecha, monto, extra = {}) => ({ fila: ++k + 1, client_name: n, receipt_no: 'REC QA ' + k, receipt_date: fecha, cheque_no: String(1000 + k), bank: 'BANCO QA', amount: monto, ...extra });
// autorización REAL (Comercial solicita, Gerencia aprueba) con fecha efectiva movida al día indicado
let op = 0; async function autorizar(n, dia) {
  const r = await as(C1, `select public.com_create_request('ECHEQ', $1, $2, $3::jsonb, null, $4)::text`, [await cid(n), 'PED-' + (++op), JSON.stringify({ amount: 100000, due_date: dd(30), issuer_cuit: await ccuit(n) }), 'op-' + op]);
  if (!r.ok) throw new Error('solicitud: ' + r.err); const id = JSON.parse(r.v).id; const d = await as(W, `select public.com_decide($1, 1, 'APROBAR', null, null)::text`, [id]); if (!d.ok) throw new Error('decisión: ' + d.err);
  await q(`update public.com_requests set decided_at = ($2::date + time '12:00') at time zone 'America/Argentina/Mendoza' where id = $1`, [id, dia]); return id; }
const usar = async (n, monto, cuit, opid, u = C1, due = dd(30), cl = B.c) => { const r = await as(u, `select public.com_echeq_use($1, 'PED-USO', $2::jsonb, $3)::text`, [await cid(n), JSON.stringify({ amount: monto, due_date: due, issuer_cuit: cuit }), opid], cl); return r.ok ? JSON.parse(r.v) : r; };

// ===== 1) promedio $500.000, margen 20 % → máximo $600.000 =====
await autorizar('PROMEDIO QUINIENTOS SA', dd(-10));
await importar([ch('PROMEDIO QUINIENTOS SA', dd(-5), 400000), ch('PROMEDIO QUINIENTOS SA', dd(-30), 500000), ch('PROMEDIO QUINIENTOS SA', dd(-59), 600000), ch('PROMEDIO QUINIENTOS SA', dd(-60), 9000000)]);
const p = await st(C1, 'PROMEDIO QUINIENTOS SA'), pc = await ccuit('PROMEDIO QUINIENTOS SA');
const u480 = await usar('PROMEDIO QUINIENTOS SA', 480000, pc, 'u1'), u580 = await usar('PROMEDIO QUINIENTOS SA', 580000, pc, 'u2'), u600 = await usar('PROMEDIO QUINIENTOS SA', 600000, pc, 'u3'), u601 = await usar('PROMEDIO QUINIENTOS SA', 600000.01, pc, 'u4');
res('PV-01 promedio $500.000 (3 E-CHEQ de la ventana; el de hace 60 días queda afuera), margen 20 % → máximo $600.000; recibe $480.000, $580.000 y $600.000 → ACEPTADO; $600.000,01 → SOLICITAR AUTORIZACIÓN',
  p.status === 'APROBADO' && +p.avg_60 === 500000 && p.n_60 === 3 && +p.max_allowed === 600000 && +p.margin_pct === 20 && u480.id && u580.id && u600.id && !u601.ok && /OVER_LIMIT/.test(u601.err), { p, u601: u601.err });
// ===== 2) tercero =====
const t100 = await usar('PROMEDIO QUINIENTOS SA', 100000, TERCERO, 'u5'), vacio = await usar('PROMEDIO QUINIENTOS SA', 100000, '', 'u6');
const apC = await as(C1, `select public.com_echeq_issuer_set($1, $2, true, 'x')::text`, [await cid('PROMEDIO QUINIENTOS SA'), TERCERO]);
const sinNota = await as(A, `select public.com_echeq_issuer_set($1, $2, true, '')::text`, [await cid('PROMEDIO QUINIENTOS SA'), TERCERO]);
const apA = await as(A, `select public.com_echeq_issuer_set($1, $2, true, 'Socio gerente, autorizado por Administración')::text`, [await cid('PROMEDIO QUINIENTOS SA'), TERCERO]);
const t100b = await usar('PROMEDIO QUINIENTOS SA', 100000, TERCERO, 'u7');
const dP = await det(C1, 'PROMEDIO QUINIENTOS SA');
res('PV-02 E-CHEQ de TERCERO por $100.000 → SOLICITAR AUTORIZACIÓN; sin CUIT de emisor tampoco se acepta (vacío ≠ «es del cliente»); solo Administración aprueba un CUIT (con motivo) y recién entonces se acepta',
  !t100.ok && /ISSUER_NOT_APPROVED/.test(t100.err) && !vacio.ok && /ISSUER_REQUIRED/.test(vacio.err) && !apC.ok && /FORBIDDEN/.test(apC.err) && !sinNota.ok && /NOTE_REQUIRED/.test(sinNota.err) && apA.ok && t100b.id
  && dP.cuits_aprobados.length === 2 && dP.cuits_aprobados.some(x => x.cuit === TERCERO && x.origen === 'ADMINISTRACION'), { t100: t100.err, vacio: vacio.err, cuits: dP.cuits_aprobados });
// ===== 3) suspendido, vencido, sin promedio =====
await autorizar('SUSPENDIDA SA', dd(-5)); await importar([ch('SUSPENDIDA SA', dd(-2), 300000)]);
await as(A, `select public.com_echeq_suspend($1, true, 'Cheque rechazado (QA)')::text`, [await cid('SUSPENDIDA SA')]);
const ss = await st(C1, 'SUSPENDIDA SA'), us = await usar('SUSPENDIDA SA', 1000, await ccuit('SUSPENDIDA SA'), 'u8');
await autorizar('VENCIDA SA', dd(-61)); await importar([ch('VENCIDA SA', dd(-1), 300000)]);
const sv = await st(C1, 'VENCIDA SA'), uv = await usar('VENCIDA SA', 1000, await ccuit('VENCIDA SA'), 'u9');
await autorizar('SIN VALORES SA', dd(-3)); const sn = await st(C1, 'SIN VALORES SA'), un = await usar('SIN VALORES SA', 1000, await ccuit('SIN VALORES SA'), 'u10');
res('PV-03 cliente SUSPENDIDO → CONSULTAR (no se acepta aunque tenga vigencia y promedio)', ss.status === 'SUSPENDIDO' && !us.ok && /SUSPENDIDA/.test(us.err), { ss: ss.status, us: us.err });
res('PV-04 cliente VENCIDO (autorización de hace 61 días; un E-CHEQ recibido ayer NO lo renueva) → CONSULTAR', sv.status === 'CONSULTAR' && sv.motivo === 'VENCIDO' && sv.valid_until === dd(-1) && sv.n_60 === 1 && !uv.ok && /venció/.test(uv.err), { sv, uv: uv.err });
res('PV-05 SIN PROMEDIO disponible (autorización vigente sin E-CHEQ en 60 días) → «Sin valores recibidos» → CONSULTAR', sn.status === 'CONSULTAR' && sn.motivo === 'SIN_VALORES' && sn.avg_60 === null && sn.max_allowed === null && sn.n_60 === 0 && !un.ok && /sin valores/.test(un.err), { sn, un: un.err });
// ===== 4) vigencia fija =====
await autorizar('INTERMEDIA SA', dd(-30)); await autorizar('INTERMEDIA SA', dd(-5)); await importar([ch('INTERMEDIA SA', dd(-1), 250000)]);
const si = await st(C1, 'INTERMEDIA SA'), di = await det(SUP, 'INTERMEDIA SA');
const ej = (await q(`select public._com_echeq_chain(array['2026-12-01','2026-12-15']::date[], '2027-01-30')::text a, public._com_echeq_chain(array['2026-12-01','2026-12-15']::date[], '2027-01-30') + 60 = '2027-01-30' b,
  '2027-01-31'::date - public._com_echeq_chain(array['2026-12-01','2026-12-15']::date[], '2027-01-31') > 60 c, public._com_echeq_chain(array['2026-12-01','2026-12-15','2027-02-05']::date[], '2027-02-10')::text d`))[0];
res('PV-06 AUTORIZACIÓN INTERMEDIA conserva el vencimiento (inicio hace 30 días, la de hace 5 no reinicia; E-CHEQ recibido tampoco); ejemplo del pedido: 01/12 → vence 30/01/2027, la del 15/12 lo mantiene, 31/01 CONSULTAR, una nueva autorización después del vencimiento inicia otro período',
  si.start_date === dd(-30) && si.valid_until === dd(30) && si.intermedias === 1 && si.start_origin === 'APP' && di.autorizaciones_periodo.length === 2 && di.autorizaciones_periodo[0].inicia === true && di.autorizaciones_periodo[1].inicia === false
  && ej.a === '2026-12-01' && ej.b && ej.c && ej.d === '2027-02-05', { si: [si.start_date, si.valid_until, si.intermedias], ej });
// ===== 5) históricos (sin autorización) y nueva importación =====
await importar([ch('HISTORICA SA', dd(-50), 200000), ch('HISTORICA SA', dd(-40), 400000), ch('HISTORICA POST CORTE SA', dd(-3), 300000)]);
const h1 = await st(C1, 'HISTORICA SA'), hp = await st(C1, 'HISTORICA POST CORTE SA');
const nueva = await importar([ch('HISTORICA SA', dd(-1), 600000), ch('PROMEDIO QUINIENTOS SA', dd(0), 1100000)]);
const h2 = await st(C1, 'HISTORICA SA'), p2 = await st(C1, 'PROMEDIO QUINIENTOS SA');
res('PV-07 cliente HISTÓRICO sin autorización: inicia con su primer E-CHEQ hasta la fecha de corte (hace 50 días → vence en 10); uno recibido después del corte NO inicia período (CONSULTAR)',
  h1.status === 'APROBADO' && h1.start_date === dd(-50) && h1.start_origin === 'CIANBOX' && h1.valid_until === dd(10) && hp.status === 'CONSULTAR' && hp.motivo === 'SIN_AUTORIZACION' && hp.n_60 === 1, { h1, hp });
res('PV-08 NUEVA IMPORTACIÓN actualiza el promedio SIN renovar la vigencia', +h2.avg_60 === 400000 && h2.n_60 === 3 && h2.start_date === dd(-50) && h2.valid_until === dd(10) && +p2.avg_60 === 650000 && p2.n_60 === 4 && p2.valid_until === p.valid_until && nueva.nuevos_antecedentes === 0,
  { h2: [h2.avg_60, h2.n_60, h2.valid_until], p2: [p2.avg_60, p2.n_60, p2.valid_until, p.valid_until] });
// ===== 6) rechazados / anulados y duplicados =====
const r1 = ch('RECHAZADO SA', dd(-4), 100000), r2 = ch('RECHAZADO SA', dd(-3), 300000);
await autorizar('RECHAZADO SA', dd(-6)); const dupImp = await importar([r1, r2, { ...r2, fila: 99 }, ch('RECHAZADO SA', dd(-2), 999999, { estado: 'Anulado' })]);
const ra = await st(C1, 'RECHAZADO SA');
const rej = await importar([{ ...r1, estado: 'Rechazado' }, r2]); const rb = await st(C1, 'RECHAZADO SA'), drb = await det(OP, 'RECHAZADO SA');
res('PV-09 promedio sin DUPLICADOS (el mismo cheque dos veces cuenta una), sin ANULADOS y, si un Excel posterior informa el cheque como RECHAZADO, deja de contar (solo cambia su estado)',
  dupImp.duplicados_archivo === 1 && +ra.avg_60 === 200000 && ra.n_60 === 2 && rej.estado_actualizado === 1 && +rb.avg_60 === 300000 && rb.n_60 === 1 && drb.valores.filter(v => !v.cuenta).length === 2,
  { ra: [ra.avg_60, ra.n_60], rb: [rb.avg_60, rb.n_60], rej: rej.estado_actualizado });
// ===== 7) margen =====
await autorizar('MARGEN CERO SA', dd(-2)); await importar([ch('MARGEN CERO SA', dd(-1), 500000)]);
const use0 = await usar('MARGEN CERO SA', 550000, await ccuit('MARGEN CERO SA'), 'u11');   // con 20 %: aceptado (máx 600.000)
const mC = await as(C1, `select public.com_echeq_set_margin(0)::text`), mBad = await as(A, `select public.com_echeq_set_margin(-1)::text`), m0 = await as(A, `select public.com_echeq_set_margin(0)::text`);
const s0 = await st(SUP, 'MARGEN CERO SA'), u0a = await usar('MARGEN CERO SA', 500000, await ccuit('MARGEN CERO SA'), 'u12'), u0b = await usar('MARGEN CERO SA', 500000.01, await ccuit('MARGEN CERO SA'), 'u13');
const hist = (await q(`select max_allowed::text m, margin_pct::text g from public.com_echeq_uses where op_id = 'u11'`))[0];
const aud = (await q(`select before->>'margen' a, after->>'margen' b, actor_id::text u from public.audit_log where action = 'ECHEQ_MARGEN' order by id desc limit 1`))[0];
await as(A, `select public.com_echeq_set_margin(20)::text`);
res('PV-10 MARGEN a 0 % → máximo IGUAL al promedio ($500.000 se acepta, $500.000,01 no); solo Administración; rango válido; queda en auditoría (usuario, anterior 20, nuevo 0); las operaciones históricas conservan su máximo',
  !mC.ok && /FORBIDDEN/.test(mC.err) && !mBad.ok && /BAD_MARGIN/.test(mBad.err) && m0.ok && +s0.max_allowed === 500000 && +s0.avg_60 === 500000 && u0a.id && !u0b.ok && /OVER_LIMIT/.test(u0b.err)
  && use0.id && hist.m === '600000.00' && hist.g === '20.00' && aud.a === '20.00' && aud.b === '0.00' && aud.u === A, { s0: s0.max_allowed, hist, aud });
// ===== 8) permisos =====
const L = async u => { const r = await as(u, `select public.com_echeq_list('', 'TODOS', 0, 25)::text`); return r.ok ? JSON.parse(r.v) : r; };
const lC = await L(C1), lO = await L(OP), lS = await L(SUP), lA = await L(A), lT = await L(TR), dT = await det(TR, 'PROMEDIO QUINIENTOS SA'), dO = await det(OP, 'PROMEDIO QUINIENTOS SA');
const opUse = await usar('PROMEDIO QUINIENTOS SA', 1000, pc, 'u14', OP), opMar = await as(OP, `select public.com_echeq_set_margin(5)::text`), opImp = await as(OP, `select public.com_echeq_import('x','s','[]'::jsonb,'{}'::jsonb,true)::text`);
res('PV-11 COMERCIAL, OPERARIO DE DEPÓSITO, SUPERVISOR DE DESPACHO y ADMINISTRADOR consultan listado, promedio, límite y valores', lC.total > 0 && lO.total === lC.total && lS.total === lC.total && lA.total === lC.total && +lO.margin_pct === 20 && lO.cheq_max_days === 90
  && dO.valores && dO.valores.length >= 3 && dO.max_allowed !== undefined, { lC: lC.total, lO: lO.total, lS: lS.total });
res('PV-12 TRANSPORTISTA → acceso DENEGADO; Operario no registra usos, no configura margen ni importa', !lT.ok && /FORBIDDEN/.test(lT.err) && !dT.ok && !opUse.ok && /FORBIDDEN/.test(opUse.err) && !opMar.ok && !opImp.ok, { lT: lT.err, dT: dT.err });
// ===== 9) concurrencia (dos conexiones a la vez) =====
const c2 = new pg.Client({ host: '127.0.0.1', port: PORT, user: 'postgres', password: 'x', database: 'postgres' }); await c2.connect();
await autorizar('CONCURRENTE SA', dd(-1)); await importar([ch('CONCURRENTE SA', dd(-1), 200000)]);
const cc = await ccuit('CONCURRENTE SA');
const [ua, ub] = await Promise.all([usar('CONCURRENTE SA', 1000, cc, 'mismo-op', C1, dd(30), B.c), usar('CONCURRENTE SA', 1000, cc, 'mismo-op', C1, dd(30), c2)]);
const nUse = (await q(`select count(*)::int n from public.com_echeq_uses where op_id = 'mismo-op'`))[0].n;
const [ma, mb] = await Promise.all([as(A, `select public.com_echeq_set_margin(15)::text`, [], B.c), as(A, `select public.com_echeq_set_margin(25)::text`, [], c2)]);
const nMar = (await q(`select count(*)::int n from public.audit_log where action = 'ECHEQ_MARGEN' and (after->>'margen')::numeric in (15, 25)`))[0].n;
const rowsSim = [ch('CONCURRENTE SA', dd(-2), 111111), ch('CONCURRENTE SA', dd(-3), 222222)];
const [ia, ib] = await Promise.all([as(A, `select public.com_echeq_import('s.xlsx','s',$1::jsonb,'{}'::jsonb,true)::text`, [JSON.stringify(rowsSim)], B.c), as(A, `select public.com_echeq_import('s.xlsx','s',$1::jsonb,'{}'::jsonb,true)::text`, [JSON.stringify(rowsSim)], c2)]);
const nRec = (await q(`select count(*)::int n from public.com_echeq_receipts r join public.com_clients c on c.id = r.client_id where c.razon_social = 'CONCURRENTE SA'`))[0].n;
await c2.end(); await as(A, `select public.com_echeq_set_margin(20)::text`);
res('PV-13 SIMULTÁNEAS: el mismo uso enviado dos veces a la vez queda UNA vez; dos cambios de margen a la vez quedan ambos auditados en orden; dos importaciones del mismo Excel a la vez no duplican',
  ua.id && ub.id && ua.id === ub.id && nUse === 1 && ma.ok && mb.ok && nMar === 2 && ia.ok && ib.ok && nRec === 3, { ua, ub, nUse, nMar, nRec });
// ===== 10) solicitud directa con el circuito existente =====
const nota = 'Pre-aprobación E-CHEQ · promedio $ 500.000,00 (3 E-CHEQ) · máximo $ 600.000,00 (+20 %) · motivo: excede el límite por $ 0,01';
const sol = await as(C1, `select public.com_create_request('ECHEQ', $1, 'PED-LIM', $2::jsonb, $3, 'op-sol')::text`, [await cid('PROMEDIO QUINIENTOS SA'), JSON.stringify({ amount: 600000.01, due_date: dd(90), issuer_cuit: pc }), nota]);
const sol91 = await as(C1, `select public.com_create_request('ECHEQ', $1, 'PED-91', $2::jsonb, 'x', 'op-sol91')::text`, [await cid('PROMEDIO QUINIENTOS SA'), JSON.stringify({ amount: 1000, due_date: dd(91), issuer_cuit: pc })]);
const rq = sol.ok ? (await q(`select status, notes, assigned_approver_id::text a from public.com_requests where id = $1`, [JSON.parse(sol.v).id]))[0] : {};
const notif = sol.ok ? (await q(`select count(*)::int n from public.com_notifications where request_id = $1`, [JSON.parse(sol.v).id]))[0].n : 0;
res('PV-14 SOLICITAR AUTORIZACIÓN usa el circuito comercial EXISTENTE (aprobador, aviso, historial) con promedio, máximo y motivo precargados; el plazo máximo de 90 días se mantiene',
  sol.ok && rq.status === 'PENDIENTE' && rq.notes === nota && rq.a === W && notif >= 1 && !sol91.ok && /BAD_DUE_DATE/.test(sol91.err), { rq, notif, sol91: sol91.err });
// ===== 11) compatibilidad con la app V1 =====
const v1 = await st(C1, 'INTERMEDIA SA'), v1u = await as(C1, `select public.com_echeq_use($1, 'x', $2::jsonb, 'v1-form')::text`, [await cid('INTERMEDIA SA'), JSON.stringify({ amount: 1000, due_date: dd(10), issuer_name: '', issuer_cuit: '' })]);
const v1c = await as(A, `select public.com_echeq_client($1)::text`, [await cid('INTERMEDIA SA')]);
res('PV-15 COMPATIBILIDAD con la app V1 publicada: mismas funciones y claves (estado, último antecedente = inicio, origen, días, vigencia); el formulario V1 sin emisor recibe un rechazo explicado (no se acepta un tercero por omisión)',
  ['status', 'last_date', 'origin', 'days', 'valid_until', 'erp_id', 'razon_social'].every(k2 => k2 in v1) && v1.last_date === v1.start_date && !v1u.ok && /ISSUER_REQUIRED/.test(v1u.err) && v1c.ok, { v1: Object.keys(v1), v1u: v1u.err });
// ===== 12) consultar no escribe =====
const foto = async () => JSON.stringify(await q(`select (select count(*) from public.com_echeq_receipts) a, (select count(*) from public.com_echeq_uses) b, (select count(*) from public.audit_log) c`));
const f0 = await foto(); for (let i = 0; i < 4; i++) { await L(OP); await det(C1, 'HISTORICA SA'); await st(SUP, 'VENCIDA SA'); }
res('PV-16 consultar listado, ficha y estado (todos los roles) no escribe nada (sin escrituras diarias ni por consulta)', f0 === await foto(), {});
// ===== 14) cliente con DNI (sin CUIT): se acepta el CUIT de persona que contiene su DNI =====
await autorizar('CLIENTE DNI QA', dd(-3)).catch(e => console.log('aut clienteDniQA', e.message));
await importar([ch('CLIENTE DNI QA', dd(-2), 150000)]);
const dniOk = cuitOk('2011111111'), dniOtro = cuitOk('2011111112'), dni27 = cuitOk('2711111111');
const g1 = await usar('CLIENTE DNI QA', 100000, dniOk, 'dni-1'), g2 = await usar('CLIENTE DNI QA', 100000, dniOtro, 'dni-2'), g3 = await usar('CLIENTE DNI QA', 100000, '3011111111' + '0', 'dni-3');
const dR = await det(C1, 'CLIENTE DNI QA');
res('PV-18 cliente con DNI y sin CUIT (CLIENTE DNI QA): se acepta el CUIT de persona con su DNI (20-11111111-x); otro DNI o un CUIT de empresa no; la ficha lo muestra', g1.id && !g2.ok && /ISSUER_NOT_APPROVED/.test(g2.err) && !g3.ok && dR.cuits_aprobados.some(c => c.dni === '11111111' && c.origen === 'DNI') && !!dni27,
  { g1, g2: g2.err, g3: g3.err, cuits: dR.cuits_aprobados });
// ===== 15) cuentas vinculadas: script de DATOS real (CUENTA A QA ↔ CUENTA B QA) =====
await q(`insert into auth.users(id, email) values ('e0000000-0000-0000-0000-000000009999', 'adm@t') on conflict do nothing`);
await q(`select set_config('okd.sync', 'on', false)`); await q(`insert into public.profiles(id, full_name, email, role, status) values ('e0000000-0000-0000-0000-000000009999', 'Administrador', 'adm@t', 'ADMIN', 'ACTIVO') on conflict (id) do nothing`); await q(`select set_config('okd.sync', '', false)`);
await autorizar('CUENTA B QA', dd(-8));
await importar([ch('CUENTA A QA', dd(-24), 256186.09), ch('CUENTA A QA', dd(-9), 224436.6), ch('CUENTA A QA', dd(-1), 193952)]);
const antesD = await st(C1, 'CUENTA B QA'), antesC = await st(C1, 'CUENTA A QA'), antesU = await usar('CUENTA A QA', 100000, '27222222228', 'cel-1');
const linkC = await as(C1, `select public.com_echeq_link($1, '91077', true, 'x')::text`, [await cid('CUENTA A QA')]);
const datosLink = await q(readFileSync('QA/preaprobaciones/vinculo_ficticio.sql', 'utf8')).then(() => true, e => e.message);
const datos2 = await q(readFileSync('QA/preaprobaciones/vinculo_ficticio.sql', 'utf8')).then(() => true, e => e.message);
const dD = await st(C1, 'CUENTA B QA'), dC = await st(C1, 'CUENTA A QA');
const uC = await usar('CUENTA A QA', 100000, '27222222228', 'cel-2'), uD = await usar('CUENTA B QA', 100000, '30712345671', 'cel-3'), uX = await usar('CUENTA A QA', 100000, TERCERO, 'cel-4');
const detD = await det(OP, 'CUENTA B QA'), audL = (await q(`select count(*)::int n from public.audit_log where action = 'ECHEQ_CUENTAS_VINCULADAS'`))[0].n;
res('PV-19 CUENTAS VINCULADAS (script de datos real): CUENTA B QA queda a cargo de CUENTA A QA → su CUIT se acepta en CUENTA A QA y el de CUENTA A QA en DELGADO; DELGADO pasa a APROBADO con el promedio compartido; cada cuenta conserva su vigencia; solo Administración vincula; el script es repetible',
  antesD.status === 'CONSULTAR' && antesD.motivo === 'SIN_VALORES' && !antesU.ok && !linkC.ok && /FORBIDDEN/.test(linkC.err) && datosLink === true && datos2 === true && audL === 1
  && dD.status === 'APROBADO' && dD.n_60 === 3 && dD.avg_60 === dC.avg_60 && dD.start_date === dd(-8) && dD.valid_until === dd(52) && dC.valid_until === antesC.valid_until
  && uC.id && uD.id && !uX.ok && detD.vinculadas.length === 1 && detD.valores.filter(v => v.cuenta_cliente === 'CUENTA A QA').length === 3 && detD.cuits_aprobados.some(c => c.cuit === '30712345671' && c.origen === 'CUENTA_VINCULADA'),
  { antesD: antesD.motivo, dD: [dD.status, dD.avg_60, dD.n_60, dD.valid_until], dC: [dC.avg_60, dC.valid_until, antesC.valid_until], datosLink, uX: uX.err });
// ===== 13) reversión a V1 y reaplicación =====
const md5 = async () => (await q(`select string_agg(md5(pg_get_functiondef(p.oid)), ',' order by p.proname) m from pg_proc p where p.proname in ('_com_echeq_states','com_echeq_list','com_echeq_use','com_echeq_import','com_echeq_history')`))[0].m;
const bk = (await q(`select string_agg(md5(def), ',' order by split_part(split_part(k, '.', 2), '(', 1)) m from public.com_echeq_v2_backup`))[0].m;
const rev = await q(readFileSync('propuestas/preaprobaciones/REVERTIR_20261212_preaprobaciones_echeq_v2.sql', 'utf8')).then(() => true, e => e.message);
const mRev = await md5(), datos = (await q(`select (select count(*) from public.com_echeq_issuers) i, (select count(*) from public.com_echeq_uses where issuer_cuit is not null) u`))[0];
const reap = await q(readFileSync('propuestas/preaprobaciones/20261212_preaprobaciones_echeq_v2.sql', 'utf8')).then(() => true, e => e.message);
const tras = await st(C1, 'INTERMEDIA SA');
res('PV-17 REVERSIÓN: vuelve EXACTAMENTE a las funciones de V1 (mismo md5), conserva CUIT aprobados, vínculos y usos; reaplicar V2 funciona igual', rev === true && mRev === bk && +datos.i === 1 && +datos.u >= 1 && reap === true && tras.start_date === dd(-30), { rev, reap, datos });
const pass = R.filter(r => r[1] === 'PASS').length;
console.log(`TOTAL ${pass} PASS / ${R.length - pass} FAIL · esperados 19 · hoy ${hoy}`);
mkdirSync('QA/results', { recursive: true }); writeFileSync('QA/results/preaprobaciones_v2_servidor.json', JSON.stringify({ hoy, corte: CORTE, R }, null, 1));
await B.fin();
