-- =====================================================================================================================
-- REVERSIÓN · CUOTAS A COBRAR (20261216000100) · NO APLICAR sin autorización.
-- Restaura EXACTAMENTE las 6 funciones ampliadas (respaldo com_cuotas_backup), quita el disparador de aprobación, las funciones nuevas
-- y las políticas de Storage. Las alarmas de cobro pendientes se CANCELAN (con su evento). Se CONSERVAN: cuotas, eventos, recibos
-- (tablas y archivos), los eventos CUOTA_* en el historial de cada autorización y las columnas nuevas de configuración (sin uso).
-- No toca solicitudes, aprobaciones, hojas, entregas ni cobros registrados.
-- =====================================================================================================================
begin;
set local lock_timeout = '5s';
do $chk$ begin
  if to_regclass('public.com_cuotas_backup') is null or (select count(*) from public.com_cuotas_backup) <> 6 then raise exception 'NADA_QUE_REVERTIR: falta el respaldo de 20261216000100. No se modificó nada.'; end if;
end $chk$;
-- alarmas de cobro que siguen sonando: terminan (quedan en el historial)
with a as (update public.com_alarms set status = 'CANCELADA', version = version + 1 where cuota_slot is not null and status = 'PENDIENTE_ATENCION' returning id)
insert into public.com_alarm_events(alarm_id, kind, detail) select id, 'CANCELADA', jsonb_build_object('motivo', 'REVERSION_CUOTAS_A_COBRAR') from a;
-- funciones ampliadas: texto EXACTO anterior
do $$ declare d text; begin for d in select def from public.com_cuotas_backup order by firma loop execute d; end loop; end $$;
drop trigger if exists com_requests_cuotas on public.com_requests;
do $st$ begin
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists com_receipts_insert on storage.objects';
    execute 'drop policy if exists com_receipts_select on storage.objects';
    execute $p$create policy com_receipts_select on storage.objects for select to authenticated using (bucket_id = 'com-receipts' and public._com_admin())$p$;   -- los recibos quedan consultables por Administración
  end if;
end $st$;
drop function if exists public.com_cuotas(text, date, date);
drop function if exists public.com_cuota_prorroga(uuid, integer, date, text);
drop function if exists public.com_cuota_cobro(uuid, integer, text, text, bigint, text, numeric, date, text, text, text);
drop function if exists public.com_cuota_deshacer(uuid, integer, text);
drop function if exists public.com_cuota_set_settings(jsonb);
drop function if exists public.com_cuota_report(date, date, uuid);
drop function if exists public._com_cuota_receipt_ok(text, boolean);
drop function if exists public._com_cuota_view(public.com_installments, boolean);
drop function if exists public._com_cuota_due();
drop function if exists public._com_cuota_run(date, text, boolean);
drop function if exists public._com_cuota_sc_paid(uuid);
drop function if exists public._com_cuota_mail(public.com_request_events);
drop function if exists public._com_cuotas_on_status();
drop function if exists public._com_cuotas_create(public.com_requests, date);
drop function if exists public._com_cuota_owner(public.com_requests);
drop function if exists public._com_cuota_can_act(public.com_installments);
drop function if exists public._com_cuota_can_see(public.com_installments);
drop function if exists public._com_cuota_ev(uuid, text, uuid, jsonb);
update public.com_settings set cuota_alarm_enabled = false where id = 'DEFAULT';
drop table public.com_cuotas_backup;
commit;
