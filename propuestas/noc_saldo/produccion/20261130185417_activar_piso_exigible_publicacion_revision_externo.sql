-- Solo las funciones internas de reserva y publicación pueden llamar esta función.
create function public.noc_verified_order_balance(p_order text, p_document text)
returns numeric language plpgsql stable security definer set search_path = '' as $$
declare docs text[]; sc bigint; balance numeric; eligible boolean;
begin
  select i.invoices into docs from public.noc_order_invoices i
    where i.import_id=(select max(id) from public.noc_order_imports)
    and i.order_number=ltrim(btrim(p_order),'0');
  if coalesce(cardinality(docs),0) <> 1 then
    raise exception 'No hay una factura única en el informe de Pedidos para el pedido %',p_order;
  end if;
  if exists(select 1 from public.noc_order_invoices i where
    i.import_id=(select max(id) from public.noc_order_imports) and
    i.order_number<>ltrim(btrim(p_order),'0') and docs[1]=any(i.invoices)) then
    raise exception 'La factura figura en varios pedidos';
  end if;
  select id into sc from public.com_ingests where kind='SC'
    order by loaded_at desc nulls last,id desc limit 1;
  select round(sum(d.last_saldo),2), bool_and(d.status='OK' and d.last_saldo is not null
      and d.last_saldo>=0 and d.last_ingest_id=sc and d.cuit=p_document)
    into balance,eligible from public.com_sc_documents d where d.comp=docs[1]
    and d.prefix in ('FAC','NDP');
  if p_document is null or eligible is distinct from true or balance is null or not exists(
    select 1 from public.com_ingests where id=sc and status='OK') then
    raise exception 'Falta un saldo de comprobante vigente e inequívoco para el pedido %',p_order;
  end if;
  return balance;
end;
$$;
revoke all on function public.noc_verified_order_balance(text,text) from public, anon, authenticated;

create function public.noc_order_due(p_order text, p_client text)
returns numeric language plpgsql stable security definer set search_path='' as $$
declare balance numeric; terms jsonb; schedule jsonb; deferred numeric; scheduled numeric; invoice text;
begin
  balance := public.noc_verified_order_balance(p_order,p_client);
  -- El plan operativo identifica el comprobante y el cliente. Reconciliar cada
  -- vencimiento con el saldo importado evita usar un calendario anterior.
  select invoices[1] into invoice from public.noc_order_invoices
    where import_id=(select max(id) from public.noc_order_imports)
      and order_number=ltrim(btrim(p_order),'0');
  select case when count(*)=1 then (array_agg(f.parts))[1] end into schedule
    from public.financing_plans f where f.client_key=p_client and f.comp_label=invoice
      and f.status='ACTIVO' and f.source_pending=balance and f.operational_pending=balance;
  if jsonb_typeof(schedule)='array' and jsonb_array_length(schedule)>1 then
    if not exists (
      select 1 from (
        select (part->>'due')::date as due,(part->>'s')::numeric as saldo,1 as qty
          from jsonb_array_elements(schedule) part
        union all
        select d.due,d.last_saldo,-1 from public.com_sc_documents d
          where d.cuit=p_client and d.comp=invoice
      ) installments group by due,saldo
      having due is null or saldo is null or saldo<0 or sum(qty)<>0
    ) then
      select coalesce(sum((part->>'s')::numeric),0) into deferred
        from jsonb_array_elements(schedule) part
        where (part->>'due')::date > (now() at time zone 'America/Argentina/Mendoza')::date;
      return greatest(0,balance-deferred);
    end if;
  end if;
  return balance;
end;
$$;
revoke all on function public.noc_order_due(text,text) from public,anon,authenticated;

create function public.noc_check_publication(p jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare stop jsonb; ord text; floor_main numeric; floor_ship numeric;
begin
  for stop in select value from jsonb_array_elements(p->'stops') loop
    if coalesce(stop->>'stop_type','PEDIDO') <> 'PEDIDO' then continue; end if;
    if jsonb_typeof(stop->'order_numbers') is distinct from 'array' or
       jsonb_array_length(stop->'order_numbers')=0 then raise exception 'Falta identificar el pedido para verificar el cobro'; end if;
    floor_main:=0; floor_ship:=0;
    for ord in select value from jsonb_array_elements_text(stop->'order_numbers') order by value loop
      if ord=stop->>'ship_order' then floor_ship:=floor_ship+public.noc_order_due(ord,stop->>'client_key');
      else floor_main:=floor_main+public.noc_order_due(ord,stop->>'client_key'); end if;
    end loop;
    if coalesce((stop->>'merchandise_amount')::numeric,-1)<floor_main or
       coalesce((stop->>'shipping_fee')::numeric,-1)<floor_ship or
       (stop->>'expected_amount')::numeric<floor_main+floor_ship then
      raise exception 'NOC_PISO: el saldo exigible es % de mercadería y % de envío. Actualizá la hoja antes de publicar.',floor_main,floor_ship using errcode='23514';
    end if;
  end loop;
end;
$$;
revoke all on function public.noc_check_publication(jsonb) from public,anon,authenticated;


do $install$ declare f text:=pg_get_functiondef('public.publish_route(jsonb)'::regprocedure); begin if strpos(f,'  perform public.reserve_orders(')=0 or strpos(f,'noc_check_publication')>0 then raise exception 'Definición inesperada'; end if; execute replace(f,'  perform public.reserve_orders(',E'  perform public.noc_check_publication(p);\n  perform public.reserve_orders('); end $install$;

do $install$ declare f text:=pg_get_functiondef('public.dispatch_external_route(jsonb)'::regprocedure); begin if strpos(f,'  perform public.reserve_orders(')=0 or strpos(f,'noc_check_publication')>0 then raise exception 'Definición inesperada'; end if; execute replace(f,'  perform public.reserve_orders(',E'  perform public.noc_check_publication(p);\n  perform public.reserve_orders('); end $install$;

do $install$ declare f text:=pg_get_functiondef('public.publish_route_revision(jsonb)'::regprocedure); begin if strpos(f,'  select array_agg(distinct v order by v) into new_ords')=0 or strpos(f,'noc_check_publication')>0 then raise exception 'Definición inesperada'; end if; execute replace(f,'  select array_agg(distinct v order by v) into new_ords',E'  perform public.noc_check_publication(p);\n  select array_agg(distinct v order by v) into new_ords'); end $install$;
