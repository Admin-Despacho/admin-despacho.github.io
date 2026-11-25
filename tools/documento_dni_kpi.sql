  -- V3 · conserva la corrección del 19/11 (cliente DNI ACTIVO y válido) con la MISMA clave que la ingesta y la recuperación
  if c.cuit is null and c.doc_type = 'DNI' and c.doc_valid and c.status = 'ACTIVO' then
    if public._com_client_doc_key(c) is null then
      if exists(select 1 from public.com_clients c0 where c0.id <> c.id and c0.status <> 'BAJA' and c0.cuit is null and c0.doc_type = 'DNI'
                and public._com_doc_key(c0.doc_number) = public._com_doc_key(c.doc_number)) then
        return jsonb_build_object('status','SIN_HISTORIAL','detail','DNI compartido por más de un registro del padrón. Revisar el cruce antes de calcular el KPI.','months_cfg',s.kpi_months,'last_update',last_sc);
      end if;
    else
      c.cuit := public._com_client_doc_key(c);   -- variable local, sin alterar el CUIT del cliente (igual que el 19/11)
      if not exists(select 1 from public.com_sc_documents d0 where d0.cuit = c.cuit) then
        return jsonb_build_object('status','SIN_HISTORIAL','detail','Sin comprobantes vinculados todavía al DNI '||c.doc_number||'. Podés continuar con la solicitud.','months_cfg',s.kpi_months,'last_update',last_sc);
      end if;
    end if;
  end if;
