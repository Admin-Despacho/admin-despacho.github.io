// SOLO PRUEBAS LOCALES · CUPO DE FINANCIACIÓN PROPIA V2 · deuda con los criterios del KPI (part_key / comp_group), volumen de producción.
// Datos 100 % ficticios: CUIT 30-0000xxxx-x (no asignables a empresas reales), nombres «CLIENTE QA n». Sin correo; sin producción.
// Las cargas se hacen con la MISMA importación de producción (com_ingest), con el campo «cuota» VACÍO como en producción (parte = vencimiento).
import pgmod from '../tooling/node_modules/pg/lib/index.js';
const pg = pgmod.default || pgmod;
const W = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
const cuitDe = i => { for (let k = i; ; k += 100000) { const b = '3000' + String(k).padStart(6, '0'), s = [...b].reduce((t, d, j) => t + Number(d) * W[j], 0); let v = 11 - s % 11; if (v === 11) v = 0; if (v !== 10) return b + v; } };
const OP = 'e0000000-0000-0000-0000-000000000006';
const day = (base, n) => { const d = new Date(base + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const r2 = v => Math.round(v * 100) / 100;

export async function cupo({ q, as, res, req, pedir, J, A, FR, WI, G, CC, CS, CID, PORT }) {
  const M = {};   // mediciones
  const ms = async f => { const t = process.hrtime.bigint(); const v = await f(); return [v, Number(process.hrtime.bigint() - t) / 1e6]; };
  const st = async u => { const r = await as(u, `select public.com_fin_quota_status()::text`); return r.ok ? J(r.v) : r; };
  const mes = (await q(`select date_trunc('month', now() at time zone 'America/Argentina/Buenos_Aires')::date::text m`))[0].m;
  const hoy = (await q(`select (now() at time zone 'America/Argentina/Buenos_Aires')::date::text d`))[0].d;
  await q(`update public.com_settings set hours_enabled = false where id = 'DEFAULT'`);   // los horarios no intervienen en estas pruebas
  // aislamiento: las aprobaciones de las pruebas de horario se pasan a meses anteriores para que el cupo de este mes arranque en cero
  await q(`update public.com_requests set decided_at = decided_at - interval '150 days' where kind = 'FINANCIACION' and status in ('APROBADA', 'APROBADA_MOD')`);

  // ---------- 0) sin ninguna carga ----------
  const s0 = await st(CC);
  res('CQ-00 sin ninguna carga válida del Saldo comprobante: «Deuda a verificar» (nunca $0)', s0.enabled === true && s0.debt.status === 'A_VERIFICAR' && s0.debt.cianbox === null && /no hay ninguna carga/.test(s0.debt.motivos[0]), s0.debt);

  // ---------- 1) cargas con volumen de producción (28.684 filas en la última), campo «cuota» vacío ----------
  const ingest = async (name, at, rows, status = 'OK') => {
    const nb = Math.ceil(rows.length / 2000), hash = name + '-' + Math.random(); let ack;
    const [, t] = await ms(async () => { for (let b = 1; b <= nb; b++) { ack = await as(OP, `select public.com_ingest('SC', $1::jsonb, $2::jsonb)::text`, [JSON.stringify({ hash, file_name: name + '.xlsx', loaded_at: at, batch: b, batches: nb }), JSON.stringify(rows.slice((b - 1) * 2000, b * 2000))]); if (!ack.ok) throw new Error(name + ': ' + ack.err); } });
    const id = J(ack.v).ingest_id; await q(`update public.com_ingests set at = $2 where id = $1`, [id, at]); return { id, ms: t };
  };
  const row = (cuit, comp, d, m, s, due, c = 'CLIENTE QA') => ({ c, cuit, comp, n: '', d, m, ve: null, s, due: due || '', q: '' });
  // base: ventas comunes (1 parte) + financiaciones en 3 cuotas (vencimientos distintos, importe original repetido, saldo por cuota)
  const NC = 1800, normales = [], fin = [];
  for (let i = 0; i < 25000; i++) normales.push(row(cuitDe(1000 + i % NC), 'FAC [A] 0007-' + String(100000 + i).padStart(8, '0'), day('2026-11-01', i % 44), 10000 + (i % 97) * 1000, (i % 5 === 0) ? 10000 + (i % 97) * 1000 : 0, day('2026-11-01', i % 44 + 30)));
  for (let i = 0; i < 40; i++) { const cu = cuitDe(5000 + i), comp = 'FAC [A] 0009-' + String(200000 + i).padStart(8, '0'), d = day('2026-11-10', i % 30), tot = 300000 + (i % 7) * 30000;
    fin.push({ cu, comp, d, tot, cuotas: [1, 2, 3].map(k => ({ due: day(d, 7 * k), s: r2(tot / 3) })) }); }
  // historial: comprobantes viejos que solo figuran en cargas anteriores (la tabla crece como en producción)
  const viejos = (k, n) => Array.from({ length: n }, (_, i) => row(cuitDe(1000 + i % NC), 'FAC [A] 000' + k + '-' + String(300000 + i).padStart(8, '0'), day('2026-10-01', i % 30), 20000, 20000, day('2026-10-01', i % 30 + 30)));
  const finRows = (pagas, filtro = () => true) => fin.filter(filtro).flatMap((f, i) => f.cuotas.slice(pagas(i)).map(c => row(f.cu, f.comp, f.d, f.tot, c.s, c.due)));
  // escenarios puntuales (CUIT propios)
  const S = { todas: cuitDe(90001), una: cuitDe(90002), parcial: cuitDe(90003), cancelada: cuitDe(90004), repetido: cuitDe(90005), nunca: cuitDe(90006), conflicto: cuitDe(90007), comun: cuitDe(90008) };
  const cuotas3 = (cu, comp, d, tot) => [1, 2, 3].map(k => row(cu, comp, d, tot, tot / 3, day(d, 7 * k)));
  const L1 = [...normales.slice(0, 26000), ...viejos(5, 9000), ...finRows(() => 0), ...cuotas3(S.una, 'FAC [A] 0011-00000002', '2026-11-20', 600000), ...cuotas3(S.cancelada, 'FAC [A] 0011-00000004', '2026-11-20', 300000),
    row(S.nunca, 'FAC [A] 0011-00000006', '2026-11-25', 400000, 200000, '2026-12-02'), ...cuotas3(S.conflicto, 'FAC [A] 0011-00000007', '2026-11-25', 300000), row('2000000000X', 'FAC [B] 0002-00000001', '2026-11-25', 90000, 90000, '2026-12-25'),
    { c: 'SALDO', cuit: S.comun, comp: 'Saldo Anterior', san: true }];
  const L2 = [...normales.slice(0, 26000), ...viejos(6, 9000), ...finRows(i => i % 3 === 0 ? 1 : 0), ...cuotas3(S.una, 'FAC [A] 0011-00000002', '2026-11-20', 600000).slice(1), ...cuotas3(S.cancelada, 'FAC [A] 0011-00000004', '2026-11-20', 300000).slice(2)];
  const pagadasL3 = i => i % 3 === 0 ? 2 : i % 3 === 1 ? 1 : 0;
  const L3 = [...normales.slice(0, 24800), ...finRows(pagadasL3),
    ...cuotas3(S.todas, 'FAC [A] 0011-00000001', '2026-12-01', 600000),                                                       // 3 cuotas pendientes: $600.000
    row(S.una, 'FAC [A] 0011-00000002', '2026-11-20', 600000, 200000, day('2026-11-20', 21)),                                   // UNA sola cuota pendiente (historial): $200.000
    row(S.parcial, 'FAC [A] 0011-00000003', '2026-12-01', 300000, 50000, '2026-12-08'), row(S.parcial, 'FAC [A] 0011-00000003', '2026-12-01', 300000, 100000, '2026-12-15'), row(S.parcial, 'FAC [A] 0011-00000003', '2026-12-01', 300000, 100000, '2026-12-22'),   // pago parcial: $250.000
    ...cuotas3(S.repetido, 'FAC [A] 0011-00000005', '2026-12-02', 300000), ...cuotas3(S.repetido, 'FAC [A] 0011-00000005', '2026-12-02', 300000),   // comprobante REPETIDO en la carga: $300.000 una vez
    row(S.nunca, 'FAC [A] 0011-00000006', '2026-11-25', 400000, 200000, '2026-12-09'),                                         // dos cuotas que NUNCA coexistieron: a verificar
    row(S.conflicto, 'FAC [A] 0011-00000007', '2026-11-25', 310000, 100000, '2026-12-09'),                                     // importe distinto al de la carga anterior: conflicto → a verificar
    row(S.comun, 'FAC [A] 0011-00000008', '2026-12-05', 80000, 80000, '2026-12-20'),                                           // venta común con saldo: no es financiación
    row('2000000000X', 'FAC [B] 0002-00000001', '2026-11-25', 90000, 90000, '2026-12-25')];                                     // sin CUIT válido: no se puede evaluar
  // L3: llevar a 28.684 filas como la carga 2833 de producción
  for (let i = 0; L3.length < 28684; i++) L3.push(row(cuitDe(3000 + i % 900), 'NDC [A] 0007-' + String(500000 + i).padStart(8, '0'), '2026-12-10', 5000, 0, ''));
  const g1 = await ingest('saldo_comprobante_qa_1', '2026-12-05T08:00:00-03:00', L1), g2 = await ingest('saldo_comprobante_qa_2', '2026-12-10T08:00:00-03:00', L2);
  const [g3] = await ms(() => ingest('saldo_comprobante_qa_3', '2026-12-15T09:41:00-03:00', L3)); M.ingesta_28684_filas_ms = Math.round(g3.ms);
  const vol = (await q(`select count(*)::int docs, count(*) filter (where cuota is not null)::int con_cuota, count(*) filter (where last_ingest_id = $1)::int ultima, pg_total_relation_size('public.com_sc_documents') bytes from public.com_sc_documents`, [g3.id]))[0];
  M.volumen = vol;
  res('CQ-01 volumen de producción con el campo «cuota» completamente VACÍO (la parte sale del vencimiento: part_key «V…»), con la misma importación de producción', vol.con_cuota === 0 && vol.ultima >= 28000 && vol.docs > 40000, vol);
  // esperado: bulk (saldo por cuota pendiente según pagadasL3) + escenarios
  const bulk = r2(fin.reduce((t, f, i) => t + f.cuotas.slice(pagadasL3(i)).reduce((a, c) => a + c.s, 0), 0));
  const esperado = r2(bulk + 600000 + 200000 + 250000 + 300000);
  const [s1, t1] = await ms(() => st(CC));
  M.primera_consulta_tras_carga_ms = Math.round(t1);
  const snap = (await q(`select ms, octet_length(result::text) bytes from public.com_fin_debt_snapshot where ingest_id = $1`, [g3.id]))[0];
  M.calculo_deuda_servidor_ms = snap && snap.ms; M.foto_por_carga_bytes = snap && snap.bytes;
  res('CQ-02 deuda identificada con los criterios del KPI (comp_group + part_key + coexistencia + conflictos): suma el SALDO de cada cuota vigente de la última carga',
    Number(s1.debt.cianbox) === esperado && s1.debt.status === 'VERIFICADA' && s1.debt.carga.id == g3.id, { esperado, obtenido: s1.debt.cianbox, comprobantes: s1.debt.comprobantes, status: s1.debt.status });
  const docsOf = async cu => (await q(`select d.part_key, d.last_saldo::float s, d.last_ingest_id = $2 vig from public.com_sc_documents d where d.cuit = $1 order by d.part_key`, [cu, g3.id]));
  const debtOf = async cu => Number((await q(`with c as (select public._com_fin_debt_compute($2) r) select 1`, [cu, g3.id])) && 0);
  const grp = async cu => (await q(`select count(distinct part_key)::int partes, coalesce(sum(last_saldo) filter (where last_ingest_id = $2), 0)::float vigente from public.com_sc_documents where cuit = $1`, [cu, g3.id]))[0];
  const [gt, gu, gp, gc, gr] = await Promise.all([grp(S.todas), grp(S.una), grp(S.parcial), grp(S.cancelada), grp(S.repetido)]);
  res('CQ-03 factura con las 3 cuotas pendientes: $600.000', gt.partes === 3 && gt.vigente === 600000, gt);
  res('CQ-04 factura con UNA sola cuota pendiente: sigue identificada como financiación por el historial (3 partes vistas) y suma solo esa cuota ($200.000)', gu.partes === 3 && gu.vigente === 200000 && s1.debt.una_cuota_pendiente >= 1, { ...gu, una_cuota_pendiente: s1.debt.una_cuota_pendiente });
  res('CQ-05 pago parcial: suma el saldo real de cada cuota ($50.000 + $100.000 + $100.000), sin descontarlo dos veces ni usar el importe original', gp.vigente === 250000, gp);
  res('CQ-06 cancelación total: ninguna cuota en la última carga → $0 para esa factura (no se usa el historial para inventar deuda)', gc.vigente === 0, gc);
  res('CQ-07 comprobante repetido en la misma carga: se cuenta UNA vez ($300.000, no $600.000)', gr.vigente === 300000 && gr.partes === 3, gr);
  res('CQ-08 dos cuotas que NUNCA coexistieron en una carga válida y un comprobante con importe contradictorio: «a verificar», fuera del total y a la vista',
    s1.debt.a_verificar === 2 && Number(s1.debt.a_verificar_saldo) === 300000 && s1.debt.a_verificar_detalle.some(x => /dos de sus cuotas juntas/.test(x.motivo)) && s1.debt.a_verificar_detalle.some(x => /contradictorios/.test(x.motivo)), s1.debt.a_verificar_detalle);
  res('CQ-09 venta común con saldo y cliente sin CUIT válido: no suman; el CUIT inválido queda informado en la carga', s1.debt.ventas_comunes_con_saldo >= 1 && s1.debt.carga.sin_cuit >= 1, { comunes: s1.debt.ventas_comunes_con_saldo, sin_cuit: s1.debt.carga.sin_cuit });
  // segunda consulta: lee la foto
  const [, t2] = await ms(() => st(CC)); M.consulta_con_foto_ms = Math.round(t2);
  const ex = (await q(`explain (analyze, buffers, format json) select public._com_fin_quota_calc()`))[0]['QUERY PLAN'][0];
  M.calc_con_foto_ms = Math.round(ex['Execution Time']); M.calc_con_foto_buffers = (ex.Plan['Shared Hit Blocks'] || 0) + (ex.Plan['Shared Read Blocks'] || 0);
  await q(`delete from public.com_fin_debt_snapshot`); const ex2 = (await q(`explain (analyze, buffers, format json) select public._com_fin_debt_compute($1)`, [g3.id]))[0]['QUERY PLAN'][0];
  M.calculo_deuda_frio_ms = Math.round(ex2['Execution Time']); await st(CC);
  const trg = (await q(`select count(*)::int n from pg_trigger t where t.tgrelid in ('public.com_sc_documents'::regclass, 'public.com_ingests'::regclass, 'public.com_ingest_batches'::regclass) and not t.tgisinternal`))[0].n;
  M.disparadores_en_importacion = trg; M.disparadores_en_importacion_antes = globalThis.TRG_ANTES;
  M.respuesta_status_comercial_bytes = JSON.stringify(await st(CC)).length;
  res('CQ-10 consumo: la deuda de Cianbox se calcula UNA vez por carga (foto de 1 fila); las consultas siguientes leen la foto. Sin disparadores nuevos en la importación',
    trg === globalThis.TRG_ANTES && M.consulta_con_foto_ms < 200 && snap && snap.bytes < 8000 && (await q(`select count(*)::int n from public.com_fin_debt_snapshot`))[0].n === 1, M);

  // ---------- 2) cupo: ventas, disponible y no reflejadas ----------
  const sales = 500000000;
  const sc = await as(CC, `select public.com_fin_quota_set($1::date, $2, 10, null)::text`, [mes, sales]), sw = await as(WI, `select public.com_fin_quota_set($1::date, $2, 10, null)::text`, [mes, sales]);
  res('CQ-11 solo los Administradores cargan las ventas', !sc.ok && !sw.ok && /FORBIDDEN/.test(sc.err), [sc.err, sw.err]);
  await as(FR, `select public.com_fin_quota_set($1::date, $2, 10, null)::text`, [mes, sales]);
  const sQ = await st(CC), cupoE = 50000000;
  res('CQ-12 fórmula: cupo 10 % ($50.000.000) · disponible mensual = cupo − otorgado · disponible por deuda = cupo − deuda · disponible = el menor (sin sumar otorgado y deuda)',
    Number(sQ.quota) === cupoE && Number(sQ.rest_quota) === cupoE && Number(sQ.rest_debt) === r2(cupoE - esperado) && Number(sQ.available) === r2(Math.min(cupoE, cupoE - esperado)) && sQ.certified === true,
    { quota: sQ.quota, rest_quota: sQ.rest_quota, rest_debt: sQ.rest_debt, available: sQ.available, limited_by: sQ.limited_by });
  const ap = async (amount, reason, order = null) => { const r = await pedir(CS, amount); if (order) await q(`update public.com_requests set order_ref = $2 where id = $1`, [r.id, order]); const v = (await req(r.id)).version; const d = await as(WI, `select public.com_decide($1, $2, 'APROBAR', null, $3)::text`, [r.id, v, reason]); return { id: r.id, d }; };
  // aprobada DESPUÉS de la última carga: todavía no está en Cianbox → suma como «no reflejada»
  const x1 = await ap(400000, null), s2 = await st(CC);
  res('CQ-13 financiación aprobada que todavía no figura en Cianbox: suma a la deuda como «aprobada no reflejada» (el disponible no se sobreestima)',
    Number(s2.debt.no_reflejadas.total) === 400000 && s2.debt.no_reflejadas.posteriores_a_la_carga === 1 && Number(s2.debt.vigente) === r2(esperado + 400000) && Number(s2.granted) === 400000, s2.debt.no_reflejadas);
  // ya reflejada por PEDIDO: el informe de Pedidos vincula el pedido con la factura que ya está en el Saldo comprobante → no se duplica
  await q(`insert into public.noc_order_imports(file_hash, imported_by) values (md5('pedidos-qa') || md5('x'), $1)`, [A]);
  const imp = (await q(`select id from public.noc_order_imports order by id desc limit 1`))[0].id;
  await q(`insert into public.noc_order_invoices(import_id, order_number, invoices) values ($1, '77001', array['FAC [A] 0009-00200005'])`, [imp]);
  const cuRef = fin[5].cu; await q(`update public.com_clients set cuit = $1, doc_number = $1 where id = $2`, [cuRef, CID]).catch(() => null);
  const x2 = await ap(330000, null, '77001'), s3 = await st(CC);
  res('CQ-14 aprobada cuya factura YA está en el Saldo comprobante (vínculo por pedido): no se suma otra vez (sin doble contabilización)',
    Number(s3.debt.no_reflejadas.total) === 400000 && s3.debt.no_reflejadas.reflejadas >= 1, s3.debt.no_reflejadas);
  // ---------- 3) exceso, motivo, foto histórica, simultáneas ----------
  const x3 = await ap(60000000, 'Cliente estratégico, autorizado por Dirección'), u3 = (await q(`select * from public.com_fin_quota_uses where request_id = $1`, [x3.id]))[0];
  const s4 = await st(FR);
  res('CQ-15 BETA: aprobar por encima del disponible NO se bloquea; queda «EXCEDE CUPO» con importe excedido, usuario, fecha, importes usados y motivo',
    x3.d.ok && u3.exceeds === true && Number(u3.excess) > 0 && u3.decided_by === WI && u3.at && Number(u3.quota) === cupoE && s4.uses.find(u => u.exceeds).reason === 'Cliente estratégico, autorizado por Dirección', { excess: u3.excess, available_before: u3.available_before });
  res('CQ-16 disponible NEGATIVO: se informa el importe excedido (no se muestra $0 a secas)', Number(s4.available) === 0 && Number(s4.excess) > 0 && Number(s4.available_raw) < 0, { available: s4.available, raw: s4.available_raw, excess: s4.excess });
  // simultáneas: dos aprobaciones al mismo tiempo desde dos conexiones; la segunda ve a la primera
  const rA = await pedir(CS, 1000000), rB = await pedir(CS, 1000000);
  const c2 = new pg.Client({ host: '127.0.0.1', port: PORT, user: 'postgres', password: 'x', database: 'postgres' }); await c2.connect();
  const asOn = async (cl, u, sql, args) => { await cl.query('begin'); try { await cl.query(`select tst.u($1::uuid)`, [u]); await cl.query('set local role authenticated'); const r = await cl.query(sql, args); await cl.query('commit'); return { ok: true, v: r.rows[0] }; } catch (e) { await cl.query('rollback'); return { ok: false, err: e.message }; } };
  const vA = (await req(rA.id)).version, vB = (await req(rB.id)).version;
  const [da, db] = await Promise.all([as(WI, `select public.com_decide($1, $2, 'APROBAR', null, null)::text`, [rA.id, vA]), asOn(c2, WI, `select public.com_decide($1, $2, 'APROBAR', null, null)::text`, [rB.id, vB])]);
  await c2.end();
  const uA = (await q(`select granted_before::float g from public.com_fin_quota_uses where request_id = $1`, [rA.id]))[0], uB = (await q(`select granted_before::float g from public.com_fin_quota_uses where request_id = $1`, [rB.id]))[0];
  res('CQ-17 dos aprobaciones simultáneas: ambas se registran y la segunda ve a la primera en lo otorgado (no se pisan)', da.ok && db.ok && uA && uB && Math.abs(uA.g - uB.g) === 1000000, { uA, uB });
  const fotoAntes = (await q(`select available_before, quota from public.com_fin_quota_uses where request_id = $1`, [x1.id]))[0];
  // ---------- 4) cambio de porcentaje y corrección con motivo ----------
  const c1 = await as(G, `select public.com_fin_quota_set($1::date, $2, 12, null)::text`, [mes, sales]), c2b = await as(G, `select public.com_fin_quota_set($1::date, $2, 12, 'Dirección amplió el porcentaje')::text`, [mes, sales]);
  const s5 = await st(FR), fotoDespues = (await q(`select available_before, quota from public.com_fin_quota_uses where request_id = $1`, [x1.id]))[0];
  res('CQ-18 cambio de porcentaje / corrección de ventas: exige motivo, guarda lo anterior y recalcula; las aprobaciones históricas CONSERVAN sus valores',
    !c1.ok && /REASON_REQUIRED/.test(c1.err) && c2b.ok && Number(s5.quota) === 60000000 && s5.history.length === 1 && JSON.stringify(fotoAntes) === JSON.stringify(fotoDespues), { quota: s5.quota, hist: s5.history[0], foto: fotoDespues });
  // ---------- 5) cambio de mes ----------
  await q(`update public.com_requests set decided_at = decided_at - interval '35 days' where kind = 'FINANCIACION' and status in ('APROBADA', 'APROBADA_MOD') and decided_at > now() - interval '1 day'`);
  await q(`update public.com_fin_quota set month = (month - interval '1 month')::date where month = $1::date`, [mes]);
  const s6 = await st(CC);
  res('CQ-19 cambio de mes: lo otorgado del mes anterior no consume el mes nuevo y el cupo nuevo queda «sin cargar» hasta que Administración lo cargue (la deuda sigue)',
    s6.loaded === false && Number(s6.granted) === 0 && s6.debt.cianbox !== null, { loaded: s6.loaded, granted: s6.granted, deuda: s6.debt.vigente });
  await q(`update public.com_fin_quota set month = $1::date where month = ($1::date - interval '1 month')::date`, [mes]);
  // ---------- 6) cargas fallidas / incompletas / atrasadas ----------
  await q(`insert into public.com_ingests(kind, content_hash, file_name, by_user, at, status, batches, batches_done) values ('SC', 'falla-qa', 'saldo_comprobante_fallido.xlsx', $1, now(), 'ERROR', 3, 0)`, [OP]);
  const s7 = await st(CC);
  res('CQ-20 última carga FALLIDA: se usa la última válida, la deuda no cambia y se avisa «posterior no válida»', Number(s7.debt.cianbox) === esperado && s7.debt.posterior_no_valida && s7.debt.posterior_no_valida.estado === 'ERROR', s7.debt.posterior_no_valida);
  await q(`delete from public.com_fin_debt_snapshot`); await q(`update public.com_ingests set batches_done = 1 where content_hash = 'falla-qa'`);
  const s7b = await st(CC);
  res('CQ-21 una carga posterior en curso o fallida que ya escribió filas: la deuda queda «a verificar» y el disponible NO certificado (la foto no se guarda)',
    s7b.debt.status === 'A_VERIFICAR' && s7b.certified === false && /posterior en curso o fallida/.test(s7b.debt.motivos.join(' ')) && (await q(`select count(*)::int n from public.com_fin_debt_snapshot`))[0].n === 0, s7b.debt.motivos);
  await q(`delete from public.com_ingests where content_hash = 'falla-qa'`);
  const g4 = await ingest('saldo_comprobante_qa_filtrado', new Date(Date.now() + 60000).toISOString(), L3.slice(0, 6000));
  const s8 = await st(CC);
  res('CQ-22 informe FILTRADO o incompleto (6.000 filas contra 28.684): «Deuda a verificar», disponible NO certificado, sin bloquear', s8.debt.status === 'A_VERIFICAR' && s8.certified === false && /filtrada o incompleta/.test(s8.debt.motivos.join(' ')), s8.debt.motivos);
  // ---------- 7) nunca bloquea ----------
  await q(`alter function public._com_fin_quota_calc(uuid) rename to _com_fin_quota_calc_ok`); await q(`create function public._com_fin_quota_calc(uuid default null) returns jsonb language plpgsql as $$ begin raise exception 'FALLA SIMULADA'; end $$`);
  const x4 = await ap(10000, null); const st4 = await as(CC, `select public.com_fin_quota_status()::text`); const r9 = await pedir(CS, 5000).catch(e => ({ err: e.message }));
  await q(`drop function public._com_fin_quota_calc(uuid)`); await q(`alter function public._com_fin_quota_calc_ok(uuid) rename to _com_fin_quota_calc`);
  res('CQ-23 si el cálculo del cupo falla (o no responde), enviar y aprobar siguen funcionando; el error queda en el registro', x4.d.ok && (await req(x4.id)).status === 'APROBADA' && r9.id && !st4.ok && (await q(`select count(*)::int n from public.audit_log where action = 'COM_CUPO_ERROR'`))[0].n >= 1, { aprobar: x4.d.ok, enviar: !!r9.id });
  const so = await as(A, `select public.com_fin_quota_set_enabled(false)::text`); const s9 = await st(CC); const x5 = await ap(10000, null);
  res('CQ-24 interruptor apagado: no se muestra ni registra nada y las aprobaciones siguen igual', so.ok && s9.enabled === false && x5.d.ok && !(await q(`select 1 from public.com_fin_quota_uses where request_id = $1`, [x5.id])).length, s9);
  await as(A, `select public.com_fin_quota_set_enabled(true)::text`);
  const tr = await as('e0000000-0000-0000-0000-000000000007', `select public.com_fin_quota_status()::text`), tr2 = await as(CC, `select public._com_fin_debt_compute(1)::text`);
  res('CQ-25 sin permisos comerciales no se ve el cupo; las funciones internas no se pueden llamar desde la app', !tr.ok && !tr2.ok, [tr.err, tr2.err]);
  // compatibilidad: la app anterior llama a las MISMAS funciones con los MISMOS parámetros
  const sig = (await q(`select string_agg(p.oid::regprocedure::text, ' · ' order by 1) s from pg_proc p where p.proname in ('com_create_request', 'com_decide', 'com_list', 'com_my_alarms_page') and p.pronamespace = 'public'::regnamespace`))[0].s;
  res('CQ-26 compatibilidad con la versión anterior de la app: firmas de crear, decidir, listar y alarmas sin cambios', /com_create_request\(text,uuid,text,jsonb,text,text\)/.test(sig) && /com_decide\(uuid,integer,text,jsonb,text\)/.test(sig), sig);
  M.almacenamiento_incremental_bytes = (await q(`select pg_total_relation_size('public.com_fin_debt_snapshot') + pg_total_relation_size('public.com_fin_quota_uses') + pg_total_relation_size('public.com_fin_quota') b`))[0].b;
  M.respuesta_status_admin_bytes = JSON.stringify(await st(FR)).length;
  M.filas_foto = (await q(`select count(*)::int n from public.com_fin_debt_snapshot`))[0].n; M.filas_uses = (await q(`select count(*)::int n from public.com_fin_quota_uses`))[0].n;
  const { writeFileSync } = await import('node:fs'); writeFileSync('QA/horarios_cupo/MEDICIONES.json', JSON.stringify(M, null, 2));
  console.log('MEDICIONES', JSON.stringify(M));
}
