  for rr in select x.e, x.o::int ix from jsonb_array_elements(coalesce(p_rows, '[]')) with ordinality x(e, o) loop
    r := rr.e;
    if p_kind = 'SC' and coalesce((r->>'san')::boolean, false) then skip_san := skip_san + 1; continue; end if;   -- «Saldo Anterior»: NO es venta
    dk := public._com_row_doc(r);   -- V3: documento ORIGINAL; PWA anterior con apariencia de DNI → RETENIDA (no se atribuye)
    if dk->>'key' is null then
      skip_cuit := skip_cuit + 1;
      if dk->>'motivo' = 'DNI_SIN_ORIGINAL' then
        held := held + 1;
        insert into public.com_ingest_held_rows(ingest_id, batch, idx, motivo, client_name, doc_digits, comp, row)
        values (g.id, b, rr.ix, 'DNI_SIN_ORIGINAL', nullif(btrim(r->>'c'), ''), regexp_replace(coalesce(r->>'cuit', ''), '\D', '', 'g'), left(r->>'comp', 80), r) on conflict do nothing;
      end if;
      continue;
    end if;
    v := public._com_apply_row(g, r, dk->>'key');   -- MISMA lógica que la recuperación
    if v in ('ADD', 'ADD_UNK', 'CC') then add_ := add_ + 1; end if;
    if v = 'ADD_UNK' then unk := unk + 1; end if;
    if v in ('SEEN', 'CONF') then seen := seen + 1; end if;
    if v = 'CONF' then conf := conf + 1; end if;
