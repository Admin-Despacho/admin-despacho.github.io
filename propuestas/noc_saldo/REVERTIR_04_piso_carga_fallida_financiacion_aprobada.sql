begin;
do $$ declare anterior text; begin
 select def into strict anterior from public.noc_floor_backup where id=1;
 if md5(anterior) <> 'dad08266b42560ac908f0a6cfc5187da' then raise exception 'Respaldo incompatible'; end if;
 execute anterior;
end $$;
commit;
