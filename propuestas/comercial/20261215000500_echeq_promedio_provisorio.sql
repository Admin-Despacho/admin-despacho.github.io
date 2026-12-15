do $$ begin if md5(pg_get_functiondef('public._com_echeq_states(uuid[])'::regprocedure)) <> '85883a5716ac161aaa33a48756d2798e' then raise exception 'Cambio concurrente'; end if; end $$;
CREATE OR REPLACE FUNCTION public._com_echeq_states(p_ids uuid[])
 RETURNS TABLE(client_id uuid, start_date date, start_origin text, start_ref text, valid_until date, days integer, intermedias integer, n_60 integer, sum_60 numeric, avg_60 numeric, margin_pct numeric, max_allowed numeric, status text, motivo text, last_date date, origin text, cb_date date, ap_date date, ap_number text, ap_by uuid, susp_reason text, susp_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with t as (select (now() at time zone 'America/Argentina/Mendoza')::date d,
                    coalesce((select s.echeq_margin_pct from public.com_settings s where s.id = 'DEFAULT'), 20) m,
                    coalesce((select s.echeq_v2_cutover from public.com_settings s where s.id = 'DEFAULT'), (now() at time zone 'America/Argentina/Mendoza')::date) corte)
  select i.id, p.s,
         case when p.s is null then null when p.s = any(coalesce(ap.ds, '{}')) then 'APP' else 'CIANBOX' end,
         (select q.number from public.com_requests q where q.client_id = i.id and q.kind = 'ECHEQ' and q.status in ('APROBADA', 'APROBADA_MOD') and q.decided_at is not null
             and (q.decided_at at time zone 'America/Argentina/Mendoza')::date = p.s order by q.decided_at limit 1),
         p.s + 60, t.d - p.s,
         case when p.s is null then 0 else (select count(*)::int from unnest(coalesce(ap.ds, '{}')) x where x >= p.s and x <= least(p.s + 60, t.d)) - case when p.s = any(coalesce(ap.ds, '{}')) then 1 else 0 end end,
         v.n, v.total, case when z.n > 0 then round(z.total / z.n, 2) end, t.m,
         case when z.n > 0 then round(z.total * (100 + t.m) / (100 * z.n), 2) end,
         case when coalesce(su.suspended, false) then 'SUSPENDIDO' when p.s is null or t.d - p.s > 60 or z.n = 0 then 'CONSULTAR' else 'APROBADO' end,
         case when coalesce(su.suspended, false) then 'SUSPENDIDO' when p.s is null then 'SIN_AUTORIZACION' when t.d - p.s > 60 then 'VENCIDO' when z.n = 0 then 'SIN_VALORES' end,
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
 left join lateral (
 select count(*)::int n,sum(a.amount) total from (
 select case when q.final_terms->>'amount' ~ '^[0-9]+([.][0-9]+)?$' then (q.final_terms->>'amount')::numeric end amount
 from public.com_requests q where q.client_id=i.id and q.kind='ECHEQ' and q.status in ('APROBADA','APROBADA_MOD')
 and (q.decided_at at time zone 'America/Argentina/Mendoza')::date between p.s and t.d
 and v.n=0 and t.d<=p.s+60 and not coalesce(su.suspended,false)
 ) a where a.amount>0
 ) f on true
 cross join lateral (select case when v.n>0 then v.n else f.n end n,case when v.n>0 then v.total else f.total end total) z
$function$;
