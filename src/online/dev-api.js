// DEVOLUCIONES (BETA) · 18/12/2026 · API. En línea: funciones del servidor (20261218000200), que validan TODO.
// Demo: las MISMAS reglas sobre el almacenamiento local (sin envíos reales: los correos quedan registrados, no se mandan).
import { hasPerm } from '../../supabase/functions/_shared/rules.js';
const E = (code, msg) => Object.assign(new Error(code + (msg ? ': ' + msg : '')), { code });
export const DEV_MOTIVOS = ['Falla de fábrica', 'Llegó dañado', 'El cliente no lo pidió', 'Sobrante / mal armado', 'Otro'];
export const DEV_RESULTADOS = ['Falla confirmada', 'Sin falla (vuelve a stock)', 'Dañado / no reutilizable', 'Rechazo sin falla (vuelve a stock)', 'Faltante'];
export const devKey = s => String(s == null ? '' : s).replace(/\s/g, '').replace(/^0+/, '') || null;
// renglones de mercadería del informe de pedidos (mismo filtro que el servidor)
export function devOrdersFromRecords(records) {
  return (records || []).filter(o => !o.isShipping && (o.merchandiseLines || []).length).map(o => ({ id: String(o.id), client: o.cliente || '',
    lines: o.merchandiseLines.map(l => ({ code: l.code || '', description: l.description || '', quantity: String(l.quantity == null ? '' : l.quantity) })) }));
}
const okLine = l => { const c = String(l.code || '').trim().toUpperCase(), d = String(l.description || '').trim(), q = Number(String(l.quantity || '').replace(',', '.'));
  return c && d && !/^(ENV[IÍ]O|DESCUENTO)/i.test(c) && !/^\s*:/.test(d) && q > 0 ? { code: c.slice(0, 80), description: d.slice(0, 300), qty: q } : null; };

export const SupabaseDev = {
  devConfig() { return this._rpc('dev_config', {}); },
  devSetEnabled(on) { return this._rpc('dev_set_enabled', { p_enabled: !!on }); },
  async devImportLines(fileName, orders) {
    const id = crypto.randomUUID(); let t = { orders: 0, lines: 0, products: 0 };
    for (let i = 0; i < orders.length; i += 400) {   // de a 400 pedidos (el servidor acepta hasta 1000 por llamada)
      const r = await this._rpc('dev_import_lines', { p_import: id, p_file: fileName, p_orders: orders.slice(i, i + 400) });
      if (r && r.skipped) return r; t = { orders: t.orders + r.orders, lines: t.lines + r.lines, products: t.products + r.products };
    }
    return t;
  },
  devCatalog() { return this._rpc('dev_catalog', {}); },
  devClientEmail(client) { return this._rpc('dev_client_email', { p_client: client }); },
  devStopLines(stopId) { return this._rpc('dev_stop_lines', { p_stop: stopId }); },
  devRegister(p) { return this._rpc('dev_register', { p }); },
  devList(view, limit = 100) { return this._rpc('dev_list', { p_view: view, p_limit: limit }); },
  devSignature(id) { return this._rpc('dev_signature_png', { p_sig: id }); },
  devReceive(id, version, p) { return this._rpc('dev_receive', { p_case: id, p_version: version, p }); },
  devControl(id, version, p) { return this._rpc('dev_control', { p_case: id, p_version: version, p }); },
  devBccSave(id, email, enabled) { return this._rpc('dev_bcc_save', { p_id: id || null, p_email: email, p_enabled: enabled }); },
  devBccDelete(id) { return this._rpc('dev_bcc_delete', { p_id: id }); }
};

// ---------- demo ----------
const sha = async b64 => { try { const b = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); const d = await crypto.subtle.digest('SHA-256', b); return Array.from(new Uint8Array(d), x => x.toString(16).padStart(2, '0')).join(''); } catch (e) { return 'demo'; } };
// la demo guarda Devoluciones en su PROPIA clave (como una tabla aparte): otras pantallas que guardan la demo no la pisan
export const DEV_DEMO_KEY = 'okd_online_demo_dev_v1';
export const DemoDev = {
  _dv() { this._refresh(); let d = null; try { d = JSON.parse(this.storage.getItem(DEV_DEMO_KEY) || 'null'); } catch (e) { }
    return Object.assign({ enabled: false, products: {}, lines: {}, cases: [], seq: 0, ops: {}, mails: [], imports: [], notifs: [], bcc: [] }, d || {}); },
  _dadmin(me) { return me.role === 'ADMIN' && hasPerm(me, 'dev.manage'); },
  async devBccSave(id, email, enabled) { const d = this._dv(), me = this._dme(); if (!this._dadmin(me)) throw E('FORBIDDEN');
    const e = String(email || '').trim().toLowerCase(); if (!/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(e)) throw E('BAD_EMAIL', 'el correo no es válido');
    if (d.bcc.some(b => b.email === e && b.id !== id)) throw E('DUPLICATE', 'ese correo ya está en la lista');
    if (!id) d.bcc.push({ id: 'bcc-' + Math.random().toString(36).slice(2), email: e, enabled: enabled !== false }); else { const b = d.bcc.find(x => x.id === id); if (!b) throw E('NOT_FOUND'); b.email = e; if (enabled != null) b.enabled = !!enabled; }
    this._dsave(d); return this.devConfig(); },
  async devBccDelete(id) { const d = this._dv(), me = this._dme(); if (!this._dadmin(me)) throw E('FORBIDDEN'); const n = d.bcc.length; d.bcc = d.bcc.filter(b => b.id !== id); if (d.bcc.length === n) throw E('NOT_FOUND'); this._dsave(d); return this.devConfig(); },
  _dsave(d) { try { this.storage.setItem(DEV_DEMO_KEY, JSON.stringify(d)); } catch (e) { } },
  _dme() { const me = this._user(this.session && this.session.userId); if (!me) throw E('FORBIDDEN'); return me; },
  _don() { if (!this._dv().enabled) throw E('DEV_DISABLED', 'Devoluciones (beta) está apagada'); },
  _dcan(me, p) { return hasPerm(me, p); },
  async devConfig() { const d = this._dv(), me = this._dme(), i = d.imports[d.imports.length - 1];
    return { enabled: d.enabled, updated_at: d.updated_at || null, updated_by: d.updated_by || null,
      can: { register: hasPerm(me, 'dev.register'), receive: hasPerm(me, 'dev.receive'), control: hasPerm(me, 'dev.control'), view_all: hasPerm(me, 'dev.view_all'), manage: hasPerm(me, 'dev.manage'),
             import: hasPerm(me, 'routes.create') || hasPerm(me, 'dev.manage') },
      import: i || null, products: Object.keys(d.products).length, motivos: DEV_MOTIVOS, bcc: this._dadmin(me) ? d.bcc.slice().sort((a, b) => a.email.localeCompare(b.email)) : null }; },
  async devSetEnabled(on) { const d = this._dv(), me = this._dme(); if (!hasPerm(me, 'dev.manage')) throw E('FORBIDDEN'); d.enabled = !!on; d.updated_by = me.full_name; d.updated_at = new Date().toISOString();
    this._audit(me, 'DEV_BETA_' + (on ? 'ON' : 'OFF'), 'DEFAULT', null, { enabled: !!on }); this._save(); this._dsave(d); return this.devConfig(); },
  async devImportLines(fileName, orders) {
    const d = this._dv(), me = this._dme(); if (!(hasPerm(me, 'routes.create') || hasPerm(me, 'dev.manage'))) throw E('FORBIDDEN');
    if (!d.enabled) return { skipped: 'DEV_DISABLED' };
    let t = { orders: 0, lines: 0, products: 0 };
    for (const o of orders || []) { const k = devKey(o.id); if (!k) continue; const ls = (o.lines || []).map(okLine).filter(Boolean);
      d.lines[k] = ls.map(l => ({ ...l, order: String(o.id), client: o.client || null }));
      ls.forEach(l => { if (d.products[l.code] !== l.description) { d.products[l.code] = l.description; t.products++; } }); t.orders++; t.lines += ls.length; }
    d.imports.push({ file: fileName, at: new Date().toISOString(), by: me.full_name, orders: t.orders, lines: t.lines }); this._dsave(d); return t;
  },
  async devCatalog() { this._don(); const me = this._dme(); if (!['dev.register', 'dev.receive', 'dev.control'].some(p => hasPerm(me, p))) throw E('FORBIDDEN'); const d = this._dv();
    return { products: Object.entries(d.products).sort(), clients: [...new Set(Object.values(d.lines).flat().map(l => l.client).filter(Boolean))].sort().map(c => [c, this._demail(c)]), at: new Date().toISOString() }; },
  async devClientEmail(c) { this._don(); return this._demail(c); },
  // padrón de correos de la demo: el de los clientes de las hojas (customer_email), como hace el servidor con el padrón real
  _demail(name) { const k = String(name || '').trim().toLowerCase(); const st = (this.db.routes2 || []).flatMap(r => r.stops || []).find(s => String(s.client_name || '').trim().toLowerCase() === k && s.customer_email); return st ? st.customer_email : null; },
  _dstop(stopId) { const r = (this.db.routes2 || []).find(x => x.stops.some(s => s.id === stopId)); if (!r) throw E('NOT_FOUND'); return { r, st: r.stops.find(s => s.id === stopId) }; },
  _dlinesFor(st, d = this._dv()) { return (st.order_numbers || []).flatMap(o => d.lines[devKey(o)] || []); },
  async devStopLines(stopId) { this._don(); const me = this._dme(), { r, st } = this._dstop(stopId);
    if (!(hasPerm(me, 'dev.receive') || hasPerm(me, 'dev.view_all')) && !(hasPerm(me, 'dev.register') && r.responsable_id === me.id)) throw E('FORBIDDEN');
    const d = this._dv();
    return { orders: (st.order_numbers || []).filter(o => devKey(o)).map(o => ({ order: String(o), detail: !!(d.lines[devKey(o)] || []).length })), email: st.customer_email || this._demail(st.client_name),
      lines: this._dlinesFor(st, d).map(l => ({ order: l.order, code: l.code, description: l.description, qty: l.qty })) }; },
  _dev(c, kind, detail, me) { c.eventos.push({ at: new Date().toISOString(), quien: me ? me.full_name : 'Sistema', kind, detail }); },
  // sincrónica: la huella se calcula ANTES (sin pausas entre leer y guardar el almacenamiento de la demo)
  _dsign(c, rol, sig, texto, loc, me, h) {
    if (!sig || !sig.png_b64) throw E('SIGNATURE_REQUIRED', 'falta la firma (' + rol + ')'); if (!String(sig.name || '').trim()) throw E('SIGNER_REQUIRED', 'falta el nombre de quien firma (' + rol + ')');
    const f = { id: 'sg-' + Math.random().toString(36).slice(2), rol, nombre: String(sig.name).trim(), doc: sig.doc || null, texto, sha256: h || 'demo', location: loc || null, at: new Date().toISOString(), png: sig.png_b64 };
    c.firmas.push(f); this._dev(c, 'FIRMA', { rol, nombre: f.nombre, sha256: f.sha256 }, me); },
  _dmail(d, c, kind, to, extra) { const t = String(to || '').trim().toLowerCase(); if (!t) return;
    if (['CONSTANCIA', 'ACEPTADA'].includes(kind)) (d.bcc || []).filter(b => b.enabled && b.email !== t).forEach(b => d.mails.push({ case: c.id, kind, to: b.email, copia: true, status: 'DEMO (no se envía)', at: new Date().toISOString() }));
    d.mails.push({ case: c.id, kind, to: t, status: /\.invalid$/.test(t) || !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(t) ? 'SKIPPED' : 'DEMO (no se envía)', at: new Date().toISOString(), extra: extra || null });
    this._dev(c, 'CORREO', { tipo: kind, para: t }, null); },
  _dnotify(d, perm, title, body) { (this.db.users || []).filter(u => u.status === 'ACTIVO' && hasPerm(u, perm) && u.role !== 'ADMIN').forEach(u => { (d.notifs = d.notifs || []).push({ user_id: u.id, type: 'DEVOLUCION', title, body, at: new Date().toISOString() }); }); },
  async devRegister(p) {
    const hC = p && p.firma_cliente && p.firma_cliente.png_b64 ? await sha(p.firma_cliente.png_b64) : null, hT = p && p.firma_transportista && p.firma_transportista.png_b64 ? await sha(p.firma_transportista.png_b64) : null;
    const d = this._dv(), me = this._dme(); if (!p.op_id) throw E('OP_REQUIRED'); if (d.ops[p.op_id]) { const c = d.cases.find(x => x.id === d.ops[p.op_id]); return { id: c.id, number: c.number, repeated: true }; }
    this._don(); if (!hasPerm(me, 'dev.register')) throw E('FORBIDDEN');
    const k = p.kind; if (!['NO_ENTREGADO', 'PARCIAL', 'FALLA'].includes(k)) throw E('BAD_KIND');
    let st = null, r = null, cli, email;
    if (k !== 'FALLA') { ({ r, st } = this._dstop(p.stop_id)); if (r.responsable_id !== me.id) throw E('FORBIDDEN');
      if (st.outcome !== (k === 'NO_ENTREGADO' ? 'NO_ENTREGADO' : 'ENTREGA_PARCIAL')) throw E('OUTCOME_MISMATCH', 'primero se registra el resultado de la parada');
      if (d.cases.some(c => c.stop_id === st.id && c.kind === k)) throw E('ALREADY_REGISTERED', 'esta parada ya tiene su devolución');
      cli = st.client_name; email = String(p.email || '').trim().toLowerCase() || null; }
    else { cli = [...new Set(Object.values(d.lines).flat().map(l => l.client).filter(Boolean))].find(x => x.toLowerCase() === String(p.client || '').trim().toLowerCase());
      if (!cli) throw E('BAD_CLIENT', 'elegí el cliente de la lista precargada'); email = String(p.email || '').trim().toLowerCase() || null; }
    if (k !== 'NO_ENTREGADO' && !email) throw E('EMAIL_REQUIRED', 'falta el correo del cliente');
    if (email && !/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(email)) throw E('BAD_EMAIL', 'el correo del cliente no es válido');
    if (k === 'NO_ENTREGADO') { if (p.completo !== true) throw E('NOT_COMPLETE', 'si no vuelve completo es ENTREGA PARCIAL'); if (!(Number(p.bultos) >= 0)) throw E('BULTOS_REQUIRED'); }
    let items = [], extraInfo = 0;
    const oks = k === 'FALLA' ? [] : [...new Set((st.order_numbers || []).map(devKey).filter(Boolean))], have = oks.filter(o => (d.lines[o] || []).length), miss = oks.filter(o => !have.includes(o));
    const orig = o => (st.order_numbers || []).find(x => devKey(x) === o) || o;
    if (k === 'NO_ENTREGADO') have.forEach(o => d.lines[o].forEach(l => items.push({ n: items.length + 1, order: l.order, code: l.code, description: l.description, qty: l.qty, extra: false, manual: false })));
    for (const it of p.items || []) {
      let cd = String(it.code || '').trim().toUpperCase().slice(0, 80); const ord = k === 'FALLA' ? null : oks.length === 1 ? oks[0] : devKey(it.order);
      if (k !== 'FALLA' && (!ord || !oks.includes(ord))) throw E('ORDER_REQUIRED', 'indicá a qué pedido de la parada pertenece ' + (cd || it.description));
      if (k === 'NO_ENTREGADO' && have.includes(ord)) { extraInfo++; continue; }
      const q = Number(it.qty); if (!(q > 0 && q <= 100000)) throw E('BAD_QTY', 'cantidad inválida en ' + (cd || it.description));
      if (k !== 'NO_ENTREGADO' && !DEV_MOTIVOS.includes(it.motivo)) throw E('MOTIVO_REQUIRED', 'elegí el motivo de ' + cd);
      let ds = (k === 'PARCIAL' && cd && have.includes(ord) && ((d.lines[ord] || []).find(l => l.code === cd) || {}).description) || (cd && d.products[cd]) || null, manual = false;
      if (!ds) { if (k === 'FALLA' || have.includes(ord)) throw E('BAD_CODE', 'el código ' + cd + ' no está en el catálogo precargado');
        ds = String(it.description || '').trim().slice(0, 300); if (!ds) throw E('DESCRIPCION_REQUIRED', 'el código ' + (cd || '(sin código)') + ' no está en el catálogo: escribí la descripción del producto');
        cd = cd || 'S/C'; manual = true; }
      if (k === 'FALLA' && !String(it.detalle || '').trim()) throw E('DETALLE_REQUIRED', 'indicá qué falla tiene ' + cd);
      if (items.some(x => devKey(x.order) === ord && (cd === 'S/C' ? x.code === 'S/C' && x.description.toLowerCase() === ds.toLowerCase() : x.code === cd))) throw E('DUPLICATED_ITEM', (cd === 'S/C' ? ds : cd) + ' ya está cargado' + (ord ? ' en el pedido ' + ord : ''));
      items.push({ n: items.length + 1, order: ord ? orig(ord) : null, code: cd, description: ds, qty: q, motivo: it.motivo || null, detalle: String(it.detalle || '').trim() || null,
        extra: k === 'PARCIAL' && have.includes(ord) && !(d.lines[ord] || []).some(l => l.code === cd), manual });
    }
    const sinDet = miss.length > 0;
    if (k !== 'NO_ENTREGADO' && !(p.firma_cliente && p.firma_cliente.png_b64)) throw E('SIGNATURE_REQUIRED', 'falta la firma (CLIENTE)');
    if (k !== 'NO_ENTREGADO' && !String((p.firma_cliente || {}).name || '').trim()) throw E('SIGNER_REQUIRED', 'falta el nombre de quien firma (CLIENTE)');
    if (!(p.firma_transportista && p.firma_transportista.png_b64)) throw E('SIGNATURE_REQUIRED', 'falta la firma (TRANSPORTISTA)');
    d.seq++;
    const c = { id: 'dv-' + Math.random().toString(36).slice(2), number: 'DEV-' + String(d.seq).padStart(6, '0'), kind: k, destino: k === 'NO_ENTREGADO' ? 'DEPOSITO' : 'MONTECASEROS', status: 'EN_CAMINO', version: 1,
      route_number: r ? r.number : null, stop_id: st ? st.id : null, orders: st ? (st.order_numbers || []) : [], client: cli, email, motivo: p.motivo || (st && st.outcome_reason) || null, obs: p.obs || null,
      bultos: k === 'NO_ENTREGADO' ? Number(p.bultos) : null, sin_detalle: sinDet, sin_detalle_orders: miss, driver: me.full_name, created_by: me.id, created_at: new Date().toISOString(), items, firmas: [], eventos: [] };
    if (extraInfo) this._dev(c, 'INFORMADO_TRANSPORTISTA', { nota: 'El transportista también cargó productos de pedidos con detalle: se usa el informe', items: p.items }, me);
    this._dev(c, 'REGISTRADA', { tipo: k, hoja: c.route_number, pedidos: c.orders, cliente: cli, items: items.map(i => [i.code, i.qty]), bultos: c.bultos, motivo: c.motivo }, me);
    if (k !== 'NO_ENTREGADO') this._dsign(c, 'CLIENTE', p.firma_cliente, k === 'PARCIAL' ? 'Recibí el resto del pedido y devuelvo lo detallado' : 'Entrego la mercadería detallada por falla', p.location, me, hC);
    this._dsign(c, 'TRANSPORTISTA', { name: me.full_name, png_b64: p.firma_transportista.png_b64 }, k === 'NO_ENTREGADO' ? 'Retengo el pedido completo (' + c.bultos + ' bultos) y lo devuelvo al depósito' : 'Retiré la mercadería detallada', p.location, me, hT);
    d.cases.push(c); d.ops[p.op_id] = c.id;
    if (k === 'NO_ENTREGADO') this._dnotify(d, 'dev.receive', 'Pedido a recibir · ' + c.orders.join(', '), cli);
    else { this._dnotify(d, 'dev.control', 'Devolución a controlar · ' + c.number, cli); this._dmail(d, c, 'CONSTANCIA', email); }
    this._dsave(d); return { id: c.id, number: c.number };
  },
  async devList(view) {
    this._don(); const me = this._dme(), d = this._dv(), can = p => hasPerm(me, p);
    if (view === 'MIAS' && !can('dev.register')) throw E('FORBIDDEN'); if (view === 'DEPOSITO' && !(can('dev.receive') || can('dev.view_all'))) throw E('FORBIDDEN');
    if (view === 'MONTECASEROS' && !(can('dev.control') || can('dev.view_all'))) throw E('FORBIDDEN'); if (view === 'TODAS' && !can('dev.view_all')) throw E('FORBIDDEN');
    const L = d.cases.filter(c => view === 'MIAS' ? c.created_by === me.id : view === 'TODAS' ? true : c.destino === view);
    return L.map(c => ({ ...c, open: c.status === 'EN_CAMINO', firmas: c.firmas.map(({ png, ...f }) => f), correos: can('dev.view_all') ? d.mails.filter(m => m.case === c.id).map(m => ({ kind: m.kind, copia: !!m.copia, to: m.to, status: m.status, at: m.at })) : null }))
      .sort((a, b) => (b.open - a.open) || String(b.created_at).localeCompare(a.created_at));
  },
  async devSignature(id) { this._don(); const d = this._dv(), me = this._dme(); const c = d.cases.find(x => x.firmas.some(f => f.id === id)); if (!c) throw E('NOT_FOUND');
    if (!(c.created_by === me.id || hasPerm(me, 'dev.view_all') || (c.destino === 'DEPOSITO' && hasPerm(me, 'dev.receive')) || (c.destino === 'MONTECASEROS' && hasPerm(me, 'dev.control')))) throw E('FORBIDDEN');
    return c.firmas.find(f => f.id === id).png; },
  _dclose(id, version, p, perm, dest, fn) {
    const d = this._dv(), me = this._dme(); if (p.op_id && d.ops[p.op_id]) return { id, repeated: true };
    this._don(); if (!hasPerm(me, perm)) throw E('FORBIDDEN'); const c = d.cases.find(x => x.id === id); if (!c) throw E('NOT_FOUND');
    if (c.destino !== dest) throw E('WRONG_DESTINATION'); if (c.status !== 'EN_CAMINO') throw E('ALREADY_CLOSED'); if (c.version !== version) throw E('VERSION_CONFLICT');
    const dif = [];
    const recs = c.items.map(it => { const x = (p.items || []).find(y => Number(y.n) === it.n) || {}, v = Number(x.rec);
      if (x.rec === '' || x.rec == null || !(v >= 0)) throw E('REC_REQUIRED', 'indicá la cantidad recibida de ' + it.code);
      if (dest === 'MONTECASEROS' && !DEV_RESULTADOS.includes(x.resultado)) throw E('RESULTADO_REQUIRED', 'elegí el resultado de ' + it.code);
      if (v !== Number(it.qty)) dif.push([it.code + ' · ' + it.description, Number(it.qty), v, v - Number(it.qty)]); return { v, res: x.resultado || null }; });
    fn(c, dif);
    if (dif.length && !String(p.obs || '').trim()) throw E('OBS_REQUIRED', 'hay diferencias, escribí una observación');
    if (!(p.firma && p.firma.png_b64)) throw E('SIGNATURE_REQUIRED', 'falta la firma');
    c.items.forEach((it, i) => { it.rec = recs[i].v; if (dest === 'MONTECASEROS') it.resultado = recs[i].res; });
    c.rec_obs = String(p.obs || '').trim() || null; c.closed_by = me.full_name; c.closed_at = new Date().toISOString(); c.version++;
    return { c, dif, me, d };
  },
  async devReceive(id, version, p) {
    const h = p && p.firma && p.firma.png_b64 ? await sha(p.firma.png_b64) : null;
    const out = this._dclose(id, version, p, 'dev.receive', 'DEPOSITO', (c, dif) => { const b = Number(p.bultos); if (!(b >= 0) || p.bultos === '' || p.bultos == null) throw E('BULTOS_REQUIRED');
      if (c.bultos != null && b !== c.bultos) dif.push(['Bultos', c.bultos, b, b - c.bultos]); if (!p.ok) dif.push(['Estado', 'Cerrado y en buen estado', 'Con daños', null]); });
    if (out.repeated) return out; const { c, dif, me, d } = out;
    c.rec_bultos = Number(p.bultos); c.rec_ok = !!p.ok; c.status = dif.length ? 'RECIBIDO_DIF' : 'RECIBIDO';
    this._dsign(c, 'DEPOSITO', { name: me.full_name, png_b64: p.firma.png_b64 }, 'Recibí ' + c.rec_bultos + ' bultos' + (c.rec_ok ? ', cerrado y en buen estado' : ', con daños'), p.location, me, h);
    this._dev(c, 'RECIBIDA_DEPOSITO', { bultos: c.rec_bultos, ok: c.rec_ok, obs: c.rec_obs, diferencias: dif }, me);
    if (dif.length) (this.db.users || []).filter(u => u.role === 'ADMIN' && u.status === 'ACTIVO' && u.email).forEach(u => this._dmail(d, c, 'DIFERENCIA', u.email, { diff: dif }));
    if (p.op_id) d.ops[p.op_id] = c.id; this._dsave(d); return { id: c.id, status: c.status, diferencias: dif };
  },
  async devControl(id, version, p) {
    const h = p && p.firma && p.firma.png_b64 ? await sha(p.firma.png_b64) : null;
    const out = this._dclose(id, version, p, 'dev.control', 'MONTECASEROS', () => {});
    if (out.repeated) return out; const { c, dif, me, d } = out;
    c.status = dif.length ? 'ACEPTADA_DIF' : 'ACEPTADA';
    this._dsign(c, 'CONTROL', { name: me.full_name, png_b64: p.firma.png_b64 }, 'Controlé y confirmo la devolución', p.location, me, h);
    this._dev(c, 'CONTROLADA', { obs: c.rec_obs, diferencias: dif }, me);
    if (dif.length) (this.db.users || []).filter(u => u.role === 'ADMIN' && u.status === 'ACTIVO' && u.email).forEach(u => this._dmail(d, c, 'DIFERENCIA', u.email, { diff: dif }));
    this._dmail(d, c, 'ACEPTADA', c.email);
    if (p.op_id) d.ops[p.op_id] = c.id; this._dsave(d); return { id: c.id, status: c.status, diferencias: dif };
  }
};
