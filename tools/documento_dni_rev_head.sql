-- =====================================================================================================================
-- REVERSIÓN · DOCUMENTO DNI (001400 V3) · NO APLICAR sin autorización. Restaura EXACTAMENTE las 5 funciones tal como estaban al aplicar
-- (guardadas en com_v3_fn_backup; huellas verificadas) y elimina las funciones nuevas. NO borra datos: comprobantes con clave «DNI:…», filas
-- retenidas, avance y marcas de la recuperación se conservan (la versión restaurada sigue usando sus propias reglas de DNI).
-- =====================================================================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $chk$ BEGIN
  IF to_regprocedure('public._com_doc_key(text)') IS NULL THEN RAISE EXCEPTION 'NADA_QUE_REVERTIR: 001400 no está aplicada. No se modificó nada.'; END IF;
END $chk$;
