// SOLO PRUEBAS LOCALES · 09 V4 «tope por saldo de cuenta corriente» sobre la base IDÉNTICA a producción (03 a 07) + 08 + 09. Datos FICTICIOS.
// Ejecuta de verdad las funciones del servidor (noc_sheet_floors, noc_check_publication) con conexiones reales de PostgreSQL.
// Uso: node QA/regla_cc/prueba_tope.mjs [sin|con]   (sin = producción 03 a 07: debe FALLAR; con = + 08 + 09, interruptores encendidos)
import { base } from '../un_clic/base.mjs';
import pg from '../tooling/node_modules/pg/lib/index.js';
const MODO = process.argv[2] || 'con';
const M = ['03_publicar_en_un_clic_piso', '04_piso_carga_fallida_financiacion_aprobada', '05_marca_cobrada_manda', '06_marca_cobrada_pedido_mixto', '07_cobranza_por_concepto']
  .concat(MODO === 'con' ? ['08_regla_cc_supera_factura', '09_tope_saldo_a_favor'] : []).map(f => `propuestas/noc_saldo/${f}.sql`).concat(MODO === 'con' ? ['QA/regla_cc/activar_flags.sql'] : []);
const PORT = 55447;
const B = await base({ dir: '/tmp/okd-tope', port: PORT, aplicar: M });
const falla = async e => { console.error('ERROR:', e && e.stack || e); try { await B.fin(); } catch { } process.exit(2); };
process.on('unhandledRejection', falla); process.on('uncaughtException', falla);
const q = async (s, a = []) => (await B.c.query(s, a)).rows;
const lit = x => x == null ? 'null' : "'" + String(x).replace(/'/g, "''") + "'";
const OP = 'e0000000-0000-0000-0000-000000000005';
await q(`create schema if not exists tst;
create or replace function tst.u(p uuid) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', p::text, true); perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'iat', extract(epoch from now())::bigint + 60)::text, true); end $$;
create or replace function tst.hf(u uuid, q text) returns text language plpgsql as $f$ declare o text; begin perform tst.u(u); set local role authenticated; begin execute q into o; exception when others then o := 'ERR ' || sqlerrm; end; reset role; return o; end $f$;
grant usage on schema tst to public; grant execute on all functions in schema tst to public;`);
const hf = async sql => (await q(`select tst.hf($1::uuid, $2) r`, [OP, sql]))[0].r;
const J = async sql => { const r = await hf(sql); if (r == null) return null; if (r.startsWith('ERR')) return { ERR: r }; return JSON.parse(r); };
const R = []; const res = (n, ok, d) => { R.push([n, ok ? 'PASS' : 'FAIL']); console.log('..', n, '|', ok ? 'PASS' : 'FAIL', '|', String(JSON.stringify(d === undefined ? null : d)).slice(0, 900)); };
const ck = c => c.replace(/[\s\[\]-]/g, '').toUpperCase();
const ars = v => v == null ? 'sin dato' : '$' + Number(v).toLocaleString('es-AR', { minimumFractionDigits: 2 });
const flag = (k, v) => MODO !== 'con' ? null : q(`update public.okd_feature_flags set enabled = $2 where key = $1`, [k, v]);
await q(`set session_replication_role = replica`);
const ing = async (k, at) => (await q(`insert into public.com_ingests(kind, content_hash, file_name, loaded_at, by_user, at, status) values ($1, 'qa-' || $1 || clock_timestamp(), 'x.xlsx', $3::timestamptz, $2, now(), 'OK') returning id`, [k, OP, at]))[0].id;
const SC0 = await ing('SC', '2026-12-07 19:08:54+00');
const IMP = (await q(`insert into public.noc_order_imports(file_hash, imported_by) values (repeat('f', 64), $1) returning id`, [OP]))[0].id;
const doc = (cu, comp, imp, saldo, due = '2026-12-05', ingest = SC0) => q(`insert into public.com_sc_documents(doc_key, cuit, client_name, comp, comp_n, prefix, class, doc_date, due, amount, last_saldo, first_ingest_id, last_ingest_id, status)
  values ($1, $2, 'CLIENTE QA', $3, $4, $5, 'VENTA', '2026-11-25', $6, $7, $8, $9, $9, 'OK')`, [cu + '|' + ck(comp) + '|V' + due + '|' + comp, cu, comp, ck(comp), comp.slice(0, 3), due, imp, saldo, ingest]);
const indice = (o, invs) => q(`insert into public.noc_order_invoices(import_id, order_number, invoices) values ($1, $2, $3)`, [IMP, o, invs]);
// ── ESCENARIOS FICTICIOS: cada uno un cliente con sus comprobantes, créditos y cuenta corriente ────────────────────────────────────
let nc = 0, np = 50000; const CCS = {}, stops = [], rows = [], idx = {};
const cu = () => '2099400' + String(++nc).padStart(4, '0');
async function parada(nombre, { cliente = null, fac = [], env = null, cc, creditos = 0, cobrada = false, req = null, reqShip = null, otros = [] }) {
  const c = cliente || cu(), o = String(np += 2), os = env ? String(np + 1) : null;
  for (const [comp, imp, sal, due] of fac) await doc(c, comp, imp, sal, due || '2026-12-05');
  if (fac.length) await indice(o, [...new Set(fac.map(x => x[0]))]);
  if (env) { await doc(c, env[0], env[1], env[1]); await indice(os, [env[0]]); }
  if (creditos) await doc(c, 'REC [X] 0099-' + String(np).padStart(8, '0'), creditos, -creditos);   // movimiento contable a favor del cliente
  for (const [comp, imp, sal] of otros) await doc(c, comp, imp, sal);
  if (cc !== undefined) CCS[c] = cc;
  rows.push({ mainOrder: o, mainDoc: fac[0] && fac[0][0], shipOrder: os || '', shipDoc: env ? env[0] : '', hasShip: !!env, cobradoMain: cobrada ? 'Sí' : 'No', cobradoShip: 'No' });
  const merch = req != null ? req : (cobrada ? 0 : fac.reduce((t, x, i) => fac.findIndex(y => y[0] === x[0]) === i ? t + x[2] : t, 0));
  stops.push({ order_numbers: os ? [o, os] : [o], ship_order: os || undefined, client_key: c, merchandise_amount: merch, shipping_fee: reqShip != null ? reqShip : (env ? env[1] : 0) });
  idx[nombre] = stops.length - 1; return c;
}
const n = s => String(s).padStart(2, '0');
// Tabla obligatoria (mercadería $100.000 + envío $10.000) con datos CONSISTENTES: la diferencia con la CC está documentada como crédito
const TABLA = [['T-01', 110000, 0, 100000, 10000], ['T-02', 90000, 20000, 80000, 10000], ['T-03', 10000, 100000, 0, 10000], ['T-04', 5000, 105000, 0, 5000],
               ['T-05', 0, 110000, 0, 0], ['T-06', -20000, 130000, 0, 0], ['T-07', 150000, 0, 100000, 10000], ['T-08', null, 0, 100000, 10000]];
for (const [t, cc, cred] of TABLA) await parada(t, { fac: [[`FAC [A] 0040-000${t.slice(2)}001`, 100000, 100000]], env: [`NDP [X] 0040-000${t.slice(2)}002`, 10000], cc: cc == null ? undefined : cc, creditos: cred });
// Lucero 07/12 (réplica ficticia de los datos reales) y 09/12 (pago REP: NDP con saldo $64.654,79; CC $0)
const LUC = [['NOC [A] 0013-00003393', -259316, -35581.80], ['REC [X] 0013-00115725', 832128.11, -28121.00], ['REC [X] 0013-00118262', 241087.00, -1103.59], ['NDP [X] 0020-00007443', 797410.40, 401.00]];
await parada('LUCERO_0712', { fac: [['NDP [X] 0020-00009100', 565057.30, 565057.30]], cc: 500402.51, otros: LUC });
await parada('LUCERO_0912', { fac: [['NDP [X] 0020-00019100', 565057.30, 64654.79]], cc: 0, otros: LUC.map(([c, i, s]) => [c.replace('00', '10'), i, s]).concat([['REP [X] 0014-00003862', 500402.51, 0]]) });
let c;
c = await parada('V1', { fac: [['FAC [A] 0040-00010101', 300000, 300000]], cc: 400000, creditos: 100000 }); await parada('V2', { cliente: c, fac: [['FAC [A] 0040-00010102', 200000, 200000]] });
c = await parada('E1', { fac: [['FAC [A] 0040-00010201', 50000, 50000]], env: ['NDP [X] 0040-00010202', 10000], cc: 65000, creditos: 55000 });
await parada('E2', { cliente: c, fac: [['FAC [A] 0040-00010203', 50000, 50000]], env: ['NDP [X] 0040-00010204', 10000] });
await parada('COB', { fac: [['FAC [A] 0040-00010301', 100000, 100000]], env: ['NDP [X] 0040-00010302', 10000], cc: 4000, cobrada: true, creditos: 106000 });
const cFin90 = await parada('FIN90', { fac: [['FAC [A] 0040-00010401', 90000, 45000, '2026-12-01'], ['FAC [A] 0040-00010401', 90000, 45000, '2027-01-15']], cc: 90000, req: 45000 });
const cFin30 = await parada('FIN30', { fac: [['FAC [A] 0040-00010501', 90000, 45000, '2026-12-01'], ['FAC [A] 0040-00010501', 90000, 45000, '2027-01-15']], cc: 30000, req: 45000, creditos: 60000 });
for (const [cl, comp] of [[cFin90, 'FAC [A] 0040-00010401'], [cFin30, 'FAC [A] 0040-00010501']])
  await q(`insert into public.financing_plans(client_key, client_name, comp, comp_label, status, parts, source_pending) values ($1, 'CLIENTE QA', $2, $3, 'ACTIVO', $4::jsonb, 90000)`,
    [cl, ck(comp), comp, JSON.stringify([{ due: '2026-12-01', q: 1, s: 45000 }, { due: '2027-01-15', q: 2, s: 45000 }])]);
await parada('NOCV', { fac: [['FAC [A] 0040-00010601', 100000, 100000]], cc: 100000 });
await parada('MANUAL', { fac: [['FAC [A] 0040-00010701', 565057.30, 565057.30]], cc: 500402.51, creditos: 64654.79, req: 600000 });
await parada('INCONS', { fac: [['FAC [A] 0040-00010801', 100000, 100000]], cc: 60000 });
await parada('INCONS_PARCIAL', { fac: [['FAC [A] 0040-00010901', 100000, 100000]], cc: 60000, creditos: 25000 });
await parada('VIEJA', { fac: [], cc: 50000 });
// OTRAS HOJAS del mismo cliente (cada una con su comprobante y su estado)
const otraHoja = async (cl, num, status, outcome, orden, monto, comp, saldo, version = 1) => {
  await doc(cl, comp, monto, saldo); await indice(orden, [comp]);
  const r = (await q(`insert into public.routes(id, number, status, sheet_key, carrier_id, version, published_at, created_at) values (gen_random_uuid(), $1, $2, $3, 'VASCA', $4, '2026-12-05 12:00+00', now()) returning id`, [num, status, 'HOJA-' + num, version]))[0].id;
  await q(`insert into public.route_stops(route_id, seq, client_name, client_key, order_numbers, merchandise_amount, shipping_fee, outcome) values ($1, 1, 'CLIENTE QA', $2, $3, $4, 0, $5)`, [r, cl, [orden], monto, outcome]);
};
c = await parada('O1_PENDIENTE', { fac: [['FAC [A] 0040-00011001', 100000, 100000]], cc: 100000, creditos: 80000 });
await otraHoja(c, 'QA-O1', 'PUBLICADA', 'PENDIENTE', '59001', 80000, 'FAC [A] 0040-00011002', 80000);   // publicada ANTES de la carga de CC, sigue pendiente
c = await parada('O2_IMPUTADA', { fac: [['FAC [A] 0040-00011101', 100000, 100000]], cc: 100000 });
await otraHoja(c, 'QA-O2', 'COMPLETADA', 'ENTREGADO', '59011', 80000, 'FAC [A] 0040-00011102', 0);         // cobrada y ya imputada en Cianbox (saldo $0)
c = await parada('O3_ANULADA', { fac: [['FAC [A] 0040-00011201', 100000, 100000]], cc: 180000 });
await otraHoja(c, 'QA-O3', 'CANCELADA', 'PENDIENTE', '59021', 80000, 'FAC [A] 0040-00011202', 80000);
c = await parada('O4_NO_ENTREGADO', { fac: [['FAC [A] 0040-00011301', 100000, 100000]], cc: 180000 });
await otraHoja(c, 'QA-O4', 'COMPLETADA', 'NO_ENTREGADO', '59031', 80000, 'FAC [A] 0040-00011302', 80000);
c = await parada('O5_ENTREGADA_SIN_IMPUTAR', { fac: [['FAC [A] 0040-00011401', 100000, 100000]], cc: 180000, creditos: 30000 });
await otraHoja(c, 'QA-O5', 'EN_CURSO', 'ENTREGADO', '59041', 80000, 'FAC [A] 0040-00011402', 80000, 2);  // entregada (y revisada: versión 2), aún no imputada
c = await parada('O6_PARCIAL', { fac: [['FAC [A] 0040-00011501', 100000, 100000]], cc: 130000 });
await otraHoja(c, 'QA-O6', 'COMPLETADA', 'ENTREGADO', '59051', 80000, 'FAC [A] 0040-00011502', 30000);    // Cianbox imputó $50.000 de $80.000
const CC = await ing('CC', '2026-12-07 19:09:03+00');
for (const [cl, s] of Object.entries(CCS)) await q(`insert into public.com_cc_balances(ingest_id, cuit, client_name, saldo, localidad) values ($1, $2, 'CLIENTE QA', $3, 'Junín')`, [CC, cl, s]);
// VIEJA: su comprobante aparece en un Saldo comprobante POSTERIOR a la carga de cuenta corriente
const SC1 = await ing('SC', '2026-12-08 10:00:00+00'); await q(`update public.com_sc_documents set last_ingest_id = $1`, [SC1]);
const cV = stops[idx.VIEJA].client_key; await doc(cV, 'FAC [A] 0040-00012001', 80000, 80000, '2026-12-05', SC1); await indice(stops[idx.VIEJA].order_numbers[0], ['FAC [A] 0040-00012001']);
stops[idx.VIEJA].merchandise_amount = 80000; rows[idx.VIEJA].mainDoc = 'FAC [A] 0040-00012001';
await q(`set session_replication_role = origin`);
const SH = 'QA-TOPE-V4';
const reserva = async (sheet, rws) => { const r = await hf(`select public.reserve_orders(${lit(sheet)}, array[${rws.flatMap(x => [x.mainOrder, x.shipOrder].filter(Boolean)).map(lit).join(',')}])::text`); if (r && r.startsWith('ERR')) throw new Error(r);
  await q(`update public.route_drafts set content = jsonb_build_object('rows', $2::jsonb) where client_sheet_key = $1`, [sheet, JSON.stringify(rws)]); };
await reserva(SH, rows);
const V4 = st => ({ okd_cliente: 'tope-cc-v4', stops: st });
const pisos = async (sheet, p) => J(`select public.noc_sheet_floors(${lit(JSON.stringify({ sheet_key: sheet, ...p }))}::jsonb)::text`);
const fl = await pisos(SH, V4(stops)); if (fl.ERR) throw new Error(fl.ERR);
const F = {}; for (const f of fl) F[f.i] = f;
const final = i => { const f = F[i], s = stops[i]; const m = Math.max(s.merchandise_amount, Number(f.floor_main)), e = Math.max(s.shipping_fee, Number(f.floor_ship));
  return [f.techo_main == null ? m : Math.min(m, Number(f.techo_main)), f.techo_ship == null ? e : Math.min(e, Number(f.techo_ship))].map(v => Math.round(v * 100) / 100); };
const cod = i => (F[i].revisar || []).map(x => x.codigo);
const eq = (i, m, e = 0) => JSON.stringify(final(i)) === JSON.stringify([m, e]);
const chk = async (sheet, p, cli = B.c) => { await cli.query('begin'); try { await cli.query(`select tst.u($1::uuid)`, [OP]); await cli.query(`select public.noc_check_publication($1::jsonb)`, [JSON.stringify({ sheet_key: sheet, ...p })]); await cli.query('rollback'); return 'OK'; }
  catch (e) { await cli.query('rollback'); return e.message.slice(0, 160); } };
// ── 1) TABLA OBLIGATORIA ─────────────────────────────────────────────────────────────────────────────────────────────────────────
for (const [t, cc, cred, em, ee] of TABLA)
  res(`${t} mercadería $100.000 + envío $10.000 · CC ${ars(cc)}${cred ? ' (créditos documentados ' + ars(cred) + ')' : ''} → mercadería ${ars(em)} + envío ${ars(ee)} = ${ars(em + ee)}`, eq(idx[t], em, ee) && !cod(idx[t]).length,
    { final: final(idx[t]), techo: [F[idx[t]].techo_main, F[idx[t]].techo_ship], revisar: cod(idx[t]) });
// ── 2) PISO vs TOPE · FINANCIACIÓN · LUCERO ──────────────────────────────────────────────────────────────────────────────────────
res('L-01 Lucero 07/12 (ficticio = datos reales): NDP $565.057,30, CC $500.402,51, créditos documentados $64.806,39 → $500.402,51 (diferencia $64.654,79, toda de la mercadería)', eq(idx.LUCERO_0712, 500402.51) && !cod(idx.LUCERO_0712).length, { final: final(idx.LUCERO_0712), cc: F[idx.LUCERO_0712].cc });
res('L-02 Lucero 09/12 (ficticio = datos reales): pago REP $500.402,51, NDP con saldo $64.654,79, CC $0 → $0 (los créditos cubren el saldo)', eq(idx.LUCERO_0912, 0) && !cod(idx.LUCERO_0912).length, { final: final(idx.LUCERO_0912), piso_sin_tope: 64654.79, cc: F[idx.LUCERO_0912].cc });
res('P-01 regla 1 de Administración: FAC $100.000, CC válida $60.000 y NINGÚN crédito que lo explique → se cobra $60.000 + aviso informativo en «Revisar»', eq(idx.INCONS, 60000) && cod(idx.INCONS).includes('CC_SIN_CREDITOS_DOCUMENTADOS'), { final: final(idx.INCONS), revisar: F[idx.INCONS].revisar });
res('P-02 diferencia explicada EN PARTE (FAC $100.000, CC $60.000, créditos $25.000) → se cobra $60.000 + aviso informativo por los $15.000 sin créditos documentados', eq(idx.INCONS_PARCIAL, 60000) && cod(idx.INCONS_PARCIAL).includes('CC_SIN_CREDITOS_DOCUMENTADOS'), { final: final(idx.INCONS_PARCIAL), revisar: F[idx.INCONS_PARCIAL].revisar });
res('P-03 financiación propia: cuota vencida $45.000 + no vencida $45.000, CC $90.000 → se cobra SOLO la exigible $45.000 (el saldo de la CC no se vuelve exigible)', eq(idx.FIN90, 45000) && !cod(idx.FIN90).length, { final: final(idx.FIN90), fuentes: F[idx.FIN90].fuentes });
res('P-04 financiación propia con CC $30.000 MENOR que la cuota exigible $45.000: se cobra la cuenta corriente $30.000 (nunca más de lo que debe) + aviso informativo', eq(idx.FIN30, 30000) && cod(idx.FIN30).includes('TOPE_SOBRE_CUOTA_EXIGIBLE'), { final: final(idx.FIN30), revisar: F[idx.FIN30].revisar });
res('X-01 varios pedidos del mismo cliente (FAC $300.000 + $200.000, CC $400.000): el saldo se reparte UNA vez en el orden de las paradas → $300.000 + $100.000', eq(idx.V1, 300000) && eq(idx.V2, 100000), { V1: final(idx.V1), V2: final(idx.V2) });
res('X-02 varios pedidos CON envío (2 × FAC $50.000 + envío $10.000, CC $65.000): envíos primero y mercadería con lo que queda → $45.000+$10.000 y $0+$10.000', eq(idx.E1, 45000, 10000) && eq(idx.E2, 0, 10000), { E1: final(idx.E1), E2: final(idx.E2) });
res('X-03 «Mercadería cobrada: Sí» + envío pendiente $10.000, CC $4.000: mercadería $0 y envío topeado a $4.000', eq(idx.COB, 0, 4000), final(idx.COB));
res('X-04 importe cargado A MANO ($600.000) con CC $500.402,51: techo $500.402,51', final(idx.MANUAL)[0] === 500402.51, { pedido: 600000, techo: F[idx.MANUAL].techo_main });
res('X-05 CC anterior al comprobante: sin información válida → sin tope ($80.000)', eq(idx.VIEJA, 80000) && F[idx.VIEJA].techo_main == null, { final: final(idx.VIEJA), cc: F[idx.VIEJA].cc });
res('X-06 NOC fuera de la nueva condición (CC = FAC $100.000): el tope no corta nada', eq(idx.NOCV, 100000) && !F[idx.NOCV].topeada, F[idx.NOCV].cc);
// ── 3) OTRAS HOJAS (no se cobra dos veces; no se descuenta lo ya imputado) ──────────────────────────────────────────────────────
const otr = i => F[i].cc && F[i].cc.otras_hojas;
res('O-01 ejemplo de Administración: CC $100.000, hoja anterior PENDIENTE de $80.000 (su comprobante sigue con saldo; publicada ANTES de la carga), pedido nuevo $100.000 → quedan $20.000', eq(idx.O1_PENDIENTE, 20000) && otr(idx.O1_PENDIENTE) === 80000, { final: final(idx.O1_PENDIENTE), cc: F[idx.O1_PENDIENTE].cc });
res('O-02 hoja anterior COBRADA y ya IMPUTADA en Cianbox (saldo del comprobante $0): no se descuenta de nuevo → $100.000', eq(idx.O2_IMPUTADA, 100000) && otr(idx.O2_IMPUTADA) === 0, F[idx.O2_IMPUTADA].cc);
res('O-03 hoja anterior ANULADA: no se descuenta → $100.000', eq(idx.O3_ANULADA, 100000) && otr(idx.O3_ANULADA) === 0, F[idx.O3_ANULADA].cc);
res('O-04 parada anterior NO_ENTREGADO (no cobra): no se descuenta → $100.000', eq(idx.O4_NO_ENTREGADO, 100000) && otr(idx.O4_NO_ENTREGADO) === 0, F[idx.O4_NO_ENTREGADO].cc);
res('O-05 hoja anterior ENTREGADA y REVISADA (versión 2), aún sin imputar: se descuenta UNA vez ($80.000) → CC $180.000 − $80.000 = $100.000', eq(idx.O5_ENTREGADA_SIN_IMPUTAR, 100000) && otr(idx.O5_ENTREGADA_SIN_IMPUTAR) === 80000, F[idx.O5_ENTREGADA_SIN_IMPUTAR].cc);
res('O-06 hoja anterior con imputación PARCIAL (Cianbox imputó $50.000 de $80.000): se descuenta solo lo pendiente ($30.000) → CC $130.000 − $30.000 = $100.000', eq(idx.O6_PARCIAL, 100000) && otr(idx.O6_PARCIAL) === 30000, F[idx.O6_PARCIAL].cc);
// ── 4) PUBLICACIÓN (noc_check_publication, dentro de la transacción) ─────────────────────────────────────────────────────────────
const FIN = stops.map((s, i) => { const [m, e] = final(i); return { ...s, merchandise_amount: m, shipping_fee: e }; });
const ok1 = await chk(SH, V4(FIN)), ok2 = await chk(SH, V4(FIN)), fl2 = await pisos(SH, V4(FIN));
res('C-01 publicación con los importes finales aceptada; repetida (reintento / doble clic) también; recalcular da lo mismo (idempotente)', ok1 === 'OK' && ok2 === 'OK' &&
  JSON.stringify(fl2.map(f => [f.techo_main, f.techo_ship, f.floor_main, f.floor_ship])) === JSON.stringify(fl.map(f => [f.techo_main, f.techo_ship, f.floor_main, f.floor_ship])), { 1: ok1, 2: ok2 });
const r3 = await chk(SH, V4(FIN.map((s, i) => i === idx.LUCERO_0712 ? { ...s, merchandise_amount: 565057.30 } : s))), r4 = await chk(SH, V4(FIN.map((s, i) => i === idx.LUCERO_0712 ? { ...s, merchandise_amount: 500402.50 } : s)));
const r5 = await chk(SH, V4(FIN.map((s, i) => i === idx['T-04'] ? { ...s, shipping_fee: 10000 } : s)));
res('C-02 Constructor nuevo, intentos 1 y 2: el servidor devuelve una señal RECUPERABLE para recalcular (Lucero $565.057,30 → NOC_TOPE_CC · $500.402,50 → NOC_PISO · envío de T-04 $10.000 con CC $5.000 → NOC_TOPE_CC)', r3.startsWith('NOC_TOPE_CC') && r4.startsWith('NOC_PISO') && r5.startsWith('NOC_TOPE_CC'), { r3, r4, r5 });
// NUNCA BLOQUEA: último intento del Constructor nuevo y cualquier Constructor anterior → publica y deja advertencia en audit_log
const chkAud = async (sheet, p) => { await B.c.query('begin'); try { await B.c.query(`select tst.u($1::uuid)`, [OP]); const n0 = (await B.c.query(`select count(*)::int n from public.audit_log where action = 'COBRANZA_DIFERENCIA_PUBLICADA'`)).rows[0].n;
  await B.c.query(`select public.noc_check_publication($1::jsonb)`, [JSON.stringify({ sheet_key: sheet, ...p })]); const a = (await B.c.query(`select after from public.audit_log where action = 'COBRANZA_DIFERENCIA_PUBLICADA' order by id desc limit $1`, [1])).rows;
  const n1 = (await B.c.query(`select count(*)::int n from public.audit_log where action = 'COBRANZA_DIFERENCIA_PUBLICADA'`)).rows[0].n; await B.c.query('rollback'); return { r: 'OK', advertencias: n1 - n0, ultima: a[0] && a[0].after }; }
  catch (e) { await B.c.query('rollback'); return { r: e.message.slice(0, 160) }; } };
const malos = FIN.map((s, i) => i === idx.LUCERO_0712 ? { ...s, merchandise_amount: 565057.30 } : i === idx['T-04'] ? { ...s, shipping_fee: 10000 } : i === idx.INCONS ? { ...s, merchandise_amount: 59999.99 } : s);
const u1 = await chkAud(SH, { okd_cliente: 'tope-cc-v4', okd_intento: 2, stops: malos }), u2 = await chkAud(SH, { stops: malos });
res('C-04 NUNCA SE BLOQUEA (regla 3): último intento del Constructor nuevo y Constructor anterior con importes fuera de piso/tope → la publicación pasa y quedan advertencias en audit_log (COBRANZA_DIFERENCIA_PUBLICADA)',
  u1.r === 'OK' && u1.advertencias === 3 && u2.r === 'OK' && u2.advertencias >= 1, { nuevo_ultimo_intento: u1, anterior: { r: u2.r, advertencias: u2.advertencias } });
// NOC reservada sobre una parada topeada (la CC ya descuenta la nota): se libera; la de una parada sin tope sigue reservada
await q(`set session_replication_role = replica`);
await q(`insert into public.credit_notes(fingerprint, client_key, cuit, comp, issued_date, original_amount, remaining_amount, reserved_amount, consumed_amount, created_by) values ('qa-noc-luc', $1, $1, 'NOC [A] 0013-00003393', '2026-11-20', 35581.80, 0, 35581.80, 0, $3), ('qa-noc-val', $2, $2, 'NOC [A] 0040-00010699', '2026-11-20', 5000, 0, 5000, 0, $3)`, [stops[idx.LUCERO_0712].client_key, stops[idx.NOCV].client_key, OP]);
await q(`insert into public.credit_note_applications(fingerprint, sheet_key, destination, amount, status, order_numbers, op_id) values ('qa-noc-luc', $1, 'PEDIDO_ACTUAL', 35581.80, 'RESERVED', $2, 'qa-op-1'), ('qa-noc-val', $1, 'PEDIDO_ACTUAL', 5000, 'RESERVED', $3, 'qa-op-2')`, [SH, stops[idx.LUCERO_0712].order_numbers, stops[idx.NOCV].order_numbers]);
await q(`set session_replication_role = origin`);
await B.c.query('begin'); await B.c.query(`select tst.u($1::uuid)`, [OP]); let r6 = 'OK'; await B.c.query('savepoint sp');
try { await B.c.query(`select public.noc_check_publication($1::jsonb)`, [JSON.stringify({ sheet_key: SH, ...V4(FIN) })]); } catch (x) { r6 = x.message; await B.c.query('rollback to savepoint sp'); }
const ap = (await B.c.query(`select fingerprint, status from public.credit_note_applications where sheet_key = $1 order by fingerprint`, [SH])).rows; await B.c.query('rollback');
res('C-03 notas: la NOC reservada sobre la parada topeada (Lucero) se libera en la publicación (no se aplica dos veces); la de la parada sin tope sigue reservada',
  r6 === 'OK' && JSON.stringify(ap) === JSON.stringify([{ fingerprint: 'qa-noc-luc', status: 'RELEASED' }, { fingerprint: 'qa-noc-val', status: 'RESERVED' }]), { publicacion: r6, notas: ap });
// ── 5) INTERRUPTORES (activación controlada y compatibilidad con el Constructor anterior) ──────────────────────────────────────
const legado = st => ({ stops: st });   // Constructor anterior: no se identifica
const lucViejo = stops.map((s, i) => i === idx.LUCERO_0712 ? { ...s, merchandise_amount: 565057.30 } : s);
const f1 = await pisos(SH, legado(stops)), k1 = await chk(SH, legado(lucViejo));
res('I-01 interruptor ENCENDIDO, Constructor ANTERIOR (no estricto): respuesta de producción (sin techo) y publica como hoy (Lucero $565.057,30 aceptado: nunca queda bloqueado)', f1.every(f => f.techo_main === undefined) && k1 === 'OK', { techo: f1[idx.LUCERO_0712].techo_main, publicacion: k1 });
await flag('tope_cuenta_corriente_estricto', true); const f2 = await pisos(SH, legado(stops)), k2 = await chk(SH, legado(lucViejo)); await flag('tope_cuenta_corriente_estricto', false);
res('I-02 modo ESTRICTO: el servidor calcula el tope también para el Constructor anterior, pero NUNCA lo bloquea (Lucero $565.057,30 → publica con advertencia)', Number(f2[idx.LUCERO_0712].techo_main) === 500402.51 && k2 === 'OK', { techo: f2[idx.LUCERO_0712].techo_main, publicacion: k2 });
await flag('tope_cuenta_corriente', false); await flag('regla_cc_factura', false);
const f3 = await pisos(SH, V4(stops)), k3 = await chk(SH, V4(lucViejo));
const prod = (await q(`select jsonb_agg(jsonb_build_object('i', i - 1) || public._noc_stop_floor(s, $1) order by i) r from jsonb_array_elements($2::jsonb) with ordinality t(s, i)`, [SH, JSON.stringify(stops)]))[0].r;   // función de PRODUCCIÓN, como superusuario
const k4 = await chk(SH, V4(FIN.map((s, i) => i === idx.INCONS ? { ...s, merchandise_amount: 50000 } : s)));
res('I-03 interruptores APAGADOS: noc_sheet_floors devuelve EXACTAMENTE lo mismo que la función de producción y la publicación se comporta como hoy (incluido NOC_PISO por debajo del saldo)', JSON.stringify(f3) === JSON.stringify(prod) && k3 === 'OK' && k4.startsWith('NOC_PISO'), { iguales: JSON.stringify(f3) === JSON.stringify(prod), publicacion: k3, debajo_del_piso: k4 });
await flag('tope_cuenta_corriente', true); await flag('regla_cc_factura', true);
// ── 6) PUBLICACIONES SIMULTÁNEAS del mismo cliente (dos conexiones reales) ───────────────────────────────────────────────────────
const c2 = new pg.Client({ host: '127.0.0.1', port: PORT, user: 'postgres', password: 'x', database: 'postgres' }); await c2.connect();
const H1 = 'QA-SIM-1', H2 = 'QA-SIM-2', CS = '20994009999';
await q(`set session_replication_role = replica`);
await doc(CS, 'FAC [A] 0040-00019001', 300000, 300000, '2026-12-05', SC0); await doc(CS, 'FAC [A] 0040-00019002', 300000, 300000, '2026-12-05', SC0); await doc(CS, 'REC [X] 0099-00019000', 200000, -200000, '2026-12-05', SC0);
await q(`update public.com_sc_documents set last_ingest_id = $1 where cuit = $2`, [SC1, CS]);
await indice('51101', ['FAC [A] 0040-00019001']); await indice('51103', ['FAC [A] 0040-00019002']);
await q(`insert into public.com_cc_balances(ingest_id, cuit, client_name, saldo, localidad) values ($1, $2, 'CLIENTE QA', 400000, 'Junín')`, [CC, CS]);
await q(`set session_replication_role = origin`);
await reserva(H1, [{ mainOrder: '51101', mainDoc: 'FAC [A] 0040-00019001', shipOrder: '', cobradoMain: 'No' }]); await reserva(H2, [{ mainOrder: '51103', mainDoc: 'FAC [A] 0040-00019002', shipOrder: '', cobradoMain: 'No' }]);
const s1 = [{ order_numbers: ['51101'], client_key: CS, merchandise_amount: 300000, shipping_fee: 0 }], s2 = [{ order_numbers: ['51103'], client_key: CS, merchandise_amount: 300000, shipping_fee: 0 }];
await B.c.query('begin'); await B.c.query(`select tst.u($1::uuid)`, [OP]); await B.c.query(`select public.noc_check_publication($1::jsonb)`, [JSON.stringify({ sheet_key: H1, ...V4(s1) })]);
await B.c.query(`set local session_replication_role = replica`);
const RT1 = (await B.c.query(`insert into public.routes(id, number, status, sheet_key, carrier_id, version, published_at, created_at) values (gen_random_uuid(), 'QA-SIM-1', 'PUBLICADA', $1, 'VASCA', 1, now(), now()) returning id`, [H1])).rows[0].id;
await B.c.query(`insert into public.route_stops(route_id, seq, client_name, client_key, order_numbers, merchandise_amount, shipping_fee) values ($1, 1, 'CLIENTE QA', $2, '{51101}', 300000, 0)`, [RT1, CS]);
await c2.query(`set lock_timeout = '1500ms'`); const espera = await chk(H2, V4(s2), c2);
await B.c.query('commit');
const fl3 = await pisos(H2, V4(s2)); const r7 = await chk(H2, V4(s2), c2), r8 = await chk(H2, V4([{ ...s2[0], merchandise_amount: 100000 }]), c2), r8b = await chk(H2, { okd_cliente: 'tope-cc-v4', okd_intento: 2, stops: s2 }, c2);
res('S-01 publicaciones SIMULTÁNEAS del mismo cliente (CC $400.000, dos hojas de $300.000): la segunda espera el bloqueo; después le quedan $100.000 ($300.000 → señal recuperable; $100.000 → OK; y en el último intento nunca se bloquea)',
  /lock timeout|canceling statement/i.test(espera) && Number(fl3[0].techo_main) === 100000 && r7.startsWith('NOC_TOPE_CC') && r8 === 'OK' && r8b === 'OK', { durante: espera, techo_despues: fl3[0].techo_main, r7, r8, ultimo_intento: r8b });
const r9 = await chk(H1, V4(s1));
res('S-02 corrección de la hoja ya publicada (publish_route_revision usa el mismo control): la hoja no se descuenta a sí misma → $300.000 aceptado', r9 === 'OK', r9);
await c2.end();
console.log('TOTAL', R.filter(x => x[1] === 'PASS').length, 'PASS /', R.filter(x => x[1] === 'FAIL').length, 'FAIL ·', MODO === 'con' ? 'con 08 + 09 (interruptores encendidos)' : 'producción (03 a 07)');
await B.fin(); process.exit(R.some(x => x[1] === 'FAIL') ? 1 : 0);
