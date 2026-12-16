-- REVERSIÓN de 13 (refacturación): restaura EXACTAMENTE _noc_order_floor y noc_import_orders guardadas por la migración y quita las funciones nuevas.
-- La columna noc_order_invoices.refac se CONSERVA (sin uso; no se borran datos). No toca hojas, entregas ni cobros registrados.
begin;
do $$ declare d text; begin
  if (select count(*) from public.noc_refac_backup) < 2 then raise exception 'Falta el respaldo de 13: no se modificó nada'; end if;
  for d in select def from public.noc_refac_backup loop execute d; end loop;
end $$;
drop function if exists public._noc_refac_floor(text, text[], text[], bigint, jsonb, jsonb);
drop function if exists public._noc_refac_ok(text);
delete from public.noc_refac_backup;
commit;
