-- DATOS · Pre-aprobaciones E-CHEQ V2 · se ejecuta DESPUÉS de 20261212_preaprobaciones_echeq_v2.sql
-- Decisión de Administración (11/12/2026): CUENTA B QA (cód. 91077, CUIT 27222222228) queda a cargo de CUENTA A QA
-- (cód. 91004, CUIT 30712345671): ambas cuentas son del mismo titular. Se VINCULAN: cada una acepta los CUIT de la otra y ambas suman sus
-- E-CHEQ recibidos al promedio. La vigencia de cada cuenta no cambia. Queda en audit_log como acción de Administración.
begin;
do $$ declare v_cel uuid; v_del uuid; adm uuid; begin
  select id into v_cel from public.com_clients where erp_id = '91004' and razon_social = 'CUENTA A QA' and regexp_replace(coalesce(cuit, ''), '\D', '', 'g') = '30712345671';
  select id into v_del from public.com_clients where erp_id = '91077' and razon_social = 'CUENTA B QA' and regexp_replace(coalesce(cuit, ''), '\D', '', 'g') = '27222222228';
  select id into adm from public.profiles where id = 'e0000000-0000-0000-0000-000000009999' and role = 'ADMIN' and status = 'ACTIVO';   -- perfil «Administrador»
  if v_cel is null or v_del is null or adm is null then raise exception 'DATOS_CAMBIADOS: no se encontraron las dos cuentas o el perfil de Administración; no se modificó nada'; end if;
  insert into public.com_echeq_links(a, b, linked_by, note) values (least(v_cel, v_del), greatest(v_cel, v_del), adm, 'Mismo titular: CUENTA B QA queda a cargo de CUENTA A QA (indicado por Administración el 11/12/2026)')
  on conflict (a, b) do nothing;
  if found then insert into public.audit_log(actor_id, action, target_type, target_id, after)
    values (adm, 'ECHEQ_CUENTAS_VINCULADAS', 'com_client', v_cel::text, jsonb_build_object('otra_cuenta', 'CUENTA B QA', 'codigo', '91077', 'motivo', 'Mismo titular: CUENTA B QA queda a cargo de CUENTA A QA (indicado por Administración el 11/12/2026)')); end if;
end $$;
commit;
