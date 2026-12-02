// SOLO PRUEBAS LOCALES · KPI de financiación otorgada · V5 · PRUEBAS OBLIGATORIAS con la INGESTA REAL (com_ingest) y la SOLICITUD REAL
// (com_create_request). Datos FICTICIOS. Uso: node QA/kpi_fin/kpi_fin_v5_obligatoria.mjs [v4|v5]
// Las expectativas son las de la V5; corrida con v4 = contraste (los FAIL muestran qué cambia).
// Regla: una venta FAC/NDP con financiación propia acreditada se imputa por TODO su capital original, UNA vez, al mes de EMISIÓN en Cianbox.
import { base } from './base.mjs';
const VER = process.argv[2] || 'v5';
const MIG = { v3: 'QA/kpi_fin/v3_referencia.sql', v4: 'QA/kpi_fin/v4_referencia.sql', v5: 'propuestas/comercial/20261202000500_comercial_kpi_financiacion_otorgada_v5.sql' }[VER];
const OP = 'e0000000-0000-0000-0000-000000000006', COM = 'c0000000-0000-0000-0000-0000000000c1', APR = 'c0000000-0000-0000-0000-0000000000a2', ADM = 'e0000000-0000-0000-0000-00000000000a';
const R = []; const res = (n, ok, d = '') => { R.push({ n, ok: !!ok, d: typeof d === 'string' ? d : JSON.stringify(d) }); };
const B = await base({ dir: (process.env.OKD_PGDIR || '/tmp') + '/okd-kpifin4', aplicar: VER === 'v5' ? [MIG, 'propuestas/comercial/20261202000600_kpi_consulta_rapida.sql', 'propuestas/comercial/20261202000700_kpi_observacion_comercial.sql'] : [MIG] });
const q = async (s, a = []) => (await B.c.query(s, a)).rows;
const dv = b => { const w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; const s = w.reduce((t, x, i) => t + x * Number(b[i]), 0); const v = 11 - s % 11; return v === 11 ? 0 : v === 10 ? 9 : v; };
const cuit = b => b + dv(b);
const add = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const dias = (a, b) => { const o = []; for (let d = a; d <= b; d = add(d, 1)) o.push(d); return o; };
const FIN = cuit('3093000001'), TARDE = cuit('3093000002'), FOTO = cuit('3093000003'), OTRO = cuit('3093000005'), RELLENO = cuit('3093000009'), OMITIDO = cuit('3093000006'), SINOP = cuit('3093000011');
const fila = (cu, comp, d, m, s, due) => ({ c: 'QA', cuit: cu, comp, d, m, s, q: '', due });
// ACTIVIDAD DIARIA de otros clientes: una venta por día de la ventana (ya cancelada: saldo 0), como el listado real de Cianbox
const relleno = (desde, hasta, salvo = () => false) => dias(desde, hasta).filter(d => !salvo(d)).map((d, i) => fila(RELLENO, 'FAC B 0099-' + d.replace(/-/g, ''), d, 1000 + i, 0, d));
// una carga REAL: com_ingest como el Operario de Depósito; luego se fija la hora de subida simulada
async function cargar(hash, subida, filas) {
  await B.c.query('begin');
  try { await B.c.query(`select tst.u($1::uuid)`, [OP]); await B.c.query('set local role authenticated');
    const r = JSON.parse((await B.c.query(`select public.com_ingest('SC', $1::jsonb, $2::jsonb)::text r`, [JSON.stringify({ hash, loaded_at: subida.replace(' ', 'T'), batch: 1, batches: 1 }), JSON.stringify(filas)])).rows[0].r);
    await B.c.query('commit'); if (r.status !== 'OK') throw new Error(hash + ': ' + JSON.stringify(r));
    if (!subida.endsWith('Z')) await q(`update public.com_ingests set at = $2::timestamptz where id = $1`, [r.ingest_id, subida]); return r.ingest_id;
  } catch (e) { await B.c.query('rollback').catch(() => {}); throw e; } }
const kpi = async (cu, at) => (await q(`select public._com_kpi_raw((select id from public.com_clients where cuit = $1), $2::timestamptz) k`, [cu, at]))[0].k;
const ars = v => '$' + Number(v).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const OPF = 'FAC A 0070-00000001', CUOTAS = ['2026-11-09', '2026-12-09', '2027-01-08'];
const financiacion = saldo => CUOTAS.map(v => fila(FIN, OPF, '2026-10-10', 600000, saldo, v));   // capital ORIGINAL $600.000 en cada cuota de $200.000
// ventas de OTRO cliente el 14/10, el MISMO día en que se emitió la financiación de QA FINANCIACION OMITIDA (que NINGÚN archivo lista)
const otraVenta = () => [fila(OTRO, 'FAC A 0071-00000014', '2026-10-14', 82000, 0, '2026-10-14')];
const tarde = saldo => ['2026-11-19', '2026-12-19'].map(v => fila(TARDE, 'FAC A 0070-00000002', '2026-10-20', 300000, saldo, v));
try {
  await q(`set session_replication_role = replica; update public.com_settings set kpi_mode = 'PROVISORIO', coverage_gap_days = 4 where id = 'DEFAULT';
    insert into public.com_clients(erp_id, razon_social, doc_type, doc_number, doc_valid, cuit, status, search_text) values
      ('QA-F1', 'QA FINANCIACION OCTUBRE', 'CUIT', '${FIN}', true, '${FIN}', 'ACTIVO', 'QA FINANCIACION OCTUBRE'), ('QA-F2', 'QA EVIDENCIA TARDIA', 'CUIT', '${TARDE}', true, '${TARDE}', 'ACTIVO', 'QA EVIDENCIA TARDIA'),
      ('QA-F3', 'QA FOTO DE LA SOLICITUD', 'CUIT', '${FOTO}', true, '${FOTO}', 'ACTIVO', 'QA FOTO DE LA SOLICITUD'), ('QA-F4', 'QA OTRO CLIENTE', 'CUIT', '${OTRO}', true, '${OTRO}', 'ACTIVO', 'QA OTRO CLIENTE'),
      ('QA-F5', 'QA FINANCIACION OMITIDA', 'CUIT', '${OMITIDO}', true, '${OMITIDO}', 'ACTIVO', 'QA FINANCIACION OMITIDA'), ('QA-F6', 'QA SIN OPERACIONES', 'CUIT', '${SINOP}', true, '${SINOP}', 'ACTIVO', 'QA SIN OPERACIONES');
    set session_replication_role = origin;`);
  // ===== CARGAS del Saldo comprobante (ventana de emisión desde el 01/06 hasta el día anterior a la subida), el comprobante REPETIDO en todas =====
  const L = {};
  // el PRIMER archivo (03/08): movimientos de JUNIO y AGOSTO, ninguno de julio, y una venta saldada de OTRO cliente (contraejemplo O-07)
  const J = await cargar('OBL-JUN-AGO', '2026-08-03 09:00-03', [...relleno('2026-06-01', '2026-08-02', d => d.startsWith('2026-07')), fila(OTRO, 'FAC A 0071-00000001', '2026-08-01', 5000, 0, '2026-08-01')]);
  L.oct15 = await cargar('OBL-1015', '2026-10-15 09:00-03', [...relleno('2026-06-01', '2026-10-14'), ...otraVenta(), ...financiacion(200000)]);
  L.oct25 = await cargar('OBL-1025', '2026-10-25 09:00-03', [...relleno('2026-06-01', '2026-10-24'), ...otraVenta(), ...financiacion(200000)]);
  L.nov05 = await cargar('OBL-1105', '2026-11-05 09:00-03', [...relleno('2026-06-01', '2026-11-04'), ...otraVenta(), ...financiacion(200000)]);
  L.nov15 = await cargar('OBL-1115', '2026-11-15 09:00-03', [...relleno('2026-06-01', '2026-11-14'), ...otraVenta(), ...financiacion(200000), ...tarde(150000)]);   // ÚNICA evidencia de la de QA EVIDENCIA TARDIA
  L.nov20 = await cargar('OBL-1120', '2026-11-20 09:00-03', [...relleno('2026-06-01', '2026-11-19'), ...otraVenta(), ...financiacion(0), ...tarde(150000)]);        // CANCELADA en noviembre
  // ===== solicitudes REALES (com_create_request) · Comercial de Montecaseros =====
  await q(`set session_replication_role = replica; select set_config('okd.sync', 'on', false); insert into auth.users(id, email) values ('${COM}', 'com.qa@t'), ('${APR}', 'aprob.qa@t') on conflict do nothing;
    insert into public.profiles(id, full_name, email, role, status) values ('${COM}', 'Comercial QA', 'com.qa@t', 'COMERCIAL', 'ACTIVO'), ('${APR}', 'Aprobador QA', 'aprob.qa@t', 'ADMIN', 'ACTIVO') on conflict (id) do nothing;
    select set_config('okd.sync', '', false);
    insert into public.com_user_assignments(user_id, channel, branch) values ('${COM}', 'SUCURSAL', 'MONTECASEROS') on conflict (user_id) do update set channel = 'SUCURSAL', branch = 'MONTECASEROS';
    update public.com_routing set approver_user_id = '${APR}' where channel_key = 'SUCURSAL:MONTECASEROS'; set session_replication_role = origin;`);
  const hoy = (await q(`select (now() at time zone 'America/Argentina/Mendoza')::date::text d`))[0].d;
    const crear = async (op, cu = FOTO) => { const cid = (await q(`select id from public.com_clients where cuit = $1`, [cu]))[0].id; await B.c.query('begin'); try { await B.c.query(`select tst.u($1::uuid)`, [COM]); await B.c.query('set local role authenticated');
    const r = (await B.c.query(`select public.com_create_request('FINANCIACION', $1::uuid, 'QA-FOTO', $2::jsonb, null, $3)::text r`, [cid, JSON.stringify({ amount: 450000, installments: 1, first_due: add(hoy, 7) }), op])).rows[0].r;
    await B.c.query('commit'); return JSON.parse(r); } catch (e) { await B.c.query('rollback'); return { error: e.message }; } };
  // O-09 · con COBERTURA PARCIAL (todavía ninguna carga generada después del 30/11) la solicitud se ENVÍA igual y guarda ese KPI
  const rp = await crear('obl-parcial', FIN), fotoP = rp.id ? (await q(`select kpi_snapshot k from public.com_requests where id = $1`, [rp.id]))[0].k : null;
  L.dic01 = await cargar('OBL-1201', '2026-12-01 06:00-03', [...relleno('2026-06-01', '2026-11-30'), ...otraVenta(), ...financiacion(0), ...tarde(150000)]);
  L.dic02 = await cargar('OBL-1202', '2026-12-02 07:00-03', [...relleno('2026-06-01', '2026-12-01'), ...otraVenta(), ...financiacion(0), ...tarde(150000)]);   // ya trae emisiones del 01/12
  const sinPiso = k => k.status === 'COBERTURA_PARCIAL' && k.floor === undefined && k.ceiling === undefined && k.amount === undefined;
  if (VER === 'v5') {
    const [{id}] = await q("insert into public.noc_order_imports(file_hash,imported_at,imported_by) values(repeat('a',64),'2026-10-01',$1) returning id", [OP]);
    await q(`insert into public.noc_order_invoices select $1, n::text, array['FAC [A] 0080-' || lpad(n::text,8,'0')] from generate_series(1,14000) n`, [id]);
    await q('analyze public.noc_order_invoices');
    await q("set statement_timeout = '3s'");
    const start = performance.now();
    const financ = await kpi(FIN, '2026-11-21 12:00-03');
    res('Referencia comercial sobre capital identificado', financ.referencia_comercial?.piso === 750000 && financ.referencia_comercial?.techo === 900000, financ.referencia_comercial);
    res('Consulta con 14.000 pedidos dentro del límite de 3 segundos', financ.identificado === 600000, Math.round(performance.now() - start) + ' ms');
  }
  // ===== O-01 · solicitud de NOVIEMBRE (consulta al 21/11): $600.000 identificados en OCTUBRE, una sola vez =====
  const k1 = await kpi(FIN, '2026-11-21 10:00-03'), o1 = (k1.ops || []).filter(o => o.comprobante === OPF);
  res('O-01 [regla ya probada] solicitud de NOVIEMBRE (21/11): $600.000 (3 cuotas de $200.000, emitida el 10/10, repetida en 7 cargas, CANCELADA el 20/11) se imputan a OCTUBRE UNA vez: «Financiación identificada en octubre: $600.000,00 · cobertura parcial», sin piso ni techo',
    k1.titulo === 'Financiación propia otorgada en octubre de 2026' && o1.length === 1 && o1[0].importe === 600000 && o1[0].cuotas === 3 && Number(k1.identificado) === 600000
      && k1.resumen === 'Financiación identificada en octubre: $600.000,00 · cobertura parcial' && sinPiso(k1),
    { status: k1.status, identificado: k1.identificado, amount: k1.amount, floor: k1.floor, resumen: k1.resumen });
  // ===== O-03 · solicitud de DICIEMBRE (consulta al 05/12): período NOVIEMBRE → esa operación suma $0 =====
  const k3 = await kpi(FIN, '2026-12-05 10:00-03');
  res('O-02 [regla ya probada] solicitud de DICIEMBRE (05/12): período noviembre; la financiación de octubre (cancelada en noviembre) suma $0: «Sin financiación identificada en las cargas disponibles»',
    k3.titulo === 'Financiación propia otorgada en noviembre de 2026' && !(k3.ops || []).some(o => o.comprobante === OPF) && k3.resumen === 'Sin financiación identificada en las cargas disponibles' && sinPiso(k3),
    { status: k3.status, amount: k3.amount, resumen: k3.resumen });
  // ===== O-03 · EVIDENCIA TARDÍA: la única evidencia llegó el 15/11 → la consulta HISTÓRICA al 04/11 no puede usarla =====
  const t4 = await kpi(TARDE, '2026-11-04 10:00-03'), t16 = await kpi(TARDE, '2026-11-16 10:00-03');
  res('O-03 [ya probada] la ÚNICA evidencia de $300.000 llegó el 15/11: la consulta histórica al 04/11 NO la usa; al 16/11 sí («Financiación identificada en octubre: $300.000,00 · cobertura parcial»)',
    t4.resumen === 'Sin financiación identificada en las cargas disponibles' && !(t4.ops || []).length && t16.resumen === 'Financiación identificada en octubre: $300.000,00 · cobertura parcial' && sinPiso(t16),
    { al_04_11: t4.resumen, al_16_11: t16.resumen });
  // ===== PUNTO 1 · archivo con movimientos TODOS los días que OMITE una financiación en un día con otras ventas =====
  const dias14 = (await q(`select count(*)::int n from public.com_sc_documents d join public.com_ingests i on i.id = d.last_ingest_id where d.doc_date = '2026-10-14' and d.cuit <> $1`, [OMITIDO]))[0].n;
  const diasOct = (await q(`select count(distinct doc_date)::int n from public.com_sc_documents where doc_date between '2026-10-01' and '2026-10-31'`))[0].n;
  const om = await kpi(OMITIDO, '2026-11-21 10:00-03'), sn = await kpi(SINOP, '2026-11-21 10:00-03');
  res('O-04 PUNTO 1 · las cargas traen movimientos TODOS los días de octubre (31 de 31) y el 14/10 otras ventas, pero OMITEN la financiación de $350.000 emitida ese día: el KPI NO certifica octubre; muestra «Sin financiación identificada en las cargas disponibles» con cobertura parcial, sin piso ni techo',
    diasOct === 31 && dias14 >= 2 && om.resumen === 'Sin financiación identificada en las cargas disponibles' && sinPiso(om) && /no permiten demostrar que el mes esté completo/.test(om.detail || ''),
    { dias_de_octubre_con_movimientos: diasOct, ventas_del_14_10: dias14, status: om.status, amount: om.amount, floor: om.floor, resumen: om.resumen, detalle: om.detail });
  const sinFechas = x => JSON.stringify({ ...x, last_update: null, computed_at: null });
  res('O-05 PUNTO 1 · por qué no se puede demostrar: con las MISMAS cargas, el cliente cuya financiación se omitió y un cliente que nunca operó dan EXACTAMENTE el mismo resultado (los archivos no distinguen «no existe» de «se omitió»)',
    sinFechas(om) === sinFechas(sn), { omitida: om.resumen, sin_operaciones: sn.resumen });
  const kj = await kpi(FIN, '2026-08-10 10:00-03');
  res('O-12 [corrección V4 conservada] archivo con movimientos de junio y agosto y una venta saldada de otro cliente: julio NO se certifica', kj.resumen === 'Sin financiación identificada en las cargas disponibles' && sinPiso(kj), { status: kj.status, resumen: kj.resumen });
  // ===== solicitudes REALES (com_create_request) =====
  const fid = (await q(`select id from public.com_clients where cuit = $1`, [FOTO]))[0].id;
  const verComercial = async id => { await B.c.query('begin'); await B.c.query(`select tst.u($1::uuid)`, [COM]); await B.c.query('set local role authenticated');
    const k = (await B.c.query(`select public.com_kpi_for_client($1::uuid) k`, [id])).rows[0].k; await B.c.query('commit'); return k; };
  const foto = async id => (await q(`select kpi_snapshot k from public.com_requests where id = $1`, [id]))[0]?.k;
  const vista = async id => (await q(`select public._com_view(r, true) v from public.com_requests r where r.id = $1`, [id]))[0]?.v;
  // O-06 · la solicitud con cobertura parcial se ENVÍA normalmente (la de antes de diciembre: «Sin financiación…»)
  const fotoP2 = rp.id ? await foto(rp.id) : null;
  res('O-06 con COBERTURA PARCIAL la solicitud se ENVÍA normalmente (sin confirmaciones ni cargas adicionales) y guarda su KPI; las cargas posteriores no lo cambian',
    !rp.error && fotoP && fotoP.status === 'COBERTURA_PARCIAL' && fotoP.resumen === 'Sin financiación identificada en las cargas disponibles' && fotoP.floor === undefined && JSON.stringify(fotoP) === JSON.stringify(fotoP2),
    { solicitud: rp.number || rp.error, foto: fotoP && [fotoP.status, fotoP.resumen] });
  // financiación del MES ANTERIOR (a la fecha real) para QA FOTO: 2 cuotas, capital $240.000
  const mesAnt = (await q(`select to_char(date_trunc('month', now() at time zone 'America/Argentina/Mendoza') - interval '1 month', 'YYYY-MM-DD') d`))[0].d;
  const mesNom = (await q(`select (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month from $1::date)::int] m`, [mesAnt]))[0].m;
  const cuotaF = (i, imp, fecha) => fila(FOTO, 'FAC A 0072-00000001', fecha || add(mesAnt, 3), imp, 120000, add(mesAnt, 33 + 30 * i));
  await cargar('OBL-FOTO', new Date().toISOString(), [...relleno('2026-06-01', add(hoy, -1)), cuotaF(0, 240000), cuotaF(1, 240000)]);
  const r3 = await crear('obl-foto-identificada'), f3 = r3.id ? await foto(r3.id) : null;
  res('O-07 PUNTO 1 · solicitud con capital IDENTIFICADO y cobertura parcial: se envía normalmente y guarda «Financiación identificada en ' + mesNom + ': $240.000,00 · cobertura parcial», sin piso ni techo',
    !r3.error && f3 && f3.resumen === 'Financiación identificada en ' + mesNom + ': $240.000,00 · cobertura parcial' && f3.floor === undefined && f3.ceiling === undefined && Number(f3.identificado) === 240000,
    { solicitud: r3.number || r3.error, foto: f3 && [f3.status, f3.resumen, f3.floor] });
  // ===== PUNTO 2 · cargas POSTERIORES que cambian el importe y la fecha (conflicto) de esa financiación =====
  const enviada = (await q(`select created_at from public.com_requests where id = $1`, [r3.id]))[0].created_at;
  await cargar('OBL-CAMBIO-IMPORTE', new Date().toISOString(), [...relleno('2026-06-01', add(hoy, -1)), cuotaF(0, 250000), cuotaF(1, 240000)]);            // la cuota 1 trae OTRO importe original
  await cargar('OBL-CAMBIO-FECHA', new Date().toISOString(), [...relleno('2026-06-01', add(hoy, -1)), cuotaF(0, 240000), cuotaF(1, 240000, add(mesAnt, 4))]);  // la cuota 2 trae OTRA fecha de emisión
  const conf = (await q(`select count(*)::int n from public.com_sc_documents where comp = 'FAC A 0072-00000001' and status = 'CONFLICTO'`))[0].n;
  const vivo = await verComercial(fid), f3b = await foto(r3.id), v3 = await vista(r3.id);
  res('O-08 PUNTO 2 · después de enviarla llegan dos cargas: una cambia el importe y otra la fecha de emisión (2 comprobantes en CONFLICTO). El KPI vivo pasa a «A verificar» y NO suma; la solicitud ya enviada conserva EXACTAMENTE su KPI guardado',
    conf === 2 && (vivo.a_verificar || []).some(o => o.comprobante === 'FAC A 0072-00000001') && Number(vivo.identificado) === 0 && JSON.stringify(f3b) === JSON.stringify(f3),
    { conflictos: conf, vivo: [vivo.status, vivo.resumen], guardado: f3b && f3b.resumen });
  res('O-09 PUNTO 2 · al REABRIR la solicitud se usa el KPI guardado al enviarla (vista de la solicitud = foto guardada, no el KPI vivo)',
    v3 && JSON.stringify(v3.kpi) === JSON.stringify(f3) && JSON.stringify(v3.kpi) !== JSON.stringify(vivo), { vista: v3 && v3.kpi && v3.kpi.resumen, vivo: vivo.resumen });
  // consulta HISTÓRICA independiente a la hora de envío: los conflictos llegaron DESPUÉS → se reconstruye con el importe y la fecha originales
  const h = (await q(`select public._com_kpi_raw($1::uuid, $2::timestamptz) k`, [fid, enviada]))[0].k;
  const clave = x => JSON.stringify([x.status, x.identificado, x.resumen, (x.ops || []).map(o => [o.comprobante, o.importe, o.fecha, o.estado]), (x.a_verificar || []).length]);
  res('O-10 PUNTO 2 · la consulta HISTÓRICA independiente a la hora de envío reconstruye el MISMO resultado que la foto (los conflictos posteriores no se aplican: la ingesta conserva importe y fecha originales y anota cada conflicto con su carga)',
    clave(h) === clave(f3), { historico: h.resumen, foto: f3 && f3.resumen });
  res('O-11 PUNTO 2 · y declara su LIMITACIÓN: indica cuántas cargas posteriores excluyó y que padrón, tipos de comprobante y porcentajes son los vigentes hoy; para lo que se mostró, vale la foto guardada',
    h.reconstruccion && h.reconstruccion.cargas_posteriores_excluidas >= 2 && /padrón de clientes/.test(h.reconstruccion.limitacion) && /vale la foto guardada/.test(h.reconstruccion.limitacion),
    h.reconstruccion || null);
} catch (e) { res('X ERROR', false, e.stack || e.message); }
finally { await B.fin(); }
for (const r of R) console.log((r.ok ? 'PASS' : 'FAIL') + ' | ' + r.n + ' | ' + r.d.slice(0, 400));
console.log('KPI V5 PRUEBAS OBLIGATORIAS (' + VER + ')', R.filter(r => r.ok).length, '/', R.length); process.exitCode = R.every(r => r.ok) ? 0 : 1;
