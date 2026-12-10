// SOLO PRUEBAS LOCALES · 10 «la publicación guarda los importes definitivos» sobre la base IDÉNTICA a producción (03 a 07) + 08 + 09 + 10.
// Publica de verdad (publish_route / dispatch_external_route) con datos FICTICIOS y compara lo GUARDADO (route_stops, snapshot, notas).
// Uso: node QA/definitivos/prueba_servidor.mjs [con|sin|prod]   (prod = 03 a 07 = producción; sin = + 08/09 V5; ambos deben FALLAR · con = + 10)
import { base } from '../un_clic/base.mjs';
import pg from '../tooling/node_modules/pg/lib/index.js';
import { writeFileSync, mkdirSync } from 'node:fs';
const MODO = process.argv[2] || 'con';
const PORT = 55449;
const M = ['03_publicar_en_un_clic_piso', '04_piso_carga_fallida_financiacion_aprobada', '05_marca_cobrada_manda', '06_marca_cobrada_pedido_mixto', '07_cobranza_por_concepto',
  ...(MODO === 'prod' ? [] : ['08_regla_cc_supera_factura', '09_tope_saldo_a_favor'])].map(f => `propuestas/noc_saldo/${f}.sql`)
  .concat(MODO === 'con' ? ['propuestas/noc_saldo/10_publicar_importes_definitivos.sql'] : MODO === 'sin' ? ['QA/regla_cc/activar_flags.sql'] : []);   // prod = 03 a 07 (producción)
const B = await base({ dir: '/tmp/okd-definitivos', port: PORT, aplicar: M });
const falla = async e => { console.error('ERROR:', e && e.stack || e); try { await B.fin(); } catch { } process.exit(2); };
process.on('unhandledRejection', falla); process.on('uncaughtException', falla);
const q = async (s, a = []) => (await B.c.query(s, a)).rows;
const lit = x => x == null ? 'null' : "'" + String(x).replace(/'/g, "''") + "'";
const OP = 'e0000000-0000-0000-0000-000000000005', RESP = 'e0000000-0000-0000-0000-000000000007', VEH = 'f0000000-0000-0000-0000-000000000001';
await q(`create schema if not exists tst;
create or replace function tst.u(p uuid) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', p::text, true); perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'iat', extract(epoch from now())::bigint + 60)::text, true); end $$;
create or replace function tst.hf(u uuid, q text) returns text language plpgsql as $f$ declare o text; begin perform tst.u(u); set local role authenticated; begin execute q into o; exception when others then o := 'ERR ' || sqlerrm; end; reset role; return o; end $f$;
grant usage on schema tst to public; grant execute on all functions in schema tst to public;`);
const hf = async (sql, c = B.c) => (await c.query(`select tst.hf($1::uuid, $2) r`, [OP, sql])).rows[0].r;
const J = async (sql, c) => { const r = await hf(sql, c); if (r == null) return null; if (r.startsWith('ERR')) return { ERR: r }; return JSON.parse(r); };
const R = []; const res = (n, ok, d) => { R.push([n, ok ? 'PASS' : 'FAIL', String(JSON.stringify(d === undefined ? null : d)).slice(0, 700)]); console.log('..', n, '|', ok ? 'PASS' : 'FAIL', '|', R.at(-1)[2]); };
const ck = c => c.replace(/[\s\[\]-]/g, '').toUpperCase();
// ── carga diaria FICTICIA ──────────────────────────────────────────────────────────────────────────────────────────────────────
await q(`set session_replication_role = replica`);
const ing = async k => (await q(`insert into public.com_ingests(kind, content_hash, file_name, loaded_at, by_user, at, status) values ($1, 'qa-' || $1 || clock_timestamp(), 'x.xlsx', clock_timestamp(), $2, now(), 'OK') returning id`, [k, OP]))[0].id;
const SC = await ing('SC');
const doc = (cu, comp, imp, saldo, due = '2026-12-05', ingest = SC) => q(`insert into public.com_sc_documents(doc_key, cuit, client_name, comp, comp_n, prefix, class, doc_date, due, amount, last_saldo, first_ingest_id, last_ingest_id, status)
  values ($1, $2, 'CLIENTE QA', $3, $4, $5, 'VENTA', '2026-11-25', $6, $7, $8, $9, $9, 'OK')`, [cu + '|' + ck(comp) + '|V' + due, cu, comp, ck(comp), comp.slice(0, 3), due, imp, saldo, ingest]);
const IMP = (await q(`insert into public.noc_order_imports(file_hash, imported_by) values (repeat('e', 64), $1) returning id`, [OP]))[0].id;
const indice = (o, invs) => q(`insert into public.noc_order_invoices(import_id, order_number, invoices) values ($1, $2, $3)`, [IMP, o, invs]);
const CC = {};
async function cargaCC(cambios = {}) { Object.assign(CC, cambios); await q(`set session_replication_role = replica`); const id = await ing('CC');
  for (const [cu, s] of Object.entries(CC)) await q(`insert into public.com_cc_balances(ingest_id, cuit, client_name, saldo, localidad) values ($1, $2, 'CLIENTE QA', $3, 'Junín')`, [id, cu, s]);
  await q(`set session_replication_role = origin`); return id; }
// Clientes (CUIT ficticios 2099500xxxx)
const C = { NOC2: '20995000011', DEC: '20995000001', DEC2: '20995000002', LUC: '20995000003', PAR: '20995000004', COMP: '20995000005', R28: '20995000006', COB: '20995000007', NOC: '20995000008', FIN: '20995000009', OTRA: '20995000010' };
await doc(C.DEC, 'FAC [A] 0050-00000101', 100000, 100000); await doc(C.DEC, 'NDP [X] 0050-00000102', 10000, 10000); await indice('70101', ['FAC [A] 0050-00000101']); await indice('70102', ['NDP [X] 0050-00000102']);
await doc(C.DEC2, 'FAC [A] 0050-00000201', 100000, 100000); await doc(C.DEC2, 'NDP [X] 0050-00000202', 10000, 10000); await indice('70201', ['FAC [A] 0050-00000201']); await indice('70202', ['NDP [X] 0050-00000202']);
// Lucero (réplica ficticia del caso histórico 04-000024 / 27902): NDP $565.057,30, créditos a favor, CC $500.402,51
await doc(C.LUC, 'NDP [X] 0050-00000301', 565057.30, 565057.30); await indice('70301', ['NDP [X] 0050-00000301']);
await doc(C.LUC, 'NOC [A] 0050-00000302', 259316, -35581.80); await doc(C.LUC, 'REC [X] 0050-00000303', 832128.11, -28121.00); await doc(C.LUC, 'REC [X] 0050-00000304', 241087.00, -1103.59); await doc(C.LUC, 'NDP [X] 0050-00000305', 797410.40, 401.00);
// pago parcial: factura $100.000 con saldo $40.000; el borrador tiene el total del pedido $100.000
await doc(C.PAR, 'FAC [A] 0050-00000401', 100000, 40000); await indice('70401', ['FAC [A] 0050-00000401']);
// factura compartida con otro pedido: el saldo $60.000 no se atribuye; el total del pedido en el borrador es $100.000
await doc(C.COMP, 'FAC [A] 0050-00000501', 60000, 60000); await indice('70501', ['FAC [A] 0050-00000501']); await indice('70599', ['FAC [A] 0050-00000501']);
// 28021: sin factura en el índice ni en el Saldo comprobante, cliente no identificado en CC; el operario guardó $94.941,00
await doc(C.COB, 'FAC [A] 0050-00000701', 100000, 100000); await doc(C.COB, 'NDP [X] 0050-00000702', 10000, 10000); await indice('70701', ['FAC [A] 0050-00000701']); await indice('70702', ['NDP [X] 0050-00000702']);
await doc(C.COB, 'FAC [A] 0050-00000711', 50000, 50000); await doc(C.COB, 'NDP [X] 0050-00000712', 5000, 5000); await indice('70711', ['FAC [A] 0050-00000711']); await indice('70712', ['NDP [X] 0050-00000712']);
await doc(C.NOC, 'FAC [A] 0050-00000801', 100000, 100000); await doc(C.NOC, 'NOC [A] 0050-00000802', 5000, -5000); await indice('70801', ['FAC [A] 0050-00000801']);
await doc(C.NOC2, 'FAC [A] 0050-00000811', 100000, 100000); await doc(C.NOC2, 'NOC [A] 0050-00000812', 5000, -5000); await indice('70811', ['FAC [A] 0050-00000811']);
await doc(C.FIN, 'FAC [A] 0050-00000901', 90000, 45000, '2026-12-01'); await doc(C.FIN, 'FAC [A] 0050-00000901', 90000, 45000, '2027-01-15'); await indice('70901', ['FAC [A] 0050-00000901']);
await q(`insert into public.financing_plans(client_key, client_name, comp, comp_label, status, parts, source_pending) values ($1, 'CLIENTE QA', $2, $3, 'ACTIVO', $4::jsonb, 90000)`,
  [C.FIN, ck('FAC [A] 0050-00000901'), 'FAC [A] 0050-00000901', JSON.stringify([{ due: '2026-12-01', q: 1, s: 45000 }, { due: '2027-01-15', q: 2, s: 45000 }])]);
await doc(C.OTRA, 'FAC [A] 0050-00001001', 30000, 30000); await indice('79001', ['FAC [A] 0050-00001001']);
await q(`set session_replication_role = origin`);
await cargaCC({ [C.DEC]: 110000, [C.DEC2]: 110000, [C.LUC]: 500402.51, [C.PAR]: 40000, [C.COMP]: 60000, [C.COB]: 165000, [C.NOC]: 95000, [C.NOC2]: 95000, [C.FIN]: 90000, [C.OTRA]: 30000 });
const RV = (await q(`select (select max(version) from public.financial_rules) f, (select max(version) from public.routing_rules) r`))[0];
if (MODO === 'prod') { await q(`create table if not exists public.okd_feature_flags(key text primary key, enabled boolean)`); }
// ── borrador + publicación REAL ────────────────────────────────────────────────────────────────────────────────────────────────
async function borrador(sheet, rows, c = B.c) {
  const ords = [...new Set(rows.flatMap(r => [r.mainOrder, r.shipOrder].filter(Boolean)))];
  const r = await hf(`select public.reserve_orders(${lit(sheet)}, array[${ords.map(lit).join(',')}]::text[])::text`, c); if (r && r.startsWith('ERR')) return r;
  await q(`update public.route_drafts set content = jsonb_build_object('rows', $2::jsonb) where client_sheet_key = $1`, [sheet, JSON.stringify(rows)]); return null;
}
const stop = (cli, main, ship, m, s, extra = {}) => ({ client_name: 'CLIENTE QA', client_key: cli, zone: 'ESTE', order_numbers: ship ? [main, ship] : [main], ship_order: ship || null,
  task: 'ENTREGA', expected_amount: null, stop_type: 'PEDIDO', merchandise_amount: m, shipping_fee: s, ship_fee_status: 'SALDO', address: 'Calle QA 1', ready: true, ...extra });
const modelo = stops => ({ total: Math.round(stops.reduce((t, s) => t + s.merchandise_amount + s.shipping_fee, 0) * 100) / 100,
  data: stops.map(s => ({ r: { mainOrder: s.order_numbers[0] }, monto: Math.round((s.merchandise_amount + s.shipping_fee) * 100) / 100 })) });
async function publicar(sheet, stops, modo = 'publish', c = B.c, extra = {}) {
  const p = { sheet_key: sheet, carrier_id: modo === 'dispatch' ? 'UCO' : 'INTERNO', responsable_id: modo === 'dispatch' ? null : RESP, vehicle_id: modo === 'dispatch' ? null : VEH,
    stops, pdf_model: modelo(stops), xlsx_model: modelo(stops), screen_model: modelo(stops), okd_cliente: 'tope-cc-v4', rules_version: RV.f, routing_rules_version: RV.r, ...extra };
  return J(`select row_to_json(x)::text from public.${modo === 'dispatch' ? 'dispatch_external_route' : 'publish_route'}(${lit(JSON.stringify(p))}::jsonb) x`, c);
}
const guardada = async sheet => {
  const r = (await q(`select id, number, status, sheet_snapshot->'models_stale' stale, sheet_snapshot->'pdf_model'->>'total' pdf_total from public.routes where sheet_key = $1`, [sheet]));
  const st = r.length ? await q(`select order_numbers o, merchandise_amount::float m, shipping_fee::float e from public.route_stops where route_id = $1 order by seq`, [r[0].id]) : [];
  return { hojas: r.length, id: r[0] && r[0].id, stale: r[0] && r[0].stale, pdf_total: r[0] && r[0].pdf_total, paradas: st.map(x => [x.o.join('+'), x.m, x.e]) };
};
const row = (main, doc, ship, sdoc, extra = {}) => ({ mainOrder: main, mainDoc: doc, shipOrder: ship || '', shipDoc: sdoc || '', hasShip: !!ship, cobradoMain: 'No', cobradoShip: 'No', ...extra });
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// D-01 PRUEBA DECISIVA · «Publicar hoja»: $100.000 + $10.000, la CC baja a $80.000 durante el clic → $70.000 + $10.000 = $80.000 guardados
await borrador('QA-D01', [row('70101', 'FAC [A] 0050-00000101', '70102', 'NDP [X] 0050-00000102')]);
const fl = await J(`select public.noc_sheet_floors(${lit(JSON.stringify({ sheet_key: 'QA-D01', okd_cliente: 'tope-cc-v4', stops: [stop(C.DEC, '70101', '70102', 100000, 10000)] }))}::jsonb)::text`);
await cargaCC({ [C.DEC]: 80000 });   // el saldo cambia entre la vista previa y el clic
const p1 = await publicar('QA-D01', [stop(C.DEC, '70101', '70102', 100000, 10000)]);
let g = await guardada('QA-D01');
res('D-01 decisiva «Publicar hoja»: vista previa $100.000 + $10.000, CC baja a $80.000 en el clic → se GUARDA $70.000 + $10.000 = $80.000 (sin rechazo)',
  !p1.ERR && igual(g.paradas, [['70101+70102', 70000, 10000]]) && g.stale === true, { vista_previa: fl && fl[0] && [fl[0].floor_main, fl[0].techo_main], publicar: p1.ERR || p1.number, guardada: g });
// D-02 la misma con «Despachar e imprimir» (dispatch_external_route)
await borrador('QA-D02', [row('70201', 'FAC [A] 0050-00000201', '70202', 'NDP [X] 0050-00000202')]);
await cargaCC({ [C.DEC2]: 80000 });
const p2 = await publicar('QA-D02', [stop(C.DEC2, '70201', '70202', 100000, 10000)], 'dispatch');
g = await guardada('QA-D02');
res('D-02 decisiva «Despachar e imprimir»: mismo caso → $70.000 + $10.000 = $80.000 guardados', !p2.ERR && igual(g.paradas, [['70201+70202', 70000, 10000]]), { despachar: p2.ERR || p2.number, guardada: g });
// D-03 doble clic / respuesta perdida: la misma llamada otra vez → la MISMA hoja, una sola
const p1b = await publicar('QA-D01', [stop(C.DEC, '70101', '70102', 100000, 10000)]);
g = await guardada('QA-D01');
res('D-03 doble clic / reintento tras respuesta perdida: devuelve la misma hoja y no crea otra', !p1b.ERR && p1b.id === p1.id && g.hojas === 1 && igual(g.paradas, [['70101+70102', 70000, 10000]]), { primera: p1.number, segunda: p1b.number || p1b.ERR, hojas: g.hojas });
// D-04 Lucero: el Constructor envía la NDP completa; se guarda la cuenta corriente $500.402,51
await borrador('QA-D04', [row('70301', 'NDP [X] 0050-00000301')]);
const p4 = await publicar('QA-D04', [stop(C.LUC, '70301', null, 565057.30, 0)]);
g = await guardada('QA-D04');
res('D-04 Lucero (datos reproducidos): se guarda $500.402,51', !p4.ERR && igual(g.paradas, [['70301', 500402.51, 0]]), { guardada: g, err: p4.ERR });
// D-05 pago parcial: se cobra el saldo pendiente de la FACTURA ($40.000), no el total del pedido ($100.000)
await borrador('QA-D05', [row('70401', 'FAC [A] 0050-00000401', null, null, { src: { mainTotal: 100000 } })]);
const p5 = await publicar('QA-D05', [stop(C.PAR, '70401', null, 100000, 0)]);
g = await guardada('QA-D05');
res('D-05 pago parcial: factura $100.000 con saldo $40.000 → se guarda $40.000 (saldo de la factura en Saldo comprobante)', !p5.ERR && igual(g.paradas, [['70401', 40000, 0]]), { guardada: g, err: p5.ERR });
// D-06 SALDO DEL PEDIDO vs FACTURA: la factura figura también en otro pedido → el piso ya NO es el total del pedido ($100.000)
await borrador('QA-D06', [row('70501', 'FAC [A] 0050-00000501', null, null, { src: { mainTotal: 100000 } })]);
const f6 = await J(`select public.noc_sheet_floors(${lit(JSON.stringify({ sheet_key: 'QA-D06', okd_cliente: 'tope-cc-v4', stops: [stop(C.COMP, '70501', null, 60000, 0)] }))}::jsonb)::text`);
const p6 = await publicar('QA-D06', [stop(C.COMP, '70501', null, 60000, 0)]);
g = await guardada('QA-D06');
res('D-06 nunca el total del pedido: piso sin «TOTAL_ORIGINAL_DEL_PEDIDO» y se guarda $60.000 (no $100.000)',
  !p6.ERR && igual(g.paradas, [['70501', 60000, 0]]) && !JSON.stringify(f6).includes('TOTAL_ORIGINAL_DEL_PEDIDO'), { piso: f6 && f6[0] && [f6[0].floor_main, f6[0].fuentes, f6[0].desconocidos], guardada: g });
// D-07 caso 28021: pedido sin factura ni saldo, cliente no identificado en CC, «Guardar importe» $94.941,00 → se publica con ese importe
await borrador('QA-D07', [row('28021', '', null, null, { src: { mainTotal: 120000 }, montoManual: true, montoMercaderiaManual: 94941, saldoRevisado: { amount: 94941, by: 'operario', at: '2026-12-10T10:00:00Z' } })]);
const f7 = await J(`select public.noc_sheet_floors(${lit(JSON.stringify({ sheet_key: 'QA-D07', okd_cliente: 'tope-cc-v4', stops: [stop('20995009999', '28021', null, 94941, 0)] }))}::jsonb)::text`);
const p7 = await publicar('QA-D07', [stop('20995009999', '28021', null, 94941, 0)]);
g = await guardada('QA-D07');
res('D-07 28021: «Guardar importe» $94.941,00 es el piso (IMPORTE_CONFIRMADO_OPERARIO) y se publica $94.941,00 sin rechazo',
  !p7.ERR && igual(g.paradas, [['28021', 94941, 0]]) && JSON.stringify(f7).includes('IMPORTE_CONFIRMADO_OPERARIO'), { piso: f7 && f7[0] && [f7[0].floor_main, f7[0].fuentes], guardada: g, err: p7.ERR });
// D-08 «Mercadería cobrada» y «Envío cobrado» independientes
await borrador('QA-D08', [row('70701', 'FAC [A] 0050-00000701', '70702', 'NDP [X] 0050-00000702', { cobradoMain: 'Sí' }), row('70711', 'FAC [A] 0050-00000711', '70712', 'NDP [X] 0050-00000712', { cobradoMain: 'Sí', cobradoShip: 'Sí' })]);
const p8 = await publicar('QA-D08', [stop(C.COB, '70701', '70702', 100000, 10000), stop(C.COB, '70711', '70712', 50000, 5000)]);
g = await guardada('QA-D08');
res('D-08 mercadería cobrada → $0 + envío pendiente $10.000; ambos cobrados → $0 + $0', !p8.ERR && igual(g.paradas, [['70701+70702', 0, 10000], ['70711+70712', 0, 0]]), { guardada: g, err: p8.ERR });
// D-09 NOC: la nota que cabe se consume; si en el clic la CC baja, la nota de esa parada se LIBERA (no se consume) y se guarda la CC
await borrador('QA-D09', [row('70801', 'FAC [A] 0050-00000801'), row('70811', 'FAC [A] 0050-00000811')]);
const nocs = [];
for (const [o, comp, cu] of [['70801', 'NOC [A] 0050-00000802', C.NOC], ['70811', 'NOC [A] 0050-00000812', C.NOC2]])
  nocs.push(await J(`select public.apply_credit_note(${lit(JSON.stringify({ sheet_key: 'QA-D09', cuit: cu, comp, issued_date: '2026-12-01', original_amount: 5000, available_amount: 5000, amount: 5000,
    order_numbers: [o], order_amount: 100000, cc_saldo: 95000, op_id: 'qa-noc-' + o, accept: true }))}::jsonb)::text`));
await cargaCC({ [C.NOC2]: 80000 });   // en el clic: el 2.º cliente baja a 80.000 (el 1.º sigue en 95.000 = factura − su nota)
const p9 = await publicar('QA-D09', [stop(C.NOC, '70801', null, 95000, 0), stop(C.NOC2, '70811', null, 95000, 0)]);
g = await guardada('QA-D09');
const apps9 = await q(`select n.comp, a.status, a.amount::float from public.credit_note_applications a join public.credit_notes n using (fingerprint) where a.sheet_key = 'QA-D09' order by n.comp`);
res('D-09 NOC: la que se reservó y cabe queda CONSUMIDA; la de la parada recortada por la CC queda LIBERADA; importes = CC repartida una vez',
  !p9.ERR && igual(g.paradas, [['70801', 95000, 0], ['70811', 80000, 0]]) && igual(apps9.map(a => a.status), ['CONSUMED', 'RELEASED']), { reservas: nocs.map(n => n && (n.status || n.code || n.ERR)), guardada: g, notas: apps9 });
// D-10 financiación propia: se conserva el exigible a la fecha ($45.000)
await borrador('QA-D10', [row('70901', 'FAC [A] 0050-00000901')]);
const p10 = await publicar('QA-D10', [stop(C.FIN, '70901', null, 90000, 0)]);
g = await guardada('QA-D10');
res('D-10 financiación propia: se guarda solo la cuota exigible $45.000', !p10.ERR && igual(g.paradas, [['70901', 45000, 0]]), { guardada: g, err: p10.ERR });
// D-11 dos sesiones simultáneas publicando la MISMA hoja → una sola hoja y un solo consumo
await borrador('QA-D11', [row('79001', 'FAC [A] 0050-00001001')]);
const c2 = new pg.Client({ host: '127.0.0.1', port: PORT, user: 'postgres', password: 'x', database: 'postgres' }); await c2.connect();
const c3 = new pg.Client({ host: '127.0.0.1', port: PORT, user: 'postgres', password: 'x', database: 'postgres' }); await c3.connect();
const [a11, b11] = await Promise.all([publicar('QA-D11', [stop(C.OTRA, '79001', null, 30000, 0)], 'publish', c2), publicar('QA-D11', [stop(C.OTRA, '79001', null, 30000, 0)], 'publish', c3)]);
g = await guardada('QA-D11');
res('D-11 dos sesiones simultáneas: una sola hoja ($30.000) y ambas sesiones reciben la misma', g.hojas === 1 && !a11.ERR && !b11.ERR && a11.id === b11.id && igual(g.paradas, [['79001', 30000, 0]]), { a: a11.number || a11.ERR, b: b11.number || b11.ERR, hojas: g.hojas });
// D-12 integridad: un pedido ya publicado en otra hoja no se puede reservar ni publicar en una nueva (protección de reservas)
const e12 = await borrador('QA-D12', [row('79001', 'FAC [A] 0050-00001001')]);
res('D-12 protección de reservas de otras hojas: el pedido 79001 (hoja QA-D11) no se reserva en QA-D12', !!e12 && /ERR/.test(e12), { error: e12 && e12.slice(0, 160) });
// D-13 PDF de la versión guardada: el modelo con los importes viejos se rechaza; con los guardados se acepta y queda vigente (una vez)
let r13 = null, r13b = null, r13c = null;
if (MODO === 'con') {
  const vieja = { pdf_model: modelo([stop(C.DEC, '70101', '70102', 100000, 10000)]) };
  const nueva = { pdf_model: modelo([stop(C.DEC, '70101', '70102', 70000, 10000)]) }; nueva.xlsx_model = nueva.pdf_model; nueva.screen_model = nueva.pdf_model;
  r13 = await J(`select public.route_refresh_models(${lit(p1.id)}::uuid, ${lit(JSON.stringify(vieja))}::jsonb)::text`);
  r13b = await J(`select public.route_refresh_models(${lit(p1.id)}::uuid, ${lit(JSON.stringify(nueva))}::jsonb)::text`);
  r13c = await J(`select public.route_refresh_models(${lit(p1.id)}::uuid, ${lit(JSON.stringify(nueva))}::jsonb)::text`);
}
g = await guardada('QA-D01');
res('D-13 PDF = versión guardada: modelo viejo ($110.000) RECHAZADO, modelo guardado ($80.000) aceptado; reintento sin cambios',
  !!(r13 && r13.ERR && /MODEL_MISMATCH/.test(r13.ERR)) && r13b && r13b.ok && r13c && r13c.repeated && g.stale === false && Number(g.pdf_total) === 80000, { viejo: r13 && (r13.ERR || r13).toString().slice(0, 120), nuevo: r13b, reintento: r13c, guardada: g });
// D-14 nunca se bloquea por cobranza: ningún rechazo NOC_PISO / NOC_TOPE_CC en toda la prueba y queda el registro del ajuste
const aud = await q(`select count(*)::int n from public.audit_log where action = 'COBRANZA_AJUSTADA_AL_PUBLICAR'`);
const rech = [p1, p2, p4, p5, p6, p7, p8, p9, p10].filter(x => x && x.ERR).map(x => x.ERR.slice(0, 80));
res('D-14 ninguna publicación rechazada por cobranza; cada ajuste queda registrado (COBRANZA_AJUSTADA_AL_PUBLICAR)', rech.length === 0 && aud[0].n >= 4, { rechazos: rech, registros: aud[0].n });
await c2.end(); await c3.end();
const pass = R.filter(r => r[1] === 'PASS').length;
console.log(`TOTAL ${pass} PASS / ${R.length - pass} FAIL · esperados 14 · modo ${MODO}`);
mkdirSync('QA/results', { recursive: true }); writeFileSync(`QA/results/definitivos_servidor_${MODO}.json`, JSON.stringify(R, null, 1));
await B.fin();
