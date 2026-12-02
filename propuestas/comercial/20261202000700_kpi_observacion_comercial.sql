-- Guardar las referencias comerciales en la misma foto que el capital identificado.
do $migration$
declare
  definition text := pg_get_functiondef('public._com_kpi_raw(uuid,timestamptz)'::regprocedure);
  original text := $old$'identificado', round(tot, 2), 'ops', ok_ops$old$;
  replacement text := $new$'identificado', round(tot, 2),
    'referencia_comercial', case when tot > 0 then jsonb_build_object(
      'piso_pct', s.floor_pct, 'techo_pct', s.ceiling_pct,
      'piso', round(tot * s.floor_pct / 100, 2), 'techo', round(tot * s.ceiling_pct / 100, 2)) end,
    'ops', ok_ops$new$;
begin
  if strpos(definition, original) = 0 then raise exception 'Definición del KPI incompatible'; end if;
  execute replace(definition, original, replacement);
end $migration$;
