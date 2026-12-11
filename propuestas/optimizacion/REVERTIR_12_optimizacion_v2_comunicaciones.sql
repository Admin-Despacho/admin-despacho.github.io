-- REVERSIÓN de 12: deja comm_smtp_tick, okd_my_session y el cron «okd-comunicaciones-despachador» exactamente como estaban con 11.
-- (Para apagar sin revertir: update public.okd_feature_flags set enabled = false where key in ('opt_cron_comm', 'opt_front_egress');)
begin;
do $$ declare t text; s text; c text; begin
  select v into t from public.okd_opt_backup where k = 'v2:fn:comm_smtp_tick';
  select v into s from public.okd_opt_backup where k = 'v2:fn:okd_my_session';
  select v into c from public.okd_opt_backup where k = 'v2:cron:okd-comunicaciones-despachador';
  if t is null or s is null or c is null then raise exception 'Falta el respaldo de 12: no se modificó nada'; end if;
  execute t; execute s;
  perform cron.alter_job((select jobid from cron.job where jobname = 'okd-comunicaciones-despachador'), command := c);
end $$;
drop function if exists public.okd_comm_cron5();
drop function if exists public._okd_comm_pending();
delete from public.okd_feature_flags where key in ('opt_cron_comm', 'opt_front_egress');
drop index if exists public.okd_opt_decision_pend, public.okd_opt_comm_deliv_pend, public.okd_opt_daily_rcpt_pend;
delete from public.okd_opt_backup where k like 'v2:%';
commit;
