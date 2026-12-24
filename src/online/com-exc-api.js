// AUTORIZACIÓN EXCEPCIONAL DE GERENCIA POR WHATSAPP (23/12/2026) · adaptadores: servidor (RPC) y demo (mismas reglas, datos ficticios).
// Sin consultas periódicas: cada llamada la dispara una acción (abrir el enlace, tocar el botón, resolver, guardar el número).
import { hasPerm } from '../../supabase/functions/_shared/rules.js';

export const SupabaseExc = {
  comExcConfig() { return this._rpc('com_exc_config', {}); },
  comExcSetWhatsapp(userId, phone) { return this._rpc('com_exc_set_whatsapp', { p_user: userId, p_phone: phone || '' }); },
  comExcSubmit(id, version, observation) { return this._rpc('com_exc_submit', { p_id:id, p_version:version, p_observation:observation }); },
  comExcPrepare(id, version) { return this._rpc('com_exc_prepare', { p_id: id, p_version: version }); },
  comExcOpen(excId) { return this._rpc('com_exc_open', { p_exc: excId }); },
  comExcResolve(excId, decision, note) { return this._rpc('com_exc_resolve', { p_exc: excId, p_decision: decision, p_note: note || null }); }
};

// ---------- normalización del WhatsApp (= public._com_exc_wa del servidor) ----------
export function normWa(p) {
  let d = String(p == null ? '' : p).replace(/[^0-9+]/g, '');
  if (!d) return null;
  if (d.startsWith('00')) d = '+' + d.slice(2);
  if (d.slice(1).includes('+')) throw Object.assign(new Error('WhatsApp: el número tiene un «+» fuera de lugar.'), { code: 'BAD_WHATSAPP' });
  d = d.replace(/\+/g, '');
  if (d.length === 10) d = '549' + d;
  if (d.startsWith('54') && d[2] !== '9' && d.length === 12) d = '549' + d.slice(2);
  if (d.startsWith('54') && d.length !== 13) throw Object.assign(new Error('WhatsApp: un celular de Argentina lleva 54 9, el código de área y el número (ej.: +54 9 261 XXXXXXX).'), { code: 'BAD_WHATSAPP' });
  if (!/^[1-9][0-9]{9,14}$/.test(d)) throw Object.assign(new Error('WhatsApp: número inválido (ej.: +54 9 261 XXXXXXX).'), { code: 'BAD_WHATSAPP' });
  return '+' + d;
}

const E = (code, msg) => Object.assign(new Error(code + (msg ? ': ' + msg : '')), { code });
const now = () => new Date().toISOString();
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16)));

export const DemoExc = {
  _exc() { const c = this.db.com; c.exc = c.exc || { settings: { gerencia_user_id: 'u-andrea', whatsapp: null, whatsapp_updated_by: null, whatsapp_updated_at: null }, items: [] }; return c.exc; },
  _excIsGerencia(me) { return !!me && me.status === 'ACTIVO' && me.id === this._exc().settings.gerencia_user_id && hasPerm(me, 'com.gerencia_excepcion'); },
  _excAdmin(u,q) {
    return u?.role==='ADMIN' && u.status==='ACTIVO' && u.id!==q.requested_by && u.id!==this._exc().settings.gerencia_user_id && hasPerm(u,'com.approve');
  },
  _excView(q) {
    const can_prepare=this._excAdmin(this.db.users.find(u=>u.id===this._sessUser),q);
    if(q.intake?.request_version===q.version && ['DEVUELTA','RECHAZADA'].includes(q.status) && !this._exc().items.some(x=>x.request_id===q.id && x.request_version===q.version))
      return {...q.intake,can_prepare};
    const X = (this.db.com.exc || { items: [] }).items.filter(x => x.request_id === q.id).sort((a, b) => b.request_version - a.request_version)[0];
    if (!X) return null; const n = id => id ? this._comName(id) : null;
    return { can_prepare,observation:X.observation,id: X.id, status: X.status, request_version: X.request_version, vigente: X.status === 'PENDIENTE' && X.request_version === q.version && X.origin_status === q.status,
      origin_status: X.origin_status, origin_reason: X.origin_reason, origin_by: n(X.origin_by), origin_at: X.origin_at, requested_by: n(X.requested_by), requested_at: X.requested_at,
      resolved_by: n(X.resolved_by), resolved_at: X.resolved_at, note: X.note, requested_terms: X.requested_terms };
  },
  async comExcConfig() {
    const me = await this._comMe(); this._com(); if (me.role !== 'ADMIN') throw E('FORBIDDEN');
    const s = this._exc().settings, g = (this.db.users || []).find(u => u.id === s.gerencia_user_id);
    return { gerencia_user_id: s.gerencia_user_id, gerencia: g ? g.full_name : null, gerencia_status: g ? g.status : null, whatsapp: s.whatsapp, whatsapp_updated_by: s.whatsapp_updated_by ? this._comName(s.whatsapp_updated_by) : null,
      whatsapp_updated_at: s.whatsapp_updated_at, problem: !s.gerencia_user_id ? 'Falta configurar el usuario de Gerencia (se carga al publicar).' : !g ? 'El usuario de Gerencia configurado no existe.'
        : g.status === 'INVITACION_PENDIENTE' ? 'Gerencia todavía no aceptó la invitación: podrá resolver cuando ingrese por primera vez.' : g.status !== 'ACTIVO' ? 'El usuario de Gerencia no está activo.' : null };
  },
  async comExcSetWhatsapp(userId, phone) {
    const me = await this._comMe(); this._com(); if (me.role !== 'ADMIN') throw E('FORBIDDEN', 'solo Administración General configura el WhatsApp de Gerencia');
    const s = this._exc().settings; if (!s.gerencia_user_id || userId !== s.gerencia_user_id) throw E('NO_ES_GERENCIA', 'este usuario no es el de Gerencia configurado');
    const w = normWa(phone); if (w === s.whatsapp) return { whatsapp: w, changed: false };
    (this.db.auditLog = this.db.auditLog || []).push({ actor_id: me.id, action: 'COM_GERENCIA_WHATSAPP', target_id: userId, before: { whatsapp: s.whatsapp }, after: { whatsapp: w }, at: now() });
    Object.assign(s, { whatsapp: w, whatsapp_updated_by: me.id, whatsapp_updated_at: now() }); this._save(); return { whatsapp: w, changed: true, updated_at: s.whatsapp_updated_at };
  },
  async comExcSubmit(id,version,observation) {
    const me=await this._comMe(), q=this._com().requests.find(x=>x.id===id);
    if(!q || q.requested_by!==me.id || !hasPerm(me,'com.request') || q.version!==version || !['DEVUELTA','RECHAZADA'].includes(q.status)) throw E('FORBIDDEN');
    if(q.intake?.request_version===version) return {repeated:true};
    const admins=this.db.users.filter(u=>this._excAdmin(u,q));
    if(!admins.length) throw E('SIN_ADMIN','No hay administradores disponibles');
    q.intake={status:'ADMIN',origin_status:q.status,request_version:version,observation};
    const n=this._comEvent(q,'EXCEPCION_ADMIN','Solicitud de excepción a Administración',null,null,me);
    for(const u of admins) this._comNotify(q,n,u.id,'EXCEPCION_ADMIN','Excepción para revisar · '+q.number,me.full_name);
    this._save(); return {repeated:false};
  },
  async comExcPrepare(id, version) {
    const me = await this._comMe(), c = this._com(), q = c.requests.find(x => x.id === id);
    if (!q || !this._excAdmin(me,q) || q.intake?.request_version!==version) throw E('FORBIDDEN');
    if (!['RECHAZADA', 'DEVUELTA'].includes(q.status)) throw E('NO_ELEGIBLE', 'solo se pide excepción de una solicitud rechazada o devuelta por Administración');
    if (version == null || q.version !== version) throw E('CONFLICT', 'la solicitud cambió; actualizá la pantalla');
    const X0 = this._exc(), s = X0.settings, g = (this.db.users || []).find(u => u.id === s.gerencia_user_id);
    if (!g) throw E('GERENCIA_SIN_CONFIGURAR', 'falta configurar el usuario de Gerencia. Contactá a Administración.');
    if (!['ACTIVO', 'INVITACION_PENDIENTE'].includes(g.status)) throw E('GERENCIA_INACTIVA', 'el usuario de Gerencia no está activo. Contactá a Administración.');
    if (!s.whatsapp) throw E('WHATSAPP_SIN_CONFIGURAR', 'El número de WhatsApp de Gerencia aún no ha sido configurado. Contactá a Administración.');
    let X = X0.items.find(x => x.request_id === q.id && x.request_version === q.version), rep = false;
    if (X) { if (X.status !== 'PENDIENTE') throw E('YA_RESUELTA', 'Gerencia ya resolvió la excepción de esta versión'); rep = true; }
    else {
      const ev = c.events.filter(e => e.request_id === q.id && ['RECHAZADA', 'DEVUELTA_CON_MODIFICACIONES'].includes(e.kind)).sort((a, b) => b.seq - a.seq)[0] || {};
      X = { id: uuid(), request_id: q.id, request_version: q.version, origin_status: q.status, origin_seq: ev.seq || null, origin_reason: ev.reason || null, origin_by: ev.actor_id || null, origin_at: ev.at || null,
        requested_terms: q.status === 'DEVUELTA' ? (ev.terms_before || q.current_terms) : q.current_terms, status: 'PENDIENTE', requested_by: q.requested_by, observation:q.intake.observation, requested_at: now(), resolved_by: null, resolved_at: null, note: null };
      X0.items.push(X);
      const n = this._comEvent(q, 'EXCEPCION_SOLICITADA', 'Canal: WhatsApp · mensaje preparado para envío (la app no puede confirmar el envío ni la lectura)', null, null, me);
      this._comNotify(q, n, g.id, 'EXCEPCION_SOLICITADA', 'Autorización ' + q.number + ' · excepción solicitada a Gerencia', 'Pedida por ' + this._comName(q.requested_by));
      this._save();
    }
    return { exception_id: X.id, repeated: rep, whatsapp: s.whatsapp, gerencia: g.full_name,
      request: { number: q.number, kind: q.kind, client: q.client && q.client.razon_social, comercial: this._comName(q.requested_by), observation:X.observation, status: q.status, terms: X.requested_terms, reason: X.origin_reason, usd_ars: q.usd_ars || null } };
  },
  async comExcOpen(excId) {
    const me = await this._comMe(), c = this._com(); if (!this._excIsGerencia(me)) return { restricted: true };
    const X = this._exc().items.find(x => x.id === excId); if (!X) return { not_found: true };
    const q = c.requests.find(x => x.id === X.request_id);
    return { exception: { ...this._excView(q), id: X.id, status: X.status, request_version: X.request_version, vigente: X.status === 'PENDIENTE' && X.request_version === q.version && X.origin_status === q.status,
      resolved_by: X.resolved_by ? this._comName(X.resolved_by) : null, resolved_at: X.resolved_at, note: X.note }, request: this._comView(q, true), self: q.requested_by === me.id };
  },
  async comExcResolve(excId, decision, note) {
    const me = await this._comMe(), c = this._com(); if (!this._excIsGerencia(me)) throw E('FORBIDDEN', 'solo Gerencia resuelve excepciones');
    const d = String(decision || '').toUpperCase(); if (!['APROBAR', 'RECHAZAR'].includes(d)) throw E('BAD_DECISION');
    const nt = String(note || '').trim().slice(0, 500) || null;
    const X = this._exc().items.find(x => x.id === excId); if (!X) throw E('NOT_FOUND');
    const q = c.requests.find(x => x.id === X.request_id), st = d === 'APROBAR' ? 'APROBADA' : 'RECHAZADA';
    if (X.status !== 'PENDIENTE') { if (X.status === st && X.resolved_by === me.id) return { id: X.id, status: X.status, request_status: q.status, resolved_at: X.resolved_at, resolved_by: this._comName(X.resolved_by), repeated: true };
      throw E('CONFLICT', 'la excepción ya fue resuelta (' + X.status + ', por ' + (this._comName(X.resolved_by) || '—') + ')'); }
    if (q.requested_by === me.id) throw E('FORBIDDEN', 'nadie resuelve una excepción de su propia solicitud');
    if (q.version !== X.request_version || q.status !== X.origin_status) throw E('SIN_EFECTO', 'la solicitud cambió después de pedir la excepción (corregida, reenviada o retirada). Este enlace ya no es válido.');
    Object.assign(X, { status: st, resolved_by: me.id, resolved_at: now(), note: nt });
    if (d === 'APROBAR') {
      const before = q.current_terms;
      Object.assign(q, { status: 'APROBADA', current_terms: X.requested_terms, final_terms: X.requested_terms, decided_by: me.id, decided_at: X.resolved_at, decided_as: 'GERENCIA_EXCEPCION', version: q.version + 1, updated_at: X.resolved_at });
      const n = this._comEvent(q, 'APROBADA_EXCEPCION_GERENCIA', nt, before, X.requested_terms, me);
      this._comNotify(q, n, q.requested_by, 'APROBADA_EXCEPCION_GERENCIA', 'Autorización ' + q.number + ' · APROBADA POR EXCEPCIÓN DE GERENCIA', 'Resuelta por ' + this._comName(me.id));
      if (q.kind === 'FINANCIACION' && this._cuotasOnApprove) this._cuotasOnApprove(q);   // mismo circuito que una aprobada (= disparadores del servidor)
      if (q.kind === 'FINANCIACION' && (c.settings || {}).fin_quota_enabled !== false && this._finOnApprove) this._finOnApprove(q);
    } else {
      const n = this._comEvent(q, 'EXCEPCION_RECHAZADA_GERENCIA', nt, null, null, me);
      this._comNotify(q, n, q.requested_by, 'EXCEPCION_RECHAZADA_GERENCIA', 'Autorización ' + q.number + ' · EXCEPCIÓN RECHAZADA POR GERENCIA', 'Resuelta por ' + this._comName(me.id));
    }
    (this.db.auditLog = this.db.auditLog || []).push({ actor_id: me.id, action: 'COM_EXCEPCION_' + st, target_id: q.id, after: { decision: d, note: nt }, at: now() });
    this._save();
    return { id: X.id, status: X.status, request_status: q.status, resolved_at: X.resolved_at, resolved_by: this._comName(me.id), repeated: false };
  }
};
