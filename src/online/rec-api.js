// RECIBOS DIGITALES (Recibo X) · 23/12/2026 · API. En línea: funciones del servidor (propuestas/recibos/20261223000100), que validan TODO
// (permisos, tesorero configurado, montos en centavos, versiones, firmas, adjuntos y PDF). Sin consultas periódicas: cada llamada la
// dispara una acción de la persona (abrir la pestaña, buscar, enviar, resolver).
// Demo: las MISMAS reglas sobre el almacenamiento local (sin envíos reales: los correos quedan registrados, no se mandan).
import { hasPerm } from '../../supabase/functions/_shared/rules.js';
const E = (code, msg) => Object.assign(new Error(code + (msg ? ': ' + msg : '')), { code });
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
export const fmtRec = n => String(n == null ? '' : n).padStart(7, '0');
export const MEDIOS = [['EFECTIVO', 'Efectivo'], ['TRANSFERENCIA', 'Transferencia'], ['CHEQUE', 'Cheque físico'], ['ECHEQ', 'E-CHEQ'], ['OTRO', 'Otro']];
export const REC_ST = { PENDIENTE: 'Pendiente de Tesorería', DEVUELTO: 'Devuelto para corregir', APROBADO: 'Aprobado', RECHAZADO: 'Rechazado' };
async function sha256(blob) { const b = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }

export const SupabaseRec = {
  recConfig() { return this._rpc('rec_config', {}); },
  recSetConfig(p) { return this._rpc('rec_set_config', { p }); },
  recSearch(q, kind) { return this._rpc('rec_search_parties', { p_q: q, p_kind: kind }); },
  async recUpload(id, f) {   // comprobante (ya achicado): ruta por contenido, depósito PRIVADO, sin sobrescribir
    const path = 'R/' + id + '/' + f.sha256 + '.' + EXT[f.mime];
    const { error } = await this.sb.storage.from('rec-files').upload(path, f.blob, { contentType: f.mime, upsert: false });
    if (error && !/exist|duplicate|409/i.test(String(error.message || error.statusCode || ''))) throw new Error('No se pudo subir el comprobante: ' + (error.message || error));
    return { path, sha256: f.sha256, mime: f.mime, size: f.size, nombre: f.name || null };
  },
  recSubmit(id, version, data, firmas, email, branch, opId) { return this._rpc('rec_submit', { p_id: id, p_version: version, p_data: data, p_firmas: firmas || [], p_email: email || null, p_branch: branch || null, p_op_id: opId }); },
  recResolve(id, version, action, reason, email, opId) { return this._rpc('rec_resolve', { p_id: id, p_version: version, p_action: action, p_reason: reason || null, p_email: email === undefined ? null : email, p_op_id: opId }); },
  recList(scope, status, q, limit = 30, before = null) { return this._rpc('rec_list', { p_scope: scope, p_status: status || null, p_q: q || null, p_limit: limit, p_before: before }); },
  recRequestReturn(id, version, reason) { return this._rpc('rec_request_return', { p_id:id, p_version:version, p_reason:reason }); },
  recDetail(id) { return this._rpc('rec_detail', { p_id: id }); },
  async recFileUrl(path) {   // enlace temporal (5 minutos); el permiso lo decide la política del almacenamiento
    const { data, error } = await this.sb.storage.from('rec-files').createSignedUrl(path, 300);
    if (error) throw new Error('No se pudo abrir el archivo: ' + (error.message || error)); return data.signedUrl;
  },
  async recRegisterPdf(id, blob) {
    const sha = await sha256(blob), path = 'R/' + id + '/pdf/' + sha + '.pdf';
    const { error } = await this.sb.storage.from('rec-files').upload(path, blob, { contentType: 'application/pdf', upsert: false });
    if (error && !/exist|duplicate|409/i.test(String(error.message || error.statusCode || ''))) throw new Error('No se pudo guardar el PDF: ' + (error.message || error));
    return this._rpc('rec_register_pdf', { p_id: id, p_path: path, p_sha256: sha });
  },
  recMailRetry(jobId) { return this._rpc('rec_mail_retry', { p_job: jobId }); }
};

// ======================================================= DEMO (mismas reglas, almacenamiento local) =======================================================
const ahora = () => new Date().toISOString();
const okEmail = e => /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/.test(e) && e.length <= 200;
const txt = (v, n) => { const s = String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n); return s || null; };
export function cuilEntrega(valor) {
  const raw = String(valor ?? '').trim();
  if (!/^(?:[0-9]{11}|[0-9]{2}-[0-9]{8}-[0-9])$/.test(raw)) return '';
  const n = raw.replaceAll('-', '');
  if (!/^2[0347]/.test(n) || n.slice(2,10) === '00000000') return '';
  const suma = [5,4,3,2,7,6,5,4,3,2].reduce((s,p,i) => s + p * Number(n[i]), 0);
  return (11 - suma % 11) % 11 === Number(n[10]) ? n : '';
}
function validar(p) {
  if (!p || typeof p !== 'object') throw E('BAD_INPUT');
  if (!cuilEntrega(p.entrega?.cuil)) throw E('CUIL_REQUIRED', 'Ingresá un CUIL válido de quien entrega y firma.');
  const cur = String(p.moneda || '').toUpperCase(); if (!['ARS', 'USD'].includes(cur)) throw E('BAD_CURRENCY', 'elegí ARS o USD (una sola moneda por recibo)');
  if (!['CLIENTE', 'COLABORADOR'].includes(p.tipo)) throw E('BAD_TYPE', 'elegí si es de un cliente o entre colaboradores');
  for (const k of ['entrega', 'recibe']) if (!p[k] || !txt(p[k].nombre, 120)) throw E('PARTY_REQUIRED', 'falta quién ' + (k === 'entrega' ? 'entrega' : 'recibe'));
  if (!txt(p.concepto, 300)) throw E('CONCEPT_REQUIRED', 'falta el concepto');
  if (!Array.isArray(p.lineas) || !p.lineas.length) throw E('LINES_REQUIRED', 'cargá al menos un medio de pago');
  if (p.lineas.length > 20) throw E('BAD_INPUT', 'hasta 20 medios de pago');
  let tot = 0; const lineas = p.lineas.map((l, i) => { const med = String(l.medio || '').toUpperCase(), c = l.importe_cents;
    if (!['EFECTIVO', 'TRANSFERENCIA', 'CHEQUE', 'ECHEQ', 'OTRO'].includes(med)) throw E('BAD_METHOD', 'medio de pago inválido (renglón ' + (i + 1) + ')');
    if (typeof c !== 'number' || !Number.isSafeInteger(c) || c <= 0) throw E('BAD_AMOUNT', 'el importe tiene que ser mayor a cero (renglón ' + (i + 1) + ')');
    if (med === 'OTRO' && !txt(l.detalle, 120)) throw E('BAD_METHOD', 'en «Otro» indicá el medio (renglón ' + (i + 1) + ')');
    tot += c; return { medio: med, detalle: txt(l.detalle, 120), referencia: txt(l.referencia, 120), importe_cents: c }; });
  const imputaciones = p.imputaciones || (p.factura ? [p.factura] : []);
  const seen=new Set(); let suma=0;
  if (!imputaciones.length) throw E('BAD_INVOICE','Cargá una factura o NDP');
  for (const f of imputaciones) {
    const key=(f.tipo || 'FACTURA')+':'+String(f.numero||'').trim().toUpperCase();
    if (!txt(f.numero,40) || seen.has(key) || !Number.isSafeInteger(f.importe_cents) || f.importe_cents<=0) throw E('BAD_INVOICE','Revisá número e importe');
    seen.add(key); suma+=f.importe_cents;
  }
  if (suma>tot) throw E('BAD_INVOICE','La suma imputada supera el total');
  const party = x => ({ nombre: txt(x.nombre, 120), padron: txt(x.padron, 20), ref: txt(x.ref, 60), doc: txt(x.doc, 20) });
  return { d: { tipo: p.tipo, moneda: cur, concepto: txt(p.concepto, 300), lineas, factura: null, imputaciones, adjuntos: (p.adjuntos || []).slice(0, 5), entrega: {...party(p.entrega), cuil:cuilEntrega(p.entrega.cuil)}, recibe: party(p.recibe), observaciones: txt(p.observaciones, 500) }, total: tot, currency: cur };
}
const CAMPOS = ['tipo', 'moneda', 'concepto', 'entrega', 'recibe', 'lineas', 'factura', 'imputaciones', 'adjuntos', 'observaciones'];
export const recDiff = (a, b, ea, eb) => CAMPOS.filter(k => JSON.stringify(a && a[k]) !== JSON.stringify(b && b[k])).map(k => ({ campo: k, antes: a ? a[k] : null, ahora: b ? b[k] : null }))
  .concat((ea || null) !== (eb || null) ? [{ campo: 'email', antes: ea || null, ahora: eb || null }] : []);

export const DemoRec = {
  _rec() { const d = this.db; d.rec = d.rec || {}; const r = d.rec;
    r.settings = r.settings || { enabled: false, treasurer_id: 'u-wilfredo', require_signatures: true };   // demo: Wilfredo ya elegido; interruptor APAGADO; firmas obligatorias (23/12)
    for (const k of ['receipts', 'versions', 'signatures', 'events', 'ops', 'jobs']) r[k] = r[k] || [];
    r.seq = r.seq || 0; if (r.files) delete r.files;
    // archivos de la demo (comprobantes y PDF) APARTE de la base de la demo: si no entran en el almacenamiento del navegador,
    // la base no se pierde (quedan en memoria mientras la pestaña esté abierta)
    if (!this.__recFiles) { let f = {}; try { f = JSON.parse((this.storage && this.storage.getItem('okd_online_demo_v2_rec_files')) || '{}') || {}; } catch (e) { }
      const st = this.storage; this.__recFiles = new Proxy(f, { set(o, k, v) { o[k] = v; try { st && st.setItem('okd_online_demo_v2_rec_files', JSON.stringify(o)); } catch (e) { } return true; } }); }
    Object.defineProperty(r, 'files', { value: this.__recFiles, enumerable: false, configurable: true }); return r; },
  async _recMe() { const me = await this._comMe(); if (!me || me.status !== 'ACTIVO') throw E('FORBIDDEN'); return me; },
  _recProblem() { const s = this._rec().settings, p = s.treasurer_id && this._user(s.treasurer_id);
    if (!s.treasurer_id) return 'Falta elegir el usuario de Tesorería en Panel General → Recibos digitales.';
    if (!p) return 'El usuario de Tesorería configurado no existe.';
    if (p.status !== 'ACTIVO') return 'El usuario de Tesorería configurado (' + p.full_name + ') no está ACTIVO.';
    if (!hasPerm(p, 'rec.treasury')) return 'El usuario de Tesorería configurado (' + p.full_name + ') no tiene el permiso «rec.treasury».';
    return null; },
  _recCanResolve(me) { return this._recIsT(me) || this._comAdmin(me); },   // 23/12: Administración General resuelve en reemplazo de Tesorería
  _recIsT(me) { return !!me && !this._recProblem() && this._rec().settings.treasurer_id === me.id; },
  _recSee(r, me) { return r.author_id === me.id || this._recIsT(me) || this._comAdmin(me); },
  _recOn() { if (!this._rec().settings.enabled) throw E('REC_DISABLED', 'Recibos digitales está apagado'); },
  _recEv(r, version, kind, actor, detail) { this._rec().events.push({ receipt_id: r.id, version, kind, actor, at: ahora(), detail: detail || null }); },
  _recNotify(userId, title, body) { if (!userId) return; (this.db.notifs = this.db.notifs || []).push({ id: 'nt-rec-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6), user_id: userId, type: 'RECIBO', title, body, created_at: ahora(), read_at: null }); },
  _recRow(r, me) { return { id: r.id, number: r.number, numero: fmtRec(r.number), status: r.status, version: r.version, branch: r.branch, author: this._comName(r.author_id), mine: r.author_id === me.id,
    currency: r.currency, total_cents: r.total_cents, entrega: r.data.entrega.nombre, recibe: r.data.recibe.nombre, concepto: r.data.concepto, tipo: r.data.tipo,
    medios: [...new Set(r.data.lineas.map(l => l.medio))], signed: r.signed, submitted_at: r.submitted_at, resolved_at: r.resolved_at, resolved_by: r.resolved_by ? this._comName(r.resolved_by) : null, resolved_as: r.resolved_as || null, has_pdf: !!r.pdf_path }; },
  async recConfig() { const me = await this._recMe(), R = this._rec(), s = R.settings, t = this._recIsT(me), adm = this._comAdmin(me);
    const asg = ((this.db.com || {}).assignments || {})[me.id];
    return { enabled: s.enabled, require_signatures: s.require_signatures, can: { create: hasPerm(me, 'rec.create'), treasury: t, resolve: t || adm, audit: adm, configure: adm },
      treasurer: { id: s.treasurer_id, name: s.treasurer_id ? this._comName(s.treasurer_id) : null, problem: this._recProblem() }, branch: asg && asg.branch || null,
      pending: t || adm ? R.receipts.filter(r => r.status === 'PENDIENTE').length : null, returned: R.receipts.filter(r => r.author_id === me.id && r.status === 'DEVUELTO').length,
      candidates: adm ? (this.db.users || []).filter(u => u.status === 'ACTIVO' && hasPerm(u, 'rec.treasury')).map(u => ({ id: u.id, name: u.full_name, email: u.email })) : null }; },
  async recSetConfig(p) { const me = await this._recMe(); if (!this._comAdmin(me)) throw E('FORBIDDEN', 'solo Administración General configura Recibos digitales');
    const s = this._rec().settings;
    if ('treasurer_id' in p) { const u = p.treasurer_id && this._user(p.treasurer_id); if (p.treasurer_id && !(u && u.status === 'ACTIVO' && hasPerm(u, 'rec.treasury'))) throw E('BAD_TREASURER', 'el usuario elegido tiene que estar ACTIVO y tener el permiso «rec.treasury»'); s.treasurer_id = p.treasurer_id || null; }
    if ('require_signatures' in p) s.require_signatures = !!p.require_signatures; if ('enabled' in p) s.enabled = !!p.enabled;
    this._save(); return this.recConfig(); },
  async recSearch(q, kind) { const me = await this._recMe(); this._recOn(); if (!(hasPerm(me, 'rec.create') || this._recIsT(me) || this._comAdmin(me))) throw E('FORBIDDEN');
    const t = String(q || '').trim().toLowerCase(), d = String(q || '').replace(/\D/g, ''); if (t.length < 2 && d.length < 3) return [];
    if (kind === 'CLIENTE') { this._com(); return (this.db.com.clients || []).filter(c => c.status === 'ACTIVO' && ((d.length >= 3 && String(c.cuit || c.doc_number || '').startsWith(d)) || [c.razon_social,c.nombre,c.erp_id].some(x => String(x || '').toLowerCase().includes(t))))
      .slice(0, 12).map(c => ({ padron: 'CLIENTE', ref: c.erp_id || c.id, nombre: c.razon_social, fantasia:c.nombre, doc: c.cuit || c.doc_number || null, email: c.email || null, detalle: c.localidad || null })); }
    return (this.db.collaborators || this.db.comm_collaborators || []).concat(this._recColabs()).filter(c => c.active !== false && String(c.full_name).toLowerCase().includes(t)).slice(0, 12)
      .map(c => ({ padron: 'COLABORADOR', ref: c.id, nombre: c.full_name, doc: null, email: c.email || null, detalle: [c.branch, c.sector].filter(Boolean).join(' · ') })); },
  _recColabs() {   // padrón de colaboradores de la demo (Comunicaciones), ficticio
    const c = (this.db.comms && (this.db.comms.collaborators || this.db.comms.colabs)) || null; if (Array.isArray(c) && c.length) return [];
    return [{ id: 'col-1', full_name: 'Martín Gómez', email: 'martin.gomez@ejemplo.com', branch: 'Montecaseros', sector: 'Caja' }, { id: 'col-2', full_name: 'Lucía Pérez', email: 'lucia.perez@ejemplo.com', branch: 'Montecaseros', sector: 'Tesorería local' },
      { id: 'col-3', full_name: 'Sofía Herrera', email: null, branch: 'San Juan', sector: 'Ventas' }]; },
  async recUpload(id, f) { await this._recMe(); this._recOn(); const path = 'R/' + id + '/' + f.sha256 + '.' + EXT[f.mime];
    const R = this._rec(), r = R.receipts.find(x => x.id === id); if (r && r.status !== 'DEVUELTO') throw E('FORBIDDEN', 'el recibo ya no admite comprobantes');
    if (!R.files[path]) R.files[path] = f.dataUrl || ('data:' + f.mime + ';base64,'); this._save();
    return { path, sha256: f.sha256, mime: f.mime, size: f.size, nombre: f.name || null }; },
  async recSubmit(id, version, data, firmas, email, branch, opId) {
    const me = await this._recMe();
    // TODO lo asíncrono ANTES de tomar la base: otra consulta de la pestaña (avisos, alarma) puede recargarla mientras se espera
    const hashes = await Promise.all((firmas || []).map(s => sha256(new Blob([String(s && s.png_b64 || '')]))));
    this._com(); this._recOn(); const R = this._rec();   // _com() recarga la base de la demo: se llama UNA vez, antes de tomarla
    if (!hasPerm(me, 'rec.create')) throw E('FORBIDDEN', 'falta el permiso para cargar recibos');
    const prev = R.ops.find(o => o.op_id === opId); if (prev) { if (prev.actor !== me.id || prev.receipt_id !== id) throw E('OP_REUSED'); return { ...prev.result, repeated: true }; }
    const pr = this._recProblem(); if (pr) throw E('REC_TESORERIA_SIN_CONFIGURAR', pr);
    const e = String(email || '').trim().toLowerCase() || null; if (e && !okEmail(e)) throw E('BAD_EMAIL', 'el correo del destinatario no es válido');
    if ((!e || e.endsWith('.invalid'))) throw E('EMAIL_REQUIRED','Ingresá el correo del destinatario');
    const v = validar({...data, recibe:{ nombre:me.full_name, ref:me.id, padron:'USUARIO' }});
    for (const a of v.d.adjuntos) if (a.path !== 'R/' + id + '/' + a.sha256 + '.' + EXT[a.mime] || !R.files[a.path]) throw E('BAD_ATTACHMENT', 'comprobante inválido o no subido');
    let r = R.receipts.find(x => x.id === id), ver;
    if (!r) { if (version != null) throw E('NOT_FOUND'); ver = 1; }
    else { if (r.author_id !== me.id) throw E('FORBIDDEN', 'solo el autor corrige su recibo'); if (r.status !== 'DEVUELTO') throw E('CONFLICT', 'el recibo ' + fmtRec(r.number) + ' está ' + r.status); if (version !== r.version) throw E('CONFLICT', 'el recibo cambió; actualizá la pantalla'); ver = r.version + 1; }
    const roles = new Set(), sigs = [];
    for (const [i, s] of (firmas || []).entries()) { if (!['ENTREGA', 'RECIBE'].includes(s.rol) || roles.has(s.rol)) throw E('BAD_SIGNATURE', 'rol de firma inválido'); if (!txt(s.aclaracion, 120)) throw E('SIGNER_REQUIRED', 'falta la aclaración de la firma');
      if (!/^iVBORw0KGgo/.test(String(s.png_b64 || ''))) throw E('BAD_SIGNATURE', 'la firma tiene que ser una imagen PNG');
      const h = hashes[i]; if (R.signatures.some(x => x.receipt_id === id && x.sha256 === h) || sigs.some(x => x.sha256 === h)) throw E('SIGNATURE_REUSED', 'esa firma ya se usó en otra versión; hay que volver a firmar');
      roles.add(s.rol); sigs.push({ rol: s.rol, aclaracion: txt(s.aclaracion, 120), png_b64: s.png_b64, sha256: h }); }
    const signed = sigs.length === 2; if (R.settings.require_signatures && !signed) throw E('SIGNATURES_REQUIRED', 'faltan las firmas de quien entrega y de quien recibe');
    const asg = ((this.db.com || {}).assignments || {})[me.id], br = String(branch || '').trim().toUpperCase() || (r && r.branch) || (asg && asg.branch) || 'SIN_SUCURSAL', t = ahora();
    const old = r ? R.versions.find(x => x.receipt_id === id && x.version === r.version) : null;
    if (!r) { r = { id, number: ++R.seq, status: 'PENDIENTE', version: 1, author_id: me.id, branch: br, currency: v.currency, total_cents: v.total, data: v.d, email: e, signed, created_at: t, submitted_at: t, updated_at: t, resolved_by: null, resolved_as: null, resolved_at: null, resolution_reason: null, pdf_path: null }; R.receipts.push(r); }
    else Object.assign(r, { version: ver, status: 'PENDIENTE', currency: v.currency, total_cents: v.total, data: v.d, email: e, signed, branch: br, submitted_at: t, updated_at: t, resolved_by: null, resolved_as: null, resolved_at: null, resolution_reason: null });
    sigs.forEach(s => R.signatures.push({ receipt_id: id, version: ver, role: s.rol, signer_name: s.aclaracion, png_b64: s.png_b64, sha256: s.sha256, user_id: me.id, at: t }));
    R.jobs.push({id:'rj-'+(R.jobs.length+1),receipt_id:id,recipient:e,idempotency_key:id+'|PRESENTADO|'+ver,status:'SENT',queued_at:t,sent_at:t,error:null,retry_count:0,demo:'Envío simulado'});
    R.versions.push({ receipt_id: id, version: ver, data: v.d, currency: v.currency, total_cents: v.total, email: e, signed, created_by: me.id, created_at: t });
    this._recEv(r, ver, ver === 1 ? 'ENVIADO' : 'REENVIADO', me.id, { total_cents: v.total, moneda: v.currency, firmas: sigs.length, cambios: old ? recDiff(old.data, v.d, old.email, e) : null });
    const tes = R.settings.treasurer_id, monto = (v.currency === 'USD' ? 'USD ' : 'ARS ') + (v.total / 100).toLocaleString('es-AR', { minimumFractionDigits: 2 });
    this._recNotify(tes, ver === 1 ? 'Nuevo recibo para Tesorería' : 'Recibo corregido para Tesorería', 'Recibo X ' + fmtRec(r.number) + ' · ' + me.full_name + ' · ' + monto + (ver > 1 ? ' · versión ' + ver : ''));
    // alarma con el circuito existente (demo): suena SOLO para el tesorero, sin escalamiento
    const c = this.db.com; c.alarms = c.alarms || []; const ref = 'RECIBO X ' + fmtRec(r.number);
    if (!c.alarms.some(a => a.order_ref === ref && a.status === 'PENDIENTE_ATENCION')) {
      const a = { id: 'alr-' + (c.alarms.length + 1), number: 'ALR-' + String(c.alarms.length + 1).padStart(6, '0'), order_ref: ref, sheet_key: 'RECIBO', request_id: null, receipt_id: r.id, branch: br,
        client_name: v.d.entrega.nombre, client_cuit: null, client_source: 'SOLICITUD_COMERCIAL', reason: ('Recibo X ' + fmtRec(r.number) + ' para Tesorería: ' + monto + ' · ' + v.d.concepto).slice(0, 2000),
        raised_by: me.id, raised_at: t, initial_user: tes, escalate_at: t, escalated_at: t, escalated_to: [], status: 'PENDIENTE_ATENCION', attended_by: null, attended_at: null, op_id: 'REC:' + r.id + ':' + ver, version: 1 };
      c.alarms.push(a); this._alarmEvent(a, 'CREADA', me.id, { origen: 'RECIBO', recibo: fmtRec(r.number), version: ver });
      this._alarmNotify(a, tes, 'COM_ALARMA', 'RECIBO PARA TESORERÍA', 'Recibo X ' + fmtRec(r.number) + ' · tocá para ATENDER', me.id);
    }
    const res = { ok: true, id: r.id, number: r.number, numero: fmtRec(r.number), status: r.status, version: r.version, signed: r.signed };
    R.ops.push({ op_id: opId, receipt_id: id, actor: me.id, result: res, at: t }); this._save(); return res; },
  async recResolve(id, version, action, reason, email, opId) {
    const me = await this._recMe(); this._com(); this._recOn(); const R = this._rec();
    const prev = R.ops.find(o => o.op_id === opId); if (prev) { if (prev.actor !== me.id || prev.receipt_id !== id) throw E('OP_REUSED'); return { ...prev.result, repeated: true }; }
    if (!this._recCanResolve(me)) { const pr = this._recProblem(); if (pr && hasPerm(me, 'rec.treasury')) throw E('REC_TESORERIA_SIN_CONFIGURAR', pr); throw E('FORBIDDEN', 'solo el tesorero configurado o Administración General resuelven recibos'); }
    const como = this._recIsT(me) ? 'TESORERIA' : 'ADMINISTRACION';
    const act = String(action || '').toUpperCase(), why = txt(reason, 500); if (!['APROBAR', 'DEVOLVER', 'RECHAZAR'].includes(act)) throw E('BAD_ACTION');
    if (act !== 'APROBAR' && !why) throw E('REASON_REQUIRED', 'el motivo es obligatorio para ' + act.toLowerCase());
    const e = email == null ? undefined : (String(email).trim().toLowerCase() || null); if (e && !okEmail(e)) throw E('BAD_EMAIL', 'el correo del destinatario no es válido');
    const r = R.receipts.find(x => x.id === id); if (!r) throw E('NOT_FOUND');
    if (r.status !== 'PENDIENTE') throw E('CONFLICT', 'el recibo ' + fmtRec(r.number) + ' ya está ' + r.status + ' (por ' + (r.resolved_by ? this._comName(r.resolved_by) : '—') + ')');
    if (r.version !== version) throw E('CONFLICT', 'llegó una versión nueva del recibo; revisala antes de resolver');
    const to = e === undefined ? r.email : e;
    if (act === 'APROBAR' && (!to || !okEmail(to) || to.endsWith('.invalid'))) throw E('EMAIL_REQUIRED','Ingresá el correo del destinatario');
    if (act === 'APROBAR' && e !== undefined) r.email = e;
    Object.assign(r, { status: act === 'APROBAR' ? 'APROBADO' : act === 'DEVOLVER' ? 'DEVUELTO' : 'RECHAZADO', resolved_by: me.id, resolved_as: como, resolved_at: ahora(), resolution_reason: why, updated_at: ahora() });
    this._recEv(r, r.version, r.status, me.id, { motivo: why, email: r.email, total_cents: r.total_cents, moneda: r.currency, como });
    if (act === 'APROBAR' && r.email && !R.jobs.some(j => j.receipt_id === r.id)) { R.jobs.push({ id: 'rj-' + (R.jobs.length + 1), receipt_id: r.id, recipient: r.email, idempotency_key: r.id + '|APROBADO|' + r.email, status: 'ESPERA_PDF', queued_at: ahora(), sent_at: null, error: null, retry_count: 0 });
      this._recEv(r, r.version, 'CORREO_PENDIENTE_PDF', me.id, { para: r.email }); }
    if (act !== 'APROBAR') this._recNotify(r.author_id, act === 'DEVOLVER' ? 'Recibo devuelto para corregir' : 'Recibo rechazado', 'Recibo X ' + fmtRec(r.number) + (why ? ' · ' + why : '') + ' · ' + me.full_name);
    (this.db.com.alarms || []).filter(a => a.sheet_key === 'RECIBO' && a.order_ref === 'RECIBO X ' + fmtRec(r.number) && a.status === 'PENDIENTE_ATENCION').forEach(a => { a.status = 'CANCELADA'; a.version++; this._alarmEvent(a, 'CANCELADA', me.id, { motivo: 'RECIBO_' + r.status }); });
    const res = { ok: true, id: r.id, numero: fmtRec(r.number), status: r.status, version: r.version, resolved_at: r.resolved_at, resolved_by: me.full_name, resolved_as: como };
    R.ops.push({ op_id: opId, receipt_id: id, actor: me.id, result: res, at: ahora() }); this._save(); return res; },
  async recList(scope, status, q, limit = 30, before = null) {
    const me = await this._recMe(); this._recOn(); const R = this._rec(), sc = String(scope || 'MIS').toUpperCase();
    if (sc === 'TESORERIA' && !this._recCanResolve(me)) throw E('FORBIDDEN'); if (sc === 'TODOS' && !this._comAdmin(me)) throw E('FORBIDDEN');
    const t = String(q || '').trim().toLowerCase();
    return R.receipts.filter(r => (sc !== 'MIS' || r.author_id === me.id) && (!status || r.status === status) && (!before || r.submitted_at < before)
      && (!t || fmtRec(r.number).includes(t) || JSON.stringify(r.data).toLowerCase().includes(t) || String(this._comName(r.author_id)).toLowerCase().includes(t)))
      .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at)).slice(0, Math.max(1, Math.min(limit || 30, 100))).map(r => this._recRow(r, me)); },
  async recRequestReturn(id, version, reason) {
    const me=await this._recMe(); this._recOn();
    const R=this._rec(), r=R.receipts.find(x=>x.id===id);
    if (!r || r.author_id!==me.id || !hasPerm(me,'rec.create')) throw E('FORBIDDEN');
    if (r.version!==version || r.status!=='PENDIENTE') throw E('CONFLICT','Volvé a abrir el recibo.');
    const motivo=txt(reason,500);
    if (!motivo) throw E('REASON_REQUIRED','Indicá qué necesitás corregir.');
    if (R.events.some(x=>x.receipt_id===id && x.version===version && x.kind==='DEVOLUCION_SOLICITADA')) return {ok:true,repeated:true};
    this._recEv(r,version,'DEVOLUCION_SOLICITADA',me.id,{motivo});
    this._recNotify(R.settings.treasurer_id,'Solicitud de devolución de recibo',fmtRec(r.number)+' · '+motivo);
    this._save(); return {ok:true,repeated:false};
  },
  async recDetail(id) {
    const me = await this._recMe(); this._recOn(); const R = this._rec(), r = R.receipts.find(x => x.id === id);
    if (!r || !this._recSee(r, me)) throw E('FORBIDDEN');
    return { ...this._recRow(r, me), data: r.data, email: r.email, resolution_reason: r.resolution_reason, pdf_path: r.pdf_path, author_id: r.author_id,
      versions: R.versions.filter(v => v.receipt_id === id).sort((a, b) => a.version - b.version).map(v => ({ version: v.version, data: v.data, total_cents: v.total_cents, currency: v.currency, email: v.email, signed: v.signed, at: v.created_at })),
      events: R.events.filter(e => e.receipt_id === id).map(e => ({ kind: e.kind, version: e.version, at: e.at, by: e.actor ? this._comName(e.actor) : null, detail: e.detail })),
      firmas: R.signatures.filter(s => s.receipt_id === id && s.version === r.version).map(s => ({ rol: s.role, aclaracion: s.signer_name, version: s.version, at: s.at, png_b64: s.png_b64 })),
      mail: R.jobs.filter(j => j.receipt_id === id).map(j => ({ id: j.id, to: j.recipient, status: j.status, error: j.error, retries: j.retry_count, sent_at: j.sent_at })),
      can: { resolve: r.status === 'PENDIENTE' && this._recCanResolve(me), resubmit: r.status === 'DEVUELTO' && r.author_id === me.id, register_pdf: r.status === 'APROBADO' && !r.pdf_path, retry_mail: this._recIsT(me) || this._comAdmin(me) } }; },
  async recFileUrl(path) { const me = await this._recMe(), R = this._rec(), r = R.receipts.find(x => path.startsWith('R/' + x.id + '/'));
    if (r && !this._recSee(r, me)) throw E('FORBIDDEN'); const u = R.files[path]; if (!u) throw E('NOT_FOUND', 'el archivo no está en este navegador'); return u; },
  async recRegisterPdf(id, blob) {
    const me = await this._recMe();
    const sha = await sha256(blob), path = 'R/' + id + '/pdf/' + sha + '.pdf', durl = blob.size < 900000 ? await new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(blob); }) : 'data:application/pdf;base64,';
    this._recOn(); const R = this._rec(), r = R.receipts.find(x => x.id === id);   // la base se toma DESPUÉS de lo asíncrono
    if (!r || !this._recSee(r, me)) throw E('FORBIDDEN'); if (r.status !== 'APROBADO') throw E('NOT_APPROVED', 'el PDF definitivo se registra solo con el recibo aprobado');
    if (r.pdf_path) return { ok: true, path: r.pdf_path, repeated: true };
    R.files[path] = durl;
    Object.assign(r, { pdf_path: path, pdf_sha256: sha, pdf_at: ahora(), pdf_by: me.id });
    let n = 0; R.jobs.filter(j => j.receipt_id === id && j.status === 'ESPERA_PDF').forEach(j => { n++; const ok = okEmail(j.recipient) && !/\.invalid$/.test(j.recipient);
      Object.assign(j, ok ? { status: 'SENT', sent_at: ahora(), error: null, demo: 'Demo: el envío se simula (no se manda ningún correo)' } : { status: 'SKIPPED', error: 'Dirección inválida: no se envía' }); });
    this._recEv(r, r.version, 'PDF_DEFINITIVO', me.id, { sha256: sha, correos_en_cola: n }); this._save(); return { ok: true, path }; },
  async recMailRetry(jobId) { const me = await this._recMe(); this._recOn(); if (!(this._recIsT(me) || this._comAdmin(me))) throw E('FORBIDDEN');
    const R = this._rec(), j = R.jobs.find(x => x.id === jobId); if (!j || j.status !== 'ERROR') throw E('CONFLICT', 'el correo no está en error');
    Object.assign(j, { status: 'QUEUED', retry_count: 0, error: null }); const r = R.receipts.find(x => x.id === j.receipt_id); this._recEv(r, null, 'CORREO_REINTENTO', me.id, { para: j.recipient }); this._save(); return { ok: true, status: j.status }; }
};
