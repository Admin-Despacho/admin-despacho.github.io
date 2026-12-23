// =====================================================================
// INSTRUCTIVOS · «▷ Ver cómo se hace» (04/12/2026)
// Para Depósito (Operario y Superior), Administración (y quien aprueba autorizaciones comerciales) y Comercial.
// Transportista Interno y Transportista (p. ej. Cristian Torres) NO ven instructivos, tampoco en la vista «Transportista» de ⇄ Cambiar rol.
//  · El botón aparece junto al título de la pantalla o del paso según el ROL CON EL QUE SE ESTÁ TRABAJANDO (pestaña de Autorizaciones,
//    pantalla del Constructor, ventana de publicación). Quien ya sabe hacerlo sigue igual: no agrega clics ni pasos.
//  · El video se descarga SOLO al abrir el instructivo (preload none, sin src hasta abrir). Los pasos escritos viajan con la app:
//    sin conexión se leen igual.
//  · Cerrar la ayuda NO toca la pantalla: conserva lo escrito, la parada abierta y la posición (scroll) de cada panel.
// =====================================================================
import { hasPerm } from '../../supabase/functions/_shared/rules.js';
import CATALOG from './help-catalog.js';

const FUERA = ['TRANSPORTISTA', 'TRANSPORTISTA_INTERNO'];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const mmss = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
const txt = el => (el && el.textContent || '').replace(/\s+/g, ' ').trim();

// Qué ve cada persona: por permisos (no por nombres). Depósito = arma hojas; Comercial = solicita; Aprobación = aprueba; Administración = Admin General.
export function helpGroups(me) {
  if (!me || FUERA.includes(me.role)) return [];
  const g = [];
  if (hasPerm(me, 'routes.create')) g.push('deposito');
  if (hasPerm(me, 'com.track')) g.push('seguimiento');
  if (hasPerm(me, 'com.request')) g.push('comercial');
  if (hasPerm(me, 'com.approve')) g.push('aprobacion');
  if (me.role === 'ADMIN') g.push('administracion');
  return g;
}

// Dónde va cada botón. find() devuelve el título (o encabezado del paso) visible; id/chapter, el instructivo que abre.
const comTab = () => { const t = document.querySelector('#comNav .tab.active[data-tab]'); return t ? t.dataset.tab : null; };
const comType = () => { const b = document.querySelector('#comMain [data-kind].active, #comMain [data-type].active, #comMain .kind.active'); return b ? (b.dataset.kind || b.dataset.type || txt(b)) : ''; };
const vis = el => !!el && el.getClientRects().length > 0;
// el Constructor solo cuenta cuando está a la vista (no debajo de Borradores, Hojas publicadas o Autorizaciones)
const builder = () => { const p = document.getElementById('usersPanel'), o = document.getElementById('operario'); return !!o && !o.hidden && (!p || p.hidden); };
const h2n = n => !builder() ? null : [...document.querySelectorAll('#operario h2')].find(h => { const s = h.querySelector('.n'); return s && txt(s) === String(n); });
const overlayTitle = hash => (location.hash.split('?')[0] === hash ? document.querySelector('#usersPanel:not([hidden]) .topbar .title h1') : null);
const sectionH2 = text => [...document.querySelectorAll('#comMain .sectionhead h2, #comModal .sectionhead h2')].find(h => txt(h).startsWith(text));
const ANCHORS = [
  // ---------- DEPÓSITO · Constructor ----------
  { g: 'deposito', id: 'dep-armar-hoja', find: () => { const h = document.querySelector('#operario .rc4legacy-shell .topbar .title h1'); return location.hash.split('?')[0] === '#/despacho' || location.hash.split('?')[0] === '#/nueva-hoja' ? h : null; } },
  { g: 'deposito', id: 'dep-cargar-informes', find: () => h2n(1) },
  { g: 'deposito', id: 'dep-armar-hoja', chapter: 'transportista', find: () => h2n(2) },
  { g: 'deposito', id: 'dep-armar-hoja', chapter: 'pedidos', find: () => h2n(3) },
  { g: 'deposito', id: 'dep-armar-hoja', chapter: 'cobranza', find: () => h2n(4) },
  // «Revisar cobranza»: el detalle de la parada (tocar el estado de la fila) entra DIRECTO al capítulo
  { g: 'deposito', id: 'dep-armar-hoja', chapter: 'revisar-cobranza', many: true, find: () => builder() ? [...document.querySelectorAll('#operario tr.detail > td > .dsum')] : null },
  { g: 'deposito', id: '@publicar', find: () => document.querySelector('#publishModal .dialog > header') },
  { g: 'deposito', id: 'dep-corregir-borrador', find: () => overlayTitle('#/borradores') },
  { g: 'deposito', id: 'dep-consultar-pdf', find: () => overlayTitle('#/historial') },
  // ---------- AUTORIZACIONES COMERCIALES (según la PESTAÑA con la que se trabaja) ----------
  { g: 'comercial', id: '@solicitud', tab: 'comercial', find: () => document.querySelector('#comMain .heading h1') },
  { g: 'comercial', id: 'com-buscar-cliente', tab: 'comercial', find: () => sectionH2('Cargar solicitud') },
  { g: 'comercial', id: 'com-kpi', tab: 'comercial', find: () => document.querySelector('#comMain [data-kpi-vista] .kpi-ref-head, #comMain .kpi-ref-head') },
  { g: 'comercial', id: 'com-mis-solicitudes', tab: 'comercial', find: () => sectionH2('Recientes') },
  { g: 'comercial', id: 'com-mis-solicitudes', tab: 'historial', when: () => !document.querySelector('#comMain [data-scope].active:not([data-scope="MIS"])'), find: () => document.querySelector('#comMain .heading h1') },
  { g: 'aprobacion', id: 'adm-decidir', tab: 'gerencia', find: () => document.querySelector('#comMain .heading h1') },
  { g: 'aprobacion', id: 'adm-decidir', chapter: 'revisar', tab: 'gerencia', find: () => sectionH2('Bandeja de solicitudes') },
  // ventana «Solicitar aprobación urgente»: el Comercial (su solicitud) va a «Mis solicitudes · Pedir aprobación urgente»; Seguimiento, a su capítulo
  { g: 'comercial', id: 'com-mis-solicitudes', chapter: 'urgente', tab: 'comercial', find: () => document.querySelector('#comModal [data-urg-modal] .sectionhead h2') },
  { g: 'comercial', id: 'com-mis-solicitudes', chapter: 'urgente', tab: 'historial', when: () => !document.querySelector('#comMain [data-scope].active:not([data-scope="MIS"])'), find: () => document.querySelector('#comModal [data-urg-modal] .sectionhead h2') },
  { g: 'seguimiento', id: 'dep-seguimiento', chapter: 'urgente', tab: 'despacho', find: () => document.querySelector('#comModal [data-urg-modal] .sectionhead h2') },
  { g: 'aprobacion', id: '@decision', find: () => document.querySelector('#comModal [data-dec-for] .sectionhead h2') },
  { g: 'seguimiento', id: 'dep-seguimiento', tab: 'despacho', find: () => document.querySelector('#comMain .heading h1') },
  { g: 'administracion', id: 'adm-asignar', tab: 'general', find: () => document.querySelector('#comMain .heading h1') },
  { g: 'administracion', id: 'adm-asignar', chapter: 'aprobadores', tab: 'general', find: () => sectionH2('Aprobadores por canal') },
  { g: 'administracion', id: 'adm-asignar', chapter: 'comerciales', tab: 'general', find: () => sectionH2('Usuarios Comerciales') },
  { g: 'administracion', id: 'adm-alarma', chapter: 'configurar', tab: 'general', find: () => sectionH2('Alarma urgente') },
  // alarma: el panel rojo que le suena a quien aprueba (cualquier pantalla)
  { g: 'aprobacion', id: 'adm-alarma', chapter: 'atender', find: () => document.querySelector('#comAlarm .al-head h2, #comAlarm .al-title, #comAlarm h2') },
  // ---------- NOVEDADES (23/12/2026): cuotas, revisión comercial, pre-aprobaciones, Panel General y saldo sin informe ----------
  { g: 'administracion', id: 'adm-cuotas', tab: 'cuotas', find: () => document.querySelector('#comMain .heading h1') },
  { g: 'administracion', id: 'adm-cuotas', chapter: 'configurar', tab: 'cuotas', find: () => document.querySelector('#comMain [data-cq-cfg] summary h2') },
  { g: 'administracion', id: 'adm-cuotas', chapter: 'informe', tab: 'pagos', find: () => document.querySelector('#comMain .heading h1') },
  { g: 'comercial', id: 'com-cuotas', tab: 'cuotas', find: () => document.querySelector('#comMain .heading h1') },
  { g: 'comercial', id: 'com-revision', tab: 'gerencia', find: () => { const h = document.querySelector('#comMain .heading h1'); return /^Revisión comercial/.test(txt(h)) ? h : null; } },
  { g: 'comercial', id: 'com-revision', chapter: 'corregir', find: () => document.querySelector('#comMain [data-rv-fix] h3') },
  { g: 'comercial', id: 'com-preaprob', tab: 'preaprob', find: () => document.querySelector('#comMain .heading h1') },
  { g: 'seguimiento', id: 'com-preaprob', chapter: 'consultar', tab: 'preaprob', find: () => document.querySelector('#comMain .heading h1') },
  { g: 'administracion', id: 'com-preaprob', tab: 'preaprob', find: () => document.querySelector('#comMain .heading h1') },
  { g: 'administracion', id: 'adm-configurar', chapter: 'revision', tab: 'general', find: () => sectionH2('Revisión comercial previa') },
  { g: 'administracion', id: 'adm-configurar', chapter: 'horarios', tab: 'general', find: () => sectionH2('Horarios y reemplazos') },
  { g: 'administracion', id: 'adm-configurar', chapter: 'cupo', tab: 'general', find: () => sectionH2('Cupo de financiación propia') },
  { g: 'administracion', id: 'adm-configurar', chapter: 'usd', tab: 'general', find: () => sectionH2('Tipo de cambio') },
  { g: 'deposito', id: 'dep-revisar-importe', chapter: 'cargar', many: true, find: () => builder() ? [...document.querySelectorAll('#operario tr.detail .dfix > b')] : null },
];
// instructivos que dependen del contexto
const RESOLVE = {
  '@publicar': () => { const b = document.getElementById('pubGo'); return /DESPACHAR/i.test(txt(b)) ? ['dep-armar-hoja', 'pdf'] : 'dep-publicar'; },   // despachar e imprimir: capítulo «Resultado en el PDF» del armado
  '@solicitud': () => (/e-?cheq/i.test(comType()) ? 'com-echeq' : 'com-financiacion'),
  '@decision': () => { const h = txt(document.querySelector('#comModal [data-dec-for] .sectionhead h2')); return ['adm-decidir', /cambio/i.test(h) ? 'con-cambios' : /rechaz/i.test(h) ? 'rechazar' : /devolv/i.test(h) ? 'con-cambios' : 'aprobar']; },
};

let ME = null, GROUPS = [], obs = null, pending = 0;
export function installHelp(me) {
  GROUPS = helpGroups(me); ME = me;
  if (!GROUPS.length || window.__okdHelp) return false;
  window.__okdHelp = { open: openHelp, groups: GROUPS };
  const tick = () => { pending = 0; try { scan(); } catch (e) { } };
  obs = new MutationObserver(() => { if (!pending) pending = setTimeout(tick, 120); });
  obs.observe(document.body, { childList: true, subtree: true });
  window.addEventListener('hashchange', () => setTimeout(tick, 60));
  tick();
  return true;
}

function scan() {
  const tab = comTab();
  for (const a of ANCHORS) {
    if (!GROUPS.includes(a.g)) continue;
    if (a.tab && a.tab !== tab) continue;
    if (a.when && !a.when()) continue;
    let els = a.find(); if (!els) continue; if (!Array.isArray(els)) els = [els];
    for (const el of els) {
      if (!el || !vis(el)) continue;
      const host = el;
      if (host.querySelector(':scope > .okd-help-btn')) continue;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'okd-help-btn'; b.textContent = '▷ Ver cómo se hace';
      b.dataset.help = a.id; if (a.chapter) b.dataset.chapter = a.chapter;
      b.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); let id = a.id, ch = a.chapter;
        if (RESOLVE[id]) { const r = RESOLVE[id](); if (Array.isArray(r)) { id = r[0]; ch = r[1]; } else id = r; }
        openHelp(id, ch, b); });
      host.appendChild(b);
    }
  }
}

// ---------- ventana del instructivo ----------
let DLG = null, CUR = null, lastFocus = null, saved = null;
function keepScroll() {   // posición de la ventana y de cada panel con scroll (constructor, tablas, paneles superpuestos)
  const list = [[document.scrollingElement || document.documentElement, window.scrollX, window.scrollY]];
  document.querySelectorAll('.up, .tablewrap, .tblwrap, .rc4main, #comMain, .modal, [data-scroll], .table-wrap, .wrap, .scroll').forEach(el => { if (el.scrollTop || el.scrollLeft) list.push([el, el.scrollLeft, el.scrollTop]); });
  document.querySelectorAll('div, main, section').forEach(el => { if ((el.scrollTop || el.scrollLeft) && !list.some(x => x[0] === el)) list.push([el, el.scrollLeft, el.scrollTop]); });
  return list;
}
function restoreScroll(list) { (list || []).forEach(([el, x, y]) => { if (el === document.scrollingElement || el === document.documentElement) window.scrollTo(x, y); else { el.scrollLeft = x; el.scrollTop = y; } }); }
function dialog() {
  if (DLG) return DLG;
  DLG = document.createElement('dialog'); DLG.id = 'okdHelp'; DLG.className = 'okd-help'; DLG.setAttribute('aria-labelledby', 'okdHelpTitle');
  DLG.innerHTML = '<div class="okh-head"><div><div class="okh-eyebrow">INSTRUCTIVO</div><h2 id="okdHelpTitle"></h2></div><button type="button" class="okh-close" data-okh-close>Cerrar ×</button></div>' +
    '<div class="okh-chapters" data-okh-chapters></div>' +
    '<div class="okh-video"><video controls playsinline preload="none" crossorigin="anonymous" data-okh-video></video><div class="okh-novideo" data-okh-novideo hidden>No se pudo cargar el video. Seguí los pasos escritos: alcanzan para completar la tarea.</div></div>' +
    '<div class="okh-now" data-okh-now aria-live="polite"></div>' +
    '<div class="okh-actions"><button type="button" class="okh-read" data-okh-read aria-expanded="false">☰ Leer los pasos</button><span class="okh-dur" data-okh-dur></span></div>' +
    '<ol class="okh-steps" data-okh-steps hidden></ol>';
  document.body.appendChild(DLG);
  const v = DLG.querySelector('video');
  DLG.querySelector('[data-okh-close]').onclick = () => DLG.close();
  DLG.addEventListener('keydown', ev => ev.stopPropagation());   // las teclas no llegan a la pantalla de atrás
  DLG.addEventListener('click', ev => { if (ev.target === DLG) DLG.close(); });   // tocar fuera cierra
  DLG.addEventListener('close', () => { v.pause(); if (saved) requestAnimationFrame(() => restoreScroll(saved)); if (lastFocus && lastFocus.isConnected) try { lastFocus.focus({ preventScroll: true }); } catch (e) { } });
  DLG.querySelector('[data-okh-read]').onclick = () => toggleSteps();
  v.addEventListener('error', () => noVideo());
  v.addEventListener('timeupdate', () => syncNow(v.currentTime));
  DLG.addEventListener('click', ev => {
    const s = ev.target.closest('[data-okh-t]'); if (!s) return;
    const t = Number(s.dataset.okhT); seek(t);
  });
  return DLG;
}
function toggleSteps(force) {
  const ol = DLG.querySelector('[data-okh-steps]'), b = DLG.querySelector('[data-okh-read]');
  const show = force != null ? force : ol.hidden; ol.hidden = !show; b.setAttribute('aria-expanded', show ? 'true' : 'false');
  b.textContent = show ? '☰ Ocultar los pasos' : '☰ Leer los pasos';
}
function noVideo() { if (!DLG) return; DLG.querySelector('[data-okh-novideo]').hidden = false; DLG.querySelector('video').hidden = true; toggleSteps(true); }
function seek(t) {
  const v = DLG.querySelector('video'); if (v.hidden) return;
  const go = () => { try { v.currentTime = t; } catch (e) { } v.play().catch(() => { }); };
  if (!v.getAttribute('src')) attach(); if (v.readyState >= 1) go(); else v.addEventListener('loadedmetadata', go, { once: true });
}
function attach() {
  const v = DLG.querySelector('video'); if (v.getAttribute('src') === CUR.video) return;
  v.innerHTML = ''; v.hidden = false; DLG.querySelector('[data-okh-novideo]').hidden = true;
  v.setAttribute('src', new URL(CUR.video, document.baseURI).href);
  if (CUR.vtt) { const tr = document.createElement('track'); tr.kind = 'subtitles'; tr.srclang = 'es-AR'; tr.label = 'Español (Argentina)'; tr.src = new URL(CUR.vtt, document.baseURI).href;
    if (window.matchMedia('(max-width:760px)').matches) tr.default = true; v.appendChild(tr); }
}
function syncNow(t) {
  const steps = (CUR && CUR.steps) || []; let k = -1;
  for (let i = 0; i < steps.length; i++) if (t + 0.05 >= steps[i].start) k = i;
  DLG.querySelectorAll('[data-okh-step]').forEach((li, i) => li.classList.toggle('on', i === k));
  DLG.querySelectorAll('[data-okh-ch]').forEach(b => b.classList.toggle('on', k >= 0 && b.dataset.okhCh === steps[k].chapter));
  const now = DLG.querySelector('[data-okh-now]'); const s = steps[k];
  now.innerHTML = s ? '<b>' + (k + 1) + ' / ' + steps.length + ' · ' + esc(s.title) + '</b> ' + esc(s.text) : '';
}
export function openHelp(id, chapter, from) {
  const it = CATALOG[id]; if (!it) return false;
  CUR = it; dialog(); lastFocus = from || document.activeElement; saved = keepScroll();
  DLG.dataset.help = id; DLG.dataset.chapter = chapter || '';
  DLG.querySelector('#okdHelpTitle').textContent = it.title;
  DLG.querySelector('[data-okh-dur]').textContent = it.duration ? 'Video de ' + mmss(it.duration) + ' · con voz y subtítulos' : '';
  const chs = it.chapters || [];
  DLG.querySelector('[data-okh-chapters]').innerHTML = chs.length > 1 ? chs.map(c => '<button type="button" class="okh-ch" data-okh-ch="' + esc(c.id) + '" data-okh-t="' + c.start + '">' + esc(c.title) + '</button>').join('') : '';
  DLG.querySelector('[data-okh-steps]').innerHTML = chs.map(c => (chs.length > 1 ? '<li class="okh-chtitle" data-okh-chapter-title="' + esc(c.id) + '">' + esc(c.title) + '</li>' : '') +
    it.steps.filter(s => s.chapter === c.id).map(s => '<li data-okh-step="' + it.steps.indexOf(s) + '"><button type="button" class="okh-t" data-okh-t="' + s.start + '">' + mmss(s.start) + '</button><b>' + esc(s.title) + '.</b> ' + esc(s.text) + '</li>').join('')).join('');
  const v = DLG.querySelector('video'); v.pause(); v.removeAttribute('src'); v.innerHTML = ''; v.load();
  DLG.querySelector('[data-okh-novideo]').hidden = true; v.hidden = false; toggleSteps(false); syncNow(-1);
  DLG.showModal();
  const ch = chs.find(c => c.id === chapter);
  attach(); v.load();   // al abrir (y solo entonces) se pide el video: arranca en el capítulo del botón tocado
  const start = ch ? ch.start : 0;
  const go = () => { try { v.currentTime = start; } catch (e) { } syncNow(start); v.play().catch(() => { }); };
  v.addEventListener('loadedmetadata', go, { once: true });
  if (ch) { syncNow(start); const li = DLG.querySelector('[data-okh-chapter-title="' + chapter + '"]'); if (li) li.scrollIntoView({ block: 'nearest' }); }
  if (navigator.onLine === false) noVideo();
  return true;
}
