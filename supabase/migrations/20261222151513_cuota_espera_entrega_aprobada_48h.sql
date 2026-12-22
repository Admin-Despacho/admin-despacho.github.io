set local lock_timeout='3s';
do $guard$ begin
if (select md5(prosrc) from pg_proc where pronamespace='public'::regnamespace and proname='com_cuota_ajustar' and pronargs=7) is distinct from '135da73e14b2c1f5518d0baf179a63d8' then raise exception 'BASE_CAMBIADA com_cuota_ajustar'; end if;
if (select md5(prosrc) from pg_proc where pronamespace='public'::regnamespace and proname='com_cuota_ajustes_lista' ) is distinct from '94099193ded71c8cbb1b8b756e6a0b7f' then raise exception 'BASE_CAMBIADA com_cuota_ajustes_lista'; end if;
if (select md5(prosrc) from pg_proc where pronamespace='public'::regnamespace and proname='_com_cuota_due' ) is distinct from '49b24728236ef85a8992fea87f904ebf' then raise exception 'BASE_CAMBIADA _com_cuota_due'; end if;
if (select md5(prosrc) from pg_proc where pronamespace='public'::regnamespace and proname='_com_cuota_run' ) is distinct from 'd74b009dc283f6504a5cafc9f0dca284' then raise exception 'BASE_CAMBIADA _com_cuota_run'; end if;
end $guard$;
alter table public.com_cuota_ajustes add column espera_entrega boolean not null default false, add column proxima_consulta timestamptz,add column revision_entrega text,
 drop constraint com_cuota_ajustes_check,
 add constraint com_cuota_ajustes_check check(nuevo>abonado and ((espera_entrega and nuevo=anterior and vence_nuevo is null) or (not espera_entrega and nuevo<=anterior and (nuevo<anterior or vence_nuevo is not null) and (vence_nuevo is null or (vence_anterior is not null and vence_nuevo<>vence_anterior)))));
create unique index cq_espera_activa on public.com_cuota_ajustes(cuota) where proxima_consulta is not null;
CREATE OR REPLACE FUNCTION public.com_cuota_ajustar(p_id uuid, p_accion text, p_version integer, p_factura text, p_importe numeric, p_motivo text, p_vencimiento date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare i public.com_installments; a public.com_cuota_ajustes; u uuid:=auth.uid(); cid uuid; espera boolean := p_accion in ('SOLICITAR_ENTREGA','APROBAR_ENTREGA','RECHAZAR_ENTREGA'); al record; items jsonb;
begin
 perform public._com_require_session();
 if espera then
   if p_importe is not null or p_vencimiento is not null or p_factura is not null then raise exception 'No combines la espera con otros cambios.'; end if;
   p_accion:=replace(p_accion,'_ENTREGA','');
 end if;
 if u is null then raise exception 'FORBIDDEN'; end if;
 if p_accion='SOLICITAR' then cid:=p_id;
 elsif p_accion in ('APROBAR','RECHAZAR','REANUDAR') and public._com_admin() then
  select cuota into cid from public.com_cuota_ajustes where id=p_id;
 else raise exception 'FORBIDDEN'; end if;
 select * into i from public.com_installments where id=cid for update;
 if not found or public._com_cuota_can_act(i) is not true then raise exception 'FORBIDDEN'; end if;
 if i.status<>'PENDIENTE' then raise exception 'La cuota ya no está pendiente.'; end if;
 if p_accion='SOLICITAR' then
  if i.version is distinct from p_version then raise exception 'Actualizá la cuota antes de solicitar.'; end if;
  if exists(select from public.com_cuota_ajustes where cuota=cid and proxima_consulta is not null) then raise exception 'La cuota está en espera de facturación.'; end if;
  if espera then p_factura:='Pendiente de entrega'; p_importe:=i.amount;
  else
  if nullif(trim(p_factura),'') is null or length(trim(p_factura))>64 or trim(p_factura) !~ '[1-9]' or trim(p_factura) ~ '[[:cntrl:]]' then raise exception 'Ingresá el número de factura.'; end if;
  if p_vencimiento is not null and (not isfinite(p_vencimiento) or p_vencimiento not between date '0001-01-01' and date '9999-12-31') then raise exception 'Vencimiento inválido.'; end if;
  if p_vencimiento=i.due then p_vencimiento:=null; end if;
  if p_importe is null and p_vencimiento is not null then p_importe:=i.amount; end if;
  if p_importe is null or p_importe<=i.paid or p_importe>i.amount or (p_importe=i.amount and p_vencimiento is null) or round(p_importe,2)<>p_importe then raise exception 'El nuevo importe debe superar lo abonado y ser menor al importe vigente.'; end if;
  end if;
  if exists(select from public.com_cuota_ajustes where cuota=cid and estado='PENDIENTE') then raise exception 'Ya hay una solicitud pendiente.'; end if;
  insert into public.com_cuota_ajustes(cuota,autor,factura,anterior,abonado,nuevo,vence_anterior,vence_nuevo,espera_entrega) values(cid,u,trim(p_factura),i.amount,i.paid,p_importe,i.due,p_vencimiento,espera) returning * into a;
  if public._com_admin() then
    update public.com_cuota_ajustes set estado='APROBADO',admin_id=u,resuelto=now(),motivo='Cambio directo de Administración' where id=a.id returning * into a;
    update public.com_installments set amount=a.nuevo,due=coalesce(a.vence_nuevo,due),
      notice_at=case when a.vence_nuevo is null then notice_at else null end,
      version=version+1 where id=cid;
  end if;
 elsif p_accion='REANUDAR' then
  update public.com_cuota_ajustes set proxima_consulta=null,revision_entrega='Reanudada por Administración' where id=p_id and cuota=cid and proxima_consulta is not null returning * into a;
  if not found then raise exception 'La espera terminó.'; end if;
  perform public._com_cuota_ev(cid,'ENTREGA_REANUDADA',u,to_jsonb(a));
  return jsonb_build_object('estado','REANUDADA');
 else
  select * into a from public.com_cuota_ajustes where id=p_id and estado='PENDIENTE' for update;
  if not found then raise exception 'La solicitud ya fue resuelta.'; end if;

  if a.espera_entrega is distinct from espera then raise exception 'Actualizá la app para revisar esta solicitud.'; end if;
  if p_accion='RECHAZAR' and nullif(trim(p_motivo),'') is null then raise exception 'Indicá el motivo del rechazo.'; end if;
  if a.vence_nuevo is distinct from p_vencimiento then raise exception 'Actualizá la aplicación para revisar el vencimiento.'; end if;
  if (a.vence_nuevo is not null and i.due is distinct from a.vence_anterior) or i.amount<>a.anterior or i.paid<>a.abonado then raise exception 'La cuota cambió. Actualizá la lista.'; end if;
  update public.com_cuota_ajustes set estado=case when p_accion='APROBAR' then 'APROBADO' else 'RECHAZADO' end,admin_id=u,resuelto=now(),motivo=left(nullif(trim(p_motivo),''),500) where id=p_id returning * into a;
  if p_accion='APROBAR' then update public.com_installments set amount=a.nuevo,due=coalesce(a.vence_nuevo,due),
      notice_at=case when a.vence_nuevo is null then notice_at else null end,
      version=version+1 where id=cid; end if;
 end if;
 if espera and a.estado='APROBADO' then
  update public.com_cuota_ajustes set proxima_consulta=now()+interval '48 hours',revision_entrega='En espera de facturación' where id=a.id returning * into a;
  for al in select id,cuota_items from public.com_alarms where cuota_slot is not null and status='PENDIENTE_ATENCION' and cuota_items @> jsonb_build_array(jsonb_build_object('id',cid)) for update loop
   select coalesce(jsonb_agg(x),'[]') into items from jsonb_array_elements(al.cuota_items) x where x->>'id' is distinct from cid::text;
   if items='[]'::jsonb then
    update public.com_alarms set status='CANCELADA',version=version+1 where id=al.id;
    insert into public.com_alarm_events(alarm_id,kind,detail) values(al.id,'CANCELADA',jsonb_build_object('motivo','ESPERA_ENTREGA'));
   else
    update public.com_alarms set cuota_items=items,version=version+1,reason=left('Cuotas para cobrar: '||(select string_agg(concat(x->>'client',' · cuota ',x->>'n',' · $ ',x->>'pending'),'; ') from jsonb_array_elements(items) x),2000),client_name=(select count(distinct x->>'client')::text||' cliente(s)' from jsonb_array_elements(items) x) where id=al.id;
   end if;
  end loop;
 end if;
 perform public._com_cuota_ev(cid,'AJUSTE_'||a.estado,u,to_jsonb(a));
 return jsonb_build_object('id',a.id,'estado',a.estado);
end $function$
;
create function public._cq_consultar_entrega() returns void language plpgsql security definer set search_path='' as $check$
declare z record; ord text; fac text; msg text; prox timestamptz; ref text;
begin
 for z in select a.id,a.cuota,i.status,r.order_ref,regexp_replace(r.client_snapshot->>'cuit','[^0-9]','','g') cliente
 from public.com_cuota_ajustes a join public.com_installments i on i.id=a.cuota join public.com_requests r on r.id=i.request_id
 where a.proxima_consulta<=now() and a.estado='APROBADO' and a.espera_entrega order by a.proxima_consulta limit 100 for update of a skip locked loop
   prox:=now()+interval '48 hours'; fac:=null; ref:=upper(trim(coalesce(z.order_ref,'')));
   ord:=case when ref ~ '^(N[º°] *)?[0-9]+$' then ltrim(regexp_replace(ref,'[^0-9]','','g'),'0') end;
   if z.status<>'PENDIENTE' then prox:=null; msg:='Cuota cerrada';
   elsif length(z.cliente) is distinct from 11 then msg:='Revisar · falta CUIT válido';
   elsif nullif(ord,'') is null and ref !~ '^FAC ' then msg:='Revisar · pedido sin referencia verificable';
   else
     select d.comp into fac from public.com_sc_documents d
     where d.cuit=z.cliente and d.status='OK' and d.class='VENTA' and upper(d.comp) like 'FAC %'
       and d.last_ingest_id=(select g.id from public.com_ingests g where g.kind='SC' and g.status='OK' order by g.loaded_at desc nulls last,g.id desc limit 1)
       and ((ref like 'FAC %' and upper(d.comp)=ref) or exists(
         select 1 from public.noc_order_invoices oi where oi.import_id=(select max(id) from public.noc_order_imports)
         and oi.order_number in (ord,lpad(ord,greatest(8,length(ord)),'0')) and d.comp=any(oi.invoices)))
     order by d.doc_date desc limit 1;
     if fac is not null then msg:='Facturación confirmada · '||fac; prox:=null;
     else msg:='Sin factura confirmada en los informes'; end if;
   end if;
   update public.com_cuota_ajustes set proxima_consulta=prox,revision_entrega=msg where id=z.id;
   perform public._com_cuota_ev(z.cuota,'CONSULTA_ENTREGA',null,jsonb_build_object('resultado',msg,'proxima',prox,'ajuste',z.id));
 end loop;
end $check$;
revoke all on function public._cq_consultar_entrega() from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.com_cuota_ajustes_lista()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_es_admin boolean;
begin
 perform public._com_require_session();
 v_es_admin:=coalesce(public._com_admin(),false);
 return (select coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object('activa',a.proxima_consulta is not null and i.status='PENDIENTE')||jsonb_build_object('pedido',r.order_ref,'cliente',r.client_snapshot->>'razon_social','numero',r.number,'n',i.n,'total',i.of_n,'vence',i.due,'nombre',p.full_name,'decisor',b.full_name) order by a.fecha desc),'[]'::jsonb)
 from public.com_cuota_ajustes a join public.com_installments i on i.id=a.cuota join public.com_requests r on r.id=i.request_id join public.profiles p on p.id=a.autor left join public.profiles b on b.id=a.admin_id
 where (v_es_admin or ((a.autor=auth.uid() or a.proxima_consulta is not null) and public._com_cuota_can_act(i))) and (a.estado='PENDIENTE' or (a.proxima_consulta is not null and i.status='PENDIENTE') or a.resuelto>now()-interval '30 days'));
end $function$
;
CREATE OR REPLACE FUNCTION public._com_cuota_run(d date, k text, primero boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
       where c.status = 'PENDIENTE' and not exists(select 1 from public.com_cuota_ajustes aj where aj.cuota=c.id and aj.proxima_consulta is not null) and c.notice_at is null and c.owner_id is not null and c.due > d and c.due <= d + s.cuota_notice_days group by c.owner_id loop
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
       where s.cuota_alarm_enabled and c.status = 'PENDIENTE' and not exists(select 1 from public.com_cuota_ajustes aj where aj.cuota=c.id and aj.proxima_consulta is not null) and c.owner_id is not null and c.due <= d and (c.promised_to is null or c.promised_to <= d)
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
    for i in select c.* from public.com_installments c where c.status = 'PENDIENTE' and not exists(select 1 from public.com_cuota_ajustes aj where aj.cuota=c.id and aj.proxima_consulta is not null) and c.mail7_at is null and d - c.due >= s.cuota_mail_day order by c.due for update loop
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
end $function$
;
CREATE OR REPLACE FUNCTION public._com_cuota_due()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s public.com_settings; t timestamp := now() at time zone 'America/Argentina/Buenos_Aires'; d date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  hm text := to_char(now() at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI'); k text; sl text; r jsonb;
begin
  begin
    perform public._cq_consultar_entrega();
  exception when others then
    raise warning 'Error de consulta de entrega: %',sqlstate;
  end;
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
end $function$
;
