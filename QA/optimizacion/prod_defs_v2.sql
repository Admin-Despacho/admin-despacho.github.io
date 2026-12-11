-- SOLO PRUEBAS LOCALES · V2. Tablas que la base local no tiene, con las MISMAS columnas de producción (11/12/2026), y las funciones REALES de
-- producción del informe diario (config, reloj, calendario) y el cron «okd-comunicaciones-despachador» textual.
create table if not exists public.com_decision_mail_outbox(id bigserial primary key, event_id bigint, request_id uuid, recipient_user uuid, recipient text, kind text, event_kind text,
  request_number text, state text not null default 'PENDING', token uuid, attempts int not null default 0, next_at timestamptz not null default now(), claimed_at timestamptz, sent_at timestamptz,
  provider_id text, error_code text, created_at timestamptz default now(), delivery_meta jsonb);
create table if not exists public.daily_dispatch_control(id text primary key, cutover_day date, enabled boolean, max_mime_bytes int, changed_at timestamptz);
alter table public.daily_dispatch_control add column if not exists enabled boolean, add column if not exists max_mime_bytes int, add column if not exists changed_at timestamptz;
create table if not exists public.daily_dispatch_batches(id uuid primary key default gen_random_uuid(), report_day date, cutoff timestamptz, report_time text, recipients text[], state text,
  snapshot jsonb, last_error text, created_at timestamptz default now(), sealed_at timestamptz);
create table if not exists public.daily_dispatch_recipients(id uuid primary key default gen_random_uuid(), batch_id uuid, recipient text, state text, token uuid, claimed_at timestamptz,
  next_at timestamptz default now(), attempts int default 0, sent_at timestamptz, provider_id text, last_error text);
create table if not exists public.ar_holiday_years(year int primary key);
create table if not exists public.ar_national_holidays(day date primary key, name text, kind text, norma text);
alter table public.comm_deliveries add column if not exists retryable boolean default true, add column if not exists next_attempt_at timestamptz, add column if not exists claimed_at timestamptz,
  add column if not exists attempts int default 0;
alter table public.comm_messages add column if not exists schedule jsonb, add column if not exists cursor timestamptz, add column if not exists active_since timestamptz;

CREATE OR REPLACE FUNCTION public.daily_dispatch_config() RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $function$
 select jsonb_build_object('active',c.enabled and c.cutover_day <= (now() at time zone 'America/Argentina/Mendoza')::date and s.sheet_email_enabled,
 'max_mime_bytes',c.max_mime_bytes) from public.daily_dispatch_control c join public.notification_settings s on s.id='DEFAULT' where c.id='DEFAULT'
$function$;
CREATE OR REPLACE FUNCTION public.daily_dispatch_clock() RETURNS timestamp with time zone LANGUAGE plpgsql STABLE SET search_path TO 'public', 'pg_temp' AS $function$
declare v text := current_setting('okd.reloj_simulado', true);
begin
 if coalesce(v,'') <> '' and coalesce((select rolsuper from pg_roles where rolname = current_user), false) then return v::timestamptz; end if;
 return now();
end $function$;
CREATE OR REPLACE FUNCTION public.daily_dispatch_day_status(p_day date) RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $function$
 select case
  when extract(isodow from p_day) = 7 then jsonb_build_object('habil', false, 'motivo', 'DOMINGO', 'cubierto', exists(select 1 from public.ar_holiday_years where year = extract(year from p_day)::int))
  when h.day is not null then jsonb_build_object('habil', false, 'motivo', 'FERIADO_NACIONAL', 'feriado', h.name, 'tipo', h.kind, 'norma', h.norma, 'cubierto', true)
  when not exists(select 1 from public.ar_holiday_years where year = extract(year from p_day)::int) then jsonb_build_object('habil', false, 'motivo', 'SIN_CALENDARIO', 'cubierto', false)
  else jsonb_build_object('habil', true, 'cubierto', true) end
 from (select 1) z left join public.ar_national_holidays h on h.day = p_day;
$function$;
insert into cron.job(jobname, schedule, command) values ('okd-comunicaciones-despachador', '*/5 * * * *',
 $cmd$ select net.http_post(url := 'https://uqwilzzeyfuatlmwzxna.supabase.co/functions/v1/comm-dispatcher', headers := jsonb_build_object('Content-Type','application/json','x-comm-cron',(select decrypted_secret from vault.decrypted_secrets where name='comm_cron_secret')), body := '{}'::jsonb, timeout_milliseconds := 60000); $cmd$)
 on conflict (jobname) do nothing;
