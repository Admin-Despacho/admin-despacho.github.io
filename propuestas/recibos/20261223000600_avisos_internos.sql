create table if not exists public.rec_resolution_mail (
 id uuid primary key default gen_random_uuid(),
 receipt_id uuid not null references public.rec_receipts(id), version int not null,
 recipient text not null, payload jsonb not null,
 status text not null default 'QUEUED' check(status in ('QUEUED','SENDING','ERROR','SENT')),
 attempts int not null default 0, due_at timestamptz not null default now(),
 sent_at timestamptz, provider_id text, error text,
 unique(receipt_id,version,recipient)
);
alter table public.rec_resolution_mail enable row level security;
revoke all on public.rec_resolution_mail from public,anon,authenticated;
grant select,update on public.rec_resolution_mail to service_role;
create index if not exists rec_resolution_due on public.rec_resolution_mail(due_at) where status <> 'SENT' and attempts<10;

create or replace function public._rec_queue_resolution() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if old.status <> 'PENDIENTE' or new.status not in ('DEVUELTO','RECHAZADO') then return new; end if;
 insert into public.rec_resolution_mail(receipt_id,version,recipient,payload)
 select new.id,new.version,dest.email,jsonb_build_object(
  'numero',public._rec_fmt(new.number),'estado',new.status,'motivo',new.resolution_reason,
  'autor',public._rec_name(new.author_id),'responsable',public._rec_name(new.resolved_by),
  'area',new.resolved_as,'sucursal',new.branch,'importe',new.total_cents,'moneda',new.currency,
  'entrega',new.data->'entrega'->>'nombre','fecha',new.resolved_at)
 from (select distinct lower(btrim(p.email)) email from public.profiles p
  where p.status='ACTIVO' and (p.id=new.author_id or p.role in ('ADMIN','ENCARGADO_COMERCIAL') or p.id=(select treasurer_id from public.rec_settings where id='DEFAULT'))
  and public._rec_email_ok(btrim(p.email)) and lower(btrim(p.email)) not like '%.invalid') dest
 on conflict(receipt_id,version,recipient) do nothing;
 return new;
end $$;
revoke all on function public._rec_queue_resolution() from public,anon,authenticated;
drop trigger if exists rec_resolution_notice on public.rec_receipts;
create trigger rec_resolution_notice after update of status on public.rec_receipts for each row
 when (old.status='PENDIENTE' and new.status in ('DEVUELTO','RECHAZADO')) execute function public._rec_queue_resolution();

create or replace function public.rec_claim_resolution_mail(p_limit integer) returns setof public.rec_resolution_mail language sql security definer set search_path=pg_catalog,public as $$
 with picked as (
 select id from public.rec_resolution_mail where status<>'SENT' and attempts<10 and due_at<=now()
 order by due_at,id limit least(10,greatest(0,p_limit)) for update skip locked)
 update public.rec_resolution_mail j set status='SENDING',attempts=j.attempts+1,due_at=now()+interval '8 minutes'
 from picked where j.id=picked.id returning j.*
$$;
revoke all on function public.rec_claim_resolution_mail(integer) from public,anon,authenticated;
grant execute on function public.rec_claim_resolution_mail(integer) to service_role;

do $patch$
declare src text:=pg_get_functiondef('public._okd_mail_pending(text)'::regprocedure);
 needle text:='return exists (select 1 from public.customer_email_jobs';
begin
 if position('public.rec_resolution_mail' in src)=0 then
  if position(needle in src)=0 then raise exception 'BASE_CAMBIADA'; end if;
  execute replace(src,needle,'return exists (select 1 from public.rec_resolution_mail where status<>''SENT'' and attempts<10 and due_at<=now()) or exists (select 1 from public.rec_email_jobs where status in (''QUEUED'',''ERROR'') and retry_count<10) or exists (select 1 from public.customer_email_jobs');
 end if;
end $patch$;
