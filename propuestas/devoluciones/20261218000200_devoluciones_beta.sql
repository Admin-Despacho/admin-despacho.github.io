-- DEVOLUCIONES (BETA) V2 · 18/12/2026 · NO APLICADA · se puede volver a aplicar (idempotente) y la reversión conserva los registros
-- Mercadería que vuelve y devoluciones por falla, con firma y trazabilidad completa.
--   · NO ENTREGADO (pedido completo): el transportista firma; Depósito / Despacho controla producto por producto y firma.
--   · ENTREGA PARCIAL: el transportista carga por código lo que vuelve; firman el cliente y el transportista; Devoluciones Montecaseros controla y firma.
--   · DEVOLUCIÓN POR FALLA (solapa «Devoluciones», botón +): cliente y productos de los datos precargados; firman cliente y transportista;
--     Devoluciones Montecaseros controla y firma.
--   · Correos: constancia de retiro y «Devolución aceptada» al cliente; diferencias a TODOS los Administradores generales activos.
-- BETA APAGADA: dev_settings.enabled = false. Con la beta apagada ninguna función registra nada (DEV_DISABLED) y la app no muestra nada.
-- Datos precargados: el informe de pedidos (con renglones por producto) que Despacho ya carga en el constructor alimenta el detalle de
-- cada pedido, el catálogo de productos y la lista de clientes (dev_import_lines). Sin cambios en set_stop_outcome ni en el circuito actual.
-- Rol nuevo: DEVOLUCIONES_MONTECASEROS. Permisos nuevos: dev.register, dev.receive, dev.control, dev.view_all, dev.manage.
-- Reversión: REVERSION_DEVOLUCIONES_BETA.sql

-- ---------- permisos y rol ----------
insert into public.permissions(code) values ('dev.register'), ('dev.receive'), ('dev.control'), ('dev.view_all'), ('dev.manage') on conflict do nothing;
insert into public.roles(code, name) values ('DEVOLUCIONES_MONTECASEROS', 'Devoluciones Montecaseros') on conflict (code) do nothing;
insert into public.role_permissions(role_code, permission_code) values
  ('TRANSPORTISTA', 'dev.register'), ('TRANSPORTISTA_INTERNO', 'dev.register'),
  ('OPERARIO_DEPOSITO', 'dev.receive'), ('SUPERVISOR_DESPACHO', 'dev.receive'),
  ('DEVOLUCIONES_MONTECASEROS', 'dev.control'),
  ('ADMIN', 'dev.receive'), ('ADMIN', 'dev.control'), ('ADMIN', 'dev.view_all'), ('ADMIN', 'dev.manage')
on conflict do nothing;
do $mp$ begin
  if to_regclass('public.module_permissions') is not null then
    insert into public.module_permissions(module, permission_code) values ('MIS_HOJAS', 'dev.register'), ('DESPACHO', 'dev.receive') on conflict do nothing;
  end if;
end $mp$;

-- ---------- tablas ----------
create table if not exists public.dev_settings (
  id text primary key default 'DEFAULT' check (id = 'DEFAULT'),
  enabled boolean not null default false,
  updated_by uuid references public.profiles(id), updated_at timestamptz
);
insert into public.dev_settings(id) values ('DEFAULT') on conflict (id) do nothing;

-- catálogo de productos (del informe de pedidos)
create table if not exists public.dev_products (
  code text primary key check (length(code) between 1 and 80),
  description text not null, brand text, category text,
  updated_at timestamptz not null default now()
);
-- detalle de cada pedido (del informe de pedidos). order_key = número sin ceros a la izquierda
create table if not exists public.dev_order_lines (
  order_key text not null, n int not null, order_no text not null, client text, code text not null, description text not null, qty numeric(14,3) not null check (qty > 0),
  imported_at timestamptz not null default now(), import_id uuid,
  primary key (order_key, n)
);
create index if not exists dev_order_lines_client_idx on public.dev_order_lines (lower(client));
create table if not exists public.dev_imports (
  id uuid primary key, file_name text, by_user uuid references public.profiles(id), started_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  orders int not null default 0, lines int not null default 0, products int not null default 0
);

create sequence if not exists public.dev_case_seq;
create table if not exists public.dev_cases (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  kind text not null check (kind in ('NO_ENTREGADO', 'PARCIAL', 'FALLA')),
  destino text not null check (destino in ('DEPOSITO', 'MONTECASEROS')),
  status text not null default 'EN_CAMINO' check (status in ('EN_CAMINO', 'RECIBIDO', 'RECIBIDO_DIF', 'ACEPTADA', 'ACEPTADA_DIF')),
  route_id uuid references public.routes(id), stop_id uuid references public.route_stops(id), route_number text,
  order_numbers text[] not null default '{}', client_name text not null, client_key text, client_email text,
  motivo text, obs text, bultos int check (bultos >= 0), sin_detalle boolean not null default false,
  rec_bultos int, rec_ok boolean, rec_obs text,
  created_by uuid not null references public.profiles(id), created_at timestamptz not null default now(), location jsonb,
  closed_by uuid references public.profiles(id), closed_at timestamptz,
  version int not null default 1
);
create unique index if not exists dev_cases_stop_kind on public.dev_cases (stop_id, kind) where stop_id is not null;
create index if not exists dev_cases_open on public.dev_cases (destino, status);
create index if not exists dev_cases_creator on public.dev_cases (created_by, created_at desc);
create table if not exists public.dev_case_items (
  case_id uuid not null references public.dev_cases(id), n int not null,
  code text not null, description text not null, qty numeric(14,3) not null check (qty >= 0),
  motivo text, detalle text, extra boolean not null default false,
  manual boolean not null default false,   -- cargado a mano por el transportista (pedido sin detalle en el informe y código fuera del catálogo)
  rec_qty numeric(14,3), resultado text,
  primary key (case_id, n)
);
alter table public.dev_case_items add column if not exists order_no text;   -- V2: pedido al que pertenece cada producto (paradas con varios pedidos)
alter table public.dev_cases add column if not exists sin_detalle_orders text[] not null default '{}';   -- V2: pedidos de la parada SIN detalle en el informe
-- V2 · destinatarios de COPIA OCULTA de la constancia y de «Devolución aceptada» (solo Administradores generales los administran)
create table if not exists public.dev_bcc (
  id uuid primary key default gen_random_uuid(), email text not null, enabled boolean not null default true,
  created_by uuid references public.profiles(id), created_at timestamptz not null default now(), updated_by uuid references public.profiles(id), updated_at timestamptz
);
create unique index if not exists dev_bcc_email on public.dev_bcc (lower(email));
create table if not exists public.dev_signatures (
  id uuid primary key default gen_random_uuid(), case_id uuid not null references public.dev_cases(id),
  role text not null check (role in ('CLIENTE', 'TRANSPORTISTA', 'DEPOSITO', 'CONTROL')),
  signer_name text not null, signer_doc text, statement text not null, png bytea not null, sha256 text not null,
  location jsonb, user_id uuid references public.profiles(id), at timestamptz not null default now()
);
create index if not exists dev_signatures_case on public.dev_signatures (case_id);
create table if not exists public.dev_events (
  id bigserial primary key, case_id uuid not null references public.dev_cases(id), at timestamptz not null default now(),
  actor uuid references public.profiles(id), kind text not null, detail jsonb
);
create index if not exists dev_events_case on public.dev_events (case_id, id);
create table if not exists public.dev_ops (op_id text primary key, case_id uuid not null references public.dev_cases(id), at timestamptz not null default now());
create table if not exists public.dev_email_jobs (
  id uuid primary key default gen_random_uuid(), case_id uuid not null references public.dev_cases(id),
  kind text not null check (kind in ('CONSTANCIA', 'ACEPTADA', 'DIFERENCIA')), recipient text not null, payload jsonb not null,
  idempotency_key text not null unique,
  status text not null default 'QUEUED' check (status in ('QUEUED', 'SENT', 'ERROR', 'SKIPPED')),
  queued_at timestamptz not null default now(), sent_at timestamptz, provider_id text, error text, retry_count int not null default 0
);
alter table public.dev_email_jobs add column if not exists copia boolean not null default false;   -- V2: copia oculta (un envío propio por destinatario)
create index if not exists dev_email_jobs_pending on public.dev_email_jobs (status) where status in ('QUEUED', 'ERROR');

-- todo se accede por funciones (sin lectura directa de tablas)
alter table public.dev_settings enable row level security; alter table public.dev_products enable row level security;
alter table public.dev_order_lines enable row level security; alter table public.dev_imports enable row level security;
alter table public.dev_cases enable row level security; alter table public.dev_case_items enable row level security;
alter table public.dev_signatures enable row level security; alter table public.dev_events enable row level security;
alter table public.dev_ops enable row level security; alter table public.dev_email_jobs enable row level security; alter table public.dev_bcc enable row level security;
revoke all on public.dev_settings, public.dev_products, public.dev_order_lines, public.dev_imports, public.dev_cases, public.dev_case_items,
  public.dev_signatures, public.dev_events, public.dev_ops, public.dev_email_jobs, public.dev_bcc from anon, authenticated;
revoke all on sequence public.dev_case_seq from anon, authenticated;

-- firmas y movimientos: inalterables (ni siquiera el dueño de la base los cambia sin desactivar el disparador a propósito)
create or replace function public._dev_immutable() returns trigger language plpgsql as $$
begin raise exception 'DEV_INMUTABLE: las firmas y los movimientos de devoluciones no se modifican ni se borran' using errcode = '42501'; end $$;
drop trigger if exists dev_signatures_immutable on public.dev_signatures;
create trigger dev_signatures_immutable before update or delete on public.dev_signatures for each row execute function public._dev_immutable();
drop trigger if exists dev_events_immutable on public.dev_events;
create trigger dev_events_immutable before update or delete on public.dev_events for each row execute function public._dev_immutable();

-- ---------- auxiliares ----------
create or replace function public._dev_on() returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce((select enabled from public.dev_settings where id = 'DEFAULT'), false) then
    raise exception 'DEV_DISABLED: Devoluciones (beta) está apagada' using errcode = '42501'; end if;
end $$;
create or replace function public._dev_key(p text) returns text language sql immutable as $$ select nullif(ltrim(regexp_replace(coalesce(p, ''), '\s', '', 'g'), '0'), '') $$;
create or replace function public._dev_name(p uuid) returns text language sql stable security definer set search_path = public as $$ select full_name from public.profiles where id = p $$;
create or replace function public._dev_ev(p_case uuid, p_kind text, p_detail jsonb) returns void language sql security definer set search_path = public as $$
  insert into public.dev_events(case_id, actor, kind, detail) values (p_case, auth.uid(), p_kind, p_detail) $$;
-- firma: PNG en base64, hasta 400 KB, con huella SHA-256
create or replace function public._dev_sign(p_case uuid, p_role text, p_sig jsonb, p_statement text, p_location jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare b bytea; v_id uuid;
begin
  if p_sig is null or coalesce(trim(p_sig->>'png_b64'), '') = '' then raise exception 'SIGNATURE_REQUIRED: falta la firma (%)', p_role using errcode = '23514'; end if;
  if coalesce(trim(p_sig->>'name'), '') = '' then raise exception 'SIGNER_REQUIRED: falta el nombre de quien firma (%)', p_role using errcode = '23514'; end if;
  begin b := decode(p_sig->>'png_b64', 'base64'); exception when others then raise exception 'BAD_SIGNATURE' using errcode = '22023'; end;
  if length(b) < 100 or length(b) > 409600 or substring(b from 1 for 8) <> '\x89504e470d0a1a0a'::bytea then raise exception 'BAD_SIGNATURE: la firma tiene que ser una imagen PNG de hasta 400 KB' using errcode = '22023'; end if;
  insert into public.dev_signatures(case_id, role, signer_name, signer_doc, statement, png, sha256, location, user_id)
  values (p_case, p_role, left(trim(p_sig->>'name'), 120), nullif(left(regexp_replace(coalesce(p_sig->>'doc', ''), '[^0-9A-Za-z\-\.]', '', 'g'), 20), ''), p_statement, b,
          encode(sha256(b), 'hex'), p_location, auth.uid())
  returning dev_signatures.id into v_id;
  perform public._dev_ev(p_case, 'FIRMA', jsonb_build_object('rol', p_role, 'nombre', left(trim(p_sig->>'name'), 120), 'sha256', encode(sha256(b), 'hex')));
  return v_id;
end $$;
-- quién ve un caso
create or replace function public._dev_can_see(c public.dev_cases) returns boolean language sql stable security definer set search_path = public as $$
  select c.created_by = auth.uid() or public.auth_has_perm('dev.view_all')
      or (c.destino = 'DEPOSITO' and public.auth_has_perm('dev.receive'))
      or (c.destino = 'MONTECASEROS' and public.auth_has_perm('dev.control')) $$;
-- comprobantes (facturas) de los pedidos, si el índice de pedidos existe y los tiene
create or replace function public._dev_invoices(p_orders text[]) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if to_regclass('public.noc_order_invoices') is null or coalesce(array_length(p_orders, 1), 0) = 0 then return '[]'::jsonb; end if;
  execute $q$select coalesce(jsonb_agg(distinct x), '[]') from (select unnest(invoices) x from public.noc_order_invoices i
           where i.order_number = any($1) and i.import_id = (select max(import_id) from public.noc_order_invoices j where j.order_number = i.order_number)) z$q$
    into v using (select array_agg(public._dev_key(o)) from unnest(p_orders) o);
  return coalesce(v, '[]'::jsonb);
exception when others then return '[]'::jsonb;
end $$;
-- resumen del caso para correos (sin DNI, sin firma, sin ubicación: misma regla que los correos al cliente de las entregas)
create or replace function public._dev_payload(p_case uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('number', c.number, 'kind', c.kind, 'status', c.status, 'client', c.client_name, 'orders', to_jsonb(c.order_numbers),
    'route', c.route_number, 'driver', public._dev_name(c.created_by), 'created_at', c.created_at, 'closed_at', c.closed_at,
    'bultos', c.bultos, 'rec_bultos', c.rec_bultos, 'rec_ok', c.rec_ok, 'motivo', c.motivo, 'obs', c.rec_obs,
    'invoices', public._dev_invoices(c.order_numbers),
    'items', coalesce((select jsonb_agg(jsonb_build_object('order', i.order_no, 'code', i.code, 'description', i.description, 'qty', i.qty, 'motivo', i.motivo, 'detalle', i.detalle, 'manual', i.manual,
                                  'rec', i.rec_qty, 'resultado', i.resultado) order by i.n) from public.dev_case_items i where i.case_id = c.id), '[]'),
    'firmas', coalesce((select jsonb_agg(jsonb_build_object('rol', s.role, 'nombre', s.signer_name, 'at', s.at) order by s.at) from public.dev_signatures s where s.case_id = c.id), '[]'))
  from public.dev_cases c where c.id = p_case $$;
create or replace function public._dev_mail(p_case uuid, p_kind text, p_to text, p_extra jsonb default '{}'::jsonb) returns void language plpgsql security definer set search_path = public as $$
declare t text := lower(trim(coalesce(p_to, ''))); pl jsonb; b record; ok text := '^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$';
begin
  if t = '' then return; end if;
  pl := public._dev_payload(p_case) || coalesce(p_extra, '{}'::jsonb);
  insert into public.dev_email_jobs(case_id, kind, recipient, payload, idempotency_key, status, error)
  values (p_case, p_kind, t, pl, p_case || '|' || p_kind || '|' || t,
          case when t ~ ok and t !~ '\.invalid$' then 'QUEUED' else 'SKIPPED' end, case when t ~ ok and t !~ '\.invalid$' then null else 'Dirección inválida: no se envía' end)
  on conflict (idempotency_key) do nothing;
  perform public._dev_ev(p_case, 'CORREO', jsonb_build_object('tipo', p_kind, 'para', t));
  -- copia oculta: constancia y «Devolución aceptada». El transporte de correo admite UN destinatario por envío, así que cada copia es
  -- un envío propio dirigido SOLO a ese destinatario: el cliente nunca ve estas direcciones (ni ellos la de los demás).
  if p_kind in ('CONSTANCIA', 'ACEPTADA') then
    for b in select lower(trim(email)) e from public.dev_bcc where enabled and lower(trim(email)) <> t order by 1 loop
      insert into public.dev_email_jobs(case_id, kind, recipient, payload, idempotency_key, status, error, copia)
      values (p_case, p_kind, b.e, pl || jsonb_build_object('copia_de', t), p_case || '|' || p_kind || '|copia|' || b.e,
              case when b.e ~ ok and b.e !~ '\.invalid$' then 'QUEUED' else 'SKIPPED' end, case when b.e ~ ok and b.e !~ '\.invalid$' then null else 'Dirección inválida: no se envía' end, true)
      on conflict (idempotency_key) do nothing;
    end loop;
  end if;
end $$;
create or replace function public._dev_mail_admins(p_case uuid, p_diff jsonb) returns void language plpgsql security definer set search_path = public as $$
declare a record;
begin
  for a in select email from public.profiles where role = 'ADMIN' and status = 'ACTIVO' and coalesce(trim(email), '') <> '' loop
    perform public._dev_mail(p_case, 'DIFERENCIA', a.email, jsonb_build_object('diff', p_diff));
  end loop;
end $$;
create or replace function public._dev_notify(p_perm text, p_title text, p_body text) returns void language plpgsql security definer set search_path = public as $$
declare u record;
begin
  for u in select p.id from public.profiles p where p.status = 'ACTIVO' and public.user_has_perm(p.id, p_perm)
             and (p_perm <> 'dev.receive' or p.role <> 'ADMIN') and (p_perm <> 'dev.control' or p.role <> 'ADMIN') loop
    insert into public.notifications(user_id, type, title, body) values (u.id, 'DEVOLUCION', p_title, left(p_body, 900));
  end loop;
end $$;

-- ---------- configuración ----------
create or replace function public._dev_admin() returns boolean language sql stable security definer set search_path = public as $$
  select public.auth_has_perm('dev.manage') and exists (select 1 from public.profiles where id = auth.uid() and role = 'ADMIN' and status = 'ACTIVO') $$;
-- V2 · copia oculta: solo Administradores generales
create or replace function public.dev_bcc_save(p_id uuid, p_email text, p_enabled boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare e text := lower(trim(coalesce(p_email, '')));
begin
  if not public._dev_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if e !~ '^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$' then raise exception 'BAD_EMAIL: el correo no es válido' using errcode = '22023'; end if;
  if exists (select 1 from public.dev_bcc where lower(email) = e and id is distinct from p_id) then raise exception 'DUPLICATE: ese correo ya está en la lista' using errcode = '23505'; end if;
  if p_id is null then insert into public.dev_bcc(email, enabled, created_by) values (e, coalesce(p_enabled, true), auth.uid());
  else update public.dev_bcc set email = e, enabled = coalesce(p_enabled, enabled), updated_by = auth.uid(), updated_at = now() where id = p_id;
    if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if; end if;
  insert into public.audit_log(actor_id, action, target_type, target_id, after) values (auth.uid(), 'DEV_BCC_SAVE', 'dev_bcc', coalesce(p_id::text, e), jsonb_build_object('email', e, 'enabled', coalesce(p_enabled, true)));
  return public.dev_config();
end $$;
create or replace function public.dev_bcc_delete(p_id uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare e text;
begin
  if not public._dev_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  delete from public.dev_bcc where id = p_id returning email into e; if e is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  insert into public.audit_log(actor_id, action, target_type, target_id, before) values (auth.uid(), 'DEV_BCC_DELETE', 'dev_bcc', p_id::text, jsonb_build_object('email', e));
  return public.dev_config();
end $$;
create or replace function public.dev_config() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.dev_settings; i public.dev_imports;
begin
  if auth.uid() is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into s from public.dev_settings where id = 'DEFAULT';
  select * into i from public.dev_imports order by updated_at desc limit 1;
  return jsonb_build_object('enabled', s.enabled, 'updated_at', s.updated_at, 'updated_by', public._dev_name(s.updated_by),
    'can', jsonb_build_object('register', public.auth_has_perm('dev.register'), 'receive', public.auth_has_perm('dev.receive'), 'control', public.auth_has_perm('dev.control'),
                              'view_all', public.auth_has_perm('dev.view_all'), 'manage', public.auth_has_perm('dev.manage'), 'import', public.auth_has_perm('routes.create') or public.auth_has_perm('dev.manage')),
    'import', case when i.id is null then null else jsonb_build_object('file', i.file_name, 'at', i.updated_at, 'by', public._dev_name(i.by_user), 'orders', i.orders, 'lines', i.lines) end,
    'products', (select count(*) from public.dev_products),
    'bcc', case when public._dev_admin() then coalesce((select jsonb_agg(jsonb_build_object('id', id, 'email', email, 'enabled', enabled) order by lower(email)) from public.dev_bcc), '[]') else null end, 'motivos', jsonb_build_array('Falla de fábrica', 'Llegó dañado', 'El cliente no lo pidió', 'Sobrante / mal armado', 'Otro'));
end $$;
create or replace function public.dev_set_enabled(p_enabled boolean) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.auth_has_perm('dev.manage') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  update public.dev_settings set enabled = coalesce(p_enabled, false), updated_by = auth.uid(), updated_at = now() where id = 'DEFAULT';
  insert into public.audit_log(actor_id, action, target_type, target_id, after) values (auth.uid(), 'DEV_BETA_' || case when p_enabled then 'ON' else 'OFF' end, 'dev_settings', 'DEFAULT', jsonb_build_object('enabled', p_enabled));
  return public.dev_config();
end $$;

-- ---------- datos precargados (informe de pedidos del constructor) ----------
-- p_orders: [{id, client, lines:[{code, description, quantity}]}] · se reemplazan los renglones de cada pedido recibido
create or replace function public.dev_import_lines(p_import uuid, p_file text, p_orders jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare o jsonb; l jsonb; k text; n int; q numeric; c text; d text; t_orders int := 0; t_lines int := 0; t_prod int := 0;
begin
  if not (public.auth_has_perm('routes.create') or public.auth_has_perm('dev.manage')) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not coalesce((select enabled from public.dev_settings where id = 'DEFAULT'), false) then return jsonb_build_object('skipped', 'DEV_DISABLED'); end if;
  if p_import is null or jsonb_typeof(p_orders) is distinct from 'array' or jsonb_array_length(p_orders) > 1000 then raise exception 'BAD_INPUT' using errcode = '22023'; end if;
  for o in select value from jsonb_array_elements(p_orders) loop
    k := public._dev_key(o->>'id'); if k is null or jsonb_typeof(o->'lines') is distinct from 'array' then continue; end if;
    delete from public.dev_order_lines where order_key = k; n := 0;
    for l in select value from jsonb_array_elements(o->'lines') loop
      c := upper(left(trim(coalesce(l->>'code', '')), 80)); d := left(trim(coalesce(l->>'description', '')), 300);
      if c = '' or d = '' or c ~* '^(env[ií]o|descuento)' or d ~* '^\s*:' then continue; end if;
      begin q := replace(trim(coalesce(l->>'quantity', '')), ',', '.')::numeric; exception when others then q := null; end;
      if q is null or q <= 0 then continue; end if;
      n := n + 1;
      insert into public.dev_order_lines(order_key, n, order_no, client, code, description, qty, import_id)
      values (k, n, left(trim(o->>'id'), 30), nullif(left(trim(coalesce(o->>'client', '')), 200), ''), c, d, q, p_import);
      insert into public.dev_products(code, description) values (c, d)
      on conflict (code) do update set description = excluded.description, updated_at = now() where public.dev_products.description is distinct from excluded.description;
      if found then t_prod := t_prod + 1; end if;
    end loop;
    t_orders := t_orders + 1; t_lines := t_lines + n;
  end loop;
  insert into public.dev_imports(id, file_name, by_user, orders, lines, products) values (p_import, left(p_file, 200), auth.uid(), t_orders, t_lines, t_prod)
  on conflict (id) do update set orders = public.dev_imports.orders + excluded.orders, lines = public.dev_imports.lines + excluded.lines,
    products = public.dev_imports.products + excluded.products, updated_at = now();
  return jsonb_build_object('orders', t_orders, 'lines', t_lines, 'products', t_prod);
end $$;
-- catálogo completo para el celular del transportista (búsqueda sin conexión): productos y clientes
create or replace function public.dev_catalog() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public._dev_on();
  if not (public.auth_has_perm('dev.register') or public.auth_has_perm('dev.receive') or public.auth_has_perm('dev.control')) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'products', coalesce((select jsonb_agg(jsonb_build_array(code, description) order by code) from public.dev_products), '[]'),
    'clients', coalesce((select jsonb_agg(jsonb_build_array(x, public._client_email_for(null, x)) order by x) from (select distinct client x from public.dev_order_lines where client is not null) z), '[]'),
    'at', now());
end $$;
create or replace function public.dev_client_email(p_client text) returns text language plpgsql stable security definer set search_path = public as $$
begin
  perform public._dev_on();
  if not public.auth_has_perm('dev.register') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return public._client_email_for(null, p_client);
end $$;
-- detalle del pedido de una parada (transportista de esa hoja, Depósito o Administración)
create or replace function public.dev_stop_lines(p_stop uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare st public.route_stops; r public.routes;
begin
  perform public._dev_on();
  select * into st from public.route_stops where id = p_stop; if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if not (public.auth_has_perm('dev.receive') or public.auth_has_perm('dev.view_all')) then
    if not public.auth_has_perm('dev.register') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
    r := public._my_route(st.route_id);
  end if;
  -- V2: el detalle se busca POR PEDIDO (una parada puede agrupar varios; uno con detalle no tapa a otro sin detalle)
  return jsonb_build_object(
    'orders', coalesce((select jsonb_agg(jsonb_build_object('order', o, 'detail', exists (select 1 from public.dev_order_lines l where l.order_key = public._dev_key(o))) order by ord)
                        from unnest(st.order_numbers) with ordinality u(o, ord) where public._dev_key(o) is not null), '[]'),
    'email', coalesce(nullif(trim(st.customer_email), ''), public._client_email_for(st.client_key, st.client_name)),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('order', l.order_no, 'code', l.code, 'description', l.description, 'qty', l.qty) order by l.order_key, l.n)
      from public.dev_order_lines l where l.order_key in (select public._dev_key(x) from unnest(st.order_numbers) x)), '[]'));
end $$;

-- ---------- registro del transportista ----------
-- p: { kind, op_id, stop_id?, client?, email?, motivo?, obs?, bultos?, completo?, items:[{code, qty, motivo, detalle}], location?,
--      firma_cliente:{name, doc, png_b64}, firma_transportista:{name, png_b64} }
create or replace function public.dev_register(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare k text := p->>'kind'; op text := nullif(trim(coalesce(p->>'op_id', '')), ''); st public.route_stops; r public.routes; c public.dev_cases;
  it jsonb; v_n int := 0; q numeric; cd text; ds text; mot text; email text; cli text; ex uuid; man boolean; ord text; oks text[] := '{}'; have text[] := '{}'; miss text[] := '{}'; extra_n int := 0;
  motivos text[] := array['Falla de fábrica', 'Llegó dañado', 'El cliente no lo pidió', 'Sobrante / mal armado', 'Otro'];
begin
  if op is null then raise exception 'OP_REQUIRED' using errcode = '22023'; end if;
  select case_id into ex from public.dev_ops where op_id = op;
  if found then return jsonb_build_object('id', ex, 'number', (select number from public.dev_cases where id = ex), 'repeated', true); end if;
  perform public._dev_on();
  if not public.auth_has_perm('dev.register') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if k not in ('NO_ENTREGADO', 'PARCIAL', 'FALLA') then raise exception 'BAD_KIND' using errcode = '22023'; end if;
  if k in ('NO_ENTREGADO', 'PARCIAL') then
    select * into st from public.route_stops where id = (p->>'stop_id')::uuid; if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
    r := public._my_route(st.route_id);
    if coalesce(st.stop_type, 'PEDIDO') <> 'PEDIDO' then raise exception 'NOT_A_DELIVERY: solo entregas a clientes' using errcode = '22023'; end if;
    if st.outcome is distinct from (case k when 'NO_ENTREGADO' then 'NO_ENTREGADO' else 'ENTREGA_PARCIAL' end) then
      raise exception 'OUTCOME_MISMATCH: primero se registra el resultado de la parada' using errcode = '22023'; end if;
    if exists (select 1 from public.dev_cases where stop_id = st.id and kind = k) then raise exception 'ALREADY_REGISTERED: esta parada ya tiene su devolución' using errcode = '23505'; end if;
    cli := st.client_name; email := lower(nullif(trim(coalesce(p->>'email', '')), ''));
  else
    select l.client into cli from public.dev_order_lines l where lower(l.client) = lower(trim(coalesce(p->>'client', ''))) limit 1;
    if cli is null then
      raise exception 'BAD_CLIENT: elegí el cliente de la lista precargada' using errcode = '22023'; end if;
    email := lower(nullif(trim(coalesce(p->>'email', '')), ''));
  end if;
  -- V2: el correo del cliente es OBLIGATORIO cuando el cliente entrega mercadería (parcial y falla). Queda en la operación; el padrón no se toca.
  if k <> 'NO_ENTREGADO' and email is null then raise exception 'EMAIL_REQUIRED: falta el correo del cliente' using errcode = '23514'; end if;
  if email is not null and email !~ '^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$' then raise exception 'BAD_EMAIL: el correo del cliente no es válido' using errcode = '22023'; end if;
  if k = 'NO_ENTREGADO' then
    if coalesce((p->>'completo')::boolean, false) is not true then raise exception 'NOT_COMPLETE: si no vuelve completo es ENTREGA PARCIAL' using errcode = '23514'; end if;
    if coalesce((p->>'bultos')::int, -1) < 0 then raise exception 'BULTOS_REQUIRED' using errcode = '23514'; end if;
  end if;
  insert into public.dev_cases(number, kind, destino, route_id, stop_id, route_number, order_numbers, client_name, client_key, client_email, motivo, obs, bultos, created_by, location)
  values ('DEV-' || lpad(nextval('public.dev_case_seq')::text, 6, '0'), k, case when k = 'NO_ENTREGADO' then 'DEPOSITO' else 'MONTECASEROS' end,
          st.route_id, st.id, r.number, coalesce(st.order_numbers, '{}'), cli, st.client_key, email,
          left(nullif(trim(coalesce(p->>'motivo', st.outcome_reason, '')), ''), 300), left(nullif(trim(coalesce(p->>'obs', '')), ''), 500),
          case when k = 'NO_ENTREGADO' then (p->>'bultos')::int else null end, auth.uid(), p->'location')
  returning * into c;
  -- productos. V2: el detalle se decide POR PEDIDO. Pedidos con detalle en el informe → sus renglones (NO ENTREGADO) o lo que el transportista
  -- informa de ellos (PARCIAL). Pedidos SIN detalle → el transportista ingresa a mano lo que vuelve de cada uno (catálogo, o código y descripción;
  -- código opcional «S/C»), marcado «cargado a mano». Lo que se registra es una foto: si después aparece el detalle, no se reescribe.
  if k <> 'FALLA' then
    select coalesce(array_agg(distinct public._dev_key(o)), '{}') into oks from unnest(st.order_numbers) o where public._dev_key(o) is not null;
    select coalesce(array_agg(o), '{}') into have from unnest(oks) o where exists (select 1 from public.dev_order_lines l where l.order_key = o);
    select coalesce(array_agg(o), '{}') into miss from unnest(oks) o where not (o = any(have));
  end if;
  if jsonb_typeof(coalesce(p->'items', '[]')) <> 'array' or jsonb_array_length(coalesce(p->'items', '[]')) > 200 then raise exception 'TOO_MANY_ITEMS' using errcode = '22023'; end if;
  if k = 'NO_ENTREGADO' then
    insert into public.dev_case_items(case_id, n, code, description, qty, order_no)
    select c.id, row_number() over (order by l.order_key, l.n), l.code, l.description, l.qty, l.order_no
      from public.dev_order_lines l where l.order_key = any(have);
    get diagnostics v_n = row_count;
  end if;
  for it in select value from jsonb_array_elements(coalesce(p->'items', '[]')) loop
    cd := upper(left(trim(coalesce(it->>'code', '')), 80)); mot := trim(coalesce(it->>'motivo', '')); man := false; ds := null;
    ord := case when k = 'FALLA' then null when cardinality(oks) = 1 then oks[1] else public._dev_key(it->>'order') end;
    if k <> 'FALLA' and (ord is null or not (ord = any(oks))) then raise exception 'ORDER_REQUIRED: indicá a qué pedido de la parada pertenece %', coalesce(nullif(cd, ''), it->>'description') using errcode = '22023'; end if;
    -- NO ENTREGADO de un pedido CON detalle: vale el informe; lo que haya informado el transportista queda solo en la trazabilidad
    if k = 'NO_ENTREGADO' and ord = any(have) then extra_n := extra_n + 1; continue; end if;
    begin q := (it->>'qty')::numeric; exception when others then q := null; end;
    if q is null or q <= 0 or q > 100000 then raise exception 'BAD_QTY: cantidad inválida en %', coalesce(nullif(cd, ''), it->>'description') using errcode = '22023'; end if;
    if k <> 'NO_ENTREGADO' and not (mot = any(motivos)) then raise exception 'MOTIVO_REQUIRED: elegí el motivo de %', cd using errcode = '23514'; end if;
    if k = 'PARCIAL' and cd <> '' and ord = any(have) then select l.description into ds from public.dev_order_lines l where l.code = cd and l.order_key = ord limit 1; end if;
    if ds is null and cd <> '' then select description into ds from public.dev_products where code = cd; end if;
    if ds is null then
      if k = 'FALLA' or ord = any(have) then raise exception 'BAD_CODE: el código % no está en el catálogo precargado', cd using errcode = '22023'; end if;
      ds := left(nullif(trim(coalesce(it->>'description', '')), ''), 300);
      if ds is null then raise exception 'DESCRIPCION_REQUIRED: el código % no está en el catálogo: escribí la descripción del producto', coalesce(nullif(cd, ''), '(sin código)') using errcode = '23514'; end if;
      if cd = '' then cd := 'S/C'; end if; man := true;
    end if;
    if k = 'FALLA' and coalesce(trim(it->>'detalle'), '') = '' then raise exception 'DETALLE_REQUIRED: indicá qué falla tiene %', cd using errcode = '23514'; end if;
    if exists (select 1 from public.dev_case_items x where x.case_id = c.id and public._dev_key(x.order_no) is not distinct from ord
               and (case when cd = 'S/C' then x.code = 'S/C' and lower(x.description) = lower(ds) else x.code = cd end)) then
      raise exception 'DUPLICATED_ITEM: % ya está cargado%', case when cd = 'S/C' then ds else cd end, coalesce(' en el pedido ' || ord, '') using errcode = '23505'; end if;
    v_n := v_n + 1;
    insert into public.dev_case_items(case_id, n, code, description, qty, motivo, detalle, extra, manual, order_no)
    values (c.id, v_n, cd, ds, q, nullif(mot, ''), left(nullif(trim(coalesce(it->>'detalle', '')), ''), 300),
            k = 'PARCIAL' and ord = any(have) and not exists (select 1 from public.dev_order_lines l where l.code = cd and l.order_key = ord), man,
            (select o from unnest(st.order_numbers) o where public._dev_key(o) = ord limit 1));
  end loop;
  if cardinality(miss) > 0 then update public.dev_cases set sin_detalle = true, sin_detalle_orders = miss where id = c.id; end if;
  if extra_n > 0 then perform public._dev_ev(c.id, 'INFORMADO_TRANSPORTISTA', jsonb_build_object('nota', 'El transportista también cargó productos de pedidos que tienen detalle en el informe: se usa el informe', 'items', p->'items')); end if;
  perform public._dev_ev(c.id, 'REGISTRADA', jsonb_build_object('tipo', k, 'hoja', r.number, 'pedidos', to_jsonb(c.order_numbers), 'cliente', cli,
    'items', (select jsonb_agg(jsonb_build_array(code, qty) order by n) from public.dev_case_items where case_id = c.id), 'bultos', c.bultos, 'motivo', c.motivo, 'correo', email, 'sin_detalle', to_jsonb(miss)));
  -- firmas
  if k <> 'NO_ENTREGADO' then
    perform public._dev_sign(c.id, 'CLIENTE', p->'firma_cliente', case k when 'PARCIAL' then 'Recibí el resto del pedido y devuelvo lo detallado' else 'Entrego la mercadería detallada por falla' end, p->'location');
  end if;
  perform public._dev_sign(c.id, 'TRANSPORTISTA', jsonb_build_object('name', public._dev_name(auth.uid()), 'png_b64', p->'firma_transportista'->>'png_b64'),
    case k when 'NO_ENTREGADO' then 'Retengo el pedido completo' || coalesce(' (' || c.bultos || ' bultos)', '') || ' y lo devuelvo al depósito' else 'Retiré la mercadería detallada' end, p->'location');
  insert into public.dev_ops(op_id, case_id) values (op, c.id);
  -- avisos
  if k = 'NO_ENTREGADO' then
    perform public._dev_notify('dev.receive', 'Pedido a recibir · ' || array_to_string(c.order_numbers, ', '), cli || ' · ' || coalesce(c.motivo, '') || ' · ' || public._dev_name(auth.uid()));
  else
    perform public._dev_notify('dev.control', 'Devolución a controlar · ' || c.number, cli || ' · ' || case k when 'PARCIAL' then 'entrega parcial' else 'falla' end || ' · ' || public._dev_name(auth.uid()));
    perform public._dev_mail(c.id, 'CONSTANCIA', email);
  end if;
  return jsonb_build_object('id', c.id, 'number', c.number);
end $$;

-- ---------- listados ----------
create or replace function public.dev_list(p_view text, p_limit int default 100) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public._dev_on();
  if p_view = 'MIAS' and not public.auth_has_perm('dev.register') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_view = 'DEPOSITO' and not (public.auth_has_perm('dev.receive') or public.auth_has_perm('dev.view_all')) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_view = 'MONTECASEROS' and not (public.auth_has_perm('dev.control') or public.auth_has_perm('dev.view_all')) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_view = 'TODAS' and not public.auth_has_perm('dev.view_all') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_view not in ('MIAS', 'DEPOSITO', 'MONTECASEROS', 'TODAS') then raise exception 'BAD_VIEW' using errcode = '22023'; end if;
  return coalesce((select jsonb_agg(x order by (x->>'open')::boolean desc, x->>'created_at' desc) from (
    select jsonb_build_object('id', c.id, 'number', c.number, 'kind', c.kind, 'destino', c.destino, 'status', c.status, 'open', c.status = 'EN_CAMINO', 'version', c.version,
      'route_number', c.route_number, 'orders', to_jsonb(c.order_numbers), 'client', c.client_name, 'email', c.client_email, 'motivo', c.motivo, 'obs', c.obs,
      'bultos', c.bultos, 'rec_bultos', c.rec_bultos, 'rec_ok', c.rec_ok, 'rec_obs', c.rec_obs, 'sin_detalle', c.sin_detalle,
      'driver', public._dev_name(c.created_by), 'created_at', c.created_at, 'closed_by', public._dev_name(c.closed_by), 'closed_at', c.closed_at,
      'sin_detalle_orders', to_jsonb(c.sin_detalle_orders),
      'items', coalesce((select jsonb_agg(jsonb_build_object('n', i.n, 'order', i.order_no, 'code', i.code, 'description', i.description, 'qty', i.qty, 'motivo', i.motivo, 'detalle', i.detalle,
                         'extra', i.extra, 'manual', i.manual, 'rec', i.rec_qty, 'resultado', i.resultado) order by i.n) from public.dev_case_items i where i.case_id = c.id), '[]'),
      'firmas', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'rol', s.role, 'nombre', s.signer_name, 'doc', s.signer_doc, 'texto', s.statement, 'sha256', s.sha256,
                          'location', s.location, 'at', s.at) order by s.at) from public.dev_signatures s where s.case_id = c.id), '[]'),
      'eventos', coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'quien', coalesce(public._dev_name(e.actor), 'Sistema'), 'kind', e.kind, 'detail', e.detail) order by e.id)
                          from public.dev_events e where e.case_id = c.id), '[]'),
      'correos', case when public.auth_has_perm('dev.view_all') then coalesce((select jsonb_agg(jsonb_build_object('kind', j.kind, 'copia', j.copia, 'to', j.recipient, 'status', j.status, 'error', j.error, 'at', coalesce(j.sent_at, j.queued_at)) order by j.queued_at)
                          from public.dev_email_jobs j where j.case_id = c.id), '[]') else null end) x, c.created_at
    from public.dev_cases c
    where case p_view when 'MIAS' then c.created_by = auth.uid() when 'DEPOSITO' then c.destino = 'DEPOSITO' when 'MONTECASEROS' then c.destino = 'MONTECASEROS' else true end
    order by (c.status = 'EN_CAMINO') desc, c.created_at desc limit greatest(1, least(coalesce(p_limit, 100), 300))) z), '[]');
end $$;
create or replace function public.dev_signature_png(p_sig uuid) returns text language plpgsql stable security definer set search_path = public as $$
declare s public.dev_signatures; c public.dev_cases;
begin
  perform public._dev_on();
  select * into s from public.dev_signatures where id = p_sig; if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  select * into c from public.dev_cases where id = s.case_id;
  if not public._dev_can_see(c) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return translate(encode(s.png, 'base64'), E'\n', '');
end $$;

-- ---------- recepción en depósito (NO ENTREGADO) ----------
-- p: { op_id, items:[{n, rec}], bultos, ok, obs, firma:{png_b64}, location }
create or replace function public.dev_receive(p_case uuid, p_version int, p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.dev_cases; it record; v numeric; dif jsonb := '[]'; op text := nullif(trim(coalesce(p->>'op_id', '')), ''); b int; ok boolean;
begin
  if op is not null and exists (select 1 from public.dev_ops where op_id = op) then return jsonb_build_object('id', p_case, 'repeated', true); end if;
  perform public._dev_on();
  if not public.auth_has_perm('dev.receive') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into c from public.dev_cases where id = p_case for update; if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if c.destino <> 'DEPOSITO' then raise exception 'WRONG_DESTINATION' using errcode = '22023'; end if;
  if c.status <> 'EN_CAMINO' then raise exception 'ALREADY_CLOSED: ya fue recibido' using errcode = '23505'; end if;
  if c.version is distinct from p_version then raise exception 'VERSION_CONFLICT' using errcode = '40001'; end if;
  b := (p->>'bultos')::int; ok := coalesce((p->>'ok')::boolean, false);
  if b is null or b < 0 then raise exception 'BULTOS_REQUIRED' using errcode = '23514'; end if;
  for it in select * from public.dev_case_items where case_id = c.id order by n loop
    select (x->>'rec')::numeric into v from jsonb_array_elements(coalesce(p->'items', '[]')) x where (x->>'n')::int = it.n;
    if v is null or v < 0 then raise exception 'REC_REQUIRED: indicá la cantidad recibida de %', it.code using errcode = '23514'; end if;
    update public.dev_case_items set rec_qty = v where case_id = c.id and n = it.n;
    if v <> it.qty then dif := dif || jsonb_build_array(jsonb_build_array(it.code || ' · ' || it.description, it.qty, v, v - it.qty)); end if;
  end loop;
  if c.bultos is not null and b <> c.bultos then dif := dif || jsonb_build_array(jsonb_build_array('Bultos', c.bultos, b, b - c.bultos)); end if;
  if not ok then dif := dif || jsonb_build_array(jsonb_build_array('Estado', 'Cerrado y en buen estado', 'Con daños', null)); end if;
  if jsonb_array_length(dif) > 0 and coalesce(trim(p->>'obs'), '') = '' then raise exception 'OBS_REQUIRED: hay diferencias, escribí una observación' using errcode = '23514'; end if;
  update public.dev_cases set rec_bultos = b, rec_ok = ok, rec_obs = left(nullif(trim(coalesce(p->>'obs', '')), ''), 500),
    status = case when jsonb_array_length(dif) > 0 then 'RECIBIDO_DIF' else 'RECIBIDO' end, closed_by = auth.uid(), closed_at = now(), version = version + 1
   where id = c.id returning * into c;
  perform public._dev_sign(c.id, 'DEPOSITO', jsonb_build_object('name', public._dev_name(auth.uid()), 'png_b64', p->'firma'->>'png_b64'),
    'Recibí ' || b || ' bultos' || case when ok then ', cerrado y en buen estado' else ', con daños' end, p->'location');
  perform public._dev_ev(c.id, 'RECIBIDA_DEPOSITO', jsonb_build_object('bultos', b, 'ok', ok, 'obs', c.rec_obs, 'diferencias', dif));
  if jsonb_array_length(dif) > 0 then perform public._dev_mail_admins(c.id, dif); end if;
  if op is not null then insert into public.dev_ops(op_id, case_id) values (op, c.id); end if;
  return jsonb_build_object('id', c.id, 'status', c.status, 'diferencias', dif);
end $$;

-- ---------- control en Devoluciones Montecaseros (PARCIAL y FALLA) ----------
-- p: { op_id, items:[{n, rec, resultado}], obs, firma:{png_b64}, location }
create or replace function public.dev_control(p_case uuid, p_version int, p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.dev_cases; it record; v numeric; res text; dif jsonb := '[]'; op text := nullif(trim(coalesce(p->>'op_id', '')), '');
  resultados text[] := array['Falla confirmada', 'Sin falla (vuelve a stock)', 'Dañado / no reutilizable', 'Rechazo sin falla (vuelve a stock)', 'Faltante'];
begin
  if op is not null and exists (select 1 from public.dev_ops where op_id = op) then return jsonb_build_object('id', p_case, 'repeated', true); end if;
  perform public._dev_on();
  if not public.auth_has_perm('dev.control') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into c from public.dev_cases where id = p_case for update; if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if c.destino <> 'MONTECASEROS' then raise exception 'WRONG_DESTINATION' using errcode = '22023'; end if;
  if c.status <> 'EN_CAMINO' then raise exception 'ALREADY_CLOSED: ya fue controlada' using errcode = '23505'; end if;
  if c.version is distinct from p_version then raise exception 'VERSION_CONFLICT' using errcode = '40001'; end if;
  for it in select * from public.dev_case_items where case_id = c.id order by n loop
    select (x->>'rec')::numeric, x->>'resultado' into v, res from jsonb_array_elements(coalesce(p->'items', '[]')) x where (x->>'n')::int = it.n;
    if v is null or v < 0 then raise exception 'REC_REQUIRED: indicá la cantidad recibida de %', it.code using errcode = '23514'; end if;
    if not (coalesce(res, '') = any(resultados)) then raise exception 'RESULTADO_REQUIRED: elegí el resultado de %', it.code using errcode = '23514'; end if;
    update public.dev_case_items set rec_qty = v, resultado = res where case_id = c.id and n = it.n;
    if v <> it.qty then dif := dif || jsonb_build_array(jsonb_build_array(it.code || ' · ' || it.description, it.qty, v, v - it.qty)); end if;
  end loop;
  if jsonb_array_length(dif) > 0 and coalesce(trim(p->>'obs'), '') = '' then raise exception 'OBS_REQUIRED: hay diferencias, escribí una observación' using errcode = '23514'; end if;
  update public.dev_cases set rec_obs = left(nullif(trim(coalesce(p->>'obs', '')), ''), 500), status = case when jsonb_array_length(dif) > 0 then 'ACEPTADA_DIF' else 'ACEPTADA' end,
    closed_by = auth.uid(), closed_at = now(), version = version + 1 where id = c.id returning * into c;
  perform public._dev_sign(c.id, 'CONTROL', jsonb_build_object('name', public._dev_name(auth.uid()), 'png_b64', p->'firma'->>'png_b64'), 'Controlé y confirmo la devolución', p->'location');
  perform public._dev_ev(c.id, 'CONTROLADA', jsonb_build_object('obs', c.rec_obs, 'diferencias', dif));
  if jsonb_array_length(dif) > 0 then perform public._dev_mail_admins(c.id, dif); end if;
  perform public._dev_mail(c.id, 'ACEPTADA', c.client_email);
  if op is not null then insert into public.dev_ops(op_id, case_id) values (op, c.id); end if;
  return jsonb_build_object('id', c.id, 'status', c.status, 'diferencias', dif);
end $$;

-- ---------- envío: la cola de correos de devoluciones viaja con la acción «send_customer_queued» de internal-approvals ----------
-- Si la optimización del cron está instalada (_okd_mail_pending), se amplía para que también vea esta cola. Respaldo exacto para la reversión.
create table if not exists public.dev_backup (k text primary key, def text not null, md5 text not null, at timestamptz not null default now());
alter table public.dev_backup enable row level security; revoke all on public.dev_backup from anon, authenticated;
do $p$
declare f text; needle text := 'return exists (select 1 from public.customer_email_jobs where status::text = ''QUEUED'' or (status::text = ''ERROR'' and retry_count < 10));';
begin
  if to_regprocedure('public._okd_mail_pending(text)') is null then return; end if;
  f := pg_get_functiondef('public._okd_mail_pending(text)'::regprocedure);
  if strpos(f, 'dev_email_jobs') > 0 then return; end if;
  if strpos(f, needle) = 0 then raise exception 'BASE_CAMBIADA: _okd_mail_pending no tiene la rama de clientes esperada. No se modificó nada.'; end if;
  insert into public.dev_backup(k, def, md5) values ('public._okd_mail_pending(text)', f, md5(f)) on conflict (k) do update set def = excluded.def, md5 = excluded.md5, at = now();
  execute replace(f, needle, 'return exists (select 1 from public.customer_email_jobs where status::text = ''QUEUED'' or (status::text = ''ERROR'' and retry_count < 10))'
    || ' or exists (select 1 from public.dev_email_jobs where status = ''QUEUED'' or (status = ''ERROR'' and retry_count < 10));');
  if strpos(pg_get_functiondef('public._okd_mail_pending(text)'::regprocedure), 'dev_email_jobs') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR _okd_mail_pending'; end if;
end $p$;

-- ---------- permisos de ejecución ----------
revoke all on function public._dev_immutable(), public._dev_on(), public._dev_key(text), public._dev_name(uuid), public._dev_ev(uuid, text, jsonb),
  public._dev_sign(uuid, text, jsonb, text, jsonb), public._dev_can_see(public.dev_cases), public._dev_payload(uuid), public._dev_mail(uuid, text, text, jsonb),
  public._dev_mail_admins(uuid, jsonb), public._dev_notify(text, text, text), public._dev_invoices(text[]), public._dev_admin() from public, anon, authenticated;
revoke all on function public.dev_config(), public.dev_set_enabled(boolean), public.dev_import_lines(uuid, text, jsonb), public.dev_catalog(), public.dev_client_email(text),
  public.dev_stop_lines(uuid), public.dev_register(jsonb), public.dev_list(text, int), public.dev_signature_png(uuid), public.dev_receive(uuid, int, jsonb),
  public.dev_control(uuid, int, jsonb), public.dev_bcc_save(uuid, text, boolean), public.dev_bcc_delete(uuid) from public, anon;
grant execute on function public.dev_config(), public.dev_set_enabled(boolean), public.dev_import_lines(uuid, text, jsonb), public.dev_catalog(), public.dev_client_email(text),
  public.dev_stop_lines(uuid), public.dev_register(jsonb), public.dev_list(text, int), public.dev_signature_png(uuid), public.dev_receive(uuid, int, jsonb),
  public.dev_control(uuid, int, jsonb), public.dev_bcc_save(uuid, text, boolean), public.dev_bcc_delete(uuid) to authenticated;
grant select, update on public.dev_email_jobs to service_role;
grant select on public.profiles to service_role;
