-- REVERSIÓN de 08_regla_cc_supera_factura.sql · deja apply_credit_note y noc_check_publication EXACTAMENTE como en producción del 05/12
-- (huellas md5 de pg_get_functiondef: apply_credit_note f9e32f5a3b0b49c15fe182dae6c2fac1 · noc_check_publication 90cdf4f7c846e79b8efad76ddf784682).
-- No toca reservas, consumos ni notas: las liberaciones hechas por la regla quedan registradas (RESERVA_LIBERADA) y no se rehacen.
begin;
drop function if exists public.noc_review_sheet(text);
drop function public.apply_credit_note(jsonb);
alter function public._apply_credit_note_v07(jsonb) rename to apply_credit_note;
grant execute on function public.apply_credit_note(jsonb) to authenticated, service_role;

create or replace function public.noc_check_publication(p jsonb) returns void
language plpgsql security definer set search_path = '' as $function$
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
end; $function$
;
drop function if exists public._noc_regla_cc_liberar(text);
drop function if exists public._noc_regla_cc(text, text, text);
drop function if exists public._okd_flag(text);
drop table if exists public.okd_feature_flags;
commit;
