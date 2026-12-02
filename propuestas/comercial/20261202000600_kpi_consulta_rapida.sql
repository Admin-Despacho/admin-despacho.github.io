set local lock_timeout = '3s';
-- Claves equivalentes al cruce V5, indexadas una vez por fila del informe.
create function public.com_invoice_keys(invoices text[]) returns text[]
language sql immutable parallel safe set search_path = pg_catalog as $$
  select array(select distinct m[1] || m[2] || '|' || (m[3])::int || '|' || (m[4])::bigint from unnest(invoices) inv cross join lateral regexp_match(upper(inv), '(FAC|NDP)\s*\[([A-Z])\]\s*0*(\d{1,5})\s*-\s*0*(\d{1,9})') m order by 1);
$$;
create index noc_order_invoices_fin_keys on public.noc_order_invoices using gin (public.com_invoice_keys(invoices));

create or replace function public._com_fin_granted(p_key text, p_from date, p_to date, p_at timestamptz default now()) returns jsonb language sql stable security definer set search_path = public as $$
  with filas as (
    select d.*, array(select x from unnest(array[d.first_ingest_id, d.last_ingest_id]) x union select p.ingest_id from public.com_sc_presencia p where p.doc_key = d.doc_key) pres
    from public.com_sc_documents d
    where d.cuit = p_key and coalesce(d.class, '') = 'VENTA' and d.prefix in ('FAC', 'NDP') and d.amount > 0),
  validas as (   -- TODA presencia válida de cada cuota (primera, última e intermedias registradas) en cargas SUBIDAS HASTA p_at
    select f.*, array(select x from unnest(f.pres) x join public.com_ingests i on i.id = x and i.kind = 'SC' and i.status = 'OK' and i.at <= p_at) ok_pres from filas f),
  coexistencia as (
    select por_carga.comp_group, max(por_carga.n) max_juntas
    from (
      select f.comp_group, carga, count(distinct f.part_key) n
      from validas f cross join lateral unnest(f.ok_pres) carga
      group by f.comp_group, carga
    ) por_carga group by por_carga.comp_group
  ),
  ops as (
    select f.comp_group, max(f.comp) comp, min(f.doc_date) fecha, count(distinct f.doc_date) fechas, count(distinct f.part_key) cuotas,
           count(distinct f.amount) importes, max(f.amount) importe, array_agg(distinct f.due order by f.due) vencimientos, bool_or(f.status = 'CONFLICTO' and exists (select 1 from jsonb_array_elements(coalesce(f.conflict, '[]'::jsonb)) cf join public.com_ingests ci on ci.id = (cf->>'ingest')::bigint and ci.at <= p_at)) conflicto,   -- V5: solo conflictos que ya existían en p_at
           max(c.max_juntas) max_juntas
    from validas f left join coexistencia c on c.comp_group = f.comp_group where cardinality(f.ok_pres) > 0 group by f.comp_group having min(f.doc_date) between p_from and p_to),
  k as (select o.*, (select m[1] || m[2] || '|' || (m[3])::int || '|' || (m[4])::bigint from regexp_match(upper(o.comp), '(FAC|NDP)\s*\[([A-Z])\]\s*0*(\d{1,5})\s*-\s*0*(\d{1,9})') m) key from ops o)
  select coalesce(jsonb_agg(jsonb_build_object('fecha', k.fecha, 'comprobante', k.comp, 'cuotas', k.cuotas, 'vencimientos', to_jsonb(k.vencimientos), 'importe', k.importe,
      'estado', case when k.cuotas < 2 then 'VENTA_COMUN' when k.importes > 1 or k.fechas > 1 or k.conflicto or coalesce(k.max_juntas, 0) < 2 then 'A_VERIFICAR' else 'OTORGADA' end,
      'motivo', case when k.cuotas < 2 then null when k.importes > 1 or k.fechas > 1 or k.conflicto then 'importe original o fecha de emisión contradictorios entre cuotas'
                     when coalesce(k.max_juntas, 0) < 2 then 'ninguna carga conservada contiene dos de sus cuotas juntas' end,
      -- PEDIDO: del INFORME DE PEDIDOS de la carga diaria (noc_order_invoices), SOLO si el vínculo es inequívoco (un único pedido)
      'pedido', case when cardinality(orders.numbers) = 1 then orders.numbers[1] end,
      'pedidos_ambiguos', case when cardinality(orders.numbers) > 1 then to_jsonb(orders.numbers) end)
    order by k.fecha, k.comp), '[]')
  from k
  left join lateral (
    select array_agg(distinct oi.order_number order by oi.order_number) numbers
    from public.noc_order_invoices oi
    join public.noc_order_imports im on im.id = oi.import_id
    where im.imported_at <= p_at and k.key is not null
      and public.com_invoice_keys(oi.invoices) @> array[k.key]
  ) orders on true;
$$;
