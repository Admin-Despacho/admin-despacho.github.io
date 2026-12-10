-- 10 · LA PUBLICACIÓN GUARDA LOS IMPORTES DEFINITIVOS · NUNCA SE BLOQUEA POR COBRANZA (10/12/2026) · requiere 03 a 09 · NO APLICADA EN PRODUCCIÓN
--
-- Problemas corregidos:
--   1) _noc_order_floor tomaba el TOTAL ORIGINAL DEL PEDIDO (src.mainTotal del borrador) cuando no podía verificar una factura, y también cuando la
--      factura figuraba en otro pedido. El Constructor subía el importe a ese «piso» → se cobraba el pedido y no el saldo de la factura.
--      Ahora el piso de mercadería sale SOLO del saldo de cada factura en la última carga COMPLETA del Saldo comprobante (pago parcial → saldo
--      pendiente; factura que ya no figura → $0). Si una factura no se puede verificar, manda el importe CONFIRMADO por el operario
--      («Guardar importe»). Sin ninguno de los dos: sin piso (el servidor no inventa un importe; vacío ≠ cero).
--   2) noc_check_publication rechazaba (NOC_PISO / NOC_TOPE_CC) o, en el último intento, publicaba el importe VIEJO con una advertencia.
--      Ahora la MISMA operación que publica (publish_route, dispatch_external_route, publish_route_revision) calcula y GUARDA los importes
--      definitivos (piso por factura, tope de cuenta corriente: envío primero, después mercadería; «Mercadería/Envío cobrado» del operario),
--      libera las notas que ya no corresponden antes de que se consuman y deja registro (COBRANZA_AJUSTADA_AL_PUBLICAR). Nunca rechaza por importes.
--      Si un importe cambió, la hoja guardada queda con models_stale = true y el Constructor reemplaza PDF/Excel/pantalla con route_refresh_models
--      (el servidor solo acepta modelos cuyos importes coinciden con las paradas guardadas).
--   3) Interruptores de 08 y 09 encendidos para todos los Constructores (también la PWA anterior): ya no hay bloqueo posible.
-- Reversión: REVERTIR_10_publicar_importes_definitivos.sql
begin;

create table if not exists public.noc_definitivos_backup(firma text primary key, def text not null, at timestamptz not null default now());
alter table public.noc_definitivos_backup enable row level security;
revoke all on public.noc_definitivos_backup from public, anon, authenticated;
insert into public.noc_definitivos_backup(firma, def)
select f, pg_get_functiondef(f::regprocedure) from unnest(array['public._noc_order_floor(text,text,text,boolean)', 'public.noc_check_publication(jsonb)',
  'public.publish_route(jsonb)', 'public.dispatch_external_route(jsonb)', 'public.publish_route_revision(jsonb)', 'public.route_pdf_snapshot(uuid)']) f
on conflict (firma) do nothing;

do $$ begin
  if strpos(pg_get_functiondef('public._noc_order_floor(text,text,text,boolean)'::regprocedure), 'TOTAL_ORIGINAL_DEL_PEDIDO') = 0 then raise exception 'BASE_CAMBIADA: _noc_order_floor no es la de 07'; end if;
  if strpos(pg_get_functiondef('public.publish_route(jsonb)'::regprocedure), 'perform public.noc_check_publication(p);') = 0
     or strpos(pg_get_functiondef('public.dispatch_external_route(jsonb)'::regprocedure), 'perform public.noc_check_publication(p);') = 0
     or strpos(pg_get_functiondef('public.publish_route_revision(jsonb)'::regprocedure), 'perform public.noc_check_publication(p);') = 0 then
    raise exception 'BASE_CAMBIADA: las funciones de publicación no llaman a noc_check_publication como en producción'; end if;
end $$;

-- ── 1) PISO POR FACTURA ────────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public._noc_order_floor(p_order text, p_client text, p_sheet text, p_ship boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
-- PISO de UN pedido = suma del SALDO de cada una de sus facturas (cada una UNA vez) en la última carga COMPLETA del Saldo comprobante.
-- Nunca el total del pedido. Factura no verificable → importe confirmado por el operario. Sin dato → sin piso (amount null). VACÍO ≠ CERO.
declare ord text := ltrim(btrim(p_order), '0'); vari text[] := public._noc_doc_variants(p_client); draft jsonb; fila jsonb; invs text[]; inv text;
        sc bigint; sc_ok boolean; tot numeric := 0; parte numeric; saldo numeric; diferido numeric; fuente text[] := '{}'; cobrado boolean;
        plan record; conf numeric; sin_verificar text; reason text; n_ult int; n_null int; op numeric;
begin
  p_ship := coalesce(p_ship, false);
  select content into draft from public.route_drafts where client_sheet_key = p_sheet and status in ('BORRADOR', 'PUBLICADA') order by (status = 'BORRADOR') desc limit 1;
  select x into fila from jsonb_array_elements(coalesce(draft->'rows', '[]')) x where ltrim(case when p_ship then x->>'shipOrder' else x->>'mainOrder' end, '0') = ord limit 1;
  cobrado := not p_ship and (fila->>'cobradoMain' = 'Sí' or
    (fila->>'cobradoMainOrig' = 'Sí' and fila#>>'{saldoRevisado,by}' = 'saldo exigible (servidor)'));
  if p_ship and fila->>'cobradoShip' = 'Sí' then return jsonb_build_object('amount', 0, 'source', 'ENVIO_COBRADO (marca del operario)'); end if;
  if cobrado then return jsonb_build_object('amount', 0, 'source', 'MERCADERIA_COBRADA (marca del operario)'); end if;
  if p_ship and fila->'shipCostManual' = 'true'::jsonb and jsonb_typeof(fila->'shipCost') = 'number' and (fila->>'shipCost')::numeric >= 0 then
    return jsonb_build_object('amount', round((fila->>'shipCost')::numeric, 2), 'source', 'ENVIO_INDICADO_DESPACHO'); end if;
  select coalesce(array_agg(distinct x order by x), '{}') into invs from public.noc_order_invoices i, unnest(i.invoices) x
   where i.import_id = (select max(id) from public.noc_order_imports) and i.order_number = ord and nullif(btrim(x), '') is not null;
  if cardinality(invs) = 0 and fila is not null then
    select coalesce(array_agg(distinct d order by d), '{}') into invs from (
      select case when p_ship then fila->>'shipDoc' else fila->>'mainDoc' end d
      union select jsonb_array_elements_text(case when not p_ship and jsonb_typeof(fila->'src'->'mainFacturas') = 'array' then fila->'src'->'mainFacturas' else '[]' end)) z
     where nullif(btrim(d), '') is not null;
  end if;
  select i.id, i.status = 'OK' into sc, sc_ok from public.com_ingests i where i.kind = 'SC'
     and (i.status = 'OK' or coalesce(i.batches_done, 0) > 0 or exists (select 1 from public.com_ingest_batches b where b.ingest_id = i.id))
   order by i.loaded_at desc nulls last, i.id desc limit 1;
  if cardinality(invs) > 0 and sc_ok then
    foreach inv in array invs loop
      -- la misma factura en OTRO pedido: su saldo no se puede atribuir a este pedido sin contarlo dos veces
      if exists (select 1 from public.noc_order_invoices i where i.import_id = (select max(id) from public.noc_order_imports) and i.order_number <> ord and inv = any(i.invoices)) then
        sin_verificar := inv; reason := 'la factura ' || inv || ' figura también en otro pedido'; exit;
      end if;
      select f.parts, f.source_pending, f.operational_pending into plan from public.financing_plans f
       where f.status = 'ACTIVO' and f.client_key = any(vari) and f.comp_label = inv and (select count(*) from public.financing_plans g where g.status = 'ACTIVO' and g.client_key = any(vari) and g.comp_label = inv) = 1;
      parte := null; saldo := null;
      -- cuotas de la factura en la ÚLTIMA carga completa: saldo pendiente (pago parcial → lo que falta; saldo negativo → $0)
      select count(*), count(*) filter (where d.last_saldo is null or d.status is distinct from 'OK'), round(sum(greatest(d.last_saldo, 0)), 2)
        into n_ult, n_null, saldo from public.com_sc_documents d
       where d.comp = inv and d.cuit = any(vari) and d.prefix in ('FAC', 'NDP') and d.last_ingest_id = sc;
      if n_ult > 0 and n_null = 0 then
        parte := saldo; fuente := fuente || ('saldo ' || inv);
        if found and jsonb_typeof(plan.parts) = 'array' and plan.source_pending = saldo and plan.operational_pending = saldo then
          select coalesce(sum((x->>'s')::numeric), 0) into diferido from jsonb_array_elements(plan.parts) x where (x->>'due')::date > (now() at time zone 'America/Argentina/Mendoza')::date;
          parte := greatest(0, saldo - diferido); fuente := fuente || ('financiación propia: exigible a la fecha ' || inv);
        end if;
      elsif n_ult = 0 and exists (select 1 from public.com_sc_documents d where d.comp = inv and d.cuit = any(vari) and d.prefix in ('FAC', 'NDP') and d.last_ingest_id < sc)
            and exists (select 1 from public.com_sc_documents d where d.cuit = any(vari) and d.last_ingest_id = sc) then
        parte := 0; fuente := fuente || ('cancelada ' || inv);   -- figuraba y la última carga completa ya no la trae: pagada
      end if;
      if parte is null then sin_verificar := inv; reason := coalesce(reason, 'saldo de la factura ' || inv || ' en el Saldo comprobante'); exit; end if;
      tot := tot + parte;
    end loop;
    if sin_verificar is null then return jsonb_build_object('amount', tot, 'source', array_to_string(fuente, ' + ')); end if;
  end if;
  if p_ship and draft is not null then
    select (rw->'shipConfirm'->>'amount')::numeric into conf from jsonb_array_elements(coalesce(draft->'rows', '[]')) rw
     where ltrim(rw->>'shipOrder', '0') = ord and rw->'shipConfirm'->>'status' in ('CONFIRMED', 'MODIFIED_CONFIRMED') limit 1;
    if conf is not null then return jsonb_build_object('amount', round(conf, 2), 'source', 'ENVIO_CONFIRMADO_DESPACHO'); end if;
    if jsonb_typeof(fila->'shipCostOrig') = 'number' then
      return jsonb_build_object('amount', round((fila->>'shipCostOrig')::numeric, 2), 'source', 'ENVIO_ORIGINAL_DEL_PEDIDO (borrador)'); end if;
  end if;
  -- mercadería sin factura verificable: el importe que CONFIRMÓ el operario («Guardar importe» en Revisar). Nunca el total del pedido.
  if not p_ship and fila is not null and fila#>>'{saldoRevisado,by}' is distinct from 'saldo exigible (servidor)'
     and fila#>>'{saldoRevisado,by}' is distinct from 'tope cuenta corriente (servidor)' and jsonb_typeof(fila#>'{saldoRevisado,amount}') = 'number' then
    op := round((fila#>>'{saldoRevisado,amount}')::numeric, 2);
    if op >= 0 then return jsonb_build_object('amount', op, 'source', 'IMPORTE_CONFIRMADO_OPERARIO'); end if;
  end if;
  return jsonb_build_object('amount', null, 'falta', coalesce(reason, 'factura del pedido') || case when not coalesce(sc_ok, false) then ' (la última carga del Saldo comprobante no está completa)' else '' end);
end; $$;
revoke all on function public._noc_order_floor(text, text, text, boolean) from public, anon, authenticated;

-- ── 2) IMPORTES DEFINITIVOS DENTRO DE LA PUBLICACIÓN ──────────────────────────────────────────────────────────────────────────────
-- Devuelve la hoja (p) con los importes que se guardan. Mismo criterio que el Constructor (ajustarPisos):
--   · mercadería con piso EXACTO (saldo / cancelada / cobrada / financiación) y todos los pedidos verificados → ese piso (ya limitado por la CC);
--   · si no → lo enviado, nunca por debajo del piso verificable ni por encima del tope de la cuenta corriente;
--   · envío: lo enviado entre su piso y su tope.
-- Una parada cuyo importe cambia pierde sus notas reservadas (se liberan ANTES de que la publicación consuma las reservas).
create or replace function public.noc_publication_amounts(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare f jsonb; st jsonb; k int; c text; a record; m0 numeric; s0 numeric; m1 numeric; s1 numeric; exacto boolean;
        ajustes jsonb := '[]'; stops jsonb := coalesce(p->'stops', '[]');
begin
  if public._okd_flag('regla_cc_factura') then perform public._noc_regla_cc_liberar(p->>'sheet_key'); end if;
  -- dos publicaciones simultáneas del mismo cliente no consumen el mismo saldo
  for c in select distinct b.cuit from jsonb_array_elements(stops) x, public.com_cc_balances b
            where b.ingest_id = (select i.id from public.com_ingests i where i.kind = 'CC' and i.status = 'OK' order by i.loaded_at desc nulls last, i.id desc limit 1)
              and b.cuit = any(public._noc_doc_variants(x->>'client_key')) order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended('okd-cc:' || c, 0));
  end loop;
  for f in select value from jsonb_array_elements(public._noc_sheet_floors_cc(p || jsonb_build_object('okd_cliente', 'tope-cc-v4'))) loop
    k := (f->>'i')::int; st := stops->k;
    m0 := round(coalesce((st->>'merchandise_amount')::numeric, 0), 2); s0 := round(coalesce((st->>'shipping_fee')::numeric, 0), 2);
    exacto := jsonb_array_length(coalesce(f->'desconocidos', '[]')) = 0 and not exists (
      select 1 from jsonb_array_elements_text(coalesce(st->'order_numbers', '[]')) v(nro)
       where coalesce(nro <> st->>'ship_order', true)
         and not exists (select 1 from jsonb_array_elements_text(coalesce(f->'fuentes', '[]')) w(t)
                          where t like (nro || ': %') and t ~ (': (saldo |cancelada |MERCADERIA_COBRADA|FINANCIACION_PROPIA_|financiación propia:)')));
    m1 := case when exacto then (f->>'floor_main')::numeric else greatest(m0, (f->>'floor_main')::numeric) end;
    -- envío con dato exacto (marca «Envío cobrado», saldo de la NDP o importe de Despacho) → ese importe; si no, nunca por debajo de su piso
    s1 := case when exists (select 1 from jsonb_array_elements_text(coalesce(f->'fuentes', '[]')) w(t)
                             where st->>'ship_order' is not null and t like ((st->>'ship_order') || ': %')
                               and t ~ (': (ENVIO_COBRADO|saldo |cancelada |ENVIO_INDICADO_DESPACHO|ENVIO_CONFIRMADO_DESPACHO)'))
               then (f->>'floor_ship')::numeric else greatest(s0, (f->>'floor_ship')::numeric) end;
    if f->>'techo_main' is not null then m1 := least(m1, (f->>'techo_main')::numeric); s1 := least(s1, (f->>'techo_ship')::numeric); end if;
    m1 := round(greatest(m1, 0), 2); s1 := round(greatest(s1, 0), 2);
    if m1 <> m0 or s1 <> s0 then
      for a in select x.id from public.credit_note_applications x where x.sheet_key = p->>'sheet_key' and x.status = 'RESERVED'
                 and x.order_numbers && (select array_agg(v) from jsonb_array_elements_text(st->'order_numbers') v) for update loop
        perform public._release_noc('id', a.id::text, 'importe definitivo de la publicación: la nota ya no corresponde a esta parada');
      end loop;
      st := st || jsonb_build_object('merchandise_amount', m1, 'shipping_fee', s1, 'noc', '[]'::jsonb,
                 'cobranza_ajuste', jsonb_build_object('mercaderia_enviada', m0, 'envio_enviado', s0, 'fuentes', f->'fuentes', 'cc', f->'cc'));
      if st ? 'expected_amount' and st->'expected_amount' <> 'null'::jsonb then st := st || jsonb_build_object('expected_amount', nullif(m1 + s1, 0)); end if;
      stops := jsonb_set(stops, array[k::text], st);
      ajustes := ajustes || jsonb_build_array(jsonb_build_object('pedidos', st->'order_numbers', 'antes', jsonb_build_array(m0, s0), 'despues', jsonb_build_array(m1, s1), 'fuentes', f->'fuentes'));
    end if;
  end loop;
  if jsonb_typeof(p->'noc_release') = 'array' then
    perform public.release_credit_note(p->>'sheet_key', fp) from (select distinct value as fp from jsonb_array_elements_text(p->'noc_release')) notas;
  end if;
  if jsonb_array_length(ajustes) = 0 then return p; end if;
  insert into public.audit_log(actor_id, action, target_type, target_id, before, after)
  values (auth.uid(), 'COBRANZA_AJUSTADA_AL_PUBLICAR', 'route_sheet', p->>'sheet_key', null,
          jsonb_build_object('ajustes', ajustes, 'cliente', coalesce(p->>'okd_cliente', 'anterior'), 'intento', coalesce((p->>'okd_intento')::int, 0)));
  return p || jsonb_build_object('stops', stops, 'models_stale', true, 'cobranza_ajustes', ajustes);
end $$;
revoke all on function public.noc_publication_amounts(jsonb) from public, anon, authenticated;

-- compatibilidad: quien llame al control anterior ya no puede bloquear por importes
create or replace function public.noc_check_publication(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin return; end $$;
revoke all on function public.noc_check_publication(jsonb) from public, anon, authenticated;

do $install$ declare fn text; f text; begin
  foreach fn in array array['public.publish_route(jsonb)', 'public.dispatch_external_route(jsonb)', 'public.publish_route_revision(jsonb)'] loop
    f := pg_get_functiondef(fn::regprocedure);
    execute replace(f, 'perform public.noc_check_publication(p);', 'p := public.noc_publication_amounts(p);   -- 10/12/2026: importes definitivos en la misma operación');
  end loop;
end $install$;

-- ── 3) PDF / EXCEL / PANTALLA DE LA VERSIÓN GUARDADA ──────────────────────────────────────────────────────────────────────────────
-- Solo si la publicación cambió importes (models_stale). Se aceptan únicamente modelos cuyo total y cuyos importes por pedido coinciden con
-- las paradas guardadas. Idempotente: si ya se reemplazaron, devuelve la hoja sin cambios.
create or replace function public.route_refresh_models(p_route uuid, p_models jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.routes; tot_stops numeric; tot_model numeric; mal text;
begin
  if not (public.auth_has_perm('routes.publish') or public.auth_has_perm('routes.create')) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into r from public.routes where id = p_route for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if not public.can_manage_draft_of(coalesce(r.created_by, r.published_by)) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not coalesce((r.sheet_snapshot->>'models_stale')::boolean, false) then return jsonb_build_object('ok', true, 'repeated', true); end if;
  select round(sum(coalesce(merchandise_amount, 0) + coalesce(shipping_fee, 0)), 2) into tot_stops from public.route_stops where route_id = p_route;
  tot_model := round(coalesce((p_models->'pdf_model'->>'total')::numeric, -1), 2);
  if tot_model <> tot_stops then raise exception 'MODEL_MISMATCH: el total del PDF (%) no coincide con la hoja guardada (%)', tot_model, tot_stops using errcode = '23514'; end if;
  select string_agg(x->'r'->>'mainOrder', ', ') into mal from jsonb_array_elements(coalesce(p_models->'pdf_model'->'data', '[]')) x
   where x->'r'->>'mainOrder' is not null and not exists (
     select 1 from public.route_stops s where s.route_id = p_route and ltrim(x->'r'->>'mainOrder', '0') = any(array(select ltrim(v, '0') from unnest(s.order_numbers) v))
        and round(coalesce(s.merchandise_amount, 0) + coalesce(s.shipping_fee, 0), 2) = round(coalesce((x->>'monto')::numeric, 0), 2));
  if mal is not null then raise exception 'MODEL_MISMATCH: importes distintos de la hoja guardada en %', mal using errcode = '23514'; end if;
  update public.routes set sheet_snapshot = sheet_snapshot || jsonb_build_object('pdf_model', p_models->'pdf_model', 'xlsx_model', p_models->'xlsx_model',
         'screen_model', p_models->'screen_model', 'models_stale', false, 'models_refreshed_at', now()) where id = p_route;
  insert into public.audit_log(actor_id, action, target_type, target_id, after) values (auth.uid(), 'ROUTE_MODELS_REFRESHED', 'route', p_route::text, jsonb_build_object('total', tot_stops));
  return jsonb_build_object('ok', true, 'repeated', false, 'total', tot_stops);
end $$;
revoke all on function public.route_refresh_models(uuid, jsonb) from public, anon; grant execute on function public.route_refresh_models(uuid, jsonb) to authenticated;

-- reintento del PDF: informa si el modelo guardado quedó desactualizado y las paradas guardadas (mismo alcance y permiso que hoy)
create or replace function public.route_pdf_snapshot(p_route uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.routes;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.can_view_route(p_route) then raise exception 'FORBIDDEN_ROUTE: la hoja está fuera de tu alcance' using errcode = '42501'; end if;
  if not public.auth_has_perm('routes.publish') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into r from public.routes where id = p_route;
  return jsonb_build_object('number', r.number, 'version', r.version, 'pdf_model', r.sheet_snapshot->'pdf_model',
                            'models_stale', coalesce((r.sheet_snapshot->>'models_stale')::boolean, false),
                            'stops', case when coalesce((r.sheet_snapshot->>'models_stale')::boolean, false) then r.sheet_snapshot->'stops' else null end);
end; $$;

-- ── 4) Reglas 08 / 09 para TODOS los Constructores (incluida la PWA anterior): sin bloqueo posible ────────────────────────────────
update public.okd_feature_flags set enabled = true, updated_at = now(), updated_by = '10_publicar_importes_definitivos'
 where key in ('regla_cc_factura', 'tope_cuenta_corriente', 'tope_cuenta_corriente_estricto');

commit;
