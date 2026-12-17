-- REVERSIÓN de 20261215000100 (horarios y reemplazos de aprobadores). Restaura EXACTAMENTE com_create_request y com_alarm_escalate_due.
-- Las solicitudes quedan con el aprobador que tengan en ese momento (no se mueve nada). El historial se conserva.
-- Para APAGARLO sin revertir: select public.com_hours_set_enabled(false);  (o update public.com_settings set hours_enabled = false where id = 'DEFAULT';)
-- Si también se revierte la alarma del 14/12, revertir PRIMERO esta.
begin;
do $$ declare d text; begin
  if (select count(*) from public.com_hours_backup) <> 2 then raise exception 'Falta el respaldo: no se modificó nada'; end if;
  for d in select def from public.com_hours_backup loop execute d; end loop;
end $$;
drop trigger if exists com_requests_hours_assign on public.com_requests;
drop function if exists public.com_hours_list();
drop function if exists public.com_hours_set(uuid, text, text, text, text, uuid);
drop function if exists public.com_hours_set_enabled(boolean);
drop function if exists public._com_hours_return_due();
drop function if exists public._com_hours_on_insert();
drop function if exists public._com_hours_pick(uuid, timestamptz);
drop function if exists public._com_hours_ok(uuid);
drop function if exists public._com_hours_capable(uuid);
drop function if exists public._com_hours_why(uuid);
drop function if exists public._com_hours_in(uuid, timestamptz);
drop function if exists public._com_hours_day(uuid, timestamptz);
drop index if exists public.com_requests_hours_return;
drop table if exists public.com_approver_hours;
alter table public.com_settings drop column if exists hours_enabled;
delete from public.com_hours_backup;
commit;
-- Las columnas hours_titular / hours_return_at / hours_returned_at de com_requests se CONSERVAN como historial.
