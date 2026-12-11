-- REVERSIÓN de PRE-APROBACIONES E-CHEQ V1. Quita las funciones (la subpestaña deja de funcionar) y CONSERVA los datos cargados
-- (antecedentes importados, identificaciones, suspensiones y usos) para no perder información. Las tablas existentes no se tocan
-- salvo los dos índices agregados, que se quitan.
begin;
drop function if exists public.com_echeq_list(text, text, int, int);
drop function if exists public.com_echeq_status(uuid);
drop function if exists public.com_echeq_import(text, text, jsonb, jsonb, boolean);
drop function if exists public.com_echeq_suspend(uuid, boolean, text);
drop function if exists public.com_echeq_client(uuid);
drop function if exists public.com_echeq_pending();
drop function if exists public.com_echeq_assign(text, uuid);
drop function if exists public.com_echeq_history(int, int);
drop function if exists public.com_echeq_use(uuid, text, jsonb, text);
drop function if exists public._com_echeq_item(public.com_clients, jsonb, boolean);
drop function if exists public._com_echeq_can_view();
drop function if exists public._com_echeq_states(uuid[]);
drop index if exists public.com_requests_echeq_aprob;
drop index if exists public.com_clients_norm_rs;
commit;
-- Eliminación TOTAL (borra los antecedentes importados; solo con decisión expresa de Administración):
-- drop table public.com_echeq_uses, public.com_echeq_suspensions, public.com_echeq_aliases, public.com_echeq_receipts, public.com_echeq_imports;
