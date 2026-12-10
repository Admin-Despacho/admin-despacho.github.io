-- REVERTIR 09 · vuelve noc_sheet_floors a su definición de producción y noc_check_publication a la de la 08 (la 08 se revierte aparte).
begin;
create or replace function public.noc_sheet_floors(p jsonb)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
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
end; $function$;

create or replace function public.noc_check_publication(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare st jsonb; f jsonb;
begin
  perform public._noc_regla_cc_liberar(p->>'sheet_key');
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
end; $$;
drop function if exists public._noc_sheet_floors_cc(jsonb);
drop function if exists public._noc_cc_valida(text, text[], text);
drop function if exists public._noc_docs_pedido(text, jsonb);
drop function if exists public._okd_ars(numeric);
delete from public.okd_feature_flags where key in ('tope_cuenta_corriente', 'tope_cuenta_corriente_estricto');
commit;
