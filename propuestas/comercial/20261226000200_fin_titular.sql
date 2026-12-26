create table public.com_fin_titulares(
 solicitud uuid primary key references public.com_requests(id),
 titular uuid not null references public.profiles(id),
 fecha timestamptz not null default now());
alter table public.com_fin_titulares enable row level security;
revoke all on public.com_fin_titulares from public,anon,authenticated;
create function public._com_fin_titular(p_id uuid) returns uuid language sql stable security definer set search_path=public as $$
 select titular from public.com_fin_titulares where solicitud=p_id
$$;
revoke all on function public._com_fin_titular(uuid) from public,anon,authenticated;
do $$
declare r record; d text; a text; b text;
begin
 for r in select oid,proname from pg_proc where pronamespace='public'::regnamespace and proname in ('_com_can_see_full','com_history','com_request_detail','_com_view','com_list','_com_cuota_owner') loop
 d:=pg_get_functiondef(r.oid);
 case
 when r.proname='_com_view' then
   a:=$x$'requested_by', public._com_label(q.requested_by)$x$;
   b:=a||$x$, 'fin_titular', public._com_label(public._com_fin_titular(q.id))$x$;
 when r.proname='_com_cuota_owner' then
   a:='p.id = q.requested_by'; b:='p.id = coalesce(public._com_fin_titular(q.id),q.requested_by)';
 else
   a:='q.requested_by = '||case when r.proname='_com_can_see_full' then 'auth.uid()' else 'me.id' end;
   b:='('||a||' or coalesce('||replace(a,'q.requested_by','public._com_fin_titular(q.id)')||',false))';
 end case;
 if strpos(d,a)=0 then raise exception 'Cambió %',r.proname; end if;
 execute replace(d,a,b);
 end loop;
end $$;
