begin;
do $$ declare anterior text; begin
 if (select md5(prosrc) from pg_proc where oid='public._noc_order_floor(text,text,text,boolean)'::regprocedure) <> '255e3aed07fd7f3d20163abb09a0340d' then raise exception 'Base incompatible'; end if;
 select def into strict anterior from public.noc_floor_backup where id=4;
 execute anterior;
end $$;
delete from public.noc_floor_backup where id=4;
commit;
