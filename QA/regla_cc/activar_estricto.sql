-- SOLO PRUEBAS LOCALES · modo estricto: el tope también para navegadores con la versión anterior.
update public.okd_feature_flags set enabled = true, updated_at = now(), updated_by = 'QA' where key = 'tope_cuenta_corriente_estricto';
