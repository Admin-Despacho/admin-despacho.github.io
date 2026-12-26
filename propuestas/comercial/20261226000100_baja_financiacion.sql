create table public.com_fin_bajas(
 id uuid primary key default gen_random_uuid(), solicitud uuid not null references public.com_requests,
 autor uuid not null references public.profiles, motivo text not null, fecha timestamptz not null default now(),
 estado text not null check(estado in ('MAXI','ADMIN','RECHAZADA','CANCELADA')),
 revisor uuid references public.profiles, revisado timestamptz, comentario text,
 decisor uuid references public.profiles, resuelto timestamptz, nota text, resumen jsonb);
create unique index com_fin_baja_unica on public.com_fin_bajas(solicitud) where estado in ('MAXI','ADMIN');
alter table public.com_fin_bajas enable row level security;
revoke all on public.com_fin_bajas from public,anon,authenticated;
create table public.com_fin_baja_mail(
 id uuid primary key default gen_random_uuid(), baja uuid not null references public.com_fin_bajas,
 recipient text not null,payload jsonb not null,status text not null default 'QUEUED',
 attempts int not null default 0,due_at timestamptz not null default now(),sent_at timestamptz,provider_id text,error text,
 unique(baja,recipient));
alter table public.com_fin_baja_mail enable row level security;
revoke all on public.com_fin_baja_mail from public,anon,authenticated;
grant select,update on public.com_fin_baja_mail to service_role;
create function public.com_claim_fin_baja_mail(p_limit int) returns setof public.com_fin_baja_mail
language sql security definer set search_path=public as $$
with picked as (select id from public.com_fin_baja_mail where status<>'SENT' and attempts<10 and due_at<=now()
 order by due_at,id limit least(10,greatest(0,p_limit)) for update skip locked)
update public.com_fin_baja_mail j set status='SENDING',attempts=j.attempts+1,due_at=now()+interval '8 minutes'
from picked where j.id=picked.id returning j.*
$$;
revoke all on function public.com_claim_fin_baja_mail(int) from public,anon,authenticated;
grant execute on function public.com_claim_fin_baja_mail(int) to service_role;
do $$
declare d text; a text:='return exists (select 1 from public.rec_resolution_mail';
begin
 select pg_get_functiondef(oid) into strict d from pg_proc where proname='_okd_mail_pending' and pronamespace='public'::regnamespace;
 if position(a in d)=0 then raise exception 'Mail check changed'; end if;
 execute replace(d,a,'return exists(select 1 from public.com_fin_baja_mail where status<>''SENT'' and attempts<10 and due_at<=now()) or exists (select 1 from public.rec_resolution_mail');
end $$;

create function public._fin_baja_resumen(q public.com_requests, ver_planes boolean)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare docs text[]; claves text[]; planes jsonb:='[]'; cuotas jsonb;
begin
 select jsonb_build_object('saldo',coalesce(sum(amount-paid) filter(where status='PENDIENTE'),0),
  'pendientes',count(*) filter(where status='PENDIENTE'),'cobradas',count(*) filter(where status='COBRADA'),
  'detalle',jsonb_agg(jsonb_build_array(n,status,amount,paid,due) order by n)) into cuotas
 from public.com_installments where request_id=q.id;
 if ver_planes then
   claves:=public._noc_doc_variants(q.client_snapshot->>'cuit')||public._noc_doc_variants(q.client_snapshot->>'doc_number');
   select array_agg(distinct x) into docs from public.noc_order_invoices i,
    lateral unnest(i.invoices||i.refac) x where i.import_id=(select max(id) from public.noc_order_imports)
    and ltrim(i.order_number,'0')=nullif(ltrim(regexp_replace(q.order_ref,'[^0-9]','','g'),'0'),'');
   select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'doc',f.comp_label,'saldo',f.operational_pending,
    'vinculado',coalesce(f.comp_label=any(docs) or f.comp_label=q.order_ref,false)) order by f.id),'[]')
   into planes from public.financing_plans f where f.status='ACTIVO' and f.client_key=any(claves);
 end if;
 return cuotas||jsonb_build_object('planes',planes);
end $$;
revoke all on function public._fin_baja_resumen(public.com_requests,boolean) from public,anon,authenticated;

create function public.com_fin_bajas_lista() returns jsonb language plpgsql stable security definer set search_path=public as $$
declare me public.profiles; adm boolean; mx boolean; result jsonb;
begin
 perform public._com_require_session(); me:=public._com_active(); adm:=public._com_admin();
 mx:=me.id='bcec8c65-d813-468f-ba8f-6f76076806bd' and me.role='ENCARGADO_COMERCIAL' and public.user_has_perm(me.id,'com.request');
 if me.id is null or not coalesce(adm or public.user_has_perm(me.id,'com.request'),false) then return '[]'; end if;
 select coalesce(jsonb_agg(to_jsonb(b)||jsonb_build_object('numero',q.number,'cliente',q.client_snapshot->>'razon_social',
 'pedido',q.order_ref,'nombre',public._com_label(b.autor),'quien',public._com_label(b.decisor),
 'puede',case when b.estado='MAXI' then mx when b.estado='ADMIN' then adm else false end and b.autor<>me.id,
 'resumen',coalesce(b.resumen,public._fin_baja_resumen(q,adm and b.estado='ADMIN'))) order by b.fecha desc),'[]')
 into result from public.com_fin_bajas b join public.com_requests q on q.id=b.solicitud
 where (b.autor=me.id or mx or (adm and b.estado<>'MAXI')) and (b.resuelto is null or b.resuelto>now()-interval '30 days');
 return result;
end $$;
create function public.com_fin_baja(p_solicitud uuid,p_accion text,p_motivo text,p_baja uuid,p_resumen jsonb,p_planes uuid[])
returns jsonb language plpgsql security definer set search_path=public as $$
declare me public.profiles; q public.com_requests; b public.com_fin_bajas; maxi constant uuid:='bcec8c65-d813-468f-ba8f-6f76076806bd';
 nota_in text:=nullif(btrim(p_motivo),''); est text; destino uuid; n int; titulo text; info jsonb; al record; items jsonb; ids uuid[]; k int;
begin
 perform public._com_require_session(); me:=public._com_active();
 if me.id is null or p_accion is null or p_accion not in ('SOLICITAR','RECHAZAR','APROBAR','CONFIRMAR') then raise exception 'FORBIDDEN' using errcode='42501'; end if;
 if length(nota_in)>500 or (p_accion in ('SOLICITAR','RECHAZAR') and nota_in is null) then raise exception 'Ingresá el motivo (hasta 500 caracteres)'; end if;
 select * into q from public.com_requests where id=p_solicitud for update;
 if not found or q.kind<>'FINANCIACION' then raise exception 'Financiación no disponible'; end if;
 if p_accion='SOLICITAR' then
   if me.id=maxi or not coalesce(public.user_has_perm(me.id,'com.request'),false) or not exists(
    select 1 from public.com_installments where request_id=q.id and status='PENDIENTE' and owner_id=me.id)
    then raise exception 'FORBIDDEN' using errcode='42501'; end if;
   if not exists(select 1 from public.profiles where id=maxi and status='ACTIVO' and role='ENCARGADO_COMERCIAL' and public.user_has_perm(id,'com.request')) then raise exception 'Maxi no está disponible para revisar la baja'; end if;
   if exists(select 1 from public.com_fin_bajas where solicitud=q.id and estado in ('MAXI','ADMIN')) then raise exception 'Ya existe un pedido de baja para este plan'; end if;
 else
   select * into b from public.com_fin_bajas where id=p_baja and solicitud=q.id for update;
   if not found or b.estado not in ('MAXI','ADMIN') then raise exception 'La solicitud ya fue resuelta. Actualizá la pantalla'; end if;
   if b.autor=me.id or (case when b.estado='MAXI' then me.id=maxi and me.role='ENCARGADO_COMERCIAL' and public.user_has_perm(me.id,'com.request') and p_accion in ('APROBAR','RECHAZAR')
    else public._com_admin() and me.id<>maxi and b.revisor=maxi and p_accion in ('CONFIRMAR','RECHAZAR') end) is not true then raise exception 'FORBIDDEN' using errcode='42501'; end if;
 end if;
 perform 1 from public.com_installments where request_id=q.id order by com_installments.n asc for update;
 select array_agg(id) into ids from public.com_installments where request_id=q.id and status='PENDIENTE';
 if p_accion<>'RECHAZAR' and (q.status not in ('APROBADA','APROBADA_MOD') or ids is null) then raise exception 'La financiación ya no tiene cuotas vigentes'; end if;
 if p_accion='SOLICITAR' then
   insert into public.com_fin_bajas(solicitud,autor,motivo,estado) values(q.id,me.id,nota_in,'MAXI') returning * into b;
   destino:=maxi;titulo:='Baja solicitada · Revisar en Cuotas a cobrar';
 elsif p_accion='RECHAZAR' then
   update public.com_fin_bajas set estado='RECHAZADA',decisor=me.id,resuelto=now(),nota=nota_in,resumen=public._fin_baja_resumen(q,false) where id=b.id returning * into b;
   destino:=b.autor;titulo:='Solicitud de baja rechazada';
 else
   if p_accion='CONFIRMAR' then
    perform 1 from public.financing_plans where id=any(p_planes) order by id for update;
   end if;
   info:=public._fin_baja_resumen(q,p_accion='CONFIRMAR');
   if info is distinct from p_resumen then raise exception 'Cambió el saldo o el plan. Actualizá Cuotas a cobrar antes de continuar'; end if;
   if p_accion='APROBAR' then
     update public.com_fin_bajas set estado='ADMIN',revisor=me.id,revisado=now(),comentario=nota_in where id=b.id returning * into b;
     titulo:='Baja aprobada por Maxi · Confirmar en Cuotas a cobrar';
   else
     if p_planes is null or exists(select 1 from jsonb_array_elements(info->'planes') x where (x->>'vinculado')::boolean and not ((x->>'id')::uuid=any(p_planes))) then raise exception 'Revisá los comprobantes vinculados'; end if;
     update public.financing_plans f set status='CANCELADO' where f.id=any(p_planes) and f.status='ACTIVO'
       and exists(select 1 from jsonb_array_elements(info->'planes') x where (x->>'id')::uuid=f.id);
     get diagnostics k=row_count;
     if k<>cardinality(p_planes) then raise exception 'Plan no válido para este cliente'; end if;
     update public.com_requests set status='CANCELADA',version=version+1,updated_at=now() where id=q.id;
     if exists(select 1 from public.com_installments where id=any(ids) and status<>'ANULADA') then raise exception 'No se pudieron anular todas las cuotas pendientes'; end if;
     update public.com_cuota_ajustes set estado=case when estado='PENDIENTE' then 'VENCIDO' else estado end,
       proxima_consulta=null,revision_entrega='Financiación cancelada' where cuota=any(ids) and (estado='PENDIENTE' or proxima_consulta is not null);
     for al in select id,cuota_items from public.com_alarms where cuota_slot is not null and status='PENDIENTE_ATENCION'
       and exists(select 1 from jsonb_array_elements(cuota_items) x where x->>'id'=any(ids::text[])) for update loop
       select coalesce(jsonb_agg(x),'[]') into items from jsonb_array_elements(al.cuota_items) x where not coalesce(x->>'id'=any(ids::text[]),false);
       if items='[]'::jsonb then
         update public.com_alarms set status='CANCELADA',version=version+1 where id=al.id;
         insert into public.com_alarm_events(alarm_id,kind,detail) values(al.id,'CANCELADA',jsonb_build_object('motivo','BAJA_FINANCIACION'));
       else
         update public.com_alarms set cuota_items=items,version=version+1,reason=left('Cuotas para cobrar: '||(select string_agg(concat(x->>'client',' · cuota ',x->>'n',' · $ ',x->>'pending'),'; ') from jsonb_array_elements(items) x),2000),client_name=(select count(distinct x->>'client')::text||' cliente(s)' from jsonb_array_elements(items) x) where id=al.id;
       end if;
     end loop;
     update public.com_fin_bajas set estado='CANCELADA',decisor=me.id,resuelto=now(),nota=nota_in,resumen=(info-'planes')||jsonb_build_object('cancelados',p_planes) where id=b.id returning * into b;
     insert into public.com_fin_baja_mail(baja,recipient,payload)
       select b.id,d.email,jsonb_build_object('numero',q.number,'cliente',q.client_snapshot->>'razon_social','pedido',q.order_ref,
        'motivo',b.motivo,'comercial',public._com_label(b.autor),'maxi',public._com_label(maxi),'admin',me.full_name,
        'comentario',b.comentario,'nota',b.nota,'saldo',info->>'saldo','fecha',b.resuelto)
       from (select distinct lower(trim(p.email)) email from public.profiles p where
        (p.id in (b.autor,maxi) or (p.role='ADMIN' and p.status='ACTIVO')) and public._rec_email_ok(trim(p.email)) and lower(trim(p.email)) not like '%.invalid') d;
     destino:=b.autor;titulo:='Financiación dada de baja por Administración';
   end if;
 end if;
 n:=public._com_event(q.id,'BAJA_FIN_'||b.estado,concat_ws(' · ',b.motivo,case when p_accion<>'SOLICITAR' then nota_in end),null,null);
 insert into public.com_notifications(user_id,request_id,event_seq,kind,title,body)
 select p.id,q.id,n,'BAJA_FIN_'||b.estado,q.number||' · '||titulo,left(concat_ws(' · ',q.client_snapshot->>'razon_social',public._com_label(me.id),coalesce(nota_in,b.motivo)),500)
 from public.profiles p where p.id=destino or (b.estado='ADMIN' and p.role='ADMIN' and p.status='ACTIVO' and not ('COMERCIAL'=any(coalesce(p.disabled_modules,'{}'))) and p.id<>b.autor);
 if not found then raise exception 'No hay destinatarios disponibles para el aviso'; end if;
 return jsonb_build_object('id',b.id,'estado',b.estado);
end $$;
revoke all on function public.com_fin_bajas_lista(), public.com_fin_baja(uuid,text,text,uuid,jsonb,uuid[]) from public,anon;
grant execute on function public.com_fin_bajas_lista(), public.com_fin_baja(uuid,text,text,uuid,jsonb,uuid[]) to authenticated;

create function public._fin_no_reabrir_cuota() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if exists(select 1 from public.com_fin_bajas where solicitud=new.request_id and estado='CANCELADA') then
  raise exception 'La financiación fue dada de baja. No se puede reabrir esta cuota.';
 end if;
 return new;
end $$;
create trigger fin_no_reabrir_cuota before update of status on public.com_installments for each row when(old.status<>'PENDIENTE' and new.status='PENDIENTE') execute function public._fin_no_reabrir_cuota();
