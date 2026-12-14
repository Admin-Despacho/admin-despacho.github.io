-- REVERSIÓN de 20261214000100 (alarma automática en circuito al llegar una solicitud). Restaura EXACTAMENTE _com_alarm_view y
-- com_alarm_escalate_due. Las alarmas ya creadas quedan como historial y se siguen atendiendo (sin circuito: suenan para todos sus destinatarios).
-- Para APAGARLA sin revertir: update public.com_settings set alarm_new_request = false where id = 'DEFAULT';
begin;
do $$ declare d text; begin
  if (select count(*) from public.com_alarm_v_backup) <> 2 then raise exception 'Falta el respaldo: no se modificó nada'; end if;
  for d in select def from public.com_alarm_v_backup loop execute d; end loop;
end $$;
drop trigger if exists com_requests_alarm_new on public.com_requests;
drop trigger if exists com_requests_alarm_reassign on public.com_requests;
drop function if exists public._com_alarm_new_request();
drop function if exists public._com_alarm_for_request(public.com_requests, text);
drop function if exists public._com_alarm_rotate_due();
drop function if exists public._com_alarm_label_turn(public.com_alarms);
drop function if exists public._com_alarm_chain(public.com_requests);
drop function if exists public._com_alarm_ok(uuid);
drop function if exists public._com_alarm_text(public.com_requests);
drop function if exists public._com_alarm_turn_user(public.com_alarms, timestamptz);
drop function if exists public._com_alarm_turn_index(public.com_alarms, timestamptz);
alter table public.com_settings drop constraint if exists com_settings_alarm_step_chk;
alter table public.com_settings drop column if exists alarm_new_request, drop column if exists alarm_request_step_seconds, drop column if exists alarm_request_chain;
delete from public.com_alarm_v_backup;
commit;
-- Las columnas del circuito en com_alarms (chain, chain_start, chain_step, chain_turn) se CONSERVAN como historial.
