// SOLO PRUEBAS LOCALES · PUENTE entre el Constructor REAL (navegador) y el SERVIDOR REAL (base idéntica a producción: 03 a 07 + la 08 si se pide).
// Igual que QA/un_clic/puente.mjs (pisos, publicación, reservas de pedidos) y además NOTAS DE CRÉDITO: detección, reserva, liberación y
// revisión del borrador van a la base real (detect_credit_notes, apply_credit_note, release_credit_note, noc_review_sheet).
// Datos FICTICIOS de tests/e2e/generate_synthetic_regla_cc.py (datos_regla.json). Uso: node QA/regla_cc/puente_regla.mjs <carpeta> <puerto> [con|sin]
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { base } from '../un_clic/base.mjs';
const [DIR = '/tmp/regla_cc', PORT = '55470', MODO = 'con'] = process.argv.slice(2);
const P = 'propuestas/noc_saldo/';
const MIGS = ['03_publicar_en_un_clic_piso', '04_piso_carga_fallida_financiacion_aprobada', '05_marca_cobrada_manda', '06_marca_cobrada_pedido_mixto', '07_cobranza_por_concepto']
  .concat(MODO !== 'sin' ? ['08_regla_cc_supera_factura', '09_tope_saldo_a_favor'] : []).concat(MODO === 'definitivos' ? ['10_publicar_importes_definitivos'] : []).map(f => P + f + '.sql')   // definitivos = + 10 (10/12/2026)
  // con = 08 + 09 con los interruptores ENCENDIDOS · apagado = 08 + 09 APAGADOS (= producción) · estricto = encendidos + modo estricto
  .concat(['con', 'estricto'].includes(MODO) ? ['QA/regla_cc/activar_flags.sql'] : []).concat(MODO === 'estricto' ? ['QA/regla_cc/activar_estricto.sql'] : []);
const OP = 'e0000000-0000-0000-0000-000000000005';
const D = JSON.parse(readFileSync(DIR + '/datos_regla.json', 'utf8'));
const B = await base({ dir: process.env.PUENTE_DIR || '/tmp/okd-puente-regla', port: Number(process.env.PUENTE_PG_PORT || 55449), aplicar: MIGS });
const q = async (s, a = []) => (await B.c.query(s, a)).rows;
const lit = x => x == null ? 'null' : "'" + String(x).replace(/'/g, "''") + "'";
await q(`create schema if not exists tst;
create or replace function tst.u(p uuid) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', p::text, true); perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'iat', extract(epoch from now())::bigint + 60)::text, true); end $$;
create or replace function tst.hf(u uuid, q text) returns text language plpgsql as $f$ declare o text; begin perform tst.u(u); set local role authenticated; begin execute q into o; exception when others then o := 'ERR ' || sqlerrm; end; reset role; return o; end $f$;
grant usage on schema tst to public; grant execute on all functions in schema tst to public;`);
const hf = async sql => (await q(`select tst.hf($1::uuid, $2) r`, [OP, sql]))[0].r;
const J = async sql => { const r = await hf(sql); if (r == null) return null; if (r.startsWith('ERR')) throw new Error(r.slice(4)); return JSON.parse(r); };
const ck = c => c.replace(/[\s\[\]-]/g, '').toUpperCase();
// ── SERVIDOR: carga diaria (Saldo comprobante: una carga ANTERIOR con las facturas que después se saldaron y la ÚLTIMA carga completa;
//    cuenta corriente: última carga completa; índice de Pedidos) = las planillas del Constructor
await q(`set session_replication_role = replica`);
const ing = async (kind, h) => (await q(`insert into public.com_ingests(kind, content_hash, file_name, loaded_at, by_user, at, status) values ($1, $2, $3, clock_timestamp(), $4, now(), 'OK') returning id`, [kind, h, kind.toLowerCase() + '.xlsx', OP]))[0].id;
const scVieja = await ing('SC', 'qa-regla-sc-1');
const doc = (d, ingest) => q(`insert into public.com_sc_documents(doc_key, cuit, client_name, comp, comp_n, prefix, class, doc_date, due, amount, last_saldo, first_ingest_id, last_ingest_id, status)
  values ($1, $2, 'CLIENTE QA', $3, $4, $5, 'VENTA', '2026-11-25', $6, $7, $8, $9, $9, 'OK')`, [d.cuit + '|' + ck(d.comp) + '|V' + d.due, d.cuit, d.comp, ck(d.comp), d.comp.slice(0, 3), d.due, d.imp, d.saldo, ingest]);
for (const d of D.docs) await doc(d, scVieja);
const scNueva = await ing('SC', 'qa-regla-sc-2');
await q(`update public.com_sc_documents set last_ingest_id = $1 where comp <> all($2::text[])`, [scNueva, D.docs.filter(d => d.saldada).map(d => d.comp)]);   // la saldada ya no figura
const imp = (await q(`insert into public.noc_order_imports(file_hash, imported_by) values (repeat('d', 64), $1) returning id`, [OP]))[0].id;
for (const [o, invs] of Object.entries(D.indice)) await q(`insert into public.noc_order_invoices(import_id, order_number, invoices) values ($1, $2, $3)`, [imp, o, invs]);
for (const p of D.planes) await q(`insert into public.financing_plans(client_key, client_name, comp, comp_label, status, parts, source_pending) values ($1, 'CLIENTE QA', $2, $3, 'ACTIVO', $4::jsonb, $5)`,
  [p.cuit, ck(p.comp), p.comp, JSON.stringify((p.cuotas || []).map(([due, s], k) => ({ due, q: k + 1, s }))), p.saldo]);
async function cargaCC(cambios = {}) { const id = await ing('CC', 'qa-regla-cc-' + Date.now());
  for (const [cu, c] of Object.entries(D.clientes)) await q(`insert into public.com_cc_balances(ingest_id, cuit, client_name, saldo, localidad) values ($1, $2, $3, $4, 'Junín')`, [id, cu, c.nombre, cambios[cu] != null ? cambios[cu] : c.cc]); return id; }
await cargaCC();
await q(`set session_replication_role = origin`);
const borradores = new Set();
async function borrador(sheet, rows, orders) {   // el borrador del operario en el servidor (= route_drafts.content.rows del Constructor)
  if (!borradores.has(sheet)) { const r = await hf(`select public.reserve_orders(${lit(sheet)}, array[${orders.map(lit).join(',')}]::text[])::text`); if (r && r.startsWith('ERR')) throw new Error(r.slice(4)); borradores.add(sheet); }
  if (rows) await q(`update public.route_drafts set content = jsonb_build_object('rows', $2::jsonb) where client_sheet_key = $1`, [sheet, JSON.stringify(rows)]);
}
const H = {
  async floors(b) { await borrador(b.sheet_key, b.rows, [...new Set(b.stops.flatMap(s => s.order_numbers || []))]); const { rows, ...pl } = b; return J(`select public.noc_sheet_floors(${lit(JSON.stringify(pl))}::jsonb)::text`); },   // el pedido del Constructor tal cual (incluye okd_cliente)
  async orders_release(b) { const r = await hf(`select public.release_orders(${lit(b.sheet_key)}, array[${(b.orders || []).map(lit).join(',')}]::text[])::text`); if (r && r.startsWith('ERR')) throw new Error(r.slice(4)); return Number(r); },
  async detect(b) { await borrador(b.sheet_key, b.rows, b.orders || []); return J(`select public.detect_credit_notes(${lit(b.sheet_key)}, ${lit(JSON.stringify(b.items))}::jsonb)::text`); },
  async apply(b) { await borrador(b.p.sheet_key, b.rows, b.orders || b.p.order_numbers || []); return J(`select public.apply_credit_note(${lit(JSON.stringify(b.p))}::jsonb)::text`); },
  async apply_vieja(b) {   // BORRADOR ANTIGUO: la reserva como la hacía la versión anterior (sin la regla), con la sesión del operario
    await borrador(b.p.sheet_key, null, b.orders || []); const fn = MODO === 'con' ? '_apply_credit_note_v07' : 'apply_credit_note';
    await q('begin'); try { await q(`select tst.u($1::uuid)`, [OP]); const r = (await q(`select public.${fn}($1::jsonb)::text r`, [JSON.stringify(b.p)]))[0].r; await q('commit'); return JSON.parse(r); }
    catch (e) { await q('rollback'); throw e; } },
  async noc_release(b) { const r = await hf(`select public.release_credit_note(${lit(b.sheet_key)}, ${lit(b.fp)})::text`); if (r && r.startsWith('ERR')) throw new Error(r.slice(4)); return Number(r); },
  async review(b) { if (MODO !== 'con') return { liberadas: [] }; await borrador(b.sheet_key, b.rows, b.orders || []); return J(`select public.noc_review_sheet(${lit(b.sheet_key)})::text`); },
  async movimiento(b) {   // V4 · movimiento contable que llega entre la revisión y la publicación: crédito en el Saldo comprobante + nueva carga COMPLETA de CC
    await q(`set session_replication_role = replica`);
    await doc({ cuit: b.cuit, comp: b.comp, imp: Math.abs(b.saldo), saldo: b.saldo, due: '2026-12-08' }, scNueva);
    const id = await cargaCC(b.cambios || {}); await q(`set session_replication_role = origin`); return id; },
  async cc(b) { await q(`set session_replication_role = replica`); const id = await cargaCC(b.cambios || {}); await q(`set session_replication_role = origin`); return id; },
  async publish(b) {
    const p = { ...b.payload, carrier_id: b.mode === 'dispatch' ? 'UCO' : 'INTERNO', responsable_id: b.mode === 'dispatch' ? null : 'e0000000-0000-0000-0000-000000000007', vehicle_id: b.mode === 'dispatch' ? null : 'f0000000-0000-0000-0000-000000000001' };
    if (Array.isArray(p.financing)) { const out = [];
      for (const it of p.financing) { if (/^[0-9a-f-]{36}$/.test(it.plan_id || '')) { out.push(it); continue; }
        const real = (await q(`select id::text from public.financing_plans where comp = $1 and client_key = $2 and status = 'ACTIVO'`, [it.comp, it.client_key]))[0];
        if (real) out.push({ ...it, plan_id: real.id }); }
      p.financing = out; }
    const fn = b.mode === 'dispatch' ? 'dispatch_external_route' : 'publish_route';
    const r = await hf(`select row_to_json(x)::text from public.${fn}(${lit(JSON.stringify(p))}::jsonb) x`);
    if (r.startsWith('ERR')) throw new Error(r.slice(4)); return JSON.parse(r);
  },
  async refresh(b) {   // 10/12/2026 · PDF / Excel / pantalla de la versión guardada (route_refresh_models real)
    const id = (await q(`select id from public.routes where sheet_key = $1`, [b.sheet_key]))[0].id;
    return J(`select public.route_refresh_models(${lit(id)}::uuid, ${lit(JSON.stringify(b.models))}::jsonb)::text`); },
  async pdf_snapshot(b) { const id = (await q(`select id from public.routes where sheet_key = $1`, [b.sheet_key]))[0].id; return J(`select public.route_pdf_snapshot(${lit(id)}::uuid)::text`); },
  async hoja(b) {
    const rs = await q(`select r.id, r.number, r.sheet_snapshot->'pdf_model' pdf, r.sheet_snapshot->'models_stale' stale from public.routes r where r.sheet_key = $1`, [b.sheet_key]);
    const st = rs.length ? await q(`select s.order_numbers o, s.merchandise_amount::float m, s.shipping_fee::float e from public.route_stops s where s.route_id = $1 order by s.seq`, [rs[0].id]) : [];
    const notas = await q(`select n.comp, n.original_amount::float orig, n.remaining_amount::float disp, n.reserved_amount::float res, n.consumed_amount::float cons,
        coalesce((select json_agg(json_build_object('st', a.status, 'imp', a.amount::float, 'hoja', a.sheet_key) order by a.created_at) from public.credit_note_applications a where a.fingerprint = n.fingerprint), '[]') apps
      from public.credit_notes n order by n.comp`);
    const aud = await q(`select action, after from public.audit_log where target_id = $1 and action like 'COBRANZA%' order by at`, [b.sheet_key]).catch(() => []);
    return { hojas: rs.length, number: rs[0] && rs[0].number, paradas: st, pdf_model: rs[0] && rs[0].pdf, stale: rs[0] && rs[0].stale, notas, registro: aud };
  },
};
const srv = http.createServer(async (req, res) => {
  res.setHeader('access-control-allow-origin', '*'); res.setHeader('access-control-allow-headers', 'content-type'); res.setHeader('access-control-allow-methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') { res.end(); return; }
  let body = ''; for await (const ch of req) body += ch;
  try { const f = H[req.url.replace('/', '')]; if (!f) throw new Error('NOT_FOUND'); res.end(JSON.stringify({ ok: true, data: await f(JSON.parse(body || '{}')) })); }
  catch (e) { res.end(JSON.stringify({ ok: false, error: e.message })); }
});
srv.listen(Number(PORT), '127.0.0.1', () => console.log('PUENTE LISTO', PORT, MODO));
const fin = async () => { srv.close(); await B.fin(); process.exit(0); };
process.on('SIGTERM', fin); process.on('SIGINT', fin);
