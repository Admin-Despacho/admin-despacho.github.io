// DEVOLUCIONES (BETA) en el celular del transportista. Solo aparece con la beta ENCENDIDA y el permiso dev.register.
//  · NO ENTREGADO de una entrega a cliente: bultos, «vuelve completo» y firma del transportista → Depósito / Despacho
//  · ENTREGA PARCIAL: lo que vuelve por código de producto (del pedido o del catálogo precargado) + firma del transportista
//    (el cliente ya firma en el formulario de la entrega) → Devoluciones Montecaseros
//  · Solapa DEVOLUCIONES (aparte de las hojas) con el botón + para una devolución por falla.
// Todo se guarda primero en el celular (cola con op_id): sin conexión se envía al volver, sin duplicar.
import { esc } from './util.js';
import { openSignature } from './driver-ui.js';
import { DEV_MOTIVOS } from './dev-api.js';

const n = v => Number(String(v == null ? '' : v).replace(',', '.'));
const fmt = v => Number(v).toLocaleString('es-AR', { maximumFractionDigits: 3 });
const ST = { EN_CAMINO: ['EN CAMINO', 'pend'], RECIBIDO: ['RECIBIDO', 'ok'], RECIBIDO_DIF: ['RECIBIDO CON DIFERENCIAS', 'bad'], ACEPTADA: ['ACEPTADA', 'ok'], ACEPTADA_DIF: ['ACEPTADA CON DIFERENCIAS', 'bad'] };
const KIND = { NO_ENTREGADO: 'NO ENTREGADO', PARCIAL: 'ENTREGA PARCIAL', FALLA: 'FALLA' };

export const devOn = app => !!(app.dev && app.dev.enabled && app.dev.can && app.dev.can.register && !app.readOnly);
const catalog = app => app.devCat || { products: [], clients: [] };
const datalist = (id, rows) => '<datalist id="' + id + '">' + rows.map(([v, l]) => '<option value="' + esc(v) + '">' + esc(l || '') + '</option>').join('') + '</datalist>';
const findProd = (app, v) => { const t = String(v || '').trim().toUpperCase(); if (!t) return null; const P = catalog(app).products;
  return P.find(p => p[0] === t) || P.find(p => String(p[1]).toUpperCase() === t) || null; };
const sigBox = (k, label) => '<div class="sigbox" data-devsig="' + k + '"><img class="sig-prev" alt="' + esc(label) + '" hidden><span class="sig-empty">' + esc(label) + '</span><button type="button" class="btn dark sig-open">FIRMAR</button></div>';
function wireSig(box, k, title, state) {
  const b = box.querySelector('[data-devsig="' + k + '"]'); if (!b) return;
  const img = b.querySelector('img'), empty = b.querySelector('.sig-empty'), btn = b.querySelector('.sig-open');
  const show = () => { img.hidden = !state[k]; if (state[k]) img.src = state[k]; empty.hidden = !!state[k]; btn.textContent = state[k] ? 'FIRMAR DE NUEVO' : 'FIRMAR'; };
  btn.onclick = () => openSignature(btn, title, png => { state[k] = png; show(); }); show();
}
const b64 = d => String(d || '').split(',')[1] || '';

// ---------- formulario de resultado (NO ENTREGADO / ENTREGA PARCIAL) ----------
// Devuelve { collect(cli) } → payload o texto de error; null si no corresponde.
// V2 · el detalle se decide POR PEDIDO (una parada puede agrupar varios): los pedidos con detalle en el informe traen sus productos;
// en los que NO tienen detalle (o sin conexión para consultarlo) el transportista ingresa A MANO lo que vuelve: código del catálogo,
// o código y descripción escritos (código opcional «S/C»), marcado «cargado a mano». En la PARCIAL el correo del cliente es obligatorio.
const ok_ = v => String(v == null ? '' : v).replace(/\s/g, '').replace(/^0+/, '');   // mismo número de pedido con o sin ceros
const EMAIL_RE = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/i;
export function devSection(app, form, r, st, o) {
  if (!devOn(app) || (st.stop_type || 'PEDIDO') !== 'PEDIDO' || !['NO_ENTREGADO', 'ENTREGA_PARCIAL'].includes(o)) return null;
  const parcial = o === 'ENTREGA_PARCIAL', state = { orders: null, lines: [], extra: [], sigT: null, email: '', emailAuto: false };
  const box = document.createElement('div'); box.className = 'drv-dev'; box.setAttribute('data-dev', '');
  form.querySelector('[data-save]').before(box);
  const motSel = (attr, i, v, empty) => '<select class="ed" ' + attr + '="' + i + '">' + (empty ? '<option value="">Motivo…</option>' : '') + DEV_MOTIVOS.map(m => '<option' + (m === v ? ' selected' : '') + '>' + m + '</option>').join('') + '</select>';
  const draw = () => {
    const O = state.orders || [], multi = O.length > 1;
    const orderBlock = (od, oi) => {
      const L = state.lines.map((l, i) => [l, i]).filter(([l]) => !multi || ok_(l.order) === ok_(od.order)), X = state.extra.map((x, i) => [x, i]).filter(([x]) => ok_(x.order) === ok_(od.order));
      const sinDet = !od.detail;
      return '<div class="drv-dev-ord" data-ord="' + oi + '">' + (multi ? '<b class="drv-dev-on">Pedido ' + esc(od.order) + '</b>' : '') +
        (sinDet ? '<div class="drv-dev-warn"><b>' + (state.err ? esc(state.err) : 'El pedido ' + esc(od.order) + ' no tiene detalle cargado.') + '</b> Carga opcional en beta. Si querés agregar productos, buscá el código en el catálogo o, si no está, escribí el código y la descripción del remito.</div>' : '') +
        (L.length ? '<div class="drv-dev-items">' + L.map(([l, i]) => '<div class="drv-dev-it"><div><b>' + esc(l.code) + '</b> · ' + esc(l.description) + '<small>' + (parcial ? 'Pedido: ' + fmt(l.qty) + ' u. · ¿cuántas vuelven?' : fmt(l.qty) + ' u.') + '</small></div>' +
          (parcial ? '<input class="ed drv-dev-q" type="number" inputmode="decimal" min="0" max="' + l.qty + '" value="' + (l.back || '') + '" placeholder="0" data-dq="' + i + '">' + motSel('data-dm', i, l.motivo, true) : '') + '</div>').join('') + '</div>' : '') +
        (X.length ? '<div class="drv-dev-items">' + X.map(([x, i]) => '<div class="drv-dev-it"><div><b>' + esc(x.code) + '</b> · ' + esc(x.description) + '<small>' + (x.manual ? 'Cargado a mano' : sinDet ? 'Del catálogo' : 'No estaba en el pedido') + '</small></div>' +
          '<input class="ed drv-dev-q" type="number" inputmode="decimal" min="1" value="' + esc(x.qty) + '" data-xq="' + i + '">' + (parcial ? motSel('data-xm', i, x.motivo) : '') + '<button type="button" class="linkbtn" data-xx="' + i + '">Quitar</button></div>').join('') + '</div>' : '') +
        (parcial || sinDet ? '<div class="drv-dev-addbox"><label class="drv-field"><span class="drv-lbl">' + (sinDet ? 'Código del producto' : 'Agregar por código de producto') + '</span><input class="ed" list="devProdList" data-dadd placeholder="Código o descripción"></label>' +
          (sinDet ? '<label class="drv-field"><span class="drv-lbl">Descripción <em class="drv-opt">solo si el código no está en el catálogo</em></span><input class="ed" data-ddesc placeholder="Como figura en el remito"></label>' +
            '<label class="drv-field"><span class="drv-lbl">Cantidad</span><input class="ed" type="number" inputmode="decimal" min="1" data-dqty value="1"></label>' : '') +
          '<button type="button" class="btn soft" data-daddbtn>AGREGAR' + (multi ? ' AL PEDIDO ' + esc(od.order) : '') + '</button></div>' : '') + '</div>';
    };
    box.innerHTML = '<div class="drv-dev-h"><b>' + (parcial ? 'LO QUE VUELVE · PRODUCTOS OPCIONALES' : 'PEDIDO QUE VUELVE AL DEPÓSITO') + '</b><span>DEVOLUCIONES · BETA</span></div>' +
      (state.orders == null ? '<small class="drv-dev-note">Buscando el detalle del pedido…</small>' : O.map(orderBlock).join('')) + datalist('devProdList', catalog(app).products) +
      (parcial ? '<label class="drv-field"><span class="drv-lbl">Email del cliente <b>*</b> <em class="drv-opt">recibe la constancia de devolución</em></span><input class="ed" type="email" inputmode="email" autocomplete="off" data-demail value="' + esc(state.email) + '" placeholder="Ej.: compras@cliente.com"><small class="drv-dev-note" data-demailhint>' + (state.emailAuto ? 'Correo del padrón de clientes: confirmalo o corregilo.' : 'No hay correo registrado para este cliente: ingresalo.') + '</small></label>'
        : '<label class="drv-field"><span class="drv-lbl">Bultos que vuelven <b>*</b></span><input class="ed" type="number" inputmode="numeric" min="0" data-dbul value="' + esc(state.bul != null ? state.bul : (st.bultos || 0)) + '"></label>' +
        '<label class="drv-dev-chk"><input type="checkbox" data-dcomp' + (state.comp !== false ? ' checked' : '') + '> Vuelvo con el pedido <b>completo</b>, sin abrir.</label>') +
      '<span class="drv-lbl">Firma del transportista <b>*</b></span>' + sigBox('sigT', parcial ? 'Falta tu firma: retirás esta mercadería' : 'Falta tu firma: retenés el pedido');
    wireSig(box, 'sigT', parcial ? 'FIRMA DEL TRANSPORTISTA · RETIRO DE MERCADERÍA' : 'FIRMA DEL TRANSPORTISTA · PEDIDO QUE VUELVE', state);
    const keep = () => {
      box.querySelectorAll('[data-dq]').forEach(i => { state.lines[+i.dataset.dq].back = i.value; }); box.querySelectorAll('[data-dm]').forEach(i => { state.lines[+i.dataset.dm].motivo = i.value; });
      box.querySelectorAll('[data-xq]').forEach(i => { state.extra[+i.dataset.xq].qty = i.value; }); box.querySelectorAll('[data-xm]').forEach(i => { state.extra[+i.dataset.xm].motivo = i.value; });
      const bu = box.querySelector('[data-dbul]'); if (bu) state.bul = bu.value; const co = box.querySelector('[data-dcomp]'); if (co) state.comp = co.checked;
      const em = box.querySelector('[data-demail]'); if (em && em.value !== state.email) { state.email = em.value; state.emailAuto = false; }
    };
    box.oninput = box.onchange = keep;
    box.querySelectorAll('[data-xx]').forEach(b => b.onclick = () => { keep(); state.extra.splice(+b.dataset.xx, 1); draw(); });
    box.querySelectorAll('[data-daddbtn]').forEach(ab => ab.onclick = () => { keep();
      const blk = ab.closest('[data-ord]'), od = O[+blk.dataset.ord], sinDet = !od.detail;
      const raw = blk.querySelector('[data-dadd]').value.trim(), p = findProd(app, raw), desc = ((blk.querySelector('[data-ddesc]') || {}).value || '').trim(), qty = (blk.querySelector('[data-dqty]') || {}).value || 1;
      let item;
      if (p) item = { order: od.order, code: p[0], description: p[1], qty, motivo: DEV_MOTIVOS[0], manual: false };
      else if (sinDet && desc) item = { order: od.order, code: raw.toUpperCase().slice(0, 80) || 'S/C', description: desc.slice(0, 300), qty, motivo: DEV_MOTIVOS[0], manual: true };
      else { app.toast(sinDet ? (raw ? 'Ese código no está en el catálogo: escribí la descripción para cargarlo a mano.' : 'Escribí el código o la descripción.') : 'Ese código no está en el catálogo precargado.'); return; }
      if (!(n(item.qty) > 0)) { app.toast('Indicá la cantidad.'); return; }
      const dup = x => ok_(x.order) === ok_(item.order) && (item.code === 'S/C' ? x.code === 'S/C' && String(x.description).toLowerCase() === item.description.toLowerCase() : x.code === item.code);
      if (state.extra.some(dup) || state.lines.some(l => ok_(l.order) === ok_(item.order) && l.code === item.code)) { app.toast('Ese producto ya está en la lista de ese pedido.'); return; }
      state.extra.push(item); draw(); });
  };
  draw();
  // el email de la entrega (si lo cargan ahí) se copia al de la devolución mientras no lo hayan corregido a mano
  const dem = form.querySelector('[data-f="email"]'); if (dem && parcial) dem.addEventListener('input', () => { if (!state.email || state.emailAuto) { state.email = dem.value.trim(); state.emailAuto = !!state.email; const x = box.querySelector('[data-demail]'); if (x) x.value = state.email; } });
  const pre = () => { const em = form.querySelector('[data-f="email"]'); return em && em.value.trim() ? em.value.trim() : ''; };
  const lines = app.api.devStopLines ? app.api.devStopLines(st.id) : Promise.reject(new Error('sin api'));
  lines.then(v => { state.orders = (v.orders || []).length ? v.orders : (st.order_numbers || []).map(x => ({ order: x, detail: false })); state.lines = (v.lines || []).map(l => ({ ...l, qty: n(l.qty) }));
      if (!state.email) { state.email = pre() || v.email || ''; state.emailAuto = !!state.email; } draw(); })
    .catch(e => { state.orders = (st.order_numbers || []).map(x => ({ order: x, detail: false })); state.lines = [];
      state.err = /DEV_DISABLED/.test(e.message) ? 'Devoluciones está apagada.' : 'Sin conexión: no se pudo consultar el detalle del pedido (si el informe lo tiene, se usa ese).';
      if (!state.email) { state.email = pre() || st.customer_email || ''; state.emailAuto = !!state.email; } draw(); });
  return {
    collect({ motivo, client }) {
      const sinFirma = 'Falta tu firma como transportista (Devoluciones): tocá FIRMAR.';
      const base = { stop_id: st.id, get firma_transportista() { return { png_b64: b64(state.sigT) }; } };
      const extra = [];
      for (const x of state.extra) { const q = n(x.qty); if (!(q > 0)) return 'Cantidad inválida en ' + (x.code || x.description) + '.'; extra.push({ order: x.order, code: x.code === 'S/C' ? '' : x.code, qty: q, motivo: parcial ? x.motivo : undefined, description: x.manual ? x.description : undefined }); }
      if (!parcial) {
        if (box.querySelector('[data-dcomp]') && !box.querySelector('[data-dcomp]').checked) return 'Si el pedido no vuelve completo, marcá ENTREGA PARCIAL y cargá lo que vuelve.';
        const bul = n((box.querySelector('[data-dbul]') || {}).value); if (!(bul >= 0) || (box.querySelector('[data-dbul]') || {}).value === '') return 'Indicá los bultos que vuelven.';
        if (!state.sigT) return sinFirma;
        return { ...base, kind: 'NO_ENTREGADO', bultos: Math.round(bul), completo: true, motivo, ...(extra.length ? { items: extra } : {}) };
      }
      const items = [];
      for (const l of state.lines) { const q = n(l.back); if (!l.back || !q) continue;
        if (!(q > 0) || q > l.qty) return 'Cantidad inválida en ' + l.code + ' (máximo ' + fmt(l.qty) + ').';
        if (!l.motivo) return 'Elegí el motivo de ' + l.code + '.'; items.push({ order: l.order, code: l.code, qty: q, motivo: l.motivo }); }
      items.push(...extra);
      const mail = String(state.email || '').trim().toLowerCase();
      if (!mail) return 'Falta el email del cliente para la constancia de devolución.';
      if (!EMAIL_RE.test(mail)) return 'El email del cliente no es válido: corregilo.';
      if (!client || !client.png_b64) return 'Falta la firma del cliente: tocá FIRMAR.';
      if (!state.sigT) return sinFirma;
      return { ...base, kind: 'PARCIAL', items, firma_cliente: client, email: mail };
    }
  };
}

// ---------- solapa DEVOLUCIONES ----------
export async function refreshDev(app, force) {
  try {
    app.dev = await app.api.devConfig(); app._sv('okd_drv_dev:' + app.me.id, app.dev);
    if (devOn(app) && (force || !app.devCat || Date.now() - Date.parse(app.devCat.at || 0) > 6 * 3600e3)) { app.devCat = await app.api.devCatalog(); app._sv('okd_drv_devcat:' + app.me.id, app.devCat); }
    if (devOn(app) && (force || app.tab === 'DEV')) { app.devMine = await app.api.devList('MIAS', 60); app._sv('okd_drv_devmine:' + app.me.id, app.devMine); }
  } catch (e) { /* sin conexión: queda lo guardado en el celular */ }
}
export function renderDevTab(app, el, tabsHtml) {
  const f = app.devForm, pend = app.queue.filter(q => q.kind === 'dev');
  if (!f) {
    const mine = app.devMine || [];
    el.innerHTML = '<div class="drv-title">DEVOLUCIONES <span class="drv-beta">BETA</span></div>' + tabsHtml +
      (app.queue.length ? '<div class="drv-q">' + app.queue.length + ' cambio(s) guardados en el celular · se envían al volver la conexión</div>' : '') +
      '<button type="button" class="btn drv-dev-plus" data-devnew><span>+</span> NUEVA DEVOLUCIÓN POR FALLA</button>' +
      pend.map(q => '<div class="drv-card"><span class="drv-badge new">SIN ENVIAR</span><b>' + esc(q.args.payload.client || 'Devolución') + '</b><div class="drv-m">' + (q.args.payload.items || []).length + ' producto(s) · se envía al volver la conexión</div></div>').join('') +
      (mine.length ? mine.map(c => { const [l, k] = ST[c.status] || [c.status, ''];
        return '<div class="drv-card drv-dev-card ' + k + '"><span class="drv-badge ' + (k === 'ok' ? 'done' : k === 'bad' ? 'new' : 'cur') + '">' + l + '</span><b>' + esc(c.number) + ' · ' + esc(c.client) + '</b>' +
          '<div class="drv-m">' + KIND[c.kind] + (c.orders && c.orders.length ? ' · pedido ' + esc(c.orders.join(', ')) : '') + ' · ' + new Date(c.created_at).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) + '</div>' +
          '<div class="drv-m">' + (c.items || []).map(i => esc(i.code) + ' × ' + fmt(i.qty)).join(' · ') + '</div></div>'; }).join('')
        : (pend.length ? '' : '<p class="drv-empty">Todavía no cargaste devoluciones. Con <b>+</b> cargás una devolución por falla.</p>'));
    el.querySelector('[data-devnew]').onclick = () => { app.devForm = { client: '', email: '', items: [], name: '', doc: '' }; app.render(); };
    return;
  }
  const C = catalog(app);
  el.innerHTML = '<button class="linkbtn" type="button" data-devback>← Devoluciones</button><div class="drv-title">NUEVA DEVOLUCIÓN POR FALLA</div>' +
    '<div class="drv-form drv-dev">' +
    '<label class="drv-field"><span class="drv-lbl">Cliente <b>*</b> <em class="drv-opt">de la lista precargada</em></span><input class="ed" list="devCliList" data-fcli autocomplete="off" placeholder="Nombre del cliente" value="' + esc(f.client) + '"></label>' + datalist('devCliList', C.clients.map(c => [Array.isArray(c) ? c[0] : c, ''])) +
    '<span class="drv-lbl">Productos que devuelve · opcional en beta</span>' +
    (f.items.length ? '<div class="drv-dev-items">' + f.items.map((x, i) => '<div class="drv-dev-it"><div><b>' + esc(x.code) + '</b> · ' + esc(x.description) + '</div>' +
      '<input class="ed drv-dev-q" type="number" inputmode="decimal" min="1" value="' + esc(x.qty) + '" data-iq="' + i + '"><select class="ed" data-im="' + i + '">' + DEV_MOTIVOS.map(m => '<option' + (m === x.motivo ? ' selected' : '') + '>' + m + '</option>').join('') + '</select>' +
      '<input class="ed" data-id="' + i + '" placeholder="¿Qué falla tiene? (ej.: no carga)" value="' + esc(x.detalle || '') + '"><button type="button" class="linkbtn" data-ix="' + i + '">Quitar</button></div>').join('') + '</div>' : '<small class="drv-dev-note">Todavía no agregaste productos.</small>') +
    '<span class="drv-dev-add"><input class="ed" list="devProdList" data-fadd placeholder="Código o descripción"><button type="button" class="btn soft" data-faddbtn>AGREGAR</button></span>' + datalist('devProdList', C.products) +
    '<label class="drv-field"><span class="drv-lbl">Nombre y apellido de quien entrega <b>*</b></span><input class="ed" data-fname autocomplete="off" value="' + esc(f.name) + '"></label>' +
    '<label class="drv-field"><span class="drv-lbl">DNI <b>*</b></span><input class="ed" data-fdoc inputmode="numeric" maxlength="20" value="' + esc(f.doc) + '"></label>' +
    '<label class="drv-field"><span class="drv-lbl">Email del cliente <b>*</b> <em class="drv-opt">recibe la constancia de devolución</em></span><input class="ed" type="email" inputmode="email" data-fmail autocomplete="off" value="' + esc(f.email) + '" placeholder="Ej.: compras@cliente.com"><small class="drv-dev-note" data-fmailhint>' + (f.client ? (f.emailAuto ? 'Correo del padrón de clientes: confirmalo o corregilo.' : 'No hay correo registrado para este cliente: ingresalo.') : '') + '</small></label>' +
    '<span class="drv-lbl">Firma del cliente <b>*</b></span>' + sigBox('sigC', 'Falta la firma del cliente') +
    '<span class="drv-lbl">Firma del transportista <b>*</b></span>' + sigBox('sigT', 'Falta tu firma: retirás esta mercadería') +
    '<button class="btn dark" type="button" data-fsave>CONFIRMAR DEVOLUCIÓN</button><span class="shiperr" hidden></span></div>';
  const keep = () => { f.client = el.querySelector('[data-fcli]').value; f.name = el.querySelector('[data-fname]').value; f.doc = el.querySelector('[data-fdoc]').value; const fm = el.querySelector('[data-fmail]').value; if (fm !== f.email) { f.email = fm; f.emailAuto = false; }
    el.querySelectorAll('[data-iq]').forEach(i => f.items[+i.dataset.iq].qty = i.value); el.querySelectorAll('[data-im]').forEach(i => f.items[+i.dataset.im].motivo = i.value); el.querySelectorAll('[data-id]').forEach(i => f.items[+i.dataset.id].detalle = i.value); };
  el.oninput = keep;
  wireSig(el, 'sigC', 'FIRMA DEL CLIENTE · ENTREGA MERCADERÍA POR FALLA', f); wireSig(el, 'sigT', 'FIRMA DEL TRANSPORTISTA · RETIRO DE MERCADERÍA', f);
  el.querySelector('[data-devback]').onclick = () => { app.devForm = null; app.render(); };
  const names = C.clients.map(c => Array.isArray(c) ? c[0] : c), emailOf = c => { const x = C.clients.find(y => Array.isArray(y) && y[0] === c); return x ? x[1] : null; };
  // al elegir el cliente se busca su correo en el padrón (copia guardada en el celular; con conexión, se confirma con el servidor)
  // se actualiza en el lugar (sin redibujar: no se pierde el toque en CONFIRMAR si el cambio llega al salir del campo)
  const clientField = el.querySelector('[data-fcli]'), mailField = el.querySelector('[data-fmail]'), hint = el.querySelector('[data-fmailhint]');
  const key = value => value.trim().toLowerCase();
  let selected = key(f.client), revision = 0;
  const refreshEmail = async () => {
    const current = key(clientField.value);
    if (current === selected) return;
    selected = current;
    const ticket = ++revision;
    f.email = mailField.value = '';
    f.emailAuto = false;
    keep();
    const cli = names.find(c => key(c) === current);
    hint.textContent = cli ? 'Buscando correo…' : 'Elegí un cliente.';
    if (!cli) return;
    let m = emailOf(cli);
    if (!m && app.api.devClientEmail) m = await app.api.devClientEmail(cli).catch(() => null);
    if (revision !== ticket || !clientField.isConnected || key(clientField.value) !== current || mailField.value) return;
    f.email = mailField.value = m || '';
    f.emailAuto = !!m;
    hint.textContent = m ? 'Correo del padrón de clientes: confirmalo o corregilo.' : 'No hay correo registrado para este cliente: ingresalo.';
  };
  clientField.oninput = clientField.onchange = refreshEmail;
  mailField.oninput = () => { revision++; keep(); hint.textContent = 'Confirmá el correo del cliente.'; };
  el.querySelectorAll('[data-ix]').forEach(b => b.onclick = () => { keep(); f.items.splice(+b.dataset.ix, 1); app.render(); });
  el.querySelector('[data-faddbtn]').onclick = () => { keep(); const p = findProd(app, el.querySelector('[data-fadd]').value);
    if (!p) { app.toast('Ese código no está en el catálogo precargado.'); return; } if (f.items.some(x => x.code === p[0])) { app.toast('Ese producto ya está en la lista.'); return; }
    f.items.push({ code: p[0], description: p[1], qty: 1, motivo: DEV_MOTIVOS[0], detalle: '' }); app.render(); };
  const er = el.querySelector('.shiperr'), fail = t => { er.textContent = t; er.hidden = false; er.scrollIntoView({ block: 'center' }); };
  el.querySelector('[data-fsave]').onclick = async ev => {
    if (selected !== key(clientField.value)) { await refreshEmail(); return fail("Confirmá el correo del cliente seleccionado."); }
    keep(); er.hidden = true;
    const cli = names.find(c => c.toLowerCase() === f.client.trim().toLowerCase());
    if (!cli) return fail('Elegí el cliente de la lista precargada.');
    for (const x of f.items) { if (!(n(x.qty) > 0)) return fail('Cantidad inválida en ' + x.code + '.'); if (!String(x.detalle || '').trim()) return fail('Indicá qué falla tiene ' + x.code + '.'); }
    if (!f.name.trim()) return fail('Indicá el nombre de quien entrega.'); if (!f.doc.replace(/\D/g, '')) return fail('Indicá el DNI de quien entrega.');
    const mail = f.email.trim().toLowerCase(); if (!mail) return fail('Falta el email del cliente para la constancia de devolución.'); if (!EMAIL_RE.test(mail)) return fail('El email del cliente no es válido: corregilo.');
    if (!f.sigC) return fail('Falta la firma del cliente: tocá FIRMAR.'); if (!f.sigT) return fail('Falta tu firma: tocá FIRMAR.');
    ev.target.disabled = true;
    const loc = await app.locate(el.querySelector('.drv-form')); if (!loc) { ev.target.disabled = false; return; }
    if (key(clientField.value) !== key(cli) || key(mailField.value) !== mail) { ev.target.disabled = false; return fail('Cambió el cliente o el correo. Volvé a confirmar.'); }
    const payload = { kind: 'FALLA', client: cli, email: mail, location: loc, items: f.items.map(x => ({ code: x.code, qty: n(x.qty), motivo: x.motivo, detalle: x.detalle.trim() })),
      firma_cliente: { name: f.name.trim(), doc: f.doc.replace(/\D/g, ''), png_b64: b64(f.sigC) }, firma_transportista: { png_b64: b64(f.sigT) } };
    const ok = await app.act('dev', { payload });
    if (!ok) { ev.target.disabled = false; return; }
    app.devForm = null; app.toast('Devolución registrada. Le llega a Devoluciones Montecaseros.'); await refreshDev(app, true); app.render();
  };
}
