do $m$
declare f text;
begin
 f:=pg_get_functiondef('public.com_history(text,jsonb,jsonb,integer)'::regprocedure);
 if strpos(f,'''amount'', coalesce((q.original_terms')=0 then raise exception 'Cambio en historial'; end if;
 execute replace(f,'''amount'', coalesce((q.original_terms','''usd_ars'', case when q.kind=''FINANCIACION'' then q.usd_ars end, ''amount'', coalesce((q.original_terms');
end $m$;