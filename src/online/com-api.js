// AUTORIZACIONES COMERCIALES · API. En línea: funciones del servidor (validan TODO). Demo: las MISMAS reglas sobre el almacenamiento local.
import { hasPerm } from '../../supabase/functions/_shared/rules.js';
import { computeSchedule, arDate, addDays as schedAddDays } from './com-schedule.js';
import { estadoPre, estadoV2, soloDigitos, cuitAprobado, MOTIVO as PA_MOTIVO } from './echeq-preaprob.js';

export const SupabaseCom = {
  comMailSettings() { return this._rpc('com_mail_settings_get', {}); },
  comSetMailCopies(copies) { return this._rpc('com_mail_settings_set', { p_copies: copies }); },
  comMailCopyAuthorize(addresses, scope, confirm) { return this._rpc('com_mail_copy_authorize', { p_addresses: addresses, p_scope: scope, p_confirm: confirm }); },
  comMailCopyRevoke(addresses) { return this._rpc('com_mail_copy_revoke', { p_addresses: addresses }); },
  comMailIncidentResolve(id, action, confirm, note) { return this._rpc('com_mail_incident_resolve', { p_incident: id, p_action: action, p_confirm: confirm, p_note: note }); },
  comSetUsd(p_rate) { return this._rpc('com_set_usd_ars',{p_rate}); },
  comConfig() { return this._rpc('com_config', {}); },
  // 15/12: horarios y reemplazos de aprobadores · cupo mensual de financiación propia (beta)
  comHoursList() { return this._rpc('com_hours_list', {}); },
  comHoursSet(user, h, substitute) { return this._rpc('com_hours_set', { p_user: user, p_lv_in: h.lv_in || '', p_lv_out: h.lv_out || '', p_sa_in: h.sa_in || '', p_sa_out: h.sa_out || '', p_substitute: substitute || null }); },
  comHoursSetEnabled(on) { return this._rpc('com_hours_set_enabled', { p_on: !!on }); },
  comFinQuotaStatus() { return this._rpc('com_fin_quota_status', {}); },
  comFinQuotaSet(month, sales, pct, note) { return this._rpc('com_fin_quota_set', { p_month: month, p_sales: sales, p_pct: pct, p_note: note || null }); },
  comFinQuotaSetEnabled(on) { return this._rpc('com_fin_quota_set_enabled', { p_on: !!on }); },
  comOrderAlerts(orders, cuits) { return this._rpc('com_order_alerts', { p_orders: orders, p_cuits: cuits }); },   // «CONSULTAR APROBACIÓN» (solo lectura)
  // ALARMA URGENTE (servidor: emisión, escalamiento a 3 min por pg_cron, atender, historial inmutable)
  comAlarmRaise(order, sheet, client, cuit, reason, opId) { return this._rpc('com_alarm_raise', { p_order_ref: order, p_sheet_key: sheet, p_client_name: client, p_client_cuit: cuit, p_reason: reason, p_op_id: opId }); },
  // alarma urgente DESDE LA SOLICITUD (001300): identificador real de la autorización; el servidor obtiene sus datos
  comAlarmRaiseRequest(requestId, reason, opId) { return this._rpc('com_alarm_raise_request', { p_request: requestId, p_reason: reason, p_op_id: opId }); },
  comRequestAlarm(requestId) { return this._rpc('com_request_alarm', { p_request: requestId }); },
  comAlarmRequestDetail(alarmId) { return this._rpc('com_alarm_request_detail', { p_alarm: alarmId }); },
  comAlarmAttend(id, version) { return this._rpc('com_alarm_attend', { p_id: id, p_version: version }); },
  comMyAlarms() { return this._rpc('com_my_alarms', {}); },
  comAlarmHistory(from, to) { return this._rpc('com_alarm_history', { p_from: from, p_to: to }); },
  comSetAlarmSettings(p) { return this._rpc('com_set_alarm_settings', { p }); },
  comAlarmSettings() { return this._rpc('com_alarm_settings', {}); },   // configuración GUARDADA + efectiva + problemas (B-AL-03)
  comAlarmByNotification(nid) { return this._rpc('com_alarm_by_notification', { p_notification: nid }); },   // enlace directo del push (B-AL-02)
  // V4 · historial completo por vendedor (paginación por cursor en el servidor) y escala de alarmas / push por dispositivo
  comHistory(scope, filters, cursor, limit) { return this._rpc('com_history', { p_scope: scope, p_filters: filters || {}, p_cursor: cursor || null, p_limit: limit || 25 }); },
  comRequestDetail(id) { return this._rpc('com_request_detail', { p_id: id }); },
  comMyAlarmsPage(limit) { return this._rpc('com_my_alarms_page', { p_limit: limit || 20 }); },
  comAlarmHistoryPage(from, to, cursor, limit) { return this._rpc('com_alarm_history_page', { p_from: from || null, p_to: to || null, p_cursor: cursor || null, p_limit: limit || 25 }); },
  comAlarmPushStatus() { return this._rpc('com_alarm_push_status', {}); },
  comMyPushDevices() { return this._rpc('com_my_push_devices', {}); },
  comSetKpiMode(mode, autorizacion) { return this._rpc('com_set_kpi_mode', { p_mode: mode, p_autorizacion: autorizacion || null }); },   // N-V4-03: reactivar exige la autorización de Dirección General
  async comUploadSource(path, blob, type) {   // almacenamiento PRIVADO: subida sin sobrescribir; si ya existe (mismo contenido) no es error
    const { error } = await this.sb.storage.from('com-sources').upload(path, blob, { contentType: type || 'application/octet-stream', upsert: false });
    if (error && !/exist|duplicate|409/i.test(String(error.message || error.statusCode || ''))) throw new Error(error.message || 'No se pudo respaldar el original');
    return { path };
  },
  comRegisterSource(kind, sha, size, name, type, path) { return this._rpc('com_register_source_file', { p_kind: kind, p_sha256: sha, p_size: size, p_name: name, p_mime: type, p_path: path }); },
  comExcAdminApprove(id,version,terms){return this._rpc('com_exc_admin_approve',{p_id:id,p_version:version,p_expected:terms});},
  comClienteFicha(id) { return this._rpc('com_cliente_ficha', { p_client:id }); },
  comSearchClients(q, limit = 12) { return this._rpc('com_search_clients', { p_q: q, p_limit: limit }); },
  comKpi(clientId) { return this._rpc('com_kpi_for_client', { p_client: clientId }); },
  comClientFinance(clientId) { return this._rpc('com_client_finance', { p_client: clientId }); },
  comCreate(kind, clientId, orderRef, terms, notes, opId) { return this._rpc('com_create_request', { p_kind: kind, p_client: clientId, p_order_ref: orderRef, p_terms: terms, p_notes: notes, p_op_id: opId }); },
  comDecide(id, version, decision, terms, reason) { return this._rpc('com_decide', { p_id: id, p_version: version, p_decision: decision, p_terms: terms, p_reason: reason }); },
  comRespond(id, version, accept, comment) { return this._rpc('com_respond', { p_id: id, p_version: version, p_accept: accept, p_comment: comment }); },
  comList(scope, status = null, limit = 30, offset = 0) { return this._rpc('com_list', { p_scope: scope, p_status: status, p_limit: limit, p_offset: offset }); },
  comTrack(q, openOnly = false, limit = 20, offset = 0) { return this._rpc('com_track', { p_q: q, p_open_only: openOnly, p_limit: limit, p_offset: offset }); },
  comNotifications() { return this._rpc('com_my_notifications', {}); },
  comSetSettings(p) { return this._rpc('com_set_settings', { p }); },
  comSetRouting(key, userId) { return this._rpc('com_set_routing', { p_channel_key: key, p_approver: userId }); },
  comSetAssignment(userId, channel, branch, cartera) { return this._rpc('com_set_assignment', { p_user: userId, p_channel: channel, p_branch: branch, p_cartera: cartera }); },
  comSetCompType(prefix, cls) { return this._rpc('com_set_comp_type', { p_prefix: prefix, p_class: cls }); },
  comSourcesStatus() { return this._rpc('com_sources_status', {}); },
  comReport(from, to) { return this._rpc('com_report', { p_from: from, p_to: to }); },
  comImportClients(fileName, sha, rows) { return this._rpc('com_import_clients', { p_file_name: fileName, p_sha256: sha, p_rows: rows }); },
  // PRE-APROBACIONES E-CHEQ: UNA consulta por pantalla/búsqueda; el estado lo calcula el servidor al consultar
  comEcheqList(q, filter, offset, limit) { return this._rpc('com_echeq_list', { p_q: q || '', p_filter: filter || 'TODOS', p_offset: offset || 0, p_limit: limit || 25 }); },
  comEcheqStatus(clientId) { return this._rpc('com_echeq_status', { p_client: clientId }); },
  comEcheqImport(fileName, sha, rows, meta, confirm) { return this._rpc('com_echeq_import', { p_file_name: fileName, p_sha256: sha, p_rows: rows, p_meta: meta || {}, p_confirm: !!confirm }); },
  comEcheqSuspend(clientId, suspend, reason) { return this._rpc('com_echeq_suspend', { p_client: clientId, p_suspend: !!suspend, p_reason: reason || null }); },
  comEcheqClient(clientId) { return this._rpc('com_echeq_client', { p_client: clientId }); },
  comEcheqPending() { return this._rpc('com_echeq_pending', {}); },
  comEcheqAssign(name, clientId) { return this._rpc('com_echeq_assign', { p_name: name, p_client: clientId }); },
  comEcheqHistory(offset, limit) { return this._rpc('com_echeq_history', { p_offset: offset || 0, p_limit: limit || 25 }); },
  comEcheqUse(clientId, orderRef, terms, opId) { return this._rpc('com_echeq_use', { p_client: clientId, p_order_ref: orderRef, p_terms: terms, p_op_id: opId }); },
  // V2: ficha (solo al desplegarla), margen global y CUIT emisores aprobados (Administración)
  comEcheqDetail(clientId) { return this._rpc('com_echeq_detail', { p_client: clientId }); },
  comEcheqSetMargin(pct) { return this._rpc('com_echeq_set_margin', { p_pct: pct }); },
  comEcheqLink(clientId, otherCode, link, note) { return this._rpc('com_echeq_link', { p_client: clientId, p_other_code: otherCode, p_link: !!link, p_note: note || null }); },
  comEcheqIssuerSet(clientId, cuit, approve, note) { return this._rpc('com_echeq_issuer_set', { p_client: clientId, p_cuit: cuit, p_approve: !!approve, p_note: note || null }); },
  comApprovers() { return this._rpc('com_approvers', {}); },
  comDispatchStats(from, to) { return this._rpc('com_dispatch_stats', { p_from: from, p_to: to }); },
  // REVISIÓN COMERCIAL previa a Administración (15/12) · todo se valida en el servidor
  comReviewConfig() { return this._rpc('com_review_config', {}); },
  comReviewSetConfig(p) { return this._rpc('com_review_set_config', { p }); },
  comReviewDecide(id, version, decision, reason) { return this._rpc('com_review_decide', { p_id: id, p_version: version, p_decision: decision, p_reason: reason || null }); },
  comReviewResubmit(id, version, terms, notes, comment) { return this._rpc('com_review_resubmit', { p_id: id, p_version: version, p_terms: terms, p_notes: notes || null, p_comment: comment || null }); },
  comReviewTakeover(id, version, reason) { return this._rpc('com_review_takeover', { p_id: id, p_version: version, p_reason: reason }); },
  comInbox(filter, limit = 30, offset = 0) { return this._rpc('com_inbox', { p_filter: filter, p_limit: limit, p_offset: offset }); }
};

// ============================== DEMO (mismas reglas que el servidor) ==============================
const E = (code, msg) => Object.assign(new Error(code + (msg ? ': ' + msg : '')), { code });
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const digits = s => String(s || '').replace(/\D/g, '');
function cuitOk(c) { if (!/^\d{11}$/.test(c)) return false; const w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; let t = 0; for (let i = 0; i < 10; i++) t += +c[i] * w[i]; const r = 11 - (t % 11); return r !== 10 && (r === 11 ? 0 : r) === +c[10]; }
const TZ = 'America/Argentina/Mendoza';
const ymd = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const monthStart = iso => iso.slice(0, 7) + '-01';
const addMonths = (m, n) => { const d = new Date(m + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7) + '-01'; };
const lastDay = m => addDays(addMonths(m, 1), -1);
const r2 = n => Math.round(n * 100) / 100;
const LABEL = { CUIT: 'CUIT', CUIL: 'CUIL', DNI: 'DNI' };
// clientes de la DEMO (ficticios): incluye ejemplos de revisión (CUIT duplicado, DNI genérico)
const DEMO_CLIENTS = [
  ['101', 'TECNOLOGIA DEL NORTE S.A.', 'Tecno Norte', 'CUIT', '30500010912', 'Ciudad de Mendoza'], ['102', 'TECNOCASA SRL', null, 'CUIT', '30707865888', 'Godoy Cruz'],
  ['103', 'CARIBE S A', null, 'CUIT', '30707865888', 'Guaymallén'], ['104', 'PEREZ JUAN', null, 'DNI', '30111222', 'Las Heras'],
  ['105', 'CONSUMIDOR FINAL - MONTECASEROS', null, 'DNI', '99999999', 'Ciudad de Mendoza'], ['106', 'COMERCIAL CUYO S.R.L.', 'Cuyo Repuestos', 'CUIT', '30717780406', 'Maipú'],
  ['107', 'ELECTRO ANDINO S.A.', null, 'CUIT', '30715531319', 'San Juan'], ['108', 'DISTRIBUIDORA CUYO S.R.L.', null, 'CUIT', '30717102742', 'San Juan'],
  ['109', 'TECNICA INTEGRAL SAS', 'Técnica Integral', 'CUIT', '30717322637', 'Luján de Cuyo'], ['110', 'GOMEZ ANA', null, 'DNI', '28777666', 'Rivadavia']];

const arDay = iso => new Date(Date.parse(iso) - 3 * 3600e3).toISOString().slice(0, 10);   // N-V4-05: America/Argentina/Mendoza (UTC−3, sin cambio de horario)
export const DemoCom = {
  async comMailSettings() { const me=await this._comMe();if(!this._comAdmin(me))throw E('FORBIDDEN');const c=this._com();c.mailAuth=c.mailAuth||{};return {copies:(c.mailCopies||[]).slice(),author_always:true,history:[],simulated:true,recipients:(c.mailCopies||[]).map(a=>({address:a,status:c.mailAuth[a]||'PENDIENTE_RATIFICACION'})),authorization_log:[]}; },
  async comMailCopyAuthorize(addresses, scope, confirm) { const me=await this._comMe();if(!this._comAdmin(me))throw E('FORBIDDEN');if(confirm!==true||scope!=='DETALLE_COMERCIAL_COMPLETO_CC_VISIBLE')throw E('AUTHORIZATION_CONFIRMATION_REQUIRED');const c=this._com();const list=[...new Set((addresses||[]).map(x=>String(x).trim().toLowerCase()))];if(!list.length||list.some(x=>!/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(x)))throw E('INVALID_EMAIL_LIST');c.mailCopies=[...new Set([...(c.mailCopies||[]),...list])];if(c.mailCopies.length>20)throw E('INVALID_EMAIL_LIST');c.mailAuth=c.mailAuth||{};list.forEach(a=>c.mailAuth[a]='AUTORIZADA');this._save();return this.comMailSettings(); },
  async comMailIncidentResolve() { throw E('NOT_FOUND'); },   // demo: sin incidencias (no hay servidor de correo)
  async comMailCopyRevoke(addresses) { const me=await this._comMe();if(!this._comAdmin(me))throw E('FORBIDDEN');const c=this._com();const set=new Set((addresses||[]).map(x=>String(x).trim().toLowerCase()));c.mailCopies=(c.mailCopies||[]).filter(a=>!set.has(a));this._save();return this.comMailSettings(); },
  async comSetMailCopies(copies) { const me=await this._comMe();if(!this._comAdmin(me))throw E('FORBIDDEN');const list=[...new Set((copies||[]).map(x=>String(x).trim().toLowerCase()).filter(Boolean))];if(list.length>20||list.some(x=>!/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(x)))throw E('INVALID_EMAIL_LIST');this._com().mailCopies=list;this._save();return this.comMailSettings(); },

  _com() {
    this._refresh();
    const c = this.db.com = this.db.com || {};
    if (!c.ready) {
      Object.assign(c, { ready: true, seq: 0, settings: { kpi_mode: 'DESHABILITADO', kpi_months: 3, floor_pct: 125, ceiling_pct: 150, fin_max_days: 30, cheq_max_days: 30, coverage_gap_days: 4, kpi_partial_rule: 'NO_CALCULAR', kpi_source_verified: false, email_enabled: false, cuota_rule: 'POR_CONFIRMAR', source_backup_enabled: false, source_max_mb: 15 },
        routing: { 'SUCURSAL:MONTECASEROS': 'u-wilfredo', 'SUCURSAL:SAN_JUAN': 'u-wilfredo', CARTERA: 'u-franco' },
        assignments: { 'u-com-mc': { channel: 'SUCURSAL', branch: 'MONTECASEROS' }, 'u-com-sj': { channel: 'SUCURSAL', branch: 'SAN_JUAN' }, 'u-com-hernan': { channel: 'CARTERA', cartera_label: 'Hernán' }, 'u-com-maxi': { channel: 'SUCURSAL', branch: 'MONTECASEROS' }, 'u-com-encargado': { channel: 'SUCURSAL', branch: 'MONTECASEROS' } },
        compTypes: { FAC: 'VENTA', NDP: 'VENTA', NOC: 'NOTA_CREDITO', NCR: 'NOTA_CREDITO', REC: 'PAGO', RBO: 'PAGO', ANU: 'ANULACION' },
        clients: [], imports: [], requests: [], events: [], notifs: [], emails: [], ingests: [], docs: {}, cc: [], issues: [] });
      DEMO_CLIENTS.forEach(([erp, rs, nf, t, n, loc]) => c.clients.push(this._comClientRow(erp, rs, nf, t, n, loc)));
      this._comReviews(); this._comSeedHistory(c); this._save();
    }
    return c;
  },
  _comClientRow(erp, rs, nf, t, n, loc) {
    const d = digits(n), type = !d ? 'SIN_DOC' : ['CUIT', 'CUIL', 'DNI'].includes(t) ? t : 'OTRO', valid = type === 'DNI' ? /^\d{7,8}$/.test(d) && !/^(\d)\1{6,7}$/.test(d) : ['CUIT', 'CUIL'].includes(type) && cuitOk(d);
    return { id: 'cli-' + erp, erp_id: erp, razon_social: rs, nombre: nf, doc_type: type, doc_number: d || null, doc_valid: valid, cuit: ['CUIT', 'CUIL'].includes(type) && valid ? d : null, localidad: loc, status: 'ACTIVO', review_reasons: [], search: norm([rs, nf, d].filter(Boolean).join(' ')) };
  },
  _comReviews() {
    const c = this.db.com;
    c.clients.forEach(x => {
      const rs = [x.cuit && c.clients.filter(y => y.cuit === x.cuit).length > 1 ? 'CUIT DUPLICADO EN EL PADRÓN' : null, x.doc_type === 'DNI' && /^(\d)\1{6,7}$/.test(x.doc_number || '') ? 'DOCUMENTO GENÉRICO (p. ej. 99999999)' : null,
        x.doc_type === 'DNI' && x.doc_number && !/^\d{7,8}$/.test(x.doc_number) ? 'DNI CON FORMATO INVÁLIDO' : null, ['CUIT', 'CUIL'].includes(x.doc_type) && !x.doc_valid ? x.doc_type + ' INVÁLIDO' : null, x.doc_type === 'SIN_DOC' ? 'SIN DOCUMENTO' : null].filter(Boolean);
      x.review_reasons = rs; x.status = rs.length ? 'REVISION' : 'ACTIVO';
    });
  },
  // historial de DEMOSTRACIÓN generado como si Depósito hubiera cargado «Saldo comprobante» cada 3 días (mismo algoritmo que el servidor)
  _comSeedHistory(c) {
    const today = ymd(new Date()), m1 = addMonths(monthStart(today), -1), m0 = addMonths(m1, -2);
    const docs = [['30500010912', 'FAC A 0001-00000101', addDays(m0, 5), 1500000], ['30500010912', 'FAC A 0001-00000102', addDays(addMonths(m0, 1), 8), 2000000],
      ['30500010912', 'FAC A 0001-00000103', addDays(m1, 3), 2000000], ['30500010912', 'NDP 0001-00000104', addDays(m1, 12), 700000], ['30500010912', 'NOC A 0001-00000005', addDays(m1, 20), -200000],
      ['30717780406', 'FAC B 0002-00000011', addDays(m0, 9), 900000], ['30717780406', 'FAC B 0002-00000012', addDays(addMonths(m0, 1), 9), 1100000], ['30717780406', 'FAC B 0002-00000013', addDays(m1, 9), 1300000],
      ['30715531319', 'FAC A 0003-00000021', addDays(m1, 4), 600000]];
    for (let d = addDays(m0, -2), n = 1; d <= today; d = addDays(d, 3), n++) {
      const rows = docs.filter(x => x[2] <= d).map(([cuit, comp, dd, m]) => ({ c: (c.clients.find(k => k.cuit === cuit) || {}).razon_social || '', cuit, comp, d: dd, m, s: m > 0 ? m : 0 }));
      this._comIngestRows('SC', { hash: 'demo-sc-' + n, file_name: 'Saldo comprobante ' + d + '.xlsx', loaded_at: d + 'T09:00:00Z', batch: 1, batches: 1 }, rows, d + 'T12:00:00Z');
    }
    this._comIngestRows('CC', { hash: 'demo-cc-1', file_name: 'Saldo cuenta corriente ' + today + '.xlsx', loaded_at: today + 'T09:00:00Z', batch: 1, batches: 1 },
      [{ c: 'TECNOLOGIA DEL NORTE S.A.', cuit: '30500010912', saldo: 1250000 }, { c: 'COMERCIAL CUYO S.R.L.', cuit: '30717780406', saldo: 300000 }], today + 'T12:00:00Z');
  },
  async _comMe() { const me = await this.me(); if (!me || me.status !== 'ACTIVO') throw E('FORBIDDEN'); this._sessUser = me.id; return me; },
  // ===== 15/12 · HORARIOS Y REEMPLAZOS DE APROBADORES (= servidor 20261215000100) =====
  _arNow(t) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
    return { ymd: p.year + '-' + p.month + '-' + p.day, min: Number(p.hour) * 60 + Number(p.minute), dow: { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[p.weekday] }; },
  _hm2m(x) { if (!x) return null; const [h, m] = String(x).split(':').map(Number); return h * 60 + m; },
  _hoursDay(u, t) { const h = (this.db.com.hours || {})[u]; if (!h) return null; const a = this._arNow(t); return a.dow === 7 ? [null, null] : a.dow === 6 ? [this._hm2m(h.sa_in), this._hm2m(h.sa_out)] : [this._hm2m(h.lv_in), this._hm2m(h.lv_out)]; },
  _hoursIn(u, t) { const d = this._hoursDay(u, t); if (!d) return null; const m = this._arNow(t).min; return d[0] != null && m >= d[0] && m < d[1]; },
  _hoursOk(u) { return !!u && (this.db.users || []).some(x => x.id === u && x.status === 'ACTIVO' && hasPerm(x, 'com.approve')); },
  _hoursCapable(u) { const x = (this.db.users || []).find(y => y.id === u); return !!x && ['ACTIVO', 'INVITACION_PENDIENTE'].includes(x.status) && hasPerm({ ...x, status: 'ACTIVO' }, 'com.approve'); },
  _hoursWhy(u) { const x = (this.db.users || []).find(y => y.id === u); return !x ? 'usuario inexistente' : x.status !== 'ACTIVO' ? 'cuenta ' + x.status + ' (todavía no habilitada)' : !hasPerm(x, 'com.approve') ? 'sin permiso efectivo para aprobar' : null; },
  _hoursPick(tit, t) { const c = this.db.com, h = (c.hours || {})[tit];
    if ((c.settings || {}).hours_enabled === false || !h || this._hoursIn(tit, t) !== false || !this._hoursOk(h.substitute) || this._hoursIn(h.substitute, t) !== true) return { approver: tit };
    const d = this._hoursDay(tit, t), a = this._arNow(t), hh = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'), antes = d[0] != null && a.min < d[0];
    return { approver: h.substitute, titular: tit, return_at: antes ? new Date(new Date(a.ymd + 'T' + hh(d[0]) + ':00-03:00')).toISOString() : null,
      motivo: 'Reemplazo de ' + String(this._comName(tit)).split(' — ')[0] + ' fuera de horario' + (antes ? ' (ingresa ' + hh(d[0]) + '; si sigue pendiente vuelve a él)' : d[0] == null ? ' (hoy no trabaja)' : ' (ya se retiró)') }; },
  _hoursReturnDue() { const c = this.db.com, now = Date.now(); let n = 0;
    (c.requests || []).filter(q => q.hours_titular && !q.hours_returned_at && ((q.hours_return_at && Date.parse(q.hours_return_at) <= now) || (q.status === 'PENDIENTE' && !this._hoursOk(q.assigned_approver_id)))).forEach(q => {
      q.hours_returned_at = new Date().toISOString(); if (q.status !== 'PENDIENTE' || !this._hoursOk(q.hours_titular)) return;
      const sub = q.assigned_approver_id, subOk = this._hoursOk(sub), nm = id => String(this._comName(id)).split(' — ')[0]; q.assigned_approver_id = q.hours_titular; q.version++; q.updated_at = new Date().toISOString();
      const sys = { id: null }, s = this._comEvent(q, 'DEVUELTA_AL_TITULAR', subOk ? 'Ingresó ' + nm(q.hours_titular) + ': vuelve al titular porque ' + nm(sub) + ' no la resolvió.' : 'Vuelve al titular: ' + nm(sub) + ' ya no está habilitado (' + this._hoursWhy(sub) + ').', null, null, sys);
      this._comNotify(q, s, q.hours_titular, 'NUEVA', 'Autorización ' + q.number + ' vuelve a vos', (q.kind === 'FINANCIACION' ? 'Financiación propia' : 'Aceptación de e-cheq') + ' · ' + q.client.razon_social + ' · sigue pendiente');
      try { this._alarmForRequest(q, sys); } catch (e) { }   // = disparador de reasignación: la alarma arranca de nuevo por el titular
      n++; });
    if (n) this._save(); return n; },
  async comHoursList() { const me = await this._comMe(), c = this._com(); if (!this._comAdmin(me)) throw E('FORBIDDEN', 'solo Administración'); const H = c.hours || {};
    return { enabled: (c.settings || {}).hours_enabled !== false, items: (this.db.users || []).filter(u => this._hoursCapable(u.id)).sort((a, b) => String(a.full_name).localeCompare(String(b.full_name))).map(u => { const h = H[u.id] || {}, sOk = h.substitute ? this._hoursOk(h.substitute) : true;
      return { user_id: u.id, name: this._comName(u.id), email: u.email || null, status: u.status, habilitado: this._hoursOk(u.id), motivo_no_habilitado: this._hoursWhy(u.id), lv_in: h.lv_in || null, lv_out: h.lv_out || null, sa_in: h.sa_in || null, sa_out: h.sa_out || null,
        substitute: h.substitute || null, substitute_name: h.substitute ? this._comName(h.substitute) : null, substitute_email: h.substitute ? ((this.db.users || []).find(x => x.id === h.substitute) || {}).email || null : null,
        aviso: sOk ? null : 'El reemplazo ' + String(this._comName(h.substitute)).split(' — ')[0] + ' no recibe solicitudes: ' + this._hoursWhy(h.substitute) + '. Mientras tanto se respeta la asignación de siempre.', ahora_en_horario: this._hoursIn(u.id, Date.now()), updated_at: h.updated_at || null }; }) }; },
  async comHoursSet(user, h, substitute) { const me = await this._comMe(), c = this._com(); if (!this._comAdmin(me)) throw E('FORBIDDEN', 'solo Administración');
    if (!this._hoursCapable(user)) throw E('NOT_APPROVER', 'el usuario no tiene permiso para aprobar'); if (substitute && (!this._hoursCapable(substitute) || substitute === user)) throw E('BAD_SUBSTITUTE', 'el reemplazo debe ser otro usuario con permiso para aprobar');
    for (const [i, o] of [[h.lv_in, h.lv_out], [h.sa_in, h.sa_out]]) if (!!i !== !!o || (i && this._hm2m(i) >= this._hm2m(o))) throw E('BAD_HOURS', 'completá ingreso y salida (el ingreso antes que la salida), o dejá los dos vacíos');
    c.hours = c.hours || {}; c.hours[user] = { lv_in: h.lv_in || null, lv_out: h.lv_out || null, sa_in: h.sa_in || null, sa_out: h.sa_out || null, substitute: substitute || null, updated_at: new Date().toISOString(), updated_by: me.id };
    this._save(); return { ok: true, aviso: substitute && !this._hoursOk(substitute) ? 'Guardado. ' + String(this._comName(substitute)).split(' — ')[0] + ' todavía no recibe solicitudes (' + this._hoursWhy(substitute) + '): mientras tanto se respeta la asignación de siempre.' : null }; },
  async comHoursSetEnabled(on) { const me = await this._comMe(), c = this._com(); if (!this._comAdmin(me)) throw E('FORBIDDEN', 'solo Administración'); c.settings.hours_enabled = !!on; this._save(); return { ok: true, enabled: !!on }; },
  // ===== 15/12 · CUPO MENSUAL DE FINANCIACIÓN PROPIA · BETA (= servidor 20261215000200): solo informa, nunca bloquea =====
  _finMonth(t) { return this._arNow(t || Date.now()).ymd.slice(0, 8) + '01'; },
  // deuda vigente (= servidor V2): criterios del KPI (comp_group + part_key + coexistencia + conflictos) sobre el SALDO de la última carga válida
  _finDebt() { const c = this.db.com, OK = (c.ingests || []).filter(i => i.kind === 'SC' && i.status === 'OK').sort((a, b) => a.at < b.at ? 1 : a.at > b.at ? -1 : b.id - a.id), g = OK[0], r2 = v => Math.round(v * 100) / 100;
    if (!g) return { status: 'A_VERIFICAR', motivos: ['no hay ninguna carga válida del «Saldo comprobante»'], total: null };
    const okIds = new Set(OK.map(i => i.id)), grp = d => d.key.split('|').slice(0, 2).join('|'), part = d => d.key.split('|')[2], venta = d => d.class === 'VENTA' && ['FAC', 'NDP'].includes(d.prefix) && Number(d.amount) > 0;
    const D = Object.values(c.docs || {}).filter(venta), pend = new Set(D.filter(d => d.last === g.id && Number(d.saldo) > 0).map(grp)), G = {};
    D.filter(d => pend.has(grp(d))).forEach(d => (G[grp(d)] = G[grp(d)] || []).push(d));
    const cls = Object.entries(G).map(([k, rows]) => { const partes = new Set(rows.map(part)), porCarga = {}; rows.forEach(r => (r.pres || [r.first, r.last]).filter(x => okIds.has(x) && x <= g.id).forEach(x => (porCarga[x] = porCarga[x] || new Set()).add(part(r))));
      const juntas = Math.max(0, ...Object.values(porCarga).map(x => x.size)), vig = rows.filter(r => r.last === g.id && Number(r.saldo) > 0), saldo = r2(vig.reduce((t, r) => t + Number(r.saldo), 0)), importe = Math.max(...rows.map(r => Number(r.amount)));
      const contra = new Set(rows.map(r => r.amount)).size > 1 || new Set(rows.map(r => r.date)).size > 1 || rows.some(r => r.status === 'CONFLICTO'), sinParte = rows.some(r => part(r) === '-');
      const estado = partes.size < 2 ? 'VENTA_COMUN' : contra || sinParte || juntas < 2 || saldo > importe * 1.005 ? 'A_VERIFICAR' : 'FINANCIADA';
      return { k, cuit: rows[0].cuit, comp: rows[0].comp, estado, saldo, pend: vig.length, motivo: contra ? 'importe original o fecha de emisión contradictorios' : sinParte ? 'una parte sin cuota ni vencimiento' : juntas < 2 ? 'ninguna carga válida contiene dos de sus cuotas juntas' : saldo > importe * 1.005 ? 'saldo mayor que el importe del comprobante' : null }; });
    const F = cls.filter(x => x.estado === 'FINANCIADA'), V = cls.filter(x => x.estado === 'A_VERIFICAR'), prev = Math.max(0, ...OK.slice(1, 6).filter(i => Date.parse(i.at) > Date.parse(g.at) - 30 * 864e5).map(i => i.rows || 0)) || null;
    const filas = g.rows || Object.values(c.docs || {}).filter(d => d.last === g.id).length, mot = [];
    if (prev && filas < prev * 0.7) mot.push('la última carga tiene ' + filas + ' filas contra ' + prev + ' de las anteriores: puede estar filtrada o incompleta');
    if (Date.parse(g.at) < Date.now() - 3 * 864e5) mot.push('la última carga válida tiene más de 3 días');
    if (!F.length && !V.length) mot.push('la carga no permite identificar ninguna financiación con saldo');
    const err = (c.ingests || []).filter(i => i.kind === 'SC' && i.status !== 'OK' && i.at > g.at).sort((a, b) => a.at < b.at ? 1 : -1)[0];
    return { status: mot.length ? 'A_VERIFICAR' : 'VERIFICADA', motivos: mot, total: r2(F.reduce((t, x) => t + x.saldo, 0)), comprobantes: F.length, clientes: new Set(F.map(x => x.cuit)).size,
      cuotas_pendientes: F.reduce((t, x) => t + x.pend, 0), una_cuota_pendiente: F.filter(x => x.pend === 1).length, a_verificar: V.length, a_verificar_saldo: r2(V.reduce((t, x) => t + x.saldo, 0)),
      a_verificar_detalle: V.sort((a, b) => b.saldo - a.saldo).slice(0, 10).map(x => ({ comprobante: x.comp, saldo: x.saldo, motivo: x.motivo })), ventas_comunes_con_saldo: cls.filter(x => x.estado === 'VENTA_COMUN').length,
      carga: { id: g.id, at: g.at, archivo: g.file_name || g.archivo || null, filas, sin_cuit: (g.stats && g.stats.sin_cuit) || 0 }, posterior_no_valida: err ? { at: err.at, estado: err.status } : null }; },
  // aprobadas en la app que todavía no figuran en Cianbox (= servidor): sin duplicar las que ya tienen su factura en el Saldo comprobante
  _finUnreflected(loadAt) { const c = this.db.com, hoy = this._arNow(Date.now()).ymd, norm = t => String(t || '').toUpperCase().replace(/[\s[\]\-_.()]/g, ''), D = Object.values(c.docs || {});
    const A = (c.requests || []).filter(q => q.kind === 'FINANCIACION' && ['APROBADA', 'APROBADA_MOD'].includes(q.status) && q.decided_at && Date.parse(q.decided_at) > Date.now() - 120 * 864e5 && ((q.final_terms || q.current_terms || {}).last_due || hoy) >= hoy)
      .map(q => { const amount = Number((q.final_terms || q.current_terms).amount) || 0, cuit = q.client && q.client.cuit, inv = (this.db.orderInvoices || []).filter(x => q.order_ref && String(x.order_number) === String(q.order_ref).replace(/^0+/, '')).flatMap(x => x.invoices || []);
        const porPedido = inv.some(i => D.some(d => d.cuit === cuit && (d.key.split('|')[1] === norm(i) || norm(d.comp) === norm(i)))), porImporte = D.some(d => d.cuit === cuit && d.class === 'VENTA' && d.date >= String(q.decided_at).slice(0, 10) && Number(d.amount) >= amount * 0.99 && Number(d.amount) <= amount * 1.01 && d.key.split('|')[2] !== '-');
        return { number: q.number, amount, decided_at: q.decided_at, ref: porPedido || porImporte }; });
    const N = A.filter(x => !x.ref); return { total: Math.round(N.reduce((t, x) => t + x.amount, 0) * 100) / 100, cantidad: N.length, posteriores_a_la_carga: N.filter(x => !loadAt || x.decided_at > loadAt).length, reflejadas: A.length - N.length, detalle: N.map(({ ref, ...x }) => x) }; },
  _finCalc(except) { const c = this.db.com, s = c.settings || {}; if (s.fin_quota_enabled === false) return { enabled: false };
    const m = this._finMonth(), qt = (c.finQuota || {})[m], amt = q => Number((q.final_terms || q.current_terms || {}).amount) || 0;
    const granted = (c.requests || []).filter(q => q.kind === 'FINANCIACION' && ['APROBADA', 'APROBADA_MOD'].includes(q.status) && q.decided_at && this._finMonth(q.decided_at) === m && q.id !== except).reduce((t, q) => t + amt(q), 0);
    const cb = this._finDebt(), nr = this._finUnreflected(cb.carga && cb.carga.at), d = (cb.total || 0) + nr.total, debt = { ...cb, cianbox: cb.total, no_reflejadas: nr, vigente: d };
    if (!qt) return { enabled: true, beta: true, month: m, loaded: false, granted, debt };
    const quota = Math.round(qt.sales * qt.pct) / 100, rq = quota - granted, rd = quota - d, raw = Math.min(rq, rd);
    return { enabled: true, beta: true, month: m, loaded: true, sales: qt.sales, pct: qt.pct, quota, granted, debt, debt_limit: quota, rest_quota: rq, rest_debt: rd, available: Math.max(0, raw), available_raw: raw, excess: Math.max(0, -raw),
      limited_by: rq <= rd ? 'CUPO' : 'DEUDA', certified: cb.status === 'VERIFICADA', set_by: this._comName(qt.set_by), set_at: qt.set_at }; },
  async comFinQuotaStatus() { const me = await this._comMe(), c = this._com(); if (!(hasPerm(me, 'com.request') || hasPerm(me, 'com.approve') || this._comAdmin(me))) throw E('FORBIDDEN');
    const r = this._finCalc(); if (this._comAdmin(me) && r.enabled) { const U = c.finUses || {};
      r.is_admin = true; r.uses = Object.values(U).filter(u => u.month === r.month).sort((a, b) => a.at < b.at ? 1 : -1).map(u => { const q = c.requests.find(x => x.id === u.request_id) || {}, e = [...c.events].reverse().find(x => x.request_id === u.request_id && /^APROBADA/.test(x.kind));
        return { number: q.number, client: q.client && q.client.razon_social, amount: u.amount, exceeds: u.exceeds, excess: u.excess, certified: u.certified, available_before: u.available_before, by: this._comName(u.decided_by), at: u.at, reason: e ? e.reason : null }; });
      r.history = ((c.finQuota || {})[r.month] || {}).history || []; }
    return r; },
  async comFinQuotaSet(month, sales, pct, note) { const me = await this._comMe(), c = this._com(); if (!this._comAdmin(me)) throw E('FORBIDDEN', 'solo los Administradores cargan el cupo');
    const m = String(month || '').slice(0, 8) + '01'; if (!(Number(sales) > 0)) throw E('BAD_SALES', 'ingresá las ventas del mes anterior'); if (!(Number(pct) > 0 && Number(pct) <= 50)) throw E('BAD_PCT', 'el porcentaje va de 0,1 a 50');
    c.finQuota = c.finQuota || {}; const old = c.finQuota[m];
    if (old) { if (old.sales === Number(sales) && old.pct === Number(pct)) return { ok: true, unchanged: true }; if (String(note || '').trim().length < 5) throw E('REASON_REQUIRED', 'para corregir el cupo indicá el motivo');
      c.finQuota[m] = { sales: Number(sales), pct: Number(pct), set_by: me.id, set_at: new Date().toISOString(), note: String(note).trim(), history: [...(old.history || []), { sales: old.sales, pct: old.pct, by: this._comName(old.set_by), at: old.set_at, note: old.note, corrected_at: new Date().toISOString(), reason: String(note).trim() }] }; }
    else c.finQuota[m] = { sales: Number(sales), pct: Number(pct), set_by: me.id, set_at: new Date().toISOString(), note: String(note || '').trim() || null, history: [] };
    this._save(); return { ok: true, month: m, quota: Math.round(sales * pct) / 100 }; },
  async comFinQuotaSetEnabled(on) { const me = await this._comMe(), c = this._com(); if (!this._comAdmin(me)) throw E('FORBIDDEN', 'solo Administración'); c.settings.fin_quota_enabled = !!on; this._save(); return { ok: true, enabled: !!on }; },
  _finOnApprove(q) { try { const r = this._finCalc(q.id); if (!r.loaded) return; const c = this.db.com, amount = Number((q.final_terms || q.current_terms).amount) || 0; c.finUses = c.finUses || {};
    if (!c.finUses[q.id]) c.finUses[q.id] = { request_id: q.id, month: r.month, amount, quota: r.quota, granted_before: r.granted, debt: r.debt.vigente, debt_status: r.debt.status, available_before: r.available_raw, exceeds: amount > r.available_raw,
      excess: Math.max(0, amount - Math.max(0, r.available_raw)), certified: r.certified, sales: r.sales, pct: r.pct, decided_by: q.decided_by, at: new Date().toISOString() }; } catch (e) { } },
  _comAdmin(me) { return !!me && me.role === 'ADMIN' && me.status === 'ACTIVO' && !(me.disabled_modules || []).includes('COMERCIAL'); },   // N-V4-01 (= servidor)
  _alarmRole(a, me) {   // N-V4-01 (= _com_alarm_role): papel con el permiso ACTUAL; una asignación histórica no da acceso
    if (!me) return null;
    if (a.sheet_key === 'RECIBO') return me.id === a.initial_user && hasPerm(me, 'rec.treasury') ? 'TESORERIA' : null;   // 23/12: recibos digitales: SOLO el tesorero (el autor sigue su recibo en Recibos y recibe avisos)
    if (a.cuota_slot) return me.id === a.initial_user && hasPerm(me, 'com.request') ? 'COMERCIAL_CUOTA' : null;   // 16/12: cuotas a cobrar (solo el responsable)
    if (a.review_stage) return me.id === a.initial_user && this._revCan(me) ? 'REVISOR_COMERCIAL' : a.raised_by === me.id && (this.db.com.requests || []).some(q => q.id === a.request_id && q.requested_by === me.id) ? 'SOLICITANTE' : null;   // 15/12
    if (me.id === a.initial_user && hasPerm(me, 'com.approve')) return 'DESTINATARIO_INICIAL';
    if ((a.escalated_to || []).includes(me.id) && hasPerm(me, 'com.approve')) return 'ESCALAMIENTO';
    if (this._comAdmin(me)) return 'ADMINISTRADOR_GENERAL';
    if (a.raised_by === me.id && hasPerm(me, 'com.track')) return 'SOLICITANTE';
    if (a.raised_by === me.id && hasPerm(me, 'com.request') && (this.db.com.requests || []).some(q => q.id === a.request_id && q.requested_by === me.id)) return 'SOLICITANTE';   // 04/12: el Comercial que la cargó
    return null; },
  // 04/12/2026 (= servidor 20261204000100): la alarma activa FINALIZA cuando su autorización sale de PENDIENTE
  _alarmCloseOnResolution(q, me) { (this.db.com.alarms || []).filter(a => a.request_id === q.id && a.status === 'PENDIENTE_ATENCION').forEach(a => {
      a.status = 'CANCELADA'; a.version++; (this.db.com.alarmNotifs || []).filter(n => (this.db.com.alarmEvents || []).some(e => e.alarm_id === a.id && e.notification_id === n.id)).forEach(n => { n.read = true; n.push = 'SKIPPED'; });
      this._alarmEvent(a, 'CANCELADA', me ? me.id : null, { motivo: 'FINALIZADA_POR_RESOLUCION', estado: q.status, resolvio: this._comName(q.decided_by || (me && me.id)) }); }); },
  _alarmDelivery(a) { const ev = (this.db.com.alarmEvents || []).find(e => e.alarm_id === a.id && e.recipient_id === a.initial_user && e.kind === 'NOTIFICADO'), cr = (this.db.com.alarmEvents || []).find(e => e.alarm_id === a.id && e.kind === 'CREADA');
    const n = ev && (this.db.com.alarmNotifs || []).find(x => x.id === ev.notification_id);
    return { destinatario: this._comName(a.initial_user), campana: ev ? 'REGISTRADA' : 'SIN_REGISTRO', push: n ? (n.push || 'QUEUED') : null, push_error: null, dispositivos: null, origen: (cr && cr.destinatario_inicial) || 'CONFIGURADO' }; },
  _comName(id) { const u = (this.db.users || []).find(x => x.id === id); return u ? u.full_name + (u.role === 'ADMIN' ? ' — Administrador General' : u.role === 'COMERCIAL' ? ' — Comercial' : u.role === 'ENCARGADO_COMERCIAL' ? ' — Encargado comercial' : '') : null; },
  async comSetUsd(rate) { if(!this._comAdmin(await this._comMe())||!(rate>0))throw E('FORBIDDEN'); Object.assign(this._com().settings,{usd_ars:rate,usd_at:new Date().toISOString()});this._save();return rate; },
  async comConfig() {
    const me = await this._comMe(), c = this._com(), adm = this._comAdmin(me), a = c.assignments[me.id];
    // B-W04 (= servidor): con el módulo COMERCIAL restringido (o sin permisos del módulo) no se entrega la configuración
    if (!(adm || this._comViewer(me) || ['com.request', 'com.approve', 'com.track', 'com.sources.upload'].some(x => hasPerm(me, x)))) throw E('FORBIDDEN');
    const key = a ? (a.channel === 'CARTERA' ? 'CARTERA' : 'SUCURSAL:' + a.branch) : null;
    const rv = this._revCfg();
    return { settings: { ...c.settings }, my_assignment: a ? { ...a, approver: this._comName(c.routing[key]) } : null, is_admin: adm, can_request: hasPerm(me, 'com.request'),
      can_view_all: this._comViewer(me), can_review: this._revCan(me) && rv.enabled, review: { enabled: rv.enabled, reviewer: this._comName(rv.user), absent_now: this._revAbsent() },
      can_approve: hasPerm(me, 'com.approve') || adm, can_track: hasPerm(me, 'com.track') || adm, can_upload: hasPerm(me, 'com.sources.upload'),
      routing: adm ? Object.entries(c.routing).map(([k, v]) => ({ channel_key: k, approver_user_id: v, approver: this._comName(v) })).sort((x, y) => x.channel_key.localeCompare(y.channel_key)) : null,
      assignments: adm ? (this.db.users || []).filter(u => ['COMERCIAL', 'ENCARGADO_COMERCIAL'].includes(u.role)).map(u => ({ user_id: u.id, name: u.full_name, ...(c.assignments[u.id] || {}) })) : null };
  },
  async comApprovers() { const me = await this._comMe(); if (!this._comViewer(me)) throw E('FORBIDDEN'); return (this.db.users || []).filter(u => u.status === 'ACTIVO' && hasPerm(u, 'com.approve')).map(u => ({ id: u.id, name: this._comName(u.id) })); },
  async comSearchClients(q, limit = 12) {
    const me = await this._comMe(); if (!(hasPerm(me, 'com.request') || hasPerm(me, 'com.approve') || hasPerm(me, 'com.track') || this._comAdmin(me))) throw E('FORBIDDEN');
    const c = this._com(), n = norm(q), d = digits(q); if (n.length < 2 && d.length < 3) return [];
    return c.clients.filter(x => (d.length >= 3 && ((x.doc_number || '').startsWith(d) || (x.cuit || '').startsWith(d))) || (n.length >= 2 && (x.search.startsWith(n) || x.search.includes(' ' + n))))
      .sort((a, b) => (b.status === 'ACTIVO') - (a.status === 'ACTIVO') || (b.search.startsWith(n)) - (a.search.startsWith(n)) || a.razon_social.localeCompare(b.razon_social)).slice(0, Math.min(limit, 30))
      .map(x => ({ id: x.id, erp_id: x.erp_id, razon_social: x.razon_social, nombre: x.nombre, doc_type: x.doc_type, doc_number: x.doc_number, cuit: x.cuit, status: x.status, review_reasons: x.review_reasons, localidad: x.localidad, selectable: x.status === 'ACTIVO' }));
  },
  // ---------- ingesta de las cargas diarias (= com_ingest) ----------
  async comIngest(kind, meta, rows) { const me = await this._comMe(); if (!hasPerm(me, 'com.sources.upload')) throw E('FORBIDDEN'); this._com();
    { const c = this.db.com, fid = meta && meta.source_file_id;   // = _com_link_source: con el respaldo ENCENDIDO, una carga sin su original se rechaza
      if (c.settings.source_backup_enabled && !(c.ingests || []).some(i => i.kind === kind && i.hash === meta.hash && i.done)) { if (!fid) throw E('SOURCE_REQUIRED', 'falta el original de la carga (respaldo activo)'); if (!(c.sources || []).some(x => x.id === fid && x.kind === kind)) throw E('BAD_SOURCE', 'el original no corresponde a esta carga'); } } if (typeof window !== 'undefined' && window.OKD_COM_INGEST_FAIL) throw E('NETWORK', 'sin conexión (simulado)'); const r = this._comIngestRows(kind, meta, rows, new Date().toISOString(), me.id); this._save(); return r; },
  async comIngestError(kind, meta, error) {
    const me=await this._comMe(); if(!hasPerm(me,'com.sources.upload')) throw E('FORBIDDEN');
    const c=this._com(),g=c.ingests.find(x=>x.kind===kind&&x.hash===meta.hash&&(x.loaded_at||null)===(meta.loaded_at||null)&&x.by===me.id);
    if(g){g.error=error;if(g.status!=='OK')g.status='ERROR';}
    else c.ingests.push({id:c.ingests.length+1,kind,hash:meta.hash||'err-'+Date.now(),file_name:meta.file_name,loaded_at:meta.loaded_at||null,by:me.id,at:new Date().toISOString(),status:'ERROR',error});this._save();
  },
  // WORK-K02 (= _com_month_sales): venta del mes POR COMPROBANTE con la regla de cuotas; 'pend' = comprobantes en cuotas no asignables
  _comMonthSales(cuit, m) {
    const c = this.db.com, rule = c.settings.cuota_rule || 'POR_CONFIRMAR', G = {};
    Object.values(c.docs).filter(d => d.cuit === cuit && d.status === 'OK' && ['VENTA', 'NOTA_CREDITO'].includes(d.class)).forEach(d => {
      const k = d.key.split('|').slice(0, 2).join('|') + '|' + d.class; (G[k] = G[k] || { cls: d.class, date: d.date, amts: [] }).amts.push(d.amount); if (d.date < G[k].date) G[k].date = d.date; });
    let amount = 0, pend = 0;
    Object.values(G).filter(g => monthStart(g.date || '') === m).forEach(g => {
      const n = g.amts.length, mn = Math.min(...g.amts), mx = Math.max(...g.amts), tot = g.amts.reduce((a, b) => a + b, 0), sg = v => g.cls === 'VENTA' ? v : -Math.abs(v);
      if (n === 1 || (rule === 'MONTO_ES_TOTAL' && mn === mx)) amount += sg(mx); else if (rule === 'MONTO_ES_CUOTA') amount += sg(tot); else pend++;
    });
    return { amount: r2(amount), pend };
  },
  // respaldo privado de ORIGINALES (= com_register_source_file / _com_link_source); la demo guarda solo metadatos, nunca contenido
  async comUploadSource(path, blob, type) { const me = await this._comMe(), c = this._com(); if (!(hasPerm(me, 'com.sources.upload') && c.settings.source_backup_enabled) || !/^(SC|CC)\/[0-9a-f]{64}\.(xlsx|xls|csv)$/.test(path)) throw E('FORBIDDEN', 'subida no permitida');
    c.storage = c.storage || {}; if (!c.storage[path]) c.storage[path] = { size: blob.size, type, by: me.id, at: new Date().toISOString() }; this._save(); return { path }; },
  async comRegisterSource(kind, sha, size, name, type, path) { const me = await this._comMe(), c = this._com(), s = c.settings;
    if (!hasPerm(me, 'com.sources.upload')) throw E('FORBIDDEN'); if (!s.source_backup_enabled) throw E('BACKUP_DISABLED', 'el respaldo de originales no está habilitado');
    const ext = String(name || '').toLowerCase().replace(/^.*\./, ''); if (!['SC', 'CC'].includes(kind) || !/^[0-9a-f]{64}$/.test(sha) || path !== kind + '/' + sha + '.' + ext || !/\.(xlsx|xls|csv)$/.test(path)) throw E('BAD_SOURCE', 'tipo, hash o ruta inválidos');
    if (!(size > 0) || size > s.source_max_mb * 1048576) throw E('FILE_TOO_LARGE', 'supera ' + s.source_max_mb + ' MB'); if (!(c.storage || {})[path]) throw E('SOURCE_NOT_UPLOADED', 'el original todavía no está en el almacenamiento');
    c.sources = c.sources || []; const f = c.sources.find(x => x.kind === kind && x.sha256 === sha); if (f) return { id: f.id, version: f.version, repeated: true };
    const v = c.sources.filter(x => x.kind === kind).length + 1, nf = { id: 'src-' + kind + '-' + v, kind, version: v, sha256: sha, size_bytes: size, original_name: name, storage_path: path, uploaded_by: me.id, uploaded_at: new Date().toISOString() };
    c.sources.push(nf); this._save(); return { id: nf.id, version: v, repeated: false }; },
  _comIngestRows(kind, meta, rows, at, by) {
    const c = this.db.com; let g = c.ingests.find(x => x.kind === kind && x.hash === meta.hash && (x.loaded_at || null) === (meta.loaded_at || null) && (x.by || null) === (by || null));
    if (!g) { g = { id: c.ingests.length + 1, kind, hash: meta.hash, file_name: meta.file_name, loaded_at: meta.loaded_at || null, at, by, batches: meta.batches || 1, done: [], status: 'EN_PROCESO', stats: { nuevos: 0, repetidos: 0, conflictos: 0, sin_cuit: 0, saldo_anterior: 0, sin_clasificar: 0 } }; c.ingests.push(g); }
    if (!g.done) Object.assign(g, { at, by, batches: meta.batches || 1, done: [], status: 'EN_PROCESO', error: null, stats: { nuevos: 0, repetidos: 0, conflictos: 0, sin_cuit: 0, saldo_anterior: 0, sin_clasificar: 0 } });   // un intento fallido registrado (= servidor): se retoma y completa
    if (meta && meta.source_file_id && !g.source_file_id) g.source_file_id = meta.source_file_id;   // vínculo carga → original
    if (g.done.includes(meta.batch || 1)) return { ingest_id: g.id, batch: meta.batch || 1, repeated: true, status: g.status };
    for (const r of rows || []) {
      const cu = digits(r.cuit);
      if (kind === 'CC') { if (!cuitOk(cu)) { g.stats.sin_cuit++; continue; } c.cc.push({ ingest: g.id, cuit: cu, client_name: r.c, saldo: r.saldo }); g.stats.nuevos++; continue; }
      if (r.san) { g.stats.saldo_anterior++; continue; }
      if (!cuitOk(cu)) { g.stats.sin_cuit++; continue; }
      const pre = String(r.comp || '').trim().slice(0, 3).toUpperCase(), cls = c.compTypes[pre] || null, amt = r.m ?? r.ve ?? null, key = cu + '|' + (r.n || String(r.comp).toUpperCase().replace(/[\s[\]\-_.()]/g, '')) + '|' + (r.q || (r.due ? 'V' + r.due : '-'));   // WORK-K02: parte = cuota o vencimiento
      const d = c.docs[key]; if (r.d && (!g.date_max || r.d > g.date_max)) g.date_max = r.d; if (r.d && (!g.date_min || r.d < g.date_min)) g.date_min = r.d;   // = date_min/date_max: ventana de emisión del CONTENIDO
      if (!d) { c.docs[key] = { key, cuit: cu, client_name: r.c, comp: r.comp, prefix: pre, class: cls, date: r.d || null, amount: amt, saldo: r.s, first: g.id, last: g.id, seen: 1, pres: [g.id], status: !cls ? 'SIN_CLASIFICAR' : amt == null ? 'SIN_IMPORTE' : !r.d ? 'SIN_FECHA' : 'OK' };
        g.stats.nuevos++; if (!cls) { g.stats.sin_clasificar++; c.issues.push({ kind: 'TIPO_SIN_CLASIFICAR', cuit: cu, doc_key: key, detail: { prefijo: pre }, status: 'ABIERTA' }); } }
      else { g.stats.repetidos++; d.pres = [...new Set((d.pres || [d.first, d.last]).concat([g.id]))]; d.last = g.id; d.seen++; d.saldo = r.s;   // = com_sc_presencia
        if (d.amount !== amt || d.date !== (r.d || null)) { g.stats.conflictos++; d.status = 'CONFLICTO'; if (!c.issues.some(i => i.kind === 'IMPORTE_CAMBIADO' && i.doc_key === key)) c.issues.push({ kind: 'IMPORTE_CAMBIADO', cuit: cu, doc_key: key, detail: { antes: d.amount, ahora: amt }, status: 'ABIERTA' }); } }
    }
    g.done.push(meta.batch || 1); if (g.done.length >= g.batches) g.status = 'OK';
    return { ingest_id: g.id, batch: meta.batch || 1, status: g.status, repeated: false, stats: g.stats };
  },
  _comCovered(m) {
    const c = this.db.com, gap = c.settings.coverage_gap_days, days = [...new Set(c.ingests.filter(i => i.kind === 'SC' && i.status === 'OK').map(i => ymd(new Date(i.at))))].sort(), a = m, z = lastDay(m);
    if (!days.some(d => d <= addDays(a, gap)) || !days.some(d => d >= z)) return false;
    const inR = days.filter(d => d >= addDays(a, -gap) && d <= addDays(z, gap));
    if (!inR.length || inR[0] > addDays(a,gap) || inR[inR.length-1] < z) return false;
    for (let i = 1; i < inR.length; i++) if ((new Date(inR[i]) - new Date(inR[i - 1])) / 864e5 > gap) return false;
    return true;
  },
  // = _com_fin_coverage V5: con los datos disponibles NINGÚN mes puede demostrarse completo (el Saldo comprobante no trae totales de control ni fecha
  // de generación); se informa la base de lo identificado. Sin pedir archivos ni acciones.
  _comFinCoverage(a, z, at) {
    const c = this.db.com, f = d => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4), lim = at || new Date().toISOString();
    const ok = c.ingests.filter(i => i.kind === 'SC' && i.status === 'OK' && i.at <= lim).sort((x, y) => x.at < y.at ? 1 : -1), u = ok[0];
    return { covered: false, cargas_validas: ok.length, ultima_carga: u ? { carga: u.id, cargada: ymd(new Date(u.at)), ventana: { desde: u.date_min || null, hasta: u.date_max || null } } : null,
      falta: 'el Saldo comprobante de Cianbox no trae totales de control ni fecha de generación, así que las cargas no permiten demostrar que el mes esté completo; se muestra lo identificado en las cargas válidas subidas hasta el ' + (u ? f(ymd(new Date(u.at))) : '—') + ' y se actualiza solo con la carga diaria de Depósito' };
  },
  // = _com_fin_granted: VENTA en ≥2 cuotas vistas JUNTAS en una misma carga; importe original una vez; pedido desde las hojas publicadas
  _comFinGranted(cuit, a, z) {   // = _com_fin_granted V5 (la demo consulta siempre «ahora»)
    const c = this.db.com, g = {}, okIds = new Set(c.ingests.filter(i => i.kind === 'SC' && i.status === 'OK').map(i => i.id));
    Object.values(c.docs).filter(d => d.cuit === cuit && d.class === 'VENTA' && ['FAC', 'NDP'].includes(d.prefix) && d.amount > 0 && (d.pres || [d.first, d.last]).some(x => okIds.has(x)))   // V3: cualquier carga válida que la contenga (primera, intermedia o última)
      .forEach(d => { const k = d.key.split('|').slice(0, 2).join('|'); (g[k] = g[k] || []).push(d); });
    const kc = s => { const m = String(s || '').toUpperCase().match(/(FAC|NDP)\s*\[([A-Z])\]\s*0*(\d{1,5})\s*-\s*0*(\d{1,9})/); return m ? m[1] + m[2] + '|' + Number(m[3]) + '|' + Number(m[4]) : null; };
    return Object.values(g).map(rows => {
      const fecha = rows.map(r => r.date).sort()[0], parts = [...new Set(rows.map(r => r.key.split('|')[2]))], imps = new Set(rows.map(r => r.amount)), fechas = new Set(rows.map(r => r.date));
      const porCarga = {}; rows.forEach(r => (r.pres || [r.first, r.last]).filter(x => okIds.has(x)).forEach(x => { (porCarga[x] = porCarga[x] || new Set()).add(r.key.split('|')[2]); }));
      const juntas = Math.max(0, ...Object.values(porCarga).map(x => x.size)), contra = imps.size > 1 || fechas.size > 1 || rows.some(r => r.status === 'CONFLICTO'), k = kc(rows[0].comp);
      const ped = [...new Set((this.db.orderInvoices || []).filter(x => k && (x.invoices || []).some(inv => kc(inv) === k)).map(x => String(x.order_number)))].sort();
      const estado = parts.length < 2 ? 'VENTA_COMUN' : contra || juntas < 2 ? 'A_VERIFICAR' : 'OTORGADA';
      return { fecha, comprobante: rows[0].comp, cuotas: parts.length, importe: Math.max(...rows.map(r => r.amount)), pedido: ped.length === 1 ? ped[0] : null, pedidos_ambiguos: ped.length > 1 ? ped : null, estado,
        motivo: estado !== 'A_VERIFICAR' ? null : contra ? 'importe original o fecha de emisión contradictorios entre cuotas' : 'ninguna carga conservada contiene dos de sus cuotas juntas' };
    }).filter(o => o.fecha >= a && o.fecha <= z).sort((x, y) => (x.fecha + x.comprobante).localeCompare(y.fecha + y.comprobante));
  },
  // = noc_import_orders: el informe de pedidos de la carga diaria registra pedido ↔ facturas (columna «Factura»)
  async comIndexOrders(orders) {
    const L = this.db.orderInvoices = this.db.orderInvoices || [];
    for (const o of orders || []) { const n = String(o.id || '').trim().replace(/^0+/, ''); if (!/^[1-9][0-9]*$/.test(n)) continue;
      const inv = [...new Set((o.invoices || []).map(x => String(x).trim()).filter(Boolean))].sort(); const e = L.find(x => x.order_number === n); if (e) e.invoices = inv; else L.push({ order_number: n, invoices: inv }); }
    this._save(); return L.length;
  },
  _comKpi(clientId) {
    const c = this.db.com, s = c.settings, cl = c.clients.find(x => x.id === clientId); if (!cl) return { status: 'SIN_CLIENTE' };
    if (s.kpi_mode !== 'PROVISORIO') return { status: 'DESHABILITADO', provisional: true, detail: 'KPI DESHABILITADO — pendiente de verificar los informes de Cianbox. La autorización es manual.' };   // (= servidor)
    const ahora = new Date().toISOString(), last = c.ingests.filter(i => i.kind === 'SC' && i.status === 'OK' && i.at <= ahora).map(i => i.at).sort().pop() || null;   // = servidor V4: a la fecha de la consulta
    const base = { months_cfg: s.kpi_months, last_update: last, provisional: !s.kpi_source_verified, label: s.kpi_source_verified ? null : 'RECOMENDACIÓN PROVISORIA — BASADA EN COMPROBANTES DISPONIBLES' };
    if (!cl.cuit) return { ...base, status: 'SIN_HISTORIAL', detail: 'El cliente no tiene CUIT/CUIL válido en el padrón: no se puede cruzar con las cargas de Depósito.' };
    if (!last) return { ...base, status: 'PENDIENTE_IMPORTACION', detail: 'Datos insuficientes / pendiente de importación de «Saldo comprobante».' };
    // BASE: FINANCIACIÓN PROPIA OTORGADA EN EL MES CALENDARIO ANTERIOR (= servidor)
    { const MES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
      const p0 = addMonths(monthStart(ymd(new Date())), -1), p1 = lastDay(p0), titulo = 'Financiación propia otorgada en ' + MES[Number(p0.slice(5, 7)) - 1] + ' de ' + p0.slice(0, 4), period = { from: p0, to: p1 };
      const fb = { ...base, base: 'FINANCIACION_OTORGADA', titulo, period };
      const cov = this._comFinCoverage(p0, p1), ops = this._comFinGranted(cl.cuit, p0, p1), ver = ops.filter(o => o.estado === 'A_VERIFICAR');
      const sc = c.ingests.filter(i => i.kind === 'SC' && i.at <= ahora), uv = sc.filter(i => i.status === 'OK').map(i => i.at).sort().pop() || null, nv = sc.filter(i => i.status !== 'OK' && (!uv || i.at > uv)).sort((x, y) => x.at < y.at ? 1 : -1)[0];
      fb.cargas = { ultima_valida: uv, posterior_no_valida: nv ? { at: nv.at, estado: nv.status } : null };
      const ok = ops.filter(o => o.estado === 'OTORGADA'), tot = r2(ok.reduce((t, o) => t + o.importe, 0)), ars = v => '$' + Number(v).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), mes = titulo.replace('Financiación propia otorgada en ', '');
      // = servidor V5: SIEMPRE capital IDENTIFICADO con cobertura parcial (el mes no puede demostrarse completo); nunca total mensual ni $0 certificado; SIN piso ni techo
      const aprob = (c.requests || []).filter(r => r.client_id === clientId && r.kind === 'FINANCIACION' && ['APROBADA', 'APROBADA_MOD'].includes(r.status) && r.decided_at && r.decided_at <= ahora && ymd(new Date(r.decided_at)) >= p0 && ymd(new Date(r.decided_at)) <= p1).map(r => ({ numero: r.number, estado: r.status, pedido: r.order_ref || null, decidida: r.decided_at }));
      const faltas = [cov.falta, ver.length ? 'a verificar: ' + ver.map(o => o.comprobante + ' (' + o.motivo + ')').join('; ') : null].filter(Boolean);
      return { ...fb, status: 'COBERTURA_PARCIAL', identificado: tot, referencia_comercial: tot > 0 ? { piso_pct: s.floor_pct, techo_pct: s.ceiling_pct, piso: r2(tot * s.floor_pct / 100), techo: r2(tot * s.ceiling_pct / 100) } : null, ops: ok, a_verificar: ver, aprobaciones_del_periodo: aprob, coverage: cov,
        resumen: tot > 0 ? 'Financiación identificada en ' + mes.split(' de ')[0] + ': ' + ars(tot) + ' · cobertura parcial' : 'Sin financiación identificada en las cargas disponibles',
        detail: 'No es un total mensual verificable: ' + faltas.join('; ') + '.', source: 'Carga diaria de Depósito: ventas en cuotas del «Saldo comprobante» y pedidos del «Informe de pedidos»' }; }
    const m1 = addMonths(monthStart(ymd(new Date())), -1), ms = Array.from({ length: s.kpi_months }, (_, i) => addMonths(m1, i - s.kpi_months + 1));
    const months = ms.map(m => { const cov = this._comCovered(m); return { month: m, covered: cov, amount: cov ? this._comMonthSales(cl.cuit, m).amount : null }; });
    const cpend = ms.reduce((t, m) => t + this._comMonthSales(cl.cuit, m).pend, 0);
    const cov = months.filter(x => x.covered).length, tot = months.reduce((t, x) => t + (x.amount || 0), 0), excl = Object.values(c.docs).filter(d => d.cuit === cl.cuit && d.status !== 'OK').length;
    if (cov < s.kpi_months && !(s.kpi_partial_rule === 'PROMEDIO_MESES_CUBIERTOS' && cov > 0)) return { ...base, status: 'SIN_HISTORIAL', detail: 'SIN HISTORIAL SUFICIENTE · ' + cov + ' de ' + s.kpi_months + ' meses con cargas', coverage: cov, months, excluded_docs: excl };
    if (tot <= 0) return { ...base, status: 'SIN_HISTORIAL', detail: 'Sin compras registradas en los comprobantes disponibles.', coverage: cov, months, excluded_docs: excl };
    const avg = r2(tot / cov);
    return { ...base, status: cov < s.kpi_months ? 'PARCIAL' : 'OK', coverage: cov, months, average: avg, floor_pct: s.floor_pct, ceiling_pct: s.ceiling_pct, floor: r2(avg * s.floor_pct / 100), ceiling: r2(avg * s.ceiling_pct / 100), excluded_docs: excl + cpend,
      cuota_rule: s.cuota_rule, cuotas_por_confirmar: cpend,
      source: 'Historial automático de «Saldo comprobante» (cargas diarias de Depósito)', scope: 'Comprobantes disponibles en «Saldo comprobante»' };
  },
  async comKpi(clientId) { const me=await this._comMe(); if (!(this._comAdmin(me)||hasPerm(me,'com.request')||hasPerm(me,'com.approve'))) throw E('FORBIDDEN'); this._com(); return this._comKpi(clientId); },
  async comClientFinance(clientId) {
    const me = await this._comMe(); if (!(this._comAdmin(me) || hasPerm(me, 'com.approve'))) throw E('FORBIDDEN');
    const c = this._com(), cl = c.clients.find(x => x.id === clientId); if (!cl || !cl.cuit) return { status: 'SIN_CUIT' };
    const lcc = c.ingests.filter(i => i.kind === 'CC' && i.status === 'OK').pop(), b = lcc && c.cc.find(x => x.ingest === lcc.id && x.cuit === cl.cuit), lsc = c.ingests.filter(i => i.kind === 'SC' && i.status === 'OK').sort((a, z) => a.at.localeCompare(z.at)).pop();
    const ver = c.settings.cc_verificado ? 'VERIFICADO' : 'NO_VERIFICADO';   // punto 4 (= servidor): origen y verificación del saldo importado
    return { cc_verificacion: ver, pendientes_verificacion: ver, cc_fecha_corte: lcc ? (lcc.date_max || String(lcc.at).slice(0, 10)) : null, cc_archivo: lcc ? (lcc.file_name || null) : null, cc_carga: lcc ? lcc.id : null,
      cc_saldo: b ? b.saldo : null, cc_fecha: lcc ? lcc.at : null, cc_disponible: !!b, sc_fecha: lsc ? lsc.at : null,
      pendientes: Object.values(c.docs).filter(d => d.cuit === cl.cuit && lsc && d.last === lsc.id && (d.saldo || 0) > 0.004 && d.class === 'VENTA').map(d => ({ comprobante: d.comp, fecha: d.date, saldo: d.saldo })) };
  },
  // ---------- solicitudes ----------
  _comTerms(kind, t, cl, base) {
    const s = this.db.com.settings, a = r2(Number(t && t.amount));
    if (!(a > 0) || a > 999999999) throw E('BAD_AMOUNT', 'importe inválido');
    if (kind === 'FINANCIACION') {   // MISMA regla que el servidor (001200): calendario con primer vencimiento y frecuencia, tope de 30 días desde la creación
      const maxd = Math.min(s.fin_max_days, 30), k = /^[0-9]{1,3}$/.test(String(t.installments ?? '')) ? Number(t.installments) : NaN;
      let first = t.first_due, freq = t.frequency;
      if (!('first_due' in t)) {   // formato ANTERIOR: semanal desde el día 7, mismo error de siempre
        if (!(k >= 1) || k * 7 > maxd) throw E('BAD_INSTALLMENTS', 'cuotas semanales; el último vencimiento no puede superar ' + maxd + ' días');
        first = schedAddDays(base, 7); freq = k > 1 ? 'SEMANAL' : null;
      }
      const c = computeSchedule({ base, installments: k, frequency: freq, first_due: first, amount: a, maxDays: maxd });
      if (!c.ok) throw E(c.error.code, c.error.message);
      return { amount: a, installments: k, frequency: c.frequency, first_due: first, schedule: c.schedule, last_due: c.last_due, days: c.days, limit_date: c.limit, max_days: maxd };
    }
    const due = t.due_date; if (!due || due < base || due > addDays(base, s.cheq_max_days)) throw E('BAD_DUE_DATE', 'el vencimiento del e-cheq debe estar entre hoy y ' + s.cheq_max_days + ' días');
    const iname = String(t.issuer_name || '').trim(), icuit = digits(t.issuer_cuit);
    if (icuit && !cuitOk(icuit)) throw E('BAD_ISSUER_CUIT', 'el CUIT del emisor no es válido');
    const days = Math.round((new Date(due) - new Date(base)) / 864e5);
    if (!iname && !icuit) return { amount: a, due_date: due, days, issuer_is_client: true, issuer_name: cl.razon_social, issuer_cuit: cl.cuit };
    return { amount: a, due_date: due, days, issuer_is_client: false, issuer_name: iname || '(sin nombre)', issuer_cuit: icuit || null };
  },
  _comEvent(q, kind, reason, before, after, me) { const c = this.db.com, seq = c.events.filter(e => e.request_id === q.id).length + 1; c.events.push({ request_id: q.id, seq, kind, actor_id: me.id, actor_label: this._comName(me.id), assigned: q.assigned_approver_id, reason: reason || null, terms_before: before, terms_after: after, at: new Date().toISOString() }); return seq; },
  _comNotify(q, seq, userId, kind, title, body) { const c = this.db.com; if (!userId || c.notifs.some(n => n.user_id === userId && n.request_id === q.id && n.seq === seq)) return;
    c.notifs.push({ id: c.notifs.length + 1, user_id: userId, request_id: q.id, seq, kind, title, body, at: new Date().toISOString(), read: false });
    const u = (this.db.users || []).find(x => x.id === userId); c.emails.push({ request_id: q.id, seq, user_id: userId, recipient: u && u.email, subject: title, status: u && u.email ? 'PREPARADO' : 'SIN_CORREO' }); },
  async comCreate(kind, clientId, orderRef, terms, notes, opId) {
    const me = await this._comMe(), c = this._com(); if (!hasPerm(me, 'com.request')) throw E('FORBIDDEN', 'solo Comercial crea solicitudes');
    if (opId) { const q = c.requests.find(x => x.op_id === opId); if (q) { if(q.requested_by!==me.id) throw E('OP_ID_REUSED'); if(q.kind!==kind||q.client_id!==clientId||q.order_ref!==(String(orderRef||'').trim()||null)) throw E('OP_ID_MISMATCH'); return { id: q.id, number: q.number, status: q.status, repeated: true }; } }
    const a = c.assignments[me.id]; if (!a) throw E('NO_ASSIGNMENT', 'Administración todavía no te asignó sucursal o cartera');
    const key = a.channel === 'CARTERA' ? 'CARTERA' : 'SUCURSAL:' + a.branch, ap = c.routing[key], apu = (this.db.users || []).find(u => u.id === ap && u.status === 'ACTIVO');
    if (!apu) throw E('NO_APPROVER', 'no hay aprobador ACTIVO configurado para ' + key);
    const cl = c.clients.find(x => x.id === clientId); if (!cl) throw E('CLIENT_NOT_FOUND', 'CLIENTE NO ENCONTRADO');
    if (cl.status !== 'ACTIVO') throw E('CLIENT_IN_REVIEW', 'el cliente está pendiente de revisión (' + cl.review_reasons.join(', ') + ')');
    const t = this._comTerms(kind, terms, cl, arDate()), now = new Date().toISOString();   // fecha ARGENTINA de creación (= servidor)
    let hp = { approver: ap }; try { hp = this._hoursPick(ap, Date.now()); } catch (e) { }   // 15/12: horario del titular (nunca bloquea)
    const apE = hp.approver;
    const q = { id: 'aut-' + (++c.seq), number: 'AUT-' + String(c.seq).padStart(6, '0'), kind, client_id: cl.id, client: { id: cl.id, erp_id: cl.erp_id, razon_social: cl.razon_social, nombre: cl.nombre, doc_type: cl.doc_type, doc_number: cl.doc_number, cuit: cl.cuit },
      channel: a.channel, branch: a.branch || null, cartera_label: a.cartera_label || null, requested_by: me.id, assigned_approver_id: apE, hours_titular: hp.titular || null, hours_return_at: hp.return_at || null, order_ref: String(orderRef || '').trim().slice(0, 60) || null, notes: String(notes || '').trim().slice(0, 600) || null,
      original_terms: t, current_terms: t, final_terms: null, kpi: kind === 'FINANCIACION' ? this._comKpi(cl.id) : { status: 'NO_APLICA' }, status: 'PENDIENTE', decided_by: null, decided_at: null, decided_as: null, version: 1, op_id: opId || null, created_at: now, updated_at: now };
    q.usd_ars=c.settings.usd_ars; this._revOnCreate(q); if (q.status === 'REVISION') Object.assign(q, {assigned_approver_id: ap, hours_titular: null, hours_return_at: null});   // 15/12: revisión comercial (o su excepción registrada)
    c.requests.push(q); this._comEvent(q, 'ENVIADA', null, null, t, me);
    if (q.status === 'REVISION') { const rn = this._comEvent(q, 'REVISION_PENDIENTE', 'Revisión comercial: ' + this._revName(), null, null, me);
      this._comNotify(q, rn, q.review_by, 'NUEVA', 'Autorización ' + q.number + ' · revisión comercial pendiente', (kind === 'FINANCIACION' ? 'Financiación propia' : 'Aceptación de e-cheq') + ' · ' + cl.razon_social);
      try { this._revAlarmStart(q, me); } catch (e) { } c.revMail = c.revMail || []; c.revMail.push({ request: q.number, kind: 'ENVIADA', to: [this._comName(q.review_by), this._comName(me.id)], cc: 'ninguna' });
      this._save(); return { id: q.id, number: q.number, status: q.status, approver: this._comName(q.review_by), stage: 'REVISION_COMERCIAL', repeated: false }; }
    if (q.review_state) this._comEvent(q, 'REVISION_NO_APLICA', q.review_state === 'NO_APLICA_PROPIA' ? 'Solicitud propia del revisor comercial: pasa directo a Administración' : q.review_state === 'NO_APLICA_AUSENCIA' ? 'Revisión comercial omitida por ausencia de ' + this._revName() : 'Revisión comercial omitida: el revisor no está habilitado', null, null, me);
    let n = this._comEvent(q, 'PENDIENTE', null, null, null, me);
    if (hp.titular) n = this._comEvent(q, 'ASIGNADA_POR_HORARIO', hp.motivo, null, null, me);
    this._comNotify(q, n, apE, 'NUEVA', 'Autorización ' + q.number + ' pendiente', (kind === 'FINANCIACION' ? 'Financiación propia' : 'Aceptación de e-cheq') + ' · ' + cl.razon_social);
    try { this._alarmForRequest(q, me); } catch (e) { (this.db.auditLog = this.db.auditLog || []).push({ actor_id: me.id, action: 'COM_ALARMA_NUEVA_ERROR', after: { solicitud: q.number, error: String(e && e.message || e) }, at: new Date().toISOString() }); }   // nunca bloquea la solicitud
    this._save(); return { id: q.id, number: q.number, status: q.status, approver: this._comName(apE), repeated: false };
  },
  async comDecide(id, version, decision, terms, reason) {
    const me = await this._comMe(), c = this._com(), q = c.requests.find(x => x.id === id); if (!q) throw E('NOT_FOUND');
    let as; if (q.assigned_approver_id === me.id && hasPerm(me, 'com.approve')) as = 'APROBADOR'; else if (this._comAdmin(me)) as = q.assigned_approver_id === me.id ? 'APROBADOR' : 'SUPLENTE_ADMIN'; else throw E('FORBIDDEN', 'no sos el aprobador asignado ni Administrador General activo');
    if (q.status !== 'PENDIENTE' || q.version !== version) throw E('CONFLICT', 'la solicitud ya fue resuelta o cambió (estado ' + q.status + ', por ' + (this._comName(q.decided_by) || '—') + ')');
    if (!['APROBAR', 'APROBAR_CON_CAMBIOS', 'RECHAZAR', 'DEVOLVER'].includes(decision)) throw E('BAD_DECISION');
    if (decision !== 'APROBAR' && String(reason || '').trim().length < 5) throw E('REASON_REQUIRED', 'indicá el motivo');
    const cl = c.clients.find(x => x.id === q.client_id), t = ['APROBAR_CON_CAMBIOS', 'DEVOLVER'].includes(decision) ? this._comTerms(q.kind, terms, cl, arDate(q.created_at))   /* fecha ARGENTINA de la creación ORIGINAL (= servidor) */ : q.current_terms;
    if (['APROBAR_CON_CAMBIOS', 'DEVOLVER'].includes(decision) && JSON.stringify(t) === JSON.stringify(q.current_terms)) throw E('NO_CHANGES', 'no hay cambios en importe, cuotas o plazo');
    const st = { APROBAR: 'APROBADA', APROBAR_CON_CAMBIOS: 'APROBADA_MOD', RECHAZAR: 'RECHAZADA', DEVOLVER: 'DEVUELTA' }[decision], before = q.current_terms;
    Object.assign(q, { status: st, current_terms: t, final_terms: ['APROBADA', 'APROBADA_MOD'].includes(st) ? t : null, decided_by: st === 'DEVUELTA' ? null : me.id, decided_at: st === 'DEVUELTA' ? null : new Date().toISOString(), decided_as: st === 'DEVUELTA' ? null : as, version: q.version + 1, updated_at: new Date().toISOString() });
    const ev = { APROBADA: 'APROBADA', APROBADA_MOD: 'APROBADA_CON_MODIFICACIONES', RECHAZADA: 'RECHAZADA', DEVUELTA: 'DEVUELTA_CON_MODIFICACIONES' }[st], n = this._comEvent(q, ev, String(reason || '').trim() || null, before, t, me);
    c.notifs.filter(x => x.request_id === q.id && x.kind === 'NUEVA').forEach(x => { x.read = true; });
    this._comNotify(q, n, q.requested_by, ev, 'Autorización ' + q.number + ' · ' + ev.replace(/_/g, ' '), 'Resuelta por ' + this._comName(me.id) + (as === 'SUPLENTE_ADMIN' ? ' (asignada a ' + this._comName(q.assigned_approver_id) + ')' : ''));
    if (as === 'SUPLENTE_ADMIN') this._comNotify(q, n, q.assigned_approver_id, 'RESUELTA_POR_SUPLENTE', 'Autorización ' + q.number + ' resuelta por ' + this._comName(me.id), ev);
    this._alarmCloseOnResolution(q, me);
    if (q.kind === 'FINANCIACION' && ['APROBADA', 'APROBADA_MOD'].includes(st) && this._cuotasOnApprove) this._cuotasOnApprove(q);   // 16/12: cuotas a cobrar (= servidor)
    if (q.kind === 'FINANCIACION' && ['APROBADA', 'APROBADA_MOD'].includes(st) && (c.settings || {}).fin_quota_enabled !== false) this._finOnApprove(q);   // 15/12: foto frente al cupo (beta)
    this._save(); return { id: q.id, status: st, decided_as: as, version: q.version };
  },
  async comRespond(id, version, accept, comment) {
    const me = await this._comMe(), c = this._com(), q = c.requests.find(x => x.id === id); if (!q || q.requested_by !== me.id || !hasPerm(me,'com.request')) throw E('FORBIDDEN');
    if (q.status !== 'DEVUELTA' || q.version !== version) throw E('CONFLICT', 'la solicitud no está devuelta o cambió');
    Object.assign(q, { status: accept ? 'PENDIENTE' : 'CANCELADA', version: q.version + 1, updated_at: new Date().toISOString() });
    let n = this._comEvent(q, accept ? 'CAMBIOS_ACEPTADOS_REENVIADA' : 'RETIRADA_POR_COMERCIAL', String(comment || '').trim() || null, null, accept ? q.current_terms : null, me);
    if (accept) { n = this._comEvent(q, 'PENDIENTE', null, null, null, me); this._comNotify(q, n, q.assigned_approver_id, 'NUEVA', 'Autorización ' + q.number + ' reenviada con los cambios aceptados', comment || ''); }
    this._save(); return { id: q.id, status: q.status, version: q.version };
  },
  _comView(q, full) {
    const ev = this.db.com.events.filter(e => e.request_id === q.id).sort((a, b) => a.seq - b.seq);
    return { id: q.id, number: q.number, kind: q.kind, status: q.status, client: q.client, order_ref: q.order_ref, channel: q.channel, branch: q.branch, cartera_label: q.cartera_label, requested_by: this._comName(q.requested_by),
      assigned_approver: this._comName(q.assigned_approver_id), assigned_approver_id: q.assigned_approver_id, decided_by: this._comName(q.decided_by), decided_as: q.decided_as, decided_at: q.decided_at, created_at: q.created_at, updated_at: q.updated_at,
      version: q.version, current_terms: q.current_terms, final_terms: q.final_terms, original_terms: full ? q.original_terms : null, notes: full ? q.notes : null, kpi: full ? (this.db.com.settings.kpi_mode === 'PROVISORIO' ? q.kpi : { status: 'DESHABILITADO', provisional: true, detail: 'KPI DESHABILITADO — pendiente de verificar los informes de Cianbox. La autorización es manual.' }) : null,
      review: q.review_state ? { state: q.review_state, by: this._comName(q.review_by), round: q.review_round || 0, since: q.review_since || null, reviewed_at: q.reviewed_at || null, reviewed_by: this._comName(q.reviewed_by), admin_since: q.admin_since || null, mine: (this._sessUser && this._sessUser === q.requested_by) || false } : null,
      timeline: ev.map(e => ({ seq: e.seq, kind: e.kind, by: e.actor_label, at: e.at, reason: full ? e.reason : null, assigned: this._comName(e.assigned), terms_after: full ? e.terms_after : null })),
      exception: this._excView ? this._excView(q) : null };   // 23/12: excepción de Gerencia (= servidor)
  },
  async comList(scope, status = null, limit = 30, offset = 0) {
    const me = await this._comMe(), c = this._com(), adm = this._comAdmin(me); this._hoursReturnDue();   // = tarea por minuto del servidor
    if (scope === 'MIS' && !hasPerm(me, 'com.request')) throw E('FORBIDDEN'); if (scope === 'BANDEJA' && !(hasPerm(me, 'com.approve') || adm)) throw E('FORBIDDEN'); if (scope === 'TODAS' && !(adm || this._comViewer(me))) throw E('FORBIDDEN');
    return c.requests.filter(q => (scope === 'MIS' ? q.requested_by === me.id : scope === 'BANDEJA' ? (q.assigned_approver_id === me.id || adm) : true) && (!status || q.status === status))
      .sort((a, b) => (a.status !== 'PENDIENTE') - (b.status !== 'PENDIENTE') || b.updated_at.localeCompare(a.updated_at)).slice(offset, offset + Math.min(limit, 100)).map(q => this._comView(q, true));
  },
  // «CONSULTAR APROBACIÓN» (= com_order_alerts): solicitudes de los pedidos de la hoja (la más reciente, salvo CANCELADA) y EN CURSO de sus clientes
  async comOrderAlerts(orders, cuits) {
    // LECTURA AISLADA: copia propia del almacenamiento, SIN reemplazar this.db (me()/_refresh() recargan la base compartida de la demo y pisaban
    // operaciones en curso, p. ej. la NOC de la ventana de publicación). Mismo ALCANCE y DEDUPLICACIÓN que com_order_alerts (auditoría B-01/B-02).
    this._net && this._net();   // permite simular sin conexión (O-01)
    const ses = await this.getSession(), snap = (this._load && this._load()) || this.db || {};
    const me = ses && (snap.users || []).find(u => u.id === ses.userId);
    if (!me || me.status !== 'ACTIVO') throw E('FORBIDDEN');
    const todas = me.role === 'ADMIN' || hasPerm(me, 'com.track'), aprob = hasPerm(me, 'com.approve'), propias = hasPerm(me, 'com.request');
    if (!(todas || aprob || propias)) throw E('FORBIDDEN');
    const O = new Set((orders || []).map(x => String(x || '').trim().toUpperCase()).filter(Boolean)), C = new Set((cuits || []).map(digits).filter(x => [7, 8, 11].includes(x.length)));
    if (O.size > 300 || C.size > 300) throw E('TOO_MANY', 'máximo 300 pedidos y 300 clientes por consulta');
    const ref = q => String(q.order_ref || '').trim().toUpperCase(), key = q => ref(q) || 'id:' + q.id;
    // 1) alcance por registro: todas (Administrador / Despacho), asignadas (aprobador), propias (Comercial)
    const scope = ((snap.com || {}).requests || []).filter(q => q.status !== 'CANCELADA' && (todas || (aprob && q.assigned_approver_id === me.id) || (propias && q.requested_by === me.id)));
    // 2) UNA política: la MÁS RECIENTE por número de pedido (fecha y, a igual fecha, número correlativo), para ambas coincidencias
    const best = {}; scope.forEach(q => { const b = best[key(q)]; if (!b || q.created_at > b.created_at || (q.created_at === b.created_at && q.number > b.number)) best[key(q)] = q; });
    return Object.values(best).filter(q => O.has(ref(q)) || (['PENDIENTE', 'DEVUELTA', 'REVISION', 'DEVUELTA_REVISION'].includes(q.status) && C.has(digits(q.client.cuit))))
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.number.localeCompare(a.number))
      .map(q => ({ number: q.number, kind: q.kind, status: q.status, order_ref: q.order_ref, match: O.has(ref(q)) ? 'PEDIDO' : 'CLIENTE', client: q.client.razon_social, cuit: q.client.cuit,
        created_at: q.created_at, decided_at: q.decided_at, alert: ['PENDIENTE', 'DEVUELTA', 'RECHAZADA', 'REVISION', 'DEVUELTA_REVISION'].includes(q.status) ? 'CONSULTAR APROBACIÓN' : null,
        final_terms: ['APROBADA', 'APROBADA_MOD'].includes(q.status) ? q.final_terms : null }));
  },
  // ===== ALARMA URGENTE (demo) · mismas reglas que el servidor; el escalamiento usa el reloj, como el servidor (aquí: al consultar) =====
  // B-AL-03: SOLO la configuración EXPLÍCITA; nunca se amplía automáticamente a otros usuarios (= servidor)
  _alarmInitial() { const c = this.db.com, u = (this.db.users || []).find(x => x.id === (c.alarmCfg && c.alarmCfg.initial_user) && x.status === 'ACTIVO' && hasPerm(x, 'com.approve')); return u ? u.id : null; },
  _alarmEscalation() { const c = this.db.com; return ((c.alarmCfg && c.alarmCfg.escalation_users) || []).filter(id => (this.db.users || []).some(u => u.id === id && u.status === 'ACTIVO' && u.role === 'ADMIN' && !(u.disabled_modules || []).includes('COMERCIAL'))); },
  _alarmEvent(a, kind, actor, extra) { (this.db.com.alarmEvents = this.db.com.alarmEvents || []).push({ alarm_id: a.id, kind, actor_id: actor || null, at: new Date().toISOString(), ...(extra || {}) }); },
  _alarmNotify(a, userId, type, title, body, actor) { const c = this.db.com, n = { id: 'an-' + ((c.alarmNotifs || []).length + 1), user_id: userId, type, title, body, at: new Date().toISOString() };
    (c.alarmNotifs = c.alarmNotifs || []).push(n); this._alarmEvent(a, 'NOTIFICADO', actor, { recipient_id: userId, notification_id: n.id, tipo: type }); },
  // ===== ALARMA AUTOMÁTICA EN CIRCUITO al llegar una solicitud (= servidor 20261214000100): titular → Gabriela → Wilfredo, 1 minuto c/u, y vuelve a empezar =====
  _alarmOk(id) { return !!id && (this.db.users || []).some(u => u.id === id && u.status === 'ACTIVO' && hasPerm(u, 'com.approve')); },
  _alarmChain(q) { const cfg = this.db.com.alarmCfg || {}, pref = (cfg.request_chain || []).filter(id => this._alarmOk(id));
    const L = [this._alarmOk(q.assigned_approver_id) ? q.assigned_approver_id : this._alarmInitial(), ...(pref.length ? pref : [...this._alarmEscalation(), this._alarmInitial()])];
    return L.filter((u, i) => this._alarmOk(u) && L.indexOf(u) === i); },
  _alarmTurn(a, t) { const k = Math.max(0, Math.floor((t - Date.parse(a.chain_start)) / 1000 / a.chain_step)); return { k, user: a.chain[k % a.chain.length], next: a.chain[(k + 1) % a.chain.length],
    cambia: new Date(Date.parse(a.chain_start) + (k + 1) * a.chain_step * 1000).toISOString() }; },
  _alarmText(q) { return 'Autorización ' + q.number + ' · ' + (q.kind === 'ECHEQ' ? 'Aceptación de E-CHEQ' : 'Financiación propia') + ' · ' + q.client.razon_social + ' · tocá para ATENDER'; },
  _alarmForRequest(q, me) { const c = this.db.com, st = c.settings || {}; if (st.alarm_new_request === false || q.status !== 'PENDIENTE') return null;
    const ch = this._alarmChain(q); if (!ch.length) return null; c.alarms = c.alarms || [];
    const step = st.alarm_request_step_seconds || 60, now = new Date().toISOString();
    let a = c.alarms.find(x => x.request_id === q.id && x.status === 'PENDIENTE_ATENCION');
    if (a) { Object.assign(a, { chain: ch, chain_start: now, chain_step: step, chain_turn: 0, initial_user: ch[0], escalated_to: ch.slice(1), escalated_at: a.escalated_at || now }); a.version++; this._alarmEvent(a, 'CIRCUITO_REINICIADO', me.id, { circuito: ch }); }
    else { a = { id: 'alr-' + (c.alarms.length + 1), number: 'ALR-' + String(c.alarms.length + 1).padStart(6, '0'), order_ref: q.number, sheet_key: 'AUTORIZACION', request_id: q.id,
      branch: q.branch || q.cartera_label, client_name: q.client.razon_social, client_cuit: q.client.cuit, client_source: 'SOLICITUD_COMERCIAL', reason: 'Nueva solicitud comercial: revisarla y aprobarla o rechazarla.', raised_by: me.id,
      raised_at: now, initial_user: ch[0], escalate_at: now, escalated_at: now, escalated_to: ch.slice(1), chain: ch, chain_start: now, chain_step: step, chain_turn: 0, status: 'PENDIENTE_ATENCION', attended_by: null, attended_at: null, op_id: 'AUTO:' + q.id, version: 1 };
      c.alarms.push(a); this._alarmEvent(a, 'CREADA', me.id, { origen: 'NUEVA', solicitud: q.number, automatica: true, circuito: ch }); }
    this._alarmNotify(a, ch[0], 'COM_ALARMA', 'NUEVA SOLICITUD COMERCIAL', this._alarmText(q), me.id); return a; },
  _alarmRotateDue() { const c = this.db.com, t = Date.now(); let n = 0;
    (c.alarms || []).filter(a => a.status === 'PENDIENTE_ATENCION' && a.chain && this._alarmTurn(a, t).k > (a.chain_turn || 0)).forEach(a => { const tu = this._alarmTurn(a, t), q = c.requests.find(x => x.id === a.request_id);
      a.chain_turn = tu.k; a.version++; this._alarmEvent(a, 'TURNO', null, { recipient_id: tu.user, turno: tu.k + 1 });
      this._alarmNotify(a, tu.user, 'COM_ALARMA', tu.k >= a.chain.length ? 'NUEVA SOLICITUD COMERCIAL · SIN ATENDER' : 'NUEVA SOLICITUD COMERCIAL', q ? this._alarmText(q) : 'Autorización ' + a.order_ref, null); n++; });
    return n; },
  _alarmEscalateDue() { const c = this.db.com, now = Date.now(); let n = this._revDue(null) + this._hoursReturnDue() + this._alarmRotateDue() + (this._cuotaDue ? this._cuotaDue() : 0);   // 16/12: cuotas a cobrar
    (c.alarms || []).filter(a => a.status === 'PENDIENTE_ATENCION' && !a.escalated_at && Date.parse(a.escalate_at) <= now).forEach(a => {
      a.escalated_at = new Date().toISOString(); a.escalated_to = this._alarmEscalation().filter(x => x !== a.initial_user); a.version++;
      if (!a.escalated_to.length) {   // sin ampliación: error registrado, aviso a Wilfredo y a quien la pidió; la alarma SIGUE pendiente
        this._alarmEvent(a, 'ESCALAMIENTO_SIN_DESTINATARIOS', null, { motivo: 'ningún destinatario de escalamiento configurado está ACTIVO' });
        [a.initial_user, a.raised_by].forEach(u => this._alarmNotify(a, u, 'COM_ALARMA_ESCALADA', 'ALARMA COMERCIAL SIN ESCALAMIENTO', (a.sheet_key === 'AUTORIZACION' ? 'Autorización ' : 'Pedido ') + a.order_ref + ' · no hay destinatarios de escalamiento activos', null)); n++; return; }
      this._alarmEvent(a, 'ESCALADA', null, { destinatarios: a.escalated_to });
      a.escalated_to.forEach(u => this._alarmNotify(a, u, 'COM_ALARMA_ESCALADA', 'APROBACIÓN COMERCIAL URGENTE · ESCALADA', (a.sheet_key === 'AUTORIZACION' ? 'Autorización ' : 'Pedido ') + a.order_ref + ' · sin atender en 3 minutos · tocá para ATENDER', null)); n++; });
    return n; },
  _alarmView(a, me) { const lab = id => this._comName(id); return { id: a.id, number: a.number, order_ref: a.order_ref, sheet_key: a.sheet_key, client: a.client_name, cuit: a.client_cuit, client_source: a.client_source,
    branch: a.branch, reason: a.reason, raised_by: lab(a.raised_by), raised_at: a.raised_at, initial_user: lab(a.initial_user), escalate_at: a.escalate_at, escalated_at: a.escalated_at,
    escalated_to: (a.escalated_to || []).map(lab), status: a.status, attended_by: lab(a.attended_by), attended_at: a.attended_at, seconds_to_attend: a.seconds_to_attend, version: a.version,
    request: a.request_id ? (() => { const q = this.db.com.requests.find(x => x.id === a.request_id); return q ? { id: q.id, number: q.number, status: q.status } : null; })() : null,
    revision_comercial: !!a.review_stage, cuotas: a.cuota_items || null, cuota_slot: a.cuota_slot || null, receipt_id: a.receipt_id || null,   // 16/12 · 23/12: recibo
    ring: a.status === 'PENDIENTE_ATENCION' && (!a.cuota_slot || me.id === a.initial_user) && (me.id === a.initial_user || (a.escalated_to || []).includes(me.id)) && (!!a.cuota_slot || (a.sheet_key === 'RECIBO' && hasPerm(me, 'rec.treasury')) || hasPerm(me, 'com.approve') || (a.review_stage && this._revCan(me))) && (!a.chain || this._alarmTurn(a, Date.now()).user === me.id),
    circuito: a.chain ? (() => { const tu = this._alarmTurn(a, Date.now()); return { turno: lab(tu.user), siguiente: lab(tu.next), segundos: a.chain_step, cambia_a_las: tu.cambia, nueva_solicitud: true }; })() : null,
    can_attend: a.status === 'PENDIENTE_ATENCION' && !!this._alarmRole(a, me) && this._alarmRole(a, me) !== 'SOLICITANTE' }; },
  // ALARMA URGENTE DESDE LA SOLICITUD (= servidor 001300): sesión/rol → idempotencia → solicitud → PENDIENTE → motivo → UNA activa por solicitud → alta
  async comAlarmRaiseRequest(requestId, reason, opId) {
    this._net && this._net(); const me = await this._comMe(), c = this._com();
    const despacho = hasPerm(me, 'com.track') || this._comAdmin(me);   // 04/12: también el Comercial (SOLO su solicitud: se verifica al leerla)
    if (!(despacho || hasPerm(me, 'com.request')) || !requestId) throw E('FORBIDDEN');
    if (!opId || String(opId).trim().length < 6) throw E('BAD_OP', 'falta el identificador de la operación');
    c.alarms = c.alarms || []; c.alarmOps = c.alarmOps || {}; const key = 'SOL:' + requestId, prev = c.alarmOps[opId];
    if (prev) {
      if (prev.user === me.id && prev.ref === key && prev.sheet === 'AUTORIZACION') return { ...prev.result, repeated: true };
      return { ok: false, code: 'OP_ID_CONFLICT', message: 'Ese identificador de operación ya se usó para otra operación. Reintentá desde la pantalla.' };
    }
    const q = c.requests.find(x => x.id === requestId); if (!q) throw E('FORBIDDEN');
    if (!despacho && q.requested_by !== me.id) throw E('FORBIDDEN');   // ajena = inexistente
    if (q.status !== 'PENDIENTE') {
      const result = { ok: false, code: 'NOT_PENDING', status: q.status, number: q.number, message: 'La autorización ' + q.number + ' ya no está pendiente de aprobación (' + q.status + '). No se envió la alarma.' };
      c.alarmOps[opId] = { user: me.id, ref: key, sheet: 'AUTORIZACION', alarm_id: null, result }; this._save(); return { ...result, repeated: false };
    }
    if (String(reason || '').trim().length < 10) throw E('REASON_REQUIRED', 'indicá el motivo (al menos 10 caracteres)');
    // una alarma ACTIVA por AUTORIZACIÓN, identificada SOLO por su request_id (= servidor): otra autorización con el mismo pedido tiene la suya
    const act = c.alarms.find(a => a.status === 'PENDIENTE_ATENCION' && a.request_id === q.id);
    if (act) {
      const result = { ok: true, existing: true, id: act.id, number: act.number, status: act.status, raised_at: act.raised_at, raised_by: this._comName(act.raised_by), escalated_at: act.escalated_at, initial_user: this._comName(act.initial_user) };
      c.alarmOps[opId] = { user: me.id, ref: key, sheet: 'AUTORIZACION', alarm_id: act.id, result };
      this._alarmEvent(act, 'DUPLICADA_EXISTENTE', me.id, { origen: 'SOLICITUD', op_id: opId }); this._save(); return { ...result, repeated: false };
    }
    let ini, origen, motivoResp = null; const asg = (this.db.users || []).find(u => u.id === q.assigned_approver_id && u.status === 'ACTIVO' && hasPerm(u, 'com.approve'));
    if (despacho) { ini = this._alarmInitial(); origen = 'CONFIGURADO'; }
    else if (asg) { ini = asg.id; origen = 'APROBADOR_ASIGNADO'; }
    else { ini = this._alarmInitial(); origen = 'RESPALDO_CONFIGURADO'; motivoResp = q.assigned_approver_id ? 'el aprobador asignado no está activo o no tiene permiso de aprobación' : 'la autorización no tiene aprobador asignado'; }
    if (!ini) throw E('ALARM_NOT_CONFIGURED', origen === 'RESPALDO_CONFIGURADO' ? motivoResp + ' y falta configurar (o no está activo) el destinatario de respaldo de la alarma. Avisá al Administrador General.' : 'falta configurar (o no está activo) el destinatario inicial de la alarma. Avisá al Administrador General.');
    if (!this._alarmEscalation().length) throw E('ALARM_NOT_CONFIGURED', 'faltan destinatarios de escalamiento activos configurados. Avisá al Administrador General.');
    const now = new Date(), a = { id: 'alr-' + (c.alarms.length + 1), number: 'ALR-' + String(c.alarms.length + 1).padStart(6, '0'), order_ref: q.number, sheet_key: 'AUTORIZACION', request_id: q.id,
      branch: q.branch || q.cartera_label, client_name: q.client.razon_social, client_cuit: q.client.cuit, client_source: 'SOLICITUD_COMERCIAL', reason: String(reason).trim(), raised_by: me.id,
      raised_at: now.toISOString(), initial_user: ini, escalate_at: new Date(now.getTime() + 180000).toISOString(), escalated_at: null, escalated_to: [], status: 'PENDIENTE_ATENCION', attended_by: null, attended_at: null, op_id: opId, version: 1 };
    c.alarms.push(a); this._alarmEvent(a, 'CREADA', me.id, { origen: 'SOLICITUD', solicitud: q.number, motivo: a.reason, pedida_por: despacho ? 'DESPACHO' : 'COMERCIAL', destinatario_inicial: origen, motivo_respaldo: motivoResp });
    this._alarmNotify(a, ini, 'COM_ALARMA', 'APROBACIÓN COMERCIAL URGENTE', 'Autorización ' + q.number + (a.client_name ? ' · ' + a.client_name : '') + ' · solicitada por ' + me.full_name + ' · tocá para ATENDER', me.id);
    const result = { ok: true, existing: false, id: a.id, number: a.number, status: 'PENDIENTE_ATENCION', escalate_at: a.escalate_at, raised_at: a.raised_at, raised_by: this._comName(me.id),
      initial_user: this._comName(ini), initial_source: origen, backup_reason: motivoResp, delivery: this._alarmDelivery(a) };
    c.alarmOps[opId] = { user: me.id, ref: key, sheet: 'AUTORIZACION', alarm_id: a.id, result };
    this._save(); return { ...result, repeated: false };
  },
  async comRequestAlarm(requestId) {
    const me = await this._comMe(), c = this._com(), q = c.requests.find(x => x.id === requestId);
    if (!q || !(hasPerm(me, 'com.track') || this._comAdmin(me) || (q.requested_by === me.id && hasPerm(me, 'com.request')) || (q.assigned_approver_id === me.id && hasPerm(me, 'com.approve')))) throw E('FORBIDDEN');
    if (this._alarmEscalateDue && this._alarmEscalateDue()) this._save();
    const L = (c.alarms || []).filter(a => a.request_id === q.id)   // SOLO las de ESTA autorización
      .sort((x, y) => (y.status === 'PENDIENTE_ATENCION') - (x.status === 'PENDIENTE_ATENCION') || y.raised_at.localeCompare(x.raised_at)), a = L[0];
    if (!a) return null;
    return { id: a.id, number: a.number, status: a.status, origen: a.sheet_key === 'AUTORIZACION' ? 'SOLICITUD' : 'REVISAR', raised_by: this._comName(a.raised_by), raised_at: a.raised_at,
      initial_user: this._comName(a.initial_user), escalated_at: a.escalated_at, attended_by: a.attended_by ? this._comName(a.attended_by) : null, attended_at: a.attended_at, request_status: q.status,
      raised_by_role: (() => { const u = (this.db.users || []).find(x => x.id === a.raised_by); return u && hasPerm(u, 'com.track') ? 'DESPACHO' : u && u.role === 'ADMIN' ? 'ADMINISTRADOR' : 'COMERCIAL'; })(),
      finished: (() => { const e = (c.alarmEvents || []).filter(x => x.alarm_id === a.id && x.kind === 'CANCELADA' && x.motivo === 'FINALIZADA_POR_RESOLUCION').pop(); return e ? { at: e.at, estado: e.estado, resolvio: e.resolvio } : null; })(),
      delivery: this._alarmDelivery(a),
      can_raise: q.status === 'PENDIENTE' && a.status !== 'PENDIENTE_ATENCION' && (hasPerm(me, 'com.track') || this._comAdmin(me) || (q.requested_by === me.id && hasPerm(me, 'com.request'))) };
  },
  async comAlarmRequestDetail(alarmId) {
    const me = await this._comMe(), c = this._com(), a = (c.alarms || []).find(x => x.id === alarmId);
    if (!a || !this._alarmRole(a, me)) throw E('FORBIDDEN');
    const q = c.requests.find(x => x.id === a.request_id); if (!q) throw E('NOT_LINKED', 'la alarma no está vinculada a una autorización');
    return { alarm: this._alarmView(a, me), request: this._comView(q, this._comAdmin(me) || this._comViewer(me) || q.requested_by === me.id || q.assigned_approver_id === me.id || (this._revCan(me) && [q.review_by, q.reviewed_by].includes(me.id))) };
  },
  async comAlarmRaise(order, sheet, client, cuit, reason, opId) {
    this._net && this._net(); const me = await this._comMe(), c = this._com();
    if (!(hasPerm(me, 'com.track') || this._comAdmin(me))) throw E('FORBIDDEN');
    const ref = String(order || '').trim().toUpperCase(); if (!ref || !String(sheet || '').trim()) throw E('BAD_ORDER', 'indicá el pedido y la hoja');
    if (String(reason || '').trim().length < 10) throw E('REASON_REQUIRED', 'indicá el motivo (al menos 10 caracteres)');
    const RS = this.db.reservations || {}, res = Object.keys(RS).find(k => k.trim().toUpperCase() === ref && RS[k].sheet_key === sheet);
    if (!res) throw E('ORDER_NOT_IN_SHEET', 'el pedido no pertenece a esa hoja');
    c.alarms = c.alarms || []; c.alarmOps = c.alarmOps || {};
    // B-W02 (= servidor V4): el op_id es OBLIGATORIO y queda REGISTRADO con usuario, pedido, hoja y RESULTADO (también si devolvió la alarma ACTIVA).
    // Repetirlo devuelve el resultado guardado aunque la alarma ya fue atendida; reutilizarlo para otra operación se rechaza SIN datos y se registra.
    if (!opId) throw E('OP_ID_REQUIRED', 'falta el identificador de operación');
    const prev = c.alarmOps[opId];
    if (prev) {
      if (prev.user === me.id && prev.ref === ref && prev.sheet === sheet) return { ...prev.result, repeated: true };
      const x = c.alarms.find(a => a.id === prev.alarm_id); if (x) this._alarmEvent(x, 'OP_ID_REUTILIZADO_RECHAZADO', me.id, { op_id: opId, pedido_pedido: String(order).trim(), hoja_pedida: sheet });
      (this.db.auditLog = this.db.auditLog || []).push({ actor_id: me.id, action: 'COM_ALARM_OP_ID_REUSE', target_id: prev.alarm_id, at: new Date().toISOString() }); this._save();
      return { ok: false, code: 'OP_ID_CONFLICT', message: 'Ese identificador de operación ya se usó para otra operación. Reintentá desde la pantalla.' };
    }
    const qref = c.requests.filter(x => x.status !== 'CANCELADA' && String(x.order_ref || '').trim().toUpperCase() === ref).sort((x, y) => y.created_at.localeCompare(x.created_at) || y.number.localeCompare(x.number))[0];
    // (= servidor, corrección Work 2) con autorización: SOLO su alarma (request_id) o, si no tiene, una de PEDIDO sin autorización; sin autorización: solo de pedido
    const delPedido = () => c.alarms.find(a => a.status === 'PENDIENTE_ATENCION' && !a.request_id && a.order_ref.trim().toUpperCase() === ref);
    const act = qref ? (c.alarms.find(a => a.status === 'PENDIENTE_ATENCION' && a.request_id === qref.id) || delPedido()) : delPedido();
    if (act) {
      // alcance: quien NO puede ver esa alarma recibe una respuesta MÍNIMA (sin id ni número)
      const ve = !!this._alarmRole(act, me);
      const result = ve ? { id: act.id, number: act.number, status: act.status, existing: true } : { existing: true, status: 'PENDIENTE_ATENCION' };
      c.alarmOps[opId] = { user: me.id, ref, sheet, alarm_id: act.id, result };
      this._alarmEvent(act, 'DUPLICADA_EXISTENTE', me.id, { motivo: String(reason).trim(), op_id: opId }); this._save(); return { ...result, repeated: false };
    }
    const ini = this._alarmInitial(); if (!ini) throw E('ALARM_NOT_CONFIGURED', 'falta configurar (o no está activo) el destinatario inicial de la alarma. Avisá al Administrador General.');
    if (!this._alarmEscalation().length) throw E('ALARM_NOT_CONFIGURED', 'faltan destinatarios de escalamiento activos configurados. Avisá al Administrador General.');
    const q = qref;   // la autorización se resolvió UNA vez arriba; el vínculo usa la MISMA
    const now = new Date(), a = { id: 'alr-' + (c.alarms.length + 1), number: 'ALR-' + String(c.alarms.length + 1).padStart(6, '0'), order_ref: String(order).trim(), sheet_key: sheet, request_id: q ? q.id : null,
      branch: q ? (q.branch || q.cartera_label) : null, client_name: q ? q.client.razon_social : String(client || '').slice(0, 160), client_cuit: q ? q.client.cuit : (digits(cuit) || null),
      client_source: q ? 'SOLICITUD_COMERCIAL' : 'DECLARADO_POR_DESPACHO', reason: String(reason).trim(), raised_by: me.id, raised_at: now.toISOString(), initial_user: ini,
      escalate_at: new Date(now.getTime() + 180000).toISOString(), escalated_at: null, escalated_to: [], status: 'PENDIENTE_ATENCION', attended_by: null, attended_at: null, op_id: opId || null, version: 1 };
    c.alarms.push(a); this._alarmEvent(a, 'CREADA', me.id, { pedido: a.order_ref, hoja: a.sheet_key, motivo: a.reason });
    c.alarmOps[opId] = { user: me.id, ref, sheet, alarm_id: a.id, result: { id: a.id, number: a.number, status: 'PENDIENTE_ATENCION', escalate_at: a.escalate_at } };
    this._alarmNotify(a, ini, 'COM_ALARMA', 'APROBACIÓN COMERCIAL URGENTE', 'Pedido ' + a.order_ref + ' · solicitada por ' + me.full_name + ' · tocá para ATENDER', me.id);
    this._save(); return { id: a.id, number: a.number, status: a.status, repeated: false, escalate_at: a.escalate_at };
  },
  async comAlarmAttend(id, version) {
    this._net && this._net(); const me = await this._comMe(), c = this._com(); this._alarmEscalateDue();
    const a = (c.alarms || []).find(x => x.id === id); if (!a) throw E('NOT_FOUND');
    const r0 = this._alarmRole(a, me), como = r0 === 'SOLICITANTE' ? null : r0;
    if (!como) { this._alarmEvent(a, 'INTENTO_ATENDER_RECHAZADO', me.id, { motivo: 'sin autorización' }); this._save(); return { ok: false, code: 'FORBIDDEN', message: 'No sos destinatario de esta alarma.' }; }
    if (a.status === 'CANCELADA') { const q = c.requests.find(x => x.id === a.request_id); return { ok: false, code: 'FINALIZADA', id: a.id, number: a.number, status: a.status, request_id: a.request_id,
      message: 'La alarma ' + a.number + ' finalizó: la autorización ' + (q ? q.number + ' ya se resolvió (' + q.status + ')' : 'ya se resolvió') + '. No hace falta atenderla.' }; }
    if (a.status !== 'PENDIENTE_ATENCION') { this._save(); throw E('CONFLICT', 'la alarma ya fue atendida por ' + (this._comName(a.attended_by) || '—')); }   // O-AL-05: solo si ya fue atendida
    Object.assign(a, { status: 'ATENDIDA', attended_by: me.id, attended_at: new Date().toISOString(), attended_as: como, seconds_to_attend: Math.round((Date.now() - Date.parse(a.raised_at)) / 1000), version: a.version + 1 });
    this._alarmEvent(a, 'ATENDIDA', me.id, { como, segundos: a.seconds_to_attend, escalada: !!a.escalated_at });
    [a.raised_by, a.initial_user, ...(a.escalated_to || [])].filter((u, i, L) => u && u !== me.id && L.indexOf(u) === i).forEach(u => this._alarmNotify(a, u, 'COM_ALARMA_ATENDIDA', 'Alarma comercial ATENDIDA', (a.sheet_key === 'AUTORIZACION' ? 'Autorización ' : 'Pedido ') + a.order_ref + ' · atendida por ' + me.full_name, me.id));
    this._save(); return { ok: true, id: a.id, number: a.number, status: a.status, attended_as: como, seconds_to_attend: a.seconds_to_attend, request_id: a.request_id };
  },
  async comMyAlarms() {
    this._net && this._net(); const me = await this._comMe(), c = this._com(); if (this._alarmEscalateDue()) this._save();
    const cut = Date.now() - 12 * 3600e3;
    return (c.alarms || []).filter(a => (a.status === 'PENDIENTE_ATENCION' || Date.parse(a.attended_at || 0) > cut) && !!this._alarmRole(a, me))
      .sort((x, y) => y.raised_at.localeCompare(x.raised_at)).map(a => this._alarmView(a, me));
  },
  async comAlarmHistory(from, to) {
    const me = await this._comMe(), c = this._com(); if (!this._comViewer(me)) throw E('FORBIDDEN');
    return (c.alarms || []).filter(a => arDay(a.raised_at) >= from && arDay(a.raised_at) <= to).map(a => ({ ...this._alarmView(a, me),
      resolucion_comercial: a.request_id ? (() => { const q = c.requests.find(x => x.id === a.request_id); return q ? { estado: q.status, resolvio: this._comName(q.decided_by), cuando: q.decided_at } : null; })() : null,
      eventos: (c.alarmEvents || []).filter(e => e.alarm_id === a.id).map(e => ({ kind: e.kind, at: e.at, actor: this._comName(e.actor_id), destinatario: this._comName(e.recipient_id), push: e.notification_id ? 'DEMO (sin envío real)' : null, detalle: e })) }));
  },
  async comAlarmSettings() {
    const me = await this._comMe(), c = this._com(); if (!this._comViewer(me)) throw E('FORBIDDEN'); const cfg = c.alarmCfg || { initial_user: null, escalation_users: [] }, pr = [];
    if (!cfg.initial_user) pr.push('Falta el destinatario inicial (la alarma no se puede pedir).'); else if (!this._alarmInitial()) pr.push('El destinatario inicial guardado NO está activo o no tiene permiso de aprobación.');
    if (!cfg.escalation_users.length) pr.push('Faltan destinatarios de escalamiento (la alarma no se puede pedir).');
    else if (this._alarmEscalation().length < cfg.escalation_users.length) pr.push('Algún destinatario de escalamiento guardado NO está activo: no se reemplaza automáticamente.');
    return { initial_user: cfg.initial_user, escalation_users: cfg.escalation_users.slice(), efectivos: { inicial: this._comName(this._alarmInitial()), escalamiento: this._alarmEscalation().map(id => this._comName(id)) },
      guardados: cfg.escalation_users.map(id => ({ id, nombre: this._comName(id), activo: (this.db.users || []).some(u => u.id === id && u.status === 'ACTIVO') })), problemas: pr, escala_en_segundos: 180 };
  },
  async comSetAlarmSettings(p) {
    const me = await this._comMe(), c = this._com(); if (!this._comAdmin(me)) throw E('FORBIDDEN'); const U = this.db.users || [];
    const ini = (p && p.initial_user) || null, esc = [...new Set((p && p.escalation_users) || [])];
    if (!ini || !esc.length) throw E('INCOMPLETE', 'elegí el destinatario inicial y al menos un destinatario de escalamiento');
    if (!U.some(u => u.id === ini && u.status === 'ACTIVO' && hasPerm(u, 'com.approve'))) throw E('BAD_RECIPIENT', 'el destinatario inicial debe estar ACTIVO y tener permiso de aprobación');
    if (esc.some(id => !U.some(u => u.id === id && u.status === 'ACTIVO' && u.role === 'ADMIN'))) throw E('BAD_RECIPIENT', 'el escalamiento solo puede dirigirse a Administradores Generales ACTIVOS');
    (this.db.auditLog = this.db.auditLog || []).push({ actor_id: me.id, action: 'COM_ALARM_SETTINGS', before: c.alarmCfg || null, after: { initial_user: ini, escalation_users: esc }, at: new Date().toISOString() });
    c.alarmCfg = { initial_user: ini, escalation_users: esc }; this._save(); return this.comAlarmSettings();
  },
  async comAlarmByNotification(nid) {
    const me = await this._comMe(), c = this._com(); if (this._alarmEscalateDue()) this._save();
    const e = (c.alarmEvents || []).find(x => x.notification_id === nid && x.recipient_id === me.id); if (!e) return null;
    const a = (c.alarms || []).find(x => x.id === e.alarm_id); return a && this._alarmRole(a, me) ? this._alarmView(a, me) : null;   // N-V4-01
  },
  // ===== V4 · historial completo (= com_history / com_request_detail): alcance en el «servidor» de la demo, filtros y cursor estable =====
  async comHistory(scope, filters, cursor, limit) {
    const me = await this._comMe(), c = this._com(), adm = this._comAdmin(me), f = filters || {}, lim = Math.max(1, Math.min(Number(limit) || 25, 100));
    if (!['MIS', 'BANDEJA', 'TODAS'].includes(scope)) throw E('BAD_SCOPE');
    if ((scope === 'MIS' && !hasPerm(me, 'com.request')) || (scope === 'BANDEJA' && !(hasPerm(me, 'com.approve') || adm)) || (scope === 'TODAS' && !(adm || this._comViewer(me)))) throw E('FORBIDDEN');
    if (cursor && (typeof cursor.c !== 'string' || typeof cursor.i !== 'string')) throw E('BAD_CURSOR');
    const norm = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(), qq = norm(f.q), qd = digits(f.q), st = Array.isArray(f.status) && f.status.length ? f.status : null;
    const key = q => [q.created_at, q.id], lt = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
    const L = c.requests.filter(q => ((scope === 'MIS' && q.requested_by === me.id) || (scope === 'BANDEJA' && (q.assigned_approver_id === me.id || adm)) || (scope === 'TODAS' && (adm || this._comViewer(me))))
      && (!cursor || lt(key(q), [cursor.c, cursor.i]))
      && (!f.q || norm(q.client.razon_social).includes(qq) || norm(q.client.nombre).includes(qq) || (qd.length >= 3 && digits(q.client.cuit).includes(qd)))
      && (!f.order_ref || String(q.order_ref || '').toUpperCase().includes(String(f.order_ref).trim().toUpperCase()))
      && (!f.number || q.number.toUpperCase().includes(String(f.number).trim().toUpperCase()))
      && (!f.from || arDay(q.created_at) >= f.from) && (!f.to || arDay(q.created_at) <= f.to)   // N-V4-05: día operativo argentino
      && (!st || st.includes(q.status)) && (!f.kind || q.kind === f.kind))
      .sort((a, b) => (b.created_at.localeCompare(a.created_at)) || (b.id.localeCompare(a.id)));
    const page = L.slice(0, lim);
    return { items: page.map(q => ({ id: q.id, number: q.number, kind: q.kind, status: q.status, order_ref: q.order_ref, client: q.client.razon_social, cuit: q.client.cuit,
      amount: (q.original_terms || q.current_terms || {}).amount, created_at: q.created_at, updated_at: q.updated_at || q.created_at, assigned_approver: this._comName(q.assigned_approver_id) })),
      has_more: L.length > lim, page_size: lim, next_cursor: L.length > lim ? { c: page[lim - 1].created_at, i: page[lim - 1].id } : null };
  },
  async comRequestDetail(id) {
    const me = await this._comMe(), c = this._com(), q = c.requests.find(x => x.id === id);
    // «no existe» y «no es tuya» responden IGUAL (no revela existencia)
    if (!q || !((q.requested_by === me.id && hasPerm(me, 'com.request')) || (q.assigned_approver_id === me.id && hasPerm(me, 'com.approve')) || this._comAdmin(me) || this._comViewer(me) || (this._revCan(me) && [q.review_by, q.reviewed_by].includes(me.id)))) throw E('FORBIDDEN');
    return this._comView(q, true);
  },
  async comMyAlarmsPage(limit) {
    const all = await this.comMyAlarms(), lim = Math.max(1, Math.min(Number(limit) || 20, 50));
    const ord = all.slice().sort((a, b) => ((b.status === 'PENDIENTE_ATENCION') - (a.status === 'PENDIENTE_ATENCION')) || b.raised_at.localeCompare(a.raised_at));
    return { items: ord.slice(0, lim), total_pending: all.filter(a => a.status === 'PENDIENTE_ATENCION').length, has_more: all.length > lim, page_size: lim };
  },
  async comAlarmHistoryPage(from, to, cursor, limit) {
    const all = (await this.comAlarmHistory(from || '0000-01-01', to || '9999-12-31')).sort((a, b) => b.raised_at.localeCompare(a.raised_at) || b.id.localeCompare(a.id));
    const lim = Math.max(1, Math.min(Number(limit) || 25, 100)), rest = cursor ? all.filter(a => a.raised_at < cursor.c || (a.raised_at === cursor.c && a.id < cursor.i)) : all, page = rest.slice(0, lim);
    return { items: page, has_more: rest.length > lim, page_size: lim, next_cursor: rest.length > lim ? { c: page[lim - 1].raised_at, i: page[lim - 1].id } : null };
  },
  async comSetKpiMode(mode, autorizacion) { const me = await this._comMe(), c = this._com(); if (!this._comAdmin(me)) throw E('FORBIDDEN'); if (!['PROVISORIO', 'DESHABILITADO'].includes(mode)) throw E('BAD_MODE');
    if (mode === 'PROVISORIO' && String(autorizacion || '').trim().length < 20) throw E('AUTORIZACION_REQUERIDA', 'indicá la referencia a la autorización expresa de Dirección General para reactivar el KPI');
    (this.db.auditLog = this.db.auditLog || []).push({ actor_id: me.id, action: 'COM_KPI_MODE', before: c.settings.kpi_mode || 'DESHABILITADO', after: mode, autorizacion: autorizacion || null, at: new Date().toISOString() });
    c.settings.kpi_mode = mode; this._save(); return { kpi_mode: mode }; },
  async comAlarmPushStatus() { const me = await this._comMe(), c = this._com(); if (!this._comAdmin(me)) throw E('FORBIDDEN'); const cfg = c.alarmCfg || { escalation_users: [] };
    return [cfg.initial_user && { rol: 'INICIAL', usuario: this._comName(cfg.initial_user), dispositivos_activos: 0 }, ...(cfg.escalation_users || []).map(u => ({ rol: 'ESCALAMIENTO', usuario: this._comName(u), dispositivos_activos: 0 }))].filter(Boolean); },
  async comMyPushDevices() { await this._comMe(); return { activos: 0, demo: true }; },
  async comTrack(q0, openOnly = false, limit = 20, offset = 0) {
    const me = await this._comMe(), c = this._com(); if (!(hasPerm(me, 'com.track') || this._comAdmin(me))) throw E('FORBIDDEN');
    const n = norm(q0), d = digits(q0);
    return c.requests.filter(q => (!openOnly || ['PENDIENTE', 'DEVUELTA'].includes(q.status)) && (!String(q0 || '').trim() || norm(q.client.razon_social).includes(n) || norm(q.client.nombre).includes(n)
      || (d.length >= 3 && (String(q.client.cuit || '').includes(d) || String(q.client.doc_number || '').includes(d))) || norm(q.order_ref).includes(n) || q.number.toUpperCase().includes(String(q0).toUpperCase())))
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(offset, offset + Math.min(limit, 50))
      .map(q => this._comView(q, q.requested_by === me.id || q.assigned_approver_id === me.id || this._comAdmin(me)));
  },
  async comNotifications() { const me = await this._comMe(), c = this._com(); return c.notifs.filter(n => n.user_id === me.id).slice().reverse().slice(0, 50); },
  async comSetSettings(p) { const me = await this._comMe(); if (!this._comAdmin(me)) throw E('FORBIDDEN'); const c = this._com();
    const s = { ...c.settings, ...Object.fromEntries(Object.entries(p || {}).filter(([k]) => k in c.settings && k !== 'email_enabled')) };
    if (![1, 2, 3, 6].includes(Number(s.kpi_months)) || !(Number(s.ceiling_pct) >= Number(s.floor_pct)) || Number(s.floor_pct) < 50) throw E('BAD_SETTINGS', 'parámetros inválidos');
    c.settings = { ...s, kpi_months: Number(s.kpi_months), floor_pct: Number(s.floor_pct), ceiling_pct: Number(s.ceiling_pct) }; this._save(); return c.settings; },
  async comSetRouting(key, userId) { const me = await this._comMe(); if (!this._comAdmin(me)) throw E('FORBIDDEN'); const c = this._com(), u = (this.db.users || []).find(x => x.id === userId);
    if (userId && !(u && u.status === 'ACTIVO' && hasPerm(u, 'com.approve'))) throw E('BAD_APPROVER', 'el aprobador debe estar ACTIVO y tener permiso de aprobación');
    if (!(key in c.routing)) throw E('BAD_CHANNEL'); c.routing[key] = userId || null; this._save(); return { channel_key: key, approver: this._comName(userId) }; },
  async comSetAssignment(userId, channel, branch, cartera) { const me = await this._comMe(); if (!this._comAdmin(me)) throw E('FORBIDDEN'); const c = this._com(), u = (this.db.users || []).find(x => x.id === userId);
    if (!u || u.role !== 'COMERCIAL') throw E('NOT_COMERCIAL', 'el usuario no tiene rol Comercial');
    c.assignments[userId] = channel === 'CARTERA' ? { channel, cartera_label: String(cartera || '').trim() || null } : { channel: 'SUCURSAL', branch }; this._save(); return { user_id: userId, channel }; },
  async comSetCompType(prefix, cls) { const me = await this._comMe(); if (!this._comAdmin(me)) throw E('FORBIDDEN'); const c = this._com(), p = String(prefix).toUpperCase(); c.compTypes[p] = cls;
    Object.values(c.docs).filter(d => d.prefix === p).forEach(d => { d.class = cls; if (d.status === 'SIN_CLASIFICAR') d.status = d.amount == null ? 'SIN_IMPORTE' : !d.date ? 'SIN_FECHA' : 'OK'; });
    c.issues.filter(i => i.kind === 'TIPO_SIN_CLASIFICAR' && i.detail.prefijo === p).forEach(i => { i.status = 'RESUELTA'; }); this._save(); return { prefix: p, class: cls }; },
  async comSourcesStatus() { const me = await this._comMe(); if (!this._comViewer(me)) throw E('FORBIDDEN'); const c = this._com(), ok = k => c.ingests.filter(i => i.kind === k && i.status === 'OK').sort((a, z) => a.at.localeCompare(z.at)).pop();
    const sc = ok('SC'), cc = ok('CC'), inc = {}; c.issues.filter(i => i.status === 'ABIERTA').forEach(i => { inc[i.kind] = (inc[i.kind] || 0) + 1; });
    const m1 = addMonths(monthStart(ymd(new Date())), -1);
    return { ultima_sc: sc && { at: sc.at, archivo: sc.file_name, stats: sc.stats }, ultima_cc: cc && { at: cc.at, archivo: cc.file_name }, errores: c.ingests.filter(i => i.status === 'ERROR').slice(-10).reverse().map(i => ({ at: i.at, kind: i.kind, archivo: i.file_name, error: i.error })),
      meses_cubiertos: Array.from({ length: 12 }, (_, i) => addMonths(m1, -i)).filter(m => this._comCovered(m)).sort(), incidencias: inc, tipos: Object.entries(c.compTypes).map(([prefijo, clase]) => ({ prefijo, clase })),
      clientes_sin_historial: c.clients.filter(x => x.status === 'ACTIVO' && (!x.cuit || !Object.values(c.docs).some(d => d.cuit === x.cuit))).length, source_verified: c.settings.kpi_source_verified };
  },
  async comReport(from, to) {
    const me = await this._comMe(); if (!this._comViewer(me)) throw E('FORBIDDEN'); const c = this._com(), R = c.requests.filter(q => arDay(q.created_at) >= from && arDay(q.created_at) <= to);
    const grp = (f, map) => Object.values(R.reduce((a, q) => { const k = f(q); (a[k] = a[k] || { key: k, items: [] }).items.push(q); return a; }, {})).map(map);
    const amt = (L, k) => r2(L.reduce((t, q) => t + Number((q[k] || {}).amount || 0), 0));
    return { por_tipo_estado: grp(q => q.kind + '|' + q.status, g => ({ tipo: g.items[0].kind, estado: g.items[0].status, cantidad: g.items.length, solicitado: amt(g.items, 'original_terms'), autorizado: amt(g.items, 'final_terms') })),
      por_aprobador: grp(q => (q.assigned_approver_id || '') + '|' + (q.decided_by || '') + '|' + (q.decided_as || ''), g => ({ asignado: this._comName(g.items[0].assigned_approver_id), resuelto_por: this._comName(g.items[0].decided_by), como: g.items[0].decided_as, cantidad: g.items.length,
        horas_promedio: g.items[0].decided_at ? r2(g.items.reduce((t, q) => t + (new Date(q.decided_at) - new Date(q.created_at)) / 36e5, 0) / g.items.length) : null })),
      por_canal: grp(q => q.channel + '|' + (q.branch || q.cartera_label || ''), g => ({ canal: g.items[0].channel, sucursal: g.items[0].branch, cartera: g.items[0].cartera_label, cantidad: g.items.length, autorizado: amt(g.items, 'final_terms') })),
      por_cliente: grp(q => q.client.razon_social, g => ({ cliente: g.key, cantidad: g.items.length, solicitado: amt(g.items, 'original_terms'), autorizado: amt(g.items, 'final_terms') })),
      por_mes: grp(q => q.created_at.slice(0, 7), g => ({ mes: g.key, cantidad: g.items.length, solicitado: amt(g.items, 'original_terms'), autorizado: amt(g.items, 'final_terms') })),
      modificaciones: R.filter(q => q.status === 'APROBADA_MOD' || c.events.some(e => e.request_id === q.id && e.kind === 'DEVUELTA_CON_MODIFICACIONES')).length,
      vencimientos: R.filter(q => ['APROBADA', 'APROBADA_MOD'].includes(q.status)).map(q => ({ numero: q.number, cliente: q.client.razon_social, tipo: q.kind, importe: q.final_terms.amount, vence: q.final_terms.last_due || q.final_terms.due_date })),
      concretado: 'Sin fuente que acredite la concreción (pago o e-cheq recibido): no se informa.', score_externo: 'XFact/Veraz: integración FUTURA. No se consulta ningún servicio externo.' };
  },
  // despachos por transportista y zona: SOLO con las hojas reales existentes (sin inventar destinos ni métricas)
  async comDispatchStats(from, to) {
    const me = await this._comMe(); if (!this._comViewer(me)) throw E('FORBIDDEN'); this._refresh();
    const R = (this.db.routes2 || []).filter(r => r.published_at && arDay(r.published_at) >= from && arDay(r.published_at) <= to), by = {};
    R.forEach(r => (r.stops || []).filter(s => (s.stop_type || 'PEDIDO') === 'PEDIDO').forEach(s => { const k = (r.carrier_name || r.carrier_id) + '|' + (s.zone || 'SIN ZONA'); by[k] = by[k] || { transportista: r.carrier_name || r.carrier_id, zona: s.zone || 'SIN ZONA', hojas: new Set(), paradas: 0, entregadas: 0 }; by[k].hojas.add(r.id); by[k].paradas++; if (s.outcome === 'ENTREGADO') by[k].entregadas++; }));
    return Object.values(by).map(x => ({ ...x, hojas: x.hojas.size })).sort((a, b) => b.paradas - a.paradas);
  },
  async comImportClients(fileName, sha, rows) { const me = await this._comMe(); if (!this._comAdmin(me)) throw E('FORBIDDEN', 'solo el Administrador General importa el padrón'); const c = this._com(); let nuevos = 0, act = 0, igual = 0; const rej = [];
    for (const r of rows || []) { if (!String(r.erp_id || '').trim() || !String(r.razon_social || '').trim()) { rej.push({ fila: r._row, motivo: 'SIN ID O SIN RAZÓN SOCIAL' }); continue; }
      const row = this._comClientRow(String(r.erp_id).trim(), String(r.razon_social).trim(), r.nombre, String(r.doc_type || '').toUpperCase(), r.doc_number, r.localidad), cur = c.clients.find(x => x.erp_id === row.erp_id);
      if (!cur) { c.clients.push(row); nuevos++; } else if (JSON.stringify([cur.razon_social, cur.doc_number, cur.doc_type]) === JSON.stringify([row.razon_social, row.doc_number, row.doc_type])) igual++; else { Object.assign(cur, { ...row, id: cur.id }); act++; } }
    this._comReviews(); this._save(); return { filas: (rows || []).length, nuevos, actualizados: act, sin_cambios: igual, rechazados: rej.length, en_revision: c.clients.filter(x => x.status === 'REVISION').length, total: c.clients.length }; },
  // ---------- PRE-APROBACIONES E-CHEQ (= servidor 20261211_preaprobaciones_echeq: mismas reglas sobre el almacenamiento local) ----------
  _pa(c) { c = c || this._com(); c.pa = c.pa || { receipts: [], susp: {}, uses: [], aliases: {}, log: [], imports: 0 }; return c.pa; },
  _paView(me) { return this._comAdmin(me) || hasPerm(me, 'com.request') || hasPerm(me, 'com.track'); },
  _paCfg(c) { c.settings = c.settings || {}; if (c.settings.echeq_margin_pct == null) c.settings.echeq_margin_pct = 20; if (!c.settings.echeq_v2_cutover) c.settings.echeq_v2_cutover = arDate(); return c.settings; },
  _paGroup(id, pa) { return [id, ...(pa.links || []).filter(l => l.a === id || l.b === id).map(l => l.a === id ? l.b : l.a)]; },
  _paAprob(cl, pa, c) { const ids = this._paGroup(cl.id, pa), cls = ids.map(i => c.clients.find(x => x.id === i)).filter(Boolean), out = [];
    cls.forEach(g => { const k = soloDigitos(g.cuit) || (g.doc_type === 'CUIT' ? soloDigitos(g.doc_number) : ''); if (k) out.push({ cuit: k, origen: g.id === cl.id ? 'CLIENTE' : 'CUENTA_VINCULADA', cuenta: g.razon_social });
      if (g.doc_type === 'DNI' && g.doc_number) out.push({ dni: soloDigitos(g.doc_number).padStart(8, '0'), origen: g.id === cl.id ? 'DNI' : 'DNI_VINCULADA', cuenta: g.razon_social }); });
    (pa.issuers || []).filter(x => ids.includes(x.client_id)).forEach(e => out.push({ cuit: e.cuit, origen: 'ADMINISTRACION', nota: e.note, fecha: e.at, cuenta: (c.clients.find(x => x.id === e.client_id) || {}).razon_social }));
    return out; },
  _paCuits(cl, pa) { return [...new Set([soloDigitos(cl.cuit), cl.doc_type === 'CUIT' ? soloDigitos(cl.doc_number) : ''].filter(Boolean).concat((pa.issuers || []).filter(x => x.client_id === cl.id).map(x => x.cuit)))]; },
  _paItem(cl, adm, c) { c = c || this._com(); const pa = this._pa(c), hoy = arDate(), cfg = this._paCfg(c);
    const aps = (c.requests || []).filter(r => r.client_id === cl.id && r.kind === 'ECHEQ' && ['APROBADA', 'APROBADA_MOD'].includes(r.status) && r.decided_at).sort((a, b) => a.decided_at < b.decided_at ? -1 : 1);
    const own = pa.receipts.filter(r => r.client_id === cl.id).map(r => ({ fecha: r.receipt_date, importe: r.amount, estado: r.estado })), grp = this._paGroup(cl.id, pa);
    const rec = pa.receipts.filter(r => grp.includes(r.client_id)).map(r => ({ fecha: r.receipt_date, importe: r.amount, estado: r.estado, propio: r.client_id === cl.id }));
    const sp = pa.susp[cl.id], e = estadoV2({ aprobaciones: aps.map(r => arDay(r.decided_at)), recibos: rec, propios: own, suspendida: !!(sp && sp.suspended), margen: cfg.echeq_margin_pct, corte: cfg.echeq_v2_cutover }, hoy);
    const ini = e.start_date && e.start_origin === 'APP' ? aps.find(r => arDay(r.decided_at) === e.start_date) : null, last = aps[aps.length - 1];
    return { id: cl.id, erp_id: cl.erp_id, razon_social: cl.razon_social, nombre: cl.nombre, cuit: cl.cuit, ...e, start_ref: ini ? ini.number : null,
      cb_date: own.map(r => r.fecha).sort().pop() || null, ap_date: last ? arDay(last.decided_at) : null, ap_number: last ? last.number : null, ap_by: last ? this._comName(last.decided_by) : null,
      ...(adm ? { susp_reason: sp && sp.suspended ? sp.reason : null, susp_at: sp && sp.suspended ? sp.at : null } : {}) }; },
  async comEcheqList(q, filter = 'TODOS', offset = 0, limit = 25) {
    const me = await this._comMe(); if (!this._paView(me)) throw E('FORBIDDEN'); const c = this._com(), adm = this._comAdmin(me), n = norm(q), d = digits(q), raw = String(q || '').trim();
    const L = c.clients.filter(x => x.status !== 'BAJA' && (!raw || x.erp_id === raw || (d.length >= 3 && ((x.doc_number || '').startsWith(d) || (x.cuit || '').startsWith(d))) || (n.length >= 2 && (x.search.startsWith(n) || x.search.includes(' ' + n)))))
      .map(x => this._paItem(x, adm, c)).filter(x => filter === 'TODOS' || x.status === filter)
      .map(x => ({ x, o: x.status === 'APROBADO' ? 0 : x.status === 'SUSPENDIDO' ? 1 : x.n_60 > 0 ? 2 : 3 }))
      .sort((a, b) => a.o - b.o || (a.x.start_date === null) - (b.x.start_date === null) || (a.x.start_date < b.x.start_date ? 1 : a.x.start_date > b.x.start_date ? -1 : 0) || a.x.razon_social.localeCompare(b.x.razon_social)).map(z => z.x);
    const lim = Math.max(1, Math.min(limit || 25, 50));
    const cfg = this._paCfg(c), hoy = arDate();
    return { total: L.length, offset, limit: lim, margin_pct: cfg.echeq_margin_pct, cheq_max_days: cfg.cheq_max_days, ventana: { desde: schedAddDays(hoy, -59), hasta: hoy }, items: L.slice(offset, offset + lim), pendientes: adm ? new Set(this._pa(c).receipts.filter(r => !r.client_id).map(r => norm(r.client_name))).size : null };
  },
  async comEcheqStatus(clientId) { const me = await this._comMe(); if (!this._paView(me)) throw E('FORBIDDEN'); const c = this._com(), cl = c.clients.find(x => x.id === clientId); if (!cl) throw E('CLIENT_NOT_FOUND'); return this._paItem(cl, this._comAdmin(me), c); },
  async comEcheqImport(fileName, sha, rows, meta, confirm) {
    const me = await this._comMe(); if (!this._comAdmin(me)) throw E('FORBIDDEN', 'solo el Administrador General importa valores en cartera'); const c = this._com(), pa = this._pa(c), hoy = arDate();
    const key = r => String(r.receipt_no || '').trim().replace(/\s+/g, ' ').toUpperCase() + '|' + norm(r.bank) + '|' + String(r.cheque_no || '').trim(), seen = new Set(), V = [], desc = [];
    let dup = 0, ya = 0;
    for (const r of rows || []) { const mot = !String(r.client_name || '').trim() ? 'SIN_CLIENTE' : !String(r.receipt_no || '').trim() ? 'SIN_RECIBO' : !r.receipt_date ? 'SIN_FECHA_RECIBO' : r.receipt_date > hoy ? 'FECHA_FUTURA' : null;
      if (mot) { desc.push({ fila: r.fila, motivo: mot }); continue; } const k = key(r); if (seen.has(k)) { dup++; continue; } seen.add(k);
      const nn = norm(r.client_name), cands = c.clients.filter(x => x.status !== 'BAJA' && norm(x.razon_social) === nn), cid = pa.aliases[nn] || (cands.length === 1 ? cands[0].id : null);
      const exr = pa.receipts.find(x => x.row_key === k), ex = !!exr; if (ex) ya++; V.push({ ...r, k, nn, client_id: cid, ident: cid ? 'OK' : cands.length > 1 ? 'AMBIGUO' : 'SIN_COINCIDENCIA', existe: ex, cambiaEstado: !!(exr && r.estado && r.estado !== exr.estado) }); }
    const nuevos = {}; V.filter(x => x.client_id && !x.existe).forEach(x => { if (!nuevos[x.client_id] || x.receipt_date > nuevos[x.client_id]) nuevos[x.client_id] = x.receipt_date; });
    const prev = id => pa.receipts.filter(r => r.client_id === id).map(r => r.receipt_date).sort().pop() || null, ks = Object.keys(nuevos);
    const errs = {}; V.filter(x => !x.client_id).forEach(x => { errs[x.nn] = errs[x.nn] || { cliente: x.client_name, motivo: x.ident, filas: 0 }; errs[x.nn].filas++; });
    const res = { echeq_recibidos: (rows || []).length, validos: (rows || []).length - desc.length, descartados: desc.length, descartes: desc.slice(0, 50), duplicados_archivo: dup, ya_importados: ya,
      a_guardar: V.filter(x => !x.existe).length, clientes: new Set(V.map(x => x.client_id || 'N:' + x.nn)).size, clientes_identificados: new Set(V.filter(x => x.client_id).map(x => x.client_id)).size,
      nuevos_antecedentes: ks.filter(id => !prev(id)).length, antecedentes_actualizados: ks.filter(id => prev(id) && nuevos[id] > prev(id)).length,
      sin_cambio_fecha_anterior: ks.filter(id => prev(id) && nuevos[id] <= prev(id)).length, estado_actualizado: V.filter(x => x.cambiaEstado).length, errores_identificacion: Object.values(errs) };
    if (!confirm) return { ...res, vista_previa: true };
    const imp = ++pa.imports; V.filter(x => !x.existe).forEach(x => pa.receipts.push({ row_key: x.k, client_id: x.client_id, client_name: x.client_name, receipt_no: x.receipt_no, receipt_date: x.receipt_date, cheque_no: x.cheque_no, bank: x.bank, amount: x.amount, estado: x.estado || null, import_id: imp, at: new Date().toISOString() }));
    V.filter(x => x.cambiaEstado).forEach(x => { const r = pa.receipts.find(y => y.row_key === x.k); if (r) r.estado = x.estado; });
    pa.log.unshift({ fecha: new Date().toISOString(), accion: 'ECHEQ_IMPORTACION', usuario: this._comName(me.id), cliente: null, detalle: { archivo: fileName, ...res, descartes: undefined, errores_identificacion: undefined } });
    this._save(); return { ...res, vista_previa: false, import_id: imp };
  },
  async comEcheqSuspend(clientId, suspend, reason) { const me = await this._comMe(); if (!this._comAdmin(me)) throw E('FORBIDDEN', 'solo el Administrador General suspende o restablece');
    const c = this._com(), pa = this._pa(c), cl = c.clients.find(x => x.id === clientId); if (!cl) throw E('CLIENT_NOT_FOUND'); const why = String(reason || '').trim();
    if (suspend && !why) throw E('REASON_REQUIRED', 'indicá el motivo de la suspensión'); if (!!(pa.susp[clientId] && pa.susp[clientId].suspended) === !!suspend) return { ok: true, repeated: true };
    pa.susp[clientId] = { suspended: !!suspend, reason: why || null, at: new Date().toISOString(), by: me.id };
    pa.log.unshift({ fecha: new Date().toISOString(), accion: suspend ? 'ECHEQ_SUSPENDIDA' : 'ECHEQ_RESTABLECIDA', usuario: this._comName(me.id), cliente: cl.razon_social, detalle: { suspendida: !!suspend, motivo: why || null } });
    this._save(); return { ok: true, repeated: false }; },
  async comEcheqClient(clientId) { const me = await this._comMe(); if (!this._comViewer(me)) throw E('FORBIDDEN'); const c = this._com(), pa = this._pa(c), cl = c.clients.find(x => x.id === clientId); if (!cl) throw E('CLIENT_NOT_FOUND');
    return { ...this._paItem(cl, true, c), cianbox: pa.receipts.filter(r => r.client_id === clientId).sort((a, b) => a.receipt_date < b.receipt_date ? 1 : -1).slice(0, 20).map(r => ({ fecha: r.receipt_date, recibo: r.receipt_no, cheque: r.cheque_no, banco: r.bank, importe: r.amount, importado: r.at })),
      autorizaciones: (c.requests || []).filter(r => r.client_id === clientId && r.kind === 'ECHEQ' && ['APROBADA', 'APROBADA_MOD'].includes(r.status) && r.decided_at).slice(-10).reverse().map(r => ({ numero: r.number, estado: r.status, fecha: r.decided_at, autorizo: this._comName(r.decided_by), importe: (r.final_terms || r.current_terms || {}).amount })),
      usos: pa.uses.filter(u => u.client_id === clientId).slice(-10).reverse().map(u => ({ fecha: u.used_at, usuario: this._comName(u.used_by), pedido: u.order_ref, importe: u.terms.amount, vigente_hasta: u.valid_until })),
      suspensiones: pa.log.filter(l => l.cliente === cl.razon_social && /SUSPENDIDA|RESTABLECIDA/.test(l.accion)).slice(0, 10).map(l => ({ fecha: l.fecha, accion: l.accion, usuario: l.usuario, motivo: l.detalle.motivo })) }; },
  async comEcheqPending() { const me = await this._comMe(); if (!this._comViewer(me)) throw E('FORBIDDEN'); const g = {};
    this._pa(this._com()).receipts.filter(r => !r.client_id).forEach(r => { const k = norm(r.client_name); g[k] = g[k] || { cliente: r.client_name, filas: 0, ultima: r.receipt_date }; g[k].filas++; if (r.receipt_date > g[k].ultima) g[k].ultima = r.receipt_date; });
    return Object.values(g).sort((a, b) => a.ultima < b.ultima ? 1 : -1); },
  async comEcheqAssign(name, clientId) { const me = await this._comMe(); if (!this._comAdmin(me)) throw E('FORBIDDEN'); const c = this._com(), pa = this._pa(c), nn = norm(name), cl = c.clients.find(x => x.id === clientId && x.status !== 'BAJA');
    if (!nn) throw E('BAD_NAME'); if (!cl) throw E('CLIENT_NOT_FOUND'); pa.aliases[nn] = clientId; let n = 0; pa.receipts.forEach(r => { if (!r.client_id && norm(r.client_name) === nn) { r.client_id = clientId; n++; } });
    pa.log.unshift({ fecha: new Date().toISOString(), accion: 'ECHEQ_CLIENTE_ASIGNADO', usuario: this._comName(me.id), cliente: cl.razon_social, detalle: { nombre_cianbox: name, filas: n } }); this._save(); return { ok: true, filas: n }; },
  async comEcheqHistory(offset = 0, limit = 25) { const me = await this._comMe(); if (!this._comViewer(me)) throw E('FORBIDDEN'); return this._pa(this._com()).log.slice(offset, offset + Math.min(limit, 50)); },
  async comEcheqUse(clientId, orderRef, terms, opId) { const me = await this._comMe(); if (!hasPerm(me, 'com.request')) throw E('FORBIDDEN', 'solo Comercial registra el uso de una pre-aprobación'); const c = this._com(), pa = this._pa(c);
    if (opId) { const u = pa.uses.find(x => x.op_id === opId); if (u) { if (u.used_by !== me.id || u.client_id !== clientId) throw E('OP_ID_REUSED'); return { id: u.id, valid_until: u.valid_until, repeated: true }; } }
    const cl = c.clients.find(x => x.id === clientId); if (!cl) throw E('CLIENT_NOT_FOUND', 'CLIENTE NO ENCONTRADO'); if (cl.status !== 'ACTIVO') throw E('CLIENT_IN_REVIEW', 'el cliente está pendiente de revisión');
    const st = this._paItem(cl, false, c); if (st.status !== 'APROBADO') throw E('PREAPROBACION_NO_VIGENTE', (st.motivo === 'VENCIDO' ? 'la pre-aprobación venció el ' + st.valid_until.split('-').reverse().join('/') : (PA_MOTIVO[st.motivo] || 'sin autorización vigente').toLowerCase()) + ' · enviá la solicitud de autorización');
    const cuit = soloDigitos(terms && terms.issuer_cuit); if (!cuit) throw E('ISSUER_REQUIRED', 'ingresá el CUIT del emisor del E-CHEQ');
    if (!cuitAprobado(cuit, this._paAprob(cl, pa, c))) throw E('ISSUER_NOT_APPROVED', 'el CUIT ' + cuit + ' no está aprobado para este cliente (E-CHEQ de tercero) · enviá la solicitud de autorización');
    const a = Math.round(+terms.amount * 100) / 100; if (a > st.max_allowed) throw E('OVER_LIMIT', 'el importe supera el máximo permitido · enviá la solicitud de autorización');
    const t = this._comTerms('ECHEQ', terms, cl, arDate()), u = { id: pa.uses.length + 1, client_id: clientId, used_by: me.id, used_at: new Date().toISOString(), order_ref: String(orderRef || '').trim().slice(0, 60) || null, terms: t, antecedent_date: st.start_date, antecedent_origin: st.start_origin, valid_until: st.valid_until, op_id: opId || null, issuer_cuit: cuit, avg_60: st.avg_60, max_allowed: st.max_allowed, margin_pct: st.margin_pct };
    pa.uses.push(u); this._save(); return { id: u.id, valid_until: u.valid_until, antecedent_date: u.antecedent_date, terms: t, repeated: false }; },
  async comEcheqDetail(clientId) { const me = await this._comMe(); if (!this._paView(me)) throw E('FORBIDDEN'); const c = this._com(), pa = this._pa(c), cl = c.clients.find(x => x.id === clientId); if (!cl) throw E('CLIENT_NOT_FOUND');
    const it = this._paItem(cl, this._comAdmin(me), c), hoy = arDate(), desde = schedAddDays(hoy, -59);
    const grp = this._paGroup(clientId, pa);
    return { ...it, vinculadas: grp.filter(i => i !== clientId).map(i => c.clients.find(x => x.id === i)).filter(Boolean).map(x => ({ id: x.id, erp_id: x.erp_id, razon_social: x.razon_social, cuit: x.cuit })),
      valores: pa.receipts.filter(r => grp.includes(r.client_id) && r.receipt_date >= desde && r.receipt_date <= hoy).sort((a, b) => a.receipt_date < b.receipt_date ? 1 : -1)
        .map(r => ({ fecha: r.receipt_date, importe: r.amount, recibo: r.receipt_no, banco: r.bank, cheque: r.cheque_no, estado: r.estado || null, cuenta_cliente: r.client_id !== clientId ? (c.clients.find(x => x.id === r.client_id) || {}).razon_social : null, cuenta: +r.amount > 0 && !/(RECHAZ|ANULAD|DEVUELT|REPUDI)/i.test(r.estado || '') })),
      autorizaciones_periodo: it.start_date ? (c.requests || []).filter(r => r.client_id === clientId && r.kind === 'ECHEQ' && ['APROBADA', 'APROBADA_MOD'].includes(r.status) && r.decided_at && arDay(r.decided_at) >= it.start_date && arDay(r.decided_at) <= it.valid_until)
        .map(r => ({ numero: r.number, fecha: arDay(r.decided_at), inicia: arDay(r.decided_at) === it.start_date })) : [],
      cuits_aprobados: this._paAprob(cl, pa, c) }; },
  async comEcheqSetMargin(pct) { const me = await this._comMe(); if (!this._comAdmin(me)) throw E('FORBIDDEN', 'solo el Administrador General configura el margen'); const n = Math.round(+pct * 100) / 100;
    if (!isFinite(n) || n < 0 || n > 500) throw E('BAD_MARGIN', 'el margen debe estar entre 0 % y 500 %'); const c = this._com(), cfg = this._paCfg(c), antes = cfg.echeq_margin_pct;
    if (antes === n) return { ok: true, repeated: true, margin_pct: n }; cfg.echeq_margin_pct = n;
    this._pa(c).log.unshift({ fecha: new Date().toISOString(), accion: 'ECHEQ_MARGEN', usuario: this._comName(me.id), cliente: null, detalle: { margen: n }, antes: { margen: antes } }); this._save(); return { ok: true, repeated: false, margin_pct: n, anterior: antes }; },
  async comEcheqIssuerSet(clientId, cuit, approve, note) { const me = await this._comMe(); if (!this._comAdmin(me)) throw E('FORBIDDEN', 'solo el Administrador General aprueba CUIT emisores'); const c = this._com(), pa = this._pa(c), cl = c.clients.find(x => x.id === clientId);
    if (!cl) throw E('CLIENT_NOT_FOUND'); const k = soloDigitos(cuit); if (k.length !== 11 || !cuitOk(k)) throw E('BAD_ISSUER_CUIT', 'el CUIT del emisor no es válido'); pa.issuers = pa.issuers || [];
    const ex = pa.issuers.find(x => x.client_id === clientId && x.cuit === k); let n = 0;
    if (approve) { if (!String(note || '').trim()) throw E('NOTE_REQUIRED', 'indicá por qué se aprueba este CUIT'); if (!ex) { pa.issuers.push({ client_id: clientId, cuit: k, note: String(note).trim().slice(0, 300), at: new Date().toISOString(), by: me.id }); n = 1; } }
    else if (ex) { pa.issuers = pa.issuers.filter(x => x !== ex); n = 1; }
    if (n) pa.log.unshift({ fecha: new Date().toISOString(), accion: approve ? 'ECHEQ_CUIT_APROBADO' : 'ECHEQ_CUIT_QUITADO', usuario: this._comName(me.id), cliente: cl.razon_social, detalle: { cuit: k, motivo: String(note || '').trim() || null } });
    this._save(); return { ok: true, repeated: !n }; },
  async comEcheqLink(clientId, otherCode, link, note) { const me = await this._comMe(); if (!this._comAdmin(me)) throw E('FORBIDDEN', 'solo el Administrador General vincula cuentas'); const c = this._com(), pa = this._pa(c);
    const o = c.clients.find(x => x.erp_id === String(otherCode || '').trim() && x.status !== 'BAJA'), cl = c.clients.find(x => x.id === clientId); if (!o || !cl) throw E('CLIENT_NOT_FOUND', 'no existe el cliente con código ' + otherCode);
    if (o.id === clientId) throw E('BAD_LINK', 'no se puede vincular una cuenta consigo misma'); pa.links = pa.links || []; const [a, b] = [clientId, o.id].sort(), ex = pa.links.find(l => l.a === a && l.b === b); let n = 0;
    if (link) { if (!String(note || '').trim()) throw E('NOTE_REQUIRED', 'indicá por qué se vinculan las cuentas'); if (!ex) { pa.links.push({ a, b, note: String(note).trim(), at: new Date().toISOString(), by: me.id }); n = 1; } }
    else if (ex) { pa.links = pa.links.filter(l => l !== ex); n = 1; }
    if (n) pa.log.unshift({ fecha: new Date().toISOString(), accion: link ? 'ECHEQ_CUENTAS_VINCULADAS' : 'ECHEQ_CUENTAS_DESVINCULADAS', usuario: this._comName(me.id), cliente: cl.razon_social, detalle: { otra_cuenta: o.razon_social, codigo: o.erp_id, motivo: String(note || '').trim() || null } });
    this._save(); return { ok: true, repeated: !n, otra_cuenta: o.razon_social }; },
  // ===== REVISIÓN COMERCIAL previa a Administración + rol Encargado comercial (= servidor 20261215000600) =====
  _comViewer(me) { return !!me && me.status === 'ACTIVO' && (this._comAdmin(me) || hasPerm(me, 'com.view_all')); },
  _revCfg() { const s = this.db.com.settings; return { enabled: !!s.review_enabled, user: s.review_user || null, absent: !!s.review_absent, from: s.review_absent_from || null, to: s.review_absent_to || null, reason: s.review_absent_reason || null }; },
  _revIsReviewer(id) { const r = this._revCfg(), u = (this.db.users || []).find(x => x.id === id); return !!u && r.user === id && u.status === 'ACTIVO' && !(u.disabled_modules || []).includes('COMERCIAL'); },
  _revCan(me) { return !!me && me.status === 'ACTIVO' && !(me.disabled_modules || []).includes('COMERCIAL') && (this._revIsReviewer(me.id) || hasPerm(me, 'com.review')); },
  _revAbsent() { const r = this._revCfg(), t = Date.now(); return r.absent && (!r.from || t >= Date.parse(r.from)) && (!r.to || t < Date.parse(r.to)); },
  _revName() { return (this._comName(this._revCfg().user) || 'el revisor comercial').split(' — ')[0]; },
  _revAlarmStart(q, me) { const c = this.db.com; c.alarms = c.alarms || []; if (c.alarms.some(a => a.request_id === q.id && a.status === 'PENDIENTE_ATENCION')) return;
    const now = new Date().toISOString(), a = { id: 'alr-' + (c.alarms.length + 1), number: 'ALR-' + String(c.alarms.length + 1).padStart(6, '0'), order_ref: q.number, sheet_key: 'AUTORIZACION', request_id: q.id,
      branch: q.branch || q.cartera_label, client_name: q.client.razon_social, client_cuit: q.client.cuit, client_source: 'SOLICITUD_COMERCIAL', reason: 'Revisión comercial: revisá la solicitud y enviala a Administración, devolvela para modificar o rechazala.',
      raised_by: q.requested_by, raised_at: now, initial_user: q.review_by, escalate_at: now, escalated_at: now, escalated_to: [], review_stage: true, status: 'PENDIENTE_ATENCION', attended_by: null, attended_at: null, op_id: 'REV:' + q.id + ':' + q.review_round, version: 1 };
    c.alarms.push(a); this._alarmEvent(a, 'CREADA', me.id, { origen: 'REVISION_COMERCIAL', solicitud: q.number, automatica: true });
    this._alarmNotify(a, q.review_by, 'COM_ALARMA', 'REVISIÓN COMERCIAL · NUEVA SOLICITUD', 'Autorización ' + q.number + ' · ' + (q.kind === 'ECHEQ' ? 'Aceptación de E-CHEQ' : 'Financiación propia') + ' · ' + q.client.razon_social + ' · tocá para ATENDER', me.id); },
  _revOnCreate(q) { if(q.kind!=='FINANCIACION')return; const r = this._revCfg(); if (!r.enabled) return;
    if (r.user && q.requested_by === r.user) q.review_state = 'NO_APLICA_PROPIA'; else if (!this._revIsReviewer(r.user)) q.review_state = 'NO_APLICA_SIN_REVISOR';
    else if (this._revAbsent()) q.review_state = 'NO_APLICA_AUSENCIA'; else Object.assign(q, { status: 'REVISION', review_state: 'PENDIENTE', review_by: r.user, review_round: 1, review_since: q.created_at }); },
  _revRoute(q) { const c = this.db.com, key = q.channel === 'CARTERA' ? 'CARTERA' : 'SUCURSAL:' + q.branch, t = c.routing[key]; return (this.db.users || []).some(u => u.id === t && u.status === 'ACTIVO') ? t : q.assigned_approver_id; },
  _revToAdmin(q, kind, reason, state, me) { const c = this.db.com, now = new Date().toISOString(); const tit = this._revRoute(q);
    let hp = {approver: tit};
    try { hp = this._hoursPick(tit, Date.now()); } catch {}
    Object.assign(q, {assigned_approver_id: hp.approver, hours_titular: hp.titular || null, hours_return_at: hp.return_at || null, hours_returned_at: null});
    Object.assign(q, { status: 'PENDIENTE', review_state: state, admin_since: now, version: q.version + 1, updated_at: now }); if (state === 'APROBADA') Object.assign(q, { reviewed_at: now, reviewed_by: me.id });
    this._alarmCloseOnResolution(q, me); this._comEvent(q, kind, String(reason || '').trim() || null, null, null, me);
    if (hp.titular) this._comEvent(q, 'ASIGNADA_POR_HORARIO', hp.motivo, null, null, me);
    const n = this._comEvent(q, 'PENDIENTE', null, null, null, me);
    this._comNotify(q, n, q.assigned_approver_id, 'NUEVA', 'Autorización ' + q.number + ' pendiente', (q.kind === 'FINANCIACION' ? 'Financiación propia' : 'Aceptación de e-cheq') + ' · ' + q.client.razon_social + (state === 'APROBADA' ? ' · revisada por ' + me.full_name : ''));
    try { this._alarmForRequest(q, me); } catch (e) { } c.revMail = c.revMail || []; c.revMail.push({ request: q.number, kind, to: [this._comName(q.assigned_approver_id), state === 'APROBADA' || state === 'INTERVENIDA' ? this._comName(q.review_by) : null, this._comName(q.requested_by)].filter(Boolean), cc: 'copias autorizadas' }); },
  _revDue(me) { const c = this.db.com, L = c.requests.filter(q => q.status === 'REVISION'); if (!L.length) return 0; const r = this._revCfg(); let why = null, st = null;
    if (!r.enabled) { st = 'OMITIDA_DESACTIVADA'; why = 'Revisión comercial desactivada por Administración'; }
    else if (this._revAbsent()) { st = 'OMITIDA_AUSENCIA'; why = 'Revisión comercial omitida por ausencia de ' + this._revName() + (r.reason ? ' · ' + r.reason : ''); }
    else if (!this._revIsReviewer(r.user)) { st = 'OMITIDA_SIN_REVISOR'; why = 'Revisión comercial omitida: el revisor no está habilitado'; }
    if (!st) return 0; const actor = me || (this.db.users || []).find(u => u.id === r.user) || { id: null, full_name: 'Sistema' }; L.forEach(q => this._revToAdmin(q, 'REVISION_OMITIDA', why, st, actor)); return L.length; },
  async comReviewConfig() { const me = await this._comMe(), c = this._com(), adm = this._comAdmin(me), r = this._revCfg(), ver = this._comViewer(me), rev = this._revCan(me) || ver;
    return { enabled: r.enabled, is_reviewer: this._revCan(me) && r.enabled, is_responsible: this._revIsReviewer(me.id), can_edit: adm, reviewer: this._comName(r.user), reviewer_id: adm || rev ? r.user : null, absent_now: this._revAbsent(),
      absence: adm || rev ? { manual: r.absent, from: r.from, to: r.to, reason: r.reason } : null, pending: adm || rev ? c.requests.filter(q => q.status === 'REVISION').length : null, returned: adm || rev ? c.requests.filter(q => q.status === 'DEVUELTA_REVISION').length : null,
      candidates: adm ? (this.db.users || []).filter(u => u.status === 'ACTIVO' && hasPerm(u, 'com.request')).map(u => ({ id: u.id, name: this._comName(u.id), email: u.email })) : null }; },
  async comReviewSetConfig(p) { const me = await this._comMe(), c = this._com(); if (!this._comAdmin(me)) throw E('FORBIDDEN', 'solo Administración'); const s = c.settings, prev = this._revCfg();
    const en = p.enabled != null ? !!p.enabled : prev.enabled, nu = 'reviewer' in p ? (p.reviewer || null) : prev.user, ab = p.absent != null ? !!p.absent : prev.absent;
    const fr = 'from' in p ? (p.from || null) : prev.from, to = 'to' in p ? (p.to || null) : prev.to, rs = 'reason' in p ? (String(p.reason || '').trim().slice(0, 200) || null) : prev.reason;
    if (fr && to && Date.parse(to) <= Date.parse(fr)) throw E('BAD_DATES', 'la finalización tiene que ser posterior al inicio');
    if (nu && !(this.db.users || []).some(u => u.id === nu && u.status === 'ACTIVO')) throw E('BAD_REVIEWER', 'el responsable tiene que ser un usuario activo');
    if (en && !nu) throw E('BAD_REVIEWER', 'elegí el responsable de la revisión comercial');
    Object.assign(s, { review_enabled: en, review_user: nu, review_absent: ab, review_absent_from: fr, review_absent_to: to, review_absent_reason: rs });
    if (nu !== prev.user) { (this.db.users || []).forEach(u => { if (u.id === prev.user && u.permission_overrides) delete u.permission_overrides['com.review']; if (u.id === nu) u.permission_overrides = { ...(u.permission_overrides || {}), 'com.review': true }; });
      if (en && this._revIsReviewer(nu) && !this._revAbsent()) c.requests.filter(q => ['REVISION', 'DEVUELTA_REVISION'].includes(q.status) && q.review_by !== nu).forEach(q => { q.review_by = nu; this._comEvent(q, 'REVISION_REASIGNADA', 'Nuevo responsable de la revisión comercial: ' + this._revName(), null, null, me);
        if (q.status === 'REVISION') { (c.alarms || []).filter(a => a.request_id === q.id && a.status === 'PENDIENTE_ATENCION' && a.review_stage).forEach(a => { a.status = 'CANCELADA'; a.version++; }); this._revAlarmStart(q, me); } }); }
    const derivadas = this._revDue(me); (this.db.auditLog = this.db.auditLog || []).push({ actor_id: me.id, action: 'COM_REVISION_CONFIG', before: prev, after: this._revCfg(), at: new Date().toISOString() });
    this._save(); return { ...(await this.comReviewConfig()), derivadas }; },
  async comReviewDecide(id, version, decision, reason) { const me = await this._comMe(), c = this._com(), q = c.requests.find(x => x.id === id); if (!q) throw E('NOT_FOUND');
    if (!this._revCan(me)) throw E('FORBIDDEN', 'no tenés permiso de revisión comercial'); if (q.requested_by === me.id) throw E('FORBIDDEN', 'no podés revisar tu propia solicitud');
    if (q.status !== 'REVISION' || q.version !== version) throw E('CONFLICT', 'la solicitud ya no está pendiente de revisión o cambió (estado ' + q.status + ')');
    if (!['APROBAR', 'DEVOLVER', 'RECHAZAR'].includes(decision)) throw E('BAD_DECISION'); const why = String(reason || '').trim();
    if (decision !== 'APROBAR' && why.length < 5) throw E('REASON_REQUIRED', 'indicá el motivo'); const now = new Date().toISOString();
    if (decision === 'APROBAR') this._revToAdmin(q, 'REVISION_APROBADA', why, 'APROBADA', me);
    else { Object.assign(q, { status: decision === 'DEVOLVER' ? 'DEVUELTA_REVISION' : 'RECHAZADA', review_state: decision === 'DEVOLVER' ? 'DEVUELTA' : 'RECHAZADA', reviewed_at: now, reviewed_by: me.id, version: q.version + 1, updated_at: now },
        decision === 'RECHAZAR' ? { decided_by: me.id, decided_at: now, decided_as: 'REVISOR_COMERCIAL' } : {});
      this._alarmCloseOnResolution(q, me); const n = this._comEvent(q, decision === 'DEVOLVER' ? 'REVISION_DEVUELTA' : 'REVISION_RECHAZADA', why, null, null, me);
      this._comNotify(q, n, q.requested_by, decision === 'DEVOLVER' ? 'REVISION_DEVUELTA' : 'RECHAZADA', 'Autorización ' + q.number + (decision === 'DEVOLVER' ? ' · modificaciones solicitadas' : ' · rechazada en la revisión comercial'), why);
      c.revMail = c.revMail || []; c.revMail.push({ request: q.number, kind: decision === 'DEVOLVER' ? 'REVISION_DEVUELTA' : 'REVISION_RECHAZADA', to: [this._comName(q.review_by), this._comName(me.id), this._comName(q.requested_by)].filter((x, i, a) => x && a.indexOf(x) === i), cc: 'ninguna' }); }
    this._save(); return { id: q.id, number: q.number, status: q.status, version: q.version, approver: this._comName(q.assigned_approver_id) }; },
  async comReviewResubmit(id, version, terms, notes, comment) { const me = await this._comMe(), c = this._com(), q = c.requests.find(x => x.id === id);
    if (!q || q.requested_by !== me.id || !hasPerm(me, 'com.request')) throw E('FORBIDDEN'); if (q.status !== 'DEVUELTA_REVISION' || q.version !== version) throw E('CONFLICT', 'la solicitud no está devuelta para modificar o cambió');
    const cl = c.clients.find(x => x.id === q.client_id), before = q.current_terms, t = this._comTerms(q.kind, terms || q.current_terms, cl, arDate(q.created_at)), r = this._revCfg(), now = new Date().toISOString();
    const directo = !r.enabled ? 'OMITIDA_DESACTIVADA' : this._revAbsent() ? 'OMITIDA_AUSENCIA' : !this._revIsReviewer(r.user) ? 'OMITIDA_SIN_REVISOR' : null;
    Object.assign(q, { current_terms: t, notes: String(notes || '').trim().slice(0, 600) || q.notes, status: 'REVISION', review_state: 'PENDIENTE', review_by: r.user || q.review_by, review_round: (q.review_round || 1) + 1, review_since: now, version: q.version + 1, updated_at: now });
    if (!directo) { const n = this._comEvent(q, 'REVISION_REENVIADA', String(comment || '').trim() || null, before, t, me); this._comNotify(q, n, q.review_by, 'NUEVA', 'Autorización ' + q.number + ' · corregida y reenviada a revisión', comment || ''); this._revAlarmStart(q, me);
      c.revMail = c.revMail || []; c.revMail.push({ request: q.number, kind: 'REVISION_REENVIADA', to: [this._comName(q.review_by), this._comName(q.requested_by)], cc: 'ninguna' }); }
    else { this._comEvent(q, 'REVISION_CORREGIDA', String(comment || '').trim() || null, before, t, me); this._revToAdmin(q, 'REVISION_OMITIDA', directo === 'OMITIDA_AUSENCIA' ? 'Revisión comercial omitida por ausencia de ' + this._revName() : directo === 'OMITIDA_DESACTIVADA' ? 'Revisión comercial desactivada por Administración' : 'Revisión comercial omitida: el revisor no está habilitado', directo, me); }
    this._save(); return { id: q.id, number: q.number, status: q.status, version: q.version, round: q.review_round }; },
  async comReviewTakeover(id, version, reason) { const me = await this._comMe(), c = this._com(); if (!this._comAdmin(me)) throw E('FORBIDDEN', 'solo un Administrador General puede intervenir');
    if (String(reason || '').trim().length < 5) throw E('REASON_REQUIRED', 'indicá el motivo de la intervención'); const q = c.requests.find(x => x.id === id); if (!q) throw E('NOT_FOUND');
    if (q.status !== 'REVISION' || q.version !== version) throw E('CONFLICT', 'la solicitud ya no está pendiente de revisión o cambió (estado ' + q.status + ')');
    this._revToAdmin(q, 'REVISION_INTERVENIDA', 'Intervención de ' + me.full_name + ': ' + String(reason).trim(), 'INTERVENIDA', me); this._save(); return { id: q.id, number: q.number, status: q.status, version: q.version, approver: this._comName(q.assigned_approver_id) }; },
  async comInbox(filter, limit = 30, offset = 0) { const me = await this._comMe(), c = this._com(), adm = this._comViewer(me), rev = this._revCan(me), apr = hasPerm(me, 'com.approve');
    if (!(adm || rev || apr)) throw E('FORBIDDEN'); if (this._revDue(null)) this._save();
    const st = { REVISION: ['REVISION'], ADMINISTRACION: ['PENDIENTE'], DEVUELTAS: ['DEVUELTA', 'DEVUELTA_REVISION'], APROBADAS: ['APROBADA', 'APROBADA_MOD'], RECHAZADAS: ['RECHAZADA'], PENDIENTES: ['REVISION', 'PENDIENTE'] }[filter || 'TODAS'] || null;
    const open = q => !['REVISION', 'PENDIENTE'].includes(q.status);
    return c.requests.filter(q => (adm || (rev && (q.review_by === me.id || q.reviewed_by === me.id)) || (apr && q.assigned_approver_id === me.id)) && (!st || st.includes(q.status)))
      .sort((a, b) => open(a) - open(b) || b.updated_at.localeCompare(a.updated_at)).slice(offset, offset + Math.min(limit, 100)).map(q => this._comView(q, true)); },
};
