-- =====================================================================================================================
-- AUTORIZACIONES COMERCIALES · REVISIÓN COMERCIAL PREVIA A ADMINISTRACIÓN (15/12/2026) · NO APLICADA
-- Circuito: 1) Comercial envía (igual que hoy) → 2) Revisor comercial (Maxi): aprobar y enviar a Administración / devolver para modificar /
--           rechazar definitivamente → 3) Administración (circuito vigente: asignación por sucursal/cartera, horarios, reemplazos, alarmas)
--           → 4) Resultado. La aprobación del revisor NUNCA habilita el despacho: la solicitud sigue PENDIENTE de Administración.
-- · Estados nuevos de com_requests: REVISION (pendiente de revisión comercial) y DEVUELTA_REVISION (modificaciones solicitadas por el revisor).
-- · El revisor se configura desde el Panel General (com_settings.review_user); NO recibe permisos de Administrador ni de aprobador.
-- · Etapa 1: alarma SOLO al revisor (misma alarma y cartel), sin escalamiento; correos SOLO a solicitante + revisor (sin CC/CCO).
--   Administración ve la solicitud en la app, pero no recibe correos, alarmas ni push de la etapa 1. Puede INTERVENIR (motivo + auditoría).
-- · Ausencia del revisor (manual con ventana opcional): las nuevas pasan directo a Administración y las pendientes se derivan
--   («Revisión comercial omitida por ausencia de …»). Lo hace la tarea por minuto que YA existe (com_alarm_escalate_due). Sin cron nuevo.
-- · Solicitud del propio revisor: pasa directo a Administración (excepción registrada). Validado en el servidor.
-- · E-CHEQ con pre-aprobación vigente: el registro de uso (com_echeq_use) no crea solicitud y no pasa por la revisión (sin cambios).
-- · ROL NUEVO «Encargado comercial» (ENCARGADO_COMERCIAL): ve TODO lo del módulo comercial en modo consulta (solicitudes de todos, historial, KPI,
--   informes, pre-aprobaciones, historial de alarmas, configuración en lectura), envía autorizaciones como un Comercial y ACEPTA en la etapa de
--   revisión comercial (aprobar y enviar a Administración / devolver / rechazar). NO cambia parámetros ni configuraciones (todas las funciones
--   de modificación siguen siendo solo de Administración) y NO da la aprobación definitiva. La cuenta corriente / saldo comprobante sigue
--   reservada a aprobadores y Administración. Permisos: com.request + com.view_all + com.review.
-- · INTERRUPTOR com_settings.review_enabled (APAGADO por defecto): apagado = funcionamiento idéntico al anterior. Solo afecta a las
--   solicitudes NUEVAS; las existentes conservan su circuito. Reversión: REVERSION_REVISION_COMERCIAL.sql (conserva historial y decisiones).
-- Funciones existentes ampliadas por reemplazo de texto VERIFICADO (respaldadas; si no coinciden, ABORTA sin tocar nada):
--   com_create_request, _com_view, _com_alarm_view, _com_alarm_role, com_order_alerts, com_alarm_escalate_due, _com_can_see_full, com_request_detail
--   y, si el correo corporativo V3 está instalado: _com_mail_event, _com_mail_principal_ok, comm_decision_mail_guard.
-- =====================================================================================================================
begin;
set local lock_timeout = '5s';
do $guard$
declare chk text;
begin
  if to_regprocedure('public.com_create_request(text,uuid,text,jsonb,text,text)') is null or to_regprocedure('public._com_alarm_close_on_resolution()') is null then
    raise exception 'FALTA el módulo comercial con la alarma desde Comercial (04/12). No se modificó nada.'; end if;
  if to_regprocedure('public.com_review_decide(uuid,integer,text,text)') is not null then raise exception 'YA_APLICADA. No se modificó nada.'; end if;
  chk := pg_get_functiondef('public.com_create_request(text,uuid,text,jsonb,text,text)'::regprocedure);
  if strpos(chk, 'n := public._com_event(q.id, ''PENDIENTE'', null, null, null);') = 0 then raise exception 'BASE_CAMBIADA: com_create_request. No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public._com_view(public.com_requests,boolean)'::regprocedure), '    ''timeline'', (select jsonb_agg(') = 0 then raise exception 'BASE_CAMBIADA: _com_view. No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public._com_alarm_view(public.com_alarms,uuid)'::regprocedure), '''ring'', a.status = ''PENDIENTE_ATENCION'' and (p_me = a.initial_user or p_me = any(a.escalated_to)) and public.user_has_perm(p_me, ''com.approve'')') = 0
     then raise exception 'BASE_CAMBIADA: _com_alarm_view. No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public._com_alarm_role(public.com_alarms,uuid)'::regprocedure), '  select case
    when p_me = a.initial_user and public.user_has_perm(p_me, ''com.approve'') then ''DESTINATARIO_INICIAL''') = 0 then raise exception 'BASE_CAMBIADA: _com_alarm_role. No se modificó nada.'; end if;
  chk := pg_get_functiondef('public.com_order_alerts(text[],text[])'::regprocedure);
  if strpos(chk, 'r.status in (''PENDIENTE'', ''DEVUELTA'', ''RECHAZADA'')') = 0 or strpos(chk, 'r.status in (''PENDIENTE'', ''DEVUELTA'') and regexp_replace') = 0 then raise exception 'BASE_CAMBIADA: com_order_alerts. No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public.com_alarm_escalate_due()'::regprocedure), 'declare a public.com_alarms; n int := 0; dest uuid[]; u uuid;
begin') = 0 then raise exception 'BASE_CAMBIADA: com_alarm_escalate_due. No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public._com_can_see_full(public.com_requests)'::regprocedure), 'or public._com_admin());') = 0
     or strpos(pg_get_functiondef('public.com_request_detail(uuid)'::regprocedure), 'or public._com_admin()) then') = 0 then raise exception 'BASE_CAMBIADA: acceso al detalle. No se modificó nada.'; end if;
  -- rol Encargado comercial: funciones de CONSULTA que se amplían (si alguna no coincide, aborta sin tocar nada)
  if strpos(pg_get_functiondef('public.com_config()'::regprocedure), '''is_admin'', public._com_admin(),') = 0 then raise exception 'BASE_CAMBIADA: com_config. No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public.com_config()'::regprocedure), 'where p.role = ''COMERCIAL'') end);') = 0 then raise exception 'BASE_CAMBIADA: com_config. No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public.com_set_assignment(uuid,text,text,text)'::regprocedure), 'role = ''COMERCIAL'') then raise exception ''NOT_COMERCIAL') = 0 then raise exception 'BASE_CAMBIADA: com_set_assignment. No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public._com_label(uuid)'::regprocedure), 'when ''COMERCIAL'' then '' — Comercial''') = 0 then raise exception 'BASE_CAMBIADA: _com_label. No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public.com_list(text,text,integer,integer)'::regprocedure), 'if p_scope = ''TODAS'' and not adm then raise') = 0 then raise exception 'BASE_CAMBIADA: com_list. No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public.com_history(text,jsonb,jsonb,integer)'::regprocedure), 'if p_scope = ''TODAS'' and not adm then raise') = 0 then raise exception 'BASE_CAMBIADA: com_history. No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public.com_history(text,jsonb,jsonb,integer)'::regprocedure), '(p_scope = ''TODAS'' and adm)') = 0 then raise exception 'BASE_CAMBIADA: com_history. No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public._com_echeq_can_view()'::regprocedure), 'select public._com_admin() or public.user_has_perm(auth.uid(), ''com.request'')') = 0 then raise exception 'BASE_CAMBIADA: _com_echeq_can_view. No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public.com_echeq_list(text,text,integer,integer)'::regprocedure), 'adm := public._com_admin();') = 0 then raise exception 'BASE_CAMBIADA: com_echeq_list. No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public.com_echeq_status(uuid)'::regprocedure), 'public._com_echeq_item(c, s, public._com_admin())') = 0 then raise exception 'BASE_CAMBIADA: com_echeq_status. No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public.com_echeq_detail(uuid)'::regprocedure), 'public._com_echeq_item(c, s, public._com_admin())') = 0 then raise exception 'BASE_CAMBIADA: com_echeq_detail. No se modificó nada.'; end if;
  foreach chk in array array['public.com_alarm_history(date,date)', 'public.com_alarm_history_page(date,date,jsonb,integer)', 'public.com_alarm_settings()', 'public.com_approvers()', 'public.com_dispatch_stats(date,date)', 'public.com_echeq_client(uuid)', 'public.com_echeq_history(integer,integer)', 'public.com_echeq_pending()', 'public.com_kpi_billing(date,date)', 'public.com_kpi_billing_detail(text,jsonb,integer,integer)', 'public.com_report(date,date)', 'public.com_sources_status()'] loop
    if (length(pg_get_functiondef(chk::regprocedure)) - length(replace(pg_get_functiondef(chk::regprocedure), 'not public._com_admin() then raise exception ''FORBIDDEN'' using', ''))) <> length('not public._com_admin() then raise exception ''FORBIDDEN'' using') then
      raise exception 'BASE_CAMBIADA: % (control de acceso). No se modificó nada.', chk; end if;
  end loop;
  if to_regprocedure('public._com_mail_event()') is not null then
    if strpos(pg_get_functiondef('public._com_mail_event()'::regprocedure), 'BEGIN
 IF NEW.kind NOT IN (''ENVIADA'',') = 0
       or strpos(pg_get_functiondef('public._com_mail_principal_ok(bigint,text)'::regprocedure), 'coalesce(public.user_has_perm(p.id, CASE o.kind WHEN ''AUTHOR'' THEN ''com.request'' ELSE ''com.approve'' END), false)') = 0
       or strpos(pg_get_functiondef('public.comm_decision_mail_guard(bigint,uuid)'::regprocedure), 'coalesce(public.user_has_perm(p.id,CASE d.kind WHEN ''AUTHOR'' THEN ''com.request'' ELSE ''com.approve'' END),false)') = 0 then
      raise exception 'BASE_CAMBIADA: correo de autorizaciones (V3). No se modificó nada.'; end if;
  end if;
end $guard$;

-- ---------- respaldo exacto de lo que se amplía ----------
create table if not exists public.com_review_backup(k text primary key, def text not null, at timestamptz not null default now());
alter table public.com_review_backup enable row level security; revoke all on public.com_review_backup from public, anon, authenticated;
insert into public.com_review_backup(k, def)
select k, pg_get_functiondef(to_regprocedure(k)) from unnest(array['public.com_create_request(text,uuid,text,jsonb,text,text)', 'public._com_view(public.com_requests,boolean)',
  'public._com_alarm_view(public.com_alarms,uuid)', 'public._com_alarm_role(public.com_alarms,uuid)', 'public.com_order_alerts(text[],text[])', 'public.com_alarm_escalate_due()',
  'public._com_can_see_full(public.com_requests)', 'public.com_request_detail(uuid)',
  'public._com_echeq_can_view()', 'public._com_label(uuid)', 'public.com_alarm_history(date,date)', 'public.com_alarm_history_page(date,date,jsonb,integer)', 'public.com_alarm_settings()', 'public.com_approvers()', 'public.com_config()', 'public.com_dispatch_stats(date,date)', 'public.com_echeq_client(uuid)', 'public.com_echeq_detail(uuid)', 'public.com_echeq_history(integer,integer)', 'public.com_echeq_list(text,text,integer,integer)', 'public.com_echeq_pending()', 'public.com_echeq_status(uuid)', 'public.com_history(text,jsonb,jsonb,integer)', 'public.com_kpi_billing(date,date)', 'public.com_kpi_billing_detail(text,jsonb,integer,integer)', 'public.com_list(text,text,integer,integer)', 'public.com_report(date,date)', 'public.com_set_assignment(uuid,text,text,text)', 'public.com_sources_status()',
  'public._com_mail_event()', 'public._com_mail_principal_ok(bigint,text)', 'public.comm_decision_mail_guard(bigint,uuid)']) k
 where to_regprocedure(k) is not null on conflict (k) do nothing;

-- ---------- datos ----------
insert into public.permissions(code) values ('com.review'), ('com.view_all') on conflict do nothing;
insert into public.roles(code, name) values ('ENCARGADO_COMERCIAL', 'Encargado comercial') on conflict (code) do nothing;
insert into public.role_permissions(role_code, permission_code) values ('ENCARGADO_COMERCIAL', 'com.request'), ('ENCARGADO_COMERCIAL', 'com.view_all'), ('ENCARGADO_COMERCIAL', 'com.review')
  on conflict do nothing;
do $mp$ begin
  if to_regclass('public.module_permissions') is not null then insert into public.module_permissions(module, permission_code) values ('COMERCIAL', 'com.review'), ('COMERCIAL', 'com.view_all') on conflict do nothing; end if;
end $mp$;
alter table public.com_settings add column if not exists review_enabled boolean not null default false,
  add column if not exists review_user uuid references public.profiles(id), add column if not exists review_absent boolean not null default false,
  add column if not exists review_absent_from timestamptz, add column if not exists review_absent_to timestamptz, add column if not exists review_absent_reason text,
  add column if not exists review_updated_by uuid, add column if not exists review_updated_at timestamptz;
alter table public.com_requests add column if not exists review_state text, add column if not exists review_by uuid references public.profiles(id),
  add column if not exists review_round int not null default 0, add column if not exists review_since timestamptz, add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references public.profiles(id), add column if not exists admin_since timestamptz;
alter table public.com_requests drop constraint if exists com_requests_status_check;
alter table public.com_requests add constraint com_requests_status_check check (status in ('PENDIENTE', 'APROBADA', 'APROBADA_MOD', 'RECHAZADA', 'DEVUELTA', 'CANCELADA', 'REVISION', 'DEVUELTA_REVISION'));
alter table public.com_requests drop constraint if exists com_requests_decided_as_check;
alter table public.com_requests add constraint com_requests_decided_as_check check (decided_as in ('APROBADOR', 'SUPLENTE_ADMIN', 'REVISOR_COMERCIAL'));
create index if not exists com_requests_review_open on public.com_requests(review_by) where status in ('REVISION', 'DEVUELTA_REVISION');
alter table public.com_alarms add column if not exists review_stage boolean not null default false;

-- ---------- reglas ----------
create or replace function public._com_is_reviewer(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select u is not null and exists (select 1 from public.com_settings s join public.profiles p on p.id = s.review_user
    where s.id = 'DEFAULT' and s.review_user = u and p.status = 'ACTIVO' and not ('COMERCIAL' = any(coalesce(p.disabled_modules, '{}')))) $f$;
-- puede ACEPTAR en la etapa de revisión: el responsable configurado o un usuario activo con com.review (rol Encargado comercial)
create or replace function public._com_can_review(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select u is not null and exists (select 1 from public.profiles p where p.id = u and p.status = 'ACTIVO' and not ('COMERCIAL' = any(coalesce(p.disabled_modules, '{}'))))
     and (public._com_is_reviewer(u) or coalesce(public.user_has_perm(u, 'com.review'), false)) $f$;
-- consulta de TODO el módulo comercial (solo lectura): Administración o com.view_all (rol Encargado comercial)
create or replace function public._com_viewer() returns boolean language sql stable security definer set search_path to 'public' as $f$
  select (public._com_active()).id is not null and (public._com_admin() or coalesce(public.user_has_perm(auth.uid(), 'com.view_all'), false)) $f$;
create or replace function public._com_review_absent() returns boolean language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select review_absent and (review_absent_from is null or now() >= review_absent_from) and (review_absent_to is null or now() < review_absent_to)
    from public.com_settings where id = 'DEFAULT'), false) $f$;
create or replace function public._com_review_name() returns text language sql stable security definer set search_path to 'public' as $f$
  select coalesce(split_part(public._com_label(review_user), ' — ', 1), 'el revisor comercial') from public.com_settings where id = 'DEFAULT' $f$;
-- aprobador administrativo para el pase: el titular del canal (como al crear) + horarios y reemplazos si están instalados
create or replace function public._com_review_route(q public.com_requests) returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare tit uuid; p jsonb;
begin
  select r.approver_user_id into tit from public.com_routing r where r.channel_key = case when q.channel = 'CARTERA' then 'CARTERA' else 'SUCURSAL:' || q.branch end;
  if tit is null or not exists (select 1 from public.profiles where id = tit and status = 'ACTIVO') then tit := q.assigned_approver_id; end if;
  p := jsonb_build_object('approver', tit);
  if to_regprocedure('public._com_hours_pick(uuid,timestamp with time zone)') is not null then
    begin execute 'select public._com_hours_pick($1, now())' into p using tit; exception when others then p := jsonb_build_object('approver', tit); end;
  end if;
  return p;
end $function$;

-- al CREAR: si corresponde, la solicitud nace en REVISION (antes que cualquier otro disparador: la alarma administrativa y los horarios no se activan)
create or replace function public._com_review_on_insert() returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare s public.com_settings;
begin
  begin
    select * into s from public.com_settings where id = 'DEFAULT';
    if not coalesce(s.review_enabled, false) then return new; end if;
    if s.review_user is not null and new.requested_by = s.review_user then new.review_state := 'NO_APLICA_PROPIA';
    elsif not public._com_is_reviewer(s.review_user) then new.review_state := 'NO_APLICA_SIN_REVISOR';
    elsif public._com_review_absent() then new.review_state := 'NO_APLICA_AUSENCIA';
    else new.status := 'REVISION'; new.review_state := 'PENDIENTE'; new.review_by := s.review_user; new.review_round := 1; new.review_since := now();
    end if;
  exception when others then
    insert into public.audit_log(actor_id, action, target_type, target_id, after) values (new.requested_by, 'COM_REVISION_ERROR', 'com_request', new.op_id, jsonb_build_object('error', sqlerrm));
  end;
  return new;
end $function$;
create trigger com_requests_a_review before insert on public.com_requests for each row when (new.status = 'PENDIENTE') execute function public._com_review_on_insert();
-- al salir de REVISION (aprobada, devuelta, rechazada, intervenida u omitida): la alarma del revisor se cancela (misma función que el 04/12)
create trigger com_requests_a_review_close after update of status on public.com_requests for each row
  when (old.status = 'REVISION' and new.status is distinct from 'REVISION') execute function public._com_alarm_close_on_resolution();

-- alarma de la etapa 1: SOLO al revisor, sin escalamiento (escalated_at = ahora, sin destinatarios), mismo cartel. Nunca bloquea.
create or replace function public._com_review_alarm_start(q public.com_requests) returns void language plpgsql security definer set search_path to 'public' as $function$
declare a public.com_alarms;
begin
  begin
    if exists (select 1 from public.com_alarms where request_id = q.id and status = 'PENDIENTE_ATENCION') then return; end if;
    insert into public.com_alarms(order_ref, sheet_key, request_id, branch, client_name, client_cuit, client_source, reason, raised_by, initial_user, escalate_at, escalated_at, escalated_to, review_stage, op_id)
    values (q.number, 'AUTORIZACION', q.id, coalesce(q.branch, q.cartera_label), q.client_snapshot->>'razon_social', q.client_snapshot->>'cuit', 'SOLICITUD_COMERCIAL',
            'Revisión comercial: revisá la solicitud y enviala a Administración, devolvela para modificar o rechazala.', q.requested_by, q.review_by, now(), now(), '{}', true,
            'REV:' || q.id::text || ':' || q.review_round || ':' || extract(epoch from clock_timestamp())::text) returning * into a;
    insert into public.com_alarm_events(alarm_id, kind, actor_id, detail) values (a.id, 'CREADA', q.requested_by, jsonb_build_object('origen', 'REVISION_COMERCIAL', 'solicitud', q.number, 'automatica', true, 'ronda', q.review_round));
    perform public._com_alarm_notify(a, q.review_by, 'COM_ALARMA', 'REVISIÓN COMERCIAL · NUEVA SOLICITUD',
      'Autorización ' || q.number || ' · ' || case q.kind when 'ECHEQ' then 'Aceptación de E-CHEQ' else 'Financiación propia' end || coalesce(' · ' || (q.client_snapshot->>'razon_social'), '') || ' · tocá para ATENDER', q.requested_by);
  exception when others then
    insert into public.audit_log(actor_id, action, target_type, target_id, after) values (q.requested_by, 'COM_REVISION_ALARMA_ERROR', 'com_request', q.id::text, jsonb_build_object('solicitud', q.number, 'error', sqlerrm));
  end;
end $function$;

-- después de crear (llamada desde com_create_request): historial, aviso y alarma SOLO al revisor
create or replace function public._com_review_after_create(q public.com_requests) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare n int;
begin
  n := public._com_event(q.id, 'REVISION_PENDIENTE', 'Revisión comercial: ' || split_part(public._com_label(q.review_by), ' — ', 1), null, null);
  perform public._com_notify(q.id, n, q.review_by, 'NUEVA', 'Autorización ' || q.number || ' · revisión comercial pendiente',
    (case when q.kind = 'FINANCIACION' then 'Financiación propia' else 'Aceptación de e-cheq' end) || ' · ' || coalesce(q.client_snapshot->>'razon_social', ''));
  perform public._com_review_alarm_start(q);
  return jsonb_build_object('id', q.id, 'number', q.number, 'status', q.status, 'approver', public._com_label(q.review_by), 'stage', 'REVISION_COMERCIAL', 'repeated', false);
end $function$;

-- pase a Administración (aprobada por el revisor, intervenida, omitida o desactivada): circuito administrativo vigente
create or replace function public._com_review_to_admin(p_id uuid, p_kind text, p_reason text, p_state text) returns public.com_requests language plpgsql security definer set search_path to 'public' as $function$
declare q public.com_requests; r jsonb; ap uuid; s int;
begin
  select * into q from public.com_requests where id = p_id for update;
  r := public._com_review_route(q); ap := coalesce((r->>'approver')::uuid, q.assigned_approver_id);
  if ap is distinct from q.assigned_approver_id then update public.com_requests set assigned_approver_id = ap where id = q.id; end if;   -- todavía en REVISION: sin alarma
  if r ? 'titular' and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'com_requests' and column_name = 'hours_titular') then
    execute 'update public.com_requests set hours_titular = $2, hours_return_at = $3, hours_returned_at = null where id = $1' using q.id, (r->>'titular')::uuid, (r->>'return_at')::timestamptz;
  end if;
  update public.com_requests set status = 'PENDIENTE', review_state = p_state, admin_since = now(), version = version + 1, updated_at = now(),
         reviewed_at = case when p_state = 'APROBADA' then now() else reviewed_at end, reviewed_by = case when p_state = 'APROBADA' then auth.uid() else reviewed_by end
   where id = q.id returning * into q;
  perform public._com_event(q.id, p_kind, nullif(btrim(p_reason), ''), null, null);
  if r ? 'titular' then perform public._com_event(q.id, 'ASIGNADA_POR_HORARIO', r->>'motivo', null, null); end if;
  s := public._com_event(q.id, 'PENDIENTE', null, null, null);
  perform public._com_notify(q.id, s, q.assigned_approver_id, 'NUEVA', 'Autorización ' || q.number || ' pendiente',
    (case when q.kind = 'FINANCIACION' then 'Financiación propia' else 'Aceptación de e-cheq' end) || ' · ' || coalesce(q.client_snapshot->>'razon_social', '') ||
    case p_state when 'APROBADA' then ' · revisada por ' || split_part(public._com_label(q.reviewed_by), ' — ', 1) else '' end);
  begin   -- alarma administrativa vigente (turnos, horarios, reemplazos): nunca bloquea
    if to_regprocedure('public._com_alarm_for_request(public.com_requests,text)') is not null then execute 'select public._com_alarm_for_request($1, ''NUEVA'')' using q; end if;
  exception when others then
    insert into public.audit_log(actor_id, action, target_type, target_id, after) values (auth.uid(), 'COM_ALARMA_NUEVA_ERROR', 'com_request', q.id::text, jsonb_build_object('solicitud', q.number, 'error', sqlerrm));
  end;
  return q;
end $function$;

-- deriva a Administración las pendientes de revisión (ausencia, revisor inhabilitado o interruptor apagado)
create or replace function public._com_review_derive(p_state text, p_reason text) returns int language plpgsql security definer set search_path to 'public' as $function$
declare q public.com_requests; n int := 0;
begin
  for q in select * from public.com_requests where status = 'REVISION' order by created_at for update skip locked loop
    perform public._com_review_to_admin(q.id, 'REVISION_OMITIDA', p_reason, p_state); n := n + 1;
  end loop;
  return n;
end $function$;
-- lo ejecuta la tarea por minuto existente: salida inmediata si no hay pendientes de revisión (índice parcial)
create or replace function public._com_review_absence_due() returns int language plpgsql security definer set search_path to 'public' as $function$
begin
  if not exists (select 1 from public.com_requests where status = 'REVISION') then return 0; end if;
  if not coalesce((select review_enabled from public.com_settings where id = 'DEFAULT'), false) then
    return public._com_review_derive('OMITIDA_DESACTIVADA', 'Revisión comercial desactivada por Administración'); end if;
  if public._com_review_absent() then
    return public._com_review_derive('OMITIDA_AUSENCIA', 'Revisión comercial omitida por ausencia de ' || public._com_review_name()
      || coalesce(' · ' || nullif(btrim((select review_absent_reason from public.com_settings where id = 'DEFAULT')), ''), '')); end if;
  if not public._com_is_reviewer((select review_user from public.com_settings where id = 'DEFAULT')) then
    return public._com_review_derive('OMITIDA_SIN_REVISOR', 'Revisión comercial omitida: el revisor no está habilitado'); end if;
  return 0;
end $function$;

-- ===== acciones (validadas en el SERVIDOR; versión + cerrojo de fila: una sola decisión válida) =====
create or replace function public.com_review_decide(p_id uuid, p_version int, p_decision text, p_reason text) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare me public.profiles; q public.com_requests; n int;
begin
  perform public._com_require_session();
  me := public._com_active();
  select * into q from public.com_requests where id = p_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if me.id is null or not public._com_can_review(me.id) then raise exception 'FORBIDDEN: no tenés permiso de revisión comercial' using errcode = '42501'; end if;
  if q.requested_by = me.id then raise exception 'FORBIDDEN: no podés revisar tu propia solicitud' using errcode = '42501'; end if;
  if p_version is null then raise exception 'BAD_VERSION' using errcode = '23514'; end if;
  if q.status <> 'REVISION' or q.version <> p_version then
    raise exception 'CONFLICT: la solicitud ya no está pendiente de revisión o cambió (estado %)', q.status using errcode = '40001'; end if;
  if p_decision not in ('APROBAR', 'DEVOLVER', 'RECHAZAR') then raise exception 'BAD_DECISION' using errcode = '23514'; end if;
  if p_decision <> 'APROBAR' and length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'REASON_REQUIRED: indicá el motivo' using errcode = '23514'; end if;
  if p_decision = 'APROBAR' then
    q := public._com_review_to_admin(q.id, 'REVISION_APROBADA', p_reason, 'APROBADA');
  elsif p_decision = 'DEVOLVER' then
    update public.com_requests set status = 'DEVUELTA_REVISION', review_state = 'DEVUELTA', reviewed_at = now(), reviewed_by = me.id, version = version + 1, updated_at = now() where id = q.id returning * into q;
    n := public._com_event(q.id, 'REVISION_DEVUELTA', btrim(p_reason), null, null);
    perform public._com_notify(q.id, n, q.requested_by, 'REVISION_DEVUELTA', 'Autorización ' || q.number || ' · modificaciones solicitadas', btrim(p_reason));
  else
    update public.com_requests set status = 'RECHAZADA', review_state = 'RECHAZADA', reviewed_at = now(), reviewed_by = me.id, decided_by = me.id, decided_at = now(),
           decided_as = 'REVISOR_COMERCIAL', version = version + 1, updated_at = now() where id = q.id returning * into q;
    n := public._com_event(q.id, 'REVISION_RECHAZADA', btrim(p_reason), null, null);
    perform public._com_notify(q.id, n, q.requested_by, 'RECHAZADA', 'Autorización ' || q.number || ' · rechazada en la revisión comercial', btrim(p_reason));
  end if;
  insert into public.audit_log(actor_id, action, target_type, target_id, after) values (me.id, 'COM_REVISION_' || p_decision, 'com_request', q.id::text,
    jsonb_build_object('solicitud', q.number, 'motivo', nullif(btrim(p_reason), ''), 'importe', q.current_terms->>'amount', 'estado', q.status));
  return jsonb_build_object('id', q.id, 'number', q.number, 'status', q.status, 'version', q.version, 'approver', public._com_label(q.assigned_approver_id));
end $function$;

-- el comercial CORRIGE la MISMA solicitud (mismo número, historial de versiones) y la reenvía a revisión
create or replace function public.com_review_resubmit(p_id uuid, p_version int, p_terms jsonb, p_notes text, p_comment text) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare me public.profiles; q public.com_requests; c public.com_clients; t jsonb; antes jsonb; n int; s public.com_settings; directo text;
begin
  perform public._com_require_session();
  me := public._com_active();
  select * into q from public.com_requests where id = p_id for update;
  if not found or me.id is null or q.requested_by <> me.id or not public.user_has_perm(me.id, 'com.request') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_version is null or q.status <> 'DEVUELTA_REVISION' or q.version <> p_version then raise exception 'CONFLICT: la solicitud no está devuelta para modificar o cambió' using errcode = '40001'; end if;
  select * into c from public.com_clients where id = q.client_id; antes := q.current_terms;
  t := public._com_terms(q.kind, coalesce(p_terms, q.current_terms), c, (q.created_at at time zone 'America/Argentina/Mendoza')::date);
  select * into s from public.com_settings where id = 'DEFAULT';
  directo := case when not coalesce(s.review_enabled, false) then 'OMITIDA_DESACTIVADA' when public._com_review_absent() then 'OMITIDA_AUSENCIA'
                  when not public._com_is_reviewer(s.review_user) then 'OMITIDA_SIN_REVISOR' end;
  update public.com_requests set current_terms = t, notes = coalesce(left(nullif(btrim(p_notes), ''), 600), notes), status = 'REVISION', review_state = 'PENDIENTE',
         review_by = coalesce(s.review_user, review_by), review_round = review_round + 1, review_since = now(), version = version + 1, updated_at = now()
   where id = q.id returning * into q;
  if directo is null then
    n := public._com_event(q.id, 'REVISION_REENVIADA', nullif(btrim(p_comment), ''), antes, t);
    perform public._com_notify(q.id, n, q.review_by, 'NUEVA', 'Autorización ' || q.number || ' · corregida y reenviada a revisión', coalesce(nullif(btrim(p_comment), ''), ''));
    perform public._com_review_alarm_start(q);
  else
    perform public._com_event(q.id, 'REVISION_CORREGIDA', nullif(btrim(p_comment), ''), antes, t);
    q := public._com_review_to_admin(q.id, 'REVISION_OMITIDA', case directo when 'OMITIDA_AUSENCIA' then 'Revisión comercial omitida por ausencia de ' || public._com_review_name()
      when 'OMITIDA_DESACTIVADA' then 'Revisión comercial desactivada por Administración' else 'Revisión comercial omitida: el revisor no está habilitado' end, directo);
  end if;
  return jsonb_build_object('id', q.id, 'number', q.number, 'status', q.status, 'version', q.version, 'round', q.review_round);
end $function$;

-- Administración INTERVIENE una solicitud pendiente del revisor (motivo + auditoría; cancela la alarma del revisor; sin doble decisión)
create or replace function public.com_review_takeover(p_id uuid, p_version int, p_reason text) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare me public.profiles; q public.com_requests;
begin
  perform public._com_require_session();
  me := public._com_active();
  if me.id is null or not public._com_admin() then raise exception 'FORBIDDEN: solo un Administrador General puede intervenir' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'REASON_REQUIRED: indicá el motivo de la intervención' using errcode = '23514'; end if;
  select * into q from public.com_requests where id = p_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if p_version is null or q.status <> 'REVISION' or q.version <> p_version then raise exception 'CONFLICT: la solicitud ya no está pendiente de revisión o cambió (estado %)', q.status using errcode = '40001'; end if;
  q := public._com_review_to_admin(q.id, 'REVISION_INTERVENIDA', 'Intervención de ' || split_part(public._com_label(me.id), ' — ', 1) || ': ' || btrim(p_reason), 'INTERVENIDA');
  insert into public.audit_log(actor_id, action, target_type, target_id, after) values (me.id, 'COM_REVISION_INTERVENCION', 'com_request', q.id::text,
    jsonb_build_object('solicitud', q.number, 'motivo', btrim(p_reason), 'revisor', public._com_label(q.review_by)));
  return jsonb_build_object('id', q.id, 'number', q.number, 'status', q.status, 'version', q.version, 'approver', public._com_label(q.assigned_approver_id));
end $function$;

-- configuración (Panel General · solo Administradores Generales)
create or replace function public.com_review_config() returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare me public.profiles := public._com_active(); s public.com_settings; adm boolean := public._com_admin(); rev boolean; ver boolean := public._com_viewer();
begin
  perform public._com_require_session();
  if me.id is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into s from public.com_settings where id = 'DEFAULT'; rev := public._com_can_review(me.id) or ver;
  return jsonb_build_object('enabled', s.review_enabled, 'is_reviewer', public._com_can_review(me.id) and s.review_enabled, 'is_responsible', public._com_is_reviewer(me.id), 'can_edit', adm, 'reviewer', public._com_label(s.review_user), 'reviewer_id', case when adm or rev then s.review_user end,
    'absent_now', public._com_review_absent(), 'absence', case when adm or rev then jsonb_build_object('manual', s.review_absent, 'from', s.review_absent_from, 'to', s.review_absent_to, 'reason', s.review_absent_reason) end,
    'pending', case when adm or rev then (select count(*) from public.com_requests where status = 'REVISION') end,
    'returned', case when adm or rev then (select count(*) from public.com_requests where status = 'DEVUELTA_REVISION') end,
    'candidates', case when adm then (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', public._com_label(p.id), 'email', p.email) order by p.full_name), '[]')
       from public.profiles p where p.status = 'ACTIVO' and public.user_has_perm(p.id, 'com.request')) end,
    'updated_at', case when adm then s.review_updated_at end, 'updated_by', case when adm then public._com_label(s.review_updated_by) end);
end $function$;

create or replace function public.com_review_set_config(p jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare me uuid := auth.uid(); s public.com_settings; nu uuid; en boolean; ab boolean; fr timestamptz; tt timestamptz; rs text; derivadas int := 0; q public.com_requests;
begin
  perform public._com_require_session();
  if not public._com_admin() then raise exception 'FORBIDDEN: solo Administración' using errcode = '42501'; end if;
  select * into s from public.com_settings where id = 'DEFAULT' for update;
  en := coalesce((p->>'enabled')::boolean, s.review_enabled); nu := case when p ? 'reviewer' then nullif(p->>'reviewer', '')::uuid else s.review_user end;
  ab := coalesce((p->>'absent')::boolean, s.review_absent);
  fr := case when p ? 'from' then nullif(p->>'from', '')::timestamptz else s.review_absent_from end; tt := case when p ? 'to' then nullif(p->>'to', '')::timestamptz else s.review_absent_to end;
  rs := case when p ? 'reason' then left(nullif(btrim(p->>'reason'), ''), 200) else s.review_absent_reason end;
  if fr is not null and tt is not null and tt <= fr then raise exception 'BAD_DATES: la finalización tiene que ser posterior al inicio' using errcode = '23514'; end if;
  if nu is not null and not exists (select 1 from public.profiles where id = nu and status = 'ACTIVO') then raise exception 'BAD_REVIEWER: el responsable tiene que ser un usuario activo' using errcode = '23514'; end if;
  if en and nu is null then raise exception 'BAD_REVIEWER: elegí el responsable de la revisión comercial' using errcode = '23514'; end if;
  update public.com_settings set review_enabled = en, review_user = nu, review_absent = ab, review_absent_from = fr, review_absent_to = tt, review_absent_reason = rs,
         review_updated_by = me, review_updated_at = now() where id = 'DEFAULT';
  -- permiso visible en Usuarios y permisos (el control efectivo es el responsable configurado)
  if to_regclass('public.user_permission_overrides') is not null and nu is distinct from s.review_user then
    begin
      if s.review_user is not null then execute 'delete from public.user_permission_overrides where user_id = $1 and permission_code = ''com.review'' and granted and reason = ''Revisor comercial (Panel General)''' using s.review_user; end if;
      if nu is not null then execute 'insert into public.user_permission_overrides(user_id, permission_code, granted, set_by, reason) values ($1, ''com.review'', true, $2, ''Revisor comercial (Panel General)'')
        on conflict (user_id, permission_code) do nothing' using nu, me; end if;
    exception when others then null; end;
  end if;
  -- cambio de responsable con el circuito activo: las pendientes pasan al nuevo (alarma nueva)
  if en and nu is distinct from s.review_user and public._com_is_reviewer(nu) and not public._com_review_absent() then
    for q in select * from public.com_requests where status in ('REVISION', 'DEVUELTA_REVISION') and review_by is distinct from nu for update loop
      update public.com_requests set review_by = nu where id = q.id returning * into q;
      perform public._com_event(q.id, 'REVISION_REASIGNADA', 'Nuevo responsable de la revisión comercial: ' || split_part(public._com_label(nu), ' — ', 1), null, null);
      if q.status = 'REVISION' then
        update public.com_alarms set status = 'CANCELADA', version = version + 1 where request_id = q.id and status = 'PENDIENTE_ATENCION' and review_stage;
        perform public._com_review_alarm_start(q);
      end if;
    end loop;
  end if;
  derivadas := public._com_review_absence_due();   -- apagado / ausente / sin revisor: las pendientes pasan a Administración ahora
  insert into public.audit_log(actor_id, action, target_type, target_id, before, after) values (me, 'COM_REVISION_CONFIG', 'com_settings', 'DEFAULT',
    jsonb_build_object('enabled', s.review_enabled, 'reviewer', s.review_user, 'absent', s.review_absent, 'from', s.review_absent_from, 'to', s.review_absent_to, 'reason', s.review_absent_reason),
    jsonb_build_object('enabled', en, 'reviewer', nu, 'absent', ab, 'from', fr, 'to', tt, 'reason', rs, 'derivadas', derivadas));
  return public.com_review_config() || jsonb_build_object('derivadas', derivadas);
end $function$;

-- bandeja con filtros (Administración: todas · revisor: las suyas · aprobador: las asignadas). Una consulta, sin consultas por fila adicionales.
create or replace function public.com_inbox(p_filter text, p_limit int default 30, p_offset int default 0) returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare me public.profiles := public._com_active(); adm boolean := public._com_viewer(); rev boolean; apr boolean; st text[];   -- adm: Administración o Encargado comercial (consulta)
begin
  perform public._com_require_session();
  if me.id is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  rev := public._com_can_review(me.id); apr := public.user_has_perm(me.id, 'com.approve');
  if not (adm or rev or apr) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  st := case coalesce(p_filter, 'TODAS') when 'REVISION' then array['REVISION'] when 'ADMINISTRACION' then array['PENDIENTE'] when 'DEVUELTAS' then array['DEVUELTA', 'DEVUELTA_REVISION']
          when 'APROBADAS' then array['APROBADA', 'APROBADA_MOD'] when 'RECHAZADAS' then array['RECHAZADA'] when 'PENDIENTES' then array['REVISION', 'PENDIENTE'] else null end;
  return coalesce((select jsonb_agg(public._com_view(q, true) order by q.status not in ('REVISION', 'PENDIENTE'), q.updated_at desc) from (
    select * from public.com_requests q
     where (adm or (rev and (q.review_by = me.id or q.reviewed_by = me.id)) or (apr and q.assigned_approver_id = me.id))
       and (st is null or q.status = any(st))
     order by q.status not in ('REVISION', 'PENDIENTE'), q.updated_at desc limit greatest(1, least(coalesce(p_limit, 30), 100)) offset greatest(0, coalesce(p_offset, 0))) q), '[]'::jsonb);
end $function$;

revoke all on function public._com_can_review(uuid), public._com_viewer(), public._com_review_absent(), public._com_review_name(), public._com_review_route(public.com_requests), public._com_review_on_insert(),
  public._com_review_alarm_start(public.com_requests), public._com_review_after_create(public.com_requests), public._com_review_to_admin(uuid, text, text, text),
  public._com_review_derive(text, text), public._com_review_absence_due(), public._com_is_reviewer(uuid) from public, anon, authenticated;
revoke all on function public.com_review_decide(uuid, int, text, text), public.com_review_resubmit(uuid, int, jsonb, text, text), public.com_review_takeover(uuid, int, text),
  public.com_review_config(), public.com_review_set_config(jsonb), public.com_inbox(text, int, int) from public, anon;
grant execute on function public.com_review_decide(uuid, int, text, text), public.com_review_resubmit(uuid, int, jsonb, text, text), public.com_review_takeover(uuid, int, text),
  public.com_review_config(), public.com_review_set_config(jsonb), public.com_inbox(text, int, int) to authenticated;

-- ===== ampliaciones verificadas de funciones existentes =====
do $install$ declare f text; begin
  -- crear: la etapa de revisión (o su excepción registrada) ANTES del pase a Administración
  f := pg_get_functiondef('public.com_create_request(text,uuid,text,jsonb,text,text)'::regprocedure);
  f := replace(f, 'n := public._com_event(q.id, ''PENDIENTE'', null, null, null);',
    'if q.status = ''REVISION'' then return public._com_review_after_create(q); end if;   -- 15/12: revisión comercial (etapa 1)' || chr(10) ||
    '  if q.review_state like ''NO_APLICA%'' then perform public._com_event(q.id, ''REVISION_NO_APLICA'', case q.review_state when ''NO_APLICA_PROPIA'' then ''Solicitud propia del revisor comercial: pasa directo a Administración''' ||
    ' when ''NO_APLICA_AUSENCIA'' then ''Revisión comercial omitida por ausencia de '' || public._com_review_name() else ''Revisión comercial omitida: el revisor no está habilitado'' end, null, null); end if;' || chr(10) ||
    '  n := public._com_event(q.id, ''PENDIENTE'', null, null, null);');
  if strpos(f, '_com_review_after_create(q)') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR com_create_request'; end if;
  execute f;
  -- vista: datos de la etapa de revisión (sin consultas adicionales: columnas de la fila)
  f := pg_get_functiondef('public._com_view(public.com_requests,boolean)'::regprocedure);
  f := replace(f, '    ''timeline'', (select jsonb_agg(', '    ''review'', case when q.review_state is not null then jsonb_build_object(''state'', q.review_state, ''by'', public._com_label(q.review_by), ''round'', q.review_round,' || chr(10) ||
    '      ''since'', q.review_since, ''reviewed_at'', q.reviewed_at, ''reviewed_by'', public._com_label(q.reviewed_by), ''admin_since'', q.admin_since, ''mine'', q.requested_by = auth.uid()) end,   -- 15/12: revisión comercial' || chr(10) ||
    '    ''timeline'', (select jsonb_agg(');
  if strpos(f, '''review'', case when q.review_state') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR _com_view'; end if;
  execute f;
  -- alarma: la de revisión suena SOLO para el revisor (sin permiso de aprobar); Administración no la ve
  f := pg_get_functiondef('public._com_alarm_view(public.com_alarms,uuid)'::regprocedure);
  f := replace(f, '''ring'', a.status = ''PENDIENTE_ATENCION'' and (p_me = a.initial_user or p_me = any(a.escalated_to)) and public.user_has_perm(p_me, ''com.approve'')',
    '''revision_comercial'', a.review_stage,   -- 15/12' || chr(10) ||
    '    ''ring'', a.status = ''PENDIENTE_ATENCION'' and (p_me = a.initial_user or p_me = any(a.escalated_to)) and (public.user_has_perm(p_me, ''com.approve'') or (a.review_stage and public._com_can_review(p_me)))');
  if strpos(f, 'a.review_stage and public._com_can_review(p_me)') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR _com_alarm_view'; end if;
  execute f;
  f := pg_get_functiondef('public._com_alarm_role(public.com_alarms,uuid)'::regprocedure);
  f := replace(f, '  select case
    when p_me = a.initial_user and public.user_has_perm(p_me, ''com.approve'') then ''DESTINATARIO_INICIAL''', '  select case
    when a.review_stage then (case when p_me = a.initial_user and public._com_can_review(p_me) then ''REVISOR_COMERCIAL''   -- 15/12: etapa de revisión: solo el revisor y quien la pidió
      when p_me = a.raised_by and exists (select 1 from public.com_requests q where q.id = a.request_id and q.requested_by = p_me) then ''SOLICITANTE'' end)
    when p_me = a.initial_user and public.user_has_perm(p_me, ''com.approve'') then ''DESTINATARIO_INICIAL''');
  if strpos(f, 'REVISOR_COMERCIAL') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR _com_alarm_role'; end if;
  execute f;
  -- Despacho: mientras esté en revisión (o devuelta por el revisor) también es «CONSULTAR APROBACIÓN» y nunca trae condiciones finales
  f := pg_get_functiondef('public.com_order_alerts(text[],text[])'::regprocedure);
  f := replace(f, 'r.status in (''PENDIENTE'', ''DEVUELTA'', ''RECHAZADA'')', 'r.status in (''PENDIENTE'', ''DEVUELTA'', ''RECHAZADA'', ''REVISION'', ''DEVUELTA_REVISION'')');
  f := replace(f, 'r.status in (''PENDIENTE'', ''DEVUELTA'') and regexp_replace', 'r.status in (''PENDIENTE'', ''DEVUELTA'', ''REVISION'', ''DEVUELTA_REVISION'') and regexp_replace');
  if strpos(f, '''REVISION'', ''DEVUELTA_REVISION'') and regexp_replace') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR com_order_alerts'; end if;
  execute f;
  -- tarea por minuto existente: ausencias / revisor inhabilitado / interruptor apagado
  f := pg_get_functiondef('public.com_alarm_escalate_due()'::regprocedure);
  f := replace(f, 'declare a public.com_alarms; n int := 0; dest uuid[]; u uuid;
begin', 'declare a public.com_alarms; n int := 0; dest uuid[]; u uuid;
begin
  n := n + public._com_review_absence_due();   -- 15/12: revisión comercial (ausencias); salida inmediata sin pendientes');
  if strpos(f, '_com_review_absence_due()') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR com_alarm_escalate_due'; end if;
  execute f;
  -- detalle completo (cliente, condiciones, KPI, observaciones, historial) para el revisor de ESA solicitud. La cuenta corriente / saldo comprobante
  -- (com_client_finance) sigue reservada a aprobadores y Administración: no se toca.
  f := pg_get_functiondef('public._com_can_see_full(public.com_requests)'::regprocedure);
  f := replace(f, 'or public._com_admin());', 'or public._com_admin() or public._com_viewer() or (public._com_can_review(auth.uid()) and auth.uid() in (q.review_by, q.reviewed_by)));   -- 15/12: revisión comercial / Encargado comercial');
  if strpos(f, '_com_can_review(auth.uid())') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR _com_can_see_full'; end if;
  execute f;
  f := pg_get_functiondef('public.com_request_detail(uuid)'::regprocedure);
  f := replace(f, 'or public._com_admin()) then', 'or public._com_admin() or public._com_viewer() or (public._com_can_review(me.id) and me.id in (q.review_by, q.reviewed_by))) then   -- 15/12: revisión comercial / Encargado comercial');
  if strpos(f, '_com_can_review(me.id)') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR com_request_detail'; end if;
  execute f;
  -- ===== rol Encargado comercial: consulta de todo el módulo (sin modificar nada) =====
  f := pg_get_functiondef('public.com_config()'::regprocedure);
  f := replace(f, 'or public.user_has_perm(me.id, ''com.sources.upload'') or public._com_admin()) then', 'or public.user_has_perm(me.id, ''com.sources.upload'') or public._com_admin() or public._com_viewer()) then');
  f := replace(f, '''is_admin'', public._com_admin(),', '''can_view_all'', public._com_viewer(), ''can_review'', public._com_can_review(me.id) and coalesce((select review_enabled from public.com_settings where id = ''DEFAULT''), false),   -- 15/12' || chr(10) ||
    '    ''review'', (select jsonb_build_object(''enabled'', s.review_enabled, ''reviewer'', public._com_label(s.review_user), ''absent_now'', public._com_review_absent()) from public.com_settings s where s.id = ''DEFAULT''),' || chr(10) ||
    '    ''is_admin'', public._com_admin(),');
  f := replace(f, 'where p.role = ''COMERCIAL'') end);', 'where p.role in (''COMERCIAL'', ''ENCARGADO_COMERCIAL'')) end);');
  if strpos(f, '''can_view_all''') = 0 or strpos(f, 'ENCARGADO_COMERCIAL') = 0 or strpos(f, 'or public._com_viewer()) then') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR com_config'; end if;
  execute f;
  f := replace(pg_get_functiondef('public.com_set_assignment(uuid,text,text,text)'::regprocedure), 'role = ''COMERCIAL'') then raise exception ''NOT_COMERCIAL', 'role in (''COMERCIAL'', ''ENCARGADO_COMERCIAL'')) then raise exception ''NOT_COMERCIAL');
  if strpos(f, 'ENCARGADO_COMERCIAL') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR com_set_assignment'; end if;
  execute f;
  f := replace(pg_get_functiondef('public._com_label(uuid)'::regprocedure), 'when ''COMERCIAL'' then '' — Comercial''', 'when ''COMERCIAL'' then '' — Comercial'' when ''ENCARGADO_COMERCIAL'' then '' — Encargado comercial''');
  if strpos(f, 'Encargado comercial') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR _com_label'; end if;
  execute f;
  f := replace(pg_get_functiondef('public.com_list(text,text,integer,integer)'::regprocedure), 'if p_scope = ''TODAS'' and not adm then raise', 'if p_scope = ''TODAS'' and not (adm or public._com_viewer()) then raise');
  if strpos(f, '_com_viewer()') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR com_list'; end if;
  execute f;
  f := pg_get_functiondef('public.com_history(text,jsonb,jsonb,integer)'::regprocedure);
  f := replace(f, 'if p_scope = ''TODAS'' and not adm then raise', 'if p_scope = ''TODAS'' and not (adm or public._com_viewer()) then raise');
  f := replace(f, '(p_scope = ''TODAS'' and adm)', '(p_scope = ''TODAS'' and (adm or public._com_viewer()))');
  if strpos(f, '(adm or public._com_viewer()))') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR com_history'; end if;
  execute f;
  f := replace(pg_get_functiondef('public._com_echeq_can_view()'::regprocedure), 'select public._com_admin() or public.user_has_perm(auth.uid(), ''com.request'')', 'select public._com_admin() or public._com_viewer() or public.user_has_perm(auth.uid(), ''com.request'')');
  execute f;
  f := replace(pg_get_functiondef('public.com_echeq_list(text,text,integer,integer)'::regprocedure), 'adm := public._com_admin();', 'adm := public._com_viewer();   -- 15/12: Administración o Encargado comercial (consulta)');
  execute f;
  execute replace(pg_get_functiondef('public.com_echeq_status(uuid)'::regprocedure), 'public._com_echeq_item(c, s, public._com_admin())', 'public._com_echeq_item(c, s, public._com_viewer())');
  execute replace(pg_get_functiondef('public.com_echeq_detail(uuid)'::regprocedure), 'public._com_echeq_item(c, s, public._com_admin())', 'public._com_echeq_item(c, s, public._com_viewer())');
  foreach f in array array['public.com_alarm_history(date,date)', 'public.com_alarm_history_page(date,date,jsonb,integer)', 'public.com_alarm_settings()', 'public.com_approvers()', 'public.com_dispatch_stats(date,date)', 'public.com_echeq_client(uuid)', 'public.com_echeq_history(integer,integer)', 'public.com_echeq_pending()', 'public.com_kpi_billing(date,date)', 'public.com_kpi_billing_detail(text,jsonb,integer,integer)', 'public.com_report(date,date)', 'public.com_sources_status()'] loop
    execute replace(pg_get_functiondef(f::regprocedure), 'not public._com_admin() then raise exception ''FORBIDDEN'' using', 'not public._com_viewer() then raise exception ''FORBIDDEN'' using');
  end loop;
end $install$;

-- ===== correos (solo si el correo corporativo V3 está instalado) =====
do $mail$ declare f text; begin
  if to_regprocedure('public._com_mail_event()') is null then raise notice 'Correo corporativo no instalado: se omiten los correos de la revisión'; return; end if;
  -- permiso del destinatario principal: solicitante (com.request) · aprobador (com.approve) o revisor comercial configurado
  execute $q$create or replace function public._com_mail_principal_perm(u uuid, k text) returns boolean language sql stable security definer set search_path = '' as $f$
    select case when k = 'AUTHOR' then coalesce(public.user_has_perm(u, 'com.request'), false) else coalesce(public.user_has_perm(u, 'com.approve'), false) or public._com_can_review(u) end $f$$q$;
  revoke all on function public._com_mail_principal_perm(uuid, text) from public, anon, authenticated;
  -- destinatarios por etapa (devuelve true si el evento ya quedó resuelto acá)
  execute $q$create or replace function public._com_review_mail(e public.com_request_events) returns boolean language plpgsql security definer set search_path = '' as $f$
declare q public.com_requests; ok text := '^[^[:space:]<>@,;]+@[^[:space:]<>@,;]+\.[^[:space:]<>@,;]+$'; rev uuid; revs uuid[]; etapa text; principales uuid[]; u uuid; v text; copias boolean := false; ap uuid;
begin
  if e.kind not in ('ENVIADA', 'REVISION_DEVUELTA', 'REVISION_REENVIADA', 'REVISION_RECHAZADA', 'REVISION_APROBADA', 'REVISION_INTERVENIDA', 'REVISION_OMITIDA') then return false; end if;
  select * into q from public.com_requests where id = e.request_id;
  if e.kind = 'ENVIADA' and q.status is distinct from 'REVISION' then return false; end if;   -- sin revisión: circuito vigente sin cambios
  begin
    rev := case when e.kind in ('ENVIADA', 'REVISION_REENVIADA', 'REVISION_INTERVENIDA') then q.review_by else coalesce(q.reviewed_by, q.review_by) end;
    -- responsable configurado + quien efectivamente revisó (si fue otro Encargado comercial), sin repetir
    revs := array(select distinct x from unnest(array[q.review_by, case when e.kind in ('ENVIADA', 'REVISION_REENVIADA', 'REVISION_INTERVENIDA') then null else q.reviewed_by end]) x where x is not null);
    ap := coalesce(e.assigned_approver_id, q.assigned_approver_id);
    if e.kind in ('ENVIADA', 'REVISION_DEVUELTA', 'REVISION_REENVIADA', 'REVISION_RECHAZADA') then
      etapa := 'REVISION_COMERCIAL'; principales := revs;                                         -- etapa 1: SOLO solicitante + revisión comercial
    else
      etapa := 'ADMINISTRACION'; copias := true;                                                   -- pase: circuito administrativo vigente
      principales := array[ap] || case when e.kind in ('REVISION_APROBADA', 'REVISION_INTERVENIDA') then array(select x from unnest(revs) x where x is distinct from ap) else '{}'::uuid[] end;
    end if;
    foreach u in array principales loop
      continue when u is null or u = q.requested_by;
      select lower(btrim(email)) into v from public.profiles where id = u;
      insert into public.com_decision_mail_outbox(event_id, request_id, recipient_user, recipient, kind, event_kind, request_number, state, error_code)
      values (e.id, q.id, u, v, 'APPROVER', e.kind, q.number, case when v ~ ok then 'PENDING' else 'SKIPPED' end, case when v is null or v !~ ok then 'APPROVER_WITHOUT_EMAIL' end) on conflict do nothing;
    end loop;
    select lower(btrim(email)) into v from public.profiles where id = q.requested_by;
    insert into public.com_decision_mail_outbox(event_id, request_id, recipient_user, recipient, kind, event_kind, request_number, state, error_code)
    values (e.id, q.id, q.requested_by, v, 'AUTHOR', e.kind, q.number, case when v ~ ok then 'PENDING' else 'SKIPPED' end, case when v is null or v = '' then 'AUTHOR_WITHOUT_EMAIL' end) on conflict do nothing;
    if copias then
      insert into public.com_decision_mail_outbox(event_id, request_id, recipient, kind, event_kind, request_number)
      select e.id, q.id, c.address, 'COPY', e.kind, q.number from public.com_mail_copy_authorizations c
       where c.status = 'AUTORIZADA' and not exists (select 1 from public.com_decision_mail_outbox o where o.event_id = e.id and o.recipient = c.address) order by c.address on conflict do nothing;
    end if;
    begin
      insert into public.com_decision_mail_payloads(event_id, payload, source)
      values (e.id, (select case when etapa = 'ADMINISTRACION' and x->'request'->'original_terms' is distinct from q.current_terms   -- corregida en la revisión: Administración evalúa lo VIGENTE
                                  then jsonb_set(x, '{request,original_terms}', q.current_terms) || jsonb_build_object('corregida', true) else x end
                       from (select public._com_decision_mail_payload(e.id) || jsonb_build_object('etapa', etapa, 'revisor', public._com_label(rev)) x) z), 'EVENTO') on conflict do nothing;
    exception when others then raise warning 'COM_MAIL_PAYLOAD_DEFERRED event=% (%)', e.id, sqlstate; end;
  exception when others then
    raise warning 'COM_REVISION_MAIL event=% (%)', e.id, sqlstate;   -- un correo nunca impide guardar la solicitud
  end;
  return true;
end $f$$q$;
  revoke all on function public._com_review_mail(public.com_request_events) from public, anon, authenticated;
  f := pg_get_functiondef('public._com_mail_event()'::regprocedure);
  f := replace(f, 'BEGIN
 IF NEW.kind NOT IN (''ENVIADA'',', 'BEGIN
 IF public._com_review_mail(NEW) THEN RETURN NEW; END IF;   -- 15/12: revisión comercial (destinatarios por etapa)
 IF NEW.kind NOT IN (''ENVIADA'',');
  if strpos(f, '_com_review_mail(NEW)') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR _com_mail_event'; end if;
  execute f;
  f := pg_get_functiondef('public._com_mail_principal_ok(bigint,text)'::regprocedure);
  f := replace(f, 'coalesce(public.user_has_perm(p.id, CASE o.kind WHEN ''AUTHOR'' THEN ''com.request'' ELSE ''com.approve'' END), false)', 'public._com_mail_principal_perm(p.id, o.kind)');
  execute f;
  f := pg_get_functiondef('public.comm_decision_mail_guard(bigint,uuid)'::regprocedure);
  f := replace(f, 'coalesce(public.user_has_perm(p.id,CASE d.kind WHEN ''AUTHOR'' THEN ''com.request'' ELSE ''com.approve'' END),false)', 'public._com_mail_principal_perm(p.id,d.kind)');
  execute f;
end $mail$;
commit;
