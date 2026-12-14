-- =====================================================================================================================
-- AUTORIZACIONES COMERCIALES · ALARMA AUTOMÁTICA EN CIRCUITO AL LLEGAR UNA SOLICITUD (14/12/2026) · después de 20261204000100 · NO APLICADA
-- Aprobado por Administración (14/12/2026):
--   1) Apenas Comercial envía una solicitud suena para el TITULAR (aprobador asignado según el canal; si falta o no está activo, el respaldo).
--   2) Si no la atiende en 1 minuto, pasa a Gabriela; luego a Wilfredo (según corresponda). Suena para UNA persona a la vez.
--   3) Si nadie atiende, el circuito VUELVE A EMPEZAR por el titular. Sigue hasta que alguien la atiende o la solicitud se resuelve.
--   Orden del circuito = titular → com_settings.alarm_request_chain (Gabriela → Wilfredo), sin repetir.
--   Minuto por persona: com_settings.alarm_request_step_seconds (60). Interruptor: com_settings.alarm_new_request.
-- Es la MISMA alarma de hoy (com_alarms): sonido, campana, push, ATENDER e historial. Atender la apaga para todos (com_alarm_attend sin cambios);
-- resolver la solicitud la cierra (disparador del 04/12 sin cambios). Si cambia el aprobador asignado mientras está pendiente, el circuito
-- vuelve a empezar por el nuevo titular. NUNCA bloquea la solicitud: si la alarma falla, la solicitud se guarda y el error queda en audit_log.
-- Cambios sobre funciones existentes (respaldadas; reversión exacta): _com_alarm_view → «suena» solo para quien tiene el turno;
-- com_alarm_escalate_due (la tarea por minuto que YA existe) → avanza el turno y avisa (campana + push) al siguiente.
-- Sin pg_cron nuevo, sin Edge Functions, sin consultas nuevas desde la app. Reversión: REVERSION_ALARMA_NUEVA_SOLICITUD.sql
-- =====================================================================================================================
begin;
set local lock_timeout = '5s';
do $guard$ begin
  if to_regprocedure('public._com_alarm_close_on_resolution()') is null then raise exception 'FALTA_20261204000100: la alarma desde comercial (04/12) no está aplicada. No se modificó nada.'; end if;
  if to_regprocedure('public._com_alarm_new_request()') is not null then raise exception 'YA_APLICADA. No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public._com_alarm_view(public.com_alarms,uuid)'::regprocedure),
            '''ring'', a.status = ''PENDIENTE_ATENCION'' and (p_me = a.initial_user or p_me = any(a.escalated_to)) and public.user_has_perm(p_me, ''com.approve''),') = 0
     or strpos(pg_get_functiondef('public.com_alarm_escalate_due()'::regprocedure), 'begin
  for a in select * from public.com_alarms where status = ''PENDIENTE_ATENCION'' and escalated_at is null') = 0 then
    raise exception 'BASE_CAMBIADA: _com_alarm_view o com_alarm_escalate_due no son las esperadas. No se modificó nada.'; end if;
end $guard$;

create table if not exists public.com_alarm_v_backup(k text primary key, def text not null, at timestamptz not null default now());
alter table public.com_alarm_v_backup enable row level security; revoke all on public.com_alarm_v_backup from public, anon, authenticated;
insert into public.com_alarm_v_backup(k, def) values
  ('_com_alarm_view', pg_get_functiondef('public._com_alarm_view(public.com_alarms,uuid)'::regprocedure)),
  ('com_alarm_escalate_due', pg_get_functiondef('public.com_alarm_escalate_due()'::regprocedure)) on conflict (k) do nothing;

alter table public.com_settings add column if not exists alarm_new_request boolean not null default true,
  add column if not exists alarm_request_step_seconds int not null default 60,
  add column if not exists alarm_request_chain uuid[] not null default '{}';
-- Definir okd.alarm_chain en esta transacción con los dos perfiles aprobados, en orden.
do $config$
declare recipients uuid[] := current_setting('okd.alarm_chain')::uuid[];
begin
  if cardinality(recipients) <> 2 or (select count(*) from public.profiles where id = any(recipients)) <> 2 then
    raise exception 'Verificar destinatarios del circuito';
  end if;
  update public.com_settings set alarm_request_chain = recipients where id = 'DEFAULT';
  if not found then raise exception 'Falta configuración comercial'; end if;
end $config$;
alter table public.com_settings drop constraint if exists com_settings_alarm_step_chk;
alter table public.com_settings add constraint com_settings_alarm_step_chk check (alarm_request_step_seconds between 30 and 600);
-- historial: dos tipos de evento nuevos (TURNO, CIRCUITO_REINICIADO); se conservan todos los existentes
do $ev$ declare cn text; d text; begin
  select c.conname, pg_get_constraintdef(c.oid) into cn, d from pg_constraint c where c.conrelid = 'public.com_alarm_events'::regclass and c.contype = 'c' and pg_get_constraintdef(c.oid) like '%kind%CREADA%';
  if cn is null then raise exception 'BASE_CAMBIADA: no se encontró la restricción de tipos de evento'; end if;
  if strpos(d, '''TURNO''') = 0 then
    execute format('alter table public.com_alarm_events drop constraint %I', cn);
    execute format('alter table public.com_alarm_events add constraint %I check (kind = any (array[''TURNO'', ''CIRCUITO_REINICIADO'']) or %s)', cn, substr(d, 7));
  end if;
end $ev$;
-- circuito de la alarma (solo las alarmas automáticas lo tienen; las demás siguen igual)
alter table public.com_alarms add column if not exists chain uuid[], add column if not exists chain_start timestamptz,
  add column if not exists chain_step int, add column if not exists chain_turn int not null default 0;

-- a quién le toca AHORA (cálculo puro: sin escrituras)
create or replace function public._com_alarm_turn_index(a public.com_alarms, p_at timestamptz) returns int language sql stable as $f$
  select floor(greatest(extract(epoch from p_at - a.chain_start), 0) / a.chain_step)::int $f$;
create or replace function public._com_alarm_turn_user(a public.com_alarms, p_at timestamptz) returns uuid language sql stable as $f$
  select case when a.chain is null or cardinality(a.chain) = 0 then null
              else a.chain[(public._com_alarm_turn_index(a, p_at) % cardinality(a.chain)) + 1] end $f$;
create or replace function public._com_alarm_label_turn(a public.com_alarms) returns text language sql stable security definer set search_path to 'public' as $f$
  select public._com_label(public._com_alarm_turn_user(a, now())) $f$;
revoke all on function public._com_alarm_label_turn(public.com_alarms) from public, anon, authenticated;

-- orden del circuito: titular → com_settings.alarm_request_chain (Gabriela, Wilfredo). Solo personas ACTIVAS con permiso actual de aprobar, sin repetir.
create or replace function public._com_alarm_ok(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select u is not null and exists (select 1 from public.profiles p where p.id = u and p.status = 'ACTIVO') and public.user_has_perm(u, 'com.approve') $f$;
revoke all on function public._com_alarm_ok(uuid) from public, anon, authenticated;
create or replace function public._com_alarm_chain(q public.com_requests) returns uuid[] language sql stable security definer set search_path to 'public' as $f$
  with s as (select coalesce(alarm_request_chain, '{}') ch from public.com_settings where id = 'DEFAULT'),
  c(u, o) as (
    select q.assigned_approver_id, 0::bigint
    union all select x, n from s, unnest(s.ch) with ordinality e(x, n))
  select coalesce(array_agg(u order by o), '{}') from (select distinct on (u) u, o from c where public._com_alarm_ok(u) order by u, o) z $f$;
revoke all on function public._com_alarm_chain(public.com_requests) from public, anon, authenticated;

create or replace function public._com_alarm_text(q public.com_requests) returns text language sql stable as $f$
  select 'Autorización ' || q.number || ' · ' || case q.kind when 'ECHEQ' then 'Aceptación de E-CHEQ' else 'Financiación propia' end || coalesce(' · ' || (q.client_snapshot->>'razon_social'), '')
         || coalesce(' · $ ' || to_char((q.current_terms->>'amount')::numeric, 'FM999G999G999D00'), '') || ' · tocá para ATENDER' $f$;

-- crea (o reinicia) el circuito de una solicitud PENDIENTE y avisa al primero
create or replace function public._com_alarm_for_request(q public.com_requests, p_motivo text) returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare a public.com_alarms; ch uuid[]; stp int; titulo text := case when p_motivo = 'REASIGNADA' then 'SOLICITUD COMERCIAL REASIGNADA' else 'NUEVA SOLICITUD COMERCIAL' end;
begin
  select coalesce(s.alarm_request_step_seconds, 60) into stp from public.com_settings s where s.id = 'DEFAULT' and s.alarm_new_request;
  if q.status <> 'PENDIENTE' or stp is null then return null; end if;
  ch := public._com_alarm_chain(q);
  if cardinality(ch) = 0 then
    insert into public.audit_log(actor_id, action, target_type, target_id, after) values (q.requested_by, 'COM_ALARMA_NUEVA_SIN_DESTINATARIOS', 'com_request', q.id::text, jsonb_build_object('solicitud', q.number));
    return null; end if;
  perform pg_advisory_xact_lock(hashtext('com_alarm_req:' || q.id::text));   -- el MISMO cerrojo que Despacho, Comercial y REVISAR
  select * into a from public.com_alarms where status = 'PENDIENTE_ATENCION' and request_id = q.id order by raised_at limit 1 for update;
  if found then
    -- ya hay una alarma activa (urgencia pedida antes o reasignación): el circuito (re)empieza AHORA por el titular
    update public.com_alarms set chain = ch, chain_start = now(), chain_step = stp, chain_turn = 0, initial_user = ch[1], escalated_to = ch[2:],
           escalated_at = coalesce(escalated_at, now()), version = version + 1 where id = a.id returning * into a;
    insert into public.com_alarm_events(alarm_id, kind, actor_id, recipient_id, detail) values (a.id, 'CIRCUITO_REINICIADO', q.requested_by, ch[1],
      jsonb_build_object('motivo', p_motivo, 'circuito', to_jsonb(ch), 'segundos_por_persona', stp));
  else
    insert into public.com_alarms(order_ref, sheet_key, route_id, request_id, branch, client_name, client_cuit, client_source, reason, raised_by, initial_user,
                                  escalate_at, escalated_at, escalated_to, chain, chain_start, chain_step, chain_turn, op_id)
    values (q.number, 'AUTORIZACION', null, q.id, coalesce(q.branch, q.cartera_label), q.client_snapshot->>'razon_social', q.client_snapshot->>'cuit', 'SOLICITUD_COMERCIAL',
            case when p_motivo = 'REASIGNADA' then 'Solicitud reasignada: revisarla y aprobarla o rechazarla.' else 'Nueva solicitud comercial: revisarla y aprobarla o rechazarla.' end,
            q.requested_by, ch[1], now(), now(), ch[2:], ch, now(), stp, 0,
            'AUTO:' || p_motivo || ':' || q.id::text || ':' || extract(epoch from clock_timestamp())::text)
    returning * into a;
    insert into public.com_alarm_events(alarm_id, kind, actor_id, detail) values (a.id, 'CREADA', q.requested_by,
      jsonb_build_object('origen', p_motivo, 'solicitud', q.number, 'automatica', true, 'circuito', to_jsonb(ch), 'segundos_por_persona', stp));
  end if;
  perform public._com_alarm_notify(a, ch[1], 'COM_ALARMA', titulo, public._com_alarm_text(q), q.requested_by);
  return a.id;
end $function$;
revoke all on function public._com_alarm_for_request(public.com_requests, text) from public, anon, authenticated;

-- avance del turno: lo ejecuta la tarea por minuto que YA existe (com_alarm_escalate_due) y cada consulta de alarmas. Avisa al que le toca.
create or replace function public._com_alarm_rotate_due() returns int language plpgsql security definer set search_path to 'public' as $function$
declare a public.com_alarms; k int; u uuid; n int := 0; q public.com_requests;
begin
  for a in select * from public.com_alarms where status = 'PENDIENTE_ATENCION' and chain is not null and chain_start + make_interval(secs => chain_step * (chain_turn + 1)) <= now()
           order by chain_start for update skip locked loop
    k := public._com_alarm_turn_index(a, now()); u := public._com_alarm_turn_user(a, now());
    update public.com_alarms set chain_turn = k, version = version + 1 where id = a.id returning * into a;
    select * into q from public.com_requests where id = a.request_id;
    insert into public.com_alarm_events(alarm_id, kind, recipient_id, detail) values (a.id, 'TURNO', u,
      jsonb_build_object('turno', k + 1, 'vuelta', k / cardinality(a.chain) + 1, 'motivo', 'sin atención en ' || a.chain_step || ' s'));
    perform public._com_alarm_notify(a, u, 'COM_ALARMA', case when k >= cardinality(a.chain) then 'NUEVA SOLICITUD COMERCIAL · SIN ATENDER' else 'NUEVA SOLICITUD COMERCIAL' end,
      coalesce(public._com_alarm_text(q), 'Autorización ' || a.order_ref || ' · tocá para ATENDER'), null);
    n := n + 1;
  end loop;
  return n;
end $function$;
revoke all on function public._com_alarm_rotate_due() from public, anon, authenticated;

-- _com_alarm_view: en las alarmas con circuito «suena» SOLO para quien tiene el turno; se informa el circuito.
-- com_alarm_escalate_due: además avanza el circuito.
do $install$ declare f text; begin
  f := pg_get_functiondef('public._com_alarm_view(public.com_alarms,uuid)'::regprocedure);
  f := replace(f, '''ring'', a.status = ''PENDIENTE_ATENCION'' and (p_me = a.initial_user or p_me = any(a.escalated_to)) and public.user_has_perm(p_me, ''com.approve''),',
    '''ring'', a.status = ''PENDIENTE_ATENCION'' and (p_me = a.initial_user or p_me = any(a.escalated_to)) and public.user_has_perm(p_me, ''com.approve'')' || chr(10) ||
    '            and (a.chain is null or p_me = public._com_alarm_turn_user(a, now())),   -- 14/12: circuito de nueva solicitud: suena SOLO para quien tiene el turno' || chr(10) ||
    '    ''circuito'', case when a.chain is not null then jsonb_build_object(''turno'', public._com_alarm_label_turn(a), ''siguiente'', public._com_label(a.chain[((public._com_alarm_turn_index(a, now()) + 1) % cardinality(a.chain)) + 1]),' || chr(10) ||
    '       ''segundos'', a.chain_step, ''cambia_a_las'', a.chain_start + make_interval(secs => a.chain_step * (public._com_alarm_turn_index(a, now()) + 1)), ''nueva_solicitud'', true) end,');
  if strpos(f, '_com_alarm_turn_user(a, now())') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR _com_alarm_view'; end if;
  execute f;
  f := pg_get_functiondef('public.com_alarm_escalate_due()'::regprocedure);
  f := replace(f, 'begin
  for a in select * from public.com_alarms where status = ''PENDIENTE_ATENCION'' and escalated_at is null',
                  'begin
  n := n + public._com_alarm_rotate_due();   -- 14/12: avance del circuito de las alarmas de nueva solicitud
  for a in select * from public.com_alarms where status = ''PENDIENTE_ATENCION'' and escalated_at is null');
  if strpos(f, '_com_alarm_rotate_due()') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR com_alarm_escalate_due'; end if;
  execute f;
end $install$;

-- disparadores: solicitud nueva PENDIENTE, o cambio de aprobador de una pendiente. Un error de la alarma NUNCA deshace la solicitud.
create or replace function public._com_alarm_new_request() returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if tg_op = 'INSERT' or new.assigned_approver_id is distinct from old.assigned_approver_id then
    begin
      perform public._com_alarm_for_request(new, case when tg_op = 'INSERT' then 'NUEVA' else 'REASIGNADA' end);
    exception when others then
      insert into public.audit_log(actor_id, action, target_type, target_id, after)
      values (new.requested_by, 'COM_ALARMA_NUEVA_ERROR', 'com_request', new.id::text, jsonb_build_object('solicitud', new.number, 'error', sqlerrm));
    end;
  end if;
  return null;
end $function$;
revoke all on function public._com_alarm_new_request() from public, anon, authenticated;
create trigger com_requests_alarm_new after insert on public.com_requests for each row when (new.status = 'PENDIENTE') execute function public._com_alarm_new_request();
create trigger com_requests_alarm_reassign after update of assigned_approver_id on public.com_requests for each row when (new.status = 'PENDIENTE') execute function public._com_alarm_new_request();
commit;
