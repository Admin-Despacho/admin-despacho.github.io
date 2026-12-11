-- PRE-APROBACIONES E-CHEQ V2 (11/12/2026) · requiere V1 (20261211_preaprobaciones_echeq.sql) · NO APLICADA
-- Reversión: REVERTIR_20261212_preaprobaciones_echeq_v2.sql (vuelve exactamente a V1; conserva los datos).
--
-- 1) VIGENCIA FIJA de 60 días corridos (inclusive, fecha de Argentina) desde la PRIMERA autorización aprobada que inicia el período.
--    Autorizaciones posteriores dentro del período, E-CHEQ recibidos y usos registrados NUNCA la extienden. Vencida → CONSULTAR hasta
--    una NUEVA autorización (la primera aprobada después del vencimiento inicia el período siguiente).
--    Clientes HISTÓRICOS (sin autorización aprobada hasta la fecha de corte de V2): el período se inicia con el primer E-CHEQ recibido
--    (Cianbox) hasta esa fecha de corte. Los E-CHEQ recibidos DESPUÉS del corte nunca inician ni renuevan un período.
-- 2) PROMEDIO MÓVIL: E-CHEQ efectivamente recibidos en los últimos 60 días corridos (hoy y los 59 anteriores, fecha del RECIBO), suma ÷
--    cantidad; cada E-CHEQ una vez (clave recibo|banco|número), sin físicos (no se importan), sin rechazados/anulados (columna «Estado»
--    de Cianbox), sin autorizaciones. Sin E-CHEQ en la ventana → «Sin valores recibidos» → CONSULTAR. Vigencia y promedio son independientes.
-- 3) MARGEN global (Administración, inicial 20 %, admite 0 %): máximo = promedio × (1 + margen/100). Cambios en audit_log.
-- 4) CUIT del EMISOR: solo el CUIT del cliente (padrón) o CUIT aprobados EXPRESAMENTE por Administración para ese cliente. Un cheque de
--    tercero recibido antes NO aprueba su CUIT. Validado en el servidor (no alcanza con «elegir» que es del cliente).
-- 5) CLIENTES CON DNI (sin CUIT en el padrón): se acepta el CUIT de persona (20/23/24/27) cuyo DNI interno coincide con el del cliente.
-- 6) CUENTAS VINCULADAS (Administración): dos cuentas del mismo titular (p. ej. CUENTA A QA y CUENTA B QA) aceptan los CUIT de
--    ambas y suman sus E-CHEQ recibidos al promedio (cada E-CHEQ una vez). La VIGENCIA sigue siendo de cada cuenta.
-- Todo se calcula al consultar: sin pg_cron, sin Edge Functions, sin Realtime, sin escrituras diarias.
begin;

do $$ begin
  if to_regprocedure('public.com_echeq_list(text,text,int,int)') is null or to_regclass('public.com_echeq_receipts') is null then
    raise exception 'FALTA_V1: aplicar primero 20261211_preaprobaciones_echeq.sql'; end if;
end $$;

-- respaldo EXACTO de las funciones de V1 que se reemplazan (lo usa la reversión)
create table if not exists public.com_echeq_v2_backup(k text primary key, def text not null, at timestamptz not null default now());
alter table public.com_echeq_v2_backup enable row level security; revoke all on public.com_echeq_v2_backup from public, anon, authenticated;
insert into public.com_echeq_v2_backup(k, def)
select f, pg_get_functiondef(f::regprocedure) from unnest(array['public._com_echeq_states(uuid[])', 'public.com_echeq_list(text,text,integer,integer)',
  'public.com_echeq_use(uuid,text,jsonb,text)', 'public.com_echeq_import(text,text,jsonb,jsonb,boolean)', 'public.com_echeq_history(integer,integer)']) f
on conflict (k) do nothing;

-- ── datos (tablas EXISTENTES ampliadas + una tabla chica de CUIT aprobados) ──────────────────────────────────────────────────
alter table public.com_settings add column if not exists echeq_margin_pct numeric(7, 2) not null default 20;
alter table public.com_settings add column if not exists echeq_v2_cutover date;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'com_settings_echeq_margin_chk') then
    alter table public.com_settings add constraint com_settings_echeq_margin_chk check (echeq_margin_pct >= 0 and echeq_margin_pct <= 500); end if;
end $$;
update public.com_settings set echeq_v2_cutover = (now() at time zone 'America/Argentina/Mendoza')::date where id = 'DEFAULT' and echeq_v2_cutover is null;
alter table public.com_echeq_receipts add column if not exists estado text;   -- columna «Estado» de Cianbox (rechazado/anulado no cuenta)
alter table public.com_echeq_uses add column if not exists issuer_cuit text, add column if not exists avg_60 numeric(14, 2), add column if not exists n_60 int,
  add column if not exists max_allowed numeric(14, 2), add column if not exists margin_pct numeric(7, 2), add column if not exists period_start date;
create table if not exists public.com_echeq_issuers(
  client_id uuid not null references public.com_clients(id), cuit text not null, approved_by uuid not null references public.profiles(id),
  approved_at timestamptz not null default now(), note text, primary key (client_id, cuit));
alter table public.com_echeq_issuers enable row level security;
create table if not exists public.com_echeq_links(
  a uuid not null references public.com_clients(id), b uuid not null references public.com_clients(id), linked_by uuid not null references public.profiles(id),
  linked_at timestamptz not null default now(), note text, primary key (a, b), check (a < b));
create index if not exists com_echeq_links_b on public.com_echeq_links(b);
alter table public.com_echeq_links enable row level security;
revoke all on public.com_echeq_links from public, anon, authenticated;
revoke all on public.com_echeq_issuers from public, anon, authenticated;

-- ── reglas puras ─────────────────────────────────────────────────────────────────────────────────────────────────────────
-- E-CHEQ válido para el promedio: sin estado o con un estado que NO sea rechazado / anulado / devuelto
create or replace function public._com_echeq_valido(p_estado text) returns boolean language sql immutable as $$
  select coalesce(public._com_norm(p_estado), '') !~ '(RECHAZ|ANULAD|DEVUELT|REPUDI)' $$;
-- inicio del período vigente a la fecha: recorre las fechas en orden; una fecha inicia período SOLO si es posterior al vencimiento del anterior
create or replace function public._com_echeq_chain(p_dates date[], p_hoy date) returns date language plpgsql immutable as $$
declare d date; s date;
begin
  foreach d in array coalesce((select array_agg(x order by x) from unnest(p_dates) x where x <= p_hoy), '{}') loop
    if s is null or d > s + 60 then s := d; end if;
  end loop;
  return s;
end $$;

-- cuenta + cuentas vinculadas por Administración
create or replace function public._com_echeq_group(p_client uuid) returns uuid[] language sql stable security definer set search_path = '' as $$
  select array[p_client] || coalesce((select array_agg(case when l.a = p_client then l.b else l.a end) from public.com_echeq_links l where l.a = p_client or l.b = p_client), '{}') $$;
revoke all on function public._com_echeq_group(uuid) from public, anon, authenticated;

-- ── ESTADO por cliente (una sola consulta para toda la página) ─────────────────────────────────────────────────────────────
drop function if exists public._com_echeq_states(uuid[]);
create function public._com_echeq_states(p_ids uuid[])
returns table(client_id uuid, start_date date, start_origin text, start_ref text, valid_until date, days int, intermedias int,
              n_60 int, sum_60 numeric, avg_60 numeric, margin_pct numeric, max_allowed numeric, status text, motivo text,
              last_date date, origin text, cb_date date, ap_date date, ap_number text, ap_by uuid, susp_reason text, susp_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with t as (select (now() at time zone 'America/Argentina/Mendoza')::date d,
                    coalesce((select s.echeq_margin_pct from public.com_settings s where s.id = 'DEFAULT'), 20) m,
                    coalesce((select s.echeq_v2_cutover from public.com_settings s where s.id = 'DEFAULT'), (now() at time zone 'America/Argentina/Mendoza')::date) corte)
  select i.id, p.s,
         case when p.s is null then null when p.s = any(coalesce(ap.ds, '{}')) then 'APP' else 'CIANBOX' end,
         (select q.number from public.com_requests q where q.client_id = i.id and q.kind = 'ECHEQ' and q.status in ('APROBADA', 'APROBADA_MOD') and q.decided_at is not null
             and (q.decided_at at time zone 'America/Argentina/Mendoza')::date = p.s order by q.decided_at limit 1),
         p.s + 60, t.d - p.s,
         case when p.s is null then 0 else (select count(*)::int from unnest(coalesce(ap.ds, '{}')) x where x >= p.s and x <= least(p.s + 60, t.d)) - case when p.s = any(coalesce(ap.ds, '{}')) then 1 else 0 end end,
         v.n, v.total, case when v.n > 0 then round(v.total / v.n, 2) end, t.m,
         case when v.n > 0 then round(v.total * (100 + t.m) / (100 * v.n), 2) end,
         case when coalesce(su.suspended, false) then 'SUSPENDIDO' when p.s is null or t.d - p.s > 60 or v.n = 0 then 'CONSULTAR' else 'APROBADO' end,
         case when coalesce(su.suspended, false) then 'SUSPENDIDO' when p.s is null then 'SIN_AUTORIZACION' when t.d - p.s > 60 then 'VENCIDO' when v.n = 0 then 'SIN_VALORES' end,
         -- compatibilidad con la app V1 (mismas claves): «último antecedente» = inicio del período
         p.s, case when p.s is null then null when p.s = any(coalesce(ap.ds, '{}')) then 'APP' else 'CIANBOX' end, cb.last, ap.last, ap.last_n, ap.last_by,
         case when coalesce(su.suspended, false) then su.reason end, case when coalesce(su.suspended, false) then su.changed_at end
    from unnest(p_ids) i(id) cross join t
    left join lateral (select array_agg((q.decided_at at time zone 'America/Argentina/Mendoza')::date order by q.decided_at) ds,
                              max((q.decided_at at time zone 'America/Argentina/Mendoza')::date) last,
                              (array_agg(q.number order by q.decided_at desc))[1] last_n, (array_agg(q.decided_by order by q.decided_at desc))[1] last_by,
                              bool_or((q.decided_at at time zone 'America/Argentina/Mendoza')::date <= t.corte) antes_corte
                         from public.com_requests q where q.client_id = i.id and q.kind = 'ECHEQ' and q.status in ('APROBADA', 'APROBADA_MOD') and q.decided_at is not null) ap on true
    left join lateral (select array_agg(distinct r.receipt_date) ds, max(r.receipt_date) last from public.com_echeq_receipts r
                        where r.client_id = i.id and public._com_echeq_valido(r.estado)) cb on true
    left join lateral (select count(*)::int n, coalesce(sum(r.amount), 0) total from public.com_echeq_receipts r
                        where r.client_id = any(public._com_echeq_group(i.id)) and r.receipt_date > t.d - 60 and r.receipt_date <= t.d and r.amount > 0 and public._com_echeq_valido(r.estado)) v on true
    left join public.com_echeq_suspensions su on su.client_id = i.id
   cross join lateral (select public._com_echeq_chain(
                         coalesce(ap.ds, '{}') || case when coalesce(ap.antes_corte, false) then '{}'::date[]
                                                       else coalesce((select array_agg(x) from unnest(cb.ds) x where x <= t.corte), '{}') end, t.d) s) p
$$;
revoke all on function public._com_echeq_states(uuid[]) from public, anon, authenticated;

-- CUIT aprobados: los del padrón de la cuenta y de sus cuentas VINCULADAS, el CUIT de persona que contiene el DNI del cliente (clientes con DNI)
-- y los aprobados EXPRESAMENTE por Administración (para la cuenta o una vinculada)
create or replace function public._com_echeq_issuer_ok(p_client uuid, p_cuit text) returns boolean language sql stable security definer set search_path = '' as $$
  with k as (select regexp_replace(coalesce(p_cuit, ''), '\D', '', 'g') v)
  select length(k.v) = 11 and (
    exists (select 1 from public.com_clients c where c.id = any(public._com_echeq_group(p_client)) and (
              regexp_replace(coalesce(c.cuit, ''), '\D', '', 'g') = k.v
           or (c.doc_type = 'CUIT' and regexp_replace(coalesce(c.doc_number, ''), '\D', '', 'g') = k.v)
           or (c.doc_type = 'DNI' and left(k.v, 2) in ('20', '23', '24', '27') and public._cuit_valid(k.v)
               and substr(k.v, 3, 8) = lpad(regexp_replace(coalesce(c.doc_number, ''), '\D', '', 'g'), 8, '0'))))
    or exists (select 1 from public.com_echeq_issuers e where e.client_id = any(public._com_echeq_group(p_client)) and e.cuit = k.v)) from k $$;
revoke all on function public._com_echeq_issuer_ok(uuid, text) from public, anon, authenticated;

-- ── LISTADO (misma firma que V1: la app anterior sigue funcionando) ────────────────────────────────────────────────────────
create or replace function public.com_echeq_list(p_q text, p_filter text default 'TODOS', p_offset int default 0, p_limit int default 25)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := public._com_norm(p_q); d text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g'); raw text := btrim(coalesce(p_q, ''));
        f text := upper(coalesce(nullif(btrim(p_filter), ''), 'TODOS')); adm boolean; lim int := greatest(1, least(coalesce(p_limit, 25), 50)); off int := greatest(0, coalesce(p_offset, 0));
        ids uuid[]; r jsonb; hoy date := (now() at time zone 'America/Argentina/Mendoza')::date;
begin
  perform public._com_require_session();
  if not public._com_echeq_can_view() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if f not in ('TODOS', 'APROBADO', 'CONSULTAR', 'SUSPENDIDO') then raise exception 'BAD_FILTER' using errcode = '22023'; end if;
  adm := public._com_admin();
  select array_agg(c.id) into ids from public.com_clients c
   where c.status <> 'BAJA' and (raw = '' or c.erp_id = raw or (length(d) >= 3 and (c.doc_number like d || '%' or c.cuit like d || '%'))
         or (length(q) >= 2 and (c.search_text like q || '%' or c.search_text like '% ' || q || '%')));
  with st as (select c, to_jsonb(s) sj, s.status, s.start_date, s.n_60, c.razon_social from public._com_echeq_states(coalesce(ids, '{}')) s join public.com_clients c on c.id = s.client_id
               where f = 'TODOS' or s.status = f)
  select jsonb_build_object('total', (select count(*) from st), 'offset', off, 'limit', lim,
    'margin_pct', (select s.echeq_margin_pct from public.com_settings s where s.id = 'DEFAULT'),
    'cheq_max_days', (select s.cheq_max_days from public.com_settings s where s.id = 'DEFAULT'),
    'ventana', jsonb_build_object('desde', hoy - 59, 'hasta', hoy),
    'items', coalesce((select jsonb_agg(public._com_echeq_item(x.c, x.sj, adm) order by x.ord, x.start_date desc nulls last, x.razon_social)
                         from (select st.*, case st.status when 'APROBADO' then 0 when 'SUSPENDIDO' then 1 else case when st.n_60 > 0 then 2 else 3 end end ord from st
                                order by ord, st.start_date desc nulls last, st.razon_social limit lim offset off) x), '[]'::jsonb),
    'pendientes', case when adm then (select count(distinct client_name) from public.com_echeq_receipts where client_id is null) end) into r;
  return r;
end $$;

-- ── DETALLE de la ficha (solo al desplegarla): valores de la ventana, período, autorizaciones intermedias y CUIT aprobados ────────
create or replace function public.com_echeq_detail(p_client uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.com_clients; s jsonb; hoy date := (now() at time zone 'America/Argentina/Mendoza')::date; ini date;
begin
  perform public._com_require_session();
  if not public._com_echeq_can_view() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into c from public.com_clients where id = p_client; if not found then raise exception 'CLIENT_NOT_FOUND' using errcode = 'P0002'; end if;
  select to_jsonb(x) into s from public._com_echeq_states(array[p_client]) x; ini := (s->>'start_date')::date;
  return public._com_echeq_item(c, s, public._com_admin()) || jsonb_build_object(
    'valores', coalesce((select jsonb_agg(jsonb_build_object('fecha', r.receipt_date, 'importe', r.amount, 'recibo', r.receipt_no, 'banco', r.bank, 'cheque', r.cheque_no, 'estado', r.estado,
                                  'cuenta', public._com_echeq_valido(r.estado) and r.amount > 0, 'cuenta_cliente', case when r.client_id <> p_client then (select x.razon_social from public.com_clients x where x.id = r.client_id) end)
                                  order by r.receipt_date desc, r.receipt_no desc, r.cheque_no)
                          from public.com_echeq_receipts r where r.client_id = any(public._com_echeq_group(p_client)) and r.receipt_date > hoy - 60 and r.receipt_date <= hoy), '[]'::jsonb),
    'vinculadas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'erp_id', x.erp_id, 'razon_social', x.razon_social, 'cuit', x.cuit) order by x.razon_social)
                          from public.com_clients x where x.id = any(public._com_echeq_group(p_client)) and x.id <> p_client), '[]'::jsonb),
    'autorizaciones_periodo', coalesce((select jsonb_agg(jsonb_build_object('numero', q.number, 'fecha', (q.decided_at at time zone 'America/Argentina/Mendoza')::date,
                                  'inicia', (q.decided_at at time zone 'America/Argentina/Mendoza')::date = ini) order by q.decided_at)
                          from public.com_requests q where q.client_id = p_client and q.kind = 'ECHEQ' and q.status in ('APROBADA', 'APROBADA_MOD') and q.decided_at is not null and ini is not null
                           and (q.decided_at at time zone 'America/Argentina/Mendoza')::date between ini and ini + 60), '[]'::jsonb),
    'cuits_aprobados', (select coalesce(jsonb_agg(x order by x->>'origen' desc, x->>'cuit'), '[]'::jsonb) from (
                          select jsonb_build_object('cuit', regexp_replace(coalesce(nullif(g.cuit, ''), case when g.doc_type = 'CUIT' then g.doc_number end), '\D', '', 'g'),
                                   'origen', case when g.id = p_client then 'CLIENTE' else 'CUENTA_VINCULADA' end, 'cuenta', g.razon_social) x
                            from public.com_clients g where g.id = any(public._com_echeq_group(p_client)) and coalesce(nullif(g.cuit, ''), case when g.doc_type = 'CUIT' then g.doc_number end) is not null
                          union all select jsonb_build_object('dni', lpad(regexp_replace(g.doc_number, '\D', '', 'g'), 8, '0'), 'origen', case when g.id = p_client then 'DNI' else 'DNI_VINCULADA' end, 'cuenta', g.razon_social)
                            from public.com_clients g where g.id = any(public._com_echeq_group(p_client)) and g.doc_type = 'DNI' and coalesce(g.doc_number, '') <> ''
                          union all select jsonb_build_object('cuit', e.cuit, 'origen', 'ADMINISTRACION', 'nota', e.note, 'fecha', e.approved_at, 'cuenta', (select x.razon_social from public.com_clients x where x.id = e.client_id))
                            from public.com_echeq_issuers e where e.client_id = any(public._com_echeq_group(p_client))) z));
end $$;
revoke all on function public.com_echeq_detail(uuid) from public, anon; grant execute on function public.com_echeq_detail(uuid) to authenticated;

-- ── Administración: margen global ──────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.com_echeq_set_margin(p_pct numeric) returns jsonb language plpgsql security definer set search_path = '' as $$
declare antes numeric; nuevo numeric := round(p_pct, 2);
begin
  perform public._com_require_session();
  if not public._com_admin() then raise exception 'FORBIDDEN: solo el Administrador General configura el margen' using errcode = '42501'; end if;
  if nuevo is null or nuevo < 0 or nuevo > 500 then raise exception 'BAD_MARGIN: el margen debe estar entre 0 %% y 500 %%' using errcode = '23514'; end if;
  select echeq_margin_pct into antes from public.com_settings where id = 'DEFAULT' for update;
  if antes = nuevo then return jsonb_build_object('ok', true, 'repeated', true, 'margin_pct', nuevo); end if;
  update public.com_settings set echeq_margin_pct = nuevo where id = 'DEFAULT';
  insert into public.audit_log(actor_id, action, target_type, target_id, before, after)
  values (auth.uid(), 'ECHEQ_MARGEN', 'com_settings', 'DEFAULT', jsonb_build_object('margen', antes), jsonb_build_object('margen', nuevo));
  return jsonb_build_object('ok', true, 'repeated', false, 'margin_pct', nuevo, 'anterior', antes);
end $$;
revoke all on function public.com_echeq_set_margin(numeric) from public, anon; grant execute on function public.com_echeq_set_margin(numeric) to authenticated;

-- ── Administración: aprobar / quitar un CUIT emisor para un cliente ────────────────────────────────────────────────────────────
create or replace function public.com_echeq_issuer_set(p_client uuid, p_cuit text, p_approve boolean, p_note text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare k text := regexp_replace(coalesce(p_cuit, ''), '\D', '', 'g'); n int;
begin
  perform public._com_require_session();
  if not public._com_admin() then raise exception 'FORBIDDEN: solo el Administrador General aprueba CUIT emisores' using errcode = '42501'; end if;
  if not exists (select 1 from public.com_clients where id = p_client) then raise exception 'CLIENT_NOT_FOUND' using errcode = 'P0002'; end if;
  if length(k) <> 11 or not public._cuit_valid(k) then raise exception 'BAD_ISSUER_CUIT: el CUIT del emisor no es válido' using errcode = '23514'; end if;
  if coalesce(p_approve, false) then
    if coalesce(btrim(p_note), '') = '' then raise exception 'NOTE_REQUIRED: indicá por qué se aprueba este CUIT' using errcode = '23514'; end if;
    insert into public.com_echeq_issuers(client_id, cuit, approved_by, note) values (p_client, k, auth.uid(), left(btrim(p_note), 300)) on conflict (client_id, cuit) do nothing;
  else delete from public.com_echeq_issuers where client_id = p_client and cuit = k; end if;
  get diagnostics n = row_count;
  if n > 0 then insert into public.audit_log(actor_id, action, target_type, target_id, after)
    values (auth.uid(), case when p_approve then 'ECHEQ_CUIT_APROBADO' else 'ECHEQ_CUIT_QUITADO' end, 'com_client', p_client::text, jsonb_build_object('cuit', k, 'motivo', nullif(btrim(p_note), ''))); end if;
  return jsonb_build_object('ok', true, 'repeated', n = 0);
end $$;
revoke all on function public.com_echeq_issuer_set(uuid, text, boolean, text) from public, anon; grant execute on function public.com_echeq_issuer_set(uuid, text, boolean, text) to authenticated;

-- ── Administración: vincular / desvincular dos cuentas del mismo titular (por código de cliente) ─────────────────────────────────
create or replace function public.com_echeq_link(p_client uuid, p_other_code text, p_link boolean, p_note text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.com_clients; x uuid; y uuid; n int;
begin
  perform public._com_require_session();
  if not public._com_admin() then raise exception 'FORBIDDEN: solo el Administrador General vincula cuentas' using errcode = '42501'; end if;
  select * into o from public.com_clients where erp_id = btrim(coalesce(p_other_code, '')) and status <> 'BAJA';
  if not found or not exists (select 1 from public.com_clients where id = p_client) then raise exception 'CLIENT_NOT_FOUND: no existe el cliente con código %', p_other_code using errcode = 'P0002'; end if;
  if o.id = p_client then raise exception 'BAD_LINK: no se puede vincular una cuenta consigo misma' using errcode = '23514'; end if;
  x := least(p_client, o.id); y := greatest(p_client, o.id);
  if coalesce(p_link, false) then
    if coalesce(btrim(p_note), '') = '' then raise exception 'NOTE_REQUIRED: indicá por qué se vinculan las cuentas' using errcode = '23514'; end if;
    insert into public.com_echeq_links(a, b, linked_by, note) values (x, y, auth.uid(), left(btrim(p_note), 300)) on conflict (a, b) do nothing;
  else delete from public.com_echeq_links where a = x and b = y; end if;
  get diagnostics n = row_count;
  if n > 0 then insert into public.audit_log(actor_id, action, target_type, target_id, after)
    values (auth.uid(), case when p_link then 'ECHEQ_CUENTAS_VINCULADAS' else 'ECHEQ_CUENTAS_DESVINCULADAS' end, 'com_client', p_client::text,
            jsonb_build_object('otra_cuenta', o.razon_social, 'codigo', o.erp_id, 'motivo', nullif(btrim(p_note), ''))); end if;
  return jsonb_build_object('ok', true, 'repeated', n = 0, 'otra_cuenta', o.razon_social);
end $$;
revoke all on function public.com_echeq_link(uuid, text, boolean, text) from public, anon; grant execute on function public.com_echeq_link(uuid, text, boolean, text) to authenticated;

-- ── USO de la pre-aprobación (Comercial): validación DEFINITIVA en el servidor ────────────────────────────────────────────────
create or replace function public.com_echeq_use(p_client uuid, p_order_ref text, p_terms jsonb, p_op_id text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c public.com_clients; s record; t jsonb; u public.com_echeq_uses; cuit text := regexp_replace(coalesce(p_terms->>'issuer_cuit', ''), '\D', '', 'g'); a numeric;
begin
  perform public._com_require_session();
  if not public.user_has_perm(me, 'com.request') then raise exception 'FORBIDDEN: solo Comercial registra el uso de una pre-aprobación' using errcode = '42501'; end if;
  if p_op_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('com-echeq-use|' || p_op_id, 0));
    select * into u from public.com_echeq_uses where op_id = p_op_id;
    if found then
      if u.used_by <> me or u.client_id <> p_client then raise exception 'OP_ID_REUSED' using errcode = '42501'; end if;
      return jsonb_build_object('id', u.id, 'valid_until', u.valid_until, 'repeated', true);
    end if;
  end if;
  select * into c from public.com_clients where id = p_client;
  if not found then raise exception 'CLIENT_NOT_FOUND: CLIENTE NO ENCONTRADO' using errcode = 'P0002'; end if;
  if c.status <> 'ACTIVO' then raise exception 'CLIENT_IN_REVIEW: el cliente está pendiente de revisión' using errcode = '23514'; end if;
  select * into s from public._com_echeq_states(array[p_client]);
  if s.status <> 'APROBADO' then raise exception 'PREAPROBACION_NO_VIGENTE: % · enviá la solicitud de autorización',
    case s.motivo when 'SUSPENDIDO' then 'pre-aprobación SUSPENDIDA por Administración' when 'VENCIDO' then 'la pre-aprobación venció el ' || to_char(s.valid_until, 'DD/MM/YYYY')
                  when 'SIN_VALORES' then 'sin valores recibidos en los últimos 60 días' else 'sin autorización vigente' end using errcode = '23514'; end if;
  -- el emisor se informa SIEMPRE (vacío ≠ «es del cliente») y debe ser un CUIT aprobado para el cliente
  if cuit = '' then raise exception 'ISSUER_REQUIRED: ingresá el CUIT del emisor del E-CHEQ' using errcode = '23514'; end if;
  if not public._com_echeq_issuer_ok(p_client, cuit) then raise exception 'ISSUER_NOT_APPROVED: el CUIT % no está aprobado para este cliente (E-CHEQ de tercero) · enviá la solicitud de autorización', cuit using errcode = '23514'; end if;
  a := round((p_terms->>'amount')::numeric, 2);
  if a > s.max_allowed then raise exception 'OVER_LIMIT: el importe supera el máximo permitido (% ) por % · enviá la solicitud de autorización',
    to_char(s.max_allowed, 'FM999G999G999G990D00'), to_char(a - s.max_allowed, 'FM999G999G999G990D00') using errcode = '23514'; end if;
  t := public._com_terms('ECHEQ', p_terms, c, (now() at time zone 'America/Argentina/Mendoza')::date);   -- importe, vencimiento ≤ plazo máximo (90 días), CUIT válido
  insert into public.com_echeq_uses(client_id, used_by, order_ref, terms, antecedent_date, antecedent_origin, valid_until, op_id, issuer_cuit, avg_60, n_60, max_allowed, margin_pct, period_start)
  values (p_client, me, left(nullif(btrim(p_order_ref), ''), 60), t, s.start_date, s.start_origin, s.valid_until, p_op_id, cuit, s.avg_60, s.n_60, s.max_allowed, s.margin_pct, s.start_date) returning * into u;
  return jsonb_build_object('id', u.id, 'valid_until', u.valid_until, 'antecedent_date', u.antecedent_date, 'terms', t, 'max_allowed', s.max_allowed, 'repeated', false);
end $$;

-- ── IMPORTACIÓN: además de V1, guarda el «Estado» de Cianbox y lo actualiza si cambia (rechazado/anulado deja de contar en el promedio) ─
do $install$ declare f text; begin
  f := pg_get_functiondef('public.com_echeq_import(text,text,jsonb,jsonb,boolean)'::regprocedure);
  if strpos(f, 'estado text') > 0 then return; end if;   -- ya instalada
  f := replace(f, 'fila int, motivo text, client_id uuid, ident text, existe boolean, dup boolean) on commit drop;',
                  'fila int, motivo text, client_id uuid, ident text, existe boolean, dup boolean, estado text) on commit drop;');
  f := replace(f, 'insert into _ei(k, client_name, name_norm, receipt_no, receipt_date, cheque_no, bank, amount, fila, motivo)',
                  'insert into _ei(k, client_name, name_norm, receipt_no, receipt_date, cheque_no, bank, amount, fila, estado, motivo)');
  f := replace(f, 'nullif(btrim(x.bank), ''''), round(x.amount, 2), x.fila,', 'nullif(btrim(x.bank), ''''), round(x.amount, 2), x.fila, nullif(btrim(x.estado), ''''),');
  f := replace(f, 'x(client_name text, receipt_no text, receipt_date date, cheque_no text, bank text, amount numeric, fila int)',
                  'x(client_name text, receipt_no text, receipt_date date, cheque_no text, bank text, amount numeric, fila int, estado text)');
  f := replace(f, '''errores_identificacion'', coalesce(',
                  '''estado_actualizado'', (select count(*) from _ei e join public.com_echeq_receipts r on r.row_key = e.k where e.existe and e.estado is distinct from r.estado and e.estado is not null),' || chr(10) || '      ''errores_identificacion'', coalesce(');
  f := replace(f, 'insert into public.com_echeq_receipts(row_key, client_id, client_name, receipt_no, receipt_date, cheque_no, bank, amount, import_id, identified_by, identified_at)
  select k, client_id, client_name, receipt_no, receipt_date, cheque_no, bank, amount, imp,',
                  'insert into public.com_echeq_receipts(row_key, client_id, client_name, receipt_no, receipt_date, cheque_no, bank, amount, import_id, identified_by, identified_at, estado)
  select k, client_id, client_name, receipt_no, receipt_date, cheque_no, bank, amount, imp,');
  f := replace(f, 'case when client_id is not null then now() end
    from _ei where motivo is null', 'case when client_id is not null then now() end, estado
    from _ei where motivo is null');
  f := replace(f, '  insert into public.audit_log(actor_id, action, target_type, target_id, after)
  values (me, ''ECHEQ_IMPORTACION''',
                  '  -- el «Estado» informado por Cianbox se actualiza (solo el estado: nunca fechas, importes ni cliente)
  update public.com_echeq_receipts r set estado = e.estado from _ei e where e.existe and r.row_key = e.k and e.estado is not null and e.estado is distinct from r.estado;
  insert into public.audit_log(actor_id, action, target_type, target_id, after)
  values (me, ''ECHEQ_IMPORTACION''');
  if strpos(f, 'x.fila, nullif(btrim(x.estado)') = 0 or strpos(f, 'estado_actualizado') = 0 or strpos(f, 'update public.com_echeq_receipts r set estado') = 0
     or strpos(f, 'identified_at, estado)') = 0 or strpos(f, 'now() end, estado') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR com_echeq_import'; end if;
  execute f;
end $install$;

-- ── historial: también margen y CUIT aprobados ────────────────────────────────────────────────────────────────────────────
create or replace function public.com_echeq_history(p_offset int default 0, p_limit int default 25) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._com_require_session();
  if not public._com_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('fecha', a.at, 'accion', a.action, 'usuario', public._com_label(a.actor_id),
      'cliente', (select c.razon_social from public.com_clients c where a.target_type = 'com_client' and c.id::text = a.target_id), 'detalle', a.after, 'antes', a.before) order by a.at desc, a.id desc)
    from (select * from public.audit_log where action in ('ECHEQ_IMPORTACION', 'ECHEQ_SUSPENDIDA', 'ECHEQ_RESTABLECIDA', 'ECHEQ_CLIENTE_ASIGNADO', 'ECHEQ_MARGEN', 'ECHEQ_CUIT_APROBADO', 'ECHEQ_CUIT_QUITADO', 'ECHEQ_CUENTAS_VINCULADAS', 'ECHEQ_CUENTAS_DESVINCULADAS')
           order by at desc, id desc limit greatest(1, least(coalesce(p_limit, 25), 50)) offset greatest(0, coalesce(p_offset, 0))) a), '[]'::jsonb);
end $$;

commit;
