-- REVERSIÓN · RECIBOS DIGITALES (20261223000100) · conserva TODOS los registros y adjuntos
--   · apaga el interruptor y cancela (con registro) las alarmas de recibos que estuvieran pendientes;
--   · restaura EXACTAMENTE las funciones del circuito de alarmas que se habían ampliado (copia en rec_backup);
--   · quita las funciones de recibos y las políticas del almacenamiento (los archivos quedan en el depósito privado «rec-files»);
--   · NO borra tablas, recibos, versiones, firmas, movimientos ni correos, y deja activos los disparadores que los protegen.
-- Se puede volver a instalar después: los recibos conservados reaparecen y el interruptor queda APAGADO.
set local lock_timeout = '5s';
do $rev$ declare b record; a record; begin
  if to_regclass('public.rec_settings') is not null then update public.rec_settings set enabled = false, updated_at = now() where id = 'DEFAULT'; end if;
  if to_regclass('public.com_alarms') is not null then
    for a in update public.com_alarms set status = 'CANCELADA', version = version + 1 where sheet_key = 'RECIBO' and status = 'PENDIENTE_ATENCION' returning id loop
      insert into public.com_alarm_events(alarm_id, kind, detail) values (a.id, 'CANCELADA', jsonb_build_object('motivo', 'REVERSION_RECIBOS'));
    end loop;
  end if;
  if to_regclass('public.rec_backup') is not null then
    for b in select fn, def from public.rec_backup loop execute b.def; end loop;
  end if;
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists rec_files_insert on storage.objects';
    execute 'drop policy if exists rec_files_select on storage.objects';
  end if;
end $rev$;
drop function if exists public.rec_config();
drop function if exists public.rec_set_config(jsonb);
drop function if exists public.rec_search_parties(text, text);
drop function if exists public.rec_submit(uuid, int, jsonb, jsonb, text, text, text);
drop function if exists public.rec_resolve(uuid, int, text, text, text, text);
drop function if exists public.rec_register_pdf(uuid, text, text);
drop function if exists public.rec_mail_retry(uuid);
drop function if exists public.rec_list(text, text, text, int, timestamptz);
drop function if exists public.rec_detail(uuid);
drop function if exists public._rec_row(public.rec_receipts);
drop function if exists public._rec_diff(jsonb, jsonb, text, text);
drop function if exists public._rec_file_ok(text, boolean);
drop function if exists public._rec_object_exists(text);
drop function if exists public._rec_branch(uuid, text);
drop function if exists public._rec_validate(jsonb);
drop function if exists public._rec_txt(text, int);
drop function if exists public._rec_email_ok(text);
drop function if exists public._rec_notify(uuid, text, text);
drop function if exists public._rec_ev(uuid, int, text, jsonb);
drop function if exists public._rec_can_see(public.rec_receipts);
drop function if exists public._rec_can_resolve(uuid);
drop function if exists public._rec_is_treasurer(uuid);
drop function if exists public._rec_treasurer();
drop function if exists public._rec_treasurer_problem();
drop function if exists public._rec_admin();
drop function if exists public._rec_fmt(bigint);
drop function if exists public._rec_name(uuid);
drop function if exists public._rec_me();
drop function if exists public._rec_on();
-- se CONSERVAN: rec_settings, rec_receipts, rec_versions, rec_signatures, rec_events, rec_ops, rec_email_jobs, rec_backup, la secuencia de números,
-- los disparadores _rec_immutable / _rec_guard y los permisos rec.create / rec.treasury (sin funciones que los usen no habilitan nada).
