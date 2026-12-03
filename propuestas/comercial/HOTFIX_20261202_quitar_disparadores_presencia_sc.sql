-- HOTFIX 02/12/2026: la carga del Saldo comprobante fallaba por los disparadores de presencia por cuota (KPI V3/V5):
-- _com_sc_presencia_cierre hace «delete from pg_temp.okd_sc_toques» sin WHERE y safeupdate (precargado para las sesiones de la API) lo rechaza.
-- Se quitan SOLO los 4 disparadores: la ingesta vuelve a ser la de antes del 02/12. Tabla y funciones quedan (sin uso); el KPI sigue igual.
begin;
set local lock_timeout = '5s';
drop trigger if exists com_sc_toque_ins on public.com_sc_documents;
drop trigger if exists com_sc_toque_upd on public.com_sc_documents;
drop trigger if exists com_sc_presencia_lote on public.com_ingest_batches;
drop trigger if exists com_sc_presencia_recuperacion on public.com_recovery_progress;
commit;