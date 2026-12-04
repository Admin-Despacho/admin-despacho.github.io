// SOLO PRUEBAS LOCALES · PUENTE HTTP entre el Constructor REAL (navegador) y el SERVIDOR REAL (base idéntica a producción + migración 03).
// Los pisos los calcula noc_sheet_floors y la publicación la hace publish_route / dispatch_external_route, con el MISMO payload del Constructor.
// Datos FICTICIOS equivalentes a las planillas de tests/e2e/generate_synthetic_un_clic.py (27716 sin saldo ni factura: hallazgo 1).
// Uso: node QA/un_clic/puente.mjs <carpeta de datos> <puerto>
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { base } from './base.mjs';
const [DIR = '/tmp/un_clic_fix', PORT = '55462'] = process.argv.slice(2);
const MIG = 'propuestas/noc_saldo/03_publicar_en_un_clic_piso.sql';
const OP = 'e0000000-0000-0000-0000-000000000005', OTRO = 'e0000000-0000-0000-0000-000000000006';
const D = JSON.parse(readFileSync(DIR + '/datos_servidor.json', 'utf8'));
// PUENTE_MIGS (opcional): migraciones a aplicar, separadas por coma (p. ej. producción del 03/12 = 03 + 04; con la corrección: + 05)
const MIGS = process.env.PUENTE_MIGS ? process.env.PUENTE_MIGS.split(',') : [MIG];
const B = await base({ dir: process.env.PUENTE_DIR || '/tmp/okd-puente', port: Number(process.env.PUENTE_PG_PORT || 55449), aplicar: MIGS });
const q = async (s, a = []) => (await B.c.query(s, a)).rows;
const lit = x => "'" + String(x).replace(/'/g, "''") + "'";
await q(`create schema if not exists tst;
create or replace function tst.u(p uuid) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', p::text, true); perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'iat', extract(epoch from now())::bigint + 60)::text, true); end $$;
create or replace function tst.hf(u uuid, q text) returns text language plpgsql as $f$ declare o text; begin perform tst.u(u); set local role authenticated; begin execute q into o; exception when others then o := 'ERR ' || sqlerrm; end; reset role; return o; end $f$;
grant usage on schema tst to public; grant execute on all functions in schema tst to public;`);
// SERVIDOR: la misma carga diaria que las planillas (una carga completa del Saldo comprobante y el índice de Pedidos)
const L = [`set session_replication_role = replica;`, `insert into public.com_ingests(kind, content_hash, file_name, loaded_at, by_user, at, status) values ('SC', 'qa-puente', 'saldo.xlsx', now() - interval '1 hour', '${OP}', now() - interval '1 hour', 'OK');`,
  `insert into public.noc_order_imports(file_hash, imported_by) values (repeat('b', 64), '${OP}');`];
const ck = comp => comp.replace(/[\s\[\]-]/g, '').toUpperCase();
const doc = (cu, comp, saldo, imp, due = '2026-12-05') => `insert into public.com_sc_documents(doc_key, cuit, client_name, comp, comp_n, prefix, class, doc_date, due, amount, last_saldo, first_ingest_id, last_ingest_id, status)
  values (${lit(cu + '|' + ck(comp) + '|V' + due)}, ${lit(cu)}, 'CLIENTE QA', ${lit(comp)}, ${lit(ck(comp))}, ${lit(comp.slice(0, 3))}, 'VENTA', '2026-11-25', '${due}', ${imp}, ${saldo}, (select max(id) from public.com_ingests), (select max(id) from public.com_ingests), 'OK') on conflict do nothing;`;
for (const [o, x] of Object.entries(D)) {
  if (o === '27716') { const e = x.env; L.push(doc(x.doc, e[1], e[2], e[2]), `insert into public.noc_order_invoices(import_id, order_number, invoices) values ((select max(id) from public.noc_order_imports), '${e[0]}', array[${lit(e[1])}]);`); continue; }   // HALLAZGO: sin saldo ni factura de la mercadería (su envío sí está)
  const cu = /^\d{7,8}$/.test(x.doc) ? 'DNI:' + x.doc : x.doc;   // el Saldo comprobante guarda el DNI con prefijo
  for (const f of x.facs) for (const [due, s] of (f.cuotas || [['2026-12-05', f.saldo]])) L.push(doc(cu, f.fac, s, f.imp, due));   // una fila por cuota (importe original repetido)
  L.push(`insert into public.noc_order_invoices(import_id, order_number, invoices) values ((select max(id) from public.noc_order_imports), '${o}', array[${x.facs.map(f => lit(f.fac)).join(',')}]);`);   // MISMO orden que la planilla
  if (x.env) L.push(doc(cu, x.env[1], x.env[2], x.env[2]), `insert into public.noc_order_invoices(import_id, order_number, invoices) values ((select max(id) from public.noc_order_imports), '${x.env[0]}', array[${lit(x.env[1])}]);`);
  if (x.plan) { const f = x.facs.find(z => z.fac === x.plan), parts = (f.cuotas || [['2026-12-02', f.saldo / 2], ['2026-12-16', f.saldo / 2]]).map(([due, s], k) => ({ due, q: k + 1, s }));   // plan ACTIVO de ESA factura
    L.push(`insert into public.financing_plans(client_key, client_name, comp, comp_label, status, parts, source_pending) values (${lit(cu)}, 'CLIENTE QA', ${lit(ck(f.fac))}, ${lit(f.fac)}, 'ACTIVO', ${lit(JSON.stringify(parts))}::jsonb, ${f.saldo});`); }
}
L.push(`set session_replication_role = origin;`);
await q(L.join('\n'));
const hf = async (u, sql) => (await q(`select tst.hf($1::uuid, $2) r`, [u, sql]))[0].r;
const borradores = new Set();
const H = {
  async floors(b) {
    if (!borradores.has(b.sheet_key)) {   // el borrador del operario en el servidor (con la reserva SOBRANTE 27608) y OTRA hoja con 27609
      const ords = [...new Set(b.stops.flatMap(s => s.order_numbers || []).concat(['27608']))];
      const r = await hf(OP, `select public.reserve_orders(${lit(b.sheet_key)}, array[${ords.map(lit).join(',')}])::text`); if (r.startsWith('ERR')) throw new Error(r);
      if (!(await q(`select 1 from public.order_reservations where order_id = '27609'`)).length) { await hf(OTRO, `select public.reserve_orders('OTRA-HOJA', array['27609'])::text`); }
      borradores.add(b.sheet_key);
    }
    await q(`update public.route_drafts set content = jsonb_build_object('rows', $2::jsonb) where client_sheet_key = $1`, [b.sheet_key, JSON.stringify(b.rows || [])]);   // = el borrador guardado del Constructor
    const r = await hf(OP, `select public.noc_sheet_floors(${lit(JSON.stringify({ sheet_key: b.sheet_key, stops: b.stops }))}::jsonb)::text`);
    if (r.startsWith('ERR')) throw new Error(r.slice(4)); return JSON.parse(r);
  },
  async release(b) { const r = await hf(OP, `select public.release_orders(${lit(b.sheet_key)}, array[${(b.orders || []).map(lit).join(',')}]::text[])::text`); if (r.startsWith('ERR')) throw new Error(r.slice(4)); return Number(r); },
  async publish(b) {
    const p = { ...b.payload, carrier_id: b.mode === 'dispatch' ? 'UCO' : 'INTERNO', responsable_id: b.mode === 'dispatch' ? null : 'e0000000-0000-0000-0000-000000000007', vehicle_id: b.mode === 'dispatch' ? null : 'f0000000-0000-0000-0000-000000000001' };
    // = producción: el Constructor online recibe el id REAL del plan (puente de financiación). La demo genera ids propios (fp-…): se traducen al plan real
    if (Array.isArray(p.financing)) { const out = [];
      for (const it of p.financing) { if (/^[0-9a-f-]{36}$/.test(it.plan_id || '')) { out.push(it); continue; }
        const real = (await q(`select id::text from public.financing_plans where comp = $1 and client_key = $2 and status = 'ACTIVO'`, [it.comp, it.client_key]))[0];
        if (real) out.push({ ...it, plan_id: real.id }); else console.error('PLAN SIN EQUIVALENTE REAL (no se envía):', it.comp, it.client_key); }
      p.financing = out; }
    const fn = b.mode === 'dispatch' ? 'dispatch_external_route' : 'publish_route';
    const r = await hf(OP, `select row_to_json(x)::text from public.${fn}(${lit(JSON.stringify(p))}::jsonb) x`);
    if (r.startsWith('ERR')) throw new Error(r.slice(4)); return JSON.parse(r);
  },
  async hoja(b) {
    const rs = await q(`select r.id, r.number, r.sheet_snapshot->'pdf_model'->'rows' pdf, r.sheet_snapshot->'xlsx_model'->'rows' xls from public.routes r where r.sheet_key = $1`, [b.sheet_key]);
    const st = rs.length ? await q(`select s.seq, s.order_numbers, s.merchandise_amount m, s.shipping_fee e from public.route_stops s where s.route_id = $1 order by s.seq`, [rs[0].id]) : [];
    const res = await q(`select order_id, sheet_key, status from public.order_reservations where order_id in ('27608', '27609')`);
    return { hojas: rs.length, number: rs[0] && rs[0].number, paradas: st.map(s => ({ o: s.order_numbers, m: Number(s.m), e: Number(s.e) })), pdf: rs[0] && rs[0].pdf, xls: rs[0] && rs[0].xls, reservas: res };
  },
};
const srv = http.createServer(async (req, res) => {
  res.setHeader('access-control-allow-origin', '*'); res.setHeader('access-control-allow-headers', 'content-type'); res.setHeader('access-control-allow-methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') { res.end(); return; }
  let body = ''; for await (const ch of req) body += ch;
  try { const f = H[req.url.replace('/', '')]; if (!f) throw new Error('NOT_FOUND'); res.end(JSON.stringify({ ok: true, data: await f(JSON.parse(body || '{}')) })); }
  catch (e) { res.end(JSON.stringify({ ok: false, error: e.message })); }
});
srv.listen(Number(PORT), '127.0.0.1', () => console.log('PUENTE LISTO', PORT));
const fin = async () => { srv.close(); await B.fin(); process.exit(0); };
process.on('SIGTERM', fin); process.on('SIGINT', fin);
