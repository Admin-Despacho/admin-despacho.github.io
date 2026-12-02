// SOLO PRUEBAS LOCALES · KPI de financiación otorgada · V2. Los MISMOS escenarios se corren contra la versión indicada (v1 o v2) para
// REPRODUCIR los defectos de la V1 y demostrar la corrección. Base con la misma cadena que producción. Datos FICTICIOS.
// Uso: node QA/kpi_fin/kpi_fin_v2_test.mjs [v1|v2]
import { base } from './base.mjs';
import { readFileSync } from 'node:fs';
const VER = process.argv[2] || 'v2';
const MIG = VER === 'v1' ? 'QA/kpi_fin/v1_referencia.sql' : 'QA/kpi_fin/v2_referencia.sql';
const REV = 'QA/kpi_fin/v2_reversion_referencia.sql';
const U = 'e0000000-0000-0000-0000-000000000005';
const R = []; const res = (n, ok, d = '') => R.push({ n, ok: !!ok, d: typeof d === 'string' ? d : JSON.stringify(d) });
const B = await base({ aplicar: [MIG] });
const q = async (s, a = []) => (await B.c.query(s, a)).rows;
const dias = (a, b) => { const o = []; for (let d = new Date(a + 'T12:00:00Z'); d <= new Date(b + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) o.push(d.toISOString().slice(0, 10)); return o; };
// cargas: [fecha de importación, fecha máxima de emisión del CONTENIDO (captura), hash del contenido, estado]
let n = 0; const ING = {};
async function carga(importada, contenido, hash, estado = 'OK') { n++; ING[hash + '#' + n] = n;
  await q(`insert into public.com_ingests(kind, content_hash, file_name, loaded_at, by_user, at, status, date_min, date_max) values ('SC', $1, $2, $3::timestamptz, '${U}', $3::timestamptz, $4, '2026-01-01', $5)`,
    [hash, 'saldo_' + contenido + '.xlsx', importada + ' 12:00-03', estado, contenido]); return n; }
const cli = async (nombre, tipo, docu) => q(`insert into public.com_clients(erp_id, razon_social, doc_type, doc_number, doc_valid, cuit, status, search_text) values ($1, $2, $3, $4, true, $5, 'ACTIVO', $2)`, ['QA-' + docu, nombre, tipo, docu, tipo === 'CUIT' ? docu : null]);
// una cuota: cliente, comprobante, emisión, importe ORIGINAL, vencimiento, saldo, primera y última carga en que se vio
const cuota = (cu, comp, fecha, imp, vto, saldo, prim, ult) => q(`insert into public.com_sc_documents(doc_key, cuit, client_name, comp, comp_n, prefix, class, doc_date, due, amount, last_saldo, first_ingest_id, last_ingest_id, seen_count, status, part_key)
  values ($1, $2, 'QA', $3, $4, left($3, 3), 'VENTA', $5, $6::date, $7, $8, $9, $10, 1, 'OK', 'V' || $6::text)`, [cu + '|' + comp.replace(/[\s\[\]-]/g, '') + '|V' + vto, cu, comp, comp.replace(/[\s\[\]-]/g, ''), fecha, vto, imp, saldo, prim, ult]);   // part_key = el que deja la ingesta
const kpi = async (nombre, at) => (await q(`select public._com_kpi_raw((select id from public.com_clients where razon_social = $1), $2::timestamptz) k`, [nombre, at]))[0].k;
try {
  await q(`set session_replication_role = replica; update public.com_settings set kpi_mode = 'PROVISORIO', coverage_gap_days = 4 where id = 'DEFAULT'`);
  // ===== ESCENARIO 1 · COBERTURA APARENTE: importaciones DIARIAS, pero el contenido real se queda en el 10/10 desde el 11/10 (archivo viejo re-subido) =====
  const A = []; for (const d of dias('2026-09-29', '2026-10-10')) A.push(await carga(d, d, 'H-' + d));
  for (const d of dias('2026-10-11', '2026-11-02')) A.push(await carga(d, '2026-10-10', 'H-2026-10-10'));   // el MISMO Excel subido cada día
  const ERR = await carga('2026-11-03', '2026-11-03', 'H-falla', 'ERROR');                                        // carga FALLIDA posterior
  await cli('QA COBERTURA', 'CUIT', '30900000011'); await cli('QA COEXISTENCIA', 'CUIT', '30900000022'); await cli('QA DNI', 'DNI', '31222333'); await cli('QA REAL', 'CUIT', '30900000044');
  // financiación REAL (3 cuotas de $204.649,75; Cianbox repite $613.949,25 en las tres filas), vistas JUNTAS en la carga 3
  for (const [v, s] of [['2026-10-20', 204649.75], ['2026-11-03', 204649.75], ['2026-11-17', 204649.75]]) await cuota('30900000044', 'FAC [A] 0030-00000001', '2026-10-05', 613949.25, v, s, A[2], A[9]);
  // COEXISTENCIA APARENTE: la cuota A se vio en las cargas 1 y 3; la B SOLO en la 2 → ningún archivo contiene ambas
  await cuota('30900000022', 'FAC [A] 0030-00000002', '2026-10-01', 90000, '2026-10-15', 45000, A[0], A[2]);
  await cuota('30900000022', 'FAC [A] 0030-00000002', '2026-10-01', 90000, '2026-10-29', 45000, A[1], A[1]);
  // CLIENTE CON DNI: financiación de octubre vista JUNTA en una carga (DNI:…)
  for (const v of ['2026-10-16', '2026-10-30']) await cuota('DNI:31222333', 'NDP [X] 0030-00000003', '2026-10-02', 50000, v, 25000, A[3], A[3]);
  await q(`set session_replication_role = origin`);
  const AT = '2026-11-30 12:00-03';
  const kc = await kpi('QA REAL', AT);
  res(`D-01 COBERTURA (cargas importadas a diario, pero desde el 11/10 el contenido real es el MISMO archivo del 10/10; una carga posterior falló): NO puede certificarse un total mensual → ${VER === 'v1' ? 'la V1 lo CERTIFICA (defecto)' : 'cobertura parcial'}`,
    VER === 'v1' ? kc.status === 'OK' : (kc.status === 'COBERTURA_PARCIAL' && kc.floor === undefined && /11\/10\/2026/.test(kc.detail || '')),
    { status: kc.status, amount: kc.amount, identificado: kc.identificado, detalle: kc.detail || kc.resumen });
  const kx = await kpi('QA COEXISTENCIA', AT), opx = (kx.ops || []).concat(kx.a_verificar || []).find(o => o.comprobante === 'FAC [A] 0030-00000002') || {};
  res(`D-02 COEXISTENCIA APARENTE (cuota A en cargas 1 y 3; B solo en la 2): ${VER === 'v1' ? 'la V1 la SUMA como financiación acreditada (defecto)' : 'NO suma: queda «A verificar»'}`,
    VER === 'v1' ? (opx.estado === 'OTORGADA' && Number(kx.amount || kx.identificado) === 90000) : (opx.estado === 'A_VERIFICAR' && Number(kx.identificado || 0) === 0), { status: kx.status, op: opx, identificado: kx.identificado, amount: kx.amount });
  if (VER === 'v2') {
    res('V-01 financiación REAL de octubre (tres cuotas de $204.649,75 vistas JUNTAS en una carga válida): suma $613.949,25 UNA vez como capital identificado, con cobertura parcial (sin piso ni techo) y su detalle',
      kc.status === 'COBERTURA_PARCIAL' && Number(kc.identificado) === 613949.25 && kc.resumen === 'Financiación identificada en octubre de 2026: $613.949,25 · cobertura parcial' && kc.ceiling === undefined && (kc.ops || []).length === 1 && kc.ops[0].cuotas === 3, kc);
    const kd = await kpi('QA DNI', AT);
    res('V-02 cliente con DNI: cruce exacto (DNI:…) → $50.000 identificados', Number(kd.identificado) === 50000, { status: kd.status, identificado: kd.identificado });
    const kn = await kpi('QA COBERTURA', AT);
    res('V-03 cliente SIN operaciones con cobertura parcial: «Sin financiación identificada en las cargas disponibles» (NUNCA $0 certificado; sin piso ni techo)',
      kn.status === 'COBERTURA_PARCIAL' && kn.resumen === 'Sin financiación identificada en las cargas disponibles' && kn.amount === undefined && kn.floor === undefined, kn);
    // ===== ESCENARIO 2 · CAPTURAS DIARIAS REALES de noviembre (contenido distinto cada día) → total mensual VERIFICABLE =====
    await q(`set session_replication_role = replica`);
    for (const d of dias('2026-10-31', '2026-12-02')) await carga(d, d, 'N-' + d);
    const ids = await q(`select id, date_max from public.com_ingests where content_hash like 'N-%' order by id`);
    const idN = d => ids.find(x => String(x.date_max.toISOString ? x.date_max.toISOString().slice(0, 10) : x.date_max) === d).id;
    // financiación de NOVIEMBRE detectada el 05/11 en una carga; el 20/11 ya no aparece (se pagó) → sigue contando en noviembre, UNA vez
    for (const v of ['2026-11-12', '2026-11-19']) await cuota('30900000044', 'FAC [A] 0030-00000011', '2026-11-04', 120000, v, 60000, idN('2026-11-05'), idN('2026-11-19'));
    // la MISMA operación vuelve en una carga con el Excel DUPLICADO de otro día: no se duplica (una fila por cuota)
    await q(`update public.com_sc_documents set seen_count = seen_count + 5 where comp = 'FAC [A] 0030-00000011'`);
    await q(`set session_replication_role = origin`);
    const kv = await kpi('QA REAL', '2026-12-02 12:00-03'), kv0 = await kpi('QA COBERTURA', '2026-12-02 12:00-03');
    res('V-04 capturas DIARIAS de noviembre (contenido distinto cada día): TOTAL MENSUAL VERIFICABLE «Financiación propia otorgada en noviembre de 2026» = $120.000 (pagada después, cuenta en su mes, UNA vez) con piso y techo',
      kv.status === 'OK' && Number(kv.amount) === 120000 && kv.titulo === 'Financiación propia otorgada en noviembre de 2026' && kv.floor !== undefined && (kv.ops || []).length === 1, { status: kv.status, amount: kv.amount, floor: kv.floor, detalle: kv.detail });
    res('V-05 con cobertura verificable, un cliente sin operaciones muestra $0 CERTIFICADO', kv0.status === 'OK' && Number(kv0.amount) === 0, { status: kv0.status, amount: kv0.amount });
    // ===== EVIDENCIA HACIA ADELANTE: en cada carga se registra QUÉ cuotas trajo =====
    await q(`insert into public.com_ingests(kind, content_hash, file_name, loaded_at, by_user, at, status, date_min, date_max) values ('SC', 'P-1', 'p1.xlsx', now(), '${U}', now(), 'EN_PROCESO', '2026-01-01', '2026-12-03')`);
    const ip = (await q(`select max(id) i from public.com_ingests`))[0].i;
    await q(`update public.com_sc_documents set seen_count = seen_count + 1 where comp = 'FAC [A] 0030-00000002'`);   // la ingesta vuelve a ver la operación de coexistencia dudosa
    await q(`update public.com_ingests set status = 'OK' where id = $1`, [ip]);
    const pres = (await q(`select count(*)::int n from public.com_sc_presencia where ingest_id = $1`, [ip]))[0].n;
    const kx2 = await kpi('QA COEXISTENCIA', AT), opx2 = (kx2.ops || []).find(o => o.comprobante === 'FAC [A] 0030-00000002') || {};
    res('V-06 EVIDENCIA desde ahora: la ingesta registra por carga qué cuotas trajo (com_sc_presencia); con las DOS cuotas en una misma carga válida, la operación que estaba «A verificar» queda acreditada ($90.000)',
      pres === 2 && opx2.estado === 'OTORGADA' && Number(kx2.identificado) === 90000, { registradas: pres, op: opx2, identificado: kx2.identificado });
    // importe original o emisión CONTRADICTORIOS → A verificar
    await q(`set session_replication_role = replica`);
    await cuota('30900000044', 'FAC [A] 0030-00000021', '2026-10-07', 70000, '2026-10-21', 35000, A[4], A[4]); await cuota('30900000044', 'FAC [A] 0030-00000021', '2026-10-07', 71000, '2026-11-04', 35000, A[4], A[4]);
    await q(`set session_replication_role = origin`);
    const kc2 = await kpi('QA REAL', AT), c21 = (kc2.a_verificar || []).find(o => o.comprobante === 'FAC [A] 0030-00000021');
    res('V-07 importe original CONTRADICTORIO entre cuotas → «A verificar» (no suma) y se nombra el comprobante', c21 && Number(kc2.identificado) === 613949.25 && /0030-00000021/.test(kc2.detail || ''), { a_verificar: kc2.a_verificar, identificado: kc2.identificado });
    // modo, piso/techo y circuito intactos · REVERSIÓN
    const md = (await q(`select md5(pg_get_functiondef('public.com_kpi_for_client(uuid,timestamptz)'::regprocedure)) a, md5(pg_get_functiondef('public._com_month_covered(date)'::regprocedure)) b, md5(pg_get_functiondef('public._com_client_doc_key(com_clients,boolean)'::regprocedure)) c`))[0];
    res('V-08 sin cambios: activación/modo, cobertura mensual vigente y cruce por documento conservan su huella de producción', md.a === '491883426d1ab4c4895bf422d195759d' && md.b === '72aed5c8eb33f721433190ce4863ba49' && md.c === 'e646c6ef7f901b86b567e6585e3c93ec', md);
    await B.c.query(readFileSync(REV, 'utf8'));
    const rv = (await q(`select md5(pg_get_functiondef('public._com_kpi_raw(uuid,timestamptz)'::regprocedure)) m, to_regclass('public.com_sc_presencia') is null sin_tabla, (select count(*) from pg_trigger where tgname = 'com_sc_presencia_trg') trg, (select count(*)::int from public.com_sc_documents) docs`))[0];
    res('V-09 REVERSIÓN: _com_kpi_raw vuelve EXACTAMENTE a producción (4737f983…), se quitan tabla, disparador y funciones; los comprobantes quedan intactos', rv.m === '4737f98351ecee4f68405157928834ef' && rv.sin_tabla && Number(rv.trg) === 0 && rv.docs > 0, rv);
  }
} catch (e) { res('X ERROR', false, e.message); }
finally { await B.fin(); }
for (const r of R) console.log((r.ok ? 'PASS' : 'FAIL') + ' | ' + r.n + ' | ' + r.d.slice(0, 420));
console.log('KPI FINANCIACIÓN ' + VER.toUpperCase(), R.filter(r => r.ok).length, '/', R.length); process.exitCode = R.every(r => r.ok) ? 0 : 1;
