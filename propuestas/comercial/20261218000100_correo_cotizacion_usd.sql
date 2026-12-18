do $guard$ begin if pg_get_functiondef('public._com_decision_mail_payload(bigint)'::regprocedure) is distinct from $old$CREATE OR REPLACE FUNCTION public._com_decision_mail_payload(p_event bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE e public.com_request_events; q public.com_requests; orig jsonb; prev jsonb; v_to jsonb; v_cc jsonb;
BEGIN
  SELECT * INTO e FROM public.com_request_events WHERE id = p_event;
  IF NOT FOUND THEN RAISE EXCEPTION 'EVENT_NOT_FOUND'; END IF;
  SELECT * INTO q FROM public.com_requests WHERE id = e.request_id;
  SELECT x.terms_after INTO orig FROM public.com_request_events x WHERE x.request_id = q.id AND x.kind = 'ENVIADA' ORDER BY x.seq LIMIT 1;
  SELECT jsonb_build_object('terms', x.terms_after, 'reason', x.reason, 'by', x.actor_label, 'at', x.at) INTO prev
    FROM public.com_request_events x WHERE x.request_id = q.id AND x.seq < e.seq AND x.kind = 'DEVUELTA_CON_MODIFICACIONES' ORDER BY x.seq DESC LIMIT 1;
  SELECT coalesce(jsonb_agg(o.recipient ORDER BY o.id), '[]') INTO v_to FROM public.com_decision_mail_outbox o
    WHERE o.event_id = e.id AND o.kind IN ('APPROVER', 'AUTHOR') AND o.state <> 'SKIPPED' AND o.recipient IS NOT NULL;
  SELECT coalesce(jsonb_agg(o.recipient ORDER BY o.id), '[]') INTO v_cc FROM public.com_decision_mail_outbox o
    WHERE o.event_id = e.id AND o.kind = 'COPY' AND o.state <> 'SKIPPED'
      AND EXISTS (SELECT 1 FROM public.com_mail_copy_authorizations a WHERE a.address = o.recipient AND a.status = 'AUTORIZADA');
  RETURN jsonb_build_object('version', 2,
    'event', jsonb_build_object('id', e.id, 'seq', e.seq, 'kind', e.kind, 'at', e.at, 'actor', e.actor_label,
      'by_requester', e.actor_id IS NOT DISTINCT FROM q.requested_by,
      'substitute', e.kind IN ('APROBADA', 'APROBADA_CON_MODIFICACIONES', 'RECHAZADA', 'DEVUELTA_CON_MODIFICACIONES') AND e.actor_id IS DISTINCT FROM e.assigned_approver_id,
      'reason', e.reason, 'terms_before', e.terms_before, 'terms_after', e.terms_after),
    'request', jsonb_build_object('id', q.id, 'number', q.number, 'kind', q.kind, 'created_at', q.created_at,
      'client_name', coalesce(nullif(btrim(q.client_snapshot->>'razon_social'), ''), nullif(btrim(q.client_snapshot->>'nombre'), '')),
      'client_cuit', nullif(btrim(q.client_snapshot->>'cuit'), ''), 'order_ref', q.order_ref, 'channel', q.channel, 'branch', q.branch, 'cartera_label', q.cartera_label,
      'requester', public._com_label(q.requested_by), 'approver', public._com_label(coalesce(e.assigned_approver_id, q.assigned_approver_id)),
      'notes', q.notes, 'original_terms', coalesce(orig, q.original_terms)),
    'previous_proposal', prev,
    'distribution', jsonb_build_object('to', v_to, 'cc', v_cc));
END; $function$
$old$ then raise exception 'BASE_CAMBIADA'; end if; end $guard$;
CREATE OR REPLACE FUNCTION public._com_decision_mail_payload(p_event bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE e public.com_request_events; q public.com_requests; orig jsonb; prev jsonb; v_to jsonb; v_cc jsonb;
BEGIN
  SELECT * INTO e FROM public.com_request_events WHERE id = p_event;
  IF NOT FOUND THEN RAISE EXCEPTION 'EVENT_NOT_FOUND'; END IF;
  SELECT * INTO q FROM public.com_requests WHERE id = e.request_id;
  SELECT x.terms_after INTO orig FROM public.com_request_events x WHERE x.request_id = q.id AND x.kind = 'ENVIADA' ORDER BY x.seq LIMIT 1;
  SELECT jsonb_build_object('terms', x.terms_after, 'reason', x.reason, 'by', x.actor_label, 'at', x.at) INTO prev
    FROM public.com_request_events x WHERE x.request_id = q.id AND x.seq < e.seq AND x.kind = 'DEVUELTA_CON_MODIFICACIONES' ORDER BY x.seq DESC LIMIT 1;
  SELECT coalesce(jsonb_agg(o.recipient ORDER BY o.id), '[]') INTO v_to FROM public.com_decision_mail_outbox o
    WHERE o.event_id = e.id AND o.kind IN ('APPROVER', 'AUTHOR') AND o.state <> 'SKIPPED' AND o.recipient IS NOT NULL;
  SELECT coalesce(jsonb_agg(o.recipient ORDER BY o.id), '[]') INTO v_cc FROM public.com_decision_mail_outbox o
    WHERE o.event_id = e.id AND o.kind = 'COPY' AND o.state <> 'SKIPPED'
      AND EXISTS (SELECT 1 FROM public.com_mail_copy_authorizations a WHERE a.address = o.recipient AND a.status = 'AUTORIZADA');
  RETURN jsonb_build_object('version', 2,
    'event', jsonb_build_object('id', e.id, 'seq', e.seq, 'kind', e.kind, 'at', e.at, 'actor', e.actor_label,
      'by_requester', e.actor_id IS NOT DISTINCT FROM q.requested_by,
      'substitute', e.kind IN ('APROBADA', 'APROBADA_CON_MODIFICACIONES', 'RECHAZADA', 'DEVUELTA_CON_MODIFICACIONES') AND e.actor_id IS DISTINCT FROM e.assigned_approver_id,
      'reason', e.reason, 'terms_before', e.terms_before, 'terms_after', e.terms_after),
    'request', jsonb_build_object('id', q.id, 'number', q.number, 'kind', q.kind, 'created_at', q.created_at,
      'client_name', coalesce(nullif(btrim(q.client_snapshot->>'razon_social'), ''), nullif(btrim(q.client_snapshot->>'nombre'), '')),
      'client_cuit', nullif(btrim(q.client_snapshot->>'cuit'), ''), 'order_ref', q.order_ref, 'channel', q.channel, 'branch', q.branch, 'cartera_label', q.cartera_label,
      'requester', public._com_label(q.requested_by), 'approver', public._com_label(coalesce(e.assigned_approver_id, q.assigned_approver_id)),
      'notes', q.notes, 'original_terms', coalesce(orig, q.original_terms)) || case when q.kind = 'FINANCIACION' and q.usd_ars > 0 then jsonb_build_object('usd_ars',q.usd_ars) else '{}'::jsonb end,
    'previous_proposal', prev,
    'distribution', jsonb_build_object('to', v_to, 'cc', v_cc));
END; $function$
;
