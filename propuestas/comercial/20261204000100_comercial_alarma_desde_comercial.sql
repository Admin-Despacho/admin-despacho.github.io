-- =====================================================================================================================
-- AUTORIZACIONES COMERCIALES · «SOLICITAR APROBACIÓN URGENTE» TAMBIÉN DESDE COMERCIAL (04/12/2026). Después de 001300 (aplicada en producción).
-- REUTILIZA el circuito vigente de la alarma desde la solicitud (com_alarm_raise_request): mismo registro de operaciones (idempotencia), UNA alarma
-- activa por autorización (índice + cerrojo por request_id, compartido con Despacho y REVISAR), mismo motivo obligatorio, mismos canales
-- (campana + push), mismo escalamiento del servidor (pg_cron, alarm_escalate_seconds) y misma atención (com_alarm_attend).
--  · El Comercial que CARGÓ la autorización (com.request) puede pedir la urgencia SOLO para su solicitud PENDIENTE. Otra solicitud → FORBIDDEN
--    (igual que inexistente: no se revela). Despacho (com.track) y el Administrador General, como hasta ahora.
--  · Primer aviso: el APROBADOR ASIGNADO a esa solicitud (activo y con com.approve). Si falta o no está activo → el RESPALDO que ya usa Despacho
--    (destinatario inicial configurado). Despacho conserva su destinatario configurado. La respuesta informa a quién se avisó, por qué y el
--    resultado REAL del aviso (campana registrada o error; push encolado y dispositivos activos del destinatario).
--  · Resolver la autorización (aprobar, aprobar con cambios, rechazar, devolver o cancelar) FINALIZA la alarma activa: queda CANCELADA con evento
--    CANCELADA (motivo FINALIZADA_POR_RESOLUCION), no escala y sus push pendientes se omiten. Atender una alarma finalizada responde FINALIZADA (no CONFLICT).
--  · com_request_alarm informa quién la pidió (con su rol), a quién se avisó, el estado del aviso y si ESTE usuario puede pedirla (can_raise).
-- No crea tablas ni modifica alarmas existentes. Huellas verificadas: no se aplica si las funciones no son las de producción del 04/12.
-- Reversión: REVERSION_ALARMA_DESDE_COMERCIAL.sql (restaura las 4 funciones exactas y quita el disparador).
-- =====================================================================================================================
BEGIN;
SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '60s';
DO $guard$ BEGIN
  IF to_regprocedure('public._com_alarm_close_on_resolution()') IS NOT NULL THEN RAISE EXCEPTION 'YA_APLICADA. No se modificó nada.'; END IF;
  IF md5(pg_get_functiondef('public.com_alarm_raise_request(uuid,text,text)'::regprocedure)) <> '533cf731fcace42af558842a72d1de34'
  OR md5(pg_get_functiondef('public._com_alarm_role(public.com_alarms,uuid)'::regprocedure)) <> '05028680609e01d0804f72ed66fe9e37'
  OR md5(pg_get_functiondef('public.com_request_alarm(uuid)'::regprocedure)) <> 'b3d3e80dfacd7fbd29ad6612033608b7'
  OR md5(pg_get_functiondef('public.com_alarm_attend(uuid,integer)'::regprocedure)) <> 'd0e086d356e05e2d042affd1d22484dd' THEN
    RAISE EXCEPTION 'BASE_CAMBIADA: las funciones de la alarma no coinciden con las de producción del 04/12. No se modificó nada.'; END IF;
END $guard$;

-- papel frente a la alarma: el SOLICITANTE puede ser Despacho (com.track) o el Comercial que cargó la autorización (com.request). Nunca atiende.
create or replace function public._com_alarm_role(a com_alarms, p_me uuid) returns text language sql stable security definer set search_path to 'public' as $function$
  select case
    when p_me = a.initial_user and public.user_has_perm(p_me, 'com.approve') then 'DESTINATARIO_INICIAL'
    when p_me = any(a.escalated_to) and public.user_has_perm(p_me, 'com.approve') then 'ESCALAMIENTO'
    when p_me = auth.uid() and public._com_admin() then 'ADMINISTRADOR_GENERAL'
    when p_me = a.raised_by and public.user_has_perm(p_me, 'com.track') then 'SOLICITANTE'
    when p_me = a.raised_by and public.user_has_perm(p_me, 'com.request')
         and exists (select 1 from public.com_requests q where q.id = a.request_id and q.requested_by = p_me) then 'SOLICITANTE' end;
$function$;

-- resultado REAL del aviso inicial de una alarma (campana y push), para la respuesta y para el detalle
create or replace function public._com_alarm_delivery(a com_alarms) returns jsonb language sql stable security definer set search_path to 'public' as $function$
  select jsonb_build_object('destinatario', public._com_label(a.initial_user),
    'campana', coalesce((select case e.kind when 'NOTIFICADO' then 'REGISTRADA' else 'ERROR' end from public.com_alarm_events e
                          where e.alarm_id = a.id and e.recipient_id = a.initial_user and e.kind in ('NOTIFICADO', 'ERROR') order by e.id limit 1), 'SIN_REGISTRO'),
    'push', (select j.status from public.com_alarm_events e join public.push_jobs j on j.notification_id = e.notification_id
              where e.alarm_id = a.id and e.recipient_id = a.initial_user and e.kind = 'NOTIFICADO' order by e.id limit 1),
    'push_error', (select j.last_error from public.com_alarm_events e join public.push_jobs j on j.notification_id = e.notification_id
              where e.alarm_id = a.id and e.recipient_id = a.initial_user and e.kind = 'NOTIFICADO' order by e.id limit 1),
    'dispositivos', (select count(*)::int from public.push_subscriptions s where s.user_id = a.initial_user and s.revoked_at is null),
    'origen', coalesce((select e.detail->>'destinatario_inicial' from public.com_alarm_events e where e.alarm_id = a.id and e.kind = 'CREADA' order by e.id limit 1), 'CONFIGURADO'));
$function$;

create or replace function public.com_alarm_raise_request(p_request uuid, p_reason text, p_op_id text) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare me public.profiles := public._com_active(); q public.com_requests; a public.com_alarms; o public.com_alarm_ops; ini uuid; st public.com_settings;
  op text := btrim(coalesce(p_op_id, '')); res jsonb; cname text; ref text; okey text; despacho boolean; origen text; motivo_resp text;
  aviso constant text := 'Ese identificador de operación ya se usó para otra operación. Reintentá desde la pantalla.';
begin
  perform public._com_require_session();   -- sesión vigente ANTES de cualquier permiso
  despacho := me.id is not null and (public.user_has_perm(me.id, 'com.track') or public._com_admin());
  -- 04/12/2026: también el Comercial (com.request); que la solicitud sea SUYA se verifica al leerla (paso 2), antes de revelar nada
  if me.id is null or not (despacho or public.user_has_perm(me.id, 'com.request')) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_request is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if length(op) < 6 then raise exception 'BAD_OP: falta el identificador de la operación' using errcode = '22023'; end if;
  okey := 'SOL:' || p_request::text;
  -- 1) IDEMPOTENCIA (mismo registro que REVISAR): la misma operación devuelve SIEMPRE la misma respuesta; reutilizarla para otra cosa se rechaza
  perform pg_advisory_xact_lock(hashtext('com_alarm_op:' || op));
  select * into o from public.com_alarm_ops where op_id = op;
  if found then
    if o.user_id = me.id and o.order_ref = okey and o.sheet_key = 'AUTORIZACION' then return o.result || jsonb_build_object('repeated', true); end if;
    if o.alarm_id is not null then
      insert into public.com_alarm_events(alarm_id, kind, actor_id, detail) values (o.alarm_id, 'OP_ID_REUTILIZADO_RECHAZADO', me.id, jsonb_build_object('op_id', op, 'solicitud_pedida', p_request));
    end if;
    insert into public.audit_log(actor_id, action, target_type, target_id, after) values (me.id, 'COM_ALARM_OP_ID_REUSE', 'com_alarm_ops', op, jsonb_build_object('solicitud', p_request));
    return jsonb_build_object('ok', false, 'code', 'OP_ID_CONFLICT', 'message', aviso);
  end if;
  -- 2) la SOLICITUD se lee del SERVIDOR por su identificador y se BLOQUEA (una decisión simultánea espera o ya se ve aplicada)
  select * into q from public.com_requests where id = p_request for update;
  if not found then raise exception 'FORBIDDEN' using errcode = '42501'; end if;   -- inexistente = sin acceso (no se revela existencia)
  -- 04/12/2026: el Comercial SOLO para la autorización que él cargó (una ajena responde igual que una inexistente)
  if not despacho and q.requested_by is distinct from me.id then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  ref := q.number;
  if q.status <> 'PENDIENTE' then   -- se resolvió (o se devolvió) mientras se escribía el motivo: NO se envía; se informa el estado vigente
    res := jsonb_build_object('ok', false, 'code', 'NOT_PENDING', 'status', q.status, 'number', q.number,
      'message', 'La autorización ' || q.number || ' ya no está pendiente de aprobación (' || q.status || '). No se envió la alarma.');
    insert into public.com_alarm_ops(op_id, user_id, order_ref, sheet_key, alarm_id, result) values (op, me.id, okey, 'AUTORIZACION', null, res);
    return res || jsonb_build_object('repeated', false);
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 10 then raise exception 'REASON_REQUIRED: indicá el motivo (al menos 10 caracteres)' using errcode = '23514'; end if;
  -- 3) UNA sola alarma ACTIVA por AUTORIZACIÓN: se identifica SOLO por su request_id. Comercial, Despacho y REVISAR toman el MISMO cerrojo.
  perform pg_advisory_xact_lock(hashtext('com_alarm_req:' || q.id::text));
  select * into a from public.com_alarms where status = 'PENDIENTE_ATENCION' and request_id = q.id order by raised_at limit 1;
  if found then
    insert into public.com_alarm_events(alarm_id, kind, actor_id, detail) values (a.id, 'DUPLICADA_EXISTENTE', me.id, jsonb_build_object('op_id', op, 'origen', 'SOLICITUD', 'motivo', btrim(p_reason)));
    res := jsonb_build_object('ok', true, 'existing', true, 'id', a.id, 'number', a.number, 'status', a.status, 'raised_at', a.raised_at,
      'raised_by', public._com_label(a.raised_by), 'escalated_at', a.escalated_at, 'initial_user', public._com_label(a.initial_user));
    insert into public.com_alarm_ops(op_id, user_id, order_ref, sheet_key, alarm_id, result) values (op, me.id, okey, 'AUTORIZACION', a.id, res);
    return res || jsonb_build_object('repeated', false);
  end if;
  -- 4) alta con los MISMOS canales y el MISMO escalamiento. Primer aviso: Despacho → destinatario configurado (como hasta ahora);
  --    Comercial → el APROBADOR ASIGNADO a la autorización; si falta o no está activo, el RESPALDO configurado (el mismo de Despacho)
  if despacho then
    ini := public._com_alarm_initial(); origen := 'CONFIGURADO';
  elsif q.assigned_approver_id is not null and (public._com_active(q.assigned_approver_id)).id is not null and public.user_has_perm(q.assigned_approver_id, 'com.approve') then   -- .id: una fila «is not null» exige TODOS sus campos
    ini := q.assigned_approver_id; origen := 'APROBADOR_ASIGNADO';
  else
    ini := public._com_alarm_initial(); origen := 'RESPALDO_CONFIGURADO';
    motivo_resp := case when q.assigned_approver_id is null then 'la autorización no tiene aprobador asignado' else 'el aprobador asignado no está activo o no tiene permiso de aprobación' end;
  end if;
  if ini is null then raise exception 'ALARM_NOT_CONFIGURED: %', case when origen = 'RESPALDO_CONFIGURADO' then motivo_resp || ' y falta configurar (o no está activo) el destinatario de respaldo de la alarma. Avisá al Administrador General.'
    else 'falta configurar (o no está activo) el destinatario inicial de la alarma. Avisá al Administrador General.' end using errcode = '23514'; end if;
  if cardinality(public._com_alarm_escalation()) = 0 then raise exception 'ALARM_NOT_CONFIGURED: faltan destinatarios de escalamiento activos configurados. Avisá al Administrador General.' using errcode = '23514'; end if;
  select * into st from public.com_settings where id = 'DEFAULT';
  begin
    insert into public.com_alarms(order_ref, sheet_key, route_id, request_id, branch, client_name, client_cuit, client_source, reason, raised_by, initial_user, escalate_at, op_id)
      values (ref, 'AUTORIZACION', null, q.id, coalesce(q.branch, q.cartera_label), q.client_snapshot->>'razon_social', q.client_snapshot->>'cuit', 'SOLICITUD_COMERCIAL',
              btrim(p_reason), me.id, ini, now() + make_interval(secs => st.alarm_escalate_seconds), op)
      returning * into a;
  exception when unique_violation then
    get stacked diagnostics cname = constraint_name;
    insert into public.audit_log(actor_id, action, target_type, target_id, after) values (me.id, 'COM_ALARM_UNIQUE_FALLBACK', 'com_alarms', op, jsonb_build_object('restriccion', cname, 'solicitud', q.number));
    if cname in ('com_alarms_one_active', 'com_alarms_one_active_request') then return jsonb_build_object('ok', false, 'code', 'RETRY', 'message', 'Otra alarma para esta autorización se registró en el mismo instante. Reintentá: vas a ver la alarma activa.'); end if;
    return jsonb_build_object('ok', false, 'code', 'OP_ID_CONFLICT', 'message', aviso);
  end;
  insert into public.com_alarm_events(alarm_id, kind, actor_id, detail) values (a.id, 'CREADA', me.id,
    jsonb_build_object('op_id', op, 'origen', 'SOLICITUD', 'solicitud', q.number, 'motivo', a.reason, 'escala_a_las', a.escalate_at,
      'pedida_por', case when despacho then 'DESPACHO' else 'COMERCIAL' end, 'destinatario_inicial', origen, 'motivo_respaldo', motivo_resp));
  perform public._com_alarm_notify(a, ini, 'COM_ALARMA', 'APROBACIÓN COMERCIAL URGENTE',
    'Autorización ' || q.number || coalesce(' · ' || a.client_name, '') || ' · solicitada por ' || me.full_name || ' · tocá para ATENDER', me.id);
  res := jsonb_build_object('ok', true, 'existing', false, 'id', a.id, 'number', a.number, 'status', 'PENDIENTE_ATENCION', 'escalate_at', a.escalate_at,
    'raised_at', a.raised_at, 'raised_by', public._com_label(a.raised_by), 'initial_user', public._com_label(ini), 'initial_source', origen, 'backup_reason', motivo_resp,
    'delivery', public._com_alarm_delivery(a));
  insert into public.com_alarm_ops(op_id, user_id, order_ref, sheet_key, alarm_id, result) values (op, me.id, okey, 'AUTORIZACION', a.id, res);
  return res || jsonb_build_object('repeated', false);
end; $function$;

-- estado VIGENTE de la alarma de una solicitud (detalle): Despacho, Administrador, el Comercial que la cargó y su aprobador.
-- 04/12/2026: + rol de quien la pidió, destinatario y resultado del aviso, y can_raise (si ESTE usuario puede pedirla ahora).
create or replace function public.com_request_alarm(p_request uuid) returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare me public.profiles := public._com_active(); q public.com_requests; a public.com_alarms; despacho boolean; propio boolean; puede boolean;
begin
  perform public._com_require_session();
  if me.id is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into q from public.com_requests where id = p_request;
  despacho := public.user_has_perm(me.id, 'com.track') or public._com_admin();
  propio := found and q.requested_by = me.id and public.user_has_perm(me.id, 'com.request');
  if q.id is null or not (despacho or propio or (q.assigned_approver_id = me.id and public.user_has_perm(me.id, 'com.approve'))) then
    raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into a from public.com_alarms where request_id = q.id   -- SOLO las alarmas de ESTA autorización
   order by (status = 'PENDIENTE_ATENCION') desc, raised_at desc limit 1;
  puede := q.status = 'PENDIENTE' and (despacho or propio) and not (a.id is not null and a.status = 'PENDIENTE_ATENCION');
  if a.id is null then return null; end if;   -- sin alarma: null (contrato vigente); la pantalla ofrece el botón si la solicitud está PENDIENTE
  return jsonb_build_object('id', a.id, 'number', a.number, 'status', a.status, 'origen', case when a.sheet_key = 'AUTORIZACION' then 'SOLICITUD' else 'REVISAR' end,
    'raised_by', public._com_label(a.raised_by), 'raised_at', a.raised_at, 'initial_user', public._com_label(a.initial_user),
    'escalated_at', a.escalated_at, 'attended_by', public._com_label(a.attended_by), 'attended_at', a.attended_at, 'request_status', q.status,
    'raised_by_role', case when public.user_has_perm(a.raised_by, 'com.track') then 'DESPACHO' when exists (select 1 from public.profiles p where p.id = a.raised_by and p.role = 'ADMIN') then 'ADMINISTRADOR' else 'COMERCIAL' end,
    'finished', (select jsonb_build_object('at', e.at, 'estado', e.detail->>'estado', 'resolvio', e.detail->>'resolvio') from public.com_alarm_events e where e.alarm_id = a.id and e.kind = 'CANCELADA' and e.detail->>'motivo' = 'FINALIZADA_POR_RESOLUCION' order by e.id desc limit 1),
    'delivery', public._com_alarm_delivery(a), 'can_raise', puede);
end; $function$;

-- atender: igual que antes; una alarma FINALIZADA por la resolución de su autorización responde FINALIZADA (no «atendida por —»)
create or replace function public.com_alarm_attend(p_id uuid, p_version integer) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare me public.profiles := public._com_active(); a public.com_alarms; como text; u uuid;
begin
  perform public._com_require_session();   -- B-W01: sesión vigente ANTES de cualquier permiso
  if me.id is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform public.com_alarm_escalate_due();
  select * into a from public.com_alarms where id = p_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  como := nullif(public._com_alarm_role(a, me.id), 'SOLICITANTE');   -- N-V4-01: papel con el permiso ACTUAL (una asignación histórica no alcanza)
  if como is null then
    insert into public.com_alarm_events(alarm_id, kind, actor_id, detail) values (a.id, 'INTENTO_ATENDER_RECHAZADO', me.id, jsonb_build_object('motivo', 'sin autorización'));
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'message', 'No sos destinatario de esta alarma.'); end if;
  if a.status = 'CANCELADA' then   -- 04/12/2026
    return jsonb_build_object('ok', false, 'code', 'FINALIZADA', 'id', a.id, 'number', a.number, 'status', a.status, 'request_id', a.request_id,
      'message', 'La alarma ' || a.number || ' finalizó: la autorización ' || coalesce((select q.number || ' ya se resolvió (' || q.status || ')' from public.com_requests q where q.id = a.request_id), 'ya se resolvió') || '. No hace falta atenderla.');
  end if;
  if a.status <> 'PENDIENTE_ATENCION' then
    raise exception 'CONFLICT: la alarma ya fue atendida por % (%)', coalesce((select full_name from public.profiles where id = a.attended_by), '—'), a.attended_at using errcode = '40001'; end if;
  update public.com_alarms set status = 'ATENDIDA', attended_by = me.id, attended_at = now(), attended_as = como, seconds_to_attend = extract(epoch from now() - raised_at)::int, version = version + 1
   where id = a.id returning * into a;
  insert into public.com_alarm_events(alarm_id, kind, actor_id, detail) values (a.id, 'ATENDIDA', me.id, jsonb_build_object('como', como, 'segundos', a.seconds_to_attend, 'escalada', a.escalated_at is not null));
  foreach u in array (array[a.raised_by, a.initial_user] || a.escalated_to) loop
    if u is distinct from me.id then perform public._com_alarm_notify(a, u, 'COM_ALARMA_ATENDIDA', 'Alarma comercial ATENDIDA', (case when a.sheet_key = 'AUTORIZACION' then 'Autorización ' else 'Pedido ' end) || a.order_ref || ' · atendida por ' || me.full_name, me.id); end if;
  end loop;
  return jsonb_build_object('ok', true, 'id', a.id, 'number', a.number, 'status', a.status, 'attended_as', como, 'seconds_to_attend', a.seconds_to_attend, 'request_id', a.request_id);
end; $function$;

-- la autorización SALE de PENDIENTE (aprobada, con cambios, rechazada, devuelta o cancelada): la alarma activa FINALIZA. Sin escalamiento ni
-- recordatorios por algo resuelto: estado CANCELADA, evento inmutable, push pendientes omitidos y avisos de la campana marcados como leídos.
create or replace function public._com_alarm_close_on_resolution() returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare a public.com_alarms; n_push int; n_campana int;
begin
  for a in select * from public.com_alarms where request_id = new.id and status = 'PENDIENTE_ATENCION' order by raised_at for update loop
    update public.com_alarms set status = 'CANCELADA', version = version + 1 where id = a.id;
    update public.push_jobs set status = 'SKIPPED', last_error = 'Autorización ' || new.number || ' resuelta (' || new.status || '): aviso finalizado', processed_at = now()
     where status in ('QUEUED', 'ERROR') and notification_id in (select e.notification_id from public.com_alarm_events e where e.alarm_id = a.id and e.notification_id is not null);
    get diagnostics n_push = row_count;
    update public.notifications set read_at = coalesce(read_at, now())
     where read_at is null and type in ('COM_ALARMA', 'COM_ALARMA_ESCALADA') and id in (select e.notification_id from public.com_alarm_events e where e.alarm_id = a.id and e.notification_id is not null);
    get diagnostics n_campana = row_count;
    insert into public.com_alarm_events(alarm_id, kind, actor_id, detail) values (a.id, 'CANCELADA', auth.uid(),
      jsonb_build_object('motivo', 'FINALIZADA_POR_RESOLUCION', 'estado', new.status, 'resolvio', public._com_label(coalesce(new.decided_by, auth.uid())), 'push_omitidos', n_push, 'avisos_cerrados', n_campana, 'escalada', a.escalated_at is not null));
  end loop;
  return new;
end; $function$;
create trigger trg_com_alarm_close_on_resolution after update of status on public.com_requests
  for each row when (old.status = 'PENDIENTE' and new.status is distinct from 'PENDIENTE') execute function public._com_alarm_close_on_resolution();

revoke all on function public._com_alarm_role(com_alarms, uuid) from public, anon, authenticated;
revoke all on function public._com_alarm_delivery(com_alarms) from public, anon, authenticated;
revoke all on function public._com_alarm_close_on_resolution() from public, anon, authenticated;
revoke all on function public.com_alarm_raise_request(uuid, text, text) from public, anon; grant execute on function public.com_alarm_raise_request(uuid, text, text) to authenticated;
revoke all on function public.com_request_alarm(uuid) from public, anon; grant execute on function public.com_request_alarm(uuid) to authenticated;
revoke all on function public.com_alarm_attend(uuid, integer) from public, anon; grant execute on function public.com_alarm_attend(uuid, integer) to authenticated;
comment on function public.com_alarm_raise_request(uuid, text, text) is 'OKD:ALARMA_SOLICITUD_V2_COMERCIAL';
COMMIT;
