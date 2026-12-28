import { resolveOrderConflict } from './online/order-conflict.js';
import './styles/offline.css';
import './styles/online.css';
import './styles/login-brand.css';
import './styles/help.css';
import { installHelp } from './online/help.js';   // instructivos «▷ Ver cómo se hace» (los videos se descargan solo al abrirlos)
import { createApi } from './online/api.js';
import { renderLogin, renderSetPassword, renderNewPassword } from './online/auth-ui.js';
import { UsersPanel } from './online/users-ui.js';
import { openAccount } from './online/account-ui.js';
import { esc } from './online/util.js';
import { hasPerm, ROLE_LABEL } from '../supabase/functions/_shared/rules.js';
import { ensurePinGate, startPinLockWatcher } from './online/session-pin.js';
import { initPushNotifications, revokePushOnLogout, retryPendingPushUnsubscribe } from './online/push-notifications.js';
import { canSwitch, viewMode, switchTo, switcherHtml, wireSwitcher, checkRevoked, watchRevocation } from './online/role-view.js';
import { initStickyHeader } from './online/sticky-header.js';   // V4.27: cabecera, buscador y filtros fijos (solo presentación)
try { initStickyHeader(); } catch (e) { /* nunca bloquea el arranque */ }

import { installComCapture } from './online/com-capture.js';
const api = createApi();
installComCapture(api);
import('./online/com-ingest.js').then(m => m.installComIngest(api)).catch(() => {});   // Autorizaciones Comerciales: historial desde las cargas de Depósito (en segundo plano)
import { initApprovalsBell } from './online/approvals-bell.js';   // V4.27: campana de aprobaciones (solo lectura y navegación)
try { window.__okdBootHash = location.hash; } catch (e) { }   // Autorizaciones comerciales: enlace directo de la alarma (antes de cualquier redirección)
try { initApprovalsBell(api); } catch (e) { /* nunca bloquea el arranque */ }
const $ = s => document.querySelector(s);
const show = id => ['#auth', '#noPanel', '#operario'].forEach(s => { $(s).hidden = s !== id; });
let legacyLoaded = false;

const legacyAssetUrl = url => {
  // despacho-v15.js cambia fuera del bundle de Vite. Su versión no puede depender del hash de main:
  // si solo cambia el archivo público, el bundle conserva el mismo nombre y el navegador puede reutilizarlo.
  // Para el constructor operativo usamos un cache-buster por apertura; el resto de librerías conserva caché estable.
  const buildAsset = (() => { try { return new URL(import.meta.url).pathname.split('/').pop() || 'build'; } catch (e) { return 'build'; } })();
  const version = /\/legacy\/despacho-v15\.js(?:\?|$)/.test(url) ? String(Date.now()) : buildAsset;
  return url + (url.includes('?') ? '&' : '?') + 'v=' + encodeURIComponent(version);
};
async function loadText(url) { const u = legacyAssetUrl(url); const r = await fetch(u, { cache: 'reload' }); if (!r.ok) throw new Error('No se pudo cargar ' + url); return r.text(); }
function loadScript(url) {
  const u = legacyAssetUrl(url);
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = u; s.onload = res; s.onerror = () => rej(new Error('No se pudo cargar ' + url)); document.body.appendChild(s); });
}
// Panel del Operario = versión offline v15 sin cambios de lógica (se carga recién con sesión válida)
async function loadLegacy() {
  if (!legacyLoaded) {
  // Puente con el servidor: la confirmación de envíos provisorios se guarda server-side
  window.OKD_BRIDGE = {
    com: { alerts: (orders, cuits) => api.comOrderAlerts(orders, cuits), alarm: (order, sheet, client, cuit, reason, op) => api.comAlarmRaise(order, sheet, client, cuit, reason, op) },   // Autorizaciones comerciales: «CONSULTAR APROBACIÓN» (solo lectura)
    shipping: { confirm: p => api.shippingConfirm(p), invalidate: p => api.shippingInvalidate(p) },
    orders: { reserve: (k, o) => api.reserveOrders(k, o), release: (k, o) => api.releaseOrders(k, o) },
    noc: { reconcile: (imp, items, complete) => api.reconcileCreditNotes(imp, items, complete), reassociate: (app, k) => api.nocReassociate(app, k), detect: (k, items) => api.detectCreditNotes(k, items), apply: p => api.applyCreditNote(p), applyFinancing: p => api.consumeCreditNoteFinancing(p), release: (k, fp) => api.releaseCreditNote(k, fp), floors: p => api.nocSheetFloors(p), review: k => api.nocReviewSheet(k) },
    financing: { keys: () => api.financingPlanKeys(), sync: (imp, plans) => api.syncFinancingPlans(imp, plans), forClients: keys => api.financingPlansFor(keys) },
    locations: { internal: () => api.listInternalLocations() },
    drafts: { touch: (k, n, c, cnt, o, content) => api.touchDraft(k, n, c, cnt, o, content), content: k => api.draftContent(k), remove: k => api.deleteDraft(k), list: () => api.listDrafts() },
    routes: { routing: () => api.routingRules(), rules: () => api.financialRules(), template: id => api.currentTemplate(id), pdf: { settings: () => api.dispatchSettings(), save: (id, v, n, b) => api.saveRoutePdf(id, v, n, b), error: (id, v, m) => api.routePdfError(id, v, m), snapshot: id => api.routePdfSnapshot(id), download: (id, v) => api.downloadRoutePdf(id, v) }, refreshModels: (id, m) => api.routeRefreshModels(id, m),   // 10/12/2026: PDF / Excel / pantalla de la versión GUARDADA
   
      vehicles: () => api.listVehicles(), carriers: () => api.listCarriers(), responsables: id => api.responsables(id), conflict: api._rpc ? (m,k,ids)=>resolveOrderConflict(api,m,k,ids) : null,
      dispatchExternal: (p,release) => release ? api._rpc('route_release_publish',{p,p_conflicts:release,p_external:true}) : api.dispatchExternalRoute(p), publish: async (p,release) => { try {
        if (['CT-ESTE', 'CT-ALR'].includes(p.carrier_id)) {
          p.customer_receipt_version = 1;
          for (const stop of p.stops) {
            if (stop.stop_type !== 'PEDIDO') continue;
            stop.merchandise = (stop.order_numbers || []).filter(id => String(id) !== String(stop.ship_order)).flatMap(id => {
              const order = window.OKD?.OrderIndex.get(String(id));
              if (!order || order.isShipping) return [];
              return (order.merchandiseLines || []).map(line => ({ ...line, order: String(id) }));
            });
          }
        }
        if(release){
          const r=await api._rpc('route_release_publish',{p,p_conflicts:release,p_external:false});
          api.flushPushQueue().catch(()=>null);return r;
        }
        return await (p && p.revision_route_id ? api.publishRouteRevision(p) : api.publishRoute(p)); } catch (e) {
        // Reglas financieras cambiadas: se recalcula con la versión vigente y se pide revisar antes de publicar
        if (/ROUTING_RULES_OUTDATED/.test(e.message || '')) { const g = await api.routingRules(); window.OKD_APPLY_ROUTING && window.OKD_APPLY_ROUTING(g); throw new Error('Las reglas de asignación cambiaron (v' + g.version + '). Se recalcularon solo las asignaciones automáticas (las reasignaciones manuales se conservan): revisá la hoja y publicá de nuevo.'); }
        if (/(^|[^_])RULES_OUTDATED/.test(e.message || '')) { const f = await api.financialRules(); window.OKD_APPLY_RULES && window.OKD_APPLY_RULES(f); throw new Error('Las reglas financieras cambiaron (v' + f.version + '). Se recalculó la hoja: revisá los montos y publicá de nuevo.'); }
        throw e; } }, status: id => api.routeStatus(id), subscribe: cb => api.subscribe(cb) }
  };
  window.OKD_INDEX_ORDER_INVOICES = async (file, records) => {
    // Devoluciones (beta): el mismo informe de pedidos alimenta el detalle de cada pedido, el catálogo y los clientes (no bloquea ni falla la carga)
    if (window.OKD_DEV && window.OKD_DEV.enabled && window.OKD_DEV.can && window.OKD_DEV.can.import && api.devImportLines)
      import('./online/dev-api.js').then(m => api.devImportLines(file.name, m.devOrdersFromRecords(records))).catch(e => console.warn('Devoluciones · informe:', e.message));
    if (api.mode !== 'online') { if (api.comIndexOrders) await api.comIndexOrders(records.map(order => ({ id: order.id, invoices: order.facturas, refac: order.refac || [] }))); return; }   // demo: = noc_import_orders
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    const orders = records.map(order => ({ id: order.id, invoices: order.facturas, ...(order.refac && order.refac.length ? { refac: order.refac } : {}) }));   // 15/12: refacturación informada en «Obs Pedido»
    await api._rpc('noc_import_orders', { p_hash: hash, p_orders: orders });
  };
  window.OKD_SYNC_RECEIPT_ITEMS = async records => {
    if (api.mode !== 'online' || !records?.length) return;
    const { orders } = await api._rpc('sync_pending_receipt_items', {});
    if (!orders?.length) return;
    const wanted = new Set(orders);
    const rows = {};
    for (const o of records) {
      if (wanted.has(String(o.id)) && !o.isShipping && o.merchandiseLines?.length) {
        rows[o.id] = { client: o.cliente, lines: o.merchandiseLines.map(line => ({ ...line, order: String(o.id) })) };
      }
    }
    if (Object.keys(rows).length) await api._rpc('sync_pending_receipt_items', { p_rows: rows });
  };
  const [xlsx, worker] = await Promise.all([loadText('/legacy/xlsx.full.min.js'), loadText('/legacy/worker.js')]);
  $('#src-xlsx').textContent = xlsx; $('#src-worker').textContent = worker;
  for (const f of ['exceljs.min.js', 'jspdf.umd.min.js', 'jspdf.plugin.autotable.min.js', 'financing.js', 'despacho-v15.js']) await loadScript('/legacy/' + f);
  legacyLoaded = true;
  }
  try {
    const raw = sessionStorage.getItem('okd_open_revision');
    if (raw && window.OKD_LEGACY && window.OKD_LEGACY.openDraft) {
      const x = JSON.parse(raw);
      await window.OKD_LEGACY.openDraft(x.sheet_key, x.name, x.content);
      sessionStorage.removeItem('okd_open_revision');
    }
  } catch (e) { console.error('No se pudo abrir la corrección aprobada', e); }
}

// ===== Módulos (RC1.1): el menú muestra solo lo autorizado y cada URL valida el permiso (el servidor valida igual) =====
const canApprovals = me => hasPerm(me, 'can_approve_internal_route_changes');
const adminUi = () => import('./online/admin-ui.js');
const isAdminHome = me => me?.role === 'ADMIN' || hasPerm(me, 'users.view') || hasPerm(me, 'settings.manage');
// RC4: Superior Despacho y Operario Depósito también tienen su dashboard propio
const RC4_HOME = me => isAdminHome(me) || ['SUPERVISOR_DESPACHO', 'OPERARIO_DEPOSITO'].includes(me.role);
const rc4Ui = () => import('./online/rc4-ui.js');
const rc4Open = fn => async me => { const [r, a] = await Promise.all([rc4Ui(), adminUi()]); return r[fn](api, me, a.frameFor, a.plantillasSection); };
const canReq = me => hasPerm(me, 'requests.create') || hasPerm(me, 'requests.view_team') || hasPerm(me, 'requests.approve_team') || me.role === 'ADMIN';
const MODULE_ROUTES = {
  '#/dashboard': { ok: RC4_HOME, open: async me => (await adminUi()).openDashboard(api, me) },
  '#/nueva-hoja': { ok: me => hasPerm(me, 'routes.create'), open: async me => { closeOverlay(); show('#operario'); await mountLegacyRc4(me, '#/despacho'); history.replaceState(null, '', location.pathname + '#/despacho'); const b = document.getElementById('tabNew'); if (b) b.click(); } },
  '#/solicitudes': { ok: canReq, open: rc4Open('openRequests') },
  '#/notificaciones': { ok: me => hasPerm(me, 'routes.create') || canReq(me), open: rc4Open('openNotifications') },
  '#/vehiculos': { ok: me => hasPerm(me, 'vehicle_mileage.view') || hasPerm(me, 'vehicles.view') || hasPerm(me, 'vehicles.manage'), open: rc4Open('openVehicles') },
  '#/config-operativa': { ok: me => hasPerm(me, 'columns.view') || hasPerm(me, 'columns.manage_defaults') || hasPerm(me, 'vehicle_mileage.view'), open: rc4Open('openOperationalConfig') },
  '#/despacho': { ok: me => hasPerm(me, 'routes.create'), open: async me => { closeOverlay(); show('#operario'); await mountLegacyRc4(me, '#/despacho'); } },
  '#/borradores': { ok: me => hasPerm(me, 'routes.create'), open: async me => (await adminUi()).openDrafts(api, me) },
  '#/inspecciones': { ok: me => ['ADMIN', 'SUPERVISOR_DESPACHO', 'OPERARIO_DEPOSITO'].includes(me.role), open: async me => { const [a, m] = await Promise.all([adminUi(), import('./online/inspections-ui.js')]); return m.openInspections(api, me, a.frameFor); } },   // V4.25
  '#/recorridos': { ok: me => hasPerm(me, 'signatures.view'), open: async me => (await adminUi()).openRecorridos(api, me) },   // V4.24
  '#/historial': { ok: me => hasPerm(me, 'routes.view_all') || hasPerm(me, 'routes.view_team') || hasPerm(me, 'routes.view_own'), open: async me => (await adminUi()).openHistory(api, me) },
  '#/aprobaciones': { ok: canApprovals, open: async me => { const { ApprovalsPanel } = await import('./online/approvals-ui.js'); await new ApprovalsPanel(api, me).open(); } },
  '#/usuarios': { ok: me => hasPerm(me, 'users.view'), open: async me => { await new UsersPanel(api, me, null, logout).open(); await withNav(me, '#/usuarios'); } },
  // carriers.manage (p. ej. Operario Depósito) entra SOLO a la sección Transportistas: cualquier otra sección por URL directa → 403,
  // y Configuración le muestra únicamente esa pestaña. No habilita Configuración global, Emails ni otras secciones.
  '#/configuracion': { ok: me => hasPerm(me, 'settings.manage') || hasPerm(me, 'vehicles.manage') || (hasPerm(me, 'carriers.manage') && ['', 'transportistas'].includes(cfgSec())),
    open: async me => (await adminUi()).openConfig(api, me, cfgSec(), { only: hasPerm(me, 'settings.manage') || hasPerm(me, 'vehicles.manage') ? null : ['transportistas'] }) },
  '#/informes': { ok: me => hasPerm(me, 'can_view_commercial_transport_reports') || hasPerm(me, 'can_manage_commercial_transport_reports'), open: async me => { const { ReportsPanel } = await import('./online/reports-ui.js'); await new ReportsPanel(api, me, logout).open(); await withNav(me, '#/informes'); } },
  '#/conciliacion-noc': { ok: me => hasPerm(me, 'credit_notes.manage'), open: async me => (await adminUi()).openNocRecon(api, me) },
  '#/auditoria': { ok: me => hasPerm(me, 'audit.view'), open: async me => (await adminUi()).openAudit(api, me) },
  // Comunicaciones internas (módulo separado): el servidor valida cada operación; el menú solo refleja los permisos efectivos
  // Autorizaciones comerciales (módulo separado): se carga SOLO al entrar; el servidor valida cada operación
  '#/autorizaciones': { ok: me => ['com.request', 'com.approve', 'com.track', 'rec.create', 'rec.treasury'].some(p => hasPerm(me, p)) || me.role === 'ADMIN', open: async me => { const [a, c] = await Promise.all([adminUi(), import('./online/com-ui.js')]); return c.openCom(api, me, a.frameFor); } },
  '#/comunicaciones': { ok: me => hasPerm(me, 'comms.view'), open: async me => { const [a, c] = await Promise.all([adminUi(), import('./online/comms-ui.js')]); return c.openComms(api, me, a.frameFor); } },
  // Devoluciones (beta 18/12): Depósito / Despacho, Devoluciones Montecaseros y Administración; el servidor valida cada operación
  '#/devoluciones': { ok: me => ['dev.receive', 'dev.control', 'dev.view_all', 'dev.manage'].some(p => hasPerm(me, p)), open: async me => { const [a, d] = await Promise.all([adminUi(), import('./online/dev-ui.js')]); return d.openDev(api, me, a.frameFor); } },
  '#/backup': { ok: me => hasPerm(me, 'settings.manage') || hasPerm(me, 'backup.manage'), open: async me => (await adminUi()).openBackup(api, me) },
  // transportistas: su pantalla sin panel (igual que antes). Usuario habilitado con "Permitir asignación de hojas de ruta":
  // la URL lo lleva a la vista Transportista (Mis rutas) con el selector; sin el permiso → 403 (y el servidor rechaza igual).
  '#/mis-hojas': { ok: me => hasPerm(me, 'routes.view_assigned') || hasPerm(me, 'routes.receive_internal'), open: async me => { closeOverlay(); if (canSwitch(me) && viewMode(me) !== 'TRANSPORTISTA') await switchTo(me, 'TRANSPORTISTA'); } },
  '#/mis-rutas': { ok: me => canSwitch(me), open: async me => { closeOverlay(); if (viewMode(me) !== 'TRANSPORTISTA') await switchTo(me, 'TRANSPORTISTA'); } }
};
// Integra el constructor legacy dentro del shell visual RC4 sin tocar su lógica operativa.
async function mountLegacyRc4(me, active = '#/despacho') {
  if (!me || !['ADMIN', 'SUPERVISOR_DESPACHO', 'OPERARIO_DEPOSITO'].includes(me.role)) return;
  const op = $('#operario'); if (!op) return;
  const r = await rc4Ui();
  let shell = op.querySelector(':scope > .rc4legacy-shell');
  if (!shell) {
    const oldNodes = [...op.childNodes];
    const legacy = document.createElement('div'); legacy.className = 'rc4legacy-content';
    oldNodes.forEach(n => legacy.appendChild(n));

    shell = document.createElement('div'); shell.className = 'rc4app rc4legacy-shell';
    shell.innerHTML =
      '<aside class="rc4side"><div class="brand"><img class="logo" src="/icons/icon-192.png" alt="OK"><div><b>DESPACHO</b><small>' + esc(ROLE_LABEL[me.role] || me.role) + '</small></div><button class="rc4menu" type="button" aria-expanded="false" aria-label="Abrir menú"><span></span>MENÚ</button></div>' +
      '<nav class="nav" id="rc4LegacyNav"></nav><nav class="mnav" id="rc4LegacyMNav" aria-label="Menú"></nav>' + '<div class="rc4who"><b>' + esc(me.full_name) + '</b>' + switcherHtml(me) + '<span>' + esc(ROLE_LABEL[me.role] || me.role) + ' · ' + (me.role === 'ADMIN' ? 'Acceso total' : esc(me.team_label || 'Equipo de Despacho')) + '</span><button class="rc4logout" type="button">Cerrar sesión</button></div>' + '<div class="footer"></div></aside>' +
      '<main class="rc4main"><div class="topbar"><div class="title"><h1>Despacho</h1><p>Preparación de hojas de ruta</p></div>' +
      '<div class="topact"><div class="userchip"><b>' + esc(me.full_name) + ' · ' + esc(ROLE_LABEL[me.role] || me.role) + '</b>' + switcherHtml(me) + '<br><span>' + (me.role === 'ADMIN' ? 'Acceso total' : esc(me.team_label || 'Equipo de Despacho')) + '</span></div>' +
      '<button class="tbtn" type="button" id="legacyRc4Logout">Cerrar sesión</button></div></div><div class="rc4legacy-body"></div></main>';
    shell.querySelector('.rc4legacy-body').appendChild(legacy);
    op.appendChild(shell);
    shell.querySelector('#legacyRc4Logout').onclick = logout;
  }
  const foot = { ADMIN: 'OK Despacho · Administración<br>Configuración global exclusiva Admin', SUPERVISOR_DESPACHO: 'Rol operativo de supervisión<br>Sin acceso a configuración global', OPERARIO_DEPOSITO: 'Operario Depósito<br>Preparación de hojas' }[me.role] || '';
  const routeOf = h => String(h || '').split('?')[0];
  const a = routeOf(active);
  const nav = r.roleNav(me).map(([h, l, sub]) =>
    '<a href="' + h + '" data-nav="' + h + '" class="' + (routeOf(h) === a && !(sub || []).some(s => routeOf(s[0]) === a && routeOf(s[0]) !== routeOf(h)) ? 'active' : '') + '"><span class="dot"></span>' + esc(l) + '</a>' +
    (sub ? '<div class="sub">' + sub.map(([sh, sl]) => '<a href="' + sh + '" data-nav="' + sh + '" class="' + (routeOf(sh) === a ? 'active' : '') + '">' + esc(sl) + '</a>').join('') + '</div>' : '')
  ).join('');
  shell.querySelector('#rc4LegacyNav').innerHTML = nav;
  shell.querySelector('#rc4LegacyMNav').innerHTML = r.mobileNav(me, active);   // menú agrupado del celular
  shell.querySelector('.footer').innerHTML = foot;

  // Hoja de ruta: separar título/fecha de las acciones para que nunca se corten
  // ni obliguen a desplazar horizontalmente el panel para publicar.
  const sh = shell.querySelector('.rc4legacy-content .sheethead');
  if (sh && !sh.querySelector('.sheet-actions')) {
    const actions = document.createElement('div');
    actions.className = 'sheet-actions';
    ['btnManual','btnClear','btnPrint','btnPdf','btnExport','btnPublish'].forEach(id => {
      const b = sh.querySelector('#' + id);
      if (b) actions.appendChild(b);
    });
    sh.appendChild(actions);
  }
}

// Inserta la barra de navegación debajo del encabezado del panel abierto
async function withNav(me, active) {
  const { navHtml } = await adminUi(); const top = document.querySelector('#usersPanel > .top');
  if (top && !document.querySelector('#usersPanel #adNav')) top.insertAdjacentHTML('afterend', navHtml(me, active));
}
let ME = null;
let stopPinWatcher = null;
function closeOverlay() { const p = $('#usersPanel'); p.hidden = true; p.innerHTML = ''; }
const cfgSec = () => new URLSearchParams(location.hash.split('?')[1] || '').get('sec') || '';
function show403() {
  const p = $('#usersPanel'); p.hidden = false;
  p.innerHTML = '<header class="top"><img class="brandtile" src="/icons/icon-192.png?v=20261120" alt="OK Accesorios"><div class="ttl"><b>DESPACHO</b><span>Acceso</span></div></header><div class="up-wrap"><div class="auth-card" id="e403"><h3>403 · ACCESO NO AUTORIZADO</h3><p>Tu usuario no tiene permiso para este módulo.</p><button class="btn dark" type="button" id="b403">VOLVER</button></div></div>';
  p.querySelector('#b403').onclick = () => { history.replaceState(null, '', location.pathname); closeOverlay(); };
}
// Error al cargar los permisos del usuario: aviso claro con REINTENTAR (misma sesión), sin panel ni acciones habilitadas
// Acceso a Vehículos quitado con la sesión abierta: no se muestra ni se puede modificar ningún vehículo. Lo escrito quedó guardado SOLO para
// este usuario en esta sesión y vuelve si se restituye el permiso (la ruta queda en #/vehiculos para recuperarlo).
function showVehBlocked(saved) {
  const p = $('#usersPanel'); if (!p) return; p.hidden = false;
  p.innerHTML = '<header class="top"><img class="brandtile" src="/icons/icon-192.png?v=20261120" alt="OK Accesorios"><div class="ttl"><b>DESPACHO</b><span>Vehículos</span></div></header>' +
    '<div class="up-wrap"><div class="card" id="vehBlocked"><h3>SE QUITÓ TU ACCESO A VEHÍCULOS</h3><p class="msg warn">Ya no podés consultar ni modificar vehículos.' +
    (saved ? ' Lo que estabas escribiendo quedó guardado solo en esta sesión y se recupera si te devuelven el permiso.' : '') +
    '</p><button class="btn dark" type="button" id="vehBlockedBack">VOLVER AL INICIO</button></div></div>';
  $('#vehBlockedBack').onclick = () => { location.hash = '#/'; };
}
function showPermError(text) {
  show('#noPanel'); $('#operario').hidden = true; const up = $('#usersPanel'); if (up) up.hidden = true;
  const card = document.querySelector('#noPanel .auth-card');
  if (card) card.innerHTML = '<h3>NO SE PUDIERON CARGAR TUS PERMISOS</h3><p id="np-msg" class="msg err">' + esc(text || 'Error al consultar el servidor.') +
    ' Por seguridad no se habilita ninguna acción hasta confirmarlos.</p><button class="btn dark" type="button" id="permRetry">REINTENTAR</button> <button class="btn soft" type="button" id="permLogout">CERRAR SESIÓN</button>';
  const r = $('#permRetry'); if (r) r.onclick = () => { r.disabled = true; r.textContent = 'REINTENTANDO…'; route(); };
  const l = $('#permLogout'); if (l) l.onclick = () => logout();
}
async function openRoute() {
  const h = location.hash.split('?')[0], r = MODULE_ROUTES[h];
  if (!r || !ME) return;
  if (!r.ok(ME)) { show403(); return; }
  await r.open(ME);
}
const EXC_LINK = /^#\/autorizaciones\?(.*&)?excepcion=[0-9a-f-]{36}/i;   // 23/12: enlace de excepción de Gerencia
window.addEventListener('hashchange', () => (EXC_LINK.test(location.hash) ? location.reload() : location.hash.startsWith('#/nueva-contrasena') ? route() : openRoute()));
// Sesión realmente vencida (no se pudo renovar): vuelve al acceso con aviso
// 23/12: el enlace de una excepción de Gerencia se recuerda para volver a él después de ingresar de nuevo
const keepExcLink = () => { try { if (/[?&]excepcion=/.test(location.hash)) sessionStorage.setItem('okd_return_hash', location.hash); } catch (e) { } };
window.addEventListener('okd-session-expired', async () => { keepExcLink(); window.dispatchEvent(new Event('okd-com-cleanup')); await api.signOut().catch(() => null); history.replaceState(null, '', location.pathname); showLogin('Tu sesión venció. Ingresá de nuevo.'); });
async function moduleButtons(me, top) {
  const { navHtml } = await adminUi();
  const host = top.parentElement; if (!host || host.querySelector('#adNav')) return;
  if (NAV_COUNT(me) > 1) top.insertAdjacentHTML('afterend', navHtml(me, location.hash.split('?')[0] || '#/despacho'));
}
const NAV_COUNT = me => Object.entries(MODULE_ROUTES).filter(([h, r]) => h !== '#/mis-hojas' && r.ok(me)).length;
async function addHeaderControls(me) {
  const top = document.querySelector('#operario .top');
  if (!top || top.querySelector('.who-chip')) return;
  const before = top.querySelector('#btnConfig');
  const chip = document.createElement('button'); chip.type = 'button'; chip.className = 'who-chip linkchip'; chip.id = 'btnMe'; chip.title = 'Mi cuenta';
  chip.innerHTML = esc(me.full_name) + ' · <b>' + esc(ROLE_LABEL[me.role] || me.role) + '</b>';
  chip.addEventListener('click', () => openAccount(api, me, logout));
  top.insertBefore(chip, before);
  if (!RC4_HOME(me)) await moduleButtons(me, top);
  const out = document.createElement('button'); out.className = 'tbtn'; out.type = 'button'; out.id = 'btnLogout'; out.textContent = 'Cerrar sesión';
  out.addEventListener('click', logout);
  top.appendChild(out);
}
// Cierre de sesión (corrección de cierre): UNA sola ejecución aunque se toque varias veces; tapa la interfaz del usuario saliente al instante;
// cada paso está acotado (baja de push ~4 s, Auth 5 s + local) y un límite máximo GARANTIZA la recarga. Si el servidor no confirmó la revocación
// o la baja de notificaciones, se informa en la pantalla de ingreso (no se presenta como hecho lo que no ocurrió).
let logoutRun = null;
function logout() { if (!logoutRun) logoutRun = doLogout(); return logoutRun; }
async function doLogout() {
  window.OKD_LOGGING_OUT = true; let done = false;
  const finish = res => {
    if (done) return; done = true; clearTimeout(guard);
    try { api.dropLocalSession && api.dropLocalSession(); } catch (e) { }   // último paso: nada de la sesión saliente queda en este dispositivo
    try { const n = { auth: (res && res.auth) || 'SIN_RESPUESTA', push: (res && res.push) || null }; if (n.auth !== 'OK' || (n.push && n.push.dispositivo === 'NO_CONFIRMADA')) sessionStorage.setItem('okd_logout_notice', JSON.stringify(n)); } catch (e) { }
    location.hash = ''; location.reload();
  };
  const guard = setTimeout(() => finish(null), 9000);   // límite máximo: aunque algo quede pendiente, la sesión se cierra en este dispositivo
  try { const c = document.createElement('div'); c.id = 'okdLogoutCover'; c.setAttribute('role', 'status'); c.setAttribute('aria-busy', 'true');
    c.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#0b1f33;color:#fff;display:flex;align-items:center;justify-content:center;font:700 1.1rem system-ui,sans-serif';
    c.textContent = 'Cerrando sesión…'; document.body.appendChild(c); } catch (e) { }   // retira de la vista los datos del usuario saliente
  window.dispatchEvent(new Event('okd-com-cleanup'));
  try { Object.keys(sessionStorage).filter(k => k.startsWith('okd_veh_draft:')).forEach(k => sessionStorage.removeItem(k)); } catch (e) { }   // lo escrito en Vehículos no queda para el próximo usuario
  try { if (stopPinWatcher) { stopPinWatcher(); stopPinWatcher = null; } } catch (e) { }
  let push = null, auth = 'SIN_RESPUESTA';
  try { push = await revokePushOnLogout(api); } catch (e) { }
  try { const r = await api.signOut(); auth = (r && r.remote) || 'OK'; } catch (e) { auth = 'ERROR'; }
  finish({ auth, push });
}

async function route() {
  // Enlace de nueva contraseña (recuperación o invitación): antes de cualquier otra cosa
  const q = new URLSearchParams(location.search), hq = new URLSearchParams(location.hash.split('?')[1] || '');
  if (location.hash.startsWith('#/nueva-contrasena') || q.has('nueva-contrasena')) {
    show('#auth'); renderNewPassword(api, hq.get('token'), r => {
      history.replaceState(null, '', location.pathname);
      // Estado REAL: si había invitación pendiente y no se pudo activar, se dice; al ingresar se reintenta y, si vuelve a fallar,
      // se muestra el error con "Reintentar activación". Nunca se presenta como activada una cuenta que no lo está.
      showLogin(r && r.pendingInvite && !r.activated
        ? 'Tu contraseña se guardó, pero tu usuario todavía no se activó' + (r.activationError ? ' (' + r.activationError.replace(/^Tu contraseña se guardó, pero /, '') + ')' : '') + '. Ingresá con tu nueva contraseña: la activación se va a reintentar.'
        : 'Contraseña actualizada. Ingresá con la nueva.');
    }); return;
  }
  bootStage('recuperación de sesión');
  const session = await api.getSession();
  if (!session) { keepExcLink(); showLogin(); return; }
  try { const rh = sessionStorage.getItem('okd_return_hash'); if (rh) { sessionStorage.removeItem('okd_return_hash'); if (!location.hash || location.hash === '#/dashboard') history.replaceState(null, '', location.pathname + rh); } } catch (e) { }
  let me;
  bootStage('perfil y permisos');
  try { me = await api.me(); }
  catch (e) {   // permisos no confirmados por el servidor: NO se abre ningún panel ni se habilita ninguna acción
    if (e && e.code === 'PERMISSIONS_UNAVAILABLE') { showPermError(e.message); return; }
    throw e;
  }
  if (!me) { showLogin(); return; }
  // Invitado que YA tiene contraseña (acaba de entrar con ella o con passkey): no se le pide crearla de nuevo
  // (Supabase rechazaría la misma con "should be different"): se activa la invitación. Si falla, ve el error y puede reintentar.
  let fresh = false; try { fresh = sessionStorage.getItem('okd_fresh_login') === '1'; } catch (e) { }
  if (me.status === 'INVITACION_PENDIENTE' && fresh && !location.hash.startsWith('#/crear-contrasena')) {
    try { await api.acceptInvite(); return route(); }
    catch (ex) { show('#auth'); renderSetPassword(api, () => { location.hash = ''; route(); }, logout, { activationError: ex }); return; }
  }
  // Invitado que entró por el link: crea su contraseña. Nunca queda atrapado: ve el error y puede reintentar.
  if (me.status === 'INVITACION_PENDIENTE' || location.hash.startsWith('#/crear-contrasena')) {
    show('#auth'); renderSetPassword(api, () => { location.hash = ''; route(); }, logout); return;
  }
  if (me.status !== 'ACTIVO') { await api.signOut(); showLogin('Tu usuario no está activo. Consultá con Administración.'); return; }
  bootStage('PIN');
  await ensurePinGate(api, me, { onForceLogin: () => { history.replaceState(null, '', location.pathname); location.reload(); } });
  bootStage('primera pantalla');
  if (stopPinWatcher) stopPinWatcher();
  stopPinWatcher = startPinLockWatcher(api, me, { onForceLogin: () => { history.replaceState(null, '', location.pathname); location.reload(); } });
  initPushNotifications(api, me).catch(() => null);
  import('./online/com-alarm.js').then(m => m.installComAlarm(api, me)).catch(() => null);   // Autorizaciones comerciales: ALARMA URGENTE (en cualquier pantalla)
  api.flushPushQueue && api.flushPushQueue().catch(() => null);
  window.OKD_LOGOUT = logout;
  // Celular/tablet (< 1000 px): el menú lateral es una barra con "MENÚ"; al elegir un ítem se cierra y se muestra el contenido arriba
  if (!window.__okdMenuWired) {
    window.__okdMenuWired = true;
    document.addEventListener('click', ev => {
      const btn = ev.target.closest && ev.target.closest('.rc4menu');
      if (btn) { const side = btn.closest('.rc4side'), open = !side.classList.contains('open'); side.classList.toggle('open', open);
        btn.setAttribute('aria-expanded', open ? 'true' : 'false'); btn.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú'); return; }
      if (ev.target.closest && ev.target.closest('.rc4logout')) { window.OKD_LOGOUT && window.OKD_LOGOUT(); return; }
      const link = ev.target.closest && ev.target.closest('.rc4side .nav a, .rc4side .mnav a');
      if (link) { const side = link.closest('.rc4side'); side.classList.remove('open'); const b = side.querySelector('.rc4menu'); if (b) b.setAttribute('aria-expanded', 'false');
        // el panel de administración es una capa fija con su PROPIO scroll (.up): hay que volver arriba ese contenedor, no solo la ventana
        if (window.matchMedia('(max-width:1000px)').matches) setTimeout(() => { const sc = document.querySelector('.up:not([hidden])'); if (sc) sc.scrollTop = 0; window.scrollTo(0, 0); }, 0); }
    });
  }
  ME = me; window.OKD_ME = { id: me.id, full_name: me.full_name || '', allDrafts: hasPerm(me, 'routes.manage_all_drafts') };   // full_name: registro de la refacturación informada (15/12)
  wireSwitcher(() => ME); watchRevocation(api, () => ME, v => { ME = v; });   // permisos cambiados con la sesión abierta
  // 23/12 · enlace de excepción de Gerencia: SOLO la autorización excepcional (sin el resto de la app: ni menú ni módulos).
  // Gerencia ve la solicitud y resuelve; cualquier otra persona ve «Acceso restringido» (el servidor no le entrega datos).
  if (EXC_LINK.test(location.hash)) {
    show('#noPanel'); const chip = $('#np-who'); if (chip) { chip.innerHTML = esc(me.full_name) + ' · <b>' + esc(ROLE_LABEL[me.role] || me.role) + '</b>'; chip.onclick = () => openAccount(api, me, logout); }
    const lo = $('#np-logout'); if (lo) lo.onclick = logout;
    const { mountExcepcion, excParam } = await import('./online/com-exc.js');
    await mountExcepcion(api, me, excParam()); return;
  }
  // Permisos cambiados con la sesión abierta, SIN perder lo escrito:
  //  · Vehículos: se redibuja conservando pestaña, formulario abierto y lo escrito (window.__okdKeepState); lo revocado queda deshabilitado.
  //  · Otras pantallas: no se reconstruyen solas; aviso con ACTUALIZAR PANTALLA (el servidor rechaza igual lo no autorizado).
  window.OKD_ON_PERMS_CHANGED = () => {
    const h = location.hash.split('?')[0]; if (!MODULE_ROUTES[h]) return;
    if (h === '#/vehiculos') {
      // 1) guardar lo escrito ANTES de evaluar la ruta (si se perdió el acceso, openRoute no llega a la pantalla)
      import('./online/rc4-ui.js').then(m => {
        const had = m.stashVehDraft(ME && ME.id);
        if (!MODULE_ROUTES[h].ok(ME)) { showVehBlocked(had); return; }   // 2) sin acceso: bloqueado, sin datos protegidos
        window.__okdKeepState = true; openRoute();                       // 3) con acceso: se redibuja conservando (o recuperando) lo escrito
      });
      return;
    }
    if (document.getElementById('permChanged')) return;
    const n = document.createElement('div'); n.id = 'permChanged'; n.className = 'msg warn perm-changed';
    n.innerHTML = 'Tus permisos cambiaron. Guardá lo que estés haciendo y actualizá la pantalla. <button class="btn soft" type="button">ACTUALIZAR PANTALLA</button>';
    n.querySelector('button').onclick = () => { n.remove(); openRoute(); };
    ($('#usersPanel') && !$('#usersPanel').hidden ? $('#usersPanel') : document.body).prepend(n);
  };
  // Vista "Transportista" (⇄ Cambiar rol): Mis rutas con el recorrido del Transportista Interno. No cambia el rol ni los permisos.
  if (viewMode(me) === 'TRANSPORTISTA') {
    show('#noPanel'); const tt = document.querySelector('#noPanel .ttl span'); if (tt) tt.textContent = 'Mis rutas';
    const { DriverApp } = await import('./online/driver-ui.js');
    new DriverApp(api, me, logout, { assignedOnly: true, onForbidden: () => checkRevoked(api, me) }).start();
    const chip = document.getElementById('np-who'); if (chip && !document.querySelector('#noPanel [data-rolesw-box]')) chip.insertAdjacentHTML('afterend', switcherHtml(me));
    if (location.hash !== '#/mis-rutas') history.replaceState(null, '', location.pathname + '#/mis-rutas');
    return;
  }
  // Devoluciones (beta): Depósito / Montecaseros / Administración necesitan saber si está encendida (menú y carga del informe)
  if (api.devConfig && ['dev.receive', 'dev.control', 'dev.view_all', 'dev.manage'].some(p => hasPerm(me, p))) window.OKD_DEV = await api.devConfig().catch(() => null);
  installHelp(me);   // Depósito, Administración, aprobación y Comercial (nunca Transportista ni la vista «Transportista»)
  if (hasPerm(me, 'routes.create')) {
    show('#operario');
    try { await loadLegacy(); } catch (e) { alert(e.message); }
    await addHeaderControls(me);
    await mountLegacyRc4(me, location.hash.split('?')[0] || '#/despacho');
    // reglas financieras vigentes del servidor (versionadas)
    // Reglas del servidor (financieras + asignación): se ESPERAN y el estado queda visible. Sin servidor se puede seguir preparando
    // (contingencia identificada), pero no se publica hasta recuperar las reglas, recalcular y revisar con la versión vigente.
    if (hasPerm(me, 'routes.create')) await syncServerConfig();
    // RC4: sin permiso de publicar (Operario Depósito) no se ofrece PUBLICAR; en su lugar, SOLICITAR AUTORIZACIÓN (el servidor igual rechazaría)
    if (!hasPerm(me, 'routes.publish')) {
      document.body.classList.add('no-publish');
      const bp = document.getElementById('btnPublish');
      if (bp && !document.getElementById('btnAskAuth') && hasPerm(me, 'requests.create')) {
        const a = document.createElement('a'); a.id = 'btnAskAuth'; a.className = 'btn dark'; a.href = '#/solicitudes?nueva=1'; a.textContent = 'SOLICITAR AUTORIZACIÓN'; bp.after(a);
      }
    }
    // RC4: el Admin General abre el dashboard de forma explícita.
    // No dependemos del evento hashchange para evitar quedar visible en el shell operativo legado.
    if (me.role === 'ADMIN' && (!location.hash || location.hash === '#/despacho')) {
      history.replaceState(null, '', location.pathname + '#/dashboard');
      await (await adminUi()).openDashboard(api, me);
      return;
    }
    if (!location.hash && RC4_HOME(me)) location.hash = '#/dashboard';
  } else {
    show('#noPanel');
    if (hasPerm(me, 'dev.control') && !hasPerm(me, 'routes.view_assigned') && !hasPerm(me, 'com.request') && !hasPerm(me, 'com.approve')) {   // Devoluciones Montecaseros: DIRECTO a Devoluciones
      const chip = $('#np-who'); chip.innerHTML = esc(me.full_name) + ' · <b>' + esc(ROLE_LABEL[me.role] || me.role) + '</b>'; chip.onclick = () => openAccount(api, me, logout);
      $('#np-logout').onclick = logout;
      const { mountDevHome } = await import('./online/dev-ui.js'); await mountDevHome(api, me);
      return;
    }
    if ((hasPerm(me, 'com.request') || hasPerm(me, 'com.approve') || hasPerm(me, 'rec.create') || hasPerm(me, 'rec.treasury')) && !hasPerm(me, 'routes.view_assigned')) {   // Comercial / aprobador sin panel: DIRECTO a Autorizaciones (optimizado para celular)
      const chip = $('#np-who'); chip.innerHTML = esc(me.full_name) + ' · <b>' + esc(ROLE_LABEL[me.role] || me.role) + '</b>'; chip.onclick = () => openAccount(api, me, logout);
      $('#np-logout').onclick = logout;
      const { mountComHome } = await import('./online/com-ui.js'); await mountComHome(api, me);
      return;
    }
    if (hasPerm(me, 'routes.view_assigned')) { const { DriverApp } = await import('./online/driver-ui.js'); new DriverApp(api, me, logout).start(); }
    else if (hasPerm(me, 'routes.view_all')) { const { DriverApp } = await import('./online/driver-ui.js'); new DriverApp(api, me, logout, { readOnly: true }).start(); }
    else {
      const chip = $('#np-who');
      chip.innerHTML = esc(me.full_name) + ' · <b>' + esc(ROLE_LABEL[me.role] || me.role) + '</b>';
      chip.onclick = () => openAccount(api, me, logout);
      $('#np-msg').textContent = 'Elegí un módulo en la parte superior.';
      $('#np-logout').onclick = logout;
    }
    const top = document.querySelector('#noPanel .top'); if (!hasPerm(me, 'routes.view_assigned')) await moduleButtons(me, top);
  }
  await openRoute();
}
function showLogin(note) {
  window.OKD_TRAS_LOGIN = false;   // el login vuelve a ser una espera del usuario
  show('#auth'); renderLogin(api, () => arrancar(true));   // 10/12/2026: después de INGRESAR el inicio sigue vigilado
  let lo = null; try { lo = JSON.parse(sessionStorage.getItem('okd_logout_notice') || 'null'); sessionStorage.removeItem('okd_logout_notice'); } catch (e) { }
  const loMsg = lo ? ['Se cerró la sesión en este dispositivo.', lo.auth !== 'OK' ? 'El servidor no confirmó el cierre (' + (lo.auth === 'SIN_RESPUESTA' ? 'sin respuesta' : 'error') + '): si el equipo es compartido, avisá a Administración.' : '',
    lo.push && lo.push.dispositivo === 'NO_CONFIRMADA' ? 'No se pudo confirmar la baja de notificaciones de la cuenta anterior; se reintenta automáticamente.' : ''].filter(Boolean).join(' ') : '';
  const msg = note || (api.takeRevokedNotice() ? 'Tu sesión fue cerrada por Administración. Volvé a iniciar sesión.' : '') || loMsg;
  if (msg) { const n = document.createElement('div'); n.className = 'auth-note'; n.id = 'authNote'; n.textContent = msg; document.getElementById('authCard').prepend(n); }
}

if (api.mode === 'demo') $('#demoBanner').hidden = false;
retryPendingPushUnsubscribe().catch(() => null);   // baja de notificaciones que quedó pendiente al cerrar la sesión anterior (acotada; solo operaciones del navegador, sin usar la cuenta ni la API de OK DESPACHO)
window.OKD_ONLINE = { api };
// La splash se oculta apenas termina la inicialización real (sesión restaurada y primera pantalla elegida): sin demoras artificiales
window.OKD_BUILD = import.meta.env.VITE_OKD_BUILD_TAG || 'V4.28'; // identificador del build (diagnóstico) · B4: el workflow oficial NO define VITE_OKD_BUILD_TAG, por eso rige este valor
async function syncServerConfig() {
  const set = (st, msg) => {
    window.OKD_CFG_STATE = st;
    const el = document.getElementById('cfgSync'); if (!el) return;
    el.hidden = false; el.className = 'finsync ' + (st === 'OK' ? 'OK' : st === 'SINCRONIZANDO' ? 'SINCRONIZANDO' : 'ERROR');
    el.innerHTML = st === 'OK' ? 'CONFIGURACIÓN · OK · reglas financieras v' + window.OKD_RULES_VERSION + ' · asignación v' + window.OKD_ROUTING_VERSION
      : st === 'SINCRONIZANDO' ? 'CONFIGURACIÓN · SINCRONIZANDO…'
      : '<b>CONFIGURACIÓN · SIN CONEXIÓN / REVISAR</b> · se está usando la configuración local como contingencia (' + (msg || 'sin respuesta del servidor') + '). Podés preparar la hoja, pero no publicarla hasta recuperar las reglas del servidor. <button type="button" class="btn soft" id="cfgRetry">REINTENTAR</button>';
    const rb = document.getElementById('cfgRetry'); if (rb) rb.onclick = () => syncServerConfig();
  };
  set('SINCRONIZANDO');
  try {
    const [f, g] = await Promise.all([api.financialRules(), api.routingRules()]);
    if (!f || !g) throw new Error('respuesta vacía');
    window.OKD_APPLY_RULES && window.OKD_APPLY_RULES(f); window.OKD_APPLY_ROUTING && window.OKD_APPLY_ROUTING(g); // aplica y recalcula
    set('OK');
  } catch (e) { set('REVISAR', e.message); }
}
window.OKD_SYNC_CONFIG = syncServerConfig;
window.addEventListener('online', () => { if (window.OKD_CFG_STATE === 'REVISAR') syncServerConfig(); });
function hideSplash() { const el = document.getElementById('splash'); if (!el) return; el.classList.add('hide'); setTimeout(() => el.remove(), 250); window.OKD_SPLASH_HIDDEN_AT = performance.now(); }
// V4.24.1 · un módulo de otra versión que ya no existe → una recarga (con freno anti-bucle del vigilante de index.html) o el panel de recuperación
const isChunkFail = e => /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Failed to fetch dynamically/i.test(String((e && e.message) || e || ''));
// V4.24.1 · ESTADO DE ARRANQUE explícito (window.OKD_BOOT): CARGANDO → OK | LOGIN (exitosos) · PIN (espera legítima) · ERROR_RECUPERABLE · ERROR.
// Solo OK y LOGIN marcan OKD_BOOTED: un route() que FALLA nunca se toma como arranque exitoso.
const bootState = st => { window.OKD_BOOT = st; if (st === 'OK' || st === 'LOGIN') { window.OKD_BOOTED = true; try { sessionStorage.removeItem('okd_boot_retry_at'); } catch (e) { } } };
window.addEventListener('unhandledrejection', ev => {
  if (!isChunkFail(ev.reason)) return;
  if (!window.OKD_BOOTED) {
    if (window.OKD_RECOVER) {
      bootState('ERROR_RECUPERABLE');
      window.OKD_RECOVER('módulo de otra versión');
    }
    return;
  }
  // No reiniciar una sesión en uso por el fallo de un módulo diferido.
  if (document.getElementById('okdModuleNotice')) return;
  const aviso = document.createElement('div');
  aviso.id = 'okdModuleNotice';
  aviso.setAttribute('role', 'status');
  aviso.style.cssText = 'position:fixed;top:calc(12px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);width:min(92vw,430px);box-sizing:border-box;background:#092e3a;color:white;padding:14px;border-radius:12px;z-index:99998;font:15px/1.4 system-ui';
  aviso.textContent = 'No se pudo cargar esta sección. Guardá tu trabajo antes de actualizar la pantalla.';
  document.body.appendChild(aviso);
  setTimeout(() => aviso.remove(), 9000);
});
// 10/12/2026 · etapa en curso del inicio (evidencia: el aviso de los 20 s dice DÓNDE se demora) y tiempos por etapa en window.OKD_BOOT_TIMES
function bootStage(st) { const now = Math.round(performance.now()); window.OKD_BOOT_STAGE = st; (window.OKD_BOOT_TIMES = window.OKD_BOOT_TIMES || []).push([st, now]); }
// Inicio vigilado: al abrir la app y también después de INGRESAR (antes, con el login a la vista el inicio ya contaba como terminado y la carga
// del perfil quedaba sin aviso ni recuperación). Un error nunca deja la pantalla en blanco: muestra el motivo con REINTENTAR / ACTUALIZAR.
function arrancar(trasLogin) {
  if (trasLogin) { window.OKD_TRAS_LOGIN = true; window.OKD_BOOTED = false; window.OKD_BOOT = 'CARGANDO'; if (window.OKD_BOOT_WATCH) window.OKD_BOOT_WATCH(); }
  return route().then(() => { bootState(document.getElementById('loginEmail') && document.getElementById('loginEmail').offsetParent ? 'LOGIN' : 'OK'); bootStage('listo'); hideSplash(); })
    .catch(e => { console.error(e);
      if (isChunkFail(e) && window.OKD_RECOVER) { bootState('ERROR_RECUPERABLE'); window.OKD_RECOVER('módulo de otra versión'); return; }
      bootState('ERROR'); if (window.OKD_BOOT_PANEL) window.OKD_BOOT_PANEL('el inicio falló en «' + (window.OKD_BOOT_STAGE || 'inicio') + '»: ' + ((e && e.message) || e)); else hideSplash(); });
}
bootStage('programa descargado');
arrancar(false);
// PWA: solo en el build publicado.
// La actualización se instala en segundo plano. El documento abierto conserva
// su versión hasta la próxima navegación o recarga voluntaria.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').then(reg => {
    reg.update().catch(() => {});
    // También busca versión nueva al volver a la pestaña, sin molestar al usuario.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch(() => {});
}
