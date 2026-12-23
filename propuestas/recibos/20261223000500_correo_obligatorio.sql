do $update$
declare f regprocedure; a text; b text;
begin
foreach f in array array['public.rec_submit(uuid,integer,jsonb,jsonb,text,text,text)'::regprocedure,'public.rec_resolve(uuid,integer,text,text,text,text)'::regprocedure] loop
 a:=pg_get_functiondef(f);
 b:=replace(replace(replace(a,'p_data->>''tipo'' = ''CLIENTE'' and (e is null','(e is null'),'r.data->>''tipo'' = ''CLIENTE'' and (r.email is null','(r.email is null'),'ingresá un correo válido del cliente','ingresá un correo válido del destinatario');
 if position('EMAIL_REQUIRED' in b)=0 or position('''CLIENTE'' and (' in b)>0 then raise exception 'BASE_CAMBIADA'; end if;
 if a<>b then execute b; end if;
end loop;
end $update$;
