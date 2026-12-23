-- RECIBOS DIGITALES (Recibo X) · 23/12/2026 · NO APLICADA · idempotente · la reversión conserva registros y adjuntos
-- Entrega de dinero con control de Tesorería:
--   · El autor (permiso rec.create) carga el recibo: partes (cliente o colaborador), concepto, UNA moneda (ARS o USD), medios de pago con
--     importes en CENTAVOS (enteros: sin redondeos), factura opcional, comprobantes adjuntos (almacenamiento PRIVADO) y firmas opcionales.
--   · El número (Recibo X · 0000001) lo asigna el SERVIDOR al enviarlo (secuencia única, correlativa). Los borradores no consumen números.
--   · Tesorería (permiso rec.treasury + usuario configurado en rec_settings.treasurer_id) APRUEBA, DEVUELVE (motivo) o RECHAZA (motivo).
--     Resuelven el tesorero configurado y, en su reemplazo, Administración General (queda registrado quién y en qué carácter: resolved_as).
--     No alcanza con tener el permiso ni con abrir otra pestaña.
--   · Devuelto → el autor corrige y reenvía con el MISMO número y una versión nueva. Cada versión, firma y transición queda inalterable.
--   · Firmas: una por rol y versión; una firma ya usada (misma huella) no se acepta de nuevo. Sin firmas el recibo se marca «SIN FIRMAS»
--     y no es constancia válida (rec_settings.require_signatures: OBLIGATORIAS por defecto, decisión del 23/12; se puede cambiar en Panel General).
--   · Aprobado: el PDF definitivo (generado en el navegador con el logo y el formato del talonario) se registra UNA vez; si hay correo,
--     se encola UN envío (rec_email_jobs, clave única) que manda el cron existente de «internal-approvals» (sin cron ni función nueva).
--   · Alarma: con el circuito existente (com_alarms, sheet_key = 'RECIBO') suena SOLO para el tesorero; no escala, no pasa por la
--     revisión comercial ni por Maxi, y se cancela al resolverse.
--   · Sin asientos, cobranzas ni movimientos en otros módulos.
-- INTERRUPTOR: rec_settings.enabled = false (apagado). Apagado → ninguna función registra nada (REC_DISABLED) y la app no muestra nada.
-- Reversión: REVERTIR_20261223000100_recibos_digitales.sql
set local lock_timeout = '5s';

-- ---------- permisos ----------
insert into public.permissions(code) values ('rec.create'), ('rec.treasury') on conflict do nothing;
insert into public.role_permissions(role_code, permission_code) values ('COMERCIAL', 'rec.create'), ('ENCARGADO_COMERCIAL', 'rec.create'), ('ADMIN', 'rec.create')
on conflict do nothing;
do $mp$ begin
  if to_regclass('public.module_permissions') is not null then
    insert into public.module_permissions(module, permission_code) values ('COMERCIAL', 'rec.create'), ('COMERCIAL', 'rec.treasury') on conflict do nothing;
  end if;
end $mp$;

-- ---------- tablas ----------
create table if not exists public.rec_settings (
  id text primary key default 'DEFAULT' check (id = 'DEFAULT'),
  enabled boolean not null default false,
  treasurer_id uuid references public.profiles(id),
  require_signatures boolean not null default true,    -- 23/12: firmas obligatorias (decisión del negocio)
  updated_by uuid references public.profiles(id), updated_at timestamptz
);
insert into public.rec_settings(id) values ('DEFAULT') on conflict (id) do nothing;

create sequence if not exists public.rec_number_seq;
create table if not exists public.rec_receipts (
  id uuid primary key,                                   -- lo genera el navegador (vincula los adjuntos subidos antes del envío)
  number bigint not null unique,
  status text not null check (status in ('PENDIENTE', 'DEVUELTO', 'APROBADO', 'RECHAZADO')),
  version int not null default 1 check (version >= 1),
  author_id uuid not null references public.profiles(id),
  branch text not null,
  currency text not null check (currency in ('ARS', 'USD')),
  total_cents bigint not null check (total_cents > 0),
  data jsonb not null,                                   -- datos de la versión vigente (la historia completa está en rec_versions)
  email text,                                            -- correo del destinatario (opcional; no cambia el padrón)
  signed boolean not null default false,                 -- la versión vigente tiene las DOS firmas
  created_at timestamptz not null default now(), submitted_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  resolved_by uuid references public.profiles(id), resolved_at timestamptz, resolution_reason text,
  pdf_path text, pdf_sha256 text, pdf_at timestamptz, pdf_by uuid references public.profiles(id)
);
-- en qué carácter se resolvió: TESORERIA (tesorero configurado) o ADMINISTRACION (Administración General en reemplazo)
alter table public.rec_receipts add column if not exists resolved_as text check (resolved_as in ('TESORERIA', 'ADMINISTRACION'));
create index if not exists rec_receipts_author on public.rec_receipts (author_id, submitted_at desc);
create index if not exists rec_receipts_status on public.rec_receipts (status, submitted_at desc);
create table if not exists public.rec_versions (
  receipt_id uuid not null references public.rec_receipts(id), version int not null,
  data jsonb not null, currency text not null, total_cents bigint not null, email text, signed boolean not null,
  created_by uuid not null references public.profiles(id), created_at timestamptz not null default now(),
  primary key (receipt_id, version)
);
create table if not exists public.rec_signatures (
  id uuid primary key default gen_random_uuid(), receipt_id uuid not null references public.rec_receipts(id), version int not null,
  role text not null check (role in ('ENTREGA', 'RECIBE')), signer_name text not null, png bytea not null, sha256 text not null,
  user_id uuid references public.profiles(id), at timestamptz not null default now(),
  unique (receipt_id, version, role)
);
create unique index if not exists rec_signatures_unique_png on public.rec_signatures (receipt_id, sha256);   -- una firma no se reutiliza
create table if not exists public.rec_events (
  id bigserial primary key, receipt_id uuid not null references public.rec_receipts(id), version int, at timestamptz not null default now(),
  actor uuid references public.profiles(id), kind text not null, detail jsonb
);
create index if not exists rec_events_receipt on public.rec_events (receipt_id, id);
create table if not exists public.rec_ops (op_id text primary key check (length(op_id) between 8 and 120), receipt_id uuid not null, actor uuid, result jsonb not null, at timestamptz not null default now());
create table if not exists public.rec_email_jobs (
  id uuid primary key default gen_random_uuid(), receipt_id uuid not null references public.rec_receipts(id), recipient text not null,
  idempotency_key text not null unique,
  status text not null default 'ESPERA_PDF' check (status in ('ESPERA_PDF', 'QUEUED', 'SENT', 'ERROR', 'SKIPPED')),
  queued_at timestamptz not null default now(), sent_at timestamptz, provider_id text, error text, retry_count int not null default 0
);
create index if not exists rec_email_jobs_pending on public.rec_email_jobs (status) where status in ('QUEUED', 'ERROR');

-- todo se accede por funciones (sin lectura directa de tablas)
alter table public.rec_settings enable row level security; alter table public.rec_receipts enable row level security;
alter table public.rec_versions enable row level security; alter table public.rec_signatures enable row level security;
alter table public.rec_events enable row level security; alter table public.rec_ops enable row level security; alter table public.rec_email_jobs enable row level security;
revoke all on public.rec_settings, public.rec_receipts, public.rec_versions, public.rec_signatures, public.rec_events, public.rec_ops, public.rec_email_jobs from anon, authenticated;
revoke all on sequence public.rec_number_seq from anon, authenticated;

-- historia inalterable: versiones, firmas, movimientos y operaciones
create or replace function public._rec_immutable() returns trigger language plpgsql as $$
begin raise exception 'REC_INMUTABLE: el historial de recibos no se modifica ni se borra' using errcode = '42501'; end $$;
do $tr$ declare t text; begin
  foreach t in array array['rec_versions', 'rec_signatures', 'rec_events', 'rec_ops'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_immutable', t);
    execute format('create trigger %I before update or delete on public.%I for each row execute function public._rec_immutable()', t || '_immutable', t);
  end loop;
end $tr$;
-- un recibo cerrado (aprobado o rechazado) no cambia: solo se registra UNA vez su PDF definitivo; ningún recibo se borra
create or replace function public._rec_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'REC_INMUTABLE: los recibos no se borran' using errcode = '42501'; end if;
  if old.status in ('APROBADO', 'RECHAZADO') then
    if old.pdf_path is null and new.pdf_path is not null and old.status = 'APROBADO'
       and (to_jsonb(new) - array['pdf_path', 'pdf_sha256', 'pdf_at', 'pdf_by', 'updated_at']) = (to_jsonb(old) - array['pdf_path', 'pdf_sha256', 'pdf_at', 'pdf_by', 'updated_at']) then return new; end if;
    raise exception 'REC_CERRADO: el recibo % está % y no se modifica', old.number, old.status using errcode = '42501';
  end if;
  if new.number is distinct from old.number or new.author_id is distinct from old.author_id or new.id is distinct from old.id then
    raise exception 'REC_INMUTABLE: número y autor no cambian' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists rec_receipts_guard on public.rec_receipts;
create trigger rec_receipts_guard before update or delete on public.rec_receipts for each row execute function public._rec_guard();

-- ---------- auxiliares ----------
create or replace function public._rec_on() returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce((select enabled from public.rec_settings where id = 'DEFAULT'), false) then
    raise exception 'REC_DISABLED: Recibos digitales está apagado' using errcode = '42501'; end if;
end $$;
create or replace function public._rec_me() returns public.profiles language plpgsql stable security definer set search_path = public as $$
declare me public.profiles := public._com_active();
begin
  if me.id is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return me;
end $$;
create or replace function public._rec_name(p uuid) returns text language sql stable security definer set search_path = public as $$ select full_name from public.profiles where id = p $$;
create or replace function public._rec_fmt(n bigint) returns text language sql immutable as $$ select lpad(n::text, 7, '0') $$;
create or replace function public._rec_admin() returns boolean language sql stable security definer set search_path = public as $$ select coalesce(public._com_admin(), false) $$;
-- tesorero configurado: usuario ACTIVO con el permiso rec.treasury. Si falta algo, dice QUÉ falta (nunca se asigna por nombre ni por correo)
create or replace function public._rec_treasurer_problem() returns text language sql stable security definer set search_path = public as $$
  select case
    when s.treasurer_id is null then 'Falta elegir el usuario de Tesorería en Panel General → Recibos digitales.'
    when p.id is null then 'El usuario de Tesorería configurado no existe.'
    when p.status <> 'ACTIVO' then 'El usuario de Tesorería configurado (' || p.full_name || ') no está ACTIVO.'
    when not public.user_has_perm(p.id, 'rec.treasury') then 'El usuario de Tesorería configurado (' || p.full_name || ') no tiene el permiso «rec.treasury».'
  end
  from public.rec_settings s left join public.profiles p on p.id = s.treasurer_id where s.id = 'DEFAULT' $$;
create or replace function public._rec_treasurer() returns uuid language plpgsql stable security definer set search_path = public as $$
declare pr text := public._rec_treasurer_problem();
begin
  if pr is not null then raise exception 'REC_TESORERIA_SIN_CONFIGURAR: %', pr using errcode = '42501'; end if;
  return (select treasurer_id from public.rec_settings where id = 'DEFAULT');
end $$;
create or replace function public._rec_is_treasurer(p_user uuid) returns boolean language sql stable security definer set search_path = public as $$
  select p_user is not null and public._rec_treasurer_problem() is null and (select treasurer_id from public.rec_settings where id = 'DEFAULT') = p_user $$;
-- quién RESUELVE: el tesorero configurado o Administración General (en reemplazo). Siempre la persona de la sesión.
create or replace function public._rec_can_resolve(p_user uuid) returns boolean language sql stable security definer set search_path = public as $$
  select p_user = auth.uid() and (public._rec_is_treasurer(p_user) or public._rec_admin()) $$;
create or replace function public._rec_can_see(r public.rec_receipts) returns boolean language sql stable security definer set search_path = public as $$
  select r.author_id = auth.uid() or public._rec_is_treasurer(auth.uid()) or public._rec_admin() $$;
create or replace function public._rec_ev(p_id uuid, p_version int, p_kind text, p_detail jsonb) returns void language sql security definer set search_path = public as $$
  insert into public.rec_events(receipt_id, version, actor, kind, detail) values (p_id, p_version, auth.uid(), p_kind, p_detail) $$;
create or replace function public._rec_notify(p_user uuid, p_title text, p_body text) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null then return; end if;
  insert into public.notifications(user_id, type, title, body) values (p_user, 'RECIBO', left(p_title, 200), left(p_body, 900));
exception when others then null;   -- un aviso que falla nunca deshace el recibo
end $$;
create or replace function public._rec_email_ok(p text) returns boolean language sql immutable as $$
  select p ~ '^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$' and length(p) <= 200 $$;
-- texto plano acotado
create or replace function public._rec_txt(p text, n int) returns text language sql immutable as $$ select nullif(left(btrim(regexp_replace(coalesce(p, ''), '[[:cntrl:]]+', ' ', 'g')), n), '') $$;

-- valida y normaliza los datos del recibo; devuelve {d, total, currency}
create or replace function public._rec_validate(p jsonb) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d jsonb; l jsonb; lines jsonb := '[]'; tot bigint := 0; c bigint; med text; cur text; f jsonb; fac jsonb := null; a jsonb; adj jsonb := '[]'; party jsonb; k text; n int := 0;
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'BAD_INPUT' using errcode = '22023'; end if;
  cur := upper(coalesce(p->>'moneda', ''));
  if cur not in ('ARS', 'USD') then raise exception 'BAD_CURRENCY: elegí ARS o USD (una sola moneda por recibo)' using errcode = '23514'; end if;
  if coalesce(p->>'tipo', '') not in ('CLIENTE', 'COLABORADOR') then raise exception 'BAD_TYPE: elegí si es de un cliente o entre colaboradores' using errcode = '23514'; end if;
  foreach k in array array['entrega', 'recibe'] loop
    party := p->k;
    if jsonb_typeof(party) is distinct from 'object' or public._rec_txt(party->>'nombre', 120) is null then
      raise exception 'PARTY_REQUIRED: falta quién %', case k when 'entrega' then 'entrega' else 'recibe' end using errcode = '23514'; end if;
  end loop;
  if public._rec_txt(p->>'concepto', 300) is null then raise exception 'CONCEPT_REQUIRED: falta el concepto' using errcode = '23514'; end if;
  if jsonb_typeof(p->'lineas') is distinct from 'array' or jsonb_array_length(p->'lineas') = 0 then raise exception 'LINES_REQUIRED: cargá al menos un medio de pago' using errcode = '23514'; end if;
  if jsonb_array_length(p->'lineas') > 20 then raise exception 'BAD_INPUT: hasta 20 medios de pago' using errcode = '23514'; end if;
  for l in select value from jsonb_array_elements(p->'lineas') loop
    n := n + 1; med := upper(coalesce(l->>'medio', ''));
    if med not in ('EFECTIVO', 'TRANSFERENCIA', 'CHEQUE', 'ECHEQ', 'OTRO') then raise exception 'BAD_METHOD: medio de pago inválido (renglón %)', n using errcode = '23514'; end if;
    if jsonb_typeof(l->'importe_cents') is distinct from 'number' or (l->>'importe_cents') !~ '^[0-9]+$' then raise exception 'BAD_AMOUNT: importe inválido (renglón %)', n using errcode = '23514'; end if;
    c := (l->>'importe_cents')::bigint;
    if c <= 0 or c > 99999999999999 then raise exception 'BAD_AMOUNT: el importe tiene que ser mayor a cero (renglón %)', n using errcode = '23514'; end if;
    if med = 'OTRO' and public._rec_txt(l->>'detalle', 120) is null then raise exception 'BAD_METHOD: en «Otro» indicá el medio (renglón %)', n using errcode = '23514'; end if;
    tot := tot + c;
    lines := lines || jsonb_build_array(jsonb_build_object('medio', med, 'detalle', public._rec_txt(l->>'detalle', 120), 'referencia', public._rec_txt(l->>'referencia', 120), 'importe_cents', c));
  end loop;
  f := p->'factura';
  if jsonb_typeof(f) = 'object' and (public._rec_txt(f->>'numero', 40) is not null or coalesce(f->>'fecha', '') <> '' or f ? 'importe_cents') then
    if public._rec_txt(f->>'numero', 40) is null then raise exception 'BAD_INVOICE: falta el número de factura' using errcode = '23514'; end if;
    if coalesce(f->>'fecha', '') <> '' and (f->>'fecha') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'BAD_INVOICE: fecha de factura inválida' using errcode = '23514'; end if;
    if f ? 'importe_cents' and f->'importe_cents' <> 'null'::jsonb and ((f->>'importe_cents') !~ '^[0-9]+$' or (f->>'importe_cents')::bigint <= 0) then raise exception 'BAD_INVOICE: importe de factura inválido' using errcode = '23514'; end if;
    fac := jsonb_build_object('numero', public._rec_txt(f->>'numero', 40), 'fecha', nullif(f->>'fecha', ''), 'importe_cents', case when f->>'importe_cents' ~ '^[0-9]+$' then (f->>'importe_cents')::bigint end);
  end if;
  if jsonb_typeof(p->'adjuntos') = 'array' then
    if jsonb_array_length(p->'adjuntos') > 5 then raise exception 'BAD_INPUT: hasta 5 comprobantes' using errcode = '23514'; end if;
    for a in select value from jsonb_array_elements(p->'adjuntos') loop
      adj := adj || jsonb_build_array(jsonb_build_object('path', a->>'path', 'sha256', a->>'sha256', 'mime', a->>'mime', 'size', (a->>'size')::int, 'nombre', public._rec_txt(a->>'nombre', 120)));
    end loop;
  end if;
  d := jsonb_build_object('tipo', p->>'tipo', 'moneda', cur, 'concepto', public._rec_txt(p->>'concepto', 300), 'lineas', lines, 'factura', fac, 'adjuntos', adj,
    'entrega', jsonb_build_object('nombre', public._rec_txt(p->'entrega'->>'nombre', 120), 'padron', public._rec_txt(p->'entrega'->>'padron', 20), 'ref', public._rec_txt(p->'entrega'->>'ref', 60), 'doc', public._rec_txt(p->'entrega'->>'doc', 20)),
    'recibe', jsonb_build_object('nombre', public._rec_txt(p->'recibe'->>'nombre', 120), 'padron', public._rec_txt(p->'recibe'->>'padron', 20), 'ref', public._rec_txt(p->'recibe'->>'ref', 60), 'doc', public._rec_txt(p->'recibe'->>'doc', 20)),
    'observaciones', public._rec_txt(p->>'observaciones', 500));
  return jsonb_build_object('d', d, 'total', tot, 'currency', cur);
end $$;

-- sucursal del autor (asignación comercial) o la elegida
create or replace function public._rec_branch(p_user uuid, p_pick text) returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(upper(btrim(coalesce(p_pick, ''))), ''), (select a.branch from public.com_user_assignments a where a.user_id = p_user), 'SIN_SUCURSAL') $$;

-- adjuntos: R/<recibo>/<sha256>.<ext> · subir: autor (o quien va a crear) mientras el recibo no existe o está DEVUELTO; ver: quien puede ver el recibo
-- PDF definitivo: R/<recibo>/pdf/<sha256>.pdf · subir: tesorero, autor o Administración General, solo con el recibo APROBADO y sin PDF registrado
create or replace function public._rec_file_ok(p_name text, p_write boolean) returns boolean language plpgsql stable security definer set search_path = public as $$
declare r public.rec_receipts; pdf boolean := p_name ~ '^R/[0-9a-f-]{36}/pdf/[0-9a-f]{64}\.pdf$';
begin
  if not (pdf or p_name ~ '^R/[0-9a-f-]{36}/[0-9a-f]{64}\.(jpg|png|webp|pdf)$') then return false; end if;
  if (public._com_active()).id is null then return false; end if;
  select * into r from public.rec_receipts where id = split_part(p_name, '/', 2)::uuid;
  if not p_write then return case when found then public._rec_can_see(r) else public.user_has_perm(auth.uid(), 'rec.create') end; end if;   -- antes del envío: quien carga ve lo que subió (el nombre es aleatorio)
  if not coalesce((select enabled from public.rec_settings where id = 'DEFAULT'), false) then return false; end if;
  if pdf then return found and r.status = 'APROBADO' and r.pdf_path is null and (r.author_id = auth.uid() or public._rec_is_treasurer(auth.uid()) or public._rec_admin()); end if;
  if not found then return public.user_has_perm(auth.uid(), 'rec.create'); end if;
  return r.author_id = auth.uid() and r.status = 'DEVUELTO';
end $$;
create or replace function public._rec_object_exists(p_path text) returns boolean language plpgsql stable security definer set search_path = public as $$
declare ok boolean := true;
begin
  if to_regclass('storage.objects') is not null then
    execute 'select exists (select 1 from storage.objects where bucket_id = ''rec-files'' and name = $1)' into ok using p_path;
  end if;
  return ok;
end $$;
do $st$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values ('rec-files', 'rec-files', false, 3145728, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
      on conflict (id) do update set public = false;
    execute 'drop policy if exists rec_files_insert on storage.objects';
    execute 'drop policy if exists rec_files_select on storage.objects';
    execute $p$create policy rec_files_insert on storage.objects for insert to authenticated with check (bucket_id = 'rec-files' and public._rec_file_ok(name, true))$p$;
    execute $p$create policy rec_files_select on storage.objects for select to authenticated using (bucket_id = 'rec-files' and public._rec_file_ok(name, false))$p$;
  end if;
end $st$;

-- vista de un recibo (lista) y detalle
create or replace function public._rec_row(r public.rec_receipts) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', r.id, 'number', r.number, 'numero', public._rec_fmt(r.number), 'status', r.status, 'version', r.version, 'branch', r.branch,
    'author', public._rec_name(r.author_id), 'mine', r.author_id = auth.uid(), 'currency', r.currency, 'total_cents', r.total_cents,
    'entrega', r.data->'entrega'->>'nombre', 'recibe', r.data->'recibe'->>'nombre', 'concepto', r.data->>'concepto', 'tipo', r.data->>'tipo',
    'medios', (select coalesce(jsonb_agg(distinct x->>'medio'), '[]') from jsonb_array_elements(r.data->'lineas') x),
    'signed', r.signed, 'submitted_at', r.submitted_at, 'resolved_at', r.resolved_at, 'resolved_by', public._rec_name(r.resolved_by), 'resolved_as', r.resolved_as, 'has_pdf', r.pdf_path is not null) $$;

-- ---------- configuración ----------
create or replace function public.rec_config() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me public.profiles := public._rec_me(); s public.rec_settings; t boolean;
begin
  select * into s from public.rec_settings where id = 'DEFAULT';
  t := public._rec_is_treasurer(me.id);
  return jsonb_build_object('enabled', s.enabled, 'require_signatures', s.require_signatures,
    'can', jsonb_build_object('create', public.user_has_perm(me.id, 'rec.create'), 'treasury', t, 'resolve', t or public._rec_admin(), 'audit', public._rec_admin(), 'configure', public._rec_admin()),
    'treasurer', jsonb_build_object('id', s.treasurer_id, 'name', public._rec_name(s.treasurer_id), 'problem', public._rec_treasurer_problem()),
    'branch', (select a.branch from public.com_user_assignments a where a.user_id = me.id),
    'pending', case when t or public._rec_admin() then (select count(*) from public.rec_receipts where status = 'PENDIENTE') end,
    'returned', (select count(*) from public.rec_receipts where author_id = me.id and status = 'DEVUELTO'),
    'candidates', case when public._rec_admin() then coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'email', p.email) order by p.full_name) from public.profiles p
                     where p.status = 'ACTIVO' and public.user_has_perm(p.id, 'rec.treasury')), '[]') end);
end $$;
create or replace function public.rec_set_config(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.profiles := public._rec_me(); before jsonb; t uuid;
begin
  if not public._rec_admin() then raise exception 'FORBIDDEN: solo Administración General configura Recibos digitales' using errcode = '42501'; end if;
  select to_jsonb(s) into before from public.rec_settings s where id = 'DEFAULT';
  if p ? 'treasurer_id' then
    t := nullif(p->>'treasurer_id', '')::uuid;
    if t is not null and not exists (select 1 from public.profiles where id = t and status = 'ACTIVO' and public.user_has_perm(id, 'rec.treasury')) then
      raise exception 'BAD_TREASURER: el usuario elegido tiene que estar ACTIVO y tener el permiso «rec.treasury»' using errcode = '23514'; end if;
    update public.rec_settings set treasurer_id = t where id = 'DEFAULT';
  end if;
  if p ? 'require_signatures' then update public.rec_settings set require_signatures = coalesce((p->>'require_signatures')::boolean, false) where id = 'DEFAULT'; end if;
  if p ? 'enabled' then update public.rec_settings set enabled = coalesce((p->>'enabled')::boolean, false) where id = 'DEFAULT'; end if;
  update public.rec_settings set updated_by = me.id, updated_at = now() where id = 'DEFAULT';
  insert into public.audit_log(actor_id, action, target_type, target_id, before, after)
  values (me.id, 'REC_CONFIG', 'rec_settings', 'DEFAULT', before, (select to_jsonb(s) from public.rec_settings s where id = 'DEFAULT'));
  return public.rec_config();
end $$;

-- padrones existentes: clientes (com_clients) y colaboradores (comm_collaborators). El correo es una SUGERENCIA (no se modifica el padrón)
create or replace function public.rec_search_parties(p_q text, p_kind text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me public.profiles := public._rec_me(); q text := lower(btrim(coalesce(p_q, ''))); d text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g'); v jsonb;
begin
  perform public._rec_on();
  if not (public.user_has_perm(me.id, 'rec.create') or public._rec_is_treasurer(me.id) or public._rec_admin()) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if length(q) < 2 and length(d) < 3 then return '[]'::jsonb; end if;
  if upper(coalesce(p_kind, '')) = 'CLIENTE' then
    select coalesce(jsonb_agg(x), '[]') into v from (select jsonb_build_object('padron', 'CLIENTE', 'ref', c.erp_id, 'nombre', c.razon_social, 'doc', coalesce(c.cuit, c.doc_number), 'email', nullif(btrim(c.email), ''), 'detalle', c.localidad) x
      from public.com_clients c where c.status = 'ACTIVO' and ((length(d) >= 3 and (c.doc_number like d || '%' or c.cuit like d || '%')) or (length(q) >= 2 and lower(c.razon_social) like '%' || q || '%'))
      order by c.razon_social limit 12) z;
  elsif to_regclass('public.comm_collaborators') is not null then
    execute $c$select coalesce(jsonb_agg(x), '[]') from (select jsonb_build_object('padron', 'COLABORADOR', 'ref', c.id::text, 'nombre', c.full_name, 'doc', null, 'email', nullif(btrim(c.email), ''), 'detalle', concat_ws(' · ', c.branch, c.sector)) x
      from public.comm_collaborators c where c.active and lower(c.full_name) like '%' || $1 || '%' order by c.full_name limit 12) z$c$ into v using q;
  end if;
  return coalesce(v, '[]'::jsonb);
end $$;

-- ---------- envío y reenvío (autor) ----------
-- p_firmas: [{rol: 'ENTREGA'|'RECIBE', aclaracion, png_b64}] (0, 1 o 2). Firmas de la versión NUEVA: nunca se copian de otra versión.
create or replace function public.rec_submit(p_id uuid, p_version int, p_data jsonb, p_firmas jsonb, p_email text, p_branch text, p_op_id text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.profiles := public._rec_me(); r public.rec_receipts; v jsonb; tes uuid; e text := nullif(lower(btrim(coalesce(p_email, ''))), ''); prev public.rec_ops;
  s jsonb; b bytea; nfirm int := 0; roles text[] := '{}'; ver int; v_signed boolean; res jsonb; a jsonb; old_v public.rec_versions; req boolean; al_id uuid;
begin
  perform public._rec_on();
  if not public.user_has_perm(me.id, 'rec.create') then raise exception 'FORBIDDEN: falta el permiso para cargar recibos' using errcode = '42501'; end if;
  if p_op_id is null or length(p_op_id) < 8 then raise exception 'BAD_INPUT: falta la operación' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('rec_op:' || p_op_id));
  select * into prev from public.rec_ops where op_id = p_op_id;
  if found then
    if prev.actor is distinct from me.id or prev.receipt_id is distinct from p_id then raise exception 'OP_REUSED' using errcode = '23505'; end if;
    return prev.result || jsonb_build_object('repeated', true);
  end if;
  tes := public._rec_treasurer();
  if e is not null and not public._rec_email_ok(e) then raise exception 'BAD_EMAIL: el correo del destinatario no es válido' using errcode = '23514'; end if;
  v := public._rec_validate(p_data);
  -- adjuntos: tienen que estar subidos con la ruta de ESTE recibo
  for a in select value from jsonb_array_elements(v->'d'->'adjuntos') loop
    if a->>'path' is distinct from ('R/' || p_id || '/' || (a->>'sha256') || '.' || case a->>'mime' when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' when 'application/pdf' then 'pdf' end)
       or (a->>'sha256') !~ '^[0-9a-f]{64}$' then raise exception 'BAD_ATTACHMENT: comprobante inválido' using errcode = '23514'; end if;
    if not public._rec_object_exists(a->>'path') then raise exception 'ATTACHMENT_NOT_UPLOADED: el comprobante todavía no está en el almacenamiento' using errcode = '23514'; end if;
  end loop;
  select * into r from public.rec_receipts where id = p_id for update;
  if not found then
    if p_version is not null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
    ver := 1;
    insert into public.rec_receipts(id, number, status, version, author_id, branch, currency, total_cents, data, email)
    values (p_id, nextval('public.rec_number_seq'), 'PENDIENTE', 1, me.id, public._rec_branch(me.id, p_branch), v->>'currency', (v->>'total')::bigint, v->'d', e)
    returning * into r;
  else
    if r.author_id <> me.id then raise exception 'FORBIDDEN: solo el autor corrige su recibo' using errcode = '42501'; end if;
    if r.status <> 'DEVUELTO' then raise exception 'CONFLICT: el recibo % está % (solo se corrige un recibo devuelto)', public._rec_fmt(r.number), r.status using errcode = '40001'; end if;
    if p_version is distinct from r.version then raise exception 'CONFLICT: el recibo cambió; actualizá la pantalla' using errcode = '40001'; end if;
    ver := r.version + 1;
  end if;
  -- firmas de esta versión
  if jsonb_typeof(p_firmas) = 'array' then
    for s in select value from jsonb_array_elements(p_firmas) loop
      if coalesce(s->>'rol', '') not in ('ENTREGA', 'RECIBE') or (s->>'rol') = any(roles) then raise exception 'BAD_SIGNATURE: rol de firma inválido' using errcode = '22023'; end if;
      if public._rec_txt(s->>'aclaracion', 120) is null then raise exception 'SIGNER_REQUIRED: falta la aclaración de la firma (%)', lower(s->>'rol') using errcode = '23514'; end if;
      begin b := decode(s->>'png_b64', 'base64'); exception when others then raise exception 'BAD_SIGNATURE' using errcode = '22023'; end;
      if length(b) < 100 or length(b) > 409600 or substring(b from 1 for 8) <> '\x89504e470d0a1a0a'::bytea then raise exception 'BAD_SIGNATURE: la firma tiene que ser una imagen PNG de hasta 400 KB' using errcode = '22023'; end if;
      if exists (select 1 from public.rec_signatures where receipt_id = p_id and sha256 = encode(sha256(b), 'hex')) then
        raise exception 'SIGNATURE_REUSED: esa firma ya se usó en otra versión; hay que volver a firmar' using errcode = '23514'; end if;
      insert into public.rec_signatures(receipt_id, version, role, signer_name, png, sha256, user_id) values (p_id, ver, s->>'rol', public._rec_txt(s->>'aclaracion', 120), b, encode(sha256(b), 'hex'), me.id);
      roles := roles || (s->>'rol'); nfirm := nfirm + 1;
    end loop;
  end if;
  v_signed := nfirm = 2;
  select require_signatures into req from public.rec_settings where id = 'DEFAULT';
  if req and not v_signed then raise exception 'SIGNATURES_REQUIRED: faltan las firmas de quien entrega y de quien recibe' using errcode = '23514'; end if;
  if ver > 1 then
    select * into old_v from public.rec_versions where receipt_id = p_id and version = r.version;
    update public.rec_receipts set version = ver, status = 'PENDIENTE', currency = v->>'currency', total_cents = (v->>'total')::bigint, data = v->'d', email = e, signed = v_signed,
      branch = public._rec_branch(me.id, coalesce(nullif(p_branch, ''), r.branch)), submitted_at = now(), updated_at = now(), resolved_by = null, resolved_as = null, resolved_at = null, resolution_reason = null
     where id = p_id returning * into r;
  else
    update public.rec_receipts set signed = v_signed where id = p_id returning * into r;
  end if;
  insert into public.rec_versions(receipt_id, version, data, currency, total_cents, email, signed, created_by) values (p_id, ver, v->'d', v->>'currency', (v->>'total')::bigint, e, v_signed, me.id);
  perform public._rec_ev(p_id, ver, case when ver = 1 then 'ENVIADO' else 'REENVIADO' end,
    jsonb_build_object('total_cents', r.total_cents, 'moneda', r.currency, 'firmas', nfirm, 'cambios', case when ver > 1 then public._rec_diff(old_v.data, v->'d', old_v.email, e) end));
  perform public._rec_notify(tes, case when ver = 1 then 'Nuevo recibo para Tesorería' else 'Recibo corregido para Tesorería' end,
    'Recibo X ' || public._rec_fmt(r.number) || ' · ' || me.full_name || ' · ' || r.currency || ' ' || to_char(r.total_cents / 100.0, 'FM999G999G999G990D00') || case when ver > 1 then ' · versión ' || ver else '' end);
  -- alarma con el circuito existente: suena SOLO para el tesorero, sin escalamiento ni revisión comercial
  if to_regclass('public.com_alarms') is not null then
    begin
      insert into public.com_alarms(order_ref, sheet_key, client_name, client_source, reason, raised_by, initial_user, escalate_at, escalated_at, escalated_to, branch)
      values ('RECIBO X ' || public._rec_fmt(r.number), 'RECIBO', r.data->'entrega'->>'nombre', 'SOLICITUD_COMERCIAL',
              left('Recibo X ' || public._rec_fmt(r.number) || ' para Tesorería: ' || r.currency || ' ' || to_char(r.total_cents / 100.0, 'FM999G999G999G990D00') || ' · ' || (r.data->>'concepto'), 2000),
              me.id, tes, now(), now(), '{}', r.branch)
      returning id into al_id;
      insert into public.com_alarm_events(alarm_id, kind, detail) values (al_id, 'CREADA', jsonb_build_object('origen', 'RECIBO', 'recibo', public._rec_fmt(r.number), 'version', ver));
      perform public._com_alarm_notify(a2, tes, 'COM_ALARMA', 'RECIBO PARA TESORERÍA', 'Recibo X ' || public._rec_fmt(r.number) || ' · tocá para ATENDER', null) from public.com_alarms a2 where a2.id = al_id;
    exception when unique_violation then null;   -- ya hay una alarma pendiente de este recibo
    end;
  end if;
  res := jsonb_build_object('ok', true, 'id', r.id, 'number', r.number, 'numero', public._rec_fmt(r.number), 'status', r.status, 'version', r.version, 'signed', r.signed);
  insert into public.rec_ops(op_id, receipt_id, actor, result) values (p_op_id, p_id, me.id, res);
  return res;
end $$;

-- diferencias entre versiones (para que Tesorería vea valores anteriores y nuevos)
create or replace function public._rec_diff(a jsonb, b jsonb, ea text, eb text) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(jsonb_build_object('campo', k, 'antes', a->k, 'ahora', b->k)), '[]') || case when ea is distinct from eb then jsonb_build_array(jsonb_build_object('campo', 'email', 'antes', ea, 'ahora', eb)) else '[]'::jsonb end
  from unnest(array['tipo', 'moneda', 'concepto', 'entrega', 'recibe', 'lineas', 'factura', 'adjuntos', 'observaciones']) k where a->k is distinct from b->k $$;

-- ---------- resolución de Tesorería ----------
create or replace function public.rec_resolve(p_id uuid, p_version int, p_action text, p_reason text, p_email text, p_op_id text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.profiles := public._rec_me(); r public.rec_receipts; act text := upper(coalesce(p_action, '')); why text := public._rec_txt(p_reason, 500);
  e text := nullif(lower(btrim(coalesce(p_email, ''))), ''); prev public.rec_ops; res jsonb; al public.com_alarms; como text;
begin
  perform public._rec_on();
  if p_op_id is null or length(p_op_id) < 8 then raise exception 'BAD_INPUT: falta la operación' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('rec_op:' || p_op_id));
  select * into prev from public.rec_ops where op_id = p_op_id;
  if found then
    if prev.actor is distinct from me.id or prev.receipt_id is distinct from p_id then raise exception 'OP_REUSED' using errcode = '23505'; end if;
    return prev.result || jsonb_build_object('repeated', true);
  end if;
  if not public._rec_can_resolve(me.id) then
    if public._rec_treasurer_problem() is not null and public.user_has_perm(me.id, 'rec.treasury') then perform public._rec_treasurer(); end if;
    raise exception 'FORBIDDEN: solo el tesorero configurado o Administración General resuelven recibos' using errcode = '42501'; end if;
  como := case when public._rec_is_treasurer(me.id) then 'TESORERIA' else 'ADMINISTRACION' end;
  if act not in ('APROBAR', 'DEVOLVER', 'RECHAZAR') then raise exception 'BAD_ACTION' using errcode = '22023'; end if;
  if act in ('DEVOLVER', 'RECHAZAR') and why is null then raise exception 'REASON_REQUIRED: el motivo es obligatorio para % ', lower(act) using errcode = '23514'; end if;
  if e is not null and not public._rec_email_ok(e) then raise exception 'BAD_EMAIL: el correo del destinatario no es válido' using errcode = '23514'; end if;
  select * into r from public.rec_receipts where id = p_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if r.status <> 'PENDIENTE' then raise exception 'CONFLICT: el recibo % ya está % (por %)', public._rec_fmt(r.number), r.status, coalesce(public._rec_name(r.resolved_by), '—') using errcode = '40001'; end if;
  if r.version <> p_version then raise exception 'CONFLICT: llegó una versión nueva del recibo; revisala antes de resolver' using errcode = '40001'; end if;
  if act = 'APROBAR' and p_email is not null then update public.rec_receipts set email = e where id = p_id returning * into r; end if;
  update public.rec_receipts set status = case act when 'APROBAR' then 'APROBADO' when 'DEVOLVER' then 'DEVUELTO' else 'RECHAZADO' end,
    resolved_by = me.id, resolved_as = como, resolved_at = now(), resolution_reason = why, updated_at = now() where id = p_id returning * into r;
  perform public._rec_ev(p_id, r.version, case act when 'APROBAR' then 'APROBADO' when 'DEVOLVER' then 'DEVUELTO' else 'RECHAZADO' end,
    jsonb_build_object('motivo', why, 'email', r.email, 'total_cents', r.total_cents, 'moneda', r.currency, 'como', como));
  if act = 'APROBAR' and r.email is not null then
    insert into public.rec_email_jobs(receipt_id, recipient, idempotency_key, status) values (r.id, r.email, r.id || '|APROBADO|' || r.email, 'ESPERA_PDF') on conflict (idempotency_key) do nothing;
    perform public._rec_ev(p_id, r.version, 'CORREO_PENDIENTE_PDF', jsonb_build_object('para', r.email));
  end if;
  perform public._rec_notify(r.author_id, case act when 'APROBAR' then 'Recibo aprobado por ' || case como when 'TESORERIA' then 'Tesorería' else 'Administración General' end when 'DEVOLVER' then 'Recibo devuelto para corregir' else 'Recibo rechazado' end,
    'Recibo X ' || public._rec_fmt(r.number) || coalesce(' · ' || why, '') || ' · ' || me.full_name);
  -- la alarma del recibo termina al resolverse
  if to_regclass('public.com_alarms') is not null then
    for al in update public.com_alarms set status = 'CANCELADA', version = version + 1 where sheet_key = 'RECIBO' and order_ref = 'RECIBO X ' || public._rec_fmt(r.number) and status = 'PENDIENTE_ATENCION' returning * loop
      insert into public.com_alarm_events(alarm_id, kind, actor_id, detail) values (al.id, 'CANCELADA', me.id, jsonb_build_object('motivo', 'RECIBO_' || r.status));
    end loop;
  end if;
  res := jsonb_build_object('ok', true, 'id', r.id, 'numero', public._rec_fmt(r.number), 'status', r.status, 'version', r.version, 'resolved_at', r.resolved_at, 'resolved_by', me.full_name, 'resolved_as', como);
  insert into public.rec_ops(op_id, receipt_id, actor, result) values (p_op_id, p_id, me.id, res);
  return res;
end $$;

-- PDF definitivo (una sola vez) y correo
create or replace function public.rec_register_pdf(p_id uuid, p_path text, p_sha256 text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.profiles := public._rec_me(); r public.rec_receipts; n int;
begin
  perform public._rec_on();
  select * into r from public.rec_receipts where id = p_id for update;
  if not found or not public._rec_can_see(r) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if r.status <> 'APROBADO' then raise exception 'NOT_APPROVED: el PDF definitivo se registra solo con el recibo aprobado' using errcode = '23514'; end if;
  if r.pdf_path is not null then return jsonb_build_object('ok', true, 'path', r.pdf_path, 'repeated', true); end if;
  if p_path is distinct from ('R/' || p_id || '/pdf/' || p_sha256 || '.pdf') or p_sha256 !~ '^[0-9a-f]{64}$' then raise exception 'BAD_PDF: ruta inválida' using errcode = '23514'; end if;
  if not public._rec_object_exists(p_path) then raise exception 'PDF_NOT_UPLOADED' using errcode = '23514'; end if;
  update public.rec_receipts set pdf_path = p_path, pdf_sha256 = p_sha256, pdf_at = now(), pdf_by = me.id where id = p_id returning * into r;
  update public.rec_email_jobs set status = case when public._rec_email_ok(recipient) and recipient !~ '\.invalid$' then 'QUEUED' else 'SKIPPED' end,
    error = case when public._rec_email_ok(recipient) and recipient !~ '\.invalid$' then null else 'Dirección inválida: no se envía' end
   where receipt_id = p_id and status = 'ESPERA_PDF';
  get diagnostics n = row_count;
  perform public._rec_ev(p_id, r.version, 'PDF_DEFINITIVO', jsonb_build_object('sha256', p_sha256, 'correos_en_cola', n));
  return jsonb_build_object('ok', true, 'path', r.pdf_path);
end $$;
create or replace function public.rec_mail_retry(p_job uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.profiles := public._rec_me(); j public.rec_email_jobs;
begin
  perform public._rec_on();
  if not (public._rec_is_treasurer(me.id) or public._rec_admin()) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  update public.rec_email_jobs set status = 'QUEUED', retry_count = 0, error = null where id = p_job and status = 'ERROR' returning * into j;
  if not found then raise exception 'CONFLICT: el correo no está en error (ya se envió, está en cola o falta el PDF)' using errcode = '40001'; end if;
  perform public._rec_ev(j.receipt_id, null, 'CORREO_REINTENTO', jsonb_build_object('para', j.recipient));
  return jsonb_build_object('ok', true, 'status', j.status);
end $$;

-- ---------- consultas ----------
-- p_scope: MIS (autor) · TESORERIA (tesorero configurado) · TODOS (Administración General, auditoría)
create or replace function public.rec_list(p_scope text, p_status text, p_q text, p_limit int, p_before timestamptz) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me public.profiles := public._rec_me(); sc text := upper(coalesce(p_scope, 'MIS')); q text := lower(btrim(coalesce(p_q, ''))); st text := upper(nullif(btrim(coalesce(p_status, '')), ''));
begin
  perform public._rec_on();
  if sc = 'TESORERIA' and not public._rec_can_resolve(me.id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if sc = 'TODOS' and not public._rec_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if sc not in ('MIS', 'TESORERIA', 'TODOS') then raise exception 'BAD_INPUT' using errcode = '22023'; end if;
  return coalesce((select jsonb_agg(public._rec_row(r) order by r.submitted_at desc) from (
    select * from public.rec_receipts r
     where (sc <> 'MIS' or r.author_id = me.id) and (st is null or r.status = st) and (p_before is null or r.submitted_at < p_before)
       and (q = '' or public._rec_fmt(r.number) like '%' || q || '%' or lower(r.data::text) like '%' || q || '%' or lower(public._rec_name(r.author_id)) like '%' || q || '%')
     order by r.submitted_at desc limit greatest(1, least(coalesce(p_limit, 30), 100))) r), '[]'::jsonb);
end $$;
create or replace function public.rec_detail(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me public.profiles := public._rec_me(); r public.rec_receipts;
begin
  perform public._rec_on();
  select * into r from public.rec_receipts where id = p_id;
  if not found or not public._rec_can_see(r) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return public._rec_row(r) || jsonb_build_object('data', r.data, 'email', r.email, 'resolution_reason', r.resolution_reason, 'pdf_path', r.pdf_path, 'author_id', r.author_id,
    'versions', (select jsonb_agg(jsonb_build_object('version', v.version, 'data', v.data, 'total_cents', v.total_cents, 'currency', v.currency, 'email', v.email, 'signed', v.signed, 'at', v.created_at) order by v.version) from public.rec_versions v where v.receipt_id = r.id),
    'events', (select jsonb_agg(jsonb_build_object('kind', e.kind, 'version', e.version, 'at', e.at, 'by', public._rec_name(e.actor), 'detail', e.detail) order by e.id) from public.rec_events e where e.receipt_id = r.id),
    'firmas', (select coalesce(jsonb_agg(jsonb_build_object('rol', s.role, 'aclaracion', s.signer_name, 'version', s.version, 'at', s.at, 'png_b64', translate(encode(s.png, 'base64'), E'\n', '')) order by s.role), '[]') from public.rec_signatures s where s.receipt_id = r.id and s.version = r.version),
    'mail', (select jsonb_agg(jsonb_build_object('id', j.id, 'to', j.recipient, 'status', j.status, 'error', j.error, 'retries', j.retry_count, 'sent_at', j.sent_at) order by j.queued_at) from public.rec_email_jobs j where j.receipt_id = r.id),
    'can', jsonb_build_object('resolve', r.status = 'PENDIENTE' and public._rec_can_resolve(me.id), 'resubmit', r.status = 'DEVUELTO' and r.author_id = me.id,
      'register_pdf', r.status = 'APROBADO' and r.pdf_path is null, 'retry_mail', public._rec_is_treasurer(me.id) or public._rec_admin()));
end $$;

-- ---------- alarma: ampliación verificada de las funciones del circuito existente (copia de seguridad para la reversión) ----------
create table if not exists public.rec_backup (fn text primary key, def text not null, saved_at timestamptz not null default now());
alter table public.rec_backup enable row level security; revoke all on public.rec_backup from anon, authenticated;
do $patch$ declare fn_k text; d text; t text; a text; b text; done int := 0;
begin
  foreach fn_k in array array['_com_alarm_role', '_com_alarm_view'] loop
    if to_regprocedure('public.' || fn_k || '(public.com_alarms,uuid)') is null then continue; end if;
    d := pg_get_functiondef(('public.' || fn_k || '(public.com_alarms,uuid)')::regprocedure);
    if position('RECIBO' in d) > 0 then continue; end if;   -- ya ampliada
    insert into public.rec_backup(fn, def) values (fn_k, d) on conflict (fn) do nothing;
    if fn_k = '_com_alarm_role' then
      a := '  select case' || chr(10) || '    when a.cuota_slot is not null';
      b := '  select case' || chr(10) || '    when a.sheet_key = ''RECIBO'' then (case when p_me = a.initial_user and public.user_has_perm(p_me, ''rec.treasury'') then ''TESORERIA'' end)   -- 23/12: recibos digitales' || chr(10) || '    when a.cuota_slot is not null';
    else
      a := '(a.cuota_slot is not null or public.user_has_perm(p_me, ''com.approve'')';
      b := '(a.cuota_slot is not null or (a.sheet_key = ''RECIBO'' and public.user_has_perm(p_me, ''rec.treasury'')) or public.user_has_perm(p_me, ''com.approve'')';
    end if;
    if position(a in d) = 0 then raise exception 'BASE_CAMBIADA: % no tiene el texto esperado', fn_k; end if;
    t := replace(d, a, b); execute t; done := done + 1;
  end loop;
  raise notice 'alarma de recibos: % funciones ampliadas', done;
end $patch$;

grant execute on function public.rec_config(), public.rec_set_config(jsonb), public.rec_search_parties(text, text), public.rec_submit(uuid, int, jsonb, jsonb, text, text, text),
  public.rec_resolve(uuid, int, text, text, text, text), public.rec_register_pdf(uuid, text, text), public.rec_mail_retry(uuid), public.rec_list(text, text, text, int, timestamptz),
  public.rec_detail(uuid) to authenticated;
do $rv$ declare f text; begin
  foreach f in array array['_rec_on()', '_rec_me()', '_rec_name(uuid)', '_rec_admin()', '_rec_treasurer_problem()', '_rec_treasurer()', '_rec_is_treasurer(uuid)', '_rec_can_resolve(uuid)', '_rec_can_see(public.rec_receipts)',
    '_rec_ev(uuid,int,text,jsonb)', '_rec_notify(uuid,text,text)', '_rec_validate(jsonb)', '_rec_branch(uuid,text)', '_rec_object_exists(text)', '_rec_row(public.rec_receipts)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
end $rv$;
