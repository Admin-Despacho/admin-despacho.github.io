-- 03/12/2026 · «MERCADERÍA COBRADA» MANDA (hojas 04-000022 y 07-000010). Cambia SOLO public._noc_order_floor. Reversión: REVERTIR_05_marca_cobrada_manda.sql
-- Antes: el piso exigible anulaba la marca del operario en la mercadería ordinaria (el PDF cobraba el saldo completo). Ahora la marca deja el pedido
-- en $0, salvo la factura ordinaria de un pedido con financiación propia (se cobra la parte ordinaria). «Envío cobrado» deja el envío en $0.
begin;
set local lock_timeout = '5s';
do $g$ begin
  if md5(pg_get_functiondef('public._noc_order_floor(text,text,text,boolean)'::regprocedure)) <> '6c346b6c952e4581f8195f4b7bf0b2c6' then
    raise exception 'BASE_CAMBIADA: _noc_order_floor no es la de producción del 03/12 (6c346b6c…). No se modificó nada.'; end if;
end $g$;
insert into public.noc_floor_backup(id, def) values (2, pg_get_functiondef('public._noc_order_floor(text,text,text,boolean)'::regprocedure));
create or replace function public._noc_order_floor(p_order text, p_client text, p_sheet text, p_ship boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
-- PISO de UN pedido, calculado POR COMPROBANTE y sumado (cada factura UNA vez; sus cuotas de la última carga completa suman su saldo).
-- 03/12/2026 · LA MARCA MANDA: «Mercadería cobrada» del operario deja la mercadería del pedido en $0 (piso 0), salvo que el pedido tenga una
-- factura con financiación propia (plan ACTIVO): ahí la marca vale SOLO para esa factura y las ordinarias conservan su saldo. «Envío cobrado»
-- deja el envío en $0. Sin la marca: saldo exigible (financiación: lo exigible a la fecha, cuotas futuras diferidas).
-- Sin saldo ni importe verificable: total original del pedido guardado en el borrador (src.mainTotal). VACÍO ≠ CERO: nunca se inventa un monto.
declare ord text := ltrim(btrim(p_order), '0'); vari text[] := public._noc_doc_variants(p_client); draft jsonb; fila jsonb; invs text[]; inv text;
        sc bigint; sc_ok boolean; tot numeric := 0; parte numeric; saldo numeric; diferido numeric; fuente text[] := '{}'; cobrado boolean;
        plan record; conf numeric; sin_verificar text; reason text; aut text;
begin
  p_ship := coalesce(p_ship, false);
  select content into draft from public.route_drafts where client_sheet_key = p_sheet and status in ('BORRADOR', 'PUBLICADA') order by (status = 'BORRADOR') desc limit 1;
  select x into fila from jsonb_array_elements(coalesce(draft->'rows', '[]')) x where ltrim(case when p_ship then x->>'shipOrder' else x->>'mainOrder' end, '0') = ord limit 1;
  cobrado := not p_ship and coalesce(fila->>'cobradoMainOrig', fila->>'cobradoMain') = 'Sí';   -- la marca del operario (se conserva aunque el Constructor suba el importe)
  -- 03/12/2026: «Envío cobrado» del operario → el envío de ESTE pedido no se cobra en la hoja.
  if p_ship and fila->>'cobradoShip' = 'Sí' then return jsonb_build_object('amount', 0, 'source', 'ENVIO_COBRADO (marca del operario)'); end if;
  -- 02/12/2026: financiación propia APROBADA por Gerencia para ESTE pedido y ESTE cliente (autorización comercial APROBADA o APROBADA con
  -- modificación) + «Mercadería cobrada» del operario → la mercadería de ESTE pedido no se cobra en la hoja ($0). Cubre la factura recién emitida,
  -- que todavía no figura en el Saldo comprobante ni tiene plan. El envío se sigue cobrando aparte.
  if cobrado then
    select r.number into aut from public.com_requests r join public.com_clients c on c.id = r.client_id
     where r.kind = 'FINANCIACION' and r.status in ('APROBADA', 'APROBADA_MOD')
       and nullif(ltrim(regexp_replace(coalesce(r.order_ref, ''), '[^0-9]', '', 'g'), '0'), '') = ord
       and (c.cuit = any(vari) or c.doc_number = any(vari) or ('DNI:' || c.doc_number) = any(vari))
     order by r.decided_at desc nulls last limit 1;
    if aut is not null then return jsonb_build_object('amount', 0, 'source', 'FINANCIACION_PROPIA_APROBADA ' || aut || ' · MERCADERIA_COBRADA'); end if;
  end if;
  -- facturas del pedido: índice de Pedidos de la carga diaria (cada una UNA vez); si no las trae, las que el borrador ya vinculó
  select coalesce(array_agg(distinct x order by x), '{}') into invs from public.noc_order_invoices i, unnest(i.invoices) x
   where i.import_id = (select max(id) from public.noc_order_imports) and i.order_number = ord;
  if cardinality(invs) = 0 and fila is not null then
    select coalesce(array_agg(distinct d order by d), '{}') into invs from (
      select case when p_ship then fila->>'shipDoc' else fila->>'mainDoc' end d
      union select jsonb_array_elements_text(case when not p_ship and jsonb_typeof(fila->'src'->'mainFacturas') = 'array' then fila->'src'->'mainFacturas' else '[]' end)) z
     where nullif(btrim(d), '') is not null;
  end if;
  -- 03/12/2026: «Mercadería cobrada» sin financiación propia en el pedido → $0 (la marca manda; el Saldo comprobante puede no reflejar aún el pago).
  if cobrado and not exists (select 1 from public.financing_plans f where f.status = 'ACTIVO' and f.client_key = any(vari) and f.comp_label = any(invs)) then
    return jsonb_build_object('amount', 0, 'source', 'MERCADERIA_COBRADA (marca del operario)'); end if;
  -- 02/12/2026: una carga FALLIDA que no aplicó ningún lote (p. ej. ERROR al primer lote) no cambia ningún saldo: no invalida la última carga completa.
  -- Una carga en curso o fallida que SÍ aplicó lotes deja saldos mezclados: sigue sin usarse el Saldo comprobante (como antes).
  select i.id, i.status = 'OK' into sc, sc_ok from public.com_ingests i where i.kind = 'SC'
     and (i.status = 'OK' or coalesce(i.batches_done, 0) > 0 or exists (select 1 from public.com_ingest_batches b where b.ingest_id = i.id))
   order by i.loaded_at desc nulls last, i.id desc limit 1;
  if cardinality(invs) > 0 and sc_ok then
    foreach inv in array invs loop
      if exists (select 1 from public.noc_order_invoices i where i.import_id = (select max(id) from public.noc_order_imports) and i.order_number <> ord and inv = any(i.invoices)) then
        sin_verificar := inv;
        exit;
      end if;
      select f.parts, f.source_pending, f.operational_pending into plan from public.financing_plans f
       where f.status = 'ACTIVO' and f.client_key = any(vari) and f.comp_label = inv and (select count(*) from public.financing_plans g where g.status = 'ACTIVO' and g.client_key = any(vari) and g.comp_label = inv) = 1;
      if found and cobrado then fuente := fuente || ('FINANCIACION_PROPIA_MERCADERIA_COBRADA ' || inv); continue; end if;   -- $0 SOLO para esta factura
      parte := null; saldo := null;
      select round(sum(d.last_saldo), 2) into saldo from public.com_sc_documents d
       where d.comp = inv and d.cuit = any(vari) and d.prefix in ('FAC', 'NDP') and d.last_ingest_id = sc having bool_and(d.status is not distinct from 'OK' and d.last_saldo is not null and d.last_saldo >= 0);
      if saldo is not null then
        parte := saldo; fuente := fuente || ('saldo ' || inv);
        if found and jsonb_typeof(plan.parts) = 'array' and plan.source_pending = saldo and plan.operational_pending = saldo then   -- = producción: plan conciliado con el saldo importado
          select coalesce(sum((x->>'s')::numeric), 0) into diferido from jsonb_array_elements(plan.parts) x where (x->>'due')::date > (now() at time zone 'America/Argentina/Mendoza')::date;
          parte := greatest(0, saldo - diferido); fuente := fuente || ('financiación propia: exigible a la fecha ' || inv);
        end if;
      elsif exists (select 1 from public.com_sc_documents d where d.comp = inv and d.cuit = any(vari) and d.prefix in ('FAC', 'NDP') and d.last_ingest_id < sc)
            and not exists (select 1 from public.com_sc_documents d where d.comp = inv and d.cuit = any(vari) and d.last_ingest_id = sc)
            and exists (select 1 from public.com_sc_documents d where d.cuit = any(vari) and d.last_ingest_id = sc) then
        parte := 0; fuente := fuente || ('cancelada ' || inv);   -- figuraba y la última carga completa ya no la trae: PAGO acreditado (no es un dato ausente)
      else
        select round(max(d.amount), 2) into parte from public.com_sc_documents d where d.comp = inv and d.cuit = any(vari) and d.prefix in ('FAC', 'NDP') and d.amount > 0 having count(distinct d.amount) = 1;
        if parte is not null then fuente := fuente || ('total ' || inv); end if;   -- importe original inequívoco (repetido igual en cada cuota)
      end if;
      if parte is null then sin_verificar := inv; exit; end if;
      tot := tot + parte;
    end loop;
    if sin_verificar is null then return jsonb_build_object('amount', tot, 'source', array_to_string(fuente, ' + ')); end if;
    reason := 'saldo o total verificable de la factura ' || sin_verificar;
  end if;
  -- envío: la confirmación VIGENTE de Despacho para ese pedido y esa hoja (una sola vez)
  if p_ship and draft is not null then
    select (rw->'shipConfirm'->>'amount')::numeric into conf from jsonb_array_elements(coalesce(draft->'rows', '[]')) rw
     where ltrim(rw->>'shipOrder', '0') = ord and rw->'shipConfirm'->>'status' in ('CONFIRMED', 'MODIFIED_CONFIRMED') limit 1;
    if conf is not null then return jsonb_build_object('amount', round(conf, 2), 'source', 'ENVIO_CONFIRMADO_DESPACHO'); end if;
  end if;
  -- sin saldo ni factura verificables: el TOTAL ORIGINAL del pedido guardado en el borrador (antes de cualquier nota). VACÍO ≠ CERO.
  if not p_ship and jsonb_typeof(fila->'src'->'mainTotal') = 'number' then
    return jsonb_build_object('amount', round((fila->'src'->>'mainTotal')::numeric, 2), 'source', 'TOTAL_ORIGINAL_DEL_PEDIDO (borrador)'); end if;
  if p_ship and jsonb_typeof(fila->'shipCostOrig') = 'number' then
    return jsonb_build_object('amount', round((fila->>'shipCostOrig')::numeric, 2), 'source', 'ENVIO_ORIGINAL_DEL_PEDIDO (borrador)'); end if;
  return jsonb_build_object('amount', null, 'falta', coalesce(reason, 'saldo, factura y total original del pedido') || case when not coalesce(sc_ok, false) then ' (la última carga del Saldo comprobante no está completa)' else '' end);
end; $$;
revoke all on function public._noc_order_floor(text,text,text,boolean) from public, anon, authenticated;
commit;
