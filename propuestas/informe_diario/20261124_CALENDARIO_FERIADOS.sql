-- =====================================================================================================================
-- PROPUESTA · INFORME DIARIO DE DESPACHO · DOMINGOS Y FERIADOS NACIONALES ARGENTINOS · NO APLICADA.
-- Problema verificado: el consolidado se generó y envió el domingo 22/11/2026 y el lunes 23/11/2026 (feriado trasladado), ambos vacíos.
-- Regla (solo este consolidado; los demás correos mantienen sus reglas):
--  · día del informe y decisión de envío con la fecha local de America/Argentina/Mendoza; horario = el guardado en Configuración (sin horas fijas);
--  · domingo o feriado NACIONAL → no se genera ni se envía, haya o no movimientos; tampoco se envían pendientes ni reintentos;
--  · sábados, días no laborables turísticos y feriados exclusivamente provinciales o municipales → habilitados;
--  · el próximo día habilitado incluye UNA vez las hojas no informadas (también las del domingo o feriado); nunca un correo por cada día omitido;
--  · un informe de un día habilitado que quedó pendiente se retoma el próximo día habilitado con la MISMA clave por destinatario (sin duplicar).
-- Calendario: tabla propia cargada por año con su fuente verificable; el envío NUNCA consulta una web externa. V2: si falta el año, el informe
-- queda RETENIDO y se avisa a Administración (campana + audit_log); 45 días antes de fin de año se avisa si falta el calendario siguiente.
-- V2: justo antes de TRANSMITIR se vuelve a verificar el día (un correo tomado el sábado 23:59 no sale el domingo 00:00: queda PENDIENTE).
-- Fuentes 2026: Ley 27.399 (BO 18/10/2017) · calendario oficial https://www.argentina.gob.ar/jefatura/feriados-nacionales-2026 (días no laborables
-- turísticos 23/3, 10/7 y 7/12 — habilitados) · DNU 1103/2026 (BO 28/09/2026) art. 2: feriado NACIONAL el 9/11/2026; arts. 3 y 4: feriados
-- territoriales 10/11 (Córdoba y CABA) y 11/11 (Prov. de Buenos Aires) — habilitados.
-- =====================================================================================================================
begin;
set local lock_timeout='5s'; set local statement_timeout='60s';
do $guard$ begin
  if to_regprocedure('public.daily_dispatch_prepare()') is null or to_regprocedure('public.daily_dispatch_claim()') is null then
    raise exception 'DEPENDENCIA_FALTANTE: el informe diario no está instalado. No se modificó nada.'; end if;
  if to_regclass('public.ar_national_holidays') is not null then raise exception 'YA_APLICADA. No se modificó nada.'; end if;
  IF md5(pg_get_functiondef('public.daily_dispatch_prepare()'::regprocedure)) <> '92054f00c2f8421e9f04f71093114e4f' THEN RAISE EXCEPTION 'BASE_CAMBIADA: prepare no coincide con la versión instalada. No se modificó nada.'; END IF;
  IF md5(pg_get_functiondef('public.daily_dispatch_claim()'::regprocedure)) <> '4d78ef2ef86c4ea46573e049ce74dc2c' THEN RAISE EXCEPTION 'BASE_CAMBIADA: claim no coincide con la versión instalada. No se modificó nada.'; END IF;
end $guard$;

create table public.ar_holiday_years(
 year int primary key check (year between 2020 and 2100),
 fuente text not null,
 normativa text not null,
 verificado_el date not null,
 cargado_at timestamptz not null default now());
create table public.ar_national_holidays(
 day date primary key,
 name text not null,
 kind text not null check (kind in ('INAMOVIBLE','TRASLADABLE','EXTRAORDINARIO')),
 original_day date,
 norma text not null,
 year int generated always as (extract(year from day)::int) stored references public.ar_holiday_years(year));
alter table public.ar_holiday_years enable row level security; alter table public.ar_national_holidays enable row level security;
revoke all on public.ar_holiday_years, public.ar_national_holidays from public, anon, authenticated;
grant select on public.ar_holiday_years, public.ar_national_holidays to service_role;

-- 2026 · feriados NACIONALES con su fecha EFECTIVA (los días no laborables turísticos y los feriados territoriales NO se cargan: quedan habilitados)
insert into public.ar_holiday_years(year, fuente, normativa, verificado_el) values (2026,
 'https://www.argentina.gob.ar/jefatura/feriados-nacionales-2026 · https://www.boletinoficial.gob.ar/detalleAviso/primera/348022/20260928',
 'Ley 27.399 (feriados inamovibles y trasladables) · calendario oficial 2026 (traslados efectivos) · DNU 1103/2026 art. 2 (feriado extraordinario 9/11)', '2026-11-24');
insert into public.ar_national_holidays(day, name, kind, original_day, norma) values
 ('2026-01-01','Año Nuevo','INAMOVIBLE',null,'Ley 27.399'),
 ('2026-02-16','Carnaval','INAMOVIBLE',null,'Ley 27.399'),
 ('2026-02-17','Carnaval','INAMOVIBLE',null,'Ley 27.399'),
 ('2026-03-24','Día Nacional de la Memoria por la Verdad y la Justicia','INAMOVIBLE',null,'Ley 27.399'),
 ('2026-04-02','Día del Veterano y de los Caídos en la Guerra de Malvinas','INAMOVIBLE',null,'Ley 27.399'),
 ('2026-04-03','Viernes Santo','INAMOVIBLE',null,'Ley 27.399'),
 ('2026-05-01','Día del Trabajador','INAMOVIBLE',null,'Ley 27.399'),
 ('2026-05-25','Día de la Revolución de Mayo','INAMOVIBLE',null,'Ley 27.399'),
 ('2026-06-15','Paso a la Inmortalidad del General Martín Miguel de Güemes','TRASLADABLE','2026-06-17','Ley 27.399 · calendario oficial 2026'),
 ('2026-06-20','Paso a la Inmortalidad del General Manuel Belgrano','INAMOVIBLE',null,'Ley 27.399'),
 ('2026-07-09','Día de la Independencia','INAMOVIBLE',null,'Ley 27.399'),
 ('2026-08-17','Paso a la Inmortalidad del General José de San Martín','TRASLADABLE','2026-08-17','Ley 27.399 · calendario oficial 2026'),
 ('2026-10-12','Día del Respeto a la Diversidad Cultural','TRASLADABLE','2026-10-12','Ley 27.399 · calendario oficial 2026'),
 ('2026-11-09','Feriado nacional por la visita del Papa León XIV','EXTRAORDINARIO',null,'DNU 1103/2026 art. 2 (BO 28/09/2026)'),
 ('2026-11-23','Día de la Soberanía Nacional','TRASLADABLE','2026-11-20','Ley 27.399 · calendario oficial 2026'),
 ('2026-12-08','Día de la Inmaculada Concepción de María','INAMOVIBLE',null,'Ley 27.399'),
 ('2026-12-25','Navidad','INAMOVIBLE',null,'Ley 27.399');

-- Reloj del informe: la hora REAL. Solo un SUPERUSUARIO (pruebas locales) puede simularla con okd.reloj_simulado; service_role nunca.
create function public.daily_dispatch_clock() returns timestamptz language plpgsql stable set search_path=public,pg_temp as $$
declare v text := current_setting('okd.reloj_simulado', true);
begin
 if coalesce(v,'') <> '' and coalesce((select rolsuper from pg_roles where rolname = current_user), false) then return v::timestamptz; end if;
 return now();
end $$;

-- Día habilitado para el consolidado (fecha local de Mendoza ya resuelta por quien llama)
create function public.daily_dispatch_day_status(p_day date) returns jsonb language sql stable set search_path=public,pg_temp as $$
 select case
  when extract(isodow from p_day) = 7 then jsonb_build_object('habil', false, 'motivo', 'DOMINGO', 'cubierto', exists(select 1 from public.ar_holiday_years where year = extract(year from p_day)::int))
  when h.day is not null then jsonb_build_object('habil', false, 'motivo', 'FERIADO_NACIONAL', 'feriado', h.name, 'tipo', h.kind, 'norma', h.norma, 'cubierto', true)
  -- V2 · año SIN calendario cargado: el informe queda RETENIDO (no se adivina si es feriado) y se alerta a Administración
  when not exists(select 1 from public.ar_holiday_years where year = extract(year from p_day)::int) then jsonb_build_object('habil', false, 'motivo', 'SIN_CALENDARIO', 'cubierto', false)
  else jsonb_build_object('habil', true, 'cubierto', true) end
 from (select 1) z left join public.ar_national_holidays h on h.day = p_day;
$$;

-- Estado y ALERTA de cobertura del calendario (audit_log + aviso VISIBLE en la campana de cada Administrador activo)
create function public.daily_dispatch_calendar_status(p_day date) returns jsonb language sql stable set search_path=public,pg_temp as $$
 select jsonb_build_object('dia', p_day,
  'cubierto', exists(select 1 from public.ar_holiday_years where year = extract(year from p_day)::int),
  'cubierto_proximo_anio', exists(select 1 from public.ar_holiday_years where year = extract(year from p_day)::int + 1),
  'cubierto_hasta', (select make_date(max(year), 12, 31) from public.ar_holiday_years),
  'alerta', case
    when not exists(select 1 from public.ar_holiday_years where year = extract(year from p_day)::int) then 'CALENDARIO_SIN_COBERTURA'
    when p_day >= make_date(extract(year from p_day)::int, 12, 31) - 45
         and not exists(select 1 from public.ar_holiday_years where year = extract(year from p_day)::int + 1) then 'FALTA_CALENDARIO_PROXIMO_ANIO' end);
$$;
create function public.daily_dispatch_calendar_alert(p_day date) returns text language plpgsql set search_path=public,pg_temp as $$
declare a text := public.daily_dispatch_calendar_status(p_day)->>'alerta'; y int := extract(year from p_day)::int; tag text; ttl text; msg text;
begin
 if a is null then return null; end if;
 if not exists(select 1 from public.audit_log where action = 'INFORME_DIARIO_' || a and target_id = p_day::text) then
  insert into public.audit_log(action, target_type, target_id, after) values ('INFORME_DIARIO_' || a, 'ar_holiday_years', p_day::text, public.daily_dispatch_calendar_status(p_day));
 end if;
 if a = 'CALENDARIO_SIN_COBERTURA' then   -- una vez por DÍA retenido
  tag := 'RETENIDO ' || to_char(p_day, 'DD/MM/YYYY');
  ttl := 'Informe diario RETENIDO: falta el calendario de feriados ' || y;
  msg := tag || ' · No hay calendario oficial de feriados nacionales cargado para ' || y || '. El informe diario de despacho no se envía hasta cargarlo (ar_holidays_load_year); las hojas no se pierden y se informan el próximo día habilitado.';
 else                                     -- aviso previo: una vez por AÑO
  tag := 'FALTA ' || (y + 1);
  ttl := 'Cargar el calendario de feriados ' || (y + 1);
  msg := tag || ' · Faltan menos de 45 días para fin de año y no está cargado el calendario oficial de feriados nacionales de ' || (y + 1) || '. Sin él, el informe diario quedará retenido desde el 01/01/' || (y + 1) || '.';
 end if;
 insert into public.notifications(user_id, type, title, body)
  select p.id, 'INFORME_DIARIO_CALENDARIO', ttl, msg from public.profiles p
  where p.role = 'ADMIN' and p.status = 'ACTIVO'
    and not exists(select 1 from public.notifications n where n.user_id = p.id and n.type = 'INFORME_DIARIO_CALENDARIO' and n.body like tag || ' ·%');
 return a;
end $$;

-- ¿Se puede TRANSMITIR ahora? (fecha de Mendoza en este instante). El worker la consulta justo antes de transmitir: un correo tomado el sábado
-- 23:59 que llega a transmitirse el domingo 00:00 queda PENDIENTE (misma clave por destinatario) y sale el próximo día habilitado.
create function public.daily_dispatch_can_send() returns boolean language sql stable set search_path=public,pg_temp as $$
 select coalesce((public.daily_dispatch_day_status((public.daily_dispatch_clock() at time zone 'America/Argentina/Mendoza')::date)->>'habil')::boolean, false);
$$;

-- Mecanismo de ACTUALIZACIÓN por año (solo servidor): reemplaza el año completo de forma atómica con su fuente verificable
create function public.ar_holidays_load_year(p_year int, p_holidays jsonb, p_fuente text, p_normativa text) returns int language plpgsql set search_path=public,pg_temp as $$
declare n int;
begin
 if coalesce(btrim(p_fuente),'') = '' or coalesce(btrim(p_normativa),'') = '' then raise exception 'FUENTE_REQUERIDA'; end if;
 if jsonb_typeof(p_holidays) is distinct from 'array' then raise exception 'FERIADOS_REQUERIDOS'; end if;
 if jsonb_array_length(p_holidays) = 0 then raise exception 'FERIADOS_REQUERIDOS'; end if;
 if exists(select 1 from jsonb_array_elements(p_holidays) x where extract(year from (x->>'day')::date)::int <> p_year
           or coalesce(x->>'kind','') not in ('INAMOVIBLE','TRASLADABLE','EXTRAORDINARIO') or coalesce(btrim(x->>'name'),'') = '' or coalesce(btrim(x->>'norma'),'') = '') then
  raise exception 'FERIADO_INVALIDO: cada feriado necesita day del año %, name, kind y norma', p_year; end if;
 delete from public.ar_national_holidays where year = p_year;
 insert into public.ar_holiday_years(year, fuente, normativa, verificado_el) values (p_year, p_fuente, p_normativa, (now() at time zone 'America/Argentina/Mendoza')::date)
  on conflict (year) do update set fuente = excluded.fuente, normativa = excluded.normativa, verificado_el = excluded.verificado_el, cargado_at = now();
 insert into public.ar_national_holidays(day, name, kind, original_day, norma)
  select (x->>'day')::date, x->>'name', x->>'kind', (x->>'original_day')::date, x->>'norma' from jsonb_array_elements(p_holidays) x;
 get diagnostics n = row_count; return n;
end $$;
do $acl$ declare f text; begin
 foreach f in array array['public.daily_dispatch_clock()','public.daily_dispatch_day_status(date)','public.daily_dispatch_calendar_status(date)','public.daily_dispatch_calendar_alert(date)','public.daily_dispatch_can_send()','public.ar_holidays_load_year(int,jsonb,text,text)'] loop
  execute 'revoke all on function '||f||' from public,anon,authenticated'; execute 'grant execute on function '||f||' to service_role'; end loop;
end $acl$;

CREATE OR REPLACE FUNCTION public.daily_dispatch_prepare()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare st jsonb; c public.daily_dispatch_control; s public.notification_settings; b public.daily_dispatch_batches; d date; cutoff_at timestamptz;
 recipients_now text[]; expected_count int; ready_count int; routes_json jsonb;
begin
 perform pg_advisory_xact_lock(hashtext('okd_daily_dispatch_batch'));
 select * into c from public.daily_dispatch_control where id='DEFAULT';
 select * into s from public.notification_settings where id='DEFAULT';
 d := (public.daily_dispatch_clock() at time zone 'America/Argentina/Mendoza')::date;
 if not coalesce(c.enabled,false) or c.cutover_day is null or d<c.cutover_day or not coalesce(s.sheet_email_enabled,false) then
  return jsonb_build_object('state','DISABLED');
 end if;
 -- Domingos y feriados NACIONALES argentinos (fecha de Mendoza): no se crea ni se avanza ningún informe; las hojas quedan para el próximo día habilitado.
 st := public.daily_dispatch_day_status(d);
 perform public.daily_dispatch_calendar_alert(d);
 if not coalesce((st->>'habil')::boolean, true) then
  return jsonb_build_object('state','NO_HABIL','day',d,'motivo',st->>'motivo','feriado',st->>'feriado');
 end if;
 -- No se crea un segundo informe si un corte anterior todavía no está sellado.
 select * into b from public.daily_dispatch_batches where state in ('WAIT_PDF','READY','BLOCKED') order by report_day limit 1 for update;
 if found and b.state='BLOCKED' then return jsonb_build_object('state','BLOCKED','id',b.id); end if;
 if b.id is null then
  cutoff_at := ((d::text||' '||s.sheet_email_time)::timestamp at time zone 'America/Argentina/Mendoza');
  if public.daily_dispatch_clock()<cutoff_at then return jsonb_build_object('state','BEFORE_CUTOFF'); end if;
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
 if public.daily_dispatch_clock()<b.cutoff+interval '5 minutes' and exists(select 1 from public.daily_dispatch_batch_routes x where x.batch_id=b.id and not exists(select 1 from public.route_pdfs p where p.route_id=x.route_id and p.route_version=x.route_version and p.status='OK')) then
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
 -- Domingos y feriados nacionales: ni envíos pendientes ni reintentos; se retoman el próximo día habilitado (misma clave por destinatario).
 if not coalesce((public.daily_dispatch_day_status((public.daily_dispatch_clock() at time zone 'America/Argentina/Mendoza')::date)->>'habil')::boolean, true) then return jsonb_build_object('state','NO_HABIL');end if;
 select q.* into j from public.daily_dispatch_recipients q join public.daily_dispatch_batches b on b.id=q.batch_id
 where b.state='SEALED' and ((q.state='PENDING' and q.next_at<=public.daily_dispatch_clock()) or (q.state='PROCESSING' and q.claimed_at<public.daily_dispatch_clock()-interval '10 minutes'))
 order by b.report_day,q.next_at,q.id limit 1 for update of q skip locked;
 if not found then return jsonb_build_object('state','NO_PENDING');end if;
 update public.daily_dispatch_recipients set state='PROCESSING',token=gen_random_uuid(),claimed_at=public.daily_dispatch_clock(),attempts=attempts+1 where id=j.id returning * into j;
 select snapshot into s from public.daily_dispatch_batches where id=j.batch_id;
 return jsonb_build_object('state','CLAIMED','id',j.id,'token',j.token,'batch_id',j.batch_id,'recipient',j.recipient,'snapshot',s);
end $$;
comment on function public.daily_dispatch_day_status(date) is 'OKD:INFORME_CALENDARIO_V1';
commit;
