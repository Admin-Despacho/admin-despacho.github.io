"""INFORME DIARIO · DOMINGOS Y FERIADOS NACIONALES · genera propuestas/informe_diario/20261124_CALENDARIO_FERIADOS.sql y su reversión desde el
TEXTO EXACTO instalado (prepare: migración 20261120121000; claim: INTEGRACION_PENDIENTE.sql). Cada reemplazo se verifica."""
import re, sys
def fn(path, head, close):
    """Texto EXACTO de una función: desde su encabezado hasta SU cierre (sin adivinar delimitadores)."""
    s = open(path, encoding='utf-8').read(); i = s.index(head); j = s.index(close, i) + len(close)
    return s[i:j]
ORIG = {'prepare': fn('supabase/migrations/20261120121000_daily_dispatch_allow_report_without_pending_pdfs.sql', 'CREATE OR REPLACE FUNCTION public.daily_dispatch_prepare()', 'end $function$\n;'),
        'claim': fn('propuestas/informe_diario/INTEGRACION_PENDIENTE.sql', 'create function public.daily_dispatch_claim()', 'end $$;').replace('create function public.daily_dispatch_claim()', 'create or replace function public.daily_dispatch_claim()', 1)}
MD5 = {'prepare': ('public.daily_dispatch_prepare()', '92054f00c2f8421e9f04f71093114e4f'), 'claim': ('public.daily_dispatch_claim()', '4d78ef2ef86c4ea46573e049ce74dc2c')}
new = dict(ORIG)
def rep(k, a, b, n=1):
    if new[k].count(a) != n: sys.exit(f'REEMPLAZO FALLIDO en {k}: se esperaban {n} y hay {new[k].count(a)} · {a[:70]}')
    new[k] = new[k].replace(a, b)
CLK = 'public.daily_dispatch_clock()'
rep('prepare', 'now()', CLK, 3)
rep('prepare', "  return jsonb_build_object('state','DISABLED');\n end if;",
    """  return jsonb_build_object('state','DISABLED');
 end if;
 -- Domingos y feriados NACIONALES argentinos (fecha de Mendoza): no se crea ni se avanza ningún informe; las hojas quedan para el próximo día habilitado.
 st := public.daily_dispatch_day_status(d);
 perform public.daily_dispatch_calendar_alert(d);
 if not coalesce((st->>'habil')::boolean, true) then
  return jsonb_build_object('state','NO_HABIL','day',d,'motivo',st->>'motivo','feriado',st->>'feriado');
 end if;""")
rep('prepare', "declare c public.daily_dispatch_control;", "declare st jsonb; c public.daily_dispatch_control;")
rep('claim', 'now()', CLK, 3)
rep('claim', "then return jsonb_build_object('state','DISABLED');end if;",
    "then return jsonb_build_object('state','DISABLED');end if;\n -- Domingos y feriados nacionales: ni envíos pendientes ni reintentos; se retoman el próximo día habilitado (misma clave por destinatario).\n if not coalesce((public.daily_dispatch_day_status((" + CLK + " at time zone 'America/Argentina/Mendoza')::date)->>'habil')::boolean, true) then return jsonb_build_object('state','NO_HABIL');end if;")
guard = '\n'.join(f"  IF md5(pg_get_functiondef('{sig}'::regprocedure)) <> '{h}' THEN RAISE EXCEPTION 'BASE_CAMBIADA: {k} no coincide con la versión instalada. No se modificó nada.'; END IF;" for k, (sig, h) in MD5.items())
head = open('tools/calendario_informe_head.sql', encoding='utf-8').read().replace('__GUARD__', guard)
open('propuestas/informe_diario/20261124_CALENDARIO_FERIADOS.sql', 'w', encoding='utf-8').write(head + '\n' + new['prepare'] + '\n\n' + new['claim'] + '\n' +
  "comment on function public.daily_dispatch_day_status(date) is 'OKD:INFORME_CALENDARIO_V1';\ncommit;\n")
post = '\n'.join(f"  IF md5(pg_get_functiondef('{sig}'::regprocedure)) <> '{h}' THEN RAISE EXCEPTION 'REVERSION_INEXACTA: {k}'; END IF;" for k, (sig, h) in MD5.items())
rev = open('tools/calendario_informe_rev_head.sql', encoding='utf-8').read() + ORIG['prepare'] + '\n\n' + ORIG['claim'] + '\n' + \
  "drop function public.ar_holidays_load_year(int, jsonb, text, text);\ndrop function public.daily_dispatch_can_send();\ndrop function public.daily_dispatch_calendar_status(date);\ndrop function public.daily_dispatch_calendar_alert(date);\ndrop function public.daily_dispatch_day_status(date);\ndrop function public.daily_dispatch_clock();\ndrop table public.ar_national_holidays;\ndrop table public.ar_holiday_years;\nDO $post$ BEGIN\n" + post + "\nEND $post$;\ncommit;\n"
open('propuestas/informe_diario/REVERSION_20261124_CALENDARIO_FERIADOS.sql', 'w', encoding='utf-8').write(rev)
print('generadas la migración del calendario y su reversión')
