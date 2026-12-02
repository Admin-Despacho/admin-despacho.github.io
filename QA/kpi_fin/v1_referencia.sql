-- =====================================================================================================================
-- PROPUESTA · KPI COMERCIAL = FINANCIACIÓN PROPIA OTORGADA EN EL MES CALENDARIO ANTERIOR · NO APLICADA (requiere autorización)
-- Diagnóstico: propuestas/comercial/KPI_FINANCIACION_DIAGNOSTICO.md. La prueba del otorgamiento es la VENTA de Cianbox en ≥2 cuotas del
-- Saldo comprobante (com_sc_documents); la aprobación comercial (com_requests) NO demuestra uso. Fecha = emisión; importe = original, una vez.
-- Cambia SOLO la base de _com_kpi_raw: modo, piso/techo, circuito y cruce por CUIT/DNI se conservan.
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

-- Cobertura del período para esta base: cargas casi DIARIAS del Saldo comprobante (huecos ≤ coverage_gap_days) desde el inicio hasta el fin
-- del mes. No alcanza con un informe que «abarque» las fechas: el Saldo comprobante solo lista lo que se DEBE (lo pagado desaparece).
create function public._com_fin_coverage(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare gap int; d date[]; huecos text[] := '{}'; prev date; x date;
begin
  select coverage_gap_days into gap from public.com_settings where id = 'DEFAULT';
  select coalesce(array_agg(dia order by dia), '{}') into d from (select distinct (at at time zone 'America/Argentina/Mendoza')::date as dia from public.com_ingests
    where kind = 'SC' and status = 'OK' and (at at time zone 'America/Argentina/Mendoza')::date between p_from - gap and p_to + gap) u;
  if cardinality(d) = 0 then
    return jsonb_build_object('covered', false, 'gap_days', gap, 'cargas', 0, 'falta', 'cargas del Saldo comprobante del ' || to_char(p_from, 'DD/MM/YYYY') || ' al ' || to_char(p_to, 'DD/MM/YYYY')); end if;
  if d[1] > p_from + gap then huecos := huecos || ('del ' || to_char(p_from, 'DD/MM/YYYY') || ' al ' || to_char(d[1] - 1, 'DD/MM/YYYY')); end if;
  prev := d[1];
  foreach x in array d[2:] loop if x - prev > gap then huecos := huecos || ('del ' || to_char(prev + 1, 'DD/MM/YYYY') || ' al ' || to_char(x - 1, 'DD/MM/YYYY')); end if; prev := x; end loop;
  if prev < p_to then huecos := huecos || ('del ' || to_char(greatest(prev + 1, p_from), 'DD/MM/YYYY') || ' al ' || to_char(p_to, 'DD/MM/YYYY')); end if;
  return jsonb_build_object('covered', cardinality(huecos) = 0, 'gap_days', gap, 'cargas', cardinality(d), 'primera', d[1], 'ultima', d[cardinality(d)],
    'falta', case when cardinality(huecos) > 0 then 'cargas del Saldo comprobante ' || array_to_string(huecos, ', ') end);
end; $$;

-- Operaciones de FINANCIACIÓN PROPIA OTORGADA al cliente en el período: VENTA con ≥2 cuotas vistas JUNTAS en una misma carga; importe original
-- una vez por operación (idéntico en todas sus cuotas; si difiere → A_VERIFICAR). Pedido: informe de pedidos de la carga diaria (noc_order_invoices).
create function public._com_fin_granted(p_key text, p_from date, p_to date) returns jsonb language sql stable security definer set search_path = public as $$
  with ops as (
    select d.comp_group, max(d.comp) comp, min(d.doc_date) fecha, count(distinct d.doc_date) fechas, count(distinct d.part_key) cuotas,
           count(distinct d.amount) importes, max(d.amount) importe, array_agg(distinct d.due order by d.due) vencimientos,
           bool_or(exists (select 1 from public.com_sc_documents e where e.cuit = d.cuit and e.comp_group = d.comp_group and e.part_key <> d.part_key
                           and e.first_ingest_id <= d.last_ingest_id and d.first_ingest_id <= e.last_ingest_id)) juntas
    from public.com_sc_documents d
    where d.cuit = p_key and coalesce(d.class, '') = 'VENTA' and d.amount > 0
      -- evidencia SOLO de cargas COMPLETAS y válidas: la cuota tiene que haberse visto en al menos una carga OK (si la última falló o quedó en
      -- proceso, se conserva lo visto en las cargas completas anteriores; lo que trajo SOLO una carga inválida no cuenta)
      and exists (select 1 from public.com_ingests i where i.kind = 'SC' and i.status = 'OK' and i.id in (d.first_ingest_id, d.last_ingest_id))
    group by d.comp_group having min(d.doc_date) between p_from and p_to),
  k as (select o.*, (select m[1] || m[2] || '|' || (m[3])::int || '|' || (m[4])::bigint from regexp_match(upper(o.comp), '(FAC|NDP)\s*\[([A-Z])\]\s*0*(\d{1,5})\s*-\s*0*(\d{1,9})') m) key from ops o)
  select coalesce(jsonb_agg(jsonb_build_object('fecha', k.fecha, 'comprobante', k.comp, 'cuotas', k.cuotas, 'vencimientos', to_jsonb(k.vencimientos), 'importe', k.importe,
      'estado', case when k.cuotas < 2 or not k.juntas then 'VENTA_COMUN' when k.importes > 1 or k.fechas > 1 then 'A_VERIFICAR' else 'OTORGADA' end,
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
  select coalesce(jsonb_agg(o), '[]') into verif from jsonb_array_elements(ops) o where o->>'estado' = 'A_VERIFICAR';
  if jsonb_array_length(verif) > 0 then
    return jsonb_build_object('status', 'SIN_DATOS_VERIFICABLES', 'base', 'FINANCIACION_OTORGADA', 'titulo', lbl, 'period', jsonb_build_object('from', m1, 'to', m1e, 'mes', public._com_mes_es(m1)),
      'coverage', cov, 'ops', ops, 'detail', 'Sin datos verificables: el importe original o la fecha de ' || (select string_agg(o->>'comprobante', ', ') from jsonb_array_elements(verif) o)
        || ' no es igual en todas sus cuotas. Revisar el comprobante en Cianbox.', 'last_update', last_sc);
  end if;
  select coalesce(sum((o->>'importe')::numeric), 0), coalesce(jsonb_agg(o order by o->>'fecha', o->>'comprobante'), '[]') into tot, ok_ops from jsonb_array_elements(ops) o where o->>'estado' = 'OTORGADA';
  -- COBERTURA PARCIAL: el importe identificado se muestra SEPARADO de la cobertura y NO se usa como KPI (sin piso ni techo); $0 solo con período cubierto
  if not (cov->>'covered')::boolean then
    return jsonb_build_object('status', 'COBERTURA_PARCIAL', 'base', 'FINANCIACION_OTORGADA', 'titulo', lbl, 'period', jsonb_build_object('from', m1, 'to', m1e, 'mes', public._com_mes_es(m1)),
      'identificado', round(tot, 2), 'ops', ok_ops, 'coverage', cov, 'cargas', carg,
      'resumen', 'Financiación identificada: ' || public._com_ars(tot) || ' · cobertura parcial de ' || public._com_mes_es(m1),
      'detail', 'Financiación identificada: ' || public._com_ars(tot) || ' · cobertura parcial de ' || public._com_mes_es(m1) || '. No es el KPI definitivo: faltan ' || (cov->>'falta') || '.',
      'last_update', last_sc, 'source', 'Carga diaria de Depósito: ventas en cuotas del «Saldo comprobante» y pedidos del «Informe de pedidos»');
  end if;
  -- informativo: aprobaciones del período (NO suman: una aprobación no demuestra el otorgamiento)
  select coalesce(jsonb_agg(jsonb_build_object('numero', r.number, 'estado', r.status, 'pedido', r.order_ref, 'decidida', r.decided_at) order by r.decided_at), '[]') into aprob
  from public.com_requests r where r.client_id = p_client and r.kind = 'FINANCIACION' and r.status in ('APROBADA','APROBADA_MOD')
    and (r.decided_at at time zone 'America/Argentina/Mendoza')::date between m1 and m1e;
  return jsonb_build_object('status', 'OK', 'base', 'FINANCIACION_OTORGADA', 'titulo', lbl, 'period', jsonb_build_object('from', m1, 'to', m1e, 'mes', public._com_mes_es(m1)),
    'amount', round(tot, 2), 'average', round(tot, 2), 'coverage', cov, 'cargas', carg, 'ops', ok_ops,
    'aprobaciones_del_periodo', aprob, 'floor_pct', s.floor_pct, 'ceiling_pct', s.ceiling_pct,
    'floor', round(tot * s.floor_pct / 100, 2), 'ceiling', round(tot * s.ceiling_pct / 100, 2), 'last_update', last_sc, 'computed_at', p_at,
    'source', 'Carga diaria de Depósito: ventas en cuotas del «Saldo comprobante» y pedidos del «Informe de pedidos»', 'scope', 'Financiación propia otorgada en el mes calendario anterior',
    'sources', public._com_kpi_sources(c.cuit, m1, m1e));
end; $function$;
revoke all on function public._com_fin_coverage(date,date), public._com_fin_granted(text,date,date) from public, anon, authenticated;
commit;
