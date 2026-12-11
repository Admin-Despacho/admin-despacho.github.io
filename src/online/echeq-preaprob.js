// PRE-APROBACIONES E-CHEQ · funciones PURAS (navegador y pruebas). El servidor decide el estado y valida todo; acá solo se lee el Excel
// de «valores en cartera» de Cianbox y se arma el lote MÍNIMO que se envía (solo E-CHEQ y solo los campos necesarios).
export const VIGENCIA_DIAS = 60;
// encabezados REALES de listado_valores.xlsx (Cianbox): «Fecha» aparece DOS veces: la 1.ª es la del cheque y la 2.ª (después de «Recibo») la del RECIBO
const REQ = ['Numero', 'Entidad', 'Monto', 'Cliente', 'Recibo', 'Electronico'];
const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

// fecha de Excel (número de serie, Date o texto dd/mm/aaaa · dd-mm-aaaa · aaaa-mm-dd) → 'aaaa-mm-dd' (sin zona horaria)
export function isoDate(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number' && isFinite(v) && v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5); return d.toISOString().slice(0, 10); }
  if (v instanceof Date && !isNaN(v)) return v.getFullYear() + '-' + String(v.getMonth() + 1).padStart(2, '0') + '-' + String(v.getDate()).padStart(2, '0');
  const s = String(v).trim(); let m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (m) return ok(+m[3], +m[2], +m[1]);
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return ok(+m[1], +m[2], +m[3]);
  return null;
  function ok(y, mo, d) { const t = new Date(Date.UTC(y, mo - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null; }
}
const num = v => { if (typeof v === 'number') return v; const s = String(v ?? '').replace(/[\s$]/g, ''); if (!s) return null;
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); return isFinite(n) ? n : null; };
const txt = v => v == null ? '' : String(v).trim();

// aoa = filas como arreglos (XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null }))
export function parseValores(aoa) {
  const rows = Array.isArray(aoa) ? aoa : [];
  const hi = rows.findIndex(r => Array.isArray(r) && REQ.every(h => r.some(c => norm(c) === norm(h))));
  if (hi < 0) throw Object.assign(new Error('El archivo no tiene los encabezados de «valores en cartera» de Cianbox (Numero, Entidad, Monto, Cliente, Recibo, Fecha, Electronico).'), { code: 'BAD_HEADERS' });
  const H = rows[hi].map(norm), col = h => H.indexOf(norm(h)), iRec = col('Recibo'), iFechaRec = H.indexOf('fecha', iRec + 1);
  if (iFechaRec !== iRec + 1) throw Object.assign(new Error('No se encontró la columna «Fecha» del RECIBO (debe estar inmediatamente después de «Recibo»).'), { code: 'BAD_HEADERS' });
  const I = { numero: col('Numero'), banco: col('Entidad'), monto: col('Monto'), cliente: col('Cliente'), recibo: iRec, fecha: iFechaRec, electronico: col('Electronico') };
  const out = { registros: 0, echeq: [], fisicos: 0, descartados: [], encabezado_fila: hi + 1 };
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i] || [], fila = i + 1;
    if (!r.some(c => txt(c) !== '')) continue;   // filas vacías del final: no son registros
    if (!txt(r[I.numero]) && !txt(r[I.cliente]) && !txt(r[I.recibo])) { out.ignoradas = (out.ignoradas || 0) + 1; continue; }   // fila de «Totales»: no es un cheque
    out.registros++;
    const e = norm(r[I.electronico]);
    if (e !== 'si' && e !== 'sí') { if (e === 'no') out.fisicos++; else out.descartados.push({ fila, motivo: 'SIN_DATO_ELECTRONICO' }); continue; }
    const fecha = isoDate(r[I.fecha]);
    const x = { fila, client_name: txt(r[I.cliente]), receipt_no: txt(r[I.recibo]), receipt_date: fecha, cheque_no: txt(r[I.numero]), bank: txt(r[I.banco]), amount: num(r[I.monto]) };
    if (!x.client_name) { out.descartados.push({ fila, motivo: 'SIN_CLIENTE' }); continue; }
    if (!x.receipt_no) { out.descartados.push({ fila, motivo: 'SIN_RECIBO' }); continue; }
    if (!fecha) { out.descartados.push({ fila, motivo: 'SIN_FECHA_RECIBO' }); continue; }
    out.echeq.push(x);
  }
  return out;
}

// misma regla que el servidor (_com_echeq_states) · se usa en el modo DEMOSTRACIÓN y en las pruebas
export function estadoPre({ cianbox = null, app = null, suspendida = false }, hoy) {
  const last = [cianbox, app].filter(Boolean).sort().pop() || null;
  const dias = last ? Math.round((Date.parse(hoy + 'T00:00:00Z') - Date.parse(last + 'T00:00:00Z')) / 864e5) : null;
  const vence = last ? new Date(Date.parse(last + 'T00:00:00Z') + VIGENCIA_DIAS * 864e5).toISOString().slice(0, 10) : null;
  const origen = !last ? null : cianbox && app && cianbox === app ? 'AMBOS' : last === cianbox ? 'CIANBOX' : 'APP';
  const status = suspendida ? 'SUSPENDIDO' : last && dias <= VIGENCIA_DIAS ? 'APROBADO' : 'CONSULTAR';
  return { status, last_date: last, days: dias, valid_until: vence, origin: origen };
}
export const ORIGEN = { CIANBOX: 'Cianbox', APP: 'Autorización de la app', AMBOS: 'Cianbox y autorización de la app' };
export const ESTADO = { APROBADO: ['ok', 'APROBADO'], CONSULTAR: ['warn', 'CONSULTAR'], SUSPENDIDO: ['bad', 'SUSPENDIDO'] };
