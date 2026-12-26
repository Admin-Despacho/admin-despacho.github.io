import { usdLabel } from './com-usd.js';
// AUTORIZACIONES COMERCIALES · detalle, seguimiento y trazabilidad con el DISEÑO APROBADO (OK_DESPACHO_PROPUESTA_AUTORIZACIONES.html).
// Solo PRESENTACIÓN: no calcula ni modifica condiciones, cuotas, vencimientos ni permisos. Muestra exclusivamente lo que el servidor devuelve
// (estado, línea de tiempo registrada, calendario GUARDADO). Clases propias «az-…» para no chocar con las globales de la app (.card b, .step).
import { FREQ, dmyFull } from './com-schedule.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TZ = 'America/Argentina/Mendoza';
// formato monetario argentino; conserva los decimales SOLO cuando existen (625.000 · 625.000,50)
export const moneyAR = n => {
  if (n == null || n === '' || !Number.isFinite(Number(n))) return '—';
  const v = Number(n), cents = Math.round(Math.abs(v) * 100) % 100 !== 0;
  return '$ ' + v.toLocaleString('es-AR', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 });
};
const dmy = s => { if (!s) return '—'; const [y, m, d] = String(s).slice(0, 10).split('-'); return d && m && y ? d + '/' + m + '/' + y : '—'; };
const ts = s => { const t = Date.parse(s || ''); return Number.isFinite(t) ? t : null; };
// fecha y hora ARGENTINAS de un instante del servidor
export const fecha = s => { const t = ts(s); return t == null ? '—' : new Intl.DateTimeFormat('es-AR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' }).format(t); };
export const hora = s => { const t = ts(s); return t == null ? '—' : new Intl.DateTimeFormat('es-AR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t); };
export const fechaHora = s => ts(s) == null ? '—' : fecha(s) + ' · ' + hora(s);

// ---------- estados: color + TEXTO + ICONO (nunca solo color) ----------
export const STATE = {
  PENDIENTE: { cls: 'pending', label: 'Pendiente de aprobación', icon: '◷' },
  APROBADA: { cls: 'approved', label: 'Aprobada', icon: '✓' },
  APROBADA_MOD: { cls: 'changed', label: 'Aprobada con modificaciones', icon: '✓' },
  DEVUELTA: { cls: 'returned', label: 'Devuelta a Comercial', icon: '↩' },
  RECHAZADA: { cls: 'rejected', label: 'Rechazada', icon: '✕' },
  CANCELADA: { cls: 'neutral', label: 'Retirada por Comercial', icon: '⊘' },
  // 15/12 · revisión comercial previa a Administración
  REVISION: { cls: 'pending', label: 'Pendiente de revisión comercial', icon: '◷' },
  DEVUELTA_REVISION: { cls: 'returned', label: 'Modificaciones solicitadas', icon: '↩' },
  PENDIENTE_REVISADA: { cls: 'pending', label: 'Revisada · pendiente de Administración', icon: '◷' },
  APROBADA_EXCEPCION: { cls: 'approved', label: 'Aprobada por excepción de Gerencia', icon: '✓' }   // 23/12: excepción de Gerencia
};
const stOf = s => STATE[s] || { cls: 'neutral', label: String(s || '—'), icon: '•' };
// estado a mostrar: con la revisión comercial, «pendiente» distingue si ya pasó por la revisión (aprobada por el revisor)
export const stateKey = r => !r || typeof r !== 'object' ? r : r.status === 'PENDIENTE' && r.review && r.review.state === 'APROBADA' ? 'PENDIENTE_REVISADA'
  : r.status === 'APROBADA' && r.decided_as === 'GERENCIA_EXCEPCION' ? 'APROBADA_EXCEPCION' : r.status;
export const pill = v => { const s = stateKey(v), x = stOf(s); return '<span class="pill ' + x.cls + '" data-estado="' + esc(s) + '"><i class="az-ico" aria-hidden="true">' + x.icon + '</i>' + esc(x.label) + '</span>'; };

export const EV = { ENVIADA: 'Solicitud enviada a Administración', PENDIENTE: 'Pendiente de aprobación', APROBADA: 'Solicitud aprobada', APROBADA_CON_MODIFICACIONES: 'Aprobada con modificaciones',
  RECHAZADA: 'Solicitud rechazada', DEVUELTA_CON_MODIFICACIONES: 'Devuelta con modificaciones (no es aprobación)', CAMBIOS_ACEPTADOS_REENVIADA: 'Comercial aceptó los cambios y reenvió', RETIRADA_POR_COMERCIAL: 'Retirada por Comercial',
  REVISION_PENDIENTE: 'Pendiente de revisión comercial', REVISION_APROBADA: 'Revisión comercial aprobada · enviada a Administración', REVISION_DEVUELTA: 'Revisión comercial: modificaciones solicitadas',
  REVISION_REENVIADA: 'Comercial corrigió y reenvió a revisión', REVISION_RECHAZADA: 'Rechazada en la revisión comercial', REVISION_INTERVENIDA: 'Administración intervino la revisión comercial',
  REVISION_OMITIDA: 'Revisión comercial omitida · pasa a Administración', REVISION_NO_APLICA: 'Sin revisión comercial · pasa directo a Administración', REVISION_REASIGNADA: 'Revisión comercial reasignada',
  REVISION_CORREGIDA: 'Comercial corrigió la solicitud', REVISION_DEVUELTA_CONVERTIDA: 'Devolución pasada al circuito anterior', ASIGNADA_POR_HORARIO: "Asignada al reemplazo por horario", DEVUELTA_AL_TITULAR: "Volvió al titular al ingresar",
  CUOTA_PRORROGA: 'Cuota · prórroga informada por el comercial', CUOTA_COBRADA: 'Cuota cobrada · recibo cargado', CUOTA_PAGO_PARCIAL: 'Cuota · pago parcial con recibo',
  CUOTA_ATRASADA: 'Cuota sin cobrar · aviso por correo a Administración',
  TITULAR_REASIGNADA:'Titularidad reasignada', BAJA_FIN_MAXI:'Baja solicitada a Maxi', BAJA_FIN_ADMIN:'Baja aprobada por Maxi', BAJA_FIN_CANCELADA:'Baja confirmada por Administración', BAJA_FIN_RECHAZADA:'Baja rechazada', EXCEPCION_ADMIN: 'Excepción solicitada a Administración', EXCEPCION_SOLICITADA: 'WhatsApp preparado para Gerencia', APROBADA_EXCEPCION_GERENCIA: 'Aprobada por excepción de Gerencia', EXCEPCION_RECHAZADA_GERENCIA: 'Excepción rechazada por Gerencia' };   // 23/12   // 16/12: cuotas a cobrar
// con la revisión comercial, «Solicitud enviada» ya no va directo a Administración
const evLabel = (r, k) => k === 'ENVIADA' && r && r.review && !/^NO_APLICA/.test(r.review.state || '') ? 'Solicitud enviada a revisión comercial' : (EV[k] || k);
const RESOLVING = ['APROBADA', 'APROBADA_CON_MODIFICACIONES', 'RECHAZADA', 'DEVUELTA_CON_MODIFICACIONES', 'RETIRADA_POR_COMERCIAL', 'REVISION_RECHAZADA', 'REVISION_DEVUELTA'];
const EV_TONE = { APROBADA: 'ok', APROBADA_CON_MODIFICACIONES: 'changed', RECHAZADA: 'no', DEVUELTA_CON_MODIFICACIONES: 'returned', RETIRADA_POR_COMERCIAL: 'neutral',
  REVISION_APROBADA: 'ok', REVISION_RECHAZADA: 'no', REVISION_DEVUELTA: 'returned', EXCEPCION_SOLICITADA: 'returned', APROBADA_EXCEPCION_GERENCIA: 'ok', EXCEPCION_RECHAZADA_GERENCIA: 'no' };
const EV_ICON = { ok: '✓', changed: '✓', no: '✕', returned: '↩', neutral: '⊘', done: '✓', current: '◉', future: '○' };

// «Nombre — Rol» tal como lo registra el servidor (_com_label). Sin rol registrado se usa el PAPEL que exige la acción (nunca un nombre inventado).
export const person = s => { const [n, ...r] = String(s || '').split(' — '); return { name: n.trim() || null, role: r.join(' — ').trim() || null }; };
const FUNC_ROLE = { ENVIADA: 'Comercial', CAMBIOS_ACEPTADOS_REENVIADA: 'Comercial', RETIRADA_POR_COMERCIAL: 'Comercial', APROBADA: 'Responsable de aprobación',
  APROBADA_CON_MODIFICACIONES: 'Responsable de aprobación', RECHAZADA: 'Responsable de aprobación', DEVUELTA_CON_MODIFICACIONES: 'Responsable de aprobación', PENDIENTE: 'Responsable de aprobación asignado',
  REVISION_APROBADA: 'Revisión comercial', REVISION_DEVUELTA: 'Revisión comercial', REVISION_RECHAZADA: 'Revisión comercial', REVISION_REENVIADA: 'Comercial', REVISION_INTERVENIDA: 'Administración', EXCEPCION_ADMIN: 'Comercial', EXCEPCION_SOLICITADA: 'Administración', APROBADA_EXCEPCION_GERENCIA: 'Gerencia', EXCEPCION_RECHAZADA_GERENCIA: 'Gerencia' };

// ---------- tiempos de espera (datos REALES de la línea de tiempo) ----------
// instante del ÚLTIMO ingreso a «pendiente de aprobación» (no se reinicia al recargar, navegar, cambiar de dispositivo ni de sesión)
export function pendingSince(r) {
  const tl = (r && r.timeline) || [];
  for (let i = tl.length - 1; i >= 0; i--) if (tl[i].kind === 'PENDIENTE' && ts(tl[i].at) != null) return tl[i].at;
  for (let i = tl.length - 1; i >= 0; i--) if (['ENVIADA', 'CAMBIOS_ACEPTADOS_REENVIADA'].includes(tl[i].kind) && ts(tl[i].at) != null) return tl[i].at;
  return r && r.status === 'PENDIENTE' && ts(r.created_at) != null ? r.created_at : null;
}
// tiempo TOTAL que permaneció pendiente la última vez (solo si la historia registra entrada y salida)
export function pendingSpan(r) {
  const tl = (r && r.timeline) || []; let i = -1;
  for (let k = tl.length - 1; k >= 0; k--) if (tl[k].kind === 'PENDIENTE') { i = k; break; }
  if (i < 0 || ts(tl[i].at) == null) return null;
  const end = tl.slice(i + 1).find(e => RESOLVING.includes(e.kind) && ts(e.at) != null);
  return end ? { since: tl[i].at, until: end.at, ms: Math.max(0, ts(end.at) - ts(tl[i].at)) } : null;
}
const p2 = n => String(n).padStart(2, '0');
// 00 min 35 seg · 07 min 24 seg · 01 h 15 min · 2 d 03 h 10 min
export function fmtElapsed(ms) {
  const s = Math.max(0, Math.floor((Number(ms) || 0) / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
  if (d) return d + ' d ' + p2(h) + ' h ' + p2(m) + ' min';
  if (h) return p2(h) + ' h ' + p2(m) + ' min';
  return p2(m) + ' min ' + p2(sec) + ' seg';
}
const lastEvent = r => { const tl = (r && r.timeline) || []; return tl.length ? tl[tl.length - 1] : null; };

// ---------- calendario como TABLA (cuota «n de k», vencimiento, importe, total) ----------
// sched: calendario GUARDADO (o la vista previa del formulario). mark: n.º de cuota que supera el límite (vista previa).
export function scheduleTable(sched, opts = {}) {
  const L = sched || [], k = Math.max(L.length, Number(opts.count) || 0); if (!L.length) return '<p class="micro">Sin calendario registrado.</p>';
  const total = opts.total != null ? Number(opts.total) : L.reduce((a, c) => a + (Number(c.amount) || 0), 0);
  const meta = [['Cuotas', k + ' cuota' + (k > 1 ? 's' : '')], opts.frequency && k > 1 ? ['Frecuencia', (FREQ[opts.frequency] || opts.frequency)] : null,
    opts.limit ? ['Fecha límite', dmy(opts.limit)] : null, ['Total', moneyAR(total)]].filter(Boolean);
  return '<div class="az-cal"' + (opts.attr ? ' ' + opts.attr : '') + '>' + (opts.meta === false ? '' : '<div class="az-calmeta">' + meta.map(([a, b]) => '<span><small>' + a + '</small><b>' + esc(b) + '</b></span>').join('') + '</div>') +
    '<div class="az-tblwrap"><table class="az-tbl"><thead><tr><th scope="col">Cuota</th><th scope="col">Vencimiento</th><th scope="col" class="num">Importe</th></tr></thead><tbody>' +
    L.map(c => { const over = mark(opts, c.n), b = opts.compare ? opts.compare.find(x => Number(x.n) === Number(c.n)) : undefined;
      const newRow = opts.compare && !b, dd = opts.compare && b && String(b.due) !== String(c.due), da = opts.compare && b && !sameNum(b.amount, c.amount);
      return '<tr data-cal-row="' + esc(c.n) + '"' + (over ? ' data-cal-excede class="az-over"' : newRow ? ' class="az-rowadd" data-cal-mod="NUEVA"' : '') + '><td class="az-n">' + esc(c.n) + ' de ' + k + (newRow ? ' <b class="az-modtag">NUEVA</b>' : '') + '</td>' +
        '<td' + (dd ? ' class="az-mod" data-cal-mod="VENCIMIENTO"' : '') + '><span data-cal-due>' + dmy(c.due) + '</span>' + (dd ? '<small class="az-before">antes ' + dmy(b.due) + '</small>' : '') +
        (over ? ' <b class="az-overtag">SUPERA EL LÍMITE</b>' : '') + '</td><td class="num' + (da ? ' az-mod" data-cal-mod="IMPORTE' : '') + '">' + moneyAR(c.amount) + (da ? '<small class="az-before">antes ' + moneyAR(b.amount) + '</small>' : '') + '</td></tr>'; }).join('') +
    '</tbody><tfoot><tr><th scope="row">Total</th><td>' + k + ' cuota' + (k > 1 ? 's' : '') + '</td><td class="num">' + moneyAR(total) + '</td></tr></tfoot></table></div></div>';
}
const mark = (o, n) => o.mark != null && n === o.mark;
const sameNum = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(Number(a) - Number(b)) < 0.005);
// COMPARACIÓN solicitado ↔ autorizado/propuesto: detecta cambios aunque el TOTAL sea igual (cuotas, importes por cuota, vencimientos,
// frecuencia, fecha límite, emisor y cualquier otro dato registrado en las condiciones). Solo compara lo que el servidor envió.
const KNOWN = ['amount', 'installments', 'frequency', 'first_due', 'last_due', 'limit_date', 'schedule', 'days', 'due_date', 'issuer_is_client', 'issuer_name', 'issuer_cuit'];
const LBL = { amount: 'Importe total', installments: 'Cantidad de cuotas', frequency: 'Frecuencia', first_due: 'Primer vencimiento', last_due: 'Último vencimiento', limit_date: 'Fecha límite', due_date: 'Vencimiento del e-cheq', issuer: 'Emisor', issuer_cuit: 'CUIT del emisor' };
const fmtV = (k, v) => v == null || v === '' ? '—' : k === 'amount' ? moneyAR(v) : /due|date/.test(k) ? dmy(v) : k === 'frequency' ? (FREQ[v] || v) : String(v);
export function diffTerms(kind, o, t) {
  const ch = []; if (!o || !t) return ch;
  const add = (key, label, from, to) => ch.push({ key, label, from, to });
  if (!sameNum(o.amount, t.amount)) add('amount', LBL.amount, moneyAR(o.amount), moneyAR(t.amount));
  if (kind === 'ECHEQ') {
    if (String(o.due_date || '') !== String(t.due_date || '')) add('due_date', LBL.due_date, dmy(o.due_date), dmy(t.due_date));
    const iss = x => x.issuer_is_client || !x.issuer_name ? 'el mismo cliente' : x.issuer_name;
    if (iss(o) !== iss(t)) add('issuer', LBL.issuer, iss(o), iss(t));
    if (String(o.issuer_cuit || '') !== String(t.issuer_cuit || '')) add('issuer_cuit', LBL.issuer_cuit, o.issuer_cuit || '—', t.issuer_cuit || '—');
  } else {
    const so = o.schedule || [], sn = t.schedule || [], ko = o.installments != null ? Number(o.installments) : so.length, kn = t.installments != null ? Number(t.installments) : sn.length;
    if (ko !== kn) add('installments', LBL.installments, ko + ' cuota' + (ko === 1 ? '' : 's'), kn + ' cuota' + (kn === 1 ? '' : 's'));
    if ((ko > 1 || kn > 1) && (o.frequency || null) !== (t.frequency || null)) add('frequency', LBL.frequency, fmtV('frequency', o.frequency), fmtV('frequency', t.frequency));
    ['limit_date'].forEach(k => { if ((o[k] || t[k]) && String(o[k] || '') !== String(t[k] || '')) add(k, LBL[k], dmy(o[k]), dmy(t[k])); });
    const n = Math.max(so.length, sn.length);
    for (let i = 1; i <= n; i++) {
      const a = so.find(c => Number(c.n) === i), b = sn.find(c => Number(c.n) === i);
      if (!a) add('cuota', 'Cuota ' + i, 'no existía', dmy(b.due) + ' · ' + moneyAR(b.amount));
      else if (!b) add('cuota', 'Cuota ' + i, dmy(a.due) + ' · ' + moneyAR(a.amount), 'eliminada');
      else {
        if (String(a.due) !== String(b.due)) add('cuota_due', 'Vencimiento de la cuota ' + i, dmy(a.due), dmy(b.due));
        if (!sameNum(a.amount, b.amount)) add('cuota_amount', 'Importe de la cuota ' + i, moneyAR(a.amount), moneyAR(b.amount));
      }
    }
  }
  // cualquier otro dato registrado en las condiciones (sin interpretar su significado)
  [...new Set([...Object.keys(o), ...Object.keys(t)])].filter(k => !KNOWN.includes(k)).forEach(k => {
    const a = o[k], b = t[k]; if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) add('otro', 'Dato registrado «' + k + '»', a == null ? '—' : typeof a === 'object' ? JSON.stringify(a) : String(a), b == null ? '—' : typeof b === 'object' ? JSON.stringify(b) : String(b));
  });
  return ch;
}
function changesBox(r, o, t, ok) {
  const lbl = r.status === 'DEVUELTA' ? 'propuesto' : 'autorizado';
  if (!r.original_terms) return ok && r.status === 'APROBADA_MOD' ? '<div class="note az-note" data-cal-cambios="RESERVADO">Condiciones <b>modificadas</b> por el aprobador. Lo solicitado originalmente es información reservada para tu rol: se muestran solo las condiciones autorizadas.</div>' : '';
  const ch = diffTerms(r.kind, o, t);
  if (!ch.length) return '<div class="note good az-note" data-cal-cambios="0">' + (r.status === 'APROBADA_MOD' ? 'El servidor registró «aprobada con modificaciones», pero las condiciones guardadas coinciden con lo solicitado.' : 'Sin modificaciones: lo ' + lbl + ' coincide con lo solicitado.') + '</div>';
  return '<div class="az-changes" data-cal-cambios="' + ch.length + '"><b>Modificaciones respecto de lo solicitado (' + ch.length + ')</b><ul>' +
    ch.map(c => '<li data-cambio="' + esc(c.key) + '"><span>' + esc(c.label) + '</span><s>' + esc(c.from) + '</s><i aria-hidden="true">→</i><b>' + esc(c.to) + '</b><em class="az-sr"> (antes ' + esc(c.from) + ', ahora ' + esc(c.to) + ')</em></li>').join('') + '</ul></div>';
}
function echeqTable(t) {
  return '<div class="az-cal" data-cal-echeq><div class="az-tblwrap"><table class="az-tbl"><thead><tr><th scope="col">Instrumento</th><th scope="col">Vencimiento</th><th scope="col" class="num">Importe</th></tr></thead><tbody>' +
    '<tr><td>E-cheq' + (t.days != null ? ' · ' + esc(t.days) + ' días' : '') + '</td><td><span data-cal-due>' + dmy(t.due_date) + '</span></td><td class="num">' + moneyAR(t.amount) + '</td></tr></tbody></table></div>' +
    '<p class="az-mini">Emisor: <b>' + (t.issuer_is_client || !t.issuer_name ? 'el mismo cliente' : esc(t.issuer_name)) + '</b>' + (t.issuer_cuit ? ' · CUIT ' + esc(t.issuer_cuit) : '') + '</p></div>';
}

// ---------- bloque de estado (amarillo de espera con puntos animados y contador) ----------
export function statusBlock(r) {
  const x = stOf(r.status), last = lastEvent(r), who = person(r.assigned_approver), span = pendingSpan(r);
  const rev = r.review || null, enRev = r.status === 'REVISION';
  const since = r.status === 'PENDIENTE' ? pendingSince(r) : enRev ? (revSince(r) || r.created_at) : null;
  const decisionEv = [...(r.timeline || [])].reverse().find(e => RESOLVING.includes(e.kind));
  const head = {
    PENDIENTE: ['Esperando aprobación de Administración', rev && rev.state === 'APROBADA' ? 'Revisada por ' + (person(rev.reviewed_by).name || 'la revisión comercial') + '. Aún no está autorizada.' : 'Solicitud enviada correctamente. Aún no está autorizada.'],
    REVISION: ['Pendiente de revisión comercial', 'La revisa ' + (person(rev && rev.by).name || 'el responsable comercial') + ' antes de pasar a Administración. Aún no está autorizada.'],
    DEVUELTA_REVISION: ['Modificaciones solicitadas', 'La revisión comercial pidió cambios. Corregí la solicitud y reenviala (mismo número).'],
    APROBADA: ['Solicitud aprobada', 'La resolución administrativa fue registrada en el servidor.'],
    APROBADA_MOD: ['Aprobada con modificaciones', 'Se autorizaron condiciones DISTINTAS a las solicitadas. Revisá las condiciones autorizadas.'],
    RECHAZADA: ['Solicitud rechazada', 'La operación solicitada NO está autorizada.'],
    DEVUELTA: ['Devuelta a Comercial', 'NO es una aprobación: Comercial debe revisar la propuesta y reenviar o retirar.'],
    CANCELADA: ['Retirada por Comercial', 'La solicitud fue retirada y no está autorizada.'],
    APROBADA_EXCEPCION: ['Aprobada por excepción de Gerencia', 'Gerencia autorizó la operación después de la resolución de Administración (que se conserva en la trazabilidad).']
  }[stateKey(r) === 'APROBADA_EXCEPCION' ? 'APROBADA_EXCEPCION' : r.status] || [x.label, ''];
  const info = enRev ? [
    ['Autorización', requestNumber(r)], ['Estado actual', esc(x.label)], ['Revisión comercial', esc(person(rev && rev.by).name || '—') + '<em>Revisión comercial</em>'],
    ['Enviada', fechaHora(r.created_at)], ['Último cambio de estado', last ? fechaHora(last.at) : '—'],
    ['Tiempo en revisión', since ? '<span class="az-timer" role="timer" aria-live="off" data-wait-since="' + esc(since) + '">' + fmtElapsed(Date.now() - ts(since)) + '</span>' : 'Sin datos suficientes']
  ] : r.status === 'PENDIENTE' ? [
    ['Autorización', requestNumber(r)], ['Estado actual', esc(x.label)], ['Responsable asignado', esc(who.name || '—') + (who.role ? '<em>' + esc(who.role) + '</em>' : '')],
    ['Enviada', fechaHora(r.created_at)], ['Último cambio de estado', last ? fechaHora(last.at) : '—'],
    ['Tiempo de espera', since ? '<span class="az-timer" role="timer" aria-live="off" data-wait-since="' + esc(since) + '">' + fmtElapsed(Date.now() - ts(since)) + '</span>' : 'Sin datos suficientes']
  ] : [
    ['Autorización', requestNumber(r)], ['Estado actual', esc(x.label)],
    [{ DEVUELTA: 'Devolvió', CANCELADA: 'Retiró', DEVUELTA_REVISION: 'Pidió modificaciones' }[r.status] || 'Resolvió', esc(person((r.status === 'CANCELADA' ? null : r.decided_by) || (decisionEv && decisionEv.by) || (decisionEv && decisionEv.by)).name || '—') + (r.decided_as === 'SUPLENTE_ADMIN' ? '<em>Suplencia de ' + esc(who.name || '') + '</em>' : person(r.decided_by).role ? '<em>' + esc(person(r.decided_by).role) + '</em>' : '')],
    ['Fecha y hora', fechaHora(r.decided_at || (decisionEv && decisionEv.at) || (last && last.at))],
    ['Permaneció pendiente', span ? '<span data-wait-total>' + fmtElapsed(span.ms) + '</span>' : 'Sin datos suficientes']
  ];
  return '<div class="az-state ' + x.cls + '" data-az-state="' + esc(r.status) + '"' + (r.status === 'PENDIENTE' || enRev ? ' data-az-waiting' : '') + '>' +
    '<div class="az-stateline"><div class="az-stateicon" aria-hidden="true">' + x.icon + '</div><div class="az-statetext"><h3>' + esc(head[0]) +
    (r.status === 'PENDIENTE' || enRev ? '<span class="az-dots" aria-hidden="true" data-az-dots><i></i><i></i><i></i></span><span class="az-stale">Estado sin confirmar · sin conexión</span>' : '') + '</h3>' +
    '<p>' + esc(head[1]) + '</p></div></div>' +
    '<dl class="az-waitinfo">' + info.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl></div>';
}
// 15/12 · indicador compacto «Comercial → Revisión de … → Administración → Resultado»: quién la tiene y cuánto estuvo en cada etapa
const REV_OUT = ['REVISION_APROBADA', 'REVISION_DEVUELTA', 'REVISION_RECHAZADA', 'REVISION_INTERVENIDA', 'REVISION_OMITIDA'];
const ADM_OUT = ['APROBADA', 'APROBADA_CON_MODIFICACIONES', 'RECHAZADA', 'DEVUELTA_CON_MODIFICACIONES', 'RETIRADA_POR_COMERCIAL'];
export function revSince(r) { const tl = (r && r.timeline) || []; for (let i = tl.length - 1; i >= 0; i--) { if (REV_OUT.includes(tl[i].kind)) return null; if (['REVISION_PENDIENTE', 'REVISION_REENVIADA'].includes(tl[i].kind)) return tl[i].at; } return r && r.review ? r.review.since : null; }
// suma los tramos REALES registrados (una devolución y su corrección suman varias vueltas)
export function stageTimes(r) {
  const tl = r.timeline || [], out = { com: 0, rev: 0, adm: 0, cur: null, curSince: null }; let st = 'com', t0 = ts(r.created_at);
  for (const e of tl) { const t = ts(e.at); if (t == null) continue;
    if (st === 'rev' && REV_OUT.includes(e.kind)) { out.rev += t - t0; st = e.kind === 'REVISION_DEVUELTA' ? 'com' : e.kind === 'REVISION_RECHAZADA' ? 'fin' : 'adm'; t0 = t; continue; }
    if (st === 'com' && (e.kind === 'REVISION_PENDIENTE' || e.kind === 'REVISION_REENVIADA')) { out.com += t - t0; st = 'rev'; t0 = t; continue; }
    if (st === 'com' && e.kind === 'PENDIENTE') { st = 'adm'; t0 = t; continue; }
    if (st === 'adm' && ADM_OUT.includes(e.kind)) { out.adm += t - t0; st = e.kind === 'DEVUELTA_CON_MODIFICACIONES' ? 'com' : 'fin'; t0 = t; continue; }
    if (st === 'com' && e.kind === 'CAMBIOS_ACEPTADOS_REENVIADA') { out.com += t - t0; st = 'adm'; t0 = t; }
  }
  if (st !== 'fin') { out.cur = st; out.curSince = t0; }
  return out;
}
function reviewStepper(r) {
  const rv = r.review, x = stOf(stateKey(r)), T = stageTimes(r), who = person(rv.by).name || 'revisor comercial', omit = /^NO_APLICA|^OMITIDA/.test(rv.state || '');
  const fin = ['APROBADA', 'APROBADA_MOD', 'RECHAZADA', 'CANCELADA'].includes(r.status);
  const cell = (cls, icon, title, sub, k) => '<li class="az-step ' + cls + '"' + (cls === 'current' ? ' aria-current="step"' : '') + ' data-etapa="' + k + '"><b><i aria-hidden="true">' + icon + '</i> ' + title + '</b><small>' + sub + '</small></li>';
  const dur = (k, ms) => T.cur === k ? 'en curso · <span data-wait-since="' + esc(new Date(T.curSince).toISOString()) + '">' + fmtElapsed(Date.now() - T.curSince) + '</span>' : ms ? fmtElapsed(ms) : '—';
  const cCur = ['DEVUELTA_REVISION', 'DEVUELTA'].includes(r.status);
  const rCls = r.status === 'REVISION' ? 'current' : omit ? 'neutral' : rv.state === 'RECHAZADA' ? 'fail' : r.status === 'DEVUELTA_REVISION' ? 'returned' : 'done';
  const aCls = r.status === 'PENDIENTE' ? 'current' : T.adm || (fin && rv.state !== 'RECHAZADA') ? 'done' : '';
  const resCls = fin ? ({ approved: 'done', changed: 'changed', rejected: 'fail', neutral: 'neutral' }[x.cls] || 'done') : '';
  const icon = c => ({ current: '◉', fail: '✕', returned: '↩', neutral: '⊘', done: '✓' }[c] || '○');
  return '<ol class="az-steps az-steps4" aria-label="Avance de la solicitud" data-az-progreso>' +
    cell(cCur ? 'current' : 'done', cCur ? '◉' : '✓', 'Comercial', cCur ? 'Corrigiendo · ' + dur('com', T.com) : esc(person(r.requested_by).name || 'Enviada') + (T.com ? ' · ' + fmtElapsed(T.com) : ''), 'COMERCIAL') +
    cell(rCls, icon(rCls), 'Revisión de ' + esc(who), omit ? 'Omitida' : dur('rev', T.rev), 'REVISION') +
    cell(aCls, icon(aCls), 'Administración', aCls ? (r.status === 'PENDIENTE' ? esc(person(r.assigned_approver).name || '—') + ' · ' : '') + dur('adm', T.adm) : '—', 'ADMINISTRACION') +
    cell(resCls, fin ? x.icon : '○', 'Resultado', fin ? esc(x.label) : 'Sin decisión', 'RESULTADO') + '</ol>';
}
function stepper(r) {
  if (r.review && !(/^NO_APLICA/.test(r.review.state || ''))) return reviewStepper(r);
  const tl = r.timeline || [], first = tl.find(e => e.kind === 'ENVIADA'), pend = [...tl].reverse().find(e => e.kind === 'PENDIENTE'), dec = [...tl].reverse().find(e => RESOLVING.includes(e.kind));
  const pending = r.status === 'PENDIENTE', x = stOf(r.status), tone = { approved: 'done', changed: 'changed', rejected: 'fail', returned: 'returned', neutral: 'neutral' }[x.cls] || '';
  return '<ol class="az-steps" aria-label="Avance de la solicitud">' +
    '<li class="az-step done"><b><i aria-hidden="true">✓</i> 1. Enviada</b><small>' + (first ? fechaHora(first.at) : fechaHora(r.created_at)) + '</small></li>' +
    '<li class="az-step ' + (pending ? 'current' : 'done') + '"' + (pending ? ' aria-current="step"' : '') + '><b><i aria-hidden="true">' + (pending ? '◉' : '✓') + '</i> 2. Pendiente de evaluación</b><small>' + (pend ? fechaHora(pend.at) : '—') + '</small></li>' +
    '<li class="az-step ' + (pending ? '' : tone) + '"><b><i aria-hidden="true">' + (pending ? '○' : x.icon) + '</i> 3. ' + (pending ? 'Resolución pendiente' : esc(x.label)) + '</b><small>' + (pending ? 'Aún sin decisión registrada' : dec ? fechaHora(dec.at) : fechaHora(r.decided_at)) + '</small></li></ol>';
}

// ---------- trazabilidad: SOLO los eventos registrados; si está pendiente se agrega el paso futuro «Resolución pendiente» (rotulado como tal) ----------
export function timeline(r, opts = {}) {
  const tl = r.timeline || [], pending = r.status === 'PENDIENTE' || r.status === 'REVISION', money = opts.money || moneyAR;
  const items = tl.map((e, i) => {
    const isLast = i === tl.length - 1, tone = EV_TONE[e.kind] || (pending && isLast ? 'current' : 'done');
    const actor = e.kind === 'PENDIENTE' ? person(e.assigned) : e.kind === 'REVISION_PENDIENTE' && r.review ? person(r.review.by) : person(e.by), role = e.kind === 'REVISION_PENDIENTE' ? 'Revisión comercial' : actor.role || FUNC_ROLE[e.kind] || null;
    const sup = e.assigned && e.by && !String(e.by).startsWith(String(e.assigned).split(' — ')[0]) && /APROBADA|RECHAZADA|DEVUELTA/.test(e.kind) && !/GERENCIA/.test(e.kind) ? '<small>Solicitud asignada a ' + esc(e.assigned) + '</small>' : '';
    return '<li class="az-ev ' + tone + '" data-ev="' + esc(e.kind) + '"><span class="az-evdot" aria-hidden="true">' + EV_ICON[tone] + '</span><div class="az-evbody"><strong>' + esc(evLabel(r, e.kind)) + '</strong>' +
      '<div class="az-evmeta"><span>' + fecha(e.at) + '</span><span>' + hora(e.at) + '</span><span>' + (e.kind === 'PENDIENTE' ? 'Responsable asignado: ' : e.kind === 'REVISION_PENDIENTE' ? 'Revisa: ' : '') + '<b>' + esc(actor.name || '—') + '</b>' + (role ? ' · ' + esc(role) : '') + '</span></div>' + sup +
      (e.reason ? '<p class="az-evnote">' + esc(e.reason) + '</p>' : '') +
      (r.kind === 'FINANCIACION' && e.terms_after && e.terms_after.schedule ? '<small class="az-evcal" data-cal-paso>' + money(e.terms_after.amount) + ' · ' + e.terms_after.schedule.map(c => 'C' + c.n + ' ' + dmy(c.due)).join(' · ') + '</small>' : '') + '</div></li>';
  });
  if (pending) items.push('<li class="az-ev future" data-ev="FUTURO"><span class="az-evdot" aria-hidden="true">○</span><div class="az-evbody"><strong>' + (r.status === 'REVISION' ? 'Revisión comercial pendiente' : 'Resolución pendiente') + '</strong><div class="az-evmeta"><span>Sin decisión registrada. Se actualizará cuando el servidor informe un cambio real.</span></div></div></li>');
  return '<ol class="az-tl" aria-label="Trazabilidad de la autorización">' + items.join('') + '</ol>';
}

// ---------- detalle completo ----------
const TYPE = { FINANCIACION: 'Financiación propia', ECHEQ: 'Aceptación de e-cheq' };
const origin = r => r.channel === 'CARTERA' ? 'Cartera · ' + (r.cartera_label || '') : r.branch === 'SAN_JUAN' ? 'San Juan' : r.branch === 'MONTECASEROS' ? 'Montecaseros' : (r.branch || '—');
const field = (k, v, wide) => '<div class="az-field' + (wide ? ' wide' : '') + '"><span>' + k + '</span><b>' + v + '</b></div>';
// opts: urgent, kpiHtml, finance, actions, terms(kind,t) (texto de condiciones de com-ui)
export function detailView(r, opts = {}) {
  const ok = ['APROBADA', 'APROBADA_MOD'].includes(r.status), t = r.final_terms || r.current_terms || {}, o = r.original_terms || r.current_terms || {};
  const termsTxt = opts.terms || (() => '—'), who = person(r.assigned_approver), dec = person(r.decided_by);
  const decEv = [...(r.timeline || [])].reverse().find(e => RESOLVING.includes(e.kind) && e.kind !== 'RETIRADA_POR_COMERCIAL');
  let cal = '';
  const second = ok || r.status === 'DEVUELTA', full = !!r.original_terms, title2 = r.status === 'DEVUELTA' ? 'PROPUESTO por el aprobador' : 'AUTORIZADO';
  const box = (h, inner) => '<div class="az-calbox"><h4 class="az-sub label">' + h + '</h4>' + inner + '</div>';
  if (r.kind === 'FINANCIACION') {
    const sOpts = x => ({ frequency: x.frequency, limit: x.limit_date, total: x.amount });
    const req = full && o.schedule ? box('Calendario SOLICITADO', scheduleTable(o.schedule, sOpts(o))) : !second && o.schedule ? box('Calendario SOLICITADO', scheduleTable(o.schedule, sOpts(o))) : '';
    const sec = second ? box('Calendario ' + title2, t.schedule ? scheduleTable(t.schedule, { ...sOpts(t), compare: full ? o.schedule || [] : undefined }) : '<p class="micro">Sin calendario registrado.</p>') : '';
    cal = '<div class="az-section">Calendario de pagos</div>' + (second ? changesBox(r, o, t, ok) : '') + '<div class="calcompare az-calcompare" data-cal-detalle>' + req + sec + '</div>';
  } else if (r.kind === 'ECHEQ' && (t.due_date || o.due_date)) {
    cal = '<div class="az-section">Vencimiento del e-cheq</div>' + (second ? changesBox(r, o, t, ok) : '') +
      (second && full ? '<div class="calcompare az-calcompare" data-cal-detalle>' + box('SOLICITADO', echeqTable(o)) + box(title2, echeqTable(t)) + '</div>' : echeqTable(second ? t : o));
  }
  const reasonShown = decEv && decEv.reason;
  return '<div class="az" data-az-id="' + esc(r.id) + '" data-az-status="' + esc(r.status) + '">' +
    '<div class="sectionhead az-head"><div class="az-headtxt"><span class="eyebrow">' + requestNumber(r) + ' · ' + esc(TYPE[r.kind] || r.kind) + '</span><h2>' + esc(r.client && r.client.razon_social) + '</h2><p class="az-mini">' + esc(origin(r)) + '</p></div>' + pill(r) + '</div>' +
    (opts.urgent ? '<div class="urgentslot" id="rUrgent" data-rid="' + esc(r.id) + '"></div>' : '') +
    '<div class="az-amounts">' + (!r.original_terms && ['APROBADA_MOD', 'DEVUELTA'].includes(r.status) ? '' : '<div><span>Importe solicitado</span><b>' + moneyAR(o.amount) + '</b>' + fxDetail(r,o.amount) + '</div>') + (ok ? '<div class="az-amt-ok"><span>Importe autorizado</span><b>' + moneyAR(t.amount) + '</b>' + fxDetail(r,t.amount) + '</div>' : r.status === 'DEVUELTA' ? '<div class="az-amt-ret"><span>Importe propuesto (no autorizado)</span><b>' + moneyAR(t.amount) + '</b>' + fxDetail(r,t.amount) + '</div>' : '') + '</div>' +

    statusBlock(r) + stepper(r) + (opts.sync ? '<p class="az-sync" data-az-sync>' + opts.sync + '</p>' : '') +
    '<div class="az-section">Detalle de la solicitud</div><div class="az-fields">' +
    field('Pedido', esc(r.order_ref || 'No informado')) + field('Origen', esc(origin(r))) +
    field('CUIT / Documento', esc((r.client && (r.client.cuit || ((r.client.doc_type || '') + ' ' + (r.client.doc_number || '')).trim())) || 'No informado')) +
    (r.fin_titular ? field('Titular por reasignación', esc(person(r.fin_titular).name)) +
      field('Autor original', esc(person(r.requested_by).name || '—')) :
      field('Comercial', esc(person(r.requested_by).name || '—'))) +
    field(ok ? 'Condiciones autorizadas' : r.status === 'DEVUELTA' ? 'Condiciones PROPUESTAS en la devolución' : 'Condiciones solicitadas', (ok || r.status === 'DEVUELTA' ? moneyAR(t.amount) + ' · ' : '') + termsTxt(r.kind, t), true) +
    (r.review && r.review.state !== 'NO_APLICA_SIN_REVISOR' ? field('Revisión comercial', esc(person(r.review.by).name || '—') + ' · ' + esc({ PENDIENTE: 'pendiente', APROBADA: 'aprobada y enviada a Administración', DEVUELTA: 'modificaciones solicitadas', RECHAZADA: 'rechazada', INTERVENIDA: 'intervenida por Administración', OMITIDA_AUSENCIA: 'omitida por ausencia', OMITIDA_DESACTIVADA: 'omitida (desactivada)', OMITIDA_SIN_REVISOR: 'omitida', NO_APLICA_PROPIA: 'no aplica (solicitud propia)', NO_APLICA_AUSENCIA: 'omitida por ausencia' }[r.review.state] || r.review.state) + (r.review.reviewed_by && r.review.reviewed_at ? ' · ' + esc(person(r.review.reviewed_by).name || '') + ' · ' + fechaHora(r.review.reviewed_at) : ''), true) : '') +
    (r.decided_by && !['PENDIENTE', 'REVISION'].includes(r.status) ? field('Resolvió', esc(dec.name || '—') + (dec.role ? ' — ' + esc(dec.role) : '') + (r.decided_as === 'SUPLENTE_ADMIN' ? ' · suplencia de ' + esc(r.assigned_approver) : '') + ' · ' + fechaHora(r.decided_at), true)
      : field('Responsable de aprobación asignado', esc(who.name || '—') + (who.role ? ' — ' + esc(who.role) : ''), true)) +
    (opts.notes && r.notes ? field('Observaciones de Comercial', esc(r.notes), true) : '') + '</div>' +
    (r.status === 'DEVUELTA' ? '<div class="note warn az-note">La devolución propone <b>' + moneyAR(t.amount) + '</b> · ' + termsTxt(r.kind, t) + '. <b>NO es una aprobación.</b> Comercial debe revisar y reenviar.</div>' : '') +
    cal + (opts.kpiHtml || '') + (opts.finance || '') +
    (!['PENDIENTE', 'REVISION'].includes(r.status) && reasonShown ? '<div class="az-section">' + (/^REVISION_/.test(decEv.kind) ? 'Revisión comercial' : 'Resolución administrativa') + '</div><div class="az-resol ' + stOf(r.exception ? r.exception.origin_status : r.status).cls + '"><b>' +
      (r.status === 'DEVUELTA_REVISION' ? 'Modificaciones solicitadas' : (r.exception ? r.exception.origin_status : r.status) === 'RECHAZADA' ? 'Motivo del rechazo' + (r.exception && r.status !== 'RECHAZADA' ? ' (resolución original de Administración)' : '') : (r.exception ? r.exception.origin_status : r.status) === 'DEVUELTA' ? 'Motivo de la devolución' + (r.exception && r.status !== 'DEVUELTA' ? ' (resolución original de Administración)' : '') : 'Observación de la resolución') + '</b><p>' + esc(decEv.reason) + '</p></div>' : '') +
    (r.exception?.observation ? '<div class="note" style="white-space:pre-wrap;overflow-wrap:anywhere"><b>Observación de Comercial</b><br>'+esc(r.exception.observation)+'</div>' : '') + excBlock(r) +   // 23/12: excepción de Gerencia (si la hay)
    '<h3 class="az-section az-tltitle">Trazabilidad de la autorización</h3>' + timeline(r, opts) +
    '<p class="az-foot">' + (['PENDIENTE', 'REVISION', 'DEVUELTA_REVISION'].includes(r.status) ? 'No tomar la solicitud pendiente como autorización de despacho. Aplicar las reglas operativas vigentes.' : 'Consultá las condiciones y la resolución registradas antes de continuar.') + '</p>' +
    (opts.actions || '') + '</div>';
}

// firma de una lista: cambia SOLO si el servidor informó un cambio real (estado, versión, eventos)
export const signature = L => JSON.stringify((Array.isArray(L) ? L : [L]).filter(Boolean).map(x => [x.id, x.version, x.status, x.updated_at, x.exception?.status, (x.timeline || []).length]));

// UN solo temporizador por pantalla del módulo: actualiza todos los contadores visibles; se detiene al salir (stop) o si la pantalla ya no está.
export function startWaitTicker(root, alive, skewMs = () => 0) {
  const tick = () => {
    if (!alive()) { stop(); return; }
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const now = Date.now() + (skewMs() || 0);
    root.querySelectorAll('[data-wait-since]').forEach(el => { const t = ts(el.getAttribute('data-wait-since')); if (t != null) { const v = fmtElapsed(now - t); if (el.textContent !== v) el.textContent = v; } });
  };
  let id = setInterval(tick, 1000);
  function stop() { if (id) { clearInterval(id); id = null; } }
  tick();
  return { stop, tick, get active() { return !!id; } };
}


// Solicitudes de prueba históricas identificadas individualmente en producción.
const pruebasAdministracion = new Map([
  ['AUT-000001', '0ea62d72'],
  ['AUT-000002', '51e16717'],
  ['AUT-000003', 'e2184833'],
  ['AUT-000004', 'f53acb33'],
  ['AUT-000005', '3ef5c541'],
  ['AUT-000006', '08129c3e'],
  ['AUT-000007', 'c570fac2'],
]);

export function requestNumber(r) {
  const number = esc(r.number);
  const prefix = pruebasAdministracion.get(r.number);
  if (prefix && r.kind === 'FINANCIACION' && String(r.id).startsWith(prefix + '-')) {
    return '<s>' + number + '</s> · Prueba Administración';
  }
  return number;
}

function fxDetail(r,amount) {
  if (r.kind !== 'FINANCIACION' || !r.usd_ars || !Number(amount)) return '';
  return '<small style="display:block;color:var(--teal);font-size:14px;font-weight:800">' + usdLabel(amount,r.usd_ars) + '</small>';
}

// ---------- estado de la excepción dentro del detalle existente (Comercial, Administración, Despacho) ----------
// 23/12 · estado de la excepción de Gerencia (aprobada, rechazada, pendiente o sin efecto)
export function excBlock(r) {
  const ORIGEN = { RECHAZADA: 'Rechazada', DEVUELTA: 'Devuelta a Comercial' };
  const x = r && r.exception; if (!x) return '';
  const quien = (s, at) => esc(person(s).name || '—') + ' · ' + fechaHora(at);
  if (x.status === 'ADMIN') return '<div class="az-resol returned"><b>Excepción pendiente de Administración</b></div>';
  if (x.status === 'APROBADA') return '<div class="az-resol approved az-exc" data-exc-estado="APROBADA"><b>✓ APROBADA POR EXCEPCIÓN DE GERENCIA</b><p>' + quien(x.resolved_by, x.resolved_at) + '</p>' + (x.note ? '<p>' + esc(x.note) + '</p>' : '') +
    '<p class="micro">La resolución original de Administración (' + esc((ORIGEN[x.origin_status] || '').toLowerCase()) + ') se conserva en la trazabilidad.</p></div>';
  if (x.status === 'RECHAZADA') return '<div class="az-resol rejected az-exc" data-exc-estado="RECHAZADA"><b>✕ EXCEPCIÓN RECHAZADA POR GERENCIA</b><p>' + quien(x.resolved_by, x.resolved_at) + '</p>' + (x.note ? '<p>' + esc(x.note) + '</p>' : '') +
    '<p class="micro">La operación sigue sin autorización.</p></div>';
  if (x.vigente) return '<div class="az-resol returned az-exc" data-exc-estado="PENDIENTE"><b>◷ Excepción pendiente de Gerencia</b><p>Pedida por ' + quien(x.requested_by, x.requested_at) + ' · por WhatsApp.</p>' +
    '<p class="micro">Mientras Gerencia no resuelva, la operación <b>NO está autorizada</b> y no se puede despachar por haber pedido la excepción.</p></div>';
  return '<div class="az-resol neutral az-exc" data-exc-estado="SIN_EFECTO"><b>Excepción sin efecto</b><p class="micro">Se pidió para una versión anterior de la solicitud (después se corrigió, reenvió o retiró).</p></div>';
}
