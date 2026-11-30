do $$ begin if md5(pg_get_functiondef('public._com_reconcile_padron(bigint,boolean)'::regprocedure)) <> '0904d0c10f01f37e75322d0cebf992c3' then raise exception 'La función cambió: revisar antes de instalar'; end if; end $$;
CREATE OR REPLACE FUNCTION public._com_reconcile_padron(p_ingest_id bigint, p_solo_dni boolean)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare r jsonb; c public.com_clients;
begin
  for r in
    with docs as materialized (
      select cuit,max(client_name) as name from public.com_sc_documents
      where last_ingest_id=p_ingest_id and (not p_solo_dni or cuit like 'DNI:%') group by cuit
    ), keys as materialized (
      select x.id, public._com_client_doc_key(x,false) as k from public.com_clients x where x.status <> 'BAJA'
    )
    select jsonb_build_object('cuit',d.cuit,'name',d.name,'matches',count(k.id),'id',min(k.id::text))
    from docs d left join keys k on k.k=d.cuit group by d.cuit,d.name
  loop
    if (r->>'matches')::integer > 1 then
      select * into c from public.com_clients x where public._com_client_doc_key(x,false)=r->>'cuit'
        and x.status <> 'BAJA' order by x.status limit 1;
    else
      select * into c from public.com_clients x where x.id=(r->>'id')::uuid;
    end if;
    if not found then insert into public.com_reconciliation_issues(ingest_id, cuit, kind, detail) values (p_ingest_id, r->>'cuit', 'CUIT_NO_EN_PADRON', jsonb_build_object('nombre', r->>'name')) on conflict do nothing;
    elsif c.status = 'REVISION' then insert into public.com_reconciliation_issues(ingest_id, cuit, kind, detail, client_id) values (p_ingest_id, r->>'cuit', 'CUIT_EN_REVISION', jsonb_build_object('nombre', r->>'name'), c.id) on conflict do nothing;
    elsif coalesce(r->>'name', '') <> '' and public._com_norm(r->>'name') not in (public._com_norm(c.razon_social), public._com_norm(c.nombre)) then
      insert into public.com_reconciliation_issues(ingest_id, cuit, kind, detail, client_id) values (p_ingest_id, r->>'cuit', 'NOMBRE_DISTINTO', jsonb_build_object('en_carga', r->>'name', 'en_padron', c.razon_social), c.id) on conflict do nothing; end if;
  end loop;
end; $function$
;
