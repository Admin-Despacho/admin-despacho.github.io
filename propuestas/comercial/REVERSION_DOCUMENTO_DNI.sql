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

DO $rest$ DECLARE b record; BEGIN
  IF (SELECT count(*) FROM public.com_v3_fn_backup) <> 5 THEN RAISE EXCEPTION 'SIN_RESPALDO_DE_DEFINICIONES: no se modificó nada.'; END IF;
  FOR b IN SELECT * FROM public.com_v3_fn_backup LOOP EXECUTE b.def; END LOOP;
  FOR b IN SELECT * FROM public.com_v3_fn_backup LOOP
    IF md5(pg_get_functiondef(b.firma::regprocedure)) <> b.md5 THEN RAISE EXCEPTION 'REVERSION_INEXACTA: %', b.firma; END IF;
  END LOOP;
END $rest$;
drop function public.com_recovery_status();
drop function public.com_recover_dni_finish(bigint, int);
drop function public._com_reconcile_padron(bigint, boolean);
drop function public.com_recover_dni(bigint, int, jsonb);
drop function public._com_apply_row(public.com_ingests, jsonb, text);
drop function public._com_doc_row_key(text, jsonb);
drop function public._com_row_doc(jsonb);
drop function public._com_client_doc_key(public.com_clients, boolean);
drop function public._com_doc_key(text);
drop table public.com_v3_fn_backup;
COMMIT;
