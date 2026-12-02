// SOLO PRUEBAS LOCALES · Costo del registro de presencia por cuota (antecedente: E/S de disco de Supabase).
// Carga sintética REPRESENTATIVA del Saldo comprobante de producción: ~61.700 filas en 31 lotes (como las cargas reales del 01/12),
// ~2.100 comprobantes en cuotas (el resto, ventas comunes, recibos y NOC). Se ingiere con la función REAL com_ingest:
//   carga 1 = archivo nuevo (todo inserta) · carga 2 = el archivo del día siguiente (todo actualiza: seen_count).
// Modos: produccion (sin migración) · v2 (heurística «única carga en proceso») · v3 (cierre de lote) · v4 (+ días de emisión por carga) · v5 (sin días).
// Uso: node QA/kpi_fin/costo_presencia.mjs [produccion|v2|v3] ...   Datos FICTICIOS.
import { base } from './base.mjs';
const MODOS = process.argv.slice(2).length ? process.argv.slice(2) : ['produccion', 'v4', 'v5'];
const MIG = { produccion: [], v2: ['QA/kpi_fin/v2_referencia.sql'], v3: ['QA/kpi_fin/v3_referencia.sql'], v4: ['QA/kpi_fin/v4_referencia.sql'], v5: ['propuestas/comercial/20261202000500_comercial_kpi_financiacion_otorgada_v5.sql'] };
const OP = 'e0000000-0000-0000-0000-000000000006', FILAS = 61700, LOTES = 31, PLANES = 2100;
const dv = b => { const w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; const s = w.reduce((t, x, i) => t + x * Number(b[i]), 0); const v = 11 - s % 11; return v === 11 ? 0 : v === 10 ? 9 : v; };
const CUITS = Array.from({ length: 4000 }, (_, i) => { const b = '30' + String(60000000 + i).padStart(8, '0'); return b + dv(b); });
const add = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
function archivo(dia) {   // filas en el orden del Excel de Cianbox (por cliente): las cuotas de un plan pueden caer en lotes distintos
  const F = []; let n = 0;
  for (let p = 0; p < PLANES; p++) { const cu = CUITS[p % CUITS.length], d = add('2026-06-01', p % 180), cuotas = 2 + (p % 3);
    for (let q = 0; q < cuotas; q++) F.push({ c: 'QA', cuit: cu, comp: (p % 5 ? 'FAC A ' : 'NDP X ') + '0100-' + String(p).padStart(8, '0'), d, m: 90000 + p, s: q < 1 ? 0 : 30000, q: '', due: add(d, 14 * (q + 1)) }); }
  while (F.length < FILAS) { const cu = CUITS[n % CUITS.length], d = add('2026-06-01', n % 183), k = n % 10;
    F.push({ c: 'QA', cuit: cu, comp: (k < 7 ? 'FAC A ' : k < 9 ? 'REC X ' : 'NOC A ') + '0200-' + String(n).padStart(8, '0'), d, m: 1000 + n % 50000, s: k < 4 ? 0 : 1000, q: '', due: d }); n++; }
  F.sort((a, b) => a.cuit < b.cuit ? -1 : a.cuit > b.cuit ? 1 : 0); return F;
}
const R = [];
for (const modo of MODOS) {
  const B = await base({ aplicar: MIG[modo] }); const q = async (s, p) => (await B.c.query(s, p)).rows;
  try {
    for (const [i, dia] of [['1', '2026-12-01'], ['2', '2026-12-02']]) {
      const F = archivo(dia), tam = Math.ceil(F.length / LOTES);
      await q('checkpoint'); const w0 = (await q(`select pg_current_wal_insert_lsn() l`))[0].l, t0 = Date.now(); let lmax = 0;
      for (let b = 1; b <= LOTES; b++) {
        const tl = Date.now(); await B.c.query('begin'); await B.c.query(`select tst.u($1::uuid)`, [OP]); await B.c.query('set local role authenticated');
        await B.c.query(`select public.com_ingest('SC', $1::jsonb, $2::jsonb)`, [JSON.stringify({ hash: 'COSTO-' + dia, loaded_at: dia + 'T12:00:00Z', batch: b, batches: LOTES }), JSON.stringify(F.slice((b - 1) * tam, b * tam))]);
        await B.c.query('commit'); lmax = Math.max(lmax, Date.now() - tl);
      }
      const ms = Date.now() - t0, w1 = (await q(`select pg_current_wal_insert_lsn() l`))[0].l, wal = Number((await q(`select pg_wal_lsn_diff($1, $2)::bigint b`, [w1, w0]))[0].b);
      const pres = to => q(`select coalesce((select count(*)::int from public.com_sc_presencia), 0) n, coalesce(pg_total_relation_size(to_regclass('public.com_sc_presencia')), 0)::bigint b`).catch(() => [{ n: 0, b: 0 }]);
      const dd = (await q(`select coalesce((select count(*)::int from public.com_sc_cobertura_dia), 0) n, coalesce(pg_total_relation_size(to_regclass('public.com_sc_cobertura_dia')), 0)::bigint b`).catch(() => [{ n: 0, b: 0 }]))[0];
      const p = (await pres())[0], docs = (await q(`select count(*)::int n from public.com_sc_documents`))[0].n;
      R.push({ modo, carga: i, filas: F.length, ms, lote_max_ms: lmax, wal_mb: +(wal / 1048576).toFixed(2), presencia_filas: Number(p.n), presencia_kb: Math.round(Number(p.b) / 1024), dias_filas: Number(dd.n), dias_kb: Math.round(Number(dd.b) / 1024), docs });
      console.log(JSON.stringify(R[R.length - 1]));
    }
  } finally { await B.fin(); }
}
console.log('\nmodo        carga  tiempo(s)  lote máx(ms)  WAL(MB)  filas presencia  tamaño presencia(KB)  filas días  tamaño días(KB)');
for (const r of R) console.log(r.modo.padEnd(12) + r.carga.padEnd(7) + (r.ms / 1000).toFixed(1).padStart(9) + String(r.lote_max_ms).padStart(14) + String(r.wal_mb).padStart(9) + String(r.presencia_filas).padStart(17) + String(r.presencia_kb).padStart(22) + String(r.dias_filas).padStart(12) + String(r.dias_kb).padStart(17));
