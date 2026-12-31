import { lupa, crearBuscador } from './com-buscador.js';
import { usdLabel, parseRate } from './com-usd.js';
import { vCuotas, vPagos, modalRecibo } from './com-cuotas.js';   // 16/12: cuotas a cobrar + comportamiento de pago
import { vRecibos, menuMas, recAdminHtml, wireRecAdmin } from './rec-ui.js';   // 23/12: recibos digitales (interruptor rec_settings.enabled)
import { hasPerm } from '../../supabase/functions/_shared/rules.js';
import { adminExcHtml, excButtonHtml, wireExcButton, excParam, renderExcepcion } from './com-exc.js';   // 23/12: excepción de Gerencia por WhatsApp
// AUTORIZACIONES COMERCIALES · pantallas con el DISEÑO APROBADO (HTML de referencia). Liviano para celular: sin librerías,
// búsqueda en el servidor, sin descargar el padrón ni archivos financieros. El servidor valida TODO (permisos, términos, decisiones).
import '../styles/com.css';
import { computeSchedule, arDate, FREQ, FREQ_PLURAL, dmyFull, addDays as calAddDays } from './com-schedule.js';
import { renderMailPanel, wireMailPanel } from './com-mail-panel.js';
import { hoursPanel, wireHours, quotaPanel, wireQuota, quotaBox } from './com-horcupo.js';
import { parseValores, ORIGEN as PA_ORIGEN, ESTADO as PA_ESTADO, MOTIVO as PA_MOT, simular, soloDigitos } from './echeq-preaprob.js';
import { requestNumber, detailView, scheduleTable, moneyAR, pill as azPill, signature, startWaitTicker, pendingSince, fmtElapsed, hora as azHora, revSince, fechaHora as azFechaHora } from './com-detail.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => n == null || n === '' ? '—' : '$ ' + Number(n).toLocaleString('es-AR', { maximumFractionDigits: 0 });
const dmy = s => { if (!s) return '—'; const [y, m, d] = String(s).slice(0, 10).split('-'); return d + '/' + m + '/' + y; };
const when = s => s ? new Date(s).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
const ymd = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Mendoza', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const errMsg = e => String((e && e.message) || e).replace(/^[A-Z_]+:\s*/, '');
const TYPE = { FINANCIACION: 'Financiación propia', ECHEQ: 'Aceptación de e-cheq' };
const ST = { PENDIENTE: ['pending', 'Pendiente de aprobación'], APROBADA: ['approved', 'Aprobada'], APROBADA_MOD: ['changed', 'Aprobada con modificaciones'],
  DEVUELTA: ['returned', 'Devuelta a Comercial'], RECHAZADA: ['rejected', 'Rechazada'], CANCELADA: ['neutral', 'Retirada por Comercial'],
  REVISION: ['pending', 'Pendiente de revisión comercial'], DEVUELTA_REVISION: ['returned', 'Modificaciones solicitadas'] };
const pill = azPill;
const origin = r => r.channel === 'CARTERA' ? 'Cartera · ' + (r.cartera_label || '') : r.branch === 'SAN_JUAN' ? 'San Juan' : r.branch === 'MONTECASEROS' ? 'Montecaseros' : (r.branch || '—');
const finTerms = t => { const k = t.installments, f = t.frequency || (k > 1 ? 'SEMANAL' : null), first = t.first_due || (t.schedule && t.schedule[0] && t.schedule[0].due);
  return k + ' cuota' + (k > 1 ? 's ' + FREQ_PLURAL[f] : '') + (k > 1 && first ? ' · 1.ª ' + dmy(first) : '') + ' · ' + (k > 1 ? 'último vencimiento ' : 'vence ') + dmy(t.last_due) + ' (' + t.days + ' días)'; };
// calendario GUARDADO (nunca se recalcula: una solicitud histórica se muestra como se registró)
const calList = (sched, mark, o = {}) => scheduleTable(sched, { mark, ...o });
// formulario de calendario (Comercial «c» y aprobador «d»): cantidad → frecuencia (2+) → primer vencimiento
const calForm = (p, v) => '<label class="field"><span>CANTIDAD DE CUOTAS</span><select id="' + p + 'Inst">' + Array.from({ length: 8 }, (_, i) => '<option value="' + (i + 1) + '"' + (i + 1 === v.k ? ' selected' : '') + '>' + (i + 1) + ' cuota' + (i ? 's' : '') + '</option>').join('') + '</select></label>' +
  '<label class="field" id="' + p + 'FreqW"' + (v.k > 1 ? '' : ' hidden') + '><span>FRECUENCIA DE PAGO</span><select id="' + p + 'Freq"><option value="">Elegí la frecuencia…</option>' + Object.keys(FREQ).map(f => '<option value="' + f + '"' + (f === v.freq ? ' selected' : '') + '>' + FREQ[f] + '</option>').join('') + '</select></label>' +
  '<label class="field"><span id="' + p + 'FirstL">' + (v.k > 1 ? 'PRIMER VENCIMIENTO' : 'FECHA DE VENCIMIENTO') + '</span><input class="input" type="date" id="' + p + 'First" min="' + v.base + '" max="' + calAddDays(v.base, 30) + '" value="' + esc(v.first || '') + '"></label>' +
  '<div class="spanall" id="' + p + 'Sched"></div>';
function calWire(p, base, amountOf, after) {
  const $$ = id => document.getElementById(p + id);
  const upd = () => {
    const k = Number($$('Inst').value); $$('FreqW').hidden = k < 2; $$('FirstL').textContent = k > 1 ? 'PRIMER VENCIMIENTO' : 'FECHA DE VENCIMIENTO';
    const c = computeSchedule({ base, installments: k, frequency: $$('Freq').value, first_due: $$('First').value, amount: amountOf() });
    $$('Sched').innerHTML = '<p class="micro" data-cal-limit>Fecha límite: <b>' + dmyFull(c.limit) + '</b> · 30 días corridos desde la creación de la solicitud (' + dmyFull(base) + '), el día 30 incluido.</p>' +
      (c.ok ? '<span class="label">Calendario de pago</span>' + calList(c.schedule, null, { frequency: c.frequency, total: amountOf() })
        : c.error.code === 'BAD_SCHEDULE' ? '<div class="note warn" data-cal-error>' + esc(c.error.message) + '</div>' + calList(c.schedule, c.error.cuota, { count: k, meta: false })
        : '<p class="micro" data-cal-pending>' + esc(c.error.message) + '</p>');
    if (after) after(c); return c;
  };
  ['Inst', 'Freq', 'First'].forEach(x => { const e = $$(x); if (e) { e.onchange = upd; e.oninput = upd; } });
  return upd;
}
// documento del cliente tal como está en el padrón: CUIT (igual que siempre) o «DNI 30111222» (ejemplo ficticio); nunca se inventa un CUIT a partir de un DNI
const docLabel = c => c.cuit || ((c.doc_type || 'SIN DOCUMENTO') + (c.doc_number ? ' ' + c.doc_number : ''));
const terms = (k, t) => !t ? '—' : k === 'FINANCIACION' ? finTerms(t)
  : 'Vence ' + dmy(t.due_date) + ' (' + t.days + ' días) · Emisor: ' + (t.issuer_is_client ? 'el mismo cliente' : esc(t.issuer_name)) + (t.issuer_cuit ? ' · CUIT ' + t.issuer_cuit : '');
const head = (sub, title, desc, extra = '') => '<div class="heading"><div><div class="eyebrow">' + sub + '</div><h1>' + title + '</h1><p class="lead">' + desc + '</p></div>' + extra + '</div>';

// PRE-APROBACIONES E-CHEQ: estado destacado por color (VERDE aprobado · NARANJA consultar · ROJO suspendido) y antecedente en palabras
const paPill = st => { const [k, l] = PA_ESTADO[st] || ['warn', st]; return '<span class="pill pa-pill pa-' + k + '" data-pa-estado="' + esc(st) + '">' + (k === 'ok' ? '✔ ' : k === 'bad' ? '⛔ ' : '⚠ ') + l + '</span>'; };
const paAnte = p => !p.last_date ? 'Sin antecedentes de E-CHEQ'
  : p.origin === 'APP' ? 'Última autorización de E-CHEQ aprobada: <b>' + dmy(p.last_date) + '</b>' + (p.ap_number ? ' · ' + esc(p.ap_number) : '')
  : p.origin === 'AMBOS' ? 'Último E-CHEQ recibido y autorización aprobada: <b>' + dmy(p.last_date) + '</b>' + (p.ap_number ? ' · ' + esc(p.ap_number) : '')
  : 'Último E-CHEQ recibido: <b>' + dmy(p.last_date) + '</b>';
function preBox(p, withUse) {
  const m2 = n => n == null ? '—' : '$ ' + Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const aviso = '<br><small><b>Solo se aceptan E-CHEQ emitidos por los CUIT aprobados del cliente.</b> Si el E-CHEQ es de un tercero, enviá la solicitud aunque el importe esté dentro del límite.</small>';
  if (p.status === 'APROBADO') return '<div class="note good pa-box" data-pre="APROBADO"><div class="row between start"><div><b>PRE-APROBACIÓN DE E-CHEQ VIGENTE</b> hasta el <b>' + dmy(p.valid_until) + '</b> (inicio ' + dmy(p.start_date || p.last_date) + ').<br>' +
    (!p.n_60 && p.avg_60 != null ? 'Promedio autorizado provisorio: <b>' : 'Promedio de los últimos 60 días: <b>') + m2(p.avg_60) + '</b> (' + (p.n_60 || 0) + ' E-CHEQ recibidos) · máximo permitido: <b>' + m2(p.max_allowed) + '</b> (+' + Number(p.margin_pct).toLocaleString('es-AR') + ' %).' + aviso +
    '<br><small>Registrar el uso NO renueva el vencimiento. El servidor valida el CUIT del emisor y el importe.</small></div>' + paPill(p.status) + '</div>' +
    (withUse ? '<button class="btn secondary" type="button" data-pre-use style="margin-top:9px">✔ Registrar uso de pre-aprobación</button>' : '') + '</div>';
  if (p.status === 'SUSPENDIDO') return '<div class="note pa-box pa-box-bad" data-pre="SUSPENDIDO"><div class="row between start"><div><b>PRE-APROBACIÓN SUSPENDIDA por Administración.</b><br>Requiere intervención de Administración: enviá la solicitud de autorización.</div>' + paPill(p.status) + '</div></div>';
  const porque = { VENCIDO: 'la pre-aprobación venció el ' + dmy(p.valid_until) + ' (las autorizaciones y recibos posteriores no la renuevan).', SIN_VALORES: 'no hay E-CHEQ recibidos en los últimos 60 días («Sin valores recibidos»).', SIN_AUTORIZACION: 'el cliente no tiene una pre-aprobación vigente.' }[p.motivo] || 'el cliente no tiene una pre-aprobación vigente.';
  return '<div class="note warn pa-box" data-pre="CONSULTAR"><div class="row between start"><div><b>CONSULTAR:</b> ' + porque + '<br>Requiere autorización de Administración: enviá la solicitud.</div>' + paPill(p.status) + '</div></div>';
}


// KPI con base «financiación propia otorgada en el mes calendario anterior» (servidor: _com_kpi_raw · base FINANCIACION_OTORGADA)
// Importe escrito por Comercial en formato argentino: «600000», «600.000», «600000,50», «600.000,50» o «$ 597.986,24».
// Antes se borraba todo lo que no fuera dígito y «597.986,24» se leía como 59.798.624: los centavos se respetan.
export function parseImporte(v) {
  let s = String(v ?? '').replace(/[\s$\u00a0]/g, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1 || /\.\d{3}$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}
const pesos = n => '$' + Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
// Venta sugerida: compara el monto con el piso y el techo que entregó el servidor (referencia_comercial), en centavos; ambos límites están DENTRO
export function rangoKpi(ref, monto) {
  if (!ref || !(Number(ref.techo) > 0)) return null;
  const c = x => Math.round(Number(x) * 100), m = c(monto), p = c(ref.piso), t = c(ref.techo);
  if (!(m > 0)) return { estado: 'VACIO', texto: 'Ingresá el monto para compararlo con el rango.', ancho: 0 };
  const estado = m < p ? 'DEBAJO' : m > t ? 'ENCIMA' : 'DENTRO';
  return { estado, ancho: Math.min(100, m / t * 100), texto: 'Solicitado: ' + pesos(m / 100) + ' · ' + { DEBAJO: 'Por debajo del piso sugerido', DENTRO: 'Dentro del rango sugerido', ENCIMA: 'Por encima del techo sugerido' }[estado] };
}
// Actualiza EN EL LUGAR la barra y el texto del recuadro (sin otra consulta ni volver a dibujar: el detalle plegado queda como estaba)
export function kpiRango(host, monto) {
  const box = host && host.querySelector('[data-kpi-vista="referencia"]'); if (!box) return false;
  if (!box.hasAttribute('data-piso')) return true;
  const r = rangoKpi({ piso: box.dataset.piso, techo: box.dataset.techo }, monto), bar = box.querySelector('[data-kpi-barra]'), out = box.querySelector('[data-kpi-rango]');
  if (bar) { bar.style.width = r.ancho.toFixed(2) + '%'; bar.parentNode.setAttribute('aria-valuenow', String(Math.round(r.ancho))); }
  if (out) { out.textContent = r.texto; out.dataset.estado = r.estado; }
  return true;
}
// DISEÑO APROBADO (03/12/2026): «Venta sugerida» con piso y techo del servidor. Solo para KPI que ya traen la clave referencia_comercial
// (las fotos anteriores conservan su presentación histórica). Sin referencia: estado informativo, sin importes inventados.
function kpiRefBox(k, amount, compact) {
  const ref = k.referencia_comercial && Number(k.referencia_comercial.techo) > 0 ? k.referencia_comercial : null;
  const p0 = String(k.period && k.period.from || ''), mi = Number(p0.slice(5, 7)) - 1, mes = MESES[mi] || '', mesAnio = mes ? mes[0].toUpperCase() + mes.slice(1) + ' ' + p0.slice(0, 4) : 'mes anterior';
  const ops = k.ops || [], av = k.a_verificar || [], r = ref ? rangoKpi(ref, amount) : null;
  const carg = k.cargas && k.cargas.posterior_no_valida ? '<p class="micro kpi-ref-aviso">La carga del ' + when(k.cargas.posterior_no_valida.at) + ' quedó ' + (k.cargas.posterior_no_valida.estado === 'ERROR' ? 'con error' : 'incompleta') + ': se usan las cargas completas hasta ' + when(k.cargas.ultima_valida) + '.</p>' : '';
  const item = o => '<li data-kpi-op data-f="' + fecha(o.fecha) + '" data-p="' + esc(o.pedido || '') + '" data-c="' + esc(o.comprobante) + '" data-q="' + esc(o.cuotas) + '" data-i="' + pesos(o.importe) + '"><b>' + esc(o.comprobante) + '</b><span>' + fecha(o.fecha) + ' · ' + (o.pedido ? 'Pedido ' + esc(o.pedido) : '<i>' + (o.pedidos_ambiguos ? 'pedido ambiguo: ' + esc(o.pedidos_ambiguos.join(', ')) : 'pedido no informado') + '</i>') + ' · ' + esc(o.cuotas) + ' cuota' + (Number(o.cuotas) === 1 ? '' : 's') + '</span><span>Capital otorgado: <b>' + pesos(o.importe) + '</b></span></li>';
  const det = ops.length || av.length ? '<details class="kpi-ref-det" data-kpi-detalle><summary>Ver comprobante' + (ops.length === 1 ? '' : 's') + ' de ' + esc(mes || 'mes anterior') + (ops.length > 1 ? ' (' + ops.length + ')' : '') + '</summary>' +
    (ops.length ? '<ul class="kpi-ref-list">' + ops.map(item).join('') + '</ul>' : '') +
    (av.length ? '<p class="micro"><b>A verificar (no suma)</b></p><ul class="kpi-ref-list" data-kpi-averificar>' + av.map(o => '<li data-kpi-op data-f="' + fecha(o.fecha) + '" data-c="' + esc(o.comprobante) + '" data-q="' + esc(o.cuotas) + '" data-i="' + pesos(o.importe) + '" data-m="' + esc(o.motivo || '') + '"><b>' + esc(o.comprobante) + '</b><span>' + fecha(o.fecha) + ' · ' + esc(o.cuotas) + ' cuotas · ' + pesos(o.importe) + '</span><span>' + esc(o.motivo || '') + '</span></li>').join('') + '</ul>' : '') +
    (ref && k.detail ? '<small data-kpi-cobertura>' + esc(k.detail) + '</small>' : '') +
    '<small>El capital se cuenta una vez en el mes de emisión. Fuente: Saldo comprobante de Cianbox.' + (k.last_update ? ' Actualizado ' + esc(String(when(k.last_update)).replace(/\.$/, '')) + '.' : '') + '</small></details>' : '';
  return '<div class="quick-kpi kpi-ref" data-kpi-base="FINANCIACION_OTORGADA" data-kpi-estado="' + esc(k.status) + '" data-kpi-vista="referencia"' + (ref ? ' data-piso="' + Number(ref.piso) + '" data-techo="' + Number(ref.techo) + '"' : '') + '>' +
    '<div class="kpi-ref-head"><span class="label">KPI orientativo · ' + esc(mesAnio) + '</span><span class="pill neutral">No bloquea solicitudes</span></div>' + (k.label ? '<span class="provisional">' + esc(k.label) + '</span>' : '') +
    '<h3 class="kpi-ref-title">Venta sugerida</h3>' +
    (ref ? '<p class="kpi-ref-cap">Financiación propia identificada en ' + esc(mes) + ' <strong data-kpi-identificado>' + pesos(k.identificado) + '</strong></p>' +
      '<div class="kpi-ref-grid"><div class="kpi-ref-cell"><span class="label">Piso · ' + esc(String(ref.piso_pct)) + '%</span><b data-kpi-piso>' + pesos(ref.piso) + '</b></div>' +
      '<div class="kpi-ref-cell end"><span class="label">Techo · ' + esc(String(ref.techo_pct)) + '%</span><b data-kpi-techo>' + pesos(ref.techo) + '</b></div></div>' +
      '<div class="kpi-ref-bar" role="progressbar" aria-label="Monto solicitado respecto del techo sugerido" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(r.ancho) + '"><i data-kpi-barra style="width:' + r.ancho.toFixed(2) + '%"></i></div>' +
      '<output class="kpi-ref-out" data-kpi-rango data-estado="' + r.estado + '" aria-live="polite">' + esc(r.texto) + '</output>' +
      '<p class="kpi-ref-note" data-kpi-falta>Cobertura parcial · Referencia calculada sobre el capital identificado.</p>'
    : '<p class="kpi-ref-cap" data-kpi-resumen>' + esc(k.status === 'COBERTURA_PARCIAL' ? (k.resumen || 'Sin financiación identificada en las cargas disponibles') : k.status === 'PENDIENTE_IMPORTACION' ? 'Datos insuficientes / pendiente de importación.' : (k.detail || 'Sin datos verificables.')) + '</p>' +
      '<p class="kpi-ref-note" data-kpi-falta>' + (k.status === 'COBERTURA_PARCIAL' ? 'Cobertura parcial · Sin capital identificado no hay referencia de venta sugerida.' : 'Sin referencia de venta sugerida.') + '</p>' +
      (k.status === 'COBERTURA_PARCIAL' && k.detail ? '<p class="micro kpi-ref-aviso" data-kpi-cobertura>' + esc(k.detail) + '</p>' : '')) +
    carg + det + '</div>';
}
const fecha = d => d ? String(d).slice(8, 10) + '/' + String(d).slice(5, 7) + '/' + String(d).slice(0, 4) : '';
function kpiFinBox(k, amount, compact) {
  const lbl = k.label ? '<span class="provisional">' + esc(k.label) + '</span>' : '', tit = k.titulo || 'Financiación propia otorgada en el mes anterior';
  const head = '<div class="row between"><span class="label">KPI ORIENTATIVO · ' + esc(tit.toUpperCase()) + '</span><span class="pill neutral">No bloquea solicitudes</span></div>' + lbl;
  const pie = '<p class="micro" style="margin:7px 0 0">Fuente: ' + esc(k.source || 'ventas en cuotas del «Saldo comprobante» de Cianbox') + (k.last_update ? ' · actualizado ' + when(k.last_update) : '') + '. Una aprobación no suma: solo la financiación registrada por Cianbox.</p>';
  const a = Number(amount) || 0, bad = a > k.ceiling, low = a > 0 && a < k.floor, ops = k.ops || [], ap = k.aprobaciones_del_periodo || [];
  const carg = k.cargas && k.cargas.posterior_no_valida ? '<p class="micro" style="margin:6px 0 0">La carga del ' + when(k.cargas.posterior_no_valida.at) + ' quedó ' + (k.cargas.posterior_no_valida.estado === 'ERROR' ? 'con error' : 'incompleta') + ': se usan las cargas completas hasta ' + when(k.cargas.ultima_valida) + '.</p>' : '';
  const tabla = '<table class="kpi-fin" data-kpi-detalle><thead><tr><th>Fecha</th><th>Pedido</th><th>Comprobante</th><th>Cuotas</th><th style="text-align:right">Importe otorgado</th></tr></thead><tbody>' +
    (ops.length ? ops.map(o => '<tr><td>' + fecha(o.fecha) + '</td><td>' + (o.pedido ? esc(o.pedido) : '<span class="micro">' + (o.pedidos_ambiguos ? 'ambiguo: ' + esc(o.pedidos_ambiguos.join(', ')) : 'no figura en el informe de pedidos') + '</span>') + '</td><td>' + esc(o.comprobante) + '</td><td>' + esc(o.cuotas) + '</td><td style="text-align:right">' + money(o.importe) + '</td></tr>').join('')
      : '<tr><td colspan="5" class="micro">Sin financiación propia otorgada en el período (' + fecha(k.period && k.period.from) + ' al ' + fecha(k.period && k.period.to) + ').</td></tr>') +
    '</tbody><tfoot><tr><td colspan="4"><b>Total</b></td><td style="text-align:right"><b>' + money(k.identificado ?? k.amount) + '</b></td></tr></tfoot></table>' +
    (ap.length ? '<p class="micro" style="margin:6px 0 0">Aprobaciones del período que no suman (sin otorgamiento registrado): ' + ap.map(x => esc(x.numero) + (x.pedido ? ' · pedido ' + esc(x.pedido) : '')).join(', ') + '</p>' : '');
  // COBERTURA PARCIAL (V3): capital IDENTIFICADO separado de la cobertura; las operaciones «A verificar» se muestran pero NO suman; SIN piso ni techo
  const av = k.a_verificar || [], tablaAV = av.length ? '<p class="micro" style="margin:8px 0 2px"><b>A verificar (no suma)</b></p><table class="kpi-fin" data-kpi-averificar><thead><tr><th>Fecha</th><th>Comprobante</th><th>Cuotas</th><th style="text-align:right">Importe original</th><th>Motivo</th></tr></thead><tbody>' +
    av.map(o => '<tr><td>' + fecha(o.fecha) + '</td><td>' + esc(o.comprobante) + '</td><td>' + esc(o.cuotas) + '</td><td style="text-align:right">' + money(o.importe) + '</td><td class="micro">' + esc(o.motivo || '') + '</td></tr>').join('') + '</tbody></table>' : '';
  const ref = k.referencia_comercial;
  const importe = n => '$ ' + Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const observacion = ref ? '<p class="kpi-message"><b>Venta sugerida sobre el capital identificado</b><br>Piso (' + esc(String(ref.piso_pct)) + '%): ' + importe(ref.piso) + ' · Techo (' + esc(String(ref.techo_pct)) + '%): ' + importe(ref.techo) + '</p>' : '';
  if (k.status === 'COBERTURA_PARCIAL') return '<div class="quick-kpi" data-kpi-base="FINANCIACION_OTORGADA" data-kpi-estado="COBERTURA_PARCIAL">' + head +
    '<div class="kpi-message kpi-warn" data-kpi-resumen>' + esc(k.resumen || '') + '</div>' +
    (Number(k.identificado) > 0 ? '<div class="kpi-twovalues"><div><span class="micro">Capital identificado · cobertura parcial</span><strong data-kpi-identificado>' + money(k.identificado) + '</strong></div></div>' : '') +
    observacion + '<p class="micro" style="margin:6px 0 0" data-kpi-falta>' + esc(k.detail || '') + '</p>' +
    (ops.length ? (compact ? '<details class="kpi-fin-det"><summary class="micro">Detalle identificado (' + ops.length + ')</summary>' + tabla + '</details>' : tabla) : '') + tablaAV + carg + pie + '</div>';
  if (k.status !== 'OK') return '<div class="quick-kpi" data-kpi-base="FINANCIACION_OTORGADA">' + head + '<div class="kpi-message kpi-warn">' + esc(k.status === 'PENDIENTE_IMPORTACION' ? 'Datos insuficientes / pendiente de importación.' : (k.detail || 'Sin datos verificables.')) + '</div>' + carg + pie + '</div>';
  return '<div class="quick-kpi" data-kpi-base="FINANCIACION_OTORGADA">' + head +
    '<div class="kpi-twovalues"><div><span class="micro">' + esc(tit) + ' · total mensual verificable</span><strong data-kpi-importe>' + money(k.amount) + '</strong></div><div style="text-align:right"><span class="micro">Techo sugerido · ' + k.ceiling_pct + '%</span><strong>' + money(k.ceiling) + '</strong></div></div>' +
    '<div class="bar"><span style="width:' + Math.max(0, Math.min(100, k.ceiling ? a / k.ceiling * 100 : 0)) + '%"></span></div>' +
    '<div class="row between"><span class="micro">Piso ' + k.floor_pct + '%: ' + money(k.floor) + '</span><span class="micro">Solicitado: ' + money(a) + '</span></div>' +
    (compact ? '' : '<div class="kpi-message ' + (bad ? 'kpi-warn' : 'kpi-ok') + '">' + (bad ? 'Por encima del techo recomendado. Se envía igualmente a aprobación.' : low ? 'Por debajo del piso recomendado. Se puede solicitar igualmente.' : 'Dentro de la banda recomendada. La aprobación corresponde a Gerencia.') + '</div>') +
    (k.coverage && k.coverage.covered && k.coverage.ventana ? '<p class="micro" style="margin:6px 0 0" data-kpi-certifica>Total verificado con el Saldo comprobante cargado el ' + fecha(k.coverage.cargada) + ': contiene las emisiones del ' + fecha(k.period && k.period.from) + ' al ' + fecha(k.period && k.period.to) + ' día por día, incluidas las ventas canceladas.</p>' : '') +
    (compact ? '<details class="kpi-fin-det"><summary class="micro">Detalle para conciliar (' + ops.length + ' operación' + (ops.length === 1 ? '' : 'es') + ')</summary>' + tabla + '</details>' : tabla) + carg + pie + '</div>';
}
export function kpiBox(k, amount, compact) {
  if (!k || k.status === 'NO_APLICA') return '';
  if (k.base === 'FINANCIACION_OTORGADA' && Object.prototype.hasOwnProperty.call(k, 'referencia_comercial')) return kpiRefBox(k, amount, compact);   // diseño aprobado 03/12
  if (k.base === 'FINANCIACION_OTORGADA') return kpiFinBox(k, amount, compact);   // las solicitudes anteriores conservan su KPI guardado con la base vieja
  const lbl = k.label ? '<span class="provisional">' + esc(k.label) + '</span>' : '';
  if (!['OK', 'PARCIAL'].includes(k.status)) return '<div class="quick-kpi"><div class="row between"><span class="label">KPI ORIENTATIVO · PROMEDIO ' + (k.months_cfg || 3) + ' MESES</span><span class="pill neutral">No bloquea solicitudes</span></div>' + lbl +
    '<div class="kpi-message kpi-warn">' + esc(k.status === 'PENDIENTE_IMPORTACION' ? 'Datos insuficientes / pendiente de importación.' : (k.detail || 'SIN HISTORIAL SUFICIENTE')) + '</div>' +
    '<p class="micro" style="margin:7px 0 0">Fuente: cargas diarias de Depósito' + (k.last_update ? ' · última actualización ' + when(k.last_update) : '') + '. No se inventan importes.</p></div>';
  const a = Number(amount) || 0, bad = a > k.ceiling, low = a > 0 && a < k.floor;
  return '<div class="quick-kpi"><div class="row between"><span class="label">KPI ORIENTATIVO · PROMEDIO ' + k.months_cfg + ' MESES' + (k.status === 'PARCIAL' ? ' (' + k.coverage + ' con cargas)' : '') + '</span><span class="pill neutral">No bloquea solicitudes</span></div>' + lbl +
    '<div class="kpi-twovalues"><div><span class="micro">Compras netas promedio</span><strong>' + money(k.average) + '</strong></div><div style="text-align:right"><span class="micro">Techo sugerido · ' + k.ceiling_pct + '%</span><strong>' + money(k.ceiling) + '</strong></div></div>' +
    '<div class="bar"><span style="width:' + Math.max(0, Math.min(100, k.ceiling ? a / k.ceiling * 100 : 0)) + '%"></span></div>' +
    '<div class="row between"><span class="micro">Piso ' + k.floor_pct + '%: ' + money(k.floor) + '</span><span class="micro">Solicitado: ' + money(a) + '</span></div>' +
    (compact ? '' : '<div class="kpi-message ' + (bad ? 'kpi-warn' : 'kpi-ok') + '">' + (bad ? 'Por encima del techo recomendado. Se envía igualmente a aprobación.' : low ? 'Por debajo del piso recomendado. Se puede solicitar igualmente.' : 'Dentro de la banda recomendada. La aprobación corresponde a Gerencia.') + '</div>') +
    '<p class="micro" style="margin:7px 0 0">Fuente: ' + esc(k.source || 'cargas diarias de Depósito') + (k.last_update ? ' · actualizado ' + when(k.last_update) : '') + (k.excluded_docs ? ' · ' + k.excluded_docs + ' comprobante(s) en conciliación excluidos' : '') + '. Comercial no carga ventas.</p></div>';
}
const adminPending=r=>r?.exception?.status==='ADMIN' && r.exception.can_prepare && r.version===r.exception.request_version;
function requestList(arr, sel, meId) {
  return arr.map(r => '<button type="button" class="request az-req ' + (sel === r.id ? 'active' : '') + '" data-select="' + esc(r.id) + '" data-st="' + esc(r.status) + '"' + (sel === r.id ? ' aria-pressed="true"' : ' aria-pressed="false"') + '><div class="row between"><b>' + requestNumber(r) + (r.order_ref ? ' · ' + esc(r.order_ref) : '') + '</b>' + pill(r) + '</div>' +
    (adminPending(r)?'<strong class="pill pending">Excepción pendiente de Administración</strong>':'') +
    '<small>' + esc(r.client.razon_social) + ' · ' + esc(origin(r)) + (meId && r.assigned_approver_id && r.assigned_approver_id !== meId && r.status === 'PENDIENTE' ? ' · asignada a ' + esc(String(r.assigned_approver || '').split(' — ')[0]) : '') + (r.status === 'REVISION' && r.review ? ' · revisa ' + esc(String(r.review.by || '').split(' — ')[0]) : '') + '</small>' +
    '<div class="row between"><div class="amount">' + moneyAR((r.final_terms || r.current_terms || {}).amount) + fxInfo(r,(r.final_terms || r.current_terms || {}).amount) + '</div><span class="micro">' + esc(TYPE[r.kind]) + '</span></div>' +
    (r.status === 'PENDIENTE' && pendingSince(r) ? '<small class="az-reqwait">◷ En espera hace <span data-wait-since="' + esc(pendingSince(r)) + '">' + fmtElapsed(Date.now() - Date.parse(pendingSince(r))) + '</span></small>' : '') +
    (r.status === 'REVISION' && revSince(r) ? '<small class="az-reqwait">◷ En revisión comercial hace <span data-wait-since="' + esc(revSince(r)) + '">' + fmtElapsed(Date.now() - Date.parse(revSince(r))) + '</span></small>' : '') + '</button>').join('') || '<div class="note">Sin solicitudes para este filtro.</div>';
}
// detalle con el DISEÑO APROBADO (com-detail.js): estado destacado, avance, datos completos sin recortes, calendario en tabla y trazabilidad vertical
function details(r, opts = {}) {
  const o = r.original_terms || r.current_terms;
  return detailView(r, { ...opts, terms, kpiHtml: opts.kpi && r.kpi ? '<h3 class="az-h3">KPI al momento de la solicitud</h3>' + kpiBox(r.kpi, o && o.amount, true) : '' });
}

const approvalNotice = '<div class="note warn" data-approval-notice role="note" style="background:#fff5ce;color:#674600;border:1px solid #ebcd69;border-radius:10px;padding:12px 14px;margin:12px 0;line-height:1.45;overflow-wrap:anywhere"><strong style="display:block;margin-bottom:5px">⚠ IMPORTANTE — AUTORIZACIÓN COMERCIAL</strong>El envío de una solicitud <b>NO implica su aprobación.</b><br>Antes de confirmar cualquier condición comercial al cliente, deberá solicitarse la autorización correspondiente y esperar su aprobación definitiva por parte de Administración.<br><b>No se deberán comprometer condiciones comerciales sin autorización previa.</b></div>';
const approvalReminder = ' El envío no implica aprobación. Esperá la aprobación definitiva de Administración antes de confirmar al cliente.';

export async function openCom(api, me, frame) { const w = frame(me, 'Autorizaciones comerciales', '#/autorizaciones'); return mount(api, me, w); }
export async function mountComHome(api, me) {
  const np = document.getElementById('noPanel'); const tt = np && np.querySelector('.ttl span'); if (tt) tt.textContent = 'Autorizaciones comerciales';
  const card = np && np.querySelector('.auth-card'); if (card) card.hidden = true;
  let host = document.getElementById('comHome'); if (!host) { host = document.createElement('div'); host.id = 'comHome'; np.appendChild(host); }
  return mount(api, me, host);
}

let disposeCommercial = null;
async function mount(api, me, host) {
  disposeCommercial?.();
  host.innerHTML = '<div class="com-app"><div class="shell"><div class="notice" id="comNotice" hidden></div><nav class="nav" id="comNav"></nav><div class="az-conn" id="comConn" role="status" aria-live="polite" hidden></div><div class="az-sr" id="comLive" aria-live="polite"></div><main class="main" id="comMain"><p class="micro">Cargando…</p></main><div id="comModal"></div><div id="comToast"></div></div></div>';
  const $ = s => host.querySelector(s), app = host.querySelector('.com-app');
  let disposed=false, timer=null, ticker=null, skew=0;
  const conn = { ok: true, lastOk: null };
  const alive = () => !disposed && document.body.contains(app);
  const onOnline = () => { tick(); }, onOffline = () => setConn(false, { code: 'OFFLINE', message: 'el dispositivo no tiene conexión' });   // «online» NO alcanza: confirma la próxima consulta exitosa
  const onVisible = () => { if (document.visibilityState === 'visible' && alive()) tick(); };
  const dispose=()=>{disposed=true;if(timer)clearInterval(timer);timer=null;if(ticker)ticker.stop();ticker=null;
    window.removeEventListener('online',onOnline);window.removeEventListener('offline',onOffline);document.removeEventListener('visibilitychange',onVisible);
    app.remove();window.removeEventListener('okd-com-cleanup',dispose);if(disposeCommercial===dispose)disposeCommercial=null;};
  disposeCommercial=dispose;window.addEventListener('okd-com-cleanup',dispose);
  // Permiso individual de recibos sin acceso a la configuración ni datos comerciales.
  const receiptsOnly = me.role !== 'ADMIN' && !['com.request','com.track','com.approve','com.view_all','com.review'].some(p => hasPerm(me,p))
    && (hasPerm(me,'rec.create') || hasPerm(me,'rec.treasury'));
  let cfg; try { cfg = receiptsOnly ? {} : await api.comConfig(); } catch (e) { $('#comMain').innerHTML = '<div class="note warn">' + esc(errMsg(e)) + '</div>'; return; }
  if(disposed)return;
  // 23/12 · RECIBOS DIGITALES: UNA consulta al entrar, solo si la persona puede cargar recibos, es Tesorería o Administración.
  // Sin el servidor actualizado o con el interruptor apagado no aparece nada (comportamiento actual).
  let rcfg = null;
  if ((hasPerm(me, 'rec.create') || hasPerm(me, 'rec.treasury') || cfg.is_admin) && api.recConfig) { try { rcfg = await api.recConfig(); } catch (e) { rcfg = null; } }
  if(disposed)return;
  const recOn = () => !!(rcfg && rcfg.enabled && (rcfg.can.create || rcfg.can.treasury || rcfg.can.audit));
  const recLabel = () => '🧾 Recibos' + (rcfg && rcfg.pending ? ' <b class="rx-cnt" data-rx-tabn>' + rcfg.pending + '</b>' : rcfg && rcfg.returned ? ' <b class="rx-cnt warn" data-rx-tabn>' + rcfg.returned + '</b>' : '');
  // la primera pestaña es la OPERATIVA de cada rol (el módulo abre ahí); el Historial va después de las de trabajo
  // 15/12: revisión comercial (revisor / Encargado comercial) y consulta total del Encargado comercial (sin Panel General: no configura)
  const revOn = () => !!(cfg.review && cfg.review.enabled);
  const tabs = [cfg.can_request && ['comercial', '✎ Nueva solicitud'], cfg.can_approve ? ['gerencia', '✓ Aprobaciones'] : (cfg.can_review || (cfg.can_view_all && revOn())) && ['gerencia', '✓ Revisión comercial'], cfg.can_track && ['despacho', '◎ Seguimiento'],
    (cfg.can_request || cfg.can_approve || cfg.is_admin || cfg.can_view_all) && ['historial', '▤ Historial'],
    (cfg.can_request || cfg.can_track || cfg.is_admin) && ['preaprob', '◈ Pre-aprobaciones'],   // E-CHEQ: consulta SOLO al abrirla o buscar (sin actualización automática)
    (cfg.can_request || cfg.is_admin || cfg.can_view_all) && ['cuotas', '$ Cuotas a cobrar'],   // 16/12: consulta SOLO al abrirla (sin actualización automática propia)
    (cfg.can_request || cfg.is_admin || cfg.can_view_all) && ['pagos', '▦ Comportamiento de pago'],
    cfg.is_admin && ['general', '⚙ Panel General'], (cfg.is_admin || cfg.can_view_all) && ['informes', '▥ Informes']].filter(Boolean);
  if (recOn()) tabs.splice(Math.min(tabs.length, 1), 0, ['recibos', '🧾 Recibos']);   // 23/12: DESPUÉS de la pestaña operativa del rol (nunca pasa a ser la primera)
  if (!tabs.length) { $('#comMain').textContent = 'Recibos digitales no disponible. Revisá la conexión y los permisos.'; return; }
  const plusOn = () => recOn() && (cfg.can_request || (rcfg && rcfg.can.create));   // solapa «+»: SOLO con recibos encendidos (si no, todo igual que hoy)
  const st = { tab: (new URLSearchParams((location.hash.split('?')[1] || '')).get('v')) || tabs[0][0], sel: null, client: null, kpi: null, type: 'FINANCIACION', search: '', open: false, invFilter: 'PENDIENTE' };
  if (!tabs.some(t => t[0] === st.tab)) st.tab = tabs[0][0];
  // HISTORIAL: filtros, alcance y posición se CONSERVAN al abrir un detalle y volver, al cambiar de pestaña y al recargar (sessionStorage, por usuario)
  const scopes = [cfg.can_request && ['MIS', 'Mis solicitudes'], cfg.can_approve && ['BANDEJA', 'Asignadas a mí'], (cfg.is_admin || cfg.can_view_all) && ['TODAS', 'Todas']].filter(Boolean);
  const HKEY = 'okd_com_hist_v1:' + me.id, H0 = { scope: scopes.length ? scopes[0][0] : 'MIS', f: {} };
  let saved = {}; try { saved = JSON.parse(sessionStorage.getItem(HKEY) || '{}'); } catch (e) { }
  st.hist = { scope: scopes.some(x => x[0] === saved.scope) ? saved.scope : H0.scope, f: saved.f || {}, items: [], cursor: null, has_more: false, loaded: false, detail: null, scroll: 0, err: null };
  const mailRequest=new URLSearchParams(location.hash.split('?')[1]||'').get('solicitud');
  if(st.tab==='historial'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(mailRequest||''))st.hist.detail={id:mailRequest};
  const saveHist = () => { try { sessionStorage.setItem(HKEY, JSON.stringify({ scope: st.hist.scope, f: st.hist.f })); } catch (e) { } };
  const toast = (msg, bad) => { const t = document.createElement('div'); t.className = 'toast' + (bad ? ' danger' : ''); t.textContent = msg; $('#comToast').appendChild(t); setTimeout(() => t.remove(), 4200); };
  // ---------- conexión y actualización automática (UN intervalo + UN contador por pantalla; se limpian al salir o cerrar sesión) ----------
  const clock = d => azHora(d.toISOString()) + ':' + String(new Date(d).getSeconds()).padStart(2, '0');
  const syncText = () => conn.lastOk ? 'Última consulta al servidor: ' + clock(conn.lastOk) + ' · se actualiza automáticamente' : 'Se actualiza automáticamente';
  // La conexión SOLO se da por recuperada con una consulta EXITOSA al servidor (nunca por el evento «online» del navegador)
  const isNet = e => !!e && (e.code === 'OFFLINE' || /fetch|network|sin conexi|timeout|load failed/i.test(String(e.message || '')));
  function setConn(ok, err) {
    if (disposed) return;
    if (ok && navigator.onLine === false) { ok = false; err = err || { code: 'OFFLINE', message: 'el dispositivo no tiene conexión' }; }   // sin red no se da por confirmado
    conn.ok = ok; if (ok) conn.lastOk = new Date();
    app.classList.toggle('az-offline', !ok);
    const b = $('#comConn');
    if (b) { b.hidden = ok; if (!ok) { const net = isNet(err); b.dataset.kind = net ? 'RED' : 'SERVIDOR';
      b.innerHTML = '<b>⚠ ' + (net ? 'Sin conexión con el servidor.' : 'No se pudo confirmar el estado con el servidor.') + '</b> La información en pantalla podría estar desactualizada' +
        (conn.lastOk ? ' (última consulta confirmada: ' + clock(conn.lastOk) + ')' : '') + '. Se reintenta automáticamente; el aviso se quita solo cuando el servidor responda.' +
        (err && err.message ? ' <span class="az-why">(' + esc(errMsg(err)) + ')</span>' : ''); } }
    host.querySelectorAll('[data-az-sync]').forEach(e => { e.textContent = ok ? syncText() : 'Sin confirmar con el servidor desde ' + (conn.lastOk ? clock(conn.lastOk) : 'el ingreso'); });
  }
  // reloj del servidor: si los registros son POSTERIORES al reloj del equipo, el contador se corrige para no mostrar tiempos negativos
  function learnSkew(L) {
    let mx = 0; (Array.isArray(L) ? L : [L]).filter(Boolean).forEach(x => [x.updated_at, ...(x.timeline || []).map(e => e.at)].forEach(a => { const t = Date.parse(a || ''); if (t > mx) mx = t; }));
    const d = mx - Date.now(); if (d > skew && d < 15 * 60e3) skew = d;
  }
  // aviso accesible (y discreto) cuando una solicitud cambia de estado por una confirmación del servidor
  function announce(before, after) {
    const prev = new Map((before || []).filter(Boolean).map(x => [x.id, x.status]));
    const ch = (after || []).filter(x => x && prev.has(x.id) && prev.get(x.id) !== x.status);
    if (!ch.length) return;
    const lbl = { PENDIENTE: 'Pendiente de aprobación', APROBADA: 'Aprobada', APROBADA_MOD: 'Aprobada con modificaciones', DEVUELTA: 'Devuelta a Comercial', RECHAZADA: 'Rechazada', CANCELADA: 'Retirada por Comercial', REVISION: 'Pendiente de revisión comercial', DEVUELTA_REVISION: 'Modificaciones solicitadas' };
    const msg = ch.slice(0, 3).map(x => x.number + ': ' + (lbl[x.status] || x.status)).join(' · ');
    const lv = $('#comLive'); if (lv) lv.textContent = 'Cambio de estado confirmado por el servidor. ' + msg;
    toast('Estado actualizado · ' + msg);
  }
  // ACTUALIZACIÓN AUTOMÁTICA: UN ciclo a la vez (si llega otro pedido mientras corre, se repite UNA vez al terminar);
  // cada ciclo hace la consulta de avisos + la de la vista visible. Éxito de TODAS → conexión confirmada; falla → aviso.
  let tickBusy = false, tickAgain = false; st.tickCount = 0;
  const alarmaParam = () => { const v = new URLSearchParams(location.hash.split('?')[1] || '').get('alarma_sol'); return v && /^[A-Za-z0-9-]{3,64}$/.test(v) ? v : null; };
  async function tick() {
    if (!alive() || st.locked || document.visibilityState === 'hidden') return;
    if (tickBusy) { tickAgain = true; return; }
    tickBusy = true;
    try { do { tickAgain = false; st.tickCount++; await tickOnce(); } while (tickAgain && alive() && !st.locked); }
    finally { tickBusy = false; }
  }
  async function tickOnce() {
    try { await pollBell(false); await refreshView(); setConn(true); }
    catch (e) { if (disposed) return; if (isForbidden(e)) lockOut(); else setConn(false, e); }
  }
  // SOLO el rechazo de acceso del servidor (sesión vigente / permisos) bloquea la vista; cualquier otra falla es «no se pudo confirmar»
  const isForbidden = e => !!e && (e.code === 'FORBIDDEN' || e.code === '42501' || /^FORBIDDEN\b/.test(String(e.message || '')));
  async function refreshView() {
    const al = alarmaParam();
    if (al) return refreshAlarmSol(al);
    if (st.tab === 'despacho') return refreshTrack();
    if (st.tab === 'gerencia') return refreshInbox();
    if (st.tab === 'historial' && st.hist.detail) return refreshHistDetail();
    if (st.tab === 'comercial') return refreshRecent(false);
  }
  // sesión revocada o permisos retirados: se DEJA de mostrar la información (nunca se sigue mostrando lo que ya no corresponde)
  function lockOut() {
    st.locked = true; finder?.close(); bellItems = []; seen.clear(); $('#comNav').replaceChildren(); if (ticker) ticker.stop();
    $('#comModal').innerHTML = '';
    $('#comMain').innerHTML = '<div class="note warn" data-az-locked><b>Tu sesión o tus permisos cambiaron.</b> La información de autorizaciones dejó de mostrarse. Volvé a ingresar o consultá a Administración.</div>';
    setConn(false, { code: 'FORBIDDEN', message: 'Acceso denegado por el servidor' });
  }
  const canReceipt=()=>!!(recOn()&&rcfg.can.create);
  const finder=cfg.can_request && api.comClienteFicha && !excParam() && !alarmaParam()
    ? crearBuscador({host,api,esc,docLabel,preBox,money:n=>'$ '+Number(n).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}),dmy,pill,canReceipt,lockOut,
      forbidden:isForbidden,dead:()=>!alive()||st.locked,
      pay:(x,today,again)=>modalRecibo({api,toast,modal:()=>$('#comModal')},x,today,again),
      async go(op,c,data,i,valid){
        if($('#comMain [data-okd-unsaved="1"]')&&!confirm('Hay datos sin guardar. ¿Querés descartarlos y continuar?'))return;
        if(op==='FINANCIACION'||op==='ECHEQ'||op==='use'){
          let kpi=null;
          if(op==='FINANCIACION'){
            try{kpi=await api.comKpi(c.id);}
            catch(e){if(!valid())return;if(isForbidden(e))return lockOut();kpi={base:'FINANCIACION_OTORGADA',status:'ERROR_CONSULTA',detail:'No se pudo consultar el KPI.'};}
          }
          if(!valid())return;
          Object.assign(st,{tab:'comercial',client:c,sel:null,type:op==='use'?'ECHEQ':op,kpi,pre:null,op:null});
        }else if(op==='receipt'&&canReceipt()&&data.entrega){
          st.tab='recibos';
          st.rec=Object.assign(st.rec||{},{sub:'carga',draft:null,sel:null,nuevo:true,desdeFicha:data.entrega});
        }else if(op==='due'){
          const x=data.cuotas[i];
          st.tab='cuotas';st.cuotas={scope:x.mine?'MIS':'TODAS',month:x.due.slice(0,7),filtro:'dia',sel:x.due,cfgOpen:false,focusId:x.id};
        }else if(op==='payment'){
          st.tab='pagos';st.pagos={dias:180,cli:c.id};
        }else if(op==='history'||op==='req'){
          st.tab='historial';st.hist={scope:cfg.can_view_all||cfg.is_admin?'TODAS':'MIS',f:{q:c.cuit||c.razon_social},detail:op==='req'?{id:data.solicitudes[i].id}:null,items:[],loaded:false,scroll:0,cursor:null,has_more:false,err:null};
        }else return;
        nav();await render();
      }}) : null;
  const nav = () => { finder?.close(); $('#comNav').innerHTML = (finder?lupa:'') + (plusOn() ? '<button type="button" class="tab rx-plus" id="comPlus" aria-haspopup="dialog" aria-label="Cargar nueva solicitud o nuevo recibo" title="Cargar">+</button>' : '') +
    tabs.map(([k, l]) => '<button type="button" class="tab ' + (st.tab === k ? 'active' : '') + '" data-tab="' + k + '">' + (k === 'recibos' ? recLabel() : l) + '</button>').join('') +
    '<button type="button" class="tab" id="comBell" title="Avisos">🔔 <span id="comBellN">0</span></button>';
    host.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { st.tab = b.dataset.tab; st.sel = null; nav(); render(); }); $('#comBell').hidden = receiptsOnly; $('#comBell').onclick = showBell;
    if(finder) $('#comFind').onclick=finder.toggle;
    const plus = $('#comPlus'); if (plus) plus.onclick = () => menuMas($('#comModal'), { solicitud: !!cfg.can_request, recibo: !!(rcfg && rcfg.can.create),
      onSolicitud: () => { st.tab = 'comercial'; st.sel = null; nav(); render(); },   // el formulario comercial REAL (avisos, revisión, E-CHEQ, alarmas y permisos de siempre)
      onRecibo: () => { st.tab = 'recibos'; st.rec = Object.assign(st.rec || {}, { sub: 'carga', draft: null, sel: null, desdeFicha:null, nuevo: true }); nav(); render(); } }); };
  // ---------- campana: avisos internos (y alerta de escritorio si el navegador lo permite) ----------
  let seen = new Set(), bellItems = [];
  async function pollBell(first) {
    if (disposed || st.locked) return;
    const items = await api.comNotifications();
    if (disposed || st.locked) return;
    bellItems = items;   // una falla se informa al ciclo (aviso de conexión); no se traga
    const unread = bellItems.filter(n => !n.read), n = $('#comBellN'); if (n) n.textContent = unread.length;
    unread.forEach(x => { if (!seen.has(x.id)) { seen.add(x.id); if (!first) { toast(x.title); try { if ('Notification' in window && Notification.permission === 'granted') new Notification('OK Despacho · ' + x.title, { body: x.body || '' }); } catch (e) { } } } });
  }
  function showBell() {
    if (disposed || st.locked) return;
    try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch (e) { }
    $('#comModal').innerHTML = '<div class="modalbg"><div class="modal"><div class="sectionhead"><h2>Avisos</h2><button class="btn outline" type="button" data-close>Cerrar</button></div>' +
      (bellItems.map(x => '<div class="note' + (x.read ? '' : ' warn') + '" style="margin:6px 0"><b>' + esc(x.title) + '</b><br><small>' + esc(x.body || '') + ' · ' + when(x.at) + '</small>' + (String(x.kind).startsWith('BAJA_FIN_')?'<br><button type="button" class="btn outline" data-fin-review="'+esc(x.request_id)+'">Ver en Cuotas a cobrar</button>':x.kind==='EXCEPCION_ADMIN'?'<br><button type="button" class="btn outline" data-exc-review="'+esc(x.request_id)+'">Ver solicitud</button>':'')+'</div>').join('') || '<p class="micro">Sin avisos.</p>') + '</div></div>';
    host.querySelectorAll('[data-fin-review]').forEach(b=>b.onclick=()=>{
      $('#comModal').innerHTML='';st.tab='cuotas';st.bajaAviso=b.dataset.finReview;nav();render();
    });
    host.querySelectorAll('[data-exc-review]').forEach(b=>b.onclick=()=>{
      $('#comModal').innerHTML='';
      st.tab='historial'; st.hist.detail={id:b.dataset.excReview}; nav(); render();
    });
    $('[data-close]').onclick = () => { $('#comModal').innerHTML = ''; tick(); };   // al cerrar se aplica lo que quedó pendiente
  }
  // ---------- vistas ----------
  async function render() {
    if(disposed)return;
    const viewSeq = st.viewSeq = (st.viewSeq || 0) + 1;
    if (st.locked) return; // sesión revocada: la navegación no puede restaurar información
    const m = $('#comMain');
    try {
      const excId = excParam();   // 23/12: enlace de excepción de Gerencia (para cualquier otra persona: acceso restringido, sin datos)
      if (excId) return await renderExcepcion(api, me, excId, m);
      const alarmaSol = new URLSearchParams(location.hash.split('?')[1] || '').get('alarma_sol');   // autorización abierta DESDE una alarma
      if (alarmaSol && /^[A-Za-z0-9-]{3,64}$/.test(alarmaSol)) return await vAlarmaSol(m, alarmaSol);
      if (st.tab === 'comercial') return await vComercial(m);
      if (st.tab === 'historial') return await vHistorial(m);
      if (st.tab === 'gerencia') return await vGerencia(m);
      if (st.tab === 'despacho') return await vDespacho(m);
      if (st.tab === 'general') return await vGeneral(m, viewSeq);
      if (st.tab === 'informes') return await vInformes(m, viewSeq);
      if (st.tab === 'preaprob') return await vPre(m, viewSeq);
      if (st.tab === 'recibos' && recOn()) {   // 23/12: recibos digitales (módulo aparte)
        const rctx = { api, me, rcfg, toast, state: st, modal: () => $('#comModal'), dead: () => disposed || st.locked || st.viewSeq !== viewSeq,
          fail: e => { if (isForbidden(e)) lockOut(); else if (!disposed) m.innerHTML = '<div class="note warn">' + esc(errMsg(e)) + '</div>'; } };
        const r = await vRecibos(m, rctx); if (rctx.rcfg !== rcfg) { rcfg = rctx.rcfg; nav(); } return r;
      }
      if (st.tab === 'cuotas' || st.tab === 'pagos') {   // 16/12: cuotas a cobrar / comportamiento de pago (módulo aparte)
        const cctx = { api, me, cfg, toast, state: st, modal: () => $('#comModal'), dead: () => disposed || st.locked || st.viewSeq !== viewSeq,
          fail: e => { if (isForbidden(e)) lockOut(); else if (!disposed) m.innerHTML = '<div class="note warn">' + esc(errMsg(e)) + '</div>'; } };
        return await (st.tab === 'cuotas' ? vCuotas : vPagos)(m, cctx);
      }
    } catch (e) { if (isForbidden(e)) { lockOut(); return; } if (!disposed && st.viewSeq === viewSeq) m.innerHTML = '<div class="note warn">' + esc(errMsg(e)) + '</div>'; }
  }
  // Recientes del Comercial: lista + detalle. Elegir una solicitud o recibir un cambio del servidor redibuja SOLO este bloque (el formulario no se toca)
  function recentHtml(mine) {
    const r = st.sel && mine.find(x => x.id === st.sel);
    return '<div class="requests">' + requestList(mine, st.sel) + '</div>' +
      (r ? '<div style="margin-top:14px">' + details(r, { notes: true, urgent: true, sync: syncText(), actions: r.status === 'DEVUELTA_REVISION' ? correctionHtml(r) : r.status === 'DEVUELTA' ? approvalNotice + '<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:12px"><input class="input" id="rComment" placeholder="Comentario (opcional)" maxlength="300"><button class="btn primary" type="button" id="rAccept">Aceptar cambios y reenviar a Gerencia</button><button class="btn outline" type="button" id="rWithdraw">Retirar solicitud</button></div>' + excButtonHtml(r) : excButtonHtml(r) }) + '</div>' : '');
  }
  function wireRecent(mine) {
    st.mineSig = signature(mine); st.mine = mine;
    const box = $('#cRecent'); if (!box) return;
    box.querySelectorAll('[data-select]').forEach(b => b.onclick = () => { st.sel = b.dataset.select; box.innerHTML = recentHtml(st.mine); wireRecent(st.mine); const d = box.querySelector('.az'); if (d && window.innerWidth < 950) d.scrollIntoView({ block: 'start' }); });
    const r = st.sel && mine.find(x => x.id === st.sel);
    if (r) wireExcButton(box, api, r, toast, () => refreshRecent(true));   // 23/12: «Solicitar excepción a Gerencia» (WhatsApp)
    if (r) wireUrgent(r, 'comercial');   // «Solicitar aprobación urgente» de SU solicitud (el servidor verifica que sea suya y esté pendiente)
    if (r && r.status === 'DEVUELTA_REVISION') wireCorrection(r, () => refreshRecent(true));
    if (r && r.status === 'DEVUELTA') {
      const go = async ok => { try { await api.comRespond(r.id, r.version, ok, $('#rComment').value.trim()); toast(ok ? 'Cambios aceptados: la solicitud volvió a Gerencia.' + approvalReminder : 'Solicitud retirada.'); await refreshRecent(true); } catch (e) { toast(errMsg(e), true); } };
      $('#rAccept').onclick = () => go(true); $('#rWithdraw').onclick = () => go(false);
    }
  }
  async function refreshRecent(force) {
    const box = $('#cRecent'); if (!box) return;
    const q = st.mineSeq = (st.mineSeq || 0) + 1, mine = await api.comList('MIS');
    if (disposed || !document.body.contains(box) || q !== st.mineSeq) return;
    learnSkew(mine);
    if (!force && signature(mine) === st.mineSig) return;
    if (!force && $('#rComment') && $('#rComment').value.trim()) return;   // hay un comentario escrito: no se pisa
    if (!force && $('[data-rv-fix][data-dirty]')) return;   // corrección a medio escribir: no se pisa
    announce(st.mine, mine); box.innerHTML = recentHtml(mine); wireRecent(mine);
  }
  async function vComercial(m) {
    const seq = st.viewSeq;
    const a = cfg.my_assignment, s = cfg.settings, mine = await api.comList('MIS'), r = st.sel && mine.find(x => x.id === st.sel);
    if (disposed || st.locked || seq !== st.viewSeq) return;
    const today = ymd(new Date()), maxK = Math.floor(s.fin_max_days / 7);
    m.innerHTML = head('ROL COMERCIAL', 'Nueva solicitud de autorización', 'Buscá el cliente, elegí el tipo, ingresá importe y plazo, y enviá. El KPI se calcula solo con las cargas de Depósito.') +
      '<div class="grid two"><section class="card"><div class="sectionhead"><h2>Cargar solicitud</h2></div>' +
      (!a ? '<div class="note warn">Administración todavía no te asignó sucursal o cartera. No podés enviar solicitudes hasta que lo haga.</div>' : '') +
      '<div class="selecttype"><button class="typebtn ' + (st.type === 'FINANCIACION' ? 'active' : '') + '" data-type="FINANCIACION" type="button">▤ Financiación propia<small>Cuotas, frecuencia y primer vencimiento</small></button>' +
      '<button class="typebtn ' + (st.type === 'ECHEQ' ? 'active' : '') + '" data-type="ECHEQ" type="button">▣ Aceptación de e-cheq<small>Emisor, importe y plazo</small></button></div>' +
      '<div class="fg"><label class="field spanall"><span>CLIENTE (nombre, razón social o CUIT)</span><input class="input" id="cSearch" autocomplete="off" placeholder="Ej.: TECNO o 30-50001091-2" value="' + esc(st.client ? st.client.razon_social : st.search) + '"><div id="cSugg"></div></label>' +
      '<label class="field"><span>CUIT O DNI DEL CLIENTE</span><input class="input" readonly id="cCuit" value="' + esc(st.client ? docLabel(st.client) : '') + '"></label>' +
      '<label class="field"><span>NÚMERO DE PEDIDO / REFERENCIA</span><input class="input" id="cOrder" placeholder="Ej.: 26940" maxlength="60"></label>' +
      (st.type === 'FINANCIACION' ? '<div id="cQuota" class="spanall" aria-live="polite"></div>' : '') +
      (st.type === 'FINANCIACION' ? '<div id="cKpi" class="spanall">' + (st.client ? kpiBox(st.kpi, 0) : '<p class="micro">Elegí un cliente para ver su KPI orientativo.</p>') + '</div>' : '') +
      (st.type === 'ECHEQ' ? '<div id="cPre" class="spanall" aria-live="polite">' + (st.client ? '<p class="micro">Consultando pre-aprobación…</p>' : '<p class="micro">Elegí un cliente para ver si tiene pre-aprobación de E-CHEQ vigente.</p>') + '</div>' : '') +
      '<div class="field"><span>' + (a && a.channel === 'CARTERA' ? 'CARTERA' : 'SUCURSAL') + '</span><div class="input" style="background:var(--soft)">' + esc(a ? (a.channel === 'CARTERA' ? 'Cartera · ' + (a.cartera_label || '') : a.branch === 'SAN_JUAN' ? 'San Juan' : 'Montecaseros') : '—') + '</div></div>' +
      '<div class="field"><span>RESPONSABLE DE APROBACIÓN</span><div class="input" style="background:var(--soft)"><b>' + esc(a && a.approver ? String(a.approver).split(' — ')[0] : '—') + '</b><small style="display:block;color:var(--mut)">Asignación automática</small></div></div>' +
      '<label class="field"><span>IMPORTE SOLICITADO (ARS)</span><input class="input" id="cAmount" inputmode="decimal" placeholder="Ej.: 2750000 o 597986,25">' + (st.type==='FINANCIACION'?'<small id="usdLive" style="color:var(--teal);font-weight:800" aria-live="polite"></small>':'') + '</label>' +
      (st.type === 'FINANCIACION' ? calForm('c', { k: 1, freq: '', first: '', base: arDate() })
        : '<label class="field"><span>VENCIMIENTO DEL E-CHEQ</span><input class="input" type="date" id="cDue" min="' + today + '" max="' + addDays(today, s.cheq_max_days) + '"></label><label class="field"><span>EMISOR (vacío = el mismo cliente)</span><input class="input" id="cIssuer" placeholder="Nombre del emisor"></label><label class="field"><span>CUIT DEL EMISOR</span><input class="input" id="cIssuerCuit" inputmode="numeric" placeholder="Opcional"></label>') +
      '<label class="field spanall"><span>OBSERVACIONES (opcional)</span><textarea class="input" id="cNotes" rows="2" maxlength="600" placeholder="Información adicional para quien autoriza"></textarea></label></div>' +
      approvalNotice +
      '<button class="btn primary wfull" type="button" id="cSend"' + (a ? '' : ' disabled') + '>' + (st.type === 'FINANCIACION' && revOn() && !cfg.review.absent_now && cfg.review.reviewer && String(cfg.review.reviewer).split(' — ')[0] !== me.full_name ? 'Enviar solicitud a revisión de ' + esc(String(cfg.review.reviewer).split(' — ')[0]) : 'Enviar solicitud a ' + esc(a && a.approver ? String(a.approver).split(' — ')[0] : 'aprobación')) + '</button>' +
      '<p class="micro">El correo al aprobador queda preparado (sin envío real hasta su autorización). La alerta interna le llega al instante.</p></section>' +
      '<section class="card"><div class="sectionhead"><h2>Recientes</h2><button class="btn outline" type="button" id="goHist">▤ Ver historial completo</button></div><div id="cRecent">' + recentHtml(mine) + '</div></section></div>';
    host.querySelectorAll('[data-type]').forEach(b => b.onclick = () => { st.type = b.dataset.type; render(); });
    if ($('#goHist')) $('#goHist').onclick = () => { st.tab = 'historial'; nav(); render(); };
    wireRecent(mine);
    // FINANCIACIÓN: calendario en vivo con la MISMA regla que el servidor; el envío se bloquea mientras sea inválido (lo cargado se conserva)
    const amountOf = () => parseImporte(($('#cAmount') || {}).value);
    let cal = null;
    const sendState = () => { const b = $('#cSend'); if (!b || !a) return; const blk = st.type === 'FINANCIACION' && !(cal && cal.ok); b.disabled = blk; b.title = blk && cal ? cal.error.message : ''; };
    const calUpd = $('#cSched') ? calWire('c', arDate(), amountOf, c => { cal = c; sendState(); }) : null;
    const drawKpi = () => { const kb = $('#cKpi'); if (kb && st.client) kb.innerHTML = kpiBox(st.kpi, amountOf()); };
    // 15/12: cupo de financiación propia (beta) · UNA consulta al abrir el formulario; al escribir el importe solo se redibuja
    const drawQuota = () => { const qb = $('#cQuota'); if (qb) qb.innerHTML = quotaBox(st.quota, amountOf(), { compact: true }); };
    if (st.type === 'FINANCIACION' && api.comFinQuotaStatus) api.comFinQuotaStatus().then(q => { if (disposed || seq !== st.viewSeq) return; st.quota = q; drawQuota(); }).catch(e => { if (isForbidden(e)) { lockOut(); return; } if (disposed || seq !== st.viewSeq) return; st.quota = { error: true }; drawQuota(); });   // sin respuesta: se avisa y se puede continuar
    const sched = () => { if ($('#usdLive')) $('#usdLive').textContent = usdLabel(amountOf(),cfg.settings.usd_ars); if (calUpd) calUpd(); drawQuota(); const kb = $('#cKpi'); if (kb && st.client && !kpiRango(kb, amountOf())) drawKpi(); sendState(); };   // al escribir el monto: solo barra y texto, sin otra consulta
    if ($('#cAmount')) $('#cAmount').oninput = sched; drawKpi(); sched();
    // actualización de la app con el formulario abierto: mientras haya datos escritos y sin enviar, la recarga se POSTERGA (main.js · busy)
    { const card = $('#cSend') && $('#cSend').closest('section'), dirty = () => ['#cSearch', '#cOrder', '#cAmount', '#cNotes', '#cFirst'].some(k => $(k) && $(k).value.trim());
      if (card) card.addEventListener('input', () => { if (dirty()) card.setAttribute('data-okd-unsaved', '1'); else card.removeAttribute('data-okd-unsaved'); }); }
    // búsqueda en el SERVIDOR con sugerencias; nombre y CUIT salen SOLO del cliente elegido (vinculados)
    let tmr; const inp = $('#cSearch');
    inp.oninput = () => { st.client = null; st.kpi = null; st.pre = null; $('#cCuit').value = ''; st.search = inp.value; if ($('#cPre')) $('#cPre').innerHTML = '<p class="micro">Elegí un cliente para ver si tiene pre-aprobación de E-CHEQ vigente.</p>'; if ($('#cKpi')) $('#cKpi').innerHTML = '<p class="micro">Elegí un cliente para ver su KPI orientativo.</p>'; clearTimeout(tmr); tmr = setTimeout(suggest, 250); };
    async function suggest() {
      const q = inp.value.trim(), box = $('#cSugg'); if (q.length < 2) { box.innerHTML = ''; return; }
      let L = []; try { L = await api.comSearchClients(q); } catch (e) { if (isForbidden(e)) { lockOut(); return; } box.innerHTML = '<div class="note warn">' + esc(errMsg(e)) + '</div>'; return; }
      if (inp.value.trim() !== q) return;
      box.innerHTML = L.length ? '<div class="sugg">' + L.map((c, i) => '<button type="button" data-cli="' + i + '"' + (c.selectable ? '' : ' disabled') + '><b>' + esc(c.razon_social) + '</b>' + (c.nombre ? ' · ' + esc(c.nombre) : '') +
        '<small>' + esc(c.cuit ? 'CUIT ' + c.cuit : c.doc_type + ' ' + (c.doc_number || '—')) + (c.localidad ? ' · ' + esc(c.localidad) : '') + (c.selectable ? '' : ' · EN REVISIÓN: ' + esc((c.review_reasons || []).join(', '))) + '</small></button>').join('') + '</div>'
        : '<div class="note warn"><b>CLIENTE NO ENCONTRADO.</b> Pedí a Administración que lo incorpore o corrija en el padrón (Panel General → Padrón de clientes). No cargues datos a mano.</div>';
      box.querySelectorAll('[data-cli]').forEach(b => b.onclick = async () => {
        const c = L[+b.dataset.cli]; st.client = c; inp.value = c.razon_social; box.innerHTML = ''; $('#cCuit').value = docLabel(c);
        if (st.type === 'ECHEQ') loadPre();
        if (st.type === 'FINANCIACION') { try { st.kpi = await api.comKpi(c.id); } catch (e) { if (isForbidden(e)) { lockOut(); return; } st.kpi = { base: 'FINANCIACION_OTORGADA', status: 'ERROR_CONSULTA', detail: 'No se pudo consultar el importe de financiación del mes anterior.' }; } drawKpi(); sched(); }
      });
    }
    // PRE-APROBACIÓN E-CHEQ del cliente elegido: UNA consulta al elegirlo (el servidor calcula el estado en ese momento)
    async function loadPre() {
      const box = $('#cPre'), cl = st.client; if (!box || !cl) return;
      box.innerHTML = '<p class="micro">Consultando pre-aprobación…</p>';
      let p; try { p = await api.comEcheqStatus(cl.id); } catch (e) { if (isForbidden(e)) { lockOut(); return; } if (st.client === cl) box.innerHTML = '<div class="note warn">No se pudo consultar la pre-aprobación: ' + esc(errMsg(e)) + '. Enviá la solicitud de autorización.</div>'; return; }
      if (disposed || st.client !== cl || !document.body.contains(box)) return;
      st.pre = p; box.innerHTML = preBox(p, true);
      const ub = box.querySelector('[data-pre-use]'); if (ub) ub.onclick = usePre;
    }
    async function usePre() {
      const cl = st.client, p = st.pre; if (!cl || !p || p.status !== 'APROBADO') return;
      const amount = parseImporte($('#cAmount').value); if (!amount) { toast('Ingresá el importe del E-CHEQ.', true); return; }
      const t = { amount, due_date: $('#cDue').value, issuer_name: $('#cIssuer').value.trim(), issuer_cuit: $('#cIssuerCuit').value.trim() }, order = $('#cOrder').value.trim();
      if (!confirm('¿Registrar el uso de la pre-aprobación de ' + cl.razon_social + '?\n\nNo se envía una nueva solicitud por la revisión de 60 días y el vencimiento NO se renueva (sigue siendo el ' + dmy(p.valid_until) + ').')) return;
      const b = $('[data-pre-use]'); if (b) b.disabled = true;
      try { const r = await api.comEcheqUse(cl.id, order, t, opFor(JSON.stringify(['PRE', cl.id, order, t])));
        st.op = null; toast('Uso de pre-aprobación registrado' + (r.repeated ? ' (ya estaba registrado)' : '') + '. Vigencia sin cambios: hasta ' + dmy(r.valid_until) + '.');
        const box = $('#cPre'); if (box) box.insertAdjacentHTML('beforeend', '<div class="note good" data-pre-used style="margin-top:8px">Uso registrado' + (order ? ' · pedido ' + esc(order) : '') + ' · ' + money(amount) + '. La pre-aprobación vence igual el <b>' + dmy(r.valid_until) + '</b>.</div>'); }
      catch (e) { if (isForbidden(e) && !/Comercial/.test(errMsg(e))) { lockOut(); return; } toast(errMsg(e), true); }
      finally { if (b) b.disabled = false; }
    }
    if (st.type === 'ECHEQ' && st.client) loadPre();
    // misma solicitud ⇒ mismo identificador de operación hasta que el servidor confirme: un reintento tras perder la respuesta no duplica
    const opFor = sig => { if (!st.op || st.op.sig !== sig) st.op = { sig, id: 'com-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random()) }; return st.op.id; };
    $('#cSend').onclick = async () => {
      if (!st.client) { toast('Elegí el cliente de la lista (el CUIT se completa solo).', true); return; }
      const amount = parseImporte($('#cAmount').value); if (!amount) { toast('Ingresá el importe.', true); return; }
      if (st.type === 'FINANCIACION' && !(cal && cal.ok)) { toast(cal ? cal.error.message : 'Completá el calendario de pago.', true); return; }
      const k = Number($('#cInst') ? $('#cInst').value : 0);
      const t = st.type === 'FINANCIACION' ? { amount, installments: k, first_due: $('#cFirst').value, ...(k > 1 ? { frequency: $('#cFreq').value } : {}) } : { amount, due_date: $('#cDue').value, issuer_name: $('#cIssuer').value.trim(), issuer_cuit: $('#cIssuerCuit').value.trim() };
      const b = $('#cSend'); b.disabled = true;
      try { const res = await api.comCreate(st.type, st.client.id, $('#cOrder').value.trim(), t, $('#cNotes').value.trim(), opFor(JSON.stringify([st.type, st.client.id, $('#cOrder').value.trim(), t, $('#cNotes').value.trim()])));
        st.op = null;
        toast('Solicitud ' + res.number + ' enviada' + (res.approver ? ' a ' + String(res.approver).split(' — ')[0] : '') + '.' + approvalReminder); st.client = null; st.kpi = null; st.search = ''; st.sel = res.id; render(); }
      catch (e) { toast(errMsg(e), true); b.disabled = false; }
    };
  }
  // ---------- HISTORIAL COMPLETO (paginación por cursor en el servidor; el alcance lo decide el servidor) ----------
  const HST = ['PENDIENTE', 'DEVUELTA', 'APROBADA', 'APROBADA_MOD', 'RECHAZADA', 'CANCELADA', ...(cfg.review ? ['REVISION', 'DEVUELTA_REVISION'] : [])];
  // N-V4-04: cada búsqueda nueva (filtros, alcance, limpiar) recibe un NÚMERO DE CONSULTA; toda respuesta de una consulta anterior se DESCARTA
  // (no toca filas, cursor ni estado) y «Cargar más» no se superpone ni mezcla cursores de otra búsqueda
  async function histLoad(reset) {
    const H = st.hist;
    if (reset) { H.q = (H.q || 0) + 1; H.items = []; H.cursor = null; H.has_more = false; H.loadingMore = false; }
    else { if (H.loadingMore || !H.cursor) return; H.loadingMore = true; }
    const q = H.q || 0, cursor = reset ? null : H.cursor, f = { ...H.f, status: H.f.status ? [H.f.status] : undefined }; H.err = null;
    try { const r = await api.comHistory(H.scope, f, cursor, 25);
      if (disposed || q !== H.q) return;   // respuesta de una consulta anterior: se descarta
      const seen = new Set(H.items.map(x => x.id)); H.items = H.items.concat((r.items || []).filter(x => !seen.has(x.id))); H.cursor = r.next_cursor; H.has_more = !!r.has_more; H.loaded = true; }
    catch (e) { if (isForbidden(e)) { lockOut(); throw e; } if (q === H.q) { H.err = errMsg(e); H.loaded = true; } }
    finally { if (!reset && q === H.q) H.loadingMore = false; }
  }
  async function vHistorial(m) {
    const seq = st.viewSeq;
    const H = st.hist;
    if (H.detail) return histDetail(m);
    if (!H.loaded) await histLoad(true);
    if (disposed || st.locked || seq !== st.viewSeq) return;
    const f = H.f, sc = scopes.find(x => x[0] === H.scope) || ['MIS', 'Mis solicitudes'];
    m.innerHTML = head('HISTORIAL', esc(sc[1]), H.scope === 'MIS' ? 'Todas tus solicitudes, también las cerradas. Solo ves las tuyas.' : H.scope === 'BANDEJA' ? 'Solicitudes asignadas a vos.' : 'Todas las solicitudes del módulo.') +
      '<section class="card hist-f"><div class="fg">' +
      (scopes.length > 1 ? '<label class="field"><span>ALCANCE</span><select id="hScope">' + scopes.map(([k, l]) => '<option value="' + k + '"' + (k === H.scope ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select></label>' : '') +
      '<label class="field"><span>CLIENTE (razón social o CUIT)</span><input class="input" id="hQ" value="' + esc(f.q || '') + '" autocomplete="off"></label>' +
      '<label class="field"><span>N.º DE PEDIDO</span><input class="input" id="hOrder" value="' + esc(f.order_ref || '') + '"></label>' +
      '<label class="field"><span>N.º DE SOLICITUD</span><input class="input" id="hNum" value="' + esc(f.number || '') + '" placeholder="AUT-…"></label>' +
      '<label class="field"><span>DESDE</span><input class="input" type="date" id="hFrom" value="' + esc(f.from || '') + '"></label>' +
      '<label class="field"><span>HASTA</span><input class="input" type="date" id="hTo" value="' + esc(f.to || '') + '"></label>' +
      '<label class="field"><span>ESTADO</span><select id="hSt"><option value="">Todos</option>' + HST.map(x => '<option value="' + x + '"' + (f.status === x ? ' selected' : '') + '>' + esc((ST[x] || [, x])[1]) + '</option>').join('') + '</select></label>' +
      '<label class="field"><span>TIPO</span><select id="hKind"><option value="">Todos</option><option value="FINANCIACION"' + (f.kind === 'FINANCIACION' ? ' selected' : '') + '>Financiación propia</option><option value="ECHEQ"' + (f.kind === 'ECHEQ' ? ' selected' : '') + '>Aceptación de e-cheq</option></select></label>' +
      '</div><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn primary" type="button" id="hGo">Buscar</button><button class="btn outline" type="button" id="hClear">Limpiar filtros</button></div></section>' +
      (H.err ? '<div class="note warn" id="hErr" style="margin-top:10px"><b>No se pudo cargar el historial:</b> ' + esc(H.err) + ' <button class="btn outline" type="button" id="hRetry">Reintentar</button></div>' : '') +
      '<p class="micro" id="hCount" style="margin:10px 0">' + H.items.length + ' solicitud(es) cargada(s) · ' + (H.has_more ? '<b>quedan más resultados</b>' : 'no hay más resultados') + '</p>' +
      '<div class="hist-list" id="hList">' + (H.items.length ? H.items.map(x => '<button type="button" class="hist-item" data-hid="' + esc(x.id) + '">' +
        '<div class="hist-top"><b>' + requestNumber(x) + '</b> ' + pill(x.status) + '</div>' +
        '<div class="hist-cli">' + esc(x.client || '—') + '</div>' +
        '<div class="hist-meta">Pedido ' + esc(x.order_ref || '—') + ' · ' + (x.kind === 'ECHEQ' ? 'E-cheq' : 'Financiación') + ' · ' + money(x.amount) + fxInfo(x,x.amount) + '</div>' +
        '<div class="hist-meta">Creada ' + when(x.created_at) + ' · Aprobador: ' + esc(String(x.assigned_approver || '—').split(' — ')[0]) + ' · Últ. modificación ' + when(x.updated_at) + '</div></button>').join('')
        : (H.err ? '' : '<p class="micro">Sin solicitudes para estos filtros.</p>')) + '</div>' +
      (H.has_more ? '<button class="btn outline wfull" type="button" id="hMore" style="margin-top:10px">Cargar más</button>' : '');
    const read = () => ({ q: $('#hQ').value.trim(), order_ref: $('#hOrder').value.trim(), number: $('#hNum').value.trim(), from: $('#hFrom').value, to: $('#hTo').value, status: $('#hSt').value, kind: $('#hKind').value });
    const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v));
    $('#hGo').onclick = async () => { H.f = clean(read()); saveHist(); const p = histLoad(true), q = H.q; await p; if (q === H.q) render(); };   // solo dibuja la consulta VIGENTE
    $('#hClear').onclick = async () => { H.f = {}; saveHist(); const p = histLoad(true), q = H.q; await p; if (q === H.q) render(); };
    [ '#hQ', '#hOrder', '#hNum' ].forEach(k => { $(k).onkeydown = e => { if (e.key === 'Enter') $('#hGo').click(); }; });
    if ($('#hScope')) $('#hScope').onchange = async () => { H.scope = $('#hScope').value; saveHist(); const p = histLoad(true), q = H.q; await p; if (q === H.q) render(); };
    if ($('#hRetry')) $('#hRetry').onclick = async () => { await histLoad(!H.items.length); render(); };
    if ($('#hMore')) $('#hMore').onclick = async () => { if (H.loadingMore) return; const b = $('#hMore'); b.disabled = true; const y = window.scrollY, q = H.q; await histLoad(false); if (q !== H.q) return; await render(); window.scrollTo(0, y); };
    host.querySelectorAll('[data-hid]').forEach(b => b.onclick = async () => { H.scroll = window.scrollY; H.detail = { id: b.dataset.hid }; await render(); window.scrollTo(0, 0); });
    if (H.restoreScroll != null) { const y = H.restoreScroll; H.restoreScroll = null; requestAnimationFrame(() => window.scrollTo(0, y)); }
  }
  function recoverHtml(r) {
    return cfg.is_admin && r?.kind === 'FINANCIACION' && r.status === 'RECHAZADA' && typeof api._rpc === 'function'
      ? '<button type="button" class="btn primary" style="background:#08754e;color:white;margin-top:12px" data-recover-fin>↻ Recuperar</button>' : '';
  }
  function wireRecover(root, r) {
    const button = root.querySelector('[data-recover-fin]');
    if (!button || !recoverHtml(r)) return;
    button.onclick = () => {
      const d = document.createElement('dialog');
      d.style.cssText = 'width:min(440px,92vw);box-sizing:border-box;padding:22px;border:0;border-radius:16px;color:#102b33;box-shadow:0 14px 80px #001d3640';
      d.innerHTML = '<form><h2 style="margin-top:0">Recuperar financiación</h2><b></b>' +
        '<p>La solicitud volverá a la bandeja para una nueva decisión. El rechazo quedará en el historial.</p>' +
        '<label class="field"><span>Observaciones (opcional)</span><textarea autofocus class="input" rows="4" maxlength="600" placeholder="¿Qué cambió desde el rechazo?"></textarea></label>' +
        '<small>La observación será visible en el historial de la solicitud.</small><p role="alert" style="color:#a22"></p>' +
        '<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn outline">Cancelar</button><button class="btn primary" type="submit">Confirmar recuperación</button></div></form>';
      d.querySelector('b').textContent = [r.number,r.client?.razon_social].filter(Boolean).join(' · ');
      document.body.append(d);
      d.onclose = () => d.remove();
      d.querySelector('button').onclick = () => d.close();
      const form = d.querySelector('form'), note = d.querySelector('textarea');
      let busy = false;
      d.oncancel = e => { if (busy) e.preventDefault(); };
      form.onsubmit = async e => {
        e.preventDefault();
        if (busy || disposed || st.locked) return;
        busy = true;
        for (const el of form.elements) el.disabled = true;
        let res;
        try {
          res = await api._rpc('com_recover_financing', {p_id:r.id,p_version:r.version,p_note:note.value.trim() || null});
        } catch (error) {
          busy = false;
          for (const el of form.elements) el.disabled = false;
          d.querySelector('[role=alert]').textContent = errMsg(error);
          return;
        }
        d.close();
        if (disposed || st.locked) return;
        st.hist.loaded = false;
        st.hist.detailSig = null;
        if (st.tab === 'gerencia') {
          st.revFilter = 'PENDIENTES';
          st.invFilter = 'PENDIENTE';
          st.sel = r.id;
          st.inboxLost = null;
        }
        toast('Solicitud recuperada · ' + (res.status === 'REVISION' ? 'Pendiente de revisión comercial' : 'Pendiente de Administración'));
        await render();
      };
      d.showModal();
    };
  }
  async function histDetail(m, pre) {
    const seq = st.viewSeq, H = st.hist, id = H.detail.id;
    let r = pre || null, err = null; if (!r) { try { r = await api.comRequestDetail(id); setConn(true); learnSkew(r); } catch (e) { if (isForbidden(e)) { lockOut(); return; } err = errMsg(e); } }
    if (disposed || st.locked || seq !== st.viewSeq || !H.detail || H.detail.id !== id) return;
    H.detailSig = r ? signature(r) : null; H.detailR = r;
    m.innerHTML = '<button class="btn outline" type="button" id="hBack">← Volver al listado</button>' +
      (err ? '<div class="note warn" style="margin-top:10px">' + esc(err) + '</div>' : '<div style="margin-top:12px" class="card az-card">' + details(r, { notes: true, urgent: !!urgWho(), sync: syncText(),
        actions: recoverHtml(r) + (r.status === 'DEVUELTA_REVISION' && r.review && r.review.mine ? correctionHtml(r) : revActionsHtml(r)) + (adminExcHtml(r) || (urgWho() === 'comercial' ? excButtonHtml(r) : '')) }) + '</div>');
    if (r && urgWho()) wireUrgent(r, urgWho());
    if (r && r.status === 'DEVUELTA_REVISION' && r.review && r.review.mine) wireCorrection(r, () => histDetail(m));
    if (r) wireRevActions(r, () => histDetail(m));
    if (r) wireRecover(m, r);
    if (r) wireExcButton(m, api, r, toast, () => { H.detailSig = null; histDetail(m); });   // 23/12
    $('#hBack').onclick = () => { H.detail = null; H.detailSig = null; H.restoreScroll = H.scroll; render(); };   // vuelve SIN recargar: mismos filtros, mismo listado y posición
  }
  // quién pide la urgencia desde el Historial: el Comercial en «Mis solicitudes»; Despacho/Administrador como en Seguimiento
  function urgWho() { const sc = st.hist && st.hist.scope; if (cfg.can_request && (!sc || sc === 'MIS')) return 'comercial'; return cfg.can_track || cfg.is_admin ? 'despacho' : null; }
  async function refreshHistDetail() {
    const H = st.hist; if (!H.detail || !H.detailSig) return; const id = H.detail.id;
    const r = await api.comRequestDetail(id);
    if (disposed || st.tab !== 'historial' || !H.detail || H.detail.id !== id) return;
    learnSkew(r);
    if (signature(r) === H.detailSig) return;
    announce([H.detailR], [r]); await keepView(() => histDetail($('#comMain'), r));
  }
  // redibuja conservando posición, foco y cursor
  async function keepView(fn) {
    const ae = document.activeElement, fid = ae && host.contains(ae) && ae.id ? ae.id : null, caret = fid && ae.setSelectionRange && typeof ae.selectionStart === 'number' ? ae.selectionStart : null, y = window.scrollY;
    await fn(); window.scrollTo(0, y);
    const el = fid && $('#' + fid); if (el) { el.focus({ preventScroll: true }); if (caret != null && el.setSelectionRange) try { el.setSelectionRange(caret, caret); } catch (e) { } }
  }
  async function refreshInbox() {
    const q = st.inboxSeq = (st.inboxSeq || 0) + 1, all = await inboxLoad();
    if (disposed || q !== st.inboxSeq || st.tab !== 'gerencia') return;
    learnSkew(all); st.inboxPrevLost = st.inboxLost; await resolveLostInbox(all); if (disposed || q !== st.inboxSeq) return;
    if (signature(all) + signature(st.inboxLost) === st.inboxSig) return;
    const mod = $('#comModal [data-dec-for]');
    if (mod) {   // ventana de decisión ABIERTA: no se cierra ni se pisa; si SU solicitud cambió, se avisa y se bloquea confirmar
      const rid = mod.dataset.decFor, now = all.find(x => x.id === rid) || (st.inboxLost && st.inboxLost.id === rid ? st.inboxLost : null);
      if ((!now || now.status !== (mod.dataset.decStatus || 'PENDIENTE') || String(now.version) !== mod.dataset.decVersion) && !mod.querySelector('[data-dec-stale]')) {
        mod.insertAdjacentHTML('afterbegin', '<div class="note warn" data-dec-stale role="alert"><b>Esta solicitud cambió en el servidor' + (now ? ' (estado actual: ' + esc((ST[now.status] || [, now.status])[1]) + ')' : '') + '.</b> Cerrá esta ventana: la decisión ya no se puede confirmar con los datos mostrados.</div>');
        mod.dataset.decStale = '1'; const g = mod.querySelector('#dGo'); if (g) { g.disabled = true; g.title = 'La solicitud cambió en el servidor. Cerrá esta ventana.'; }
      }
      return;   // la bandeja se actualiza al cerrar la ventana
    }
    if ($('#comModal').innerHTML.trim()) return;   // otra ventana del módulo abierta: se aplica al cerrarla
    announce([...(st.inboxL || []), st.inboxPrevLost], [...all, st.inboxLost]); await keepView(() => vGerencia($('#comMain'), all));
  }
  // la elegida salió del filtro «Pendientes» (resuelta en otra sesión): se trae SOLO esa con el detalle que el aprobador ya puede ver
  async function resolveLostInbox(all) {
    if (!st.sel || all.some(x => x.id === st.sel)) { st.inboxLost = null; return; }
    if (!(st.inboxL || []).some(x => x.id === st.sel) && !(st.inboxLost && st.inboxLost.id === st.sel)) return;
    try { st.inboxLost = await api.comRequestDetail(st.sel); } catch (e) { if (isForbidden(e)) throw e; st.inboxLost = null; }
  }
  async function vGerencia(m, pre) {
    const viewSeq = st.viewSeq;
    let all = pre;
    if (!all) { const q = st.inboxSeq = (st.inboxSeq || 0) + 1; all = await inboxLoad(); if (disposed || q !== st.inboxSeq) return; setConn(true); learnSkew(all); }
    if (disposed || st.locked || st.tab !== 'gerencia' || viewSeq !== st.viewSeq) return;
    const pend = all.filter(x => adminPending(x) || x.status === 'PENDIENTE' || x.status === 'REVISION').length;
    let r = st.sel && all.find(x => x.id === st.sel), lost = null;
    if (st.sel && !r && st.inboxLost && st.inboxLost.id === st.sel) r = lost = st.inboxLost; else if (!r) { st.inboxLost = null; r = all[0]; }
    st.sel = r ? r.id : null; st.inboxL = all; st.inboxSig = signature(all) + signature(st.inboxLost);
    let fin = ''; if (r && cfg.can_approve) { try { const f = await api.comClientFinance(r.client.id); if (f && f.cc_disponible !== undefined) { const nv = f.cc_verificacion !== 'VERIFICADO';   // punto 4: el saldo importado se muestra con su ORIGEN y su estado de VERIFICACIÓN
        fin = '<div class="fin-box" data-cc-verif="' + (nv ? 'NO_VERIFICADO' : 'VERIFICADO') + '"><span class="label">SALDO DE CUENTA CORRIENTE INFORMADO POR CIANBOX · ' + (nv ? '<b style="color:#b42318">NO VERIFICADO (no conciliado)</b>' : 'VERIFICADO') + '</span>' +
          '<div><b>' + (f.cc_disponible ? money(f.cc_saldo) : 'Sin dato') + '</b> <small class="micro">· corte ' + esc(f.cc_fecha_corte || when(f.cc_fecha)) + (f.cc_archivo ? ' · archivo ' + esc(f.cc_archivo) : '') + '</small></div>' +
          '<small class="micro">Complementario: no es facturación ni el importe solicitado o autorizado.</small>' +
          (f.pendientes && f.pendientes.length ? '<small class="micro">Saldo informado por comprobante' + (nv ? ' (no verificado)' : '') + ': ' + f.pendientes.slice(0, 6).map(p => esc(p.comprobante) + ' ' + money(p.saldo)).join(' · ') + '</small>' : '') + '</div>'; } } catch (e) { if (isForbidden(e)) throw e; } }
    if (disposed || st.locked || st.tab !== 'gerencia' || viewSeq !== st.viewSeq) return;
    const sup = r && r.assigned_approver_id !== me.id;
    const actions = r && r.status === 'PENDIENTE' && cfg.can_approve ? (sup ? '<div class="note warn" style="margin-top:12px">Asignada a <b>' + esc(r.assigned_approver) + '</b>. Vas a resolver como <b>Administrador General (suplencia)</b>: queda registrado.</div>' : '') +
      '<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn primary" type="button" data-dec="APROBAR">✓ Aprobar</button><button class="btn secondary" type="button" data-dec="APROBAR_CON_CAMBIOS">Aprobar con cambios</button><button class="btn outline" type="button" data-dec="DEVOLVER">Devolver</button><button class="btn danger" type="button" data-dec="RECHAZAR">Rechazar</button></div>' : revActionsHtml(r);
    const revMode = revOn(), soloRev = !cfg.can_approve;
    m.innerHTML = (soloRev ? head('REVISIÓN COMERCIAL', 'Revisión comercial previa a Administración', cfg.can_review ? 'Revisá cada solicitud: aprobala y enviala a Administración, devolvela para modificar o rechazala. Tu aprobación no habilita el despacho.' : 'Consulta de las solicitudes del módulo comercial (solo lectura).', '<span class="pill pending">' + pend + ' pendientes</span>')
      : head('ROL GERENCIA / TESORERÍA', 'Aprobaciones recibidas', cfg.is_admin ? 'Como Administrador General ves también las pendientes de otros aprobadores y podés resolverlas (suplencia).' + (revMode ? ' Con la revisión comercial activa ves también las que están en revisión (sin avisos ni alarmas en esa etapa).' : '') : 'Solicitudes asignadas a vos. Cada decisión queda en la trazabilidad.',
      '<span class="pill pending">' + pend + ' pendientes</span>')) +
      (revMode && (soloRev || cfg.is_admin) ? revInfoHtml() : '') +
      '<div class="grid two az-layout"><section class="card"><div class="sectionhead"><h2>Bandeja de solicitudes</h2>' + (revMode ? '<select id="gFilter">' + REV_FILTERS.map(([k, l]) => '<option value="' + k + '"' + (revFilter() === k ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>'
        : '<select id="gFilter"><option value="PENDIENTE"' + (st.invFilter === 'PENDIENTE' ? ' selected' : '') + '>Pendientes</option><option value="TODAS"' + (st.invFilter === 'TODAS' ? ' selected' : '') + '>Todas</option></select>') + '</div>' +
      '<div class="requests">' + requestList(all, r && r.id, me.id) + '</div></section><section class="card" id="gDetail">' + (lost ? '<div class="note warn" data-az-lost style="margin-bottom:12px">La solicitud ' + esc(lost.number) + ' cambió de estado y ya no figura en «Pendientes». Se sigue mostrando hasta que elijas otra.</div>' : '') + (r ? details(r, { kpi: true, finance: fin, actions: recoverHtml(r)+(actions||"")+adminExcHtml(r), notes: true, sync: syncText() }) : '<p class="micro">Sin solicitudes.</p>') + '</section></div>';
    $('#gFilter').onchange = e => { if (revMode) st.revFilter = e.target.value; else st.invFilter = e.target.value; st.sel = null; st.inboxLost = null; render(); };
    if (r) wireRevActions(r, () => render());
    if (r) wireRecover($('#gDetail'), r);
    if (r && adminExcHtml(r)) wireExcButton($('#gDetail'),api,r,toast,()=>{st.inboxLost=null;st.sel=null;render();});
    host.querySelectorAll('[data-select]').forEach(b => b.onclick = () => { st.sel = b.dataset.select; st.inboxLost = null; vGerencia(m, st.inboxL).then(() => { const d = $('#gDetail'); if (d && window.innerWidth < 950) d.scrollIntoView({ block: 'start' }); }); });
    host.querySelectorAll('[data-dec]').forEach(b => b.onclick = () => decide(r, b.dataset.dec));
  }
  // ---------- REVISIÓN COMERCIAL previa a Administración (15/12) · todo lo valida el servidor ----------
  const REV_FILTERS = [['PENDIENTES', 'Pendientes (revisión + Administración)'], ['REVISION', 'Pendientes de revisión comercial'], ['ADMINISTRACION', 'Pendientes de Administración'],
    ['DEVUELTAS', 'Devueltas'], ['APROBADAS', 'Aprobadas'], ['RECHAZADAS', 'Rechazadas'], ['TODAS', 'Todas']];
  function revFilter() { return st.revFilter || (cfg.can_approve ? 'PENDIENTES' : 'REVISION'); }
  // UNA consulta por actualización (la misma frecuencia de siempre): con la revisión activa, la bandeja con filtros; si no, la de siempre
  function inboxLoad() { return revOn() && api.comInbox ? api.comInbox(revFilter(), 50) : api.comList('BANDEJA', st.invFilter === 'TODAS' ? null : st.invFilter); }
  function revInfoHtml() { const rv = cfg.review || {};
    return '<div class="note' + (rv.absent_now ? ' warn' : '') + '" data-rv-info style="margin-bottom:12px">Revisión comercial: <b>' + esc(String(rv.reviewer || '—').split(' — ')[0]) + '</b> · ' + (rv.absent_now ? '<b>AUSENTE</b>: las solicitudes pasan directo a Administración' : 'disponible') +
      (cfg.can_view_all && !cfg.is_admin ? ' · configuración solo de consulta (la modifica Administración)' : '') + '</div>'; }
  const canRevAct = r => !!r && r.status === 'REVISION' && !!cfg.can_review && !(r.review && r.review.mine);
  function revActionsHtml(r) {
    if (!r || r.status !== 'REVISION') return '';
    if (canRevAct(r)) return '<div class="rv-actions" data-rv-actions><button class="btn primary" type="button" data-rv="APROBAR">✓ Aprobar y enviar a Administración</button>' +
      '<button class="btn outline" type="button" data-rv="DEVOLVER">↩ Devolver para modificar</button><button class="btn danger" type="button" data-rv="RECHAZAR">✕ Rechazar definitivamente</button></div>' +
      '<p class="micro" style="margin-top:6px">Aprobar la envía a Administración con el circuito vigente; NO habilita el despacho.</p>';
    if (cfg.is_admin) return '<div class="note" style="margin-top:12px" data-rv-admin>Pendiente de la revisión comercial de <b>' + esc(String((r.review && r.review.by) || '—').split(' — ')[0]) + '</b>. Administración la ve, pero no recibe avisos ni alarmas en esta etapa.</div>' +
      '<div class="rv-actions"><button class="btn outline" type="button" data-rv-take>⚑ Intervenir y tomar la solicitud</button></div>';
    if (r.review && r.review.mine && cfg.can_review) return '<div class="note" style="margin-top:12px">Es tu propia solicitud: no podés revisarla.</div>';
    return '';
  }
  function wireRevActions(r, after) {
    host.querySelectorAll('[data-rv]').forEach(b => b.onclick = () => revDecide(r, b.dataset.rv, after));
    const tk = host.querySelector('[data-rv-take]'); if (tk) tk.onclick = () => revTake(r, after);
  }
  function revModal(r, title, body, label, cls, go, after) {
    $('#comModal').innerHTML = '<div class="modalbg"><div class="modal" data-dec-for="' + esc(r.id) + '" data-dec-version="' + esc(r.version) + '" data-dec-status="REVISION"><div class="sectionhead"><h2>' + title + ' · ' + esc(r.number) + '</h2><button class="btn outline" type="button" data-close>✕</button></div>' +
      '<p>' + moneyAR((r.current_terms || {}).amount) + fxInfo(r,(r.current_terms || {}).amount) + ' · ' + terms(r.kind, r.current_terms || {}) + '</p>' + body + '<button class="btn ' + cls + ' wfull" type="button" id="rvGo">' + label + '</button></div></div>';
    $('[data-close]').onclick = () => { $('#comModal').innerHTML = ''; tick(); };
    $('#rvGo').onclick = async () => { if ($('#comModal [data-dec-stale]')) { toast('La solicitud cambió en el servidor. Cerrá esta ventana.', true); return; } const b = $('#rvGo'); b.disabled = true;
      try { await go(); $('#comModal').innerHTML = ''; await after(); }
      catch (e) { if (isForbidden(e) && !/revis|propia|Administrador/i.test(errMsg(e))) { lockOut(); return; } toast(errMsg(e), true); if (/CONFLICT/.test(String(e.message))) { $('#comModal').innerHTML = ''; await after(); } else if ($('#rvGo')) $('#rvGo').disabled = false; } };
  }
  function revDecide(r, dec, after) {
    const T = { APROBAR: ['Aprobar y enviar a Administración', 'Observación para Administración (opcional)', 'primary', 'Aprobar y enviar a Administración'], DEVOLVER: ['Devolver para modificar', 'Qué tiene que modificar el comercial (obligatorio)', 'outline', 'Devolver al comercial'],
      RECHAZAR: ['Rechazar definitivamente', 'Motivo del rechazo (obligatorio)', 'danger', 'Rechazar definitivamente'] }[dec];
    revModal(r, T[0], '<label class="field"><span>' + T[1].toUpperCase() + '</span><textarea class="input" id="rvReason" rows="2" maxlength="400"></textarea></label>' +
      (dec === 'RECHAZAR' ? '<p class="micro">Finaliza la solicitud. Si el comercial la necesita, deberá generar una nueva.</p>' : dec === 'APROBAR' ? '<p class="micro">Pasa al aprobador administrativo con sus horarios, reemplazos y alarmas. No habilita el despacho.</p>' : ''), T[3], T[2],
      async () => { const why = $('#rvReason').value.trim(); if (dec !== 'APROBAR' && why.length < 5) throw new Error('Indicá el motivo.');
        const x = await api.comReviewDecide(r.id, r.version, dec, why || null);
        toast(dec === 'APROBAR' ? 'Revisión aprobada: ' + r.number + ' pasó a Administración' + (x && x.approver ? ' (' + String(x.approver).split(' — ')[0] + ')' : '') + '.' : dec === 'DEVOLVER' ? 'Devuelta al comercial para modificar.' : 'Solicitud rechazada definitivamente.'); }, after);
  }
  function revTake(r, after) {
    revModal(r, 'Intervenir la revisión comercial', '<div class="note warn">La solicitud deja la revisión de <b>' + esc(String((r.review && r.review.by) || '—').split(' — ')[0]) + '</b>, se cancela su alarma y pasa al circuito administrativo. Queda registrado en la auditoría.</div>' +
      '<label class="field"><span>MOTIVO DE LA INTERVENCIÓN (obligatorio)</span><textarea class="input" id="rvReason" rows="2" maxlength="400"></textarea></label>', 'Intervenir y tomar la solicitud', 'primary',
      async () => { const why = $('#rvReason').value.trim(); if (why.length < 5) throw new Error('Indicá el motivo de la intervención.'); await api.comReviewTakeover(r.id, r.version, why); toast('Intervención registrada: ' + r.number + ' pasó a Administración.'); }, after);
  }
  // el COMERCIAL corrige la MISMA solicitud (mismo número) y la reenvía a revisión: los datos vienen cargados, solo cambia lo pedido
  function correctionHtml(r) {
    const t = r.current_terms || {}, s = cfg.settings, base = arDate(r.created_at), ev = [...(r.timeline || [])].reverse().find(e => e.kind === 'REVISION_DEVUELTA');
    return '<div class="card" data-rv-fix style="margin-top:12px"><h3 class="az-h3">Corregir y reenviar a revisión</h3>' + (ev && ev.reason ? '<div class="note warn"><b>Pedido de la revisión comercial:</b> ' + esc(ev.reason) + '</div>' : '') + '<div class="fg">' +
      '<label class="field"><span>IMPORTE</span><input class="input" id="vAmount" inputmode="decimal" value="' + esc(String(t.amount ?? '').replace('.', ',')) + '"></label>' +
      (r.kind === 'FINANCIACION' ? calForm('v', { k: Number(t.installments) || 1, freq: t.frequency || (t.installments > 1 ? 'SEMANAL' : ''), first: t.first_due || (t.schedule && t.schedule[0] && t.schedule[0].due), base })
        : '<label class="field"><span>VENCIMIENTO DEL E-CHEQ</span><input class="input" type="date" id="vDue" value="' + esc(t.due_date || '') + '" min="' + base + '" max="' + addDays(base, s.cheq_max_days) + '"></label>' +
          '<label class="field"><span>EMISOR (vacío = el mismo cliente)</span><input class="input" id="vIssuer" value="' + esc(t.issuer_is_client ? '' : (t.issuer_name || '')) + '"></label>' +
          '<label class="field"><span>CUIT DEL EMISOR</span><input class="input" id="vIssuerCuit" inputmode="numeric" value="' + esc(t.issuer_is_client ? '' : (t.issuer_cuit || '')) + '"></label>') +
      '<label class="field spanall"><span>OBSERVACIONES</span><textarea class="input" id="vNotes" rows="2" maxlength="600">' + esc(r.notes || '') + '</textarea></label>' +
      '<label class="field spanall"><span>COMENTARIO PARA LA REVISIÓN (opcional)</span><input class="input" id="vComment" maxlength="300"></label></div>' +
      approvalNotice +
      '<button class="btn primary wfull" type="button" id="vSend">Reenviar a revisión · ' + esc(r.number) + '</button></div>';
  }
  function wireCorrection(r, after) {
    const box = $('[data-rv-fix]'); if (!box) return; box.addEventListener('input', () => box.setAttribute('data-dirty', '1'));
    const amt = () => parseImporte($('#vAmount').value); let cal = null;
    const upd = r.kind === 'FINANCIACION' && $('#vSched') ? calWire('v', arDate(r.created_at), amt, c => { cal = c; $('#vSend').disabled = !c.ok; $('#vSend').title = c.ok ? '' : c.error.message; }) : null;
    if (upd) { $('#vAmount').oninput = () => { upd(); fxEdit($('#vAmount'),r,amt()); }; $('#vAmount').oninput(); }
    $('#vSend').onclick = async () => {
      const amount = amt(); if (!amount) { toast('Ingresá el importe.', true); return; }
      if (r.kind === 'FINANCIACION' && !(cal && cal.ok)) { toast(cal ? cal.error.message : 'Completá el calendario de pago.', true); return; }
      const k = Number($('#vInst') ? $('#vInst').value : 0);
      const t = r.kind === 'FINANCIACION' ? { amount, installments: k, first_due: $('#vFirst').value, ...(k > 1 ? { frequency: $('#vFreq').value } : {}) } : { amount, due_date: $('#vDue').value, issuer_name: $('#vIssuer').value.trim(), issuer_cuit: $('#vIssuerCuit').value.trim() };
      const b = $('#vSend'); b.disabled = true;
      try { const x = await api.comReviewResubmit(r.id, r.version, t, $('#vNotes').value.trim(), $('#vComment').value.trim());
        toast('Solicitud ' + r.number + ' corregida y reenviada' + (x && x.status === 'REVISION' ? ' a revisión comercial.' : ' a Administración.') + approvalReminder); box.removeAttribute('data-dirty'); await after(); }
      catch (e) { if (isForbidden(e)) { lockOut(); return; } toast(errMsg(e), true); b.disabled = false; if (/CONFLICT/.test(String(e.message))) { box.removeAttribute('data-dirty'); await after(); } }
    };
  }
  // Panel General (solo Administración): responsable, interruptor y ausencia — misma lógica visual que la alarma y los reemplazos
  const dtl = v => { if (!v) return ''; const d = new Date(v); return Number.isFinite(d.getTime()) ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''; };
  function revPanelHtml(rv) {
    const ab = rv.absence || {};
    return '<section class="card" style="margin-top:14px" data-rv-panel><div class="sectionhead"><h2>Revisión comercial previa a Administración</h2><span class="micro">Comercial → Revisión → Administración → Resultado</span></div>' +
      '<div class="rv-config"><dl><div><dt>Estado</dt><dd data-rv-estado>' + (rv.enabled ? 'ENCENDIDA' : 'APAGADA (circuito anterior)') + '</dd></div><div><dt>Responsable</dt><dd>' + esc(String(rv.reviewer || '—').split(' — ')[0]) + '</dd></div>' +
      '<div><dt>Ahora</dt><dd>' + (rv.absent_now ? 'Ausente' : 'Disponible') + '</dd></div><div><dt>Pendientes de revisión</dt><dd>' + (rv.pending ?? 0) + '</dd></div><div><dt>Devueltas al comercial</dt><dd>' + (rv.returned ?? 0) + '</dd></div></dl></div>' +
      '<div class="fg" style="margin-top:10px"><label class="field spanall"><span><input type="checkbox" id="rvOn"' + (rv.enabled ? ' checked' : '') + '> Revisión comercial ACTIVA solo para financiación propia nueva. E-CHEQ va directamente a Administración (apagada = funcionamiento anterior; las pendientes pasan a Administración)</span></label>' +
      '<label class="field"><span>RESPONSABLE DE LA REVISIÓN</span><select id="rvUser"><option value="">— elegí —</option>' + (rv.candidates || []).map(u => '<option value="' + esc(u.id) + '"' + (u.id === rv.reviewer_id ? ' selected' : '') + '>' + esc(u.name) + '</option>').join('') + '</select></label>' +
      '<label class="field"><span>DISPONIBILIDAD</span><select id="rvAbs"><option value="0"' + (ab.manual ? '' : ' selected') + '>Disponible</option><option value="1"' + (ab.manual ? ' selected' : '') + '>Ausente</option></select></label>' +
      '<label class="field"><span>AUSENCIA · INICIO (opcional)</span><input class="input" type="datetime-local" id="rvFrom" value="' + dtl(ab.from) + '"></label>' +
      '<label class="field"><span>AUSENCIA · FIN (opcional)</span><input class="input" type="datetime-local" id="rvTo" value="' + dtl(ab.to) + '"></label>' +
      '<label class="field spanall"><span>MOTIVO DE LA AUSENCIA</span><input class="input" id="rvReasonAbs" maxlength="200" value="' + esc(ab.reason || '') + '"></label></div>' +
      '<p class="micro">Ausente: las nuevas pasan directo a Administración y las pendientes se derivan («Revisión comercial omitida por ausencia»). Al terminar, las nuevas vuelven a la revisión; las derivadas quedan en Administración. Sin tareas programadas nuevas.</p>' +
      '<button class="btn outline" type="button" id="rvSave">Guardar revisión comercial</button> <span class="micro" id="rvRes">' + (rv.updated_at ? 'Último cambio: ' + esc(String(rv.updated_by || '').split(' — ')[0]) + ' · ' + azFechaHora(rv.updated_at) : '') + '</span></section>';
  }
  function wireRevPanel(rv, after) {
    $('#rvSave').onclick = async () => {
      const iso = v => v ? new Date(v).toISOString() : '';
      const p = { enabled: $('#rvOn').checked, reviewer: $('#rvUser').value || '', absent: $('#rvAbs').value === '1', from: iso($('#rvFrom').value), to: iso($('#rvTo').value), reason: $('#rvReasonAbs').value.trim() };
      if (p.enabled && !p.reviewer) { toast('Elegí el responsable de la revisión comercial.', true); return; }
      if (p.enabled !== !!rv.enabled && !confirm(p.enabled ? '¿Encender la revisión comercial? Las solicitudes NUEVAS pasarán primero por el responsable.' : '¿Apagar la revisión comercial? Las pendientes de revisión pasan a Administración y las nuevas siguen el circuito anterior.')) return;
      try { const r = await api.comReviewSetConfig(p); cfg = await api.comConfig(); toast('Revisión comercial guardada' + (r.derivadas ? ' · ' + r.derivadas + ' derivada(s) a Administración' : '') + ' (auditado).'); await after(); }
      catch (e) { if (isForbidden(e) && !/Administración/.test(errMsg(e))) { lockOut(); return; } toast(errMsg(e), true); }
    };
  }
  function decide(r, dec) {
    const t = r.current_terms, s = cfg.settings, maxK = Math.floor(s.fin_max_days / 7), base = String(r.created_at).slice(0, 10), change = ['APROBAR_CON_CAMBIOS', 'DEVOLVER'].includes(dec);
    const title = { APROBAR: 'Aprobar', APROBAR_CON_CAMBIOS: 'Aprobar con cambios', DEVOLVER: 'Devolver con modificaciones', RECHAZAR: 'Rechazar' }[dec];
    $('#comModal').innerHTML = '<div class="modalbg"><div class="modal" data-dec-for="' + esc(r.id) + '" data-dec-version="' + esc(r.version) + '"><div class="sectionhead"><h2>' + title + ' · ' + esc(r.number) + '</h2><button class="btn outline" type="button" data-close>✕</button></div>' +
      (change ? '<div class="fg"><label class="field"><span>IMPORTE</span><input class="input" id="dAmount" inputmode="numeric" value="' + Math.round(t.amount) + '"></label>' +
        (r.kind === 'FINANCIACION' ? '<div class="spanall"><span class="label">Calendario SOLICITADO por el Comercial</span>' + (o0 => calList(o0.schedule, null, { frequency: o0.frequency, limit: o0.limit_date, total: o0.amount }))(r.original_terms || t) + '</div>' +
          calForm('d', { k: t.installments, freq: t.frequency || (t.installments > 1 ? 'SEMANAL' : ''), first: t.first_due || (t.schedule && t.schedule[0] && t.schedule[0].due), base: arDate(r.created_at) })
          : '<label class="field"><span>VENCIMIENTO</span><input class="input" type="date" id="dDue" value="' + esc(t.due_date) + '" min="' + base + '" max="' + addDays(base, s.cheq_max_days) + '"></label>') + '</div>' : '<p>' + money(t.amount) + ' · ' + terms(r.kind, t) + '</p>') +
      (dec !== 'APROBAR' ? '<label class="field"><span>MOTIVO (obligatorio)</span><textarea class="input" id="dReason" rows="2" maxlength="400"></textarea></label>' : '') +
      (r.kind === 'FINANCIACION' && /^APROBAR/.test(dec) ? '<div id="dQuota" aria-live="polite"></div><label class="field" id="dQuotaW" hidden><span>MOTIVO PARA APROBAR POR ENCIMA DEL CUPO (obligatorio)</span><input class="input" id="dQuotaReason" maxlength="200" placeholder="Ej.: cliente estratégico, autorizado por Dirección"></label>' : '') +
      '<button class="btn primary wfull" type="button" id="dGo">Confirmar decisión</button></div></div>';
    // 15/12: cupo de financiación propia (beta) · UNA consulta al abrir; solo informa (nunca bloquea): por encima del disponible se pide el motivo
    let dq = null; const dAmtNow = () => change && $('#dAmount') ? Number(String($('#dAmount').value).replace(/\D/g, '')) || 0 : Number(t.amount) || 0;
    const dQuotaDraw = () => { const b = $('#dQuota'); if (!b) return; b.innerHTML = quotaBox(dq, dAmtNow(), { approver: true, compact: true }); const ex = !!(dq && dq.loaded && dAmtNow() > Math.max(0, dq.available_raw != null ? Number(dq.available_raw) : Number(dq.available))); $('#dQuotaW').hidden = !ex; };
    if ($('#dQuota') && api.comFinQuotaStatus) api.comFinQuotaStatus().then(q => { dq = q; dQuotaDraw(); }).catch(() => { dq = { error: true }; dQuotaDraw(); });   // sin respuesta: se puede decidir igual
    if ($('#dQuota') && $('#dAmount')) $('#dAmount').addEventListener('input', dQuotaDraw);
    $('[data-close]').onclick = () => { $('#comModal').innerHTML = ''; tick(); };   // al cerrar se aplica lo que quedó pendiente
    if (change && r.kind === 'FINANCIACION') {   // el aprobador edita el MISMO calendario; límite desde la creación ORIGINAL (fecha argentina)
      const dAmt = () => Number(String($('#dAmount').value).replace(/\D/g, '')) || 0;
      const dUpd = calWire('d', arDate(r.created_at), dAmt, c => { const stale = !!$('#comModal [data-dec-stale]'); $('#dGo').disabled = stale || !c.ok; $('#dGo').title = stale ? 'La solicitud cambió en el servidor. Cerrá esta ventana.' : c.ok ? '' : c.error.message; });
      $('#dAmount').oninput = () => { dUpd(); fxEdit($('#dAmount'),r,dAmt()); }; $('#dAmount').oninput();
    }
    $('#dGo').onclick = async () => {
      if ($('#comModal [data-dec-stale]')) { toast('La solicitud cambió en el servidor. Cerrá esta ventana.', true); return; }
      const dk = $('#dInst') ? Number($('#dInst').value) : 0;
      const nt = change ? (r.kind === 'FINANCIACION' ? { amount: Number(String($('#dAmount').value).replace(/\D/g, '')), installments: dk, first_due: $('#dFirst').value, ...(dk > 1 ? { frequency: $('#dFreq').value } : {}) } : { amount: Number(String($('#dAmount').value).replace(/\D/g, '')), due_date: $('#dDue').value, issuer_name: t.issuer_is_client ? '' : t.issuer_name, issuer_cuit: t.issuer_is_client ? '' : t.issuer_cuit }) : null;
      const qw = $('#dQuotaW'), qr = qw && !qw.hidden ? $('#dQuotaReason').value.trim() : '';
      if (qw && !qw.hidden && qr.length < 5) { toast('Excede el cupo de financiación propia: indicá el motivo para aprobar igual.', true); $('#dQuotaReason').focus(); return; }
      const reason = [$('#dReason') ? $('#dReason').value.trim() : '', qr ? 'Excede cupo: ' + qr : ''].filter(Boolean).join(' · ') || null;
      $('#dGo').disabled = true;
      try { await api.comDecide(r.id, r.version, dec, nt, reason); $('#comModal').innerHTML = ''; toast('Decisión registrada.'); render(); }
      catch (e) { if (isForbidden(e)) { lockOut(); return; } toast(errMsg(e), true); if ($('#dGo')) $('#dGo').disabled = !!$('#comModal [data-dec-stale]'); if (/CONFLICT/.test(String(e.message))) { $('#comModal').innerHTML = ''; render(); } }
    };
  }
  // SEGUIMIENTO (Despacho): la solicitud elegida queda FIJA; la actualización automática redibuja solo si el servidor informó un cambio real,
  // conservando búsqueda, filtro, selección, foco y posición. Nunca se muestra una resolución que el servidor no confirmó.
  async function vDespacho(m, pre) {
    const seq = st.viewSeq;
    let L = pre;
    if (!L) { const q = st.trackSeq = (st.trackSeq || 0) + 1; L = await api.comTrack(st.search, st.open); if (disposed || q !== st.trackSeq) return; setConn(true); learnSkew(L); }
    if (disposed || st.locked || seq !== st.viewSeq || st.tab !== 'despacho') return;
    let r = st.sel && L.find(x => x.id === st.sel), lost = null;
    if (st.sel && !r && st.trackLost && st.trackLost.id === st.sel) { r = lost = st.trackLost; }   // resuelta y fuera del filtro: se SIGUE mostrando con su estado real
    else if (!r) { st.trackLost = null; r = L[0]; }
    st.sel = r ? r.id : null; st.trackL = L; st.trackSig = signature(L) + signature(st.trackLost);
    m.innerHTML = head('ROL OPERARIO DE DESPACHO', 'Seguimiento de aprobaciones', 'Buscá por cliente, CUIT, pedido o autorización. El estado se actualiza solo cuando el servidor confirma un cambio.', '<span class="pill neutral">Vista solo lectura</span>') +
      '<div class="card" style="margin-bottom:14px"><div class="fg"><label class="field"><span>BUSCAR</span><input class="input" id="tSearch" placeholder="Cliente, pedido, CUIT o AUT-..." value="' + esc(st.search) + '"></label>' +
      '<label class="field"><span>ESTADO</span><select id="tFilter"><option value="0"' + (st.open ? '' : ' selected') + '>Todas las autorizaciones</option><option value="1"' + (st.open ? ' selected' : '') + '>Aprobaciones en curso</option></select></label></div></div>' +
      (lost ? '<div class="note warn" data-az-lost style="margin-bottom:12px">La solicitud ' + esc(lost.number) + ' cambió de estado y ya no figura con el filtro actual. Se sigue mostrando a la derecha hasta que elijas otra.</div>' : '') +
      '<div class="grid two az-layout"><section class="card"><div class="sectionhead"><h2>Resultados (' + L.length + ')</h2><span class="micro">Actualización automática</span></div><div class="requests">' + requestList(L, r && r.id) + '</div></section>' +
      '<section class="card" id="tDetail">' + (r ? details(r, { urgent: true, sync: syncText() }) : '<p class="micro">Sin resultados.</p>') + '</section></div>';
    if (r) wireUrgent(r, 'despacho');
    let tmr; $('#tSearch').oninput = e => { st.search = e.target.value; clearTimeout(tmr); tmr = setTimeout(() => { st.sel = null; render().then(() => { const i = $('#tSearch'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }); }, 350); };
    $('#tFilter').onchange = e => { st.open = e.target.value === '1'; st.sel = null; render(); };
    host.querySelectorAll('[data-select]').forEach(b => b.onclick = () => { st.sel = b.dataset.select; st.trackLost = null; vDespacho(m, st.trackL).then(() => { const d = $('#tDetail'); if (d && window.innerWidth < 950) d.scrollIntoView({ block: 'start' }); }); });
  }
  // la solicitud elegida salió del filtro (p. ej. «en curso» y se resolvió): se consulta SOLO esa, por su número, con el mismo permiso de seguimiento
  async function resolveLostTrack(L) {
    if (!st.sel || L.some(x => x.id === st.sel)) { if (st.sel && st.trackLost && L.some(x => x.id === st.trackLost.id)) st.trackLost = null; return; }
    const prev = (st.trackL || []).find(x => x.id === st.sel) || st.trackLost; if (!prev) return;
    const M = await api.comTrack(prev.number, false); st.trackLost = (M || []).find(x => x.id === st.sel) || null;
  }
  async function refreshTrack() {
    const q = st.trackSeq = (st.trackSeq || 0) + 1;
    const L = await api.comTrack(st.search, st.open);
    if (disposed || q !== st.trackSeq || st.tab !== 'despacho') return;
    learnSkew(L); st.trackPrevLost = st.trackLost; await resolveLostTrack(L); if (disposed || q !== st.trackSeq) return;
    if (signature(L) + signature(st.trackLost) === st.trackSig) return;
    const ae = document.activeElement, focusId = ae && host.contains(ae) ? ae.id : null, caret = focusId === 'tSearch' ? ae.selectionStart : null, y = window.scrollY;
    announce([...(st.trackL || []), st.trackPrevLost], [...L, st.trackLost]);
    await vDespacho($('#comMain'), L);
    window.scrollTo(0, y);
    if (focusId && $('#' + focusId)) { const el = $('#' + focusId); el.focus({ preventScroll: true }); if (caret != null) el.setSelectionRange(caret, caret); }
  }
  // ---------- ALARMA URGENTE DESDE LA SOLICITUD ----------
  const URG_KEY = id => 'okd_com_urgent:' + id;
  const urgIntent = id => { try { return JSON.parse(sessionStorage.getItem(URG_KEY(id)) || 'null'); } catch (e) { return null; } };
  const urgSave = (id, v) => { try { v ? sessionStorage.setItem(URG_KEY(id), JSON.stringify(v)) : sessionStorage.removeItem(URG_KEY(id)); } catch (e) { } };
  const hm = s => s ? new Date(s).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  // resultado REAL del aviso inicial (lo informa el servidor: campana registrada y estado del push del destinatario)
  const PUSH = { QUEUED: 'push en cola', SENDING: 'push enviándose', SENT: 'push enviado', ERROR: 'push con error', SKIPPED: 'push omitido' };
  function urgDelivery(d) {
    if (!d || !d.destinatario) return '';
    const camp = d.campana === 'REGISTRADA' ? 'aviso en la campana' : d.campana === 'ERROR' ? '<b>NO se pudo registrar el aviso</b>' : 'aviso sin registro';
    const push = d.push ? PUSH[d.push] || d.push : 'sin push';
    return '<br><small data-urg-aviso>Aviso a <b>' + esc(String(d.destinatario).split(' — ')[0]) + '</b>' + (d.origen === 'APROBADOR_ASIGNADO' ? ' (aprobador asignado)' : d.origen === 'RESPALDO_CONFIGURADO' ? ' (respaldo configurado)' : '') +
      ': ' + camp + ' · ' + esc(push) + (d.dispositivos === 0 ? ' · <b>sin dispositivos con notificaciones activas</b>: lo ve al abrir la app' : '') + (d.push_error ? ' · ' + esc(d.push_error) : '') + '</small>';
  }
  const ROL = { COMERCIAL: 'Comercial', DESPACHO: 'Despacho', ADMINISTRADOR: 'Administrador' };
  const quien = al => esc(String(al.raised_by || '').split(' — ')[0]) + (al.raised_by_role ? ' (' + ROL[al.raised_by_role] + ')' : '');
  function urgStatusHtml(al, r) {
    if (!al) return '';
    // 15/12: alarma de la REVISIÓN COMERCIAL (suena solo para el responsable; no escala a Administración)
    if (al.status === 'PENDIENTE_ATENCION' && (al.revision_comercial || (r && r.status === 'REVISION'))) return '<div class="note warn" data-urg-estado="PENDIENTE" data-urg-rev><b>Alarma de revisión comercial · Pendiente de atención</b> · ' + esc(al.number) + ' · desde el ' + hm(al.raised_at) +
      '<br><small>Suena solo para el responsable de la revisión comercial; no escala a Administración.</small>' + urgDelivery(al.delivery) + '</div>';
    // alarma AUTOMÁTICA de nueva solicitud (14/12): nace con el circuito armado (escalated_at = raised_at) y suena por turnos de 1 minuto
    const auto = al.escalated_at && al.escalated_at === al.raised_at;
    if (al.status === 'PENDIENTE_ATENCION' && auto) return '<div class="note warn" data-urg-estado="PENDIENTE" data-urg-auto><b>Alarma automática · Pendiente de atención</b> · ' + esc(al.number) + ' · desde el ' + hm(al.raised_at) +
      '<br><small>Suena por turnos de 1 minuto: aprobador titular → Gabriela → Wilfredo, y vuelve a empezar hasta que alguien la atienda.</small>' + urgDelivery(al.delivery) + '</div>';
    if (al.status === 'PENDIENTE_ATENCION') return '<div class="note warn" data-urg-estado="PENDIENTE"><b>Alarma enviada · Pendiente de atención</b> · ' + esc(al.number) + ' · pedida por <b>' + quien(al) + '</b> el ' + hm(al.raised_at) +
      (al.escalated_at ? ' · <b>ESCALADA</b> el ' + hm(al.escalated_at) : '') + urgDelivery(al.delivery) + '</div>';
    if (al.status === 'ATENDIDA') return '<div class="note ok" data-urg-estado="ATENDIDA"><b>Alarma atendida</b> · ' + esc(al.number) + ' · por <b>' + esc(al.attended_by || '') + '</b> el ' + hm(al.attended_at) +
      ' · pedida por ' + quien(al) + ' el ' + hm(al.raised_at) + '<br><small>Atender no aprueba ni rechaza: la decisión se toma en la solicitud.</small></div>';
    if (al.status === 'CANCELADA' && al.finished) return '<div class="note" data-urg-estado="FINALIZADA"><b>Alarma finalizada</b> · ' + esc(al.number) + ' · la autorización se resolvió (' + esc(al.finished.estado) + ') el ' + hm(al.finished.at) +
      ' · no se envían más avisos · pedida por ' + quien(al) + ' el ' + hm(al.raised_at) + '</div>';
    return '<div class="note" data-urg-estado="' + esc(al.status) + '">Alarma ' + esc(al.number) + ' · ' + esc(al.status) + '</div>';
  }
  // who: 'despacho' (Seguimiento / Historial del Administrador) o 'comercial' (SU solicitud desde «Mis solicitudes» o el Historial)
  async function wireUrgent(r, who = 'despacho') {
    const slot = $('#rUrgent'); if (!slot || !api.comRequestAlarm || !(who === 'comercial' ? cfg.can_request : (cfg.can_track || cfg.is_admin))) return;
    let al = null; try { al = await api.comRequestAlarm(r.id); } catch (e) { if (isForbidden(e)) { lockOut(); return; } slot.innerHTML = '<p class="micro">No se pudo consultar la alarma: ' + esc(errMsg(e)) + '</p>'; return; }
    if (disposed || !document.body.contains(slot)) return;
    const puede = r.status === 'PENDIENTE' && !(al && al.status === 'PENDIENTE_ATENCION');
    slot.innerHTML = urgStatusHtml(al, r) + (puede ? '<button class="btn danger wfull" type="button" id="rUrgentBtn" style="min-height:48px">⚠ Solicitar aprobación urgente</button>' : '');
    if (puede) $('#rUrgentBtn').onclick = () => openUrgent(r, who);
  }
  function openUrgent(r, who = 'despacho') {
    // abrir NO envía nada: el motivo se confirma; la operación tiene un identificador ESTABLE que se conserva en los reintentos
    const it = urgIntent(r.id) || { reason: '', op: 'sol-' + r.id.slice(0, 8) + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) };
    $('#comModal').innerHTML = '<div class="modalbg"><div class="modal" role="dialog" aria-modal="true" data-urg-modal><div class="sectionhead"><h2>Solicitar aprobación urgente</h2></div>' +
      '<p class="micro">Autorización <b>' + esc(r.number) + '</b> · ' + esc(r.client.razon_social) + '</p><p class="micro">' +
      (who === 'comercial' ? 'Se avisa al aprobador asignado' + (r.assigned_approver ? ' (<b>' + esc(String(r.assigned_approver).split(' — ')[0]) + '</b>)' : '') + '; si nadie la atiende a tiempo, se escala como las alarmas de Despacho.'
        : 'Se avisa al responsable configurado; si nadie la atiende en 3 minutos, se escala.') + '</p>' +
      '<label class="field"><span>MOTIVO (obligatorio)</span><textarea class="input" id="uReason" rows="3" maxlength="400" placeholder="Ej.: el cliente está esperando para cargar">' + esc(it.reason) + '</textarea></label>' +
      '<div class="note" id="uMsg" hidden></div>' +
      '<button class="btn primary wfull" type="button" id="uGo" style="min-height:48px;margin-top:10px">Confirmar y enviar alarma</button>' +
      '<button class="btn outline wfull" type="button" id="uCancel" style="min-height:48px;margin-top:8px">Cancelar</button></div></div>';
    const card = $('#comModal [data-urg-modal]'), ta = $('#uReason'), msg = (t, cls) => { const e = $('#uMsg'); e.hidden = !t; e.className = 'note ' + (cls || 'warn'); e.innerHTML = t || ''; };
    const mark = () => { if (ta.value.trim()) card.setAttribute('data-okd-unsaved', '1'); else card.removeAttribute('data-okd-unsaved'); };
    ta.oninput = mark; mark(); ta.focus();
    $('#uCancel').onclick = () => { if (!it.sent) urgSave(r.id, null); $('#comModal').innerHTML = ''; tick(); };   // cancelar no genera avisos
    let busy = false;
    $('#uGo').onclick = async () => {
      if (busy) return; const reason = ta.value.trim();
      if (reason.length < 10) { msg('Indicá el motivo (al menos 10 caracteres).'); ta.focus(); return; }
      busy = true; $('#uGo').disabled = true; it.reason = reason; urgSave(r.id, it); msg('Enviando…', '');
      try {
        const res = await api.comAlarmRaiseRequest(r.id, reason, it.op);
        if (res && res.ok) {   // SOLO con el registro del servidor se confirma
          urgSave(r.id, null); $('#comModal').innerHTML = '';
          toast(res.existing ? 'Ya había una alarma activa para esta autorización, pedida por ' + String(res.raised_by || '').split(' — ')[0] + ' · Pendiente de atención'
            : 'Alarma enviada · Pendiente de atención' + (res.initial_user ? ' · aviso a ' + String(res.initial_user).split(' — ')[0] + (res.backup_reason ? ' (respaldo: ' + res.backup_reason + ')' : '') : '') + (res.delivery && res.delivery.campana === 'ERROR' ? ' · NO se pudo registrar el aviso' : ''));
          await render(); return;
        }
        if (res && res.code === 'NOT_PENDING') { urgSave(r.id, null); msg(esc(res.message) + ' <button class="btn outline" type="button" id="uSee">Ver estado actual</button>');
          $('#uGo').hidden = true; $('#uSee').onclick = async () => { $('#comModal').innerHTML = ''; await render(); }; busy = false; return; }
        if (res && res.code === 'OP_ID_CONFLICT') it.op = 'sol-' + r.id.slice(0, 8) + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        urgSave(r.id, it); msg('NO SE ENVIÓ: ' + esc((res && res.message) || 'respuesta inesperada') + '. Tu motivo quedó guardado; podés reintentar.');
      } catch (e) {
        it.sent = true; urgSave(r.id, it);   // sin respuesta: el reintento usa la MISMA operación (nunca duplica)
        msg('SIN RESPUESTA DEL SERVIDOR (' + esc(errMsg(e)) + '). Tu motivo quedó guardado: tocá «Confirmar» para reintentar; no se va a duplicar.');
      }
      busy = false; $('#uGo').disabled = false;
    };
  }
  async function vAlarmaSol(m, alarmId, pre) {
    const seq = st.viewSeq;
    let d = pre;
    if (!d) { try { d = await api.comAlarmRequestDetail(alarmId); setConn(true); learnSkew(d.request); } catch (e) { if (isForbidden(e)) { lockOut(); return; } if (disposed || st.locked || seq !== st.viewSeq) return; m.innerHTML = '<div class="note warn">' + esc(errMsg(e)) + '</div><button class="btn outline" type="button" id="aBack">Volver</button>'; $('#aBack').onclick = () => { location.hash = '#/autorizaciones'; }; return; } }
    if (disposed || st.locked || seq !== st.viewSeq) return;
    const a = d.alarm, r = d.request; st.alSig = alSig(d); st.alD = d;
    m.innerHTML = head('DESDE LA ALARMA URGENTE', 'Autorización ' + esc(r.number), 'Abierta desde la alarma ' + esc(a.number) + '. Atender la alarma no aprueba ni rechaza: la decisión comercial se toma aparte.', '<button class="btn outline" type="button" id="aBack">← Volver</button>') +
      '<section class="card" data-alarma-sol="' + esc(r.id) + '">' + urgStatusHtml({ ...a, raised_by: a.raised_by, attended_by: a.attended_by }, r) + details(r, { sync: syncText(), notes: true, kpi: !!a.revision_comercial, actions: revActionsHtml(r) }) + '</section>';
    $('#aBack').onclick = () => { location.hash = '#/autorizaciones'; };
    wireRevActions(r, () => vAlarmaSol(m, alarmId));
  }
  const alSig = d => signature(d.request) + '|' + (d.alarm && [d.alarm.status, d.alarm.version, d.alarm.escalated_at, d.alarm.attended_at].join(','));
  async function refreshAlarmSol(alarmId) {
    const d = await api.comAlarmRequestDetail(alarmId);
    if (disposed || alarmaParam() !== alarmId) return;
    learnSkew(d.request);
    if (alSig(d) === st.alSig) return;
    announce(st.alD ? [st.alD.request] : [], [d.request]); await keepView(() => vAlarmaSol($('#comMain'), alarmId, d));
  }
  async function vGeneral(m, viewSeq = st.viewSeq) {
    const [c, src, ap, al, ps] = await Promise.all([api.comConfig(), api.comSourcesStatus(), api.comApprovers(), api.comAlarmSettings ? api.comAlarmSettings().catch(e => { if (isForbidden(e)) throw e; return null; }) : null, api.comAlarmPushStatus ? api.comAlarmPushStatus().catch(e => { if (isForbidden(e)) throw e; return null; }) : null]), s = c.settings; cfg = c;
    if (disposed || st.locked || st.tab !== 'general' || viewSeq !== st.viewSeq) return;
    const mailSettings = api.comMailSettings ? await api.comMailSettings().catch(e => { if (isForbidden(e)) throw e; return null; }) : null;
    const rv = cfg.review && api.comReviewConfig ? await api.comReviewConfig().catch(e => { if (isForbidden(e)) throw e; return null; }) : null;   // 15/12: solo al abrir el Panel
    // 15/12: horarios de aprobadores y cupo de financiación propia (beta); si el servidor todavía no los tiene, el panel no se muestra
    const [hrs, quo] = await Promise.all([api.comHoursList ? api.comHoursList().catch(e => { if (isForbidden(e)) throw e; return null; }) : null, api.comFinQuotaStatus ? api.comFinQuotaStatus().catch(e => { if (isForbidden(e)) throw e; return null; }) : null]);
    if (disposed || st.locked || st.tab !== 'general' || viewSeq !== st.viewSeq) return;
    const alI = (al && al.initial_user) || '', alE = new Set((al && al.escalation_users) || []);   // B-AL-03: lo GUARDADO se muestra seleccionado
    const opts = sel => '<option value="">— sin asignar —</option>' + ap.map(u => '<option value="' + esc(u.id) + '"' + (u.id === sel ? ' selected' : '') + '>' + esc(u.name) + '</option>').join('');
    const CH = { 'SUCURSAL:MONTECASEROS': 'Sucursal Montecaseros', 'SUCURSAL:SAN_JUAN': 'Sucursal San Juan', CARTERA: 'Vendedores de cartera' };
    m.innerHTML = head('ADMINISTRADOR GENERAL', 'Panel General · Autorizaciones', 'Configuración del KPI, aprobadores, asignaciones, padrón y estado de las cargas de Depósito.') +
      '<div class="grid two"><section class="card"><div class="sectionhead"><h2>KPI sugerido de financiación propia</h2></div><div class="fg">' +
      '<label class="field"><span>MESES DEL PROMEDIO</span><select id="sMonths">' + [1, 2, 3, 6].map(n => '<option' + (n === s.kpi_months ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label>' +
      '<label class="field"><span>PISO SUGERIDO %</span><input class="input" id="sFloor" inputmode="numeric" value="' + s.floor_pct + '"></label><label class="field"><span>TECHO SUGERIDO %</span><input class="input" id="sCeil" inputmode="numeric" value="' + s.ceiling_pct + '"></label>' +
      '<label class="field"><span>MESES SIN CARGAS COMPLETAS</span><select id="sRule"><option value="NO_CALCULAR"' + (s.kpi_partial_rule === 'NO_CALCULAR' ? ' selected' : '') + '>No calcular (sin historial suficiente)</option><option value="PROMEDIO_MESES_CUBIERTOS"' + (s.kpi_partial_rule === 'PROMEDIO_MESES_CUBIERTOS' ? ' selected' : '') + '>Promediar solo los meses con cargas</option></select></label>' +
      '<label class="field spanall"><span><input type="checkbox" id="sVerified"' + (s.kpi_source_verified ? ' checked' : '') + '> Fuente verificada: «Saldo comprobante» incluye TODAS las operaciones (quita la etiqueta de recomendación provisoria)</span></label></div>' +
      '<button class="btn primary" type="button" id="sSave">Guardar parámetros</button></section>' +
      '<section class="card"><div class="sectionhead"><h2>Aprobadores por canal</h2></div>' + Object.keys(CH).map(k => '<label class="field"><span>' + CH[k] + '</span><select data-route="' + k + '">' + opts((c.routing.find(x => x.channel_key === k) || {}).approver_user_id) + '</select></label>').join('') +
      '<p class="micro">Los Administradores Generales activos pueden resolver también las pendientes de cualquier aprobador (suplencia registrada).</p></section></div>' +
      hoursPanel(hrs) + quotaPanel(quo) + recAdminHtml(rcfg) +
      '<section class="card" style="margin-top:14px"><div class="sectionhead"><h2>Usuarios Comerciales · sucursal o cartera</h2></div><div class="tablewrap"><table class="tbl"><thead><tr><th>Usuario</th><th>Canal</th><th>Sucursal / cartera</th><th></th></tr></thead><tbody>' +
      (c.assignments || []).map(u => '<tr data-u="' + esc(u.user_id) + '"><td>' + esc(u.name) + '</td><td><select data-ch><option value="SUCURSAL"' + (u.channel === 'SUCURSAL' ? ' selected' : '') + '>Sucursal</option><option value="CARTERA"' + (u.channel === 'CARTERA' ? ' selected' : '') + '>Cartera</option></select></td>' +
        '<td><select data-br><option value="MONTECASEROS"' + (u.branch === 'MONTECASEROS' ? ' selected' : '') + '>Montecaseros</option><option value="SAN_JUAN"' + (u.branch === 'SAN_JUAN' ? ' selected' : '') + '>San Juan</option></select> <input class="input" data-ca placeholder="Cartera (p. ej. Hernán)" value="' + esc(u.cartera_label || '') + '"></td><td><button class="btn outline" type="button" data-asg>Guardar</button></td></tr>').join('') +
      '</tbody></table></div></section>' +
      '<section class="card" style="margin-top:14px"><div class="sectionhead"><h2>Cargas de Depósito (automáticas)</h2><span class="micro">Sin carga manual: llegan desde el Constructor</span></div><div class="fg">' +
      '<div><span class="label">Última «Saldo comprobante»</span><div><b>' + (src.ultima_sc ? when(src.ultima_sc.at) : 'Sin cargas') + '</b><small style="display:block" class="micro">' + esc(src.ultima_sc ? src.ultima_sc.archivo || '' : '') + '</small></div></div>' +
      '<div><span class="label">Última «Saldo cuenta corriente»</span><div><b>' + (src.ultima_cc ? when(src.ultima_cc.at) : 'Sin cargas') + '</b><small style="display:block" class="micro">' + esc(src.ultima_cc ? src.ultima_cc.archivo || '' : '') + '</small></div></div>' +
      '<div><span class="label">Meses con cargas</span><div><b>' + esc((src.meses_cubiertos || []).map(x => String(x).slice(0, 7)).join(' · ') || '—') + '</b></div></div>' +
      '<div><span class="label">Clientes sin historial</span><div><b>' + (src.clientes_sin_historial ?? '—') + '</b></div></div></div>' +
      (src.ultima_sc && (Date.now() - new Date(src.ultima_sc.at)) > 3 * 864e5 ? '<div class="note warn">Sincronización ATRASADA: la última carga recibida tiene más de 3 días.</div>' : '') +
      ((src.errores || []).length ? '<div class="note warn"><b>Sincronizaciones con error:</b> ' + src.errores.slice(0, 4).map(e => esc(e.kind + ' · ' + (e.archivo || '') + ' · ' + when(e.at) + ' · ' + e.error)).join('<br>') + '</div>' : '') +
      '<h3>Incidencias de conciliación</h3><p class="micro">' + (Object.entries(src.incidencias || {}).map(([k, n]) => esc(k.replace(/_/g, ' ')) + ': <b>' + n + '</b>').join(' · ') || 'Sin incidencias abiertas.') + '</p>' +
      '<h3>Tipos de comprobante</h3><div class="row" style="gap:8px;flex-wrap:wrap">' + (src.tipos || []).map(t => '<span class="chip">' + esc(t.prefijo) + ' · ' + esc(t.clase) + '</span>').join('') + '</div>' +
      '<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px"><input class="input" id="tPre" maxlength="3" placeholder="Prefijo (p. ej. NDC)" style="max-width:150px"><select id="tCls"><option>VENTA</option><option>NOTA_CREDITO</option><option>PAGO</option><option>ANULACION</option><option>EXCLUIDO</option></select><button class="btn outline" type="button" id="tSave">Clasificar</button></div></section>' +
      '<section class="card" style="margin-top:14px"><div class="sectionhead"><h2>KPI financiero</h2><span class="micro">Hasta verificar los informes de Cianbox</span></div>' +
      '<label class="field"><span>MODO DEL KPI</span><select id="kMode"><option value="PROVISORIO"' + (s.kpi_mode === 'PROVISORIO' ? ' selected' : '') + '>Provisorio (requiere autorización expresa de Dirección General)</option>' +
      '<option value="DESHABILITADO"' + (s.kpi_mode !== 'PROVISORIO' ? ' selected' : '') + '>Deshabilitado (predeterminado: no se calcula ni se muestra; autorización manual)</option></select></label>' +
      '<button class="btn outline" type="button" id="kSave">Guardar modo del KPI</button></section>' +
      '<section class="card" style="margin-top:14px"><div class="sectionhead"><h2>Alarma urgente</h2><span class="micro">Escalamiento automático del SERVIDOR a los 3 minutos sin atención</span></div><div class="fg">' +
      '<label class="field"><span>DESTINATARIO INICIAL (obligatorio)</span><select id="alIni"><option value="">— elegí —</option>' + ap.map(u => '<option value="' + esc(u.id) + '"' + (u.id === alI ? ' selected' : '') + '>' + esc(u.name) + '</option>').join('') + '</select></label>' +
      '<label class="field"><span>ESCALAMIENTO A LOS 3 MINUTOS (obligatorio · solo Administradores Generales activos)</span><select id="alEsc" multiple size="3">' + ap.filter(u => /Administrador General/.test(u.name)).map(u => '<option value="' + esc(u.id) + '"' + (alE.has(u.id) ? ' selected' : '') + '>' + esc(u.name) + '</option>').join('') + '</select></label></div>' +
      '<p class="micro" id="alEff">Efectivos ahora: inicial <b>' + esc((al && al.efectivos && al.efectivos.inicial) || '—') + '</b> · escalamiento <b>' + esc(((al && al.efectivos && al.efectivos.escalamiento) || []).join(', ') || '—') + '</b>. No se amplía automáticamente a otros usuarios.</p>' +
      (al && al.problemas && al.problemas.length ? '<div class="banner" id="alProb" style="margin:6px 0">⚠ ' + al.problemas.map(esc).join(' · ') + '</div>' : '') +
      '<p class="micro" id="alPush">Push con la app cerrada (dispositivos registrados): ' + (Array.isArray(ps) && ps.length ? ps.map(x => '<b>' + esc(String(x.usuario || '').split(' — ')[0]) + '</b> ' +
        (x.dispositivos_activos > 0 ? x.dispositivos_activos + ' activo(s)' : '<span style="color:#b42318">ninguno</span>')).join(' · ') : '—') + '. El sonido de la app no reemplaza la suscripción push.</p>' +
      '<button class="btn outline" type="button" id="alSave">Guardar destinatarios</button> <span class="micro" id="alRes"></span></section>' +
      (cfg.is_admin ? '<section class="card" style="margin-top:14px"><div class="sectionhead"><h2>Tipo de cambio · USD</h2></div><p class="micro">'+usdLabel(0,s.usd_ars)+(s.usd_at?' · '+new Date(s.usd_at).toLocaleString('es-AR'):'')+'</p><div class="row" style="flex-wrap:wrap;gap:10px"><label class="field"><span>PESOS POR 1 USD</span><input class="input" id="fxRate" inputmode="decimal" placeholder="Ej. 1250,50" value="'+(s.usd_ars?Number(s.usd_ars).toFixed(4).replace('.',','):'')+'"></label><button class="btn primary" id="fxSave" type="button">Guardar cotización</button></div><p class="micro">Solo para nuevas solicitudes. Los importes se autorizan en pesos.</p></section>':'') +
      (rv ? revPanelHtml(rv) : '') +
      renderMailPanel(mailSettings) +
      '<section class="card" style="margin-top:14px"><div class="sectionhead"><h2>Padrón de clientes</h2><span class="micro">listado_clientes.xlsx · sin duplicar, con historial</span></div><input type="file" id="pFile" accept=".xlsx,.xls"><div id="pRes" class="micro"></div></section>' +
      '<section class="card" style="margin-top:14px"><div class="sectionhead"><h2>Score externo · futuro</h2></div><p class="micro">XFact / Veraz: integración preparada para el futuro. No se consulta ningún servicio externo ni se simula una consulta oficial.</p></section>';
    wireMailPanel(host, api, () => render());
    if ($('#fxSave')) $('#fxSave').onclick=async e=>{
      const b=e.currentTarget,rate=parseRate($('#fxRate').value);
      if(!rate)return toast('Ingresá un valor positivo sin separador de miles, por ejemplo 1250,50.',true);
      b.disabled=true;
      try{await api.comSetUsd(rate);toast('Cotización guardada');await vGeneral(m)}catch(err){toast(errMsg(err),true)}finally{b.disabled=false}
    };
    if (rv) wireRevPanel(rv, () => vGeneral(m));
    wireHours(host, api, toast, errMsg, () => vGeneral(m)); wireQuota(host, api, toast, errMsg, () => vGeneral(m), quo && quo.month);
    wireRecAdmin(host, api, toast, async () => { try { rcfg = await api.recConfig(); } catch (e) { } const on = recOn(), had = tabs.some(t => t[0] === 'recibos');   // 23/12
      if (on && !had) tabs.splice(Math.min(tabs.length, 1), 0, ['recibos', '🧾 Recibos']); if (!on && had) tabs.splice(tabs.findIndex(t => t[0] === 'recibos'), 1); nav(); vGeneral(m); });
    $('#sSave').onclick = async () => { try { cfg.settings = await api.comSetSettings({ kpi_months: Number($('#sMonths').value), floor_pct: Number($('#sFloor').value), ceiling_pct: Number($('#sCeil').value), kpi_partial_rule: $('#sRule').value, kpi_source_verified: $('#sVerified').checked }); toast('Parámetros guardados.'); } catch (e) { toast(errMsg(e), true); } };
    host.querySelectorAll('[data-route]').forEach(sel => sel.onchange = async () => { try { await api.comSetRouting(sel.dataset.route, sel.value || null); toast('Aprobador actualizado.'); } catch (e) { toast(errMsg(e), true); render(); } });
    host.querySelectorAll('[data-asg]').forEach(b => b.onclick = async () => { const tr = b.closest('tr'); try { await api.comSetAssignment(tr.dataset.u, tr.querySelector('[data-ch]').value, tr.querySelector('[data-br]').value, tr.querySelector('[data-ca]').value); toast('Asignación guardada.'); } catch (e) { toast(errMsg(e), true); } });
    $('#kSave').onclick = async () => { const v = $('#kMode').value; if (v === (s.kpi_mode || 'DESHABILITADO')) { toast('Sin cambios en el modo del KPI.'); return; }
      let aut = null;
      if (v === 'PROVISORIO') { aut = prompt('Reactivar el KPI requiere la AUTORIZACIÓN EXPRESA de Dirección General.\nIndicá la referencia (número de resolución o acta, fecha y firmante):'); if (aut == null) return; }
      else if (!confirm('¿Deshabilitar el KPI? No se calculará ni se mostrará ninguna cifra.')) return;
      try { await api.comSetKpiMode(v, aut); toast('Modo del KPI guardado (auditado).'); vGeneral(m); } catch (e) { toast(errMsg(e), true); } };
    $('#alSave').onclick = async () => {
      const ini = $('#alIni').value || null, escs = [...$('#alEsc').selectedOptions].map(o => o.value);
      if (!ini || !escs.length) { toast('Elegí el destinatario inicial y al menos un destinatario de escalamiento.', true); return; }
      const changed = ini !== alI || escs.length !== alE.size || escs.some(x => !alE.has(x));
      if (!changed) { toast('Sin cambios en los destinatarios.'); return; }
      const nm = id => ((ap.find(u => u.id === id) || {}).name || id).split(' — ')[0];
      if (!confirm('¿Cambiar los destinatarios de la alarma urgente?\n\nInicial: ' + nm(ini) + '\nEscalamiento: ' + escs.map(nm).join(', '))) return;
      try { const r = await api.comSetAlarmSettings({ initial_user: ini, escalation_users: escs });
        $('#alRes').textContent = 'Guardado. Inicial: ' + ((r.efectivos && r.efectivos.inicial) || '—') + ' · Escalamiento: ' + (((r.efectivos && r.efectivos.escalamiento) || []).join(', ') || '—');
        toast('Destinatarios de la alarma guardados (auditado).'); vGeneral(m); } catch (e) { toast(errMsg(e), true); } };
    $('#tSave').onclick = async () => { try { await api.comSetCompType($('#tPre').value.trim(), $('#tCls').value); toast('Tipo clasificado.'); render(); } catch (e) { toast(errMsg(e), true); } };
    $('#pFile').onchange = async e => {
      const f = e.target.files[0]; if (!f) return; const out = $('#pRes'); out.textContent = 'Leyendo ' + f.name + '…';
      try {
        if (!window.XLSX) await new Promise((ok, ko) => { const sc = document.createElement('script'); sc.src = '/legacy/xlsx.full.min.js'; sc.onload = ok; sc.onerror = () => ko(new Error('No se pudo cargar el lector de Excel.')); document.head.appendChild(sc); });
        const buf = await f.arrayBuffer(), wb = window.XLSX.read(buf, { type: 'array' }), rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: null, raw: false });
        const M = { erp_id: 'ID', razon_social: 'Razón Social', nombre: 'Nombre', cond_fiscal: 'Cond. Fiscal', doc_type: 'Tipo Doc.', doc_number: 'Número', localidad: 'Localidad', provincia: 'Provincia', email: 'eMail', vendedor: 'Vendedor', zona: 'Zona', categoria: 'Categoría', cod_interno: 'Cód.Interno' };
        const data = rows.map((r, i) => Object.assign({ _row: i + 2 }, Object.fromEntries(Object.entries(M).map(([k, h]) => [k, r[h] == null ? null : String(r[h]).trim()]))));
        const h = await crypto.subtle.digest('SHA-256', buf), sha = Array.from(new Uint8Array(h), x => x.toString(16).padStart(2, '0')).join('');
        const res = await api.comImportClients(f.name, sha, data);
        out.innerHTML = '<b>Importado:</b> ' + res.filas + ' filas · nuevos ' + res.nuevos + ' · actualizados ' + res.actualizados + ' · sin cambios ' + res.sin_cambios + ' · rechazados ' + res.rechazados + ' · en revisión ' + res.en_revision + ' · total ' + res.total;
      } catch (x) { out.textContent = errMsg(x); }
    };
  }
  // ---------- PRE-APROBACIONES E-CHEQ V2 (consulta SOLO al abrir, buscar, filtrar, paginar o desplegar una ficha · sin actualización automática) ----------
  async function vPre(m, viewSeq = st.viewSeq) {
    const P = st.pa = st.pa || { q: '', f: 'TODOS', off: 0 }, adm = !!cfg.is_admin, com = !!cfg.can_request;
    P.det = {}; P.sim = P.sim || {};
    const F = [['TODOS', 'Todos'], ['APROBADO', 'Aprobados'], ['CONSULTAR', 'Consultar'], ['SUSPENDIDO', 'Suspendidos']];
    m.innerHTML = head('AUTORIZACIONES COMERCIALES · E-CHEQ', 'Pre-aprobaciones', 'Vigencia de 60 días desde la primera autorización de cada período. Las autorizaciones y los recibos posteriores conservan el vencimiento original.',
      adm ? '<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn primary" type="button" id="paMargin">⚙ Configurar margen · <span id="paMarginV">…</span></button><label class="btn outline" for="paFile" style="cursor:pointer">⇪ Importar valores en cartera</label><input type="file" id="paFile" accept=".xlsx,.xls" hidden><button class="btn outline" type="button" id="paHist">Historial de modificaciones</button></div>' : '') +
      '<div class="pa-notice" role="note" data-pa-aviso><b>⚠️ IMPORTANTE — ACEPTACIÓN DE E-CHEQ</b>Solo se aceptan E-CHEQ emitidos por los CUIT aprobados del cliente.<br>Si el E-CHEQ pertenece a un tercero, deberá solicitarse autorización a Administración, independientemente del importe y de la vigencia de la pre-aprobación.</div>' +
      '<section class="card"><div class="pa-bar"><input class="input" id="paQ" type="search" autocomplete="off" placeholder="Buscar por nombre, código o CUIT" value="' + esc(P.q) + '">' +
      '<div class="quick" role="group" aria-label="Filtrar por estado">' + F.map(([k, l]) => '<button type="button" class="chip' + (P.f === k ? ' active' : '') + '" data-paf="' + k + '">' + l + '</button>').join('') + '</div></div>' +
      '<div id="paPend"></div><div class="row between" style="margin:2px 0 8px"><b id="paCount"></b><small class="micro" id="paVentana"></small></div><div id="paList" class="pa-list"><p class="micro">Consultando…</p></div><div id="paPag" class="row between" style="margin-top:10px"></div></section>';
    let tmr; $('#paQ').oninput = e => { clearTimeout(tmr); const v = e.target.value; tmr = setTimeout(() => { const t = v.trim(); if (t.length === 1) return; P.q = t; P.off = 0; load(); }, 350); };
    host.querySelectorAll('[data-paf]').forEach(b => b.onclick = () => { P.f = b.dataset.paf; P.off = 0; host.querySelectorAll('[data-paf]').forEach(x => x.classList.toggle('active', x === b)); load(); });
    if (adm) { $('#paFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importar(f); }; $('#paHist').onclick = () => historial(0); $('#paMargin').onclick = margen; }
    const pct = v => (v == null ? '—' : Number(v).toLocaleString('es-AR', { maximumFractionDigits: 2 })) + ' %';
    const m2 = n => n == null || n === '' ? '—' : '$ ' + Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const hoyAR = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
    const masDias = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
    const modal = (title, body) => { $('#comModal').innerHTML = '<div class="modalbg"><div class="modal pa-modal" role="dialog" aria-modal="true"><div class="sectionhead"><h2>' + title + '</h2><button class="btn outline" type="button" data-close>Cerrar</button></div><div id="paModal">' + body + '</div></div></div>';
      $('[data-close]').onclick = () => { $('#comModal').innerHTML = ''; }; return $('#paModal'); };
    await load();
    async function load() {
      const seq = P.seq = (P.seq || 0) + 1, box = $('#paList'); if (!box) return;
      let d; try { d = await api.comEcheqList(P.q, P.f, P.off, 25); setConn(true); }
      catch (e) { if (isForbidden(e)) { lockOut(); return; } if (seq === P.seq && $('#paList')) $('#paList').innerHTML = '<div class="note warn">' + esc(errMsg(e)) + '</div>'; return; }
      if (disposed || st.locked || st.tab !== 'preaprob' || seq !== P.seq || !document.body.contains(box)) return;
      P.items = d.items; P.margin = d.margin_pct; P.maxDays = d.cheq_max_days || 90; P.det = {};
      if ($('#paMarginV')) $('#paMarginV').textContent = pct(d.margin_pct);
      $('#paCount').textContent = d.total === 1 ? '1 cliente' : d.total.toLocaleString('es-AR') + ' clientes';
      $('#paVentana').textContent = d.ventana ? 'Promedio por E-CHEQ recibido · ' + dmy(d.ventana.desde) + ' al ' + dmy(d.ventana.hasta) : '';
      box.innerHTML = d.items.length ? d.items.map(card).join('') : '<p class="micro" data-pa-vacio>Sin clientes para esta búsqueda.</p>';
      $('#paPend').innerHTML = adm && d.pendientes ? '<div class="note warn" style="margin:0 0 10px"><b>' + d.pendientes + ' cliente' + (d.pendientes === 1 ? '' : 's') + ' de Cianbox pendiente' + (d.pendientes === 1 ? '' : 's') + ' de identificación.</b> Sus E-CHEQ no cuentan hasta que se asignen. <button class="btn outline" type="button" id="paPendBtn">Revisar</button></div>' : '';
      const to = Math.min(d.total, P.off + d.items.length);
      $('#paPag').innerHTML = '<span class="micro">' + (d.total ? (P.off + 1) + '–' + to + ' de ' + d.total.toLocaleString('es-AR') : '0 resultados') + '</span><div class="row" style="gap:6px"><button class="btn outline" type="button" id="paPrev"' + (P.off ? '' : ' disabled') + '>‹ Anteriores</button><button class="btn outline" type="button" id="paNext"' + (to < d.total ? '' : ' disabled') + '>Siguientes ›</button></div>';
      $('#paPrev').onclick = () => { P.off = Math.max(0, P.off - 25); load(); }; $('#paNext').onclick = () => { P.off += 25; load(); };
      if ($('#paPendBtn')) $('#paPendBtn').onclick = pendientes;
      box.querySelectorAll('[data-pa-ant]').forEach(b => b.onclick = () => antecedentes(b.dataset.paAnt));
      box.querySelectorAll('[data-pa-sus]').forEach(b => b.onclick = () => suspender(P.items.find(x => x.id === b.dataset.paSus)));
      box.querySelectorAll('details[data-pa-det]').forEach(dt => dt.ontoggle = () => { if (dt.open) ficha(dt); });   // el detalle se consulta SOLO al desplegar
    }
    function card(p) {
      const [k] = PA_ESTADO[p.status] || ['warn'], ini = p.start_date ? 'Inicio ' + dmy(p.start_date) + (p.start_origin === 'APP' ? (p.start_ref ? ' · ' + esc(p.start_ref) : '') : ' · E-CHEQ Cianbox') : (p.motivo === 'SIN_AUTORIZACION' ? 'Sin autorización' : '');
      const limite = p.status === 'APROBADO' ? m2(p.max_allowed) : '—';
      return '<article class="pa-card pa-' + k + '" data-pa-id="' + esc(p.id) + '"><div class="pa-c5">' +
        '<div class="pa-cli"><h3>' + esc(p.razon_social) + '</h3><small>Cód. ' + esc(p.erp_id) + (p.cuit ? ' · CUIT ' + esc(p.cuit) : '') + '</small></div>' +
        '<div><span class="label">Vigencia hasta</span><b>' + (p.valid_until ? dmy(p.valid_until) : '—') + '</b><small>' + ini + '</small></div>' +
        '<div><span class="label">' + (!p.n_60 && p.avg_60 != null ? 'Promedio autorizado' : 'Promedio · 60 días') + '</span><strong data-pa-avg>' + (p.avg_60 != null ? m2(p.avg_60) : 'Sin valores recibidos') + '</strong><small>' + (!p.n_60 && p.avg_60 != null ? 'Provisorio · 0 recibidos' : (p.n_60 || 0) + ' E-CHEQ') + '</small></div>' +
        '<div class="pa-limit"><span class="label">Hasta (+' + pct(p.margin_pct) + ')</span><strong data-pa-max>' + limite + '</strong></div>' +
        '<div class="pa-st">' + paPill(p.status) + (p.motivo && p.status === 'CONSULTAR' ? '<small>' + esc(PA_MOT[p.motivo] || '') + '</small>' : '') + (adm && p.susp_reason ? '<small>Motivo: ' + esc(p.susp_reason) + '</small>' : '') + '</div></div>' +
        (adm ? '<div class="pa-act"><button class="btn outline" type="button" data-pa-ant="' + esc(p.id) + '">Antecedentes</button><button class="btn ' + (p.status === 'SUSPENDIDO' ? 'success' : 'danger') + '" type="button" data-pa-sus="' + esc(p.id) + '">' + (p.status === 'SUSPENDIDO' ? 'Restablecer' : 'Suspender') + '</button></div>' : '') +
        '<details data-pa-det="' + esc(p.id) + '"><summary>Ver valores y consultar un importe</summary><div class="pa-body"><p class="micro">Consultando…</p></div></details></article>';
    }
    async function ficha(dt) {
      const id = dt.dataset.paDet, body = dt.querySelector('.pa-body'), it = P.items.find(x => x.id === id);
      let d = P.det[id];
      if (!d) { try { d = P.det[id] = await api.comEcheqDetail(id); } catch (e) { if (isForbidden(e)) { lockOut(); return; } body.innerHTML = '<div class="note warn">' + esc(errMsg(e)) + '</div>'; return; } }
      if (!document.body.contains(body)) return;
      const cuenta = d.valores.filter(v => v.cuenta), total = cuenta.reduce((a, v) => a + Number(v.importe), 0);
      const aps = d.autorizaciones_periodo || [], ini = aps.find(x => x.inicia);
      body.innerHTML = '<div class="pa-fields"><div><b>Valores recibidos en los últimos 60 días</b>' +
        (d.valores.length ? '<div class="tablewrap"><table class="tbl compact" data-pa-valores><tbody>' + d.valores.map(v => '<tr' + (v.cuenta ? '' : ' class="pa-excl"') + '><td>' + dmy(v.fecha) + '</td><td>E-CHEQ' + (v.banco ? '<br><small>' + esc(v.banco) + (v.cheque ? ' · N.º ' + esc(v.cheque) : '') + '</small>' : '') + (v.cuenta_cliente ? '<br><small>Cuenta vinculada: ' + esc(v.cuenta_cliente) + '</small>' : '') + (v.cuenta ? '' : '<br><small>No cuenta: ' + esc(v.estado || 'importe inválido') + '</small>') + '</td><td style="text-align:right"><b>' + m2(v.importe) + '</b></td></tr>').join('') + '</tbody></table></div>' : '') +
        '<p data-pa-calc>' + (cuenta.length ? m2(total) + ' ÷ ' + cuenta.length + ' = <b>' + m2(d.avg_60) + '</b>' : d.avg_60 != null ? 'Promedio provisorio de autorizaciones del período vigente: <b>' + m2(d.avg_60) + '</b>. Cuando haya E-CHEQ recibidos en los últimos 60 días, se usará solo el promedio de esos valores.' : 'Sin E-CHEQ recibidos en el período.') + '</p>' +
        '<small class="pa-per">' + (d.start_date ? (d.start_origin === 'APP' ? 'Primera autorización del período · ' + dmy(d.start_date) + (ini ? ' · ' + esc(ini.numero) : '') : 'Inicio del período (cliente histórico, E-CHEQ recibido) · ' + dmy(d.start_date)) + '<br>' +
          aps.filter(x => !x.inicia).map(x => 'Autorización intermedia · ' + dmy(x.fecha) + ' · ' + esc(x.numero) + ' (no extiende)<br>').join('') + 'Vencimiento original · <b>' + dmy(d.valid_until) + '</b>' : 'Sin período de pre-aprobación. Requiere autorización de Administración.') + '</small>' +
        '<div class="pa-cuits"><span class="label">CUIT aprobados del cliente</span>' + (d.cuits_aprobados.length ? d.cuits_aprobados.map(c => '<span class="chip">' + (c.dni ? 'CUIT con DNI ' + esc(c.dni) + (c.origen === 'DNI' ? ' · del cliente' : ' · ' + esc(c.cuenta)) : esc(c.cuit) + ' · ' + (c.origen === 'CLIENTE' ? 'del cliente' : c.origen === 'CUENTA_VINCULADA' ? 'cuenta vinculada: ' + esc(c.cuenta) : 'aprobado por Administración')) + (adm && c.origen === 'ADMINISTRACION' ? ' <button type="button" class="pa-x" data-cuit-del="' + esc(c.cuit) + '" title="Quitar">✕</button>' : '') + '</span>').join(' ') : '<small>Ninguno</small>') +
          ((d.vinculadas || []).length ? '<small class="pa-per">Cuentas vinculadas (mismo titular; suman sus E-CHEQ al promedio): ' + d.vinculadas.map(v => esc(v.razon_social) + ' · cód. ' + esc(v.erp_id) + (adm ? ' <button type="button" class="pa-x" data-link-del="' + esc(v.erp_id) + '" title="Desvincular">✕</button>' : '')).join(' · ') + '</small>' : '') +
          (adm ? '<div class="row" style="gap:6px;margin-top:6px"><input class="input" data-cuit-new inputmode="numeric" maxlength="13" placeholder="CUIT a aprobar"><input class="input" data-cuit-nota placeholder="Motivo (obligatorio)"><button class="btn outline" type="button" data-cuit-add>Aprobar CUIT</button></div>' +
            '<div class="row" style="gap:6px;margin-top:6px"><input class="input" data-link-code inputmode="numeric" maxlength="20" placeholder="Código de la otra cuenta"><input class="input" data-link-nota placeholder="Motivo (obligatorio)"><button class="btn outline" type="button" data-link-add>Vincular cuenta</button></div>' : '') + '</div></div>' +
        '<div class="pa-panel"><label class="field"><span>CUIT DEL EMISOR DEL E-CHEQ</span><input class="input" data-sim-cuit inputmode="numeric" maxlength="13" placeholder="11 dígitos" value="' + esc((P.sim[id] || {}).cuit || '') + '"></label>' +
        (d.cuit ? '<button class="btn outline" type="button" data-sim-own style="margin:-2px 0 8px">Usar el CUIT del cliente (' + esc(d.cuit) + ')</button>' : '') +
        '<label class="field"><span>IMPORTE DEL E-CHEQ A RECIBIR ($)</span><input class="input pa-big" data-sim-monto inputmode="decimal" placeholder="Ingresá el importe" value="' + esc((P.sim[id] || {}).monto || '') + '"></label>' +
        '<div class="pa-result" data-sim-res role="status"></div><small class="micro" data-sim-note></small>' +
        (com ? '<button class="btn primary wfull" type="button" data-sim-ask hidden>Solicitar autorización</button><button class="btn success wfull" type="button" data-sim-use hidden>Registrar uso de pre-aprobación</button>' +
          '<form data-sim-form hidden><h3 data-sim-title>Solicitud de E-CHEQ</h3><p class="micro" data-sim-recap></p>' +
          '<label class="field"><span>FECHA DE COBRO</span><input class="input" type="date" data-sim-due required min="' + hoyAR() + '" max="' + masDias(hoyAR(), P.maxDays) + '"></label>' +
          '<label class="field"><span>N.º DE PEDIDO / REFERENCIA</span><input class="input" data-sim-order maxlength="60" placeholder="Opcional"></label>' +
          '<label class="field" data-sim-obs-w><span>OBSERVACIÓN (OPCIONAL)</span><textarea class="input" rows="2" data-sim-obs maxlength="300" placeholder="Información para Administración"></textarea></label>' +
          '<div data-sim-notice hidden>' + approvalNotice + '</div>' +
          '<div class="row" style="gap:8px"><button class="btn primary" type="submit" data-sim-send>Enviar</button><button class="btn outline" type="button" data-sim-cancel>Cancelar</button></div></form>' : '') +
        '<div class="note good" data-sim-done hidden></div></div></div>';
      const $b = sel => body.querySelector(sel), cuitsOK = d.cuits_aprobados;
      const upd = () => {
        const s0 = P.sim[id] = { cuit: $b('[data-sim-cuit]').value, monto: $b('[data-sim-monto]').value }, monto = parseImporte(s0.monto), r = simular(d, monto, s0.cuit, cuitsOK);
        const res = $b('[data-sim-res]'); res.className = 'pa-result ' + (r.aceptado ? 'good' : 'warn');
        res.textContent = !r.valido ? (r.motivos.length && d.status !== 'APROBADO' ? 'Requiere autorización · ' + r.motivos.join(' · ') : 'Ingresá un importe válido') : r.aceptado ? (r.dentroPromedio ? '✓ Aceptado · dentro del promedio' : '✓ Aceptado · dentro del margen permitido') : 'Requiere autorización · ' + r.motivos.join(' · ');
        $b('[data-sim-note]').textContent = d.status === 'APROBADO' ? 'Máximo para CUIT aprobado del cliente: ' + m2(d.max_allowed) + ' (promedio ' + m2(d.avg_60) + ' + ' + pct(d.margin_pct) + ').' : 'Sin límite habilitado para registro directo.';
        if (com) { $b('[data-sim-ask]').hidden = !r.valido || r.aceptado; $b('[data-sim-use]').hidden = !r.aceptado; $b('[data-sim-form]').hidden = true; $b('[data-sim-done]').hidden = true; }
        return r;
      };
      $b('[data-sim-cuit]').oninput = upd; $b('[data-sim-monto]').oninput = upd;   // simulador LOCAL: no consulta al servidor mientras se escribe
      if ($b('[data-sim-own]')) $b('[data-sim-own]').onclick = () => { $b('[data-sim-cuit]').value = d.cuit; upd(); };
      upd();
      if (adm) {
        const add = $b('[data-cuit-add]'); if (add) add.onclick = async () => { try { await api.comEcheqIssuerSet(id, $b('[data-cuit-new]').value, true, $b('[data-cuit-nota]').value); toast('CUIT aprobado para ' + d.razon_social + '.'); delete P.det[id]; ficha(dt); } catch (e) { toast(errMsg(e), true); } };
        const la = $b('[data-link-add]'); if (la) la.onclick = async () => { try { const r = await api.comEcheqLink(id, $b('[data-link-code]').value, true, $b('[data-link-nota]').value); toast('Cuenta vinculada: ' + r.otra_cuenta + '.'); delete P.det[id]; load(); } catch (e) { toast(errMsg(e), true); } };
        body.querySelectorAll('[data-link-del]').forEach(b => b.onclick = async () => { if (!confirm('¿Desvincular la cuenta con código ' + b.dataset.linkDel + '?')) return; try { await api.comEcheqLink(id, b.dataset.linkDel, false, null); toast('Cuentas desvinculadas.'); load(); } catch (e) { toast(errMsg(e), true); } });
        body.querySelectorAll('[data-cuit-del]').forEach(b => b.onclick = async () => { if (!confirm('¿Quitar el CUIT ' + b.dataset.cuitDel + ' de los aprobados de ' + d.razon_social + '?')) return; try { await api.comEcheqIssuerSet(id, b.dataset.cuitDel, false, null); toast('CUIT quitado.'); delete P.det[id]; ficha(dt); } catch (e) { toast(errMsg(e), true); } });
      }
      if (!com) return;
      let modo = null;
      const abrir = m0 => { const r = upd(); modo = m0; const f = $b('[data-sim-form]'); f.hidden = false; $b('[data-sim-ask]').hidden = true; $b('[data-sim-use]').hidden = true;
        $b('[data-sim-title]').textContent = m0 === 'ASK' ? 'Solicitud de autorización de E-CHEQ' : 'Registrar uso de pre-aprobación';
        $b('[data-sim-notice]').hidden = m0 !== 'ASK';
        $b('[data-sim-obs-w]').hidden = m0 !== 'ASK'; $b('[data-sim-send]').textContent = m0 === 'ASK' ? 'Enviar solicitud' : 'Registrar uso';
        $b('[data-sim-recap]').textContent = d.razon_social + ' · CUIT ' + (d.cuit || '—') + ' · ' + m2(r.monto) + ' · emisor ' + (soloDigitos($b('[data-sim-cuit]').value) || 'sin informar') + (m0 === 'ASK' ? ' · ' + r.motivos.join(' · ') : ' · ✓ aceptado');
        f.scrollIntoView({ block: 'nearest' }); };
      $b('[data-sim-ask]').onclick = () => abrir('ASK'); $b('[data-sim-use]').onclick = () => abrir('USE'); $b('[data-sim-cancel]').onclick = upd;
      $b('[data-sim-form]').onsubmit = async e => { e.preventDefault(); const r = simular(d, parseImporte($b('[data-sim-monto]').value), $b('[data-sim-cuit]').value, cuitsOK);
        const t = { amount: r.monto, due_date: $b('[data-sim-due]').value, issuer_cuit: soloDigitos($b('[data-sim-cuit]').value) }, order = $b('[data-sim-order]').value.trim(), btn = $b('[data-sim-send]'); btn.disabled = true;
        try {
          if (modo === 'ASK') {
            const nota = ('Pre-aprobación E-CHEQ · promedio ' + (d.n_60 ? m2(d.avg_60) + ' (' + d.n_60 + ' E-CHEQ)' : d.avg_60 != null ? 'autorizado provisorio ' + m2(d.avg_60) : 'sin valores recibidos') + ' · máximo ' + (d.max_allowed != null ? m2(d.max_allowed) + ' (+' + pct(d.margin_pct) + ')' : '—') + ' · motivo: ' + r.motivos.join(' · ') + ($b('[data-sim-obs]').value.trim() ? ' · ' + $b('[data-sim-obs]').value.trim() : '')).slice(0, 600);
            const sig = JSON.stringify(['ECHEQ', id, order, t, nota]); if (!P.op || P.op.sig !== sig) P.op = { sig, id: 'pa-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random()) };
            const x = await api.comCreate('ECHEQ', id, order, t, nota, P.op.id); P.op = null;
            $b('[data-sim-form]').hidden = true; const ok = $b('[data-sim-done]'); ok.hidden = false; ok.textContent = '✓ Solicitud ' + (x.number || '') + ' enviada · pendiente de aprobación' + (x.approver ? ' de ' + String(x.approver).split(' — ')[0] : '') + ' · ' + d.razon_social + ' · ' + m2(r.monto) + approvalReminder;
          } else {
            const sig = JSON.stringify(['USE', id, order, t]); if (!P.op || P.op.sig !== sig) P.op = { sig, id: 'pu-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random()) };
            const x = await api.comEcheqUse(id, order, t, P.op.id); P.op = null;
            $b('[data-sim-form]').hidden = true; const ok = $b('[data-sim-done]'); ok.hidden = false; ok.textContent = '✓ Uso registrado · ' + m2(r.monto) + ' · la vigencia NO cambia: hasta ' + dmy(x.valid_until) + '.';
          }
        } catch (x) { if (isForbidden(x) && !/Comercial/.test(errMsg(x))) { lockOut(); return; } toast(errMsg(x), true); } finally { btn.disabled = false; } };
    }
    async function margen() {
      const b = modal('Margen sobre el promedio', '<p>Se aplica a todos los clientes con pre-aprobación vigente. Ingresá 0 para aceptar hasta el promedio. No modifica operaciones ya registradas.</p>' +
        '<label class="field"><span>MARGEN ADICIONAL (%)</span><input class="input" id="paPct" type="number" min="0" max="500" step="0.01" value="' + esc(P.margin) + '"></label><p class="micro" id="paPctEj"></p>' +
        '<div class="row" style="gap:8px;margin-top:8px"><button class="btn primary" type="button" id="paPctOk">Guardar</button><button class="btn outline" type="button" data-close2>Cancelar</button></div>');
      const ej = () => { const v = Number(b.querySelector('#paPct').value); b.querySelector('#paPctEj').textContent = isFinite(v) && v >= 0 ? 'Con un promedio de $ 500.000, se acepta hasta ' + m2(500000 * (1 + v / 100)) + '.' : 'Ingresá un porcentaje válido.'; };
      b.querySelector('#paPct').oninput = ej; ej(); b.querySelector('[data-close2]').onclick = () => { $('#comModal').innerHTML = ''; };
      b.querySelector('#paPctOk').onclick = async () => { try { const r = await api.comEcheqSetMargin(Number(b.querySelector('#paPct').value)); $('#comModal').innerHTML = ''; toast(r.repeated ? 'El margen no cambió.' : 'Margen actualizado a ' + pct(r.margin_pct) + ' (antes ' + pct(r.anterior) + ').'); load(); } catch (e) { toast(errMsg(e), true); } };
    }
    async function suspender(p) {
      if (!p) return;
      if (p.status === 'SUSPENDIDO') { if (!confirm('¿Restablecer la pre-aprobación de ' + p.razon_social + '?\nEl estado vuelve a calcularse con sus antecedentes.')) return;
        try { await api.comEcheqSuspend(p.id, false, null); toast('Pre-aprobación restablecida (queda en el historial).'); load(); } catch (e) { toast(errMsg(e), true); } return; }
      const b = modal('Suspender pre-aprobación', '<p><b>' + esc(p.razon_social) + '</b> · código ' + esc(p.erp_id) + '</p><p class="micro">La suspensión tiene prioridad sobre cualquier antecedente y una nueva importación no la levanta. Solo Administración puede restablecerla.</p>' +
        '<label class="field"><span>MOTIVO (obligatorio)</span><textarea class="input" id="paWhy" rows="3" maxlength="300"></textarea></label><button class="btn danger wfull" type="button" id="paSusOk" style="margin-top:10px">Suspender</button>');
      b.querySelector('#paSusOk').onclick = async () => { const why = b.querySelector('#paWhy').value.trim(); if (!why) { toast('Indicá el motivo de la suspensión.', true); return; }
        try { await api.comEcheqSuspend(p.id, true, why); $('#comModal').innerHTML = ''; toast('Pre-aprobación suspendida.'); load(); } catch (e) { toast(errMsg(e), true); } };
    }
    async function antecedentes(id) {
      const b = modal('Antecedentes de E-CHEQ', '<p class="micro">Consultando…</p>');
      let d; try { d = await api.comEcheqClient(id); } catch (e) { b.innerHTML = '<div class="note warn">' + esc(errMsg(e)) + '</div>'; return; }
      const T = (cols, rows) => rows.length ? '<div class="tablewrap"><table class="tbl compact"><thead><tr>' + cols.map(c => '<th>' + c[0] + '</th>').join('') + '</tr></thead><tbody>' + rows.map(r => '<tr>' + cols.map(c => '<td>' + c[1](r) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' : '<p class="micro">Sin registros.</p>';
      b.innerHTML = '<p><b>' + esc(d.razon_social) + '</b> · código ' + esc(d.erp_id) + '</p>' + preBox(d, false) +
        '<h3 style="margin-top:14px">E-CHEQ recibidos (Cianbox)</h3>' + T([['Recibo', r => dmy(r.fecha) + '<br><small>' + esc(r.recibo) + '</small>'], ['Cheque', r => esc(r.banco || '') + '<br><small>N.º ' + esc(r.cheque || '—') + '</small>'], ['Importe', r => money(r.importe)]], d.cianbox) +
        '<h3 style="margin-top:14px">Autorizaciones de E-CHEQ aprobadas</h3>' + T([['Solicitud', r => esc(r.numero)], ['Aprobada', r => when(r.fecha)], ['Autorizó', r => esc(String(r.autorizo || '').split(' — ')[0])], ['Importe', r => money(r.importe)]], d.autorizaciones) +
        '<h3 style="margin-top:14px">Usos de la pre-aprobación</h3>' + T([['Fecha', r => when(r.fecha)], ['Usuario', r => esc(String(r.usuario || '').split(' — ')[0])], ['Pedido', r => esc(r.pedido || '—')], ['Importe', r => money(r.importe)]], d.usos) +
        '<h3 style="margin-top:14px">Suspensiones</h3>' + T([['Fecha', r => when(r.fecha)], ['Acción', r => r.accion === 'ECHEQ_SUSPENDIDA' ? 'Suspendida' : 'Restablecida'], ['Usuario', r => esc(String(r.usuario || '').split(' — ')[0])], ['Motivo', r => esc(r.motivo || '—')]], d.suspensiones);
    }
    async function historial(off) {
      const b = off ? $('#paModal') : modal('Historial de modificaciones', '<p class="micro">Consultando…</p>');
      let L; try { L = await api.comEcheqHistory(off, 25); } catch (e) { b.innerHTML = '<div class="note warn">' + esc(errMsg(e)) + '</div>'; return; }
      const A = { ECHEQ_IMPORTACION: 'Importación', ECHEQ_SUSPENDIDA: 'Suspensión', ECHEQ_RESTABLECIDA: 'Restablecimiento', ECHEQ_CLIENTE_ASIGNADO: 'Cliente identificado', ECHEQ_MARGEN: 'Margen modificado', ECHEQ_CUIT_APROBADO: 'CUIT emisor aprobado', ECHEQ_CUIT_QUITADO: 'CUIT emisor quitado', ECHEQ_CUENTAS_VINCULADAS: 'Cuentas vinculadas', ECHEQ_CUENTAS_DESVINCULADAS: 'Cuentas desvinculadas' };
      const html = L.map(x => '<div class="request" style="cursor:default"><b>' + esc(A[x.accion] || x.accion) + '</b>' + (x.cliente ? ' · ' + esc(x.cliente) : '') + '<small>' + when(x.fecha) + ' · ' + esc(String(x.usuario || '').split(' — ')[0]) + '</small><small>' +
        esc(x.accion === 'ECHEQ_IMPORTACION' ? (x.detalle.archivo || '') + ' · ' + x.detalle.a_guardar + ' E-CHEQ nuevos · ' + x.detalle.nuevos_antecedentes + ' clientes nuevos · ' + x.detalle.antecedentes_actualizados + ' actualizados' : x.accion === 'ECHEQ_MARGEN' ? 'De ' + (x.antes && x.antes.margen != null ? x.antes.margen : '—') + ' % a ' + x.detalle.margen + ' %' : x.detalle && x.detalle.otra_cuenta ? 'Con ' + x.detalle.otra_cuenta + ' (cód. ' + x.detalle.codigo + ')' + (x.detalle.motivo ? ' · ' + x.detalle.motivo : '') : x.detalle && x.detalle.cuit ? 'CUIT ' + x.detalle.cuit + (x.detalle.motivo ? ' · ' + x.detalle.motivo : '') : x.detalle && x.detalle.motivo ? 'Motivo: ' + x.detalle.motivo : x.detalle && x.detalle.nombre_cianbox ? 'Nombre en Cianbox: ' + x.detalle.nombre_cianbox : '') + '</small></div>').join('');
      if (!off) b.innerHTML = '<div class="requests" id="paHL">' + (html || '<p class="micro">Sin modificaciones registradas.</p>') + '</div>'; else b.querySelector('#paHL').insertAdjacentHTML('beforeend', html);
      const old = b.querySelector('#paHMore'); if (old) old.remove();
      if (L.length === 25) { b.insertAdjacentHTML('beforeend', '<button class="btn outline wfull" type="button" id="paHMore" style="margin-top:8px">Cargar más</button>'); b.querySelector('#paHMore').onclick = () => historial(off + 25); }
    }
    async function pendientes() {
      const b = modal('Pendientes de identificación', '<p class="micro">Consultando…</p>');
      let L; try { L = await api.comEcheqPending(); } catch (e) { b.innerHTML = '<div class="note warn">' + esc(errMsg(e)) + '</div>'; return; }
      b.innerHTML = '<p class="micro">El nombre de Cianbox no identifica a un único cliente del padrón. Elegí el cliente correcto: se recuerda para las próximas importaciones. Nunca se usa el CUIT del emisor del cheque.</p>' +
        L.map((x, i) => '<div class="card flat pad" style="margin-top:8px"><b>' + esc(x.cliente) + '</b><small class="micro" style="display:block">' + x.filas + ' E-CHEQ · último ' + dmy(x.ultima) + '</small>' +
          '<input class="input" data-pq="' + i + '" placeholder="Buscar el cliente del padrón (nombre o CUIT)" style="margin-top:6px"><div data-ps="' + i + '"></div></div>').join('');
      b.querySelectorAll('[data-pq]').forEach(inp => { let t; inp.oninput = () => { clearTimeout(t); t = setTimeout(async () => { const i = inp.dataset.pq, out = b.querySelector('[data-ps="' + i + '"]'), qq = inp.value.trim(); if (qq.length < 2) { out.innerHTML = ''; return; }
        let C = []; try { C = await api.comSearchClients(qq, 8); } catch (e) { out.innerHTML = '<div class="note warn">' + esc(errMsg(e)) + '</div>'; return; }
        out.innerHTML = '<div class="sugg">' + C.map((c, k) => '<button type="button" data-pk="' + k + '"><b>' + esc(c.razon_social) + '</b><small>Código ' + esc(c.erp_id) + (c.cuit ? ' · CUIT ' + esc(c.cuit) : '') + '</small></button>').join('') + '</div>';
        out.querySelectorAll('[data-pk]').forEach(btn => btn.onclick = async () => { const c = C[+btn.dataset.pk];
          if (!confirm('¿Asignar «' + L[+i].cliente + '» al cliente ' + c.razon_social + ' (código ' + c.erp_id + ')?')) return;
          try { const r = await api.comEcheqAssign(L[+i].cliente, c.id); toast('Cliente identificado: ' + r.filas + ' E-CHEQ asignados.'); pendientes(); load(); } catch (e) { toast(errMsg(e), true); } }); }, 300); }; });
      if (!L.length) b.innerHTML = '<p class="micro">No hay pendientes de identificación.</p>';
    }
    async function importar(f) {
      const b = modal('Importar valores en cartera', '<p class="micro">Leyendo ' + esc(f.name) + ' en este equipo…</p>');
      let P1, prev, sha;
      try {
        if (!window.XLSX) await new Promise((ok, ko) => { const sc = document.createElement('script'); sc.src = '/legacy/xlsx.full.min.js'; sc.onload = ok; sc.onerror = () => ko(new Error('No se pudo cargar el lector de Excel.')); document.head.appendChild(sc); });
        const buf = await f.arrayBuffer(), wb = window.XLSX.read(buf, { type: 'array' });
        P1 = parseValores(window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null }));
        const h = await crypto.subtle.digest('SHA-256', buf); sha = Array.from(new Uint8Array(h), x => x.toString(16).padStart(2, '0')).join('');
        prev = await api.comEcheqImport(f.name, sha, P1.echeq, null, false);   // VISTA PREVIA: el servidor identifica y cuenta, sin guardar
      } catch (e) { b.innerHTML = '<div class="note warn">' + esc(errMsg(e)) + '</div>'; return; }
      const MOT = { SIN_CLIENTE: 'sin cliente', SIN_RECIBO: 'sin recibo', SIN_FECHA_RECIBO: 'sin fecha de recibo', FECHA_FUTURA: 'fecha de recibo futura', FECHA_INVALIDA: 'fecha inválida', SIN_DATO_ELECTRONICO: 'sin dato «Electronico»' };
      const desc = [...P1.descartados, ...(prev.descartes || [])], ID = { AMBIGUO: 'varios clientes con ese nombre', SIN_COINCIDENCIA: 'no figura en el padrón' };
      const M = [['Registros encontrados', P1.registros], ['E-CHEQ válidos', prev.validos], ['Cheques físicos (excluidos)', P1.fisicos], ['Clientes', prev.clientes], ['Nuevos antecedentes', prev.nuevos_antecedentes],
        ['Antecedentes actualizados', prev.antecedentes_actualizados], ['Estado actualizado (rechazados / anulados)', prev.estado_actualizado || 0], ['Sin cambio (fecha anterior a la registrada)', prev.sin_cambio_fecha_anterior], ['Registros duplicados', prev.duplicados_archivo + prev.ya_importados],
        ['Registros descartados', desc.length], ['Errores de identificación', prev.errores_identificacion.length]];
      b.innerHTML = '<p class="micro">' + esc(f.name) + ' · fecha del RECIBO, solo cheques electrónicos. Se envían al servidor solo los E-CHEQ (' + P1.echeq.length + ' filas), sin guardar el archivo.</p>' +
        '<div class="tablewrap"><table class="tbl compact" data-pa-preview><tbody>' + M.map(([l, v]) => '<tr><td>' + l + '</td><td style="text-align:right"><b>' + v + '</b></td></tr>').join('') + '</tbody></table></div>' +
        (prev.errores_identificacion.length ? '<div class="note warn" style="margin-top:10px"><b>Quedan pendientes de revisión (no se adivina el cliente):</b><br>' + prev.errores_identificacion.map(x => esc(x.cliente) + ' · ' + (ID[x.motivo] || x.motivo) + ' · ' + x.filas + ' E-CHEQ').join('<br>') + '</div>' : '') +
        (desc.length ? '<p class="micro" style="margin-top:8px">Descartados: ' + desc.slice(0, 12).map(x => 'fila ' + x.fila + ' (' + (MOT[x.motivo] || x.motivo) + ')').join(' · ') + (desc.length > 12 ? '…' : '') + '</p>' : '') +
        '<p class="micro">La importación es acumulativa: no borra antecedentes por ausencia, no reemplaza una fecha más reciente por una anterior, no levanta suspensiones y NO renueva vigencias (solo actualiza el promedio).</p>' +
        '<div class="row" style="gap:8px;margin-top:10px"><button class="btn primary" type="button" id="paImpOk"' + (prev.a_guardar ? '' : ' disabled') + '>' + (prev.a_guardar ? 'Confirmar importación (' + prev.a_guardar + ' E-CHEQ nuevos)' : 'Nada nuevo para importar') + '</button><button class="btn outline" type="button" data-close2>Cancelar</button></div>';
      b.querySelector('[data-close2]').onclick = () => { $('#comModal').innerHTML = ''; };
      b.querySelector('#paImpOk').onclick = async e => { e.target.disabled = true;
        try { const r = await api.comEcheqImport(f.name, sha, P1.echeq, { registros: P1.registros, fisicos: P1.fisicos, descartados_navegador: P1.descartados.length }, true);
          $('#comModal').innerHTML = ''; toast('Importación guardada: ' + r.a_guardar + ' E-CHEQ nuevos · ' + r.nuevos_antecedentes + ' clientes nuevos · ' + r.antecedentes_actualizados + ' actualizados.'); load(); }
        catch (x) { toast(errMsg(x), true); e.target.disabled = false; } };
    }
  }
  async function vInformes(m, viewSeq = st.viewSeq) {
    const to = ymd(new Date()), from = st.from || addDays(to, -90), [rp, ds, alh] = await Promise.all([api.comReport(from, st.to || to), api.comDispatchStats(from, st.to || to), st.alhKeep ? Promise.resolve(null) : api.comAlarmHistoryPage ? api.comAlarmHistoryPage(from, st.to || to, null, 25).catch(e => { if (isForbidden(e)) throw e; return { items: [] }; }) : (api.comAlarmHistory ? api.comAlarmHistory(from, st.to || to).then(x => ({ items: x })).catch(e => { if (isForbidden(e)) throw e; return { items: [] }; }) : { items: [] })]);
    if (disposed || st.locked || st.tab !== 'informes' || viewSeq !== st.viewSeq) return;
    if (alh) st.alh = { items: alh.items || [], cursor: alh.next_cursor || null, more: !!alh.has_more, from, to: st.to || to };   // con «Cargar más» se CONSERVA lo acumulado
    const T = (cols, rows) => '<div class="tablewrap"><table class="tbl"><thead><tr>' + cols.map(c => '<th>' + c[0] + '</th>').join('') + '</tr></thead><tbody>' + (rows.map(r => '<tr>' + cols.map(c => '<td>' + c[1](r) + '</td>').join('') + '</tr>').join('') || '<tr><td colspan="' + cols.length + '">Sin datos en el período.</td></tr>') + '</tbody></table></div>';
    m.innerHTML = head('INFORMES', 'Informe de decisiones comerciales', 'Solicitado vs. autorizado, tiempos de resolución, canales, clientes y evolución. «Concretado» solo con fuente que lo acredite.') +
      '<div class="card" style="margin-bottom:14px"><div class="fg"><label class="field"><span>DESDE</span><input class="input" type="date" id="iFrom" value="' + from + '"></label><label class="field"><span>HASTA</span><input class="input" type="date" id="iTo" value="' + (st.to || to) + '"></label></div><button class="btn outline" type="button" id="iCsv">↓ Exportar CSV</button></div>' +
      '<section class="card"><h2>Por tipo y estado</h2>' + T([['Tipo', r => esc(TYPE[r.tipo] || r.tipo)], ['Estado', r => pill(r.estado)], ['Cantidad', r => r.cantidad], ['Solicitado', r => money(r.solicitado)], ['Autorizado', r => money(r.autorizado)]], rp.por_tipo_estado) +
      '<p class="micro">Concretado: ' + esc(rp.concretado || 'sin fuente que lo acredite') + '</p></section>' +
      '<section class="card" style="margin-top:14px"><h2>Aprobaciones por aprobador</h2>' + T([['Asignado', r => esc(r.asignado || '—')], ['Resolvió', r => esc(r.resuelto_por || '—')], ['Como', r => esc(r.como === 'SUPLENTE_ADMIN' ? 'Suplencia (Administrador General)' : r.como || '—')], ['Cantidad', r => r.cantidad], ['Horas promedio', r => r.horas_promedio ?? '—']], rp.por_aprobador) + '</section>' +
      '<div class="grid two" style="margin-top:14px"><section class="card"><h2>Por canal</h2>' + T([['Canal', r => esc(r.canal)], ['Sucursal / cartera', r => esc(r.sucursal || r.cartera || '—')], ['Cantidad', r => r.cantidad], ['Autorizado', r => money(r.autorizado)]], rp.por_canal) + '</section>' +
      '<section class="card"><h2>Evolución mensual</h2>' + T([['Mes', r => esc(r.mes)], ['Cantidad', r => r.cantidad], ['Solicitado', r => money(r.solicitado)], ['Autorizado', r => money(r.autorizado)]], rp.por_mes || []) + '</section></div>' +
      '<section class="card" style="margin-top:14px"><h2>Vencimientos autorizados</h2>' + T([['Autorización', r => esc(r.numero)], ['Cliente', r => esc(r.cliente)], ['Tipo', r => esc(TYPE[r.tipo] || r.tipo)], ['Importe', r => money(r.importe)], ['Vence', r => dmy(r.vence)]], rp.vencimientos) + '</section>' +
      '<section class="card" style="margin-top:14px"><h2>Alarmas urgentes</h2><p class="micro">Historial inmutable: activación, destinatarios, escalamiento, atención y resolución comercial.</p>' +
      T([['Alarma', r => esc(r.number)], ['Pedido · hoja', r => esc(r.order_ref + ' · ' + r.sheet_key)], ['Solicitó', r => esc(String(r.raised_by || '').split(' — ')[0]) + ' · ' + when(r.raised_at)],
         ['Inicial', r => esc(String(r.initial_user || '').split(' — ')[0])], ['Escalada', r => r.escalated_at ? when(r.escalated_at) + ' → ' + esc((r.escalated_to || []).map(x => String(x).split(' — ')[0]).join(', ')) : '—'],
         ['Atendió', r => r.attended_at ? esc(String(r.attended_by || '').split(' — ')[0]) + ' · ' + when(r.attended_at) + ' (' + r.seconds_to_attend + ' s)' : '<b>' + esc(r.status) + '</b>'],
         ['Resolución comercial', r => r.resolucion_comercial ? esc(r.resolucion_comercial.estado + (r.resolucion_comercial.resolvio ? ' · ' + String(r.resolucion_comercial.resolvio).split(' — ')[0] : '')) : '—']], st.alh.items) + '<p class="micro" id="alhCount">' + st.alh.items.length + ' alarma(s) · ' + (st.alh.more ? '<b>quedan más</b>' : 'no hay más') + '</p>' +
         (st.alh.more ? '<button class="btn outline" type="button" id="alhMore">Cargar más alarmas</button>' : '') + '</section>' +
      '<section class="card" style="margin-top:14px"><h2>Despachos por transportista y zona</h2><p class="micro">Solo hojas reales publicadas en el período (sin destinos ni métricas inventadas).</p>' +
      T([['Transportista', r => esc(r.transportista)], ['Zona', r => esc(r.zona)], ['Hojas', r => r.hojas], ['Paradas', r => r.paradas], ['Entregadas', r => r.entregadas]], ds) + '</section>' +
      '<p class="micro" style="margin-top:10px">' + esc(rp.score_externo || '') + '</p>';
    $('#iFrom').onchange = e => { st.from = e.target.value; render(); }; $('#iTo').onchange = e => { st.to = e.target.value; render(); };
    $('#iCsv').onclick = () => { const rows = [['tipo', 'estado', 'cantidad', 'solicitado', 'autorizado']].concat(rp.por_tipo_estado.map(r => [r.tipo, r.estado, r.cantidad, r.solicitado, r.autorizado]));
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.join(';')).join('\n')], { type: 'text/csv' })); a.download = 'autorizaciones_' + from + '_' + (st.to || to) + '.csv'; a.click(); };
    const amb = $('#alhMore'); if (amb) amb.onclick = async () => { try { const r = await api.comAlarmHistoryPage(st.alh.from, st.alh.to, st.alh.cursor, 25);
      const seen = new Set(st.alh.items.map(x => x.id)); st.alh.items = st.alh.items.concat((r.items || []).filter(x => !seen.has(x.id))); st.alh.cursor = r.next_cursor; st.alh.more = !!r.has_more;
      const y = window.scrollY; st.alhKeep = true; try { await vInformes(m); } finally { st.alhKeep = false; } window.scrollTo(0, y); } catch (e) { toast(errMsg(e), true); } };
  }
  nav(); await render(); if (receiptsOnly) return { render, state: st }; try { await pollBell(true); } catch (e) { if (isForbidden(e)) lockOut(); else setConn(false, e); }
  if (disposed || st.locked) return { render, state: st };
  if (navigator.onLine === false) setConn(false, { message: 'el dispositivo no tiene conexión' });
  ticker = startWaitTicker(app, alive, () => skew);
  window.addEventListener('online', onOnline); window.addEventListener('offline', onOffline); document.addEventListener('visibilitychange', onVisible);
  timer = setInterval(() => { if (!alive()) { dispose(); return; } tick(); }, 20000);   // MISMO intervalo de 20 s de siempre
  return { render, state: st };
}

function fxInfo(r,amount) {
  if (r.kind !== 'FINANCIACION' || !r.usd_ars || !Number(amount)) return '';
  return '<small style="display:block;color:var(--teal);font-size:13px;font-weight:800">' + usdLabel(amount,r.usd_ars).split(' · ')[0] + '</small>';
}
function fxEdit(el,r,amount) {
  if (r.kind !== 'FINANCIACION' || !r.usd_ars) return;
  let label=el.parentElement.querySelector('[data-usd-edit]');
  if (!label) { label=document.createElement('small'); label.dataset.usdEdit=''; el.after(label); }
  label.textContent=usdLabel(amount,r.usd_ars);
}
