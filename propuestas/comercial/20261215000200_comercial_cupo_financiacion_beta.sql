-- =====================================================================================================================
-- AUTORIZACIONES COMERCIALES · CUPO MENSUAL DE FINANCIACIÓN PROPIA · BETA · V2 DEFINITIVA (15/12/2026) · NO APLICADA
-- Aprobado por Administración (15/12/2026):
--   A. CUPO MENSUAL     = ventas del mes anterior × porcentaje (10 %), cargado SOLO por Administradores. Lo otorgado en el mes lo consume.
--   B. TOPE DE DEUDA    = el mismo importe. La deuda vigente de financiación propia no debería superarlo.
--   DISPONIBLE MENSUAL  = cupo − otorgado en el mes · DISPONIBLE POR DEUDA = cupo − deuda vigente · DISPONIBLE = el menor (puede ser negativo: excedido).
--   Los dos controles son independientes: lo otorgado y la deuda NO se suman entre sí (pueden ser la misma operación).
-- DEUDA VIGENTE (V2 · corrige el error de V1, que exigía el campo «cuota», vacío en producción):
--   · Se identifica la financiación con los MISMOS criterios del KPI que ya funciona (_com_fin_granted): comprobante = comp_group (CUIT|comprobante),
--     parte = part_key (cuota o, si no hay, VENCIMIENTO), dos o más partes, que coexistieron en una misma carga válida, sin conflictos de importe
--     o fecha de emisión. El historial identifica la operación aunque hoy quede UNA sola cuota pendiente.
--   · Se suma el SALDO REAL de cada cuota que figura en la ÚLTIMA carga válida del «Saldo comprobante» (nunca el importe original, nunca
--     cuotas canceladas, nunca el mismo comprobante dos veces). Las operaciones dudosas se informan aparte como «a verificar» y no suman.
--   · Si la última carga no permite certificar (no hay, atrasada, incompleta o sin operaciones identificables), la deuda queda «A VERIFICAR» y el
--     disponible se muestra como NO CERTIFICADO. Nunca se informa $0 por falta de datos.
--   · APROBADAS NO REFLEJADAS: financiaciones aprobadas en la app que todavía no figuran en Cianbox se suman a la deuda (sin duplicar: se excluyen
--     las que ya tienen su factura en el Saldo comprobante, por el pedido o por cliente + importe + fecha).
-- CONSUMO: la parte de Cianbox se calcula UNA vez por carga (foto en com_fin_debt_snapshot, 1 fila por carga) recorriendo solo los comprobantes con
--   saldo de esa carga y su historial por índice. No toca la importación, ni agrega disparadores sobre el Saldo comprobante, cron, Edge Functions
--   ni Realtime. Se consulta al abrir la solicitud, la aprobación o el Panel General.
-- BETA: SOLO INFORMA. Nunca bloquea enviar ni resolver. Aprobar por encima queda marcado «EXCEDE CUPO» con importes, usuario, fecha y motivo.
-- Interruptor: com_settings.fin_quota_enabled. No modifica funciones existentes. Reversión: REVERSION_CUPO_FINANCIACION_BETA.sql
-- =====================================================================================================================
begin;
set local lock_timeout = '5s';
do $guard$ begin
  if to_regclass('public.com_sc_documents') is null or to_regclass('public.com_ingests') is null or to_regclass('public.com_sc_presencia') is null
     or to_regprocedure('public._com_fin_granted(text,date,date,timestamp with time zone)') is null then
    raise exception 'FALTA el módulo comercial con el KPI de financiación V5. No se modificó nada.'; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'com_sc_documents' and column_name = 'part_key')
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'com_sc_documents' and column_name = 'comp_group') then
    raise exception 'FALTAN part_key / comp_group en com_sc_documents. No se modificó nada.'; end if;
  if to_regprocedure('public.com_fin_quota_status()') is not null then raise exception 'YA_APLICADA. No se modificó nada.'; end if;
end $guard$;

alter table public.com_settings add column if not exists fin_quota_enabled boolean not null default true;
create table if not exists public.com_fin_quota (
  month date primary key check (extract(day from month) = 1),
  sales numeric not null check (sales > 0), pct numeric not null check (pct > 0 and pct <= 50),
  set_by uuid not null, set_at timestamptz not null default now(), note text,
  history jsonb not null default '[]'::jsonb);                         -- correcciones anteriores (quién, cuándo, valores y motivo)
alter table public.com_fin_quota enable row level security; revoke all on public.com_fin_quota from public, anon, authenticated;
-- foto INMUTABLE de cada aprobación de financiación propia frente al cupo (una aprobación histórica conserva sus valores)
create table if not exists public.com_fin_quota_uses (
  request_id uuid primary key references public.com_requests(id), month date not null, amount numeric not null,
  quota numeric, granted_before numeric, debt numeric, debt_status text, available_before numeric, exceeds boolean not null default false, excess numeric,
  certified boolean, sales numeric, pct numeric, decided_by uuid, at timestamptz not null default now());
alter table public.com_fin_quota_uses enable row level security; revoke all on public.com_fin_quota_uses from public, anon, authenticated;
-- foto de la deuda de Cianbox por carga (se calcula una sola vez por carga; ~1 KB por carga)
create table if not exists public.com_fin_debt_snapshot (ingest_id bigint primary key references public.com_ingests(id), computed_at timestamptz not null default now(), ms int, result jsonb not null);
alter table public.com_fin_debt_snapshot enable row level security; revoke all on public.com_fin_debt_snapshot from public, anon, authenticated;

create or replace function public._com_ar_month(t timestamptz) returns date language sql stable as $f$ select date_trunc('month', (t at time zone 'America/Argentina/Buenos_Aires'))::date $f$;
-- clave normalizada de un comprobante (= comp_n de la importación cuando no viene «n»)
create or replace function public._com_comp_norm(t text) returns text language sql immutable as $f$ select upper(regexp_replace(coalesce(t, ''), '[\s\[\]\-_.()]', '', 'g')) $f$;

-- DEUDA DE CIANBOX de UNA carga válida (criterios del KPI V5). Solo recorre los comprobantes con saldo en esa carga + su historial (índice comp_group).
create or replace function public._com_fin_debt_compute(p_ingest bigint) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  with g as (select * from public.com_ingests where id = p_ingest and kind = 'SC' and status = 'OK'),
  pend as (   -- cuotas con saldo en ESTA carga (la carga es la foto de lo que se adeuda)
    select d.comp_group from public.com_sc_documents d, g where d.last_ingest_id = g.id and coalesce(d.class, '') = 'VENTA' and d.prefix in ('FAC', 'NDP') and d.amount > 0 and coalesce(d.last_saldo, 0) > 0
    group by d.comp_group),
  hist as (   -- historial COMPLETO de esos comprobantes, con su presencia en cargas válidas hasta esta
    select d.*, array(select x from unnest(array[d.first_ingest_id, d.last_ingest_id]) x union select p.ingest_id from public.com_sc_presencia p where p.doc_key = d.doc_key) pres
      from public.com_sc_documents d join pend using (comp_group) where coalesce(d.class, '') = 'VENTA' and d.prefix in ('FAC', 'NDP') and d.amount > 0),
  validas as (select h.*, array(select x from unnest(h.pres) x join public.com_ingests i on i.id = x and i.kind = 'SC' and i.status = 'OK' and i.id <= p_ingest) ok_pres from hist h),
  coex as (select comp_group, max(n) max_juntas from (select v.comp_group, c, count(distinct v.part_key) n from validas v cross join lateral unnest(v.ok_pres) c group by 1, 2) z group by 1),
  ops as (
    select v.comp_group, max(v.cuit) cuit, max(v.comp) comp, count(distinct v.part_key) partes, count(distinct v.amount) importes, count(distinct v.doc_date) fechas, max(v.amount) importe,
           bool_or(v.status = 'CONFLICTO') conflicto, bool_or(v.part_key = '-') sin_parte, max(c.max_juntas) juntas,
           count(*) filter (where v.last_ingest_id = p_ingest and coalesce(v.last_saldo, 0) > 0) cuotas_pend,
           coalesce(sum(v.last_saldo) filter (where v.last_ingest_id = p_ingest and coalesce(v.last_saldo, 0) > 0), 0) saldo,
           min(v.due) filter (where v.last_ingest_id = p_ingest and coalesce(v.last_saldo, 0) > 0) prox_venc
      from validas v left join coex c on c.comp_group = v.comp_group group by v.comp_group),
  cls as (select o.*, case when o.partes < 2 then 'VENTA_COMUN'
      when o.importes > 1 or o.fechas > 1 or o.conflicto or o.sin_parte or coalesce(o.juntas, 0) < 2 or o.saldo > o.importe * 1.005 then 'A_VERIFICAR' else 'FINANCIADA' end estado,
      case when o.importes > 1 or o.fechas > 1 or o.conflicto then 'importe original o fecha de emisión contradictorios' when o.sin_parte then 'una parte sin cuota ni vencimiento'
           when coalesce(o.juntas, 0) < 2 then 'ninguna carga válida contiene dos de sus cuotas juntas' when o.saldo > o.importe * 1.005 then 'saldo mayor que el importe del comprobante' end motivo from ops o)
  select jsonb_build_object(
    'carga', (select jsonb_build_object('id', g.id, 'at', g.at, 'archivo', g.file_name, 'filas', g.rows, 'desde', g.date_min, 'hasta', g.date_max,
                'sin_cuit', coalesce((g.stats->>'sin_cuit')::int, 0), 'saldo_anterior', coalesce((g.stats->>'saldo_anterior')::int, 0)) from g),
    'total', coalesce((select round(sum(saldo), 2) from cls where estado = 'FINANCIADA'), 0),
    'comprobantes', (select count(*) from cls where estado = 'FINANCIADA'), 'clientes', (select count(distinct cuit) from cls where estado = 'FINANCIADA'),
    'cuotas_pendientes', coalesce((select sum(cuotas_pend) from cls where estado = 'FINANCIADA'), 0),
    'una_cuota_pendiente', (select count(*) from cls where estado = 'FINANCIADA' and cuotas_pend = 1),
    'a_verificar', (select count(*) from cls where estado = 'A_VERIFICAR'), 'a_verificar_saldo', coalesce((select round(sum(saldo), 2) from cls where estado = 'A_VERIFICAR'), 0),
    'a_verificar_detalle', coalesce((select jsonb_agg(jsonb_build_object('comprobante', comp, 'saldo', saldo, 'motivo', motivo) order by saldo desc) from (select * from cls where estado = 'A_VERIFICAR' order by saldo desc limit 10) z), '[]'),
    'ventas_comunes_con_saldo', (select count(*) from cls where estado = 'VENTA_COMUN'))
$f$;

-- foto por carga: la ÚLTIMA carga válida se calcula una sola vez (las siguientes consultas leen 1 fila)
create or replace function public._com_fin_debt_cianbox() returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare g public.com_ingests; r jsonb; t0 timestamptz := clock_timestamp(); prev int; err public.com_ingests; mot text[] := '{}';
begin
  select * into g from public.com_ingests where kind = 'SC' and status = 'OK' order by at desc, id desc limit 1;
  if not found then return jsonb_build_object('status', 'A_VERIFICAR', 'motivos', jsonb_build_array('no hay ninguna carga válida del «Saldo comprobante»'), 'total', null); end if;
  select result into r from public.com_fin_debt_snapshot where ingest_id = g.id;
  select * into err from public.com_ingests where kind = 'SC' and status <> 'OK' and at > g.at order by at desc limit 1;
  if r is null then
    r := public._com_fin_debt_compute(g.id);
    -- una carga POSTERIOR en curso o fallida que ya escribió filas pisa la «última presencia» de esta: la foto no se guarda y queda a verificar
    if exists (select 1 from public.com_ingests where kind = 'SC' and status <> 'OK' and at > g.at and batches_done > 0) then
      r := r || jsonb_build_object('contaminada', true);
      mot := mot || 'hay una carga posterior en curso o fallida: esperar la próxima carga válida'::text;
    else
    -- carga INCOMPLETA o filtrada: muchas menos filas que las cargas válidas anteriores (últimos 30 días)
    select max(rows) into prev from (select rows from public.com_ingests where kind = 'SC' and status = 'OK' and id <> g.id and at < g.at and at > g.at - interval '30 days' order by at desc limit 5) z;
    r := r || jsonb_build_object('filas_referencia', prev, 'incompleta', prev is not null and g.rows < prev * 0.7);
    insert into public.com_fin_debt_snapshot(ingest_id, ms, result) values (g.id, extract(milliseconds from clock_timestamp() - t0)::int, r) on conflict (ingest_id) do nothing;
    end if;
  end if;
  if coalesce((r->>'incompleta')::boolean, false) then mot := mot || ('la última carga tiene ' || (r->'carga'->>'filas') || ' filas contra ' || (r->>'filas_referencia') || ' de las anteriores: puede estar filtrada o incompleta'); end if;
  if g.at < now() - interval '3 days' then mot := mot || ('la última carga válida es del ' || to_char(g.at at time zone 'America/Argentina/Buenos_Aires', 'DD/MM HH24:MI') || ' (más de 3 días)'); end if;
  if (r->>'comprobantes')::int = 0 and (r->>'a_verificar')::int = 0 then mot := mot || 'la carga no permite identificar ninguna financiación con saldo'::text; end if;
  return r || jsonb_build_object('status', case when cardinality(mot) > 0 then 'A_VERIFICAR' else 'VERIFICADA' end, 'motivos', to_jsonb(mot),
    'posterior_no_valida', case when err.id is not null then jsonb_build_object('at', err.at, 'estado', err.status) end);
end $function$;

-- aprobadas en la app que todavía NO figuran en Cianbox (sin duplicar): pedido → factura del informe de Pedidos → Saldo comprobante,
-- o el mismo cliente con un comprobante en cuotas de importe equivalente emitido desde la aprobación. Solo aprobaciones con cuotas por vencer.
create or replace function public._com_fin_unreflected(p_load_at timestamptz) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  with a as (
    select q.id, q.number, q.order_ref, q.decided_at, q.client_snapshot->>'cuit' cuit, (coalesce(q.final_terms, q.current_terms)->>'amount')::numeric amount
      from public.com_requests q
     where q.kind = 'FINANCIACION' and q.status in ('APROBADA', 'APROBADA_MOD') and q.decided_at > now() - interval '120 days'
       and coalesce((coalesce(q.final_terms, q.current_terms)->>'last_due')::date, (q.decided_at at time zone 'America/Argentina/Buenos_Aires')::date + 30) >= (now() at time zone 'America/Argentina/Buenos_Aires')::date),
  m as (select a.*,
      exists (select 1 from public.noc_order_invoices oi join lateral unnest(oi.invoices) inv on true
               where a.order_ref is not null and oi.order_number = ltrim(btrim(a.order_ref), '0')
                 and exists (select 1 from public.com_sc_documents d where d.cuit = a.cuit and (d.comp_n = public._com_comp_norm(inv) or public._com_comp_norm(d.comp) = public._com_comp_norm(inv)))) por_pedido,
      exists (select 1 from public.com_sc_documents d where d.cuit = a.cuit and d.doc_date >= (a.decided_at at time zone 'America/Argentina/Buenos_Aires')::date - 1 and coalesce(d.class, '') = 'VENTA'
                 and d.amount between a.amount * 0.99 and a.amount * 1.01 and d.part_key <> '-') por_importe
    from a)
  select jsonb_build_object('total', coalesce(round(sum(amount) filter (where not por_pedido and not por_importe), 2), 0),
    'cantidad', count(*) filter (where not por_pedido and not por_importe),
    'posteriores_a_la_carga', count(*) filter (where not por_pedido and not por_importe and decided_at > p_load_at),
    'reflejadas', count(*) filter (where por_pedido or por_importe),
    'detalle', coalesce(jsonb_agg(jsonb_build_object('number', number, 'amount', amount, 'decided_at', decided_at)) filter (where not por_pedido and not por_importe), '[]'))
  from m $f$;

create or replace function public._com_fin_quota_calc(p_except uuid default null) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare m date := public._com_ar_month(now()); qt public.com_fin_quota; cupo numeric; otorgado numeric; deuda jsonb; nr jsonb; d numeric; raw numeric;
begin
  if not coalesce((select fin_quota_enabled from public.com_settings where id = 'DEFAULT'), false) then return jsonb_build_object('enabled', false); end if;
  select coalesce(round(sum((coalesce(final_terms, current_terms)->>'amount')::numeric), 2), 0) into otorgado from public.com_requests
   where kind = 'FINANCIACION' and status in ('APROBADA', 'APROBADA_MOD') and decided_at is not null and public._com_ar_month(decided_at) = m and id is distinct from p_except;
  deuda := public._com_fin_debt_cianbox();
  nr := public._com_fin_unreflected(coalesce((deuda->'carga'->>'at')::timestamptz, '-infinity'));
  d := coalesce((deuda->>'total')::numeric, 0) + (nr->>'total')::numeric;
  deuda := deuda || jsonb_build_object('cianbox', deuda->'total', 'no_reflejadas', nr, 'vigente', d);
  select * into qt from public.com_fin_quota where month = m;
  if not found then return jsonb_build_object('enabled', true, 'beta', true, 'month', m, 'loaded', false, 'granted', otorgado, 'debt', deuda); end if;
  cupo := round(qt.sales * qt.pct / 100, 2); raw := least(cupo - otorgado, cupo - d);
  return jsonb_build_object('enabled', true, 'beta', true, 'month', m, 'loaded', true, 'sales', qt.sales, 'pct', qt.pct, 'quota', cupo, 'granted', otorgado,
    'debt', deuda, 'debt_limit', cupo, 'rest_quota', cupo - otorgado, 'rest_debt', cupo - d,
    'available', greatest(0, raw), 'available_raw', raw, 'excess', greatest(0, -raw), 'limited_by', case when cupo - otorgado <= cupo - d then 'CUPO' else 'DEUDA' end,
    'certified', deuda->>'status' = 'VERIFICADA', 'set_by', public._com_label(qt.set_by), 'set_at', qt.set_at);
end $function$;
revoke all on function public._com_fin_debt_compute(bigint), public._com_fin_debt_cianbox(), public._com_fin_unreflected(timestamptz), public._com_fin_quota_calc(uuid) from public, anon, authenticated;

-- lo ven Comercial, aprobadores y Administración (una consulta al abrir; sin actualización automática)
create or replace function public.com_fin_quota_status() returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare me uuid := auth.uid(); r jsonb;
begin
  perform public._com_require_session();
  if me is null or not (public.user_has_perm(me, 'com.request') or public.user_has_perm(me, 'com.approve') or public._com_admin()) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  r := public._com_fin_quota_calc();
  if public._com_admin() and coalesce((r->>'enabled')::boolean, false) then   -- Administración: detalle del mes para el informe
    r := r || jsonb_build_object('is_admin', true, 'uses', coalesce((select jsonb_agg(jsonb_build_object('number', q.number, 'client', q.client_snapshot->>'razon_social', 'amount', u.amount,
        'exceeds', u.exceeds, 'excess', u.excess, 'available_before', u.available_before, 'certified', u.certified, 'by', public._com_label(u.decided_by), 'at', u.at,
        'reason', (select e.reason from public.com_request_events e where e.request_id = q.id and e.kind in ('APROBADA', 'APROBADA_CON_MODIFICACIONES') order by e.seq desc limit 1)) order by u.at desc)
      from public.com_fin_quota_uses u join public.com_requests q on q.id = u.request_id where u.month = (r->>'month')::date), '[]'::jsonb),
      'history', (select history from public.com_fin_quota where month = (r->>'month')::date));
  end if;
  return r;
end $function$;

-- carga / corrección del mes (SOLO Administradores Generales). Corregir exige motivo y conserva lo anterior.
create or replace function public.com_fin_quota_set(p_month date, p_sales numeric, p_pct numeric, p_note text) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare me uuid := auth.uid(); m date := date_trunc('month', p_month)::date; old public.com_fin_quota;
begin
  perform public._com_require_session();
  if not public._com_admin() then raise exception 'FORBIDDEN: solo los Administradores cargan el cupo' using errcode = '42501'; end if;
  if p_month is null or m > public._com_ar_month(now()) + interval '1 month' or m < public._com_ar_month(now()) - interval '1 month' then raise exception 'BAD_MONTH: solo el mes actual (o el anterior/siguiente)' using errcode = '23514'; end if;
  if coalesce(p_sales, 0) <= 0 then raise exception 'BAD_SALES: ingresá las ventas del mes anterior' using errcode = '23514'; end if;
  if coalesce(p_pct, 0) <= 0 or p_pct > 50 then raise exception 'BAD_PCT: el porcentaje va de 0,1 a 50' using errcode = '23514'; end if;
  select * into old from public.com_fin_quota where month = m for update;
  if found then
    if old.sales = p_sales and old.pct = p_pct then return jsonb_build_object('ok', true, 'unchanged', true); end if;
    if length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'REASON_REQUIRED: para corregir el cupo indicá el motivo' using errcode = '23514'; end if;
    update public.com_fin_quota set sales = p_sales, pct = p_pct, set_by = me, set_at = now(), note = btrim(p_note),
      history = history || jsonb_build_array(jsonb_build_object('sales', old.sales, 'pct', old.pct, 'by', public._com_label(old.set_by), 'at', old.set_at, 'note', old.note, 'corrected_at', now(), 'reason', btrim(p_note)))
     where month = m;
  else
    insert into public.com_fin_quota(month, sales, pct, set_by, note) values (m, p_sales, p_pct, me, nullif(btrim(coalesce(p_note, '')), ''));
  end if;
  insert into public.audit_log(actor_id, action, target_type, target_id, before, after) values (me, 'COM_CUPO_FINANCIACION', 'com_fin_quota', m::text,
    case when old.month is not null then to_jsonb(old) end, jsonb_build_object('sales', p_sales, 'pct', p_pct, 'note', p_note));
  return jsonb_build_object('ok', true, 'month', m, 'quota', round(p_sales * p_pct / 100, 2));
end $function$;

create or replace function public.com_fin_quota_set_enabled(p_on boolean) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
begin
  perform public._com_require_session();
  if not public._com_admin() then raise exception 'FORBIDDEN: solo Administración' using errcode = '42501'; end if;
  update public.com_settings set fin_quota_enabled = coalesce(p_on, false) where id = 'DEFAULT';
  insert into public.audit_log(actor_id, action, target_type, target_id, after) values (auth.uid(), 'COM_CUPO_INTERRUPTOR', 'com_settings', 'DEFAULT', jsonb_build_object('fin_quota_enabled', p_on));
  return jsonb_build_object('ok', true, 'enabled', coalesce(p_on, false));
end $function$;
revoke all on function public.com_fin_quota_status(), public.com_fin_quota_set(date, numeric, numeric, text), public.com_fin_quota_set_enabled(boolean) from public, anon;
grant execute on function public.com_fin_quota_status(), public.com_fin_quota_set(date, numeric, numeric, text), public.com_fin_quota_set_enabled(boolean) to authenticated;

-- foto al APROBAR una financiación propia. Dos aprobaciones simultáneas se ordenan (cerrojo) para que la segunda vea a la primera.
-- Nunca bloquea: un error queda en audit_log y la aprobación sigue.
create or replace function public._com_fin_quota_on_approve() returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare c jsonb; amt numeric;
begin
  begin
    perform pg_advisory_xact_lock(hashtext('com_fin_quota_uses'));
    c := public._com_fin_quota_calc(new.id);
    if coalesce((c->>'loaded')::boolean, false) then
      amt := (coalesce(new.final_terms, new.current_terms)->>'amount')::numeric;
      insert into public.com_fin_quota_uses(request_id, month, amount, quota, granted_before, debt, debt_status, available_before, exceeds, excess, certified, sales, pct, decided_by)
      values (new.id, (c->>'month')::date, amt, (c->>'quota')::numeric, (c->>'granted')::numeric, (c->'debt'->>'vigente')::numeric, c->'debt'->>'status', (c->>'available_raw')::numeric,
              amt > (c->>'available_raw')::numeric, greatest(0, amt - greatest(0, (c->>'available_raw')::numeric)), (c->>'certified')::boolean, (c->>'sales')::numeric, (c->>'pct')::numeric, new.decided_by)
      on conflict (request_id) do nothing;
    end if;
  exception when others then
    insert into public.audit_log(actor_id, action, target_type, target_id, after) values (new.decided_by, 'COM_CUPO_ERROR', 'com_request', new.id::text, jsonb_build_object('error', sqlerrm));
  end;
  return null;
end $function$;
revoke all on function public._com_fin_quota_on_approve() from public, anon, authenticated;
create trigger com_requests_fin_quota after update of status on public.com_requests for each row
  when (new.kind = 'FINANCIACION' and new.status in ('APROBADA', 'APROBADA_MOD') and old.status is distinct from new.status) execute function public._com_fin_quota_on_approve();
commit;
