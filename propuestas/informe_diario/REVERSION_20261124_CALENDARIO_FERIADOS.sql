-- =====================================================================================================================
-- REVERSIÓN · INFORME DIARIO · DOMINGOS Y FERIADOS (20261124) · NO APLICAR sin autorización.
-- Restaura EXACTAMENTE daily_dispatch_prepare y daily_dispatch_claim (huellas verificadas) y retira el calendario y sus funciones.
-- NO toca informes, destinatarios ni hojas: los informes ya enviados quedan; los pendientes siguen su curso con la regla anterior (todos los días).
-- =====================================================================================================================
begin;
set local lock_timeout='5s';
do $chk$ begin
  if to_regclass('public.ar_national_holidays') is null then raise exception 'NADA_QUE_REVERTIR: el calendario no está instalado. No se modificó nada.'; end if;
end $chk$;
CREATE OR REPLACE FUNCTION public.daily_dispatch_prepare()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare c public.daily_dispatch_control; s public.notification_settings; b public.daily_dispatch_batches; d date; cutoff_at timestamptz;
 recipients_now text[]; expected_count int; ready_count int; routes_json jsonb;
begin
 perform pg_advisory_xact_lock(hashtext('okd_daily_dispatch_batch'));
 select * into c from public.daily_dispatch_control where id='DEFAULT';
 select * into s from public.notification_settings where id='DEFAULT';
 d := (now() at time zone 'America/Argentina/Mendoza')::date;
 if not coalesce(c.enabled,false) or c.cutover_day is null or d<c.cutover_day or not coalesce(s.sheet_email_enabled,false) then
  return jsonb_build_object('state','DISABLED');
 end if;
 -- No se crea un segundo informe si un corte anterior todavía no está sellado.
 select * into b from public.daily_dispatch_batches where state in ('WAIT_PDF','READY','BLOCKED') order by report_day limit 1 for update;
 if found and b.state='BLOCKED' then return jsonb_build_object('state','BLOCKED','id',b.id); end if;
 if b.id is null then
  cutoff_at := ((d::text||' '||s.sheet_email_time)::timestamp at time zone 'America/Argentina/Mendoza');
  if now()<cutoff_at then return jsonb_build_object('state','BEFORE_CUTOFF'); end if;
  if exists(select 1 from public.daily_dispatch_batches where report_day=d) then return jsonb_build_object('state','ALREADY_CREATED'); end if;
  recipients_now:=public.daily_dispatch_addresses(s.sheet_email_recipients);
  if cardinality(recipients_now)=0 or cardinality(recipients_now)>100 or exists(select 1 from unnest(recipients_now) a where a is null or a !~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+\.[^[:space:]@,;<>]+$') then
   return jsonb_build_object('state','DESTINATARIOS_INVALIDOS');
  end if;
  insert into public.daily_dispatch_batches(report_day,cutoff,report_time,recipients,state) values(d,cutoff_at,s.sheet_email_time,recipients_now,'WAIT_PDF') returning * into b;
  insert into public.daily_dispatch_batch_routes(batch_id,route_id,route_version,route_number,data)
  select b.id,r.id,r.version,r.number,jsonb_build_object('number',r.number,'version',r.version,'carrier_name',k.name,
   'carrier_kind',k.kind,'dispatch_mode',r.dispatch_mode,'operational_status',r.operational_status,
   'dispatch_day',(t.sent_at at time zone 'America/Argentina/Mendoza')::date,
   'sheet_snapshot',public.daily_dispatch_project(r.sheet_snapshot))
  from public.routes r left join public.carriers k on k.id=r.carrier_id
  cross join lateral(select case when r.dispatch_mode='EXTERNAL' then r.dispatched_at else r.published_at end sent_at) t
  where public._comm_sheet_eligible(r)
   and t.sent_at >= (c.cutover_day::timestamp at time zone 'America/Argentina/Mendoza') and t.sent_at<=b.cutoff
   and not exists(select 1 from public.daily_dispatch_batch_routes x where x.route_id=r.id and x.route_version=r.version)
   -- Guardas contra cualquier trabajo entre canales, incluidos trabajos todavía en cola.
   and not exists(select 1 from public.sheet_email_jobs j where j.route_id=r.id and j.route_version=r.version)
   and not exists(select 1 from public.comm_runs q where q.source_key='HOJA|'||r.id||'|'||r.version);
 end if;
 if public.daily_dispatch_addresses(s.sheet_email_recipients) is distinct from b.recipients then
  update public.daily_dispatch_batches set state='BLOCKED',last_error='CONFIGURATION_CHANGED' where id=b.id;
  return jsonb_build_object('state','BLOCKED','id',b.id);
 end if;
 if now()<b.cutoff+interval '5 minutes' and exists(select 1 from public.daily_dispatch_batch_routes x where x.batch_id=b.id and not exists(select 1 from public.route_pdfs p where p.route_id=x.route_id and p.route_version=x.route_version and p.status='OK')) then
  return jsonb_build_object('state','WAIT_PDF','id',b.id);
 end if;
 select jsonb_agg(x.data||jsonb_build_object('file_name',p.file_name,'storage_path',p.storage_path) order by x.route_number) into routes_json
 from public.daily_dispatch_batch_routes x left join public.route_pdfs p on p.route_id=x.route_id and p.route_version=x.route_version and p.status='OK'
 where x.batch_id=b.id;
 update public.daily_dispatch_batches set state='READY',last_error=null where id=b.id;
 return jsonb_build_object('state','READY','id',b.id,'day',b.report_day,'time',b.report_time,'recipients',b.recipients,'routes',coalesce(routes_json,'[]'::jsonb));
end $function$
;

create or replace function public.daily_dispatch_claim() returns jsonb
language plpgsql security invoker set search_path=public,pg_temp as $$
declare j public.daily_dispatch_recipients; s jsonb;
begin
 if not coalesce((public.daily_dispatch_config()->>'active')::boolean,false) then return jsonb_build_object('state','DISABLED');end if;
 select q.* into j from public.daily_dispatch_recipients q join public.daily_dispatch_batches b on b.id=q.batch_id
 where b.state='SEALED' and ((q.state='PENDING' and q.next_at<=now()) or (q.state='PROCESSING' and q.claimed_at<now()-interval '10 minutes'))
 order by b.report_day,q.next_at,q.id limit 1 for update of q skip locked;
 if not found then return jsonb_build_object('state','NO_PENDING');end if;
 update public.daily_dispatch_recipients set state='PROCESSING',token=gen_random_uuid(),claimed_at=now(),attempts=attempts+1 where id=j.id returning * into j;
 select snapshot into s from public.daily_dispatch_batches where id=j.batch_id;
 return jsonb_build_object('state','CLAIMED','id',j.id,'token',j.token,'batch_id',j.batch_id,'recipient',j.recipient,'snapshot',s);
end $$;
drop function public.ar_holidays_load_year(int, jsonb, text, text);
drop function public.daily_dispatch_can_send();
drop function public.daily_dispatch_calendar_status(date);
drop function public.daily_dispatch_calendar_alert(date);
drop function public.daily_dispatch_day_status(date);
drop function public.daily_dispatch_clock();
drop table public.ar_national_holidays;
drop table public.ar_holiday_years;
DO $post$ BEGIN
  IF md5(pg_get_functiondef('public.daily_dispatch_prepare()'::regprocedure)) <> '92054f00c2f8421e9f04f71093114e4f' THEN RAISE EXCEPTION 'REVERSION_INEXACTA: prepare'; END IF;
  IF md5(pg_get_functiondef('public.daily_dispatch_claim()'::regprocedure)) <> '4d78ef2ef86c4ea46573e049ce74dc2c' THEN RAISE EXCEPTION 'REVERSION_INEXACTA: claim'; END IF;
END $post$;
commit;
