-- SOLO PRUEBAS LOCALES · enciende los interruptores de 08 y 09 (en producción: ver INFORME_V4, procedimiento de publicación).
update public.okd_feature_flags set enabled = true, updated_at = now(), updated_by = 'QA' where key in ('regla_cc_factura', 'tope_cuenta_corriente');
