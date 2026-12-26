-- Lectura de la ficha con el mismo alcance que Cuotas, Recibos e Historial.
create function public.com_cliente_ficha(p_client uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare me public.profiles; c public.com_clients; cuotas jsonb; solicitudes jsonb; entrega jsonb;
begin
 perform public._com_require_session();
 me:=public._com_active();
 if me.id is null or public.user_has_perm(me.id,'com.request') is not true then
   raise exception 'FORBIDDEN' using errcode='42501';
 end if;
 select * into c from public.com_clients where id=p_client and status='ACTIVO';
 if not found then raise exception 'El cliente no está activo en el padrón'; end if;
 if public.user_has_perm(me.id,'rec.create') and exists(select 1 from public.rec_settings where id='DEFAULT' and enabled) then
   entrega:=jsonb_build_object('padron','CLIENTE','ref',c.erp_id,'nombre',c.razon_social,'fantasia',c.nombre,
    'doc_type',case when nullif(c.cuit,'') is not null then 'CUIT' else c.doc_type end,
    'doc',coalesce(nullif(c.cuit,''),c.doc_number),'email',nullif(btrim(c.email),''),'detalle',c.localidad);
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'client_id',c.id,'client',c.razon_social,'number',r.number,
    'request_id',r.id,'order_ref',r.order_ref,'n',i.n,'of_n',i.of_n,'due',i.due,'promised_to',i.promised_to,
    'pending',i.amount-i.paid,'amount',i.amount,'paid',i.paid,'version',i.version,'status',i.status,
    'owner',public._com_label(i.owner_id),'mine',i.owner_id=me.id,'can_act',public._com_cuota_can_act(i))
    order by i.due,r.number,i.n),'[]') into cuotas
 from public.com_installments i join public.com_requests r on r.id=i.request_id
 where r.client_id=c.id and i.status='PENDIENTE' and r.status in ('APROBADA','APROBADA_MOD') and public._com_cuota_can_see(i);
 select coalesce(jsonb_agg(x order by x.created_at desc),'[]') into solicitudes from (
    select r.id,r.number,r.status,r.kind,r.created_at,r.order_ref from public.com_requests r
    where r.client_id=c.id and public._com_can_see_full(r)
    order by r.created_at desc limit 20) x;
 return jsonb_build_object('id',c.id,'entrega',entrega,'cuotas',cuotas,'solicitudes',solicitudes,
   'today',(now() at time zone 'America/Argentina/Buenos_Aires')::date);
end $$;
revoke all on function public.com_cliente_ficha(uuid) from public,anon;
grant execute on function public.com_cliente_ficha(uuid) to authenticated;
