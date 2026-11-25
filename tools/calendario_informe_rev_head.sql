-- =====================================================================================================================
-- REVERSIÓN · INFORME DIARIO · DOMINGOS Y FERIADOS (20261124) · NO APLICAR sin autorización.
-- Restaura EXACTAMENTE daily_dispatch_prepare y daily_dispatch_claim (huellas verificadas) y retira el calendario y sus funciones.
-- NO toca informes, destinatarios ni hojas: los informes ya enviados quedan; los pendientes siguen su curso con la regla anterior (todos los días).
-- =====================================================================================================================
begin;
set local lock_timeout='5s';
do $chk$ begin
  if to_regclass('public.ar_national_holidays') is null then raise exception 'NADA_QUE_REVERTIR: el calendario no está instalado. No se modificó nada.'; end if;
end $chk$;
