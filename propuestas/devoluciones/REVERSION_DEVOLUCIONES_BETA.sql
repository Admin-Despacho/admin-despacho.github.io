-- REVERSIÓN SEGURA · DEVOLUCIONES (BETA) V2 20261218000200
-- Saca la funcionalidad (funciones, permisos y rol) y restaura _okd_mail_pending, PERO CONSERVA TODOS LOS REGISTROS:
-- casos, productos, firmas, movimientos, correos y destinatarios quedan en sus tablas dev_* (sin acceso desde la app, solo administradores de la base).
-- Para volver a habilitarla alcanza con aplicar de nuevo la migración: no duplica ni borra nada.
-- Se detiene si algún usuario todavía tiene el rol DEVOLUCIONES_MONTECASEROS (cambiarle el rol primero).
do $r$ begin
  if exists (select 1 from public.profiles where role = 'DEVOLUCIONES_MONTECASEROS') then
    raise exception 'Hay usuarios con el rol DEVOLUCIONES_MONTECASEROS: cambiales el rol antes de revertir. No se modificó nada.'; end if;
end $r$;
-- la beta queda apagada (por si se reinstala)
do $o$ begin if to_regclass('public.dev_settings') is not null then update public.dev_settings set enabled = false, updated_at = now() where id = 'DEFAULT'; end if; end $o$;
-- restaurar _okd_mail_pending tal cual estaba (si se había ampliado)
do $b$
declare d text;
begin
  if to_regclass('public.dev_backup') is null then return; end if;
  select def into d from public.dev_backup where k = 'public._okd_mail_pending(text)';
  if d is not null then execute d; end if;
end $b$;
drop function if exists public.dev_control(uuid, int, jsonb), public.dev_receive(uuid, int, jsonb), public.dev_signature_png(uuid), public.dev_list(text, int),
  public.dev_register(jsonb), public.dev_stop_lines(uuid), public.dev_client_email(text), public.dev_catalog(), public.dev_import_lines(uuid, text, jsonb),
  public.dev_set_enabled(boolean), public.dev_config(), public.dev_bcc_save(uuid, text, boolean), public.dev_bcc_delete(uuid), public._dev_admin(),
  public._dev_notify(text, text, text), public._dev_mail_admins(uuid, jsonb), public._dev_mail(uuid, text, text, jsonb),
  public._dev_payload(uuid), public._dev_invoices(text[]), public._dev_sign(uuid, text, jsonb, text, jsonb), public._dev_ev(uuid, text, jsonb), public._dev_name(uuid), public._dev_key(text), public._dev_on();
drop function if exists public._dev_can_see(public.dev_cases);
-- las firmas y los movimientos siguen protegidos contra cambios (_dev_immutable y sus disparadores se conservan)
delete from public.user_permission_overrides where permission_code in ('dev.register', 'dev.receive', 'dev.control', 'dev.view_all', 'dev.manage');
do $mp$ begin
  if to_regclass('public.module_permissions') is not null then delete from public.module_permissions where permission_code like 'dev.%'; end if;
end $mp$;
delete from public.role_permissions where permission_code in ('dev.register', 'dev.receive', 'dev.control', 'dev.view_all', 'dev.manage');
delete from public.permissions where code in ('dev.register', 'dev.receive', 'dev.control', 'dev.view_all', 'dev.manage');
delete from public.role_permissions where role_code = 'DEVOLUCIONES_MONTECASEROS';
delete from public.roles where code = 'DEVOLUCIONES_MONTECASEROS';
