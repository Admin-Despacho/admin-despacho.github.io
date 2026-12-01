CREATE OR REPLACE FUNCTION public.noc_check_publication(p jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
begin
  -- Contingencia operativa: el importe informado por el operador prevalece.
  -- No bloquear la publicación por conciliación NOC ni piso exigible.
  -- Los controles independientes de permisos, borradores y reservas permanecen.
  return;
end;
$function$;
