// SOLO PRUEBAS LOCALES · PRE-APROBACIONES E-CHEQ V1 sobre la base local (módulo comercial real) + la migración. Datos FICTICIOS salvo los
// nombres de clientes del Excel adjunto (listado_valores (17).xlsx), que se lee con el MISMO lector del navegador (SheetJS + parseValores).
// Uso: node QA/preaprobaciones/prueba_servidor.mjs [ruta del Excel]
import { base } from '../un_clic/base.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import vm from 'node:vm';
import { parseValores } from '../../src/online/echeq-preaprob.js';
vm.runInThisContext(readFileSync('public/legacy/xlsx.full.min.js', 'utf8')); const XLSX = globalThis.XLSX;
const EXCEL = process.argv[2] || '/tmp/echeq_in/v.xlsx';
const B = await base({ dir: '/tmp/okd-pa', port: 55447, aplicar: ['propuestas/preaprobaciones/20261211_preaprobaciones_echeq.sql'] });
process.on('unhandledRejection', async e => { console.error('ERROR:', e && e.stack || e); try { await B.fin(); } catch { } process.exit(2); });
const q = async (s, a = []) => (await B.c.query(s, a)).rows;
const A = 'e0000000-0000-0000-0000-00000000000a', SUP = 'e0000000-0000-0000-0000-000000000005', TR = 'e0000000-0000-0000-0000-000000000007',
      C1 = 'c0000000-0000-0000-0000-0000000000c1', W = 'c0000000-0000-0000-0000-0000000000a1';
// llamada con la sesión de un usuario (mismo mecanismo que las pruebas del módulo comercial)
async function as(u, sql, args = []) {
  await q('begin'); try { await q(`select tst.u($1::uuid)`, [u]); await q('set local role authenticated'); const r = await q(sql, args); await q('commit'); return { ok: true, v: r[0] && Object.values(r[0])[0] }; }
  catch (e) { await q('rollback'); return { ok: false, err: e.message }; } }
const R = []; const res = (n, ok, d) => { R.push([n, ok ? 'PASS' : 'FAIL', JSON.stringify(d).slice(0, 900)]); console.log('..', n, '|', ok ? 'PASS' : 'FAIL', '|', R.at(-1)[2].slice(0, 400)); };
const hoy = (await q(`select (now() at time zone 'America/Argentina/Mendoza')::date::text d`))[0].d;
const dmenos = n => new Date(Date.parse(hoy + 'T00:00:00Z') - n * 864e5).toISOString().slice(0, 10);
const dmas = n => new Date(Date.parse(hoy + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

// ── usuarios: Comercial (sucursal → aprobador W), Despacho (SUPERVISOR_DESPACHO = com.track), transportista sin permisos ──
await q(`insert into auth.users(id, email) values ($1, 'com.mc@t'), ($2, 'wguzman@t') on conflict do nothing`, [C1, W]);
await q(`select set_config('okd.sync', 'on', false)`);
await q(`insert into public.profiles(id, full_name, email, role, status) values ($1, 'Comercial Montecaseros', 'com.mc@t', 'COMERCIAL', 'ACTIVO'), ($2, 'Wilfredo Guzmán', 'wguzman@t', 'SOLO_LECTURA', 'ACTIVO') on conflict (id) do nothing`, [C1, W]);
await q(`insert into public.user_permission_overrides(user_id, permission_code, granted, set_by, reason) values ($1, 'com.approve', true, $2, 'Gerencia') on conflict do nothing`, [W, A]);
await q(`select set_config('okd.sync', '', false)`);
console.log('ruteo', (await as(A, `select public.com_set_routing('SUCURSAL:MONTECASEROS', $1)::text`, [W])).ok, 'asignación', (await as(A, `select public.com_set_assignment($1, 'SUCURSAL', 'MONTECASEROS', null)::text`, [C1])).ok);

// ── padrón FICTICIO (DNI inventados) con los nombres del Excel real + clientes de prueba ──
const wb = XLSX.read(readFileSync(EXCEL), { type: 'buffer' });
const P = parseValores(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null }));
const reales = [...new Set(P.echeq.map(x => x.client_name))];
const prueba = ['CLIENTE 59 DIAS SA', 'CLIENTE 60 DIAS SA', 'CLIENTE 61 DIAS SA', 'SIN ANTECEDENTES SRL', 'HISTORICO APROBADO SA', 'RECHAZADO SA', 'SUSPENDIDO SA', 'AMBAS FUENTES SA', 'MISMO DIA SA',
  'DUPLICADO SA', 'DUPLICADO SA', 'NUEVA AUTORIZACION SA', 'AUSENTE SA'];
const padron = [...reales, ...prueba].map((n, i) => ({ _row: i + 2, erp_id: String(9000 + i), razon_social: n, nombre: null, doc_type: 'DNI', doc_number: String(31000000 + i * 7919) }));
const imp = await as(A, `select public.com_import_clients('padron_qa.xlsx', 'sha-qa', $1::jsonb)::text`, [JSON.stringify(padron)]);
console.log('padrón', imp.ok ? imp.v.slice(0, 160) : imp.err);
const cid = async n => (await q(`select id from public.com_clients where razon_social = $1 order by erp_id limit 1`, [n]))[0].id;
const erp = async n => (await q(`select erp_id from public.com_clients where razon_social = $1 order by erp_id limit 1`, [n]))[0].erp_id;
const st = async (u, n) => { const r = await as(u, `select public.com_echeq_status($1)::text`, [await cid(n)]); return r.ok ? JSON.parse(r.v) : r; };
const importar = async (u, rows, confirm, file = 'x.xlsx') => { const r = await as(u, `select public.com_echeq_import($1, 'sha', $2::jsonb, '{}'::jsonb, $3)::text`, [file, JSON.stringify(rows), confirm]); return r.ok ? JSON.parse(r.v) : r; };
const fila = (n, fecha, rec, chq = '1', monto = 100000) => ({ fila: 2, client_name: n, receipt_no: rec, receipt_date: fecha, cheque_no: chq, bank: 'BANCO QA', amount: monto });

// ===== 1) Excel REAL: vista previa (no escribe) y confirmación =====
const cnt = async () => (await q(`select count(*)::int n from public.com_echeq_receipts`))[0].n;
const prev = await importar(A, P.echeq, false, 'listado_valores (17).xlsx');
const tras_prev = await cnt();
const conf = await importar(A, P.echeq, true, 'listado_valores (17).xlsx');
const cel = await st(A, 'CEL PHONE FIX S.A.S.');
res('PA-01 Excel REAL: 34 registros, 31 E-CHEQ, 3 físicos EXCLUIDOS (no se envían), fila de totales ignorada; vista previa sin escribir; 11 clientes con E-CHEQ identificados sin usar el CUIT del emisor (ROSALES y SMART VIP solo tienen cheques físicos); CEL PHONE FIX: último E-CHEQ 10/12/2026 → vigencia hasta 08/02/2027',
  P.registros === 34 && P.echeq.length === 31 && P.fisicos === 3 && P.descartados.length === 0 && prev.vista_previa === true && tras_prev === 0 && prev.validos === 31 && prev.clientes === 11
  && prev.clientes_identificados === 11 && prev.nuevos_antecedentes === 11 && prev.errores_identificacion.length === 0 && conf.vista_previa === false && await cnt() === 31
  && cel.last_date === '2026-12-10' && cel.valid_until === '2027-02-08' && cel.origin === 'CIANBOX' && cel.status === (hoy <= '2027-02-08' ? 'APROBADO' : 'CONSULTAR'),
  { P: { registros: P.registros, echeq: P.echeq.length, fisicos: P.fisicos }, prev: { ...prev, descartes: undefined }, cel });
const re = await importar(A, P.echeq, true, 'listado_valores (17).xlsx');
res('PA-02 importación REPETIDA del mismo Excel: 0 filas nuevas, 31 ya importadas, sin duplicados ni cambios', re.a_guardar === 0 && re.ya_importados === 31 && await cnt() === 31 && re.nuevos_antecedentes === 0 && re.antecedentes_actualizados === 0, re);

// ===== 2) vigencia: 59 / 60 / 61 días, sin antecedentes =====
await importar(A, [fila('CLIENTE 59 DIAS SA', dmenos(59), 'REC QA-59'), fila('CLIENTE 60 DIAS SA', dmenos(60), 'REC QA-60'), fila('CLIENTE 61 DIAS SA', dmenos(61), 'REC QA-61')], true);
const s59 = await st(C1, 'CLIENTE 59 DIAS SA'), s60 = await st(C1, 'CLIENTE 60 DIAS SA'), s61 = await st(C1, 'CLIENTE 61 DIAS SA'), s0 = await st(C1, 'SIN ANTECEDENTES SRL');
res('PA-03 antecedente de 59 días → APROBADO (vence mañana)', s59.status === 'APROBADO' && s59.days === 59 && s59.valid_until === dmas(1), s59);
res('PA-04 antecedente de 60 días → APROBADO (inclusive: vence hoy)', s60.status === 'APROBADO' && s60.days === 60 && s60.valid_until === hoy, s60);
res('PA-05 antecedente de 61 días → CONSULTAR', s61.status === 'CONSULTAR' && s61.days === 61 && s61.valid_until === dmenos(1), s61);
res('PA-06 cliente SIN antecedentes → CONSULTAR, sin fecha ni vencimiento', s0.status === 'CONSULTAR' && s0.last_date === null && s0.valid_until === null && s0.origin === null, s0);

// ===== 3) memoria de autorizaciones de la app (circuito REAL: Comercial solicita, Gerencia decide) =====
const solicitar = async (n, op) => { const r = await as(C1, `select public.com_create_request('ECHEQ', $1, $2, $3::jsonb, null, $4)::text`, [await cid(n), 'PED-' + op, JSON.stringify({ amount: 500000, due_date: dmas(20) }), op]); return r.ok ? JSON.parse(r.v) : r; };
const decidir = async (id, d) => as(W, `select public.com_decide($1, 1, $2, null, $3)::text`, [id, d, d === 'RECHAZAR' ? 'motivo QA' : null]);
const h = await solicitar('HISTORICO APROBADO SA', 'op-h'); const hd = await decidir(h.id, 'APROBAR');
await q(`update public.com_requests set decided_at = now() - interval '30 days' where id = $1`, [h.id]);   // aprobada hace 30 días (histórica)
const rj = await solicitar('RECHAZADO SA', 'op-r'); const rd = await decidir(rj.id, 'RECHAZAR');
const pend = await solicitar('SIN ANTECEDENTES SRL', 'op-p');   // queda PENDIENTE
const sh = await st(SUP, 'HISTORICO APROBADO SA'), sr = await st(SUP, 'RECHAZADO SA'), sp = await st(SUP, 'SIN ANTECEDENTES SRL');
res('PA-07 autorización HISTÓRICA aprobada (hace 30 días) → APROBADO, origen app, con número de solicitud y quién autorizó', hd.ok && sh.status === 'APROBADO' && sh.origin === 'APP' && sh.days === 30 && sh.ap_number === h.number && /Wilfredo/.test(sh.ap_by || ''), { sh, hd });
res('PA-08 autorización RECHAZADA y otra PENDIENTE no cuentan → CONSULTAR', rd.ok && sr.status === 'CONSULTAR' && sr.last_date === null && sp.status === 'CONSULTAR' && sp.last_date === null, { sr, sp });
const nv = await solicitar('NUEVA AUTORIZACION SA', 'op-n'); const antes_nv = await st(C1, 'NUEVA AUTORIZACION SA'); const nvd = await decidir(nv.id, 'APROBAR'); const snv = await st(C1, 'NUEVA AUTORIZACION SA');
res('PA-09 NUEVA autorización aprobada por Administración: se incorpora sola (sin copiar tablas) → APROBADO desde hoy', antes_nv.status === 'CONSULTAR' && nvd.ok && snv.status === 'APROBADO' && snv.days === 0 && snv.valid_until === dmas(60) && snv.ap_number === nv.number, { antes_nv, snv });

// ===== 4) ambas fuentes =====
await importar(A, [fila('AMBAS FUENTES SA', dmenos(40), 'REC QA-AMB'), fila('MISMO DIA SA', hoy, 'REC QA-MD')], true);
const am = await solicitar('AMBAS FUENTES SA', 'op-am'); await decidir(am.id, 'APROBAR'); await q(`update public.com_requests set decided_at = now() - interval '10 days' where id = $1`, [am.id]);
const md = await solicitar('MISMO DIA SA', 'op-md'); await decidir(md.id, 'APROBAR');
const sam = await st(A, 'AMBAS FUENTES SA'), smd = await st(A, 'MISMO DIA SA');
res('PA-10 antecedentes de AMBAS fuentes: manda el más reciente (autorización de hace 10 días sobre E-CHEQ de hace 40) y, el mismo día, «Cianbox y autorización»',
  sam.status === 'APROBADO' && sam.days === 10 && sam.origin === 'APP' && sam.cb_date === dmenos(40) && sam.ap_date === dmenos(10) && smd.origin === 'AMBOS' && smd.days === 0, { sam, smd });

// ===== 5) fechas anteriores y ausencia =====
const old = await importar(A, [fila('CEL PHONE FIX S.A.S.', '2026-09-01', 'REC QA-VIEJO'), fila('CLIENTE 59 DIAS SA', dmenos(90), 'REC QA-59-VIEJO')], true);
const cel2 = await st(A, 'CEL PHONE FIX S.A.S.'), s59b = await st(A, 'CLIENTE 59 DIAS SA');
res('PA-11 Excel con fechas ANTERIORES: se guardan como historia pero NO bajan la fecha más reciente', old.sin_cambio_fecha_anterior === 2 && old.antecedentes_actualizados === 0 && cel2.last_date === '2026-12-10' && s59b.last_date === dmenos(59), { old: { ...old, descartes: undefined }, cel2: cel2.last_date });
await importar(A, [fila('AUSENTE SA', dmenos(5), 'REC QA-AUS')], true); await importar(A, [fila('CLIENTE 59 DIAS SA', dmenos(3), 'REC QA-59-NUEVO')], true);
const sau = await st(A, 'AUSENTE SA'), s59c = await st(A, 'CLIENTE 59 DIAS SA');
res('PA-12 el cliente que NO figura en el Excel siguiente conserva su antecedente (depositado o entregado no se pierde); una fecha nueva SÍ actualiza', sau.status === 'APROBADO' && sau.days === 5 && s59c.days === 3, { sau, s59c });

// ===== 6) clientes no identificados =====
const ni = await importar(A, [fila('DUPLICADO SA', dmenos(2), 'REC QA-DUP'), fila('CLIENTE QUE NO EXISTE', dmenos(2), 'REC QA-NOEX'), fila('', dmenos(2), 'REC QA-SINNOM'), fila('X SA', dmas(3), 'REC QA-FUT')], true);
const pendA = await as(A, `select public.com_echeq_pending()::text`), dupIds = (await q(`select id from public.com_clients where razon_social = 'DUPLICADO SA' order by erp_id`)).map(x => x.id);
const sdup = []; for (const i of dupIds) sdup.push(JSON.parse((await as(A, `select public.com_echeq_status($1)::text`, [i])).v));
const asg = await as(A, `select public.com_echeq_assign('DUPLICADO SA', $1)::text`, [dupIds[1]]);
const sdup2 = JSON.parse((await as(A, `select public.com_echeq_status($1)::text`, [dupIds[1]])).v);
const ni2 = await importar(A, [fila('DUPLICADO SA', dmenos(1), 'REC QA-DUP-2')], false);
res('PA-13 NO identificados: homónimo (2 clientes) y nombre inexistente quedan PENDIENTES (sin adivinar); sin cliente y fecha futura se DESCARTAN; Administración asigna y la próxima importación lo reconoce',
  ni.errores_identificacion.length === 2 && ni.errores_identificacion.some(x => x.motivo === 'AMBIGUO') && ni.errores_identificacion.some(x => x.motivo === 'SIN_COINCIDENCIA') && ni.descartados === 2
  && sdup.every(x => x.status === 'CONSULTAR') && JSON.parse(pendA.v).length === 2 && asg.ok && sdup2.status === 'APROBADO' && sdup2.days === 2 && ni2.errores_identificacion.length === 0 && ni2.clientes_identificados === 1,
  { ni: { ...ni, descartes: ni.descartes }, pend: pendA.v, sdup2 });

// ===== 7) suspensión =====
await importar(A, [fila('SUSPENDIDO SA', dmenos(5), 'REC QA-SUS')], true);
const sinMot = await as(A, `select public.com_echeq_suspend($1, true, '')::text`, [await cid('SUSPENDIDO SA')]);
const susC = await as(C1, `select public.com_echeq_suspend($1, true, 'x')::text`, [await cid('SUSPENDIDO SA')]);
const sus = await as(A, `select public.com_echeq_suspend($1, true, 'Cheque rechazado por el banco')::text`, [await cid('SUSPENDIDO SA')]);
await importar(A, [fila('SUSPENDIDO SA', hoy, 'REC QA-SUS-2')], true);
const ss = await st(A, 'SUSPENDIDO SA'), ssC = await st(C1, 'SUSPENDIDO SA');
const rest = await as(A, `select public.com_echeq_suspend($1, false, null)::text`, [await cid('SUSPENDIDO SA')]); const ss2 = await st(A, 'SUSPENDIDO SA');
const usoSus = ss.status === 'SUSPENDIDO';
res('PA-14 SUSPENDIDO manda sobre un antecedente vigente; una nueva importación NO lo levanta; motivo obligatorio; solo Administración; el motivo no se muestra a Comercial; restablecer vuelve a APROBADO; queda en el historial',
  !sinMot.ok && /REASON_REQUIRED/.test(sinMot.err) && !susC.ok && /FORBIDDEN/.test(susC.err) && sus.ok && usoSus && ss.susp_reason === 'Cheque rechazado por el banco' && ssC.status === 'SUSPENDIDO' && !('susp_reason' in ssC)
  && rest.ok && ss2.status === 'APROBADO' && ss2.days === 0 && (await q(`select count(*)::int n from public.audit_log where action in ('ECHEQ_SUSPENDIDA','ECHEQ_RESTABLECIDA')`))[0].n === 2, { sinMot: sinMot.err, susC: susC.err, ss, ssC, ss2 });

// ===== 8) uso de la pre-aprobación sin renovación =====
const t59 = await st(C1, 'CLIENTE 61 DIAS SA');   // CONSULTAR
const terms = { amount: 750000, due_date: dmas(15), issuer_name: 'EMISOR QA' };
const u1 = await as(C1, `select public.com_echeq_use($1, 'PED-USO', $2::jsonb, 'uso-1')::text`, [await cid('AUSENTE SA'), JSON.stringify(terms)]);
const u1b = await as(C1, `select public.com_echeq_use($1, 'PED-USO', $2::jsonb, 'uso-1')::text`, [await cid('AUSENTE SA'), JSON.stringify(terms)]);
const tras = await st(C1, 'AUSENTE SA');
const u2 = await as(C1, `select public.com_echeq_use($1, 'PED-X', $2::jsonb, 'uso-2')::text`, [await cid('CLIENTE 61 DIAS SA'), JSON.stringify(terms)]);
const u3 = await as(C1, `select public.com_echeq_use($1, 'PED-X', $2::jsonb, 'uso-3')::text`, [await cid('AUSENTE SA'), JSON.stringify({ ...terms, due_date: dmas(400) })]);
const u4 = await as(SUP, `select public.com_echeq_use($1, 'PED-X', $2::jsonb, 'uso-4')::text`, [await cid('AUSENTE SA'), JSON.stringify(terms)]);
const reqs = (await q(`select count(*)::int n from public.com_requests where client_id = $1`, [await cid('AUSENTE SA')]))[0].n;
res('PA-15 USO de la pre-aprobación: se registra (idempotente) SIN renovar el vencimiento ni crear antecedentes; con CONSULTAR se rechaza; se mantienen los controles de E-CHEQ (plazo máximo); solo Comercial',
  u1.ok && u1b.ok && JSON.parse(u1b.v).repeated === true && tras.days === 5 && tras.valid_until === dmas(55) && tras.origin === 'CIANBOX' && !u2.ok && /PREAPROBACION_NO_VIGENTE/.test(u2.err)
  && !u3.ok && /BAD_DUE_DATE/.test(u3.err) && !u4.ok && /FORBIDDEN/.test(u4.err) && reqs === 0 && (await q(`select count(*)::int n from public.com_echeq_uses`))[0].n === 1,
  { u1: u1.v, tras, u2: u2.err, u3: u3.err, u4: u4.err });

// ===== 9) consultar no renueva ni escribe =====
const foto = async () => JSON.stringify(await q(`select (select count(*) from public.com_echeq_receipts) a, (select count(*) from public.com_echeq_uses) b, (select count(*) from public.audit_log) c, (select count(*) from public.com_echeq_suspensions) d`));
const f0 = await foto(); for (let i = 0; i < 5; i++) { await st(C1, 'CLIENTE 59 DIAS SA'); await as(SUP, `select public.com_echeq_list('', 'TODOS', 0, 25)::text`); }
res('PA-16 consultar (estado y listado, Comercial y Despacho) no escribe nada ni renueva vigencias', f0 === await foto() && (await st(C1, 'CLIENTE 59 DIAS SA')).days === 3, { f0 });

// ===== 10) permisos =====
const L = async (u, a) => { const r = await as(u, `select public.com_echeq_list($1, $2, $3, $4)::text`, a); return r.ok ? JSON.parse(r.v) : r; };
const lA = await L(A, ['', 'TODOS', 0, 25]), lC = await L(C1, ['', 'TODOS', 0, 25]), lS = await L(SUP, ['', 'APROBADO', 0, 50]), lT = await L(TR, ['', 'TODOS', 0, 25]);
const cAus = await cid('AUSENTE SA'), blk = [];
for (const [u, sql, a] of [[C1, `select public.com_echeq_import('x', 's', '[]'::jsonb, '{}'::jsonb, false)::text`], [SUP, `select public.com_echeq_import('x', 's', '[]'::jsonb, '{}'::jsonb, true)::text`],
  [SUP, `select public.com_echeq_suspend($1, true, 'x')::text`, [cAus]], [C1, `select public.com_echeq_client($1)::text`, [cAus]], [SUP, `select public.com_echeq_pending()::text`],
  [C1, `select public.com_echeq_assign('X', $1)::text`, [cAus]], [SUP, `select public.com_echeq_history(0, 25)::text`], [TR, `select public.com_echeq_status($1)::text`, [cAus]]]) blk.push(await as(u, sql, a));
res('PA-17 ACCESO: Administrador General, Comercial y Despacho consultan; un usuario sin permisos (transportista) NO; Comercial/Despacho no ven pendientes ni motivos',
  lA.total > 0 && lC.total === lA.total && lS.items.every(x => x.status === 'APROBADO') && !lT.ok && /FORBIDDEN/.test(lT.err) && lA.pendientes >= 1 && lC.pendientes === null && lC.items.every(x => !('susp_reason' in x)), { lA: lA.total, lC: lC.total, lS: lS.total, lT: lT.err });
res('PA-18 BLOQUEO de modificaciones: Comercial y Despacho NO importan, suspenden, asignan ni ven antecedentes/historial (servidor)', blk.every(r => !r.ok && /FORBIDDEN/.test(r.err)), blk.map(r => (r.err || '').slice(0, 40)));
const cli = await as(A, `select public.com_echeq_client($1)::text`, [await cid('AMBAS FUENTES SA')]), his = await as(A, `select public.com_echeq_history(0, 25)::text`);
const cj = JSON.parse(cli.v), hj = JSON.parse(his.v);
res('PA-19 Administración: antecedentes del cliente (E-CHEQ de Cianbox, autorizaciones con número y autorizante, usos, suspensiones) e historial de modificaciones',
  cj.cianbox.length === 1 && cj.autorizaciones.length === 1 && /Wilfredo/.test(cj.autorizaciones[0].autorizo) && hj.some(x => x.accion === 'ECHEQ_IMPORTACION') && hj.some(x => x.accion === 'ECHEQ_SUSPENDIDA') && hj.some(x => x.accion === 'ECHEQ_CLIENTE_ASIGNADO'), { cli: cli.v.slice(0, 300), n: hj.length });
// ===== 11) búsqueda, filtro y paginación =====
const b1 = await L(C1, ['cel phone', 'TODOS', 0, 25]), b2 = await L(C1, [await erp('GOLOSO SA'), 'TODOS', 0, 25]), b3 = await L(C1, ['3100', 'TODOS', 0, 25]);
const p1 = await L(A, ['', 'TODOS', 0, 5]), p2 = await L(A, ['', 'TODOS', 5, 5]), fc = await L(A, ['', 'CONSULTAR', 0, 50]), fs = await L(A, ['', 'SUSPENDIDO', 0, 50]);
res('PA-20 buscador por nombre, código de cliente y documento; filtros por estado; paginación sin repetir; los más recientes primero',
  b1.total === 1 && b1.items[0].razon_social === 'CEL PHONE FIX S.A.S.' && b2.total === 1 && b2.items[0].razon_social === 'GOLOSO SA' && b3.total >= 1 && p1.items.length === 5 && p2.items.length === 5
  && !p1.items.some(x => p2.items.some(y => y.id === x.id)) && p1.items[0].days <= p1.items[4].days && fc.items.every(x => x.status === 'CONSULTAR') && fs.total === 0,
  { b1: b1.total, b2: b2.items.map(x => x.razon_social), b3: b3.total, p1: p1.items.map(x => x.days), fc: fc.total });
// ===== 12) reversión y reaplicación =====
const rev = await q(readFileSync('propuestas/preaprobaciones/REVERTIR_20261211_preaprobaciones_echeq.sql', 'utf8')).then(() => true, e => e.message);
const dat = (await q(`select count(*)::int n from public.com_echeq_receipts`))[0].n;
const sinFn = (await q(`select to_regprocedure('public.com_echeq_list(text,text,int,int)') is null x`))[0].x;
const reap = await q(readFileSync('propuestas/preaprobaciones/20261211_preaprobaciones_echeq.sql', 'utf8')).then(() => true, e => e.message);
const tras_reap = await st(A, 'CEL PHONE FIX S.A.S.');
res('PA-21 reversión: quita las funciones y CONSERVA los datos; reaplicar vuelve a funcionar igual', rev === true && sinFn && dat > 0 && reap === true && tras_reap.last_date === '2026-12-10', { rev, dat, reap });
const pass = R.filter(r => r[1] === 'PASS').length;
console.log(`TOTAL ${pass} PASS / ${R.length - pass} FAIL · esperados 21 · hoy ${hoy}`);
mkdirSync('QA/results', { recursive: true }); writeFileSync('QA/results/preaprobaciones_servidor.json', JSON.stringify({ hoy, R }, null, 1));
await B.fin();
