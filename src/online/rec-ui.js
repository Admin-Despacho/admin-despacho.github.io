// =====================================================================================================================================
// RECIBOS DIGITALES (Recibo X) · 23/12/2026 · pantalla dentro de Autorizaciones comerciales (solapa «+» y pestaña «🧾 Recibos»).
//   · Carga del recibo: varios BORRADORES a la vez, guardados en este dispositivo (IndexedDB): no se pierden al navegar ni al recargar
//     y no consumen números ni llamadas al servidor. El número lo asigna el servidor al enviar.
//   · Tesorería: bandeja filtrable, detalle con medios, comprobantes, firmas, versiones (antes / ahora) e historial; Aprobar / Devolver /
//     Rechazar (el servidor valida que sea el tesorero configurado).
//   · Historial: los propios (autor) o todos (Administración General, solo lectura).
//   · PDF con el logo y el formato del talonario; si no está aprobado dice «PENDIENTE DE VALIDACIÓN POR TESORERÍA» (o su estado).
//   · Compartir por WhatsApp: menú nativo con el PDF cuando el dispositivo lo admite; si no, descarga + WhatsApp con texto preparado.
//   Sin consultas periódicas: cada consulta la dispara una acción (abrir la pestaña, elegir un recibo, buscar, enviar o resolver).
// =====================================================================================================================================
import { prepararRecibo } from './com-cuotas.js';
import { cuilEntrega, MEDIOS, REC_ST, fmtRec, recDiff } from './rec-api.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const errMsg = e => String((e && e.message) || e).replace(/^[A-Z_]+:\s*/, '');
const MED = Object.fromEntries(MEDIOS);
const SUC = [['MONTECASEROS', 'Montecaseros'], ['SAN_JUAN', 'San Juan'], ['DIAMANTE', 'Diamante'], ['OTRA', 'Otra']];   // 23/12: suma Diamante
// quién resolvió: Tesorería o Administración General en su reemplazo (23/12)
const sinRol = n => String(n || '').split(' — ')[0];
const porQuien = v => v.resolved_as === 'ADMINISTRACION' ? 'ADMINISTRACIÓN GENERAL (EN REEMPLAZO DE TESORERÍA)' : 'TESORERÍA';
const sucName = b => (SUC.find(x => x[0] === b) || [b, b ? String(b).replace(/_/g, ' ') : '—'])[1];
const EMPRESA = { dir: 'Montecaseros 1523 · Mendoza, Argentina', cuit: '30711931909' };
const pillCls = { PENDIENTE: 'pending', DEVUELTO: 'changed', APROBADO: 'approved', RECHAZADO: 'rejected', BORRADOR: 'neutral' };
const opId = () => 'op-rec-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2));
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16));
const arFechaHora = t => t ? new Date(t).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const arFecha = t => t ? new Date(t).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
const dmy = s => s ? String(s).slice(8, 10) + '/' + String(s).slice(5, 7) + '/' + String(s).slice(0, 4) : '';

// ---------- importes: SIEMPRE en centavos enteros ----------
// acepta 225.000,50 · 225000,5 · 225000.50 (teclado del celular) · 225000. Devuelve centavos enteros o NaN.
export function centavos(v) {
  const raw = String(v ?? '').trim().replace(/^(US)?\$\s*/i, '').replace(/\s/g, '');
  if (!raw) return NaN;
  let ent, dec = '';
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(raw) || /^\d+(,\d{1,2})?$/.test(raw)) { const [a, b] = raw.split(','); ent = a.replace(/\./g, ''); dec = b || ''; }
  else if (/^\d+\.\d{1,2}$/.test(raw)) { [ent, dec] = raw.split('.'); }
  else return NaN;
  const c = Number(ent) * 100 + Number((dec + '00').slice(0, 2));
  return Number.isSafeInteger(c) ? c : NaN;
}
export const pesos = (c, cur = 'ARS') => (cur === 'USD' ? 'US$ ' : '$ ') + (Math.trunc(c / 100)).toLocaleString('es-AR') + ',' + String(Math.abs(c % 100)).padStart(2, '0');
// número en letras (castellano rioplatense): «doscientos veinticinco mil pesos con 50/100»
const U9 = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve',
  'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const D9 = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const C9 = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];
function menosDeMil(n, apocopar) {
  if (n === 0) return ''; if (n === 100) return 'cien';
  const c = Math.floor(n / 100), r = n % 100; let s = C9[c];
  if (r) { let t; if (r < 30) t = U9[r]; else { t = D9[Math.floor(r / 10)]; if (r % 10) t += ' y ' + U9[r % 10]; } s = (s ? s + ' ' : '') + t; }
  if (apocopar) s = s.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un');
  return s;
}
export function enLetrasEntero(n, apocopar = true) {
  if (n === 0) return 'cero';
  const parts = []; const mm = Math.floor(n / 1e6), mil = Math.floor((n % 1e6) / 1000), r = n % 1000;
  if (mm) parts.push(mm === 1 ? 'un millón' : enLetrasEntero(mm, true) + ' millones');
  if (mil) parts.push(mil === 1 ? 'mil' : menosDeMil(mil, true) + ' mil');
  if (r) parts.push(menosDeMil(r, apocopar));
  return parts.join(' ');
}
export function enLetras(cents, cur = 'ARS') {
  const e = Math.floor(cents / 100), c = cents % 100, w = enLetrasEntero(e, true);
  const mon = cur === 'USD' ? (e === 1 ? 'dólar estadounidense' : 'dólares estadounidenses') : (e === 1 ? 'peso' : 'pesos');
  return w + (/(millón|millones)$/.test(w) ? ' de ' : ' ') + mon + ' con ' + String(c).padStart(2, '0') + '/100';
}

// ---------- borradores en este dispositivo (IndexedDB; sin red) ----------
const DB = 'okd_recibos_v1', STORE = 'drafts';
function idb() { return new Promise((ok, no) => { if (!('indexedDB' in window)) return no(new Error('sin IndexedDB')); const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
const memo = {};
let temporal = false;
async function tx(mode, fn) { try { const db = await idb(); return await new Promise((ok, no) => { const t = db.transaction(STORE, mode), s = t.objectStore(STORE), r = fn(s); t.oncomplete = () => ok(r && r.result); t.onerror = () => no(t.error); }); }
  catch (e) { temporal = true; const r = fn(null); return r && r.result; } }
export const drafts = {
  async list(owner) { const L = await tx('readonly', s => s ? s.getAll() : { result: Object.values(memo) }); return (L || []).filter(d => d.owner === owner).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at))); },
  async get(id) { return tx('readonly', s => s ? s.get(id) : { result: memo[id] }); },
  async put(d) { d.updated_at = new Date().toISOString(); return tx('readwrite', s => s ? s.put(d) : (memo[d.id] = d, { result: d.id })); },
  async del(id) { return tx('readwrite', s => s ? s.delete(id) : (delete memo[id], { result: true })); }
};
const nuevaImputacion = () => ({tipo:'FACTURA',numero:'',importe:''});
const comprobantes = d => d.imputaciones?.length ? d.imputaciones : d.factura ? [d.factura] : [];
const editarImputaciones = d => comprobantes(d).length ? comprobantes(d).map(f => ({
  tipo:f.tipo || 'FACTURA', numero:f.numero || '', importe:f.importe_cents ? pesos(f.importe_cents).slice(2) : f.importe || ''
})) : [nuevaImputacion()];
const textoImp = (f,cur) => (f.tipo === 'NDP' ? 'NDP' : 'Factura') + ' Nº ' + (f.numero || '—') + (f.fecha ? ' · ' + dmy(f.fecha) : '') + (f.importe_cents ? ' · ' + pesos(f.importe_cents,cur) : '');
const resumenImp = (lista, total, cur) => {
  const suma = totalDe(lista);
  return 'Imputado ' + pesos(suma,cur) + (suma > total ? ' · Excede por ' : ' · Sin imputar ') + pesos(Math.abs(total-suma),cur);
};
export function receptor(me) {
  return { nombre: String(me.full_name || '').trim().slice(0,120), ref: me.id, padron: 'USUARIO' };
}
export function elegirEntrega(d, x) {
  d.entrega = { nombre:x.nombre, padron:x.padron, ref:x.ref, doc:x.doc, detalle:x.detalle, fantasia:x.fantasia, doc_type:x.doc_type };
  const mail = String(x.email || '').trim();
  d.email = mailValido(mail) ? mail : '';
  d.email_sug = d.email || null;
  if (d.acl) delete d.acl.ENTREGA;
}
const mailValido = m => m.length <= 200 && /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+[.][A-Za-z]{2,}$/.test(m) && !/[.]invalid$/i.test(m);
export function nuevoBorrador(me, rcfg) {
  return { id: uuid(), owner: me.id, version: null, created_at: new Date().toISOString(), tipo: 'CLIENTE', branch: (rcfg && rcfg.branch) || 'MONTECASEROS', moneda: 'ARS',
    entrega: { nombre: '' }, recibe: receptor(me), concepto: '', lineas: [{ medio: 'EFECTIVO', detalle: '', referencia: '', importe: '' }], imputaciones: [nuevaImputacion()],
    adjuntos: [], email: '', email_sug: null, observaciones: '', firmas: {}, op: null };
}
// datos que se firman: si cambian, las firmas se invalidan
// (los comprobantes adjuntos y el correo no se firman: agregarlos no quita las firmas)
const firmado = d => JSON.stringify([d.tipo, d.moneda, d.concepto, d.entrega && d.entrega.nombre, cuilEntrega(d.entrega?.cuil), d.recibe && d.recibe.nombre, d.lineas.map(l => [l.medio, l.detalle, l.referencia, centavos(l.importe)]), comprobantes(d), d.observaciones]);
export function aServidor(d) {   // borrador → datos del servidor (centavos)

  return { tipo: d.tipo, moneda: d.moneda, concepto: d.concepto, observaciones: d.observaciones || null,
    entrega: { nombre: d.entrega.nombre, cuil: cuilEntrega(d.entrega.cuil), padron: d.entrega.padron || null, ref: d.entrega.ref || null, doc: d.entrega.doc || null },
    recibe: { nombre: d.recibe.nombre, padron: d.recibe.padron || null, ref: d.recibe.ref || null, doc: d.recibe.doc || null },
    lineas: d.lineas.map(l => ({ medio: l.medio, detalle: l.detalle || null, referencia: l.referencia || null, importe_cents: centavos(l.importe) })),
    imputaciones: comprobantes(d).map(f => ({tipo:f.tipo || 'FACTURA',numero:String(f.numero || '').trim(),importe_cents:centavos(f.importe) || 0})),
    adjuntos: (d.adjuntos || []).filter(a => a.path).map(a => ({ path: a.path, sha256: a.sha256, mime: a.mime, size: a.size, nombre: a.nombre || null })) };
}
const errorCuil = 'Ingresá el CUIL válido de quien entrega y firma (11 dígitos).';
export function validarBorrador(d, rcfg, historico = false) {
  const e = [];
  if (!String(d.entrega.nombre || '').trim()) e.push('Completá quién entrega.'); if (!String(d.recibe.nombre || '').trim()) e.push('Completá quién recibe.');
  if (!historico && !cuilEntrega(d.entrega.cuil)) e.push(errorCuil);
  if (!String(d.concepto || '').trim()) e.push('Completá el concepto.'); if (!d.lineas.length) e.push('Cargá al menos un medio de pago.');
  d.lineas.forEach((l, i) => { const c = centavos(l.importe); if (!Number.isFinite(c) || c <= 0) e.push('Renglón ' + (i + 1) + ': el importe tiene que ser un número mayor a cero (por ejemplo 150.000,00).');
    if (l.medio === 'OTRO' && !String(l.detalle || '').trim()) e.push('Renglón ' + (i + 1) + ': en «Otro» indicá el medio.'); });
  const imputaciones = comprobantes(d), claves = new Set();
  if (!imputaciones.length) e.push('Cargá una factura o NDP.');
  imputaciones.forEach((f,i) => {
    const n = String(f.numero || '').trim(), clave = (f.tipo || 'FACTURA') + ':' + n.toUpperCase();
    if (!n || n.length > 40) e.push('Factura o NDP ' + (i+1) + ': completá el número.');
    else if (claves.has(clave)) e.push('Factura o NDP repetida: ' + n);
    claves.add(clave);
    if (!(centavos(f.importe)>0)) e.push('Factura o NDP ' + (i+1) + ': completá un importe mayor a cero.');
  });
  if (totalDe(imputaciones)>totalDe(d.lineas)) e.push('La suma imputada supera el total recibido.');
  if (!String(d.email || '').trim()) e.push('El correo del destinatario es obligatorio.');
  else if (!mailValido(String(d.email).trim())) e.push('El correo del destinatario no es válido.');
  if (rcfg && rcfg.require_signatures && !(d.firmas.ENTREGA && d.firmas.RECIBE)) e.push('Faltan las firmas de quien entrega y de quien recibe.');
  return e;
}
const totalDe = lineas => lineas.reduce((t, l) => { const c = typeof l.importe_cents === 'number' ? l.importe_cents : centavos(l.importe); return t + (Number.isFinite(c) && c > 0 ? c : 0); }, 0);

// ---------- vista del recibo (formato del talonario) ----------
// v: { numero, status, version, branch, at, data(servidor), total_cents, currency, firmas:[{rol, aclaracion, png_b64}], resolved_by, resolved_at, signed, borrador }
export function vistaHtml(v) {
  const d = v.data, cur = v.currency, est = v.borrador ? 'BORRADOR' : v.status;
  const banda = est === 'APROBADO' ? '<div class="rx-band ok">APROBADO POR ' + porQuien(v) + ' · ' + esc(sinRol(v.resolved_by)) + ' · ' + esc(arFechaHora(v.resolved_at)) + '</div>'
    : est === 'RECHAZADO' ? '<div class="rx-band no">RECHAZADO POR ' + porQuien(v) + ' · SIN VALIDEZ</div>' : est === 'DEVUELTO' ? '<div class="rx-band warn">DEVUELTO PARA CORREGIR · SIN VALIDEZ</div>'
    : est === 'BORRADOR' ? '<div class="rx-band draft">BORRADOR · SIN NÚMERO · SIN VALIDEZ</div>' : '<div class="rx-band warn">PENDIENTE DE VALIDACIÓN POR TESORERÍA</div>';
  const fir = rol => { const f = (v.firmas || []).find(x => x.rol === rol); return '<div class="rx-sig">' + (f && f.png_b64 ? '<img alt="Firma" src="data:image/png;base64,' + esc(f.png_b64) + '">' : '<div class="rx-sig-empty"></div>') +
    '<b>' + esc(f ? f.aclaracion : rol === 'ENTREGA' ? '' : d.recibe.nombre) + '</b>' + (rol === 'ENTREGA' && d.entrega.cuil ? '<span>CUIL ' + esc(d.entrega.cuil) + '</span>' : '') + '<span>Firma y aclaración de quien ' + (rol === 'ENTREGA' ? 'entrega' : 'recibe') + '</span></div>'; };
  const listaImp = comprobantes(d);
  const fac = listaImp.length ? '<div class="rx-fac"><b>FACTURA O NDP A IMPUTAR</b>' + listaImp.map(f => '<div>' + esc(textoImp(f,cur)) + '</div>').join('') + (d.imputaciones?.length ? '<b>' + esc(resumenImp(listaImp,v.total_cents,cur)) + '</b>' : '') + '</div>' : '';
  const medios = d.lineas.length > 1 && new Set(d.lineas.map(l => l.medio)).size > 1 ? 'Pago mixto' : MED[d.lineas[0] && d.lineas[0].medio] || '';
  return '<div class="rx-paper" data-rx-paper><div class="rx-head"><img class="rx-logo" src="/recibos/logo-ok-accesorios.png" alt="OK Accesorios"><div class="rx-title"><div class="rx-box">RECIBO (X)</div><div class="rx-num">Nº ' + esc(v.numero || '———') + '</div></div></div>' +
    '<div class="rx-emp">' + EMPRESA.dir + ' · CUIT ' + EMPRESA.cuit + '</div>' +
    '<div class="rx-meta"><span>' + (d.tipo === 'CLIENTE' ? 'De cliente' : 'Entre colaboradores') + ' · ' + esc(sucName(v.branch)) + '</span><span>' + esc(arFecha(v.at) || arFecha(new Date())) + '</span></div>' +
    '<div class="rx-l"><b>RECIBÍ DE</b> ' + esc(d.entrega.nombre) + '</div><div class="rx-l"><b>LA SUMA DE</b> ' + esc(enLetras(v.total_cents, cur)) + '</div><div class="rx-l"><b>CONCEPTO</b> ' + esc(d.concepto) + '</div>' +
    '<table class="rx-tbl"><thead><tr><th>Medio de pago</th><th>Banco / referencia</th><th class="r">Importe</th></tr></thead><tbody>' +
    d.lineas.map(l => '<tr><td>' + esc(MED[l.medio] || l.medio) + (l.medio === 'OTRO' && l.detalle ? '' : '') + '</td><td>' + esc([l.detalle, l.referencia].filter(Boolean).join(' · ') || '—') + '</td><td class="r">' + esc(pesos(l.importe_cents, cur)) + '</td></tr>').join('') +
    '<tr class="rx-tot"><td colspan="2">TOTAL RECIBIDO · ' + esc(cur) + (medios === 'Pago mixto' ? ' · PAGO MIXTO' : '') + '</td><td class="r">' + esc(pesos(v.total_cents, cur)) + '</td></tr></tbody></table>' + fac +
    (d.observaciones ? '<div class="rx-l"><b>OBSERVACIONES</b> ' + esc(d.observaciones) + '</div>' : '') +
    '<div class="rx-sigs">' + fir('ENTREGA') + fir('RECIBE') + '</div>' + banda +
    (!v.borrador && !v.signed ? '<div class="rx-band no">SIN FIRMAS · NO VÁLIDO COMO CONSTANCIA</div>' : '') +
    '<div class="rx-foot">Versión ' + esc(v.version || 1) + (v.at ? ' · ' + esc(arFechaHora(v.at)) : '') + ' · Este recibo tiene validez solo con firma y aclaración.</div></div>';
}

// ---------- PDF (jsPDF de la app, cargado solo al usarlo) ----------
let jsPdfP = null;
function cargarJsPdf() {
  if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  return jsPdfP = jsPdfP || new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/legacy/jspdf.umd.min.js'; s.onload = () => window.jspdf ? ok(window.jspdf.jsPDF) : no(new Error('No se pudo cargar el generador de PDF.')); s.onerror = () => { jsPdfP = null; no(new Error('No se pudo cargar el generador de PDF.')); }; document.head.appendChild(s); });
}
let logoP = null;
const logoData = () => logoP = logoP || fetch('/recibos/logo-ok-accesorios.png').then(r => r.ok ? r.blob() : null).then(b => b ? new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b); }) : null).catch(() => null);
export async function reciboPdf(v) {
  const jsPDF = await cargarJsPdf(), logo = await logoData(), d = v.data, cur = v.currency, est = v.borrador ? 'BORRADOR' : v.status;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' }), W = 210, L = 22, R = 196, AZ = [11, 61, 145], GR = [98, 117, 128];
  doc.setProperties({ title: 'Recibo X Nº ' + (v.numero || 'borrador'), creator: 'OK Despacho' });
  doc.setFillColor(...AZ); doc.rect(0, 0, 12, 297, 'F');
  if (logo) doc.addImage(logo, 'PNG', L, 12, 58, 26, 'okLogo', 'FAST');   // comprimido: el PDF queda liviano (se manda por correo y WhatsApp)
  doc.setFillColor(...AZ); doc.roundedRect(130, 14, 66, 14, 2, 2, 'F'); doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(20); doc.text('RECIBO (X)', 163, 24, { align: 'center' });
  doc.setTextColor(200, 30, 30); doc.setFontSize(15); doc.text('Nº ' + (v.numero || '———'), 163, 36, { align: 'center' });
  doc.setTextColor(...GR); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(EMPRESA.dir + ' · CUIT ' + EMPRESA.cuit, L, 45);
  let y = 54; doc.setTextColor(20); doc.setFontSize(10);
  doc.text((d.tipo === 'CLIENTE' ? 'De cliente' : 'Entre colaboradores') + ' · Sucursal ' + sucName(v.branch), L, y); doc.text('Fecha: ' + (arFecha(v.at) || arFecha(new Date())), R, y, { align: 'right' });
  const campo = (et, val) => { y += 9; doc.setFont('helvetica', 'bold'); doc.setTextColor(...AZ); doc.text(et, L, y); doc.setFont('helvetica', 'normal'); doc.setTextColor(20);
    const ls = doc.splitTextToSize(String(val || ''), R - L - 34); doc.text(ls, L + 34, y); y += (ls.length - 1) * 4.6; doc.setDrawColor(200); doc.setLineDashPattern([0.6, 0.8], 0); doc.line(L, y + 2, R, y + 2); doc.setLineDashPattern([], 0); };
  campo('RECIBÍ DE', d.entrega.nombre); campo('LA SUMA DE', enLetras(v.total_cents, cur)); campo('CONCEPTO', d.concepto);
  // medios de pago
  y += 9; const cols = [L, L + 52, R - 42]; doc.setFillColor(...AZ); doc.rect(L, y - 5, R - L, 8, 'F'); doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5);
  const mixto = d.lineas.length > 1 && new Set(d.lineas.map(l => l.medio)).size > 1;
  doc.text('MEDIO DE PAGO', cols[0] + 2, y); doc.text('BANCO / BILLETERA / REFERENCIA', cols[1] + 2, y); doc.text('IMPORTE', R - 2, y, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setTextColor(20); y += 3;
  for (const l of d.lineas) {
    const det = doc.splitTextToSize([l.detalle, l.referencia].filter(Boolean).join(' · ') || '—', cols[2] - cols[1] - 6), h = Math.max(7, det.length * 4.4 + 3);
    if (y + h > 250) { doc.addPage(); doc.setFillColor(...AZ); doc.rect(0, 0, 12, 297, 'F'); y = 20; }
    doc.setDrawColor(210); doc.rect(L, y, R - L, h); doc.text(MED[l.medio] || l.medio, cols[0] + 2, y + 5); doc.text(det, cols[1] + 2, y + 5); doc.text(pesos(l.importe_cents, cur), R - 2, y + 5, { align: 'right' }); y += h;
  }
  doc.setFillColor(232, 240, 252); doc.rect(L, y, R - L, 8, 'F'); doc.setFont('helvetica', 'bold'); doc.setTextColor(...AZ); doc.text('TOTAL RECIBIDO · ' + cur + (mixto ? ' · PAGO MIXTO' : ''), cols[0] + 2, y + 5.5); doc.text(pesos(v.total_cents, cur), R - 2, y + 5.5, { align: 'right' }); y += 15;
  doc.setFont('helvetica', 'normal'); doc.setTextColor(20);
  const filas = comprobantes(d);
  if (filas.length) {
    const renglon = (t,bold) => {
      doc.setFont('helvetica',bold ? 'bold':'normal'); doc.setFontSize(10);
      for (const line of doc.splitTextToSize(t,R-L)) {
        if (y>260) { doc.addPage(); y=22; }
        doc.text(line,L,y); y+=6;
      }
    };
    renglon('FACTURA O NDP A IMPUTAR',true);
    filas.forEach(f => renglon(textoImp(f,cur),false));
    if (d.imputaciones?.length) renglon(resumenImp(filas,v.total_cents,cur),true);
    doc.setFont('helvetica','normal'); y+=3;
  }
  if (y>235 && d.observaciones) { doc.addPage(); y=22; }
  if (d.observaciones) { const ls = doc.splitTextToSize('Observaciones: ' + d.observaciones, R - L); doc.setFontSize(9); doc.text(ls, L, y); y += ls.length * 4.2 + 4; doc.setFontSize(10); }
  if (y > 177) { doc.addPage(); doc.setFillColor(...AZ); doc.rect(0, 0, 12, 297, 'F'); y = 30; }
  // firmas
  y = Math.max(y + 29, 200); const sx = [L, 112], sw = 84;
  ['ENTREGA', 'RECIBE'].forEach((rol, i) => { const f = (v.firmas || []).find(x => x.rol === rol);
    if (f && f.png_b64) try { doc.addImage('data:image/png;base64,' + f.png_b64, 'PNG', sx[i] + 7, y - 24, 70, 22, 'firma' + rol, 'FAST'); } catch (e) { }
    doc.setDrawColor(60); doc.line(sx[i], y, sx[i] + sw, y); doc.setFontSize(9.5); doc.setFont('helvetica', 'bold');
    if (f || rol === 'RECIBE') doc.text(doc.splitTextToSize(f ? f.aclaracion : (rol === 'ENTREGA' ? '' : d.recibe.nombre), sw)[0], sx[i] + sw / 2, y + 5, { align: 'center' });
    if (rol === 'ENTREGA' && d.entrega.cuil) doc.text('CUIL ' + d.entrega.cuil, sx[i] + sw / 2, y + 14.5, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...GR); doc.text('Firma y aclaración de quien ' + (rol === 'ENTREGA' ? 'entrega' : 'recibe'), sx[i] + sw / 2, y + 10, { align: 'center' }); doc.setTextColor(20); });
  y += 20;
  // estado (nunca se muestra como aprobado si no lo está)
  const banda = (txt, rgb, fill) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(11); const ls = doc.splitTextToSize(txt, R - L - 8), h = 6 + ls.length * 5;   // textos largos: en varias líneas
    doc.setFillColor(...fill); doc.setDrawColor(...rgb); doc.roundedRect(L, y, R - L, h, 1.5, 1.5, 'FD'); doc.setTextColor(...rgb); doc.text(ls, W / 2 + 4, y + 7.2, { align: 'center' }); y += h + 3; };
  if (est === 'APROBADO') banda('APROBADO POR ' + porQuien(v) + ' · ' + sinRol(v.resolved_by) + ' · ' + arFechaHora(v.resolved_at), [17, 116, 87], [229, 246, 239]);
  else if (est === 'RECHAZADO') banda('RECHAZADO POR ' + porQuien(v) + ' · SIN VALIDEZ', [180, 35, 24], [253, 236, 234]);
  else if (est === 'DEVUELTO') banda('DEVUELTO PARA CORREGIR · SIN VALIDEZ', [138, 93, 0], [255, 246, 217]);
  else if (est === 'BORRADOR') banda('BORRADOR · SIN NÚMERO · SIN VALIDEZ', [98, 117, 128], [240, 244, 246]);
  else banda('PENDIENTE DE VALIDACIÓN POR TESORERÍA', [138, 93, 0], [255, 246, 217]);
  if (!v.borrador && !v.signed) banda('SIN FIRMAS · NO VÁLIDO COMO CONSTANCIA', [180, 35, 24], [253, 236, 234]);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...GR);
  doc.text(doc.splitTextToSize('Versión ' + (v.version || 1) + (v.at ? ' · enviado ' + arFechaHora(v.at) : '') + (v.author ? ' · cargó ' + String(v.author).split(' — ')[0] : '') + ' · Este recibo tiene validez solo con firma y aclaración.', R - L), L, Math.min(y + 2, 286));
  if (est !== 'APROBADO') {   // aviso ARRIBA en cada hoja (texto derecho: se puede leer y copiar); nunca se muestra como aprobado
    const t = est === 'PENDIENTE' ? 'PENDIENTE DE VALIDACIÓN POR TESORERÍA · SIN VALIDEZ AÚN' : est === 'BORRADOR' ? 'BORRADOR · SIN NÚMERO · SIN VALIDEZ' : est === 'DEVUELTO' ? 'DEVUELTO PARA CORREGIR · SIN VALIDEZ' : 'RECHAZADO · SIN VALIDEZ';
    const n = doc.getNumberOfPages(); for (let p = 1; p <= n; p++) { doc.setPage(p); doc.setFillColor(...(est === 'RECHAZADO' ? [180, 35, 24] : [229, 164, 0])); doc.rect(12, 0, W - 12, 8, 'F');
      doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.text(t, W / 2 + 6, 5.4, { align: 'center' }); } }
  return doc.output('blob');
}
// El mismo control protege ambas acciones en borradores y en el historial.
export function faltaParaCompartir(d, historico = false) {
  if (!d || !d.entrega || !d.recibe || !Array.isArray(d.lineas)) return 'Faltan datos del recibo.';
  const error = validarBorrador(d, null, historico)[0];
  if (error) return error;
  if (!d.branch || !['CLIENTE','COLABORADOR'].includes(d.tipo) || !['ARS','USD'].includes(d.moneda)) return 'Revisá sucursal, tipo de entrega y moneda.';
  if (d.lineas.length>20 || d.lineas.some(l=>!MED[l.medio] || centavos(l.importe)>99999999999999)) return 'Revisá los medios de pago y sus importes.';
  if (comprobantes(d).some(f=>!['FACTURA','NDP'].includes(f.tipo || 'FACTURA'))) return 'Revisá el tipo de comprobante.';
  for (const rol of ['ENTREGA','RECIBE']) {
    const f = d.firmas?.[rol];
    if (!f?.aclaracion?.trim() || !f.png?.split(',')[1]?.trim()) return 'Falta la firma con aclaración de quien '+(rol==='ENTREGA'?'entrega.':'recibe.');
  }
  if (d.sig_fp && d.sig_fp !== firmado(d)) return 'Los datos cambiaron. Volvé a firmar.';
  return '';
}
export function faltaEnHistorial(r) {
  if (!r.signed) return 'Faltan firmas.';
  const d = r.data;
  const filas = (d.lineas || []).map(l=>({...l,importe:pesos(l.importe_cents).slice(2)}));
  if (totalDe(filas)!==r.total_cents) return 'Revisá los importes.';
  const firmas = Object.fromEntries((r.firmas || []).map(f=>[f.rol,{aclaracion:f.aclaracion,png:'data:image/png;base64,'+(f.png_b64 || '')}]));
  return faltaParaCompartir({...d,branch:r.branch,email:r.email,lineas:filas,imputaciones:editarImputaciones(d),firmas}, !Object.hasOwn(d.entrega, "cuil"));
}
function habilitarSalidas(panel, validar, pdf, whatsapp) {
  const botones = [panel.querySelector('[data-rx-pdf]'),panel.querySelector('[data-rx-wa]')];
  const nota = panel.querySelector('[data-rx-share-note]');
  const comprobar = () => {
    const falta = validar();
    botones.forEach(b=>{ b.disabled=!!falta; });
    if (falta) nota.textContent='Completá el recibo para descargarlo o compartirlo. '+falta;
    return !falta;
  };
  comprobar();
  botones.forEach((b,i)=> b.onclick=async()=>{
    if (!b.isConnected || !comprobar()) return;
    botones.forEach(x=>{x.disabled=true;});
    try { await (i ? whatsapp() : pdf()); }
    finally { if (b.isConnected) comprobar(); }
  });
}
const controlesPdf = '<div class="rx-share"><button class="btn primary" type="button" disabled data-rx-pdf>↓ Descargar PDF</button><button class="btn success" type="button" disabled data-rx-wa>Compartir por WhatsApp</button></div>' +
  '<p class="micro" data-rx-share-note>WhatsApp para uso interno. El PDF indica el estado actual. Al enviar a Tesorería se programa el correo con el PDF pendiente de validación.</p>';
function textoCompartir(v) {
  const estado = v.borrador ? 'BORRADOR · SIN VALIDEZ' : ({
    PENDIENTE:'PENDIENTE DE APROBACIÓN · SIN VALIDEZ',
    DEVUELTO:'DEVUELTO PARA CORREGIR · SIN VALIDEZ',
    RECHAZADO:'RECHAZADO · SIN VALIDEZ',
    APROBADO:'APROBADO POR '+porQuien(v)+(v.signed ? '' : ' · SIN FIRMAS · SIN VALIDEZ')
  })[v.status] || 'SIN VALIDAR';
  const titulo = 'Recibo X' + (v.numero ? ' Nº '+v.numero : '');
  return { titulo, texto:titulo+' · '+pesos(v.total_cents,v.currency)+' · '+estado+' · OK Accesorios' };
}
const nombrePdf = v => 'Recibo_X_' + (v.numero || 'borrador') + '_v' + (v.version || 1) + '_' + (v.borrador ? 'BORRADOR' : v.status) + '.pdf';
function descargar(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
const dataUrlBlob = async u => (await fetch(u)).blob();

// ---------- confirmación con la ventana de la app ----------
export function confirmar(host, texto, okLabel, peligro) {
  return new Promise(ok => {
    host.innerHTML = '<div class="modalbg"><div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="rxCfT"><h2 id="rxCfT" style="margin-top:0">Confirmar</h2><p data-rx-cftxt>' + esc(texto) + '</p>' +
      '<div class="rx-acts end"><button class="btn outline" type="button" data-no>Cancelar</button><button class="btn ' + (peligro ? 'danger' : 'primary') + '" type="button" data-si>' + esc(okLabel) + '</button></div></div></div>';
    const fin = v => { host.innerHTML = ''; ok(v); };
    host.querySelector('[data-no]').onclick = () => fin(false); host.querySelector('[data-si]').onclick = () => fin(true);
    host.querySelector('.modal').onkeydown = ev => { if (ev.key === 'Escape') fin(false); };
    host.querySelector('[data-si]').focus();
  });
}
// ---------- firma en pantalla (la misma de las entregas: pantalla completa) ----------
async function pedirFirma(opener, titulo) { const { openSignature } = await import('./driver-ui.js'); return new Promise(ok => openSignature(opener, titulo, png => ok(png))); }

// ---------- menú «+» ----------
export function menuMas(modalHost, opts) {   // opts: { solicitud: bool, recibo: bool, onSolicitud, onRecibo }
  modalHost.innerHTML = '<div class="modalbg" data-rx-menu><div class="modal rx-menu" role="dialog" aria-modal="true" aria-labelledby="rxMenuT"><div class="sectionhead"><h2 id="rxMenuT">¿Qué querés cargar?</h2><button class="btn outline" type="button" data-close aria-label="Cerrar">×</button></div>' +
    (opts.solicitud ? '<button class="btn outline wfull" type="button" data-rx-sol>Cargar nueva solicitud</button>' : '') + (opts.recibo ? '<button class="btn primary wfull" type="button" data-rx-rec>Cargar nuevo recibo</button>' : '') + '</div></div>';
  const close = () => { modalHost.innerHTML = ''; };
  modalHost.querySelector('[data-close]').onclick = close; modalHost.querySelector('.modalbg').onclick = ev => { if (ev.target.classList.contains('modalbg')) close(); };
  modalHost.querySelector('.rx-menu').onkeydown = ev => { if (ev.key === 'Escape') close(); };
  const s = modalHost.querySelector('[data-rx-sol]'), r = modalHost.querySelector('[data-rx-rec]');
  if (s) s.onclick = () => { close(); opts.onSolicitud(); }; if (r) r.onclick = () => { close(); opts.onRecibo(); };
  (r || s).focus();
}

// ---------- Panel General: configuración (solo Administración General) ----------
export function recAdminHtml(c) {
  if (!c || !c.can || !c.can.configure) return '';
  return '<section class="card" style="margin-top:14px" data-rec-admin><div class="sectionhead"><h2>Recibos digitales (Recibo X)</h2><label class="micro"><input type="checkbox" id="rxOn"' + (c.enabled ? ' checked' : '') + '> Activado</label></div>' +
    '<p class="micro">Apagado, nadie ve la solapa «+» ni la pestaña Recibos y el servidor no registra nada. Tesorería es un usuario ACTIVO con el permiso «rec.treasury» (Usuarios y permisos) elegido acá: nunca se asigna por nombre ni por correo.</p>' +
    '<div class="fg"><label class="field"><span>TESORERÍA (aprueba, devuelve o rechaza)</span><select id="rxTes"><option value="">— sin elegir —</option>' + (c.candidates || []).map(u => '<option value="' + esc(u.id) + '"' + (u.id === c.treasurer.id ? ' selected' : '') + '>' + esc(u.name) + (u.email ? ' · ' + esc(u.email) : '') + '</option>').join('') + '</select></label>' +
    '<label class="field"><span>FIRMAS</span><select id="rxReq"><option value="1"' + (c.require_signatures ? ' selected' : '') + '>Obligatorias para enviar (recomendado)</option><option value="0"' + (c.require_signatures ? '' : ' selected') + '>Opcionales (los recibos sin firmar se marcan «SIN FIRMAS»)</option></select></label></div>' +
    (c.treasurer.problem ? '<div class="note warn" data-rx-problem>⚠ ' + esc(c.treasurer.problem) + (c.candidates && !c.candidates.length ? ' Todavía ningún usuario activo tiene el permiso «rec.treasury».' : '') + '</div>' : '<div class="note ok">Tesorería: <b>' + esc(c.treasurer.name) + '</b></div>') +
    '<button class="btn primary" type="button" id="rxSave">Guardar recibos digitales</button></section>';
}
export function wireRecAdmin(host, api, toast, after) {
  const b = host.querySelector('#rxSave'); if (!b) return;
  b.onclick = async () => { b.disabled = true; try { await api.recSetConfig({ enabled: host.querySelector('#rxOn').checked, treasurer_id: host.querySelector('#rxTes').value || null, require_signatures: host.querySelector('#rxReq').value === '1' });
    toast('Recibos digitales: configuración guardada.'); after(); } catch (e) { toast(errMsg(e), true); } finally { b.disabled = false; } };
}

// ======================================================= PANTALLA =======================================================
// ctx: { api, me, rcfg, toast, state, modal(), dead(), fail(e), refreshCfg() }
function avisoSobre(envio) {
  const cliente = envio.tipo === 'CLIENTE';
  return '<section class="rx-sobre" data-rx-sobre role="status" tabindex="-1">' +
    '<strong class="rx-sobre-ok">✓ Envío exitoso a Tesorería</strong>' +
    '<p><b>ES OBLIGATORIO</b> escribir en el sobre el nombre ' + (cliente ? 'del cliente' : 'de quien entrega') + ' y el número de recibo asignado por la aplicación.</p>' +
    '<div class="rx-sobre-datos"><span>' + (cliente ? 'Cliente' : 'Quién entrega') + '</span><strong>' + esc(envio.nombre) + '</strong><strong>Recibo N° ' + esc(envio.numero) + '</strong></div>' +
    '<footer><span>Pendiente de aprobación de Tesorería.</span><button type="button" class="btn outline" data-rx-entendido>Entendido</button></footer></section>';
}

export async function vRecibos(m, ctx) {
  const { api, me, toast } = ctx; let rcfg = ctx.rcfg;
  const S = ctx.state.rec = ctx.state.rec || { sub: null, draft: null, sel: null, filter: 'PENDIENTE', q: '', scope: 'MIS', list: [], det: null };
  const subs = [rcfg.can.create && ['carga', 'Carga del recibo'], (rcfg.can.resolve || rcfg.can.treasury) && ['tesoreria', 'Tesorería'], ['historial', 'Historial']].filter(Boolean);
  const url = new URLSearchParams(location.hash.split('?')[1] || ''), pedido = url.get('recibo');
  if (pedido && /^[0-9a-f-]{36}$/i.test(pedido) && S.pedido !== pedido) { S.pedido = pedido; S.sel = pedido; S.sub = rcfg.can.resolve || rcfg.can.treasury ? 'tesoreria' : 'historial'; }
  if (!S.sub || !subs.some(x => x[0] === S.sub)) S.sub = subs[0][0];
  const cnt = rcfg.pending != null ? ' <b class="rx-cnt" data-rx-pend>● ' + rcfg.pending + '</b>' : '';
  m.innerHTML = '<div class="heading"><div><div class="eyebrow">TESORERÍA · RECIBO X</div><h1>Recibos digitales</h1><p class="lead">Entrega de dinero y control de Tesorería. Enviar el recibo no lo aprueba: lo valida Tesorería.</p></div></div>' +
    '<div class="rx-subs" role="tablist">' + subs.map(([k, l]) => '<button type="button" role="tab" class="chip' + (S.sub === k ? ' active' : '') + '" aria-selected="' + (S.sub === k) + '" data-rx-sub="' + k + '">' + l + (k === 'tesoreria' ? cnt : k === 'historial' && rcfg.returned ? ' <b class="rx-cnt warn">' + rcfg.returned + ' devuelto' + (rcfg.returned > 1 ? 's' : '') + '</b>' : '') + '</button>').join('') + '</div>' +
    '<div class="rx-grid"><section class="card" data-rx-left></section><section class="card rx-view" data-rx-right><p class="micro">Elegí o cargá un recibo para verlo acá.</p></section></div>';
  if (ctx.envio) {
    m.insertAdjacentHTML('afterbegin', avisoSobre(ctx.envio));
    delete ctx.envio;
    const aviso = m.querySelector('[data-rx-sobre]');
    aviso.querySelector('[data-rx-entendido]').onclick = () => aviso.remove();
    aviso.focus({preventScroll:true});
    aviso.scrollIntoView({block:'center'});
  }
  m.querySelectorAll('[data-rx-sub]').forEach(b => b.onclick = () => { S.sub = b.dataset.rxSub; S.sel = null; vRecibos(m, ctx).catch(ctx.fail); });
  const L = m.querySelector('[data-rx-left]'), Rt = m.querySelector('[data-rx-right]');
  const recargarCfg = async () => { try { rcfg = ctx.rcfg = await api.recConfig(); } catch (e) { } };
  if (S.sub === 'carga') return carga(L, Rt);
  if (S.sub === 'tesoreria') return bandeja(L, Rt, 'TESORERIA');
  return bandeja(L, Rt, rcfg.can.audit && S.scope === 'TODOS' ? 'TODOS' : 'MIS');

  // ----------------------------------------------------- CARGA -----------------------------------------------------
  async function carga(L, Rt) {
    if (S.nuevo) { S.nuevo = false; const n = nuevoBorrador(me, rcfg);
      if(S.desdeFicha){n.tipo='CLIENTE';elegirEntrega(n,S.desdeFicha);S.desdeFicha=null;}
      await drafts.put(n); S.draft = n.id; }   // «+» → Cargar nuevo recibo (los borradores anteriores quedan)
    const lista = await drafts.list(me.id); if (!L.isConnected) return;
    if(temporal && !m.querySelector("[data-rx-temp]")) L.insertAdjacentHTML("beforebegin", '<div class="note warn" data-rx-temp role="alert">El almacenamiento local falló. Los borradores temporales se pierden al cerrar o recargar esta página.</div>');
    let d = S.draft && lista.find(x => x.id === S.draft) || null;
    if (!d) { L.innerHTML = '<div class="sectionhead"><h2>Carga del recibo</h2><button class="btn primary" type="button" data-rx-new>+ Nuevo recibo</button></div>' +
      (lista.length ? '<p class="micro">Borradores disponibles en este dispositivo</p>' + lista.map(x => '<div class="rx-item" data-rx-draft="' + esc(x.id) + '"><div><b>' + (x.version ? 'Corrección · versión ' + (x.version + 1) : 'Borrador') + '</b> · ' + esc(x.concepto || 'sin concepto') +
        '<br><small>' + esc((x.entrega.nombre || '—') + ' → ' + (x.recibe.nombre || '—')) + ' · ' + esc(pesos(totalDe(x.lineas), x.moneda)) + ' · ' + esc(arFechaHora(x.updated_at)) + '</small></div><div class="rx-acts"><button class="btn outline" type="button" data-rx-open="' + esc(x.id) + '">Abrir</button><button class="btn ghost" type="button" data-rx-del="' + esc(x.id) + '">Descartar</button></div></div>').join('')
        : '<div class="rx-empty">No tenés borradores. Tocá «+ Nuevo recibo» o el botón «+» de arriba.</div>');
      L.querySelector('[data-rx-new]').onclick = async () => { const n = nuevoBorrador(me, rcfg); await drafts.put(n); S.draft = n.id; carga(L, Rt); };
      L.querySelectorAll('[data-rx-open]').forEach(b => b.onclick = () => { S.draft = b.dataset.rxOpen; carga(L, Rt); });
      L.querySelectorAll('[data-rx-del]').forEach(b => b.onclick = async () => { if (!await confirmar(ctx.modal(), '¿Descartar este borrador? No se puede recuperar.', 'Descartar', true)) return; await drafts.del(b.dataset.rxDel); carga(L, Rt); });
      Rt.innerHTML = '<p class="micro">La vista del recibo aparece cuando abrís un borrador.</p>'; return; }
    form(d, L, Rt);
  }
  function form(d, L, Rt) {
    if (!d.imputaciones?.length) d.imputaciones = editarImputaciones(d);
    const actual = receptor(me);
    if (d.recibe.nombre !== actual.nombre || (d.recibe.ref && d.recibe.ref !== actual.ref)) {
      d.firmas = {}; d.sig_fp = null; if (d.acl) delete d.acl.RECIBE;
    }
    d.recibe = actual;
    const total = () => totalDe(d.lineas);
    const lineHtml = (l, i) => '<div class="rx-line" data-rx-line="' + i + '"><label class="field"><span>Medio</span><select data-k="medio">' + MEDIOS.map(([k, t]) => '<option value="' + k + '"' + (l.medio === k ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
      '<label class="field"><span>Importe</span><input class="input" inputmode="decimal" data-k="importe" placeholder="0,00" value="' + esc(l.importe) + '"></label>' +
      '<button class="btn ghost rx-x" type="button" data-rx-delline="' + i + '" aria-label="Quitar este medio"' + (d.lineas.length < 2 ? ' disabled' : '') + '>×</button>' +
      '<label class="field rx-wide"><span>' + (l.medio === 'OTRO' ? 'Medio (obligatorio) y referencia' : 'Banco / billetera / referencia') + '</span><div class="rx-2"><input class="input" data-k="detalle" maxlength="120" placeholder="' + (l.medio === 'OTRO' ? 'Ej.: Mercado Pago' : 'Banco o billetera') + '" value="' + esc(l.detalle) + '">' +
      '<input class="input" data-k="referencia" maxlength="120" placeholder="Nº de operación / cheque" value="' + esc(l.referencia) + '"></div></label></div>';
    const sigBtn = rol => { const f = d.firmas[rol], quien = rol === 'ENTREGA' ? '' : d.recibe.nombre; d.acl = d.acl || {};
      return '<div class="rx-sigbox"><label class="field"><span>Aclaración de quien ' + (rol === 'ENTREGA' ? 'entrega' : 'recibe') + '</span><input class="input" maxlength="120" autocomplete="off" data-acl="' + rol + '" value="' + esc(f ? f.aclaracion : d.acl[rol] || quien || '') + '"></label>' +
        (rol === 'ENTREGA' ? '<label class="field"><span>CUIL de quien entrega y firma (obligatorio)</span><input class="input" required inputmode="numeric" autocomplete="off" data-rx-cuil placeholder="11 dígitos" value="' + esc(d.entrega.cuil || '') + '"></label>' : '') +
        '<button class="btn outline" type="button" data-rx-sign="' + rol + '">' + (f ? '✓ Firmado · volver a firmar' : '✎ Firmar · ' + (rol === 'ENTREGA' ? 'Entrega' : 'Recibe')) + '</button></div>'; };
    L.innerHTML = '<div class="sectionhead"><h2>' + (d.version ? 'Corregir recibo X · ' + esc(d.numero) + ' (versión ' + (d.version + 1) + ')' : 'Recibo X · número al enviar') + '</h2><button class="btn ghost" type="button" data-rx-back>← Borradores</button></div>' +
      (d.devolucion ? '<div class="note warn" data-rx-devmot><b>Tesorería pidió corregir:</b> ' + esc(d.devolucion) + '</div>' : '') +
      '<div class="fg"><label class="field"><span>Tipo de entrega</span><select data-f="tipo"><option value="COLABORADOR"' + (d.tipo === 'COLABORADOR' ? ' selected' : '') + '>Entre colaboradores</option><option value="CLIENTE"' + (d.tipo === 'CLIENTE' ? ' selected' : '') + '>De un cliente</option></select></label>' +
      '<label class="field"><span>Sucursal</span><select data-f="branch">' + SUC.map(([k, t]) => '<option value="' + k + '"' + (d.branch === k ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
      '<label class="field rx-party"><span>Quién entrega' + (d.tipo === 'CLIENTE' ? ' (cliente)' : '') + '</span><input class="input" data-p="entrega" maxlength="120" autocomplete="off" placeholder="' + (d.tipo === 'CLIENTE' ? 'Razón social, nombre, CUIT o DNI' : 'Buscá al colaborador') + '" value="' + esc(d.entrega.nombre) + '"><div class="rx-sugg" data-sugg="entrega"></div><small data-client-info>' + esc([d.entrega.fantasia, d.entrega.doc && (d.entrega.doc_type || 'Documento') + ' ' + d.entrega.doc, d.entrega.detalle].filter(Boolean).join(' · ')) + '</small></label>' +
      '<label class="field rx-party"><span>Quién recibe</span><input class="input" data-p="recibe" readonly aria-readonly="true" value="' + esc(d.recibe.nombre) + '"><div class="rx-sugg" data-sugg="recibe"></div></label>' +
      '<label class="field spanall"><span>Concepto</span><input class="input" data-f="concepto" maxlength="300" placeholder="Ej.: Rendición de caja" value="' + esc(d.concepto) + '"></label></div>' +
      '<div class="sectionhead" style="margin-top:12px"><h2>Detalle del pago</h2><label class="field" style="margin:0"><span class="az-sr">Moneda</span><select data-f="moneda" aria-label="Moneda"><option value="ARS"' + (d.moneda === 'ARS' ? ' selected' : '') + '>ARS</option><option value="USD"' + (d.moneda === 'USD' ? ' selected' : '') + '>USD</option></select></label></div>' +
      '<div data-rx-lines>' + d.lineas.map(lineHtml).join('') + '</div>' +
      '<div class="rx-totrow"><button class="btn outline" type="button" data-rx-addline>+ Agregar medio</button><div><b class="rx-total" data-rx-total>' + esc(pesos(total(), d.moneda)) + '</b><small data-rx-letras>' + esc(enLetras(total(), d.moneda)) + '</small></div></div>' +
      '<section class="rx-det"><h3>Factura o NDP a imputar</h3><small>Obligatorio · Cargá el importe de este recibo que corresponde a cada comprobante.</small>' +
      d.imputaciones.map((f,i) => '<div class="fg" data-imp="'+i+'"><label class="field"><span>Tipo</span><select data-fa="tipo"><option value="FACTURA">Factura</option><option value="NDP"'+(f.tipo==='NDP'?' selected':'')+'>NDP</option></select></label>' +
        '<label class="field"><span>Número</span><input class="input" required data-fa="numero" maxlength="40" value="'+esc(f.numero)+'"></label>' +
        '<label class="field"><span>Importe a imputar</span><input class="input" required inputmode="decimal" data-fa="importe" placeholder="0,00" value="'+esc(f.importe)+'"></label>' +
        (d.imputaciones.length>1 ? '<button type="button" class="btn ghost" data-quitar>Quitar</button>' : '') + '</div>').join('') +
      '<button type="button" class="btn outline" data-agregar>+ Agregar factura o NDP</button><p data-resumen></p></section>' +
      '<details class="rx-det"' + (d.adjuntos.length ? ' open' : '') + '><summary>Comprobantes adjuntos · ' + d.adjuntos.length + ' de 5</summary><div class="rx-adjs">' + d.adjuntos.map((a, i) => '<div class="rx-adj">📎 ' + esc(a.nombre || 'comprobante') + ' · ' + Math.max(1, Math.round(a.size / 1024)) + ' KB <button class="btn ghost" type="button" data-rx-deladj="' + i + '">Quitar</button></div>').join('') +
      (d.adjuntos.length < 5 ? '<label class="btn outline"><input type="file" accept="image/*,application/pdf" data-rx-file hidden>+ Adjuntar foto o PDF</label>' : '') + '</div></details>' +
      '<label class="field"><span>Observaciones (opcional)</span><textarea rows="2" maxlength="500" data-f="observaciones">' + esc(d.observaciones) + '</textarea></label>' +
      '<div class="rx-mail"><label class="field"><span>' + (d.tipo === 'CLIENTE' ? 'Correo del cliente · Obligatorio' : 'Correo del destinatario · Obligatorio') + '</span><input class="input" type="email" data-f="email" required maxlength="200" placeholder="nombre@ejemplo.com" value="' + esc(d.email) + '"></label>' +
      '<small data-mail-info>' + (d.email_sug ? 'Sugerido por el padrón: ' + esc(d.email_sug) + '. Podés corregirlo: el padrón no cambia. ' : '') + 'Al enviar a Tesorería, se enviará el PDF a este correo sin esperar la aprobación.</small></div>' +
      '<div class="rx-signs">' + sigBtn('ENTREGA') + sigBtn('RECIBE') + '</div><p class="micro" data-rx-signnote>' + (rcfg.require_signatures ? 'Las dos firmas son obligatorias.' : 'Firmas opcionales: sin las dos firmas el recibo queda marcado «SIN FIRMAS» y no es constancia válida.') + ' Si cambiás datos firmados, las firmas se quitan y hay que volver a firmar.</p>' +
      '<div class="note warn" data-rx-err hidden role="alert"></div><button class="btn primary wfull" type="button" data-rx-send>Enviar a Tesorería →</button>';
    const preview = () => { const dd = aServidor(d); dd.lineas = dd.lineas.map(l => ({ ...l, importe_cents: Number.isFinite(l.importe_cents) ? l.importe_cents : 0 }));
      Rt.innerHTML = '<div class="sectionhead"><h2>Vista del recibo</h2><span class="pill neutral">Borrador</span></div>' + vistaHtml({ borrador: true, numero: d.numero || null, version: d.version ? d.version + 1 : 1, branch: d.branch, data: dd, total_cents: total(), currency: d.moneda, firmas: Object.entries(d.firmas).map(([rol, f]) => ({ rol, aclaracion: f.aclaracion, png_b64: f.png.split(',')[1] })) }) +
        controlesPdf;
      habilitarSalidas(Rt, () => faltaParaCompartir(d), async () => {
        const v=vistaBorrador(), boton=Rt.querySelector('[data-rx-pdf]');
        try { const blob=await reciboPdf(v); if (boton.isConnected && !faltaParaCompartir(d)) descargar(blob,nombrePdf(v)); }
        catch(e) { toast(errMsg(e),true); }
      }, () => compartir(vistaBorrador(), Rt));
    };
    const vistaBorrador = () => { const dd = aServidor(d); dd.lineas = dd.lineas.map(l => ({ ...l, importe_cents: Number.isFinite(l.importe_cents) ? l.importe_cents : 0 }));
      return { borrador: true, numero: d.numero || null, version: d.version ? d.version + 1 : 1, branch: d.branch, data: dd, total_cents: total(), currency: d.moneda, firmas: Object.entries(d.firmas).map(([rol, f]) => ({ rol, aclaracion: f.aclaracion, png_b64: f.png.split(',')[1] })) }; };
    let guard = null; const guardar = () => { clearTimeout(guard); guard = setTimeout(() => drafts.put(d), 250); };
    // si cambian datos firmados se invalidan las firmas (nunca se reutilizan)
    const resumen = () => {
      const el=L.querySelector('[data-resumen]');
      el.textContent=resumenImp(d.imputaciones,total(),d.moneda);
      el.className=totalDe(d.imputaciones)>total()?'note warn':'micro';
    };
    resumen();
    const tocado = () => { resumen(); if (Object.keys(d.firmas).length && d.sig_fp && firmado(d) !== d.sig_fp) { d.firmas = {}; d.sig_fp = null; toast('Cambiaste datos firmados: se quitaron las firmas. Hay que volver a firmar.');
        L.querySelectorAll('[data-rx-sign]').forEach(b => { b.textContent = '✎ Firmar · ' + (b.dataset.rxSign === 'ENTREGA' ? 'Entrega' : 'Recibe'); }); }
      const t = total(); L.querySelector('[data-rx-total]').textContent = pesos(t, d.moneda); L.querySelector('[data-rx-letras]').textContent = enLetras(t, d.moneda); guardar(); preview(); };
    const campoCuil = L.querySelector('[data-rx-cuil]');
    campoCuil.oninput = () => {
      d.entrega.cuil = campoCuil.value;
      campoCuil.setCustomValidity(cuilEntrega(campoCuil.value) ? '' : errorCuil);
      tocado();
    };
    L.querySelectorAll('[data-acl]').forEach(el => el.oninput = () => { d.acl = d.acl || {}; d.acl[el.dataset.acl] = el.value; if (d.firmas[el.dataset.acl]) { delete d.firmas[el.dataset.acl]; d.sig_fp = Object.keys(d.firmas).length ? firmado(d) : null; toast('Cambiaste la aclaración: hay que volver a firmar.'); form(d, L, Rt); } guardar(); });
    L.querySelector('[data-rx-back]').onclick = () => { S.draft = null; carga(L, Rt); };
    L.querySelectorAll('[data-f]').forEach(el => el.oninput = el.onchange = () => { const k = el.dataset.f;
      if (k === 'tipo' && d.tipo !== el.value) {
        d.tipo = el.value; elegirEntrega(d, {nombre:''}); form(d, L, Rt); tocado(); return;
      }
      d[k] = el.value; tocado(); });
    L.querySelectorAll('[data-imp]').forEach(row => {
      const i = Number(row.dataset.imp);
      row.querySelectorAll('[data-fa]').forEach(el => el.oninput = () => { d.imputaciones[i][el.dataset.fa] = el.value; tocado(); });
      const quitar=row.querySelector('[data-quitar]');
      if (quitar) quitar.onclick=()=>{d.imputaciones.splice(i,1);form(d,L,Rt);tocado();};
    });
    L.querySelector('[data-agregar]').onclick=()=>{d.imputaciones.push(nuevaImputacion());form(d,L,Rt);tocado();L.querySelectorAll('[data-fa="numero"]')[d.imputaciones.length-1].focus();};
    L.querySelectorAll('[data-rx-line]').forEach(row => { const i = +row.dataset.rxLine; row.querySelectorAll('[data-k]').forEach(el => el.oninput = el.onchange = () => { d.lineas[i][el.dataset.k] = el.value; if (el.dataset.k === 'medio') { form(d, L, Rt); tocado(); return; } tocado(); }); });
    L.querySelectorAll('[data-rx-delline]').forEach(b => b.onclick = () => { d.lineas.splice(+b.dataset.rxDelline, 1); form(d, L, Rt); tocado(); });
    L.querySelector('[data-rx-addline]').onclick = () => { d.lineas.push({ medio: 'TRANSFERENCIA', detalle: '', referencia: '', importe: '' }); form(d, L, Rt); tocado(); };
    L.querySelectorAll('[data-rx-deladj]').forEach(b => b.onclick = () => { d.adjuntos.splice(+b.dataset.rxDeladj, 1); form(d, L, Rt); tocado(); });
    const fi = L.querySelector('[data-rx-file]'); if (fi) fi.onchange = async () => { const f = fi.files && fi.files[0]; fi.value = ''; if (!f) return;
      try { const x = await prepararRecibo(f); if (d.adjuntos.some(a => a.sha256 === x.sha256)) return toast('Ese comprobante ya está adjunto.', true);
        const dataUrl = x.dataUrl || await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(x.blob); });
        d.adjuntos.push({ sha256: x.sha256, mime: x.mime, size: x.size, nombre: f.name, dataUrl, path: null }); form(d, L, Rt); tocado(); } catch (e) { toast(errMsg(e), true); } };
    // padrones (clientes o colaboradores): al menos 2 letras; una búsqueda por pausa al escribir
    L.querySelectorAll('[data-p="entrega"]').forEach(inp => { let tm = null; const k = inp.dataset.p, box = L.querySelector('[data-sugg="' + k + '"]');
      inp.oninput = () => {
        box.innerHTML = '';
        if (d.entrega.padron || d.email_sug) {
          elegirEntrega(d, {nombre:''});
          L.querySelector('[data-f="email"]').value = '';
          L.querySelector('[data-client-info]').textContent = '';
          L.querySelector('[data-mail-info]').textContent = 'Elegí a quien entrega o ingresá su correo.';
          L.querySelector('[data-acl="ENTREGA"]').value = '';
        }
        campoCuil.value = ""; campoCuil.setCustomValidity("");
        d[k] = { nombre: inp.value }; tocado(); clearTimeout(tm); const q = inp.value.trim(); if (q.length < 2) { box.innerHTML = ''; return; }
        tm = setTimeout(async () => { try { const kind = d.tipo === 'CLIENTE' && k === 'entrega' ? 'CLIENTE' : 'COLABORADOR'; const L2 = await api.recSearch(q, kind); if (!inp.isConnected || inp.value.trim() !== q) return;
          box.innerHTML = L2.map((x, i) => '<button type="button" data-i="' + i + '">' + esc(x.nombre) + '<small>' + esc([x.padron === 'CLIENTE' ? 'Cliente' : 'Colaborador', x.fantasia, x.doc, x.detalle, x.email].filter(Boolean).join(' · ')) + '</small></button>').join('');
          box.querySelectorAll('button').forEach(b => b.onclick = () => { const x = L2[+b.dataset.i]; elegirEntrega(d, x); box.innerHTML = ''; form(d, L, Rt); tocado(); }); } catch (e) { box.innerHTML = '<small class="micro">' + esc(errMsg(e)) + '</small>'; } }, 350); }; });
    L.querySelectorAll('[data-rx-sign]').forEach(b => b.onclick = async () => { const rol = b.dataset.rxSign, quien = rol === 'ENTREGA' ? '' : d.recibe.nombre;
      if (!cuilEntrega(d.entrega.cuil)) { campoCuil.focus(); return toast(errorCuil, true); }
      const acl = (L.querySelector('[data-acl="' + rol + '"]').value || quien || '').trim(); if (!acl) return toast('Escribí la aclaración de quien firma.', true);
      const png = await pedirFirma(b, 'FIRMA DE QUIEN ' + (rol === 'ENTREGA' ? 'ENTREGA' : 'RECIBE')); if (!png) return;
      d.firmas[rol] = { aclaracion: acl.trim().slice(0, 120), png }; d.sig_fp = firmado(d); await drafts.put(d); form(d, L, Rt); preview(); });
    L.querySelector('[data-rx-send]').onclick = async ev => {
      const b = ev.target, err = L.querySelector('[data-rx-err]'), fail = t => { err.hidden = false; err.innerHTML = t; b.disabled = false; b.textContent = 'Enviar a Tesorería →'; };
      const probs = validarBorrador(d, rcfg); if (probs.length) return fail(probs.map(esc).join('<br>'));
      b.disabled = true; b.textContent = 'Enviando…'; err.hidden = true;
      try {
        for (const a of d.adjuntos) if (!a.path) { const blob = await dataUrlBlob(a.dataUrl); Object.assign(a, await api.recUpload(d.id, { blob, mime: a.mime, size: a.size, sha256: a.sha256, name: a.nombre, dataUrl: a.dataUrl })); await drafts.put(d); }
        if (!d.op) { d.op = opId(); await drafts.put(d); }   // la MISMA operación en cada reintento: el servidor no duplica
        const firmas = Object.entries(d.firmas).map(([rol, f]) => ({ rol, aclaracion: f.aclaracion, png_b64: f.png.split(',')[1] }));
        const datos = aServidor(d);
        const r = await api.recSubmit(d.id, d.version, datos, firmas, String(d.email || '').trim() || null, d.branch, d.op);
        if (!r?.ok || !r.numero || r.id !== d.id) return fail('No se pudo confirmar el envío. Revisá el historial antes de reintentar.');
        await drafts.del(d.id); S.draft = null; S.sub = 'historial'; S.sel = r.id; await recargarCfg();
        ctx.envio = { numero:r.numero, nombre:datos.entrega.nombre, tipo:datos.tipo };
        vRecibos(m, ctx).catch(ctx.fail);
      } catch (e) { if (/OP_REUSED|CONFLICT|SIGNATURE_REUSED/.test(String(e.message))) { d.op = null; if (/SIGNATURE_REUSED/.test(String(e.message))) { d.firmas = {}; d.sig_fp = null; } await drafts.put(d); }
        fail(esc(errMsg(e))); }
    };
    preview();
  }

  // ----------------------------------------------------- BANDEJA / HISTORIAL -----------------------------------------------------
  async function bandeja(L, Rt, scope) {
    const tes = scope === 'TESORERIA', est = tes ? S.filter : (S.hfilter || '');
    L.innerHTML = '<div class="sectionhead"><h2>' + (tes ? (rcfg.can.treasury ? 'Tesorería · ' + esc(rcfg.treasurer.name || '') : 'Tesorería · Administración General (en reemplazo)') : scope === 'TODOS' ? 'Todos los recibos (auditoría)' : 'Mis recibos') + '</h2>' +
      (rcfg.can.audit && !tes ? '<select data-rx-scope aria-label="Alcance"><option value="MIS"' + (scope === 'MIS' ? ' selected' : '') + '>Mis recibos</option><option value="TODOS"' + (scope === 'TODOS' ? ' selected' : '') + '>Todos (auditoría)</option></select>' : '') + '</div>' +
      '<div class="rx-filt"><select data-rx-st aria-label="Estado"><option value="">Todos los estados</option>' + Object.entries(REC_ST).map(([k, t]) => '<option value="' + k + '"' + (est === k ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>' +
      '<input class="input" data-rx-q placeholder="Número, persona, concepto…" value="' + esc(S.q) + '"><button class="btn outline" type="button" data-rx-go>Buscar</button></div><div data-rx-list><p class="micro">Cargando…</p></div>';
    const sc = L.querySelector('[data-rx-scope]'); if (sc) sc.onchange = () => { S.scope = sc.value; S.sel = null; bandeja(L, Rt, S.scope); };
    const go = () => { m.querySelector('[data-rx-sobre]')?.remove(); const v = L.querySelector('[data-rx-st]').value; if (tes) S.filter = v; else S.hfilter = v; S.q = L.querySelector('[data-rx-q]').value.trim(); bandeja(L, Rt, scope); };
    L.querySelector('[data-rx-go]').onclick = go; L.querySelector('[data-rx-st]').onchange = go; L.querySelector('[data-rx-q]').onkeydown = ev => { if (ev.key === 'Enter') go(); };
    let items; try { items = await api.recList(scope, est || null, S.q || null, 50, null); } catch (e) { if (L.isConnected) ctx.fail(e); return; } if (!L.isConnected) return;
    S.list = items; const box = L.querySelector('[data-rx-list]');
    box.innerHTML = items.length ? items.map(r => '<button type="button" class="rx-row' + (S.sel === r.id ? ' sel' : '') + '" data-rx-sel="' + esc(r.id) + '"><div class="rx-row-top"><b>X · ' + esc(r.numero) + '</b><span class="pill ' + pillCls[r.status] + '">' + esc(REC_ST[r.status]) + '</span><b class="rx-amt">' + esc(pesos(r.total_cents, r.currency)) + '</b></div>' +
      '<small>' + esc(arFechaHora(r.submitted_at)) + ' · ' + esc(sucName(r.branch)) + ' · cargó ' + esc(String(r.author || '').split(' — ')[0]) + (r.version > 1 ? ' · versión ' + r.version : '') + (r.signed ? '' : ' · SIN FIRMAS') + '</small>' +
      '<small>' + esc(r.entrega) + ' → ' + esc(r.recibe) + ' · ' + esc(r.currency) + ' · ' + esc(r.medios.map(x => MED[x] || x).join(' + ')) + '</small></button>').join('')
      : '<div class="rx-empty">' + (tes && est === 'PENDIENTE' ? 'No hay recibos pendientes de Tesorería.' : 'No hay recibos para este filtro.') + '</div>';
    box.querySelectorAll('[data-rx-sel]').forEach(b => b.onclick = () => { m.querySelector('[data-rx-sobre]')?.remove(); S.sel = b.dataset.rxSel; box.querySelectorAll('.rx-row').forEach(x => x.classList.toggle('sel', x === b)); detalle(Rt, S.sel, () => bandeja(L, Rt, scope)); });
    if (S.sel) detalle(Rt, S.sel, () => bandeja(L, Rt, scope)); else Rt.innerHTML = '<p class="micro">Elegí un recibo para ver el detalle.</p>';
  }
  function vistaDe(r) { return ({ numero: r.numero, status: r.status, version: r.version, branch: r.branch, at: r.submitted_at, data: r.data, total_cents: r.total_cents, currency: r.currency, firmas: r.firmas, resolved_by: r.resolved_by, resolved_as: r.resolved_as, resolved_at: r.resolved_at, signed: r.signed, author: r.author }); }
  async function pdfDe(r) {   // aprobado: el PDF DEFINITIVO guardado; si no, se genera con el estado actual
    if (r.status === 'APROBADO' && r.pdf_path) { try { const u = await api.recFileUrl(r.pdf_path); const resp = await fetch(u); if (resp.ok) return await resp.blob(); } catch (e) { } }
    return reciboPdf(vistaDe(r));
  }
  async function asegurarPdf(r) {   // aprobado sin PDF registrado (falló la red al aprobar): se genera y registra una sola vez
    if (r.status !== 'APROBADO' || r.pdf_path) return null;
    const blob = await reciboPdf(vistaDe(r)); return api.recRegisterPdf(r.id, blob);
  }
  async function detalle(Rt, id, back) {
    Rt.innerHTML = '<p class="micro">Cargando recibo…</p>';
    let r; try { r = await api.recDetail(id); } catch (e) { Rt.innerHTML = '<div class="note warn">' + esc(errMsg(e)) + '</div>'; return; } if (!Rt.isConnected || S.sel !== id) return;   // la pantalla sigue siendo esta y el recibo elegido es el mismo
    const evs = r.events || [], dev = [...evs].reverse().find(e => e.kind === 'DEVUELTO'), vers = r.versions || [];
    const prev = vers.length > 1 ? vers[vers.length - 2] : null, cur = vers[vers.length - 1];
    const fmtV = (k, v, c) => v == null ? '—' : k === 'lineas' ? v.map(l => (MED[l.medio] || l.medio) + ' ' + pesos(l.importe_cents, c) + (l.detalle || l.referencia ? ' (' + [l.detalle, l.referencia].filter(Boolean).join(' · ') + ')' : '')).join(' + ')
      : k === 'entrega' || k === 'recibe' ? v.nombre : k === 'imputaciones' ? v.map(f=>textoImp(f,c)).join(' + ') : k === 'factura' ? 'Nº ' + v.numero + (v.fecha ? ' · ' + dmy(v.fecha) : '') + (v.importe_cents ? ' · ' + pesos(v.importe_cents, c) : '') : k === 'adjuntos' ? v.length + ' comprobante(s)' : String(v);
    const CAMPO = { tipo: 'Tipo', moneda: 'Moneda', concepto: 'Concepto', entrega: 'Quién entrega', recibe: 'Quién recibe', lineas: 'Medios e importes', factura: 'Factura', imputaciones:'Factura o NDP a imputar', adjuntos: 'Comprobantes', observaciones: 'Observaciones', email: 'Correo' };
    const cmp = prev ? recDiff(prev.data, cur.data, prev.email, cur.email) : [];
    const ok = r.status === 'APROBADO';
    const pedidoDev = evs.find(e => e.kind==='DEVOLUCION_SOLICITADA' && e.version===r.version);
    const panelDev = r.status !== 'PENDIENTE' ? '' : pedidoDev
      ? '<div class="note warn"><b>Devolución solicitada por '+esc(pedidoDev.by)+'</b><p>'+esc(pedidoDev.detail?.motivo)+'</p>Pendiente de resolución.</div>'
      : r.author_id===me.id && rcfg.can.create ? '<details class="rx-det"><summary>Solicitar devolución</summary><p>Si cometiste un error, pedí la devolución a Tesorería. Podrás corregir el recibo cuando te lo devuelvan.</p><label class="field">¿Qué necesitás corregir?<textarea rows="2" maxlength="500" data-pedir-motivo></textarea></label><button type="button" class="btn outline" data-pedir-dev>Enviar solicitud a Tesorería</button></details>' : '';
    Rt.innerHTML = '<div class="sectionhead"><h2>Recibo X · ' + esc(r.numero) + '</h2><span class="pill ' + pillCls[r.status] + '">' + esc(REC_ST[r.status]) + '</span></div>' +
      '<p class="micro">Versión ' + r.version + ' · enviado ' + esc(arFechaHora(r.submitted_at)) + ' · cargó ' + esc(String(r.author || '').split(' — ')[0]) + ' · ' + esc(sucName(r.branch)) + '</p>' +
      panelDev +
      (r.status === 'DEVUELTO' || (dev && r.status === 'PENDIENTE') ? '<div class="note warn" data-rx-dev><b>' + (r.status === 'DEVUELTO' ? 'Devuelto para corregir' : 'Corregido después de una devolución') + ':</b> ' + esc(dev ? dev.detail && dev.detail.motivo : r.resolution_reason) + ' <small>· ' + esc(dev ? dev.by + ' · ' + arFechaHora(dev.at) : '') + '</small></div>' : '') +
      (r.status === 'RECHAZADO' ? '<div class="note danger"><b>Rechazado:</b> ' + esc(r.resolution_reason) + ' <small>· ' + esc((r.resolved_by || '') + ' · ' + arFechaHora(r.resolved_at)) + '</small></div>' : '') +
      (cmp.length ? '<div class="rx-cmp" data-rx-cmp><b>Cambios de la versión ' + prev.version + ' a la ' + cur.version + '</b><table class="tbl"><thead><tr><th>Dato</th><th>Antes</th><th>Ahora</th></tr></thead><tbody>' +
        cmp.map(c => '<tr><td>' + esc(CAMPO[c.campo] || c.campo) + '</td><td class="rx-old">' + esc(fmtV(c.campo, c.antes, prev.currency)) + '</td><td class="rx-new">' + esc(fmtV(c.campo, c.ahora, cur.currency)) + '</td></tr>').join('') + '</tbody></table></div>' : '') +
      vistaHtml(vistaDe(r)) +
      ((r.data.adjuntos || []).length ? '<div class="rx-adjs"><b>Comprobantes</b> ' + r.data.adjuntos.map(a => '<button class="btn outline" type="button" data-rx-ver="' + esc(a.path) + '">📎 ' + esc(a.nombre || 'comprobante') + '</button>').join('') + '</div>' : '') +
      controlesPdf +
      (ok && !r.pdf_path ? '<div class="note warn" data-rx-nopdf>Falta registrar el PDF definitivo. <button class="btn outline" type="button" data-rx-genpdf>Generar PDF definitivo</button></div>' : '') +
      ((r.mail || []).length ? '<div class="rx-mailst" data-rx-mailst><b>Correo al destinatario</b>' + r.mail.map(j => '<div>' + esc(j.to) + ' · <b>' + esc({ ESPERA_PDF: 'espera el PDF definitivo', QUEUED: 'en cola', SENT: 'enviado', ERROR: 'con error', SKIPPED: 'no se envía' }[j.status] || j.status) + '</b>' + (j.sent_at ? ' · ' + esc(arFechaHora(j.sent_at)) : '') + (j.error ? ' · ' + esc(j.error) : '') +
        (j.status === 'ERROR' && r.can.retry_mail ? ' <button class="btn outline" type="button" data-rx-retry="' + esc(j.id) + '">Reintentar envío</button>' : '') + '</div>').join('') + '</div>' : ok ? '<p class="micro">Sin correo del destinatario: no se envía nada.</p>' : '') +
      (r.can.resolve ? '<div class="rx-res" data-rx-res><div class="rx-mail"><label class="field"><span>' + (r.data.tipo === 'CLIENTE' ? 'Correo del cliente' : 'Correo del destinatario · Obligatorio') + '</span><input class="input" type="email" data-rx-email readonly required maxlength="200" placeholder="nombre@ejemplo.com" value="' + esc(r.email || '') + '"></label><small>La aprobación no genera otro correo.</small></div>' +
        '<p>Verificá el dinero recibido. Si hay un error, devolvé el recibo para que lo corrijan con el mismo número.</p><label class="field"><span>Motivo (obligatorio para devolver o rechazar)</span><textarea rows="2" maxlength="500" data-rx-why placeholder="Ej.: Revisar el importe de la transferencia"></textarea></label>' +
        '<div class="note warn" data-rx-rerr hidden role="alert"></div><div class="rx-acts"><button class="btn success" type="button" data-rx-act="APROBAR">Aprobar recibo</button><button class="btn outline" type="button" data-rx-act="DEVOLVER">Devolver para corregir</button></div>' +
        '<button class="btn danger wfull" type="button" data-rx-act="RECHAZAR">Rechazar definitivamente</button></div>' : '') +
      (r.can.resubmit ? '<button class="btn primary wfull" type="button" data-rx-fix>Corregir y reenviar (mismo número, versión ' + (r.version + 1) + ')</button>' : '') +
      '<details class="rx-det"><summary>Historial del recibo (' + evs.length + ')</summary><ol class="rx-ev">' + evs.map(e => '<li><b>' + esc(e.kind.replace(/_/g, ' ').toLowerCase()) + '</b> · ' + esc(arFechaHora(e.at)) + (e.by ? ' · ' + esc(e.by) : '') + (e.version ? ' · v' + e.version : '') +
        (e.detail && e.detail.motivo ? ' · «' + esc(e.detail.motivo) + '»' : '') + (e.detail && e.detail.para ? ' · ' + esc(e.detail.para) : '') + '</li>').join('') + '</ol></details>';
    Rt.querySelectorAll('[data-rx-ver]').forEach(b => b.onclick = async () => { try { const u = await api.recFileUrl(b.dataset.rxVer); const w = window.open('', '_blank'); if (w) { w.opener = null; w.location = u; } } catch (e) { toast(errMsg(e), true); } });
    habilitarSalidas(Rt, () => faltaEnHistorial(r), async () => {
      try { descargar(await pdfDe(r),nombrePdf(vistaDe(r))); } catch(e) { toast(errMsg(e),true); }
    }, () => compartir(r,Rt));
    const pedir=Rt.querySelector('[data-pedir-dev]');
    if (pedir) pedir.onclick=async()=>{
      const motivo=Rt.querySelector('[data-pedir-motivo]').value.trim();
      if (!motivo) return toast('Indicá qué necesitás corregir.',true);
      pedir.disabled=true;
      try {
        await api.recRequestReturn(r.id,r.version,motivo);
        if (Rt.isConnected && S.sel===id) await detalle(Rt,id,back);
      } catch(e) { pedir.disabled=false; toast(errMsg(e),true); }
    };

    const gp = Rt.querySelector('[data-rx-genpdf]'); if (gp) gp.onclick = async () => { gp.disabled = true; try { await asegurarPdf(r); toast('PDF definitivo registrado.'); detalle(Rt, id, back); } catch (e) { toast(errMsg(e), true); gp.disabled = false; } };
    Rt.querySelectorAll('[data-rx-retry]').forEach(b => b.onclick = async () => { b.disabled = true; try { await api.recMailRetry(b.dataset.rxRetry); toast('Envío reprogramado: sale en el próximo ciclo de correo.'); detalle(Rt, id, back); } catch (e) { toast(errMsg(e), true); b.disabled = false; } });
    const fx = Rt.querySelector('[data-rx-fix]'); if (fx) fx.onclick = async () => {
      const dd = { ...nuevoBorrador(me, rcfg), id: r.id, version: r.version, numero: r.numero, devolucion: dev && dev.detail ? dev.detail.motivo : r.resolution_reason, tipo: r.data.tipo, branch: r.branch, moneda: r.data.moneda,
        entrega: { ...r.data.entrega }, recibe: { ...r.data.recibe }, concepto: r.data.concepto, observaciones: r.data.observaciones || '', email: r.email || '',
        lineas: r.data.lineas.map(l => ({ medio: l.medio, detalle: l.detalle || '', referencia: l.referencia || '', importe: pesos(l.importe_cents, 'ARS').replace(/^\$\s*/, '') })),
        imputaciones: editarImputaciones(r.data),
        adjuntos: (r.data.adjuntos || []).map(a => ({ ...a })), firmas: {} };   // las firmas NO se copian: hay que volver a firmar
      await drafts.put(dd); S.draft = dd.id; S.sub = 'carga'; vRecibos(m, ctx).catch(ctx.fail); };
    Rt.querySelectorAll('[data-rx-act]').forEach(b => b.onclick = async () => {
      const act = b.dataset.rxAct, why = Rt.querySelector('[data-rx-why]').value.trim(), email = Rt.querySelector('[data-rx-email]').value.trim(), er = Rt.querySelector('[data-rx-rerr]');
      const fail = t => { er.hidden = false; er.textContent = t; Rt.querySelectorAll('[data-rx-act]').forEach(x => x.disabled = false); };
      if (act !== 'APROBAR' && !why) return fail('Escribí el motivo: es obligatorio para ' + (act === 'DEVOLVER' ? 'devolver' : 'rechazar') + '.');
      if (act === 'APROBAR' && !mailValido(email)) return fail('Para aprobar, ingresá un correo válido del destinatario.');
      if (email && !/^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/.test(email)) return fail('El correo del destinatario no es válido.');
      const q = act === 'APROBAR' ? '¿Confirmás que recibiste ' + pesos(r.total_cents, r.currency) + ' del recibo X ' + r.numero + '? Queda aprobado y cerrado.'
        : act === 'DEVOLVER' ? '¿Devolver el recibo X ' + r.numero + ' para corregir? El autor lo corrige y lo reenvía con el mismo número.' : '¿RECHAZAR DEFINITIVAMENTE el recibo X ' + r.numero + '? Queda cerrado y no se puede editar.';
      if (!await confirmar(ctx.modal(), q, act === 'APROBAR' ? 'Aprobar recibo' : act === 'DEVOLVER' ? 'Devolver para corregir' : 'Rechazar definitivamente', act === 'RECHAZAR')) return;
      Rt.querySelectorAll('[data-rx-act]').forEach(x => x.disabled = true); er.hidden = true;
      if (!S.ops) S.ops = {}; const key = r.id + '|' + r.version + '|' + act; S.ops[key] = S.ops[key] || opId();   // reintento = misma operación
      try {
        const x = await api.recResolve(r.id, r.version, act, why, null, S.ops[key]);
        if (act !== 'APROBAR') toast(act === 'DEVOLVER' ? 'Recibo devuelto al autor para corregir.' : 'Recibo rechazado.');
        if (act === 'APROBAR') { try { const r2 = await api.recDetail(r.id); r2.resolved_by = r2.resolved_by || x.resolved_by; await asegurarPdf(r2); } catch (e) { toast('Aprobado. No se pudo guardar el PDF definitivo: ' + errMsg(e) + '. Tocá «Generar PDF definitivo».', true); } }
        await recargarCfg(); const p = m.querySelector('[data-rx-pend]'); if (p && rcfg.pending != null) p.textContent = '● ' + rcfg.pending;
        back();
      } catch (e) { fail(errMsg(e)); if (/CONFLICT/.test(String(e.message))) setTimeout(back, 1800); }
    });
  }
  async function compartir(r, Rt) {
    const nota = Rt.querySelector('[data-rx-share-note]');
    const v = r.borrador ? r : vistaDe(r);
    const { titulo, texto:txt } = textoCompartir(v);
    let blob; try { blob = v.borrador ? await reciboPdf(v) : await pdfDe(r); } catch (e) { return toast(errMsg(e), true); }
    if (!nota.isConnected) return;
    const file = new File([blob], nombrePdf(v), { type: 'application/pdf' });
    try {
      if (navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: titulo, text: txt });
        nota.textContent = 'Se abrió el menú para compartir con el PDF. Elegí WhatsApp y confirmá el destinatario: OK Despacho no puede verificar si se envió.'; return;
      }
    } catch (e) { if (e && e.name === 'AbortError') { nota.textContent = 'Compartir cancelado.'; return; } }
    descargar(blob, file.name);
    const w = window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank'); if (w) w.opener = null;
    nota.textContent = 'Este dispositivo no permite compartir archivos: el PDF se descargó y se abrió WhatsApp con el texto preparado. Adjuntá el PDF a mano antes de enviar.';
  }
}
