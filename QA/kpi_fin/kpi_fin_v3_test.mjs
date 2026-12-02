// SOLO PRUEBAS LOCALES · KPI de financiación otorgada · regresión V2 → V3 → V4. Los mismos escenarios contra v2, v3 o v4.
// Base con la misma cadena que producción. Datos FICTICIOS. Uso: node QA/kpi_fin/kpi_fin_v3_test.mjs [v2|v3|v4|v5]
// v4: cada carga sintética registra sus días de emisión (com_sc_cobertura_dia) como lo haría la ingesta real con un archivo completo.
import { base } from './base.mjs';
import { readFileSync } from 'node:fs';
const VER = process.argv[2] || 'v4';
const MIG = { v2: 'QA/kpi_fin/v2_referencia.sql', v3: 'QA/kpi_fin/v3_referencia.sql', v4: 'QA/kpi_fin/v4_referencia.sql', v5: 'propuestas/comercial/20261202000500_comercial_kpi_financiacion_otorgada_v5.sql' }[VER];
const REV = { v4: 'QA/kpi_fin/v4_reversion_referencia.sql', v5: 'propuestas/comercial/REVERSION_20261202000500_comercial_kpi_financiacion_otorgada_v5.sql' }[VER] || 'QA/kpi_fin/v3_reversion_referencia.sql';
const V5 = VER === 'v5';   // V5: ningún mes se certifica; el mismo importe se muestra como IDENTIFICADO con cobertura parcial, sin piso ni techo
const cert = (k, amt) => V5 ? (k.status === 'COBERTURA_PARCIAL' && Number(k.identificado) === amt && k.floor === undefined && k.ceiling === undefined) : (k.status === 'OK' && Number(k.amount) === amt);
const T = n => V5 ? n + ' [V5: sin certificación → el mismo importe IDENTIFICADO, cobertura parcial, sin piso ni techo]' : n;
const NUEVA = VER !== 'v2';   // V3 y V4 corrigen los hallazgos de la V2
const U = 'e0000000-0000-0000-0000-000000000005';
const R = []; const res = (n, ok, d = '') => R.push({ n, ok: !!ok, d: typeof d === 'string' ? d : JSON.stringify(d) });
const B = await base({ dir: (process.env.OKD_PGDIR || '/tmp') + '/okd-kpifin3', aplicar: [MIG] });
const q = async (s, a = []) => (await B.c.query(s, a)).rows;
let seq = 0;
// una carga: fecha de importación, ventana de emisión del CONTENIDO [date_min, date_max], hash, estado
async function carga(importada, dmin, dmax, hash, estado = 'OK', canceladas = true) { seq++;
  const id = (await q(`insert into public.com_ingests(kind, content_hash, file_name, loaded_at, by_user, at, status, date_min, date_max) values ('SC', $1, $2, $3::timestamptz + make_interval(secs => $6), '${U}', $3::timestamptz + make_interval(secs => $6), $4, $5::date, $7::date) returning id`,
    [hash, 'saldo_' + hash + '.xlsx', importada + ' 12:00-03', estado, dmin, seq, dmax]))[0].id;
  if (VER === 'v4' && dmin && dmax) await q(`insert into public.com_sc_cobertura_dia(ingest_id, dia, venta_cancelada) select $1, g::date, $4 from generate_series($2::date, $3::date, '1 day') g`, [id, dmin, dmax, canceladas]);
  return id; }
const cli = (nombre, tipo, docu, cuit) => q(`insert into public.com_clients(erp_id, razon_social, doc_type, doc_number, doc_valid, cuit, status, search_text) values ($1, $2, $3, $4, true, $5, 'ACTIVO', $2)`, ['QA-' + nombre, nombre, tipo, docu, cuit]);
// fila (cuota): documento, comprobante, clase, emisión, importe ORIGINAL, vencimiento, saldo, primera y última carga
const cuota = (cu, comp, cls, fecha, imp, vto, saldo, prim, ult) => q(`insert into public.com_sc_documents(doc_key, cuit, client_name, comp, comp_n, prefix, class, doc_date, due, amount, last_saldo, first_ingest_id, last_ingest_id, seen_count, status, part_key)
  values ($1, $2, 'QA', $3, $4, left($3, 3), $5, $6::date, $7::date, $8, $9, $10, $11, 1, 'OK', 'V' || $7::text)`, [cu + '|' + comp.replace(/[\s\[\]-]/g, '') + '|V' + vto, cu, comp, comp.replace(/[\s\[\]-]/g, ''), cls, fecha, vto, imp, saldo, prim, ult]);
const presencia = (cu, comp, vto, ingest) => q(`insert into public.com_sc_presencia(ingest_id, doc_key) values ($1, $2) on conflict do nothing`, [ingest, cu + '|' + comp.replace(/[\s\[\]-]/g, '') + '|V' + vto]);
const kpi = async (nombre, at) => (await q(`select public._com_kpi_raw((select id from public.com_clients where razon_social = $1), $2::timestamptz) k`, [nombre, at]))[0].k;
try {
  await q(`set session_replication_role = replica; update public.com_settings set kpi_mode = 'PROVISORIO' where id = 'DEFAULT'`);
  // ===== R-01 · 31 archivos DISTINTOS, todos importados el 03/08, con una fecha máxima de emisión distinta para cada día de julio =====
  for (let d = 1; d <= 31; d++) await carga('2026-08-03', '2026-02-01', '2026-07-' + String(d).padStart(2, '0'), 'JUL-' + d);
  await cli('QA JULIO', 'CUIT', '30910000011', '30910000011');
  const k1 = await kpi('QA JULIO', '2026-08-10 12:00-03');
  res(`R-01 31 archivos distintos importados el 03/08, cada uno con date_max en un día distinto de julio: ${!NUEVA ? 'la V2 da covered:true y certifica (defecto)' : 'cobertura PARCIAL, sin piso ni techo'}`,
    !NUEVA ? (k1.coverage && k1.coverage.covered === true && k1.coverage.capturas_del_mes === 31 && k1.status === 'OK')
                 : (k1.status === 'COBERTURA_PARCIAL' && k1.floor === undefined && k1.ceiling === undefined && k1.resumen === 'Sin financiación identificada en las cargas disponibles'),
    { status: k1.status, covered: k1.coverage && k1.coverage.covered, capturas: k1.coverage && k1.coverage.capturas_del_mes, resumen: k1.resumen, detalle: k1.detail });
  // ===== R-02 · evidencia INTERMEDIA: primera y última carga NO válidas; las dos cuotas juntas en una carga intermedia OK =====
  const e1 = await carga('2026-09-02', '2026-03-01', '2026-09-02', 'SEP-ERR1', 'ERROR'), e2 = await carga('2026-09-03', '2026-03-01', '2026-09-03', 'SEP-OK'), e3 = await carga('2026-09-04', '2026-03-01', '2026-09-04', 'SEP-ERR2', 'ERROR');
  await cli('QA INTERMEDIA', 'CUIT', '30910000022', '30910000022');
  for (const v of ['2026-09-15', '2026-09-29']) { await cuota('30910000022', 'FAC [A] 0040-00000001', 'VENTA', '2026-08-20', 80000, v, 40000, e1, e3); await presencia('30910000022', 'FAC [A] 0040-00000001', v, e2); }
  const k2 = await kpi('QA INTERMEDIA', '2026-09-05 12:00-03'), op2 = (k2.ops || []).find(o => o.comprobante === 'FAC [A] 0040-00000001');
  res(`R-02 dos cuotas juntas SOLO en una carga intermedia OK (primera y última no válidas): ${!NUEVA ? 'la V2 la DESCARTA (defecto)' : 'suma $80.000 UNA vez con la evidencia intermedia'}`,
    !NUEVA ? (!op2 && Number(k2.identificado || k2.amount || 0) === 0) : (op2 && op2.estado === 'OTORGADA' && Number(k2.identificado ?? k2.amount) === 80000),
    { status: k2.status, op: op2 || null, identificado: k2.identificado, amount: k2.amount });
  if (NUEVA) {
    // ===== R-03 · las dos cuotas en cargas válidas, pero NUNCA juntas → A verificar =====
    const n1 = await carga('2026-09-05', '2026-03-01', '2026-09-05', 'SEP-N1'), n2 = await carga('2026-09-06', '2026-03-01', '2026-09-06', 'SEP-N2');
    await cli('QA SEPARADAS', 'CUIT', '30910000033', '30910000033');
    await cuota('30910000033', 'FAC [A] 0040-00000002', 'VENTA', '2026-08-21', 60000, '2026-09-20', 30000, n1, n1);
    await cuota('30910000033', 'FAC [A] 0040-00000002', 'VENTA', '2026-08-21', 60000, '2026-10-04', 30000, n2, n2);
    const k3 = await kpi('QA SEPARADAS', '2026-09-07 12:00-03'), av3 = (k3.a_verificar || []).find(o => o.comprobante === 'FAC [A] 0040-00000002');
    res('R-03 las dos cuotas aparecen en cargas válidas pero NUNCA juntas → «A verificar» (no suma) con el motivo', av3 && av3.motivo === 'ninguna carga conservada contiene dos de sus cuotas juntas' && Number(k3.identificado) === 0, { av: av3, identificado: k3.identificado });
    // ===== CERTIFICACIÓN POR VENTANA (octubre) =====
    const o1 = await carga('2026-10-25', '2026-04-01', '2026-10-24', 'OCT-25');                 // carga previa (durante octubre)
    const W = await carga('2026-11-03', '2026-06-01', '2026-11-02', 'NOV-03');                 // generada DESPUÉS del 31/10, ventana desde 01/06
    await cli('QA CERTIFICADO', 'CUIT', '30910000044', '30910000044'); await cli('QA SIN OPERACIONES', 'CUIT', '30910000055', '30910000055');
    await cli('QA DNI', 'DNI', '31222333', null); await cli('QA DESAPARECE', 'CUIT', '30910000066', '30910000066'); await cli('QA CONTRADICTORIO', 'CUIT', '30910000077', '30910000077');
    for (const v of ['2026-10-20', '2026-11-03', '2026-11-17']) await cuota('30910000044', 'FAC [A] 0041-00000001', 'VENTA', '2026-10-05', 613949.25, v, 204649.75, W, W);   // $613.949,25 repetido en 3 cuotas
    for (const v of ['2026-10-27', '2026-11-03']) await cuota('30910000044', 'NDP [X] 0041-00000002', 'VENTA', '2026-10-20', 100000, v, 0, o1, W);              // CANCELADA: sigue listada con saldo 0
    await cuota('30910000044', 'FAC [A] 0041-00000003', 'VENTA', '2026-10-22', 70000, '2026-10-22', 0, W, W);                                                      // venta común
    for (const v of ['2026-10-25', '2026-11-08']) await cuota('30910000044', 'NOC [A] 0041-00000004', 'NOTA_CREDITO', '2026-10-11', 30000, v, 15000, W, W);      // NOC: excluida
    for (const v of ['2026-10-26', '2026-11-09']) await cuota('30910000044', 'REC [X] 0041-00000005', 'PAGO', '2026-10-12', 40000, v, 0, W, W);                    // recibo: excluido
    for (const v of ['2026-10-30', '2026-11-13']) await cuota('DNI:31222333', 'FAC [B] 0041-00000006', 'VENTA', '2026-10-16', 50000, v, 25000, W, W);             // cliente con DNI
    const kc = await kpi('QA CERTIFICADO', '2026-11-30 12:00-03');
    res(T('V-01 TOTAL MENSUAL VERIFICABLE: la carga del 03/11 (emisiones hasta el 02/11 ⇒ generada después del 31/10; ventana desde el 01/06; lista ventas canceladas) certifica octubre: $613.949,25 (3 cuotas, UNA vez) + $100.000 (NDP ya CANCELADA) = $713.949,25, con piso y techo; la venta común, la NOC y el recibo no suman'),
      cert(kc, 713949.25) && (V5 || (kc.floor !== undefined && kc.ceiling !== undefined)) && kc.titulo === 'Financiación propia otorgada en octubre de 2026' && (kc.ops || []).length === 2 && (V5 ? true : VER === 'v4' ? kc.coverage.covered === true : Number(kc.coverage.carga) === Number(W)),
      { status: kc.status, amount: kc.amount, floor: kc.floor, ops: (kc.ops || []).map(o => [o.comprobante, o.importe, o.cuotas]), coverage: kc.coverage });
    const k0 = await kpi('QA SIN OPERACIONES', '2026-11-30 12:00-03');
    res(T('V-02 mes certificado y cliente sin operaciones → $0 CERTIFICADO (con piso y techo)'), cert(k0, 0) && (!V5 || k0.resumen === 'Sin financiación identificada en las cargas disponibles'), { status: k0.status, amount: k0.amount });
    const kd = await kpi('QA DNI', '2026-11-30 12:00-03');
    res(T('V-03 cliente con DNI (clave «DNI:…») → cruce exacto: $50.000 certificados'), cert(kd, 50000), { status: kd.status, amount: kd.amount, detalle: kd.detail });
    const kpre = await kpi('QA CERTIFICADO', '2026-11-02 12:00-03');
    res('V-04 la misma consulta ANTES de que exista esa carga (02/11): no se certifica; muestra el capital identificado con cobertura parcial', kpre.status === 'COBERTURA_PARCIAL' && kpre.floor === undefined && /cobertura parcial$/.test(kpre.resumen || ''), { status: kpre.status, resumen: kpre.resumen });
    // documento COMPARTIDO: dos registros del padrón con el mismo DNI → no se atribuye
    await cli('QA DNI COMPARTIDO 1', 'DNI', '32444555', null); await cli('QA DNI COMPARTIDO 2', 'DNI', '32444555', null);
    const ks = await kpi('QA DNI COMPARTIDO 1', '2026-11-30 12:00-03');
    res('V-05 DNI COMPARTIDO por dos registros del padrón → no se atribuye (mensaje vigente), sin importe', ks.status === 'SIN_HISTORIAL' && /DNI compartido/.test(ks.detail || '') && ks.amount === undefined, ks);
    // financiación de octubre vista en noviembre que luego desaparece (y vuelve a verse en varias cargas): UNA vez
    const n5 = await carga('2026-11-05', '2026-06-01', '2026-11-04', 'NOV-05'), n6 = await carga('2026-11-06', '2026-06-01', '2026-11-05', 'NOV-06');
    for (const v of ['2026-11-11', '2026-11-25']) { await cuota('30910000066', 'FAC [A] 0041-00000007', 'VENTA', '2026-10-28', 90000, v, 0, n5, n6); await presencia('30910000066', 'FAC [A] 0041-00000007', v, n5); }
    const kx = await kpi('QA DESAPARECE', '2026-11-30 12:00-03');
    res(T('V-06 financiación emitida el 28/10, vista en cargas de noviembre (repetida) y luego ausente de la última: cuenta UNA vez en octubre ($90.000)'), cert(kx, 90000) && (kx.ops || []).length === 1, { status: kx.status, amount: kx.amount });
    // importes contradictorios → A verificar y el mes NO se certifica para ese cliente
    await cuota('30910000077', 'FAC [A] 0041-00000008', 'VENTA', '2026-10-09', 70000, '2026-10-23', 35000, W, W); await cuota('30910000077', 'FAC [A] 0041-00000008', 'VENTA', '2026-10-09', 71000, '2026-11-06', 35000, W, W);
    const kk = await kpi('QA CONTRADICTORIO', '2026-11-30 12:00-03'), av = (kk.a_verificar || [])[0] || {};
    res('V-07 importe original CONTRADICTORIO entre cuotas, aun con el mes certificado → «A verificar» (no suma) y cobertura parcial sin piso ni techo', kk.status === 'COBERTURA_PARCIAL' && av.motivo === 'importe original o fecha de emisión contradictorios entre cuotas' && kk.floor === undefined, { status: kk.status, av });
    // ===== CONTRAEJEMPLOS DE CERTIFICACIÓN =====
    const s1 = await carga('2026-10-02', '2026-06-01', '2026-10-01', 'SOLO-PENDIENTES', 'OK', false);   // ventana completa de septiembre pero SIN ventas canceladas
    await cuota('30910000044', 'FAC [A] 0041-00000009', 'VENTA', '2026-09-15', 10000, '2026-09-30', 10000, s1, s1);
    const kv = await kpi('QA SIN OPERACIONES', '2026-10-10 12:00-03');
    res('V-08 carga con la ventana completa de septiembre pero SIN ventas canceladas (posible listado «solo pendientes») → no certifica', kv.status === 'COBERTURA_PARCIAL', { status: kv.status, detalle: kv.detail });
    const s2 = await carga('2026-09-03', '2026-08-10', '2026-09-02', 'VENTANA-CORTA');     // generada después del 31/08 pero su ventana empieza el 10/08
    await cuota('30910000055', 'FAC [A] 0041-00000010', 'VENTA', '2026-08-12', 5000, '2026-08-12', 0, s2, s2);
    const kw = await kpi('QA SIN OPERACIONES', '2026-09-20 12:00-03');
    res('V-09 carga generada después del 31/08 pero con ventana desde el 10/08 → no certifica agosto' + (VER === 'v4' ? ' (en v4 la certifica, si corresponde, OTRA carga completa: la del 03/09)' : ''), VER === 'v4' ? Number((kw.coverage || {}).carga) !== Number(s2) : V5 ? kw.status === 'COBERTURA_PARCIAL' : kw.status === 'COBERTURA_PARCIAL' && (VER === 'v4' ? /emisiones del 01\/08\/2026 al 31\/08\/2026 día por día/ : /desde el 01\/08\/2026 o antes/).test(kw.detail || ''), { status: kw.status, detalle: kw.detail });
    const s3 = await carga('2026-07-02', '2026-01-01', '2026-07-20', 'FECHA-FUTURA');       // trae una emisión POSTERIOR a su propia carga: no se confía
    await cuota('30910000055', 'FAC [A] 0041-00000011', 'VENTA', '2026-06-12', 5000, '2026-06-12', 0, s3, s3);
    const kf = await kpi('QA SIN OPERACIONES', '2026-07-10 12:00-03');
    res('V-10 carga con una emisión posterior a su propia fecha de carga (dato inconsistente) → no certifica junio', kf.status === 'COBERTURA_PARCIAL', { status: kf.status });
    const s4 = await carga('2026-12-02', '2026-06-01', '2026-12-01', 'FALLIDA', 'ERROR'); await cuota('30910000055', 'FAC [A] 0041-00000012', 'VENTA', '2026-11-12', 5000, '2026-11-12', 0, s4, s4);
    await carga('2026-12-05', '2026-06-01', '2026-11-02', 'NOV-03');                       // el MISMO Excel del 03/11 subido otra vez
    const kn = await kpi('QA SIN OPERACIONES', '2026-12-10 12:00-03');
    res('V-11 noviembre: una carga FALLIDA con ventana completa y el Excel del 03/11 subido de nuevo el 05/12 → no certifican; «Sin financiación identificada en las cargas disponibles»', kn.status === 'COBERTURA_PARCIAL' && kn.resumen === 'Sin financiación identificada en las cargas disponibles', { status: kn.status, resumen: kn.resumen });
    const kc2 = await kpi('QA CERTIFICADO', '2026-11-30 12:00-03');
    res(T('V-12 la carga fallida y el archivo repetido posteriores no invalidan la certificación de octubre ya demostrada'), cert(kc2, 713949.25), { status: kc2.status, amount: kc2.amount });
  }
  await q(`set session_replication_role = origin`);
  // ===== PRESENCIA CON LA INGESTA REAL (com_ingest) =====
  const OP = 'e0000000-0000-0000-0000-000000000006';
  const dv = b => { const w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; const s = w.reduce((t, x, i) => t + x * Number(b[i]), 0); const v = 11 - s % 11; return v === 11 ? 0 : v === 10 ? 9 : v; };
  const cuit = b => b + dv(b);
  const C1 = cuit('3092000001'), C2 = cuit('3092000002'), C3 = cuit('3092000003');
  const fila = (cu, comp, d, m, s, due) => ({ c: 'QA', cuit: cu, comp, d, m, s, q: '', due });
  const ingerir = async (cli_, hash, loaded, rows, batch = 1, batches = 1, terminar = true) => {
    await cli_.query('begin');
    try { await cli_.query(`select tst.u($1::uuid)`, [OP]); await cli_.query('set local role authenticated');
      const r = (await cli_.query(`select public.com_ingest('SC', $1::jsonb, $2::jsonb)::text r`, [JSON.stringify({ hash, loaded_at: loaded, batch, batches }), JSON.stringify(rows)])).rows[0].r;
      await cli_.query(terminar ? 'commit' : 'rollback'); return terminar ? JSON.parse(r) : { interrumpida: true };
    } catch (e) { await cli_.query('rollback'); return { error: e.message }; } };
  const pres = async () => (await q(`select p.ingest_id, i.content_hash h, d.comp, d.part_key from public.com_sc_presencia p join public.com_ingests i on i.id = p.ingest_id join public.com_sc_documents d on d.doc_key = p.doc_key where d.cuit in ($1, $2, $3) order by 2, 3, 4`, [C1, C2, C3]));
  const G = (cu, comp, d, amt, saldos) => saldos.map(([due, s]) => fila(cu, comp, d, amt, s, due));
  // P-01 · DOS lotes; la cuota 1 del plan queda sola en el lote 1 y la 2 en el lote 2; más una venta simple
  const a1 = await ingerir(B.c, 'ING-A', '2026-11-10T09:00:00Z', [...G(C1, 'FAC A 0050-00000001', '2026-10-10', 30000, [['2026-10-24', 15000]]), fila(C1, 'FAC A 0050-00000002', '2026-10-11', 5000, 5000, '2026-10-11')], 1, 2);
  const a2 = await ingerir(B.c, 'ING-A', '2026-11-10T09:00:00Z', G(C1, 'FAC A 0050-00000001', '2026-10-10', 30000, [['2026-11-07', 15000]]), 2, 2);
  if (a1.error || a2.error) throw new Error('com_ingest: ' + (a1.error || a2.error));
  const pA = (await pres()).filter(x => x.h === 'ING-A');
  const ok1 = await q(`select public._com_fin_granted($1, '2026-10-01', '2026-10-31') o`, [C1]);
  const opA = ok1[0].o.find(o => o.comprobante === 'FAC A 0050-00000001') || {};
  res('P-01 ingesta REAL en DOS lotes (cuotas del plan en lotes distintos): la presencia se atribuye a ESA carga, solo para el comprobante en cuotas (la venta simple no genera registro) y las cuotas quedan juntas → OTORGADA',
    (NUEVA ? pA.length >= 1 && pA.every(x => x.comp === 'FAC A 0050-00000001') : true) && opA.estado === 'OTORGADA', { presencia: pA, op: opA });
  // P-02 · un archivo MÁS VIEJO cargado después (la ingesta no mueve «última carga»): la presencia se registra EXACTA
  const b0 = await ingerir(B.c, 'ING-NUEVO', '2026-11-11T09:00:00Z', G(C1, 'FAC A 0050-00000006', '2026-10-16', 50000, [['2026-10-30', 25000]]));
  const b1 = await ingerir(B.c, 'ING-VIEJO', '2026-11-05T09:00:00Z', G(C1, 'FAC A 0050-00000006', '2026-10-16', 50000, [['2026-10-30', 25000], ['2026-11-13', 25000]]));
  const pB = (await pres()).filter(x => x.h === 'ING-VIEJO');
  const ultima = (await q(`select distinct last_ingest_id l from public.com_sc_documents where comp = 'FAC A 0050-00000006' and part_key = 'V2026-10-30'`)).map(x => Number(x.l));
  res('P-02 archivo más VIEJO cargado después (la ingesta conserva la «última carga» anterior):  la presencia de sus DOS cuotas se registra en ESA carga (una sola importación activa: también en V2)',
    pB.length === 2 && !ultima.map(Number).includes(Number(b1.ingest_id)), { presencia: pB, ultima_carga: ultima, carga: b1.ingest_id });
  // P-03 · importación INTERRUMPIDA (la transacción se cae) y REINTENTO del mismo lote
  const c0 = await ingerir(B.c, 'ING-CORTE', '2026-11-12T09:00:00Z', G(C2, 'FAC A 0050-00000003', '2026-10-12', 40000, [['2026-10-26', 20000], ['2026-11-09', 20000]]), 1, 1, false);
  const tras = (await pres()).filter(x => x.h === 'ING-CORTE').length, ingCorte = (await q(`select count(*)::int n from public.com_ingests where content_hash = 'ING-CORTE'`))[0].n;
  const c1 = await ingerir(B.c, 'ING-CORTE', '2026-11-12T09:00:00Z', G(C2, 'FAC A 0050-00000003', '2026-10-12', 40000, [['2026-10-26', 20000], ['2026-11-09', 20000]]));
  const c2 = await ingerir(B.c, 'ING-CORTE', '2026-11-12T09:00:00Z', G(C2, 'FAC A 0050-00000003', '2026-10-12', 40000, [['2026-10-26', 20000], ['2026-11-09', 20000]]));
  const pC = (await pres()).filter(x => x.h === 'ING-CORTE');
  res('P-03 importación INTERRUMPIDA: no deja carga ni presencia; el REINTENTO aplica el lote y su presencia UNA vez; un segundo reintento devuelve «repetido» sin duplicar',
    c0.interrumpida && tras === 0 && ingCorte === 0 && c1.status === 'OK' && c2.repeated === true && (NUEVA ? pC.length === 2 : true), { tras_corte: tras, cargas_tras_corte: ingCorte, reintento: c1.status, segundo: c2.repeated, presencia: pC.length });
  // P-04 · DOS importaciones SIMULTÁNEAS (dos sesiones) del mismo comprobante, cada una con su archivo
  const pgmod = (await import('../tooling/node_modules/pg/lib/index.js')).default;
  const c_a = new pgmod.Client({ host: '127.0.0.1', port: 55447, user: 'postgres', password: 'x', database: 'postgres' }), c_b = new pgmod.Client({ host: '127.0.0.1', port: 55447, user: 'postgres', password: 'x', database: 'postgres' });
  await c_a.connect(); await c_b.connect();
  const filasSim = G(C3, 'FAC A 0050-00000004', '2026-10-14', 60000, [['2026-10-28', 30000], ['2026-11-11', 30000]]);
  const [s_a, s_b] = await Promise.all([ingerir(c_a, 'ING-SIM-A', '2026-11-13T09:00:00Z', filasSim), ingerir(c_b, 'ING-SIM-B', '2026-11-13T10:00:00Z', filasSim)]);
  await c_a.end(); await c_b.end();
  const pS = (await pres()).filter(x => x.h.startsWith('ING-SIM'));
  res('P-04 DOS importaciones SIMULTÁNEAS (sesiones distintas): ' + (NUEVA ? 'cada carga registra SOLO lo suyo y completo (la que confirma segunda ve la prueba de la primera y no repite registros); nada mezclado' : 'resultado de la V2 (informativo)'),
    !s_a.error && !s_b.error && (NUEVA ? (pS.length === 2 && new Set(pS.map(x => x.h)).size === 1) : true), { a: s_a.status || s_a.error, b: s_b.status || s_b.error, presencia: pS.map(x => x.h + ':' + x.part_key) });
  // P-05 · ATRIBUCIÓN POR DESCARTE: una carga X queda EN PROCESO (lote 1 de 2) y se reintenta otra carga E que había fallado (estado ERROR)
  await ingerir(B.c, 'ING-PREVIA', '2026-11-13T12:00:00Z', G(C2, 'FAC A 0050-00000008', '2026-10-18', 40000, [['2026-11-01', 20000]]));   // la cuota 1 ya existía (se ACTUALIZA en E)
  const x1 = await ingerir(B.c, 'ING-X', '2026-11-14T09:00:00Z', [fila(C2, 'FAC A 0050-00000099', '2026-10-20', 1000, 1000, '2026-10-20')], 1, 2);
  await q(`insert into public.com_ingests(kind, content_hash, file_name, loaded_at, by_user, at, batches, status) values ('SC', 'ING-E', 'e.xlsx', '2026-11-15T09:00:00Z', $1, now(), 1, 'ERROR')`, [OP]);
  const eE = await ingerir(B.c, 'ING-E', '2026-11-15T09:00:00Z', G(C2, 'FAC A 0050-00000008', '2026-10-18', 40000, [['2026-11-01', 20000], ['2026-11-15', 20000]]));
  const pX = (await pres()).filter(x => x.h === 'ING-X' && x.comp === 'FAC A 0050-00000008'), pE = (await pres()).filter(x => x.h === 'ING-E');
  res('P-05 una carga EN PROCESO (X) y el reintento de otra que había FALLADO (E): ' + (!NUEVA ? 'la V2 ATRIBUYE POR DESCARTE las cuotas de E a X (defecto)' : 'la presencia va a E; ninguna a X'),
    !NUEVA ? (pX.length >= 1 && pE.length < 2) : (pX.length === 0 && pE.length === 2), { x: x1.status, e: eE.status || eE.error, presencia_X: pX.length, presencia_E: pE.length });
  if (NUEVA) {
    // P-06 · filas tocadas SIN cierre de lote (mantenimiento) → no se atribuyen
    const antes = (await q(`select count(*)::int n from public.com_sc_presencia`))[0].n;
    await q(`update public.com_sc_documents set seen_count = seen_count + 1 where comp = 'FAC A 0050-00000004'`);
    const despues = (await q(`select count(*)::int n from public.com_sc_presencia`))[0].n;
    res('P-06 cuotas tocadas FUERA de una carga (sin cierre de lote) → no se atribuyen a ninguna carga (la incertidumbre se conserva)', antes === despues, { antes, despues });
    // P-07 · recuperación: el lote se cierra en com_recovery_progress de la MISMA carga
    const ingR = (await q(`select id from public.com_ingests where content_hash = 'ING-SIM-A'`))[0].id;
    await q(`set session_replication_role = replica; insert into public.com_sc_documents(doc_key, cuit, client_name, comp, comp_n, prefix, class, doc_date, due, amount, last_saldo, first_ingest_id, last_ingest_id, part_key)
      select $1 || '|FACA005000000007|V' || v, $1, 'QA', 'FAC A 0050-00000007', 'FACA005000000007', 'FAC', 'VENTA', '2026-10-19', v::date, 20000, 10000, $2, $2, 'V' || v from unnest(array['2026-11-02', '2026-11-16']) v; set session_replication_role = origin;`.replace(/\$1/g, `'${C3}'`).replace(/\$2/g, String(ingR)));
    await q('begin'); await q(`update public.com_sc_documents set seen_count = seen_count + 1 where comp = 'FAC A 0050-00000007'`);
    await q(`insert into public.com_recovery_progress(ingest_id, desde, filas, sha256, resultado) values ($1, 0, 2, repeat('a', 64), '{}')`, [ingR]); await q('commit');
    const pR = (await q(`select count(*)::int n from public.com_sc_presencia p join public.com_sc_documents d on d.doc_key = p.doc_key where p.ingest_id = $1 and d.comp = 'FAC A 0050-00000007'`, [ingR]))[0].n;
    res('P-07 recuperación de una carga (com_recover_dni cierra con com_recovery_progress): la presencia se atribuye a ESA carga', pR === 2, { registradas: pR });
    // P-08 · E/S: una carga posterior de cuotas YA probadas juntas en una carga OK no agrega registros
    const n0 = (await q(`select count(*)::int n from public.com_sc_presencia`))[0].n;
    const r8 = await ingerir(B.c, 'ING-OTRO-DIA', '2026-11-16T09:00:00Z', G(C2, 'FAC A 0050-00000003', '2026-10-12', 40000, [['2026-10-26', 20000], ['2026-11-09', 20000]]));
    const n1 = (await q(`select count(*)::int n from public.com_sc_presencia`))[0].n, k8 = await q(`select public._com_fin_granted($1, '2026-10-01', '2026-10-31') o`, [C2]);
    res('P-08 E/S: una nueva carga de cuotas que YA figuran juntas en una carga OK no agrega registros de presencia y la operación sigue OTORGADA', r8.status === 'OK' && n1 === n0 && (k8[0].o.find(o => o.comprobante === 'FAC A 0050-00000003') || {}).estado === 'OTORGADA', { antes: n0, despues: n1 });
    // ===== INTACTOS · REVERSIÓN =====
    const md = (await q(`select md5(pg_get_functiondef('public.com_kpi_for_client(uuid,timestamptz)'::regprocedure)) a, md5(pg_get_functiondef('public._com_client_doc_key(com_clients,boolean)'::regprocedure)) c,
      md5(pg_get_functiondef('public.com_ingest(text,jsonb,jsonb)'::regprocedure)) i, md5(pg_get_functiondef('public._com_apply_row(public.com_ingests,jsonb,text)'::regprocedure)) r, md5(pg_get_functiondef('public.com_recover_dni(bigint,integer,jsonb)'::regprocedure)) d`))[0];
    res('V-13 sin cambios: activación/modo (com_kpi_for_client), cruce por documento y las TRES funciones de ingesta conservan su huella de producción',
      md.a === '491883426d1ab4c4895bf422d195759d' && md.c === 'e646c6ef7f901b86b567e6585e3c93ec' && md.i === '43aa1ba5faa01f1147abc17d5ac0fe4e' && md.r === '3b8beeedabf97fc830442cfb057ceef4' && md.d === '953d7b4b8355a8e3d1f2413810a31865', md);
    await B.c.query(readFileSync(REV, 'utf8'));
    const rv = (await q(`select md5(pg_get_functiondef('public._com_kpi_raw(uuid,timestamptz)'::regprocedure)) m, to_regclass('public.com_sc_presencia') is null sin_tabla,
      (select count(*)::int from pg_trigger where tgname in ('com_sc_toque_ins','com_sc_toque_upd','com_sc_presencia_lote','com_sc_presencia_recuperacion','com_sc_dia_ins','com_sc_dia_upd','com_sc_dia_lote','com_sc_dia_recuperacion')) trg, to_regclass('public.com_sc_cobertura_dia') is null sin_dias, (select count(*)::int from public.com_sc_documents) docs`))[0];
    const postRev = await ingerir(B.c, 'ING-POST-REV', '2026-11-20T09:00:00Z', G(C1, 'FAC A 0050-00000005', '2026-10-15', 2000, [['2026-10-29', 1000], ['2026-11-12', 1000]]));
    res('V-14 REVERSIÓN: _com_kpi_raw vuelve EXACTAMENTE a producción (4737f983…), se quitan tabla, disparadores y funciones; comprobantes intactos y la ingesta sigue funcionando', rv.m === '4737f98351ecee4f68405157928834ef' && rv.sin_tabla && rv.sin_dias && rv.trg === 0 && rv.docs > 0 && postRev.status === 'OK', { ...rv, ingesta: postRev.status || postRev.error });
  }
} catch (e) { res('X ERROR', false, e.message); }
finally { await B.fin(); }
for (const r of R) console.log((r.ok ? 'PASS' : 'FAIL') + ' | ' + r.n + ' | ' + r.d.slice(0, 420));
console.log('KPI FINANCIACIÓN ' + VER.toUpperCase(), R.filter(r => r.ok).length, '/', R.length); process.exitCode = R.every(r => r.ok) ? 0 : 1;
