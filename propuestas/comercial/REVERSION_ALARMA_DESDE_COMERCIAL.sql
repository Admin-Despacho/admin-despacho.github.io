-- REVERSIÓN de 20261204000100_comercial_alarma_desde_comercial.sql: restaura EXACTAS (huellas de producción del 04/12) com_alarm_raise_request,
-- _com_alarm_role, com_request_alarm y com_alarm_attend; quita el disparador de cierre y las funciones nuevas. NO borra alarmas ni su historial
-- (las finalizadas por resolución quedan CANCELADAS con su evento). Con una alarma ACTIVA pedida por un Comercial se BLOQUEA (revisar antes).
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $g$ BEGIN
  IF to_regprocedure('public._com_alarm_close_on_resolution()') IS NULL THEN RAISE EXCEPTION 'NADA_QUE_REVERTIR. No se modificó nada.'; END IF;
  IF EXISTS (SELECT 1 FROM public.com_alarms a WHERE a.status = 'PENDIENTE_ATENCION' AND a.sheet_key = 'AUTORIZACION'
             AND NOT (public.user_has_perm(a.raised_by, 'com.track') OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = a.raised_by AND p.role = 'ADMIN'))) THEN
    RAISE EXCEPTION 'REVERSION_BLOQUEADA: hay alarmas activas pedidas por Comercial; atenderlas o resolver sus autorizaciones antes de revertir. No se modificó nada.'; END IF;
END $g$;
drop trigger trg_com_alarm_close_on_resolution on public.com_requests;
drop function public._com_alarm_close_on_resolution();
CREATE OR REPLACE FUNCTION public.com_alarm_raise_request(p_request uuid, p_reason text, p_op_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me public.profiles := public._com_active(); q public.com_requests; a public.com_alarms; o public.com_alarm_ops; ini uuid; st public.com_settings;
  op text := btrim(coalesce(p_op_id, '')); res jsonb; cname text; ref text; okey text;
  aviso constant text := 'Ese identificador de operación ya se usó para otra operación. Reintentá desde la pantalla.';
begin
  perform public._com_require_session();   -- sesión vigente ANTES de cualquier permiso
  if me.id is null or not (public.user_has_perm(me.id, 'com.track') or public._com_admin()) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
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
  ref := q.number;
  if q.status <> 'PENDIENTE' then   -- se resolvió (o se devolvió) mientras se escribía el motivo: NO se envía; se informa el estado vigente
    res := jsonb_build_object('ok', false, 'code', 'NOT_PENDING', 'status', q.status, 'number', q.number,
      'message', 'La autorización ' || q.number || ' ya no está pendiente de aprobación (' || q.status || '). No se envió la alarma.');
    insert into public.com_alarm_ops(op_id, user_id, order_ref, sheet_key, alarm_id, result) values (op, me.id, okey, 'AUTORIZACION', null, res);
    return res || jsonb_build_object('repeated', false);
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 10 then raise exception 'REASON_REQUIRED: indicá el motivo (al menos 10 caracteres)' using errcode = '23514'; end if;
  -- 3) UNA sola alarma ACTIVA por AUTORIZACIÓN: se identifica SOLO por su request_id (corrección de la auditoría de Work). Otra autorización con el
  --    mismo pedido o cliente tiene la SUYA; una alarma de PEDIDO sin request_id no se atribuye por la sola coincidencia del pedido.
  --    El cerrojo por autorización es el MISMO que toma REVISAR para la autorización que vincula: ambos circuitos se ordenan.
  perform pg_advisory_xact_lock(hashtext('com_alarm_req:' || q.id::text));
  select * into a from public.com_alarms where status = 'PENDIENTE_ATENCION' and request_id = q.id order by raised_at limit 1;
  if found then
    insert into public.com_alarm_events(alarm_id, kind, actor_id, detail) values (a.id, 'DUPLICADA_EXISTENTE', me.id, jsonb_build_object('op_id', op, 'origen', 'SOLICITUD', 'motivo', btrim(p_reason)));
    res := jsonb_build_object('ok', true, 'existing', true, 'id', a.id, 'number', a.number, 'status', a.status, 'raised_at', a.raised_at,
      'raised_by', public._com_label(a.raised_by), 'escalated_at', a.escalated_at);
    insert into public.com_alarm_ops(op_id, user_id, order_ref, sheet_key, alarm_id, result) values (op, me.id, okey, 'AUTORIZACION', a.id, res);
    return res || jsonb_build_object('repeated', false);
  end if;
  -- 4) alta con los MISMOS destinatarios configurados y el MISMO escalamiento
  ini := public._com_alarm_initial();
  if ini is null then raise exception 'ALARM_NOT_CONFIGURED: falta configurar (o no está activo) el destinatario inicial de la alarma. Avisá al Administrador General.' using errcode = '23514'; end if;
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
    jsonb_build_object('op_id', op, 'origen', 'SOLICITUD', 'solicitud', q.number, 'motivo', a.reason, 'escala_a_las', a.escalate_at));
  perform public._com_alarm_notify(a, ini, 'COM_ALARMA', 'APROBACIÓN COMERCIAL URGENTE',
    'Autorización ' || q.number || coalesce(' · ' || a.client_name, '') || ' · solicitada por ' || me.full_name || ' · tocá para ATENDER', me.id);
  res := jsonb_build_object('ok', true, 'existing', false, 'id', a.id, 'number', a.number, 'status', 'PENDIENTE_ATENCION', 'escalate_at', a.escalate_at,
    'raised_at', a.raised_at, 'raised_by', public._com_label(a.raised_by));
  insert into public.com_alarm_ops(op_id, user_id, order_ref, sheet_key, alarm_id, result) values (op, me.id, okey, 'AUTORIZACION', a.id, res);
  return res || jsonb_build_object('repeated', false);
end; $function$;

CREATE OR REPLACE FUNCTION public._com_alarm_role(a com_alarms, p_me uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when p_me = a.initial_user and public.user_has_perm(p_me, 'com.approve') then 'DESTINATARIO_INICIAL'
    when p_me = any(a.escalated_to) and public.user_has_perm(p_me, 'com.approve') then 'ESCALAMIENTO'
    when p_me = auth.uid() and public._com_admin() then 'ADMINISTRADOR_GENERAL'
    when p_me = a.raised_by and public.user_has_perm(p_me, 'com.track') then 'SOLICITANTE' end;
$function$;

CREATE OR REPLACE FUNCTION public.com_request_alarm(p_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me public.profiles := public._com_active(); q public.com_requests; a public.com_alarms;
begin
  perform public._com_require_session();
  if me.id is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into q from public.com_requests where id = p_request;
  if not found or not (public.user_has_perm(me.id, 'com.track') or public._com_admin()
                       or (q.requested_by = me.id and public.user_has_perm(me.id, 'com.request')) or (q.assigned_approver_id = me.id and public.user_has_perm(me.id, 'com.approve'))) then
    raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into a from public.com_alarms where request_id = q.id   -- SOLO las alarmas de ESTA autorización
   order by (status = 'PENDIENTE_ATENCION') desc, raised_at desc limit 1;
  if not found then return null; end if;
  return jsonb_build_object('id', a.id, 'number', a.number, 'status', a.status, 'origen', case when a.sheet_key = 'AUTORIZACION' then 'SOLICITUD' else 'REVISAR' end,
    'raised_by', public._com_label(a.raised_by), 'raised_at', a.raised_at, 'initial_user', public._com_label(a.initial_user),
    'escalated_at', a.escalated_at, 'attended_by', public._com_label(a.attended_by), 'attended_at', a.attended_at, 'request_status', q.status);
end; $function$;

CREATE OR REPLACE FUNCTION public.com_alarm_attend(p_id uuid, p_version integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare me public.profiles := public._com_active(); a public.com_alarms; como text; u uuid;
begin
  perform public._com_require_session();   -- B-W01: sesión vigente ANTES de cualquier permiso
  if me.id is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform public.com_alarm_escalate_due();
  select * into a from public.com_alarms where id = p_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  como := nullif(public._com_alarm_role(a, me.id), 'SOLICITANTE');   -- N-V4-01: papel con el permiso ACTUAL (una asignación histórica no alcanza)
  if como is null then
    -- se REGISTRA el intento y se RESPONDE el rechazo (sin excepción: una excepción desharía también el registro). La alarma no cambia.
    insert into public.com_alarm_events(alarm_id, kind, actor_id, detail) values (a.id, 'INTENTO_ATENDER_RECHAZADO', me.id, jsonb_build_object('motivo', 'sin autorización'));
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN', 'message', 'No sos destinatario de esta alarma.'); end if;
  -- O-AL-05: hay conflicto SOLO si la alarma ya NO está pendiente (otra persona la atendió). Un cambio de versión por el ESCALAMIENTO no
  -- bloquea a un destinatario autorizado; la doble toma sigue impedida por el bloqueo de la fila (FOR UPDATE) y el estado.
  if a.status <> 'PENDIENTE_ATENCION' then
    raise exception 'CONFLICT: la alarma ya fue atendida por % (%)', coalesce((select full_name from public.profiles where id = a.attended_by), '—'), a.attended_at using errcode = '40001'; end if;
  update public.com_alarms set status = 'ATENDIDA', attended_by = me.id, attended_at = now(), attended_as = como, seconds_to_attend = extract(epoch from now() - raised_at)::int, version = version + 1
   where id = a.id returning * into a;
  insert into public.com_alarm_events(alarm_id, kind, actor_id, detail) values (a.id, 'ATENDIDA', me.id, jsonb_build_object('como', como, 'segundos', a.seconds_to_attend, 'escalada', a.escalated_at is not null));
  -- se informa a quien la pidió y a los demás destinatarios (las alertas de la app se detienen al ver ATENDIDA)
  foreach u in array (array[a.raised_by, a.initial_user] || a.escalated_to) loop
    if u is distinct from me.id then perform public._com_alarm_notify(a, u, 'COM_ALARMA_ATENDIDA', 'Alarma comercial ATENDIDA', (case when a.sheet_key = 'AUTORIZACION' then 'Autorización ' else 'Pedido ' end) || a.order_ref || ' · atendida por ' || me.full_name, me.id); end if;
  end loop;
  return jsonb_build_object('ok', true, 'id', a.id, 'number', a.number, 'status', a.status, 'attended_as', como, 'seconds_to_attend', a.seconds_to_attend, 'request_id', a.request_id);
end; $function$;

drop function public._com_alarm_delivery(public.com_alarms);
revoke all on function public._com_alarm_role(com_alarms, uuid) from public, anon, authenticated;
revoke all on function public.com_alarm_raise_request(uuid, text, text) from public, anon; grant execute on function public.com_alarm_raise_request(uuid, text, text) to authenticated;
revoke all on function public.com_request_alarm(uuid) from public, anon; grant execute on function public.com_request_alarm(uuid) to authenticated;
revoke all on function public.com_alarm_attend(uuid, integer) from public, anon; grant execute on function public.com_alarm_attend(uuid, integer) to authenticated;
comment on function public.com_alarm_raise_request(uuid, text, text) is 'OKD:ALARMA_SOLICITUD_V1';
DO $v$ BEGIN
  IF md5(pg_get_functiondef('public.com_alarm_raise_request(uuid,text,text)'::regprocedure)) <> '533cf731fcace42af558842a72d1de34'
  OR md5(pg_get_functiondef('public._com_alarm_role(public.com_alarms,uuid)'::regprocedure)) <> '05028680609e01d0804f72ed66fe9e37'
  OR md5(pg_get_functiondef('public.com_request_alarm(uuid)'::regprocedure)) <> 'b3d3e80dfacd7fbd29ad6612033608b7'
  OR md5(pg_get_functiondef('public.com_alarm_attend(uuid,integer)'::regprocedure)) <> 'd0e086d356e05e2d042affd1d22484dd' THEN
    RAISE EXCEPTION 'REVERSION_INEXACTA: las huellas restauradas no coinciden. No se modificó nada.'; END IF;
END $v$;
COMMIT;
