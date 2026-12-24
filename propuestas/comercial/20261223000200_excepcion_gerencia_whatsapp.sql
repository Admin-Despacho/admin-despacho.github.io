-- AUTORIZACIÓN EXCEPCIONAL DE GERENCIA POR WHATSAPP (enlace wa.me) · 23/12/2026 · NO APLICADA · idempotente · reversión que conserva todo
-- Cuando Administración RECHAZA o DEVUELVE una solicitud comercial, el comercial que la pidió puede solicitar una excepción a Gerencia
-- (Andrea Atencio). La app arma el mensaje con un ENLACE INDIVIDUAL (#/autorizaciones?excepcion=<id>) y abre WhatsApp en el celular;
-- Andrea lo toca, ve la operación y aprueba o rechaza dentro de la app.
--
-- POR QUÉ CADA CAMBIO (mínimos y justificados):
--   · com_exc_settings (1 fila): UUID de Gerencia (se carga AL PUBLICAR, verificado; nunca por nombre ni correo) y su WhatsApp (editable desde
--     la edición del usuario). Sin este dato no hay excepciones.
--   · com_exceptions: una fila por solicitud y VERSIÓN (única): evita duplicados, liga el enlace a la versión vigente y guarda la resolución.
--     No duplica datos comerciales (solo el motivo original y las condiciones pedidas, para no perderlos).
--   · permiso com.gerencia_excepcion: SOLO para el UUID configurado (lo garantiza un disparador). La app lo recibe con los permisos de siempre
--     (sin consultas nuevas) y lo usa para no pedirle PIN. NINGÚN rol lo trae: no se extiende a otros Administradores Generales.
--   · com_requests.decided_as admite 'GERENCIA_EXCEPCION': la aprobación excepcional deja la solicitud APROBADA (Despacho, cuotas y cupo la
--     reconocen por el circuito habitual) y se distingue en pantalla. El rechazo original queda en la trazabilidad (com_request_events).
--   · _com_view: agrega la clave 'exception' (una búsqueda por índice) para mostrar el estado en Comercial, Administración y Despacho.
--   · Trazabilidad: com_request_events (EXCEPCION_SOLICITADA, APROBADA_EXCEPCION_GERENCIA, EXCEPCION_RECHAZADA_GERENCIA) + audit_log.
--   · Sin cron, sin tareas programadas, sin Realtime, sin correos nuevos (los correos automáticos ignoran estos eventos).
-- Reversión: REVERTIR_20261223000200_excepcion_gerencia_whatsapp.sql
set local lock_timeout = '5s';

do $pre$ begin
  if to_regclass('public.com_requests') is null or to_regprocedure('public._com_view(public.com_requests,boolean)') is null or to_regprocedure('public._com_event(uuid,text,text,jsonb,jsonb)') is null
  then raise exception 'DEPENDENCIA_FALTANTE: falta el módulo de Autorizaciones comerciales'; end if;
end $pre$;

-- ---------- permiso (sin rol: solo override del UUID configurado) ----------
insert into public.permissions(code) values ('com.gerencia_excepcion') on conflict do nothing;
do $mp$ begin
  if to_regclass('public.module_permissions') is not null then
    insert into public.module_permissions(module, permission_code) values ('COMERCIAL', 'com.gerencia_excepcion') on conflict do nothing; end if;
end $mp$;
-- por si una instalación anterior lo hubiera mapeado a algún rol: ningún rol lo trae
delete from public.role_permissions where permission_code = 'com.gerencia_excepcion';

-- ---------- configuración ----------
create table if not exists public.com_exc_settings (
  id text primary key default 'DEFAULT' check (id = 'DEFAULT'),
  gerencia_user_id uuid references public.profiles(id),          -- se carga AL PUBLICAR (verificado). Solo por SQL: ninguna función lo cambia.
  whatsapp text check (whatsapp is null or whatsapp ~ '^\+[1-9][0-9]{9,14}$'),
  whatsapp_updated_by uuid references public.profiles(id), whatsapp_updated_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.com_exc_settings(id) values ('DEFAULT') on conflict (id) do nothing;
alter table public.com_exc_settings enable row level security;
revoke all on public.com_exc_settings from public, anon, authenticated;

-- ---------- excepciones (una por solicitud y versión) ----------
create table if not exists public.com_exceptions (
  id uuid primary key default gen_random_uuid(),                 -- va en el enlace: aleatorio, no adivinable, y por sí solo NO da permisos
  request_id uuid not null references public.com_requests(id),
  request_version int not null,
  origin_status text not null check (origin_status in ('RECHAZADA', 'DEVUELTA')),
  origin_seq int, origin_reason text, origin_by uuid references public.profiles(id), origin_at timestamptz,
  requested_terms jsonb not null,                                -- condiciones PEDIDAS por Comercial (en una devolución, las previas a la propuesta)
  status text not null default 'PENDIENTE' check (status in ('PENDIENTE', 'APROBADA', 'RECHAZADA')),
  requested_by uuid not null references public.profiles(id), requested_at timestamptz not null default now(),
  resolved_by uuid references public.profiles(id), resolved_at timestamptz, note text,
  unique (request_id, request_version)
);
create index if not exists com_exceptions_request on public.com_exceptions (request_id, request_version desc);
alter table public.com_exceptions enable row level security;
revoke all on public.com_exceptions from public, anon, authenticated;
-- inalterable: solo PENDIENTE → APROBADA/RECHAZADA una vez; nunca se borra
create or replace function public._com_exc_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'COM_EXC_INMUTABLE: las excepciones no se borran' using errcode = '42501'; end if;
  if old.status <> 'PENDIENTE' then raise exception 'COM_EXC_INMUTABLE: la excepción ya fue resuelta' using errcode = '42501'; end if;
  if (to_jsonb(new) - array['status', 'resolved_by', 'resolved_at', 'note']) <> (to_jsonb(old) - array['status', 'resolved_by', 'resolved_at', 'note'])
  then raise exception 'COM_EXC_INMUTABLE: los datos de la excepción no cambian' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists com_exceptions_guard on public.com_exceptions;
create trigger com_exceptions_guard before update or delete on public.com_exceptions for each row execute function public._com_exc_guard();

-- ---------- el permiso existe SOLO para el UUID configurado ----------
create or replace function public._com_exc_perm_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.permission_code = 'com.gerencia_excepcion' and new.granted
     and new.user_id is distinct from (select gerencia_user_id from public.com_exc_settings where id = 'DEFAULT') then
    raise exception 'COM_EXC_PERMISO: «com.gerencia_excepcion» es solo del usuario de Gerencia configurado' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists upo_com_exc_guard on public.user_permission_overrides;
create trigger upo_com_exc_guard before insert or update on public.user_permission_overrides for each row execute function public._com_exc_perm_guard();
create or replace function public._com_exc_sync_perm() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.gerencia_user_id is distinct from old.gerencia_user_id then
    delete from public.user_permission_overrides where permission_code = 'com.gerencia_excepcion' and user_id is distinct from new.gerencia_user_id;
    if new.gerencia_user_id is not null then
      insert into public.user_permission_overrides(user_id, permission_code, granted, reason) values (new.gerencia_user_id, 'com.gerencia_excepcion', true, 'Gerencia · autorizaciones excepcionales')
      on conflict (user_id, permission_code) do update set granted = true, set_at = now(), reason = excluded.reason; end if;
    insert into public.audit_log(actor_id, action, target_type, target_id, before, after)
    values (auth.uid(), 'COM_GERENCIA_CONFIGURADA', 'com_exc_settings', 'DEFAULT', jsonb_build_object('gerencia_user_id', old.gerencia_user_id), jsonb_build_object('gerencia_user_id', new.gerencia_user_id));
  end if;
  return null;
end $$;
drop trigger if exists com_exc_settings_sync on public.com_exc_settings;
create trigger com_exc_settings_sync after update on public.com_exc_settings for each row execute function public._com_exc_sync_perm();
-- reinstalación después de una reversión: el permiso vuelve SOLO al UUID ya configurado
insert into public.user_permission_overrides(user_id, permission_code, granted, reason)
select gerencia_user_id, 'com.gerencia_excepcion', true, 'Gerencia · autorizaciones excepcionales' from public.com_exc_settings where id = 'DEFAULT' and gerencia_user_id is not null
on conflict (user_id, permission_code) do update set granted = true;

-- ---------- decided_as: aprobación excepcional de Gerencia ----------
alter table public.com_requests drop constraint if exists com_requests_decided_as_check;
alter table public.com_requests add constraint com_requests_decided_as_check check (decided_as in ('APROBADOR', 'SUPLENTE_ADMIN', 'REVISOR_COMERCIAL', 'GERENCIA_EXCEPCION'));

-- ---------- funciones auxiliares ----------
create or replace function public._com_exc_gerencia() returns uuid language sql stable security definer set search_path = public as $$
  select gerencia_user_id from public.com_exc_settings where id = 'DEFAULT' $$;
-- la persona de la SESIÓN es la Gerencia configurada, activa, con la sesión vigente (no revocada) y con el permiso
create or replace function public._com_exc_is_gerencia() returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and auth.uid() = public._com_exc_gerencia() and (public._com_active()).id is not null
     and coalesce(public.user_has_perm(auth.uid(), 'com.gerencia_excepcion'), false) $$;
-- WhatsApp: + código de país; acepta espacios, guiones, puntos, paréntesis y 00; Argentina: 54 9 + área + número (13 dígitos)
create or replace function public._com_exc_wa(p text) returns text language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(p, ''), '[^0-9+]', '', 'g');
begin
  if d = '' then return null; end if;
  if d like '00%' then d := '+' || substr(d, 3); end if;
  if position('+' in substr(d, 2)) > 0 then raise exception 'BAD_WHATSAPP: el número tiene un «+» fuera de lugar' using errcode = '22023'; end if;
  d := replace(d, '+', '');
  if length(d) = 10 then d := '549' || d; end if;                         -- 261 555 1234 → Argentina, celular
  if d like '54%' and substr(d, 3, 1) <> '9' and length(d) = 12 then d := '549' || substr(d, 3); end if;   -- 54 261… → 54 9 261…
  if d like '54%' and length(d) <> 13 then raise exception 'BAD_WHATSAPP: un celular de Argentina lleva 54 9, el código de área y el número (ej.: +54 9 261 XXXXXXX)' using errcode = '22023'; end if;
  if d !~ '^[1-9][0-9]{9,14}$' then raise exception 'BAD_WHATSAPP: número inválido (ej.: +54 9 261 XXXXXXX)' using errcode = '22023'; end if;
  return '+' || d;
end $$;
-- estado de la ÚLTIMA excepción de la solicitud (para Comercial, Administración, Despacho y Andrea)
create or replace function public._com_exc_view(q public.com_requests) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', x.id, 'status', x.status, 'request_version', x.request_version,
    'vigente', x.status = 'PENDIENTE' and x.request_version = q.version and x.origin_status = q.status,
    'origin_status', x.origin_status, 'origin_reason', x.origin_reason, 'origin_by', public._com_label(x.origin_by), 'origin_at', x.origin_at,
    'requested_by', public._com_label(x.requested_by), 'requested_at', x.requested_at,
    'resolved_by', public._com_label(x.resolved_by), 'resolved_at', x.resolved_at, 'note', x.note, 'requested_terms', x.requested_terms)
  from public.com_exceptions x where x.request_id = q.id order by x.request_version desc, x.requested_at desc limit 1 $$;

-- ---------- _com_view: agrega 'exception' (copia de seguridad para revertir EXACTAMENTE) ----------
create table if not exists public.com_exc_backup (fn text primary key, def text not null, saved_at timestamptz not null default now());
alter table public.com_exc_backup enable row level security;
revoke all on public.com_exc_backup from public, anon, authenticated;
do $patch$ declare d text; a text := 'from public.com_request_events e where e.request_id = q.id));'; b text := 'from public.com_request_events e where e.request_id = q.id), ''exception'', public._com_exc_view(q));';
begin
  d := pg_get_functiondef('public._com_view(public.com_requests,boolean)'::regprocedure);
  if strpos(d, '''exception'', public._com_exc_view(q)') > 0 then raise notice 'excepción de Gerencia: _com_view ya ampliada'; return; end if;
  if strpos(d, a) = 0 then raise exception 'BASE_CAMBIADA: _com_view no tiene el formato esperado; no se cambia nada'; end if;
  insert into public.com_exc_backup(fn, def) values ('_com_view', d) on conflict (fn) do nothing;
  execute replace(d, a, b);
end $patch$;

-- ---------- RPC: configuración (Administración General) ----------
create or replace function public.com_exc_config() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.com_exc_settings; g public.profiles;
begin
  perform public._com_require_session();
  if not public.auth_is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into s from public.com_exc_settings where id = 'DEFAULT';
  select * into g from public.profiles where id = s.gerencia_user_id;
  return jsonb_build_object('gerencia_user_id', s.gerencia_user_id, 'gerencia', g.full_name, 'gerencia_status', g.status, 'whatsapp', s.whatsapp,
    'whatsapp_updated_by', public._com_label(s.whatsapp_updated_by), 'whatsapp_updated_at', s.whatsapp_updated_at,
    'problem', case when s.gerencia_user_id is null then 'Falta configurar el usuario de Gerencia (se carga al publicar).'
                    when g.id is null then 'El usuario de Gerencia configurado no existe.'
                    when g.status = 'INVITACION_PENDIENTE' then 'Gerencia todavía no aceptó la invitación: podrá resolver cuando ingrese por primera vez.'
                    when g.status <> 'ACTIVO' then 'El usuario de Gerencia no está activo.' end);
end $$;
-- RPC: guardar el WhatsApp (Administración General). Solo cambia el DESTINATARIO del mensaje: nunca la facultad de aprobar.
create or replace function public.com_exc_set_whatsapp(p_user uuid, p_phone text) returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.com_exc_settings; w text;
begin
  perform public._com_require_session();
  if not public.auth_is_admin() then raise exception 'FORBIDDEN: solo Administración General configura el WhatsApp de Gerencia' using errcode = '42501'; end if;
  select * into s from public.com_exc_settings where id = 'DEFAULT' for update;
  if s.gerencia_user_id is null or p_user is distinct from s.gerencia_user_id then raise exception 'NO_ES_GERENCIA: este usuario no es el de Gerencia configurado' using errcode = '42501'; end if;
  w := public._com_exc_wa(p_phone);
  if w is not distinct from s.whatsapp then return jsonb_build_object('whatsapp', w, 'changed', false); end if;
  update public.com_exc_settings set whatsapp = w, whatsapp_updated_by = auth.uid(), whatsapp_updated_at = now() where id = 'DEFAULT';
  insert into public.audit_log(actor_id, action, target_type, target_id, before, after)
  values (auth.uid(), 'COM_GERENCIA_WHATSAPP', 'profile', p_user::text, jsonb_build_object('whatsapp', s.whatsapp), jsonb_build_object('whatsapp', w));
  return jsonb_build_object('whatsapp', w, 'changed', true, 'updated_at', now());
end $$;

-- ---------- RPC: el comercial solicita (o reenvía) la excepción ----------
create or replace function public.com_exc_request(p_id uuid, p_version int) returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.profiles; q public.com_requests; s public.com_exc_settings; g public.profiles; x public.com_exceptions; ev public.com_request_events; n int; rep boolean := false; t jsonb;
begin
  perform public._com_require_session();
  me := public._com_active();
  select * into q from public.com_requests where id = p_id for update;
  if not found or me.id is null or q.requested_by <> me.id or not public.user_has_perm(me.id, 'com.request') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if q.status not in ('RECHAZADA', 'DEVUELTA') then raise exception 'NO_ELEGIBLE: solo se pide excepción de una solicitud rechazada o devuelta por Administración' using errcode = '23514'; end if;
  if p_version is null or q.version <> p_version then raise exception 'CONFLICT: la solicitud cambió; actualizá la pantalla' using errcode = '40001'; end if;
  select * into s from public.com_exc_settings where id = 'DEFAULT';
  select * into g from public.profiles where id = s.gerencia_user_id;
  if g.id is null then raise exception 'GERENCIA_SIN_CONFIGURAR: falta configurar el usuario de Gerencia. Contactá a Administración.' using errcode = '23514'; end if;
  if g.status not in ('ACTIVO', 'INVITACION_PENDIENTE') then raise exception 'GERENCIA_INACTIVA: el usuario de Gerencia no está activo. Contactá a Administración.' using errcode = '23514'; end if;
  if s.whatsapp is null then raise exception 'WHATSAPP_SIN_CONFIGURAR: El número de WhatsApp de Gerencia aún no ha sido configurado. Contactá a Administración.' using errcode = '23514'; end if;
  select * into x from public.com_exceptions where request_id = q.id and request_version = q.version;
  if found then
    if x.status <> 'PENDIENTE' then raise exception 'YA_RESUELTA: Gerencia ya resolvió la excepción de esta versión' using errcode = '40001'; end if;
    rep := true;   -- reenvío: MISMA excepción y mismo enlace; no se duplica ni se registra de nuevo
  else
    select * into ev from public.com_request_events where request_id = q.id and kind in ('RECHAZADA', 'DEVUELTA_CON_MODIFICACIONES') order by seq desc limit 1;
    t := case when q.status = 'DEVUELTA' then coalesce(ev.terms_before, q.current_terms) else q.current_terms end;
    insert into public.com_exceptions(request_id, request_version, origin_status, origin_seq, origin_reason, origin_by, origin_at, requested_terms, requested_by)
    values (q.id, q.version, q.status, ev.seq, ev.reason, ev.actor_id, ev.at, t, me.id) returning * into x;
    n := public._com_event(q.id, 'EXCEPCION_SOLICITADA', 'Canal: WhatsApp · mensaje preparado para envío (la app no puede confirmar el envío ni la lectura)', null, null);
    perform public._com_notify(q.id, n, g.id, 'EXCEPCION_SOLICITADA', 'Autorización ' || q.number || ' · excepción solicitada a Gerencia', 'Pedida por ' || public._com_label(me.id));
    insert into public.audit_log(actor_id, action, target_type, target_id, before, after)
    values (me.id, 'COM_EXCEPCION_SOLICITADA', 'com_requests', q.id::text, jsonb_build_object('status', q.status, 'version', q.version), jsonb_build_object('exception', x.id, 'canal', 'WHATSAPP'));
  end if;
  return jsonb_build_object('exception_id', x.id, 'repeated', rep, 'whatsapp', s.whatsapp, 'gerencia', g.full_name,
    'request', jsonb_build_object('number', q.number, 'kind', q.kind, 'client', q.client_snapshot->>'razon_social', 'comercial', me.full_name, 'status', q.status,
      'terms', x.requested_terms, 'reason', x.origin_reason, 'usd_ars', q.usd_ars));
end $$;

-- ---------- RPC: Andrea abre el enlace (SOLO LECTURA: abrirlo o la vista previa de WhatsApp nunca cambian nada) ----------
create or replace function public.com_exc_open(p_exc uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare x public.com_exceptions; q public.com_requests;
begin
  if not public._com_exc_is_gerencia() then return jsonb_build_object('restricted', true); end if;   -- nada de datos comerciales a terceros
  select * into x from public.com_exceptions where id = p_exc;
  if not found then return jsonb_build_object('not_found', true); end if;
  select * into q from public.com_requests where id = x.request_id;
  return jsonb_build_object('exception', public._com_exc_view(q) || jsonb_build_object('id', x.id, 'status', x.status, 'request_version', x.request_version,
      'vigente', x.status = 'PENDIENTE' and x.request_version = q.version and x.origin_status = q.status, 'resolved_by', public._com_label(x.resolved_by), 'resolved_at', x.resolved_at, 'note', x.note),
    'request', public._com_view(q, true), 'self', q.requested_by = auth.uid());
end $$;

-- ---------- RPC: Andrea resuelve (POST de la app con su sesión; atómico; sin duplicados ni decisiones contradictorias) ----------
create or replace function public.com_exc_resolve(p_exc uuid, p_decision text, p_note text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.profiles; x public.com_exceptions; q public.com_requests; d text := upper(coalesce(p_decision, '')); nt text := nullif(btrim(coalesce(p_note, '')), ''); n int; st text;
begin
  perform public._com_require_session();
  me := public._com_active();
  if not public._com_exc_is_gerencia() then raise exception 'FORBIDDEN: solo Gerencia resuelve excepciones' using errcode = '42501'; end if;
  if d not in ('APROBAR', 'RECHAZAR') then raise exception 'BAD_DECISION' using errcode = '23514'; end if;
  if length(coalesce(nt, '')) > 500 then nt := left(nt, 500); end if;
  select * into x from public.com_exceptions where id = p_exc for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  select * into q from public.com_requests where id = x.request_id for update;
  st := case d when 'APROBAR' then 'APROBADA' else 'RECHAZADA' end;
  if x.status <> 'PENDIENTE' then
    if x.status = st and x.resolved_by = me.id then   -- doble toque o reintento: misma respuesta, sin registrar dos veces
      return jsonb_build_object('id', x.id, 'status', x.status, 'request_status', q.status, 'resolved_at', x.resolved_at, 'resolved_by', public._com_label(x.resolved_by), 'repeated', true); end if;
    raise exception 'CONFLICT: la excepción ya fue resuelta (%, por %)', x.status, coalesce(public._com_label(x.resolved_by), '—') using errcode = '40001'; end if;
  if q.requested_by = me.id then raise exception 'FORBIDDEN: nadie resuelve una excepción de su propia solicitud' using errcode = '42501'; end if;
  if q.version <> x.request_version or q.status <> x.origin_status then
    raise exception 'SIN_EFECTO: la solicitud cambió después de pedir la excepción (corregida, reenviada o retirada). Este enlace ya no es válido.' using errcode = '40001'; end if;
  update public.com_exceptions set status = st, resolved_by = me.id, resolved_at = now(), note = nt where id = x.id returning * into x;
  if d = 'APROBAR' then
    -- queda APROBADA como cualquier aprobación (Despacho, cuotas y cupo por el circuito habitual); el rechazo/devolución original sigue en el historial
    update public.com_requests set status = 'APROBADA', current_terms = x.requested_terms, final_terms = x.requested_terms, decided_by = me.id, decided_at = now(),
      decided_as = 'GERENCIA_EXCEPCION', version = version + 1, updated_at = now() where id = q.id;
    n := public._com_event(q.id, 'APROBADA_EXCEPCION_GERENCIA', nt, q.current_terms, x.requested_terms);
    perform public._com_notify(q.id, n, q.requested_by, 'APROBADA_EXCEPCION_GERENCIA', 'Autorización ' || q.number || ' · APROBADA POR EXCEPCIÓN DE GERENCIA', 'Resuelta por ' || public._com_label(me.id));
  else
    n := public._com_event(q.id, 'EXCEPCION_RECHAZADA_GERENCIA', nt, null, null);   -- la solicitud sigue sin autorización (estado sin cambios)
    perform public._com_notify(q.id, n, q.requested_by, 'EXCEPCION_RECHAZADA_GERENCIA', 'Autorización ' || q.number || ' · EXCEPCIÓN RECHAZADA POR GERENCIA', 'Resuelta por ' || public._com_label(me.id));
  end if;
  insert into public.audit_log(actor_id, action, target_type, target_id, before, after)
  values (me.id, 'COM_EXCEPCION_' || st, 'com_requests', q.id::text, jsonb_build_object('status', q.status, 'version', q.version, 'exception', x.id), jsonb_build_object('decision', d, 'note', nt));
  return jsonb_build_object('id', x.id, 'status', x.status, 'request_status', case when d = 'APROBAR' then 'APROBADA' else q.status end, 'resolved_at', x.resolved_at, 'resolved_by', public._com_label(me.id), 'repeated', false);
end $$;

-- ---------- permisos de ejecución ----------
revoke all on function public._com_exc_gerencia(), public._com_exc_is_gerencia(), public._com_exc_wa(text), public._com_exc_view(public.com_requests),
  public._com_exc_guard(), public._com_exc_perm_guard(), public._com_exc_sync_perm() from public, anon, authenticated;
revoke all on function public.com_exc_config(), public.com_exc_set_whatsapp(uuid, text), public.com_exc_request(uuid, int), public.com_exc_open(uuid), public.com_exc_resolve(uuid, text, text) from public, anon;
grant execute on function public.com_exc_config(), public.com_exc_set_whatsapp(uuid, text), public.com_exc_request(uuid, int), public.com_exc_open(uuid), public.com_exc_resolve(uuid, text, text) to authenticated;
