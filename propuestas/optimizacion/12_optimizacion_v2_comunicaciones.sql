-- 12 · OPTIMIZACIÓN V2 · comm-dispatcher y tráfico de salida (11/12/2026) · requiere 11 · NO APLICADA · reversión: REVERTIR_12_optimizacion_v2_comunicaciones.sql
-- Evidencia (producción, 24 h al 11/12): comm-dispatcher se invoca 1.440 veces por día desde comm_smtp_tick (≈ 15 solicitudes a la API cada vez:
-- runtime, credenciales, comunicados, colaboradores, cursor, cupo, registro…) aunque no haya nada que enviar; el cron «okd-comunicaciones-despachador»
-- (cada 5 min) recibe SIEMPRE 401 en la puerta de las Edge Functions (no envía Authorization): 288 invocaciones diarias que no hacen nada.
-- La app del chofer descarga TODAS sus hojas con sheet_snapshot (≈127 kB por hoja: modelos de PDF/Excel/pantalla que esa pantalla no usa):
-- el chofer con más hojas baja 16 MB por actualización (sin el snapshot: 443 kB).
--
-- Interruptores (APAGADOS al aplicar; ACTIVAR_12_por_modulo.sql):
--   opt_cron_comm    · comm_smtp_tick invoca comm-dispatcher SOLO si hay trabajo, en el MISMO minuto: decisiones comerciales pendientes
--                      (urgentes), entregas de Comunicaciones pendientes/reintentos/interrumpidas, un comunicado activo cuya hora es la actual,
--                      hojas por Gmail para encolar, informe diario (corte alcanzado, lote esperando PDF o listo, destinatarios pendientes;
--                      domingos y feriados: nada). Barrido completo cada 5 min (recuperación). Cron de 5 min: con SMTP conectado no se invoca; con otro proveedor se invoca CON autenticación (se corrige el 401).
--   opt_front_egress · (lo lee la app) la lista de hojas del chofer y del visor se pide SIN sheet_snapshot (no lo usan); todo lo demás igual.
create table if not exists public.okd_opt_backup(k text primary key, v text not null, at timestamptz not null default now());
insert into public.okd_opt_backup(k, v) values
  ('v2:fn:comm_smtp_tick', pg_get_functiondef('public.comm_smtp_tick()'::regprocedure)),
  ('v2:fn:okd_my_session', pg_get_functiondef('public.okd_my_session()'::regprocedure)),
  ('v2:cron:okd-comunicaciones-despachador', (select command from cron.job where jobname = 'okd-comunicaciones-despachador'))
on conflict (k) do nothing;

do $$ begin
  if to_regprocedure('public._okd_mail_pending(text)') is null then raise exception 'FALTA_11: aplicar primero 11_optimizacion_supabase_free.sql'; end if;
  if (select count(*) from cron.job where jobname = 'okd-comunicaciones-despachador') <> 1 then raise exception 'BASE_CAMBIADA: falta el cron okd-comunicaciones-despachador'; end if;
  if strpos(pg_get_functiondef('public.comm_smtp_tick()'::regprocedure), '''x-mail-smtp-only'',''1''') = 0 then raise exception 'BASE_CAMBIADA: comm_smtp_tick no es la de 11'; end if;
end $$;

insert into public.okd_feature_flags(key, enabled, note) values
  ('opt_cron_comm', false, '12 · comm-dispatcher solo con trabajo (mismo minuto) + barrido cada 5 min; cron de 5 min autenticado solo si el proveedor no es SMTP conectado'),
  ('opt_front_egress', false, '12 · app: lista de hojas del chofer/visor sin sheet_snapshot')
on conflict (key) do nothing;

create index if not exists okd_opt_decision_pend on public.com_decision_mail_outbox(next_at) where state in ('PENDING', 'ERROR', 'PROCESSING');
create index if not exists okd_opt_comm_deliv_pend on public.comm_deliveries(next_attempt_at) where status in ('PENDIENTE', 'ERROR', 'PROCESANDO');
create index if not exists okd_opt_daily_rcpt_pend on public.daily_dispatch_recipients(next_at) where state in ('PENDING', 'PROCESSING');

-- ¿comm-dispatcher tiene trabajo? Mismas condiciones que sus tres etapas (o un superconjunto: ante la duda, se invoca)
create or replace function public._okd_comm_pending() returns boolean language plpgsql security definer set search_path = '' as $$
declare ahora timestamptz := now(); hhmi text := to_char(now() at time zone 'America/Argentina/Mendoza', 'HH24:MI'); s record; clk timestamptz; d date;
begin
  -- 1) autorizaciones comerciales: mismas condiciones que comm_decision_mail_claim_next (incluye la recuperación de una toma interrumpida)
  if exists (select 1 from public.com_decision_mail_outbox where (state in ('PENDING', 'ERROR') and attempts < 4 and next_at <= ahora)
                                                            or (state = 'PROCESSING' and claimed_at < ahora - interval '2 minutes')) then return true; end if;
  -- 2) Comunicaciones: entregas a enviar / reintentar / interrumpidas (comm_claim)
  if exists (select 1 from public.comm_deliveries where status = 'PENDIENTE' or (status = 'ERROR' and retryable and attempts < 4 and next_attempt_at <= ahora)
                                                    or (status = 'PROCESANDO' and claimed_at < ahora - interval '10 minutes')) then return true; end if;
  --    comunicados programados: todas las ocurrencias son «a las HH:MM» (hora de Argentina) → se invoca en ese minuto
  if exists (select 1 from public.comm_messages m where m.status = 'ACTIVO' and m.schedule->>'time' = hhmi) then return true; end if;
  select * into s from public.notification_settings where id = 'DEFAULT';
  --    hojas por Gmail: el mismo encolado que hace el despachador al empezar
  if coalesce(s.sheet_email_enabled, false) and s.sheet_email_via = 'GMAIL' and public.comm_enqueue_sheet_pdfs(ahora) > 0 then return true; end if;
  -- 3) informe diario (mismo reloj y calendario que daily_dispatch_prepare / claim; domingos y feriados: nada)
  if coalesce((public.daily_dispatch_config()->>'active')::boolean, false) then
    clk := public.daily_dispatch_clock(); d := (clk at time zone 'America/Argentina/Mendoza')::date;
    if coalesce((public.daily_dispatch_day_status(d)->>'habil')::boolean, true) then
      if exists (select 1 from public.daily_dispatch_batches where state in ('WAIT_PDF', 'READY')) then return true; end if;
      if not exists (select 1 from public.daily_dispatch_batches where report_day = d)
         and clk >= ((d::text || ' ' || s.sheet_email_time)::timestamp at time zone 'America/Argentina/Mendoza') then return true; end if;
      if exists (select 1 from public.daily_dispatch_recipients q join public.daily_dispatch_batches b on b.id = q.batch_id
                  where b.state = 'SEALED' and ((q.state = 'PENDING' and q.next_at <= clk) or (q.state = 'PROCESSING' and q.claimed_at < clk - interval '10 minutes'))) then return true; end if;
    end if;
  end if;
  return false;
end $$;
revoke all on function public._okd_comm_pending() from public, anon, authenticated;

-- comm_smtp_tick (= 11) con la llamada a comm-dispatcher condicionada por opt_cron_comm
do $install$ declare f text; begin
  f := pg_get_functiondef('public.comm_smtp_tick()'::regprocedure);
  f := replace(f, ' PERFORM net.http_post(url:=root||''comm-dispatcher''',
    ' IF NOT public._okd_flag(''opt_cron_comm'') OR extract(minute FROM now())::int % 5 = 0 OR public._okd_comm_pending() THEN   -- 12: solo con trabajo; barrido cada 5 min' || chr(10) ||
    ' PERFORM net.http_post(url:=root||''comm-dispatcher''');
  f := replace(f, '''x-mail-smtp-only'',''1''),body:=''{}''::jsonb,timeout_milliseconds:=140000);',
                  '''x-mail-smtp-only'',''1''),body:=''{}''::jsonb,timeout_milliseconds:=140000);' || chr(10) || ' END IF;');
  if strpos(f, '_okd_comm_pending') = 0 or strpos(f, ' END IF;') = 0 then raise exception 'NO_SE_PUDO_CONDICIONAR comm_smtp_tick'; end if;
  execute f;
end $install$;

-- cron «okd-comunicaciones-despachador» (cada 5 min). Hoy recibe 401 (no envía Authorization). NO es redundante: comm_smtp_tick solo actúa con el
-- proveedor SMTP CONECTADO; con Gmail (u otro proveedor) o con SMTP desconectado, este cron es el ÚNICO que invoca comm-dispatcher.
--   · interruptor APAGADO  → su comando ORIGINAL, sin ningún cambio.
--   · interruptor ENCENDIDO y SMTP conectado → no se invoca (la tarea de cada minuto ya cubre todo; invocarlo duplicaría trabajo, no correos).
--   · interruptor ENCENDIDO y otro proveedor / SMTP desconectado → se invoca cada 5 min CON la autenticación correcta (misma credencial y
--     encabezados que usa comm_smtp_tick, sin x-mail-smtp-only): se RECUPERA la función que el 401 tenía rota.
create or replace function public.okd_comm_cron5() returns void language plpgsql security definer set search_path = '' as $$
declare c text; rt jsonb; gateway text; commsecret text;
begin
  if not public._okd_flag('opt_cron_comm') then
    select v into c from public.okd_opt_backup where k = 'v2:cron:okd-comunicaciones-despachador';
    execute c; return;
  end if;
  rt := public.comm_mail_runtime();
  if rt->>'provider' = 'SMTP' and coalesce((rt->>'connected')::boolean, false) then return; end if;
  select decrypted_secret into gateway from vault.decrypted_secrets where name = 'okd_push_gateway_jwt';
  select decrypted_secret into commsecret from vault.decrypted_secrets where name = 'comm_cron_secret';
  if coalesce(gateway, '') = '' or coalesce(commsecret, '') = '' then raise exception 'MAIL_CRON_CONFIGURATION_MISSING'; end if;
  perform net.http_post(url := 'https://uqwilzzeyfuatlmwzxna.supabase.co/functions/v1/comm-dispatcher',
    headers := jsonb_build_object('Authorization', 'Bearer ' || gateway, 'Content-Type', 'application/json', 'x-comm-cron', commsecret),
    body := '{}'::jsonb, timeout_milliseconds := 60000);
end $$;
revoke all on function public.okd_comm_cron5() from public, anon, authenticated;
select cron.alter_job((select jobid from cron.job where jobname = 'okd-comunicaciones-despachador'), command := 'select public.okd_comm_cron5();');

-- la app recibe también el interruptor de tráfico de salida (mismos datos de sesión que 11)
create or replace function public.okd_my_session() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u uuid := auth.uid(); p jsonb;
begin
  if u is null then return null; end if;
  select to_jsonb(x) into p from public.profiles x where x.id = u;
  if p is null then return jsonb_build_object('profile', null); end if;
  return jsonb_build_object('profile', p,
    'carriers', coalesce((select jsonb_agg(c.carrier_id) from public.user_carriers c where c.user_id = u), '[]'::jsonb),
    'permissions', to_jsonb(public.user_effective_permissions(u)),
    'opt', jsonb_build_object('front_poll', public._okd_flag('opt_front_poll'), 'front_egress', public._okd_flag('opt_front_egress')));
end $$;
revoke all on function public.okd_my_session() from public, anon; grant execute on function public.okd_my_session() to authenticated;
