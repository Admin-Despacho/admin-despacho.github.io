create or replace function public.rec_request_return(p_id uuid, p_version int, p_reason text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare me public.profiles:=public._rec_me(); r public.rec_receipts; motivo text:=public._rec_txt(p_reason,500); tes uuid;
begin
 perform public._rec_on();
 perform public._com_require_session();
 select * into r from public.rec_receipts where id=p_id for update;
 if not found or r.author_id is distinct from me.id or not public.user_has_perm(me.id,'rec.create') then
   raise exception 'FORBIDDEN: solo el autor puede solicitar la devolución' using errcode='42501';
 end if;
 if r.status<>'PENDIENTE' or r.version is distinct from p_version then
   raise exception 'CONFLICT: el recibo cambió de estado o de versión. Volvé a abrirlo.' using errcode='40001';
 end if;
 if motivo is null then raise exception 'REASON_REQUIRED: indicá qué necesitás corregir' using errcode='23514'; end if;
 if exists(select from public.rec_events where receipt_id=p_id and version=p_version and kind='DEVOLUCION_SOLICITADA') then
   return jsonb_build_object('ok',true,'repeated',true);
 end if;
 tes:=public._rec_treasurer();
 perform public._rec_ev(p_id,p_version,'DEVOLUCION_SOLICITADA',jsonb_build_object('motivo',motivo));
 perform public._rec_notify(tes,'Solicitud de devolución de recibo','Recibo X Nº '||public._rec_fmt(r.number)||' · '||me.full_name||' · '||motivo);
 return jsonb_build_object('ok',true,'repeated',false);
end $$;
revoke all on function public.rec_request_return(uuid,int,text) from public,anon,authenticated;
grant execute on function public.rec_request_return(uuid,int,text) to authenticated;
