do $guard$ begin if pg_get_functiondef('public.com_cuota_ajustar(uuid,text,integer,text,numeric,text)'::regprocedure) is distinct from $old$CREATE OR REPLACE FUNCTION public.com_cuota_ajustar(p_id uuid, p_accion text, p_version integer DEFAULT NULL::integer, p_factura text DEFAULT NULL::text, p_importe numeric DEFAULT NULL::numeric, p_motivo text DEFAULT NULL::text)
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
  if p_importe is null or p_importe<=i.paid or p_importe>=i.amount or round(p_importe,2)<>p_importe then raise exception 'El nuevo importe debe superar lo abonado y ser menor al importe vigente.'; end if;
  if exists(select from public.com_cuota_ajustes where cuota=cid and estado='PENDIENTE') then raise exception 'Ya hay una solicitud pendiente.'; end if;
  insert into public.com_cuota_ajustes(cuota,autor,factura,anterior,abonado,nuevo) values(cid,u,trim(p_factura),i.amount,i.paid,p_importe) returning * into a;
 else
  select * into a from public.com_cuota_ajustes where id=p_id and estado='PENDIENTE' for update;
  if not found then raise exception 'La solicitud ya fue resuelta.'; end if;
  if u=a.autor then raise exception 'Debe resolver otro administrador.'; end if;
  if p_accion='RECHAZAR' and nullif(trim(p_motivo),'') is null then raise exception 'Indicá el motivo del rechazo.'; end if;
  if i.amount<>a.anterior or i.paid<>a.abonado then raise exception 'La cuota cambió. Actualizá la lista.'; end if;
  update public.com_cuota_ajustes set estado=case when p_accion='APROBAR' then 'APROBADO' else 'RECHAZADO' end,admin_id=u,resuelto=now(),motivo=left(nullif(trim(p_motivo),''),500) where id=p_id returning * into a;
  if p_accion='APROBAR' then update public.com_installments set amount=a.nuevo,version=version+1 where id=cid; end if;
 end if;
 perform public._com_cuota_ev(cid,'AJUSTE_'||a.estado,u,to_jsonb(a));
 return jsonb_build_object('id',a.id,'estado',a.estado);
end $function$
$old$ then raise exception 'BASE_CAMBIADA'; end if; end $guard$;
CREATE OR REPLACE FUNCTION public.com_cuota_ajustar(p_id uuid, p_accion text, p_version integer DEFAULT NULL::integer, p_factura text DEFAULT NULL::text, p_importe numeric DEFAULT NULL::numeric, p_motivo text DEFAULT NULL::text)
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
  if p_importe is null or p_importe<=i.paid or p_importe>=i.amount or round(p_importe,2)<>p_importe then raise exception 'El nuevo importe debe superar lo abonado y ser menor al importe vigente.'; end if;
  if exists(select from public.com_cuota_ajustes where cuota=cid and estado='PENDIENTE') then raise exception 'Ya hay una solicitud pendiente.'; end if;
  insert into public.com_cuota_ajustes(cuota,autor,factura,anterior,abonado,nuevo) values(cid,u,trim(p_factura),i.amount,i.paid,p_importe) returning * into a;
  if public._com_admin() then
    update public.com_cuota_ajustes set estado='APROBADO',admin_id=u,resuelto=now(),motivo='Cambio directo de Administración' where id=a.id returning * into a;
    update public.com_installments set amount=a.nuevo,version=version+1 where id=cid;
  end if;
 else
  select * into a from public.com_cuota_ajustes where id=p_id and estado='PENDIENTE' for update;
  if not found then raise exception 'La solicitud ya fue resuelta.'; end if;

  if p_accion='RECHAZAR' and nullif(trim(p_motivo),'') is null then raise exception 'Indicá el motivo del rechazo.'; end if;
  if i.amount<>a.anterior or i.paid<>a.abonado then raise exception 'La cuota cambió. Actualizá la lista.'; end if;
  update public.com_cuota_ajustes set estado=case when p_accion='APROBAR' then 'APROBADO' else 'RECHAZADO' end,admin_id=u,resuelto=now(),motivo=left(nullif(trim(p_motivo),''),500) where id=p_id returning * into a;
  if p_accion='APROBAR' then update public.com_installments set amount=a.nuevo,version=version+1 where id=cid; end if;
 end if;
 perform public._com_cuota_ev(cid,'AJUSTE_'||a.estado,u,to_jsonb(a));
 return jsonb_build_object('id',a.id,'estado',a.estado);
end $function$
;