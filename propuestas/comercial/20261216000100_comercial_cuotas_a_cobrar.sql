-- =====================================================================================================================
-- AUTORIZACIONES COMERCIALES · CUOTAS A COBRAR (16/12/2026) · NO APLICADA EN PRODUCCIÓN
-- Al aprobarse una financiación propia se guarda el calendario de cuotas APROBADO (condiciones finales). Desde el vencimiento:
--   · alarma al comercial que envió la solicitud a las 9:30 y a las 15:30 (configurable), con el MISMO cartel, sonido y push de la app,
--     todos los días (sin domingos, configurable) hasta que la cuota tenga su RECIBO cargado (foto o PDF del recibo o de la transferencia);
--   · aviso previo (campana + push, sin alarma) N días antes (2 por defecto);
--   · PRÓRROGA: el comercial informa cuándo paga el cliente (con motivo); no suena hasta ese día; máximo de prórrogas y de días configurable;
--   · día 7 de atraso (configurable, cuenta desde el vencimiento ORIGINAL): correo a los Administradores activos, una sola vez por cuota;
--   · PAGO PARCIAL: el recibo por menos queda registrado y la alarma sigue por el saldo;
--   · Saldo comprobante: si la última carga completa muestra la cuota saldada, se cierra sola (sin recibo) y no suena; con recibo queda
--     «confirmada». Solo por el número de pedido → facturas del informe de Pedidos → mismo CUIT. Nunca por importe ni por nombre.
--   · INFORME «Comportamiento de pago» por cliente (a término, atraso, prórrogas cumplidas, último pago).
-- Sin cron ni servicios nuevos: lo dispara la tarea por minuto que YA existe (com_alarm_escalate_due), con UNA consulta por minuto
-- (¿ya se procesó este horario?) y el trabajo real dos veces por día.
-- INTERRUPTOR com_settings.cuota_alarm_enabled APAGADO por defecto: las cuotas se registran igual, pero no suena ni se avisa nada
-- hasta que Administración lo active. Reversión: REVERSION_CUOTAS_A_COBRAR.sql (restaura las funciones exactas; conserva el historial).
-- Funciones existentes ampliadas por reemplazo de texto VERIFICADO (respaldadas; si no coinciden, ABORTA sin tocar nada):
--   com_alarm_escalate_due, _com_alarm_view, _com_alarm_role, push_recipient_allowed, queue_notification_push, _com_mail_event
-- =====================================================================================================================
begin;
set local lock_timeout = '5s';
do $guard$
declare f text;
begin
  if to_regclass('public.com_cuotas_backup') is not null then raise exception 'YA_APLICADA. No se modificó nada.'; end if;   -- tras una reversión se puede volver a aplicar (las tablas con historial se conservan)
  if to_regprocedure('public._com_review_absence_due()') is null then raise exception 'FALTA_20261215000600: la revisión comercial no está aplicada. No se modificó nada.'; end if;
  f := pg_get_functiondef('public.com_alarm_escalate_due()'::regprocedure);
  if strpos(f, '  n := n + public._com_alarm_rotate_due();') = 0 then raise exception 'BASE_CAMBIADA: com_alarm_escalate_due. No se modificó nada.'; end if;
  f := pg_get_functiondef('public._com_alarm_view(public.com_alarms,uuid)'::regprocedure);
  if strpos(f, '''ring'', a.status = ''PENDIENTE_ATENCION'' and (p_me = a.initial_user or p_me = any(a.escalated_to)) and (public.user_has_perm(p_me, ''com.approve'') or (a.review_stage') = 0 then
    raise exception 'BASE_CAMBIADA: _com_alarm_view. No se modificó nada.'; end if;
  f := pg_get_functiondef('public._com_alarm_role(public.com_alarms,uuid)'::regprocedure);
  if strpos(f, '  select case' || chr(10) || '    when a.review_stage then') = 0 then raise exception 'BASE_CAMBIADA: _com_alarm_role. No se modificó nada.'; end if;
  f := pg_get_functiondef('public.push_recipient_allowed(uuid)'::regprocedure);
  if strpos(f, '((r.id = a.initial_user or r.id = any(a.escalated_to)) and public.user_has_perm(r.id, ''com.approve''))') = 0 then raise exception 'BASE_CAMBIADA: push_recipient_allowed. No se modificó nada.'; end if;
  f := pg_get_functiondef('public.queue_notification_push()'::regprocedure);
  if strpos(f, '''COM_ALARMA'',''COM_ALARMA_ESCALADA'',''COM_ALARMA_ATENDIDA'') then') = 0 then raise exception 'BASE_CAMBIADA: queue_notification_push. No se modificó nada.'; end if;
  f := pg_get_functiondef('public._com_mail_event()'::regprocedure);
  if strpos(f, ' IF public._com_review_mail(NEW) THEN RETURN NEW; END IF;') = 0 then raise exception 'BASE_CAMBIADA: _com_mail_event. No se modificó nada.'; end if;
end $guard$;

-- ---------- respaldo EXACTO de las funciones que se amplían (la reversión las restaura tal cual) ----------
create table public.com_cuotas_backup(firma text primary key, def text not null, at timestamptz not null default now());
alter table public.com_cuotas_backup enable row level security;
revoke all on public.com_cuotas_backup from public, anon, authenticated;
insert into public.com_cuotas_backup(firma, def)
select k, pg_get_functiondef(k::regprocedure) from unnest(array['public.com_alarm_escalate_due()', 'public._com_alarm_view(public.com_alarms,uuid)', 'public._com_alarm_role(public.com_alarms,uuid)',
  'public.push_recipient_allowed(uuid)', 'public.queue_notification_push()', 'public._com_mail_event()']) k;

-- ---------- configuración (solo Administración la cambia) ----------
alter table public.com_settings
  add column if not exists cuota_alarm_enabled boolean not null default false,
  add column if not exists cuota_ring_times text[] not null default '{09:30,15:30}',
  add column if not exists cuota_notice_days int not null default 2 check (cuota_notice_days between 0 and 7),
  add column if not exists cuota_mail_day int not null default 7 check (cuota_mail_day between 1 and 60),
  add column if not exists cuota_ring_sunday boolean not null default false,
  add column if not exists cuota_max_prorroga_days int not null default 7 check (cuota_max_prorroga_days between 1 and 30),
  add column if not exists cuota_max_prorrogas int not null default 2 check (cuota_max_prorrogas between 0 and 10),
  add column if not exists cuota_sc_autoclose boolean not null default true,
  add column if not exists cuota_updated_by uuid, add column if not exists cuota_updated_at timestamptz;
-- la alarma de cobro: una por comercial y por horario (lista de cuotas); sin escalamiento
alter table public.com_alarms add column if not exists cuota_slot text, add column if not exists cuota_items jsonb;
create index if not exists com_alarms_cuota_pend on public.com_alarms(initial_user) where cuota_slot is not null and status = 'PENDIENTE_ATENCION';

-- ---------- tablas ----------
create table if not exists public.com_installments(
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.com_requests(id),
  n int not null check (n >= 1), of_n int not null check (of_n >= n),
  due date not null,
  amount numeric(14,2) not null check (amount > 0),
  paid numeric(14,2) not null default 0 check (paid >= 0),
  owner_id uuid references public.profiles(id),
  status text not null default 'PENDIENTE' check (status in ('PENDIENTE', 'COBRADA', 'ANULADA')),
  promised_to date, prorrogas int not null default 0,
  notice_at timestamptz, mail7_at timestamptz, rings int not null default 0, last_ring_at timestamptz,
  closed_at timestamptz, closed_by uuid references public.profiles(id), closed_source text check (closed_source in ('RECIBO', 'SALDO_COMPROBANTE')),
  sc_confirmed_at timestamptz, version int not null default 1, created_at timestamptz not null default now(),
  unique (request_id, n));
create index if not exists com_installments_pend on public.com_installments(due) where status = 'PENDIENTE';
create index if not exists com_installments_owner on public.com_installments(owner_id, due);
create table if not exists public.com_installment_events(
  id bigserial primary key, installment_id uuid not null references public.com_installments(id), kind text not null, actor_id uuid references public.profiles(id),
  detail jsonb, at timestamptz not null default now());
create index if not exists com_installment_events_i on public.com_installment_events(installment_id, id);
create table if not exists public.com_installment_receipts(
  id uuid primary key default gen_random_uuid(), installment_id uuid not null references public.com_installments(id),
  path text not null unique, sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'), size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 3145728),
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  amount numeric(14,2) not null check (amount > 0), paid_on date not null, method text not null check (method in ('TRANSFERENCIA', 'EFECTIVO', 'ECHEQ', 'CHEQUE', 'DEPOSITO', 'OTRO')),
  comment text check (length(comment) <= 500), uploaded_by uuid not null references public.profiles(id), uploaded_at timestamptz not null default now(), op_id text unique);
create index if not exists com_installment_receipts_i on public.com_installment_receipts(installment_id);
create table if not exists public.com_cuota_ticks(slot text primary key, at timestamptz not null default now(), stats jsonb);
-- historial inmutable (eventos y recibos)
create or replace function public._com_cuota_immutable() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'IMMUTABLE: el historial de cuotas y los recibos no se modifican ni se borran' using errcode = '42501'; end $$;
drop trigger if exists com_installment_events_immutable on public.com_installment_events;
create trigger com_installment_events_immutable before update or delete on public.com_installment_events for each row execute function public._com_cuota_immutable();
drop trigger if exists com_installment_receipts_immutable on public.com_installment_receipts;
create trigger com_installment_receipts_immutable before update or delete on public.com_installment_receipts for each row execute function public._com_cuota_immutable();
do $$ declare t text; begin
  foreach t in array array['com_installments', 'com_installment_events', 'com_installment_receipts', 'com_cuota_ticks'] loop
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
  execute 'revoke all on sequence public.com_installment_events_id_seq from public, anon, authenticated';
end $$;

-- ---------- reglas de acceso ----------
create or replace function public._com_cuota_ev(p_id uuid, p_kind text, p_actor uuid, p_detail jsonb) returns void language sql security definer set search_path = public as $$
  insert into public.com_installment_events(installment_id, kind, actor_id, detail) values (p_id, p_kind, p_actor, p_detail) $$;
-- puede verla: el comercial dueño (con permiso de solicitar), Administración y el Encargado comercial (consulta total)
create or replace function public._com_cuota_can_see(i public.com_installments) returns boolean language sql stable security definer set search_path = public as $$
  select (public._com_active()).id is not null and (public._com_viewer() or (i.owner_id = auth.uid() and coalesce(public.user_has_perm(auth.uid(), 'com.request'), false))) $$;
-- puede registrar cobros y prórrogas: el comercial dueño y Administración
create or replace function public._com_cuota_can_act(i public.com_installments) returns boolean language sql stable security definer set search_path = public as $$
  select (public._com_active()).id is not null and (public._com_admin() or (i.owner_id = auth.uid() and coalesce(public.user_has_perm(auth.uid(), 'com.request'), false))) $$;
-- responsable de la cuota: quien envió la solicitud; si no está activo, el comercial que HOY tiene esa sucursal o cartera; si no hay, nadie (Administración la ve)
create or replace function public._com_cuota_owner(q public.com_requests) returns uuid language sql stable security definer set search_path = public as $$
  select coalesce(
    (select p.id from public.profiles p where p.id = q.requested_by and p.status = 'ACTIVO' and public.user_has_perm(p.id, 'com.request')),
    (select a.user_id from public.com_user_assignments a join public.profiles p on p.id = a.user_id
      where p.status = 'ACTIVO' and public.user_has_perm(p.id, 'com.request') and a.channel = q.channel
        and (case when q.channel = 'CARTERA' then a.cartera_label is not distinct from q.cartera_label else a.branch is not distinct from q.branch end)
      order by a.updated_at desc nulls last, a.user_id limit 1)) $$;

-- ---------- 1) al APROBARSE: el calendario de cuotas APROBADO (nunca bloquea la aprobación) ----------
create or replace function public._com_cuotas_create(q public.com_requests, p_desde date default null) returns int language plpgsql security definer set search_path = public as $$
declare t jsonb := coalesce(q.final_terms, q.current_terms); s jsonb; k int; cnt int := 0; c record; ow uuid := public._com_cuota_owner(q); r public.com_installments;
begin
  if q.kind <> 'FINANCIACION' or t is null then return 0; end if;
  s := case when jsonb_typeof(t->'schedule') = 'array' then t->'schedule' else '[]' end;
  k := jsonb_array_length(s); if k = 0 then return 0; end if;
  for c in select (x->>'n')::int n, (x->>'due')::date due, round((x->>'amount')::numeric, 2) amount from jsonb_array_elements(s) x order by 1 loop
    continue when c.due is null or coalesce(c.amount, 0) <= 0 or c.due < coalesce(p_desde, c.due);
    insert into public.com_installments(request_id, n, of_n, due, amount, owner_id) values (q.id, c.n, k, c.due, c.amount, ow)
      on conflict (request_id, n) do nothing returning * into r;
    if r.id is not null then perform public._com_cuota_ev(r.id, 'CREADA', null, jsonb_build_object('solicitud', q.number, 'vence', c.due, 'importe', c.amount, 'responsable', public._com_label(ow))); cnt := cnt + 1; end if;
    r := null;
  end loop;
  return cnt;
end $$;
create or replace function public._com_cuotas_on_status() returns trigger language plpgsql security definer set search_path = public as $$
declare i public.com_installments;
begin
  begin
    if new.status in ('APROBADA', 'APROBADA_MOD') and old.status is distinct from new.status then perform public._com_cuotas_create(new);
    elsif old.status in ('APROBADA', 'APROBADA_MOD') and new.status not in ('APROBADA', 'APROBADA_MOD') then   -- la aprobación dejó de estar vigente
      for i in update public.com_installments set status = 'ANULADA', version = version + 1 where request_id = new.id and status = 'PENDIENTE' returning * loop
        perform public._com_cuota_ev(i.id, 'ANULADA', auth.uid(), jsonb_build_object('motivo', 'la autorización ' || new.number || ' pasó a ' || new.status));
      end loop;
    end if;
  exception when others then
    insert into public.audit_log(actor_id, action, target_type, target_id, after) values (auth.uid(), 'COM_CUOTAS_ERROR', 'com_request', new.id::text, jsonb_build_object('solicitud', new.number, 'error', sqlerrm));
  end;
  return new;
end $$;
create trigger com_requests_cuotas after update of status on public.com_requests for each row
  when (new.kind = 'FINANCIACION' and old.status is distinct from new.status) execute function public._com_cuotas_on_status();

-- ---------- 2) Saldo comprobante (solo lectura): ¿la última carga completa muestra la cuota saldada? ----------
-- pedido → facturas (último informe de Pedidos) → mismo CUIT en la última carga COMPLETA. Se imputa de la cuota más vieja a la más nueva.
-- null = no se puede saber (sin informe, sin facturas, sin carga completa, saldo sin informar): nunca se da por cobrada.
create or replace function public._com_cuota_sc_paid(p_req uuid) returns numeric language plpgsql stable security definer set search_path = public as $$
declare q public.com_requests; ord text; invs text[]; sc bigint; pend numeric; nul int; tot numeric;
begin
  select * into q from public.com_requests where id = p_req;
  ord := ltrim(regexp_replace(coalesce(q.order_ref, ''), '\D', '', 'g'), '0'); if ord = '' or to_regclass('public.noc_order_invoices') is null then return null; end if;
  execute 'select i.invoices from public.noc_order_invoices i where i.import_id = (select max(id) from public.noc_order_imports) and ltrim(i.order_number, ''0'') = $1 limit 1' into invs using ord;
  if coalesce(cardinality(invs), 0) = 0 then return null; end if;
  select i.id into sc from public.com_ingests i where i.kind = 'SC' and i.status = 'OK' order by i.loaded_at desc nulls last, i.id desc limit 1;
  if sc is null then return null; end if;
  select count(*) filter (where d.last_saldo is null), sum(greatest(d.last_saldo, 0)) into nul, pend from public.com_sc_documents d
   where d.cuit = regexp_replace(coalesce(q.client_snapshot->>'cuit', ''), '\D', '', 'g') and d.last_ingest_id = sc
     and (d.comp = any(invs) or d.comp_n = any(array(select upper(regexp_replace(x, '[\s\[\]\-]', '', 'g')) from unnest(invs) x)));
  if nul > 0 then return null; end if;
  select sum(amount) into tot from public.com_installments where request_id = p_req and status <> 'ANULADA';
  if pend is null then   -- las facturas no figuran en la carga: no se sabe si se cobraron o si todavía no se cargaron
    return null; end if;
  return greatest(0, tot - pend);   -- lo cobrado según el Saldo comprobante (si la factura es mayor que lo financiado, da 0: no confirma nada)
end $$;

-- ---------- 3) el TRABAJO de un horario (lo dispara la tarea por minuto, una sola vez por horario) ----------
create or replace function public._com_cuota_run(d date, k text, primero boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.com_settings; i public.com_installments; q public.com_requests; o record; a public.com_alarms; nu uuid; pagado numeric; acum numeric;
  n_avisos int := 0; n_alarmas int := 0; n_correos int := 0; n_sc int := 0; n_reasig int := 0; it jsonb; txt text; ev bigint; seqn int;
begin
  select * into s from public.com_settings where id = 'DEFAULT';
  -- a) responsable inactivo → el comercial que hoy tiene esa sucursal o cartera (o nadie: lo ve Administración)
  for i in select c.* from public.com_installments c where c.status = 'PENDIENTE'
      and (c.owner_id is null or not exists (select 1 from public.profiles p where p.id = c.owner_id and p.status = 'ACTIVO' and public.user_has_perm(p.id, 'com.request'))) for update loop
    select * into q from public.com_requests where id = i.request_id; nu := public._com_cuota_owner(q);
    if nu is distinct from i.owner_id then
      update public.com_installments set owner_id = nu, version = version + 1 where id = i.id;
      perform public._com_cuota_ev(i.id, 'REASIGNADA', null, jsonb_build_object('antes', public._com_label(i.owner_id), 'ahora', coalesce(public._com_label(nu), 'Administración (sin comercial activo)'))); n_reasig := n_reasig + 1;
    end if;
  end loop;
  -- b) Saldo comprobante: cuotas vencidas que la última carga completa ya muestra saldadas (y confirmación de las cobradas con recibo)
  for o in select distinct c.request_id from public.com_installments c where c.due <= d and (c.status = 'PENDIENTE' or (c.status = 'COBRADA' and c.sc_confirmed_at is null and c.due >= d - 120)) loop
    pagado := public._com_cuota_sc_paid(o.request_id); continue when pagado is null; acum := 0;
    for i in select * from public.com_installments where request_id = o.request_id and status <> 'ANULADA' order by n for update loop
      acum := acum + i.amount; exit when acum > pagado + 0.01;
      if i.status = 'COBRADA' and i.sc_confirmed_at is null then update public.com_installments set sc_confirmed_at = now(), version = version + 1 where id = i.id;
        perform public._com_cuota_ev(i.id, 'CONFIRMADA_SC', null, jsonb_build_object('cobrado_segun_saldo_comprobante', pagado));
      elsif i.status = 'PENDIENTE' and i.due <= d and s.cuota_sc_autoclose then
        update public.com_installments set status = 'COBRADA', closed_at = now(), closed_source = 'SALDO_COMPROBANTE', sc_confirmed_at = now(), version = version + 1 where id = i.id;
        perform public._com_cuota_ev(i.id, 'COBRADA_SALDO_COMPROBANTE', null, jsonb_build_object('cobrado_segun_saldo_comprobante', pagado)); n_sc := n_sc + 1;
      end if;
    end loop;
  end loop;
  -- c) aviso previo (primer horario del día): campana + push, SIN alarma, uno por comercial
  if primero and s.cuota_notice_days > 0 then
    for o in select c.owner_id, jsonb_agg(c.id) ids, string_agg(coalesce(r.client_snapshot->>'razon_social', '') || ' · cuota ' || c.n || '/' || c.of_n || ' · ' || to_char(c.amount - c.paid, 'FM999G999G990D00') || ' · vence ' || to_char(c.due, 'DD/MM'), E'\n' order by c.due) lista, count(*) cnt
        from public.com_installments c join public.com_requests r on r.id = c.request_id
       where c.status = 'PENDIENTE' and c.notice_at is null and c.owner_id is not null and c.due > d and c.due <= d + s.cuota_notice_days group by c.owner_id loop
      insert into public.notifications(user_id, type, title, body) values (o.owner_id, 'COM_CUOTA_AVISO', case when o.cnt = 1 then 'Cuota por vencer' else o.cnt || ' cuotas por vencer' end, left(o.lista, 900));
      update public.com_installments set notice_at = now() where id in (select (x #>> '{}')::uuid from jsonb_array_elements(o.ids) x);
      insert into public.com_installment_events(installment_id, kind, detail) select (x #>> '{}')::uuid, 'AVISO_PREVIO', jsonb_build_object('a', public._com_label(o.owner_id)) from jsonb_array_elements(o.ids) x;
      n_avisos := n_avisos + 1;
    end loop;
  end if;
  -- d) ALARMA de cobro: una por comercial con TODAS sus cuotas vencidas sin recibo y sin prórroga vigente (la anterior sin atender se reemplaza)
  for o in select c.owner_id, count(*) cnt, min(r.client_snapshot->>'razon_social') cli1, count(distinct r.client_id) ncli,
        jsonb_agg(jsonb_build_object('id', c.id, 'number', r.number, 'client', r.client_snapshot->>'razon_social', 'n', c.n, 'of_n', c.of_n, 'pending', c.amount - c.paid, 'due', c.due,
          'atraso', d - c.due, 'promised_to', c.promised_to) order by c.due, r.number, c.n) items
        from public.com_installments c join public.com_requests r on r.id = c.request_id
       where s.cuota_alarm_enabled and c.status = 'PENDIENTE' and c.owner_id is not null and c.due <= d and (c.promised_to is null or c.promised_to <= d)
       group by c.owner_id loop
    for a in update public.com_alarms set status = 'CANCELADA', version = version + 1 where initial_user = o.owner_id and cuota_slot is not null and status = 'PENDIENTE_ATENCION' returning * loop
      insert into public.com_alarm_events(alarm_id, kind, detail) values (a.id, 'CANCELADA', jsonb_build_object('motivo', 'REEMPLAZADA_POR_EL_HORARIO_' || k));
    end loop;
    txt := 'Cobro de ' || case when o.cnt = 1 then '1 cuota' else o.cnt || ' cuotas' end || ' de financiación propia: ' ||
      (select string_agg(x->>'client' || ' cuota ' || (x->>'n') || '/' || (x->>'of_n') || ' ' || to_char((x->>'pending')::numeric, 'FM999G999G990D00') ||
        case when (x->>'atraso')::int = 0 then ' (vence hoy)' else ' (' || (x->>'atraso') || ' días de atraso)' end, '; ') from jsonb_array_elements(o.items) x) ||
      '. Subí el recibo o pedí una prórroga en Cuotas a cobrar.';
    insert into public.com_alarms(order_ref, sheet_key, request_id, client_name, client_source, reason, raised_by, initial_user, escalate_at, escalated_at, escalated_to, op_id, cuota_slot, cuota_items)
    values ('CUOTAS ' || to_char(d, 'DD/MM') || ' ' || k || ' ' || o.owner_id /* único por comercial (una alarma activa por referencia) */, 'CUOTAS', null /* sin vínculo a UNA autorización: no interfiere con la alarma urgente de las solicitudes */, case when o.ncli = 1 then o.cli1 else o.ncli || ' clientes' end,
            'SOLICITUD_COMERCIAL', left(txt, 2000), o.owner_id, o.owner_id, now(), now(), '{}', 'CUOTA:' || o.owner_id || ':' || d || ':' || k || ':' || extract(epoch from clock_timestamp())::text, d || ' ' || k, o.items)
    returning * into a;
    insert into public.com_alarm_events(alarm_id, kind, detail) values (a.id, 'CREADA', jsonb_build_object('origen', 'CUOTAS_A_COBRAR', 'horario', k, 'cuotas', o.cnt, 'automatica', true));
    perform public._com_alarm_notify(a, o.owner_id, 'COM_ALARMA', 'COBRO DE CUOTA', case when o.cnt = 1 then '1 cuota para cobrar' else o.cnt || ' cuotas para cobrar' end || ' · ' || a.client_name || ' · tocá para ATENDER', null);
    update public.com_installments set rings = rings + 1, last_ring_at = now() where id in (select (x->>'id')::uuid from jsonb_array_elements(o.items) x);
    insert into public.com_installment_events(installment_id, kind, detail) select (x->>'id')::uuid, 'TOQUE', jsonb_build_object('horario', k, 'alarma', a.number) from jsonb_array_elements(o.items) x;
    n_alarmas := n_alarmas + 1;
  end loop;
  -- e) correo del día N de atraso a los Administradores (primer horario del día; una sola vez por cuota; cuenta desde el vencimiento ORIGINAL)
  if primero and s.cuota_alarm_enabled then
    for i in select c.* from public.com_installments c where c.status = 'PENDIENTE' and c.mail7_at is null and d - c.due >= s.cuota_mail_day order by c.due for update loop
      select * into q from public.com_requests where id = i.request_id;
      select coalesce(max(seq), 0) + 1 into seqn from public.com_request_events where request_id = q.id;
      insert into public.com_request_events(request_id, seq, kind, actor_id, actor_label, assigned_approver_id, terms_before, terms_after, reason)
      values (q.id, seqn, 'CUOTA_ATRASADA', null, 'Sistema (Cuotas a cobrar)', q.assigned_approver_id, null,
        jsonb_build_object('cuota', i.n, 'de', i.of_n, 'vence', i.due, 'importe', i.amount, 'cobrado', i.paid, 'pendiente', i.amount - i.paid, 'dias_atraso', d - i.due,
          'prorrogas', i.prorrogas, 'prometido', i.promised_to, 'toques', i.rings, 'comercial', public._com_label(i.owner_id)),
        'Cuota ' || i.n || '/' || i.of_n || ' vencida el ' || to_char(i.due, 'DD/MM/YYYY') || ' con ' || (d - i.due) || ' días de atraso y sin recibo de cobro.') returning id into ev;
      update public.com_installments set mail7_at = now() where id = i.id;
      perform public._com_cuota_ev(i.id, 'CORREO_ADMINISTRACION', null, jsonb_build_object('dias_atraso', d - i.due, 'evento', ev)); n_correos := n_correos + 1;
    end loop;
  end if;
  return jsonb_build_object('reasignadas', n_reasig, 'cerradas_saldo_comprobante', n_sc, 'avisos', n_avisos, 'alarmas', n_alarmas, 'correos', n_correos);
end $$;

-- ---------- 4) la tarea por minuto: UNA consulta (¿ya se procesó este horario?) y, si toca, el trabajo ----------
create or replace function public._com_cuota_due() returns int language plpgsql security definer set search_path = public as $$
declare s public.com_settings; t timestamp := now() at time zone 'America/Argentina/Buenos_Aires'; d date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  hm text := to_char(now() at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI'); k text; sl text; r jsonb;
begin
  select * into s from public.com_settings where id = 'DEFAULT';
  if not coalesce(s.cuota_alarm_enabled, false) then return 0; end if;   -- interruptor apagado: nada (ni avisos, ni alarmas, ni cierres)
  if extract(isodow from d) = 7 and not s.cuota_ring_sunday then return 0; end if;
  select max(x) into k from unnest(s.cuota_ring_times) x where x <= hm;
  if k is null then return 0; end if;
  sl := d::text || ' ' || k;
  if exists (select 1 from public.com_cuota_ticks where slot = sl) then return 0; end if;
  insert into public.com_cuota_ticks(slot) values (sl) on conflict do nothing;
  if not found then return 0; end if;
  begin
    r := public._com_cuota_run(d, k, k = (select min(x) from unnest(s.cuota_ring_times) x));
    update public.com_cuota_ticks set stats = r where slot = sl;
  exception when others then   -- nunca rompe la tarea por minuto (escalamientos, circuito, revisión comercial)
    update public.com_cuota_ticks set stats = jsonb_build_object('error', sqlerrm) where slot = sl;
    insert into public.audit_log(actor_id, action, target_type, target_id, after) values (null, 'COM_CUOTAS_HORARIO_ERROR', 'com_cuota_ticks', sl, jsonb_build_object('error', sqlerrm));
  end;
  return coalesce((r->>'alarmas')::int, 0);
end $$;

-- ---------- 5) correo del día N a los Administradores (mismo canal y plantilla que los correos de autorizaciones) ----------
create or replace function public._com_cuota_mail(e public.com_request_events) returns boolean language plpgsql security definer set search_path = '' as $$
declare q public.com_requests; ok text := '^[^[:space:]<>@,;]+@[^[:space:]<>@,;]+\.[^[:space:]<>@,;]+$'; p record;
begin
  if e.kind <> 'CUOTA_ATRASADA' then return false; end if;
  begin
    select * into q from public.com_requests where id = e.request_id;
    for p in select id, lower(btrim(email)) v from public.profiles where role = 'ADMIN' and status = 'ACTIVO' and not ('COMERCIAL' = any(coalesce(disabled_modules, '{}'))) order by full_name, id loop
      insert into public.com_decision_mail_outbox(event_id, request_id, recipient_user, recipient, kind, event_kind, request_number, state, error_code)
      values (e.id, q.id, p.id, p.v, 'APPROVER', e.kind, q.number, case when p.v ~ ok then 'PENDING' else 'SKIPPED' end, case when p.v is null or p.v !~ ok then 'APPROVER_WITHOUT_EMAIL' end) on conflict do nothing;
    end loop;
    insert into public.com_decision_mail_payloads(event_id, payload, source) values (e.id, public._com_decision_mail_payload(e.id), 'EVENTO') on conflict do nothing;
  exception when others then
    raise warning 'COM_CUOTA_MAIL_DEFERRED event=% (%)', e.id, sqlstate;   -- nunca bloquea: queda la incidencia al procesar
  end;
  return true;
end $$;
revoke all on function public._com_cuota_mail(public.com_request_events) from public, anon, authenticated;

-- ---------- 6) acciones (validadas en el SERVIDOR; versión + cerrojo de fila) ----------
create or replace function public._com_cuota_view(i public.com_installments, p_full boolean) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', i.id, 'request_id', i.request_id, 'number', r.number, 'client', r.client_snapshot->>'razon_social', 'cuit', r.client_snapshot->>'cuit', 'client_id', r.client_id,
    'order_ref', r.order_ref, 'n', i.n, 'of_n', i.of_n, 'due', i.due, 'amount', i.amount, 'paid', i.paid, 'pending', i.amount - i.paid, 'status', i.status,
    'promised_to', i.promised_to, 'prorrogas', i.prorrogas, 'rings', i.rings, 'last_ring_at', i.last_ring_at, 'notice_at', i.notice_at, 'mail7_at', i.mail7_at,
    'owner', public._com_label(i.owner_id), 'owner_id', i.owner_id, 'mine', i.owner_id = auth.uid(), 'closed_at', i.closed_at, 'closed_by', public._com_label(i.closed_by), 'closed_source', i.closed_source,
    'sc_confirmed_at', i.sc_confirmed_at, 'version', i.version, 'can_act', public._com_cuota_can_act(i),
    'receipts', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'path', x.path, 'mime', x.mime, 'size', x.size_bytes, 'amount', x.amount, 'paid_on', x.paid_on, 'method', x.method,
       'comment', x.comment, 'by', public._com_label(x.uploaded_by), 'at', x.uploaded_at) order by x.uploaded_at), '[]') from public.com_installment_receipts x where x.installment_id = i.id),
    'events', case when p_full then (select coalesce(jsonb_agg(jsonb_build_object('kind', e.kind, 'by', public._com_label(e.actor_id), 'at', e.at, 'detail', e.detail) order by e.id), '[]')
       from public.com_installment_events e where e.installment_id = i.id and e.kind <> 'TOQUE') end)
  from public.com_requests r where r.id = i.request_id $$;

-- listado: cuotas del período + TODAS las pendientes anteriores (las vencidas nunca desaparecen de la lista)
create or replace function public.com_cuotas(p_scope text, p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me public.profiles := public._com_active(); s public.com_settings; items jsonb;
begin
  perform public._com_require_session();
  if me.id is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_scope = 'MIS' and not coalesce(public.user_has_perm(me.id, 'com.request'), false) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_scope = 'TODAS' and not public._com_viewer() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_scope not in ('MIS', 'TODAS') or p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then raise exception 'BAD_RANGE' using errcode = '22023'; end if;
  select * into s from public.com_settings where id = 'DEFAULT';
  select coalesce(jsonb_agg(public._com_cuota_view(i, true) order by i.due, i.request_id, i.n), '[]') into items
    from (select * from public.com_installments c where (p_scope = 'TODAS' or c.owner_id = me.id) and c.status <> 'ANULADA'
            and ((c.due between p_from and p_to) or (c.status = 'PENDIENTE' and c.due < p_from) or (c.promised_to between p_from and p_to))
          order by c.due limit 1000) i;
  return jsonb_build_object('items', items, 'today', (now() at time zone 'America/Argentina/Buenos_Aires')::date, 'now', to_char(now() at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI'),
    'settings', jsonb_build_object('enabled', s.cuota_alarm_enabled, 'ring_times', s.cuota_ring_times, 'notice_days', s.cuota_notice_days, 'mail_day', s.cuota_mail_day, 'ring_sunday', s.cuota_ring_sunday,
      'max_prorroga_days', s.cuota_max_prorroga_days, 'max_prorrogas', s.cuota_max_prorrogas, 'sc_autoclose', s.cuota_sc_autoclose),
    'can_admin', public._com_admin(), 'can_view_all', public._com_viewer());
end $$;

create or replace function public.com_cuota_prorroga(p_id uuid, p_version int, p_until date, p_reason text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.profiles := public._com_active(); i public.com_installments; s public.com_settings; d date := (now() at time zone 'America/Argentina/Buenos_Aires')::date; a public.com_alarms; seqn int;
begin
  perform public._com_require_session();
  if me.id is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into i from public.com_installments where id = p_id for update;
  if not found or not public._com_cuota_can_act(i) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if i.status <> 'PENDIENTE' or i.version <> p_version then raise exception 'CONFLICT: la cuota cambió (estado %)', i.status using errcode = '40001'; end if;
  select * into s from public.com_settings where id = 'DEFAULT';
  if i.due > d then raise exception 'NOT_DUE: la cuota todavía no venció; la prórroga se pide desde el día del vencimiento' using errcode = '23514'; end if;
  if i.prorrogas >= s.cuota_max_prorrogas then raise exception 'MAX_PRORROGAS: ya se usaron las % prórrogas permitidas para esta cuota', s.cuota_max_prorrogas using errcode = '23514'; end if;
  if p_until is null or p_until <= d or p_until > d + s.cuota_max_prorroga_days then raise exception 'BAD_DATE: la prórroga tiene que ser entre mañana y % días', s.cuota_max_prorroga_days using errcode = '23514'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'REASON_REQUIRED: escribí el motivo' using errcode = '23514'; end if;
  update public.com_installments set promised_to = p_until, prorrogas = prorrogas + 1, version = version + 1 where id = i.id returning * into i;
  perform public._com_cuota_ev(i.id, 'PRORROGA', me.id, jsonb_build_object('hasta', p_until, 'motivo', left(btrim(p_reason), 500), 'numero', i.prorrogas));
  select coalesce(max(seq), 0) + 1 into seqn from public.com_request_events where request_id = i.request_id;
  insert into public.com_request_events(request_id, seq, kind, actor_id, actor_label, reason, terms_after)
  values (i.request_id, seqn, 'CUOTA_PRORROGA', me.id, public._com_label(me.id), left(btrim(p_reason), 500), jsonb_build_object('cuota', i.n, 'de', i.of_n, 'hasta', p_until));
  -- si la cuota era la única de la alarma de este horario, la alarma termina; si hay otras, sigue sonando por ellas
  for a in select * from public.com_alarms where initial_user = i.owner_id and cuota_slot is not null and status = 'PENDIENTE_ATENCION' for update loop
    if not exists (select 1 from jsonb_array_elements(a.cuota_items) x join public.com_installments c on c.id = (x->>'id')::uuid
                    where c.status = 'PENDIENTE' and (c.promised_to is null or c.promised_to <= d)) then
      update public.com_alarms set status = 'CANCELADA', version = version + 1 where id = a.id;
      insert into public.com_alarm_events(alarm_id, kind, actor_id, detail) values (a.id, 'CANCELADA', me.id, jsonb_build_object('motivo', 'SIN_CUOTAS_PENDIENTES'));
    end if;
  end loop;
  return public._com_cuota_view(i, true);
end $$;

-- cobro con RECIBO (obligatorio): el archivo ya está en el almacenamiento privado; menor al saldo = pago parcial (sigue sonando por lo que falta)
create or replace function public.com_cuota_cobro(p_id uuid, p_version int, p_path text, p_sha256 text, p_size bigint, p_mime text, p_amount numeric, p_paid_on date, p_method text, p_comment text, p_op_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.profiles := public._com_active(); i public.com_installments; prev public.com_installment_receipts; ok boolean; amt numeric := round(p_amount, 2); total boolean; seqn int; a public.com_alarms;
  d date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  perform public._com_require_session();
  if me.id is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into prev from public.com_installment_receipts where op_id = p_op_id;   -- reintento de la MISMA operación: misma respuesta
  if found then select * into i from public.com_installments where id = prev.installment_id; return public._com_cuota_view(i, true) || jsonb_build_object('repeated', true); end if;
  select * into i from public.com_installments where id = p_id for update;
  if not found or not public._com_cuota_can_act(i) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if i.status <> 'PENDIENTE' or i.version <> p_version then raise exception 'CONFLICT: la cuota cambió (estado %)', i.status using errcode = '40001'; end if;
  if p_path is distinct from ('R/' || i.id || '/' || p_sha256 || '.' || case p_mime when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' when 'application/pdf' then 'pdf' end) then
    raise exception 'BAD_RECEIPT: ruta del recibo inválida' using errcode = '23514'; end if;
  if to_regclass('storage.objects') is not null then
    execute 'select exists (select 1 from storage.objects where bucket_id = ''com-receipts'' and name = $1)' into ok using p_path;
    if not ok then raise exception 'RECEIPT_NOT_UPLOADED: el recibo todavía no está en el almacenamiento' using errcode = '23514'; end if;
  end if;
  if amt is null or amt <= 0 or amt > i.amount - i.paid + 0.004 then raise exception 'BAD_AMOUNT: el importe tiene que ser mayor a cero y no superar el saldo de la cuota (%)', to_char(i.amount - i.paid, 'FM999G999G990D00') using errcode = '23514'; end if;
  if p_paid_on is null or p_paid_on > d or p_paid_on < i.due - 60 then raise exception 'BAD_DATE: fecha de cobro inválida' using errcode = '23514'; end if;
  insert into public.com_installment_receipts(installment_id, path, sha256, size_bytes, mime, amount, paid_on, method, comment, uploaded_by, op_id)
  values (i.id, p_path, p_sha256, p_size, p_mime, amt, p_paid_on, upper(coalesce(p_method, 'OTRO')), nullif(left(btrim(coalesce(p_comment, '')), 500), ''), me.id, p_op_id);
  total := i.paid + amt >= i.amount - 0.004;
  update public.com_installments set paid = least(amount, paid + amt), status = case when total then 'COBRADA' else status end, closed_at = case when total then now() end,
         closed_by = case when total then me.id end, closed_source = case when total then 'RECIBO' end, version = version + 1 where id = i.id returning * into i;
  perform public._com_cuota_ev(i.id, case when total then 'COBRADA' else 'PAGO_PARCIAL' end, me.id, jsonb_build_object('importe', amt, 'fecha', p_paid_on, 'medio', upper(coalesce(p_method, 'OTRO')), 'saldo', i.amount - i.paid));
  select coalesce(max(seq), 0) + 1 into seqn from public.com_request_events where request_id = i.request_id;
  insert into public.com_request_events(request_id, seq, kind, actor_id, actor_label, reason, terms_after)
  values (i.request_id, seqn, case when total then 'CUOTA_COBRADA' else 'CUOTA_PAGO_PARCIAL' end, me.id, public._com_label(me.id), nullif(left(btrim(coalesce(p_comment, '')), 500), ''),
          jsonb_build_object('cuota', i.n, 'de', i.of_n, 'importe', amt, 'fecha', p_paid_on, 'medio', upper(coalesce(p_method, 'OTRO')), 'saldo', i.amount - i.paid));
  if total then   -- la alarma pendiente termina si ya no le quedan cuotas por cobrar
    for a in select * from public.com_alarms where initial_user = i.owner_id and cuota_slot is not null and status = 'PENDIENTE_ATENCION' for update loop
      if not exists (select 1 from jsonb_array_elements(a.cuota_items) x join public.com_installments c on c.id = (x->>'id')::uuid
                      where c.status = 'PENDIENTE' and (c.promised_to is null or c.promised_to <= d)) then
        update public.com_alarms set status = 'CANCELADA', version = version + 1 where id = a.id;
        insert into public.com_alarm_events(alarm_id, kind, actor_id, detail) values (a.id, 'CANCELADA', me.id, jsonb_build_object('motivo', 'CUOTAS_COBRADAS'));
      end if;
    end loop;
  end if;
  return public._com_cuota_view(i, true);
end $$;

-- deshacer un cobro (solo Administración, con motivo): la cuota vuelve a pendiente; los recibos quedan en el historial
create or replace function public.com_cuota_deshacer(p_id uuid, p_version int, p_reason text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.profiles := public._com_active(); i public.com_installments;
begin
  perform public._com_require_session();
  if not public._com_admin() then raise exception 'FORBIDDEN: solo Administración' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'REASON_REQUIRED: escribí el motivo' using errcode = '23514'; end if;
  select * into i from public.com_installments where id = p_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if i.status <> 'COBRADA' or i.version <> p_version then raise exception 'CONFLICT: la cuota cambió (estado %)', i.status using errcode = '40001'; end if;
  update public.com_installments set status = 'PENDIENTE', paid = 0, closed_at = null, closed_by = null, closed_source = null, sc_confirmed_at = null, mail7_at = null, version = version + 1 where id = i.id returning * into i;
  perform public._com_cuota_ev(i.id, 'COBRO_DESHECHO', me.id, jsonb_build_object('motivo', left(btrim(p_reason), 500)));
  return public._com_cuota_view(i, true);
end $$;

create or replace function public.com_cuota_set_settings(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me public.profiles := public._com_active(); s public.com_settings; t text[];
begin
  perform public._com_require_session();
  if not public._com_admin() then raise exception 'FORBIDDEN: solo Administración' using errcode = '42501'; end if;
  select * into s from public.com_settings where id = 'DEFAULT' for update;
  if p ? 'ring_times' then
    t := array(select distinct x from jsonb_array_elements_text(p->'ring_times') x order by 1);
    if cardinality(t) < 1 or cardinality(t) > 4 or exists (select 1 from unnest(t) x where x !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then raise exception 'BAD_TIMES: entre 1 y 4 horarios HH:MM' using errcode = '23514'; end if;
  end if;
  update public.com_settings set
    cuota_alarm_enabled = coalesce((p->>'enabled')::boolean, cuota_alarm_enabled), cuota_ring_times = coalesce(t, cuota_ring_times),
    cuota_notice_days = coalesce((p->>'notice_days')::int, cuota_notice_days), cuota_mail_day = coalesce((p->>'mail_day')::int, cuota_mail_day),
    cuota_ring_sunday = coalesce((p->>'ring_sunday')::boolean, cuota_ring_sunday), cuota_max_prorroga_days = coalesce((p->>'max_prorroga_days')::int, cuota_max_prorroga_days),
    cuota_max_prorrogas = coalesce((p->>'max_prorrogas')::int, cuota_max_prorrogas), cuota_sc_autoclose = coalesce((p->>'sc_autoclose')::boolean, cuota_sc_autoclose),
    cuota_updated_by = me.id, cuota_updated_at = now() where id = 'DEFAULT';
  insert into public.audit_log(actor_id, action, target_type, target_id, before, after) values (me.id, 'COM_CUOTAS_CONFIG', 'com_settings', 'DEFAULT',
    jsonb_build_object('enabled', s.cuota_alarm_enabled, 'ring_times', s.cuota_ring_times, 'notice_days', s.cuota_notice_days, 'mail_day', s.cuota_mail_day, 'ring_sunday', s.cuota_ring_sunday,
      'max_prorroga_days', s.cuota_max_prorroga_days, 'max_prorrogas', s.cuota_max_prorrogas, 'sc_autoclose', s.cuota_sc_autoclose), p);
  return (select public.com_cuotas('TODAS', (now() at time zone 'America/Argentina/Buenos_Aires')::date, (now() at time zone 'America/Argentina/Buenos_Aires')::date) - 'items');
end $$;

-- INFORME «Comportamiento de pago» por cliente (cuotas vencidas en el período). A término = cobrada (recibo o Saldo comprobante) el día del
-- vencimiento o antes. Prórroga cumplida = cobrada a más tardar el día prometido. Comercial: solo sus cuotas; Administración / Encargado: todas.
create or replace function public.com_cuota_report(p_from date, p_to date, p_client uuid default null) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me public.profiles := public._com_active(); todas boolean := public._com_viewer(); d date := (now() at time zone 'America/Argentina/Buenos_Aires')::date; res jsonb;
begin
  perform public._com_require_session();
  if me.id is null or not (todas or coalesce(public.user_has_perm(me.id, 'com.request'), false)) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 740 then raise exception 'BAD_RANGE' using errcode = '22023'; end if;
  with c as (
    select i.*, r.client_id, r.client_snapshot->>'razon_social' cli, r.client_snapshot->>'cuit' cuit, r.number,
      coalesce((select max(x.paid_on) from public.com_installment_receipts x where x.installment_id = i.id), i.closed_at::date) pago,
      (select count(*) from public.com_installment_events e where e.installment_id = i.id and e.kind = 'PRORROGA') npr,
      (select count(*) from public.com_installment_events e where e.installment_id = i.id and e.kind = 'PRORROGA'
          and i.status = 'COBRADA' and coalesce((select max(x.paid_on) from public.com_installment_receipts x where x.installment_id = i.id), i.closed_at::date) <= (e.detail->>'hasta')::date) npr_ok
    from public.com_installments i join public.com_requests r on r.id = i.request_id
    where i.status <> 'ANULADA' and i.due between p_from and least(p_to, d) and (todas or i.owner_id = me.id) and (p_client is null or r.client_id = p_client)),
  x as (select *, case when status = 'COBRADA' then greatest(0, pago - due) else d - due end atraso from c)
  select jsonb_build_object(
    'totales', (select jsonb_build_object('cuotas', count(*), 'importe', coalesce(sum(amount), 0), 'a_termino', count(*) filter (where status = 'COBRADA' and pago <= due),
       'atraso_promedio', round(avg(atraso) filter (where status = 'COBRADA' and pago > due), 1), 'prorrogas', coalesce(sum(npr), 0), 'prorrogas_cumplidas', coalesce(sum(npr_ok), 0),
       'pendientes', count(*) filter (where status = 'PENDIENTE'), 'importe_pendiente', coalesce(sum(amount - paid) filter (where status = 'PENDIENTE'), 0)) from x),
    'clientes', (select coalesce(jsonb_agg(z order by (z->>'pendientes')::int desc, z->>'cliente'), '[]') from (
       select jsonb_build_object('client_id', client_id, 'cliente', min(cli), 'cuit', min(cuit), 'cuotas', count(*), 'a_termino', count(*) filter (where status = 'COBRADA' and pago <= due),
         'atraso_promedio', round(avg(atraso) filter (where status = 'COBRADA' and pago > due), 1), 'prorrogas', sum(npr), 'prorrogas_cumplidas', sum(npr_ok),
         'pendientes', count(*) filter (where status = 'PENDIENTE'), 'importe_pendiente', coalesce(sum(amount - paid) filter (where status = 'PENDIENTE'), 0),
         'ultimo_pago', max(pago) filter (where status = 'COBRADA'), 'atrasos', jsonb_agg(atraso order by due)) z from x group by client_id) w),
    'movimientos', case when p_client is not null then (select coalesce(jsonb_agg(jsonb_build_object('at', e.at, 'kind', e.kind, 'by', public._com_label(e.actor_id), 'detail', e.detail,
        'cuota', c.n || '/' || c.of_n, 'number', c.number) order by e.at desc), '[]') from (select * from c) c join public.com_installment_events e on e.installment_id = c.id where e.kind <> 'TOQUE') end)
  into res;
  return res;
end $$;

-- ---------- 7) recibos en almacenamiento PRIVADO (si existe el esquema de Storage): sin URL pública, sin modificar ni borrar ----------
create or replace function public._com_cuota_receipt_ok(p_name text, p_write boolean) returns boolean language plpgsql stable security definer set search_path = public as $$
declare i public.com_installments;
begin
  if p_name !~ '^R/[0-9a-f-]{36}/[0-9a-f]{64}\.(jpg|png|webp|pdf)$' then return false; end if;
  select * into i from public.com_installments where id = split_part(p_name, '/', 2)::uuid;
  if not found then return false; end if;
  return case when p_write then i.status = 'PENDIENTE' and public._com_cuota_can_act(i) else public._com_cuota_can_see(i) end;
end $$;
do $st$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values ('com-receipts', 'com-receipts', false, 3145728, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
      on conflict (id) do update set public = false;
    execute 'drop policy if exists com_receipts_insert on storage.objects';
    execute 'drop policy if exists com_receipts_select on storage.objects';
    execute $p$create policy com_receipts_insert on storage.objects for insert to authenticated with check (bucket_id = 'com-receipts' and public._com_cuota_receipt_ok(name, true))$p$;
    execute $p$create policy com_receipts_select on storage.objects for select to authenticated using (bucket_id = 'com-receipts' and public._com_cuota_receipt_ok(name, false))$p$;
  end if;
end $st$;

-- ---------- 8) ampliaciones verificadas de funciones existentes ----------
do $install$ declare f text; begin
  -- tarea por minuto: el horario de cuotas (una consulta; el trabajo dos veces por día)
  f := replace(pg_get_functiondef('public.com_alarm_escalate_due()'::regprocedure), '  n := n + public._com_alarm_rotate_due();',
    '  n := n + public._com_alarm_rotate_due();' || chr(10) || '  n := n + public._com_cuota_due();   -- 16/12: cuotas a cobrar (9:30 / 15:30)');
  if strpos(f, '_com_cuota_due()') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR com_alarm_escalate_due'; end if;
  execute f;
  -- la alarma de cobro suena SOLO para el comercial responsable (sin permiso de aprobar) y trae la lista de cuotas
  f := pg_get_functiondef('public._com_alarm_view(public.com_alarms,uuid)'::regprocedure);
  f := replace(f, '''ring'', a.status = ''PENDIENTE_ATENCION'' and (p_me = a.initial_user or p_me = any(a.escalated_to)) and (public.user_has_perm(p_me, ''com.approve'') or (a.review_stage',
    '''cuotas'', a.cuota_items, ''cuota_slot'', a.cuota_slot,   -- 16/12: cuotas a cobrar' || chr(10) ||
    '    ''ring'', a.status = ''PENDIENTE_ATENCION'' and (a.cuota_slot is null or p_me = a.initial_user) and (p_me = a.initial_user or p_me = any(a.escalated_to)) and (a.cuota_slot is not null or public.user_has_perm(p_me, ''com.approve'') or (a.review_stage');
  if strpos(f, 'a.cuota_slot is not null or public.user_has_perm') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR _com_alarm_view'; end if;
  execute f;
  f := replace(pg_get_functiondef('public._com_alarm_role(public.com_alarms,uuid)'::regprocedure), '  select case' || chr(10) || '    when a.review_stage then',
    '  select case' || chr(10) || '    when a.cuota_slot is not null then (case when p_me = a.initial_user and public.user_has_perm(p_me, ''com.request'') then ''COMERCIAL_CUOTA'' end)   -- 16/12: solo el responsable' || chr(10) ||
    '    when a.review_stage then');
  if strpos(f, 'COMERCIAL_CUOTA') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR _com_alarm_role'; end if;
  execute f;
  f := replace(pg_get_functiondef('public.push_recipient_allowed(uuid)'::regprocedure), '((r.id = a.initial_user or r.id = any(a.escalated_to)) and public.user_has_perm(r.id, ''com.approve''))',
    '(a.cuota_slot is not null and r.id = a.initial_user and public.user_has_perm(r.id, ''com.request''))   -- 16/12: cuotas a cobrar' || chr(10) ||
    '     or (a.cuota_slot is null and (r.id = a.initial_user or r.id = any(a.escalated_to)) and public.user_has_perm(r.id, ''com.approve''))');
  if strpos(f, 'a.cuota_slot is not null and r.id = a.initial_user') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR push_recipient_allowed'; end if;
  execute f;
  f := replace(pg_get_functiondef('public.queue_notification_push()'::regprocedure), '''COM_ALARMA'',''COM_ALARMA_ESCALADA'',''COM_ALARMA_ATENDIDA'') then',
    '''COM_ALARMA'',''COM_ALARMA_ESCALADA'',''COM_ALARMA_ATENDIDA'',''COM_CUOTA_AVISO'') then   -- 16/12: aviso previo de cuotas');
  if strpos(f, 'COM_CUOTA_AVISO') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR queue_notification_push'; end if;
  execute f;
  f := replace(pg_get_functiondef('public._com_mail_event()'::regprocedure), ' IF public._com_review_mail(NEW) THEN RETURN NEW; END IF;',
    ' IF public._com_review_mail(NEW) THEN RETURN NEW; END IF;' || chr(10) || ' IF public._com_cuota_mail(NEW) THEN RETURN NEW; END IF;   -- 16/12: cuota con N días de atraso (a Administración)');
  if strpos(f, '_com_cuota_mail(NEW)') = 0 then raise exception 'NO_SE_PUDO_AMPLIAR _com_mail_event'; end if;
  execute f;
end $install$;

-- ---------- 9) cuotas de las financiaciones YA aprobadas que todavía no vencieron (las vencidas no se cargan: no se sabe si se cobraron) ----------
do $bf$ declare q public.com_requests; d date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  for q in select * from public.com_requests where kind = 'FINANCIACION' and status in ('APROBADA', 'APROBADA_MOD')
      and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(coalesce(final_terms, current_terms)->'schedule') = 'array' then coalesce(final_terms, current_terms)->'schedule' else '[]' end) x where (x->>'due')::date >= d) loop
    perform public._com_cuotas_create(q, d);
  end loop;
end $bf$;

-- ---------- 10) privilegios ----------
do $$ declare f text; begin
  foreach f in array array['_com_cuota_ev(uuid,text,uuid,jsonb)', '_com_cuota_can_see(public.com_installments)', '_com_cuota_can_act(public.com_installments)', '_com_cuota_owner(public.com_requests)',
      '_com_cuotas_create(public.com_requests,date)', '_com_cuotas_on_status()', '_com_cuota_sc_paid(uuid)', '_com_cuota_run(date,text,boolean)', '_com_cuota_due()', '_com_cuota_view(public.com_installments,boolean)',
      '_com_cuota_immutable()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
  execute 'revoke all on function public._com_cuota_receipt_ok(text,boolean) from public, anon';
  execute 'grant execute on function public._com_cuota_receipt_ok(text,boolean) to authenticated';   -- políticas de Storage
  foreach f in array array['com_cuotas(text,date,date)', 'com_cuota_prorroga(uuid,integer,date,text)', 'com_cuota_cobro(uuid,integer,text,text,bigint,text,numeric,date,text,text,text)',
      'com_cuota_deshacer(uuid,integer,text)', 'com_cuota_set_settings(jsonb)', 'com_cuota_report(date,date,uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
commit;
