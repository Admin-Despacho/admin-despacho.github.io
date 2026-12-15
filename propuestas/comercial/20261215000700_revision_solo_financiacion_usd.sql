set local lock_timeout='5s';
do $m$
declare f text;
begin
 f:=pg_get_functiondef('public._com_review_on_insert()'::regprocedure);
 if strpos(f,'if not coalesce(s.review_enabled, false)')=0 then raise exception 'Cambio en revisión'; end if;
 execute replace(f,'if not coalesce(s.review_enabled, false)','if new.kind is distinct from ''FINANCIACION'' or not coalesce(s.review_enabled, false)');
end $m$;

alter table public.com_settings add column usd_ars numeric(16,4) check(usd_ars>0 and usd_ars<'Infinity'::numeric), add column usd_at timestamptz;
alter table public.com_requests add column usd_ars numeric(16,4);
create function public.com_set_usd_ars(p_rate numeric) returns numeric language plpgsql security definer set search_path='' as $$
declare prev numeric;
begin
 perform public._com_require_session();
 if public._com_admin() is not true then raise exception 'FORBIDDEN' using errcode='42501'; end if;
 if p_rate is null or not (p_rate>0 and p_rate<1000000000000 and round(p_rate,4)=p_rate) then raise exception 'Cotización inválida'; end if;
 select usd_ars into strict prev from public.com_settings where id='DEFAULT' for update;
 update public.com_settings set usd_ars=p_rate,usd_at=now() where id='DEFAULT';
 insert into public.audit_log(actor_id,action,target_type,target_id,before,after) values(auth.uid(),'COM_USD_ARS','com_settings','DEFAULT',jsonb_build_object('usd_ars',prev),jsonb_build_object('usd_ars',p_rate));
 return p_rate;
end $$;
revoke all on function public.com_set_usd_ars(numeric) from public,anon;
grant execute on function public.com_set_usd_ars(numeric) to authenticated;
create function public._com_capture_usd() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then new.usd_ars:=(select usd_ars from public.com_settings where id='DEFAULT');
 else new.usd_ars:=old.usd_ars; end if;
 return new;
end $$;
revoke all on function public._com_capture_usd() from public,anon,authenticated;
create trigger com_capture_usd before insert or update of usd_ars on public.com_requests for each row execute function public._com_capture_usd();
do $m$
declare f text;
begin
 f:=pg_get_functiondef('public._com_view(public.com_requests,boolean)'::regprocedure);
 if strpos(f,'''id'', q.id, ''number'', q.number')=0 then raise exception 'Cambio en detalle'; end if;
 execute replace(f,'''id'', q.id, ''number'', q.number','''usd_ars'', q.usd_ars, ''id'', q.id, ''number'', q.number');
end $m$;