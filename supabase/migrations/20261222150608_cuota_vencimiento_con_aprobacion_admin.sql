set local lock_timeout='3s';
do $guard$ begin
if (select md5(prosrc) from pg_proc where oid='public.com_cuota_ajustar(uuid,text,integer,text,numeric,text)'::regprocedure) is distinct from 'cf9208c83d7dcdee1ac1f8a6736695bc' then raise exception 'BASE_CAMBIADA'; end if;
end $guard$;
alter table public.com_cuota_ajustes add column vence_anterior date, add column vence_nuevo date,
 drop constraint com_cuota_ajustes_check,
 add constraint com_cuota_ajustes_check check(nuevo>abonado and nuevo<=anterior and
 (nuevo<anterior or vence_nuevo is not null) and (vence_nuevo is null or (vence_anterior is not null and vence_nuevo<>vence_anterior)));
CREATE FUNCTION public.com_cuota_ajustar(p_id uuid,p_accion text,p_version integer,p_factura text,p_importe numeric,p_motivo text,p_vencimiento date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare i public.com_installments; a public.com_cuota_ajustes; u uuid:=auth.uid(); cid uuid;
begin
 perform public._com_require_session();
 if u is null then raise exception 'FORBIDDEN'; end if;
 if p_accion='SOLICITAR' then cid:=p_id;
 elsif p_accion in ('APROBAR','RECHAZAR') and public._com_admin() then
  select cuota into cid from public.com_cuota_ajustes where id=p_id;
 else raise exception 'FORBIDDEN'; end if;
 select * into i from public.com_installments where id=cid for update;
 if not found or public._com_cuota_can_act(i) is not true then raise exception 'FORBIDDEN'; end if;
 if i.status<>'PENDIENTE' then raise exception 'La cuota ya no está pendiente.'; end if;
 if p_accion='SOLICITAR' then
  if i.version is distinct from p_version then raise exception 'Actualizá la cuota antes de solicitar.'; end if;
  if nullif(trim(p_factura),'') is null or length(trim(p_factura))>64 or trim(p_factura) !~ '[1-9]' or trim(p_factura) ~ '[[:cntrl:]]' then raise exception 'Ingresá el número de factura.'; end if;
  if p_vencimiento is not null and (not isfinite(p_vencimiento) or p_vencimiento not between date '0001-01-01' and date '9999-12-31') then raise exception 'Vencimiento inválido.'; end if;
  if p_vencimiento=i.due then p_vencimiento:=null; end if;
  if p_importe is null and p_vencimiento is not null then p_importe:=i.amount; end if;
  if p_importe is null or p_importe<=i.paid or p_importe>i.amount or (p_importe=i.amount and p_vencimiento is null) or round(p_importe,2)<>p_importe then raise exception 'El nuevo importe debe superar lo abonado y ser menor al importe vigente.'; end if;
  if exists(select from public.com_cuota_ajustes where cuota=cid and estado='PENDIENTE') then raise exception 'Ya hay una solicitud pendiente.'; end if;
  insert into public.com_cuota_ajustes(cuota,autor,factura,anterior,abonado,nuevo,vence_anterior,vence_nuevo) values(cid,u,trim(p_factura),i.amount,i.paid,p_importe,i.due,p_vencimiento) returning * into a;
  if public._com_admin() then
    update public.com_cuota_ajustes set estado='APROBADO',admin_id=u,resuelto=now(),motivo='Cambio directo de Administración' where id=a.id returning * into a;
    update public.com_installments set amount=a.nuevo,due=coalesce(a.vence_nuevo,due),
      notice_at=case when a.vence_nuevo is null then notice_at else null end,
      version=version+1 where id=cid;
  end if;
 else
  select * into a from public.com_cuota_ajustes where id=p_id and estado='PENDIENTE' for update;
  if not found then raise exception 'La solicitud ya fue resuelta.'; end if;

  if p_accion='RECHAZAR' and nullif(trim(p_motivo),'') is null then raise exception 'Indicá el motivo del rechazo.'; end if;
  if a.vence_nuevo is distinct from p_vencimiento then raise exception 'Actualizá la aplicación para revisar el vencimiento.'; end if;
  if (a.vence_nuevo is not null and i.due is distinct from a.vence_anterior) or i.amount<>a.anterior or i.paid<>a.abonado then raise exception 'La cuota cambió. Actualizá la lista.'; end if;
  update public.com_cuota_ajustes set estado=case when p_accion='APROBAR' then 'APROBADO' else 'RECHAZADO' end,admin_id=u,resuelto=now(),motivo=left(nullif(trim(p_motivo),''),500) where id=p_id returning * into a;
  if p_accion='APROBAR' then update public.com_installments set amount=a.nuevo,due=coalesce(a.vence_nuevo,due),
      notice_at=case when a.vence_nuevo is null then notice_at else null end,
      version=version+1 where id=cid; end if;
 end if;
 perform public._com_cuota_ev(cid,'AJUSTE_'||a.estado,u,to_jsonb(a));
 return jsonb_build_object('id',a.id,'estado',a.estado);
end $function$
;
revoke all on function public.com_cuota_ajustar(uuid,text,integer,text,numeric,text,date) from public,anon;
grant execute on function public.com_cuota_ajustar(uuid,text,integer,text,numeric,text,date) to authenticated,service_role;
CREATE OR REPLACE FUNCTION public.com_cuota_ajustar(p_id uuid, p_accion text, p_version integer DEFAULT NULL::integer, p_factura text DEFAULT NULL::text, p_importe numeric DEFAULT NULL::numeric, p_motivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 return public.com_cuota_ajustar(p_id,p_accion,p_version,p_factura,p_importe,p_motivo,null::date);
end $function$;
notify pgrst,'reload schema';