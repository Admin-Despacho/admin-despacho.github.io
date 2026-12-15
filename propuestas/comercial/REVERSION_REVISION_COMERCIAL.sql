-- REVERSIÓN de 20261215000600 (revisión comercial previa a Administración). Conserva historial, solicitudes y decisiones.
-- Para DESACTIVARLA sin revertir: Panel General → Revisión comercial → apagar el interruptor (o:
--   select public.com_review_set_config('{"enabled": false}'::jsonb);  con sesión de Administrador General).
-- Orden: 1) las pendientes de revisión pasan a Administración (circuito vigente) y las devueltas por el revisor quedan DEVUELTAS
--        (el comercial las acepta o las retira como siempre); 2) se restauran EXACTAMENTE las funciones ampliadas; 3) se quitan las nuevas.
-- Rol «Encargado comercial»: se CONSERVA el rol (sus usuarios siguen enviando autorizaciones como Comercial); la consulta total y la revisión
--   dejan de funcionar porque las funciones vuelven exactamente a su versión anterior.
-- Se CONSERVAN: columnas de revisión, eventos del historial, estados y la marca «REVISOR_COMERCIAL» de los rechazos ya decididos.
begin;
do $$ declare q public.com_requests; n int := 0; d text; begin
  if (select count(*) from public.com_review_backup) < 8 then raise exception 'Falta el respaldo: no se modificó nada'; end if;
  update public.com_settings set review_enabled = false where id = 'DEFAULT';
  n := public._com_review_derive('OMITIDA_DESACTIVADA', 'Revisión comercial desactivada (reversión)');
  for q in select * from public.com_requests where status = 'DEVUELTA_REVISION' for update loop
    update public.com_requests set status = 'DEVUELTA', version = version + 1, updated_at = now() where id = q.id;
    perform public._com_event(q.id, 'REVISION_DEVUELTA_CONVERTIDA', 'Revisión comercial desactivada: la devolución queda en el circuito anterior', null, null);
  end loop;
  for d in select def from public.com_review_backup loop execute d; end loop;
  raise notice 'Pendientes derivadas a Administración: %', n;
end $$;
drop trigger if exists com_requests_a_review on public.com_requests;
drop trigger if exists com_requests_a_review_close on public.com_requests;
drop function if exists public.com_review_decide(uuid, int, text, text);
drop function if exists public.com_review_resubmit(uuid, int, jsonb, text, text);
drop function if exists public.com_review_takeover(uuid, int, text);
drop function if exists public.com_review_config();
drop function if exists public.com_review_set_config(jsonb);
drop function if exists public.com_inbox(text, int, int);
drop function if exists public._com_review_mail(public.com_request_events);
drop function if exists public._com_mail_principal_perm(uuid, text);
drop function if exists public._com_review_absence_due();
drop function if exists public._com_review_derive(text, text);
drop function if exists public._com_review_to_admin(uuid, text, text, text);
drop function if exists public._com_review_after_create(public.com_requests);
drop function if exists public._com_review_alarm_start(public.com_requests);
drop function if exists public._com_review_on_insert();
drop function if exists public._com_review_route(public.com_requests);
drop function if exists public._com_review_name();
drop function if exists public._com_review_absent();
drop function if exists public._com_can_review(uuid);
drop function if exists public._com_viewer();
drop function if exists public._com_is_reviewer(uuid);
drop index if exists public.com_requests_review_open;
alter table public.com_settings drop column if exists review_enabled, drop column if exists review_user, drop column if exists review_absent, drop column if exists review_absent_from,
  drop column if exists review_absent_to, drop column if exists review_absent_reason, drop column if exists review_updated_by, drop column if exists review_updated_at;
delete from public.com_review_backup;
commit;
