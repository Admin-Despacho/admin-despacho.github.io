// SOLO PRUEBAS LOCALES · Regla «cuenta corriente supera la factura» (08) sobre la base IDÉNTICA a producción (03 a 07; huellas md5 verificadas).
// Datos FICTICIOS. Prueba la decisión del servidor en los tres momentos: reservar la NOC, revisar el borrador y publicar.
// Uso: node QA/regla_cc/prueba_servidor.mjs [con|sin]   (sin = solo 03 a 07: debe FALLAR; con = + 08: debe pasar)
import { base } from '../un_clic/base.mjs';
const MODO = process.argv[2] || 'con';
const PROD = ['03_publicar_en_un_clic_piso', '04_piso_carga_fallida_financiacion_aprobada', '05_marca_cobrada_manda', '06_marca_cobrada_pedido_mixto', '07_cobranza_por_concepto'].map(f => `propuestas/noc_saldo/${f}.sql`);
const B = await base({ dir: '/tmp/okd-regla-cc', port: 55447, aplicar: MODO === 'con' ? [...PROD, 'propuestas/noc_saldo/08_regla_cc_supera_factura.sql', 'propuestas/noc_saldo/09_tope_saldo_a_favor.sql', 'QA/regla_cc/activar_flags.sql'] : PROD });
const falla = async e => { console.error('ERROR:', e && e.message || e); try { await B.fin(); } catch { } process.exit(2); };
process.on('unhandledRejection', falla); process.on('uncaughtException', falla);
const q = async (s, a = []) => (await B.c.query(s, a)).rows;
const lit = x => x == null ? 'null' : "'" + String(x).replace(/'/g, "''") + "'";
const OP = 'e0000000-0000-0000-0000-000000000005';
await q(`create schema if not exists tst;
create or replace function tst.u(p uuid) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', p::text, true); perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'iat', extract(epoch from now())::bigint + 60)::text, true); end $$;
create or replace function tst.hf(u uuid, q text) returns text language plpgsql as $f$ declare o text; begin perform tst.u(u); set local role authenticated; begin execute q into o; exception when others then o := 'ERR ' || sqlerrm; end; reset role; return o; end $f$;
grant usage on schema tst to public; grant execute on all functions in schema tst to public;`);
const hf = async sql => { const r = (await q(`select tst.hf($1::uuid, $2) r`, [OP, sql]))[0].r; return r; };
const J = async sql => { const r = await hf(sql); if (r == null) return null; if (r.startsWith('ERR')) return { ERR: r }; return JSON.parse(r); };
const R = []; const res = (n, ok, d) => { R.push([n, ok ? 'PASS' : 'FAIL', JSON.stringify(d).slice(0, 900)]); console.log('..', n, '|', ok ? 'PASS' : 'FAIL', '|', JSON.stringify(d).slice(0, 900)); };
const ck = c => c.replace(/[\s\[\]-]/g, '').toUpperCase();
// ── carga diaria FICTICIA: Saldo comprobante (SC) + cuenta corriente (CC) + índice de Pedidos
let SC, CC;
async function cargaSC() { SC = (await q(`insert into public.com_ingests(kind, content_hash, file_name, loaded_at, by_user, at, status) values ('SC', 'qa-sc-' || clock_timestamp(), 'saldo.xlsx', clock_timestamp(), $1, now(), 'OK') returning id`, [OP]))[0].id; }
async function cargaCC(saldos) { CC = (await q(`insert into public.com_ingests(kind, content_hash, file_name, loaded_at, by_user, at, status) values ('CC', 'qa-cc-' || clock_timestamp(), 'cc.xlsx', clock_timestamp(), $1, now(), 'OK') returning id`, [OP]))[0].id;
  for (const [cu, s] of Object.entries(saldos)) await q(`insert into public.com_cc_balances(ingest_id, cuit, client_name, saldo, localidad) values ($1, $2, 'CLIENTE QA', $3, 'Junín')`, [CC, cu, s]); }
const doc = (cu, comp, imp, saldo, ingest, due = '2026-12-05') => q(`insert into public.com_sc_documents(doc_key, cuit, client_name, comp, comp_n, prefix, class, doc_date, due, amount, last_saldo, first_ingest_id, last_ingest_id, status)
  values ($1, $2, 'CLIENTE QA', $3, $4, $5, 'VENTA', '2026-11-25', $6, $7, $8, $9, $9, 'OK')`, [cu + '|' + ck(comp) + '|V' + due, cu, comp, ck(comp), comp.slice(0, 3), due, imp, saldo, ingest]);
let IMP; const indice = async (o, invs) => q(`insert into public.noc_order_invoices(import_id, order_number, invoices) values ($1, $2, $3)`, [IMP, o, invs]);
// borrador del operario con sus filas (= lo que guarda el Constructor)
async function borrador(sheet, rows) {
  const ords = rows.flatMap(r => [r.mainOrder, r.shipOrder].filter(Boolean));
  const r = await hf(`select public.reserve_orders(${lit(sheet)}, array[${ords.map(lit).join(',')}])::text`); if (r && r.startsWith('ERR')) throw new Error(r);
  await q(`update public.route_drafts set content = jsonb_build_object('rows', $2::jsonb) where client_sheet_key = $1`, [sheet, JSON.stringify(rows)]);
}
const noc = (sheet, cu, comp, amt, orders, opExtra = '') => J(`select public.apply_credit_note(${lit(JSON.stringify({ sheet_key: sheet, cuit: cu, comp, issued_date: '2026-11-20', original_amount: amt, available_amount: amt, amount: amt,
  order_numbers: orders, order_amount: 999999, cc_saldo: 0, op_id: 'noc-' + sheet + '-' + comp + opExtra, accept: true }))}::jsonb)::text`);
const nota = comp => q(`select remaining_amount::float r, reserved_amount::float res, consumed_amount::float c from public.credit_notes where comp = $1`, [comp]).then(x => x[0] || null);
const reservas = sheet => q(`select n.comp, a.amount::float, a.status from public.credit_note_applications a join public.credit_notes n using (fingerprint) where a.sheet_key = $1 order by n.comp`, [sheet]);
const pisos = (sheet, stops) => J(`select public.noc_sheet_floors(${lit(JSON.stringify({ sheet_key: sheet, stops }))}::jsonb)::text`);

await q(`set session_replication_role = replica`);
IMP = (await q(`insert into public.noc_order_imports(file_hash, imported_by) values (repeat('c', 64), $1) returning id`, [OP]))[0].id;
await cargaSC();
// Clientes y comprobantes ficticios
const C1 = '20990027883', C2 = '20990027905', C3a = '20990027915', C3b = '20990027925', C4 = '20990027935', C5 = '20990027945', C6 = '20990027955', C7 = '20990027965', C8 = '20990027975', C9 = 'DNI:30111222';
await doc(C1, 'FAC [A] 0020-00002452', 39528, 39528, SC); await doc(C1, 'NDP [X] 0020-00009053', 18000, 18000, SC);
await indice('27889', ['FAC [A] 0020-00002452']); await indice('27891', ['NDP [X] 0020-00009053']);
await doc(C1, 'FAC [A] 0020-00002552', 39528, 39528, SC); await doc(C1, 'NDP [X] 0020-00009153', 18000, 18000, SC); await indice('28889', ['FAC [A] 0020-00002552']); await indice('28891', ['NDP [X] 0020-00009153']);   // otra hoja del mismo cliente (borrador antiguo)
await doc(C2, 'FAC [A] 0020-00003001', 100000, 60000, SC); await indice('30001', ['FAC [A] 0020-00003001']);                                  // pago parcial $40.000
await doc(C3a, 'FAC [A] 0020-00003101', 100000, 100000, SC); await indice('31001', ['FAC [A] 0020-00003101']);                              // CC $100.000,01
await doc(C3b, 'FAC [A] 0020-00003201', 100000, 100000, SC); await indice('32001', ['FAC [A] 0020-00003201']);                              // CC $100.000 exactos
const SCvieja = SC; await doc(C4, 'FAC [A] 0020-00003301', 50000, 50000, SCvieja);                                                          // saldada: la última carga ya no la trae
await doc(C4, 'NDP [X] 0020-00009301', 4000, 4000, SCvieja); await indice('33001', ['FAC [A] 0020-00003301']); await indice('33002', ['NDP [X] 0020-00009301']);
await doc(C5, 'FAC [A] 0020-00003401', 50000, 50000, SC); await doc(C5, 'FAC [A] 0020-00003402', 300000, 120000, SC);                      // dos facturas, saldos distintos
await indice('34001', ['FAC [A] 0020-00003401', 'FAC [A] 0020-00003402', 'FAC [A] 0020-00003401']);                                          // repetida: se suma UNA vez
await doc(C5, 'FAC [A] 0020-00003411', 80000, 80000, SC); await indice('34011', ['FAC [A] 0020-00003411']);                                  // otra del mismo cliente
await doc(C6, 'FAC [A] 0020-00003501', 90000, 45000, SC, '2026-12-01'); await doc(C6, 'FAC [A] 0020-00003501', 90000, 45000, SC, '2027-01-15');   // financiación propia (2 cuotas)
await indice('35001', ['FAC [A] 0020-00003501']);
await q(`insert into public.financing_plans(client_key, client_name, comp, comp_label, status, parts, source_pending) values ($1, 'CLIENTE QA', $2, $3, 'ACTIVO', $4::jsonb, 90000)`,
  [C6, ck('FAC [A] 0020-00003501'), 'FAC [A] 0020-00003501', JSON.stringify([{ due: '2026-12-01', q: 1, s: 45000 }, { due: '2027-01-15', q: 2, s: 45000 }])]);
await doc(C7, 'FAC [A] 0020-00003601', 100000, 100000, SC); await indice('36001', ['FAC [A] 0020-00003601']);                              // NOC válida (CC menor)
await doc(C8, 'FAC [A] 0020-00003701', 100000, 100000, SC); await indice('37001', ['FAC [A] 0020-00003701']);                              // cambio de saldo
await doc(C9, 'FAC [B] 0020-00003801', 70000, 70000, SC); await indice('38001', ['FAC [B] 0020-00003801']);                                 // cliente con DNI
const C10 = '20990027985'; await doc(C10, 'FAC [A] 0020-00003901', 10000, 10000, SC); await indice('39001', ['FAC [A] 0020-00003901']);   // CC muy superior, pero sin carga completa
// NOC abiertas (no reflejadas)
for (const [cu, comp, n] of [[C1, 'NOC [A] 0020-00000444', 10253], [C1, 'NOC [A] 0020-00000445', 13100.40], [C2, 'NOC [A] 0020-00000601', 15000], [C3a, 'NOC [A] 0020-00000611', 5000], [C3b, 'NOC [A] 0020-00000621', 5000],
  [C4, 'NOC [A] 0020-00000631', 3000], [C5, 'NOC [A] 0020-00000641', 7000], [C6, 'NOC [A] 0020-00000651', 6000], [C7, 'NOC [A] 0020-00000661', 9000], [C8, 'NOC [A] 0020-00000671', 4000], [C8, 'NOC [A] 0020-00000672', 2500], [C9, 'NOC [B] 0020-00000681', 1000], [C10, 'NOC [A] 0020-00000691', 1000]])
  await doc(cu, comp, -n, -n, SC);
// la última carga del Saldo comprobante (la de C4 ya no trae su factura ni su envío: saldados)
const SCnueva = (await q(`insert into public.com_ingests(kind, content_hash, file_name, loaded_at, by_user, at, status) values ('SC', 'qa-sc-nueva', 'saldo.xlsx', clock_timestamp(), $1, now(), 'OK') returning id`, [OP]))[0].id;
await q(`update public.com_sc_documents set last_ingest_id = $1 where not (cuit = $2 and comp = 'FAC [A] 0020-00003301')`, [SCnueva, C4]);   // C4 figura en la carga sin su factura (saldada); el envío sigue pendiente
const CCBASE = { [C1]: 4750712.41, [C2]: 150000, [C3a]: 100000.01, [C3b]: 100000, [C4]: 250000, [C5]: 200000, [C6]: 400000, [C7]: 80000, [C8]: 100000, [C9]: 500000, [C10]: 500000 };
await cargaCC(CCBASE);
await q(`set session_replication_role = origin`);
const fila = (o, envio = null, extra = {}) => ({ mainOrder: o, shipOrder: envio, mainDoc: null, ...extra });

// ── 01-000059 (ficticio): CC $4.750.712,41 > factura $39.528,00 íntegramente pendiente · NOC $10.253 + $13.100,40 · envío $18.000
await borrador('QA-59', [fila('27889', '27891')]);
const a1 = await noc('QA-59', C1, 'NOC [A] 0020-00000444', 10253, ['27889', '27891']), a2 = await noc('QA-59', C1, 'NOC [A] 0020-00000445', 13100.40, ['27889', '27891']);
const p59 = await pisos('QA-59', [{ order_numbers: ['27889', '27891'], ship_order: '27891', client_key: C1 }]);
res('RC-01 01-000059: las DOS notas se descartan al reservar ($0 reservado); mercadería $39.528,00 + envío $18.000,00 = $57.528,00',
  a1 && a1.ok === false && a1.code === 'NOC_REGLA_CC' && a1.applied === 0 && a2 && a2.ok === false && a2.applied === 0 && !(await reservas('QA-59')).length && Number(p59[0].floor_main) === 39528 && Number(p59[0].floor_ship) === 18000,
  { a1, a2, reservas: await reservas('QA-59'), pisos: p59[0] });
// ── CC $150.000, factura $100.000 con pago parcial $40.000 (saldo $60.000), NOC $15.000
await borrador('QA-PARCIAL', [fila('30001')]);
const b1 = await noc('QA-PARCIAL', C2, 'NOC [A] 0020-00000601', 15000, ['30001']); const pb = await pisos('QA-PARCIAL', [{ order_numbers: ['30001'], client_key: C2 }]);
res('RC-02 pago parcial: mercadería a cobrar $60.000 (saldo pendiente exacto) y la nota queda intacta', b1.ok === false && b1.code === 'NOC_REGLA_CC' && Number(pb[0].floor_main) === 60000 && !(await nota('NOC [A] 0020-00000601') || {}).res,
  { b1, piso: pb[0], nota: await nota('NOC [A] 0020-00000601') });
// ── CC $100.000,01 vs $100.000 exactos
await borrador('QA-CENT', [fila('31001')]); await borrador('QA-IGUAL', [fila('32001')]);
const c1 = await noc('QA-CENT', C3a, 'NOC [A] 0020-00000611', 5000, ['31001']), c2 = await noc('QA-IGUAL', C3b, 'NOC [A] 0020-00000621', 5000, ['32001']);
res('RC-03 un centavo: CC $100.000,01 activa la regla (NOC descartada); CC $100.000 exactos conserva la regla vigente (NOC reservada)',
  c1.ok === false && c1.code === 'NOC_REGLA_CC' && c2.ok === true && c2.applied === 5000, { c1: [c1.ok, c1.code], c2: [c2.ok, c2.applied] });
// ── CC superior, factura ya saldada y envío pendiente $4.000 (y envío cobrado → $0)
await borrador('QA-SALDADA', [fila('33001', '33002')]);
const d1 = await noc('QA-SALDADA', C4, 'NOC [A] 0020-00000631', 3000, ['33001', '33002']);
const pd = await pisos('QA-SALDADA', [{ order_numbers: ['33001', '33002'], ship_order: '33002', client_key: C4 }]);
await q(`update public.route_drafts set content = jsonb_build_object('rows', $2::jsonb) where client_sheet_key = $1`, ['QA-SALDADA', JSON.stringify([fila('33001', '33002', { cobradoShip: 'Sí' })])]);
const pd2 = await pisos('QA-SALDADA', [{ order_numbers: ['33001', '33002'], ship_order: '33002', client_key: C4 }]);
await q(`update public.route_drafts set content = jsonb_build_object('rows', $2::jsonb) where client_sheet_key = $1`, ['QA-SALDADA', JSON.stringify([fila('33001', '33002')])]);
res('RC-04 factura saldada: mercadería $0 + envío $4.000 = $4.000; con el envío marcado cobrado, $0; la NOC no se aplica',
  d1.ok === false && Number(pd[0].floor_main) === 0 && Number(pd[0].floor_ship) === 4000 && Number(pd2[0].floor_main) === 0 && Number(pd2[0].floor_ship) === 0, { d1: [d1.ok, d1.code], piso: pd[0], envio_cobrado: pd2[0] });
// ── dos facturas del mismo cliente, saldos distintos (una supera, otra no): regla vigente para el pedido; cada saldo UNA vez
await borrador('QA-DOS', [fila('34001')]);
const e1 = await noc('QA-DOS', C5, 'NOC [A] 0020-00000641', 7000, ['34001']); const pe = await pisos('QA-DOS', [{ order_numbers: ['34001'], client_key: C5 }]);
const reg = MODO === 'con' ? (await q(`select public._noc_regla_cc('34001', $1, 'QA-DOS') r`, [C5]))[0].r : null;
res('RC-05 dos facturas: cada una se evalúa sola ($50.000 supera, $300.000 no); piso = $50.000 + $120.000 una sola vez; la NOC sigue la regla vigente',
  Number(pe[0].floor_main) === 170000 && e1.ok === true, { e1: [e1.ok, e1.applied, e1.code], piso: pe[0].floor_main, regla: reg });
await hf(`select public.release_credit_note('QA-DOS', ${lit(e1.fingerprint)})::text`);
// ── financiación propia: CC $400.000 > factura $90.000 → NOC descartada; piso = exigible a la fecha (cuota vencida $45.000)
await borrador('QA-FIN', [fila('35001')]);
const f1 = await noc('QA-FIN', C6, 'NOC [A] 0020-00000651', 6000, ['35001']); const pf = await pisos('QA-FIN', [{ order_numbers: ['35001'], client_key: C6 }]);
res('RC-06 financiación propia: se conserva el exigible a la fecha ($45.000) y la NOC no lo reduce', f1.ok === false && Number(pf[0].floor_main) === 45000, { f1: [f1.ok, f1.code], piso: pf[0] });
// ── NOC válida fuera de la condición (CC $80.000 < factura $100.000)
await borrador('QA-VALIDA', [fila('36001')]);
const g1 = await noc('QA-VALIDA', C7, 'NOC [A] 0020-00000661', 9000, ['36001']);
res('RC-07 NOC válida fuera de la condición nueva: se reserva como siempre', g1.ok === true && g1.applied === 9000, g1);
// ── borrador antiguo con una nota reservada (antes de la regla) → al abrirlo se libera SOLO esa reserva
await borrador('QA-ANTIGUO', [fila('28889', '28891')]);
// = la reserva que hizo la versión VIGENTE antes de la regla (en «con»: la función vigente renombrada, llamada en la misma transacción como el operario)
const RES0 = { sheet_key: 'QA-ANTIGUO', cuit: C1, comp: 'NOC [A] 0020-00000444', issued_date: '2026-11-20', original_amount: 10253, available_amount: 10253, amount: 10253, order_numbers: ['28889', '28891'], order_amount: 57528, cc_saldo: 4750712.41, op_id: 'antigua-444', accept: true };
await q('begin'); await q(`select tst.u($1::uuid)`, [OP]);
const h0 = JSON.parse((await q(`select public.${MODO === 'con' ? '_apply_credit_note_v07' : 'apply_credit_note'}($1::jsonb)::text r`, [JSON.stringify(RES0)]))[0].r); await q('commit');
const antes = await reservas('QA-ANTIGUO');
const rv = MODO === 'con' ? await J(`select public.noc_review_sheet('QA-ANTIGUO')::text`) : { ERR: 'noc_review_sheet no existe en producción' };
const despues = await reservas('QA-ANTIGUO'), n444 = await nota('NOC [A] 0020-00000444');
res('RC-08 borrador antiguo: al abrirlo se libera la reserva que ya no corresponde (solo la de esa hoja) y la nota recupera su disponible',
  antes.length === 1 && antes[0].status === 'RESERVED' && rv && rv.liberadas && rv.liberadas.length === 1 && despues[0].status === 'RELEASED' && n444 && n444.res === 0 && n444.r === 10253,
  { reserva_antigua: h0, antes, review: rv, despues, nota: n444 });
// ── cambio de saldo entre la reserva y la publicación: CC $100.000 (= factura) → reservada; nueva carga CC $100.000,01 → se libera al publicar
await borrador('QA-CAMBIO', [fila('37001')]);
const i1 = await noc('QA-CAMBIO', C8, 'NOC [A] 0020-00000671', 4000, ['37001']);
await q(`set session_replication_role = replica`); await cargaCC({ ...CCBASE, [C8]: 100000.01 }); await q(`set session_replication_role = origin`);   // nueva carga COMPLETA: solo cambia C8
// = lo que hace publish_route / dispatch_external_route dentro de su transacción (noc_check_publication no se llama suelta)
let chk = null; await q('begin'); await q(`select tst.u($1::uuid)`, [OP]);
try { await q(`select public.noc_check_publication($1::jsonb)`, [JSON.stringify({ sheet_key: 'QA-CAMBIO', stops: [{ stop_type: 'PEDIDO', order_numbers: ['37001'], client_key: C8, merchandise_amount: 100000, shipping_fee: 0 }] })]); await q('commit'); }
catch (e) { chk = 'ERR ' + e.message; await q('rollback'); }
const i2 = await reservas('QA-CAMBIO');
res('RC-09 cambio de saldo entre reserva y publicación: la validación de la publicación libera la reserva ($0 consumido) y la parada sale por el saldo exacto',
  i1.ok === true && (chk === null || chk === '') && i2.length === 1 && i2[0].status === 'RELEASED', { reserva: [i1.ok, i1.applied], check: chk, reservas: i2 });
// ── reintento y doble clic de la reserva: misma respuesta, nada reservado
const j1 = await noc('QA-59', C1, 'NOC [A] 0020-00000444', 10253, ['27889', '27891']), j2 = await noc('QA-59', C1, 'NOC [A] 0020-00000444', 10253, ['27889', '27891']);
res('RC-10 reintento / doble clic al reservar: la misma decisión, $0 reservado', j1.ok === false && j2.ok === false && !(await reservas('QA-59')).length, { j1, j2 });
// ── DNI
await borrador('QA-DNI', [fila('38001')]);
const k1 = await noc('QA-DNI', C9, 'NOC [B] 0020-00000681', 1000, ['38001']);
res('RC-11 cliente con DNI: la cuenta corriente se cruza por el documento (DNI:)', k1.ok === false && k1.code === 'NOC_REGLA_CC', { k1, regla: MODO === 'con' ? (await q(`select public._noc_regla_cc('38001', $1, 'QA-DNI') r`, [C9]))[0].r : null, cc: await q(`select cuit, saldo::float from public.com_cc_balances where cuit like 'DNI%'`) });
// ── sin datos verificados de cuenta corriente → regla vigente (nunca cero)
await borrador('QA-SINCC', [fila('39001')]);
await q(`set session_replication_role = replica`); await q(`update public.com_ingests set status = 'ERROR' where kind = 'CC'`); await q(`set session_replication_role = origin`);
const l1 = await noc('QA-SINCC', C10, 'NOC [A] 0020-00000691', 1000, ['39001']);
await q(`set session_replication_role = replica`); await q(`update public.com_ingests set status = 'OK' where kind = 'CC'`); await q(`set session_replication_role = origin`);
res('RC-12 sin carga completa de cuenta corriente: no se activa la regla (regla vigente, el dato desconocido no se toma como cero)', l1.ok === true, { l1: [l1.ok, l1.applied, l1.code] });
await hf(`select public.release_credit_note('QA-SINCC', ${lit(l1.fingerprint)})::text`);

const ok = R.filter(r => r[1] === 'PASS').length; console.log(`TOTAL ${ok} PASS / ${R.length - ok} FAIL · ${MODO === 'con' ? 'con 08 + 09 (interruptores encendidos)' : 'producción (03 a 07)'}`);
await B.fin(); process.exit(ok === R.length ? 0 : 1);
