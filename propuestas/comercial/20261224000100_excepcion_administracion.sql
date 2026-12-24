create table public.com_exc_intake (
 request_id uuid references public.com_requests(id), request_version int,
 observation text check(length(observation)<=500), created_at timestamptz default now(),
 primary key(request_id,request_version));
alter table public.com_exc_intake enable row level security;
revoke all on public.com_exc_intake from public,anon,authenticated;
revoke execute on function public.com_exc_request(uuid,int) from public,anon,authenticated;
create or replace function public.com_exc_submit(p_id uuid, p_version int,p_observation text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.profiles; q public.com_requests; n int;
begin
  perform public._com_require_session();
  me := public._com_active();
  select * into q from public.com_requests where id = p_id for update;
  if not found or me.id is null or q.requested_by <> me.id or not public.user_has_perm(me.id, 'com.request') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if q.status not in ('RECHAZADA', 'DEVUELTA') then raise exception 'NO_ELEGIBLE: solo se pide excepción de una solicitud rechazada o devuelta por Administración' using errcode = '23514'; end if;
  if p_version is null or q.version <> p_version then raise exception 'CONFLICT: la solicitud cambió; actualizá la pantalla' using errcode = '40001'; end if;

  if exists(select 1 from public.com_exceptions where request_id=q.id and request_version=q.version) then raise exception 'Excepción ya registrada'; end if;
  insert into public.com_exc_intake values(q.id,q.version,nullif(btrim(p_observation),''),now()) on conflict do nothing;
  if not found then return jsonb_build_object('repeated',true); end if;
  n:=public._com_event(q.id,'EXCEPCION_ADMIN','Solicitud de excepción a Administración',null,null);
  insert into public.com_notifications(user_id,request_id,event_seq,kind,title,body)
    select p.id,q.id,n,'EXCEPCION_ADMIN','Autorización '||q.number||' · Excepción para revisar',
      me.full_name||' solicita elevar el pedido a Gerencia.'
    from public.profiles p where p.role='ADMIN' and p.status='ACTIVO' and p.id<>me.id
    and p.id is distinct from public._com_exc_gerencia() and public.user_has_perm(p.id,'com.approve');
  if not found then raise exception 'No hay administradores disponibles'; end if;
  return jsonb_build_object('repeated',false);
end $$;
create or replace function public.com_exc_prepare(p_id uuid, p_version int) returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.profiles; q public.com_requests; s public.com_exc_settings; g public.profiles; x public.com_exceptions; ev public.com_request_events; n int; rep boolean := false; t jsonb;
begin
  perform public._com_require_session();
  me := public._com_active();
  select * into q from public.com_requests where id = p_id for update;
  if not found or me.id is null or (public.auth_is_admin() and public.user_has_perm(auth.uid(),'com.approve') and auth.uid() is distinct from public._com_exc_gerencia() and auth.uid() <> q.requested_by) is not true or not exists(select 1 from public.com_exc_intake where request_id=q.id and request_version=q.version) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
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
    values (q.id, q.version, q.status, ev.seq, ev.reason, ev.actor_id, ev.at, t, q.requested_by) returning * into x;
    n := public._com_event(q.id, 'EXCEPCION_SOLICITADA', 'Canal: WhatsApp · mensaje preparado para envío (la app no puede confirmar el envío ni la lectura)', null, null);
    perform public._com_notify(q.id, n, g.id, 'EXCEPCION_SOLICITADA', 'Autorización ' || q.number || ' · excepción solicitada a Gerencia', 'Pedida por ' || public._com_label(q.requested_by));
    insert into public.audit_log(actor_id, action, target_type, target_id, before, after)
    values (me.id, 'COM_EXCEPCION_SOLICITADA', 'com_requests', q.id::text, jsonb_build_object('status', q.status, 'version', q.version), jsonb_build_object('exception', x.id, 'canal', 'WHATSAPP'));
  end if;
  return jsonb_build_object('exception_id', x.id, 'repeated', rep, 'whatsapp', s.whatsapp, 'gerencia', g.full_name,
    'request', jsonb_build_object('number', q.number, 'kind', q.kind, 'client', q.client_snapshot->>'razon_social', 'comercial', (select full_name from public.profiles where id=q.requested_by), 'observation',(select observation from public.com_exc_intake where request_id=q.id and request_version=q.version), 'status', q.status,
      'terms', x.requested_terms, 'reason', x.origin_reason, 'usd_ars', q.usd_ars));
end $$;
create or replace function public._com_exc_view(q public.com_requests) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('status','ADMIN','origin_status',q.status,'request_version',q.version,'observation',i.observation,'can_prepare',(public.auth_is_admin() and public.user_has_perm(auth.uid(),'com.approve') and auth.uid() is distinct from public._com_exc_gerencia() and auth.uid() <> q.requested_by))
 from public.com_exc_intake i where i.request_id=q.id and i.request_version=q.version and q.status in ('RECHAZADA','DEVUELTA')
 and not exists(select 1 from public.com_exceptions e where e.request_id=q.id and e.request_version=q.version)),
 (select jsonb_build_object('observation',i.observation,'can_prepare',(public.auth_is_admin() and public.user_has_perm(auth.uid(),'com.approve') and auth.uid() is distinct from public._com_exc_gerencia() and auth.uid() <> q.requested_by),'id', x.id, 'status', x.status, 'request_version', x.request_version,
    'vigente', x.status = 'PENDIENTE' and x.request_version = q.version and x.origin_status = q.status,
    'origin_status', x.origin_status, 'origin_reason', x.origin_reason, 'origin_by', public._com_label(x.origin_by), 'origin_at', x.origin_at,
    'requested_by', public._com_label(x.requested_by), 'requested_at', x.requested_at,
    'resolved_by', public._com_label(x.resolved_by), 'resolved_at', x.resolved_at, 'note', x.note, 'requested_terms', x.requested_terms)
  from public.com_exceptions x left join public.com_exc_intake i using(request_id,request_version) where x.request_id = q.id order by x.request_version desc, x.requested_at desc limit 1)) $$;
create or replace function public.com_exc_open(p_exc uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare x public.com_exceptions; q public.com_requests;
begin
  if not public._com_exc_is_gerencia() then return jsonb_build_object('restricted', true); end if;   -- nada de datos comerciales a terceros
  select * into x from public.com_exceptions where id = p_exc;
  if not found then return jsonb_build_object('not_found', true); end if;
  select * into q from public.com_requests where id = x.request_id;
  return jsonb_build_object('exception', public._com_exc_view(q) || jsonb_build_object('observation',(select observation from public.com_exc_intake where request_id=q.id and request_version=x.request_version),'id', x.id, 'status', x.status, 'request_version', x.request_version,
      'vigente', x.status = 'PENDIENTE' and x.request_version = q.version and x.origin_status = q.status, 'resolved_by', public._com_label(x.resolved_by), 'resolved_at', x.resolved_at, 'note', x.note),
    'request', public._com_view(q, true), 'self', q.requested_by = auth.uid());
end $$;

revoke all on function public.com_exc_submit(uuid,int,text),public.com_exc_prepare(uuid,int) from public,anon;
grant execute on function public.com_exc_submit(uuid,int,text),public.com_exc_prepare(uuid,int) to authenticated;
