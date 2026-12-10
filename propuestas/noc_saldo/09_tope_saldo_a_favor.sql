-- 09 · TOPE POR SALDO DE CUENTA CORRIENTE · V4 (09/12/2026) · requiere 03 a 08 · NUNCA APLICADA EN PRODUCCIÓN (reemplaza a V2/V3).
-- Caso: hoja 04-000024, pedido 27902 · NDP $565.057,30, cuenta corriente $500.402,51 (NOC y recibos a favor) → $500.402,51.
--
-- ACTIVACIÓN CONTROLADA (interruptores de public.okd_feature_flags, creados APAGADOS):
--   · tope_cuenta_corriente           APAGADO → noc_sheet_floors y noc_check_publication = producción (sin tope, sin techo).
--   · tope_cuenta_corriente_estricto  APAGADO → el tope se aplica SOLO a Constructores que se identifican ('okd_cliente' = 'tope-cc-v4');
--                                     un navegador con la versión anterior publica como hoy (nunca queda bloqueado por el tope).
--
-- REGLA (aprobada 07/12 y 09/12; V4: piso y financiación sin decisiones comerciales nuevas):
--   · Nunca se manda a cobrar a un cliente más que su saldo VÁLIDO de cuenta corriente, menos lo que OTRAS hojas tienen pendiente de cobrar.
--   · Descuento: primero mercadería, después envío (el saldo se asigna primero a los envíos y lo que queda a la mercadería). Nunca negativos.
--   · Varios pedidos del cliente en la hoja: el saldo se reparte UNA vez, en el orden de las paradas.
--   · PISO vs TOPE (reglas DEFINITIVAS de Administración, 09/12/2026): la cuenta corriente válida manda. Pedido $100.000 con CC $80.000 → $80.000,
--     aunque ningún crédito documente la diferencia (aviso informativo en «Revisar»). Financiación propia: se cobra solo lo exigible y, si la
--     cuenta corriente es menor, la cuenta corriente (aviso informativo). «Mercadería cobrada: Sí» → mercadería $0 (decisión del operario).
--   · NUNCA SE BLOQUEA una hoja por importes (NOC_PISO / NOC_TOPE_CC): con el interruptor encendido, la publicación siempre termina. Al Constructor
--     nuevo se le devuelve una señal recuperable en sus dos primeros intentos (recalcula y reintenta solo); en el último, y para cualquier
--     Constructor anterior, se publica y queda advertencia en audit_log (COBRANZA_DIFERENCIA_PUBLICADA). Los controles técnicos no cambian.
--   · OTRAS HOJAS: lo que otras hojas (no anuladas, de cualquier fecha) tienen pendiente de cobrar a ese cliente se descuenta del saldo, medido
--     con el SALDO ACTUAL de sus comprobantes en el Saldo comprobante: si Cianbox ya imputó la cobranza (saldo $0) no se descuenta de nuevo.
--     Paradas NO_ENTREGADO / REPROGRAMAR no cobran → no se descuentan. Un pedido que vuelve a salir en esta hoja no se cuenta dos veces.
--   · Sin información válida: sin tope (regla vigente). Cero ≠ sin información.
--
-- «SALDO VÁLIDO»: última carga COMPLETA de cuenta corriente (status OK), un único cliente para las variantes del documento, y la carga ya
-- incluye los comprobantes de los pedidos (cada uno apareció en un Saldo comprobante cargado antes o junto con esa cuenta corriente).
begin;

insert into public.okd_feature_flags(key, enabled, note) values
  ('tope_cuenta_corriente', false, '09 · tope por saldo de cuenta corriente (Constructor que se identifica tope-cc-v4)'),
  ('tope_cuenta_corriente_estricto', false, '09 · aplicar el tope también a navegadores con la versión anterior (encender cuando todos estén actualizados)')
on conflict (key) do nothing;

-- Importe en formato argentino para los avisos de «Revisar» ($ 40.000,00)
create or replace function public._okd_ars(p numeric) returns text language sql immutable set search_path = '' as $$ select '$ ' || translate(to_char(round(coalesce(p, 0), 2), 'FM999,999,999,990.00'), ',.', '.,') $$;
revoke all on function public._okd_ars(numeric) from public, anon, authenticated;

-- Comprobantes de un pedido: índice de Pedidos (última importación); si no, los que vinculó el borrador.
create or replace function public._noc_docs_pedido(p_order text, p_draft jsonb) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare ord text := ltrim(btrim(coalesce(p_order, '')), '0'); out text[];
begin
  select coalesce(array_agg(distinct x), '{}') into out from public.noc_order_invoices i, unnest(i.invoices) x
   where i.import_id = (select max(id) from public.noc_order_imports) and i.order_number in (ord, btrim(p_order)) and nullif(btrim(x), '') is not null;   -- clave primaria (import_id, order_number)
  if cardinality(out) = 0 and p_draft is not null then
    select coalesce(array_agg(distinct v), '{}') into out from jsonb_array_elements(coalesce(p_draft->'rows', '[]')) r,
      lateral (values (case when ltrim(r->>'mainOrder', '0') = ord then r->>'mainDoc' when ltrim(r->>'shipOrder', '0') = ord then r->>'shipDoc' end)) t(v)
     where nullif(btrim(v), '') is not null;
  end if;
  return out;
end $$;
revoke all on function public._noc_docs_pedido(text, jsonb) from public, anon, authenticated;

-- Saldo VÁLIDO de la cuenta corriente de un cliente para los pedidos dados (valida=false → sin información válida → sin tope).
create or replace function public._noc_cc_valida(p_client text, p_orders text[], p_sheet text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare vari text[] := public._noc_doc_variants(p_client); cc_id bigint; cc_at timestamptz; sc_id bigint; cc numeric; cc_n int; cuit text; draft jsonb; o text;
        docs text[] := '{}'; d text; primera timestamptz; creditos numeric; ords text[]; otras numeric := 0; det jsonb := '[]'; s record; sd text[]; pend numeric;
begin
  if p_client is null or p_client = '' or p_client like 'TASK-%' then return jsonb_build_object('valida', false, 'motivo', 'sin cliente'); end if;
  select i.id, i.loaded_at into cc_id, cc_at from public.com_ingests i where i.kind = 'CC' and i.status = 'OK' order by i.loaded_at desc nulls last, i.id desc limit 1;
  if cc_id is null then return jsonb_build_object('valida', false, 'motivo', 'sin carga completa de cuenta corriente'); end if;
  select i.id into sc_id from public.com_ingests i where i.kind = 'SC' and i.status = 'OK' order by i.loaded_at desc nulls last, i.id desc limit 1;
  if sc_id is null then return jsonb_build_object('valida', false, 'motivo', 'sin carga completa de Saldo comprobante'); end if;
  select round(sum(b.saldo), 2), count(distinct b.cuit), min(b.cuit) into cc, cc_n, cuit from public.com_cc_balances b where b.ingest_id = cc_id and b.cuit = any(vari);
  if cc is null or cc_n <> 1 then return jsonb_build_object('valida', false, 'motivo', case when cc_n > 1 then 'más de un cliente para el documento' else 'cliente sin saldo en la cuenta corriente' end, 'cc_ingest', cc_id); end if;
  select content into draft from public.route_drafts where client_sheet_key = p_sheet order by (status = 'BORRADOR') desc limit 1;
  ords := array(select ltrim(btrim(x), '0') from unnest(coalesce(p_orders, '{}')) x);
  foreach o in array ords loop docs := docs || public._noc_docs_pedido(o, draft); end loop;
  docs := array(select distinct x from unnest(docs) x);
  if cardinality(docs) = 0 then return jsonb_build_object('valida', false, 'motivo', 'pedido sin comprobante verificable', 'cc', cc, 'cc_ingest', cc_id); end if;
  foreach d in array docs loop
    select min(g.loaded_at) into primera from public.com_sc_documents x join public.com_ingests g on g.id = x.first_ingest_id
     where x.cuit = any(vari) and (x.comp = d or x.comp_n = upper(regexp_replace(d, '[\s\[\]-]', '', 'g')));
    if primera is null then return jsonb_build_object('valida', false, 'motivo', 'comprobante ' || d || ' sin Saldo comprobante', 'cc', cc, 'cc_ingest', cc_id); end if;
    if primera > cc_at then return jsonb_build_object('valida', false, 'motivo', 'la cuenta corriente es anterior al comprobante ' || d, 'cc', cc, 'cc_ingest', cc_id); end if;
  end loop;
  -- créditos del cliente documentados en el Saldo comprobante (movimientos contables: NOC, recibos sin imputar, etc.)
  select coalesce(round(-sum(x.last_saldo) filter (where x.last_saldo < 0), 2), 0) into creditos from public.com_sc_documents x where x.cuit = any(vari) and x.last_ingest_id = sc_id;
  -- lo que OTRAS hojas tienen pendiente de cobrar a este cliente, medido con el saldo ACTUAL de sus comprobantes (no por fechas)
  for s in select r.number, st.order_numbers, round(coalesce(st.merchandise_amount, 0) + coalesce(st.shipping_fee, 0), 2) imp
             from public.routes r join public.route_stops st on st.route_id = r.id
            where r.sheet_key is distinct from p_sheet and r.status <> 'CANCELADA' and r.published_at > now() - interval '180 days'
              and coalesce(st.stop_type, 'PEDIDO') = 'PEDIDO' and st.client_key = any(vari)
              and coalesce(st.outcome, 'PENDIENTE') not in ('NO_ENTREGADO', 'REPROGRAMAR')
              and not (array(select ltrim(btrim(x), '0') from unnest(st.order_numbers) x) && ords) loop
    sd := '{}'; foreach o in array coalesce(s.order_numbers, '{}') loop sd := sd || public._noc_docs_pedido(o, null); end loop;
    sd := array(select distinct x from unnest(sd) x where not x = any(docs));
    if cardinality(sd) = 0 then pend := s.imp;   -- sin comprobante verificable: se considera pendiente (no se cobra dos veces la misma deuda)
    else select least(s.imp, coalesce(round(sum(greatest(x.last_saldo, 0)), 2), 0)) into pend from public.com_sc_documents x
          where x.cuit = any(vari) and x.last_ingest_id = sc_id and (x.comp = any(sd) or x.comp_n = any(array(select upper(regexp_replace(y, '[\s\[\]-]', '', 'g')) from unnest(sd) y)));
    end if;
    if pend > 0 then otras := otras + pend; det := det || jsonb_build_array(jsonb_build_object('hoja', s.number, 'pedidos', s.order_numbers, 'pendiente', pend)); end if;
  end loop;
  return jsonb_build_object('valida', true, 'cc', cc, 'cuit', cuit, 'cc_ingest', cc_id, 'creditos', creditos, 'otras_hojas', otras, 'otras_detalle', det, 'disponible', greatest(cc - otras, 0));
end $$;
revoke all on function public._noc_cc_valida(text, text[], text) from public, anon, authenticated;

-- Pisos (mínimo) y techos (máximo) de cada parada de la hoja. Idempotente: depende solo de la hoja enviada y de los datos cargados.
create or replace function public._noc_sheet_floors_cc(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare st jsonb; i int := 0; f jsonb; fl jsonb := '[]'; cli text; clis text[] := '{}'; ccs jsonb := '{}'; info jsonb; disp numeric; cred numeric; k int; quiere numeric;
        asig numeric; fm numeric; fs numeric; baja numeric; expl numeric; pm numeric; ps numeric; rev jsonb; ords text[]; out jsonb := '[]';
begin
  -- interruptores: apagado, o Constructor anterior sin modo estricto → EXACTAMENTE la salida de producción
  if not public._okd_flag('tope_cuenta_corriente') or (coalesce(p->>'okd_cliente', '') <> 'tope-cc-v4' and not public._okd_flag('tope_cuenta_corriente_estricto')) then
    for st in select value from jsonb_array_elements(coalesce(p->'stops', '[]')) loop
      if coalesce(st->>'stop_type', 'PEDIDO') = 'PEDIDO' and jsonb_typeof(st->'order_numbers') = 'array' then
        out := out || jsonb_build_array(jsonb_build_object('i', i) || public._noc_stop_floor(st, p->>'sheet_key')); end if;
      i := i + 1;
    end loop;
    return out;
  end if;
  for st in select value from jsonb_array_elements(coalesce(p->'stops', '[]')) loop
    if coalesce(st->>'stop_type', 'PEDIDO') = 'PEDIDO' and jsonb_typeof(st->'order_numbers') = 'array' then
      cli := coalesce(st->>'client_key', '');
      f := jsonb_build_object('i', i) || public._noc_stop_floor(st, p->>'sheet_key');
      f := f || jsonb_build_object('_cli', cli, '_orders', st->'order_numbers',
               '_qm', greatest(round(coalesce((st->>'merchandise_amount')::numeric, 0), 2), (f->>'floor_main')::numeric),
               '_qs', greatest(round(coalesce((st->>'shipping_fee')::numeric, 0), 2), (f->>'floor_ship')::numeric),
               -- piso con financiación propia (cuota exigible): el tope no lo reduce
               '_fin', exists (select 1 from jsonb_array_elements_text(coalesce(f->'fuentes', '[]')) v where v ~* '(financiación propia|FINANCIACION_PROPIA)'));
      fl := fl || jsonb_build_array(f);
      if not cli = any(clis) then clis := clis || cli; end if;
    end if;
    i := i + 1;
  end loop;
  foreach cli in array clis loop
    ords := (select array_agg(distinct v) from jsonb_array_elements(fl) x, jsonb_array_elements_text(x->'_orders') v where x->>'_cli' = cli);
    info := public._noc_cc_valida(cli, ords, p->>'sheet_key');
    ccs := jsonb_set(ccs, array[cli], info || jsonb_build_object('credito_libre', coalesce((info->>'creditos')::numeric, 0)));
  end loop;
  -- 1) envíos (prioridad de cobro), en el orden de las paradas
  for k in 0 .. jsonb_array_length(fl) - 1 loop
    f := fl->k; info := ccs->(f->>'_cli');
    if (info->>'valida')::boolean then
      disp := (info->>'disponible')::numeric; asig := least((f->>'_qs')::numeric, disp);
      ccs := jsonb_set(ccs, array[f->>'_cli', 'disponible'], to_jsonb(disp - asig));
      fl := jsonb_set(fl, array[k::text, '_as'], to_jsonb(asig));
    end if;
  end loop;
  -- 2) mercadería con lo que queda (el descuento cae primero sobre la mercadería), en el orden de las paradas
  for k in 0 .. jsonb_array_length(fl) - 1 loop
    f := fl->k; info := ccs->(f->>'_cli');
    if (info->>'valida')::boolean then
      disp := (info->>'disponible')::numeric; asig := least((f->>'_qm')::numeric, disp);
      ccs := jsonb_set(ccs, array[f->>'_cli', 'disponible'], to_jsonb(disp - asig));
      fl := jsonb_set(fl, array[k::text, '_am'], to_jsonb(asig));
    end if;
  end loop;
  -- 3) PISO vs TOPE (reglas definitivas de Administración, 09/12): la cuenta corriente válida manda —se cobra lo que debe el cliente aunque
  --    ningún crédito documente la diferencia, también sobre una cuota de financiación propia—; mercadería primero, después envío.
  --    Avisos INFORMATIVOS para «Revisar» (nunca bloquean): diferencia sin créditos documentados y tope sobre una cuota exigible.
  for k in 0 .. jsonb_array_length(fl) - 1 loop
    f := fl->k; info := ccs->(f->>'_cli'); rev := '[]';
    if (info->>'valida')::boolean then
      fm := (f->>'floor_main')::numeric; fs := (f->>'floor_ship')::numeric; pm := fm; ps := fs;
      foreach cli in array array['m', 's'] loop
        asig := (f->>('_a' || cli))::numeric; baja := case cli when 'm' then fm else fs end - asig;
        if baja > 0 then
          cred := (ccs->(f->>'_cli')->>'credito_libre')::numeric; expl := least(baja, cred);
          ccs := jsonb_set(ccs, array[f->>'_cli', 'credito_libre'], to_jsonb(cred - expl));
          if cli = 'm' and (f->>'_fin')::boolean then
            rev := rev || jsonb_build_array(jsonb_build_object('codigo', 'TOPE_SOBRE_CUOTA_EXIGIBLE', 'informativo', true,
                     'detalle', 'la cuota exigible de financiación propia es ' || public._okd_ars(fm) || ' y la cuenta corriente alcanza ' || public._okd_ars(asig) || ': se cobra la cuenta corriente'));
          elsif expl < baja then
            rev := rev || jsonb_build_array(jsonb_build_object('codigo', 'CC_SIN_CREDITOS_DOCUMENTADOS', 'informativo', true,
                     'detalle', 'se cobra la cuenta corriente: ' || public._okd_ars(baja - expl) || ' de diferencia con el saldo del ' ||
                     case cli when 'm' then 'pedido' else 'envío' end || ' no figuran como créditos en el Saldo comprobante'));
          end if;
          if cli = 'm' then pm := asig; else ps := asig; end if;
        end if;
      end loop;
      f := f || jsonb_build_object('floor_main', round(pm, 2), 'floor_ship', round(ps, 2),
             'techo_main', round(greatest((f->>'_am')::numeric, pm), 2), 'techo_ship', round(greatest((f->>'_as')::numeric, ps), 2),
             'cc', jsonb_build_object('saldo', info->'cc', 'creditos', info->'creditos', 'otras_hojas', info->'otras_hojas', 'otras_detalle', info->'otras_detalle', 'ingest', info->'cc_ingest', 'cuit', info->'cuit'),
             'revisar', rev);
      f := f || jsonb_build_object('topeada', ((f->>'techo_main')::numeric < (f->>'_qm')::numeric or (f->>'techo_ship')::numeric < (f->>'_qs')::numeric));
      if (f->>'topeada')::boolean then
        f := jsonb_set(f, '{fuentes}', coalesce(f->'fuentes', '[]') || to_jsonb('tope cuenta corriente: saldo ' || (info->>'cc') ||
               case when (info->>'otras_hojas')::numeric > 0 then ' − pendiente en otras hojas ' || (info->>'otras_hojas') else '' end ||
               '; mercadería ' || (f->>'_qm') || ' → ' || (f->>'techo_main') || ', envío ' || (f->>'_qs') || ' → ' || (f->>'techo_ship')));
      end if;
    else
      f := f || jsonb_build_object('techo_main', null, 'techo_ship', null, 'topeada', false, 'revisar', '[]'::jsonb, 'cc', jsonb_build_object('sin_informacion', info->>'motivo'));
    end if;
    out := out || jsonb_build_array(f - '_cli' - '_orders' - '_qm' - '_qs' - '_fin' - '_am' - '_as');
  end loop;
  return out;
end $$;
revoke all on function public._noc_sheet_floors_cc(jsonb) from public, anon, authenticated;

create or replace function public.noc_sheet_floors(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.auth_has_perm('routes.create') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not exists (select 1 from public.route_drafts d where d.client_sheet_key = p->>'sheet_key' and d.status = 'BORRADOR' and public.can_manage_draft_of(d.owner_id)) then
    raise exception 'DRAFT_NOT_FOUND' using errcode = 'P0002'; end if;
  return public._noc_sheet_floors_cc(p);
end; $$;

create or replace function public.noc_check_publication(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare f jsonb; st jsonb; c text; a record; dif text;
begin
  perform public._noc_regla_cc_liberar(p->>'sheet_key');
  -- bloqueo por cliente (hasta el fin de la transacción): dos publicaciones simultáneas del mismo cliente no consumen el mismo saldo
  if public._okd_flag('tope_cuenta_corriente') then
    for c in select distinct b.cuit from jsonb_array_elements(coalesce(p->'stops', '[]')) x, public.com_cc_balances b
              where b.ingest_id = (select i.id from public.com_ingests i where i.kind = 'CC' and i.status = 'OK' order by i.loaded_at desc nulls last, i.id desc limit 1)
                and b.cuit = any(public._noc_doc_variants(x->>'client_key')) order by 1 loop
      perform pg_advisory_xact_lock(hashtextextended('okd-cc:' || c, 0));
    end loop;
  end if;
  for f in select value from jsonb_array_elements(public._noc_sheet_floors_cc(p)) loop
    st := p->'stops'->((f->>'i')::int);
    -- parada topeada: la cuenta corriente ya descuenta las notas de crédito → una NOC reservada no se aplica otra vez
    if coalesce((f->>'topeada')::boolean, false) then
      for a in select x.id from public.credit_note_applications x where x.sheet_key = p->>'sheet_key' and x.status = 'RESERVED'
                 and x.order_numbers && (select array_agg(v) from jsonb_array_elements_text(st->'order_numbers') v) for update loop
        perform public._release_noc('id', a.id::text, 'tope cuenta corriente: el saldo ya descuenta los créditos del cliente');
      end loop;
    end if;
    if round(coalesce((st->>'merchandise_amount')::numeric, 0) * 100) < round((f->>'floor_main')::numeric * 100)
       or round(coalesce((st->>'shipping_fee')::numeric, 0) * 100) < round((f->>'floor_ship')::numeric * 100) then dif := 'NOC_PISO';
    elsif f->>'techo_main' is not null and (round(coalesce((st->>'merchandise_amount')::numeric, 0) * 100) > round((f->>'techo_main')::numeric * 100)
       or round(coalesce((st->>'shipping_fee')::numeric, 0) * 100) > round((f->>'techo_ship')::numeric * 100)) then dif := 'NOC_TOPE_CC';
    else dif := null; end if;
    if dif is not null then
      if not public._okd_flag('tope_cuenta_corriente') then   -- interruptor apagado: control de producción (sin cambios)
        if dif = 'NOC_PISO' then
          raise exception 'NOC_PISO: pedido % · el saldo exigible es % de mercadería y % de envío.', st->'order_numbers', f->>'floor_main', f->>'floor_ship' using errcode = '23514';
        end if;
      elsif p->>'okd_cliente' = 'tope-cc-v4' and coalesce((p->>'okd_intento')::int, 0) < 2 then
        -- Constructor nuevo: el saldo cambió en medio del clic → señal RECUPERABLE (no se guardó nada; recalcula y reintenta solo, sin preguntar)
        raise exception '%: pedido % · mercadería entre % y %, envío entre % y %.', dif, st->'order_numbers', f->>'floor_main', f->>'techo_main', f->>'floor_ship', f->>'techo_ship' using errcode = '23514';
      else
        -- NUNCA se bloquea la publicación por importes (reglas de Administración, 09/12): se publica y queda advertencia informativa
        insert into public.audit_log(actor_id, action, target_type, target_id, before, after)
        values (auth.uid(), 'COBRANZA_DIFERENCIA_PUBLICADA', 'route_sheet', p->>'sheet_key', null,
                jsonb_build_object('motivo', dif, 'pedidos', st->'order_numbers', 'mercaderia', st->'merchandise_amount', 'envio', st->'shipping_fee',
                                   'piso', jsonb_build_array(f->'floor_main', f->'floor_ship'), 'tope', jsonb_build_array(f->'techo_main', f->'techo_ship'),
                                   'cliente', coalesce(p->>'okd_cliente', 'anterior'), 'intento', coalesce((p->>'okd_intento')::int, 0)));
      end if;
    end if;
  end loop;
  -- Reintento transaccional si el navegador perdió la respuesta al liberar una NOC.
  -- release_credit_note valida el borrador, su propietario y el estado de la reserva.
  if jsonb_typeof(p->'noc_release') = 'array' then
    perform public.release_credit_note(p->>'sheet_key', fp)
    from (select distinct value as fp from jsonb_array_elements_text(p->'noc_release')) notas;
  end if;
end; $$;

commit;
