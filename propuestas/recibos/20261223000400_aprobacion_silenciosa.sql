do $check$ begin if (select prosrc from pg_proc where oid='public.rec_resolve(uuid,integer,text,text,text,text)'::regprocedure) is distinct from $prev$
declare me public.profiles := public._rec_me(); r public.rec_receipts; act text := upper(coalesce(p_action, '')); why text := public._rec_txt(p_reason, 500);
  e text := nullif(lower(btrim(coalesce(p_email, ''))), ''); prev public.rec_ops; res jsonb; al public.com_alarms; como text;
begin
  perform public._rec_on();
  if p_op_id is null or length(p_op_id) < 8 then raise exception 'BAD_INPUT: falta la operación' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('rec_op:' || p_op_id));
  select * into prev from public.rec_ops where op_id = p_op_id;
  if found then
    if prev.actor is distinct from me.id or prev.receipt_id is distinct from p_id then raise exception 'OP_REUSED' using errcode = '23505'; end if;
    return prev.result || jsonb_build_object('repeated', true);
  end if;
  if not public._rec_can_resolve(me.id) then
    if public._rec_treasurer_problem() is not null and public.user_has_perm(me.id, 'rec.treasury') then perform public._rec_treasurer(); end if;
    raise exception 'FORBIDDEN: solo el tesorero configurado o Administración General resuelven recibos' using errcode = '42501'; end if;
  como := case when public._rec_is_treasurer(me.id) then 'TESORERIA' else 'ADMINISTRACION' end;
  if act not in ('APROBAR', 'DEVOLVER', 'RECHAZAR') then raise exception 'BAD_ACTION' using errcode = '22023'; end if;
  if act in ('DEVOLVER', 'RECHAZAR') and why is null then raise exception 'REASON_REQUIRED: el motivo es obligatorio para % ', lower(act) using errcode = '23514'; end if;
  if e is not null and not public._rec_email_ok(e) then raise exception 'BAD_EMAIL: el correo del destinatario no es válido' using errcode = '23514'; end if;
  select * into r from public.rec_receipts where id = p_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if r.status <> 'PENDIENTE' then raise exception 'CONFLICT: el recibo % ya está % (por %)', public._rec_fmt(r.number), r.status, coalesce(public._rec_name(r.resolved_by), '—') using errcode = '40001'; end if;
  if r.version <> p_version then raise exception 'CONFLICT: llegó una versión nueva del recibo; revisala antes de resolver' using errcode = '40001'; end if;
  if act = 'APROBAR' and p_email is not null then update public.rec_receipts set email = e where id = p_id returning * into r; end if;
  if act = 'APROBAR' and r.data->>'tipo' = 'CLIENTE' and (r.email is null or not public._rec_email_ok(r.email) or r.email like '%.invalid') then raise exception 'EMAIL_REQUIRED: ingresá un correo válido del cliente' using errcode = '23514'; end if;
  update public.rec_receipts set status = case act when 'APROBAR' then 'APROBADO' when 'DEVOLVER' then 'DEVUELTO' else 'RECHAZADO' end,
    resolved_by = me.id, resolved_as = como, resolved_at = now(), resolution_reason = why, updated_at = now() where id = p_id returning * into r;
  perform public._rec_ev(p_id, r.version, case act when 'APROBAR' then 'APROBADO' when 'DEVOLVER' then 'DEVUELTO' else 'RECHAZADO' end,
    jsonb_build_object('motivo', why, 'email', r.email, 'total_cents', r.total_cents, 'moneda', r.currency, 'como', como));
  if act = 'APROBAR' and r.email is not null then
    insert into public.rec_email_jobs(receipt_id, recipient, idempotency_key, status) values (r.id, r.email, r.id || '|APROBADO|' || r.email, 'ESPERA_PDF') on conflict (idempotency_key) do nothing;
    perform public._rec_ev(p_id, r.version, 'CORREO_PENDIENTE_PDF', jsonb_build_object('para', r.email));
  end if;
  perform public._rec_notify(r.author_id, case act when 'APROBAR' then 'Recibo aprobado por ' || case como when 'TESORERIA' then 'Tesorería' else 'Administración General' end when 'DEVOLVER' then 'Recibo devuelto para corregir' else 'Recibo rechazado' end,
    'Recibo X ' || public._rec_fmt(r.number) || coalesce(' · ' || why, '') || ' · ' || me.full_name);
  -- la alarma del recibo termina al resolverse
  if to_regclass('public.com_alarms') is not null then
    for al in update public.com_alarms set status = 'CANCELADA', version = version + 1 where sheet_key = 'RECIBO' and order_ref = 'RECIBO X ' || public._rec_fmt(r.number) and status = 'PENDIENTE_ATENCION' returning * loop
      insert into public.com_alarm_events(alarm_id, kind, actor_id, detail) values (al.id, 'CANCELADA', me.id, jsonb_build_object('motivo', 'RECIBO_' || r.status));
    end loop;
  end if;
  res := jsonb_build_object('ok', true, 'id', r.id, 'numero', public._rec_fmt(r.number), 'status', r.status, 'version', r.version, 'resolved_at', r.resolved_at, 'resolved_by', me.full_name, 'resolved_as', como);
  insert into public.rec_ops(op_id, receipt_id, actor, result) values (p_op_id, p_id, me.id, res);
  return res;
end $prev$ then raise exception 'BASE_CAMBIADA';end if; end $check$;
create or replace function public.rec_resolve(p_id uuid, p_version int, p_action text, p_reason text, p_email text, p_op_id text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.profiles := public._rec_me(); r public.rec_receipts; act text := upper(coalesce(p_action, '')); why text := public._rec_txt(p_reason, 500);
  e text := nullif(lower(btrim(coalesce(p_email, ''))), ''); prev public.rec_ops; res jsonb; al public.com_alarms; como text;
begin
  perform public._rec_on();
  if p_op_id is null or length(p_op_id) < 8 then raise exception 'BAD_INPUT: falta la operación' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('rec_op:' || p_op_id));
  select * into prev from public.rec_ops where op_id = p_op_id;
  if found then
    if prev.actor is distinct from me.id or prev.receipt_id is distinct from p_id then raise exception 'OP_REUSED' using errcode = '23505'; end if;
    return prev.result || jsonb_build_object('repeated', true);
  end if;
  if not public._rec_can_resolve(me.id) then
    if public._rec_treasurer_problem() is not null and public.user_has_perm(me.id, 'rec.treasury') then perform public._rec_treasurer(); end if;
    raise exception 'FORBIDDEN: solo el tesorero configurado o Administración General resuelven recibos' using errcode = '42501'; end if;
  como := case when public._rec_is_treasurer(me.id) then 'TESORERIA' else 'ADMINISTRACION' end;
  if act not in ('APROBAR', 'DEVOLVER', 'RECHAZAR') then raise exception 'BAD_ACTION' using errcode = '22023'; end if;
  if act in ('DEVOLVER', 'RECHAZAR') and why is null then raise exception 'REASON_REQUIRED: el motivo es obligatorio para % ', lower(act) using errcode = '23514'; end if;
  if e is not null and not public._rec_email_ok(e) then raise exception 'BAD_EMAIL: el correo del destinatario no es válido' using errcode = '23514'; end if;
  select * into r from public.rec_receipts where id = p_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if r.status <> 'PENDIENTE' then raise exception 'CONFLICT: el recibo % ya está % (por %)', public._rec_fmt(r.number), r.status, coalesce(public._rec_name(r.resolved_by), '—') using errcode = '40001'; end if;
  if r.version <> p_version then raise exception 'CONFLICT: llegó una versión nueva del recibo; revisala antes de resolver' using errcode = '40001'; end if;
  if act = 'APROBAR' and p_email is not null then update public.rec_receipts set email = e where id = p_id returning * into r; end if;
  if act = 'APROBAR' and r.data->>'tipo' = 'CLIENTE' and (r.email is null or not public._rec_email_ok(r.email) or r.email like '%.invalid') then raise exception 'EMAIL_REQUIRED: ingresá un correo válido del cliente' using errcode = '23514'; end if;
  update public.rec_receipts set status = case act when 'APROBAR' then 'APROBADO' when 'DEVOLVER' then 'DEVUELTO' else 'RECHAZADO' end,
    resolved_by = me.id, resolved_as = como, resolved_at = now(), resolution_reason = why, updated_at = now() where id = p_id returning * into r;
  perform public._rec_ev(p_id, r.version, case act when 'APROBAR' then 'APROBADO' when 'DEVOLVER' then 'DEVUELTO' else 'RECHAZADO' end,
    jsonb_build_object('motivo', why, 'email', r.email, 'total_cents', r.total_cents, 'moneda', r.currency, 'como', como));
  if act = 'APROBAR' and r.email is not null then
    insert into public.rec_email_jobs(receipt_id, recipient, idempotency_key, status) values (r.id, r.email, r.id || '|APROBADO|' || r.email, 'ESPERA_PDF') on conflict (idempotency_key) do nothing;
    perform public._rec_ev(p_id, r.version, 'CORREO_PENDIENTE_PDF', jsonb_build_object('para', r.email));
  end if;
  if act <> 'APROBAR' then
    perform public._rec_notify(r.author_id, case act when 'DEVOLVER' then 'Recibo devuelto para corregir' else 'Recibo rechazado' end,
    'Recibo X ' || public._rec_fmt(r.number) || coalesce(' · ' || why, '') || ' · ' || me.full_name);
  end if;
  -- la alarma del recibo termina al resolverse
  if to_regclass('public.com_alarms') is not null then
    for al in update public.com_alarms set status = 'CANCELADA', version = version + 1 where sheet_key = 'RECIBO' and order_ref = 'RECIBO X ' || public._rec_fmt(r.number) and status = 'PENDIENTE_ATENCION' returning * loop
      insert into public.com_alarm_events(alarm_id, kind, actor_id, detail) values (al.id, 'CANCELADA', me.id, jsonb_build_object('motivo', 'RECIBO_' || r.status));
    end loop;
  end if;
  res := jsonb_build_object('ok', true, 'id', r.id, 'numero', public._rec_fmt(r.number), 'status', r.status, 'version', r.version, 'resolved_at', r.resolved_at, 'resolved_by', me.full_name, 'resolved_as', como);
  insert into public.rec_ops(op_id, receipt_id, actor, result) values (p_op_id, p_id, me.id, res);
  return res;
end $$;
