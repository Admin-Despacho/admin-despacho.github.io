// SOLO PRUEBAS LOCALES · Migración 05 «MERCADERÍA COBRADA» MANDA (hojas 04-000022 y 07-000010). Base IDÉNTICA a producción del 03/12
// (03 + 04: las 4 funciones del piso con la misma huella md5 que producción) + 05. noc_sheet_floors y publish_route REALES. Datos FICTICIOS.
// Uso: node QA/un_clic/marca_cobrada_05_test.mjs
import { base } from './base.mjs';
import { readFileSync } from 'node:fs';
const M03 = 'propuestas/noc_saldo/03_publicar_en_un_clic_piso.sql', M04 = 'propuestas/noc_saldo/04_piso_carga_fallida_financiacion_aprobada.sql';
const M05 = 'propuestas/noc_saldo/05_marca_cobrada_manda.sql', R05 = 'propuestas/noc_saldo/REVERTIR_05_marca_cobrada_manda.sql';
const OP = 'e0000000-0000-0000-0000-000000000005';
const PROD = { a: '6c346b6c952e4581f8195f4b7bf0b2c6', b: '9450582d5852b0732f5613770836b612', c: 'd176a5373721dc8042c4991b01f24b59', d: '90cdf4f7c846e79b8efad76ddf784682' };   // producción 03/12
const FIX = `
create schema if not exists tst;
create or replace function tst.u(p uuid) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', p::text, true); perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'iat', extract(epoch from now())::bigint + 60)::text, true); end $$;
create or replace function tst.hf(u uuid, q text) returns text language plpgsql as $f$ declare o text; begin perform tst.u(u); set local role authenticated; begin execute q into o; exception when others then o := 'ERR ' || sqlerrm; end; reset role; return o; end $f$;
grant usage on schema tst to public; grant execute on all functions in schema tst to public;
set session_replication_role = replica;
insert into public.com_ingests(kind, content_hash, file_name, loaded_at, by_user, at, status) values ('SC', 'qa-05', 'saldo.xlsx', now() - interval '1 hour', '${OP}', now() - interval '1 hour', 'OK');
create or replace function tst.doc(cu text, comp text, saldo numeric, due date default '2026-12-03') returns void language sql as $$
  insert into public.com_sc_documents(doc_key, cuit, client_name, comp, comp_n, prefix, class, doc_date, due, amount, last_saldo, first_ingest_id, last_ingest_id, status)
  values (cu || '|' || upper(regexp_replace(comp, '[\\s\\[\\]-]', '', 'g')) || '|V' || due, cu, 'CLIENTE QA', comp, upper(regexp_replace(comp, '[\\s\\[\\]-]', '', 'g')), left(comp, 3), 'VENTA', '2026-12-03',
          due, saldo, saldo, (select max(id) from public.com_ingests), (select max(id) from public.com_ingests), 'OK') $$;
insert into public.noc_order_imports(file_hash, imported_by) values (repeat('c', 64), '${OP}');
create or replace function tst.ped(o text, inv text[]) returns void language sql as $$ insert into public.noc_order_invoices(import_id, order_number, invoices) values ((select max(id) from public.noc_order_imports), o, inv) $$;
-- VASCA (04-000022): tres entregas, dos del mismo cliente; el Saldo comprobante las trae con el saldo COMPLETO pendiente
select tst.doc('30711100017', 'FAC [A] 0020-00092444', 219989.00); select tst.ped('47809', array['FAC [A] 0020-00092444']);
select tst.doc('DNI:31400000', 'NDP [X] 0020-00098983', 228460.00); select tst.ped('47787', array['NDP [X] 0020-00098983']);
select tst.doc('DNI:31400000', 'NDP [X] 0020-00098987', 58433.60); select tst.ped('47803', array['NDP [X] 0020-00098987']);
-- envío pendiente / envío pago
select tst.doc('30733300037', 'FAC [A] 0020-00090010', 100000.00); select tst.doc('30733300037', 'NDP [X] 0020-00090011', 3500.00);
select tst.ped('47810', array['FAC [A] 0020-00090010']); select tst.ped('47811', array['NDP [X] 0020-00090011']);
select tst.doc('30744400047', 'FAC [A] 0020-00090012', 80000.00); select tst.doc('30744400047', 'NDP [X] 0020-00090013', 2500.00);
select tst.ped('47812', array['FAC [A] 0020-00090012']); select tst.ped('47813', array['NDP [X] 0020-00090013']);
-- ordinaria (sin marca) y pedido MIXTO: factura A financiada (plan ACTIVO) + factura B ordinaria $20.000 + envío $2.000
select tst.doc('30755500057', 'FAC [A] 0020-00090054', 551226.06); select tst.ped('47654', array['FAC [A] 0020-00090054']);
select tst.doc('30766600067', 'FAC [A] 0020-00090101', 25000.00, '2026-12-10'); select tst.doc('30766600067', 'FAC [A] 0020-00090101', 25000.00, '2027-01-10');
select tst.doc('30766600067', 'FAC [A] 0020-00090102', 20000.00); select tst.doc('30766600067', 'NDP [X] 0020-00090021', 2000.00);
select tst.ped('47820', array['FAC [A] 0020-00090101', 'FAC [A] 0020-00090102']); select tst.ped('47821', array['NDP [X] 0020-00090021']);
insert into public.financing_plans(client_key, client_name, comp, comp_label, status, parts, source_pending)
  values ('30766600067', 'MIXTO QA', 'FACA002000090101', 'FAC [A] 0020-00090101', 'ACTIVO', '[{"due":"2026-12-10","q":1,"s":25000},{"due":"2027-01-10","q":2,"s":25000}]', 50000);
insert into public.com_clients(erp_id,razon_social,doc_type,doc_number,doc_valid,cuit,status,search_text)
values ('QA-MIX','MIXTO QA','CUIT','30766600067',true,'30766600067','ACTIVO','MIXTO QA');
insert into public.com_requests(kind,client_id,client_snapshot,channel,requested_by,order_ref,original_terms,current_terms,final_terms,kpi_snapshot,status,decided_at)
values ('FINANCIACION',(select id from public.com_clients where erp_id='QA-MIX'),'{}','QA','${OP}','47820','{}','{}','{}','{}','APROBADA',now());
set session_replication_role = origin;
`;
const R = []; const res = (n, ok, d = '') => { R.push({ n, ok: !!ok, d: typeof d === 'string' ? d : JSON.stringify(d) }); console.log((ok ? 'PASS' : 'FAIL') + ' | ' + n + ' | ' + String(R.at(-1).d).slice(0, 400)); };
const B = await base({ aplicar: [M03, M04] });
const q = async (s, a = []) => (await B.c.query(s, a)).rows;
const hf = async (u, sql) => (await q(`select tst.hf($1::uuid, $2) r`, [u, sql]))[0].r;
const md5s = async () => (await q(`select md5(pg_get_functiondef('public._noc_order_floor(text,text,text,boolean)'::regprocedure)) a, md5(pg_get_functiondef('public._noc_stop_floor(jsonb,text)'::regprocedure)) b,
  md5(pg_get_functiondef('public.noc_sheet_floors(jsonb)'::regprocedure)) c, md5(pg_get_functiondef('public.noc_check_publication(jsonb)'::regprocedure)) d`))[0];
const draft = async (sheet, ords, rows) => { await q(`delete from public.order_reservations where order_id = any($1::text[]) and sheet_key <> $2`, [ords, sheet]);   // los mismos pedidos ficticios en otra hoja de prueba
  const r = await hf(OP, `select public.reserve_orders('${sheet}', array[${ords.map(o => `'${o}'`).join(',')}])::text`);
  await q(`update public.route_drafts set content = $2::jsonb where client_sheet_key = $1`, [sheet, JSON.stringify({ rows })]); return r; };
const stop = (cuit, ords, merch, ship, shipOrder) => ({ client_name: 'CLIENTE QA', client_key: cuit, zone: 'ESTE', order_numbers: ords, merchandise_amount: merch, shipping_fee: ship, expected_amount: Math.round((merch + ship) * 100) / 100, ship_order: shipOrder || null, ready: true });
const floors = async (sheet, stops) => { const r = await hf(OP, `select public.noc_sheet_floors('${JSON.stringify({ sheet_key: sheet, stops }).replace(/'/g, "''")}'::jsonb)::text`); return r.startsWith('ERR') ? r : JSON.parse(r); };
const publish = async (sheet, stops) => hf(OP, `select row_to_json(x)::text from public.publish_route('${JSON.stringify({ sheet_key: sheet, noc_release: [], carrier_id: 'INTERNO', responsable_id: 'e0000000-0000-0000-0000-000000000007', vehicle_id: 'f0000000-0000-0000-0000-000000000001', rules_version: 1, routing_rules_version: 1, stops }).replace(/'/g, "''")}'::jsonb) x`);
const cobro = async sheet => (await q(`select s.order_numbers o, s.merchandise_amount::float m, s.shipping_fee::float e from public.route_stops s join public.routes r on r.id = s.route_id where r.sheet_key = $1 order by s.seq`, [sheet])).map(x => [x.o.join('+'), x.m, x.e]);
const F = x => Array.isArray(x) ? x.map(f => [f.floor_main, f.floor_ship, f.fuentes.join(' · '), f.desconocidos.join(' · ')]) : x;
const VASCA_ROWS = [{ mainOrder: '47809', cobradoMain: 'Sí' }, { mainOrder: '47787', cobradoMain: 'Sí' }, { mainOrder: '47803', cobradoMain: 'Sí' }];
const VASCA = [stop('30711100017', ['47809'], 0, 0), stop('31400000', ['47787'], 0, 0), stop('31400000', ['47803'], 0, 0)];
try {
  await q(FIX);
  const m0 = await md5s();
  res('M5-00 la base de prueba tiene las 4 funciones del piso IDÉNTICAS a producción del 03/12 (md5)', JSON.stringify(m0) === JSON.stringify(PROD), m0);
  // ANTES de 05 (= producción): la falla del caso VASCA
  await draft('Q5-ANTES', ['47809', '47787', '47803'], VASCA_ROWS);
  const fa = await floors('Q5-ANTES', VASCA), pa = await publish('Q5-ANTES', VASCA);
  res('M5-01 ANTES (producción): con «Mercadería: Sí» el piso exige $219.989,00 · $228.460,00 · $58.433,60 y la hoja en $0 se RECHAZA (por eso el Constructor la subía al saldo)',
    Array.isArray(fa) && fa.map(f => f.floor_main).join() === '219989,228460,58433.6' && pa.startsWith('ERR NOC_PISO'), { pisos: F(fa), publicar: pa.slice(0, 90) });
  await q(readFileSync(M05, 'utf8'));
  res('M5-02 05 aplicada: cambia SOLO _noc_order_floor (las otras 3 funciones conservan la huella de producción) y guarda el respaldo id 2 con la definición anterior',
    JSON.stringify({ ...(await md5s()), a: PROD.a }) === JSON.stringify(PROD) && (await md5s()).a !== PROD.a && (await q(`select md5(def) m from public.noc_floor_backup where id = 2`))[0].m === PROD.a, await md5s());
  // DESPUÉS
  await draft('Q5-VASCA', ['47809', '47787', '47803'], VASCA_ROWS);
  const fv = await floors('Q5-VASCA', VASCA), pv = await publish('Q5-VASCA', VASCA);
  res('M5-03 VASCA: «Mercadería: Sí» sin financiación → piso $0 en las tres (dos del mismo cliente); la hoja se publica en $0,00 y la parada guardada queda en $0,00',
    Array.isArray(fv) && fv.every(f => f.floor_main == 0 && f.floor_ship == 0 && /MERCADERIA_COBRADA \(marca del operario\)/.test(f.fuentes.join())) && !pv.startsWith('ERR') && JSON.stringify(await cobro('Q5-VASCA')) === JSON.stringify([['47809', 0, 0], ['47787', 0, 0], ['47803', 0, 0]]),
    { pisos: F(fv), guardado: await cobro('Q5-VASCA') });
  const SO = [stop('30755500057', ['47654'], 0, 0)];
  await draft('Q5-ORD', ['47654'], [{ mainOrder: '47654', cobradoMain: 'No' }]);
  const fo = await floors('Q5-ORD', SO), po = await publish('Q5-ORD', SO);
  res('M5-04 entrega ORDINARIA sin la marca: piso = saldo completo $551.226,06; en $0 se RECHAZA (el piso exigible se conserva)', Array.isArray(fo) && fo[0].floor_main == 551226.06 && po.startsWith('ERR NOC_PISO'), { pisos: F(fo), publicar: po.slice(0, 80) });
  const SE = [stop('30733300037', ['47810', '47811'], 0, 0, '47811')];
  await draft('Q5-ENV', ['47810', '47811'], [{ mainOrder: '47810', shipOrder: '47811', cobradoMain: 'Sí', cobradoShip: 'No' }]);
  const fe = await floors('Q5-ENV', SE), pe0 = await publish('Q5-ENV', SE), pe = await publish('Q5-ENV', [stop('30733300037', ['47810', '47811'], 0, 3500, '47811')]);
  res('M5-05 mercadería cobrada con ENVÍO PENDIENTE: mercadería $0 y envío $3.500 (sin el envío se rechaza; con el envío se publica por $3.500)',
    Array.isArray(fe) && fe[0].floor_main == 0 && fe[0].floor_ship == 3500 && pe0.startsWith('ERR NOC_PISO') && !pe.startsWith('ERR') && JSON.stringify(await cobro('Q5-ENV')) === JSON.stringify([['47810+47811', 0, 3500]]), { pisos: F(fe), guardado: await cobro('Q5-ENV') });
  const SP = [stop('30744400047', ['47812', '47813'], 0, 0, '47813')];
  await draft('Q5-PAGO', ['47812', '47813'], [{ mainOrder: '47812', shipOrder: '47813', cobradoMain: 'Sí', cobradoShip: 'Sí' }]);
  const fp = await floors('Q5-PAGO', SP), pp = await publish('Q5-PAGO', SP);
  res('M5-06 mercadería y ENVÍO marcados cobrados: $0,00 (se publica en $0)', Array.isArray(fp) && fp[0].floor_main == 0 && fp[0].floor_ship == 0 && /ENVIO_COBRADO/.test(fp[0].fuentes.join()) && !pp.startsWith('ERR'), F(fp));
  const SM = [stop('30766600067', ['47820', '47821'], 0, 2000, '47821')];
  await draft('Q5-MIX', ['47820', '47821'], [{ mainOrder: '47820', shipOrder: '47821', cobradoMain: 'Sí', cobradoShip: 'No' }]);
  const previo = await floors('Q5-MIX', SM);
  res('MIX con aprobación: 05 reproduce la exención de toda la mercadería', previo[0].floor_main == 0, F(previo));
  await q(readFileSync('propuestas/noc_saldo/06_marca_cobrada_pedido_mixto.sql','utf8'));
  const fm = await floors('Q5-MIX', SM), pm0 = await publish('Q5-MIX', SM), pm = await publish('Q5-MIX', [stop('30766600067', ['47820', '47821'], 20000, 2000, '47821')]);
  res('M5-07 pedido MIXTO (factura financiada marcada + factura ordinaria): corresponde la parte ordinaria $20.000 + envío $2.000; la financiada no se cobra',
    Array.isArray(fm) && fm[0].floor_main == 20000 && fm[0].floor_ship == 2000 && /FINANCIACION_PROPIA_MERCADERIA_COBRADA FAC \[A\] 0020-00090101/.test(fm[0].fuentes.join()) && /saldo FAC \[A\] 0020-00090102/.test(fm[0].fuentes.join())
    && pm0.startsWith('ERR NOC_PISO') && !pm.startsWith('ERR'), { pisos: F(fm), guardado: await cobro('Q5-MIX') });
  await draft('Q5-VIEJO', ['47809'], [{ mainOrder: '47809', cobradoMain: 'No', cobradoMainOrig: 'Sí', montoManual: true, montoMercaderiaManual: 219989, saldoRevisado: { by: 'saldo exigible (servidor)', amount: 219989 } }]);
  const fx = await floors('Q5-VIEJO', [stop('30711100017', ['47809'], 0, 0)]);
  res('M5-08 BORRADOR ANTIGUO (la versión anterior anuló la marca: cobradoMain No + cobradoMainOrig Sí): se reconoce la marca del operario → $0', Array.isArray(fx) && fx[0].floor_main == 0, F(fx));
  await draft('Q5-QUITA', ['47787'], [{ mainOrder: '47787', cobradoMain: 'No' }]);
  const fq = await floors('Q5-QUITA', [stop('31400000', ['47787'], 0, 0)]);
  res('M5-09 el operario QUITA la marca: vuelve el piso del saldo ($228.460,00)', Array.isArray(fq) && fq[0].floor_main == 228460, F(fq));
  const perm = await hf(OP, `select public._noc_order_floor('47809', '30711100017', 'Q5-VASCA', false)::text`);
  res('M5-10 seguridad: _noc_order_floor sigue sin poder llamarse directamente desde la sesión del usuario (solo vía noc_sheet_floors / publicación)', perm.startsWith('ERR') && /permission|permiso/i.test(perm), perm.slice(0, 100));
  let guard = ''; try { await q(readFileSync(M05, 'utf8')); } catch (e) { guard = e.message; } await q('rollback').catch(() => {});
  res('M5-11 aplicar 05 dos veces: se detiene con BASE_CAMBIADA y no modifica nada', /BASE_CAMBIADA/.test(guard) && (await md5s()).a !== PROD.a, guard.slice(0, 120));
  const antes = (await q(`select count(*)::int n, sum(merchandise_amount + shipping_fee)::float t from public.route_stops`))[0];
  await q(readFileSync('propuestas/noc_saldo/07_cobranza_por_concepto.sql','utf8'));
  for (const [merc, envio, esperadoM, esperadoE] of [
    ['Sí','Sí',0,0], ['Sí','No',0,1200], ['No','Sí',100000,0], ['No','No',100000,1200]
  ]) {
    const key = 'Q7-' + merc + '-' + envio;
    await draft(key, ['47810','47811'], [{mainOrder:'47810',shipOrder:'47811',cobradoMain:merc,cobradoShip:envio,shipCostManual:true,shipCost:1200}]);
    const f = await floors(key, SE);
    res(key, f[0].floor_main == esperadoM && f[0].floor_ship == esperadoE,F(f));
  }
  await q(readFileSync('propuestas/noc_saldo/REVERTIR_07_cobranza_por_concepto.sql','utf8'));
  await q(readFileSync('propuestas/noc_saldo/REVERTIR_06_marca_cobrada_pedido_mixto.sql','utf8'));
  await q(readFileSync(R05, 'utf8'));
  const m2 = await md5s(), desp = (await q(`select count(*)::int n, sum(merchandise_amount + shipping_fee)::float t from public.route_stops`))[0];
  await draft('Q5-REV', ['47809', '47787', '47803'], VASCA_ROWS);
  const fr = await floors('Q5-REV', VASCA);
  res('M5-12 REVERSIÓN: las 4 funciones vuelven EXACTAMENTE a la huella de producción, el respaldo id 2 se quita, el piso vuelve a la regla anterior y las hojas ya publicadas quedan intactas',
    JSON.stringify(m2) === JSON.stringify(PROD) && !(await q(`select 1 from public.noc_floor_backup where id = 2`)).length && Array.isArray(fr) && fr[0].floor_main == 219989 && JSON.stringify(antes) === JSON.stringify(desp), { md5: m2, paradas: [antes, desp] });
} catch (e) { res('ERROR', false, e.stack || e.message); }
finally { await B.fin(); }
const ok = R.filter(r => r.ok).length;
console.log(`TOTAL ${ok} PASS / ${R.length - ok} FAIL · esperados 18`);
process.exit(R.length === 18 && ok === 18 ? 0 : 1);
