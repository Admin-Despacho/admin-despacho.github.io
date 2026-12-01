-- =====================================================================================================================
-- PROPUESTA · PUBLICAR EN UN CLIC CON PISO EXIGIBLE · NO APLICADA (requiere autorización). Corrección mínima sobre PRODUCCIÓN (30/11/2026).
-- Producción hoy: noc_check_publication VACÍA (contingencia 20261130200450) → el servidor NO controla el piso.
-- Esta migración: (1) piso por pedido con alternativas verificables (DNI con/sin «DNI:», varias facturas una vez cada una, factura del
-- borrador si el índice no la trae, total verificado de la factura, comprobante cancelado, envío confirmado por Despacho); (2) pisos de TODA
-- la hoja en una sola llamada (el Constructor corrige en el mismo clic); (3) noc_check_publication vuelve a controlar DENTRO de la
-- publicación, solo contra pisos calculables (un dato desconocido no bloquea y se informa; nunca se convierte en cero).
-- =====================================================================================================================
begin;
set local lock_timeout = '5s';
do $g$ begin
  if to_regclass('public.noc_un_clic_backup') is not null then raise exception 'YA_APLICADA. No se modificó nada.'; end if;
  if md5(pg_get_functiondef('public.noc_check_publication(jsonb)'::regprocedure)) <> '6c10d9217e34ff2c0b5a5aa9526ed774' then
    raise exception 'BASE_CAMBIADA: noc_check_publication no es la de producción (contingencia 6c10d921…). No se modificó nada.'; end if;
  if md5(pg_get_functiondef('public.noc_order_due(text,text)'::regprocedure)) <> 'f913b3e0f7d6cfc3899212499cb1ffc3' then
    raise exception 'BASE_CAMBIADA: noc_order_due no es la de producción (f913b3e0…). No se modificó nada.'; end if;
end $g$;
create table public.noc_un_clic_backup(firma text primary key, def text not null, md5 text not null, saved_at timestamptz not null default now());
alter table public.noc_un_clic_backup enable row level security;
revoke all on public.noc_un_clic_backup from public, anon, authenticated;
insert into public.noc_un_clic_backup(firma, def, md5) select f, pg_get_functiondef(f::regprocedure), md5(pg_get_functiondef(f::regprocedure)) from unnest(array['public.noc_check_publication(jsonb)']) f;

-- El MISMO documento con y sin el prefijo «DNI:» (sin cruzar por nombre)
create function public._noc_doc_variants(p text) returns text[] language sql immutable as $$
  select array_remove(array[nullif(btrim(p), ''), case when regexp_replace(coalesce(p, ''), '\D', '', 'g') ~ '^\d{7,8}$' then 'DNI:' || regexp_replace(p, '\D', '', 'g') end,
    case when regexp_replace(coalesce(p, ''), '\D', '', 'g') ~ '^\d{7,8}$' then regexp_replace(p, '\D', '', 'g') end], null) $$;

-- PISO de UN pedido. Devuelve {amount, source} o {amount: null, falta}. NUNCA convierte un dato faltante en cero.
create function public._noc_order_floor(p_order text, p_client text, p_sheet text, p_ship boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
-- PISO de UN pedido, calculado POR COMPROBANTE y sumado (cada factura UNA vez; sus cuotas de la última carga completa suman su saldo).
-- Financiación propia: plan ACTIVO del mismo cliente para ESA factura → con «Mercadería cobrada» del pedido, $0 SOLO para esa factura;
-- sin la marca, lo exigible a la fecha (cuotas futuras diferidas, como producción). Las facturas ordinarias conservan su saldo.
-- Sin saldo ni importe verificable: total original del pedido guardado en el borrador (src.mainTotal). VACÍO ≠ CERO: nunca se inventa un monto.
declare ord text := ltrim(btrim(p_order), '0'); vari text[] := public._noc_doc_variants(p_client); draft jsonb; fila jsonb; invs text[]; inv text;
        sc bigint; sc_ok boolean; tot numeric := 0; parte numeric; saldo numeric; diferido numeric; fuente text[] := '{}'; cobrado boolean;
        plan record; conf numeric; sin_verificar text; reason text;
begin
  p_ship := coalesce(p_ship, false);
  select content into draft from public.route_drafts where client_sheet_key = p_sheet and status in ('BORRADOR', 'PUBLICADA') order by (status = 'BORRADOR') desc limit 1;
  select x into fila from jsonb_array_elements(coalesce(draft->'rows', '[]')) x where ltrim(case when p_ship then x->>'shipOrder' else x->>'mainOrder' end, '0') = ord limit 1;
  cobrado := not p_ship and coalesce(fila->>'cobradoMainOrig', fila->>'cobradoMain') = 'Sí';   -- la marca del operario (se conserva aunque el Constructor suba el importe)
  -- facturas del pedido: índice de Pedidos de la carga diaria (cada una UNA vez); si no las trae, las que el borrador ya vinculó
  select coalesce(array_agg(distinct x order by x), '{}') into invs from public.noc_order_invoices i, unnest(i.invoices) x
   where i.import_id = (select max(id) from public.noc_order_imports) and i.order_number = ord;
  if cardinality(invs) = 0 and fila is not null then
    select coalesce(array_agg(distinct d order by d), '{}') into invs from (
      select case when p_ship then fila->>'shipDoc' else fila->>'mainDoc' end d
      union select jsonb_array_elements_text(case when not p_ship and jsonb_typeof(fila->'src'->'mainFacturas') = 'array' then fila->'src'->'mainFacturas' else '[]' end)) z
     where nullif(btrim(d), '') is not null;
  end if;
  select id, status = 'OK' into sc, sc_ok from public.com_ingests where kind = 'SC' order by loaded_at desc nulls last, id desc limit 1;
  if cardinality(invs) > 0 and sc_ok then
    foreach inv in array invs loop
      if exists (select 1 from public.noc_order_invoices i where i.import_id = (select max(id) from public.noc_order_imports) and i.order_number <> ord and inv = any(i.invoices)) then
        sin_verificar := inv;
        exit;
      end if;
      select f.parts, f.source_pending, f.operational_pending into plan from public.financing_plans f
       where f.status = 'ACTIVO' and f.client_key = any(vari) and f.comp_label = inv and (select count(*) from public.financing_plans g where g.status = 'ACTIVO' and g.client_key = any(vari) and g.comp_label = inv) = 1;
      if found and cobrado then fuente := fuente || ('FINANCIACION_PROPIA_MERCADERIA_COBRADA ' || inv); continue; end if;   -- $0 SOLO para esta factura
      parte := null; saldo := null;
      select round(sum(d.last_saldo), 2) into saldo from public.com_sc_documents d
       where d.comp = inv and d.cuit = any(vari) and d.prefix in ('FAC', 'NDP') and d.last_ingest_id = sc having bool_and(d.status is not distinct from 'OK' and d.last_saldo is not null and d.last_saldo >= 0);
      if saldo is not null then
        parte := saldo; fuente := fuente || ('saldo ' || inv);
        if found and jsonb_typeof(plan.parts) = 'array' and plan.source_pending = saldo and plan.operational_pending = saldo then   -- = producción: plan conciliado con el saldo importado
          select coalesce(sum((x->>'s')::numeric), 0) into diferido from jsonb_array_elements(plan.parts) x where (x->>'due')::date > (now() at time zone 'America/Argentina/Mendoza')::date;
          parte := greatest(0, saldo - diferido); fuente := fuente || ('financiación propia: exigible a la fecha ' || inv);
        end if;
      elsif exists (select 1 from public.com_sc_documents d where d.comp = inv and d.cuit = any(vari) and d.prefix in ('FAC', 'NDP') and d.last_ingest_id < sc)
            and not exists (select 1 from public.com_sc_documents d where d.comp = inv and d.cuit = any(vari) and d.last_ingest_id = sc)
            and exists (select 1 from public.com_sc_documents d where d.cuit = any(vari) and d.last_ingest_id = sc) then
        parte := 0; fuente := fuente || ('cancelada ' || inv);   -- figuraba y la última carga completa ya no la trae: PAGO acreditado (no es un dato ausente)
      else
        select round(max(d.amount), 2) into parte from public.com_sc_documents d where d.comp = inv and d.cuit = any(vari) and d.prefix in ('FAC', 'NDP') and d.amount > 0 having count(distinct d.amount) = 1;
        if parte is not null then fuente := fuente || ('total ' || inv); end if;   -- importe original inequívoco (repetido igual en cada cuota)
      end if;
      if parte is null then sin_verificar := inv; exit; end if;
      tot := tot + parte;
    end loop;
    if sin_verificar is null then return jsonb_build_object('amount', tot, 'source', array_to_string(fuente, ' + ')); end if;
    reason := 'saldo o total verificable de la factura ' || sin_verificar;
  end if;
  -- envío: la confirmación VIGENTE de Despacho para ese pedido y esa hoja (una sola vez)
  if p_ship and draft is not null then
    select (rw->'shipConfirm'->>'amount')::numeric into conf from jsonb_array_elements(coalesce(draft->'rows', '[]')) rw
     where ltrim(rw->>'shipOrder', '0') = ord and rw->'shipConfirm'->>'status' in ('CONFIRMED', 'MODIFIED_CONFIRMED') limit 1;
    if conf is not null then return jsonb_build_object('amount', round(conf, 2), 'source', 'ENVIO_CONFIRMADO_DESPACHO'); end if;
  end if;
  -- sin saldo ni factura verificables: el TOTAL ORIGINAL del pedido guardado en el borrador (antes de cualquier nota). VACÍO ≠ CERO.
  if not p_ship and jsonb_typeof(fila->'src'->'mainTotal') = 'number' then
    return jsonb_build_object('amount', round((fila->'src'->>'mainTotal')::numeric, 2), 'source', 'TOTAL_ORIGINAL_DEL_PEDIDO (borrador)'); end if;
  if p_ship and jsonb_typeof(fila->'shipCostOrig') = 'number' then
    return jsonb_build_object('amount', round((fila->>'shipCostOrig')::numeric, 2), 'source', 'ENVIO_ORIGINAL_DEL_PEDIDO (borrador)'); end if;
  return jsonb_build_object('amount', null, 'falta', coalesce(reason, 'saldo, factura y total original del pedido') || case when not coalesce(sc_ok, false) then ' (la última carga del Saldo comprobante no está completa)' else '' end);
end; $$;

-- Pisos de UNA parada (mercadería y envío por separado; cada pedido una vez)
create function public._noc_stop_floor(p_stop jsonb, p_sheet text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
-- Pisos de UNA parada: cada pedido por separado (mercadería y envío). La excepción de financiación propia + «Mercadería cobrada» se verifica
-- POR PEDIDO dentro de _noc_order_floor (plan, cliente, comprobante y marca de SU fila): nunca se extiende a otros pedidos de la parada.
-- El envío se calcula siempre aparte (saldo, confirmación de Despacho o envío original), una sola vez.
declare o text; f jsonb; fm numeric := 0; fs numeric := 0; falta text[] := '{}'; fuentes text[] := '{}';
begin
  for o in select distinct value from jsonb_array_elements_text(coalesce(p_stop->'order_numbers', '[]')) loop
    f := public._noc_order_floor(o, p_stop->>'client_key', p_sheet, coalesce(o = p_stop->>'ship_order', false));   -- sin pedido de envío: false (no NULL)
    if f->>'amount' is null then falta := falta || (o || ': falta ' || (f->>'falta')); continue; end if;
    if coalesce(o = p_stop->>'ship_order', false) then fs := fs + (f->>'amount')::numeric; else fm := fm + (f->>'amount')::numeric; end if;
    fuentes := fuentes || (o || ': ' || (f->>'source'));
  end loop;
  return jsonb_build_object('floor_main', fm, 'floor_ship', fs, 'fuentes', to_jsonb(fuentes), 'desconocidos', to_jsonb(falta));
end; $$;

-- Pisos de TODA la hoja en una sola llamada (el Constructor corrige antes de publicar, en el mismo clic)
create function public.noc_sheet_floors(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare st jsonb; i int := 0; out jsonb := '[]';
begin
  if not public.auth_has_perm('routes.create') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not exists (select 1 from public.route_drafts d where d.client_sheet_key = p->>'sheet_key' and d.status = 'BORRADOR' and public.can_manage_draft_of(d.owner_id)) then
    raise exception 'DRAFT_NOT_FOUND' using errcode = 'P0002'; end if;
  for st in select value from jsonb_array_elements(coalesce(p->'stops', '[]')) loop
    if coalesce(st->>'stop_type', 'PEDIDO') = 'PEDIDO' and jsonb_typeof(st->'order_numbers') = 'array' then
      out := out || jsonb_build_array(jsonb_build_object('i', i) || public._noc_stop_floor(st, p->>'sheet_key')); end if;
    i := i + 1;
  end loop;
  return out;
end; $$;
revoke all on function public._noc_doc_variants(text), public._noc_order_floor(text,text,text,boolean), public._noc_stop_floor(jsonb,text) from public, anon, authenticated;
revoke all on function public.noc_sheet_floors(jsonb) from public, anon; grant execute on function public.noc_sheet_floors(jsonb) to authenticated;

-- Control DENTRO de la publicación (ya enganchado en publish_route, dispatch_external_route y publish_route_revision): solo pisos CALCULABLES
CREATE OR REPLACE FUNCTION public.noc_check_publication(p jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
declare st jsonb; f jsonb;
begin
  for st in select value from jsonb_array_elements(coalesce(p->'stops', '[]')) loop
    if coalesce(st->>'stop_type', 'PEDIDO') <> 'PEDIDO' or jsonb_typeof(st->'order_numbers') is distinct from 'array' then continue; end if;
    f := public._noc_stop_floor(st, p->>'sheet_key');
    if round(coalesce((st->>'merchandise_amount')::numeric, 0) * 100) < round((f->>'floor_main')::numeric * 100)
       or round(coalesce((st->>'shipping_fee')::numeric, 0) * 100) < round((f->>'floor_ship')::numeric * 100) then
      raise exception 'NOC_PISO: pedido % · el saldo exigible es % de mercadería y % de envío.', st->'order_numbers', f->>'floor_main', f->>'floor_ship' using errcode = '23514';
    end if;
  end loop;
  -- Reintento transaccional si el navegador perdió la respuesta al liberar una NOC.
  -- release_credit_note valida el borrador, su propietario y el estado de la reserva.
  if jsonb_typeof(p->'noc_release') = 'array' then
    perform public.release_credit_note(p->>'sheet_key', fp)
    from (select distinct value as fp from jsonb_array_elements_text(p->'noc_release')) notas;
  end if;
end; $function$;
commit;
