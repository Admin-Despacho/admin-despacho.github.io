// USO (Work, con autorización): SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node tools/recuperar_dni_desde_respaldo.mjs [--aplicar]
// Sin --aplicar SOLO informa (cargas recuperables y SIN RESPALDO). Con --aplicar llama a com_recover_dni (idempotente: repetir no cambia nada).
// La clave se lee del entorno: nunca se escribe en archivos ni en registros.
import { createClient } from '@supabase/supabase-js';
import { recoverAll, appReader } from './recuperacion_dni_core.mjs';
const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY, apply = process.argv.includes('--aplicar');
if (!url || !key) { console.error('Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el entorno.'); process.exit(2); }
const sb = createClient(url, key, { auth: { persistSession: false } });
const { data, error } = await sb.from('com_ingests').select('id, kind, status, com_source_files(storage_path, sha256)').order('id');
if (error) { console.error('No se pudieron leer las cargas:', error.message); process.exit(1); }
const ingests = data.map(x => ({ id: x.id, kind: x.kind, status: x.status, source: x.com_source_files || null }));
const report = await recoverAll({ ingests, apply, read: appReader(new URL('..', import.meta.url).pathname.replace(/\/$/, '')),
  download: async p => { const { data, error } = await sb.storage.from('com-sources').download(p); if (error) return null; return Buffer.from(await data.arrayBuffer()); },   // ausente → RESPALDO_AUSENTE
  rpc: async (id, desde, rows) => { const { data, error } = await sb.rpc('com_recover_dni', { p_ingest_id: id, p_desde: desde, p_rows: rows }); if (error) throw new Error(error.message); return data; },
  finish: async (id, total) => { const { data, error } = await sb.rpc('com_recover_dni_finish', { p_ingest_id: id, p_total: total }); if (error) throw new Error(error.message); return data; },
  log: r => console.log('carga', r.ingest_id, r.tipo, r) });
console.log(JSON.stringify({ modo: apply ? 'APLICADO' : 'SOLO INFORME', ...report }, null, 1));
if (report.sin_respaldo.length) console.log(`\n${report.sin_respaldo.length} carga(s) SIN RESPALDO: sus filas con DNI no se pueden reconstruir desde esa carga. Siguen SIN FUENTE: una carga posterior solo incorpora los comprobantes que ella misma trae (bajo SU propia carga), nunca «recupera» la carga vieja; los saldos de esas fechas no se reconstruyen. Activar «source_backup_enabled» para conservar los originales en adelante.`);
