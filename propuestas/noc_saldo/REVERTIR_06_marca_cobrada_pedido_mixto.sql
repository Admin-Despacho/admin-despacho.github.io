begin;
do $$ declare anterior text; begin
 if (select md5(prosrc) from pg_proc where oid='public._noc_order_floor(text,text,text,boolean)'::regprocedure) <> 'b8906596daccb1d93903a9356b958bff' then raise exception 'Base incompatible'; end if;
 select def into strict anterior from public.noc_floor_backup where id=3;
 execute anterior;
end $$;
delete from public.noc_floor_backup where id=3;
commit;
