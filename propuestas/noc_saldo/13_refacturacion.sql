-- 13 · REFACTURACIÓN INFORMADA EN «OBS PEDIDO» (15/12/2026) · requiere 01 y 03 a 10 (y 20261210_permiso_indice_supervisor) · NO APLICADA EN PRODUCCIÓN
--
-- Problema: un pedido vinculado a una NDP que después se canceló con una nota de crédito y se REFACTURÓ con una factura fiscal. La NDP queda con
-- saldo $0; el piso de la publicación (10 · _noc_order_floor) toma ese $0 como dato EXACTO y la mercadería sale sin cobrar.
-- Administración ahora escribe en «Obs Pedido» del informe de Pedidos: «REFACTURACION FAC [A] 0099-00001234».
--
-- Cambio (solo la FUENTE del saldo; ninguna otra regla de cobranza cambia):
--   · noc_import_orders guarda, además de las facturas de cada pedido, las referencias de refacturación del informe (columna nueva «refac»).
--   · _noc_order_floor: si las facturas del pedido suman $0 (o el pedido no tiene factura), y el informe trae UNA referencia de refacturación que
--     figura en la última carga COMPLETA del Saldo comprobante para el MISMO CUIT y que NO es de otro pedido → el piso es el SALDO PENDIENTE de esa
--     factura (pago parcial → lo que falta; financiación propia → lo exigible). Fuente «saldo <factura> (refacturación de …)».
--   · Referencia que no se puede verificar (inexistente, otro cliente, ambigua, de otro pedido, sin saldo informado) → SIN piso exacto: se conserva
--     el importe que envía el Constructor (nunca se inventa ni se baja a $0 por esto). Importe informado por el operario en Revisar → ese importe.
--   · Nunca bloquea la publicación (las funciones de publicación no cambian).
-- Reversión: REVERTIR_13_refacturacion.sql (restaura las funciones EXACTAS; la columna «refac» se conserva sin uso).
begin;
set local lock_timeout = '5s';

do $guard$ begin
  if to_regprocedure('public._noc_refac_floor(text,text[],text[],bigint,jsonb,jsonb)') is not null then raise exception 'YA_APLICADA. No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public._noc_order_floor(text,text,text,boolean)'::regprocedure), 'IMPORTE_CONFIRMADO_OPERARIO') = 0
     or strpos(pg_get_functiondef('public._noc_order_floor(text,text,text,boolean)'::regprocedure), '    if sin_verificar is null then return jsonb_build_object(''amount'', tot, ''source'', array_to_string(fuente, '' + '')); end if;') = 0
     or strpos(pg_get_functiondef('public._noc_order_floor(text,text,text,boolean)'::regprocedure), '  if cardinality(invs) > 0 and sc_ok then') = 0
     or strpos(pg_get_functiondef('public._noc_order_floor(text,text,text,boolean)'::regprocedure), 'plan record; conf numeric; sin_verificar text; reason text; n_ult int; n_null int; op numeric;') = 0 then
    raise exception 'BASE_CAMBIADA: _noc_order_floor no es la de 10 (publicar importes definitivos). No se modificó nada.'; end if;
  if strpos(pg_get_functiondef('public.noc_import_orders(text,jsonb)'::regprocedure), 'insert into public.noc_order_invoices(import_id, order_number, invoices)') = 0 then
    raise exception 'BASE_CAMBIADA: noc_import_orders. No se modificó nada.'; end if;
end $guard$;

create table if not exists public.noc_refac_backup(firma text primary key, def text not null, at timestamptz not null default now());
alter table public.noc_refac_backup enable row level security;
revoke all on public.noc_refac_backup from public, anon, authenticated;
insert into public.noc_refac_backup(firma, def)
select f, pg_get_functiondef(f::regprocedure) from unnest(array['public._noc_order_floor(text,text,text,boolean)', 'public.noc_import_orders(text,jsonb)']) f
on conflict (firma) do nothing;

alter table public.noc_order_invoices add column if not exists refac text[] not null default '{}';

-- referencia canónica «FAC [A] 0099-00001234» (la arma el Constructor desde «Obs Pedido»; cualquier otro texto se descarta)
create or replace function public._noc_refac_ok(t text) returns boolean language sql immutable set search_path = '' as $f$
  select coalesce(t ~ '^FAC \[[ABCEM]\] [0-9]{4,5}-[0-9]{8,9}$', false) $f$;
revoke all on function public._noc_refac_ok(text) from public, anon, authenticated;

-- PISO de la refacturación de un pedido cuyas facturas quedaron en $0 (o sin factura). null = no aplica (comportamiento de 10).
create or replace function public._noc_refac_floor(ord text, invs text[], vari text[], sc bigint, fila jsonb, draft jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare refs text[]; ref text; n_ult int; n_null int; saldo numeric; parte numeric; diferido numeric; plan record; op numeric; imp bigint; motivo text;
begin
  imp := (select max(id) from public.noc_order_imports);
  select coalesce(array_agg(distinct x order by x), '{}') into refs from (
    select unnest(i.refac) x from public.noc_order_invoices i where i.import_id = imp and i.order_number = ord
    union select jsonb_array_elements_text(case when jsonb_typeof(fila->'src'->'refacRefs') = 'array' then fila->'src'->'refacRefs' else '[]' end)) z
   where public._noc_refac_ok(x) and not (x = any(coalesce(invs, '{}')));
  -- importe que informó el operario para esta refacturación («Guardar importe» en Revisar)
  if jsonb_typeof(fila->'refacManual') = 'object' and jsonb_typeof(fila#>'{saldoRevisado,amount}') = 'number' then
    op := round((fila#>>'{saldoRevisado,amount}')::numeric, 2); if op < 0 then op := null; end if;
  end if;
  if cardinality(refs) = 0 then
    return case when op is not null then jsonb_build_object('amount', op, 'source', 'IMPORTE_CONFIRMADO_OPERARIO (refacturación)') end;
  end if;
  if cardinality(refs) > 1 then motivo := 'refacturación ambigua (' || array_to_string(refs, ', ') || ')';
  else
    ref := refs[1];
    if exists (select 1 from public.noc_order_invoices i where i.import_id = imp and i.order_number <> ord and (ref = any(i.invoices) or ref = any(i.refac)))
       or exists (select 1 from jsonb_array_elements(coalesce(draft->'rows', '[]')) x where ltrim(x->>'mainOrder', '0') <> ord
                   and (x->>'mainDoc' = ref or coalesce(x->'src'->'refacRefs', '[]') ? ref)) then
      motivo := 'la refacturación ' || ref || ' figura también en otro pedido';
    else
      select count(*), count(*) filter (where d.last_saldo is null or d.status is distinct from 'OK'), round(sum(greatest(d.last_saldo, 0)), 2)
        into n_ult, n_null, saldo from public.com_sc_documents d
       where (d.comp = ref or d.comp_n = upper(regexp_replace(ref, '[\s\[\]\-]', '', 'g'))) and d.cuit = any(vari) and d.prefix = 'FAC' and d.last_ingest_id = sc;
      if n_ult > 0 and n_null = 0 then
        parte := saldo;
        select f.parts, f.source_pending, f.operational_pending into plan from public.financing_plans f
         where f.status = 'ACTIVO' and f.client_key = any(vari) and f.comp_label = ref
           and (select count(*) from public.financing_plans g where g.status = 'ACTIVO' and g.client_key = any(vari) and g.comp_label = ref) = 1;
        if found and jsonb_typeof(plan.parts) = 'array' and plan.source_pending = saldo and plan.operational_pending = saldo then
          select coalesce(sum((x->>'s')::numeric), 0) into diferido from jsonb_array_elements(plan.parts) x where (x->>'due')::date > (now() at time zone 'America/Argentina/Mendoza')::date;
          parte := greatest(0, saldo - diferido);
          return jsonb_build_object('amount', parte, 'source', 'saldo ' || ref || ' (refacturación de ' || coalesce(nullif(array_to_string(invs, ', '), ''), 'pedido sin factura') || ') + financiación propia: exigible a la fecha ' || ref);
        end if;
        return jsonb_build_object('amount', parte, 'source', 'saldo ' || ref || ' (refacturación de ' || coalesce(nullif(array_to_string(invs, ', '), ''), 'pedido sin factura') || ')');
      end if;
      motivo := 'saldo de la refacturación ' || ref || ' en el Saldo comprobante (mismo CUIT)';
    end if;
  end if;
  -- sin verificar: manda el importe del operario; si no hay, SIN piso (se conserva lo que envía el Constructor)
  if op is not null then return jsonb_build_object('amount', op, 'source', 'IMPORTE_CONFIRMADO_OPERARIO (refacturación)'); end if;
  return jsonb_build_object('amount', null, 'falta', motivo);
end $$;
revoke all on function public._noc_refac_floor(text, text[], text[], bigint, jsonb, jsonb) from public, anon, authenticated;

do $install$ declare f text; begin
  f := pg_get_functiondef('public._noc_order_floor(text,text,text,boolean)'::regprocedure);
  f := replace(f, '    if sin_verificar is null then return jsonb_build_object(''amount'', tot, ''source'', array_to_string(fuente, '' + '')); end if;',
    '    if sin_verificar is null and not p_ship and tot = 0 then   -- 13 · refacturación: las facturas del pedido quedaron en $0' || chr(10) ||
    '      rx := public._noc_refac_floor(ord, invs, vari, sc, fila, draft); if rx is not null then return rx; end if;' || chr(10) ||
    '    end if;' || chr(10) ||
    '    if sin_verificar is null then return jsonb_build_object(''amount'', tot, ''source'', array_to_string(fuente, '' + '')); end if;');
  f := replace(f, '  if cardinality(invs) > 0 and sc_ok then',
    '  if cardinality(invs) = 0 and sc_ok and not p_ship then rx := public._noc_refac_floor(ord, invs, vari, sc, fila, draft); if rx is not null then return rx; end if; end if;   -- 13 · pedido sin factura con refacturación' || chr(10) ||
    '  if cardinality(invs) > 0 and sc_ok then');
  f := replace(f, 'plan record; conf numeric; sin_verificar text; reason text; n_ult int; n_null int; op numeric;', 'plan record; conf numeric; sin_verificar text; reason text; n_ult int; n_null int; op numeric; rx jsonb;');
  if strpos(f, '_noc_refac_floor') = 0 or strpos(f, 'rx jsonb;') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR _noc_order_floor'; end if;
  execute f;
  f := pg_get_functiondef('public.noc_import_orders(text,jsonb)'::regprocedure);
  f := replace(f, 'insert into public.noc_order_invoices(import_id, order_number, invoices)', 'insert into public.noc_order_invoices(import_id, order_number, invoices, refac)');
  f := replace(f, 'from jsonb_array_elements_text(item->''invoices'') doc where trim(doc) <> '''' order by 1)',
    'from jsonb_array_elements_text(item->''invoices'') doc where trim(doc) <> '''' order by 1),' || chr(10) ||
    '      array(select distinct r from jsonb_array_elements_text(case when jsonb_typeof(item->''refac'') = ''array'' then item->''refac'' else ''[]'' end) r where public._noc_refac_ok(r) order by 1)   -- 13 · refacturación');
  if strpos(f, 'invoices, refac)') = 0 or strpos(f, '13 · refacturación') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR noc_import_orders'; end if;
  execute f;
end $install$;
commit;
