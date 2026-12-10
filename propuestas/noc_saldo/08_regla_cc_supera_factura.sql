-- 08 · REGLA «CUENTA CORRIENTE SUPERA LA FACTURA» (07/12/2026) · requiere 03 a 07 (producción del 05/12).
-- Para cada factura de un pedido se comparan, EN CENTAVOS y sin tolerancia:
--   · el saldo de la cuenta corriente del cliente (última carga COMPLETA de Cianbox, com_cc_balances) y
--   · el importe original de la factura (Saldo comprobante, com_sc_documents).
-- Si la cuenta corriente SUPERA el importe original (aunque sea por $0,01), esa factura sale a cobrar por su saldo pendiente exacto
-- (lo que ya calcula _noc_order_floor) y NINGUNA NOC puede reducirla. Igual o menor: regla vigente (NOC + control de piso), sin cambios.
-- El envío queda fuera de la comparación. Sin datos verificados (sin carga completa, sin saldo de cuenta corriente o sin importe original
-- inequívoco) NO se activa la regla: se conserva la vigente y nunca se convierte un dato desconocido en cero.
-- UNA decisión (_noc_regla_cc) usada en los tres momentos:
--   1. al reservar una NOC (apply_credit_note): se descarta con $0 reservado y $0 consumido;
--   2. al abrir/recalcular un borrador (noc_review_sheet): libera SOLO las reservas de esa hoja que dejaron de corresponder;
--   3. al publicar (noc_check_publication, que usan publish_route, dispatch_external_route y publish_route_revision): mismas liberaciones
--      dentro de la transacción de la publicación, antes del control de piso y del consumo de las reservas.
-- Sin cambios en _noc_order_floor, noc_sheet_floors, financiación propia, marcas de cobrado ni pedidos mixtos.
begin;

-- ACTIVACIÓN CONTROLADA (V4, 09/12/2026): interruptores en la base, APAGADOS por defecto. Apagados, todas las funciones se comportan EXACTAMENTE
-- como producción (el Constructor anterior sigue funcionando igual). Se encienden con un UPDATE y se apagan igual (reversión inmediata, sin migración).
create table if not exists public.okd_feature_flags (
  key text primary key, enabled boolean not null default false, note text, updated_at timestamptz not null default now(), updated_by text);
alter table public.okd_feature_flags enable row level security;   -- sin políticas: solo lo leen las funciones del servidor
revoke all on public.okd_feature_flags from public, anon, authenticated;
insert into public.okd_feature_flags(key, enabled, note) values
  ('regla_cc_factura', false, '08 · CC > factura: se cobra el saldo pendiente exacto y la NOC no se aplica')
on conflict (key) do nothing;
create or replace function public._okd_flag(p_key text) returns boolean
language sql stable security definer set search_path = '' as $$ select coalesce((select f.enabled from public.okd_feature_flags f where f.key = p_key), false) $$;
revoke all on function public._okd_flag(text) from public, anon, authenticated;

create or replace function public._noc_regla_cc(p_order text, p_client text, p_sheet text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare ord text := ltrim(btrim(coalesce(p_order, '')), '0'); vari text[] := public._noc_doc_variants(p_client); draft jsonb; fila jsonb; invs text[]; inv text;
        sc bigint; sc_ok boolean; cc_id bigint; cc numeric; cc_n int; orig numeric; nueva boolean; facs jsonb := '[]'; todas boolean := true;
begin
  select content into draft from public.route_drafts where client_sheet_key = p_sheet and status in ('BORRADOR', 'PUBLICADA') order by (status = 'BORRADOR') desc limit 1;
  select x into fila from jsonb_array_elements(coalesce(draft->'rows', '[]')) x where ltrim(x->>'mainOrder', '0') = ord limit 1;
  -- el envío (pedido de flete) queda fuera de la comparación entre cuenta corriente y factura
  if fila is null and exists (select 1 from jsonb_array_elements(coalesce(draft->'rows', '[]')) x where ltrim(x->>'shipOrder', '0') = ord) then
    return jsonb_build_object('aplica', false, 'envio', true);
  end if;
  -- facturas del pedido: las mismas que usa _noc_order_floor (índice de Pedidos; si no, las que vinculó el borrador). Cada una UNA vez.
  select coalesce(array_agg(distinct x order by x), '{}') into invs from public.noc_order_invoices i, unnest(i.invoices) x
   where i.import_id = (select max(id) from public.noc_order_imports) and i.order_number = ord;
  if cardinality(invs) = 0 and fila is not null then
    select coalesce(array_agg(distinct d order by d), '{}') into invs from (
      select fila->>'mainDoc' d union select jsonb_array_elements_text(case when jsonb_typeof(fila->'src'->'mainFacturas') = 'array' then fila->'src'->'mainFacturas' else '[]' end)) z
     where nullif(btrim(d), '') is not null;
  end if;
  -- misma carga del Saldo comprobante que _noc_order_floor (completa)
  select i.id, i.status = 'OK' into sc, sc_ok from public.com_ingests i where i.kind = 'SC'
     and (i.status = 'OK' or coalesce(i.batches_done, 0) > 0 or exists (select 1 from public.com_ingest_batches b where b.ingest_id = i.id))
   order by i.loaded_at desc nulls last, i.id desc limit 1;
  -- saldo de la cuenta corriente: última carga COMPLETA del informe de cuenta corriente (un solo cliente por variante de documento)
  select i.id into cc_id from public.com_ingests i where i.kind = 'CC' and i.status = 'OK' order by i.loaded_at desc nulls last, i.id desc limit 1;
  select round(sum(b.saldo), 2), count(distinct b.cuit) into cc, cc_n from public.com_cc_balances b where b.ingest_id = cc_id and b.cuit = any(vari);
  if cardinality(invs) = 0 or not coalesce(sc_ok, false) or cc is null or cc_n <> 1 then
    return jsonb_build_object('aplica', false, 'motivo', 'sin datos verificados: se conserva la regla vigente', 'cc', cc, 'cc_ingest', cc_id, 'facturas', to_jsonb(invs));
  end if;
  foreach inv in array invs loop
    -- importe ORIGINAL inequívoco de la factura (repetido igual en cada cuota); también si la última carga ya no la trae (saldada)
    select round(max(d.amount), 2) into orig from public.com_sc_documents d
     where d.comp = inv and d.cuit = any(vari) and d.prefix in ('FAC', 'NDP') and d.amount > 0 having count(distinct round(d.amount, 2)) = 1;
    nueva := orig is not null and round(cc * 100) > round(orig * 100);   -- centavos, sin tolerancia: la igualdad NO activa la regla
    facs := facs || jsonb_build_array(jsonb_build_object('comp', inv, 'original', orig, 'nueva', nueva));
    todas := todas and nueva;
  end loop;
  return jsonb_build_object('aplica', todas, 'cc', cc, 'cc_ingest', cc_id, 'facturas', facs);
end; $$;
revoke all on function public._noc_regla_cc(text, text, text) from public, anon, authenticated;

-- Libera las reservas de UNA hoja que la regla ya no admite (solo destino PEDIDO_ACTUAL; solo esa hoja). Devuelve lo liberado.
create or replace function public._noc_regla_cc_liberar(p_sheet text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a record; o text; reg jsonb; regs jsonb; tot int; bloq int; out jsonb := '[]';
begin
  if not public._okd_flag('regla_cc_factura') then return '[]'; end if;   -- interruptor apagado: como producción
  for a in select x.id, x.fingerprint, x.amount, x.order_numbers, n.comp, n.cuit from public.credit_note_applications x join public.credit_notes n on n.fingerprint = x.fingerprint
            where x.sheet_key = p_sheet and x.status = 'RESERVED' and x.destination = 'PEDIDO_ACTUAL' order by x.created_at for update of x loop
    regs := '[]'; tot := 0; bloq := 0;
    foreach o in array coalesce(a.order_numbers, '{}') loop
      reg := public._noc_regla_cc(o, a.cuit, p_sheet);
      if coalesce((reg->>'envio')::boolean, false) then continue; end if;
      tot := tot + 1; regs := regs || jsonb_build_array(jsonb_build_object('pedido', o) || reg);
      if (reg->>'aplica')::boolean then bloq := bloq + 1; end if;
    end loop;
    if tot > 0 and bloq = tot then
      perform public._release_noc('id', a.id::text, 'regla CC > factura: se cobra el saldo pendiente exacto');
      out := out || jsonb_build_array(jsonb_build_object('fingerprint', a.fingerprint, 'comp', a.comp, 'amount', a.amount, 'orders', to_jsonb(a.order_numbers), 'reglas', regs));
    end if;
  end loop;
  return out;
end; $$;
revoke all on function public._noc_regla_cc_liberar(text) from public, anon, authenticated;

-- 1 · RESERVA: la regla decide ANTES de reservar. La función vigente queda intacta como _apply_credit_note_v07 (solo la llama esta).
alter function public.apply_credit_note(jsonb) rename to _apply_credit_note_v07;
revoke all on function public._apply_credit_note_v07(jsonb) from public, anon, authenticated;
create function public.apply_credit_note(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare dest text := coalesce(nullif(p->>'destination', ''), 'PEDIDO_ACTUAL'); o text; reg jsonb; regs jsonb := '[]'; tot int := 0; bloq int := 0; idn jsonb; lib int := 0;
begin
  if not public._okd_flag('regla_cc_factura') then return public._apply_credit_note_v07(p); end if;   -- interruptor apagado: función de producción
  if not public.auth_has_perm('routes.create') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if dest = 'PEDIDO_ACTUAL' and nullif(p->>'sheet_key', '') is not null and jsonb_typeof(p->'order_numbers') = 'array' then
    perform public._draft(p->>'sheet_key', true);   -- mismo control de borrador que la función vigente (dueño y estado)
    for o in select distinct value from jsonb_array_elements_text(p->'order_numbers') loop
      reg := public._noc_regla_cc(o, coalesce(nullif(p->>'client_key', ''), p->>'cuit'), p->>'sheet_key');
      if coalesce((reg->>'envio')::boolean, false) then continue; end if;
      tot := tot + 1; regs := regs || jsonb_build_array(jsonb_build_object('pedido', o) || reg);
      if (reg->>'aplica')::boolean then bloq := bloq + 1; end if;
    end loop;
    if tot > 0 and bloq = tot then
      -- reintento de una reserva anterior de ESTA operación que ya no corresponde (p. ej. cambió el saldo): se libera
      if nullif(p->>'op_id', '') is not null then
        select count(*) into lib from public.credit_note_applications where op_id = p->>'op_id' and sheet_key = p->>'sheet_key' and status = 'RESERVED';
        if lib > 0 then perform public._release_noc('op_id', p->>'op_id', 'regla CC > factura: se cobra el saldo pendiente exacto'); end if;
      end if;
      idn := public._noc_identity(p);
      insert into public.audit_log(actor_id, action, target_type, target_id, after)
      values (auth.uid(), 'NOC_DESCARTADA_REGLA_CC', 'credit_note', coalesce(idn->>'fingerprint', p->>'comp'),
              jsonb_build_object('comp', p->>'comp', 'sheet_key', p->>'sheet_key', 'requested', p->>'amount', 'reservado', 0, 'liberadas', lib, 'reglas', regs));
      return jsonb_build_object('ok', false, 'code', 'NOC_REGLA_CC', 'applied', 0, 'fingerprint', idn->>'fingerprint', 'reglas', regs,
        'message', 'NO SE APLICA · la cuenta corriente ($ ' || translate(to_char((regs->0->>'cc')::numeric, 'FM999,999,999,990.00'), ',.', '.,') ||
                   ') supera el importe original de la factura: se cobra su saldo pendiente exacto y la NOC queda disponible');
    end if;
  end if;
  return public._apply_credit_note_v07(p);
end; $$;
revoke all on function public.apply_credit_note(jsonb) from public, anon; grant execute on function public.apply_credit_note(jsonb) to authenticated, service_role;

-- 2 · BORRADOR: al abrirlo o recalcularlo (saldos nuevos) libera solo las reservas de esa hoja que la regla ya no admite.
create or replace function public.noc_review_sheet(p_sheet_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.auth_has_perm('routes.create') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform public._draft(p_sheet_key, false);   -- mismo control que release_credit_note
  return jsonb_build_object('liberadas', public._noc_regla_cc_liberar(p_sheet_key));
end; $$;
revoke all on function public.noc_review_sheet(text) from public, anon; grant execute on function public.noc_review_sheet(text) to authenticated, service_role;

-- 3 · PUBLICACIÓN: se vuelve a validar DENTRO de la transacción (cambio de saldo entre la reserva y el clic): las reservas que la regla no
--     admite se liberan ANTES del control de piso y del consumo; nada se consume de una NOC descartada. Resto idéntico a la versión vigente.
create or replace function public.noc_check_publication(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare st jsonb; f jsonb;
begin
  perform public._noc_regla_cc_liberar(p->>'sheet_key');
  for st in select value from jsonb_array_elements(coalesce(p->'stops', '[]')) loop
    if coalesce(st->>'stop_type', 'PEDIDO') <> 'PEDIDO' or jsonb_typeof(st->'order_numbers') is distinct from 'array' then continue; end if;
    f := public._noc_stop_floor(st, p->>'sheet_key');
    if round(coalesce((st->>'merchandise_amount')::numeric, 0) * 100) < round((f->>'floor_main')::numeric * 100)
       or round(coalesce((st->>'shipping_fee')::numeric, 0) * 100) < round((f->>'floor_ship')::numeric * 100) then
      raise exception 'NOC_PISO: pedido % · el saldo exigible es % de mercadería y % de envío.', st->'order_numbers', f->>'floor_main', f->>'floor_ship' using errcode = '23514';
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
