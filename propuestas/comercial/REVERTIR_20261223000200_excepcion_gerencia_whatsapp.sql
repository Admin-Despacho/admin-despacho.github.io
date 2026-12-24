-- REVERSIÓN · AUTORIZACIÓN EXCEPCIONAL DE GERENCIA (20261223000200) · CONSERVA todos los registros
--   · restaura EXACTAMENTE _com_view (copia en com_exc_backup);
--   · quita las funciones com_exc_* y _com_exc_* y el permiso individual de Gerencia (sin funciones, no habilita nada);
--   · NO borra com_exceptions, com_exc_settings, la trazabilidad (com_request_events), el audit_log ni las solicitudes.
--     Las solicitudes aprobadas por excepción SIGUEN aprobadas (decided_as = 'GERENCIA_EXCEPCION' se conserva en la restricción).
-- Se puede volver a instalar después: los datos conservados reaparecen.
set local lock_timeout = '5s';
do $rev$ declare b record; begin
  if to_regclass('public.com_exc_backup') is not null then
    for b in select fn, def from public.com_exc_backup loop execute b.def; end loop;
  end if;
end $rev$;
drop trigger if exists upo_com_exc_guard on public.user_permission_overrides;
drop trigger if exists com_exc_settings_sync on public.com_exc_settings;
delete from public.user_permission_overrides where permission_code = 'com.gerencia_excepcion';
drop function if exists public.com_exc_resolve(uuid, text, text);
drop function if exists public.com_exc_open(uuid);
drop function if exists public.com_exc_request(uuid, int);
drop function if exists public.com_exc_set_whatsapp(uuid, text);
drop function if exists public.com_exc_config();
drop function if exists public._com_exc_view(public.com_requests);
drop function if exists public._com_exc_wa(text);
drop function if exists public._com_exc_is_gerencia();
drop function if exists public._com_exc_gerencia();
drop function if exists public._com_exc_sync_perm();
drop function if exists public._com_exc_perm_guard();
-- se CONSERVAN: com_exc_settings, com_exceptions (con su disparador de inalterabilidad), com_exc_backup, el permiso en «permissions»
-- y la restricción ampliada de decided_as (las solicitudes aprobadas por excepción no se tocan).
