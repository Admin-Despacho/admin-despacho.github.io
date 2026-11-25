// RECUPERACIÓN del historial con DNI desde el RESPALDO del archivo original (núcleo reutilizable; sin dependencias de red propias).
// Lee cada original con el MISMO lector de la app (public/legacy/worker.js + xlsx) y arma los registros IGUAL que la captura comercial
// (pickRecords de src/online/com-capture.js); el servidor (com_recover_dni) decide y es idempotente. No modifica filas con CUIT.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pickRecords } from '../src/online/com-capture.js';
export const BATCH = 2000;
export function appReader(repoRoot) {
  const ctx = { self: {}, console, TextDecoder, Uint8Array, ArrayBuffer }; ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(readFileSync(repoRoot + '/public/legacy/xlsx.full.min.js', 'utf8'), ctx);
  vm.runInContext(readFileSync(repoRoot + '/public/legacy/worker.js', 'utf8') + ';this.__P = ExcelImporterCore;', ctx);
  return (buf, name) => ctx.__P.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), name || 'original.xlsx', () => {});
}
export const sha256 = buf => createHash('sha256').update(buf).digest('hex');
// ingests: [{id, kind, status, source: {storage_path, sha256} | null}] · download(path) → Buffer
// rpc(ingestId, desde, rows) → resultado del lote · finish(ingestId, total) → cierre · stopAfter: corta a propósito tras N lotes (prueba de interrupción)
export async function recoverAll({ ingests, download, rpc, finish, read, apply = false, stopAfter = Infinity, batchSize = BATCH, log = () => {} }) {
  const report = { recuperables: [], sin_respaldo: [], errores: [], resultados: [] }; let lotes = 0;
  for (const g of ingests.slice().sort((a, b) => a.id - b.id)) {   // orden CRONOLÓGICO de las cargas
    if (g.status !== 'OK') continue;
    if (!g.source) { report.sin_respaldo.push({ ingest_id: g.id, tipo: g.kind }); continue; }
    try {
      const buf = await download(g.source.storage_path);
      if (!buf) throw new Error('RESPALDO_AUSENTE: el original no está en el almacenamiento');
      if (sha256(buf) !== g.source.sha256) throw new Error('RESPALDO_ALTERADO: la huella no coincide con la registrada');
      const parsed = read(buf, g.source.storage_path);
      const kind = { SC: 'sc', CC: 'cc' }[g.kind];
      if (!parsed.ok || parsed.kind !== kind) throw new Error('RESPALDO_ILEGIBLE: el lector no reconoce el original como ' + g.kind);
      const rows = pickRecords(kind, parsed.records);
      report.recuperables.push({ ingest_id: g.id, tipo: g.kind, filas: rows.length });
      if (!apply) continue;
      const tot = { ingest_id: g.id, tipo: g.kind, lotes: 0, ya_aplicados: 0, agregados: 0, repetidos: 0, conflictos: 0, saldos_cc: 0, completa: false };
      for (let i = 0; i < rows.length; i += batchSize) {   // lotes DETERMINISTAS: mismo orden y tamaño en cada ejecución
        if (lotes >= stopAfter) throw new Error('INTERRUMPIDA (prueba): se detuvo tras ' + lotes + ' lote(s)');
        const r = await rpc(g.id, i, rows.slice(i, i + batchSize)); lotes++; tot.lotes++;
        if (r.estado === 'YA_APLICADO') tot.ya_aplicados++;
        for (const k of ['agregados', 'repetidos', 'conflictos', 'saldos_cc']) tot[k] += r[k] || 0;
      }
      const f = await finish(g.id, rows.length); tot.completa = !!f.completa; tot.retenidas_resueltas = f.retenidas_resueltas || 0;
      report.resultados.push(tot); log(tot);
    } catch (e) { report.errores.push({ ingest_id: g.id, error: String(e.message || e).slice(0, 200) }); }
  }
  return report;
}
