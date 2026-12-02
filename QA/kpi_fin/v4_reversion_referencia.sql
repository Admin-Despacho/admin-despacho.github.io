-- REVERSIÓN V4 · KPI FINANCIACIÓN OTORGADA · restaura EXACTAMENTE _com_kpi_raw de producción (huella 4737f983…) y quita lo agregado
-- (evidencia por carga, disparadores y funciones). No toca clientes, comprobantes, cargas, solicitudes ni la configuración del KPI.
begin;
set local lock_timeout = '5s';
do $r$ declare b record; begin
  if to_regclass('public.com_kpi_fin_backup') is null then raise exception 'NADA_QUE_REVERTIR. No se modificó nada.'; end if;
  for b in select * from public.com_kpi_fin_backup loop execute b.def; end loop;
  for b in select * from public.com_kpi_fin_backup loop if md5(pg_get_functiondef(b.firma::regprocedure)) <> b.md5 then raise exception 'REVERSION_INEXACTA: %', b.firma; end if; end loop;
end $r$;
drop trigger com_sc_dia_ins on public.com_sc_documents;
drop trigger com_sc_dia_upd on public.com_sc_documents;
drop trigger com_sc_dia_lote on public.com_ingest_batches;
drop trigger com_sc_dia_recuperacion on public.com_recovery_progress;
drop function public._com_sc_dia();
drop function public._com_sc_dia_cierre();
drop table public.com_sc_cobertura_dia;
drop trigger com_sc_toque_ins on public.com_sc_documents;
drop trigger com_sc_toque_upd on public.com_sc_documents;
drop trigger com_sc_presencia_lote on public.com_ingest_batches;
drop trigger com_sc_presencia_recuperacion on public.com_recovery_progress;
drop function public._com_sc_toque();
drop function public._com_sc_presencia_cierre();
drop table public.com_sc_presencia;
drop function public._com_fin_granted(text,date,date,timestamptz);
drop function public._com_fin_coverage(date,date,timestamptz);
drop function public._com_mes_es(date);
drop function public._com_ars(numeric);
drop table public.com_kpi_fin_backup;
commit;
