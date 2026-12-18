// DEVOLUCIONES (BETA) · pantalla web: Depósito / Despacho (recibe los NO ENTREGADOS), Devoluciones Montecaseros (controla parciales y fallas)
// y Administración (todo, trazabilidad, correos y encendido de la beta). El servidor valida cada operación.
import '../styles/dev.css';
import { esc } from './util.js';
import { openSignature } from './driver-ui.js';
import { DEV_RESULTADOS, devOrdersFromRecords } from './dev-api.js';

const fmt = v => v == null || v === '' ? '—' : Number(v).toLocaleString('es-AR', { maximumFractionDigits: 3 });
const when = t => t ? new Date(t).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
const KIND = { NO_ENTREGADO: ['NO ENTREGADO', 'r'], PARCIAL: ['ENTREGA PARCIAL', 'w'], FALLA: ['FALLA', 'p'] };
const ST = { EN_CAMINO: ['EN CAMINO', 'w'], RECIBIDO: ['RECIBIDO · LISTO PARA REENVIAR', 'ok'], RECIBIDO_DIF: ['RECIBIDO CON DIFERENCIAS', 'r'], ACEPTADA: ['DEVOLUCIÓN ACEPTADA', 'ok'], ACEPTADA_DIF: ['ACEPTADA CON DIFERENCIAS', 'r'] };
const ROL = { CLIENTE: 'Cliente', TRANSPORTISTA: 'Transportista', DEPOSITO: 'Depósito', CONTROL: 'Control Montecaseros' };
const EVT = { REGISTRADA: 'Registró la devolución', FIRMA: 'Firmó', CORREO: 'Correo', RECIBIDA_DEPOSITO: 'Recibió en depósito', CONTROLADA: 'Controló y confirmó' };
const MAILK = { CONSTANCIA: 'Constancia de retiro (cliente)', ACEPTADA: 'Devolución aceptada (cliente)', DIFERENCIA: 'Diferencias (Administración)' };
const pill = ([t, c]) => '<span class="dv-pill dv-' + c + '">' + esc(t) + '</span>';
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'op-' + Date.now() + '-' + Math.random().toString(36).slice(2));

export async function openDev(api, me, frame) { const w = frame(me, 'Devoluciones', '#/devoluciones'); return mount(api, me, w); }
export async function mountDevHome(api, me) {
  const np = document.getElementById('noPanel'); const tt = np && np.querySelector('.ttl span'); if (tt) tt.textContent = 'Devoluciones';
  const card = np && np.querySelector('.auth-card'); if (card) card.hidden = true;
  let host = document.getElementById('devHome'); if (!host) { host = document.createElement('div'); host.id = 'devHome'; np.appendChild(host); }
  return mount(api, me, host);
}

async function mount(api, me, host) {
  const S = { view: null, list: [], open: {}, sigs: {}, cfg: null, busy: false };
  host.innerHTML = '<div class="dv-app"><div id="dvBody"><p class="dv-muted">Cargando…</p></div></div>';
  const body = host.querySelector('#dvBody');
  const toast = (t, bad) => { let el = document.getElementById('dvToast'); if (!el) { el = document.createElement('div'); el.id = 'dvToast'; el.className = 'dv-toast'; document.body.appendChild(el); }
    el.textContent = t; el.classList.toggle('bad', !!bad); el.hidden = false; clearTimeout(toast.k); toast.k = setTimeout(() => el.hidden = true, 5000); };
  const msg = e => String(e && e.message || e).replace(/^[A-Z_]+: /, '');
  async function load() {
    try { S.cfg = await api.devConfig(); } catch (e) { body.innerHTML = '<div class="dv-card">No se pudo cargar Devoluciones: ' + esc(msg(e)) + '</div>'; return; }
    const c = S.cfg.can;
    const views = [c.receive || c.view_all ? ['DEPOSITO', 'Depósito / Despacho'] : null, c.control || c.view_all ? ['MONTECASEROS', 'Devoluciones Montecaseros'] : null,
      c.view_all ? ['TODAS', 'Todas'] : null, c.manage || c.import ? ['CONFIG', 'Configuración'] : null].filter(Boolean);
    S.views = views; if (!S.view || !views.some(v => v[0] === S.view)) S.view = (views.find(v => v[0] !== 'CONFIG') || views[0] || [null])[0];
    if (S.cfg.enabled && S.view && S.view !== 'CONFIG') { try { S.list = await api.devList(S.view, 150); } catch (e) { S.list = []; toast(msg(e), true); } }
    draw();
  }
  function draw() {
    const c = S.cfg.can, on = S.cfg.enabled;
    const head = '<div class="dv-eyebrow">Devoluciones <span class="dv-beta">BETA</span></div><h1>' + (S.view === 'DEPOSITO' ? 'Pedidos a recibir' : S.view === 'MONTECASEROS' ? 'Devoluciones a controlar' : S.view === 'TODAS' ? 'Todas las devoluciones' : 'Configuración de Devoluciones') + '</h1>';
    const tabs = '<nav class="dv-tabs">' + S.views.map(([k, l]) => '<button type="button" data-v="' + k + '" class="' + (S.view === k ? 'on' : '') + '">' + l +
      (k !== 'CONFIG' && k === S.view && S.list.filter(x => x.open).length ? ' <b>' + S.list.filter(x => x.open).length + '</b>' : '') + '</button>').join('') + '</nav>';
    if (!S.views.length) { body.innerHTML = head + '<div class="dv-card">Tu usuario no tiene acceso a Devoluciones.</div>'; return; }
    if (!on && S.view !== 'CONFIG') { body.innerHTML = head + tabs + '<div class="dv-card dv-off"><b>Devoluciones está en BETA y todavía no está encendida.</b><p>' + (c.manage ? 'Encendela desde Configuración cuando quieran empezar.' : 'Administración la enciende cuando estén listos.') + '</p></div>'; wireTabs(); return; }
    if (S.view === 'CONFIG') { body.innerHTML = head + tabs + configHtml(); wireTabs(); wireConfig(); return; }
    const L = S.list, open = L.filter(x => x.open);
    const sub = S.view === 'DEPOSITO' ? 'Pedidos que el transportista marcó NO ENTREGADO y vuelven completos. Cada pedido trae el detalle de productos y cantidades; al recibir se controla producto por producto, se cuentan los bultos y se firma.'
      : S.view === 'MONTECASEROS' ? 'Entregas parciales y devoluciones por falla. Se controla producto por producto contra lo que cargó el transportista, se firma y se confirma. Al confirmar, el cliente recibe «Devolución aceptada».'
      : 'Todas las devoluciones con su trazabilidad completa: movimientos, firmas y correos.';
    body.innerHTML = head + tabs + '<p class="dv-sub">' + sub + '</p>' +
      '<div class="dv-kpis"><div><span>Por ' + (S.view === 'MONTECASEROS' ? 'controlar' : 'recibir') + '</span><b>' + open.length + '</b></div><div><span>Cerradas</span><b>' + (L.length - open.length) + '</b></div><div><span>Con diferencias</span><b class="' + (L.some(x => /DIF/.test(x.status)) ? 'dv-diff' : '') + '">' + L.filter(x => /DIF/.test(x.status)).length + '</b></div></div>' +
      (L.length ? L.map(caseHtml).join('') : '<div class="dv-empty">No hay devoluciones ' + (S.view === 'DEPOSITO' ? 'para recibir' : S.view === 'MONTECASEROS' ? 'para controlar' : 'registradas') + '.</div>');
    wireTabs();
    body.querySelectorAll('[data-act]').forEach(b => b.onclick = () => closeCase(S.list.find(x => x.id === b.dataset.act)));
    body.querySelectorAll('[data-tr]').forEach(b => b.onclick = () => { S.open[b.dataset.tr] = !S.open[b.dataset.tr]; draw(); });
    body.querySelectorAll('img[data-sig]').forEach(async img => { const id = img.dataset.sig; if (!S.sigs[id]) { try { S.sigs[id] = 'data:image/png;base64,' + await api.devSignature(id); } catch (e) { S.sigs[id] = ''; } } if (S.sigs[id]) img.src = S.sigs[id]; });
  }
  function wireTabs() { body.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { S.view = b.dataset.v; S.list = []; load(); }); }
  function caseHtml(x) {
    const closed = !x.open, total = (x.items || []).reduce((a, i) => a + Number(i.qty || 0), 0), totalRec = (x.items || []).reduce((a, i) => a + Number(i.rec || 0), 0);
    const canAct = x.open && ((x.destino === 'DEPOSITO' && S.cfg.can.receive) || (x.destino === 'MONTECASEROS' && S.cfg.can.control));
    return '<div class="dv-card" data-case="' + esc(x.id) + '"><div class="dv-ch">' + pill(KIND[x.kind]) + '<h2>' + (x.kind === 'NO_ENTREGADO' ? 'Pedido ' + esc((x.orders || []).join(', ')) + ' · ' : esc(x.number) + ' · ') + esc(x.client) + '</h2>' + pill(ST[x.status] || [x.status, 'g']) + '</div>' +
      '<p class="dv-meta">' + [x.kind === 'NO_ENTREGADO' ? esc(x.number) : (x.orders || []).length ? 'Pedido ' + esc(x.orders.join(', ')) : '', x.route_number ? 'Hoja ' + esc(x.route_number) : 'Solapa Devoluciones', esc(x.driver), when(x.created_at),
        x.motivo ? 'Motivo: <b>' + esc(x.motivo) + '</b>' : '', x.bultos != null ? 'Bultos: <b>' + x.bultos + '</b>' + (x.rec_bultos != null ? ' → <b class="' + (x.rec_bultos !== x.bultos ? 'dv-diff' : '') + '">' + x.rec_bultos + ' recibidos</b>' : '') : ''].filter(Boolean).join(' · ') + '</p>' +
      (!(x.items || []).length ? '<div class="dv-note w">Sin detalle de productos. Controlá la mercadería contra el remito.</div>' : '') +
      (x.sin_detalle ? '<div class="dv-note w">' + ((x.sin_detalle_orders || []).length ? 'Pedido(s) sin detalle en el informe: <b>' + esc(x.sin_detalle_orders.join(', ')) + '</b>. ' : '') + 'Controlá los pedidos sin detalle y las cargas manuales contra el remito.</div>' : '') +
      ((x.items || []).length ? '<div class="dv-tbl"><table><tr><th>Código</th><th>Producto</th>' + (x.kind === 'NO_ENTREGADO' ? '' : '<th>Motivo</th>') + '<th>' + (x.kind === 'NO_ENTREGADO' ? 'Tiene que volver' : 'Declarado') + '</th>' + (closed ? '<th>Recibido</th>' + (x.destino === 'MONTECASEROS' ? '<th>Resultado</th>' : '') : '') + '</tr>' +
        x.items.map(i => '<tr><td><b>' + esc(i.code) + '</b></td><td>' + esc(i.description) + ((x.orders || []).length > 1 && i.order ? '<small>Pedido ' + esc(i.order) + '</small>' : '') + (i.extra ? ' <span class="dv-pill dv-b">agregado</span>' : '') + (i.manual ? ' <span class="dv-pill dv-w">cargado a mano</span>' : '') + '</td>' + (x.kind === 'NO_ENTREGADO' ? '' : '<td>' + esc(i.motivo || '') + (i.detalle ? '<small>' + esc(i.detalle) + '</small>' : '') + '</td>') +
          '<td><b>' + fmt(i.qty) + '</b> u.</td>' + (closed ? '<td class="' + (Number(i.rec) !== Number(i.qty) ? 'dv-diff' : '') + '">' + fmt(i.rec) + ' u.' + (Number(i.rec) !== Number(i.qty) ? ' (' + fmt(Number(i.rec) - Number(i.qty)) + ')' : ' ✓') + '</td>' + (x.destino === 'MONTECASEROS' ? '<td>' + esc(i.resultado || '') + '</td>' : '') : '') + '</tr>').join('') +
        '<tr class="dv-tot"><td></td><td><b>Total</b></td>' + (x.kind === 'NO_ENTREGADO' ? '' : '<td></td>') + '<td><b>' + fmt(total) + '</b> u.</td>' + (closed ? '<td><b>' + fmt(totalRec) + '</b> u.</td>' + (x.destino === 'MONTECASEROS' ? '<td></td>' : '') : '') + '</tr></table></div>' : '') +
      (x.rec_obs ? '<p class="dv-meta">Observación: <b>' + esc(x.rec_obs) + '</b></p>' : '') +
      '<div class="dv-acts">' + (canAct ? '<button type="button" class="btn dark" data-act="' + esc(x.id) + '">' + (x.destino === 'DEPOSITO' ? 'RECIBIR Y CONTROLAR' : 'CONTROLAR Y CONFIRMAR') + '</button>' : '') +
      '<button type="button" class="btn soft" data-tr="' + esc(x.id) + '">' + (S.open[x.id] ? 'OCULTAR TRAZABILIDAD' : 'TRAZABILIDAD') + '</button></div>' + (S.open[x.id] ? trazaHtml(x) : '') + '</div>';
  }
  function trazaHtml(x) {
    return '<div class="dv-traza"><div><div class="dv-lbl">Movimientos</div><div class="dv-tl">' + (x.eventos || []).filter(e => e.kind !== 'FIRMA').map(e => '<div><time>' + when(e.at) + '</time><b>' + esc(e.quien) + '</b> · ' + esc(EVT[e.kind] || e.kind) +
      (e.kind === 'CORREO' ? ': ' + esc(MAILK[e.detail.tipo] || e.detail.tipo) + ' → ' + esc(e.detail.para) : '') + ((e.detail && e.detail.diferencias || []).length ? ' · <b class="dv-diff">' + e.detail.diferencias.length + ' diferencia(s)</b>' : '') + '</div>').join('') + '</div>' +
      (x.correos ? '<div class="dv-lbl">Correos</div>' + (x.correos.length ? x.correos.map(m => '<div class="dv-mail">' + esc(MAILK[m.kind] || m.kind) + ' · ' + esc(m.to) + ' · <b>' + esc(m.status) + '</b>' + (m.error ? ' · ' + esc(m.error) : '') + (m.copia ? ' · <span class="dv-pill dv-g">copia oculta</span>' : '') + '</div>').join('') : '<div class="dv-muted">Sin correos.</div>') : '') + '</div>' +
      '<div><div class="dv-lbl">Firmas</div>' + (x.firmas || []).map(f => '<div class="dv-sig"><img data-sig="' + esc(f.id) + '" alt="Firma ' + esc(ROL[f.rol] || f.rol) + '"><div><b>' + esc(ROL[f.rol] || f.rol) + '</b> · ' + esc(f.nombre) + (f.doc ? ' · DNI ' + esc(f.doc) : '') +
        '<small>' + esc(f.texto || '') + '</small><small>' + when(f.at) + (f.location && f.location.lat ? ' · 📍 ' + Number(f.location.lat).toFixed(4) + ', ' + Number(f.location.lon).toFixed(4) : f.location && f.location.missing_reason ? ' · sin ubicación: ' + esc(f.location.missing_reason) : '') + '</small><small class="dv-muted">Huella ' + esc(String(f.sha256 || '').slice(0, 16)) + '…</small></div></div>').join('') + '</div></div>';
  }
  function closeCase(x) {
    const dep = x.destino === 'DEPOSITO', st = { sig: null };
    const m = document.createElement('div'); m.className = 'dv-modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
    m.innerHTML = '<div class="dv-mbox"><div class="dv-eyebrow">' + (dep ? 'Recepción en depósito' : 'Control de devolución') + '</div><h2>' + (dep ? 'Pedido ' + esc((x.orders || []).join(', ')) : esc(x.number)) + ' · ' + esc(x.client) + '</h2>' +
      '<p class="dv-meta">' + esc(x.route_number ? 'Hoja ' + x.route_number : 'Solapa Devoluciones') + ' · ' + esc(x.driver) + (x.motivo ? ' · ' + esc(x.motivo) : '') + '</p>' +
      ((x.items || []).length ? '<div class="dv-tbl"><table><tr><th>Código</th><th>Producto</th><th>' + (dep ? 'Tiene que volver' : 'Declarado') + '</th><th>Recibido</th>' + (dep ? '' : '<th>Resultado</th>') + '</tr>' +
        x.items.map(i => '<tr><td><b>' + esc(i.code) + '</b></td><td>' + esc(i.description) + (i.motivo ? '<small>' + esc(i.motivo) + (i.detalle ? ' · ' + esc(i.detalle) : '') + '</small>' : '') + '</td><td>' + fmt(i.qty) + '</td>' +
          '<td><input class="ed dv-q" type="number" min="0" step="any" value="' + Number(i.qty) + '" data-rq="' + i.n + '"></td>' + (dep ? '' : '<td><select class="ed" data-rr="' + i.n + '"><option value="">Elegí…</option>' + DEV_RESULTADOS.map(r => '<option' + (/^Falla/.test(i.motivo || '') && r === 'Falla confirmada' ? ' selected' : '') + '>' + r + '</option>').join('') + '</select></td>') + '</tr>').join('') + '</table></div>' : '') +
      (dep ? '<div class="dv-grid2"><label><span class="dv-lbl">Bultos declarados</span><input class="ed" value="' + (x.bultos ?? '') + '" disabled></label><label><span class="dv-lbl">Bultos recibidos *</span><input class="ed" type="number" min="0" data-rb value="' + (x.bultos ?? '') + '"></label></div>' +
        '<label class="dv-chk"><input type="checkbox" data-rok checked> Llegó cerrado y en buen estado.</label>' : '') +
      '<label><span class="dv-lbl">Observación</span><input class="ed" data-robs placeholder="Obligatoria si hay diferencias"></label>' +
      '<span class="dv-lbl">Firma de quien ' + (dep ? 'recibe' : 'controló') + ' *</span><div class="sigbox"><img class="sig-prev" alt="Firma" hidden><span class="sig-empty">Falta tu firma</span><button type="button" class="btn dark sig-open">FIRMAR</button></div>' +
      '<p class="dv-muted">' + (dep ? 'Si lo recibido no coincide con lo declarado, se avisa por correo a todos los Administradores generales.' : 'Al confirmar se envía «Devolución aceptada» al cliente' + (x.email ? ' (' + esc(x.email) + ')' : ' (sin correo cargado: no se envía)') + '. Si hay diferencias, también se avisa a todos los Administradores generales.') + '</p>' +
      '<div class="dv-acts"><button type="button" class="btn dark" data-ok>' + (dep ? 'CONFIRMAR RECEPCIÓN' : 'CONFIRMAR DEVOLUCIÓN') + '</button><button type="button" class="btn soft" data-cancel>CANCELAR</button><span class="dv-err" hidden></span></div></div>';
    document.body.appendChild(m);
    const er = m.querySelector('.dv-err'), fail = t => { er.textContent = t; er.hidden = false; };
    const img = m.querySelector('.sig-prev'), so = m.querySelector('.sig-open');
    so.onclick = () => openSignature(so, dep ? 'FIRMA DE QUIEN RECIBE EN DEPÓSITO' : 'FIRMA DE QUIEN CONTROLÓ LA DEVOLUCIÓN', png => { st.sig = png; img.src = png; img.hidden = false; m.querySelector('.sig-empty').hidden = true; so.textContent = 'FIRMAR DE NUEVO'; });
    m.querySelector('[data-cancel]').onclick = () => m.remove();
    m.querySelector('[data-ok]').onclick = async ev => {
      er.hidden = true;
      const items = (x.items || []).map(i => ({ n: i.n, rec: m.querySelector('[data-rq="' + i.n + '"]').value === '' ? null : Number(m.querySelector('[data-rq="' + i.n + '"]').value), resultado: dep ? undefined : m.querySelector('[data-rr="' + i.n + '"]').value }));
      if (items.some(i => i.rec == null || !(i.rec >= 0))) return fail('Indicá la cantidad recibida de cada producto.');
      if (!dep && items.some(i => !i.resultado)) return fail('Elegí el resultado de cada producto.');
      const obs = m.querySelector('[data-robs]').value.trim(), bul = dep ? m.querySelector('[data-rb]').value : null, ok = dep ? m.querySelector('[data-rok]').checked : null;
      if (dep && (bul === '' || !(Number(bul) >= 0))) return fail('Indicá los bultos recibidos.');
      const dif = items.some((i, k) => i.rec !== Number(x.items[k].qty)) || (dep && (Number(bul) !== x.bultos || !ok));
      if (dif && !obs) return fail('Hay diferencias: escribí una observación.');
      if (!st.sig) return fail('Falta tu firma: tocá FIRMAR.');
      const p = { op_id: uid(), items, obs, firma: { png_b64: st.sig.split(',')[1] }, ...(dep ? { bultos: Number(bul), ok } : {}) };
      ev.target.disabled = true;
      try { const r = dep ? await api.devReceive(x.id, x.version, p) : await api.devControl(x.id, x.version, p); m.remove();
        toast((r.diferencias || []).length ? '⚠ Confirmado con diferencias: se avisó por correo a todos los Administradores generales.' : dep ? '✓ Pedido recibido. Queda listo para reenviar.' : '✓ Devolución aceptada. Se envía el correo al cliente.'); load(); }
      catch (e) { ev.target.disabled = false; fail(/VERSION_CONFLICT|ALREADY_CLOSED/.test(e.message) ? 'Otra persona ya la cerró o la cambió: actualizá la pantalla.' : msg(e)); }
    };
  }
  function configHtml() {
    const c = S.cfg, i = c.import;
    return '<div class="dv-grid2"><div class="dv-card"><h2>Estado de la beta</h2><p>' + (c.enabled ? '<span class="dv-pill dv-ok">ENCENDIDA</span>' : '<span class="dv-pill dv-g">APAGADA</span>') +
      (c.updated_by ? ' <span class="dv-muted">· ' + esc(c.updated_by) + ' · ' + when(c.updated_at) + '</span>' : '') + '</p>' +
      '<p class="dv-muted">Con la beta apagada nadie ve Devoluciones (tampoco el transportista) y el servidor no registra nada. Lo ya registrado se conserva.</p>' +
      (c.can.manage ? '<button type="button" class="btn ' + (c.enabled ? 'soft' : 'dark') + '" data-toggle>' + (c.enabled ? 'APAGAR LA BETA' : 'ENCENDER LA BETA') + '</button>' : '') + '</div>' +
      '<div class="dv-card"><h2>Datos precargados</h2><p class="dv-muted">El detalle de cada pedido, el catálogo de productos y la lista de clientes salen del <b>informe de pedidos</b> (con renglones por producto). Se actualizan solos cada vez que se carga el informe en el constructor de hojas' + (c.enabled ? '' : ' (con la beta encendida)') + '. También lo podés cargar acá.</p>' +
      '<p>' + (i ? 'Última carga: <b>' + esc(i.file || '') + '</b> · ' + when(i.at) + ' · ' + esc(i.by || '') + ' · ' + fmt(i.orders) + ' pedidos · ' + fmt(i.lines) + ' renglones' : 'Todavía no se cargó ningún informe.') + '<br>Productos en el catálogo: <b>' + fmt(c.products) + '</b></p>' +
      (c.can.import && c.enabled ? '<label class="btn soft dv-file">CARGAR INFORME DE PEDIDOS (.xlsx)<input type="file" accept=".xlsx,.xls" data-file hidden></label><span class="dv-muted" data-fst></span>' : '') + '</div></div>' +
      (Array.isArray(c.bcc) ? bccHtml(c.bcc) : '');
  }
  // V2 · Destinatarios de copia oculta (solo Administradores generales): reciben una copia propia de la constancia y de «Devolución aceptada»
  function bccHtml(L) {
    return '<div class="dv-card"><h2>Destinatarios de copia oculta</h2><p class="dv-muted">Reciben una copia de la <b>constancia de devolución</b> y de <b>«Devolución aceptada»</b>. Cada copia es un envío aparte: el cliente nunca ve estas direcciones. Las diferencias se avisan siempre a todos los Administradores generales activos.</p>' +
      (L.length ? '<div class="dv-tbl"><table><tr><th>Correo</th><th>Estado</th><th></th></tr>' + L.map(b => '<tr data-bcc="' + esc(b.id) + '"><td><input class="ed dv-bcc-in" value="' + esc(b.email) + '" data-bmail></td><td>' +
        '<label class="dv-chk"><input type="checkbox" data-bon' + (b.enabled ? ' checked' : '') + '> ' + (b.enabled ? 'Habilitado' : 'Deshabilitado') + '</label></td><td class="dv-acts"><button type="button" class="btn soft" data-bsave>GUARDAR</button><button type="button" class="btn soft" data-bdel>ELIMINAR</button></td></tr>').join('') + '</table></div>'
        : '<p class="dv-muted">Todavía no hay destinatarios.</p>') +
      '<div class="dv-acts"><input class="ed dv-bcc-in" type="email" data-bnew placeholder="correo@okaccesorios.com.ar"><button type="button" class="btn dark" data-badd>AGREGAR</button></div></div>';
  }
  function wireConfig() {
    const bset = async (fn, okMsg) => { try { S.cfg = await fn(); toast(okMsg); draw(); } catch (e) { toast(msg(e), true); } };
    const ba = body.querySelector('[data-badd]'); if (ba) ba.onclick = () => bset(() => api.devBccSave(null, body.querySelector('[data-bnew]').value, true), 'Destinatario agregado.');
    body.querySelectorAll('[data-bcc]').forEach(tr => { const id = tr.dataset.bcc;
      tr.querySelector('[data-bsave]').onclick = () => bset(() => api.devBccSave(id, tr.querySelector('[data-bmail]').value, tr.querySelector('[data-bon]').checked), 'Destinatario guardado.');
      tr.querySelector('[data-bon]').onchange = () => bset(() => api.devBccSave(id, tr.querySelector('[data-bmail]').value, tr.querySelector('[data-bon]').checked), 'Destinatario actualizado.');
      tr.querySelector('[data-bdel]').onclick = () => bset(() => api.devBccDelete(id), 'Destinatario eliminado.'); });
    const t = body.querySelector('[data-toggle]'); if (t) t.onclick = async () => { t.disabled = true; try { S.cfg = await api.devSetEnabled(!S.cfg.enabled); toast(S.cfg.enabled ? 'Devoluciones (beta) encendida.' : 'Devoluciones (beta) apagada.'); window.OKD_DEV = S.cfg; draw(); } catch (e) { t.disabled = false; toast(msg(e), true); } };
    const f = body.querySelector('[data-file]'); if (f) f.onchange = async () => {
      const file = f.files[0], st = body.querySelector('[data-fst]'); if (!file) return; st.textContent = 'Leyendo ' + file.name + '…';
      try { const orders = await parseInforme(file); if (!orders.length) throw new Error('El archivo no tiene renglones de productos (columnas Pedido Nº, Cliente, Producto, Cant.).');
        st.textContent = 'Guardando ' + orders.length + ' pedidos…'; const r = await api.devImportLines(file.name, orders);
        if (r.skipped) throw new Error('La beta está apagada.'); toast('Informe cargado: ' + r.orders + ' pedidos, ' + r.lines + ' renglones.'); load(); }
      catch (e) { st.textContent = ''; toast(msg(e), true); } };
  }
  await load();
}

// informe de pedidos (.xlsx) → [{id, client, lines:[{code, description, quantity}]}] (mismo formato que usa el constructor)
async function parseInforme(file) {
  if (!window.XLSX) await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = '/legacy/xlsx.full.min.js'; s.onload = ok; s.onerror = () => ko(new Error('No se pudo cargar el lector de Excel.')); document.head.appendChild(s); });
  const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
  for (const name of wb.SheetNames) {
    const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: '' });
    const h = rows.findIndex(r => r.some(c => norm(c).startsWith('pedido')) && r.some(c => norm(c) === 'producto')); if (h < 0) continue;
    const H = rows[h].map(norm), col = t => H.findIndex(x => t.some(y => x === y || x.startsWith(y)));
    const cP = col(['pedidon', 'pedido']), cC = col(['cliente']), cPr = col(['producto']), cQ = col(['cant']);
    if ([cP, cC, cPr, cQ].some(i => i < 0)) continue;
    const recs = new Map();
    for (const r of rows.slice(h + 1)) { const id = String(r[cP] || '').trim(); if (!id) continue;
      const o = recs.get(id) || { id, cliente: String(r[cC] || '').trim(), merchandiseLines: [] }; recs.set(id, o);
      const prod = String(r[cPr] || ''), m = prod.match(/^\s*\[([^\]]+)\]\s*(.+)$/);
      if (prod && !/^\s*\[\s*ENV[IÍ]O\s*-/i.test(prod)) o.merchandiseLines.push({ code: m ? m[1].trim() : '', description: m ? m[2].trim() : prod, quantity: String(r[cQ] || '') }); }
    return devOrdersFromRecords([...recs.values()]);
  }
  return [];
}
