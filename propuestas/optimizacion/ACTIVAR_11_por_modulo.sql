-- Activación GRADUAL de 11 (un interruptor por vez; cada uno se apaga con enabled = false, sin revertir lo demás)
-- 1) correos programados
update public.okd_feature_flags set enabled = true, updated_at = now(), updated_by = 'ACTIVAR_11' where key = 'opt_cron_mail';
-- 2) push (después de verificar 1 un día)
-- update public.okd_feature_flags set enabled = true, updated_at = now(), updated_by = 'ACTIVAR_11' where key = 'opt_cron_push';
-- 3) app: consultas de fondo (requiere la app publicada con este paquete)
-- update public.okd_feature_flags set enabled = true, updated_at = now(), updated_by = 'ACTIVAR_11' where key = 'opt_front_poll';
-- Control: select key, enabled, updated_at from public.okd_feature_flags where key like 'opt_%';
