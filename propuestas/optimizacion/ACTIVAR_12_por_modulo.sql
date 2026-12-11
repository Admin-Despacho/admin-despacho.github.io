-- Activación GRADUAL de 12 (después de cerrar la ventana de 24 h de opt_cron_mail y opt_cron_push de 11)
-- 1) comm-dispatcher solo con trabajo (controlar: autorizaciones comerciales, informe diario del día siguiente, comunicados programados)
update public.okd_feature_flags set enabled = true, updated_at = now(), updated_by = 'ACTIVAR_12' where key = 'opt_cron_comm';
-- 2) app: lista de hojas del chofer sin sheet_snapshot (requiere la app publicada con este paquete)
-- update public.okd_feature_flags set enabled = true, updated_at = now(), updated_by = 'ACTIVAR_12' where key = 'opt_front_egress';
-- Control: select key, enabled, updated_at from public.okd_feature_flags where key like 'opt_%';
