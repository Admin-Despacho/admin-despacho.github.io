-- REVERSIÓN de PRE-APROBACIONES E-CHEQ V2 → vuelve EXACTAMENTE a V1 (funciones respaldadas al aplicar V2).
-- CONSERVA los datos: margen y fecha de corte (columnas de com_settings), «Estado» de los E-CHEQ, CUIT aprobados, cuentas vinculadas y usos.
begin;
do $$ declare k text; d text; begin
  if (select count(*) from public.com_echeq_v2_backup) <> 5 then raise exception 'Falta el respaldo de V1: no se modificó nada'; end if;
  drop function if exists public._com_echeq_states(uuid[]);
  for k, d in select b.k, b.def from public.com_echeq_v2_backup b order by (b.k <> 'public._com_echeq_states(uuid[])') loop execute d; end loop;
end $$;
drop function if exists public.com_echeq_detail(uuid);
drop function if exists public.com_echeq_set_margin(numeric);
drop function if exists public.com_echeq_issuer_set(uuid, text, boolean, text);
drop function if exists public._com_echeq_issuer_ok(uuid, text);
drop function if exists public.com_echeq_link(uuid, text, boolean, text);
drop function if exists public._com_echeq_group(uuid);
drop function if exists public._com_echeq_chain(date[], date);
drop function if exists public._com_echeq_valido(text);
delete from public.com_echeq_v2_backup;
commit;
-- Eliminación TOTAL de los datos de V2 (solo con decisión expresa de Administración):
-- drop table public.com_echeq_links, public.com_echeq_issuers, public.com_echeq_v2_backup; alter table public.com_settings drop column echeq_margin_pct, drop column echeq_v2_cutover;
-- alter table public.com_echeq_receipts drop column estado; alter table public.com_echeq_uses drop column issuer_cuit, drop column avg_60, drop column n_60, drop column max_allowed, drop column margin_pct, drop column period_start;
