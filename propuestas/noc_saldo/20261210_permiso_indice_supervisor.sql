do $fix$
declare definition text := pg_get_functiondef('public.noc_import_orders(text,jsonb)'::regprocedure);
needle text := 'not coalesce(public.auth_has_perm(''com.sources.upload''),false)';
begin
  if strpos(definition,needle)=0 then raise exception 'Revisar definición de noc_import_orders'; end if;
  execute replace(definition,needle,needle || ' and not (coalesce(public.auth_has_perm(''routes.publish''),false) and exists (select 1 from public.profiles s where s.id=auth.uid() and s.role=''SUPERVISOR_DESPACHO'' and s.status=''ACTIVO''))');
end
$fix$;
