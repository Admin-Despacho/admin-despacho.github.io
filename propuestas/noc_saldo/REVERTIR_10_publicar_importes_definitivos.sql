-- REVERSIÓN de 10 · restaura EXACTAMENTE las definiciones guardadas en noc_definitivos_backup y apaga los interruptores que encendió 10.
begin;
do $$ declare b record; begin
  if (select count(*) from public.noc_definitivos_backup) <> 6 then raise exception 'Falta el respaldo de 10: no se modificó nada'; end if;
  for b in select def from public.noc_definitivos_backup loop execute b.def; end loop;
end $$;
drop function if exists public.noc_publication_amounts(jsonb);
drop function if exists public.route_refresh_models(uuid, jsonb);
update public.okd_feature_flags set enabled = false, updated_at = now(), updated_by = 'REVERTIR_10'
 where key in ('regla_cc_factura', 'tope_cuenta_corriente', 'tope_cuenta_corriente_estricto');
drop table public.noc_definitivos_backup;
commit;
