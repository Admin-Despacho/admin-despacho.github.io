// SOLO PRUEBAS LOCALES · KPI = financiación propia otorgada en el mes calendario anterior. Base con la MISMA cadena que producción.
// Una ESPECIFICACIÓN única genera los datos y, por separado, el resultado ESPERADO (cálculo independiente en JS). Datos FICTICIOS.
import { base } from './base.mjs';
import { readFileSync } from 'node:fs';
const MIG = process.env.KPI_MIG || 'propuestas/comercial/20261202000500_comercial_kpi_financiacion_otorgada_v5.sql', REV = process.env.KPI_REV || 'propuestas/comercial/REVERSION_20261202000500_comercial_kpi_financiacion_otorgada_v5.sql';
const V5 = MIG.includes('_v5');   // V5: nunca se certifica el mes; el mismo importe va como IDENTIFICADO (cobertura parcial, sin piso ni techo)
const tot = k => Number(V5 ? k.identificado : k.amount), okSt = k => V5 ? (k.status === 'COBERTURA_PARCIAL' && k.floor === undefined && k.ceiling === undefined) : k.status === 'OK';
const U = 'e0000000-0000-0000-0000-000000000005';
// ---------- ESPECIFICACIÓN ----------
const dias = (a, b) => { const o = []; for (let d = new Date(a + 'T12:00:00Z'); d <= new Date(b + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) o.push(d.toISOString().slice(0, 10)); return o; };
const CARGAS = [...dias('2026-09-28', '2026-11-05'), ...dias('2026-11-18', '2026-11-30'), ...dias('2026-11-28', '2027-01-05')].filter((v, i, a) => a.indexOf(v) === i);
CARGAS.push('2026-10-15');   // CARGA DUPLICADA: el mismo informe cargado dos veces el 15/10
const CLI = {
  compra:   { doc: '30700000011', tipo: 'CUIT', nombre: 'QA COMPRA SIN FINANCIACION' },
  dos:      { doc: '30700000022', tipo: 'CUIT', nombre: 'QA DOS FINANCIACIONES' },
  aprob:    { doc: '30700000033', tipo: 'CUIT', nombre: 'QA APROBADA SIN USO' },
  dni:      { doc: '30111222',    tipo: 'DNI',  nombre: 'QA CLIENTE CON DNI' },
  enero:    { doc: '30700000044', tipo: 'CUIT', nombre: 'QA DICIEMBRE A ENERO' },
  previo:   { doc: '30700000055', tipo: 'CUIT', nombre: 'QA CUOTA DE PLAN ANTERIOR' },
  inconsis: { doc: '30700000066', tipo: 'CUIT', nombre: 'QA IMPORTE INCONSISTENTE' },
};
const key = c => c.tipo === 'DNI' ? 'DNI:' + c.doc : c.doc;
// operación: cliente, comprobante, emisión, importe ORIGINAL (repetido en cada cuota), vencimientos de las cuotas, cargas en que se vio [desde, hasta]
const OPS = [
  { c: 'compra', comp: 'FAC [A] 0001-00000101', fecha: '2026-10-08', imp: 50000, vtos: ['2026-10-08'], vista: ['2026-10-08', '2026-10-20'] },                        // venta COMÚN
  { c: 'dos', comp: 'FAC [A] 0001-00000201', fecha: '2026-10-05', imp: 300000, vtos: ['2026-10-19', '2026-11-02', '2026-11-16'], vista: ['2026-10-05', '2026-11-30'] }, // plan en 3 CUOTAS
  { c: 'dos', comp: 'NDP [X] 0001-00000202', fecha: '2026-10-20', imp: 100000, vtos: ['2026-10-27', '2026-11-03'], vista: ['2026-10-20', '2026-11-05'] },               // 2.ª del mismo mes
  { c: 'dos', comp: 'FAC [A] 0001-00000203', fecha: '2026-10-22', imp: 70000, vtos: ['2026-10-22'], vista: ['2026-10-22', '2026-10-30'] },                             // venta común del mismo cliente
  { c: 'dni', comp: 'FAC [B] 0002-00000301', fecha: '2026-10-12', imp: 120000, vtos: ['2026-10-26', '2026-11-09'], vista: ['2026-10-12', '2026-11-30'] },              // cliente con DNI
  { c: 'enero', comp: 'FAC [A] 0003-00000401', fecha: '2026-12-28', imp: 80000, vtos: ['2027-01-04', '2027-01-11'], vista: ['2026-12-28', '2027-01-05'] },              // diciembre → cuenta en enero
  { c: 'enero', comp: 'FAC [A] 0003-00000402', fecha: '2027-01-03', imp: 90000, vtos: ['2027-01-10', '2027-01-17'], vista: ['2027-01-03', '2027-01-05'] },              // enero → NO cuenta en enero
  { c: 'previo', comp: 'FAC [A] 0004-00000501', fecha: '2026-09-29', imp: 60000, vtos: ['2026-10-06', '2026-10-13'], vista: ['2026-09-29', '2026-10-13'] },            // plan de SEPTIEMBRE cobrado en octubre
  { c: 'previo', comp: 'FAC [A] 0004-00000502', fecha: '2026-10-09', imp: 40000, vtos: ['2026-10-09'], vista: ['2026-10-09', '2026-10-12'], cambio: ['2026-10-16', '2026-10-13', '2026-10-20'] },   // venta común; Cianbox CAMBIÓ el vencimiento
  { c: 'inconsis', comp: 'FAC [A] 0005-00000601', fecha: '2026-10-14', imp: 55000, imp2: 56000, vtos: ['2026-10-28', '2026-11-11'], vista: ['2026-10-14', '2026-11-05'] },
];
const PEDIDOS = [{ pedido: '55001', doc: 'FAC [A] 0001-00000201' }, { pedido: '55009', doc: 'FAC [A] 0001-00000999' },
  { pedido: '55020', doc: 'FAC [B] 0002-00000301' }, { pedido: '55021', doc: 'FAC [B] 0002-00000301' }];   // la factura del cliente DNI en DOS pedidos → ambiguo   // INFORME DE PEDIDOS (columna «Factura»)
const SOLIC = [
  { c: 'aprob', kind: 'FINANCIACION', status: 'APROBADA', decidida: '2026-10-10', pedido: '55100' },   // aprobada SIN uso
  { c: 'aprob', kind: 'ECHEQ', status: 'APROBADA', decidida: '2026-10-11', pedido: '55101' },
  { c: 'compra', kind: 'FINANCIACION', status: 'PENDIENTE', decidida: null, pedido: '55102' },
  { c: 'compra', kind: 'FINANCIACION', status: 'RECHAZADA', decidida: '2026-10-15', pedido: '55103' },
];
// ---------- CÁLCULO INDEPENDIENTE (JS; reglas escritas sin mirar el SQL) ----------
function esperado(cli, mesDesde, mesHasta) {
  return OPS.filter(o => o.c === cli && o.fecha >= mesDesde && o.fecha <= mesHasta && o.vtos.length >= 2 && !o.cambio && !o.imp2).reduce((t, o) => t + o.imp, 0);
}
// ---------- carga en la base ----------
const id = d => CARGAS.indexOf(d) + 1;
function sqlFixture() {
  const L = ["set session_replication_role = replica;", "update public.com_settings set kpi_mode = 'PROVISORIO', coverage_gap_days = 4 where id = 'DEFAULT';"];
  // V3: cada carga es un Saldo comprobante por VENTANA DE EMISIÓN (como en producción): desde el 1.º de hace 4 meses hasta el día anterior a la carga, e incluye ventas CANCELADAS (saldo 0)
  CARGAS.forEach((d, i) => L.push(`insert into public.com_ingests(kind, content_hash, file_name, loaded_at, by_user, at, status, date_min, date_max) overriding system value values ('SC', 'qa-${d}', 'saldo_${d}.xlsx', '${d} 12:00-03'::timestamptz + interval '${i} second', '${U}', '${d} 12:00-03', 'OK', date_trunc('month', '${d}'::date - interval '4 month')::date, '${d}'::date - 1);`)   /* captura REAL de ese día; el 15/10 duplicado = el MISMO archivo */);
  CARGAS.forEach((d, i) => L.push(`insert into public.com_sc_documents(doc_key, cuit, client_name, comp, comp_n, prefix, class, doc_date, due, amount, last_saldo, first_ingest_id, last_ingest_id, part_key, seen_count) values ('30799999990|FACC9${String(i).padStart(9, '0')}|V${d}', '30799999990', 'QA OTRO CLIENTE (VENTA CANCELADA)', 'FAC [C] 9${String(i).padStart(4, '0')}', 'FACC9${String(i).padStart(9, '0')}', 'FAC', 'VENTA', '${d}'::date - 20, '${d}'::date - 20, 1000, 0, ${i + 1}, ${i + 1}, 'V${d}', 1);`));
  L[L.length - CARGAS.length] = L[L.length - CARGAS.length];   // (identity: ids 1..N en el orden de CARGAS)
  // V4: cada carga sintética es un archivo COMPLETO de su ventana → registra sus días de emisión (lo que haría la ingesta real)
  L.push(`do $d$ begin if to_regclass('public.com_sc_cobertura_dia') is not null then insert into public.com_sc_cobertura_dia(ingest_id, dia, venta_cancelada) select i.id, g::date, true from public.com_ingests i, generate_series(i.date_min, i.date_max, '1 day') g where i.kind = 'SC'; end if; end $d$;`);
  let n = 1;
  for (const [k, c] of Object.entries(CLI)) L.push(`insert into public.com_clients(erp_id, razon_social, doc_type, doc_number, doc_valid, cuit, status, search_text) values ('QA-${n++}', '${c.nombre}', '${c.tipo}', '${c.doc}', true, ${c.tipo === 'CUIT' ? `'${c.doc}'` : 'null'}, 'ACTIVO', '${c.nombre}');`);
  for (const o of OPS) {
    const kk = key(CLI[o.c]), compact = o.comp.replace(/[\s\[\]-]/g, '');
    const fila = (due, imp, desde, hasta) => `insert into public.com_sc_documents(doc_key, cuit, client_name, comp, comp_n, prefix, class, doc_date, due, amount, last_saldo, first_ingest_id, last_ingest_id, part_key, seen_count)
      values ('${kk}|${compact}|V${due}', '${kk}', '${CLI[o.c].nombre}', '${o.comp}', '${compact}', '${o.comp.slice(0, 3)}', 'VENTA', '${o.fecha}', '${due}', ${imp}, ${imp}, ${id(desde)}, ${id(hasta)}, 'V${due}', ${id(hasta) - id(desde) + 1});`;   // comp_group lo calcula la base (cuit | comp_n)
    if (o.cambio) { L.push(fila(o.vtos[0], o.imp, o.vista[0], o.vista[1])); L.push(fila(o.cambio[0], o.imp, o.cambio[1], o.cambio[2])); continue; }   // vencimientos NO simultáneos
    o.vtos.forEach((v, i) => L.push(fila(v, i === 1 && o.imp2 ? o.imp2 : o.imp, o.vista[0], o.vista[1])));
  }
  // INFORME DE PEDIDOS de la carga diaria (= noc_import_orders): pedido ↔ facturas
  L.push(`insert into public.noc_order_imports(file_hash, imported_by, imported_at) values ('${'a'.repeat(64)}', '${U}', '2026-10-30 12:00-03');`);   // informe cargado ANTES de las consultas (V4: consulta histórica)
  for (const p of PEDIDOS) L.push(`insert into public.noc_order_invoices(import_id, order_number, invoices) values ((select max(id) from public.noc_order_imports), '${p.pedido}', array['${p.doc}']);`);
  for (const s of SOLIC) L.push(`insert into public.com_requests(kind, client_id, client_snapshot, channel, requested_by, order_ref, original_terms, current_terms, final_terms, kpi_snapshot, status, decided_at)
      values ('${s.kind}', (select id from public.com_clients where razon_social = '${CLI[s.c].nombre}'), '{}', 'QA', '${U}', '${s.pedido}', '{}', '{}', '{}', '{}', '${s.status}', ${s.decidida ? `'${s.decidida} 12:00-03'` : 'null'});`);
  L.push('set session_replication_role = origin;');
  return L.join('\n');
}
const R = []; const res = (n, ok, d = '') => R.push({ n, ok: !!ok, d: typeof d === 'string' ? d : JSON.stringify(d) });
const B = await base({ aplicar: [MIG] });
const kpi = async (cli, at) => (await B.c.query(`select public._com_kpi_raw((select id from public.com_clients where razon_social = $1), $2::timestamptz) k`, [CLI[cli].nombre, at])).rows[0].k;
const OCT = ['2026-10-01', '2026-10-31'], DIC = ['2026-12-01', '2026-12-31'];
try {
  await B.c.query(sqlFixture());
  const AT_OCT = '2026-11-30 12:00-03';
  const casos = [
    ['K-01 cliente que COMPRÓ pero no recibió financiación → $0 (período cubierto)', 'compra', AT_OCT, OCT],
    ['K-02 DOS financiaciones en el mismo mes (plan en 3 CUOTAS $300.000 + NDP en 2 cuotas $100.000) → $400.000; la venta común del mismo cliente no suma; el plan en 3 cuotas cuenta UNA vez', 'dos', AT_OCT, OCT],
    ['K-03 autorización APROBADA SIN USO (y e-cheq aprobado, solicitudes pendiente y rechazada) → $0; la aprobación figura solo como informativa', 'aprob', AT_OCT, OCT],
    ['K-04 cliente con DNI → cruce exacto por DNI: $120.000', 'dni', AT_OCT, OCT],
    ['K-05 CUOTA cobrada en octubre de un plan de SEPTIEMBRE y venta común con vencimiento CORREGIDO por Cianbox → $0', 'previo', AT_OCT, OCT],
    ['K-06 cambio de DICIEMBRE a ENERO: solicitud del 10/01/2027 → «diciembre de 2026», $80.000 (la de enero no cuenta)', 'enero', '2027-01-10 12:00-03', DIC],
  ];
  for (const [nombre, cli, at, [d, h]] of casos) {
    const k = await kpi(cli, at), esp = esperado(cli, d, h);
    let extra = true;
    if (cli === 'dos') extra = k.ops.length === 2 && k.ops.every(o => o.estado === 'OTORGADA') && k.ops.find(o => o.comprobante === 'FAC [A] 0001-00000201').cuotas === 3 && k.ops.find(o => o.comprobante === 'FAC [A] 0001-00000201').pedido === '55001'
      && k.ops.find(o => o.comprobante === 'NDP [X] 0001-00000202').pedido === null && (V5 || (k.floor === 400000 * 1.25 && k.ceiling === 400000 * 1.5));
    if (cli === 'aprob') extra = k.ops.length === 0 && k.aprobaciones_del_periodo.length === 1 && k.aprobaciones_del_periodo[0].pedido === '55100';
    if (cli === 'enero') extra = k.titulo === 'Financiación propia otorgada en diciembre de 2026' && k.period.from === '2026-12-01' && k.period.to === '2026-12-31';
    if (cli !== 'enero') extra = extra && k.titulo === 'Financiación propia otorgada en octubre de 2026' && k.period.from === '2026-10-01' && k.period.to === '2026-10-31';
    // V2: la «venta común con vencimiento corregido» (dos cuotas que NUNCA aparecen juntas en una carga) no se puede probar ni descartar → «A verificar»
    const ok = cli === 'previo' ? (k.status === 'COBERTURA_PARCIAL' && Number(k.identificado) === esp && (k.ops || []).length === 0 && (k.a_verificar || []).some(o => o.comprobante === 'FAC [A] 0004-00000502') && k.floor === undefined)
                               : (okSt(k) && tot(k) === esp);
    res(nombre + (cli === 'previo' ? ' · V2: la venta con vencimiento corregido queda «A verificar» (cobertura parcial, $0 identificado)' : '') + ` · cálculo independiente = $${esp.toLocaleString('es-AR')}`, ok && extra,
      { status: k.status, amount: k.amount, identificado: k.identificado, esperado: esp, titulo: k.titulo, ops: (k.ops || []).map(o => [o.fecha, o.comprobante, o.pedido, o.importe, o.cuotas]), a_verificar: (k.a_verificar || []).map(o => o.comprobante) });
  }
  // CARGAS DUPLICADAS: la operación de $300.000 figura en ~60 cargas (una repetida el mismo día) y sigue sumando UNA vez
  const vistas = (await B.c.query(`select max(seen_count) n, (select count(*) from public.com_ingests where (at at time zone 'America/Argentina/Mendoza')::date = '2026-10-15') dup from public.com_sc_documents where comp = 'FAC [A] 0001-00000201'`)).rows[0];
  res('K-07 CARGAS DUPLICADAS: la operación figura en muchas cargas (y el informe del 15/10 se cargó dos veces) → se suma una sola vez', Number(vistas.n) > 30 && Number(vistas.dup) === 2 && tot(await kpi('dos', AT_OCT)) === 400000, vistas);
  // IMPORTE INCONSISTENTE entre cuotas → sin datos verificables, nombrando el comprobante
  const ki = await kpi('inconsis', AT_OCT);
  res('K-08 importe original DISTINTO entre cuotas → «A verificar» nombrando el comprobante (no suma) y el mes no se certifica (V2)', ki.status === 'COBERTURA_PARCIAL' && ki.detail.includes('FAC [A] 0005-00000601') && (ki.a_verificar || []).length === 1 && ki.floor === undefined, ki.detail);
  // COBERTURA INCOMPLETA: solicitud del 05/12/2026 → período noviembre; faltan cargas del 06/11 al 17/11
  // ACEPTACIÓN: emitida en OCTUBRE, visible en archivos de NOVIEMBRE, repetida en varias cargas y YA PAGADA (no figura en las cargas posteriores) → UNA vez en octubre
  const ka = await kpi('dos', AT_OCT), ndp = (ka.ops || []).filter(o => o.comprobante === 'NDP [X] 0001-00000202');
  const vis = (await B.c.query(`select (min(i1.at) at time zone 'America/Argentina/Mendoza')::date::text desde, (max(i2.at) at time zone 'America/Argentina/Mendoza')::date::text hasta, max(d.seen_count) cargas from public.com_sc_documents d join public.com_ingests i1 on i1.id = d.first_ingest_id join public.com_ingests i2 on i2.id = d.last_ingest_id where d.comp = 'NDP [X] 0001-00000202'`)).rows[0];
  res('K-13 ACEPTACIÓN: financiación emitida el 20/10, vista en archivos de noviembre (hasta el 05/11), repetida en varias cargas y ya pagada (no figura después) → suma UNA vez en octubre', ndp.length === 1 && ndp[0].importe == 100000 && String(vis.hasta).startsWith('2026-11-05') && Number(vis.cargas) > 10 && tot(ka) === 400000, { ...vis, en_ops: ndp.length });
  // LA ÚLTIMA CARGA FALLA: una ERROR y una EN_PROCESO tocan cuotas ya vistas y traen una operación nueva → se conserva lo de las cargas completas; lo de la inválida no cuenta
  await B.c.query(`set session_replication_role = replica;
    insert into public.com_ingests(kind, content_hash, file_name, loaded_at, by_user, at, status) values ('SC', 'qa-err', 'falla.xlsx', '2027-01-06 12:00-03', '${U}', '2027-01-06 12:00-03', 'ERROR'), ('SC', 'qa-proc', 'en_proceso.xlsx', '2027-01-06 13:00-03', '${U}', '2027-01-06 13:00-03', 'EN_PROCESO');
    update public.com_sc_documents set last_ingest_id = (select max(id) from public.com_ingests where status = 'ERROR') where comp = 'FAC [A] 0001-00000201';
    insert into public.com_sc_documents(doc_key, cuit, client_name, comp, comp_n, prefix, class, doc_date, due, amount, last_saldo, first_ingest_id, last_ingest_id)
      select '30700000022|FACA000100000777|V2026-11-01', '30700000022', 'QA DOS FINANCIACIONES', 'FAC [A] 0001-00000777', 'FACA000100000777', 'FAC', 'VENTA', '2026-10-25'::date, '2026-11-01'::date, 999999, 999999, i.id, i.id from public.com_ingests i where i.status = 'EN_PROCESO'
      union all select '30700000022|FACA000100000777|V2026-11-15', '30700000022', 'QA DOS FINANCIACIONES', 'FAC [A] 0001-00000777', 'FACA000100000777', 'FAC', 'VENTA', '2026-10-25'::date, '2026-11-15'::date, 999999, 999999, i.id, i.id from public.com_ingests i where i.status = 'EN_PROCESO';
    set session_replication_role = origin;`);
  const kf = await kpi('dos', '2027-01-07 12:00-03'), kfo = await kpi('dos', AT_OCT);
  res('K-14 la carga más RECIENTE FALLA (ERROR y EN_PROCESO): se conserva la evidencia de las cargas completas ($400.000 de octubre), lo que trajo SOLO la carga inválida no cuenta, y el KPI informa la carga no válida',
    tot(kfo) === 400000 && !(kfo.ops || []).some(o => o.comprobante === 'FAC [A] 0001-00000777') && kf.cargas && kf.cargas.posterior_no_valida && ['ERROR', 'EN_PROCESO'].includes(kf.cargas.posterior_no_valida.estado),
    { octubre: kfo.amount, ops: (kfo.ops || []).map(o => o.comprobante), posterior_no_valida: kf.cargas && kf.cargas.posterior_no_valida });
  // PEDIDO: solo con vínculo INEQUÍVOCO
  const kd = await kpi('dni', AT_OCT), od = (kd.ops || [])[0] || {};
  res('K-15 PEDIDO solo si el vínculo es inequívoco: la factura del cliente DNI figura en DOS pedidos del informe → no se asigna (se informa como ambiguo) y la financiación SIGUE contando', od.pedido === null && JSON.stringify(od.pedidos_ambiguos) === '["55020","55021"]' && tot(kd) === 120000, od);
  // COBERTURA INCOMPLETA → importe identificado SEPARADO de la cobertura (no es KPI: sin piso ni techo)
  const kn = await kpi('dos', '2026-12-05 12:00-03'), kn0 = await kpi('dos', '2026-12-01 18:00-03');
  res('K-09 HUECO de cargas diarias (06/11 al 17/11) en noviembre: la cantidad de archivos no importa (V3). El 01/12 todavía no hay un archivo generado después del 30/11 → «Sin financiación identificada en las cargas disponibles», sin piso ni techo; el 05/12 una carga posterior al 30/11 (ventana completa, con ventas canceladas) certifica noviembre → $0',
    V5 ? [kn0, kn].every(x => x.status === 'COBERTURA_PARCIAL' && x.resumen === 'Sin financiación identificada en las cargas disponibles' && x.floor === undefined && x.amount === undefined)
    : kn0.status === 'COBERTURA_PARCIAL' && kn0.resumen === 'Sin financiación identificada en las cargas disponibles' && kn0.detail.includes('generado después del 30/11/2026') && kn0.floor === undefined && kn0.amount === undefined
    && kn.status === 'OK' && Number(kn.amount) === 0 && kn.coverage && kn.coverage.covered === true && kn.coverage.cargada > '2026-11-30', { el_01_12: kn0.detail, el_05_12: [kn.status, kn.amount, kn.coverage] });
  // PERÍODO DEL CASO DEL ENUNCIADO con las cargas que tiene PRODUCCIÓN (desde el 18/11): octubre sin datos verificables
  await B.c.query(`set session_replication_role = replica; delete from public.com_sc_documents where first_ingest_id in (select id from public.com_ingests where (at at time zone 'America/Argentina/Mendoza')::date < '2026-11-18') and last_ingest_id < (select min(id) from public.com_ingests where (at at time zone 'America/Argentina/Mendoza')::date >= '2026-11-18');
    update public.com_sc_documents set first_ingest_id = (select min(id) from public.com_ingests where (at at time zone 'America/Argentina/Mendoza')::date >= '2026-11-18') where first_ingest_id in (select id from public.com_ingests where (at at time zone 'America/Argentina/Mendoza')::date < '2026-11-18');
    delete from public.com_sc_documents where comp = 'FAC [A] 0001-00000777'; update public.com_sc_documents set last_ingest_id = (select max(id) from public.com_ingests where status = 'OK' and (at at time zone 'America/Argentina/Mendoza')::date <= '2026-11-30') where last_ingest_id in (select id from public.com_ingests where (at at time zone 'America/Argentina/Mendoza')::date > '2026-11-30');
    delete from public.com_ingests where (at at time zone 'America/Argentina/Mendoza')::date < '2026-11-18' or (at at time zone 'America/Argentina/Mendoza')::date > '2026-11-30'; set session_replication_role = origin;`).catch(e => { throw new Error('reconfigurar cargas: ' + e.message); });
  const kp = await kpi('dos', AT_OCT);
  res('K-10 con las cargas que hoy tiene PRODUCCIÓN (18/11 a 30/11), solicitud del 30/11/2026: si la NDP ya pagada NO figura en esos archivos (lo que contradice un listado por ventana) se identifica $300.000 y, como las cargas de noviembre abarcan octubre, el total se CERTIFICA: ver limitación «comprobante quitado del listado» (V3)',
    okSt(kp) && tot(kp) === 300000 && (kp.ops || []).length === 1 && kp.ops[0].comprobante === 'FAC [A] 0001-00000201' && (V5 || kp.coverage.covered === true), { status: kp.status, amount: kp.amount, coverage: kp.coverage, ops: (kp.ops || []).map(o => o.comprobante) });
  await B.c.query(`set session_replication_role = replica; insert into public.com_sc_documents(doc_key, cuit, client_name, comp, comp_n, prefix, class, doc_date, due, amount, last_saldo, first_ingest_id, last_ingest_id, part_key, seen_count)
      select '30700000022|NDPX000100000202|V' || v, '30700000022', 'QA DOS FINANCIACIONES', 'NDP [X] 0001-00000202', 'NDPX000100000202', 'NDP', 'VENTA', '2026-10-20', v::date, 100000, 0, (select min(id) from public.com_ingests where status = 'OK'), (select max(id) from public.com_ingests where status = 'OK'), 'V' || v, 13 from unnest(array['2026-10-27', '2026-11-03']) v; set session_replication_role = origin;`);
  const kp2 = await kpi('dos', AT_OCT);
  res('K-10b lo que muestra producción (el listado conserva las ventas canceladas): la NDP pagada sigue figurando con saldo 0 → octubre CERTIFICADO $400.000 con las cargas del 18/11 al 30/11',
    okSt(kp2) && tot(kp2) === 400000, { status: kp2.status, amount: kp2.amount, resumen: kp2.resumen });
  // MODO y circuito intactos
  const md = (await B.c.query(`select md5(pg_get_functiondef('public.com_kpi_for_client(uuid,timestamptz)'::regprocedure)) a, md5(pg_get_functiondef('public._com_month_covered(date)'::regprocedure)) b, md5(pg_get_functiondef('public._com_client_doc_key(com_clients,boolean)'::regprocedure)) c`)).rows[0];
  res('K-11 sin cambios: activación/modo (com_kpi_for_client), cobertura mensual vigente y cruce por documento conservan su huella de producción',
    md.a === '491883426d1ab4c4895bf422d195759d' && md.b === '72aed5c8eb33f721433190ce4863ba49' && md.c === 'e646c6ef7f901b86b567e6585e3c93ec', md);
  // REVERSIÓN
  await B.c.query(readFileSync(REV, 'utf8'));
  const rv = (await B.c.query(`select md5(pg_get_functiondef('public._com_kpi_raw(uuid,timestamptz)'::regprocedure)) m, to_regprocedure('public._com_fin_granted(text,date,date)') is null sin_aux, (select count(*) from public.com_sc_documents)::int docs`)).rows[0];
  res('K-12 REVERSIÓN: _com_kpi_raw vuelve EXACTAMENTE a producción (4737f983…), se quitan las funciones nuevas y no se toca ningún dato', rv.m === '4737f98351ecee4f68405157928834ef' && rv.sin_aux && rv.docs > 0, rv);
} catch (e) { res('K-XX ERROR', false, e.message); }
finally { await B.fin(); }
for (const r of R) console.log((r.ok ? 'PASS' : 'FAIL') + ' | ' + r.n + ' | ' + r.d.slice(0, 300));
console.log('KPI FINANCIACIÓN OTORGADA', R.filter(r => r.ok).length, '/', R.length); process.exitCode = R.every(r => r.ok) ? 0 : 1;
