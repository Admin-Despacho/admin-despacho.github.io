-- =====================================================================================================================
-- AUTORIZACIONES COMERCIALES · HORARIOS Y REEMPLAZOS DE APROBADORES · V2 DEFINITIVA (15/12/2026) · después de 20261214000100 · NO APLICADA
-- Aprobado por Administración (15/12/2026, Franco):
--   · Cada aprobador tiene horario de lunes a viernes y de sábado (vacío = ese día no trabaja; domingo nadie).
--   · Cada titular tiene un REEMPLAZO. Si llega una solicitud cuando el titular está fuera de su horario y el reemplazo SÍ está trabajando,
--     se asigna al reemplazo y la alarma arranca por él (ej.: carteras de Franco entre 8 y 9 → Wilfredo).
--   · Cuando el titular INGRESA, lo que sigue PENDIENTE vuelve a él: se le asigna, se le avisa y la alarma arranca de nuevo por él.
--     Lo que el reemplazo ya resolvió queda resuelto. Lo que llegó cuando el titular ya se había retirado queda con el reemplazo.
--   · Fuera del horario laboral (ni titular ni reemplazo trabajando) se respeta la asignación de siempre.
-- Sin horario cargado para el titular, nada cambia. Interruptor: com_settings.hours_enabled. Hora de Argentina del servidor.
-- V2: un reemplazo que todavía no está habilitado (p. ej. INVITACION_PENDIENTE) o sin permiso efectivo de aprobar se puede CONFIGURAR, pero
--     NUNCA recibe solicitudes: se conserva la asignación válida y Administración ve el aviso. Cuando se activa, entra solo al circuito.
--     Una solicitud nunca queda asignada solo a un usuario inactivo: si el reemplazo deja de estar habilitado, vuelve al titular habilitado.
-- Cambios sobre funciones existentes (respaldadas, reemplazo de texto con verificación; si no coinciden, ABORTA sin tocar nada):
--   com_create_request → el aviso «NUEVA», el nombre devuelto y un evento de historial usan el aprobador EFECTIVO.
--   com_alarm_escalate_due (tarea por minuto que YA existe) → además devuelve al titular lo pendiente cuando ingresa.
-- Sin pg_cron nuevo, sin Edge Functions, sin consultas nuevas desde la app. Reversión: REVERSION_HORARIOS_APROBADORES.sql
-- =====================================================================================================================
begin;
set local lock_timeout = '5s';
do $guard$ begin
  if to_regprocedure('public._com_alarm_rotate_due()') is null then raise exception 'FALTA_20261214000100: la alarma de nueva solicitud no está aplicada. No se modificó nada.'; end if;
  if to_regclass('public.com_approver_hours') is not null then raise exception 'YA_APLICADA. No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public.com_create_request(text,uuid,text,jsonb,text,text)'::regprocedure), 'perform public._com_notify(q.id, n, rt.approver_user_id, ''NUEVA''') = 0
     or strpos(pg_get_functiondef('public.com_create_request(text,uuid,text,jsonb,text,text)'::regprocedure), '''approver'', public._com_label(rt.approver_user_id)') = 0
     or strpos(pg_get_functiondef('public.com_create_request(text,uuid,text,jsonb,text,text)'::regprocedure), 'n := public._com_event(q.id, ''PENDIENTE'', null, null, null);') = 0
     or strpos(pg_get_functiondef('public.com_alarm_escalate_due()'::regprocedure), '  n := n + public._com_alarm_rotate_due();') = 0 then
    raise exception 'BASE_CAMBIADA: com_create_request o com_alarm_escalate_due no son las esperadas. No se modificó nada.'; end if;
end $guard$;

create table if not exists public.com_hours_backup(k text primary key, def text not null, at timestamptz not null default now());
alter table public.com_hours_backup enable row level security; revoke all on public.com_hours_backup from public, anon, authenticated;
insert into public.com_hours_backup(k, def) values
  ('com_create_request', pg_get_functiondef('public.com_create_request(text,uuid,text,jsonb,text,text)'::regprocedure)),
  ('com_alarm_escalate_due', pg_get_functiondef('public.com_alarm_escalate_due()'::regprocedure)) on conflict (k) do nothing;

alter table public.com_settings add column if not exists hours_enabled boolean not null default true;
create table public.com_approver_hours (
  user_id uuid primary key references public.profiles(id),
  lv_in time, lv_out time, sa_in time, sa_out time,          -- lunes a viernes / sábado; vacío = no trabaja ese día
  substitute uuid references public.profiles(id),             -- reemplazo cuando el titular está fuera de horario
  updated_by uuid, updated_at timestamptz not null default now(),
  constraint com_hours_lv check ((lv_in is null) = (lv_out is null) and (lv_in is null or lv_in < lv_out)),
  constraint com_hours_sa check ((sa_in is null) = (sa_out is null) and (sa_in is null or sa_in < sa_out)),
  constraint com_hours_sub check (substitute is null or substitute <> user_id));
alter table public.com_approver_hours enable row level security; revoke all on public.com_approver_hours from public, anon, authenticated;
alter table public.com_requests add column if not exists hours_titular uuid, add column if not exists hours_return_at timestamptz, add column if not exists hours_returned_at timestamptz;
create index if not exists com_requests_hours_return on public.com_requests(hours_return_at) where hours_titular is not null and hours_returned_at is null;

-- horario del día (hora argentina) de un usuario: null = sin horario cargado; [null,null] = ese día no trabaja
create or replace function public._com_hours_day(u uuid, t timestamptz) returns time[] language sql stable security definer set search_path to 'public' as $f$
  select case extract(isodow from t at time zone 'America/Argentina/Buenos_Aires')::int when 7 then array[null, null]::time[] when 6 then array[h.sa_in, h.sa_out] else array[h.lv_in, h.lv_out] end
    from public.com_approver_hours h where h.user_id = u $f$;
create or replace function public._com_hours_in(u uuid, t timestamptz) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select (d[1] is not null and (t at time zone 'America/Argentina/Buenos_Aires')::time >= d[1] and (t at time zone 'America/Argentina/Buenos_Aires')::time < d[2])
    from (select public._com_hours_day(u, t) d) x $f$;
create or replace function public._com_hours_ok(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select u is not null and exists (select 1 from public.profiles p where p.id = u and p.status = 'ACTIVO') and public.user_has_perm(u, 'com.approve') $f$;
-- puede llegar a aprobar (rol u otorgamiento), aunque hoy no esté ACTIVO: solo para CONFIGURAR y avisar; para asignar se exige _com_hours_ok
do $cap$ begin
  if to_regclass('public.user_permission_overrides') is not null then
    execute $q$create or replace function public._com_hours_capable(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
      select exists (select 1 from public.profiles p join public.role_permissions rp on rp.role_code = p.role where p.id = u and rp.permission_code = 'com.approve')
          or exists (select 1 from public.user_permission_overrides o where o.user_id = u and o.permission_code = 'com.approve' and o.granted) $f$$q$;
  else
    execute $q$create or replace function public._com_hours_capable(u uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
      select exists (select 1 from public.profiles p join public.role_permissions rp on rp.role_code = p.role where p.id = u and rp.permission_code = 'com.approve') $f$$q$;
  end if;
end $cap$;
-- por qué un usuario NO puede recibir hoy solicitudes (null = puede)
create or replace function public._com_hours_why(u uuid) returns text language sql stable security definer set search_path to 'public' as $f$
  select case when p.id is null then 'usuario inexistente' when p.status <> 'ACTIVO' then 'cuenta ' || p.status || ' (todavía no habilitada)'
              when not public.user_has_perm(u, 'com.approve') then 'sin permiso efectivo para aprobar' end
    from (select 1) x left join public.profiles p on p.id = u $f$;
-- aprobador efectivo: titular en horario → titular; titular fuera y reemplazo trabajando → reemplazo (+ hora de regreso si el titular ingresa hoy más tarde)
create or replace function public._com_hours_pick(p_titular uuid, t timestamptz) returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare h public.com_approver_hours; d time[]; ahora time := (t at time zone 'America/Argentina/Buenos_Aires')::time;
begin
  if not coalesce((select hours_enabled from public.com_settings where id = 'DEFAULT'), false) then return jsonb_build_object('approver', p_titular); end if;
  select * into h from public.com_approver_hours where user_id = p_titular;
  if not found or coalesce(public._com_hours_in(p_titular, t), true) or not public._com_hours_ok(h.substitute) or not coalesce(public._com_hours_in(h.substitute, t), false) then
    return jsonb_build_object('approver', p_titular); end if;
  d := public._com_hours_day(p_titular, t);
  return jsonb_build_object('approver', h.substitute, 'titular', p_titular,
    'return_at', case when d[1] is not null and ahora < d[1] then ((t at time zone 'America/Argentina/Buenos_Aires')::date + d[1]) at time zone 'America/Argentina/Buenos_Aires' end,
    'motivo', 'Reemplazo de ' || split_part(public._com_label(p_titular), ' — ', 1) || ' fuera de horario' ||
      case when d[1] is not null and ahora < d[1] then ' (ingresa ' || to_char(d[1], 'HH24:MI') || '; si sigue pendiente vuelve a él)' when d[1] is null then ' (hoy no trabaja)' else ' (ya se retiró)' end);
end $function$;
revoke all on function public._com_hours_day(uuid, timestamptz), public._com_hours_in(uuid, timestamptz), public._com_hours_ok(uuid), public._com_hours_capable(uuid), public._com_hours_why(uuid), public._com_hours_pick(uuid, timestamptz) from public, anon, authenticated;

-- al CREAR una solicitud pendiente: si corresponde, se asigna al reemplazo ANTES de guardarla (la alarma ya arranca por él). Nunca bloquea.
create or replace function public._com_hours_on_insert() returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare p jsonb;
begin
  begin
    p := public._com_hours_pick(new.assigned_approver_id, now());
    if (p->>'approver')::uuid is distinct from new.assigned_approver_id then
      new.hours_titular := new.assigned_approver_id; new.assigned_approver_id := (p->>'approver')::uuid; new.hours_return_at := (p->>'return_at')::timestamptz;
    end if;
  exception when others then
    insert into public.audit_log(actor_id, action, target_type, target_id, after) values (new.requested_by, 'COM_HORARIO_ERROR', 'com_request', coalesce(new.id::text, new.op_id), jsonb_build_object('error', sqlerrm));
  end;
  return new;
end $function$;
revoke all on function public._com_hours_on_insert() from public, anon, authenticated;
create trigger com_requests_hours_assign before insert on public.com_requests for each row when (new.status = 'PENDIENTE' and new.assigned_approver_id is not null) execute function public._com_hours_on_insert();

-- al INGRESAR el titular: lo pendiente vuelve a él (lo ejecuta la tarea por minuto existente). El cambio de aprobador reinicia la alarma por él.
create or replace function public._com_hours_return_due() returns int language plpgsql security definer set search_path to 'public' as $function$
declare q public.com_requests; n int := 0; s int;
begin
  for q in select * from public.com_requests where hours_titular is not null and hours_returned_at is null
             and (hours_return_at <= now() or (status = 'PENDIENTE' and not public._com_hours_ok(assigned_approver_id)))   -- V2: reemplazo que dejó de estar habilitado
           order by hours_return_at nulls first for update skip locked loop
    if q.status <> 'PENDIENTE' or not public._com_hours_ok(q.hours_titular) then
      update public.com_requests set hours_returned_at = now() where id = q.id;   -- ya resuelta o titular sin permiso: queda como está
      continue; end if;
    update public.com_requests set assigned_approver_id = q.hours_titular, hours_returned_at = now(), version = version + 1, updated_at = now() where id = q.id;
    s := public._com_event(q.id, 'DEVUELTA_AL_TITULAR', case when public._com_hours_ok(q.assigned_approver_id)
           then 'Ingresó ' || split_part(public._com_label(q.hours_titular), ' — ', 1) || ': vuelve al titular porque ' || split_part(public._com_label(q.assigned_approver_id), ' — ', 1) || ' no la resolvió.'
           else 'Vuelve al titular: ' || split_part(public._com_label(q.assigned_approver_id), ' — ', 1) || ' ya no está habilitado (' || coalesce(public._com_hours_why(q.assigned_approver_id), '—') || ').' end, null, null);
    perform public._com_notify(q.id, s, q.hours_titular, 'NUEVA', 'Autorización ' || q.number || ' vuelve a vos',
      (case when q.kind = 'FINANCIACION' then 'Financiación propia' else 'Aceptación de e-cheq' end) || ' · ' || coalesce(q.client_snapshot->>'razon_social', '') || ' · sigue pendiente');
    n := n + 1;
  end loop;
  return n;
end $function$;
revoke all on function public._com_hours_return_due() from public, anon, authenticated;

do $install$ declare f text; begin
  f := pg_get_functiondef('public.com_create_request(text,uuid,text,jsonb,text,text)'::regprocedure);
  f := replace(f, 'n := public._com_event(q.id, ''PENDIENTE'', null, null, null);',
    'n := public._com_event(q.id, ''PENDIENTE'', null, null, null);' || chr(10) ||
    '  if q.hours_titular is not null then n := public._com_event(q.id, ''ASIGNADA_POR_HORARIO'', (public._com_hours_pick(q.hours_titular, q.created_at))->>''motivo'', null, null); end if;   -- 15/12: horario');
  f := replace(f, 'perform public._com_notify(q.id, n, rt.approver_user_id, ''NUEVA''', 'perform public._com_notify(q.id, n, q.assigned_approver_id, ''NUEVA''');
  f := replace(f, '''approver'', public._com_label(rt.approver_user_id)', '''approver'', public._com_label(q.assigned_approver_id)');
  if strpos(f, 'ASIGNADA_POR_HORARIO') = 0 or strpos(f, 'rt.approver_user_id, ''NUEVA''') > 0 then raise exception 'NO_SE_PUDO_AMPLIAR com_create_request'; end if;
  execute f;
  f := pg_get_functiondef('public.com_alarm_escalate_due()'::regprocedure);
  f := replace(f, '  n := n + public._com_alarm_rotate_due();', '  n := n + public._com_hours_return_due();   -- 15/12: lo pendiente vuelve al titular cuando ingresa' || chr(10) || '  n := n + public._com_alarm_rotate_due();');
  if strpos(f, '_com_hours_return_due()') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR com_alarm_escalate_due'; end if;
  execute f;
end $install$;

-- ===== Administración (solo Administradores Generales) =====
create or replace function public.com_hours_list() returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
begin
  perform public._com_require_session();
  if not public._com_admin() then raise exception 'FORBIDDEN: solo Administración' using errcode = '42501'; end if;
  return jsonb_build_object('enabled', (select hours_enabled from public.com_settings where id = 'DEFAULT'),
    'items', coalesce((select jsonb_agg(jsonb_build_object('user_id', p.id, 'name', public._com_label(p.id), 'email', p.email, 'status', p.status,
       'habilitado', public._com_hours_ok(p.id), 'motivo_no_habilitado', public._com_hours_why(p.id),
       'lv_in', to_char(h.lv_in, 'HH24:MI'), 'lv_out', to_char(h.lv_out, 'HH24:MI'), 'sa_in', to_char(h.sa_in, 'HH24:MI'), 'sa_out', to_char(h.sa_out, 'HH24:MI'),
       'substitute', h.substitute, 'substitute_name', public._com_label(h.substitute), 'substitute_email', (select email from public.profiles where id = h.substitute),
       'aviso', case when h.substitute is not null and not public._com_hours_ok(h.substitute) then 'El reemplazo ' || split_part(public._com_label(h.substitute), ' — ', 1) || ' no recibe solicitudes: ' ||
         coalesce(public._com_hours_why(h.substitute), '—') || '. Mientras tanto se respeta la asignación de siempre.' end,
       'ahora_en_horario', public._com_hours_in(p.id, now()), 'updated_at', h.updated_at, 'updated_by', public._com_label(h.updated_by)) order by p.full_name, p.email)
      from public.profiles p left join public.com_approver_hours h on h.user_id = p.id
     where p.status in ('ACTIVO', 'INVITACION_PENDIENTE') and public._com_hours_capable(p.id)), '[]'::jsonb));
end $function$;
create or replace function public.com_hours_set(p_user uuid, p_lv_in text, p_lv_out text, p_sa_in text, p_sa_out text, p_substitute uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare me uuid := auth.uid(); antes jsonb; r public.com_approver_hours;
begin
  perform public._com_require_session();
  if not public._com_admin() then raise exception 'FORBIDDEN: solo Administración' using errcode = '42501'; end if;
  if not public._com_hours_capable(p_user) then raise exception 'NOT_APPROVER: el usuario no tiene permiso para aprobar' using errcode = '23514'; end if;
  if p_substitute is not null and (p_substitute = p_user or not public._com_hours_capable(p_substitute)) then raise exception 'BAD_SUBSTITUTE: el reemplazo debe ser otro usuario con permiso para aprobar' using errcode = '23514'; end if;
  select to_jsonb(h) into antes from public.com_approver_hours h where user_id = p_user;
  begin
    insert into public.com_approver_hours(user_id, lv_in, lv_out, sa_in, sa_out, substitute, updated_by, updated_at)
    values (p_user, nullif(p_lv_in, '')::time, nullif(p_lv_out, '')::time, nullif(p_sa_in, '')::time, nullif(p_sa_out, '')::time, p_substitute, me, now())
    on conflict (user_id) do update set lv_in = excluded.lv_in, lv_out = excluded.lv_out, sa_in = excluded.sa_in, sa_out = excluded.sa_out, substitute = excluded.substitute, updated_by = me, updated_at = now()
    returning * into r;
  exception when check_violation then raise exception 'BAD_HOURS: completá ingreso y salida (el ingreso antes que la salida), o dejá los dos vacíos' using errcode = '23514';
            when invalid_datetime_format then raise exception 'BAD_HOURS: hora inválida (usá HH:MM)' using errcode = '23514'; end;
  insert into public.audit_log(actor_id, action, target_type, target_id, before, after) values (me, 'COM_HORARIO_APROBADOR', 'profile', p_user::text, antes, to_jsonb(r));
  return jsonb_build_object('ok', true, 'aviso', case when p_substitute is not null and not public._com_hours_ok(p_substitute) then 'Guardado. ' || split_part(public._com_label(p_substitute), ' — ', 1) ||
    ' todavía no recibe solicitudes (' || coalesce(public._com_hours_why(p_substitute), '—') || '): mientras tanto se respeta la asignación de siempre.' end,
    'aviso_titular', case when not public._com_hours_ok(p_user) then split_part(public._com_label(p_user), ' — ', 1) || ' todavía no está habilitado (' || coalesce(public._com_hours_why(p_user), '—') || ').' end);
end $function$;
create or replace function public.com_hours_set_enabled(p_on boolean) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
begin
  perform public._com_require_session();
  if not public._com_admin() then raise exception 'FORBIDDEN: solo Administración' using errcode = '42501'; end if;
  update public.com_settings set hours_enabled = coalesce(p_on, false) where id = 'DEFAULT';
  insert into public.audit_log(actor_id, action, target_type, target_id, after) values (auth.uid(), 'COM_HORARIOS_INTERRUPTOR', 'com_settings', 'DEFAULT', jsonb_build_object('hours_enabled', p_on));
  return jsonb_build_object('ok', true, 'enabled', coalesce(p_on, false));
end $function$;
revoke all on function public.com_hours_list(), public.com_hours_set(uuid, text, text, text, text, uuid), public.com_hours_set_enabled(boolean) from public, anon;
grant execute on function public.com_hours_list(), public.com_hours_set(uuid, text, text, text, text, uuid), public.com_hours_set_enabled(boolean) to authenticated;
commit;
