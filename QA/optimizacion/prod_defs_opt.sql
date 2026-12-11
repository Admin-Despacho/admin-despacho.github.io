-- SOLO PRUEBAS LOCALES · definiciones REALES de producción (leídas el 10/12/2026 de uqwilzzeyfuatlmwzxna) para la prueba de optimización.
-- comm_smtp_tick md5 en producción: 8717d3da39308b82f27154cd6def210f · cron okd-push-notificaciones: comando textual abajo.
-- cron / net / vault: SIMULADOS (se registra cada llamada HTTP que se haría). comm_mail_runtime: SIMULADO como SMTP conectado.
create schema if not exists cron; create schema if not exists net; create schema if not exists tst;
create table if not exists cron.job(jobid serial primary key, jobname text unique, schedule text, command text, active boolean default true);
create or replace function cron.alter_job(job_id bigint, schedule text default null, command text default null, database text default null, username text default null, active boolean default null)
  returns void language sql as $f$ update cron.job set command = coalesce(alter_job.command, cron.job.command), schedule = coalesce(alter_job.schedule, cron.job.schedule) where jobid = job_id $f$;
create table if not exists net.llamadas(id serial, minuto int, url text, body jsonb, headers jsonb);
create table if not exists tst.reloj(t timestamptz not null);
insert into tst.reloj select now() where not exists (select 1 from tst.reloj);
create or replace function tst.now() returns timestamptz language sql stable as $f$ select t from tst.reloj limit 1 $f$;
create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $f$
  insert into net.llamadas(minuto, url, body, headers) values ((extract(hour from tst.now() at time zone 'America/Argentina/Mendoza') * 60 + extract(minute from tst.now()))::int, url, body, headers) returning id $f$;
create or replace function public.comm_mail_runtime() returns jsonb language sql stable as $f$ select jsonb_build_object('provider','SMTP','connected',true,'available_slots',10) $f$;
create table if not exists public.daily_dispatch_control(id text primary key, cutover_day date);
alter table public.approval_email_jobs add column if not exists retry_count int not null default 0;
alter table public.approval_email_jobs add column if not exists error text;
alter table public.customer_email_jobs add column if not exists retry_count int not null default 0;
alter table public.sheet_email_jobs add column if not exists retry_count int not null default 0;
alter table public.vehicle_inspection_email_requests add column if not exists retry_count int not null default 0;
alter table public.vehicle_inspection_email_requests add column if not exists error text;
alter table public.vehicle_service_email_jobs add column if not exists retry_count int not null default 0;
alter table public.report_emails add column if not exists retry_count int not null default 0;
alter table public.push_jobs add column if not exists next_attempt_at timestamptz;
alter table public.push_jobs add column if not exists locked_at timestamptz;
alter table public.notification_settings add column if not exists sheet_email_via text default 'RESEND';
alter table public.notification_settings add column if not exists service_email_enabled boolean default false;
alter table public.notification_settings add column if not exists service_warning_km int default 1000;

-- comm_smtp_tick · PRODUCCIÓN (textual)
CREATE OR REPLACE FUNCTION public.comm_smtp_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE gateway text;commsecret text;othersecret text;action text;root text:='https://uqwilzzeyfuatlmwzxna.supabase.co/functions/v1/';
BEGIN
 IF public.comm_mail_runtime()->>'provider'<>'SMTP' OR NOT coalesce((public.comm_mail_runtime()->>'connected')::boolean,false) THEN RETURN;END IF;
 SELECT decrypted_secret INTO gateway FROM vault.decrypted_secrets WHERE name='okd_push_gateway_jwt';
 SELECT decrypted_secret INTO commsecret FROM vault.decrypted_secrets WHERE name='comm_cron_secret';
 SELECT decrypted_secret INTO othersecret FROM vault.decrypted_secrets WHERE name='okd_cron_secret';
 IF coalesce(gateway,'')='' OR coalesce(commsecret,'')='' OR coalesce(othersecret,'')='' THEN RAISE EXCEPTION 'MAIL_CRON_CONFIGURATION_MISSING';END IF;
 PERFORM net.http_post(url:=root||'comm-dispatcher',headers:=jsonb_build_object('Authorization','Bearer '||gateway,'Content-Type','application/json','x-comm-cron',commsecret,'x-mail-smtp-only','1'),body:='{}'::jsonb,timeout_milliseconds:=140000);
 FOREACH action IN ARRAY ARRAY['send_queued','send_customer_queued','send_sheet_emails','send_inspection_emails','send_service_alerts'] LOOP
  PERFORM net.http_post(url:=root||'internal-approvals',headers:=jsonb_build_object('Authorization','Bearer '||gateway,'Content-Type','application/json','x-cron-secret',othersecret),body:=jsonb_build_object('action',action),timeout_milliseconds:=140000);
 END LOOP;
 PERFORM net.http_post(url:=root||'commercial-reports',headers:=jsonb_build_object('Authorization','Bearer '||gateway,'Content-Type','application/json','x-cron-secret',othersecret),body:='{"action":"drain_corporate"}'::jsonb,timeout_milliseconds:=140000);
 IF extract(minute FROM now())::int%15=0 THEN
  PERFORM net.http_post(url:=root||'commercial-reports',headers:=jsonb_build_object('Authorization','Bearer '||gateway,'Content-Type','application/json','x-cron-secret',othersecret),body:='{"action":"scheduled"}'::jsonb,timeout_milliseconds:=140000);
 END IF;
END;$function$;

-- queue_sheet_emails · PRODUCCIÓN (textual)
CREATE OR REPLACE FUNCTION public.queue_sheet_emails(p_day date)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare s public.notification_settings; n int;
begin
  select * into s from public.notification_settings where id = 'DEFAULT';
  if exists(select 1 from public.daily_dispatch_control where id='DEFAULT' and cutover_day is not null and p_day>=cutover_day) then return 0; end if;
  if not s.sheet_email_enabled then return 0; end if;
  if s.sheet_email_via <> 'RESEND' then return 0; end if;
  if p_day = (now() at time zone 'America/Argentina/Mendoza')::date and to_char(now() at time zone 'America/Argentina/Mendoza', 'HH24:MI') < s.sheet_email_time then return 0; end if;
  insert into public.sheet_email_jobs(route_id, route_version, recipient, idempotency_key)
  select p.route_id, p.route_version, e, p.route_id || '|' || p.route_version || '|' || e
  from public.route_pdfs p cross join unnest(s.sheet_email_recipients) e
  where p.status = 'OK' and (p.generated_at at time zone 'America/Argentina/Mendoza')::date = p_day
    and not exists (select 1 from public.comm_runs r join public.comm_deliveries d on d.run_id = r.id
                     where r.source_key = 'HOJA|' || p.route_id || '|' || p.route_version and lower(d.email) = lower(e)
                       and d.status in ('ENVIADO','PROCESANDO','POR_VERIFICAR'))
  on conflict (idempotency_key) do nothing;
  get diagnostics n = row_count; return n;
end; $function$;

-- cron okd-push-notificaciones · PRODUCCIÓN (comando textual)
insert into cron.job(jobname, schedule, command) values ('okd-push-notificaciones', '* * * * *', $cmd$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'okd_project_url') || '/functions/v1/push-notifications',
    body := '{}'::jsonb, params := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json',
      'authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'okd_push_gateway_jwt'),
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'okd_push_cron_secret')),
    timeout_milliseconds := 10000); $cmd$) on conflict (jobname) do nothing;
