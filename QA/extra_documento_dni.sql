-- SOLO PRUEBAS LOCALES · DOCUMENTO DNI (001400). Datos FICTICIOS mínimos (ningún nombre, saldo ni movimiento real). Aserciones exactas.
create temp table dn_checks(name text, ok boolean, detail text);

\set A  'e0000000-0000-0000-0000-00000000000a'
\set O  'e0000000-0000-0000-0000-000000000006'
\set C1 'c0000000-0000-0000-0000-0000000000c1'
create or replace function pg_temp.dn_u(u uuid, q text) returns text language plpgsql as $f$ declare o text; begin perform tst.u(u); set local role authenticated; begin execute q into o; exception when others then o := 'ERR ' || sqlerrm; end; reset role; return o; end $f$;
-- el saldo de cuenta corriente lo consulta el ADMINISTRADOR (com_client_finance controla el acceso): se llama como lo hace la pantalla
create or replace function pg_temp.dn_fin(cli uuid) returns jsonb language sql as $f$
  select pg_temp.dn_u('e0000000-0000-0000-0000-00000000000a', format('select public.com_client_finance(%L)::text', cli))::jsonb $f$;
-- ===== DN-01 · normalización del documento (una sola función, misma regla en todo el módulo) =====
create temp table dn01 as select x.v, public._com_doc_key(x.v) k from (values ('30500010912'), ('30-50001091-2'), ('30500010913'), ('28777666'), ('28.777.666'), ('28 777 666'), ('28-777-666'),
  ('7123456'), ('07.123.456'), ('99999999'), ('11111111'), (''), (null), ('abc'), ('123456'), ('123456789'), ('20287776661')) x(v);
insert into dn_checks select 'DN-01 normalización: CUIT válido (numérico o con guiones) → 11 dígitos IGUAL que hoy; DNI de 8 y de 7 dígitos (con puntos, espacios, guiones o cero inicial) → «DNI:…» (tipo conservado); CUIT inválido, genéricos, vacío, texto o longitudes incorrectas → nada; NUNCA un CUIT a partir de un DNI',
  (select string_agg(coalesce(v, 'NULL') || '=' || coalesce(k, '-'), ' ' order by v nulls first) from dn01) =
  'NULL=- =- 07.123.456=DNI:7123456 11111111=- 123456=- 123456789=- 20287776661=- 28 777 666=DNI:28777666 28-777-666=DNI:28777666 28.777.666=DNI:28777666 28777666=DNI:28777666 30-50001091-2=30500010912 30500010912=30500010912 30500010913=- 7123456=DNI:7123456 99999999=- abc=-',
  (select string_agg(coalesce(v, 'NULL') || '=' || coalesce(k, '-'), ' ' order by v nulls first) from dn01) from (select 1) z;
-- ===== padrón ficticio (como el listado de clientes): DNI, CUIT, homónimos, DNI compartido =====
select pg_temp.dn_u(:'A', format($q$select public.com_import_clients('padron_ficticio.xlsx', 'sha-dni', %L::jsonb)::text$q$, '[
 {"_row":2,"erp_id":"DN1","razon_social":"CLIENTE DNI PRUEBA","doc_type":"DNI","doc_number":"28.777.666"},
 {"_row":3,"erp_id":"DN2","razon_social":"CLIENTE CUIT PRUEBA SA","doc_type":"CUIT","doc_number":"30-50001091-2"},
 {"_row":4,"erp_id":"DN3","razon_social":"HOMONIMO PRUEBA","doc_type":"DNI","doc_number":"21000111"},
 {"_row":5,"erp_id":"DN4","razon_social":"HOMONIMO PRUEBA","doc_type":"DNI","doc_number":"21000222"},
 {"_row":6,"erp_id":"DN5","razon_social":"COMPARTIDO UNO","doc_type":"DNI","doc_number":"31222333"},
 {"_row":7,"erp_id":"DN6","razon_social":"COMPARTIDO DOS","doc_type":"DNI","doc_number":"31.222.333"},
 {"_row":8,"erp_id":"DN7","razon_social":"CLIENTE DNI SIETE","doc_type":"DNI","doc_number":"7123456"}]'));
create temp table dn_cli as select erp_id, id from public.com_clients where erp_id like 'DN%';
-- ===== carga «Saldo comprobante» ficticia por el importador (com_ingest), con el documento como lo trae Cianbox (número o texto) =====
create temp table dn_rows as select jsonb_agg(r) j from (values
 ('{"c":"CLIENTE DNI PRUEBA","cuit":"28777666","cuit_raw":"28777666","comp":"Saldo Anterior","san":true}'::jsonb),
 ('{"c":"CLIENTE DNI PRUEBA","cuit":"28777666","cuit_raw":"28777666","comp":"FAC [B] 0001-00000001","d":"2026-09-03","m":1000,"ve":1000,"s":0}'),
 ('{"c":"CLIENTE DNI PRUEBA","cuit":"28777666","cuit_raw":"28777666","comp":"NDP [X] 0001-00000002","d":"2026-09-10","m":500,"ve":500,"s":100}'),
 ('{"c":"CLIENTE DNI PRUEBA","cuit":"28.777.666","cuit_raw":"28.777.666","comp":"NOC [B] 0001-00000003","d":"2026-09-12","m":-200,"ve":-200,"s":0}'),
 ('{"c":"CLIENTE DNI PRUEBA","cuit":"28777666","cuit_raw":"28777666","comp":"REC [X] 0001-00000004","d":"2026-09-15","m":800,"s":0}'),
 ('{"c":"CLIENTE DNI PRUEBA","cuit":"28777666","cuit_raw":"28777666","comp":"REP [X] 0001-00000005","d":"2026-09-16","m":300,"s":0}'),
 ('{"c":"CLIENTE DNI PRUEBA","cuit":"28777666","cuit_raw":"28777666","comp":"FAC [B] 0001-00000006","d":"2026-10-02","m":700,"ve":700,"s":700}'),
 ('{"c":"CLIENTE DNI PRUEBA","cuit":"99999999","cuit_raw":"99999999","comp":"FAC [B] 0001-00000007","d":"2026-10-03","m":9000,"ve":9000,"s":0}'),
 ('{"c":"CLIENTE DNI PRUEBA","cuit":"","cuit_raw":"","comp":"FAC [B] 0001-00000008","d":"2026-10-03","m":9100,"ve":9100,"s":0}'),
 ('{"c":"CLIENTE DNI PRUEBA","cuit":"28777667","cuit_raw":"28777667","comp":"FAC [B] 0001-00000009","d":"2026-10-04","m":9200,"ve":9200,"s":0}'),
 ('{"c":"HOMONIMO PRUEBA","cuit":"21000111","cuit_raw":"21000111","comp":"FAC [B] 0001-00000010","d":"2026-09-05","m":111,"ve":111,"s":0}'),
 ('{"c":"HOMONIMO PRUEBA","cuit":"21000222","cuit_raw":"21000222","comp":"FAC [B] 0001-00000011","d":"2026-09-06","m":222,"ve":222,"s":0}'),
 ('{"c":"COMPARTIDO UNO","cuit":"31222333","cuit_raw":"31222333","comp":"FAC [B] 0001-00000012","d":"2026-09-07","m":333,"ve":333,"s":0}'),
 ('{"c":"CLIENTE DNI SIETE","cuit":"07123456","cuit_raw":"07123456","comp":"FAC [B] 0001-00000013","d":"2026-09-08","m":77,"ve":77,"s":0}'),
 ('{"c":"CLIENTE CUIT PRUEBA SA","cuit":"30500010912","cuit_raw":"30500010912","comp":"FAC [A] 0001-00000014","d":"2026-09-09","m":4000,"ve":4000,"s":0}'),
 ('{"c":"MALFORMADO","cuit":"123","cuit_raw":"123","comp":"FAC [B] 0001-00000015","d":"2026-09-09","m":5,"ve":5,"s":0}')) v(r);
create temp table dn_ing as select pg_temp.dn_u(:'O', format($q$select public.com_ingest('SC', '{"hash":"dni-ficticio-1","file_name":"saldo_comprobante_ficticio.xlsx","loaded_at":"2026-11-24","batch":1,"batches":1}'::jsonb, %L::jsonb)::text$q$, (select j from dn_rows)))::jsonb r;
insert into dn_checks select 'DN-02 IMPORTADOR: las filas con DNI válido se CONSERVAN con su clave «DNI:…» (numérico o con puntos); otro DNI válido (28777667) queda con SU clave, no la del cliente; genérico, vacío y malformado se descartan («sin_cuit» = 3); el CUIT sigue igual',
  (select count(*) from public.com_sc_documents where cuit = 'DNI:28777666') = 6 and (select count(*) from public.com_sc_documents where cuit = 'DNI:28777667') = 1
  and (select count(*) from public.com_sc_documents where cuit = '30500010912' and comp like 'FAC [A] 0001-00000014%') = 1
  and (select count(*) from public.com_sc_documents where comp like '%0001-0000000[78]%' or comp like '%0001-00000015%') = 0 and ((r->'stats'->>'sin_cuit')::int) = 3 and ((r->'stats'->>'saldo_anterior')::int) = 1,
  'stats ' || (r->'stats')::text from dn_ing;
insert into dn_checks select 'DN-03 CLASIFICACIÓN del cliente DNI: FAC y NDP = VENTA · NOC = NOTA_CREDITO · REC = PAGO · REP sin clasificar (no es venta) · el saldo anterior no es un comprobante',
  (select string_agg(prefix || '=' || coalesce(class, 'SIN_CLASE'), ' ' order by prefix) from public.com_sc_documents where cuit = 'DNI:28777666') = 'FAC=VENTA FAC=VENTA NDP=VENTA NOC=NOTA_CREDITO REC=PAGO REP=SIN_CLASE'
  and exists (select 1 from public.com_reconciliation_issues where cuit = 'DNI:28777666' and kind = 'TIPO_SIN_CLASIFICAR' and detail->>'prefijo' = 'REP'),
  (select string_agg(prefix || '=' || coalesce(class, 'SIN_CLASE'), ' ' order by prefix) from public.com_sc_documents where cuit = 'DNI:28777666') from (select 1) z;
insert into dn_checks select 'DN-04 CLIENTE IDENTIFICADO + HISTORIAL ENCONTRADO; monto = cálculo independiente (septiembre 1000 + 500 − 200 = 1300; REC y REP NO suman; octubre 700); KPI: datos INSUFICIENTES por cobertura con una sola carga',
  ((public._com_month_sales('DNI:28777666', '2026-09-01'))->>'amount')::numeric = 1300 and ((public._com_month_sales('DNI:28777666', '2026-10-01'))->>'amount')::numeric = 700
  and (select public._com_client_doc_key(c) from public.com_clients c where erp_id = 'DN1') = 'DNI:28777666'
  -- CLIENTE IDENTIFICADO y HISTORIAL ENCONTRADO; con UNA sola carga los meses de la ventana NO están cubiertos: falta de COBERTURA, no de documento
  and ((public._com_kpi_raw((select id from dn_cli where erp_id = 'DN1')))->>'detail') like 'SIN HISTORIAL SUFICIENTE%',
  'kpi_raw: ' || ((public._com_kpi_raw((select id from dn_cli where erp_id = 'DN1')))->>'detail') from (select 1) z;
insert into dn_checks select 'DN-05 HOMÓNIMOS (mismo nombre, DNI distinto): cada uno recibe SOLO lo suyo; el cruce es por DOCUMENTO, nunca por nombre',
  ((public._com_month_sales((select public._com_client_doc_key(c) from public.com_clients c where erp_id = 'DN3'), '2026-09-01'))->>'amount')::numeric = 111
  and ((public._com_month_sales((select public._com_client_doc_key(c) from public.com_clients c where erp_id = 'DN4'), '2026-09-01'))->>'amount')::numeric = 222, '' from (select 1) z;
insert into dn_checks select 'DN-06 DNI COMPARTIDO por dos clientes (ambiguo): a NINGUNO se le atribuye historial, saldo ni KPI (SIN_HISTORIAL / SIN_CUIT)',
  (select bool_and(public._com_client_doc_key(c) is null) from public.com_clients c where erp_id in ('DN5', 'DN6'))
  and (select bool_and((public._com_kpi_raw(id))->>'status' = 'SIN_HISTORIAL' and ((public._com_kpi_raw(id))->>'detail' like 'DNI compartido%' or (public._com_kpi_raw(id))->>'detail' like 'El cliente no tiene CUIT/CUIL%')) from dn_cli where erp_id in ('DN5', 'DN6'))
  and (select bool_and((pg_temp.dn_fin(id))->>'status' = 'SIN_CUIT') from dn_cli where erp_id in ('DN5', 'DN6')), '' from (select 1) z;
insert into dn_checks select 'DN-07 MISMO NOMBRE con OTRO documento, genérico o vacío: NO se atribuye al cliente (sus 3 comprobantes de 9000+ quedan fuera); DNI de 7 dígitos con cero inicial se cruza',
  ((public._com_month_sales('DNI:28777666', '2026-10-01'))->>'amount')::numeric = 700 and not exists (select 1 from public.com_sc_documents where cuit = 'DNI:28777667' and amount >= 9000 and cuit = 'DNI:28777666')
  and (select public._com_client_doc_key(c) from public.com_clients c where erp_id = 'DN7') = 'DNI:7123456' and ((public._com_month_sales('DNI:7123456', '2026-09-01'))->>'amount')::numeric = 77, '' from (select 1) z;
insert into dn_checks select 'DN-08 cliente con CUIT: comportamiento INTACTO (su clave es su CUIT de 11 dígitos y su historial se cruza igual que antes)',
  (select public._com_client_doc_key(c) from public.com_clients c where erp_id = 'DN2') = '30500010912' and ((public._com_month_sales('30500010912', '2026-09-01'))->>'amount')::numeric >= 4000, '' from (select 1) z;
-- ===== pantalla: buscar, crear la solicitud y VOLVER A ABRIRLA (Comercial) =====
create temp table dn_ui as select pg_temp.dn_u(:'C1', $q$select public.com_search_clients('28.777.666', 12)::text$q$)::jsonb busca;
alter table dn_ui add column crea jsonb; update dn_ui set crea = pg_temp.dn_u(:'C1', format($q$select public.com_create_request('FINANCIACION', %L, null, %L::jsonb, null, 'dni-op-1')::text$q$,
  (select id from dn_cli where erp_id = 'DN1'), jsonb_build_object('amount', 100000, 'installments', 1, 'first_due', ((now() at time zone 'America/Argentina/Mendoza')::date + 7))))::jsonb;
alter table dn_ui add column reabre jsonb; update dn_ui set reabre = pg_temp.dn_u(:'C1', format('select public.com_request_detail(%L)::text', (select id from public.com_requests where op_id = 'dni-op-1')))::jsonb;
insert into dn_checks select 'DN-09 PANTALLA: se encuentra por DNI con puntos, se elige, se crea la solicitud SIN CUIT y al VOLVER A ABRIRLA conserva «DNI 28777666» (cuit vacío: nada inventado)',
  (busca->0->>'doc_type') = 'DNI' and (busca->0->>'doc_number') = '28777666' and (busca->0->>'selectable')::boolean and crea->>'status' = 'PENDIENTE'
  and reabre->'client'->>'doc_type' = 'DNI' and reabre->'client'->>'doc_number' = '28777666' and reabre->'client'->>'cuit' is null,
  'reabre: ' || coalesce((reabre->'client')::text, reabre::text) from dn_ui;
-- ===== saldo de cuenta corriente por DNI (carga «cuenta corriente») =====
select pg_temp.dn_u(:'O', $q$select public.com_ingest('CC', '{"hash":"dni-cc-1","file_name":"ctacte_ficticia.xlsx","loaded_at":"2026-11-24","batch":1,"batches":1}'::jsonb,
  '[{"c":"CLIENTE DNI PRUEBA","cuit":"28777666","cuit_raw":"28777666","saldo":1234.5},{"c":"COMPARTIDO UNO","cuit":"31222333","cuit_raw":"31222333","saldo":99}]'::jsonb)::text$q$);
insert into dn_checks select 'DN-10 SALDO de cuenta corriente: el cliente DNI ve SU saldo (rotulado NO VERIFICADO); el DNI compartido sigue sin atribuirse',
  ((pg_temp.dn_fin((select id from dn_cli where erp_id = 'DN1')))->>'cc_saldo')::numeric = 1234.5
  and ((pg_temp.dn_fin((select id from dn_cli where erp_id = 'DN1')))->>'cc_verificacion') = 'NO_VERIFICADO'
  and ((pg_temp.dn_fin((select id from dn_cli where erp_id = 'DN5')))->>'status') = 'SIN_CUIT',
  ((pg_temp.dn_fin((select id from dn_cli where erp_id = 'DN1'))) - 'documentos_pendientes')::text from (select 1) z;
