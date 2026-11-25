-- =====================================================================================================================
-- PROPUESTA · AUTORIZACIONES COMERCIALES · DOCUMENTO DNI (además de CUIT/CUIL) · NO APLICADA. Después de 000100 a 001300.
-- Problema verificado con el informe real de cuenta corriente: la columna «CUIT» de Cianbox trae CUIT/CUIL o DNI, y com_ingest DESCARTABA toda fila
-- sin CUIT válido («sin_cuit»): un cliente con DNI quedaba sin historial, aunque se lo encontrara y se le pudiera crear la solicitud.
-- Corrección (sin cambiar el esquema):
--  · _com_doc_key(texto): CUIT/CUIL con dígito verificador → sus 11 dígitos (IGUAL que hoy); DNI de 7 u 8 dígitos (sin ceros a la izquierda, no
--    genérico como 99999999) → «DNI:nnnnnnnn». Vacío o malformado → nada. NUNCA se deriva un CUIT de un DNI: el tipo queda explícito en la clave.
--  · _com_client_doc_key(cliente): su CUIT si lo tiene; si no, su DNI válido como «DNI:…» SOLO si ningún otro cliente activo comparte ese DNI
--    (ante la ambigüedad no se atribuye nada). Las coincidencias son SIEMPRE por documento exacto, nunca por nombre.
--  · com_ingest conserva las filas con DNI válido y cruza el padrón por clave; el KPI, el saldo de cuenta corriente y el estado de fuentes usan la
--    clave del cliente. Los clientes con CUIT siguen exactamente igual. El KPI sigue DESHABILITADO; el saldo sigue NO VERIFICADO.
-- =====================================================================================================================
BEGIN;
SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '60s';
DO $guard$ BEGIN
  IF to_regprocedure('public.com_ingest(text,jsonb,jsonb)') IS NULL OR to_regprocedure('public._cuit_valid(text)') IS NULL THEN
    RAISE EXCEPTION 'DEPENDENCIA_FALTANTE: aplicar antes el módulo comercial hasta 001300. No se modificó nada.'; END IF;
  IF to_regprocedure('public._com_doc_key(text)') IS NOT NULL THEN RAISE EXCEPTION 'YA_APLICADA. No se modificó nada.'; END IF;
  IF md5(pg_get_functiondef('public._com_kpi_raw(uuid,timestamptz)'::regprocedure)) <> 'b6e2817fc5bd7c1e09ad7ef35e442b63' THEN RAISE EXCEPTION 'BASE_CAMBIADA: _com_kpi_raw no coincide con la versión publicada. No se modificó nada.'; END IF;
  IF md5(pg_get_functiondef('public.com_client_finance(uuid)'::regprocedure)) <> '568d98674e35b2884607fd6fca85e36b' THEN RAISE EXCEPTION 'BASE_CAMBIADA: com_client_finance no coincide con la versión publicada. No se modificó nada.'; END IF;
  IF md5(pg_get_functiondef('public.com_sources_status()'::regprocedure)) <> '9aba93c5bbc9f5202df34595edb28fbc' THEN RAISE EXCEPTION 'BASE_CAMBIADA: com_sources_status no coincide con la versión publicada. No se modificó nada.'; END IF;
  IF md5(pg_get_functiondef('public.com_ingest(text,jsonb,jsonb)'::regprocedure)) <> 'afcc1f9ab96df7ba8962909894061e92' THEN RAISE EXCEPTION 'BASE_CAMBIADA: com_ingest no coincide con la versión publicada. No se modificó nada.'; END IF;
  IF md5(pg_get_functiondef('public.com_import_clients(text,text,jsonb)'::regprocedure)) <> '7a01ddd5cab6251d33d8ecd21511d959' THEN RAISE EXCEPTION 'BASE_CAMBIADA: com_import_clients no coincide con la versión publicada. No se modificó nada.'; END IF;
END $guard$;
-- V3 · RESPALDO de las definiciones VIGENTES que se reemplazan: la reversión restaura EXACTAMENTE esto (sea cual sea la versión publicada)
create table if not exists public.com_v3_fn_backup(firma text primary key, def text not null, md5 text not null, saved_at timestamptz not null default now());
alter table public.com_v3_fn_backup enable row level security;
revoke all on public.com_v3_fn_backup from public, anon, authenticated;
delete from public.com_v3_fn_backup;
insert into public.com_v3_fn_backup(firma, def, md5)
  select f, pg_get_functiondef(f::regprocedure), md5(pg_get_functiondef(f::regprocedure))
  from unnest(array['public._com_kpi_raw(uuid,timestamptz)','public.com_client_finance(uuid)','public.com_sources_status()','public.com_ingest(text,jsonb,jsonb)','public.com_import_clients(text,text,jsonb)']) f;

create function public._com_doc_key(p text) returns text language plpgsql immutable set search_path = public as $$
declare d text := regexp_replace(coalesce(p, ''), '\D', '', 'g'); n text;
begin
  -- V2 · se valida el TEXTO ORIGINAL: solo dígitos, espacios, puntos, guiones o barras. «12X345678» se RECHAZA (nunca se quita la letra)
  if coalesce(p, '') ~ '[^0-9[:space:].\-/]' then return null; end if;
  if d = '' then return null; end if;
  if length(d) = 11 then return case when public._cuit_valid(d) then d end; end if;   -- CUIT/CUIL: igual que hoy (11 dígitos válidos o nada)
  n := ltrim(d, '0');
  if n ~ '^\d{7,8}$' and n !~ '^(\d)\1+$' then return 'DNI:' || n; end if;           -- DNI de 7 u 8 dígitos, no genérico (99999999…)
  return null;
end; $$;

create function public._com_client_doc_key(c public.com_clients, p_unique boolean default true) returns text language plpgsql stable set search_path = public as $$
declare k text;
begin
  if c.cuit is not null then return c.cuit; end if;                                      -- clientes con CUIT: EXACTAMENTE como hoy
  if c.doc_type is distinct from 'DNI' then return null; end if;
  k := public._com_doc_key(c.doc_number);
  if k is null or k not like 'DNI:%' then return null; end if;                            -- un número con tipo DNI nunca se toma como CUIT
  if p_unique and exists (select 1 from public.com_clients x where x.id <> c.id and x.status <> 'BAJA' and x.cuit is null and x.doc_type = 'DNI'
                          and public._com_doc_key(x.doc_number) = k) then return null; end if;   -- DNI compartido: AMBIGUO, no se atribuye
  return k;
end; $$;
-- ===================== V3 · LÓGICA ÚNICA por fila (importación y recuperación deciden exactamente lo mismo) =====================
-- Filas RETENIDAS: la PWA anterior manda solo el documento normalizado; si parece DNI no se sabe si el lector quitó una letra → no se atribuye.
create table if not exists public.com_ingest_held_rows(
  ingest_id bigint not null references public.com_ingests(id), batch int not null, idx int not null,
  motivo text not null check (motivo in ('DNI_SIN_ORIGINAL', 'ATRIBUIDO_SIN_FILA_VALIDA')), client_name text, doc_digits text, comp text, row jsonb not null,
  created_at timestamptz not null default now(), resolved_at timestamptz, resolved_by text,
  primary key (ingest_id, batch, idx));
-- Avance de la RECUPERACIÓN por lote (idempotente, retomable, serializado por carga)
create table if not exists public.com_recovery_progress(
  ingest_id bigint not null references public.com_ingests(id), desde int not null check (desde >= 0), filas int not null check (filas >= 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'), resultado jsonb not null, at timestamptz not null default now(),
  primary key (ingest_id, desde));
-- Comprobantes CREADOS por la recuperación y claves VÁLIDAS que trae el original de cada carga (para no reaplicar lo ya cruzado y detectar lo dudoso)
create table if not exists public.com_recovery_docs(doc_key text primary key, ingest_id bigint not null references public.com_ingests(id), at timestamptz not null default now());
create table if not exists public.com_recovery_seen(ingest_id bigint not null references public.com_ingests(id), doc_key text not null, primary key (ingest_id, doc_key));
alter table public.com_recovery_docs enable row level security; alter table public.com_recovery_seen enable row level security;
revoke all on public.com_recovery_docs, public.com_recovery_seen from public, anon, authenticated;
alter table public.com_ingest_held_rows enable row level security; alter table public.com_recovery_progress enable row level security;
revoke all on public.com_ingest_held_rows, public.com_recovery_progress from public, anon, authenticated;
grant select on public.com_ingest_held_rows, public.com_recovery_progress to service_role;

-- Documento de UNA fila: PWA nueva (trae cuit_raw) → se valida el ORIGINAL (si contradice al normalizado, manda el original).
-- PWA anterior (solo «cuit» normalizado) → con apariencia de DNI queda RETENIDA (DNI_SIN_ORIGINAL); un CUIT/CUIL válido, como siempre.
create function public._com_row_doc(r jsonb) returns jsonb language plpgsql immutable set search_path = public as $$
declare k text;
begin
  if r ? 'cuit_raw' then
    k := public._com_doc_key(r->>'cuit_raw');
    return jsonb_build_object('key', k, 'motivo', case when k is not null then null when coalesce(btrim(r->>'cuit_raw'), '') = '' then 'SIN_DOCUMENTO' else 'DOCUMENTO_INVALIDO' end);
  end if;
  k := public._com_doc_key(regexp_replace(coalesce(r->>'cuit', ''), '\D', '', 'g'));
  if k like 'DNI:%' then return jsonb_build_object('key', null, 'motivo', 'DNI_SIN_ORIGINAL'); end if;
  return jsonb_build_object('key', k, 'motivo', case when k is null then 'SIN_DOCUMENTO' end);
end; $$;

-- Clave de un comprobante (documento|número|parte): UNA sola definición para la importación y la recuperación
create function public._com_doc_row_key(cu text, r jsonb) returns text language sql immutable set search_path = public as $$
  -- WORK-K02: la PARTE se identifica como en el Constructor (financing.js partKey): número de cuota y, si no hay, vencimiento
  select cu || '|' || coalesce(nullif(r->>'n', ''), upper(regexp_replace(coalesce(r->>'comp', ''), '[\s\[\]\-_.()]', '', 'g'))) || '|'
    || coalesce(nullif(btrim(r->>'q'), ''), case when nullif(btrim(r->>'due'), '') is not null then 'V' || btrim(r->>'due') end, '-');
$$;
revoke all on function public._com_doc_row_key(text, jsonb) from public, anon, authenticated;

-- Aplica UNA fila de UNA carga (saldo de cuenta corriente o comprobante). La usan com_ingest y la recuperación.
-- Una carga ANTERIOR (recuperación) nunca pisa el saldo ni la última carga de una posterior; la primera carga que lo vio queda como la más antigua.
create function public._com_apply_row(g public.com_ingests, r jsonb, cu text) returns text language plpgsql set search_path = public as $$
declare nm text := nullif(btrim(r->>'c'), ''); pre text; cls text; amt numeric; dt date; k text; d public.com_sc_documents; nuevo boolean;
begin
  if g.kind = 'CC' then
    insert into public.com_cc_balances(ingest_id, cuit, client_name, saldo, localidad) values (g.id, cu, nm, (r->>'saldo')::numeric, nullif(btrim(r->>'localidad'), ''))
      on conflict (ingest_id, cuit) do update set saldo = excluded.saldo;   -- en la MISMA carga gana el último registro (como siempre)
    return 'CC';
  end if;
  pre := upper(left(regexp_replace(coalesce(r->>'comp', ''), '^\s+', ''), 3)); select class into cls from public.com_comp_types where prefix = pre;
  amt := coalesce((r->>'m')::numeric, (r->>'ve')::numeric); dt := nullif(r->>'d', '')::date;
  k := public._com_doc_row_key(cu, r);
  perform pg_advisory_xact_lock(hashtextextended('com-doc|'||k,0));
  select * into d from public.com_sc_documents where doc_key = k for update;
  if not found then
    insert into public.com_sc_documents(doc_key, cuit, client_name, comp, comp_n, prefix, class, cuota, doc_date, due, amount, last_saldo, first_ingest_id, last_ingest_id, status)
    values (k, cu, nm, left(r->>'comp', 80), split_part(k, '|', 2), pre, cls, nullif(btrim(r->>'q'), ''), dt, nullif(r->>'due', '')::date, amt, (r->>'s')::numeric, g.id, g.id,
      case when cls is null then 'SIN_CLASIFICAR' when amt is null then 'SIN_IMPORTE' when dt is null then 'SIN_FECHA' else 'OK' end);
    if cls is null then
      insert into public.com_reconciliation_issues(ingest_id, cuit, doc_key, kind, detail) values (g.id, cu, k, 'TIPO_SIN_CLASIFICAR', jsonb_build_object('prefijo', pre, 'comprobante', r->>'comp')) on conflict do nothing;
      return 'ADD_UNK';
    end if;
    return 'ADD';
  end if;
  nuevo := g.id >= d.last_ingest_id;   -- importación normal: SIEMPRE verdadero (es la carga más reciente) → comportamiento idéntico al anterior
  if d.amount is distinct from amt or d.doc_date is distinct from dt then   -- el MISMO comprobante con otro importe/fecha: a conciliación, fuera del KPI
    update public.com_sc_documents set status = 'CONFLICTO', conflict = coalesce(conflict, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('ingest', g.id, 'importe', amt, 'fecha', dt)),
      last_ingest_id = greatest(last_ingest_id, g.id), first_ingest_id = least(first_ingest_id, g.id), seen_count = seen_count + 1,
      last_seen_at = case when nuevo then now() else last_seen_at end, last_saldo = case when nuevo then (r->>'s')::numeric else last_saldo end where doc_key = k;
    insert into public.com_reconciliation_issues(ingest_id, cuit, doc_key, kind, detail) values (g.id, cu, k, 'IMPORTE_CAMBIADO', jsonb_build_object('antes', jsonb_build_object('importe', d.amount, 'fecha', d.doc_date), 'ahora', jsonb_build_object('importe', amt, 'fecha', dt))) on conflict do nothing;
    return 'CONF';
  end if;
  update public.com_sc_documents set last_ingest_id = greatest(last_ingest_id, g.id), first_ingest_id = least(first_ingest_id, g.id), seen_count = seen_count + 1,
    last_seen_at = case when nuevo then now() else last_seen_at end, last_saldo = case when nuevo then (r->>'s')::numeric else last_saldo end where doc_key = k;
  return 'SEEN';
end; $$;

-- Conciliación con el PADRÓN de los documentos de UNA carga (solo informa diferencias: nunca atribuye). La usan com_ingest y el cierre
-- de la recuperación (p_solo_dni: los CUIT ya se conciliaron en su carga). Mismo texto que tenía com_ingest, con la clave del cliente.
create function public._com_reconcile_padron(p_ingest_id bigint, p_solo_dni boolean) returns void language plpgsql set search_path = public as $$
declare r jsonb; c public.com_clients;
begin
  for r in select jsonb_build_object('cuit', cuit, 'name', max(client_name)) from public.com_sc_documents where last_ingest_id = p_ingest_id and (not p_solo_dni or cuit like 'DNI:%') group by cuit loop
    select * into c from public.com_clients x where public._com_client_doc_key(x, false) = r->>'cuit' and x.status <> 'BAJA' order by x.status limit 1;
    if not found then insert into public.com_reconciliation_issues(ingest_id, cuit, kind, detail) values (p_ingest_id, r->>'cuit', 'CUIT_NO_EN_PADRON', jsonb_build_object('nombre', r->>'name')) on conflict do nothing;
    elsif c.status = 'REVISION' then insert into public.com_reconciliation_issues(ingest_id, cuit, kind, detail, client_id) values (p_ingest_id, r->>'cuit', 'CUIT_EN_REVISION', jsonb_build_object('nombre', r->>'name'), c.id) on conflict do nothing;
    elsif coalesce(r->>'name', '') <> '' and public._com_norm(r->>'name') not in (public._com_norm(c.razon_social), public._com_norm(c.nombre)) then
      insert into public.com_reconciliation_issues(ingest_id, cuit, kind, detail, client_id) values (p_ingest_id, r->>'cuit', 'NOMBRE_DISTINTO', jsonb_build_object('en_carga', r->>'name', 'en_padron', c.razon_social), c.id) on conflict do nothing; end if;
  end loop;
end; $$;
revoke all on function public._com_reconcile_padron(bigint, boolean) from public, anon, authenticated;

-- RECUPERACIÓN de UN LOTE de una carga histórica desde el RESPALDO del original (filas del lector de la app, con su texto ORIGINAL).
-- Solo DNI válidos (los CUIT ya se aplicaron en su carga); misma lógica que com_ingest. Idempotente por (carga, desde): un lote ya
-- aplicado NO se reaplica; si llega DISTINTO se rechaza. La carga se bloquea: dos recuperaciones concurrentes se serializan.
create function public.com_recover_dni(p_ingest_id bigint, p_desde int, p_rows jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare g public.com_ingests; pr public.com_recovery_progress; h text; r jsonb; dk jsonb; v text; k text;
  ins int := 0; seen int := 0; conf int := 0; otros int := 0; san int := 0; unk int := 0; cc int := 0; previos int := 0;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or p_desde is null or p_desde < 0 then raise exception 'FILAS_INVALIDAS' using errcode = '22023'; end if;
  select * into g from public.com_ingests where id = p_ingest_id for update;
  if not found or g.status <> 'OK' then raise exception 'CARGA_NO_RECUPERABLE: la carga % no existe o no terminó', p_ingest_id using errcode = '22023'; end if;
  h := encode(sha256(convert_to(p_rows::text, 'UTF8')), 'hex');   -- huella del lote calculada por el SERVIDOR
  select * into pr from public.com_recovery_progress where ingest_id = g.id and desde = p_desde;
  if found then
    if pr.sha256 <> h or pr.filas <> jsonb_array_length(p_rows) then raise exception 'RESPALDO_DISTINTO: el lote % de la carga % ya se recuperó con otro contenido', p_desde, g.id using errcode = '22023'; end if;
    return jsonb_build_object('ingest_id', g.id, 'desde', p_desde, 'estado', 'YA_APLICADO', 'agregados', 0, 'repetidos', 0, 'conflictos', 0);
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if g.kind = 'SC' and coalesce((r->>'san')::boolean, false) then san := san + 1; continue; end if;
    if not (r ? 'cuit_raw') then raise exception 'FILA_SIN_ORIGINAL: la recuperación exige el texto original de la celda (lector de la app)' using errcode = '22023'; end if;
    dk := public._com_row_doc(r);
    if dk->>'key' is null or dk->>'key' not like 'DNI:%' then otros := otros + 1; continue; end if;   -- CUIT ya aplicado en su carga; inválido: igual que la importación
    if g.kind = 'SC' then
      k := public._com_doc_row_key(dk->>'key', r);
      insert into public.com_recovery_seen(ingest_id, doc_key) values (g.id, k) on conflict do nothing;   -- fila VÁLIDA en el original
      -- la versión ANTERIOR ya cruzó esta clave de DNI en esta carga (o antes): no se reaplica (evita contar dos veces)
      if exists(select 1 from public.com_sc_documents d where d.cuit = dk->>'key' and d.first_ingest_id <= g.id
                and not exists(select 1 from public.com_recovery_docs rd where rd.doc_key = d.doc_key)) then previos := previos + 1; continue; end if;
    end if;
    v := public._com_apply_row(g, r, dk->>'key');
    if v in ('ADD', 'ADD_UNK') then ins := ins + 1; insert into public.com_recovery_docs(doc_key, ingest_id) values (k, g.id) on conflict do nothing; end if;
    if v = 'ADD_UNK' then unk := unk + 1; end if;
    if v in ('SEEN', 'CONF') then seen := seen + 1; end if; if v = 'CONF' then conf := conf + 1; end if; if v = 'CC' then cc := cc + 1; end if;
  end loop;
  insert into public.com_recovery_progress(ingest_id, desde, filas, sha256, resultado)
  values (g.id, p_desde, jsonb_array_length(p_rows), h, jsonb_build_object('agregados', ins, 'repetidos', seen, 'conflictos', conf, 'saldos_cc', cc, 'no_dni', otros, 'saldo_anterior', san, 'sin_clasificar', unk, 'ya_cruzadas', previos));
  return jsonb_build_object('ingest_id', g.id, 'desde', p_desde, 'estado', 'APLICADO', 'agregados', ins, 'repetidos', seen, 'conflictos', conf, 'saldos_cc', cc, 'no_dni', otros, 'saldo_anterior', san, 'sin_clasificar', unk, 'ya_cruzadas', previos);
end; $$;

-- CIERRE de la recuperación de una carga: solo si TODOS los lotes (0..total) están aplicados y contiguos marca como resueltas sus filas retenidas.
create function public.com_recover_dni_finish(p_ingest_id bigint, p_total int) returns jsonb language plpgsql security definer set search_path = public as $$
declare cubiertas int; huecos int; n int := 0; dud int := 0;
begin
  perform 1 from public.com_ingests where id = p_ingest_id for update;
  select coalesce(sum(filas), 0), count(*) filter (where desde <> coalesce((select sum(p2.filas) from public.com_recovery_progress p2 where p2.ingest_id = p.ingest_id and p2.desde < p.desde), 0))
    into cubiertas, huecos from public.com_recovery_progress p where ingest_id = p_ingest_id;
  if cubiertas <> p_total or huecos > 0 then
    return jsonb_build_object('ingest_id', p_ingest_id, 'completa', false, 'filas_cubiertas', cubiertas, 'filas_totales', p_total);
  end if;
  if (select kind from public.com_ingests where id = p_ingest_id) = 'SC' then
    -- comprobante con DNI que la versión ANTERIOR creó en esta carga sin NINGUNA fila válida en el original (p. ej. «12X345678» leído como 12345678):
    -- se MARCA (CONFLICTO: fuera del KPI) y queda para revisión; NO se borra
    with dudosos as (
      update public.com_sc_documents d set status = 'CONFLICTO',
        conflict = coalesce(d.conflict, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('ingest', p_ingest_id, 'motivo', 'SIN_FILA_VALIDA_EN_RESPALDO'))
      where d.cuit like 'DNI:%' and d.first_ingest_id = p_ingest_id and d.status <> 'CONFLICTO'
        and not exists(select 1 from public.com_recovery_docs rd where rd.doc_key = d.doc_key)
        and not exists(select 1 from public.com_recovery_seen sv where sv.ingest_id = p_ingest_id and sv.doc_key = d.doc_key)
      returning d.*)
    insert into public.com_ingest_held_rows(ingest_id, batch, idx, motivo, client_name, doc_digits, comp, row)
      select p_ingest_id, -1, abs(hashtext(doc_key)), 'ATRIBUIDO_SIN_FILA_VALIDA', client_name, substr(cuit, 5), comp, to_jsonb(dudosos) from dudosos on conflict do nothing;
    get diagnostics dud = row_count;
    perform public._com_reconcile_padron(p_ingest_id, true);   -- = com_ingest
  end if;
  update public.com_ingest_held_rows set resolved_at = now(), resolved_by = 'RECUPERACION_RESPALDO' where ingest_id = p_ingest_id and motivo = 'DNI_SIN_ORIGINAL' and resolved_at is null;   -- reprocesadas desde el original; los DUDOSOS quedan para revisión
  get diagnostics n = row_count;
  if not exists(select 1 from public.audit_log where action = 'COM_DNI_RECUPERACION_COMPLETA' and target_id = p_ingest_id::text) then
    insert into public.audit_log(action, target_type, target_id, after) values ('COM_DNI_RECUPERACION_COMPLETA', 'com_ingests', p_ingest_id::text,
      (select jsonb_build_object('lotes', count(*), 'filas', sum(filas), 'agregados', sum((resultado->>'agregados')::int), 'conflictos', sum((resultado->>'conflictos')::int), 'retenidas_resueltas', n) from public.com_recovery_progress where ingest_id = p_ingest_id));
  end if;
  return jsonb_build_object('ingest_id', p_ingest_id, 'completa', true, 'filas_cubiertas', cubiertas, 'retenidas_resueltas', n, 'dudosos_marcados', dud);
end; $$;
-- ESTADO de la recuperación por carga (solo lectura): RECUPERADA · INCOMPLETA · PENDIENTE (tiene respaldo, falta ejecutar) · SIN_FUENTE (sin respaldo).
-- Una carga SIN respaldo sigue SIN_FUENTE aunque lleguen Excel posteriores: lo que estos traigan queda bajo SU propia carga.
create function public.com_recovery_status() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('ingest_id', i.id, 'tipo', i.kind, 'fecha', (i.at at time zone 'America/Argentina/Mendoza')::date,
    'respaldo', i.source_file_id is not null, 'descartadas_sin_documento', coalesce((i.stats->>'sin_cuit')::int, 0),
    'retenidas_pendientes', (select count(*) from public.com_ingest_held_rows h where h.ingest_id = i.id and h.resolved_at is null),
    'estado', case when i.source_file_id is null then 'SIN_FUENTE'
                   when exists(select 1 from public.audit_log a where a.action = 'COM_DNI_RECUPERACION_COMPLETA' and a.target_id = i.id::text) then 'RECUPERADA'
                   when exists(select 1 from public.com_recovery_progress p where p.ingest_id = i.id) then 'INCOMPLETA' else 'PENDIENTE' end) order by i.id), '[]'::jsonb)
  from public.com_ingests i where i.status = 'OK';
$$;
revoke all on function public.com_recovery_status() from public, anon, authenticated;
grant execute on function public.com_recovery_status() to service_role;
revoke all on function public._com_row_doc(jsonb) from public, anon, authenticated;
revoke all on function public._com_apply_row(public.com_ingests, jsonb, text) from public, anon, authenticated;
revoke all on function public.com_recover_dni(bigint, int, jsonb) from public, anon, authenticated;
revoke all on function public.com_recover_dni_finish(bigint, int) from public, anon, authenticated;
grant execute on function public.com_recover_dni(bigint, int, jsonb) to service_role;
grant execute on function public.com_recover_dni_finish(bigint, int) to service_role;
revoke all on function public._com_doc_key(text) from public, anon, authenticated;
revoke all on function public._com_client_doc_key(public.com_clients, boolean) from public, anon, authenticated;

-- _com_kpi_raw (texto EXACTO vigente + reemplazos verificados)
create or replace function public._com_kpi_raw(p_client uuid, p_at timestamptz default now()) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.com_settings; c public.com_clients; m0 date; m1 date; months jsonb; cov int; tot numeric; avg_ numeric; excl int; last_sc timestamptz; cpend int := 0;
begin
  select * into s from public.com_settings where id = 'DEFAULT'; select * into c from public.com_clients where id = p_client;
  if not found then return jsonb_build_object('status', 'SIN_CLIENTE'); end if;
  select max(at) into last_sc from public.com_ingests where kind = 'SC' and status = 'OK';
  m1 := (date_trunc('month', (p_at at time zone 'America/Argentina/Mendoza')) - interval '1 month')::date; m0 := (m1 - make_interval(months => s.kpi_months - 1))::date;
  -- V3 · conserva la corrección del 19/11 (cliente DNI ACTIVO y válido) con la MISMA clave que la ingesta y la recuperación
  if c.cuit is null and c.doc_type = 'DNI' and c.doc_valid and c.status = 'ACTIVO' then
    if public._com_client_doc_key(c) is null then
      if exists(select 1 from public.com_clients c0 where c0.id <> c.id and c0.status <> 'BAJA' and c0.cuit is null and c0.doc_type = 'DNI'
                and public._com_doc_key(c0.doc_number) = public._com_doc_key(c.doc_number)) then
        return jsonb_build_object('status','SIN_HISTORIAL','detail','DNI compartido por más de un registro del padrón. Revisar el cruce antes de calcular el KPI.','months_cfg',s.kpi_months,'last_update',last_sc);
      end if;
    else
      c.cuit := public._com_client_doc_key(c);   -- variable local, sin alterar el CUIT del cliente (igual que el 19/11)
      if not exists(select 1 from public.com_sc_documents d0 where d0.cuit = c.cuit) then
        return jsonb_build_object('status','SIN_HISTORIAL','detail','Sin comprobantes vinculados todavía al DNI '||c.doc_number||'. Podés continuar con la solicitud.','months_cfg',s.kpi_months,'last_update',last_sc);
      end if;
    end if;
  end if;
  if c.cuit is null then return jsonb_build_object('status', 'SIN_HISTORIAL', 'detail', 'El cliente no tiene CUIT/CUIL válido en el padrón: no se puede cruzar con las cargas de Depósito.', 'months_cfg', s.kpi_months, 'last_update', last_sc); end if;
  if last_sc is null then return jsonb_build_object('status', 'PENDIENTE_IMPORTACION', 'detail', 'Datos insuficientes / pendiente de importación de «Saldo comprobante».', 'months_cfg', s.kpi_months); end if;
  select jsonb_agg(jsonb_build_object('month', g.m, 'covered', public._com_month_covered(g.m::date),
           'amount', case when public._com_month_covered(g.m::date) then ((public._com_month_sales(c.cuit, g.m::date))->>'amount')::numeric end) order by g.m)
    into months from generate_series(m0, m1, interval '1 month') g(m);
  select count(*) filter (where (x->>'covered')::boolean), coalesce(sum((x->>'amount')::numeric) filter (where (x->>'covered')::boolean), 0) into cov, tot from jsonb_array_elements(months) x;
  select count(*) into excl from public.com_sc_documents where cuit = c.cuit and status <> 'OK' and doc_date between m0 and (m1 + interval '1 month' - interval '1 day')::date;
  -- WORK-K02: comprobantes en CUOTAS cuyo importe no se puede asignar con la regla vigente → excluidos y CONTADOS como pendientes
  select coalesce(sum(((public._com_month_sales(c.cuit, gg::date))->>'pend')::int), 0) into cpend from generate_series(m0, m1, interval '1 month') gg;
  excl := excl + cpend;
  if cov < s.kpi_months and not (s.kpi_partial_rule = 'PROMEDIO_MESES_CUBIERTOS' and cov > 0) then
    return jsonb_build_object('status', 'SIN_HISTORIAL', 'detail', 'SIN HISTORIAL SUFICIENTE · ' || cov || ' de ' || s.kpi_months || ' meses con cargas', 'coverage', cov, 'months', months, 'months_cfg', s.kpi_months, 'excluded_docs', excl, 'last_update', last_sc); end if;
  if tot <= 0 then return jsonb_build_object('status', 'SIN_HISTORIAL', 'detail', 'Sin compras registradas en los comprobantes disponibles.', 'coverage', cov, 'months', months, 'months_cfg', s.kpi_months, 'excluded_docs', excl, 'last_update', last_sc); end if;
  avg_ := round(tot / cov, 2);
  return jsonb_build_object('status', case when cov < s.kpi_months then 'PARCIAL' else 'OK' end, 'coverage', cov, 'months', months, 'months_cfg', s.kpi_months, 'average', avg_, 'floor_pct', s.floor_pct, 'ceiling_pct', s.ceiling_pct,
    'floor', round(avg_ * s.floor_pct / 100, 2), 'ceiling', round(avg_ * s.ceiling_pct / 100, 2), 'excluded_docs', excl, 'last_update', last_sc, 'computed_at', p_at,
    'source', 'Historial automático de «Saldo comprobante» (cargas diarias de Depósito)', 'scope', 'Comprobantes disponibles en «Saldo comprobante»',
    'cuota_rule', s.cuota_rule, 'cuotas_por_confirmar', cpend, 'sources', public._com_kpi_sources(c.cuit, m0, (m1 + interval '1 month' - interval '1 day')::date));
end; $$;

-- com_client_finance (texto EXACTO vigente + reemplazos verificados)
create or replace function public.com_client_finance(p_client uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c public.com_clients; i public.com_ingests; b public.com_cc_balances; ls bigint;
begin
  perform public._com_require_session();   -- B-W01: sesión vigente ANTES de cualquier permiso
  if (public._com_active()).id is null or not (public._com_admin() or public.user_has_perm(auth.uid(), 'com.approve')) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not public._com_admin() and not exists(select 1 from public.com_requests where client_id=p_client and assigned_approver_id=auth.uid()) then raise exception 'FORBIDDEN_CLIENT' using errcode='42501'; end if;
  select * into c from public.com_clients where id = p_client; if not found or public._com_client_doc_key(c) is null then return jsonb_build_object('status', 'SIN_CUIT'); end if;
  select * into i from public.com_ingests where kind = 'CC' and status = 'OK' order by at desc limit 1;
  if found then select * into b from public.com_cc_balances where ingest_id = i.id and cuit = public._com_client_doc_key(c); end if;
  select id into ls from public.com_ingests where kind = 'SC' and status = 'OK' order by at desc, id desc limit 1;   -- la carga MÁS RECIENTE por fecha
  return jsonb_build_object('cc_saldo', b.saldo, 'cc_fecha', i.at, 'cc_disponible', b.cuit is not null,
    -- punto 4 de la orden: el saldo IMPORTADO se presenta con su ORIGEN y su estado de VERIFICACIÓN (nunca como saldo conciliado por defecto)
    'cc_verificacion', case when (select cc_verificado from public.com_settings where id = 'DEFAULT') then 'VERIFICADO' else 'NO_VERIFICADO' end,
    'cc_fecha_corte', coalesce(i.date_max::text, (i.loaded_at at time zone 'America/Argentina/Mendoza')::date::text), 'cc_archivo', i.file_name, 'cc_carga', i.id,
    'pendientes_verificacion', case when (select cc_verificado from public.com_settings where id = 'DEFAULT') then 'VERIFICADO' else 'NO_VERIFICADO' end,
    'pendientes', coalesce((select jsonb_agg(jsonb_build_object('comprobante', comp, 'fecha', doc_date, 'vence', due, 'saldo', last_saldo) order by due nulls last, doc_date)
       from public.com_sc_documents where cuit = public._com_client_doc_key(c) and last_ingest_id = ls and coalesce(last_saldo, 0) > 0.004 and class = 'VENTA'), '[]'::jsonb),
    'sc_fecha', (select at from public.com_ingests where id = ls));
end; $$;

-- com_sources_status (texto EXACTO vigente + reemplazos verificados)
create or replace function public.com_sources_status() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public._com_require_session();   -- B-W01: sesión vigente ANTES de cualquier permiso
  if not public._com_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'ultima_sc', (select jsonb_build_object('at', at, 'archivo', file_name, 'filas', rows, 'stats', stats, 'periodo', jsonb_build_array(date_min, date_max)) from public.com_ingests where kind = 'SC' and status = 'OK' order by at desc limit 1),
    'ultima_cc', (select jsonb_build_object('at', at, 'archivo', file_name, 'filas', rows) from public.com_ingests where kind = 'CC' and status = 'OK' order by at desc limit 1),
    'errores', (select coalesce(jsonb_agg(jsonb_build_object('at', at, 'kind', kind, 'archivo', file_name, 'error', error) order by at desc), '[]') from (select * from public.com_ingests where status <> 'OK' order by at desc limit 10) e),
    'meses_cubiertos', (select coalesce(jsonb_agg(m order by m), '[]') from (select g::date m from generate_series(date_trunc('month', now()) - interval '12 month', date_trunc('month', now()) - interval '1 month', interval '1 month') g where public._com_month_covered(g::date)) x),
    'incidencias', (select coalesce(jsonb_object_agg(kind, n), '{}') from (select kind, count(*) n from public.com_reconciliation_issues where status = 'ABIERTA' group by kind) x),
    'tipos', (select jsonb_agg(jsonb_build_object('prefijo', prefix, 'clase', class) order by prefix) from public.com_comp_types),
    'clientes_sin_historial', (select count(*) from public.com_clients c where c.status = 'ACTIVO' and (public._com_client_doc_key(c) is null or not exists (select 1 from public.com_sc_documents d where d.cuit = public._com_client_doc_key(c)))));
end; $$;

-- com_ingest (texto EXACTO vigente + reemplazos verificados)
create or replace function public.com_ingest(p_kind text, p_meta jsonb, p_rows jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare g public.com_ingests; b int := coalesce((p_meta->>'batch')::int, 1); nb int := greatest(1, coalesce((p_meta->>'batches')::int, 1)); r jsonb; cu text; k text; d public.com_sc_documents;
  amt numeric; pre text; cls text; dt date; st jsonb := '{}'; c public.com_clients; nm text;
  add_ int := 0; seen int := 0; conf int := 0; skip_cuit int := 0; skip_san int := 0; unk int := 0; rr record; dk jsonb; v text; held int := 0;
begin
  perform public._com_require_session();   -- B-W01: sesión vigente ANTES de cualquier permiso
  if public._com_active() is null or not public.user_has_perm(auth.uid(), 'com.sources.upload') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_kind not in ('SC', 'CC') or coalesce(p_meta->>'hash', '') = '' then raise exception 'BAD_INGEST' using errcode = '23514'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 2000 or b < 1 or b > nb or nb > 10000 then raise exception 'BAD_BATCH' using errcode='23514'; end if;
  if p_meta->>'owner_id' is not null and p_meta->>'owner_id' <> auth.uid()::text then raise exception 'FORBIDDEN_OWNER' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('com-ingest|'||p_kind||'|'||(p_meta->>'hash')||'|'||coalesce(p_meta->>'loaded_at','')||'|'||auth.uid()::text,0));
  select * into g from public.com_ingests where kind = p_kind and content_hash = p_meta->>'hash' and loaded_at is not distinct from (p_meta->>'loaded_at')::timestamptz and by_user=auth.uid() for update;
  if found and g.status='ERROR' and g.batches_done=0 then update public.com_ingests set batches=nb where id=g.id; g.batches:=nb; end if;
  if found and g.batches <> nb then raise exception 'BAD_BATCH_METADATA' using errcode='23514'; end if;
  if not found then
    insert into public.com_ingests(kind, content_hash, file_name, loaded_at, by_user, batches) values (p_kind, p_meta->>'hash', left(p_meta->>'file_name', 200), (p_meta->>'loaded_at')::timestamptz, auth.uid(), nb) returning * into g;
    perform public._com_link_source(g.id, p_kind, p_meta);   -- respaldo privado: con el respaldo ACTIVO exige el archivo original ya recibido
  end if;
  if exists (select 1 from public.com_ingest_batches where ingest_id = g.id and batch = b) then
    return jsonb_build_object('ingest_id', g.id, 'batch', b, 'repeated', true, 'status', g.status); end if;   -- reintento o misma carga: no duplica
  for rr in select x.e, x.o::int ix from jsonb_array_elements(coalesce(p_rows, '[]')) with ordinality x(e, o) loop
    r := rr.e;
    if p_kind = 'SC' and coalesce((r->>'san')::boolean, false) then skip_san := skip_san + 1; continue; end if;   -- «Saldo Anterior»: NO es venta
    dk := public._com_row_doc(r);   -- V3: documento ORIGINAL; PWA anterior con apariencia de DNI → RETENIDA (no se atribuye)
    if dk->>'key' is null then
      skip_cuit := skip_cuit + 1;
      if dk->>'motivo' = 'DNI_SIN_ORIGINAL' then
        held := held + 1;
        insert into public.com_ingest_held_rows(ingest_id, batch, idx, motivo, client_name, doc_digits, comp, row)
        values (g.id, b, rr.ix, 'DNI_SIN_ORIGINAL', nullif(btrim(r->>'c'), ''), regexp_replace(coalesce(r->>'cuit', ''), '\D', '', 'g'), left(r->>'comp', 80), r) on conflict do nothing;
      end if;
      continue;
    end if;
    v := public._com_apply_row(g, r, dk->>'key');   -- MISMA lógica que la recuperación
    if v in ('ADD', 'ADD_UNK', 'CC') then add_ := add_ + 1; end if;
    if v = 'ADD_UNK' then unk := unk + 1; end if;
    if v in ('SEEN', 'CONF') then seen := seen + 1; end if;
    if v = 'CONF' then conf := conf + 1; end if;
  end loop;
  -- conciliación con el padrón (una vez por documento y carga; sin sobrescribir) · V3: lógica COMPARTIDA con la recuperación
  if p_kind = 'SC' then perform public._com_reconcile_padron(g.id, false); end if;
  insert into public.com_ingest_batches(ingest_id, batch, rows) values (g.id, b, jsonb_array_length(coalesce(p_rows, '[]')));
  update public.com_ingests set batches_done = batches_done + 1, rows = rows + jsonb_array_length(coalesce(p_rows, '[]')),
    stats = jsonb_build_object('nuevos', coalesce((stats->>'nuevos')::int, 0) + add_, 'repetidos', coalesce((stats->>'repetidos')::int, 0) + seen, 'conflictos', coalesce((stats->>'conflictos')::int, 0) + conf,
      'sin_cuit', coalesce((stats->>'sin_cuit')::int, 0) + skip_cuit, 'saldo_anterior', coalesce((stats->>'saldo_anterior')::int, 0) + skip_san, 'sin_clasificar', coalesce((stats->>'sin_clasificar')::int, 0) + unk,
      'retenidas_sin_original', coalesce((stats->>'retenidas_sin_original')::int, 0) + held),
    status = case when batches_done + 1 >= batches then 'OK' else 'EN_PROCESO' end,
    date_min = least(date_min, (select min(doc_date) from public.com_sc_documents where last_ingest_id = g.id)), date_max = greatest(date_max, (select max(doc_date) from public.com_sc_documents where last_ingest_id = g.id))
   where id = g.id returning * into g;
  return jsonb_build_object('ingest_id', g.id, 'batch', b, 'status', g.status, 'repeated', false, 'stats', g.stats);
end; $$;

-- com_import_clients (texto EXACTO vigente + reemplazos verificados)
create or replace function public.com_import_clients(p_file_name text, p_sha256 text, p_rows jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare imp bigint; r jsonb; t text; n text; v boolean; cu text; cur public.com_clients; ins int := 0; upd int := 0; same int := 0; rej jsonb := '[]'; aft jsonb; bef jsonb;
begin
  perform public._com_require_session();   -- B-W01: sesión vigente ANTES de cualquier permiso
  if not public._com_admin() then raise exception 'FORBIDDEN: solo el Administrador General importa el padrón' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'EMPTY_FILE' using errcode = '23514'; end if;
  insert into public.com_client_imports(by_user, file_name, file_sha256) values (auth.uid(), left(p_file_name, 200), left(p_sha256, 80)) returning id into imp;
  for r in select * from jsonb_array_elements(p_rows) loop
    if coalesce(btrim(r->>'erp_id'), '') = '' or coalesce(btrim(r->>'razon_social'), '') = '' then rej := rej || jsonb_build_object('fila', r->>'_row', 'motivo', 'SIN ID O SIN RAZÓN SOCIAL'); continue; end if;
    t := upper(btrim(coalesce(r->>'doc_type', ''))); n := case when coalesce(r->>'doc_number', '') ~ '[^0-9[:space:].\-/]' then btrim(r->>'doc_number') else regexp_replace(coalesce(r->>'doc_number', ''), '\D', '', 'g') end;   -- V2: con letras NO se limpia
    t := case when n = '' and coalesce(btrim(r->>'doc_number'), '') = '' then 'SIN_DOC' when t in ('CUIT', 'CUIL', 'DNI') then t else 'OTRO' end;   -- sin número = SIN DOCUMENTO (a revisión)
    if t = 'OTRO' then n := nullif(btrim(r->>'doc_number'), ''); end if;
    v := case when t in ('CUIT', 'CUIL') then public._cuit_valid(n) when t = 'DNI' then n ~ '^\d{7,8}$' and n !~ '^(\d)\1{6,7}$' else false end;
    cu := case when t in ('CUIT', 'CUIL') and v then n end;   -- un DNI NUNCA se convierte en CUIT
    aft := jsonb_build_object('razon_social', btrim(r->>'razon_social'), 'nombre', nullif(btrim(r->>'nombre'), ''), 'doc_type', t, 'doc_number', nullif(n, ''), 'cuit', cu,
      'email', nullif(lower(btrim(r->>'email')), ''), 'vendedor', nullif(btrim(r->>'vendedor'), ''), 'localidad', nullif(btrim(r->>'localidad'), ''));
    select * into cur from public.com_clients where erp_id = btrim(r->>'erp_id');
    if not found then
      insert into public.com_clients(erp_id, razon_social, nombre, cond_fiscal, doc_type, doc_number, doc_valid, cuit, localidad, provincia, email, vendedor, zona, categoria, cod_interno, search_text, first_import_id, last_import_id)
      values (btrim(r->>'erp_id'), btrim(r->>'razon_social'), nullif(btrim(r->>'nombre'), ''), nullif(btrim(r->>'cond_fiscal'), ''), t, nullif(n, ''), v, cu, nullif(btrim(r->>'localidad'), ''), nullif(btrim(r->>'provincia'), ''),
        nullif(lower(btrim(r->>'email')), ''), nullif(btrim(r->>'vendedor'), ''), nullif(btrim(r->>'zona'), ''), nullif(btrim(r->>'categoria'), ''), nullif(btrim(r->>'cod_interno'), ''),
        public._com_norm(concat_ws(' ', r->>'razon_social', r->>'nombre', n)), imp, imp);
      ins := ins + 1;
    else
      bef := jsonb_build_object('razon_social', cur.razon_social, 'nombre', cur.nombre, 'doc_type', cur.doc_type, 'doc_number', cur.doc_number, 'cuit', cur.cuit, 'email', cur.email, 'vendedor', cur.vendedor, 'localidad', cur.localidad);
      if bef = aft then same := same + 1; update public.com_clients set last_import_id = imp where id = cur.id; continue; end if;
      insert into public.com_client_changes(client_id, import_id, before, after) values (cur.id, imp, bef, aft);
      update public.com_clients set razon_social = aft->>'razon_social', nombre = aft->>'nombre', cond_fiscal = nullif(btrim(r->>'cond_fiscal'), ''), doc_type = t, doc_number = nullif(n, ''), doc_valid = v, cuit = cu,
        localidad = aft->>'localidad', provincia = nullif(btrim(r->>'provincia'), ''), email = aft->>'email', vendedor = aft->>'vendedor', zona = nullif(btrim(r->>'zona'), ''), categoria = nullif(btrim(r->>'categoria'), ''),
        cod_interno = nullif(btrim(r->>'cod_interno'), ''), search_text = public._com_norm(concat_ws(' ', r->>'razon_social', r->>'nombre', n)), last_import_id = imp, updated_at = now() where id = cur.id;
      upd := upd + 1;
    end if;
  end loop;
  perform public._com_recompute_reviews();
  update public.com_client_imports set counts = jsonb_build_object('filas', jsonb_array_length(p_rows), 'nuevos', ins, 'actualizados', upd, 'sin_cambios', same, 'rechazados', jsonb_array_length(rej),
      'en_revision', (select count(*) from public.com_clients where status = 'REVISION'), 'total', (select count(*) from public.com_clients)), rejected = rej where id = imp;
  insert into public.audit_log(actor_id, action, target_type, target_id, after) values (auth.uid(), 'COM_CLIENTS_IMPORTED', 'com_client_imports', imp::text, (select counts from public.com_client_imports where id = imp));
  return (select jsonb_build_object('import_id', imp) || counts from public.com_client_imports where id = imp);
end; $$;

comment on function public._com_doc_key(text) is 'OKD:DOCUMENTO_DNI_V3';
COMMIT;
