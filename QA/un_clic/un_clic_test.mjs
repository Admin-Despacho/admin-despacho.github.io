// SOLO PRUEBAS LOCALES · PUBLICAR EN UN CLIC con piso exigible. Base IDÉNTICA a producción (12 funciones con la misma huella) + migración 03.
// publish_route REAL. Datos FICTICIOS con los pedidos e importes de las capturas del 30/11/2026.
import { base } from './base.mjs';
import { readFileSync } from 'node:fs';
const MIG = 'propuestas/noc_saldo/03_publicar_en_un_clic_piso.sql', REV = 'propuestas/noc_saldo/revertir_03_publicar_en_un_clic_piso.sql';
const OP = 'e0000000-0000-0000-0000-000000000005', OTRO = 'e0000000-0000-0000-0000-000000000006';
const FIX = `
create schema if not exists tst;
create table if not exists tst.r (id serial, name text, ok boolean, detail text);
create or replace function tst.u(p uuid) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', p::text, true); perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'iat', extract(epoch from now())::bigint + 60)::text, true); end $$;
create or replace function tst.hf(u uuid, q text) returns text language plpgsql as $f$ declare o text; begin perform tst.u(u); set local role authenticated; begin execute q into o; exception when others then o := 'ERR ' || sqlerrm; end; reset role; return o; end $f$;
grant usage on schema tst to public; grant all on all tables in schema tst to public; grant all on all sequences in schema tst to public; grant execute on all functions in schema tst to public;
set session_replication_role = replica;
insert into public.com_ingests(kind, content_hash, file_name, loaded_at, by_user, at, status) values ('SC', 'qa-sc-1', 'saldo_1.xlsx', now() - interval '2 days', '${OP}', now() - interval '2 days', 'OK'), ('SC', 'qa-sc-2', 'saldo_2.xlsx', now() - interval '1 hour', '${OP}', now() - interval '1 hour', 'OK');
create or replace function tst.doc(cu text, comp text, saldo numeric, amount numeric default null, due date default null, ing int default 2, st text default 'OK') returns void language sql as $$
  insert into public.com_sc_documents(doc_key, cuit, client_name, comp, comp_n, prefix, class, doc_date, due, amount, last_saldo, first_ingest_id, last_ingest_id, status)
  values (cu || '|' || upper(regexp_replace(comp, '[\\s\\[\\]-]', '', 'g')) || '|V' || coalesce(due::text, '2026-11-01'), cu, 'CLIENTE QA', comp, upper(regexp_replace(comp, '[\\s\\[\\]-]', '', 'g')), left(comp, 3), 'VENTA', '2026-11-01',
          coalesce(due, '2026-11-01'), coalesce(amount, saldo), saldo, (select min(id) from public.com_ingests), (select id from public.com_ingests order by id desc offset (2 - ing) limit 1), st)
  on conflict (doc_key) do update set last_saldo = excluded.last_saldo, last_ingest_id = excluded.last_ingest_id $$;
insert into public.noc_order_imports(file_hash, imported_by) values (repeat('a', 64), '${OP}');
create or replace function tst.ped(o text, inv text[]) returns void language sql as $$ insert into public.noc_order_invoices(import_id, order_number, invoices) values ((select max(id) from public.noc_order_imports), o, inv) $$;
-- 27564: centavos · mercadería $242.944,00 + envío $2.000,00 (pedido de envío 27565)
select tst.doc('30711000017', 'FAC [A] 0020-00010001', 242944.00); select tst.doc('30711000017', 'NDP [X] 0020-00010002', 2000.00);
select tst.ped('27564', array['FAC [A] 0020-00010001']); select tst.ped('27565', array['NDP [X] 0020-00010002']);
-- 27625: DOS facturas legítimas del mismo pedido (índice con la misma factura repetida)
select tst.doc('30722000027', 'FAC [A] 0020-00010011', 50000.00); select tst.doc('30722000027', 'FAC [A] 0020-00010012', 30000.00);
select tst.ped('27625', array['FAC [A] 0020-00010011', 'FAC [A] 0020-00010012', 'FAC [A] 0020-00010011']);
-- 27616: el índice NO trae el pedido; el borrador ya vinculó su factura
select tst.doc('30733000037', 'FAC [A] 0020-00010021', 60000.00);
-- 27607: DNI con y sin prefijo · $104.625,80 + envío $15.000,00 (27608 es el envío de OTRA entrega; ver reserva sobrante)
select tst.doc('DNI:30111222', 'FAC [B] 0020-00010031', 104625.80); select tst.doc('DNI:30111222', 'NDP [X] 0020-00010032', 15000.00);
select tst.ped('27607', array['FAC [B] 0020-00010031']); select tst.ped('27609', array['NDP [X] 0020-00010032']);
-- 27583 + envío 27647: el envío NO está en el índice; Despacho confirmó $2.000,00 en el borrador
select tst.doc('30744000047', 'FAC [A] 0020-00010041', 88000.00); select tst.ped('27583', array['FAC [A] 0020-00010041']);
-- PENA: plan residual de $0,01 en OTRA factura; el pedido actual tiene saldo $0 (pagado)
select tst.doc('30755000057', 'FAC [A] 0020-00010051', 0.00, 45000.00); select tst.doc('30755000057', 'NDP [X] 0020-00006679', 0.01);
select tst.ped('27620', array['FAC [A] 0020-00010051']);
insert into public.financing_plans(client_key, client_name, comp, comp_label, status, parts, source_pending)
  values ('30755000057', 'PENA QA', 'NDPX002000006679', 'NDP [X] 0020-00006679', 'ACTIVO', '[{"due":"2026-09-21","q":1,"s":0.01},{"due":"2026-12-21","q":2,"s":0}]', 0.01);
-- FINANCIACIÓN ACTIVA del comprobante del pedido: cuota vencida $30.000 + cuota futura $70.000 → exigible hoy $30.000
select tst.doc('30766000067', 'FAC [A] 0020-00010061', 30000.00, 100000.00, current_date - 10); select tst.doc('30766000067', 'FAC [A] 0020-00010061', 70000.00, 100000.00, current_date + 20);
select tst.ped('27630', array['FAC [A] 0020-00010061']);
insert into public.financing_plans(client_key, client_name, comp, comp_label, status, parts, source_pending)
  values ('30766000067', 'FIN QA', 'FACA002000010061', 'FAC [A] 0020-00010061', 'ACTIVO', jsonb_build_array(jsonb_build_object('due', current_date - 10, 'q', 1, 's', 30000), jsonb_build_object('due', current_date + 20, 'q', 2, 's', 70000)), 100000);
-- CANCELADA: figuraba en la carga anterior y la última ya no la trae (pago acreditado)
select tst.doc('30777000077', 'FAC [A] 0020-00010071', 20000.00, null, null, 1); select tst.doc('30777000077', 'FAC [A] 0020-00010072', 5000.00);
select tst.ped('27640', array['FAC [A] 0020-00010071']);
-- FINANCIACIÓN PROPIA del comprobante del pedido (VICE QA) + envío pendiente $15.000
select tst.doc('30790000097', 'NDP [X] 0020-00008826', 1363125.00); select tst.doc('30790000097', 'NDP [X] 0020-00008830', 15000.00);
select tst.ped('27650', array['NDP [X] 0020-00008826']); select tst.ped('27651', array['NDP [X] 0020-00008830']);
select tst.doc('30790000097', 'NDP [X] 0020-00008831', 15000.00); select tst.ped('27653', array['NDP [X] 0020-00008831']);   -- su PROPIA NDP de envío
insert into public.financing_plans(client_key, client_name, comp, comp_label, status, parts, source_pending)
  values ('30790000097', 'VICE QA', 'NDPX002000008826', 'NDP [X] 0020-00008826', 'ACTIVO', '[{"due":"2026-12-02","q":1,"s":681562.50},{"due":"2026-12-16","q":2,"s":681562.50}]', 1363125.00);
-- ORDINARIO con «Mercadería cobrada» (sin financiación) y cliente con plan de OTRA factura
select tst.doc('30791000098', 'FAC [A] 0020-00010091', 80000.00); select tst.ped('27660', array['FAC [A] 0020-00010091']);
select tst.doc('30792000099', 'FAC [A] 0020-00010095', 40000.00); select tst.doc('30792000099', 'NDP [X] 0020-00006680', 0.01); select tst.ped('27661', array['FAC [A] 0020-00010095']);
insert into public.financing_plans(client_key, client_name, comp, comp_label, status, parts, source_pending) values ('30792000099', 'OTRA QA', 'NDPX002000006680', 'NDP [X] 0020-00006680', 'ACTIVO', '[{"due":"2026-09-21","q":1,"s":0.01},{"due":"2026-12-21","q":2,"s":0}]', 0.01);
-- saldo que cambia entre vista previa y confirmación (pedidos propios)
select tst.doc('30712000018', 'FAC [A] 0020-00010081', 242944.00); select tst.doc('30712000018', 'NDP [X] 0020-00010082', 2000.00);
select tst.ped('27570', array['FAC [A] 0020-00010081']); select tst.ped('27571', array['NDP [X] 0020-00010082']);
-- HALLAZGOS (equivalentes ficticios): 37625 con factura en el índice que el Saldo comprobante NO permite verificar; 37616 sin índice ni saldo
select tst.ped('37625', array['FAC [A] 0020-00020025']);
-- financiación propia + «Mercadería cobrada» POR PEDIDO: 37700 financiado (plan ACTIVO de SU factura) y 37701 ordinario del MISMO cliente
select tst.doc('30799000097', 'FAC [A] 0020-00020100', 50000.00); select tst.doc('30799000097', 'FAC [A] 0020-00020101', 30000.00);
select tst.ped('37700', array['FAC [A] 0020-00020100']); select tst.ped('37701', array['FAC [A] 0020-00020101']);
insert into public.financing_plans(client_key, client_name, comp, comp_label, status, parts, source_pending)
  values ('30799000097', 'FIN POR PEDIDO QA', 'FACA002000020100', 'FAC [A] 0020-00020100', 'ACTIVO', '[{"due":"2026-12-20","q":1,"s":25000},{"due":"2027-01-20","q":2,"s":25000}]', 50000);
-- $248.131,70 (una NOC lo dejaba en $127.028,70) y $100.000 con piso $80.000
select tst.doc('30710000010', 'FAC [A] 0020-00002395', 248131.70); select tst.ped('37491', array['FAC [A] 0020-00002395']);
select tst.doc('30720000020', 'FAC [A] 0020-00020200', 80000.00); select tst.ped('37800', array['FAC [A] 0020-00020200']);
-- VARIAS FACTURAS EN UN PEDIDO: A financiada (plan ACTIVO) y B ordinaria ($20.000 en DOS cuotas que repiten el importe original); envío $2.000
select tst.doc('30830000038', 'FAC [A] 0020-00030001', 50000.00, 50000.00, '2026-12-10'); select tst.doc('30830000038', 'FAC [A] 0020-00030002', 10000.00, 20000.00, '2026-12-05');
select tst.doc('30830000038', 'FAC [A] 0020-00030002', 10000.00, 20000.00, '2026-12-20'); select tst.doc('30830000038', 'NDP [X] 0020-00030003', 2000.00);
select tst.ped('38001', array['FAC [A] 0020-00030001', 'FAC [A] 0020-00030002']); select tst.ped('38002', array['NDP [X] 0020-00030003']);
-- 38021 (otro cliente): el índice NO lo trae; el borrador guarda sus facturas C (financiada) y D (ordinaria) en orden inverso
select tst.doc('30840000048', 'FAC [A] 0020-00030021', 50000.00); select tst.doc('30840000048', 'FAC [A] 0020-00030022', 20000.00);
insert into public.financing_plans(client_key, client_name, comp, comp_label, status, parts, source_pending)
  values ('30840000048', 'BORRADOR VARIAS QA', 'FACA002000030021', 'FAC [A] 0020-00030021', 'ACTIVO', '[{"due":"2026-12-10","q":1,"s":25000},{"due":"2027-01-10","q":2,"s":25000}]', 50000);
-- 38031 (otro cliente): E financiada con una cuota VENCIDA ($25.000) y otra FUTURA ($25.000), F ordinaria $20.000; SIN la marca
select tst.doc('30850000058', 'FAC [A] 0020-00030031', 25000.00, 50000.00, current_date - 10); select tst.doc('30850000058', 'FAC [A] 0020-00030031', 25000.00, 50000.00, current_date + 20);
select tst.doc('30850000058', 'FAC [A] 0020-00030032', 20000.00); select tst.ped('38031', array['FAC [A] 0020-00030031', 'FAC [A] 0020-00030032']);
insert into public.financing_plans(client_key, client_name, comp, comp_label, status, parts, source_pending)
  values ('30850000058', 'CUOTAS QA', 'FACA002000030031', 'FAC [A] 0020-00030031', 'ACTIVO', jsonb_build_array(jsonb_build_object('due', current_date - 10, 'q', 1, 's', 25000), jsonb_build_object('due', current_date + 20, 'q', 2, 's', 25000)), 50000);
insert into public.financing_plans(client_key, client_name, comp, comp_label, status, parts, source_pending)
  values ('30830000038', 'VARIAS FACTURAS QA', 'FACA002000030001', 'FAC [A] 0020-00030001', 'ACTIVO', '[{"due":"2026-12-10","q":1,"s":25000},{"due":"2027-01-10","q":2,"s":25000}]', 50000);
set session_replication_role = origin;
`;
const R = []; const res = (n, ok, d = '') => R.push({ n, ok: !!ok, d: typeof d === 'string' ? d : JSON.stringify(d) });
const B = await base({ aplicar: process.env.UNCLIC_MIGS ? process.env.UNCLIC_MIGS.split(',') : [MIG] });   // UNCLIC_MIGS: p. ej. 03,04,05
const q = async (s, a = []) => (await B.c.query(s, a)).rows;
const hf = async (u, sql) => (await q(`select tst.hf($1::uuid, $2) r`, [u, sql]))[0].r;
const draft = async (sheet, ords, rows) => { const r = await hf(OP, `select public.reserve_orders('${sheet}', array[${ords.map(o => `'${o}'`).join(',')}])::text`);
  if (rows) await q(`update public.route_drafts set content = $2::jsonb where client_sheet_key = $1`, [sheet, JSON.stringify({ rows })]); return r; };
const stop = (cuit, ords, merch, ship, shipOrder) => ({ client_name: 'CLIENTE QA', client_key: cuit, zone: 'ESTE', order_numbers: ords, merchandise_amount: merch, shipping_fee: ship, expected_amount: Math.round((merch + ship) * 100) / 100, ship_order: shipOrder || null, ready: true });
const floors = async (sheet, stops) => { const r = await hf(OP, `select public.noc_sheet_floors('${JSON.stringify({ sheet_key: sheet, stops }).replace(/'/g, "''")}'::jsonb)::text`); return r.startsWith('ERR') ? r : JSON.parse(r); };
const publish = async (sheet, stops, release = []) => hf(OP, `select row_to_json(x)::text from public.publish_route('${JSON.stringify({ sheet_key: sheet, noc_release: release, carrier_id: 'INTERNO', responsable_id: 'e0000000-0000-0000-0000-000000000007', vehicle_id: 'f0000000-0000-0000-0000-000000000001', rules_version: 1, routing_rules_version: 1, stops }).replace(/'/g, "''")}'::jsonb) x`);
// lo que hace el Constructor en el MISMO clic: sube a piso cada parte que quedó corta (y deja sin aplicar la NOC que causa el faltante)
const corregir = (stops, fl) => stops.map((s, i) => { const f = fl.find(x => x.i === i); if (!f) return s; const m = Math.max(s.merchandise_amount, f.floor_main), sh = Math.max(s.shipping_fee, f.floor_ship);
  return { ...s, merchandise_amount: m, shipping_fee: sh, expected_amount: Math.round((m + sh) * 100) / 100 }; });
const cobro = async (sheet) => (await q(`select s.order_numbers, s.merchandise_amount + s.shipping_fee t from public.route_stops s join public.routes r on r.id = s.route_id where r.sheet_key = $1 order by s.seq`, [sheet]));
try {
  await q(FIX);
  // ===== HOJA DE OCHO PARADAS (borrador «antiguo»: sin decisiones nuevas) =====
  const rows = [{ mainOrder: '27616', mainDoc: 'FAC [A] 0020-00010021' }, { mainOrder: '27583', shipOrder: '27647', shipConfirm: { status: 'CONFIRMED', amount: 2000, fp: 'x' } }];
  const ords = ['27564', '27565', '27625', '27616', '27607', '27609', '27583', '27647', '27620', '27630', '27640', '27699', '27608'];
  await draft('Q-OCHO', ords, rows);
  const S = [
    stop('30711000017', ['27564', '27565'], 242940.43, 2000, '27565'),      // propone $244.940,43
    stop('30722000027', ['27625'], 80000, 0),
    stop('30733000037', ['27616'], 59000, 0),                                // propone menos que su factura
    stop('30111222', ['27607', '27609'], 104625.80, 15000, '27609'),        // DNI sin prefijo
    stop('30744000047', ['27583', '27647'], 88000, 0, '27647'),             // envío confirmado $2.000 que la hoja no traía
    stop('30755000057', ['27620'], 0, 0),                                   // PENA: pedido pagado; plan residual de OTRA factura
    stop('30766000067', ['27630'], 30000, 0),                               // financiación: solo lo exigible hoy
    stop('30788000087', ['27699'], 12345, 0),                               // SIN saldo ni factura verificables
  ];
  const fl = await floors('Q-OCHO', S), by = i => fl.find(x => x.i === i) || {};
  res('U-01 PISOS DE TODA LA HOJA EN UNA SOLA LLAMADA (8 paradas): 27564 = $242.944,00 + $2.000,00 · 27625 = $80.000 (2 facturas, una vez cada una) · 27616 = $60.000 (factura del borrador) · 27607 = $104.625,80 + $15.000,00 (DNI con/sin prefijo) · 27583 = $88.000 + envío confirmado $2.000 · PENA = $0 (el plan de $0,01 es de otra factura) · financiación = $30.000 (cuota futura diferida) · 27699 sin dato verificable (identificado, NO cero)',
    Array.isArray(fl) && by(0).floor_main == 242944 && by(0).floor_ship == 2000 && by(1).floor_main == 80000 && by(2).floor_main == 60000 && by(3).floor_main == 104625.8 && by(3).floor_ship == 15000
    && by(4).floor_main == 88000 && by(4).floor_ship == 2000 && by(5).floor_main == 0 && by(6).floor_main == 30000 && by(7).floor_main == 0 && by(7).desconocidos.length === 1,
    Array.isArray(fl) ? fl.map(x => [x.i, x.floor_main, x.floor_ship, (x.desconocidos || []).join(';').slice(0, 80)]) : fl);
  // sin corregir, el servidor (control reactivado DENTRO de la publicación) rechaza: nunca se cobra por debajo
  const sinCorregir = await publish('Q-OCHO', S);
  res('U-02 sin corrección, la publicación se RECHAZA dentro del servidor (NOC_PISO) y el borrador queda intacto: el control de piso vuelve a estar activo', sinCorregir.startsWith('ERR NOC_PISO') && (await q(`select status from public.route_drafts where client_sheet_key = 'Q-OCHO'`))[0].status === 'BORRADOR', sinCorregir.slice(0, 140));
  // reserva SOBRANTE (27608 reservado por este borrador y no está en la hoja) + reserva de OTRO usuario que se conserva
  await draft('Q-OTRO-USR', ['27900']); await q(`update public.route_drafts set owner_id = $1 where client_sheet_key = 'Q-OTRO-USR'`, [OTRO]); await q(`update public.order_reservations set reserved_by = $1 where sheet_key = 'Q-OTRO-USR'`, [OTRO]);
  const C = corregir(S, fl);
  let r1 = await publish('Q-OCHO', C);
  const orfano = /ORPHAN_RESERVATIONS/.test(r1);
  const sobrantes = orfano ? (r1.split(':').pop() || '').split(',').map(x => x.trim()).filter(Boolean) : [];
  if (orfano) { const arr = sobrantes.map(o => "'" + o + "'").join(','); await hf(OP, 'select public.release_orders(\'Q-OCHO\', array[' + arr + '])::text'); r1 = await publish('Q-OCHO', C); }   // = Constructor: libera TODAS las sobrantes del PROPIO borrador y reintenta en el mismo clic
  const c1 = await cobro('Q-OCHO');
  res('U-03 UN CLIC: con la corrección automática se publica UNA hoja con las OCHO paradas en el MISMO orden; 27564 sale por $244.944,00 y cada parada cumple su piso',
    !r1.startsWith('ERR') && c1.length === 8 && JSON.stringify(c1.map(x => x.order_numbers[0])) === JSON.stringify(S.map(s => s.order_numbers[0])) && Number(c1[0].t) === 244944 && Number(c1[3].t) === 119625.8 && Number(c1[4].t) === 90000,
    { publicado: r1.slice(0, 60), importes: c1.map(x => [x.order_numbers.join('+'), Number(x.t)]) });
  res('U-04 RESERVAS SOBRANTES del PROPIO borrador (27608 y 27640): se liberan y se publica en el mismo clic; la reserva de OTRO usuario se conserva',
    orfano && sobrantes.includes('27608') && !(await q(`select 1 from public.order_reservations where order_id = '27608'`)).length && (await q(`select 1 from public.order_reservations where order_id = '27900' and sheet_key = 'Q-OTRO-USR'`)).length === 1, { sobrantes });
  const r2 = await publish('Q-OCHO', C);
  res('U-05 DOBLE CLIC / REINTENTO: devuelve la MISMA hoja; no se crea una segunda', (await q(`select count(*)::int n from public.routes where sheet_key = 'Q-OCHO'`))[0].n === 1 && !r2.startsWith('ERR'), r2.slice(0, 80));
  // SALDO CAMBIADO entre la vista previa y la confirmación
  await draft('Q-CAMBIO', ['27570', '27571']);
  const S2 = [stop('30712000018', ['27570', '27571'], 242940.43, 2000, '27571')], f2 = await floors('Q-CAMBIO', S2), C2 = corregir(S2, f2);
  await q(`set session_replication_role = replica; select tst.doc('30712000018', 'FAC [A] 0020-00010081', 243000.00); set session_replication_role = origin;`);
  const r3 = await publish('Q-CAMBIO', C2), f3 = await floors('Q-CAMBIO', S2), r4 = await publish('Q-CAMBIO', corregir(S2, f3));
  res('U-06 SALDO CAMBIADO entre vista previa y confirmación ($242.944 → $243.000): el servidor rechaza DENTRO de la publicación; al recalcular se publica por $245.000 (sin intervención del operario)',
    r3.startsWith('ERR NOC_PISO') && !r4.startsWith('ERR') && Number((await cobro('Q-CAMBIO'))[0].t) === 245000, { primero: r3.slice(0, 90), luego: (await cobro('Q-CAMBIO'))[0] });
  // DOS SESIONES con el mismo pedido: la reserva es de quien la tomó primero
  const r5 = await draft('Q-SESION2', ['27630']);
  res('U-07 DOS SESIONES: el pedido ya publicado no se puede reservar de nuevo en otro borrador (control de reservas intacto)', /RESERV|ALREADY|ocupad|otra hoja|ERR/i.test(r5), r5.slice(0, 120));
  // CANCELADA: figuraba y la última carga completa ya no la trae → $0 (pago acreditado, no dato ausente)
  await draft('Q-CANC', ['27640']);
  const f6 = await floors('Q-CANC', [stop('30777000077', ['27640'], 0, 0)]);
  res('U-08 comprobante CANCELADO (figuraba y la última carga completa ya no lo trae) → piso $0 como pago acreditado; distinto de un dato ausente', Array.isArray(f6) && f6[0].floor_main == 0 && f6[0].desconocidos.length === 0 && /cancelada/.test(f6[0].fuentes.join(' ')), f6);
  // ===== REGLA 2: FINANCIACIÓN PROPIA + «MERCADERÍA COBRADA» (+ NOC dudosa: el Constructor no la aplica) =====
  await draft('Q-FIN', ['27650', '27651'], [{ mainOrder: '27650', mainDoc: 'NDP [X] 0020-00008826', shipOrder: '27651', cobradoMain: 'Sí', cobradoShip: 'No' }]);
  const SF = [stop('30790000097', ['27650', '27651'], 0, 15000, '27651')], ff = await floors('Q-FIN', SF), rf = await publish('Q-FIN', SF);
  res('U-10 CASO COMBINADO: pedido con financiación propia de SU comprobante + «Mercadería cobrada» + envío pendiente $15.000 → piso $0 de mercadería y $15.000 de envío; se publica en un clic por $15.000',
    Array.isArray(ff) && ff[0].floor_main == 0 && ff[0].floor_ship == 15000 && !rf.startsWith('ERR') && Number((await cobro('Q-FIN'))[0].t) === 15000, { pisos: ff, publicado: rf.slice(0, 50) });
  await draft('Q-FIN2', ['27652', '27653'], [{ mainOrder: '27652', mainDoc: 'NDP [X] 0020-00008826', shipOrder: '27653', cobradoMain: 'Sí', cobradoShip: 'Sí' }]);
  const SF2 = [stop('30790000097', ['27652', '27653'], 0, 0, '27653')], ff2 = await floors('Q-FIN2', SF2), rf2 = await publish('Q-FIN2', SF2);
  const rf2b = await publish('Q-FIN2', corregir(SF2, ff2));
  res('U-11 financiado + «Mercadería cobrada» con el envío marcado cobrado pero PENDIENTE en el Saldo comprobante: la excepción alcanza solo a la MERCADERÍA ($0); el envío se calcula aparte ($15.000) → en $0 se rechaza y, corregido, sale por $15.000',
    Array.isArray(ff2) && ff2[0].floor_main == 0 && ff2[0].floor_ship == 15000 && rf2.startsWith('ERR NOC_PISO') && !rf2b.startsWith('ERR') && Number((await cobro('Q-FIN2'))[0].t) === 15000, { pisos: ff2, sin: rf2.slice(0, 60) });
  await draft('Q-ORD', ['27660', '27661'], [{ mainOrder: '27660', mainDoc: 'FAC [A] 0020-00010091', cobradoMain: 'Sí' }, { mainOrder: '27661', mainDoc: 'FAC [A] 0020-00010095', cobradoMain: 'Sí' }]);
  const SO = [stop('30791000098', ['27660'], 0, 0), stop('30792000099', ['27661'], 0, 0)], fo = await floors('Q-ORD', SO), ro = await publish('Q-ORD', SO);
  res('U-12 «Mercadería cobrada» SIN financiación propia (o con un plan de OTRA factura, $0,01) NO baja el piso: $80.000 y $40.000; sin corrección el servidor rechaza',
    Array.isArray(fo) && fo[0].floor_main == 80000 && fo[1].floor_main == 40000 && ro.startsWith('ERR NOC_PISO'), { pisos: fo.map ? fo.map(x => x.floor_main) : fo, publicado: ro.slice(0, 60) });
  const rn = await publish('Q-ORD', [stop('30791000098', ['27660'], 79999.99, 0), stop('30792000099', ['27661'], 40000, 0)]);
  res('U-13 pedido ORDINARIO: una NOC que dejaría el cobro en $79.999,99 (un centavo por debajo de $80.000) se RECHAZA dentro de la publicación: una nota nunca deja el cobro por debajo del saldo exigible', rn.startsWith('ERR NOC_PISO'), rn.slice(0, 120));
  // ===== HALLAZGOS DE LA REVISIÓN =====
  const hrows = [
    { mainOrder: '37616', src: { mainTotal: 431389.00 } },                          // sin índice ni saldo: total original del borrador
    { mainOrder: '37625', src: { mainTotal: 184270.00 } },                          // factura en el índice NO verificable: total original
    { mainOrder: '37699', src: { mainTotal: null } },                               // VACÍO ≠ CERO
    { mainOrder: '37700', mainDoc: 'FAC [A] 0020-00020100', cobradoMain: 'Sí' },   // financiado + «Mercadería cobrada»
    { mainOrder: '37701', mainDoc: 'FAC [A] 0020-00020101', cobradoMain: 'Sí' },   // ordinario: aunque lo marquen, SIN plan de su factura no hay excepción
  ];
  await draft('Q-HALL', ['37616', '37625', '37699', '37700', '37701', '37491', '37800'], hrows);
  const H = [stop('30800000008', ['37616'], 300000, 0), stop('30810000018', ['37625'], 150000, 0), stop('30820000028', ['37699'], 5000, 0),
             stop('30799000097', ['37700', '37701'], 0, 0), stop('30799000097', ['37701', '37700'], 0, 0), stop('30710000010', ['37491'], 127028.70, 0), stop('30720000020', ['37800'], 79999.99, 0)];
  const fh = await floors('Q-HALL', H), hb = i => (Array.isArray(fh) ? fh.find(x => x.i === i) : null) || {};
  res('H-01 HALLAZGO 1: sin saldo ni factura inequívocos se usa el TOTAL ORIGINAL del pedido guardado en el borrador ($431.389,00 y $184.270,00, aun con la factura del índice no verificable); un total VACÍO queda DESCONOCIDO (no cero)',
    hb(0).floor_main == 431389 && /TOTAL_ORIGINAL/.test(hb(0).fuentes.join(' ')) && hb(1).floor_main == 184270 && /TOTAL_ORIGINAL/.test(hb(1).fuentes.join(' ')) && hb(2).floor_main == 0 && hb(2).desconocidos.length === 1,
    Array.isArray(fh) ? fh.slice(0, 3).map(x => [x.floor_main, x.fuentes, x.desconocidos]) : fh);
  res('H-02 HALLAZGO 2: en la MISMA parada, el pedido financiado y marcado «Mercadería cobrada» sale en $0 y el ordinario conserva íntegro su cobro ($30.000), en AMBOS órdenes de aparición',
    hb(3).floor_main == 30000 && hb(4).floor_main == 30000 && /FINANCIACION_PROPIA/.test(hb(3).fuentes.join(' ')) && /FINANCIACION_PROPIA/.test(hb(4).fuentes.join(' ')), [hb(3), hb(4)]);
  const sinH = await publish('Q-HALL', H);
  res('H-03 $248.131,70 que una NOC dejaba en $127.028,70 y $79.999,99 con piso $80.000 → el servidor RECHAZA dentro de la publicación (nunca por debajo del piso vigente)', sinH.startsWith('ERR NOC_PISO'), sinH.slice(0, 120));
  const CH = corregir(H.filter((_, i) => i !== 4), fh.filter(x => x.i !== 4).map(x => ({ ...x, i: x.i > 4 ? x.i - 1 : x.i })));   // la parada 37701+37700 repetida no se publica dos veces
  await hf(OP, `select public.release_orders('Q-HALL', null)::text`).catch(() => {}); await draft('Q-HALL', ['37616', '37625', '37699', '37700', '37701', '37491', '37800'], hrows);
  const rH = await publish('Q-HALL', CH), cH = await cobro('Q-HALL');
  const perdido = await publish('Q-HALL', CH);   // RESPUESTA PERDIDA: el Constructor reintenta el mismo payload
  res('H-04 corregido en el mismo clic: 37616 = $431.389,00 · 37625 = $184.270,00 · 37699 = lo propuesto (desconocido, identificado) · parada financiada+ordinaria = $30.000 · 37491 = $248.131,70 · 37800 = $80.000; una RESPUESTA PERDIDA y su reintento devuelven la MISMA hoja',
    !rH.startsWith('ERR') && JSON.stringify(cH.map(x => Number(x.t))) === JSON.stringify([431389, 184270, 5000, 30000, 248131.7, 80000]) && (await q(`select count(*)::int n from public.routes where sheet_key = 'Q-HALL'`))[0].n === 1 && !perdido.startsWith('ERR'),
    { publicado: rH.slice(0, 60), importes: cH.map(x => [x.order_numbers.join('+'), Number(x.t)]), reintento: perdido.slice(0, 50) });
  // ===== VARIAS FACTURAS EN UN PEDIDO =====
  const mf = async (hoja, rows, st) => { await draft(hoja, st.flatMap(x => x.order_numbers), rows); return floors(hoja, st); };
  await q("select tst.ped('39001', array['FAC [A] 0020-00020025'])");
  const shared = await mf('Q-COMPARTIDA', [{ mainOrder: '39001', src: { mainTotal: 184270 } }], [stop('30810000018', ['39001'], 150000, 0)]);
  res('Factura compartida: recupera el original de $184.270 del propio pedido', shared[0]?.floor_main === 184270 && shared[0]?.desconocidos.length === 0, shared);
  const ST = (o, ship) => stop('30830000038', ship ? [o, ship] : [o], 0, 0, ship || null);
  const m1 = await mf('Q-MULTI-1', [{ mainOrder: '38001', shipOrder: '38002', cobradoMain: 'Sí' }], [ST('38001', '38002')]);
  res('M-01 UN pedido, DOS facturas: A financiada + «Mercadería cobrada» = $0 · B ordinaria = $20.000 (dos cuotas, contada UNA vez) · envío $2.000 → $22.000',
    Array.isArray(m1) && m1[0].floor_main == 20000 && m1[0].floor_ship == 2000 && /FINANCIACION_PROPIA_MERCADERIA_COBRADA FAC \[A\] 0020-00030001/.test(m1[0].fuentes.join(' ')) && /saldo FAC \[A\] 0020-00030002/.test(m1[0].fuentes.join(' ')), m1);
  await q(`update public.noc_order_invoices set invoices = array['FAC [A] 0020-00030002', 'FAC [A] 0020-00030001'] where order_number = '38001'`);
  const m2 = await floors('Q-MULTI-1', [ST('38001', '38002')]);
  res('M-02 mismas facturas en ORDEN INVERSO en el índice → el mismo $0 + $20.000 + $2.000 = $22.000', Array.isArray(m2) && m2[0].floor_main == 20000 && m2[0].floor_ship == 2000, m2);
  const m3 = await mf('Q-MULTI-3', [{ mainOrder: '38021', cobradoMain: 'Sí', src: { mainFacturas: ['FAC [A] 0020-00030022', 'FAC [A] 0020-00030021'], mainTotal: 70000 } }], [stop('30840000048', ['38021'], 0, 0)]);
  res('M-03 el índice no trae el pedido: las facturas salen del BORRADOR (orden inverso) → $0 por la financiada + $20.000 por la ordinaria (no el total original de $70.000)', Array.isArray(m3) && m3[0].floor_main == 20000, m3);
  await q(`update public.route_drafts set content = jsonb_build_object('rows', '[{"mainOrder":"38001","shipOrder":"38002","cobradoMain":"No","cobradoMainOrig":"Sí"}]'::jsonb) where client_sheet_key = 'Q-MULTI-1'`);
  const m4 = await floors('Q-MULTI-1', [ST('38001', '38002')]), p4 = await publish('Q-MULTI-1', [stop('30830000038', ['38001', '38002'], 20000, 2000, '38002')]);
  res('M-04 el Constructor subió el importe y conservó la marca del operario (cobradoMainOrig): mismo piso y la hoja se publica por $22.000; el plan no cambia',
    Array.isArray(m4) && m4[0].floor_main == 20000 && !p4.startsWith('ERR') && Number((await cobro('Q-MULTI-1'))[0].t) === 22000
    && (await q(`select status, source_pending::numeric sp, jsonb_array_length(parts) n from public.financing_plans where comp_label = 'FAC [A] 0020-00030001'`))[0].n === 2, { piso: m4, publicado: p4.slice(0, 50) });
  const m5 = await mf('Q-MULTI-5', [{ mainOrder: '38031', cobradoMain: 'No' }], [stop('30850000058', ['38031'], 0, 0)]);
  res('M-05 SIN la marca: la factura financiada cobra lo exigible a la fecha (cuota vencida $25.000; la futura queda en el plan) y la ordinaria su saldo ($20.000)',
    Array.isArray(m5) && m5[0].floor_main == 45000 && /exigible a la fecha/.test(m5[0].fuentes.join(' ')), m5);
  await q("select tst.doc('30711000017','FAC QA PARCIAL',12000,30000,'2026-10-01'); select tst.doc('30711000017','FAC QA PARCIAL',null,30000,'2026-11-01'); select tst.ped('39801',array['FAC QA PARCIAL'])");
  const partial=[stop('30711000017',['39801'],12000,0)];
  const check=await mf('Q-PARCIAL',[{mainOrder:'39801'}],partial);
  const published=await publish('Q-PARCIAL',corregir(partial,check));
  res('Cuota sin saldo: total original una vez',check[0].floor_main===30000 && !published.startsWith('ERR') && Number((await cobro('Q-PARCIAL'))[0].t)===30000,check);
  await draft('Q-RELEASE', ['39980'], [{ mainOrder: '39980', src: { mainTotal: 10000 } }]);
  await q(`insert into public.credit_notes(fingerprint,client_key,comp,original_amount,remaining_amount,reserved_amount)
    values ('QA-RELEASE','30800000008','NOC QA',1000,0,1000);
    insert into public.credit_note_applications(fingerprint,sheet_key,amount,status) values ('QA-RELEASE','Q-RELEASE',1000,'RESERVED')`);
  const released = await publish('Q-RELEASE',[stop('30800000008',['39980'],10000,0)],['QA-RELEASE']);
  const [note] = await q("select status, reserved_amount, consumed_amount from public.credit_notes where fingerprint='QA-RELEASE'");
  res('Reserva descartada: publicación recupera una liberación fallida sin consumir la nota', !released.startsWith('ERR') && Number(note.reserved_amount) === 0 && Number(note.consumed_amount) === 0, {released,note});
  // REVERSIÓN
  await B.c.query(readFileSync(REV, 'utf8'));
  const rv = (await q(`select md5(pg_get_functiondef('public.noc_check_publication(jsonb)'::regprocedure)) m, to_regprocedure('public.noc_sheet_floors(jsonb)') is null sin, (select count(*)::int from public.routes) hojas`))[0];
  res('U-09 REVERSIÓN: noc_check_publication vuelve EXACTAMENTE a la de producción (6c10d921…), se quitan las funciones nuevas y las hojas publicadas quedan intactas', rv.m === '6c10d9217e34ff2c0b5a5aa9526ed774' && rv.sin && rv.hojas >= 2, rv);
} catch (e) { res('U-XX ERROR', false, e.message); }
finally { await B.fin(); }
for (const r of R) console.log((r.ok ? 'PASS' : 'FAIL') + ' | ' + r.n + ' | ' + r.d.slice(0, 380));
console.log('UN CLIC', R.filter(r => r.ok).length, '/', R.length); process.exitCode = R.every(r => r.ok) ? 0 : 1;
