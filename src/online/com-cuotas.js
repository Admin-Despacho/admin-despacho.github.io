import { importeCuota } from './importe-cuota.js';
// AUTORIZACIONES COMERCIALES · CUOTAS A COBRAR y COMPORTAMIENTO DE PAGO (16/12/2026). Mismo diseño del módulo (tarjetas, pestañas, píldoras).
// Liviano: UNA consulta al abrir la pestaña (y al cambiar de mes o de alcance); sin actualización automática propia (la alarma ya consulta).
// El servidor valida TODO (quién ve, quién actúa, importes, fechas, recibo en el almacenamiento privado).
import { arToday } from './com-cuotas-api.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pesos = v => '$ ' + Number(v || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = s => s ? String(s).slice(8, 10) + '/' + String(s).slice(5, 7) + '/' + String(s).slice(0, 4) : '—';
const DOW = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const dia = s => { const d = new Date(String(s).slice(0, 10) + 'T12:00:00Z'); return DOW[d.getUTCDay()] + ' ' + String(s).slice(8, 10) + '/' + String(s).slice(5, 7); };
const hhmm = s => s ? new Date(s).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' }) : '—';
const addD = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diff = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const corto = v => { v = Number(v || 0); return v >= 1e6 ? '$' + (Math.round(v / 1e5) / 10).toLocaleString('es-AR') + ' M' : v >= 1000 ? '$' + Math.round(v / 1000).toLocaleString('es-AR') + ' mil' : '$' + Math.round(v); };
const errMsg = e => String((e && e.message) || e).replace(/^[A-Z_]+:\s*/, '');
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const MEDIOS = [['TRANSFERENCIA', 'Transferencia'], ['EFECTIVO', 'Efectivo'], ['ECHEQ', 'E-CHEQ'], ['CHEQUE', 'Cheque'], ['DEPOSITO', 'Depósito'], ['OTRO', 'Otro']];
const EVL = { CREADA: 'Cuota registrada al aprobarse', AVISO_PREVIO: 'Aviso previo enviado', PRORROGA: 'Prórroga', PAGO_PARCIAL: 'Pago parcial con recibo', COBRADA: 'Cobrada con recibo',
  COBRADA_SALDO_COMPROBANTE: 'Cobrada según el Saldo comprobante', CONFIRMADA_SC: 'Confirmada en el Saldo comprobante', CORREO_ADMINISTRACION: 'Correo a Administración', REASIGNADA: 'Reasignada',
  COBRO_DESHECHO: 'Cobro deshecho por Administración', ANULADA: 'Anulada' };
// estado de una cuota para la pantalla (el del servidor + la fecha argentina de hoy)
export function estadoCuota(c, today, notice = 2) {
  if (c.status === 'COBRADA') return 'cob';
  const d = diff(today, c.due);
  if (d > notice) return 'fut'; if (d > 0) return 'prev';
  if (c.promised_to && c.promised_to > today) return 'pro';
  return d === 0 ? 'hoy' : 'venc';
}
const PILL = { cob: ['approved', 'Cobrada'], fut: ['neutral', 'Próxima'], prev: ['changed', 'Vence pronto'], pro: ['cq-pro', 'Con prórroga'], hoy: ['pending', 'Vence hoy'], venc: ['rejected', 'Vencida'] };
// próximo toque de la alarma (solo informativo: el horario real lo maneja el servidor)
export function proximoToque(c, today, now, s) {
  const e = estadoCuota(c, today, s.notice_days), T = (s.ring_times || []).slice().sort(); if (!T.length || !['hoy', 'venc', 'pro'].includes(e)) return null;
  const habil = d => s.ring_sunday || new Date(d + 'T12:00:00Z').getUTCDay() !== 0;
  if (e === 'pro') { let d = c.promised_to; while (!habil(d)) d = addD(d, 1); return { d, h: T[0] }; }
  const h = T.find(x => x > now); if (h && habil(today)) return { d: today, h };
  let d = addD(today, 1); while (!habil(d)) d = addD(d, 1); return { d, h: T[0] };
}

// ---------- recibo: foto achicada en el teléfono (JPEG ~200 KB) o PDF de hasta 2 MB; huella SHA-256 para la ruta privada ----------
async function sha256(blob) { const b = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
const leer = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
export async function prepararRecibo(file) {
  if (!file) throw new Error('Elegí la foto o el PDF del recibo.');
  if (file.type === 'application/pdf') { if (file.size > 2 * 1048576) throw new Error('El PDF supera 2 MB. Sacale una foto al recibo.'); return { blob: file, mime: 'application/pdf', size: file.size, sha256: await sha256(file), name: file.name, original: file.size }; }
  if (!/^image\//.test(file.type)) throw new Error('El recibo tiene que ser una imagen (JPG, PNG o WebP) o un PDF.');
  let img; try { img = await createImageBitmap(file); } catch (e) { img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('No se pudo leer la foto.')); i.src = URL.createObjectURL(file); }); }
  let lado = 1600, q = 0.72, blob = null;
  for (let k = 0; k < 4; k++) {
    const f = Math.min(1, lado / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.round(img.width * f); cv.height = Math.round(img.height * f);
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
    blob = await new Promise(ok => cv.toBlob(ok, 'image/jpeg', q));
    if (blob && blob.size <= 350 * 1024) break; lado = Math.round(lado * 0.8); q = Math.max(0.5, q - 0.08);
  }
  if (!blob || blob.size > 3 * 1048576) throw new Error('No se pudo achicar la foto. Probá con otra.');
  return { blob, mime: 'image/jpeg', size: blob.size, sha256: await sha256(blob), name: file.name, original: file.size, dataUrl: blob.size < 330000 ? await leer(blob) : null };
}

// ======================================================= CUOTAS A COBRAR =======================================================
export async function vCuotas(m, ctx) {
  const { api, cfg, toast } = ctx, S = ctx.state.cuotas = ctx.state.cuotas || { scope: (cfg.is_admin || cfg.can_view_all) ? 'TODAS' : 'MIS', month: null, filtro: 'hoy', sel: null, cfgOpen: false };
  const today0 = arToday();
  if (!S.month) S.month = today0.slice(0, 7);
  const from = addD(S.month + '-01', -35), to = addD(S.month + '-01', 70);
  m.innerHTML = '<p class="micro">Cargando cuotas…</p>';
  const [data, ajustes, bajas] = await Promise.all([api.comCuotas(S.scope, from, to),api.comCuotaAjustes ? api.comCuotaAjustes().catch(() => null) : Promise.resolve([]), api.comFinBajas ? api.comFinBajas().catch(()=>null) : []]);
  if (ctx.dead()) return;
  const waiting = (ajustes || []).filter(a=>a.activa);
  for (const item of data.items) item.esperaEntrega = waiting.some(a=>a.cuota===item.id);
  const st = data.settings, today = data.today, now = data.now, L = data.items, E = c => estadoCuota(c, today, st.notice_days);
  const T = (st.ring_times || []).slice().sort().map(x => x.replace(/^0/, '')).join(' y ');
  const scopes = [cfg.can_request && ['MIS', 'Mis cuotas'], data.can_view_all && ['TODAS', 'Todas']].filter(Boolean);
  const grupos = { hoy: L.filter(c => ['hoy', 'venc'].includes(E(c))), pro: L.filter(c => E(c) === 'pro'), prox: L.filter(c => ['prev', 'fut'].includes(E(c))), cob: L.filter(c => c.status === 'COBRADA').slice().reverse() };
  if (S.sel) grupos.dia = L.filter(c => c.due === S.sel || c.promised_to === S.sel);
  if (!grupos[S.filtro]) S.filtro = 'hoy';
  const N = { hoy: 'Hoy y vencidas', pro: 'Con prórroga', prox: 'Próximas', cob: 'Cobradas', dia: S.sel ? dia(S.sel) : '' };
  const sonando = grupos.hoy, tot = sonando.reduce((s, c) => s + c.pending, 0);
  const regla = (i, t, d) => '<div class="cq-rule"><i aria-hidden="true">' + i + '</i><div><b>' + t + '</b><span>' + d + '</span></div></div>';
  m.innerHTML = '<div class="heading"><div><div class="eyebrow">' + (S.scope === 'TODAS' ? 'Administración' : 'Rol comercial') + '</div><h1>Cuotas a cobrar</h1><p class="lead">' +
      (S.scope === 'TODAS' ? 'Cuotas de financiación propia de todos los comerciales.' : 'Tus cuotas de financiación propia aprobadas. La alarma suena el día del vencimiento y sigue hasta que subas el recibo.') + '</p></div>' +
      (scopes.length > 1 ? '<div class="cq-scope">' + scopes.map(([k, l]) => '<button type="button" class="chip' + (S.scope === k ? ' active' : '') + '" data-cq-scope="' + k + '">' + l + '</button>').join('') + '</div>' : '') + '</div>' +
    (st.enabled ? '' : '<div class="note warn" data-cq-off><b>La alarma de cuotas está apagada.</b> Las cuotas se registran al aprobarse, pero no suenan ni se envían avisos hasta que Administración la active' + (data.can_admin ? ' (abajo, en Configuración).' : '.') + '</div>') +
    '<div class="cq-rules">' + regla('🔔', 'Aviso previo', st.notice_days ? st.notice_days + (st.notice_days === 1 ? ' día' : ' días') + ' antes, en la campana y por push. Sin alarma.' : 'Desactivado.') +
      regla('⏰', 'Alarma ' + T, 'Desde el vencimiento, ' + (st.ring_sunday ? 'todos los días' : 'de lunes a sábado') + ', al comercial que envió la solicitud.') +
      regla('🧾', 'Se apaga con el recibo', 'Subís la foto o el PDF del recibo o de la transferencia y la cuota queda cobrada.') +
      regla('📅', 'Prórroga', '«Me paga mañana»: no suena hasta ese día. Hasta ' + st.max_prorrogas + ' por cuota, de hasta ' + st.max_prorroga_days + ' días.') +
      regla('✉️', 'Día ' + st.mail_day + ' · correo', 'Se avisa a los Administradores. Cuenta desde el vencimiento original.') + '</div>' +
    '<div class="cq-grid"><section class="card" data-cq-cal><div class="sectionhead"><h2>' + MESES[+S.month.slice(5, 7) - 1] + ' ' + S.month.slice(0, 4) + '</h2><div class="cq-nav">' +
      '<button type="button" class="btn outline" data-cq-mes="-1" aria-label="Mes anterior">‹</button><button type="button" class="btn outline" data-cq-mes="0">Hoy</button><button type="button" class="btn outline" data-cq-mes="1" aria-label="Mes siguiente">›</button></div></div>' +
      calendario(S, L, today, st) +
      '<div class="cq-ley"><span class="pill changed">Aviso previo</span><span class="pill pending">Vence hoy</span><span class="pill rejected">Vencida</span><span class="pill cq-pro">Con prórroga</span><span class="pill approved">Cobrada</span><span class="pill neutral">Próxima</span></div></section>' +
    '<section class="card" data-cq-list><div class="sectionhead"><h2>Para cobrar</h2><span class="label" data-cq-sum>' + (sonando.length ? sonando.length + (sonando.length === 1 ? ' sonando · ' : ' sonando · ') + pesos(tot) : 'Sin alarmas') + '</span></div>' +
      '<div class="cq-chips">' + Object.keys(grupos).map(k => '<button type="button" class="chip' + (S.filtro === k ? ' active' : '') + '" data-cq-f="' + k + '">' + N[k] + ' <em>' + grupos[k].length + '</em></button>').join('') + '</div>' +
      (grupos[S.filtro].length ? grupos[S.filtro].map(c => tarjeta(c, E(c), today, now, st, S.scope === 'TODAS', data.can_admin)).join('') : '<div class="cq-empty">' + (S.filtro === 'hoy' ? '✓ No hay cuotas para cobrar hoy.' : 'Sin cuotas.') + '</div>') + '</section></div>' +
    (data.can_admin ? configHtml(st, S.cfgOpen) : '');
  const again = () => vCuotas(m, ctx).catch(ctx.fail);
  m.querySelectorAll('[data-cq-scope]').forEach(b => b.onclick = () => { S.scope = b.dataset.cqScope; S.sel = null; again(); });
  m.querySelectorAll('[data-cq-mes]').forEach(b => b.onclick = () => { const v = +b.dataset.cqMes; if (!v) S.month = today.slice(0, 7); else { const d = new Date(S.month + '-15T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + v); S.month = d.toISOString().slice(0, 7); } again(); });
  m.querySelectorAll('[data-cq-day]').forEach(b => b.onclick = () => { S.sel = S.sel === b.dataset.cqDay ? null : b.dataset.cqDay; S.filtro = S.sel ? 'dia' : 'hoy'; again(); });
  m.querySelectorAll('[data-cq-f]').forEach(b => b.onclick = () => { S.filtro = b.dataset.cqF; if (S.filtro !== 'dia') S.sel = null; again(); });
  const byId = id => L.find(c => c.id === id);
  if (api.comCuotaAjustes) {
    const rows = ajustes || [], pending = rows.filter(a=>a.estado==='PENDIENTE');
    const row = a => '<article class="cq-card"><b>' + esc(a.cliente) + ' · ' + esc(a.numero) + ' · cuota ' + a.n + '/' + a.total + '</b><div class="cq-meta">' + (a.espera_entrega ? '<b>Mercadería pendiente de entrega</b> · Pedido ' + esc(a.pedido || 'sin referencia') : 'Factura ' + esc(a.factura)) + ' · ' + esc(a.nombre) + ' · ' + esc(dmy(a.fecha.slice(0,10))) + '</div><p>' + (Number(a.anterior) === Number(a.nuevo) ? 'Importe sin cambios · ' + pesos(a.anterior) : pesos(a.anterior) + ' → <b>' + pesos(a.nuevo) + '</b>') + ' · ' + esc(a.estado) + '</p>' + fechasAjuste(a) +
      (a.revision_entrega ? '<p>'+esc(a.revision_entrega)+'</p>' : '') +
      (a.activa ? '<p>🔕 Avisos pausados · próxima consulta ' + esc(new Date(a.proxima_consulta).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires',dateStyle:'short',timeStyle:'short'})) + '</p>' + (data.can_admin ? '<button class="btn outline" data-resume="'+esc(a.id)+'">Reanudar avisos</button>' : '') : '') +
      (a.decisor ? '<p>Administración · ' + esc(a.decisor) + '</p>' : '') + (a.motivo ? '<p>' + esc(a.motivo) + '</p>' : '') +
      (data.can_admin && a.estado==='PENDIENTE' ? '<button class="btn success" data-adjust="'+esc(a.id)+'">Revisar solicitud</button>' : '') + '</article>';
    const history = rows.filter(a=>a.estado!=='PENDIENTE' && !a.activa);
    const panel = document.createElement('section');
    panel.innerHTML = ajustes === null ? '<p class="cq-warn">No se pudieron consultar los cambios de cuota. Volvé a abrir la pestaña.</p>' :
      (pending.length ? '<h2>Cambios de cuota pendientes ('+pending.length+')</h2>'+pending.map(row).join('') : '') +
      (waiting.length ? '<h2>Mercadería pendiente de entrega ('+waiting.length+')</h2>'+waiting.map(row).join('') : '') +
      (history.length ? '<details><summary>Resoluciones de cuotas · últimos 30 días</summary>'+history.map(row).join('')+'</details>' : '');
    m.firstElementChild.after(panel);
    panel.querySelectorAll('[data-resume]').forEach(b=>b.onclick=async()=>{
      if (!confirm('¿Reanudar los avisos de cobranza de esta cuota y detener las consultas de facturación?')) return;
      b.disabled=true;
      try { await api.comCuotaAjustar({p_id:b.dataset.resume,p_accion:'REANUDAR'}); again(); }
      catch(e){b.disabled=false;ctx.toast(errMsg(e));}
    });
    panel.querySelectorAll('[data-adjust]').forEach(b=>b.onclick=()=>ajusteModal(ctx,null,pending.find(a=>a.id===b.dataset.adjust),again));
    if (ajustes) m.querySelectorAll('[data-cq-rec]').forEach(b=>{
      const c=byId(b.dataset.cqRec);
      if (!c || !c.can_act || c.status!=='PENDIENTE') return;
      const btn=document.createElement('button'); btn.className='btn outline'; btn.type='button';
      btn.disabled=c.esperaEntrega || pending.some(a=>a.cuota===c.id); btn.textContent=c.esperaEntrega?'Mercadería pendiente de entrega':btn.disabled?'Cambio pendiente de Administración':'Modificar importe o vencimiento';
      btn.onclick=()=>ajusteModal(ctx,c,null,again,data.can_admin); b.after(btn);
    });
  }
  bajasFinanciacion(m,ctx,bajas,L,again);
  m.querySelectorAll('[data-cq-rec]').forEach(b => b.onclick = () => modalRecibo(ctx, byId(b.dataset.cqRec), today, again));
  m.querySelectorAll('[data-cq-pro]').forEach(b => b.onclick = () => modalProrroga(ctx, byId(b.dataset.cqPro), today, st, again));
  m.querySelectorAll('[data-cq-ver]').forEach(b => b.onclick = async () => { try { const u = await api.comCuotaReceiptUrl(b.dataset.cqVer); window.open(u, '_blank', 'noopener'); } catch (e) { toast(errMsg(e), true); } });
  m.querySelectorAll('[data-cq-aut]').forEach(b => b.onclick = () => { location.hash = '#/autorizaciones?v=historial&solicitud=' + encodeURIComponent(b.dataset.cqAut); });
  m.querySelectorAll('[data-cq-undo]').forEach(b => b.onclick = async () => { const c = byId(b.dataset.cqUndo), why = prompt('Motivo para deshacer el cobro de ' + c.client + ' · cuota ' + c.n + '/' + c.of_n + ':');
    if (why == null) return; try { await api.comCuotaDeshacer(c.id, c.version, why); toast('Cobro deshecho: la cuota vuelve a pendiente.'); again(); } catch (e) { toast(errMsg(e), true); } });
  m.querySelectorAll('[data-cq-hist]').forEach(b => b.onclick = () => { const el = m.querySelector('[data-cq-histbox="' + b.dataset.cqHist + '"]'); if (el) el.hidden = !el.hidden; });
  if(S.focusId){
    const target=[...m.querySelectorAll('[data-cq-id]')].find(el=>el.dataset.cqId===S.focusId);
    S.focusId=null;
    if(target){target.style.border='2px solid #008b98';target.scrollIntoView({block:'center'});}
    else toast('La cuota cambió. Volvé a consultar la ficha.');
  }
  const cf = m.querySelector('[data-cq-cfg]'); if (cf) wireConfig(ctx, cf, S, again);
}
function calendario(S, L, today, st) {
  const ini = new Date(S.month + '-01T12:00:00Z'), first = new Date(ini); first.setUTCDate(1 - ((ini.getUTCDay() + 6) % 7));
  let h = '<div class="cq-cal" role="grid">' + ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map(x => '<div class="cq-dow">' + x + '</div>').join('');
  for (let i = 0; i < 42; i++) {
    const d = new Date(first); d.setUTCDate(first.getUTCDate() + i); const k = d.toISOString().slice(0, 10);
    const ev = L.filter(c => c.due === k).map(c => { const e = estadoCuota(c, today, st.notice_days); return '<span class="cq-ev pill ' + PILL[e][0] + '" title="' + esc(c.client + ' · cuota ' + c.n + '/' + c.of_n + ' · ' + pesos(c.pending)) + '">' + esc(corto(c.status === 'COBRADA' ? c.amount : c.pending)) + ' <span>' + esc(String(c.client || '').split(' ')[0]) + '</span></span>'; }).join('') +
      L.filter(c => c.status !== 'COBRADA' && c.promised_to === k).map(c => '<span class="cq-ev pill cq-pro" title="' + esc('Prórroga: ' + c.client) + '">📅 <span>' + esc(String(c.client || '').split(' ')[0]) + '</span></span>').join('') +
      L.filter(c => c.status !== 'COBRADA' && c.due > today && st.notice_days > 0 && addD(c.due, -st.notice_days) === k).map(c => '<span class="cq-ev pill changed" title="' + esc('Aviso previo: ' + c.client) + '">🔔 <span>' + esc(String(c.client || '').split(' ')[0]) + '</span></span>').join('');
    h += '<button type="button" class="cq-day' + (k.slice(0, 7) !== S.month ? ' out' : '') + (k === today ? ' today' : '') + (k === S.sel ? ' sel' : '') + '" data-cq-day="' + k + '" aria-label="' + esc(dmy(k)) + '"><span class="n">' + d.getUTCDate() + '</span>' + ev + '</button>';
  }
  return h + '</div>';
}
function tarjeta(c, e, today, now, st, todas, admin) {
  const at = diff(c.due, today), px = proximoToque(c, today, now, st), last = (c.events || []).filter(x => x.kind === 'PRORROGA').pop();
  const tag = { hoy: 'VENCE HOY', venc: 'VENCIDA · ' + at + (at === 1 ? ' DÍA' : ' DÍAS'), prev: 'VENCE EN ' + (-at) + (-at === 1 ? ' DÍA' : ' DÍAS'), pro: 'PRÓRROGA HASTA ' + dia(c.promised_to).toUpperCase(), fut: 'PRÓXIMA',
    cob: c.closed_source === 'SALDO_COMPROBANTE' ? 'COBRADA · SALDO COMPROBANTE' : c.sc_confirmed_at ? 'COBRADA · CONFIRMADA' : 'COBRADA' }[e];
  const chips = [];
  if (['hoy', 'venc', 'pro'].includes(e)) {
    if (c.rings) chips.push('<span class="cq-tq s">⏰ ' + c.rings + (c.rings === 1 ? ' aviso' : ' avisos') + (c.last_ring_at ? ' · último ' + esc(hhmm(c.last_ring_at)) : '') + '</span>');
    if (c.prorrogas) chips.push('<span class="cq-tq pr">📅 ' + c.prorrogas + '/' + st.max_prorrogas + ' prórroga' + (c.prorrogas > 1 ? 's' : '') + (c.promised_to && c.promised_to <= today ? ' · la última venció sin recibo' : '') + '</span>');
    if (px) chips.push('<span class="cq-tq nx">próximo aviso: ' + (px.d === today ? 'hoy' : esc(dia(px.d))) + ' ' + esc(px.h.replace(/^0/, '')) + (st.enabled ? '' : ' (alarma apagada)') + '</span>');
    chips.push(c.mail7_at ? '<span class="cq-tq m">✉️ Administración avisada (' + esc(hhmm(c.mail7_at)) + ')</span>' : '<span class="cq-tq">✉️ correo a Administración el ' + esc(dia(addD(c.due, st.mail_day))) + '</span>');
  }
  if (e === 'prev') chips.push('<span class="cq-tq">' + (c.notice_at ? '🔔 aviso previo enviado' : '🔔 aviso previo el ' + esc(dia(addD(c.due, -st.notice_days)))) + '</span>');
  if(c.esperaEntrega) chips.splice(0,chips.length,'<span class="cq-tq">Mercadería pendiente de entrega · avisos pausados</span>');
  const rec = (c.receipts || []).map(r => '<button type="button" class="cq-rec" data-cq-ver="' + esc(r.path) + '"><span class="th" aria-hidden="true"></span>Ver recibo · ' + pesos(r.amount) + ' · ' + esc(dmy(r.paid_on)) + '</button>').join('');
  const puedePro = c.can_act && c.status === 'PENDIENTE' && c.due <= today, maxPro = c.prorrogas >= st.max_prorrogas;
  const acc = c.status === 'COBRADA'
    ? '<div class="cq-cob">✓ ' + (c.closed_source === 'SALDO_COMPROBANTE' ? 'Cobrada según el Saldo comprobante (sin recibo)' : 'Cobrada · recibo de ' + esc(String(c.closed_by || '').split(' — ')[0])) + ' · ' + esc(hhmm(c.closed_at)) + '</div>' + (rec ? '<div class="cq-recs">' + rec + '</div>' : '') +
      (c.status === 'COBRADA' && c.closed_source === 'RECIBO' ? '<div class="micro">' + (c.sc_confirmed_at ? '✓ Confirmada: el Saldo comprobante ya no la muestra pendiente.' : 'Se confirma con la próxima carga del Saldo comprobante.') + '</div>' : '') +
      (admin ? '<div class="cq-acc"><button type="button" class="btn danger" data-cq-undo="' + esc(c.id) + '">Deshacer cobro (con motivo)</button></div>' : '')
    : (c.paid > 0 ? '<div class="micro">Pago parcial: cobrado ' + pesos(c.paid) + ' de ' + pesos(c.amount) + '.</div>' + (rec ? '<div class="cq-recs">' + rec + '</div>' : '') : '') +
      '<div class="cq-acc">' + (c.can_act ? '<button type="button" class="btn success" data-cq-rec="' + esc(c.id) + '">🧾 Subir recibo</button>' : '') +
      (puedePro ? '<button type="button" class="btn outline" data-cq-pro="' + esc(c.id) + '"' + (maxPro ? ' disabled title="Ya se usaron las ' + st.max_prorrogas + ' prórrogas permitidas"' : '') + '>📅 Prórroga' + (c.prorrogas ? ' (' + c.prorrogas + '/' + st.max_prorrogas + ')' : '') + '</button>' : '') +
      '<button type="button" class="btn outline" data-cq-aut="' + esc(c.request_id) + '">Ver autorización</button></div>';
  const hist = (c.events || []).length ? '<button type="button" class="cq-link" data-cq-hist="' + esc(c.id) + '">Historial de la cuota</button><div class="cq-hist" data-cq-histbox="' + esc(c.id) + '" hidden>' +
    c.events.slice().reverse().map(x => '<div><b>' + esc(EVL[x.kind] || x.kind) + '</b> · ' + esc(hhmm(x.at)) + (x.by ? ' · ' + esc(String(x.by).split(' — ')[0]) : '') +
      (x.detail && x.detail.motivo ? ' · «' + esc(x.detail.motivo) + '»' : '') + (x.detail && x.detail.hasta ? ' · hasta ' + esc(dmy(x.detail.hasta)) : '') + (x.detail && x.detail.importe && x.kind !== 'CREADA' ? ' · ' + pesos(x.detail.importe) : '') + '</div>').join('') + '</div>' : '';
  return '<article class="cq-card ' + e + '" data-cq-id="' + esc(c.id) + '" data-cq-estado="' + e + '"><div class="cq-top"><b class="cq-cli">' + esc(c.client) + '</b><span class="pill ' + PILL[e][0] + '">' + esc(tag) + '</span><span class="cq-imp">' + pesos(c.status === 'COBRADA' ? c.amount : c.pending) + '</span></div>' +
    '<div class="cq-meta">Cuota ' + c.n + '/' + c.of_n + ' · vence ' + esc(dia(c.due)) + ' · ' + esc(c.number) + (c.order_ref ? ' · pedido ' + esc(c.order_ref) : '') + (todas ? ' · <b>' + esc(String(c.owner || 'Sin comercial activo').split(' — ')[0]) + '</b>' : '') + '</div>' +
    (last && c.status !== 'COBRADA' ? '<div class="cq-meta cq-mot">📅 «' + esc(last.detail && last.detail.motivo) + '» · ' + esc(String(last.by || '').split(' — ')[0]) + ' · ' + esc(hhmm(last.at)) + '</div>' : '') +
    (chips.length ? '<div class="cq-tqs">' + chips.join('') + '</div>' : '') + acc + hist + '</article>';
}
function modal(ctx, html) { const host = ctx.modal(); host.innerHTML = '<div class="modalbg"><div class="modal" role="dialog" aria-modal="true">' + html + '</div></div>'; return host; }
export function modalRecibo(ctx, c, today, again) {
  const host = modal(ctx, '<div class="sectionhead"><h2>Subir recibo y marcar cobrada</h2></div><p class="micro">' + esc(c.client) + ' · cuota ' + c.n + '/' + c.of_n + ' · saldo ' + pesos(c.pending) + ' · vence ' + esc(dmy(c.due)) + '</p>' +
    '<label class="field"><span>Recibo o comprobante de transferencia</span><label class="cq-drop" data-cq-drop><input type="file" accept="image/*,application/pdf" capture="environment" data-cq-file hidden>' +
      '<b>Arrastrá el comprobante acá o tocá para elegirlo</b><span class="micro">JPG, PNG, WebP o PDF · También podés pegar una captura con Ctrl + V</span></label></label>' +
    '<div class="cq-2"><label class="field"><span>Fecha de cobro</span><input class="input" type="date" data-cq-fecha value="' + today + '" max="' + today + '"></label>' +
      '<label class="field"><span>Medio</span><select data-cq-medio>' + MEDIOS.map(([k, l]) => '<option value="' + k + '">' + l + '</option>').join('') + '</select></label></div>' +
    '<label class="field"><span>Importe cobrado</span><input class="input" inputmode="decimal" data-cq-imp value="' + esc(Number(c.pending).toLocaleString('es-AR', { minimumFractionDigits: 2 })) + '"></label><div class="micro" data-cq-parc></div>' +
    '<label class="field"><span>Comentario (opcional)</span><textarea rows="2" maxlength="500" data-cq-com placeholder="Ej.: transferencia Banco Nación, recibo 0001-00004521"></textarea></label>' +
    '<div class="note warn" data-cq-err hidden></div><div class="cq-acc end"><button type="button" class="btn outline" data-close>Cancelar</button><button type="button" class="btn success" data-cq-ok>✓ Guardar cobro</button></div>');
  let file = null; const $ = s => host.querySelector(s), err = t => { const e = $('[data-cq-err]'); e.hidden = !t; e.textContent = t || ''; };
  const num = importeCuota;
  const parc = () => { const v = num($('[data-cq-imp]').value); $('[data-cq-parc]').innerHTML = v > 0 && v < c.pending - 0.004 ? '<b class="cq-warn">Pago parcial: queda pendiente ' + pesos(c.pending - v) + ' y la alarma sigue por ese saldo.</b>' : ''; };
  $('[data-cq-imp]').oninput = parc;
  const zone = $('[data-cq-drop]'), input = $('[data-cq-file]'), save = $('[data-cq-ok]'), panel = zone.closest('.modalbg');
  const title = zone.querySelector('b'), note = zone.querySelector('.micro'), initial = title.textContent, help = note.textContent;
  zone.tabIndex = -1; zone.focus({ preventScroll: true });
  let revision = 0, saving = false;
  async function attach(files) {
    if (saving) return;
    const ticket = ++revision;
    file = null; save.disabled = true; err(''); zone.classList.remove('ok');
    title.textContent = 'Preparando…'; note.textContent = help;
    try {
      if (files.length !== 1) throw new Error(files.length ? 'Adjuntá un solo comprobante.' : 'Arrastrá el archivo de la imagen o PDF, no un enlace.');
      const f = files[0], ready = await prepararRecibo(f);
      if (ticket !== revision || !zone.isConnected) return;
      file = ready; zone.classList.add('ok');
      title.textContent = '✓ ' + (f.name || 'Recibo');
      note.textContent = (file.mime === 'application/pdf' ? 'PDF' : 'Imagen') + ' · ' + Math.max(1, Math.round(file.size / 1024)) + ' KB · Listo para guardar. Podés reemplazarlo.';
    } catch (e) {
      if (ticket === revision && zone.isConnected) { title.textContent = initial; err(errMsg(e)); }
    } finally { if (ticket === revision && !saving) save.disabled = false; }
  }
  input.onchange = () => { const files = Array.from(input.files || []); input.value = ''; if (files.length) attach(files); };
  panel.ondragover = ev => { ev.preventDefault(); if (!saving) { ev.dataTransfer.dropEffect = 'copy'; zone.style.outline = '3px dashed #009eaa'; } };
  panel.ondragleave = ev => { if (!panel.contains(ev.relatedTarget)) zone.style.outline = ''; };
  panel.ondrop = ev => { ev.preventDefault(); ev.stopPropagation(); zone.style.outline = ''; attach(Array.from(ev.dataTransfer.files)); };
  panel.onpaste = ev => { const files = Array.from(ev.clipboardData?.files || []); if (files.length) { ev.preventDefault(); attach(files); } };
  $('[data-close]').onclick = () => { host.innerHTML = ''; };
  const opId = (crypto.randomUUID ? crypto.randomUUID() : 'op-' + Date.now() + '-' + Math.random().toString(36).slice(2));
  $('[data-cq-ok]').onclick = async () => {
    const amount = num($('[data-cq-imp]').value);
    if (!(amount > 0)) return err('Ingresá un importe válido mayor a cero, por ejemplo 227.082,50 o 227082.50.');
    if (amount > Number(c.pending)) return err('El importe supera el saldo de la cuota de ' + pesos(c.pending) + '.');
    if (!file) return err('Subí la foto o el PDF del recibo para marcarla como cobrada.');
    const b = $('[data-cq-ok]'); saving = true; b.disabled = true; err('');
    try { const r = await ctx.api.comCuotaCobro(c, file, { amount, paid_on: $('[data-cq-fecha]').value, method: $('[data-cq-medio]').value, comment: $('[data-cq-com]').value, op_id: opId });
      host.innerHTML = ''; ctx.toast(r.status === 'COBRADA' ? '✓ Cobro guardado con su recibo. La alarma de esta cuota se apagó.' : 'Pago parcial guardado con su recibo. La cuota sigue por ' + pesos(r.pending) + '.'); again(); }
    catch (e) { saving = false; b.disabled = false; err(errMsg(e)); }
  };
}
function modalProrroga(ctx, c, today, st, again) {
  const ops = [['noche', 'Hoy a la noche', 'Vuelve a sonar mañana a las ' + (st.ring_times[0] || '09:30').replace(/^0/, ''), addD(today, 1)], ['1', 'Mañana', 'Suena mañana a las ' + (st.ring_times[0] || '09:30').replace(/^0/, ''), addD(today, 1)],
    ['2', 'En 2 días', 'Suena el ' + dia(addD(today, 2)), addD(today, 2)], ['otra', 'Otra fecha', 'Hasta ' + st.max_prorroga_days + ' días', null]].filter(o => !o[3] || diff(today, o[3]) <= st.max_prorroga_days);
  const host = modal(ctx, '<div class="sectionhead"><h2>Pedir prórroga</h2></div><p class="micro">' + esc(c.client) + ' · cuota ' + c.n + '/' + c.of_n + ' · ' + pesos(c.pending) + (c.prorrogas ? ' · ya tiene ' + c.prorrogas + ' (máximo ' + st.max_prorrogas + ')' : '') + '</p>' +
    '<span class="label">¿Cuándo paga el cliente?</span><div class="cq-ops">' + ops.map(o => '<button type="button" class="typebtn" data-cq-op="' + o[0] + '" data-cq-date="' + (o[3] || '') + '">' + o[1] + '<small>' + esc(o[2]) + '</small></button>').join('') + '</div>' +
    '<input class="input" type="date" data-cq-fecha hidden min="' + addD(today, 1) + '" max="' + addD(today, st.max_prorroga_days) + '" value="' + addD(today, Math.min(3, st.max_prorroga_days)) + '">' +
    '<label class="field"><span>Motivo</span><textarea rows="2" maxlength="500" data-cq-mot placeholder="Ej.: el cliente transfiere esta noche, ya no hay nadie para recibirlo"></textarea></label>' +
    '<div class="note">Mientras dure la prórroga no suena. Queda en el historial del cliente. El correo a Administración del día ' + st.mail_day + ' cuenta desde el vencimiento original.</div>' +
    '<div class="note warn" data-cq-err hidden></div><div class="cq-acc end"><button type="button" class="btn outline" data-close>Cancelar</button><button type="button" class="btn primary" data-cq-ok>Confirmar prórroga</button></div>');
  let sel = null; const $ = s => host.querySelector(s), err = t => { const e = $('[data-cq-err]'); e.hidden = !t; e.textContent = t || ''; };
  host.querySelectorAll('[data-cq-op]').forEach(b => b.onclick = () => { host.querySelectorAll('[data-cq-op]').forEach(x => x.classList.toggle('active', x === b)); sel = b; $('[data-cq-fecha]').hidden = b.dataset.cqOp !== 'otra'; });
  $('[data-close]').onclick = () => { host.innerHTML = ''; };
  $('[data-cq-ok]').onclick = async () => {
    const until = sel && (sel.dataset.cqOp === 'otra' ? $('[data-cq-fecha]').value : sel.dataset.cqDate), mot = $('[data-cq-mot]').value.trim();
    if (!until || mot.length < 5) return err('Elegí cuándo paga el cliente y escribí el motivo.');
    const b = $('[data-cq-ok]'); b.disabled = true; err('');
    try { await ctx.api.comCuotaProrroga(c.id, c.version, until, mot); host.innerHTML = ''; ctx.toast('📅 Prórroga hasta el ' + dia(until) + '. Si no subís el recibo, vuelve a sonar ese día.'); again(); }
    catch (e) { b.disabled = false; err(errMsg(e)); }
  };
}
function configHtml(st, open) {
  const sel = (k, opts, v) => '<select data-cqc="' + k + '">' + opts.map(([x, l]) => '<option value="' + x + '"' + (String(x) === String(v) ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
  const T = (st.ring_times || []).slice().sort();
  return '<section class="card cq-config" data-cq-cfg><details' + (open ? ' open' : '') + '><summary><h2>⚙ Configuración de cuotas a cobrar</h2><span class="micro">Solo Administración · los comerciales y el Encargado comercial la ven pero no la cambian</span></summary>' +
    '<div class="cq-cfg">' +
      '<label class="field"><span>Alarma de cuotas</span>' + sel('enabled', [['true', 'Activada'], ['false', 'Apagada']], st.enabled) + '</label>' +
      '<label class="field"><span>Primer aviso</span><input class="input" type="time" data-cqc="t1" value="' + esc(T[0] || '09:30') + '"></label>' +
      '<label class="field"><span>Segundo aviso</span><input class="input" type="time" data-cqc="t2" value="' + esc(T[1] || '') + '"></label>' +
      '<label class="field"><span>Aviso previo</span>' + sel('notice_days', [[0, 'Sin aviso previo'], [1, '1 día antes'], [2, '2 días antes'], [3, '3 días antes']], st.notice_days) + '</label>' +
      '<label class="field"><span>Correo a Administración</span>' + sel('mail_day', [[3, 'Día 3 de atraso'], [5, 'Día 5 de atraso'], [7, 'Día 7 de atraso'], [10, 'Día 10 de atraso'], [15, 'Día 15 de atraso']], st.mail_day) + '</label>' +
      '<label class="field"><span>Días que suena</span>' + sel('ring_sunday', [['false', 'Lunes a sábado'], ['true', 'Todos los días']], st.ring_sunday) + '</label>' +
      '<label class="field"><span>Prórroga máxima</span>' + sel('max_prorroga_days', [[3, '3 días'], [7, '7 días'], [15, '15 días']], st.max_prorroga_days) + '</label>' +
      '<label class="field"><span>Prórrogas por cuota</span>' + sel('max_prorrogas', [[0, 'Sin prórrogas'], [1, '1'], [2, '2'], [3, '3']], st.max_prorrogas) + '</label>' +
      '<label class="field"><span>Saldo comprobante</span>' + sel('sc_autoclose', [['true', 'Cierra sola la cuota saldada'], ['false', 'Solo con recibo']], st.sc_autoclose) + '</label>' +
    '</div><div class="note">Si una cuota vence un día que no suena, suena el siguiente día hábil en el primer horario. La cuota que la última carga completa del Saldo comprobante muestra saldada (pedido → factura → mismo CUIT) se cierra sola y no suena.</div>' +
    '<div class="cq-acc end"><button type="button" class="btn primary" data-cqc-save>Guardar configuración</button></div></details></section>';
}
function wireConfig(ctx, box, S, again) {
  box.querySelector('details').ontoggle = e => { S.cfgOpen = e.target.open; };
  box.querySelector('[data-cqc-save]').onclick = async () => {
    const v = k => box.querySelector('[data-cqc="' + k + '"]').value;
    const p = { enabled: v('enabled') === 'true', ring_times: [v('t1'), v('t2')].filter(Boolean), notice_days: +v('notice_days'), mail_day: +v('mail_day'), ring_sunday: v('ring_sunday') === 'true',
      max_prorroga_days: +v('max_prorroga_days'), max_prorrogas: +v('max_prorrogas'), sc_autoclose: v('sc_autoclose') === 'true' };
    try { await ctx.api.comCuotaSetSettings(p); ctx.toast('Configuración de cuotas guardada.'); S.cfgOpen = true; again(); } catch (e) { ctx.toast(errMsg(e), true); }
  };
}

// ======================================================= COMPORTAMIENTO DE PAGO =======================================================
export async function vPagos(m, ctx) {
  const { api } = ctx, S = ctx.state.pagos = ctx.state.pagos || { dias: 180, cli: null };
  const today = arToday(), from = addD(today, -S.dias);
  m.innerHTML = '<p class="micro">Cargando informe…</p>';
  const r = await api.comCuotaReport(from, today, null); if (ctx.dead()) return;
  const t = r.totales || {}, pct = (a, b) => b ? Math.round(a / b * 100) + ' %' : '—';
  const perfil = x => x.cuotas && x.a_termino / x.cuotas >= 0.85 && !x.pendientes ? ['approved', 'Puntual'] : x.prorrogas && x.prorrogas_cumplidas / x.prorrogas < 0.6 ? ['rejected', 'No cumple prórrogas']
    : (x.atraso_promedio || 0) > 3 || x.pendientes ? ['pending', 'Se atrasa'] : ['changed', 'Atrasos cortos'];
  const C = r.clientes || [];
  m.innerHTML = '<div class="heading"><div><div class="eyebrow">Informes</div><h1>Comportamiento de pago</h1><p class="lead">Cuándo paga realmente cada cliente: a término, con atraso o con prórroga. Se arma solo con los vencimientos, las prórrogas y los recibos de «Cuotas a cobrar», sin cargar nada más.</p></div></div>' +
    '<div class="cq-chips">' + [[30, 'Últimos 30 días'], [180, 'Últimos 6 meses'], [365, 'Último año']].map(([d, l]) => '<button type="button" class="chip' + (S.dias === d ? ' active' : '') + '" data-pg-d="' + d + '">' + l + '</button>').join('') +
      '<span class="cq-sp"></span><button type="button" class="btn outline" data-pg-csv' + (C.length ? '' : ' disabled') + '>⬇ Descargar para Excel</button></div>' +
    '<div class="cq-kpis"><div class="kpi"><span class="label">Cuotas vencidas en el período</span><div class="kpi-value">' + (t.cuotas || 0) + '</div><span class="micro">' + pesos(t.importe) + '</span></div>' +
      '<div class="kpi"><span class="label">Pagadas a término</span><div class="kpi-value">' + pct(t.a_termino || 0, t.cuotas) + '</div><span class="micro">' + (t.a_termino || 0) + ' de ' + (t.cuotas || 0) + ' · el día del vencimiento o antes</span></div>' +
      '<div class="kpi"><span class="label">Atraso promedio</span><div class="kpi-value">' + (t.atraso_promedio != null ? String(t.atraso_promedio).replace('.', ',') + ' días' : '—') + '</div><span class="micro">de las pagadas con atraso</span></div>' +
      '<div class="kpi"><span class="label">Prórrogas cumplidas</span><div class="kpi-value">' + pct(t.prorrogas_cumplidas || 0, t.prorrogas) + '</div><span class="micro">' + (t.prorrogas_cumplidas || 0) + ' de ' + (t.prorrogas || 0) + ' · pagó en la fecha prometida</span></div></div>' +
    '<section class="card"><div class="sectionhead"><h2>Por cliente</h2><span class="micro">' + (C.length ? 'Tocá un cliente para ver su historial' : '') + '</span></div>' +
      (C.length ? '<div class="tablewrap"><table class="az-tbl cq-tbl"><thead><tr><th>Cliente</th><th>Cuotas</th><th>A término</th><th>Atraso prom.</th><th>Prórrogas</th><th>Cumplidas</th><th>Pendientes</th><th>Último pago</th><th>Perfil</th></tr></thead><tbody>' +
        C.map(x => { const p = perfil(x), pc = x.cuotas ? Math.round(x.a_termino / x.cuotas * 100) : 0; return '<tr data-pg-cli="' + esc(x.client_id) + '"' + (S.cli === x.client_id ? ' class="sel"' : '') + '><td><b>' + esc(x.cliente) + '</b></td><td>' + x.cuotas + '</td>' +
          '<td><span class="cq-bar"><i style="width:' + pc + '%"></i></span> ' + pc + ' %</td><td>' + (x.atraso_promedio != null ? String(x.atraso_promedio).replace('.', ',') + ' días' : '—') + '</td><td>' + (x.prorrogas || '—') + '</td><td>' + (x.prorrogas ? x.prorrogas_cumplidas + ' de ' + x.prorrogas : '—') + '</td>' +
          '<td>' + (x.pendientes ? x.pendientes + ' · ' + pesos(x.importe_pendiente) : '—') + '</td><td>' + (x.ultimo_pago ? esc(dmy(x.ultimo_pago)) : '—') + '</td><td><span class="pill ' + p[0] + '">' + p[1] + '</span></td></tr>'; }).join('') + '</tbody></table></div>'
        : '<div class="cq-empty">Todavía no hay cuotas vencidas en el período.</div>') + '</section><section class="card" data-pg-det hidden></section>';
  m.querySelectorAll('[data-pg-d]').forEach(b => b.onclick = () => { S.dias = +b.dataset.pgD; vPagos(m, ctx).catch(ctx.fail); });
  const det = async id => { S.cli = id; m.querySelectorAll('[data-pg-cli]').forEach(tr => tr.classList.toggle('sel', tr.dataset.pgCli === id)); const box = m.querySelector('[data-pg-det]');
    const x = C.find(z => z.client_id === id); if (!x) return; box.hidden = false; box.innerHTML = '<p class="micro">Cargando historial…</p>';
    try { const d = await api.comCuotaReport(from, today, id); if (ctx.dead()) return; const p = perfil(x), mx = Math.max(1, ...(x.atrasos || [0]));
      box.innerHTML = '<div class="sectionhead"><h2>' + esc(x.cliente) + '</h2><span class="pill ' + p[0] + '">' + p[1] + '</span></div><div class="cq-detgrid"><div><span class="label">Días de atraso por cuota (de la más vieja a la más nueva)</span><div class="cq-hist-bars">' +
        (x.atrasos || []).map(v => '<i title="' + v + ' días" style="height:' + Math.max(4, v / mx * 46) + 'px;background:' + (v === 0 ? 'var(--az-ok)' : v <= 3 ? 'var(--az-pend)' : 'var(--az-no)') + '"></i>').join('') + '</div>' +
        '<p class="micro">Verde: pagó el día del vencimiento o antes. Amarillo: hasta 3 días de atraso. Rojo: más de 3.</p></div><div><span class="label">Últimos movimientos</span><div class="tablewrap"><table class="az-tbl"><thead><tr><th>Fecha</th><th>Movimiento</th><th>Detalle</th></tr></thead><tbody>' +
        (d.movimientos || []).slice(0, 25).map(e => '<tr><td>' + esc(hhmm(e.at)) + '</td><td><b>' + esc(EVL[e.kind] || e.kind) + '</b></td><td>' + esc(e.number + ' · cuota ' + e.cuota) + (e.detail && e.detail.motivo ? ' · «' + esc(e.detail.motivo) + '»' : '') + (e.detail && e.detail.hasta ? ' · hasta ' + esc(dmy(e.detail.hasta)) : '') +
          (e.detail && e.detail.importe && e.kind !== 'CREADA' ? ' · ' + pesos(e.detail.importe) : '') + (e.by ? ' · ' + esc(String(e.by).split(' — ')[0]) : '') + '</td></tr>').join('') + '</tbody></table></div></div></div>';
      box.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    catch (e) { box.innerHTML = '<div class="note warn">' + esc(errMsg(e)) + '</div>'; } };
  m.querySelectorAll('[data-pg-cli]').forEach(tr => tr.onclick = () => det(tr.dataset.pgCli));
  if (S.cli && C.some(z => z.client_id === S.cli)) det(S.cli);
  const csv = m.querySelector('[data-pg-csv]'); if (csv) csv.onclick = () => {
    const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"', n = v => v == null ? '' : String(v).replace('.', ',');
    const rows = [['Cliente', 'CUIT', 'Cuotas vencidas', 'A término', 'Atraso promedio (días)', 'Prórrogas', 'Prórrogas cumplidas', 'Pendientes', 'Importe pendiente', 'Último pago']]
      .concat(C.map(x => [x.cliente, x.cuit, x.cuotas, x.a_termino, n(x.atraso_promedio), x.prorrogas, x.prorrogas_cumplidas, x.pendientes, n(x.importe_pendiente), x.ultimo_pago ? dmy(x.ultimo_pago) : '']));
    const blob = new Blob(['﻿' + rows.map(r => r.map(q).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'comportamiento_de_pago_' + today + '.csv'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };
}

function fechasAjuste(a) {
  return a.vence_nuevo ? '<p>Vencimiento · ' + esc(dmy(a.vence_anterior)) + ' → <b>' + esc(dmy(a.vence_nuevo)) + '</b></p>' : '';
}

function ajusteModal(ctx, c, a, again, directo = false) {
  const decision = !!a;
  const host = modal(ctx, '<h2>' + (decision ? 'Revisar cambio de cuota' : 'Modificar importe o vencimiento') + '</h2>' +
    '<p><b>' + esc(decision ? a.cliente : c.client) + '</b> · ' + esc(decision ? a.numero : c.number) + ' · Cuota ' + (decision ? a.n : c.n) + '</p>' +
    '<p>Importe vigente <b>' + pesos(decision ? a.anterior : c.amount) + '</b> · Abonado ' + pesos(decision ? a.abonado : c.paid) + '</p>' +
    (decision ? fechasAjuste(a) + (a.espera_entrega ? '<p><b>Mercadería pendiente de entrega</b> · Pedido '+esc(a.pedido || 'sin referencia')+'. Al aprobar se pausan los avisos y se consulta la facturación cada 48 horas.</p><p>' : '<p>Factura <b>' + esc(a.factura) + '</b> · ') + 'Solicitó ' + esc(a.nombre) + '</p><p>' + (Number(a.anterior) === Number(a.nuevo) ? 'Importe sin cambios' : 'Nuevo importe') + ' <b>' + pesos(a.nuevo) + '</b> · Quedaría pendiente ' + pesos(a.nuevo-a.abonado) + '</p><label class="field"><span>Motivo (obligatorio para rechazar)</span><textarea class="input" maxlength="500" data-reason></textarea></label>'
      : '<label style="display:flex;gap:8px;align-items:center;margin:12px 0"><input type="checkbox" data-wait> <b>Mercadería pendiente de entrega</b></label><p hidden data-wait-info>Al aprobar, se pausan los avisos de esta cuota. Se verificará la facturación cada 48 horas. El importe y el vencimiento se conservan.</p><fieldset data-fields style="border:0;padding:0;margin:0;min-width:0"><label class="field"><span>Número de factura</span><input class="input" data-inv maxlength="64" placeholder="0020-00002503"></label><label class="field"><span>Nuevo importe en pesos (opcional)</span><input class="input" inputmode="decimal" data-new></label><p class="micro" data-preview></p><label class="field"><span>Nuevo vencimiento · vigente ' + esc(dmy(c.due)) + '</span><input type="date" class="input" data-due value="' + esc(c.due) + '" max="9999-12-31"></label><p class="micro">Podés cambiar la fecha, reducir el importe o hacer ambos cambios juntos.</p></fieldset><p>' + (directo ? 'Como Administrador General, vas a aprobar y aplicar el cambio al confirmar. El cobro se registra por separado.' : 'La cuota sigue vigente sin cambios hasta que Administración apruebe la solicitud.') + '</p>') +
    '<p class="cq-warn" role="alert" data-msg></p><div class="cq-acc"><button class="btn outline" data-cancel>Cancelar</button>' +
    (decision ? '<button class="btn outline" data-do="RECHAZAR">Rechazar</button><button class="btn success" data-do="APROBAR">Aprobar cambio</button>' :
    '<button class="btn success" data-do="SOLICITAR">' + (directo ? 'Aprobar y aplicar' : 'Enviar a Administración') + '</button>') + '</div>');
  const find = k => host.querySelector(k), msg = t => { find('[data-msg]').textContent = t; };
  find('[data-cancel]').onclick = () => { host.innerHTML = ''; };
  if (!decision) find('[data-wait]').onchange = ev => {
    const on = ev.target.checked;
    find('[data-fields]').disabled = on;
    find('[data-fields]').style.opacity = on ? '0.45' : '1';
    find('[data-wait-info]').hidden = !on;
    msg('');
  };
  if (!decision) find('[data-new]').oninput = ev => {
    if (!ev.target.value.trim()) { find('[data-preview]').textContent = ''; return; }
    const v = importeCuota(ev.target.value);
    find('[data-preview]').textContent = v > c.paid && v < c.amount ? 'Saldo si se aprueba · ' + pesos(v-c.paid) : 'Debe superar lo abonado y ser menor al importe vigente.';
  };
  host.querySelectorAll('[data-do]').forEach(b => b.onclick = async () => {
    const p = {p_id:decision ? a.id : c.id,p_accion:b.dataset.do};
    if (decision) {
      p.p_motivo = find('[data-reason]').value.trim();
      if (!p.p_motivo && p.p_accion === 'RECHAZAR') return msg('Indicá el motivo del rechazo.');
      if(a.espera_entrega) p.p_accion += '_ENTREGA';
    } else if (find('[data-wait]').checked) {
      p.p_version = c.version; p.p_accion = 'SOLICITAR_ENTREGA';
    } else {
      p.p_version = c.version; p.p_factura = find('[data-inv]').value.trim(); const raw = find('[data-new]').value.trim();
      const date = find('[data-due]').value;
      if (!date || !find('[data-due]').checkValidity()) return msg('Revisá el vencimiento.');
      if (date !== c.due) p.p_vencimiento = date;
      if (!raw && !p.p_vencimiento) return msg('Cambiá el vencimiento o ingresá un nuevo importe.');
      p.p_importe = raw ? importeCuota(raw) : null;
      if (!/[1-9]/.test(p.p_factura)) return msg('Ingresá el número de factura.');
      if (raw && !(p.p_importe > c.paid && p.p_importe < c.amount)) return msg('Revisá el nuevo importe de la cuota.');
    }
    host.querySelectorAll('button').forEach(x => x.disabled = true);
    try {
      if (decision && a.vence_nuevo) p.p_vencimiento = a.vence_nuevo;
      const payload = p.p_vencimiento ? {p_version:null,p_factura:null,p_importe:null,p_motivo:null,...p} : p;
      const r = await ctx.api.comCuotaAjustar(payload);
      host.innerHTML = ''; ctx.toast(r.estado === 'APROBADO' ? 'Cambio aprobado y aplicado a la cuota.' : decision ? 'Cambio de cuota · ' + r.estado : 'Solicitud enviada a Administración.'); again();
    } catch(e) { msg(errMsg(e)); host.querySelectorAll('button').forEach(x => x.disabled = false); }
  });
}

// Baja del plan completo. Las cuotas siguen activas hasta la confirmación final.
function bajasFinanciacion(m,ctx,lista,cuotas,again){
  if (!ctx.api.comFinBaja) return;
  const pending=(lista||[]).filter(b=>['MAXI','ADMIN'].includes(b.estado));
  const history=(lista||[]).filter(b=>b.resuelto);
  const stage={MAXI:'Pendiente de Maxi',ADMIN:'Pendiente de Administración',CANCELADA:'Financiación dada de baja',RECHAZADA:'Baja rechazada'};
  const summary=b=>'<h3>'+esc(b.cliente)+' · '+esc(b.numero)+'</h3><p class="micro">Pedido o comprobante · '+esc(b.pedido||'Sin referencia')+'</p>'+
    '<p><b>'+esc(stage[b.estado])+'</b> · '+esc(b.nombre)+' · '+hhmm(b.fecha)+'</p>'+
    '<p style="overflow-wrap:anywhere"><b>Motivo de Comercial</b> · '+esc(b.motivo)+'</p>'+
    (b.revisado?'<p>Aprobada por Maxi · '+hhmm(b.revisado)+' '+esc(b.comentario)+'</p>':'')+
    (b.resuelto?'<p>'+esc(b.quien)+' · '+hhmm(b.resuelto)+' '+esc(b.nota)+'</p>':'')+
    '<p>'+b.resumen.cobradas+' cobradas · '+b.resumen.pendientes+' pendientes · Saldo '+pesos(b.resumen.saldo)+'</p>';
  const card=b=>'<article class="cq-card" style="overflow-wrap:anywhere" data-baja-id="'+esc(b.solicitud)+'">'+summary(b)+
    (b.puede?'<button type="button" class="btn primary" data-baja-review="'+esc(b.id)+'">Revisar solicitud</button>':'')+'</article>';
  const panel=document.createElement('section');
  panel.innerHTML=lista===null?'<p class="cq-warn">No se pudieron consultar las bajas. Volvé a abrir Cuotas a cobrar.</p>':
    (pending.length?'<h2>Bajas de financiación ('+pending.length+')</h2>'+pending.map(card).join(''):'')+
    (history.length?'<details><summary>Bajas resueltas · últimos 30 días</summary>'+history.map(card).join('')+'</details>':'');
  m.firstElementChild.after(panel);
  panel.querySelectorAll('[data-baja-review]').forEach(btn=>btn.onclick=()=>open(null,pending.find(b=>b.id===btn.dataset.bajaReview)));
  const focus=ctx.state.bajaAviso;ctx.state.bajaAviso=null;
  if(focus){
    const el=[...panel.querySelectorAll('[data-baja-id]')].find(n=>n.dataset.bajaId===focus);
    if(el){if(el.closest('details'))el.closest('details').open=true;el.scrollIntoView({block:'center'});el.style.border='2px solid #008997';}
  }
  if(!lista)return;
  m.querySelectorAll('[data-cq-rec]').forEach(el=>{
    const c=cuotas.find(i=>i.id===el.dataset.cqRec);
    if(!c?.mine||!c.can_act||c.status!=='PENDIENTE'||ctx.me.id==='bcec8c65-d813-468f-ba8f-6f76076806bd')return;
    const existing=pending.find(b=>b.solicitud===c.request_id);
    const btn=document.createElement('button');btn.type='button';btn.className='btn danger';
    btn.textContent=existing?'Baja · '+stage[existing.estado]:'Cancelar financiación';
    btn.disabled=!!existing;btn.onclick=()=>open(c,null);el.parentElement.appendChild(btn);
  });
  function open(c,b){
    const final=b?.estado==='ADMIN',planes=final?b.resumen.planes:[];
    const host=modal(ctx,'<form data-baja-form style="overflow-wrap:anywhere"><h2>'+(c?'Cancelar financiación':'Revisar baja de financiación')+'</h2>'+
      (c?'<p><b>'+esc(c.client)+' · '+esc(c.number)+'</b></p><div class="note warn">La solicitud incluye toda la financiación. Las cuotas seguirán vigentes hasta que Maxi apruebe y Administración confirme.</div>':
        summary(b)+'<div class="note warn">'+(final?'La baja retira las cuotas pendientes. Conserva los cobros y no condona la deuda. Se enviará el motivo al solicitante, Maxi y Administración General.':'Al aprobar, el pedido pasa a Administración. La financiación seguirá vigente.')+'</div>')+
      (final?'<h3>Comprobantes de financiación propia</h3>'+(planes.length?'<p>Revisá las referencias vinculadas. Marcá solo los planes de esta operación.</p>'+planes.map(x=>'<label class="field"><span><input type="checkbox" data-plan value="'+esc(x.id)+'" '+(x.vinculado?'checked disabled':'')+'> '+esc(x.doc)+' · '+pesos(x.saldo)+(x.vinculado?' · Vinculado':'')+'</span></label>').join(''):'<p>No hay planes activos identificados para este documento. Verificá el saldo en cuenta corriente.</p>')+
      '<label class="field"><span><input type="checkbox" data-check> Verifiqué los comprobantes y el saldo a dar de baja.</span></label>':'')+
      (c?'<label class="field"><span>Motivo obligatorio</span><select class="input" required><option value="">Elegí un motivo</option><option>Error en la financiación</option><option>Cambio de condición de pago</option><option>Operación anulada</option><option>Otro</option></select></label>':'')+
      '<label class="field"><span>'+(c?'Observación (obligatoria si elegís Otro)':'Observación (obligatoria para rechazar)')+'</span><textarea class="input" rows="3" maxlength="450"></textarea></label><p data-error role="alert"></p><div class="cq-acc"><button type="button" class="btn outline" data-close-b>Volver</button>'+
      (b?'<button type="button" class="btn outline" data-no>Rechazar solicitud</button>':'')+
      '<button type="submit" class="btn '+(final?'danger':'primary')+'">'+(c?'Enviar a Maxi':final?'Confirmar baja':'Aprobar y enviar a Administración')+'</button></div></form>');
    const form=host.querySelector('form'), find=s=>form.querySelector(s);
    find('[data-close-b]').onclick=()=>host.innerHTML='';
    if(b)find('[data-no]').onclick=()=>send(true);
    form.onsubmit=e=>{e.preventDefault();send(false)};
    let busy=false;
    async function send(no){
      if(busy)return;
      const fail=t=>find('[data-error]').textContent=t;
      const note=find('textarea').value.trim(),why=find('select')?.value;
      if((no||why==='Otro')&&!note)return fail('Escribí el motivo para continuar.');
      if(final&&!no&&!find('[data-check]').checked)return fail('Confirmá la revisión del saldo y los comprobantes.');
      const action=no?'RECHAZAR':c?'SOLICITAR':final?'CONFIRMAR':'APROBAR';
      if(final&&!no&&!confirm('¿Dar de baja la financiación completa '+b.numero+' y notificar por correo?'))return;
      busy=true;form.querySelectorAll('button').forEach(x=>x.disabled=true);
      try{
        await ctx.api.comFinBaja({p_solicitud:c?c.request_id:b.solicitud,p_accion:action,p_motivo:[why,note].filter(Boolean).join(' · '),p_baja:b?.id||null,p_resumen:b?.resumen||null,p_planes:[...form.querySelectorAll('[data-plan]:checked')].map(x=>x.value)});
        if(host.contains(form))host.innerHTML='';
        ctx.toast(no?'Solicitud rechazada.':c?'Solicitud enviada a Maxi.':final?'Financiación dada de baja. Correos en cola.':'Aprobada por Maxi. Administración recibió el aviso.');
        if(!ctx.dead())again();
      }catch(e){busy=false;fail(errMsg(e));form.querySelectorAll('button').forEach(x=>x.disabled=false);}
    }
  }
}
