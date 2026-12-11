-- 11 · OPTIMIZACIÓN SUPABASE FREE (10/12/2026) · NO APLICADA EN PRODUCCIÓN · reversión: REVERTIR_11_optimizacion_supabase_free.sql
-- Evidencia (producción, últimas 24 h): 113.327 solicitudes a la API, ~85.000 de tareas programadas; 11.859 invocaciones de Edge Functions,
-- todas de pg_cron (internal-approvals 7.087 = 5 acciones por minuto haya o no trabajo; commercial-reports 1.526; push-notifications 1.550;
-- comm-dispatcher 1.694). 4 correos de aprobación y 1 de cliente en ERROR permanente se reintentan CADA MINUTO (30.414 / 23.116 / 7.539 intentos).
--
-- Cambios (todos con interruptor independiente; todos APAGADOS al aplicar; se encienden con ACTIVAR_11_*.sql):
--   opt_cron_mail   · comm_smtp_tick invoca cada acción de correo SOLO si su cola tiene trabajo (consulta liviana e indexada). Las que encolan
--                     por horario (hojas del día, alertas de service) se evalúan igual en SQL. Barrido completo cada 15 min (recuperación).
--                     comm-dispatcher (autorizaciones comerciales, informe diario, Comunicaciones) y el informe programado NO cambian.
--                     Aprobaciones y correos a clientes: sin barrido (su cola es visible completa en SQL): un correo con 10 o más fallas deja de
--                     reintentarse solo (antes: cada minuto, sin límite); queda en ERROR con su motivo y el reintento MANUAL sigue igual.
--   opt_cron_push   · el cron de push invoca la Edge Function SOLO si hay notificaciones por enviar (mismas condiciones que claim_*_push_jobs);
--                     barrido completo cada 15 min. Las alarmas urgentes no se demoran: si hay trabajo se invoca en el mismo minuto, como hoy.
--   opt_front_poll  · (lo lee la app) pestañas ocultas no consultan en segundo plano; al volver se actualiza en el acto; el respaldo de 20 s
--                     de «En vivo» pasa a 120 s mientras Realtime está conectado (si se corta, vuelve a 20 s).
--   okd_my_session  · perfil + transportistas + permisos efectivos en UNA consulta (antes 3). Mismos datos, mismas reglas: la usa la app nueva;
--                     la PWA anterior sigue con las 3 consultas.
create table if not exists public.okd_opt_backup(k text primary key, v text not null, at timestamptz not null default now());
alter table public.okd_opt_backup enable row level security;
revoke all on public.okd_opt_backup from public, anon, authenticated;
insert into public.okd_opt_backup(k, v) values
  ('fn:comm_smtp_tick', pg_get_functiondef('public.comm_smtp_tick()'::regprocedure)),
  ('cron:okd-push-notificaciones', (select command from cron.job where jobname = 'okd-push-notificaciones'))
on conflict (k) do nothing;

do $$ begin
  if (select count(*) from cron.job where jobname = 'okd-push-notificaciones') <> 1 then raise exception 'BASE_CAMBIADA: falta el cron okd-push-notificaciones'; end if;
  if strpos(pg_get_functiondef('public.comm_smtp_tick()'::regprocedure), 'send_service_alerts') = 0 then raise exception 'BASE_CAMBIADA: comm_smtp_tick no es la esperada'; end if;
end $$;

insert into public.okd_feature_flags(key, enabled, note) values
  ('opt_cron_mail', false, '11 · correos: invocar cada acción solo con trabajo pendiente (barrido cada 15 min)'),
  ('opt_cron_push', false, '11 · push: invocar solo con notificaciones pendientes (barrido cada 15 min)'),
  ('opt_front_poll', false, '11 · app: sin consultas de fondo en pestañas ocultas; respaldo En vivo 120 s con Realtime conectado')
on conflict (key) do nothing;

-- índices parciales: las comprobaciones de «hay trabajo» leen solo filas pendientes
create index if not exists okd_opt_approval_pend on public.approval_email_jobs(retry_count) where status::text in ('QUEUED', 'ERROR');
create index if not exists okd_opt_customer_pend on public.customer_email_jobs(retry_count) where status::text in ('QUEUED', 'ERROR');
create index if not exists okd_opt_sheet_pend on public.sheet_email_jobs(retry_count) where status::text in ('QUEUED', 'ERROR');
create index if not exists okd_opt_insp_pend on public.vehicle_inspection_email_requests(retry_count) where status::text in ('PENDIENTE_ENVIO', 'ERROR');
create index if not exists okd_opt_service_pend on public.vehicle_service_email_jobs(retry_count) where status::text in ('QUEUED', 'ERROR');
create index if not exists okd_opt_report_pend on public.report_emails(retry_count) where status::text in ('QUEUED', 'ERROR');
create index if not exists okd_opt_push_pend on public.push_jobs(created_at) where status::text in ('QUEUED', 'ERROR', 'SENDING');

-- ¿la acción tiene trabajo? Mismos filtros que usa cada Edge Function (o un superconjunto: ante la duda, se invoca)
create or replace function public._okd_mail_pending(p_action text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare s record; hoy date := (now() at time zone 'America/Argentina/Mendoza')::date;
begin
  if p_action = 'send_queued' then
    return exists (select 1 from public.approval_email_jobs where status::text = 'QUEUED' or (status::text = 'ERROR' and retry_count < 10));
  elsif p_action = 'send_customer_queued' then
    return exists (select 1 from public.customer_email_jobs where status::text = 'QUEUED' or (status::text = 'ERROR' and retry_count < 10));
  elsif p_action = 'send_sheet_emails' then
    perform public.queue_sheet_emails(hoy);   -- lo mismo que hacía la Edge Function al empezar: encola las hojas del día a partir del horario configurado
    return exists (select 1 from public.sheet_email_jobs where status::text in ('QUEUED', 'ERROR') and retry_count < 5);
  elsif p_action = 'send_inspection_emails' then
    return exists (select 1 from public.vehicle_inspection_email_requests where status::text in ('PENDIENTE_ENVIO', 'ERROR') and retry_count < 5
                    and coalesce(error, '') not like 'GMAIL_INSPECTION_HOLD:%');
  elsif p_action = 'send_service_alerts' then
    select * into s from public.notification_settings where id = 'DEFAULT';
    if not coalesce(s.service_email_enabled, false) then return false; end if;
    return exists (select 1 from public.vehicle_service_email_jobs where status::text in ('QUEUED', 'ERROR') and retry_count < 5)
        or exists (select 1 from public.vehicle_service_status v where v.active and v.km_to_service <= greatest(0, coalesce(s.service_warning_km, 1000)));
  elsif p_action = 'drain_corporate' then
    return exists (select 1 from public.report_emails where status::text in ('QUEUED', 'ERROR') and retry_count < 5);
  end if;
  return true;
end $$;
revoke all on function public._okd_mail_pending(text) from public, anon, authenticated;

-- comm_smtp_tick: MISMA secuencia, mismos encabezados y secretos; cada acción de correo se saltea si no tiene trabajo (con opt_cron_mail)
create or replace function public.comm_smtp_tick() returns void language plpgsql security definer set search_path = '' as $function$
DECLARE gateway text;commsecret text;othersecret text;action text;root text:='https://uqwilzzeyfuatlmwzxna.supabase.co/functions/v1/';
        opt boolean := public._okd_flag('opt_cron_mail'); barrido boolean := extract(minute FROM now())::int % 15 = 0;
BEGIN
 IF public.comm_mail_runtime()->>'provider'<>'SMTP' OR NOT coalesce((public.comm_mail_runtime()->>'connected')::boolean,false) THEN RETURN;END IF;
 SELECT decrypted_secret INTO gateway FROM vault.decrypted_secrets WHERE name='okd_push_gateway_jwt';
 SELECT decrypted_secret INTO commsecret FROM vault.decrypted_secrets WHERE name='comm_cron_secret';
 SELECT decrypted_secret INTO othersecret FROM vault.decrypted_secrets WHERE name='okd_cron_secret';
 IF coalesce(gateway,'')='' OR coalesce(commsecret,'')='' OR coalesce(othersecret,'')='' THEN RAISE EXCEPTION 'MAIL_CRON_CONFIGURATION_MISSING';END IF;
 PERFORM net.http_post(url:=root||'comm-dispatcher',headers:=jsonb_build_object('Authorization','Bearer '||gateway,'Content-Type','application/json','x-comm-cron',commsecret,'x-mail-smtp-only','1'),body:='{}'::jsonb,timeout_milliseconds:=140000);
 FOREACH action IN ARRAY ARRAY['send_queued','send_customer_queued','send_sheet_emails','send_inspection_emails','send_service_alerts'] LOOP
  -- aprobaciones y clientes: su cola se ve COMPLETA en SQL → solo con trabajo (sin barrido: el barrido solo reintentaba correos con 10+ fallas)
  IF opt AND (NOT barrido OR action IN ('send_queued','send_customer_queued')) AND NOT public._okd_mail_pending(action) THEN CONTINUE; END IF;
  PERFORM net.http_post(url:=root||'internal-approvals',headers:=jsonb_build_object('Authorization','Bearer '||gateway,'Content-Type','application/json','x-cron-secret',othersecret),body:=jsonb_build_object('action',action),timeout_milliseconds:=140000);
 END LOOP;
 IF NOT opt OR barrido OR public._okd_mail_pending('drain_corporate') THEN
  PERFORM net.http_post(url:=root||'commercial-reports',headers:=jsonb_build_object('Authorization','Bearer '||gateway,'Content-Type','application/json','x-cron-secret',othersecret),body:='{"action":"drain_corporate"}'::jsonb,timeout_milliseconds:=140000);
 END IF;
 IF extract(minute FROM now())::int%15=0 THEN
  PERFORM net.http_post(url:=root||'commercial-reports',headers:=jsonb_build_object('Authorization','Bearer '||gateway,'Content-Type','application/json','x-cron-secret',othersecret),body:='{"action":"scheduled"}'::jsonb,timeout_milliseconds:=140000);
 END IF;
END;$function$;

-- push: misma llamada que el cron actual; con opt_cron_push solo si hay trabajo (las MISMAS condiciones que claim_push_jobs / claim_com_alarm_push_jobs)
create or replace function public.okd_push_tick() returns void language plpgsql security definer set search_path = '' as $$
begin
  if public._okd_flag('opt_cron_push') and extract(minute from now())::int % 15 <> 0 and not exists (
       select 1 from public.push_jobs j where j.status::text = 'QUEUED'
          or (j.status::text = 'ERROR' and j.attempt_count < 5 and coalesce(j.next_attempt_at, now()) <= now())
          or (j.status::text = 'SENDING' and j.locked_at < now() - interval '10 minutes')) then
    return;
  end if;
  perform net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'okd_project_url') || '/functions/v1/push-notifications',
    body := '{}'::jsonb, params := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json',
      'authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'okd_push_gateway_jwt'),
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'okd_push_cron_secret')),
    timeout_milliseconds := 10000);
end $$;
revoke all on function public.okd_push_tick() from public, anon, authenticated;
select cron.alter_job((select jobid from cron.job where jobname = 'okd-push-notificaciones'), command := 'select public.okd_push_tick();');

-- sesión en UNA consulta: lo mismo que perfil (RLS: el propio) + user_carriers (el propio) + user_effective_permissions(auth.uid())
create or replace function public.okd_my_session() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u uuid := auth.uid(); p jsonb;
begin
  if u is null then return null; end if;
  select to_jsonb(x) into p from public.profiles x where x.id = u;
  if p is null then return jsonb_build_object('profile', null); end if;
  return jsonb_build_object('profile', p,
    'carriers', coalesce((select jsonb_agg(c.carrier_id) from public.user_carriers c where c.user_id = u), '[]'::jsonb),
    'permissions', to_jsonb(public.user_effective_permissions(u)),
    'opt', jsonb_build_object('front_poll', public._okd_flag('opt_front_poll')));
end $$;
revoke all on function public.okd_my_session() from public, anon; grant execute on function public.okd_my_session() to authenticated;
