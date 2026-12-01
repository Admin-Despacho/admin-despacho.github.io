-- Definiciones EXACTAS de producción (código, sin datos) que difieren de la base local
CREATE OR REPLACE FUNCTION public.release_orders(p_sheet_key text, p_orders text[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n int;
begin
  if not public.auth_has_perm('routes.create') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if public._draft(p_sheet_key, false) is null then return 0; end if;   -- también rechaza borrador ajeno o publicado
  delete from public.order_reservations where sheet_key = p_sheet_key and status = 'BORRADOR' and (p_orders is null or order_id = any(p_orders));
  get diagnostics n = row_count; return n;
end; $function$
;
-- apply_credit_note EXACTA de producción (código, sin datos) · huella f9e32f5a3b0b49c15fe182dae6c2fac1
CREATE OR REPLACE FUNCTION public.apply_credit_note(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare idn jsonb; fp text; n public.credit_notes; a public.credit_note_applications; applied numeric; prev numeric; dest text := coalesce(nullif(p->>'destination', ''), 'PEDIDO_ACTUAL');
        req numeric := (p->>'amount')::numeric; ord numeric := (p->>'order_amount')::numeric; cc numeric := coalesce((p->>'cc_saldo')::numeric, 0); other text; code text; msg text; eff numeric;
begin
  if not public.auth_has_perm('routes.create') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if coalesce((p->>'accept')::boolean, false) is not true then raise exception 'NOC_NOT_ACCEPTED: la NOC se aplica solo con aceptación explícita' using errcode = '23514'; end if;
  if dest not in ('PEDIDO_ACTUAL','FINANCIACION_PROPIA') then raise exception 'BAD_DESTINATION' using errcode = '22023'; end if;
  if dest = 'PEDIDO_ACTUAL' then perform public._draft(p->>'sheet_key', true); end if;
  select * into a from public.credit_note_applications where op_id = p->>'op_id';
  if found then select * into n from public.credit_notes where fingerprint = a.fingerprint;
    return jsonb_build_object('ok', true, 'fingerprint', a.fingerprint, 'applied', a.amount, 'remaining', n.remaining_amount, 'status', n.status, 'repeated', true); end if;
  idn := public._noc_identity(p);
  if idn->>'error' = 'NOC_BAD_COMP' then raise exception 'NOC_BAD_COMP: no se puede identificar tipo/letra/punto de venta/número de "%"', p->>'comp' using errcode = '22023'; end if;
  if idn->>'error' = 'NOC_MISSING_DATA' then raise exception 'NOC_MISSING_DATA: faltan CUIT/DNI, fecha de emisión o importe original de la NOC' using errcode = '23514'; end if;
  if req is null or req <= 0 or ord is null then raise exception 'BAD_AMOUNT' using errcode = '22023'; end if;
  if ord <= 0.004 then raise exception 'NOC_NOTHING_TO_COLLECT: no hay importe a cobrar para reducir' using errcode = '23514'; end if;
  fp := idn->>'fingerprint';
  insert into public.credit_notes(fingerprint, client_key, comp, issued_date, original_amount, remaining_amount, created_by, tipo, letra, pv, numero, cuit)
  values (fp, idn->>'cuit', p->>'comp', idn->>'fecha', (idn->>'original')::numeric, least((idn->>'original')::numeric, coalesce(nullif(p->>'available_amount', '')::numeric, (idn->>'original')::numeric)),
          auth.uid(), idn->>'tipo', idn->>'letra', (idn->>'pv')::int, (idn->>'numero')::bigint, idn->>'cuit')
  on conflict (fingerprint) do nothing;
  select * into n from public.credit_notes where fingerprint = fp for update;
  select a2.sheet_key into other from public.credit_note_applications a2 where a2.fingerprint = fp and a2.status = 'RESERVED' and a2.sheet_key <> coalesce(p->>'sheet_key', '') limit 1;
  eff := public.noc_effective_available(n);
  code := case when n.status in ('IGNORADA','RECHAZADA') then 'NOC_BLOCKED'
               when n.reconciliation_status in ('CANCELLED_ROUTE_REVIEW','CIANBOX_DIFFERENCE') then 'NOC_UNDER_REVIEW'
               when eff <= 0.004 and n.reserved_amount <= 0.004 then 'NOC_CONSUMED'
               when other is not null then 'NOC_RESERVED_ELSEWHERE'
               when n.destination is not null and n.destination <> dest then 'NOC_DESTINATION_LOCKED'
               when eff <= 0.004 then 'NOC_CONSUMED' end;
  if code is not null then
    msg := case code when 'NOC_BLOCKED' then 'Administración marcó esta NOC como ' || n.status when 'NOC_CONSUMED' then 'NOTA DE CRÉDITO YA UTILIZADA'
           when 'NOC_RESERVED_ELSEWHERE' then 'NOTA DE CRÉDITO RESERVADA EN OTRO BORRADOR'
           when 'NOC_UNDER_REVIEW' then 'NOTA DE CRÉDITO EN REVISIÓN ADMINISTRATIVA (conciliación pendiente)' else 'La NOC ya se usó en ' || n.destination || ' y no puede usarse en otro destino' end;
    perform public._noc_event(fp, 'INTENTO_DUPLICADO_BLOQUEADO', req, p->>'sheet_key', null, dest, p->>'reference', jsonb_build_object('code', code, 'op_id', p->>'op_id'));
    return jsonb_build_object('ok', false, 'code', code, 'message', msg, 'fingerprint', fp, 'status', n.status, 'original', n.original_amount, 'consumed', n.consumed_amount, 'available', eff, 'reconciliation_status', n.reconciliation_status);
  end if;
  applied := round(least(req, eff, ord), 2);
  select coalesce(sum(x.amount), 0) into prev from public.credit_note_applications x join public.credit_notes y on y.fingerprint = x.fingerprint
   where x.sheet_key = p->>'sheet_key' and x.status = 'RESERVED' and y.cuit = n.cuit;
  insert into public.credit_note_applications(fingerprint, sheet_key, amount, op_id, created_by, destination, reference, order_numbers)
  values (fp, coalesce(p->>'sheet_key', 'FIN:' || coalesce(p->>'reference', '')), applied, p->>'op_id', auth.uid(), dest, coalesce(p->>'reference', p->>'sheet_key'),
          coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p->'order_numbers', '[]')) x), '{}'));
  update public.credit_notes set remaining_amount = remaining_amount - applied, reserved_amount = reserved_amount + applied, destination = coalesce(destination, dest) where fingerprint = fp returning * into n;
  perform public._noc_event(fp, 'RESERVADA', applied, p->>'sheet_key', null, dest, coalesce(p->>'reference', p->>'sheet_key'),
    jsonb_build_object('requested', req, 'order_amount', ord, 'cc_saldo', cc, 'floor_before', greatest(0, cc - prev), 'floor_after', greatest(0, cc - prev - applied)));
  return jsonb_build_object('ok', true, 'fingerprint', fp, 'applied', applied, 'remaining', public.noc_effective_available(n), 'status', n.status, 'repeated', false,
    'floor_before', greatest(0, cc - prev), 'floor_after', greatest(0, cc - prev - applied), 'collect_after', round(ord - applied, 2));
end; $function$
;
