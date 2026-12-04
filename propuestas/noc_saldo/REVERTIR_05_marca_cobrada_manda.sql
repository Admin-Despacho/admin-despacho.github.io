-- Reversión de 05: vuelve _noc_order_floor a la definición de producción del 03/12 (respaldo id 2, md5 6c346b6c…).
begin;
do $$ declare anterior text; begin
 select def into strict anterior from public.noc_floor_backup where id=2;
 if md5(anterior) <> '6c346b6c952e4581f8195f4b7bf0b2c6' then raise exception 'Respaldo incompatible'; end if;
 execute anterior;
end $$;
delete from public.noc_floor_backup where id = 2;
commit;
