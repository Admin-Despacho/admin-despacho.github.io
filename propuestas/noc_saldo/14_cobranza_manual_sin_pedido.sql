do $guard$
begin
if md5(pg_get_functiondef('public.noc_publication_amounts(jsonb)'::regprocedure)) <> '1fafb4ef18c9b7c371a350cb55ef8112' or md5(pg_get_functiondef('public._noc_cc_valida(text,text[],text)'::regprocedure)) <> '098d673c7446f144c2be36d3e09e5303' or md5(pg_get_functiondef('public._noc_sheet_floors_cc(jsonb)'::regprocedure)) <> 'cf7c90d2515a2e41127de88064b7f57e' then raise exception 'Base modificada'; end if;
execute replace(pg_get_functiondef('public.noc_publication_amounts(jsonb)'::regprocedure),'exacto := jsonb_array_length', $x$exacto := st->'order_numbers' <> '[]'::jsonb and jsonb_array_length$x$);
execute replace(pg_get_functiondef('public._noc_cc_valida(text,text[],text)'::regprocedure),'if cardinality(docs) = 0 then','if cardinality(ords) > 0 and cardinality(docs) = 0 then');
end $guard$;
