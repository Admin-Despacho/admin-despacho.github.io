alter table public.rec_email_jobs add column submission_version int, add column lease_until timestamptz;
create unique index rec_mail_by_submission on public.rec_email_jobs(receipt_id,submission_version) where submission_version is not null;
create or replace function public._rec_skip_test_mail() returns trigger language plpgsql set search_path=public as $$
begin
 if new.receipt_id='03a0145c-98a7-4efd-aba9-a40a7731fadc' then return null; end if;
 return new;
end $$;
create trigger rec_skip_test_mail before insert on public.rec_email_jobs for each row execute function public._rec_skip_test_mail();
do $$
declare d text; a text:='if act = ''APROBAR'' and r.email is not null then';
begin
 select pg_get_functiondef(oid) into strict d from pg_proc where proname='rec_resolve' and pronamespace='public'::regnamespace;
 if strpos(d,a)=0 then raise exception 'rec_resolve changed'; end if;
 execute replace(d,a,'if act = ''APROBAR'' and r.email is not null and r.id <> ''03a0145c-98a7-4efd-aba9-a40a7731fadc'' and not exists(select 1 from public.rec_email_jobs where receipt_id=r.id and submission_version=r.version) then');
end $$;
alter table public.rec_email_jobs add column submission_number bigint, add column submission_branch text;
do $$
declare d text; needle text:='insert into public.rec_ops(op_id, receipt_id, actor, result)';
begin
 select pg_get_functiondef(oid) into strict d from pg_proc where proname='rec_submit' and pronamespace='public'::regnamespace;
 if array_length(string_to_array(d,needle),1)<>2 then raise exception 'rec_submit changed'; end if;
 execute replace(d,needle,$insert$
  if r.id <> '03a0145c-98a7-4efd-aba9-a40a7731fadc' then
    insert into public.rec_email_jobs(receipt_id,recipient,idempotency_key,status,submission_version,submission_number,submission_branch)
    values(r.id,r.email,r.id||'|PRESENTADO|'||ver,'QUEUED',ver,r.number,r.branch) on conflict do nothing;
    perform public._rec_ev(r.id,ver,'CORREO_EN_COLA',jsonb_build_object('para',r.email));
  end if;
  $insert$||needle);
end $$;