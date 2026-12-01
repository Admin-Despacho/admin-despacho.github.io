-- REVERSIÓN · PUBLICAR EN UN CLIC · restaura EXACTAMENTE noc_check_publication anterior (la contingencia de producción 6c10d921…) y quita lo nuevo.
begin;
do $r$ declare b record; begin
  if to_regclass('public.noc_un_clic_backup') is null then raise exception 'NADA_QUE_REVERTIR. No se modificó nada.'; end if;
  for b in select * from public.noc_un_clic_backup loop execute b.def; end loop;
  for b in select * from public.noc_un_clic_backup loop if md5(pg_get_functiondef(b.firma::regprocedure)) <> b.md5 then raise exception 'REVERSION_INEXACTA: %', b.firma; end if; end loop;
end $r$;
drop function public.noc_sheet_floors(jsonb);
drop function public._noc_stop_floor(jsonb,text);
drop function public._noc_order_floor(text,text,text,boolean);
drop function public._noc_doc_variants(text);
drop table public.noc_un_clic_backup;
commit;
