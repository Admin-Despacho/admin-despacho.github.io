// AUTORIZACIONES COMERCIALES · 15/12/2026
//  · HORARIOS Y REEMPLAZOS DE APROBADORES (Panel General, solo Administración): lun a vie y sábado, reemplazo por titular.
//  · CUPO MENSUAL DE FINANCIACIÓN PROPIA · BETA: carga de ventas del mes anterior (solo Administración), aviso a Comercial y al aprobador.
// El servidor calcula y valida TODO; esta pantalla solo muestra y envía. Una consulta al abrir; sin actualización automática.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => n == null || n === '' ? '—' : '$ ' + Number(n).toLocaleString('es-AR', { maximumFractionDigits: 0 });
const nm = s => String(s || '').split(' — ')[0];
const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const mesDe = m => MES[Number(String(m).slice(5, 7)) - 1] + ' ' + String(m).slice(0, 4);
const mesAnterior = m => { const y = Number(String(m).slice(0, 4)), k = Number(String(m).slice(5, 7)); return MES[(k + 10) % 12] + (k === 1 ? ' ' + (y - 1) : ''); };
const when = s => s ? new Date(s).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
const parseMoney = v => Number(String(v || '').replace(/\./g, '').replace(',', '.').replace(/[^\d.]/g, '')) || 0;

// ===================== HORARIOS (Panel General) =====================
export function hoursPanel(h) {
  if (!h) return '';
  const opts = (sel, me) => '<option value="">— sin reemplazo —</option>' + h.items.filter(u => u.user_id !== me).map(u => '<option value="' + esc(u.user_id) + '"' + (u.user_id === sel ? ' selected' : '') + '>' + esc(nm(u.name)) + (u.email ? ' · ' + esc(u.email) : '') + (u.habilitado === false ? ' (no habilitado)' : '') + '</option>').join('');
  const t = (u, k) => '<input class="input" type="time" data-h="' + k + '" value="' + esc(u[k] || '') + '" aria-label="' + k + ' de ' + esc(nm(u.name)) + '" style="min-width:0">';
  return '<section class="card" style="margin-top:14px" data-hours-panel><div class="sectionhead"><h2>Horarios y reemplazos de aprobadores</h2>' +
    '<label class="micro"><input type="checkbox" id="hEnabled"' + (h.enabled ? ' checked' : '') + '> Activado</label></div>' +
    '<p class="micro">Si llega una solicitud cuando el titular está fuera de su horario y su reemplazo <b>sí</b> está trabajando, va al reemplazo (con la alarma). Cuando el titular ingresa, lo que sigue pendiente <b>vuelve a él</b>. Fuera del horario laboral se respeta la asignación de siempre. Vacío = ese día no trabaja; domingo nadie. Sin horario cargado, nada cambia.</p>' +
    '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:10px">' +
    h.items.map(u => '<div class="card" data-hu="' + esc(u.user_id) + '" style="padding:12px;margin:0;min-width:0"><div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap"><span><b>' + esc(nm(u.name)) + '</b>' +
      (u.email ? '<small style="display:block;color:var(--mut)">' + esc(u.email) + '</small>' : '') + (u.habilitado === false ? '<small style="display:block;color:#b42318" data-hno>No habilitado: ' + esc(u.motivo_no_habilitado || '') + '</small>' : '') + '</span>' +
      '<span class="micro">' + (u.ahora_en_horario == null ? 'sin horario' : u.ahora_en_horario ? '<b style="color:#027a48">en horario ahora</b>' : 'fuera de horario ahora') + '</span></div>' +
      '<div style="display:grid;grid-template-columns:auto minmax(0,1fr) auto minmax(0,1fr);gap:6px;align-items:center;margin-top:8px"><span class="micro">Lun a vie</span>' + t(u, 'lv_in') + '<span class="micro">a</span>' + t(u, 'lv_out') +
      '<span class="micro">Sábado</span>' + t(u, 'sa_in') + '<span class="micro">a</span>' + t(u, 'sa_out') + '</div>' +
      '<label class="field" style="margin-top:8px"><span>REEMPLAZO FUERA DE HORARIO</span><select data-hsub>' + opts(u.substitute, u.user_id) + '</select></label>' +
      (u.aviso ? '<div class="note warn" data-haviso style="margin-top:6px">' + esc(u.aviso) + '</div>' : '') +
      '<button class="btn outline wfull" type="button" data-hsave style="margin-top:8px">Guardar horario de ' + esc(nm(u.name)) + '</button></div>').join('') + '</div></section>';
}
export function wireHours(host, api, toast, errMsg, reload) {
  const en = host.querySelector('#hEnabled'); if (!en) return;
  en.onchange = async () => { try { await api.comHoursSetEnabled(en.checked); toast(en.checked ? 'Horarios activados.' : 'Horarios desactivados: asignación de siempre.'); } catch (e) { toast(errMsg(e), true); en.checked = !en.checked; } };
  host.querySelectorAll('[data-hsave]').forEach(b => b.onclick = async () => {
    const tr = b.closest('[data-hu]'), v = k => tr.querySelector('[data-h="' + k + '"]').value;
    b.disabled = true;
    try { const r = await api.comHoursSet(tr.dataset.hu, { lv_in: v('lv_in'), lv_out: v('lv_out'), sa_in: v('sa_in'), sa_out: v('sa_out') }, tr.querySelector('[data-hsub]').value || null); toast(r && r.aviso ? r.aviso : 'Horario guardado.', !!(r && r.aviso)); reload(); }
    catch (e) { toast(errMsg(e), true); b.disabled = false; }
  });
}

// ===================== CUPO DE FINANCIACIÓN PROPIA (beta) =====================
const bar = (v, max, color) => { const p = max > 0 ? Math.min(100, Math.max(0, v / max * 100)) : 0; return '<div style="height:10px;border-radius:6px;background:var(--soft,#eef3f5);overflow:hidden;margin:3px 0 8px"><i style="display:block;height:100%;width:' + p + '%;background:' + (v > max ? '#b42318' : color) + '"></i></div>'; };
const debtLine = d => {
  if (!d) return '';
  const nr = d.no_reflejadas || { total: 0, cantidad: 0 }, carga = d.carga ? ' · «Saldo comprobante» del ' + when(d.carga.at) : '';
  if (d.cianbox == null) return '<b>Deuda a verificar:</b> ' + esc((d.motivos || []).join('; ')) + (nr.cantidad ? ' · aprobadas no reflejadas en Cianbox: ' + money(nr.total) : '');
  return 'Deuda vigente: <b>' + money(d.vigente) + '</b> = Cianbox ' + money(d.cianbox) + ' (' + d.comprobantes + ' factura' + (d.comprobantes === 1 ? '' : 's') + ' en cuotas' + carga + ')' +
    (nr.cantidad ? ' + aprobadas todavía no reflejadas ' + money(nr.total) + ' (' + nr.cantidad + ')' : '') +
    (d.a_verificar ? ' · ' + d.a_verificar + ' a verificar (' + money(d.a_verificar_saldo) + ', no suman)' : '') +
    (d.status === 'A_VERIFICAR' ? ' · <b style="color:#b42318">Deuda a verificar:</b> ' + esc((d.motivos || []).join('; ')) : '') +
    (d.posterior_no_valida ? ' · hay una carga posterior no válida (' + esc(d.posterior_no_valida.estado) + ')' : '');
};
export const quotaError = () => '<div class="note" data-quota="ERROR" style="margin-top:8px">No se pudo consultar el cupo de financiación propia en este momento. <b>Podés continuar</b>: el cupo es informativo (beta).</div>';
export function quotaPanel(q) {
  if (!q) return '';
  const hoy = q.month || '', head = '<section class="card" style="margin-top:14px" data-quota-panel><div class="sectionhead"><h2>Cupo de financiación propia <span class="pill pending" style="font-size:11px">BETA</span></h2>' +
    '<label class="micro"><input type="checkbox" id="qEnabled"' + (q.enabled ? ' checked' : '') + '> Activado</label></div>';
  if (!q.enabled) return head + '<p class="micro">Desactivado: no se muestra a Comercial ni a los aprobadores.</p></section>';
  return head + '<p class="micro">Cupo del mes = ventas del mes anterior × porcentaje. Cada financiación propia aprobada lo descuenta. La deuda vigente (saldo de las facturas en cuotas del «Saldo comprobante») no debería superar el mismo importe. <b>Beta: solo informa, no bloquea.</b> Solo los Administradores cargan las ventas.</p>' +
    '<div class="fg"><label class="field"><span>MES DEL CUPO</span><div class="input" style="background:var(--soft)">' + esc(mesDe(hoy)) + '</div></label>' +
    '<label class="field"><span>VENTAS DE ' + esc(mesAnterior(hoy).toUpperCase()) + ' ($)</span><input class="input" id="qSales" inputmode="numeric" value="' + (q.loaded ? Number(q.sales).toLocaleString('es-AR') : '') + '" placeholder="Ej.: 300.000.000"></label>' +
    '<label class="field"><span>% PARA FINANCIACIÓN PROPIA</span><input class="input" id="qPct" inputmode="decimal" value="' + (q.loaded ? String(q.pct).replace('.', ',') : '10') + '"></label>' +
    (q.loaded ? '<label class="field spanall"><span>MOTIVO (obligatorio para corregir)</span><input class="input" id="qNote" maxlength="200" placeholder="Ej.: ventas corregidas por Contaduría"></label>' : '') + '</div>' +
    '<button class="btn primary" type="button" id="qSave">' + (q.loaded ? 'Corregir cupo' : 'Cargar cupo del mes') + '</button>' +
    (q.loaded ? quotaBox(q, 0, { admin: true }) + (q.debt && q.debt.a_verificar_detalle && q.debt.a_verificar_detalle.length ? '<p class="micro">A verificar (no suman): ' + q.debt.a_verificar_detalle.map(x => esc(x.comprobante) + ' ' + money(x.saldo) + ' (' + esc(x.motivo) + ')').join(' · ') + '</p>' : '') + (q.uses && q.uses.length ? '<h3 style="margin-top:12px">Aprobaciones del mes</h3><div class="tablewrap"><table class="tbl"><thead><tr><th>Autorización</th><th>Cliente</th><th>Importe</th><th>Disponible antes</th><th>Estado</th></tr></thead><tbody>' +
      q.uses.map(u => '<tr><td>' + esc(u.number) + '</td><td>' + esc(u.client) + '</td><td>' + money(u.amount) + '</td><td>' + money(u.available_before) + '</td><td>' + (u.exceeds ? '<b style="color:#b42318">EXCEDE CUPO</b>' + (u.excess ? ' en ' + money(u.excess) : '') + (u.reason ? ' · ' + esc(u.reason) : ' · sin motivo') : 'Dentro del cupo') + (u.certified === false ? ' · <small>deuda a verificar</small>' : '') + '</td></tr>').join('') + '</tbody></table></div>' : '') +
      (q.history && q.history.length ? '<p class="micro">Correcciones: ' + q.history.map(h => money(h.sales) + ' × ' + h.pct + ' % (' + esc(nm(h.by)) + ') → corregido el ' + when(h.corrected_at) + ': ' + esc(h.reason)).join(' · ') + '</p>' : '')
      : '<div class="note warn" style="margin-top:10px">Cupo de ' + esc(mesDe(hoy)) + ' sin cargar: Comercial y los aprobadores trabajan como siempre. ' + debtLine(q.debt) + '</div>') + '</section>';
}
export function wireQuota(host, api, toast, errMsg, reload, month) {
  const en = host.querySelector('#qEnabled'); if (en) en.onchange = async () => { try { await api.comFinQuotaSetEnabled(en.checked); toast(en.checked ? 'Cupo (beta) activado.' : 'Cupo (beta) desactivado.'); reload(); } catch (e) { toast(errMsg(e), true); en.checked = !en.checked; } };
  const b = host.querySelector('#qSave'); if (!b) return;
  b.onclick = async () => {
    const sales = parseMoney(host.querySelector('#qSales').value), pct = Number(String(host.querySelector('#qPct').value).replace(',', '.')), note = host.querySelector('#qNote') ? host.querySelector('#qNote').value.trim() : null;
    if (!sales) { toast('Ingresá las ventas del mes anterior.', true); return; }
    if (!confirm('¿Cargar el cupo de financiación propia?\n\nVentas: ' + money(sales) + '\nPorcentaje: ' + pct + ' %\nCupo del mes: ' + money(Math.round(sales * pct) / 100))) return;
    b.disabled = true;
    try { const r = await api.comFinQuotaSet(month, sales, pct, note); toast(r.unchanged ? 'Sin cambios.' : 'Cupo guardado: ' + money(r.quota) + '.'); reload(); }
    catch (e) { toast(errMsg(e), true); b.disabled = false; }
  };
}
// recuadro de cupo: Comercial (al pedir), aprobador (al decidir) y Administración. amount = importe que se está pidiendo/aprobando.
export function quotaBox(q, amount, o = {}) {
  if (q && q.error) return quotaError();
  if (!q || !q.enabled) return '';
  if (!q.loaded) return o.admin ? '' : '<div class="note" data-quota="SIN_CARGAR" style="margin-top:8px"><b>Cupo de financiación propia (beta):</b> sin cargar este mes.</div>';
  const raw = q.available_raw != null ? Number(q.available_raw) : Number(q.available), exc = amount > 0 && amount > Math.max(0, raw), cert = q.certified !== false, low = raw < q.quota * 0.2;
  const titulo = raw < 0 ? '<b>Cupo excedido en ' + money(-raw) + '</b> · disponible $ 0' : '<b>Disponible para financiación propia: ' + money(raw) + '</b>';
  return '<div class="note ' + (exc || raw <= 0 || !cert ? 'warn' : '') + '" data-quota="' + (exc ? 'EXCEDE' : 'OK') + '" data-certified="' + cert + '" style="margin-top:8px' + (exc ? ';border-color:#b42318' : '') + '">' +
    titulo + ' <span class="pill pending" style="font-size:10px">BETA</span>' + (cert ? '' : ' <span class="pill" style="font-size:10px;background:#fef0c7;color:#93370d" data-nocert>NO CERTIFICADO · deuda a verificar</span>') +
    '<small style="display:block">Cupo de ' + esc(mesDe(q.month)) + ': ' + money(q.quota) + ' (' + q.pct + ' % de las ventas de ' + esc(mesAnterior(q.month)) + ') · otorgado ' + money(q.granted) + ' · limita ' + (q.limited_by === 'CUPO' ? 'el cupo del mes' : 'la deuda vigente') + '</small>' +
    (o.compact ? '<small style="display:block">' + debtLine(q.debt) + '</small>' : '<small style="display:block;margin-top:6px">Cupo del mes: ' + money(q.granted) + ' de ' + money(q.quota) + ' · disponible mensual ' + money(q.rest_quota) + '</small>' + bar(q.granted, q.quota, '#0e7c86') +
      '<small style="display:block">' + debtLine(q.debt) + ' · tope ' + money(q.debt_limit) + ' · disponible por deuda ' + money(q.rest_debt) + '</small>' + bar(Number(q.debt && q.debt.vigente) || 0, q.debt_limit, '#7a3db8')) +
    (exc ? '<div style="margin-top:6px;color:#b42318"><b>Excede lo disponible en ' + money(amount - Math.max(0, raw)) + '.</b> ' + (o.approver ? 'Podés aprobarla igual dejando el motivo: queda marcada «Excede cupo».' : 'Podés enviarla igual; el aprobador decide.') + '</div>' : low && !o.admin ? '<small style="display:block;margin-top:4px">Queda poco disponible este mes.</small>' : '') + '</div>';
}
export { parseMoney };
