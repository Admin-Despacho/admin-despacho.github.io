-- Resolver conflictos desde el constructor. No se alteran las paradas de la hoja anterior.
create function public.route_order_conflicts(p_sheet text,p_orders text[],p_ask uuid default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare outbox jsonb:='[]'; a record; safe boolean;
begin
 perform public._com_require_session();
 if not (coalesce(public.auth_has_perm('routes.publish'),false) and coalesce(public.auth_has_perm('routes.create'),false)) or nullif(p_sheet,'') is null then raise exception 'FORBIDDEN' using errcode='42501';end if;
 perform public._draft(p_sheet,false);
 for a in select o.order_id,o.sheet_key,o.status,r.id,r.number,r.version,r.operational_status,r.responsable_id,r.dispatch_mode,c.kind,c.name,coalesce(pr.full_name,c.name,ow.full_name) as responsible,d.name as draft_name
 from public.order_reservations o left join public.routes r on r.id=o.route_id left join public.carriers c on c.id=r.carrier_id left join public.profiles pr on pr.id=r.responsable_id left join public.profiles ow on ow.id=o.reserved_by left join public.route_drafts d on d.client_sheet_key=o.sheet_key
 where o.order_id=any(p_orders) and o.sheet_key<>p_sheet and not coalesce(public._order_retryable(o.order_id,o.route_id),false)
 order by o.order_id loop
 safe:=false;
 if a.status='PUBLICADA' and a.operational_status='COMPLETADA' then
 select count(*)>0 and bool_and(coalesce(s.merchandise_collected,0)=0 and coalesce(s.collected_amount,0)=0 and
 ((a.dispatch_mode='EXTERNAL' and s.outcome='PENDIENTE' and s.outcome_at is null and s.collection_status='PENDIENTE')
 or (a.kind='INTERNO' and s.stop_type='UBICACION_INTERNA' and s.outcome='ENTREGADO')))
 into safe from public.route_stops s where s.route_id=a.id and a.order_id=any(s.order_numbers);
 end if;
 if p_ask=a.id and a.responsable_id is not null and a.operational_status in ('PUBLICADA','EN_CURSO') then
 insert into public.notifications(user_id,route_id,route_version,type,title,body)
 values(a.responsable_id,a.id,a.version,'SOLICITUD_CIERRE','Revisar cierre de hoja '||a.number,'Despacho necesita continuar con el pedido '||a.order_id||'. Revisá las paradas y cerrá la hoja cuando termines el recorrido.')
 on conflict(user_id,route_id,route_version,type) do nothing;
 end if;
 outbox:=outbox||jsonb_build_array(jsonb_build_object('order',a.order_id,'route',a.id,'sheet',a.sheet_key,'number',a.number,'draft',a.draft_name,'responsible',a.responsible,'carrier',a.name,'kind',a.kind,'state',coalesce(a.operational_status,a.status),'release',coalesce(safe,false),'ask',a.responsable_id is not null and a.operational_status in ('PUBLICADA','EN_CURSO')));
 end loop;
 return outbox;
end $$;
create function public.route_release_publish(p jsonb,p_conflicts jsonb,p_external boolean)
returns public.routes language plpgsql security definer set search_path=public as $$
declare orders text[]; dest text:=p->>'sheet_key'; x jsonb; old public.order_reservations; result public.routes;
begin
 perform public._com_require_session();
 if not coalesce(public.auth_has_perm('routes.publish'),false) or not coalesce(public.auth_has_perm('routes.create'),false) or p_conflicts is null or jsonb_array_length(p_conflicts)<1 or p_external is null or p->>'revision_route_id' is not null then raise exception 'Operación no permitida'; end if;
 perform public._draft(dest,true);
 select array_agg(distinct v) into orders from jsonb_array_elements(p->'stops') s,jsonb_array_elements_text(s->'order_numbers') v;
 for x in select value from jsonb_array_elements(p_conflicts) order by value->>'order' loop
 select * into old from public.order_reservations where order_id=x->>'order' and order_id=any(orders) and status='PUBLICADA' and route_id=(x->>'route')::uuid and sheet_key=x->>'sheet' and sheet_key<>dest for update;
 if not found then raise exception 'La reserva cambió. Volvé a publicar para verificar.';end if;
 perform 1 from public.routes where id=old.route_id for update;
 perform 1 from public.route_stops where route_id=old.route_id and old.order_id=any(order_numbers) for update;
 if (public.route_order_conflicts(dest,array[old.order_id])->0->>'release') is distinct from 'true' then raise exception 'La hoja o la entrega cambió. Revisá el pedido.';end if;
 delete from public.order_reservations where order_id=old.order_id and route_id=old.route_id;
 insert into public.order_reservation_history(order_id,sheet_key,route_id,status,reserved_by,reserved_at,released_by,released_to_sheet,reason)
 values(old.order_id,old.sheet_key,old.route_id,old.status,old.reserved_by,old.reserved_at,auth.uid(),dest,'Despacho confirmó que corresponde volver a publicar desde el constructor');
 end loop;
 if p_external then result:=public.dispatch_external_route(p); else result:=public.publish_route(p);end if;
 if exists(select 1 from jsonb_array_elements(p_conflicts) x1 where not exists(select 1 from public.order_reservations o where o.order_id=x1->>'order' and o.route_id=result.id and o.status='PUBLICADA')) then raise exception 'No se pudo validar la nueva reserva';end if;
 return result;
end $$;
revoke all on function public.route_order_conflicts(text,text[],uuid),public.route_release_publish(jsonb,jsonb,boolean) from public,anon;
grant execute on function public.route_order_conflicts(text,text[],uuid),public.route_release_publish(jsonb,jsonb,boolean) to authenticated;