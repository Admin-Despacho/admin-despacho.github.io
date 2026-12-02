-- _com_apply_row EXACTA de producción (migración 20261130183157, leída en solo lectura el 02/12/2026)
CREATE OR REPLACE FUNCTION public._com_apply_row(g com_ingests, r jsonb, cu text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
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
  select (coalesce(g.loaded_at,g.at),g.id) >= (coalesce(prev.loaded_at,prev.at),prev.id)
    into strict nuevo from public.com_ingests prev where prev.id=d.last_ingest_id;
  if d.amount is distinct from amt or d.doc_date is distinct from dt then   -- el MISMO comprobante con otro importe/fecha: a conciliación, fuera del KPI
    update public.com_sc_documents set status = 'CONFLICTO', conflict = coalesce(conflict, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('ingest', g.id, 'importe', amt, 'fecha', dt)),
      last_ingest_id = case when nuevo then g.id else last_ingest_id end, first_ingest_id = least(first_ingest_id, g.id), seen_count = seen_count + 1,
      last_seen_at = case when nuevo then now() else last_seen_at end, last_saldo = case when nuevo then (r->>'s')::numeric else last_saldo end where doc_key = k;
    insert into public.com_reconciliation_issues(ingest_id, cuit, doc_key, kind, detail) values (g.id, cu, k, 'IMPORTE_CAMBIADO', jsonb_build_object('antes', jsonb_build_object('importe', d.amount, 'fecha', d.doc_date), 'ahora', jsonb_build_object('importe', amt, 'fecha', dt))) on conflict do nothing;
    return 'CONF';
  end if;
  update public.com_sc_documents set last_ingest_id = case when nuevo then g.id else last_ingest_id end, first_ingest_id = least(first_ingest_id, g.id), seen_count = seen_count + 1,
    last_seen_at = case when nuevo then now() else last_seen_at end, last_saldo = case when nuevo then (r->>'s')::numeric else last_saldo end where doc_key = k;
  return 'SEEN';
end; $function$
;
