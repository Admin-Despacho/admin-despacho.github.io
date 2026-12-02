-- =====================================================================================================================
-- PROPUESTA V3 · KPI COMERCIAL = FINANCIACIÓN PROPIA OTORGADA EN EL MES CALENDARIO ANTERIOR · NO APLICADA (solo revisión)
-- Reemplaza a la V2 (20261202000200, nunca aplicada). Diagnóstico: propuestas/comercial/KPI_FINANCIACION_DIAGNOSTICO.md (§9).
-- (1) CERTIFICACIÓN DEL MES por UNA carga cuya ventana DEMOSTRABLE contiene el mes completo: cargada antes del cálculo, con emisiones ya
--     posteriores al cierre del mes (date_max > fin de mes ⇒ el archivo se generó después de ese cierre), ventana que empieza el primer día o
--     antes (date_min) y que lista también ventas CANCELADAS (saldo 0). Producción demuestra que el Saldo comprobante se arma por ventana de
--     emisión (64 de 110 ventas en cuotas de la última carga están canceladas y siguen listadas). Ya NO se cuentan archivos ni días.
-- (2) EVIDENCIA COMPLETA: toda presencia válida de cada cuota (primera, última e intermedias registradas) antes de excluirla.
-- (3) PRESENCIA EXACTA desde ahora: cada cuota tocada por la ingesta se atribuye a la carga cuyo lote se cierra en la MISMA transacción
--     (com_ingest_batches / com_recovery_progress). Sin lote en la transacción → no se registra (la incertidumbre se conserva). Solo ventas
--     FAC/NDP de comprobantes con ≥2 cuotas (costo medido en QA/kpi_fin/costo_presencia.mjs).
-- Cambia SOLO la base de _com_kpi_raw: activación, modo, porcentajes de piso/techo, circuito y cruce por CUIT/DNI se conservan.
-- No modifica las funciones de ingesta (com_ingest, com_recover_dni, _com_apply_row): se verifica su huella de producción.
-- =====================================================================================================================
begin;
set local lock_timeout = '5s';
do $g$ begin
  if to_regclass('public.com_kpi_fin_backup') is not null then raise exception 'YA_APLICADA. No se modificó nada.'; end if;
  if to_regclass('public.noc_order_invoices') is null then raise exception 'FALTA_INFORME_DE_PEDIDOS: no existe noc_order_invoices (carga del informe de pedidos). No se modificó nada.'; end if;
  if md5(pg_get_functiondef('public._com_kpi_raw(uuid,timestamptz)'::regprocedure)) <> '4737f98351ecee4f68405157928834ef' then
    raise exception 'BASE_CAMBIADA: _com_kpi_raw no coincide con producción (4737f983…). No se modificó nada.'; end if;
  -- el registro de presencia depende de que la ingesta cierre cada lote en la MISMA transacción en que aplica sus filas
  if md5(pg_get_functiondef('public.com_ingest(text,jsonb,jsonb)'::regprocedure)) <> '43aa1ba5faa01f1147abc17d5ac0fe4e'
     or md5(pg_get_functiondef('public.com_recover_dni(bigint,integer,jsonb)'::regprocedure)) <> '953d7b4b8355a8e3d1f2413810a31865'
     or md5(pg_get_functiondef('public._com_apply_row(public.com_ingests,jsonb,text)'::regprocedure)) <> '3b8beeedabf97fc830442cfb057ceef4' then
    raise exception 'BASE_CAMBIADA: la ingesta del Saldo comprobante no es la de producción (com_ingest 43aa1ba5… / com_recover_dni 953d7b4b… / _com_apply_row 3b8beeed…). No se modificó nada.'; end if;
end $g$;
create table public.com_kpi_fin_backup(firma text primary key, def text not null, md5 text not null, saved_at timestamptz not null default now());
alter table public.com_kpi_fin_backup enable row level security;
revoke all on public.com_kpi_fin_backup from public, anon, authenticated;
insert into public.com_kpi_fin_backup(firma, def, md5) select f, pg_get_functiondef(f::regprocedure), md5(pg_get_functiondef(f::regprocedure)) from unnest(array['public._com_kpi_raw(uuid,timestamptz)']) f;

create function public._com_ars(v numeric) returns text language sql immutable as $$ select '$' || translate(to_char(round(v, 2), 'FM999,999,999,990.00'), ',.', '.,') $$;
create function public._com_mes_es(p date) returns text language sql immutable as $$
  select (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month from p)::int] || ' de ' || extract(year from p)::int $$;

-- PRESENCIA EXACTA DESDE AHORA. La ingesta aplica las filas de UN lote y en la MISMA transacción inserta com_ingest_batches(ingest_id, batch)
-- (o com_recovery_progress en la recuperación). Cada cuota tocada (alta o seen_count+1) se anota en una tabla TEMPORAL de la sesión; al cerrarse
-- el lote se atribuye EXACTAMENTE a ese ingest_id. Transacción interrumpida → se deshace todo. Reintento de un lote ya aplicado → la ingesta
-- no toca filas. Dos importaciones simultáneas → transacciones separadas. Filas tocadas sin cierre de lote → no se atribuyen (se conserva la
-- incertidumbre). Para no multiplicar E/S de disco: solo ventas FAC/NDP de comprobantes con DOS o más cuotas.
create table public.com_sc_presencia(ingest_id bigint not null references public.com_ingests(id) on delete cascade, doc_key text not null, primary key (ingest_id, doc_key));
create index com_sc_presencia_doc_idx on public.com_sc_presencia(doc_key);
alter table public.com_sc_presencia enable row level security;
revoke all on public.com_sc_presencia from public, anon, authenticated;
create function public._com_sc_toque() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if to_regclass('pg_temp.okd_sc_toques') is null then
    create temp table okd_sc_toques(doc_key text primary key) on commit delete rows;
  end if;
  insert into pg_temp.okd_sc_toques(doc_key) values (new.doc_key) on conflict do nothing;
  return null;
end; $$;
create function public._com_sc_presencia_cierre() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if to_regclass('pg_temp.okd_sc_toques') is null then return null; end if;
  if exists (select 1 from public.com_ingests i where i.id = new.ingest_id and i.kind = 'SC') then
    -- E/S: una cuota que YA figura junto a otra cuota de su comprobante en una carga OK no necesita más registros (la prueba no cambia).
    -- Todo por uniones de igualdad (una pasada por lote, sin depender de estadísticas de la tabla).
    with t as (select d.doc_key, d.comp_group, d.part_key from pg_temp.okd_sc_toques x join public.com_sc_documents d on d.doc_key = x.doc_key),
         multi as (select distinct t.* from t join public.com_sc_documents s on s.comp_group = t.comp_group and s.part_key is distinct from t.part_key),
         probadas as (select distinct m.doc_key from multi m
                        join public.com_sc_presencia p on p.doc_key = m.doc_key
                        join public.com_ingests i on i.id = p.ingest_id and i.status = 'OK'
                        join public.com_sc_documents s2 on s2.comp_group = m.comp_group and s2.part_key is distinct from m.part_key
                        join public.com_sc_presencia p2 on p2.ingest_id = p.ingest_id and p2.doc_key = s2.doc_key)
    insert into public.com_sc_presencia(ingest_id, doc_key)
    select new.ingest_id, m.doc_key from multi m where not exists (select 1 from probadas pr where pr.doc_key = m.doc_key)
    on conflict do nothing;
  end if;
  delete from pg_temp.okd_sc_toques;
  return null;
end; $$;
revoke all on function public._com_sc_toque(), public._com_sc_presencia_cierre() from public, anon, authenticated;
create trigger com_sc_toque_ins after insert on public.com_sc_documents for each row
  when (new.class = 'VENTA' and new.prefix in ('FAC', 'NDP')) execute function public._com_sc_toque();
create trigger com_sc_toque_upd after update of seen_count on public.com_sc_documents for each row
  when (new.class = 'VENTA' and new.prefix in ('FAC', 'NDP') and new.seen_count is distinct from old.seen_count) execute function public._com_sc_toque();
create trigger com_sc_presencia_lote after insert on public.com_ingest_batches for each row execute function public._com_sc_presencia_cierre();
create trigger com_sc_presencia_recuperacion after insert on public.com_recovery_progress for each row execute function public._com_sc_presencia_cierre();

-- COBERTURA V3: el mes [p_from, p_to] queda CERTIFICADO solo si UNA carga válida (SC, OK, cargada hasta p_at) DEMUESTRA contener el mes completo:
--  · date_max > p_to y date_max ≤ su fecha de carga: el archivo ya trae emisiones posteriores al cierre ⇒ se generó DESPUÉS del cierre del mes;
--  · date_min ≤ p_from: su ventana de emisión empieza el primer día del mes o antes;
--  · lista ventas CANCELADAS (alguna venta con saldo 0 vista por última vez en esa carga): no es un listado «solo pendientes».
-- No se cuentan archivos ni días: muchas capturas de fechas internas del mes no prueban nada de lo emitido después de su generación.
-- Límites que siguen vigentes: comprobantes emitidos con fecha retroactiva DESPUÉS de esa generación, y comprobantes anulados que Cianbox retire.
create function public._com_fin_coverage(p_from date, p_to date, p_at timestamptz default now()) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c record; ult record; f text := 'DD/MM/YYYY';
begin
  select i.id, i.date_min, i.date_max, (i.at at time zone 'America/Argentina/Mendoza')::date cargada into c
    from public.com_ingests i
   where i.kind = 'SC' and i.status = 'OK' and i.at <= p_at and i.date_min is not null and i.date_max is not null
     and i.date_min <= p_from and i.date_max > p_to and i.date_max <= (i.at at time zone 'America/Argentina/Mendoza')::date
     and exists (select 1 from public.com_sc_documents d where d.last_ingest_id = i.id and d.class = 'VENTA' and coalesce(d.last_saldo, 0) = 0)
   order by i.at desc limit 1;
  if found then
    return jsonb_build_object('covered', true, 'carga', c.id, 'cargada', c.cargada, 'ventana', jsonb_build_object('desde', c.date_min, 'hasta', c.date_max),
      'criterio', 'una carga válida generada después del cierre del mes, con la ventana de emisión completa del mes y ventas canceladas incluidas');
  end if;
  select i.id, i.date_min, i.date_max, (i.at at time zone 'America/Argentina/Mendoza')::date cargada into ult
    from public.com_ingests i where i.kind = 'SC' and i.status = 'OK' and i.at <= p_at order by i.at desc limit 1;
  return jsonb_build_object('covered', false,
    'ultima_carga', case when ult.id is not null then jsonb_build_object('id', ult.id, 'cargada', ult.cargada, 'desde', ult.date_min, 'hasta', ult.date_max) end,
    'falta', 'las cargas disponibles todavía no incluyen un Saldo comprobante generado después del ' || to_char(p_to, f) || ' con emisiones desde el '
      || to_char(p_from, f) || ' o antes y ventas canceladas; se completa automáticamente con la carga diaria de Depósito'
      || case when ult.id is null then '' else '; la última carga válida (' || to_char(ult.cargada, f) || ') abarca emisiones del ' || coalesce(to_char(ult.date_min, f), '?') || ' al ' || coalesce(to_char(ult.date_max, f), '?') end);
end; $$;

-- Operaciones de FINANCIACIÓN PROPIA OTORGADA al cliente en el período. Se acredita SOLO si DOS cuotas distintas del mismo comprobante aparecen
-- en UNA MISMA carga válida concreta (presencias SEGURAS: primera y última carga de cada cuota + las registradas en com_sc_presencia). Importe
-- original UNA vez por operación. Coexistencia no probada, o importe/fecha/estado contradictorios → A_VERIFICAR (no suma). Pedido inequívoco.
create function public._com_fin_granted(p_key text, p_from date, p_to date) returns jsonb language sql stable security definer set search_path = public as $$
  with filas as (
    select d.*, array(select x from unnest(array[d.first_ingest_id, d.last_ingest_id]) x union select p.ingest_id from public.com_sc_presencia p where p.doc_key = d.doc_key) pres
    from public.com_sc_documents d
    where d.cuit = p_key and coalesce(d.class, '') = 'VENTA' and d.prefix in ('FAC', 'NDP') and d.amount > 0),
  validas as (   -- TODA presencia válida de cada cuota (primera, última e intermedias registradas), antes de decidir si se excluye
    select f.*, array(select x from unnest(f.pres) x join public.com_ingests i on i.id = x and i.kind = 'SC' and i.status = 'OK') ok_pres from filas f),
  ops as (
    select f.comp_group, max(f.comp) comp, min(f.doc_date) fecha, count(distinct f.doc_date) fechas, count(distinct f.part_key) cuotas,
           count(distinct f.amount) importes, max(f.amount) importe, array_agg(distinct f.due order by f.due) vencimientos, bool_or(f.status = 'CONFLICTO') conflicto,
           (select max(y.n) from (select z.l, count(distinct z.part_key) n from (select g.part_key, unnest(g.ok_pres) l from validas g where g.comp_group = f.comp_group) z group by z.l) y) max_juntas
    from validas f where cardinality(f.ok_pres) > 0 group by f.comp_group having min(f.doc_date) between p_from and p_to),
  k as (select o.*, (select m[1] || m[2] || '|' || (m[3])::int || '|' || (m[4])::bigint from regexp_match(upper(o.comp), '(FAC|NDP)\s*\[([A-Z])\]\s*0*(\d{1,5})\s*-\s*0*(\d{1,9})') m) key from ops o)
  select coalesce(jsonb_agg(jsonb_build_object('fecha', k.fecha, 'comprobante', k.comp, 'cuotas', k.cuotas, 'vencimientos', to_jsonb(k.vencimientos), 'importe', k.importe,
      'estado', case when k.cuotas < 2 then 'VENTA_COMUN' when k.importes > 1 or k.fechas > 1 or k.conflicto or coalesce(k.max_juntas, 0) < 2 then 'A_VERIFICAR' else 'OTORGADA' end,
      'motivo', case when k.cuotas < 2 then null when k.importes > 1 or k.fechas > 1 or k.conflicto then 'importe original o fecha de emisión contradictorios entre cuotas'
                     when coalesce(k.max_juntas, 0) < 2 then 'ninguna carga conservada contiene dos de sus cuotas juntas' end,
      -- PEDIDO: del INFORME DE PEDIDOS de la carga diaria (noc_order_invoices), SOLO si el vínculo es inequívoco (un único pedido)
      'pedido', (select case when count(distinct x.order_number) = 1 then min(x.order_number) end from (select oi.order_number from public.noc_order_invoices oi
                 where k.key is not null and exists (select 1 from unnest(oi.invoices) inv
                   where (select m[1] || m[2] || '|' || (m[3])::int || '|' || (m[4])::bigint from regexp_match(upper(inv), '(FAC|NDP)\s*\[([A-Z])\]\s*0*(\d{1,5})\s*-\s*0*(\d{1,9})') m) = k.key)) x),
      'pedidos_ambiguos', (select case when count(distinct x.order_number) > 1 then to_jsonb(array_agg(distinct x.order_number)) end from (select oi.order_number from public.noc_order_invoices oi
                 where k.key is not null and exists (select 1 from unnest(oi.invoices) inv
                   where (select m[1] || m[2] || '|' || (m[3])::int || '|' || (m[4])::bigint from regexp_match(upper(inv), '(FAC|NDP)\s*\[([A-Z])\]\s*0*(\d{1,5})\s*-\s*0*(\d{1,9})') m) = k.key)) x))
    order by k.fecha, k.comp), '[]')
  from k;
$$;

CREATE OR REPLACE FUNCTION public._com_kpi_raw(p_client uuid, p_at timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- KPI = FINANCIACIÓN PROPIA OTORGADA EN EL MES CALENDARIO ANTERIOR (Mendoza). Ver KPI_FINANCIACION_DIAGNOSTICO.md.
declare s public.com_settings; c public.com_clients; m1 date; m1e date; last_sc timestamptz; cov jsonb; ops jsonb; tot numeric; verif jsonb; aprob jsonb; lbl text; carg jsonb; ok_ops jsonb;
begin
  select * into s from public.com_settings where id = 'DEFAULT'; select * into c from public.com_clients where id = p_client;
  if not found then return jsonb_build_object('status', 'SIN_CLIENTE'); end if;
  select max(at) into last_sc from public.com_ingests where kind = 'SC' and status = 'OK';
  m1 := (date_trunc('month', (p_at at time zone 'America/Argentina/Mendoza')) - interval '1 month')::date; m1e := (m1 + interval '1 month' - interval '1 day')::date;
  lbl := 'Financiación propia otorgada en ' || public._com_mes_es(m1);
  -- FUENTE: última carga COMPLETA y válida del Saldo comprobante; si después hubo una fallida o en proceso, se informa (y no se usa)
  select jsonb_build_object('ultima_valida', (select max(at) from public.com_ingests where kind = 'SC' and status = 'OK'),
    'posterior_no_valida', (select jsonb_build_object('at', i.at, 'estado', i.status) from public.com_ingests i where i.kind = 'SC' and i.status <> 'OK'
                            and i.at > coalesce((select max(at) from public.com_ingests where kind = 'SC' and status = 'OK'), '-infinity') order by i.at desc limit 1)) into carg;
  -- (= producción) cliente DNI ACTIVO y válido: la MISMA clave que la ingesta; DNI compartido → no se atribuye
  if c.cuit is null and c.doc_type = 'DNI' and c.doc_valid and c.status = 'ACTIVO' then
    if public._com_client_doc_key(c) is null then
      if exists(select 1 from public.com_clients c0 where c0.id <> c.id and c0.status <> 'BAJA' and c0.cuit is null and c0.doc_type = 'DNI'
                and public._com_doc_key(c0.doc_number) = public._com_doc_key(c.doc_number)) then
        return jsonb_build_object('status','SIN_HISTORIAL','base','FINANCIACION_OTORGADA','titulo',lbl,'detail','DNI compartido por más de un registro del padrón. Revisar el cruce antes de calcular el KPI.','last_update',last_sc);
      end if;
    else
      c.cuit := public._com_client_doc_key(c);   -- variable local, sin alterar el cliente
    end if;
  end if;
  if c.cuit is null then return jsonb_build_object('status', 'SIN_HISTORIAL', 'base', 'FINANCIACION_OTORGADA', 'titulo', lbl, 'detail', 'El cliente no tiene CUIT/CUIL ni DNI válido en el padrón: no se puede cruzar con las cargas de Depósito.', 'last_update', last_sc); end if;
  if last_sc is null then return jsonb_build_object('status', 'PENDIENTE_IMPORTACION', 'base', 'FINANCIACION_OTORGADA', 'titulo', lbl, 'detail', 'Datos insuficientes / pendiente de importación de «Saldo comprobante».'); end if;
  -- cobertura del mes de referencia (V3: una carga generada después del cierre, con la ventana completa del mes y ventas canceladas): si falta, se dice QUÉ falta; nunca se muestra $0 sin datos
  cov := public._com_fin_coverage(m1, m1e, p_at);
  ops := public._com_fin_granted(c.cuit, m1, m1e);   -- en TODAS las cargas completas disponibles (también las que ya no figuran en la última)
  select coalesce(jsonb_agg(o order by o->>'fecha', o->>'comprobante'), '[]') into verif from jsonb_array_elements(ops) o where o->>'estado' = 'A_VERIFICAR';
  select coalesce(sum((o->>'importe')::numeric), 0), coalesce(jsonb_agg(o order by o->>'fecha', o->>'comprobante'), '[]') into tot, ok_ops from jsonb_array_elements(ops) o where o->>'estado' = 'OTORGADA';
  -- COBERTURA PARCIAL (faltan capturas o hay operaciones A VERIFICAR): capital IDENTIFICADO, nunca un total mensual ni un $0 certificado; SIN piso ni techo
  if not (cov->>'covered')::boolean or jsonb_array_length(verif) > 0 then
    return jsonb_build_object('status', 'COBERTURA_PARCIAL', 'base', 'FINANCIACION_OTORGADA', 'titulo', lbl, 'period', jsonb_build_object('from', m1, 'to', m1e, 'mes', public._com_mes_es(m1)),
      'identificado', round(tot, 2), 'ops', ok_ops, 'a_verificar', verif, 'coverage', cov, 'cargas', carg,
      'resumen', case when tot > 0 then 'Financiación identificada en ' || public._com_mes_es(m1) || ': ' || public._com_ars(tot) || ' · cobertura parcial' else 'Sin financiación identificada en las cargas disponibles' end,
      'detail', 'No es un total mensual verificable: ' || array_to_string(array_remove(array[
          case when not (cov->>'covered')::boolean then cov->>'falta' end,
          case when jsonb_array_length(verif) > 0 then 'a verificar: ' || (select string_agg((o->>'comprobante') || ' (' || (o->>'motivo') || ')', '; ') from jsonb_array_elements(verif) o) end], null), '; ') || '.',
      'last_update', last_sc, 'source', 'Carga diaria de Depósito: ventas en cuotas del «Saldo comprobante» y pedidos del «Informe de pedidos»');
  end if;
  -- informativo: aprobaciones del período (NO suman: una aprobación no demuestra el otorgamiento)
  select coalesce(jsonb_agg(jsonb_build_object('numero', r.number, 'estado', r.status, 'pedido', r.order_ref, 'decidida', r.decided_at) order by r.decided_at), '[]') into aprob
  from public.com_requests r where r.client_id = p_client and r.kind = 'FINANCIACION' and r.status in ('APROBADA','APROBADA_MOD')
    and (r.decided_at at time zone 'America/Argentina/Mendoza')::date between m1 and m1e;
  return jsonb_build_object('status', 'OK', 'base', 'FINANCIACION_OTORGADA', 'titulo', lbl, 'period', jsonb_build_object('from', m1, 'to', m1e, 'mes', public._com_mes_es(m1)),
    'amount', round(tot, 2), 'average', round(tot, 2), 'coverage', cov, 'cargas', carg, 'ops', ok_ops, 'a_verificar', '[]'::jsonb,
    'aprobaciones_del_periodo', aprob, 'floor_pct', s.floor_pct, 'ceiling_pct', s.ceiling_pct,
    'floor', round(tot * s.floor_pct / 100, 2), 'ceiling', round(tot * s.ceiling_pct / 100, 2), 'last_update', last_sc, 'computed_at', p_at,
    'source', 'Carga diaria de Depósito: ventas en cuotas del «Saldo comprobante» y pedidos del «Informe de pedidos»', 'scope', 'Financiación propia otorgada en el mes calendario anterior',
    'sources', public._com_kpi_sources(c.cuit, m1, m1e));
end; $function$;
revoke all on function public._com_fin_coverage(date,date,timestamptz), public._com_fin_granted(text,date,date) from public, anon, authenticated;
commit;
