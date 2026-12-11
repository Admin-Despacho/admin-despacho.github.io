-- REVERSIÓN INMEDIATA de 11: restaura comm_smtp_tick y el comando del cron de push guardados al aplicar; quita lo agregado.
-- (Para apagar sin revertir: update public.okd_feature_flags set enabled = false where key like 'opt_%';)
begin;
do $$ declare d text; c text; begin
  select v into d from public.okd_opt_backup where k = 'fn:comm_smtp_tick';
  select v into c from public.okd_opt_backup where k = 'cron:okd-push-notificaciones';
  if d is null or c is null then raise exception 'Falta el respaldo de 11: no se modificó nada'; end if;
  execute d;
  perform cron.alter_job((select jobid from cron.job where jobname = 'okd-push-notificaciones'), command := c);
end $$;
drop function if exists public.okd_push_tick();
drop function if exists public._okd_mail_pending(text);
drop function if exists public.okd_my_session();
delete from public.okd_feature_flags where key in ('opt_cron_mail', 'opt_cron_push', 'opt_front_poll');
drop index if exists public.okd_opt_approval_pend, public.okd_opt_customer_pend, public.okd_opt_sheet_pend, public.okd_opt_insp_pend,
  public.okd_opt_service_pend, public.okd_opt_report_pend, public.okd_opt_push_pend;
drop table public.okd_opt_backup;
commit;
