create or replace function public.rec_search_parties(p_q text, p_kind text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me public.profiles := public._rec_me(); q text := public._com_norm(p_q); d text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g'); v jsonb;
begin
  perform public._rec_on();
  if not (public.user_has_perm(me.id, 'rec.create') or public._rec_is_treasurer(me.id) or public._rec_admin()) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if length(q) < 2 and length(d) < 3 then return '[]'::jsonb; end if;
  if upper(coalesce(p_kind, '')) = 'CLIENTE' then
    select coalesce(jsonb_agg(x), '[]') into v from (select jsonb_build_object('padron', 'CLIENTE', 'ref', c.erp_id, 'nombre', c.razon_social, 'fantasia', c.nombre, 'doc_type', case when nullif(c.cuit,'') is not null then 'CUIT' else c.doc_type end, 'doc', coalesce(nullif(c.cuit,''), c.doc_number), 'email', nullif(btrim(c.email), ''), 'detalle', c.localidad) x
      from public.com_clients c where c.status = 'ACTIVO' and ((length(d) >= 3 and (c.doc_number like d || '%' or c.cuit like d || '%')) or (length(q) >= 2 and (c.search_text like q || '%' or c.search_text like '% ' || q || '%' or c.erp_id::text = q)))
      order by (length(d) >= 3 and (c.doc_number = d or c.cuit = d)) desc, (c.search_text like q || '%') desc, c.razon_social limit 12) z;
  elsif to_regclass('public.comm_collaborators') is not null then
    q := lower(btrim(coalesce(p_q, '')));
    execute $c$select coalesce(jsonb_agg(x), '[]') from (select jsonb_build_object('padron', 'COLABORADOR', 'ref', c.id::text, 'nombre', c.full_name, 'doc', null, 'email', nullif(btrim(c.email), ''), 'detalle', concat_ws(' · ', c.branch, c.sector)) x
      from public.comm_collaborators c where c.active and lower(c.full_name) like '%' || $1 || '%' order by c.full_name limit 12) z$c$ into v using q;
  end if;
  return coalesce(v, '[]'::jsonb);
end $$;
create or replace function public.rec_submit(p_id uuid, p_version int, p_data jsonb, p_firmas jsonb, p_email text, p_branch text, p_op_id text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.profiles := public._rec_me(); r public.rec_receipts; v jsonb; tes uuid; e text := nullif(lower(btrim(coalesce(p_email, ''))), ''); prev public.rec_ops;
  s jsonb; b bytea; nfirm int := 0; roles text[] := '{}'; ver int; v_signed boolean; res jsonb; a jsonb; old_v public.rec_versions; req boolean; al_id uuid;
begin
  perform public._rec_on();
  if not public.user_has_perm(me.id, 'rec.create') then raise exception 'FORBIDDEN: falta el permiso para cargar recibos' using errcode = '42501'; end if;
  if p_op_id is null or length(p_op_id) < 8 then raise exception 'BAD_INPUT: falta la operación' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('rec_op:' || p_op_id));
  select * into prev from public.rec_ops where op_id = p_op_id;
  if found then
    if prev.actor is distinct from me.id or prev.receipt_id is distinct from p_id then raise exception 'OP_REUSED' using errcode = '23505'; end if;
    return prev.result || jsonb_build_object('repeated', true);
  end if;
  tes := public._rec_treasurer();
  if e is not null and not public._rec_email_ok(e) then raise exception 'BAD_EMAIL: el correo del destinatario no es válido' using errcode = '23514'; end if;
  if p_data->>'tipo' = 'CLIENTE' and (e is null or e like '%.invalid') then raise exception 'EMAIL_REQUIRED: ingresá un correo válido del cliente' using errcode = '23514'; end if;
  if nullif(btrim(me.full_name),'') is null or btrim(p_data->'recibe'->>'nombre') is distinct from left(btrim(me.full_name),120) then
    raise exception 'RECEIVER_MISMATCH: volvé a abrir el borrador y firmá con tu usuario como receptor' using errcode = '23514';
  end if;
  p_data := jsonb_set(p_data, '{recibe}', jsonb_build_object('nombre', left(btrim(me.full_name),120), 'padron','USUARIO','ref',me.id));
  v := public._rec_validate(p_data);
  -- adjuntos: tienen que estar subidos con la ruta de ESTE recibo
  for a in select value from jsonb_array_elements(v->'d'->'adjuntos') loop
    if a->>'path' is distinct from ('R/' || p_id || '/' || (a->>'sha256') || '.' || case a->>'mime' when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' when 'application/pdf' then 'pdf' end)
       or (a->>'sha256') !~ '^[0-9a-f]{64}$' then raise exception 'BAD_ATTACHMENT: comprobante inválido' using errcode = '23514'; end if;
    if not public._rec_object_exists(a->>'path') then raise exception 'ATTACHMENT_NOT_UPLOADED: el comprobante todavía no está en el almacenamiento' using errcode = '23514'; end if;
  end loop;
  select * into r from public.rec_receipts where id = p_id for update;
  if not found then
    if p_version is not null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
    ver := 1;
    insert into public.rec_receipts(id, number, status, version, author_id, branch, currency, total_cents, data, email)
    values (p_id, nextval('public.rec_number_seq'), 'PENDIENTE', 1, me.id, public._rec_branch(me.id, p_branch), v->>'currency', (v->>'total')::bigint, v->'d', e)
    returning * into r;
  else
    if r.author_id <> me.id then raise exception 'FORBIDDEN: solo el autor corrige su recibo' using errcode = '42501'; end if;
    if r.status <> 'DEVUELTO' then raise exception 'CONFLICT: el recibo % está % (solo se corrige un recibo devuelto)', public._rec_fmt(r.number), r.status using errcode = '40001'; end if;
    if p_version is distinct from r.version then raise exception 'CONFLICT: el recibo cambió; actualizá la pantalla' using errcode = '40001'; end if;
    ver := r.version + 1;
  end if;
  -- firmas de esta versión
  if jsonb_typeof(p_firmas) = 'array' then
    for s in select value from jsonb_array_elements(p_firmas) loop
      if coalesce(s->>'rol', '') not in ('ENTREGA', 'RECIBE') or (s->>'rol') = any(roles) then raise exception 'BAD_SIGNATURE: rol de firma inválido' using errcode = '22023'; end if;
      if public._rec_txt(s->>'aclaracion', 120) is null then raise exception 'SIGNER_REQUIRED: falta la aclaración de la firma (%)', lower(s->>'rol') using errcode = '23514'; end if;
      begin b := decode(s->>'png_b64', 'base64'); exception when others then raise exception 'BAD_SIGNATURE' using errcode = '22023'; end;
      if length(b) < 100 or length(b) > 409600 or substring(b from 1 for 8) <> '\x89504e470d0a1a0a'::bytea then raise exception 'BAD_SIGNATURE: la firma tiene que ser una imagen PNG de hasta 400 KB' using errcode = '22023'; end if;
      if exists (select 1 from public.rec_signatures where receipt_id = p_id and sha256 = encode(sha256(b), 'hex')) then
        raise exception 'SIGNATURE_REUSED: esa firma ya se usó en otra versión; hay que volver a firmar' using errcode = '23514'; end if;
      insert into public.rec_signatures(receipt_id, version, role, signer_name, png, sha256, user_id) values (p_id, ver, s->>'rol', public._rec_txt(s->>'aclaracion', 120), b, encode(sha256(b), 'hex'), me.id);
      roles := roles || (s->>'rol'); nfirm := nfirm + 1;
    end loop;
  end if;
  v_signed := nfirm = 2;
  select require_signatures into req from public.rec_settings where id = 'DEFAULT';
  if req and not v_signed then raise exception 'SIGNATURES_REQUIRED: faltan las firmas de quien entrega y de quien recibe' using errcode = '23514'; end if;
  if ver > 1 then
    select * into old_v from public.rec_versions where receipt_id = p_id and version = r.version;
    update public.rec_receipts set version = ver, status = 'PENDIENTE', currency = v->>'currency', total_cents = (v->>'total')::bigint, data = v->'d', email = e, signed = v_signed,
      branch = public._rec_branch(me.id, coalesce(nullif(p_branch, ''), r.branch)), submitted_at = now(), updated_at = now(), resolved_by = null, resolved_as = null, resolved_at = null, resolution_reason = null
     where id = p_id returning * into r;
  else
    update public.rec_receipts set signed = v_signed where id = p_id returning * into r;
  end if;
  insert into public.rec_versions(receipt_id, version, data, currency, total_cents, email, signed, created_by) values (p_id, ver, v->'d', v->>'currency', (v->>'total')::bigint, e, v_signed, me.id);
  perform public._rec_ev(p_id, ver, case when ver = 1 then 'ENVIADO' else 'REENVIADO' end,
    jsonb_build_object('total_cents', r.total_cents, 'moneda', r.currency, 'firmas', nfirm, 'cambios', case when ver > 1 then public._rec_diff(old_v.data, v->'d', old_v.email, e) end));
  perform public._rec_notify(tes, case when ver = 1 then 'Nuevo recibo para Tesorería' else 'Recibo corregido para Tesorería' end,
    'Recibo X ' || public._rec_fmt(r.number) || ' · ' || me.full_name || ' · ' || r.currency || ' ' || to_char(r.total_cents / 100.0, 'FM999G999G999G990D00') || case when ver > 1 then ' · versión ' || ver else '' end);
  -- alarma con el circuito existente: suena SOLO para el tesorero, sin escalamiento ni revisión comercial
  if to_regclass('public.com_alarms') is not null then
    begin
      insert into public.com_alarms(order_ref, sheet_key, client_name, client_source, reason, raised_by, initial_user, escalate_at, escalated_at, escalated_to, branch)
      values ('RECIBO X ' || public._rec_fmt(r.number), 'RECIBO', r.data->'entrega'->>'nombre', 'SOLICITUD_COMERCIAL',
              left('Recibo X ' || public._rec_fmt(r.number) || ' para Tesorería: ' || r.currency || ' ' || to_char(r.total_cents / 100.0, 'FM999G999G999G990D00') || ' · ' || (r.data->>'concepto'), 2000),
              me.id, tes, now(), now(), '{}', r.branch)
      returning id into al_id;
      insert into public.com_alarm_events(alarm_id, kind, detail) values (al_id, 'CREADA', jsonb_build_object('origen', 'RECIBO', 'recibo', public._rec_fmt(r.number), 'version', ver));
      perform public._com_alarm_notify(a2, tes, 'COM_ALARMA', 'RECIBO PARA TESORERÍA', 'Recibo X ' || public._rec_fmt(r.number) || ' · tocá para ATENDER', null) from public.com_alarms a2 where a2.id = al_id;
    exception when unique_violation then null;   -- ya hay una alarma pendiente de este recibo
    end;
  end if;
  res := jsonb_build_object('ok', true, 'id', r.id, 'number', r.number, 'numero', public._rec_fmt(r.number), 'status', r.status, 'version', r.version, 'signed', r.signed);
  insert into public.rec_ops(op_id, receipt_id, actor, result) values (p_op_id, p_id, me.id, res);
  return res;
end $$;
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
end $$;
