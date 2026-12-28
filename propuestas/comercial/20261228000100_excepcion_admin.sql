CREATE OR REPLACE FUNCTION public.com_inbox(p_filter text, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
       and (st is null or q.status = any(st) or (p_filter in ('PENDIENTES','ADMINISTRACION') and q.status in ('DEVUELTA','RECHAZADA') and public.auth_is_admin() and public.user_has_perm(me.id,'com.approve') and me.id is distinct from public._com_exc_gerencia() and me.id<>q.requested_by and exists(select 1 from public.com_exc_intake i where i.request_id=q.id and i.request_version=q.version) and not exists(select 1 from public.com_exceptions e where e.request_id=q.id and e.request_version=q.version)))
     order by q.status not in ('REVISION', 'PENDIENTE'), q.updated_at desc limit greatest(1, least(coalesce(p_limit, 30), 100)) offset greatest(0, coalesce(p_offset, 0))) q), '[]'::jsonb);
end $function$
;
CREATE OR REPLACE FUNCTION public.com_list(p_scope text, p_status text DEFAULT NULL::text, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me public.profiles := public._com_active(); adm boolean := public._com_admin();
begin
  perform public._com_require_session();   -- B-W01: sesión vigente ANTES de cualquier permiso
  if me.id is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_scope = 'MIS' and not public.user_has_perm(me.id, 'com.request') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_scope = 'BANDEJA' and not (public.user_has_perm(me.id, 'com.approve') or adm) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_scope = 'TODAS' and not (adm or public._com_viewer()) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(public._com_view(q, true) order by q.status <> 'PENDIENTE', q.updated_at desc) from (
    select * from public.com_requests q where
      ((p_scope = 'MIS' and (q.requested_by = me.id or coalesce(public._com_fin_titular(q.id) = me.id,false))) or (p_scope = 'BANDEJA' and (q.assigned_approver_id = me.id or adm)) or p_scope = 'TODAS')
      and (p_status is null or q.status = p_status or (p_scope='BANDEJA' and p_status='PENDIENTE' and q.status in ('DEVUELTA','RECHAZADA') and public.auth_is_admin() and public.user_has_perm(me.id,'com.approve') and me.id is distinct from public._com_exc_gerencia() and me.id<>q.requested_by and exists(select 1 from public.com_exc_intake i where i.request_id=q.id and i.request_version=q.version) and not exists(select 1 from public.com_exceptions e where e.request_id=q.id and e.request_version=q.version))) order by q.status <> 'PENDIENTE', q.updated_at desc limit greatest(1, least(coalesce(p_limit, 30), 100)) offset greatest(0, coalesce(p_offset, 0))) q), '[]'::jsonb);
end; $function$
;
CREATE OR REPLACE FUNCTION public._com_exc_view(q com_requests)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select jsonb_build_object('status','ADMIN','requested_terms',(select case when q.status='DEVUELTA' then coalesce(e.terms_before,q.current_terms) else q.current_terms end from public.com_request_events e where e.request_id=q.id and e.kind in ('RECHAZADA','DEVUELTA_CON_MODIFICACIONES') order by e.seq desc limit 1),'origin_status',q.status,'request_version',q.version,'observation',i.observation,'can_prepare',(public.auth_is_admin() and public.user_has_perm(auth.uid(),'com.approve') and auth.uid() is distinct from public._com_exc_gerencia() and auth.uid() <> q.requested_by))
 from public.com_exc_intake i where i.request_id=q.id and i.request_version=q.version and q.status in ('RECHAZADA','DEVUELTA')
 and not exists(select 1 from public.com_exceptions e where e.request_id=q.id and e.request_version=q.version)),
 (select jsonb_build_object('observation',i.observation,'can_prepare',(public.auth_is_admin() and public.user_has_perm(auth.uid(),'com.approve') and auth.uid() is distinct from public._com_exc_gerencia() and auth.uid() <> q.requested_by),'id', x.id, 'status', x.status, 'request_version', x.request_version,
    'vigente', x.status = 'PENDIENTE' and x.request_version = q.version and x.origin_status = q.status,
    'origin_status', x.origin_status, 'origin_reason', x.origin_reason, 'origin_by', public._com_label(x.origin_by), 'origin_at', x.origin_at,
    'requested_by', public._com_label(x.requested_by), 'requested_at', x.requested_at,
    'resolved_by', public._com_label(x.resolved_by), 'resolved_at', x.resolved_at, 'note', x.note, 'requested_terms', x.requested_terms)
  from public.com_exceptions x left join public.com_exc_intake i using(request_id,request_version) where x.request_id = q.id order by x.request_version desc, x.requested_at desc limit 1)) $function$
;
create function public.com_exc_admin_approve(p_id uuid,p_version integer,p_expected jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare me public.profiles; q public.com_requests; t jsonb; asn text; n int; ev text; st text:='APROBADA'; p_reason text:='Excepción aprobada por Administración General a pedido del comercial';
begin
 perform public._com_require_session();
 me:=public._com_active();
 select * into q from public.com_requests where id=p_id for update;
 if not found or me.id is null or q.version is distinct from p_version or (q.status in ('DEVUELTA','RECHAZADA') and public.auth_is_admin() and public.user_has_perm(me.id,'com.approve') and me.id is distinct from public._com_exc_gerencia() and me.id<>q.requested_by and exists(select 1 from public.com_exc_intake i where i.request_id=q.id and i.request_version=q.version) and not exists(select 1 from public.com_exceptions e where e.request_id=q.id and e.request_version=q.version)) is not true then
 raise exception 'La excepción cambió, ya fue derivada o no tenés permiso para aprobarla' using errcode='40001'; end if;
 t:=(select case when q.status='DEVUELTA' then coalesce(e.terms_before,q.current_terms) else q.current_terms end from public.com_request_events e where e.request_id=q.id and e.kind in ('RECHAZADA','DEVUELTA_CON_MODIFICACIONES') order by e.seq desc limit 1);
 if t is null or t is distinct from p_expected then raise exception 'Las condiciones cambiaron. Actualizá la solicitud.' using errcode='40001'; end if;
 asn:=case when q.assigned_approver_id=me.id then 'APROBADOR' else 'SUPLENTE_ADMIN' end;
 update public.com_requests set status = st, current_terms = t, final_terms = case when st in ('APROBADA', 'APROBADA_MOD') then t end,
    decided_by = case when st = 'DEVUELTA' then null else me.id end, decided_at = case when st = 'DEVUELTA' then null else now() end, decided_as = case when st = 'DEVUELTA' then null else asn end,
    version = version + 1, updated_at = now() where id = q.id and version = p_version;
  ev := case st when 'APROBADA' then 'APROBADA' when 'APROBADA_MOD' then 'APROBADA_CON_MODIFICACIONES' when 'RECHAZADA' then 'RECHAZADA' else 'DEVUELTA_CON_MODIFICACIONES' end;
  n := public._com_event(q.id, ev, nullif(btrim(p_reason), ''), q.current_terms, t);
  update public.com_notifications set read_at = coalesce(read_at, now()) where request_id = q.id and kind = 'NUEVA';   -- sale de las bandejas pendientes
  perform public._com_notify(q.id, n, q.requested_by, ev, 'Autorización ' || q.number || ' · ' || 'EXCEPCIÓN APROBADA POR ADMINISTRACIÓN',
    'Resuelta por ' || public._com_label(me.id) || case when asn = 'SUPLENTE_ADMIN' then ' (asignada a ' || coalesce(public._com_label(q.assigned_approver_id), '—') || ')' else '' end);
  if asn = 'SUPLENTE_ADMIN' then perform public._com_notify(q.id, n, q.assigned_approver_id, 'RESUELTA_POR_SUPLENTE', 'Autorización ' || q.number || ' resuelta por ' || public._com_label(me.id), ev); end if;
  insert into public.audit_log(actor_id, action, target_type, target_id, before, after) values (me.id, 'COM_EXCEPCION_APROBADA_ADMIN', 'com_requests', q.id::text,
    jsonb_build_object('terms', q.current_terms, 'assigned_approver', q.assigned_approver_id), jsonb_build_object('terms', t, 'decided_as', asn, 'reason', p_reason));
  return jsonb_build_object('id', q.id, 'status', st, 'decided_as', asn, 'version', q.version + 1);
end; $$;
revoke all on function public.com_exc_admin_approve(uuid,integer,jsonb) from public,anon;
grant execute on function public.com_exc_admin_approve(uuid,integer,jsonb) to authenticated;