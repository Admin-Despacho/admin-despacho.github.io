-- Índice de comprobantes declarados en el informe de Pedidos.
-- Un archivo completo se registra en una sola transacción. Una carga repetida
-- conserva su secuencia original y no vuelve a ser la carga más reciente.
create table public.noc_order_imports (
  id bigint generated always as identity primary key,
  file_hash text not null unique check (file_hash ~ '^[0-9a-f]{64}$'),
  imported_at timestamptz not null default now(),
  imported_by uuid not null
);
create table public.noc_order_invoices (
  import_id bigint not null references public.noc_order_imports(id),
  order_number text not null check (order_number ~ '^[1-9][0-9]*$'),
  invoices text[] not null,
  primary key (import_id, order_number)
);
alter table public.noc_order_imports enable row level security;
alter table public.noc_order_invoices enable row level security;
revoke all on public.noc_order_imports, public.noc_order_invoices from public, anon, authenticated;

create function public.noc_import_orders(p_hash text, p_orders jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare batch_id bigint;
begin
  perform public._com_require_session();
  if auth.uid() is null or not coalesce(public.auth_has_perm('com.sources.upload'),false) then
    raise exception 'FORBIDDEN' using errcode='42501';
  end if;
  if jsonb_typeof(p_orders) is distinct from 'array' or jsonb_array_length(p_orders)=0 then
    raise exception 'Falta el informe de Pedidos';
  end if;
  perform pg_advisory_xact_lock(14194640, 1);
  select id into batch_id from public.noc_order_imports where file_hash=p_hash;
  if found then return batch_id; end if;
  insert into public.noc_order_imports(file_hash, imported_by) values(p_hash,auth.uid()) returning id into batch_id;
  insert into public.noc_order_invoices(import_id, order_number, invoices)
    select batch_id, ltrim(btrim(item->>'id'),'0'), array(select distinct trim(doc)
      from jsonb_array_elements_text(item->'invoices') doc where trim(doc) <> '' order by 1)
    from jsonb_array_elements(p_orders) item;
  return batch_id;
end;
$$;
revoke all on function public.noc_import_orders(text,jsonb) from public, anon;
grant execute on function public.noc_import_orders(text,jsonb) to authenticated;
