create table public.com_cuota_ajustes(
 id uuid primary key default gen_random_uuid(), cuota uuid not null references public.com_installments(id),
 autor uuid not null references public.profiles(id), fecha timestamptz not null default now(),
 factura text not null, anterior numeric(14,2) not null, abonado numeric(14,2) not null, nuevo numeric(14,2) not null,
 estado text not null default 'PENDIENTE' check(estado in ('PENDIENTE','APROBADO','RECHAZADO','VENCIDO')),
 admin_id uuid references public.profiles(id), resuelto timestamptz, motivo text,
 check(nuevo>abonado and nuevo<anterior));
create unique index cq_un_ajuste on public.com_cuota_ajustes(cuota) where estado='PENDIENTE';
create index cq_ajustes_hist on public.com_cuota_ajustes(cuota,fecha desc);
alter table public.com_cuota_ajustes enable row level security;
revoke all on public.com_cuota_ajustes from public,anon,authenticated;

create function public.com_cuota_ajustes_lista() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_es_admin boolean;
begin
 perform public._com_require_session();
 v_es_admin:=coalesce(public._com_admin(),false);
 return (select coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object('cliente',r.client_snapshot->>'razon_social','numero',r.number,'n',i.n,'total',i.of_n,'vence',i.due,'nombre',p.full_name,'decisor',b.full_name) order by a.fecha desc),'[]'::jsonb)
 from public.com_cuota_ajustes a join public.com_installments i on i.id=a.cuota join public.com_requests r on r.id=i.request_id join public.profiles p on p.id=a.autor left join public.profiles b on b.id=a.admin_id
 where (v_es_admin or (a.autor=auth.uid() and public._com_cuota_can_act(i))) and (a.estado='PENDIENTE' or a.resuelto>now()-interval '30 days'));
end $$;

create function public.com_cuota_ajustar(p_id uuid,p_accion text,p_version int default null,p_factura text default null,p_importe numeric default null,p_motivo text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare i public.com_installments; a public.com_cuota_ajustes; u uuid:=auth.uid(); cid uuid;
begin
 perform public._com_require_session();
 if u is null then raise exception 'FORBIDDEN'; end if;
 if p_accion='SOLICITAR' then cid:=p_id;
 elsif p_accion in ('APROBAR','RECHAZAR') and public._com_admin() then
  select cuota into cid from public.com_cuota_ajustes where id=p_id;
 else raise exception 'FORBIDDEN'; end if;
 select * into i from public.com_installments where id=cid for update;
 if not found or public._com_cuota_can_act(i) is not true then raise exception 'FORBIDDEN'; end if;
 if i.status<>'PENDIENTE' then raise exception 'La cuota ya no está pendiente.'; end if;
 if p_accion='SOLICITAR' then
  if i.version is distinct from p_version then raise exception 'Actualizá la cuota antes de solicitar.'; end if;
  if nullif(trim(p_factura),'') is null or length(trim(p_factura))>64 or trim(p_factura) !~ '[1-9]' or trim(p_factura) ~ '[[:cntrl:]]' then raise exception 'Ingresá el número de factura.'; end if;
  if p_importe is null or p_importe<=i.paid or p_importe>=i.amount or round(p_importe,2)<>p_importe then raise exception 'El nuevo importe debe superar lo abonado y ser menor al importe vigente.'; end if;
  if exists(select from public.com_cuota_ajustes where cuota=cid and estado='PENDIENTE') then raise exception 'Ya hay una solicitud pendiente.'; end if;
  insert into public.com_cuota_ajustes(cuota,autor,factura,anterior,abonado,nuevo) values(cid,u,trim(p_factura),i.amount,i.paid,p_importe) returning * into a;
 else
  select * into a from public.com_cuota_ajustes where id=p_id and estado='PENDIENTE' for update;
  if not found then raise exception 'La solicitud ya fue resuelta.'; end if;
  if u=a.autor then raise exception 'Debe resolver otro administrador.'; end if;
  if p_accion='RECHAZAR' and nullif(trim(p_motivo),'') is null then raise exception 'Indicá el motivo del rechazo.'; end if;
  if i.amount<>a.anterior or i.paid<>a.abonado then raise exception 'La cuota cambió. Actualizá la lista.'; end if;
  update public.com_cuota_ajustes set estado=case when p_accion='APROBAR' then 'APROBADO' else 'RECHAZADO' end,admin_id=u,resuelto=now(),motivo=left(nullif(trim(p_motivo),''),500) where id=p_id returning * into a;
  if p_accion='APROBAR' then update public.com_installments set amount=a.nuevo,version=version+1 where id=cid; end if;
 end if;
 perform public._com_cuota_ev(cid,'AJUSTE_'||a.estado,u,to_jsonb(a));
 return jsonb_build_object('id',a.id,'estado',a.estado);
end $$;
create function public._cq_invalidar_ajuste() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.com_cuota_ajustes set estado='VENCIDO',resuelto=now(),motivo='La cuota cambió. Revisá el saldo antes de solicitar nuevamente.' where cuota=new.id and estado='PENDIENTE';
 return new;
end $$;
create trigger cq_invalidar after update of amount,paid,status,owner_id on public.com_installments for each row when ((old.amount,old.paid,old.status,old.owner_id) is distinct from (new.amount,new.paid,new.status,new.owner_id)) execute function public._cq_invalidar_ajuste();
revoke all on function public._cq_invalidar_ajuste(),public.com_cuota_ajustes_lista(),public.com_cuota_ajustar(uuid,text,int,text,numeric,text) from public,anon,authenticated;
grant execute on function public.com_cuota_ajustes_lista(),public.com_cuota_ajustar(uuid,text,int,text,numeric,text) to authenticated;