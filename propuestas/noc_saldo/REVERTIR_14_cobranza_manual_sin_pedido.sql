do $guard$ begin
if strpos(pg_get_functiondef('public.noc_publication_amounts(jsonb)'::regprocedure),$x$exacto := st->'order_numbers' <> '[]'::jsonb and jsonb_array_length$x$)=0 then raise exception 'Base modificada'; end if;
execute replace(pg_get_functiondef('public.noc_publication_amounts(jsonb)'::regprocedure), $x$exacto := st->'order_numbers' <> '[]'::jsonb and jsonb_array_length$x$, 'exacto := jsonb_array_length');
execute replace(pg_get_functiondef('public._noc_cc_valida(text,text[],text)'::regprocedure),'if cardinality(ords) > 0 and cardinality(docs) = 0 then','if cardinality(docs) = 0 then');
end $guard$;
