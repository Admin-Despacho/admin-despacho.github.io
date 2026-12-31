CREATE OR REPLACE FUNCTION public._rec_validate(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare cuil_firma text; d jsonb; l jsonb; lines jsonb := '[]'; tot bigint := 0; c bigint; med text; cur text; f jsonb; fac jsonb := null; imp jsonb := '[]'; suma bigint := 0; numero text; clase text; claves text[] := '{}'; a jsonb; adj jsonb := '[]'; party jsonb; k text; n int := 0;
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'BAD_INPUT' using errcode = '22023'; end if;
  cur := upper(coalesce(p->>'moneda', ''));
  if cur not in ('ARS', 'USD') then raise exception 'BAD_CURRENCY: elegí ARS o USD (una sola moneda por recibo)' using errcode = '23514'; end if;
  if coalesce(p->>'tipo', '') not in ('CLIENTE', 'COLABORADOR') then raise exception 'BAD_TYPE: elegí si es de un cliente o entre colaboradores' using errcode = '23514'; end if;
  foreach k in array array['entrega', 'recibe'] loop
    party := p->k;
    if jsonb_typeof(party) is distinct from 'object' or public._rec_txt(party->>'nombre', 120) is null then
      raise exception 'PARTY_REQUIRED: falta quién %', case k when 'entrega' then 'entrega' else 'recibe' end using errcode = '23514'; end if;
  end loop;
  cuil_firma := btrim(coalesce(p#>>'{entrega,cuil}',''));
  if cuil_firma !~ '^([0-9]{11}|[0-9]{2}-[0-9]{8}-[0-9])$'
     or left(cuil_firma,2) not in ('20','23','24','27')
     or substr(replace(cuil_firma,'-',''),3,8)='00000000'
     or public._cuit_valid(replace(cuil_firma,'-','')) is not true then
    raise exception 'CUIL_REQUIRED: Ingresá el CUIL válido de quien entrega y firma (11 dígitos). Si no ves el campo, actualizá la aplicación.' using errcode='23514';
  end if;
  if public._rec_txt(p->>'concepto', 300) is null then raise exception 'CONCEPT_REQUIRED: falta el concepto' using errcode = '23514'; end if;
  if jsonb_typeof(p->'lineas') is distinct from 'array' or jsonb_array_length(p->'lineas') = 0 then raise exception 'LINES_REQUIRED: cargá al menos un medio de pago' using errcode = '23514'; end if;
  if jsonb_array_length(p->'lineas') > 20 then raise exception 'BAD_INPUT: hasta 20 medios de pago' using errcode = '23514'; end if;
  for l in select value from jsonb_array_elements(p->'lineas') loop
    n := n + 1; med := upper(coalesce(l->>'medio', ''));
    if med not in ('EFECTIVO', 'TRANSFERENCIA', 'CHEQUE', 'ECHEQ', 'OTRO') then raise exception 'BAD_METHOD: medio de pago inválido (renglón %)', n using errcode = '23514'; end if;
    if jsonb_typeof(l->'importe_cents') is distinct from 'number' or (l->>'importe_cents') !~ '^[0-9]+$' then raise exception 'BAD_AMOUNT: importe inválido (renglón %)', n using errcode = '23514'; end if;
    c := (l->>'importe_cents')::bigint;
    if c <= 0 or c > 99999999999999 then raise exception 'BAD_AMOUNT: el importe tiene que ser mayor a cero (renglón %)', n using errcode = '23514'; end if;
    if med = 'OTRO' and public._rec_txt(l->>'detalle', 120) is null then raise exception 'BAD_METHOD: en «Otro» indicá el medio (renglón %)', n using errcode = '23514'; end if;
    tot := tot + c;
    lines := lines || jsonb_build_array(jsonb_build_object('medio', med, 'detalle', public._rec_txt(l->>'detalle', 120), 'referencia', public._rec_txt(l->>'referencia', 120), 'importe_cents', c));
  end loop;
  if p ? 'imputaciones' and jsonb_typeof(p->'imputaciones') <> 'array' then raise exception 'BAD_INVOICE: lista inválida'; end if;
  if jsonb_typeof(p->'factura')='object' and p ? 'imputaciones' then raise exception 'BAD_INVOICE: dos formatos de imputación'; end if;
  for f in select value from jsonb_array_elements(coalesce(p->'imputaciones',case when jsonb_typeof(p->'factura')='object' then jsonb_build_array(p->'factura') else '[]'::jsonb end)) loop
    numero := public._rec_txt(f->>'numero',40); clase := coalesce(f->>'tipo','FACTURA');
    if numero is null or length(btrim(f->>'numero'))>40 or clase not in ('FACTURA','NDP') then raise exception 'BAD_INVOICE: verificá tipo y número' using errcode='23514'; end if;
    if (clase||':'||upper(numero))=any(claves) then raise exception 'BAD_INVOICE: comprobante repetido' using errcode='23514'; end if;
    claves:= array_append(claves,clase||':'||upper(numero));
    if coalesce(f->>'importe_cents','') !~ '^[0-9]{1,16}$' then raise exception 'BAD_INVOICE: completá el importe' using errcode='23514'; end if;
    c:=(f->>'importe_cents')::bigint;
    if c<=0 or c>tot-suma then raise exception 'BAD_INVOICE: el importe debe ser positivo y no superar el total disponible' using errcode='23514'; end if;
    suma:=suma+c;
    imp:=imp||jsonb_build_array(jsonb_build_object('tipo',clase,'numero',numero,'importe_cents',c));
  end loop;
  if suma=0 then raise exception 'BAD_INVOICE: cargá al menos una factura o NDP con número e importe' using errcode='23514'; end if;
  if jsonb_typeof(p->'adjuntos') = 'array' then
    if jsonb_array_length(p->'adjuntos') > 5 then raise exception 'BAD_INPUT: hasta 5 comprobantes' using errcode = '23514'; end if;
    for a in select value from jsonb_array_elements(p->'adjuntos') loop
      adj := adj || jsonb_build_array(jsonb_build_object('path', a->>'path', 'sha256', a->>'sha256', 'mime', a->>'mime', 'size', (a->>'size')::int, 'nombre', public._rec_txt(a->>'nombre', 120)));
    end loop;
  end if;
  d := jsonb_build_object('tipo', p->>'tipo', 'moneda', cur, 'concepto', public._rec_txt(p->>'concepto', 300), 'lineas', lines, 'factura', fac, 'imputaciones', imp, 'adjuntos', adj,
    'entrega', jsonb_build_object('cuil', replace(cuil_firma,'-',''), 'nombre', public._rec_txt(p->'entrega'->>'nombre', 120), 'padron', public._rec_txt(p->'entrega'->>'padron', 20), 'ref', public._rec_txt(p->'entrega'->>'ref', 60), 'doc', public._rec_txt(p->'entrega'->>'doc', 20)),
    'recibe', jsonb_build_object('nombre', public._rec_txt(p->'recibe'->>'nombre', 120), 'padron', public._rec_txt(p->'recibe'->>'padron', 20), 'ref', public._rec_txt(p->'recibe'->>'ref', 60), 'doc', public._rec_txt(p->'recibe'->>'doc', 20)),
    'observaciones', public._rec_txt(p->>'observaciones', 500));
  return jsonb_build_object('d', d, 'total', tot, 'currency', cur);
end $function$
;