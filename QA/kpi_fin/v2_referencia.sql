-- =====================================================================================================================
-- PROPUESTA V2 · KPI COMERCIAL = FINANCIACIÓN PROPIA OTORGADA EN EL MES CALENDARIO ANTERIOR · NO APLICADA (solo revisión)
-- Reemplaza a la V1 (20261202000100, nunca aplicada). Diagnóstico: propuestas/comercial/KPI_FINANCIACION_DIAGNOSTICO.md (§7 y §8).
-- V2: (1) COBERTURA por la fecha del CONTENIDO de cada archivo (date_max), cada archivo UNA vez (content_hash), solo cargas OK; un total mensual
--     se certifica únicamente con una captura PROPIA para cada día del mes; si no, «cobertura parcial» SIN piso ni techo.
--     (2) COEXISTENCIA PROBADA: una venta se acredita solo si DOS cuotas distintas aparecen en UNA MISMA carga válida concreta (presencias
--     seguras: primera, última y las que se registren desde ahora en com_sc_presencia); si no, «A verificar». Ídem con importe/fecha contradictorios.
-- Cambia SOLO la base de _com_kpi_raw: modo, piso/techo, activación, circuito y cruce por CUIT/DNI se conservan.
-- =====================================================================================================================
begin;
set local lock_timeout = '5s';
do $g$ begin
  if to_regclass('public.com_kpi_fin_backup') is not null then raise exception 'YA_APLICADA. No se modificó nada.'; end if;
  if to_regclass('public.noc_order_invoices') is null then raise exception 'FALTA_INFORME_DE_PEDIDOS: no existe noc_order_invoices (carga del informe de pedidos). No se modificó nada.'; end if;
  if md5(pg_get_functiondef('public._com_kpi_raw(uuid,timestamptz)'::regprocedure)) <> '4737f98351ecee4f68405157928834ef' then
    raise exception 'BASE_CAMBIADA: _com_kpi_raw no coincide con producción (4737f983…). No se modificó nada.'; end if;
end $g$;
create table public.com_kpi_fin_backup(firma text primary key, def text not null, md5 text not null, saved_at timestamptz not null default now());
alter table public.com_kpi_fin_backup enable row level security;
revoke all on public.com_kpi_fin_backup from public, anon, authenticated;
insert into public.com_kpi_fin_backup(firma, def, md5) select f, pg_get_functiondef(f::regprocedure), md5(pg_get_functiondef(f::regprocedure)) from unnest(array['public._com_kpi_raw(uuid,timestamptz)']) f;

create function public._com_ars(v numeric) returns text language sql immutable as $$ select '$' || translate(to_char(round(v, 2), 'FM999,999,999,990.00'), ',.', '.,') $$;
create function public._com_mes_es(p date) returns text language sql immutable as $$
  select (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month from p)::int] || ' de ' || extract(year from p)::int $$;

-- EVIDENCIA MÍNIMA DESDE AHORA: en qué carga apareció cada cuota (la ingesta solo guarda la primera y la última). No modifica la ingesta:
-- al crear la cuota se registra su carga; al volver a verla (seen_count sube) se registra la carga EN_PROCESO si hay UNA sola (si no, nada).
create table public.com_sc_presencia(ingest_id bigint not null references public.com_ingests(id) on delete cascade, doc_key text not null, primary key (ingest_id, doc_key));
alter table public.com_sc_presencia enable row level security;
revoke all on public.com_sc_presencia from public, anon, authenticated;
create function public._com_sc_presencia_trg() returns trigger language plpgsql security definer set search_path = '' as $$
declare g bigint;
begin
  if tg_op = 'INSERT' then g := new.first_ingest_id;
  elsif new.seen_count is distinct from old.seen_count then
    select case when count(*) = 1 then max(id) end into g from public.com_ingests where kind = 'SC' and status = 'EN_PROCESO';
  end if;
  if g is not null then insert into public.com_sc_presencia(ingest_id, doc_key) values (g, new.doc_key) on conflict do nothing; end if;
  return null;
end; $$;
revoke all on function public._com_sc_presencia_trg() from public, anon, authenticated;
create trigger com_sc_presencia_trg after insert or update on public.com_sc_documents for each row execute function public._com_sc_presencia_trg();

-- COBERTURA V2: por la FECHA DEL CONTENIDO (fecha máxima de emisión que trae el archivo; la captura no puede ser anterior), cada archivo UNA vez
-- (content_hash), solo cargas OK. Un archivo viejo re-subido no amplía la cobertura; una carga fallida no la amplía ni invalida las válidas.
-- Verificable SOLO con una captura propia para CADA día del mes (el Saldo comprobante muestra lo pendiente al capturar: lo otorgado y cancelado
-- entre dos capturas no puede verse). Aun así queda fuera lo otorgado y cancelado el MISMO día antes de su captura (límite documentado).
create function public._com_fin_coverage(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare dias date[]; falt text[] := '{}'; d date; ini date; rep int; fal int;
  f text := 'DD/MM/YYYY';
begin
  select coalesce(array_agg(distinct x.date_max order by x.date_max), '{}') into dias
    from (select distinct on (content_hash) date_max from public.com_ingests where kind = 'SC' and status = 'OK' and date_max is not null order by content_hash, id) x
   where x.date_max between p_from and p_to;
  for d in select g::date from generate_series(p_from, p_to, interval '1 day') g loop
    if not (d = any(dias)) then if ini is null then ini := d; end if;
    elsif ini is not null then falt := falt || (case when ini = d - 1 then 'del ' || to_char(ini, f) else 'del ' || to_char(ini, f) || ' al ' || to_char(d - 1, f) end); ini := null; end if;
  end loop;
  if ini is not null then falt := falt || (case when ini = p_to then 'del ' || to_char(ini, f) else 'del ' || to_char(ini, f) || ' al ' || to_char(p_to, f) end); end if;
  select count(*) - count(distinct content_hash) into rep from public.com_ingests where kind = 'SC' and status = 'OK';
  select count(*) into fal from public.com_ingests where kind = 'SC' and status <> 'OK';
  return jsonb_build_object('covered', cardinality(falt) = 0, 'capturas_del_mes', cardinality(dias), 'repetidas', rep, 'no_validas', fal,
    'criterio', 'una captura propia por día, por la fecha de su contenido; cada archivo una vez; solo cargas completas',
    'falta', case when cardinality(falt) > 0 then 'capturas del Saldo comprobante (por la fecha de su contenido) ' || array_to_string(falt, ', ') end);
end; $$;

-- Operaciones de FINANCIACIÓN PROPIA OTORGADA al cliente en el período. Se acredita SOLO si DOS cuotas distintas del mismo comprobante aparecen
-- en UNA MISMA carga válida concreta (presencias SEGURAS: primera y última carga de cada cuota + las registradas en com_sc_presencia). Importe
-- original UNA vez por operación. Coexistencia no probada, o importe/fecha/estado contradictorios → A_VERIFICAR (no suma). Pedido inequívoco.
create function public._com_fin_granted(p_key text, p_from date, p_to date) returns jsonb language sql stable security definer set search_path = public as $$
  with filas as (
    select d.*, array(select x from unnest(array[d.first_ingest_id, d.last_ingest_id]) x union select p.ingest_id from public.com_sc_presencia p where p.doc_key = d.doc_key) pres
    from public.com_sc_documents d
    where d.cuit = p_key and coalesce(d.class, '') = 'VENTA' and d.prefix in ('FAC', 'NDP') and d.amount > 0
      and exists (select 1 from public.com_ingests i where i.kind = 'SC' and i.status = 'OK' and i.id in (d.first_ingest_id, d.last_ingest_id))),
  ops as (
    select f.comp_group, max(f.comp) comp, min(f.doc_date) fecha, count(distinct f.doc_date) fechas, count(distinct f.part_key) cuotas,
           count(distinct f.amount) importes, max(f.amount) importe, array_agg(distinct f.due order by f.due) vencimientos, bool_or(f.status = 'CONFLICTO') conflicto,
           (select max(y.n) from (select z.l, count(distinct z.part_key) n from (select g.part_key, unnest(g.pres) l from filas g where g.comp_group = f.comp_group) z
              join public.com_ingests i on i.id = z.l and i.kind = 'SC' and i.status = 'OK' group by z.l) y) max_juntas
    from filas f group by f.comp_group having min(f.doc_date) between p_from and p_to),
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
  -- cobertura del mes de referencia (cargas casi diarias): si falta, se dice QUÉ falta; nunca se muestra $0 sin datos
  cov := public._com_fin_coverage(m1, m1e);
  ops := public._com_fin_granted(c.cuit, m1, m1e);   -- en TODAS las cargas completas disponibles (también las que ya no figuran en la última)
  select coalesce(jsonb_agg(o order by o->>'fecha', o->>'comprobante'), '[]') into verif from jsonb_array_elements(ops) o where o->>'estado' = 'A_VERIFICAR';
  select coalesce(sum((o->>'importe')::numeric), 0), coalesce(jsonb_agg(o order by o->>'fecha', o->>'comprobante'), '[]') into tot, ok_ops from jsonb_array_elements(ops) o where o->>'estado' = 'OTORGADA';
  -- COBERTURA PARCIAL (faltan capturas o hay operaciones A VERIFICAR): capital IDENTIFICADO, nunca un total mensual ni un $0 certificado; SIN piso ni techo
  if not (cov->>'covered')::boolean or jsonb_array_length(verif) > 0 then
    return jsonb_build_object('status', 'COBERTURA_PARCIAL', 'base', 'FINANCIACION_OTORGADA', 'titulo', lbl, 'period', jsonb_build_object('from', m1, 'to', m1e, 'mes', public._com_mes_es(m1)),
      'identificado', round(tot, 2), 'ops', ok_ops, 'a_verificar', verif, 'coverage', cov, 'cargas', carg,
      'resumen', case when tot > 0 then 'Financiación identificada en ' || public._com_mes_es(m1) || ': ' || public._com_ars(tot) || ' · cobertura parcial' else 'Sin financiación identificada en las cargas disponibles' end,
      'detail', 'No es un total mensual verificable: ' || array_to_string(array_remove(array[
          case when not (cov->>'covered')::boolean then 'faltan ' || (cov->>'falta') end,
          case when coalesce((cov->>'repetidas')::int, 0) > 0 then (cov->>'repetidas') || ' carga(s) repiten un archivo ya cargado (no amplían la cobertura)' end,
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
revoke all on function public._com_fin_coverage(date,date), public._com_fin_granted(text,date,date) from public, anon, authenticated;
commit;
