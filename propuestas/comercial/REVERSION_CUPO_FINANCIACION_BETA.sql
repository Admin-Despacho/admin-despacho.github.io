-- REVERSIÓN de 20261215000200 (cupo mensual de financiación propia · beta · V2). No modifica solicitudes, aprobaciones ni la importación.
-- Para APAGARLO sin revertir (se conservan cargas e informe): select public.com_fin_quota_set_enabled(false);
-- Las tablas com_fin_quota y com_fin_quota_uses se CONSERVAN como historial (sin acceso desde la app). La foto de deuda por carga se borra (se recalcula).
begin;
drop trigger if exists com_requests_fin_quota on public.com_requests;
drop function if exists public._com_fin_quota_on_approve();
drop function if exists public.com_fin_quota_status();
drop function if exists public.com_fin_quota_set(date, numeric, numeric, text);
drop function if exists public.com_fin_quota_set_enabled(boolean);
drop function if exists public._com_fin_quota_calc(uuid);
drop function if exists public._com_fin_unreflected(timestamptz);
drop function if exists public._com_fin_debt_cianbox();
drop function if exists public._com_fin_debt_compute(bigint);
drop function if exists public._com_comp_norm(text);
drop function if exists public._com_ar_month(timestamptz);
drop table if exists public.com_fin_debt_snapshot;
alter table public.com_settings drop column if exists fin_quota_enabled;
commit;
