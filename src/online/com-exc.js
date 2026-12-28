// AUTORIZACIÓN EXCEPCIONAL DE GERENCIA POR WHATSAPP (23/12/2026) · interfaz.
// Comercial registra el pedido interno. Administración prepara el WhatsApp.
//  · Andrea (Gerencia): el enlace abre DIRECTO la solicitud; dos botones grandes. Sin PIN, sin confirmaciones extra.
//  · Todos: estado de la excepción dentro del detalle existente («APROBADA POR EXCEPCIÓN DE GERENCIA», etc.).
// Nada se decide al abrir el enlace: solo al tocar un botón (llamada autenticada al servidor). Sin consultas periódicas.
import { esc, moneyAR, fechaHora, hora, timeline, requestNumber, person } from './com-detail.js';
import { FREQ_PLURAL } from './com-schedule.js';

const TYPE = { FINANCIACION: 'Financiación propia', ECHEQ: 'Aceptación de e-cheq' };
const ORIGEN = { RECHAZADA: 'Rechazada', DEVUELTA: 'Devuelta a Comercial' };
const dmy = s => s ? String(s).slice(8, 10) + '/' + String(s).slice(5, 7) + '/' + String(s).slice(0, 4) : '';
export const excParam = () => { const v = new URLSearchParams(location.hash.split('?')[1] || '').get('excepcion'); return v && /^[0-9a-f-]{36}$/i.test(v) ? v : null; };
const errMsg = e => String((e && e.message) || e).replace(/^[A-Z_]+:\s*/, '');

// condición en una línea (datos reales de la solicitud)
export function condicion(kind, t) {
  t = t || {};
  if (kind === 'FINANCIACION') { const k = Number(t.installments) || (t.schedule ? t.schedule.length : 0);
    return 'Financiación propia' + (k ? ' en ' + k + (k === 1 ? ' pago' : (' cuotas ' + (FREQ_PLURAL[t.frequency] || '')).trimEnd()) : ''); }
  if (kind === 'ECHEQ') return 'Aceptación de e-cheq' + (t.due_date ? ' · vence ' + dmy(t.due_date) + (t.days ? ' (' + t.days + ' días)' : '') : '');
  return TYPE[kind] || String(kind || '');
}
// mensaje de WhatsApp (formato del pedido; sin datos inventados, sin credenciales ni tokens: el enlace solo identifica la excepción)
export function excMessage(d, link) {
  const r = d.request || {}, nombre = String(d.gerencia || '').trim().split(/\s+/)[0];
  const L = ['Hola' + (nombre ? ' ' + nombre : '') + ' 👋', '', 'Desde Administración te acercamos un pedido de autorización excepcional para la siguiente operación.', '',
    '📋 *Solicitud:* ' + r.number, '👤 *Cliente:* ' + (r.client || '—'), '🧑‍💼 *Comercial:* ' + (r.comercial || '—'),
    '💰 *Importe:* ' + moneyAR(r.terms && r.terms.amount), '📌 *Condición:* ' + condicion(r.kind, r.terms), '',
    (r.status === 'DEVUELTA' ? '🟠' : '🔴') + ' *Resolución de Administración:* ' + (ORIGEN[r.status] || r.status)];
  if (r.reason) L.push('', '📝 *Motivo:*', String(r.reason).trim());
  if (r.observation) L.push('', '*Observación de Comercial:*', r.observation);
  L.push('', 'Podés revisar y resolver la solicitud desde el siguiente enlace:', '', link, '', '*OK Accesorios*');
  return L.join('\n');
}
export const excLink = id => location.origin + location.pathname.replace(/index\.html$/, '') + '#/autorizaciones?excepcion=' + id;
export const waUrl = (phone, text) => 'https://wa.me/' + String(phone || '').replace(/\D/g, '') + '?text=' + encodeURIComponent(text);
const WA_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" style="flex:none"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 2.9 2.9 0 0 0-.9 2.2 5 5 0 0 0 1.1 2.7 11.4 11.4 0 0 0 4.4 3.9c1.6.7 2.3.7 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.5-.3z"/></svg>';

export { excBlock } from './com-detail.js';   // estado de la excepción dentro del detalle existente (vive en com-detail)
// ---------- botón del Comercial (solo su solicitud rechazada o devuelta, y si la excepción de ESTA versión no fue resuelta) ----------
const LAST = new Map();   // último mensaje preparado por solicitud (para que «Abrir WhatsApp» siga visible si la pantalla se redibuja)
const waNote = (url, opened) => (opened ? 'Se abrió WhatsApp con el mensaje listo: tocá <b>Enviar</b>.' : 'Tocá el botón para abrir WhatsApp con el mensaje listo.') +
  ' <a class="btn az-wa az-wa-sm" href="' + esc(url) + '" target="_blank" rel="noopener" data-exc-wa>' + WA_ICON + '<span>Abrir WhatsApp</span></a>' +
  '<br><span class="micro">La app no puede confirmar si el mensaje se envió o se leyó. La operación sigue SIN autorización hasta que Gerencia resuelva.</span>';
export function excEligible(r) {
  if (!r || !['RECHAZADA', 'DEVUELTA'].includes(r.status)) return false;
  const x = r.exception; return !(x && x.request_version === r.version && x.status !== 'PENDIENTE');
}
export function excButtonHtml(r) {
  if (!excEligible(r) || r.exception?.request_version === r.version) return '';
  return '<div class="az-excbox"><label class="field">Observación de Comercial (opcional)<textarea class="input" style="min-height:90px" maxlength="500" data-exc-note placeholder="Contá por qué solicitás la excepción"></textarea></label><p class="micro">Administración verá tu observación y se incluirá en el WhatsApp para Andrea.</p><button type="button" class="btn primary" data-exc-go="' + esc(r.id) + '">Solicitar excepción a Administración</button><div data-exc-msg role="status"></div></div>';
}
function adminTerms(r){
  const t=r.exception.requested_terms;
  return [moneyAR(t.amount),condicion(r.kind,t),...(t.schedule||[]).map(p=>dmy(p.due)+' · '+moneyAR(p.amount)),t.issuer_name,t.issuer_cuit].filter(Boolean).join(' / ');
}
export function adminExcHtml(r) {
  const x=r?.exception;
  if (!x?.can_prepare || x.request_version!==r.version || !(x.status==='ADMIN'||x.vigente)) return '';
  const last=LAST.get(r.id);
  const approve=x.status==='ADMIN' && x.requested_terms ?
    '<div class="note" style="margin:12px 0"><b>Excepción pendiente de Administración</b><p>Observación comercial · '+esc(x.observation||'Sin observación')+'</p><p>Condiciones solicitadas para la excepción · '+esc(adminTerms(r))+'</p><button type="button" class="btn primary" data-exc-approve>Aprobar como administrador</button></div>':'';
  return approve+'<div class="az-excbox"><button type="button" class="btn az-wa" data-exc-admin data-exc-go="'+esc(r.id)+'">'+WA_ICON+'Enviar a Andrea por WhatsApp</button><div data-exc-msg role="status">'+(last?.version===r.version?waNote(last.url,last.opened):'')+'</div></div>';
}
export function wireExcButton(host, api, r, toast, after) {
  const b = host.querySelector('[data-exc-go="' + (window.CSS && CSS.escape ? CSS.escape(r.id) : r.id) + '"]'); if (!b) return;
  const msg = host.querySelector('[data-exc-msg]');
  const approve=host.querySelector('[data-exc-approve]');
  if(approve) approve.onclick=async()=>{
    if(b.disabled||approve.disabled||!confirm('¿Aprobar por excepción como Administración General?\\n'+r.number+' · '+r.client.razon_social+'\\n'+adminTerms(r)+'\\nSe aplicarán estas condiciones sin derivar a Andrea.'))return;
    approve.disabled=b.disabled=true;
    try{
      await api.comExcAdminApprove(r.id,r.version,r.exception.requested_terms);
      toast('Excepción aprobada por Administración General.');
      if(after)after();
    }catch(e){approve.disabled=b.disabled=false;toast(errMsg(e),true);}
  };
  b.onclick = async () => {
    if (b.disabled) return; b.disabled = true; if (msg) msg.innerHTML = '';
    try {
      if (!b.hasAttribute('data-exc-admin')) {
        await api.comExcSubmit(r.id,r.version,host.querySelector('[data-exc-note]').value.trim());
        b.hidden=true;
        msg.textContent='Excepción solicitada a Administración.';
        if(after) after();
        return;
      }
      const d = await api.comExcPrepare(r.id, r.version);
      const url = waUrl(d.whatsapp, excMessage(d, excLink(d.exception_id)));
      const w = window.open(url, '_blank'); if (w) { try { w.opener = null; } catch (e) { } }
      LAST.set(r.id, { url, opened: !!w, version:r.version }); if (msg) msg.innerHTML = waNote(url, !!w);
      if (after && !d.repeated) after();
    } catch (e) { if (msg) msg.innerHTML = '<div class="note warn" data-exc-err>' + esc(errMsg(e)) + '</div>'; else toast(errMsg(e), true); }
    finally { b.disabled = false; }
  };
}

// ---------- vista de Andrea (enlace directo): celular, dos toques ----------
export async function renderExcepcion(api, me, excId, host, opts = {}) {
  host.innerHTML = '<div class="az-exc-view"><p class="micro">Cargando la solicitud…</p></div>';
  let d; try { d = await api.comExcOpen(excId); } catch (e) { host.innerHTML = '<div class="az-exc-view"><div class="note warn" data-exc-err>' + esc(navigator.onLine === false ? 'Sin conexión. Volvé a abrir el enlace cuando tengas señal.' : errMsg(e)) + '</div></div>'; return; }
  if (!host.isConnected) return;
  if (d.restricted || d.not_found) { host.innerHTML = '<div class="az-exc-view"><div class="az-resol neutral" data-exc-restringido><b>Acceso restringido</b><p>' + (d.not_found ? 'El enlace no corresponde a ninguna solicitud.' : 'Este enlace es solo para Gerencia. Si te lo reenviaron, no lo uses.') + '</p></div>' + (opts.home ? '<a class="btn soft wfull" href="' + opts.home + '" data-exc-home>Ir a OK Despacho</a>' : '') + '</div>';
    host.querySelectorAll('[data-exc-home]').forEach(a => a.onclick = ev => { ev.preventDefault(); location.replace(location.pathname + '#/dashboard'); location.reload(); }); return; }
  const r = d.request, x = d.exception, t = x.requested_terms || r.current_terms || {}, prop = x.origin_status === 'DEVUELTA' ? r.current_terms : null;
  const sched = t.schedule && t.schedule.length ? '<div class="az-exc-line"><span>Cuotas</span><b>' + t.schedule.map(c => moneyAR(c.amount) + ' · ' + dmy(c.due)).join('<br>') + '</b></div>' : '';
  const linea = (k, v) => v ? '<div class="az-exc-line"><span>' + k + '</span><b>' + v + '</b></div>' : '';
  const origen = r.channel === 'CARTERA' ? 'Cartera · ' + esc(r.cartera_label || '') : r.branch === 'SAN_JUAN' ? 'San Juan' : r.branch === 'MONTECASEROS' ? 'Montecaseros' : esc(r.branch || '');
  const motivo = '<div class="az-resol ' + (x.origin_status === 'DEVUELTA' ? 'returned' : 'rejected') + '" data-exc-motivo><b>' + (x.origin_status === 'DEVUELTA' ? '🟠 Devuelta a Comercial por Administración' : '🔴 Rechazada por Administración') + '</b>' +
    '<p class="micro">' + esc(person(x.origin_by).name || '—') + ' · ' + fechaHora(x.origin_at) + '</p>' + (x.origin_reason ? '<p class="az-exc-why">' + esc(x.origin_reason) + '</p>' : '') +
    (prop ? '<p class="micro">Propuesta de Administración: ' + moneyAR(prop.amount) + ' · ' + esc(condicion(r.kind, prop)) + '</p>' : '') + '</div>';
  const resultado = st => st === 'APROBADA' ? '<div class="az-resol approved" data-exc-resultado="APROBADA"><b>✓ APROBADA POR EXCEPCIÓN DE GERENCIA</b><p>' + esc(person(x.resolved_by).name || me.full_name) + ' · ' + fechaHora(x.resolved_at) + '</p>' + (x.note ? '<p>' + esc(x.note) + '</p>' : '') + '<p class="micro">Comercial y Despacho ya la ven aprobada.</p></div>'
    : '<div class="az-resol rejected" data-exc-resultado="RECHAZADA"><b>✕ EXCEPCIÓN RECHAZADA POR GERENCIA</b><p>' + esc(person(x.resolved_by).name || me.full_name) + ' · ' + fechaHora(x.resolved_at) + '</p>' + (x.note ? '<p>' + esc(x.note) + '</p>' : '') + '<p class="micro">La operación sigue sin autorización.</p></div>';
  const acciones = x.status !== 'PENDIENTE' ? resultado(x.status)
    : !x.vigente ? '<div class="az-resol neutral" data-exc-sin-efecto><b>Este enlace ya no es válido</b><p>La solicitud cambió después del pedido (se corrigió, reenvió o retiró). No hay nada para resolver.</p></div>'
    : d.self ? '<div class="az-resol neutral"><b>Es una solicitud tuya</b><p>Nadie resuelve una excepción de su propia solicitud.</p></div>'
    : '<label class="az-exc-note"><span>Observaciones · opcional</span><textarea id="excNote" rows="2" maxlength="500" placeholder="Escribí una aclaración si corresponde"></textarea></label>' +
      '<div class="az-exc-err" data-exc-err role="alert" hidden></div>' +
      '<button type="button" class="btn az-exc-ok" data-exc-dec="APROBAR">🟢 APROBAR EXCEPCIONALMENTE</button><button type="button" class="btn az-exc-no" data-exc-dec="RECHAZAR">🔴 RECHAZAR</button>' +
      '<p class="micro az-exc-foot">Tu decisión queda registrada a tu nombre en la trazabilidad de ' + esc(r.number) + '.</p>';
  host.innerHTML = '<div class="az-exc-view" data-exc-view="' + esc(x.id) + '"><div class="az-exc-card">' +
    '<span class="eyebrow">' + requestNumber(r) + ' · ' + esc(TYPE[r.kind] || r.kind) + '</span><h2>' + esc(r.client && r.client.razon_social) + '</h2>' +
    '<div class="az-exc-amount">' + moneyAR(t.amount) + '</div>' +
    linea('Fecha', fechaHora(r.created_at)) + linea('Comercial', esc(person(r.requested_by).name || '—')) + linea('Sucursal', origen) +
    linea('Condición', esc(condicion(r.kind, t))) + sched + linea('CUIT / Documento', esc((r.client && (r.client.cuit || ((r.client.doc_type || '') + ' ' + (r.client.doc_number || '')).trim())) || '')) +
    linea('Pedido', esc(r.order_ref || '')) + (r.notes ? linea('Observaciones de Comercial', esc(r.notes)) : '') +
    (opts.kpiHtml ? opts.kpiHtml(r, t) : '') + motivo + (x.observation ? '<div class="note" style="white-space:pre-wrap;overflow-wrap:anywhere"><b>Observación de Comercial</b><br>'+esc(x.observation)+'</div>' : '') + '<div data-exc-actions>' + acciones + '</div>' +
    '<details class="az-exc-tl"><summary>Ver trazabilidad</summary>' + timeline(r) + '</details></div>' +
    (opts.home ? '<a class="btn soft wfull" href="' + opts.home + '" data-exc-home>Ir a OK Despacho</a>' : '') + '</div>';
  host.querySelectorAll('[data-exc-home]').forEach(a => a.onclick = ev => { ev.preventDefault(); location.replace(location.pathname + '#/dashboard'); location.reload(); });   // resto de la app: arranque normal
  const box = host.querySelector('[data-exc-actions]');
  host.querySelectorAll('[data-exc-dec]').forEach(b => b.onclick = async () => {
    const bs = [...host.querySelectorAll('[data-exc-dec]')]; if (bs.some(y => y.disabled)) return;   // doble toque
    bs.forEach(y => { y.disabled = true; }); b.dataset.busy = '1'; b.setAttribute('aria-busy', 'true');
    const er = host.querySelector('[data-exc-err]'); er.hidden = true;
    try {
      const res = await api.comExcResolve(x.id, b.dataset.excDec, (host.querySelector('#excNote') || {}).value || '');
      Object.assign(x, { status: res.status, resolved_by: res.resolved_by, resolved_at: res.resolved_at, note: ((host.querySelector('#excNote') || {}).value || '').trim() || x.note });
      box.innerHTML = resultado(res.status); box.scrollIntoView({ block: 'center' });
    } catch (e) {
      const off = navigator.onLine === false || /fetch|network|conexi/i.test(String(e && e.message));
      er.textContent = off ? 'Sin conexión: la decisión NO se registró. Tocá de nuevo cuando tengas señal.' : errMsg(e); er.hidden = false;
      if (/CONFLICT|SIN_EFECTO/.test(String(e && e.message))) setTimeout(() => renderExcepcion(api, me, excId, host, opts), 1500);
      else bs.forEach(y => { y.disabled = false; });
    } finally { b.removeAttribute('aria-busy'); delete b.dataset.busy; }
  });
}
// pantalla propia (sin cargar el resto de la app): Andrea entra por el enlace y resuelve
export async function mountExcepcion(api, me, excId) {
  await import('../styles/com.css');
  const np = document.getElementById('noPanel'); const tt = np && np.querySelector('.ttl span'); if (tt) tt.textContent = 'Autorización excepcional';
  const card = np && np.querySelector('.auth-card'); if (card) card.hidden = true;
  let host = document.getElementById('excHome'); if (!host) { host = document.createElement('div'); host.id = 'excHome'; host.className = 'com-app'; np.appendChild(host); }
  const { kpiBox } = await import('./com-ui.js');
  return renderExcepcion(api, me, excId, host, { kpiHtml: (r, t) => r.kpi && r.kind === 'FINANCIACION' ? '<details class="az-exc-kpi"><summary>Información financiera (KPI al momento de la solicitud)</summary>' + kpiBox(r.kpi, t && t.amount, true) + '</details>' : '' });
}
