-- PRE-APROBACIONES E-CHEQ V1 (11/12/2026) · NO APLICADA · reversión: REVERTIR_20261211_preaprobaciones_echeq.sql
-- Subpestaña «Pre-aprobaciones» de Autorizaciones comerciales. Solo E-CHEQ. Sin pg_cron, sin Edge Functions, sin Realtime, sin Storage.
-- ESTADO (se calcula al consultar, fecha de Argentina; nada se guarda ni se actualiza solo):
--   último antecedente = el más reciente entre
--     · el último E-CHEQ RECIBIDO según Cianbox (fecha del RECIBO; importaciones acumulativas de «valores en cartera»), y
--     · la última autorización de E-CHEQ APROBADA en la app (com_requests: APROBADA / APROBADA_MOD, fecha efectiva decided_at;
--       se lee de la tabla existente, NO se copia).
--   SUSPENDIDO (Administración) manda sobre todo · APROBADO si el antecedente tiene 60 días corridos o menos (inclusive) · si no, CONSULTAR.
--   Consultar o USAR una pre-aprobación NO la renueva (los usos se registran aparte y nunca son antecedentes).
-- Permisos: Administrador General (_com_admin) consulta, importa, suspende/restablece, ve antecedentes e historial.
--           Comercial (com.request) y Despacho (com.track): buscan y consultan estado, último antecedente y vencimiento.
begin;

-- 1) antecedentes de Cianbox: UNA fila por cheque electrónico (recibo + banco + número). Nunca se borran por ausencia.
create table if not exists public.com_echeq_imports(
  id bigserial primary key, at timestamptz not null default now(), by_user uuid not null references public.profiles(id),
  file_name text, file_sha256 text, counts jsonb not null default '{}');
create table if not exists public.com_echeq_receipts(
  row_key text primary key,                                   -- RECIBO|BANCO|NÚMERO normalizados: reimportar no duplica
  client_id uuid references public.com_clients(id),           -- null = PENDIENTE DE IDENTIFICACIÓN (no se adivina el cliente)
  client_name text not null,                                  -- columna «Cliente» de Cianbox (NO el emisor del cheque)
  receipt_no text not null, receipt_date date not null,       -- fecha del RECIBO (no la de emisión ni la de cobro)
  cheque_no text, bank text, amount numeric(14, 2),
  import_id bigint not null references public.com_echeq_imports(id), created_at timestamptz not null default now(),
  identified_by uuid, identified_at timestamptz);
create index if not exists com_echeq_receipts_client on public.com_echeq_receipts(client_id, receipt_date desc) where client_id is not null;
create index if not exists com_echeq_receipts_pend on public.com_echeq_receipts(client_name) where client_id is null;
-- 2) identificación confirmada por Administración (nombre de Cianbox → cliente), para que la próxima importación lo reconozca
create table if not exists public.com_echeq_aliases(
  name_norm text primary key, client_id uuid not null references public.com_clients(id), by_user uuid not null, at timestamptz not null default now());
-- 3) suspensión expresa (la historia queda en audit_log)
create table if not exists public.com_echeq_suspensions(
  client_id uuid primary key references public.com_clients(id), suspended boolean not null, reason text, changed_by uuid not null, changed_at timestamptz not null default now());
-- 4) usos de la pre-aprobación (NO son antecedentes: no renuevan nada)
create table if not exists public.com_echeq_uses(
  id bigserial primary key, client_id uuid not null references public.com_clients(id), used_by uuid not null references public.profiles(id), used_at timestamptz not null default now(),
  order_ref text, terms jsonb not null, antecedent_date date not null, antecedent_origin text not null, valid_until date not null, op_id text unique);
create index if not exists com_echeq_uses_client on public.com_echeq_uses(client_id, used_at desc);
-- índices sobre tablas EXISTENTES (solo lectura de este módulo)
create index if not exists com_requests_echeq_aprob on public.com_requests(client_id, decided_at desc) where kind = 'ECHEQ' and status in ('APROBADA', 'APROBADA_MOD');
create index if not exists com_clients_norm_rs on public.com_clients(public._com_norm(razon_social));

alter table public.com_echeq_imports enable row level security; alter table public.com_echeq_receipts enable row level security;
alter table public.com_echeq_aliases enable row level security; alter table public.com_echeq_suspensions enable row level security;
alter table public.com_echeq_uses enable row level security;
revoke all on public.com_echeq_imports, public.com_echeq_receipts, public.com_echeq_aliases, public.com_echeq_suspensions, public.com_echeq_uses from public, anon, authenticated;

-- ── ESTADO de una lista de clientes (UNA consulta para toda la página; sin una consulta por cliente) ─────────────────────────────
create or replace function public._com_echeq_states(p_ids uuid[])
returns table(client_id uuid, cb_date date, ap_date date, ap_number text, ap_by uuid, last_date date, origin text, days int, valid_until date,
              status text, susp_reason text, susp_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, cb.dt, ap.dt, ap.number, ap.decided_by, l.last,
         case when l.last is null then null when cb.dt = ap.dt then 'AMBOS' when l.last = cb.dt then 'CIANBOX' else 'APP' end,
         t.d - l.last, l.last + 60,
         case when coalesce(s.suspended, false) then 'SUSPENDIDO' when l.last is not null and t.d - l.last <= 60 then 'APROBADO' else 'CONSULTAR' end,
         case when coalesce(s.suspended, false) then s.reason end, case when coalesce(s.suspended, false) then s.changed_at end
    from unnest(p_ids) i(id)
   cross join (select (now() at time zone 'America/Argentina/Mendoza')::date d) t
    left join lateral (select max(r.receipt_date) dt from public.com_echeq_receipts r where r.client_id = i.id) cb on true
    left join lateral (select (q.decided_at at time zone 'America/Argentina/Mendoza')::date dt, q.number, q.decided_by from public.com_requests q
                        where q.client_id = i.id and q.kind = 'ECHEQ' and q.status in ('APROBADA', 'APROBADA_MOD') and q.decided_at is not null
                        order by q.decided_at desc limit 1) ap on true
    left join public.com_echeq_suspensions s on s.client_id = i.id
   cross join lateral (select greatest(cb.dt, ap.dt) last) l
$$;
revoke all on function public._com_echeq_states(uuid[]) from public, anon, authenticated;

create or replace function public._com_echeq_can_view() returns boolean language sql stable security definer set search_path = '' as $$
  select public._com_admin() or public.user_has_perm(auth.uid(), 'com.request') or public.user_has_perm(auth.uid(), 'com.track') $$;
revoke all on function public._com_echeq_can_view() from public, anon, authenticated;

create or replace function public._com_echeq_item(c public.com_clients, s jsonb, adm boolean) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'erp_id', c.erp_id, 'razon_social', c.razon_social, 'nombre', c.nombre, 'cuit', c.cuit)
    || (s - 'client_id' - 'ap_by' - 'susp_reason' - 'susp_at')
    || jsonb_build_object('ap_by', case when s->>'ap_by' is not null then public._com_label((s->>'ap_by')::uuid) end)
    || case when adm then jsonb_build_object('susp_reason', s->'susp_reason', 'susp_at', s->'susp_at') else '{}'::jsonb end $$;
revoke all on function public._com_echeq_item(public.com_clients, jsonb, boolean) from public, anon, authenticated;

-- ── LISTADO paginado con búsqueda (nombre, código de cliente o CUIT) y filtro por estado ────────────────────────────────────────
create or replace function public.com_echeq_list(p_q text, p_filter text default 'TODOS', p_offset int default 0, p_limit int default 25)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q text := public._com_norm(p_q); d text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g'); raw text := btrim(coalesce(p_q, ''));
        f text := upper(coalesce(nullif(btrim(p_filter), ''), 'TODOS')); adm boolean; lim int := greatest(1, least(coalesce(p_limit, 25), 50)); off int := greatest(0, coalesce(p_offset, 0));
        ids uuid[]; r jsonb;
begin
  perform public._com_require_session();
  if not public._com_echeq_can_view() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if f not in ('TODOS', 'APROBADO', 'CONSULTAR', 'SUSPENDIDO') then raise exception 'BAD_FILTER' using errcode = '22023'; end if;
  adm := public._com_admin();
  select array_agg(c.id) into ids from public.com_clients c
   where c.status <> 'BAJA' and (raw = '' or c.erp_id = raw or (length(d) >= 3 and (c.doc_number like d || '%' or c.cuit like d || '%'))
         or (length(q) >= 2 and (c.search_text like q || '%' or c.search_text like '% ' || q || '%')));
  with st as (select c, to_jsonb(s) sj, s.last_date, c.razon_social from public._com_echeq_states(coalesce(ids, '{}')) s join public.com_clients c on c.id = s.client_id
               where f = 'TODOS' or s.status = f)
  select jsonb_build_object('total', (select count(*) from st), 'offset', off, 'limit', lim,
    'items', coalesce((select jsonb_agg(public._com_echeq_item(x.c, x.sj, adm) order by x.last_date is null, x.last_date desc, x.razon_social)
                         from (select * from st order by st.last_date is null, st.last_date desc, st.razon_social limit lim offset off) x), '[]'::jsonb),
    'pendientes', case when adm then (select count(distinct client_name) from public.com_echeq_receipts where client_id is null) end) into r;
  return r;
end $$;
revoke all on function public.com_echeq_list(text, text, int, int) from public, anon; grant execute on function public.com_echeq_list(text, text, int, int) to authenticated;

-- ── ESTADO de UN cliente (al elegirlo en una nueva solicitud de E-CHEQ) ─────────────────────────────────────────────────────────
create or replace function public.com_echeq_status(p_client uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.com_clients; s jsonb;
begin
  perform public._com_require_session();
  if not public._com_echeq_can_view() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into c from public.com_clients where id = p_client; if not found then raise exception 'CLIENT_NOT_FOUND' using errcode = 'P0002'; end if;
  select to_jsonb(x) into s from public._com_echeq_states(array[p_client]) x;
  return public._com_echeq_item(c, s, public._com_admin());
end $$;
revoke all on function public.com_echeq_status(uuid) from public, anon; grant execute on function public.com_echeq_status(uuid) to authenticated;

-- ── IMPORTACIÓN de «valores en cartera» (Excel procesado en el navegador; acá llegan SOLO los E-CHEQ, en UN lote) ─────────────────
-- p_confirm = false → VISTA PREVIA (no escribe nada) · true → guarda. Idempotente: misma fila = misma clave.
create or replace function public.com_echeq_import(p_file_name text, p_sha256 text, p_rows jsonb, p_meta jsonb, p_confirm boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); hoy date := (now() at time zone 'America/Argentina/Mendoza')::date; imp bigint; res jsonb;
begin
  perform public._com_require_session();
  if not public._com_admin() then raise exception 'FORBIDDEN: solo el Administrador General importa valores en cartera' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 20000 then raise exception 'BAD_ROWS' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('com-echeq-import', 0));   -- dos importaciones a la vez no se pisan
  create temp table if not exists _ei(k text, client_name text, name_norm text, receipt_no text, receipt_date date, cheque_no text, bank text, amount numeric, fila int, motivo text, client_id uuid, ident text, existe boolean, dup boolean) on commit drop;
  truncate _ei;
  insert into _ei(k, client_name, name_norm, receipt_no, receipt_date, cheque_no, bank, amount, fila, motivo)
  select upper(regexp_replace(btrim(x.receipt_no), '\s+', ' ', 'g')) || '|' || public._com_norm(x.bank) || '|' || btrim(coalesce(x.cheque_no, '')),
         btrim(x.client_name), public._com_norm(x.client_name), regexp_replace(btrim(x.receipt_no), '\s+', ' ', 'g'), x.receipt_date, nullif(btrim(x.cheque_no), ''), nullif(btrim(x.bank), ''), round(x.amount, 2), x.fila,
         case when coalesce(btrim(x.client_name), '') = '' then 'SIN_CLIENTE' when coalesce(btrim(x.receipt_no), '') = '' then 'SIN_RECIBO'
              when x.receipt_date is null then 'SIN_FECHA_RECIBO' when x.receipt_date > hoy then 'FECHA_FUTURA' when x.receipt_date < date '2000-01-01' then 'FECHA_INVALIDA' end
    from jsonb_to_recordset(p_rows) x(client_name text, receipt_no text, receipt_date date, cheque_no text, bank text, amount numeric, fila int);
  -- duplicados dentro del archivo (la primera aparición vale) y ya importados antes
  update _ei e set dup = true from (select ctid, row_number() over (partition by k order by fila) n from _ei where motivo is null) z where z.ctid = e.ctid and z.n > 1;
  update _ei e set existe = true where e.motivo is null and not coalesce(e.dup, false) and exists (select 1 from public.com_echeq_receipts r where r.row_key = e.k);
  -- identificación INEQUÍVOCA: nombre confirmado por Administración, o UN solo cliente (no dado de baja) con esa razón social. Nunca por el CUIT del emisor.
  update _ei e set client_id = a.client_id, ident = 'CONFIRMADO' from public.com_echeq_aliases a where e.motivo is null and a.name_norm = e.name_norm;
  update _ei e set client_id = m.id, ident = 'RAZON_SOCIAL' from (
      select n.name_norm, (array_agg(c.id))[1] id from (select distinct name_norm from _ei where motivo is null and client_id is null) n
        join public.com_clients c on public._com_norm(c.razon_social) = n.name_norm and c.status <> 'BAJA' group by n.name_norm having count(*) = 1) m
   where e.motivo is null and e.client_id is null and e.name_norm = m.name_norm;
  update _ei e set ident = case when (select count(*) from public.com_clients c where public._com_norm(c.razon_social) = e.name_norm and c.status <> 'BAJA') > 1 then 'AMBIGUO' else 'SIN_COINCIDENCIA' end
   where e.motivo is null and e.client_id is null;
  with v as (select * from _ei where motivo is null and not coalesce(dup, false)),
       nuevo as (select client_id, max(receipt_date) dt from v where client_id is not null and not coalesce(existe, false) group by client_id),
       prev as (select n.client_id, (select max(r.receipt_date) from public.com_echeq_receipts r where r.client_id = n.client_id) dt from nuevo n)
  select jsonb_build_object(
      'echeq_recibidos', (select count(*) from _ei),
      'validos', (select count(*) from _ei where motivo is null),
      'descartados', (select count(*) from _ei where motivo is not null),
      'descartes', coalesce((select jsonb_agg(jsonb_build_object('fila', fila, 'motivo', motivo) order by fila) from (select * from _ei where motivo is not null order by fila limit 50) z), '[]'::jsonb),
      'duplicados_archivo', (select count(*) from _ei where dup),
      'ya_importados', (select count(*) from v where existe),
      'a_guardar', (select count(*) from v where not coalesce(existe, false)),
      'clientes', (select count(distinct coalesce(client_id::text, 'N:' || name_norm)) from v),
      'clientes_identificados', (select count(distinct client_id) from v where client_id is not null),
      'nuevos_antecedentes', (select count(*) from nuevo n join prev p using (client_id) where p.dt is null),
      'antecedentes_actualizados', (select count(*) from nuevo n join prev p using (client_id) where p.dt is not null and n.dt > p.dt),
      'sin_cambio_fecha_anterior', (select count(*) from nuevo n join prev p using (client_id) where p.dt is not null and n.dt <= p.dt),
      'errores_identificacion', coalesce((select jsonb_agg(jsonb_build_object('cliente', client_name, 'motivo', ident, 'filas', nf) order by client_name)
                                            from (select min(client_name) client_name, ident, count(*) nf from v where client_id is null group by name_norm, ident) z), '[]'::jsonb)) into res;
  if not coalesce(p_confirm, false) then return res || jsonb_build_object('vista_previa', true); end if;
  insert into public.com_echeq_imports(by_user, file_name, file_sha256, counts) values (me, left(p_file_name, 200), left(p_sha256, 64), res || coalesce(p_meta, '{}'::jsonb)) returning id into imp;
  insert into public.com_echeq_receipts(row_key, client_id, client_name, receipt_no, receipt_date, cheque_no, bank, amount, import_id, identified_by, identified_at)
  select k, client_id, client_name, receipt_no, receipt_date, cheque_no, bank, amount, imp, case when client_id is not null then me end, case when client_id is not null then now() end
    from _ei where motivo is null and not coalesce(dup, false) and not coalesce(existe, false)
  on conflict (row_key) do nothing;
  -- una fila YA importada que estaba pendiente y ahora se identifica sin dudas: se completa (nunca se cambia un cliente ya asignado)
  update public.com_echeq_receipts r set client_id = e.client_id, identified_by = me, identified_at = now()
    from _ei e where e.existe and e.client_id is not null and r.row_key = e.k and r.client_id is null;
  insert into public.audit_log(actor_id, action, target_type, target_id, after)
  values (me, 'ECHEQ_IMPORTACION', 'com_echeq_import', imp::text, jsonb_build_object('archivo', p_file_name) || res - 'descartes' - 'errores_identificacion');
  return res || jsonb_build_object('vista_previa', false, 'import_id', imp);
end $$;
revoke all on function public.com_echeq_import(text, text, jsonb, jsonb, boolean) from public, anon; grant execute on function public.com_echeq_import(text, text, jsonb, jsonb, boolean) to authenticated;

-- ── Administración: suspender / restablecer ───────────────────────────────────────────────────────────────────────────────────
create or replace function public.com_echeq_suspend(p_client uuid, p_suspend boolean, p_reason text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); antes public.com_echeq_suspensions; why text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  perform public._com_require_session();
  if not public._com_admin() then raise exception 'FORBIDDEN: solo el Administrador General suspende o restablece' using errcode = '42501'; end if;
  if not exists (select 1 from public.com_clients where id = p_client) then raise exception 'CLIENT_NOT_FOUND' using errcode = 'P0002'; end if;
  if p_suspend and why is null then raise exception 'REASON_REQUIRED: indicá el motivo de la suspensión' using errcode = '23514'; end if;
  select * into antes from public.com_echeq_suspensions where client_id = p_client for update;
  if coalesce(antes.suspended, false) = coalesce(p_suspend, false) then return jsonb_build_object('ok', true, 'repeated', true); end if;
  insert into public.com_echeq_suspensions(client_id, suspended, reason, changed_by, changed_at) values (p_client, p_suspend, left(why, 300), me, now())
  on conflict (client_id) do update set suspended = excluded.suspended, reason = excluded.reason, changed_by = excluded.changed_by, changed_at = excluded.changed_at;
  insert into public.audit_log(actor_id, action, target_type, target_id, before, after)
  values (me, case when p_suspend then 'ECHEQ_SUSPENDIDA' else 'ECHEQ_RESTABLECIDA' end, 'com_client', p_client::text,
          case when antes.client_id is not null then jsonb_build_object('suspendida', antes.suspended, 'motivo', antes.reason) end, jsonb_build_object('suspendida', p_suspend, 'motivo', why));
  return jsonb_build_object('ok', true, 'repeated', false);
end $$;
revoke all on function public.com_echeq_suspend(uuid, boolean, text) from public, anon; grant execute on function public.com_echeq_suspend(uuid, boolean, text) to authenticated;

-- ── Administración: antecedentes de un cliente ────────────────────────────────────────────────────────────────────────────────
create or replace function public.com_echeq_client(p_client uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.com_clients; s jsonb;
begin
  perform public._com_require_session();
  if not public._com_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into c from public.com_clients where id = p_client; if not found then raise exception 'CLIENT_NOT_FOUND' using errcode = 'P0002'; end if;
  select to_jsonb(x) into s from public._com_echeq_states(array[p_client]) x;
  return public._com_echeq_item(c, s, true) || jsonb_build_object(
    'cianbox', coalesce((select jsonb_agg(jsonb_build_object('fecha', r.receipt_date, 'recibo', r.receipt_no, 'cheque', r.cheque_no, 'banco', r.bank, 'importe', r.amount, 'importado', i.at) order by r.receipt_date desc, r.receipt_no desc)
                           from (select * from public.com_echeq_receipts where client_id = p_client order by receipt_date desc, receipt_no desc limit 20) r join public.com_echeq_imports i on i.id = r.import_id), '[]'::jsonb),
    'autorizaciones', coalesce((select jsonb_agg(jsonb_build_object('numero', q.number, 'estado', q.status, 'fecha', q.decided_at, 'autorizo', public._com_label(q.decided_by), 'importe', coalesce(q.final_terms, q.current_terms)->'amount') order by q.decided_at desc)
                           from (select * from public.com_requests where client_id = p_client and kind = 'ECHEQ' and status in ('APROBADA', 'APROBADA_MOD') and decided_at is not null order by decided_at desc limit 10) q), '[]'::jsonb),
    'usos', coalesce((select jsonb_agg(jsonb_build_object('fecha', u.used_at, 'usuario', public._com_label(u.used_by), 'pedido', u.order_ref, 'importe', u.terms->'amount', 'vigente_hasta', u.valid_until) order by u.used_at desc)
                           from (select * from public.com_echeq_uses where client_id = p_client order by used_at desc limit 10) u), '[]'::jsonb),
    'suspensiones', coalesce((select jsonb_agg(jsonb_build_object('fecha', a.at, 'accion', a.action, 'usuario', public._com_label(a.actor_id), 'motivo', a.after->>'motivo') order by a.at desc)
                           from (select * from public.audit_log where target_type = 'com_client' and target_id = p_client::text and action in ('ECHEQ_SUSPENDIDA', 'ECHEQ_RESTABLECIDA') order by at desc limit 10) a), '[]'::jsonb));
end $$;
revoke all on function public.com_echeq_client(uuid) from public, anon; grant execute on function public.com_echeq_client(uuid) to authenticated;

-- ── Administración: pendientes de identificación y asignación ─────────────────────────────────────────────────────────────────
create or replace function public.com_echeq_pending() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._com_require_session();
  if not public._com_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('cliente', n, 'filas', k, 'ultima', u) order by u desc) from (
    select min(client_name) n, count(*) k, max(receipt_date) u from public.com_echeq_receipts where client_id is null group by public._com_norm(client_name) order by max(receipt_date) desc limit 100) z), '[]'::jsonb);
end $$;
revoke all on function public.com_echeq_pending() from public, anon; grant execute on function public.com_echeq_pending() to authenticated;

create or replace function public.com_echeq_assign(p_name text, p_client uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); nn text := public._com_norm(p_name); n int;
begin
  perform public._com_require_session();
  if not public._com_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if nn = '' then raise exception 'BAD_NAME' using errcode = '22023'; end if;
  if not exists (select 1 from public.com_clients where id = p_client and status <> 'BAJA') then raise exception 'CLIENT_NOT_FOUND' using errcode = 'P0002'; end if;
  insert into public.com_echeq_aliases(name_norm, client_id, by_user) values (nn, p_client, me)
  on conflict (name_norm) do update set client_id = excluded.client_id, by_user = excluded.by_user, at = now();
  update public.com_echeq_receipts set client_id = p_client, identified_by = me, identified_at = now() where client_id is null and public._com_norm(client_name) = nn;
  get diagnostics n = row_count;
  insert into public.audit_log(actor_id, action, target_type, target_id, after) values (me, 'ECHEQ_CLIENTE_ASIGNADO', 'com_client', p_client::text, jsonb_build_object('nombre_cianbox', p_name, 'filas', n));
  return jsonb_build_object('ok', true, 'filas', n);
end $$;
revoke all on function public.com_echeq_assign(text, uuid) from public, anon; grant execute on function public.com_echeq_assign(text, uuid) to authenticated;

-- ── Administración: historial de modificaciones (paginado) ────────────────────────────────────────────────────────────────────
create or replace function public.com_echeq_history(p_offset int default 0, p_limit int default 25) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._com_require_session();
  if not public._com_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('fecha', a.at, 'accion', a.action, 'usuario', public._com_label(a.actor_id),
      'cliente', (select c.razon_social from public.com_clients c where a.target_type = 'com_client' and c.id::text = a.target_id), 'detalle', a.after) order by a.at desc, a.id desc)
    from (select * from public.audit_log where action in ('ECHEQ_IMPORTACION', 'ECHEQ_SUSPENDIDA', 'ECHEQ_RESTABLECIDA', 'ECHEQ_CLIENTE_ASIGNADO')
           order by at desc, id desc limit greatest(1, least(coalesce(p_limit, 25), 50)) offset greatest(0, coalesce(p_offset, 0))) a), '[]'::jsonb);
end $$;
revoke all on function public.com_echeq_history(int, int) from public, anon; grant execute on function public.com_echeq_history(int, int) to authenticated;

-- ── USO de la pre-aprobación (Comercial): evita pedir otra autorización SOLO por la revisión periódica de 60 días ─────────────
-- Se validan en el servidor: sesión, permiso, cliente ACTIVO, pre-aprobación VIGENTE ahora y los MISMOS términos de E-CHEQ que una
-- solicitud (_com_terms: importe, vencimiento dentro del plazo configurado, CUIT del emisor). No renueva el vencimiento.
create or replace function public.com_echeq_use(p_client uuid, p_order_ref text, p_terms jsonb, p_op_id text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c public.com_clients; s record; t jsonb; u public.com_echeq_uses;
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
  if s.status <> 'APROBADO' then raise exception 'PREAPROBACION_NO_VIGENTE: % · enviá la solicitud de autorización', case when s.status = 'SUSPENDIDO' then 'pre-aprobación SUSPENDIDA por Administración' else 'sin antecedente en los últimos 60 días' end using errcode = '23514'; end if;
  t := public._com_terms('ECHEQ', p_terms, c, (now() at time zone 'America/Argentina/Mendoza')::date);
  insert into public.com_echeq_uses(client_id, used_by, order_ref, terms, antecedent_date, antecedent_origin, valid_until, op_id)
  values (p_client, me, left(nullif(btrim(p_order_ref), ''), 60), t, s.last_date, s.origin, s.valid_until, p_op_id) returning * into u;
  return jsonb_build_object('id', u.id, 'valid_until', u.valid_until, 'antecedent_date', u.antecedent_date, 'terms', t, 'repeated', false);
end $$;
revoke all on function public.com_echeq_use(uuid, text, jsonb, text) from public, anon; grant execute on function public.com_echeq_use(uuid, text, jsonb, text) to authenticated;

commit;
