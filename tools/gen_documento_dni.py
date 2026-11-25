"""DOCUMENTO DNI EN AUTORIZACIONES COMERCIALES · genera propuestas/comercial/20261201001400_comercial_documento_dni.sql y su reversión desde el
TEXTO EXACTO vigente (000100 a 001300). Cada reemplazo se verifica; si no coincide, falla sin escribir nada."""
import re, glob, sys
files = [f for f in sorted(glob.glob('propuestas/comercial/2026120100[0-9][0-9]00_*.sql')) if int(re.search(r'20261201(\d{6})', f).group(1)) <= 1300]
last = {}
for f in files:
    s = open(f, encoding='utf-8').read()
    for m in re.finditer(r"create or replace function public\.([a-z_]+)\(", s):
        last[m.group(1)] = s[m.start():s.find('$$;', s.find('$$', m.start()) + 2) + 3]
NAMES = ('_com_kpi_raw', 'com_client_finance', 'com_sources_status', 'com_ingest', 'com_import_clients')
ORIG = {n: last[n] for n in NAMES}
MD5 = {'_com_kpi_raw': ('public._com_kpi_raw(uuid,timestamptz)', 'b6e2817fc5bd7c1e09ad7ef35e442b63'),   # con 20261119191000_kpi_comprobantes_por_dni
       'com_client_finance': ('public.com_client_finance(uuid)', '568d98674e35b2884607fd6fca85e36b'),
       'com_sources_status': ('public.com_sources_status()', '9aba93c5bbc9f5202df34595edb28fbc'),
       'com_ingest': ('public.com_ingest(text,jsonb,jsonb)', 'afcc1f9ab96df7ba8962909894061e92'),   # con 20261119191000_kpi_comprobantes_por_dni
       'com_import_clients': ('public.com_import_clients(text,text,jsonb)', '7a01ddd5cab6251d33d8ecd21511d959')}
new = dict(ORIG)
def rep(name, a, b, n=1):
    if new[name].count(a) != n: sys.exit(f'REEMPLAZO FALLIDO en {name}: se esperaban {n} y hay {new[name].count(a)} · {a[:80]}')
    new[name] = new[name].replace(a, b)
K = 'public._com_client_doc_key(c)'
# KPI: el cliente se cruza por su CLAVE de documento (CUIT igual que hoy; DNI válido y NO ambiguo como «DNI:nnnn»)
# V3 · se CONSERVA la corrección del 19/11 (kpi_comprobantes_por_dni): cliente DNI ACTIVO y válido, mensajes de DNI compartido y de
# «sin comprobantes todavía»; la clave es la MISMA que usan la ingesta y la recuperación (_com_client_doc_key)
rep('_com_kpi_raw', "  if c.cuit is null then return jsonb_build_object('status', 'SIN_HISTORIAL', 'detail', 'El cliente no tiene CUIT/CUIL válido en el padrón: no se puede cruzar con las cargas de Depósito.',",
    open('tools/documento_dni_kpi.sql', encoding='utf-8').read() + "  if c.cuit is null then return jsonb_build_object('status', 'SIN_HISTORIAL', 'detail', 'El cliente no tiene CUIT/CUIL válido en el padrón: no se puede cruzar con las cargas de Depósito.',")
# saldo de cuenta corriente: misma clave
rep('com_client_finance', "if not found or c.cuit is null then return", "if not found or " + K + " is null then return")
rep('com_client_finance', 'c.cuit', K, 2)
# estado de fuentes: clientes sin historial por su clave
rep('com_sources_status', "(c.cuit is null or not exists (select 1 from public.com_sc_documents d where d.cuit = c.cuit))",
    "(" + K + " is null or not exists (select 1 from public.com_sc_documents d where d.cuit = " + K + "))")
# ingesta: se conserva el DNI válido (clave «DNI:nnnn»); vacío, malformado o genérico se descarta como antes; el padrón se cruza por clave
# V2 · padrón: un número con letras NO se limpia (queda inválido y en revisión; nunca se convierte en un DNI válido)
rep('com_import_clients', "n := regexp_replace(coalesce(r->>'doc_number', ''), '\\D', '', 'g');",
    "n := case when coalesce(r->>'doc_number', '') ~ '[^0-9[:space:].\\-/]' then btrim(r->>'doc_number') else regexp_replace(coalesce(r->>'doc_number', ''), '\\D', '', 'g') end;   -- V2: con letras NO se limpia")
# V3 · el bucle de com_ingest usa la lógica ÚNICA por fila (_com_row_doc + _com_apply_row), la MISMA que la recuperación
ing = new['com_ingest']
a0 = ing.index("  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]')) loop")
a1 = ing.index("  end loop;\n  -- conciliación con el padrón")
new['com_ingest'] = ing[:a0] + open('tools/documento_dni_bucle.sql', encoding='utf-8').read() + ing[a1:]
rep('com_ingest', "  add_ int := 0; seen int := 0; conf int := 0; skip_cuit int := 0; skip_san int := 0; unk int := 0;",
    "  add_ int := 0; seen int := 0; conf int := 0; skip_cuit int := 0; skip_san int := 0; unk int := 0; rr record; dk jsonb; v text; held int := 0;")
rep('com_ingest', "'saldo_anterior', coalesce((stats->>'saldo_anterior')::int, 0) + skip_san, 'sin_clasificar', coalesce((stats->>'sin_clasificar')::int, 0) + unk),",
    "'saldo_anterior', coalesce((stats->>'saldo_anterior')::int, 0) + skip_san, 'sin_clasificar', coalesce((stats->>'sin_clasificar')::int, 0) + unk,\n      'retenidas_sin_original', coalesce((stats->>'retenidas_sin_original')::int, 0) + held),")
# V3 · la conciliación con el padrón también es COMPARTIDA (com_ingest y el cierre de la recuperación)
ing = new['com_ingest']
c0 = ing.index("  -- conciliación con el padrón (una vez por CUIT y carga; sin sobrescribir)\n  if p_kind = 'SC' then")
c1 = ing.index("  insert into public.com_ingest_batches(ingest_id, batch, rows)")
new['com_ingest'] = ing[:c0] + "  -- conciliación con el padrón (una vez por documento y carga; sin sobrescribir) · V3: lógica COMPARTIDA con la recuperación\n  if p_kind = 'SC' then perform public._com_reconcile_padron(g.id, false); end if;\n" + ing[c1:]
guard = '\n'.join(f"  IF md5(pg_get_functiondef('{sig}'::regprocedure)) <> '{h}' THEN RAISE EXCEPTION 'BASE_CAMBIADA: {n} no coincide con la versión publicada. No se modificó nada.'; END IF;" for n, (sig, h) in MD5.items())
head = open('tools/documento_dni_head.sql', encoding='utf-8').read().replace('__GUARD__', guard)
body = '\n\n'.join('-- ' + n + ' (texto EXACTO vigente + reemplazos verificados)\n' + new[n] for n in NAMES)
open('propuestas/comercial/20261201001400_comercial_documento_dni.sql', 'w', encoding='utf-8').write(head + '\n' + body + "\n\ncomment on function public._com_doc_key(text) is 'OKD:DOCUMENTO_DNI_V3';\nCOMMIT;\n")
# V3 · reversión GENÉRICA: restaura las definiciones guardadas al aplicar (exactamente lo que había) y verifica cada huella
rev = open('tools/documento_dni_rev_head.sql', encoding='utf-8').read() + """
DO $rest$ DECLARE b record; BEGIN
  IF (SELECT count(*) FROM public.com_v3_fn_backup) <> 5 THEN RAISE EXCEPTION 'SIN_RESPALDO_DE_DEFINICIONES: no se modificó nada.'; END IF;
  FOR b IN SELECT * FROM public.com_v3_fn_backup LOOP EXECUTE b.def; END LOOP;
  FOR b IN SELECT * FROM public.com_v3_fn_backup LOOP
    IF md5(pg_get_functiondef(b.firma::regprocedure)) <> b.md5 THEN RAISE EXCEPTION 'REVERSION_INEXACTA: %', b.firma; END IF;
  END LOOP;
END $rest$;
""" + "drop function public.com_recovery_status();\ndrop function public.com_recover_dni_finish(bigint, int);\ndrop function public._com_reconcile_padron(bigint, boolean);\ndrop function public.com_recover_dni(bigint, int, jsonb);\ndrop function public._com_apply_row(public.com_ingests, jsonb, text);\ndrop function public._com_doc_row_key(text, jsonb);\ndrop function public._com_row_doc(jsonb);\ndrop function public._com_client_doc_key(public.com_clients, boolean);\ndrop function public._com_doc_key(text);\ndrop table public.com_v3_fn_backup;\nCOMMIT;\n"
open('propuestas/comercial/REVERSION_DOCUMENTO_DNI.sql', 'w', encoding='utf-8').write(rev)
print('generadas 001400 y su reversión')
