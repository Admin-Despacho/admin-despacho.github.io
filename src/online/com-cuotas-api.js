// AUTORIZACIONES COMERCIALES · CUOTAS A COBRAR (16/12/2026) · API. En línea: funciones del servidor (20261216000100), que validan TODO.
// Demo: las MISMAS reglas sobre el almacenamiento local (sin envíos reales: el correo del día 7 queda registrado, no se manda).
import { hasPerm } from '../../supabase/functions/_shared/rules.js';
const E = (code, msg) => Object.assign(new Error(code + (msg ? ': ' + msg : '')), { code });
const TZ = 'America/Argentina/Buenos_Aires';
export const arToday = (t = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
export const arHM = (t = new Date()) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t);
const addD = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diff = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const isoDow = s => { const g = new Date(s + 'T12:00:00Z').getUTCDay(); return g === 0 ? 7 : g; };
const r2 = x => Math.round(Number(x) * 100) / 100;
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
export const RECEIPT_EXT = EXT;

export const SupabaseCuotas = {
  comFinBajas(){return this._rpc('com_fin_bajas_lista',{});},
  comFinBaja(p){return this._rpc('com_fin_baja',p);},
  comCuotaAjustes() { return this._rpc('com_cuota_ajustes_lista', {}); },
  comCuotaAjustar(p) { return this._rpc('com_cuota_ajustar', p); },
  comCuotas(scope, from, to) { return this._rpc('com_cuotas', { p_scope: scope, p_from: from, p_to: to }); },
  comCuotaProrroga(id, version, until, reason) { return this._rpc('com_cuota_prorroga', { p_id: id, p_version: version, p_until: until, p_reason: reason }); },
  comCuotaDeshacer(id, version, reason) { return this._rpc('com_cuota_deshacer', { p_id: id, p_version: version, p_reason: reason }); },
  comCuotaSetSettings(p) { return this._rpc('com_cuota_set_settings', { p }); },
  comCuotaReport(from, to, clientId) { return this._rpc('com_cuota_report', { p_from: from, p_to: to, p_client: clientId || null }); },
  // recibo: el archivo va al almacenamiento PRIVADO (ruta por contenido, sin sobrescribir); después el servidor registra el cobro
  async comCuotaCobro(cuota, file, data) {
    const path = 'R/' + cuota.id + '/' + file.sha256 + '.' + EXT[file.mime];
    const { error } = await this.sb.storage.from('com-receipts').upload(path, file.blob, { contentType: file.mime, upsert: false });
    if (error && !/exist|duplicate|409/i.test(String(error.message || error.statusCode || ''))) throw new Error('No se pudo subir el recibo: ' + (error.message || error));
    return this._rpc('com_cuota_cobro', { p_id: cuota.id, p_version: cuota.version, p_path: path, p_sha256: file.sha256, p_size: file.size, p_mime: file.mime,
      p_amount: data.amount, p_paid_on: data.paid_on, p_method: data.method, p_comment: data.comment || null, p_op_id: data.op_id });
  },
  async comCuotaReceiptUrl(path) {   // enlace temporal (5 minutos) al recibo privado; el permiso lo decide la política del almacenamiento
    const { data, error } = await this.sb.storage.from('com-receipts').createSignedUrl(path, 300);
    if (error) throw new Error('No se pudo abrir el recibo: ' + (error.message || error)); return data.signedUrl;
  },
};

export const DemoCuotas = {
  _cq() { this._com(); return this._cqc(); },   // entrada pública: relee la base de la demo
  _cqc() { const c = this.db.com; c.cuotas = c.cuotas || []; c.cuotaEvents = c.cuotaEvents || []; c.cuotaReceipts = c.cuotaReceipts || []; c.cuotaTicks = c.cuotaTicks || {}; c.cuotaMails = c.cuotaMails || [];
    c.settings.cuota = Object.assign({ enabled: false, ring_times: ['09:30', '15:30'], notice_days: 2, mail_day: 7, ring_sunday: false, max_prorroga_days: 7, max_prorrogas: 2, sc_autoclose: true }, c.settings.cuota || {}); return c; },
  _cqEv(i, kind, actor, detail) { this.db.com.cuotaEvents.push({ installment_id: i.id, kind, actor_id: actor || null, detail: detail || null, at: new Date().toISOString() }); },
  _cqSee(i, me) { return !!me && me.status === 'ACTIVO' && (this._comViewer(me) || (i.owner_id === me.id && hasPerm(me, 'com.request'))); },
  _cqAct(i, me) { return !!me && me.status === 'ACTIVO' && (this._comAdmin(me) || (i.owner_id === me.id && hasPerm(me, 'com.request'))); },
  _cqOwner(q) { const U = this.db.users || [], ok = id => U.some(u => u.id === id && u.status === 'ACTIVO' && hasPerm(u, 'com.request'));
    if (ok(q.requested_by)) return q.requested_by;
    const A = this.db.com.assignments || {}; return Object.keys(A).find(id => ok(id) && A[id].channel === q.channel && (q.channel === 'CARTERA' ? A[id].cartera_label === q.cartera_label : A[id].branch === q.branch)) || null; },
  // (= _com_cuotas_create) al APROBAR: el calendario de las condiciones AUTORIZADAS
  _cuotasOnApprove(q, desde) { try { const c = this._cqc(), t = q.final_terms || q.current_terms, s = (t && Array.isArray(t.schedule)) ? t.schedule : [], ow = this._cqOwner(q);
      s.forEach(x => { if (!x.due || !(x.amount > 0) || (desde && x.due < desde) || c.cuotas.some(i => i.request_id === q.id && i.n === x.n)) return;
        const i = { id: 'cq-' + (c.cuotas.length + 1) + '-' + Math.random().toString(36).slice(2, 7), request_id: q.id, n: x.n, of_n: s.length, due: x.due, amount: r2(x.amount), paid: 0, owner_id: ow, status: 'PENDIENTE',
          promised_to: null, prorrogas: 0, notice_at: null, mail7_at: null, rings: 0, last_ring_at: null, closed_at: null, closed_by: null, closed_source: null, sc_confirmed_at: null, version: 1, created_at: new Date().toISOString() };
        c.cuotas.push(i); this._cqEv(i, 'CREADA', null, { solicitud: q.number, vence: x.due, importe: x.amount, responsable: this._comName(ow) }); });
    } catch (e) { (this.db.auditLog = this.db.auditLog || []).push({ action: 'COM_CUOTAS_ERROR', after: { solicitud: q.number, error: String(e.message || e) }, at: new Date().toISOString() }); } },
  // (= _com_cuota_due) la tarea por minuto: el trabajo una sola vez por horario
  _cuotaDue(now = new Date()) { if (!this.db || !this.db.com || !this.db.com.ready) return 0; const c = this._cqc(), s = c.settings.cuota; if (!s.enabled) return 0;
    const d = arToday(now), hm = arHM(now); if (isoDow(d) === 7 && !s.ring_sunday) return 0;
    const k = s.ring_times.filter(x => x <= hm).sort().pop(); if (!k) return 0;
    const sl = d + ' ' + k; if (c.cuotaTicks[sl]) return 0;
    c.cuotaTicks[sl] = { at: new Date().toISOString() }; const r = this._cuotaRun(d, k, k === s.ring_times.slice().sort()[0]); c.cuotaTicks[sl].stats = r; return r.alarmas; },
  _cuotaRun(d, k, primero) { const c = this._cqc(), s = c.settings.cuota, Q = id => c.requests.find(x => x.id === id); let n = { reasignadas: 0, avisos: 0, alarmas: 0, correos: 0, cerradas_saldo_comprobante: 0 };
    const activo = id => (this.db.users || []).some(u => u.id === id && u.status === 'ACTIVO' && hasPerm(u, 'com.request'));
    c.cuotas.filter(i => i.status === 'PENDIENTE' && !activo(i.owner_id)).forEach(i => { const nu = this._cqOwner(Q(i.request_id)); if (nu !== i.owner_id) {
      this._cqEv(i, 'REASIGNADA', null, { antes: this._comName(i.owner_id), ahora: this._comName(nu) || 'Administración (sin comercial activo)' }); i.owner_id = nu; i.version++; n.reasignadas++; } });
    const P = i => i.status === 'PENDIENTE' && i.owner_id;
    if (primero && s.notice_days > 0) { const g = {}; c.cuotas.filter(i => P(i) && !i.notice_at && i.due > d && i.due <= addD(d, s.notice_days)).forEach(i => (g[i.owner_id] = g[i.owner_id] || []).push(i));
      Object.entries(g).forEach(([u, L]) => { (this.db.notifs = this.db.notifs || []).push({ id: 'n-cq-' + Date.now() + '-' + u, user_id: u, type: 'COM_CUOTA_AVISO', title: L.length === 1 ? 'Cuota por vencer' : L.length + ' cuotas por vencer',
        body: L.map(i => Q(i.request_id).client.razon_social + ' · cuota ' + i.n + '/' + i.of_n + ' · vence ' + i.due.slice(8, 10) + '/' + i.due.slice(5, 7)).join('\n'), created_at: new Date().toISOString(), read_at: null });
        L.forEach(i => { i.notice_at = new Date().toISOString(); this._cqEv(i, 'AVISO_PREVIO', null, { a: this._comName(u) }); }); n.avisos++; }); }
    const g = {}; c.cuotas.filter(i => P(i) && i.due <= d && (!i.promised_to || i.promised_to <= d)).forEach(i => (g[i.owner_id] = g[i.owner_id] || []).push(i));
    c.alarms = c.alarms || [];
    Object.entries(g).forEach(([u, L]) => {
      c.alarms.filter(a => a.cuota_slot && a.initial_user === u && a.status === 'PENDIENTE_ATENCION').forEach(a => { a.status = 'CANCELADA'; a.version++; this._alarmEvent(a, 'CANCELADA', null, { motivo: 'REEMPLAZADA_POR_EL_HORARIO_' + k }); });
      L.sort((a, b) => a.due.localeCompare(b.due) || a.n - b.n);
      const items = L.map(i => { const q = Q(i.request_id); return { id: i.id, number: q.number, client: q.client.razon_social, n: i.n, of_n: i.of_n, pending: r2(i.amount - i.paid), due: i.due, atraso: diff(i.due, d), promised_to: i.promised_to }; });
      const clis = [...new Set(items.map(x => x.client))], now = new Date().toISOString();
      const a = { id: 'alr-' + (c.alarms.length + 1), number: 'ALR-' + String(c.alarms.length + 1).padStart(6, '0'), order_ref: 'CUOTAS ' + d.slice(8, 10) + '/' + d.slice(5, 7) + ' ' + k + ' ' + u, sheet_key: 'CUOTAS', request_id: null,
        branch: null, client_name: clis.length === 1 ? clis[0] : clis.length + ' clientes', client_cuit: null, client_source: 'SOLICITUD_COMERCIAL',
        reason: 'Cobro de ' + (items.length === 1 ? '1 cuota' : items.length + ' cuotas') + ' de financiación propia: ' + items.map(x => x.client + ' cuota ' + x.n + '/' + x.of_n + ' ' + x.pending.toLocaleString('es-AR') + (x.atraso ? ' (' + x.atraso + ' días de atraso)' : ' (vence hoy)')).join('; ') + '. Subí el recibo o pedí una prórroga en Cuotas a cobrar.',
        raised_by: u, raised_at: now, initial_user: u, escalate_at: now, escalated_at: now, escalated_to: [], status: 'PENDIENTE_ATENCION', attended_by: null, attended_at: null, op_id: 'CUOTA:' + u + ':' + d + ':' + k, version: 1, cuota_slot: d + ' ' + k, cuota_items: items };
      c.alarms.push(a); this._alarmEvent(a, 'CREADA', null, { origen: 'CUOTAS_A_COBRAR', horario: k, cuotas: items.length, automatica: true });
      this._alarmNotify(a, u, 'COM_ALARMA', 'COBRO DE CUOTA', (items.length === 1 ? '1 cuota para cobrar' : items.length + ' cuotas para cobrar') + ' · ' + a.client_name + ' · tocá para ATENDER', null);
      L.forEach(i => { i.rings++; i.last_ring_at = now; this._cqEv(i, 'TOQUE', null, { horario: k, alarma: a.number }); }); n.alarmas++; });
    if (primero) c.cuotas.filter(i => i.status === 'PENDIENTE' && !i.mail7_at && diff(i.due, d) >= s.mail_day).forEach(i => { const q = Q(i.request_id), seq = c.events.filter(e => e.request_id === q.id).length + 1;
      const det = { cuota: i.n, de: i.of_n, vence: i.due, importe: i.amount, cobrado: i.paid, pendiente: r2(i.amount - i.paid), dias_atraso: diff(i.due, d), prorrogas: i.prorrogas, prometido: i.promised_to, toques: i.rings, comercial: this._comName(i.owner_id) };
      c.events.push({ request_id: q.id, seq, kind: 'CUOTA_ATRASADA', actor_id: null, actor_label: 'Sistema (Cuotas a cobrar)', assigned: q.assigned_approver_id, reason: 'Cuota ' + i.n + '/' + i.of_n + ' vencida el ' + i.due.split('-').reverse().join('/') + ' con ' + det.dias_atraso + ' días de atraso y sin recibo de cobro.', terms_before: null, terms_after: det, at: new Date().toISOString() });
      c.cuotaMails.push({ request: q.number, cuota: i.n + '/' + i.of_n, to: (this.db.users || []).filter(u => u.role === 'ADMIN' && u.status === 'ACTIVO').map(u => u.email), at: new Date().toISOString(), demo: 'sin envío real' });
      i.mail7_at = new Date().toISOString(); this._cqEv(i, 'CORREO_ADMINISTRACION', null, { dias_atraso: det.dias_atraso }); n.correos++; });
    return n; },
  _cqView(i, me) { const c = this.db.com, q = c.requests.find(x => x.id === i.request_id) || { client: {} };
    return { id: i.id, request_id: i.request_id, number: q.number, client: q.client.razon_social, cuit: q.client.cuit, client_id: q.client_id, order_ref: q.order_ref, n: i.n, of_n: i.of_n, due: i.due, amount: i.amount, paid: i.paid,
      pending: r2(i.amount - i.paid), status: i.status, promised_to: i.promised_to, prorrogas: i.prorrogas, rings: i.rings, last_ring_at: i.last_ring_at, notice_at: i.notice_at, mail7_at: i.mail7_at,
      owner: this._comName(i.owner_id), owner_id: i.owner_id, mine: i.owner_id === me.id, closed_at: i.closed_at, closed_by: this._comName(i.closed_by), closed_source: i.closed_source, sc_confirmed_at: i.sc_confirmed_at,
      version: i.version, can_act: this._cqAct(i, me),
      receipts: c.cuotaReceipts.filter(x => x.installment_id === i.id).map(x => ({ id: x.id, path: x.path, mime: x.mime, size: x.size, amount: x.amount, paid_on: x.paid_on, method: x.method, comment: x.comment, by: this._comName(x.uploaded_by), at: x.uploaded_at })),
      events: c.cuotaEvents.filter(e => e.installment_id === i.id && e.kind !== 'TOQUE').map(e => ({ kind: e.kind, by: this._comName(e.actor_id), at: e.at, detail: e.detail })) }; },
  async comCuotas(scope, from, to) { const me = await this._comMe(); this._cq(); if (this._alarmEscalateDue && this._alarmEscalateDue()) this._save(); const c = this._cqc();
    if (scope === 'MIS' && !hasPerm(me, 'com.request')) throw E('FORBIDDEN'); if (scope === 'TODAS' && !this._comViewer(me)) throw E('FORBIDDEN');
    if (!['MIS', 'TODAS'].includes(scope) || !from || !to || to < from) throw E('BAD_RANGE');
    const s = c.settings.cuota;
    return { items: c.cuotas.filter(i => (scope === 'TODAS' || i.owner_id === me.id) && i.status !== 'ANULADA' && ((i.due >= from && i.due <= to) || (i.status === 'PENDIENTE' && i.due < from) || (i.promised_to && i.promised_to >= from && i.promised_to <= to)))
      .sort((a, b) => a.due.localeCompare(b.due) || a.n - b.n).map(i => this._cqView(i, me)), today: arToday(), now: arHM(),
      settings: { enabled: s.enabled, ring_times: s.ring_times, notice_days: s.notice_days, mail_day: s.mail_day, ring_sunday: s.ring_sunday, max_prorroga_days: s.max_prorroga_days, max_prorrogas: s.max_prorrogas, sc_autoclose: s.sc_autoclose },
      can_admin: this._comAdmin(me), can_view_all: this._comViewer(me) }; },
  _cqClose(i, me) { const c = this.db.com, d = arToday();
    c.alarms.filter(a => a.cuota_slot && a.initial_user === i.owner_id && a.status === 'PENDIENTE_ATENCION').forEach(a => {
      if (!(a.cuota_items || []).some(x => { const k = c.cuotas.find(z => z.id === x.id); return k && k.status === 'PENDIENTE' && (!k.promised_to || k.promised_to <= d); })) {
        a.status = 'CANCELADA'; a.version++; this._alarmEvent(a, 'CANCELADA', me.id, { motivo: 'SIN_CUOTAS_PENDIENTES' }); } }); },
  async comCuotaProrroga(id, version, until, reason) { const me = await this._comMe(), c = this._cq(), s = c.settings.cuota, i = c.cuotas.find(x => x.id === id), d = arToday();
    if (!i || !this._cqAct(i, me)) throw E('FORBIDDEN'); if (i.status !== 'PENDIENTE' || i.version !== version) throw E('CONFLICT', 'la cuota cambió (estado ' + i.status + ')');
    if (i.due > d) throw E('NOT_DUE', 'la cuota todavía no venció; la prórroga se pide desde el día del vencimiento');
    if (i.prorrogas >= s.max_prorrogas) throw E('MAX_PRORROGAS', 'ya se usaron las ' + s.max_prorrogas + ' prórrogas permitidas para esta cuota');
    if (!until || until <= d || until > addD(d, s.max_prorroga_days)) throw E('BAD_DATE', 'la prórroga tiene que ser entre mañana y ' + s.max_prorroga_days + ' días');
    if (String(reason || '').trim().length < 5) throw E('REASON_REQUIRED', 'escribí el motivo');
    Object.assign(i, { promised_to: until, prorrogas: i.prorrogas + 1, version: i.version + 1 });
    this._cqEv(i, 'PRORROGA', me.id, { hasta: until, motivo: String(reason).trim().slice(0, 500), numero: i.prorrogas });
    const q = c.requests.find(x => x.id === i.request_id); this._comEvent(q, 'CUOTA_PRORROGA', String(reason).trim().slice(0, 500), null, { cuota: i.n, de: i.of_n, hasta: until }, me);
    this._cqClose(i, me); this._save(); return this._cqView(i, me); },
  async comCuotaCobro(cuota, file, data) { const me = await this._comMe(), c = this._cq(), d = arToday();
    const prev = c.cuotaReceipts.find(x => x.op_id === data.op_id); if (prev) return { ...this._cqView(c.cuotas.find(x => x.id === prev.installment_id), me), repeated: true };
    const i = c.cuotas.find(x => x.id === cuota.id); if (!i || !this._cqAct(i, me)) throw E('FORBIDDEN');
    if (i.status !== 'PENDIENTE' || i.version !== cuota.version) throw E('CONFLICT', 'la cuota cambió (estado ' + i.status + ')');
    if (!file || !EXT[file.mime] || !/^[0-9a-f]{64}$/.test(file.sha256 || '')) throw E('BAD_RECEIPT', 'subí la foto o el PDF del recibo');
    if (!(file.size > 0) || file.size > 3145728) throw E('BAD_RECEIPT', 'el recibo supera 3 MB');
    const amt = r2(data.amount); if (!(amt > 0) || amt > r2(i.amount - i.paid) + 0.004) throw E('BAD_AMOUNT', 'el importe tiene que ser mayor a cero y no superar el saldo de la cuota');
    if (!data.paid_on || data.paid_on > d || data.paid_on < addD(i.due, -60)) throw E('BAD_DATE', 'fecha de cobro inválida');
    const path = 'R/' + i.id + '/' + file.sha256 + '.' + EXT[file.mime];
    c.cuotaReceipts.push({ id: 'rc-' + (c.cuotaReceipts.length + 1), installment_id: i.id, path, sha256: file.sha256, size: file.size, mime: file.mime, amount: amt, paid_on: data.paid_on, method: String(data.method || 'OTRO').toUpperCase(),
      comment: String(data.comment || '').trim().slice(0, 500) || null, uploaded_by: me.id, uploaded_at: new Date().toISOString(), op_id: data.op_id, data_url: file.dataUrl && file.dataUrl.length < 450000 ? file.dataUrl : null });
    const total = i.paid + amt >= i.amount - 0.004;
    Object.assign(i, { paid: Math.min(i.amount, r2(i.paid + amt)), version: i.version + 1 }, total ? { status: 'COBRADA', closed_at: new Date().toISOString(), closed_by: me.id, closed_source: 'RECIBO' } : {});
    this._cqEv(i, total ? 'COBRADA' : 'PAGO_PARCIAL', me.id, { importe: amt, fecha: data.paid_on, medio: String(data.method || 'OTRO').toUpperCase(), saldo: r2(i.amount - i.paid) });
    const q = c.requests.find(x => x.id === i.request_id);
    this._comEvent(q, total ? 'CUOTA_COBRADA' : 'CUOTA_PAGO_PARCIAL', String(data.comment || '').trim().slice(0, 500) || null, null, { cuota: i.n, de: i.of_n, importe: amt, fecha: data.paid_on, medio: String(data.method || 'OTRO').toUpperCase(), saldo: r2(i.amount - i.paid) }, me);
    if (total) this._cqClose(i, me); this._save(); return this._cqView(i, me); },
  async comCuotaReceiptUrl(path) { const me = await this._comMe(), c = this._cq(), x = c.cuotaReceipts.find(r => r.path === path), i = x && c.cuotas.find(z => z.id === x.installment_id);
    if (!x || !this._cqSee(i, me)) throw E('FORBIDDEN');
    const blob = x.data_url ? await (await fetch(x.data_url)).blob() : new Blob(['Recibo de la demo (' + x.mime + ', ' + x.size + ' bytes). En la app real se abre el archivo subido.'], { type: 'text/plain;charset=utf-8' });
    return URL.createObjectURL(blob); },   // el navegador no abre direcciones «data:» en otra pestaña
  async comCuotaDeshacer(id, version, reason) { const me = await this._comMe(), c = this._cq(), i = c.cuotas.find(x => x.id === id); if (!this._comAdmin(me)) throw E('FORBIDDEN', 'solo Administración');
    if (String(reason || '').trim().length < 5) throw E('REASON_REQUIRED', 'escribí el motivo'); if (!i) throw E('NOT_FOUND');
    if (i.status !== 'COBRADA' || i.version !== version) throw E('CONFLICT', 'la cuota cambió (estado ' + i.status + ')');
    Object.assign(i, { status: 'PENDIENTE', paid: 0, closed_at: null, closed_by: null, closed_source: null, sc_confirmed_at: null, mail7_at: null, version: i.version + 1 });
    this._cqEv(i, 'COBRO_DESHECHO', me.id, { motivo: String(reason).trim() }); this._save(); return this._cqView(i, me); },
  async comCuotaSetSettings(p) { const me = await this._comMe(), c = this._cq(); if (!this._comAdmin(me)) throw E('FORBIDDEN', 'solo Administración'); const s = c.settings.cuota, before = { ...s };
    if (p.ring_times) { const t = [...new Set(p.ring_times)].sort(); if (!t.length || t.length > 4 || t.some(x => !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(x))) throw E('BAD_TIMES', 'entre 1 y 4 horarios HH:MM'); s.ring_times = t; }
    const num = (k, lo, hi) => { if (p[k] != null) { const v = Number(p[k]); if (!Number.isInteger(v) || v < lo || v > hi) throw E('BAD_VALUE', k); s[k] = v; } };
    num('notice_days', 0, 7); num('mail_day', 1, 60); num('max_prorroga_days', 1, 30); num('max_prorrogas', 0, 10);
    ['enabled', 'ring_sunday', 'sc_autoclose'].forEach(k => { if (p[k] != null) s[k] = !!p[k]; });
    (this.db.auditLog = this.db.auditLog || []).push({ actor_id: me.id, action: 'COM_CUOTAS_CONFIG', before, after: p, at: new Date().toISOString() }); this._save();
    const r = await this.comCuotas('TODAS', arToday(), arToday()); delete r.items; return r; },
  async comCuotaReport(from, to, clientId) { const me = await this._comMe(), c = this._cq(), todas = this._comViewer(me), d = arToday();
    if (!(todas || hasPerm(me, 'com.request'))) throw E('FORBIDDEN'); if (!from || !to || to < from) throw E('BAD_RANGE');
    const hasta = to < d ? to : d;
    const X = c.cuotas.filter(i => i.status !== 'ANULADA' && i.due >= from && i.due <= hasta && (todas || i.owner_id === me.id)).map(i => { const q = c.requests.find(z => z.id === i.request_id);
      const rec = c.cuotaReceipts.filter(x => x.installment_id === i.id).map(x => x.paid_on).sort().pop(), pago = rec || (i.closed_at ? arToday(new Date(i.closed_at)) : null);
      const pr = c.cuotaEvents.filter(e => e.installment_id === i.id && e.kind === 'PRORROGA');
      return { ...i, client_id: q.client_id, cli: q.client.razon_social, cuit: q.client.cuit, number: q.number, pago, npr: pr.length, npr_ok: pr.filter(e => i.status === 'COBRADA' && pago && pago <= e.detail.hasta).length,
        atraso: i.status === 'COBRADA' ? Math.max(0, diff(i.due, pago || i.due)) : diff(i.due, d) }; }).filter(x => !clientId || x.client_id === clientId);
    const avg = L => L.length ? Math.round(L.reduce((s, x) => s + x, 0) / L.length * 10) / 10 : null;
    const agg = L => ({ cuotas: L.length, a_termino: L.filter(x => x.status === 'COBRADA' && x.pago <= x.due).length, atraso_promedio: avg(L.filter(x => x.status === 'COBRADA' && x.pago > x.due).map(x => x.atraso)),
      prorrogas: L.reduce((s, x) => s + x.npr, 0), prorrogas_cumplidas: L.reduce((s, x) => s + x.npr_ok, 0), pendientes: L.filter(x => x.status === 'PENDIENTE').length,
      importe_pendiente: r2(L.filter(x => x.status === 'PENDIENTE').reduce((s, x) => s + x.amount - x.paid, 0)) });
    const G = {}; X.forEach(x => (G[x.client_id] = G[x.client_id] || []).push(x));
    return { totales: { ...agg(X), importe: r2(X.reduce((s, x) => s + x.amount, 0)) },
      clientes: Object.values(G).map(L => ({ client_id: L[0].client_id, cliente: L[0].cli, cuit: L[0].cuit, ...agg(L), ultimo_pago: L.filter(x => x.status === 'COBRADA').map(x => x.pago).sort().pop() || null,
        atrasos: L.slice().sort((a, b) => a.due.localeCompare(b.due)).map(x => x.atraso) })).sort((a, b) => b.pendientes - a.pendientes || a.cliente.localeCompare(b.cliente)),
      movimientos: clientId ? X.flatMap(x => c.cuotaEvents.filter(e => e.installment_id === x.id && e.kind !== 'TOQUE').map(e => ({ at: e.at, kind: e.kind, by: this._comName(e.actor_id), detail: e.detail, cuota: x.n + '/' + x.of_n, number: x.number })))
        .sort((a, b) => b.at.localeCompare(a.at)) : null }; },
};
