// DEVOLUCIONES (BETA) · correos de la cola dev_email_jobs (los arma el servidor con una instantánea del caso):
//   CONSTANCIA  → cliente: constancia de retiro (entrega parcial o devolución por falla)
//   ACEPTADA    → cliente: devolución aceptada, con lo controlado en Montecaseros
//   DIFERENCIA  → cada Administrador general activo: lo declarado no coincide con lo recibido
// Misma regla que los correos de entregas: nunca DNI, firma, ubicación ni notas internas del transportista.
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const F = 'font-family:Arial,Helvetica,sans-serif;';
const num = v => v == null || v === '' ? '—' : Number(v).toLocaleString('es-AR', { maximumFractionDigits: 3 });
const when = t => t ? new Date(t).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const KIND = { NO_ENTREGADO: 'Pedido no entregado', PARCIAL: 'Entrega parcial', FALLA: 'Devolución por falla' };
const ROL = { CLIENTE: 'Cliente', TRANSPORTISTA: 'Transportista', DEPOSITO: 'Depósito', CONTROL: 'Control Montecaseros' };
const STATUS = { EN_CAMINO: 'Retirada · en camino a control', RECIBIDO: 'Recibida en depósito', RECIBIDO_DIF: 'Recibida con diferencias', ACEPTADA: 'Aceptada', ACEPTADA_DIF: 'Aceptada con diferencias' };
const COLORS = { CONSTANCIA: ['#F1ECF8', '#7554aa'], ACEPTADA: ['#E5F6EF', '#117457'], DIFERENCIA: ['#FDECEA', '#b42318'] };

export function devolucionEmail({ kind, payload, inlineLogo }) {
  const p = payload || {}, items = Array.isArray(p.items) ? p.items : [];
  const orders = (p.orders || []).filter(Boolean).join(' + ');
  const subject = (payload && payload.copia_de ? 'Copia · ' : '') + (kind === 'CONSTANCIA' ? 'OK Accesorios · Constancia de retiro de mercadería · ' + p.number
    : kind === 'ACEPTADA' ? 'OK Accesorios · Devolución aceptada · ' + p.number
    : 'DIFERENCIA EN DEVOLUCIÓN | ' + p.number + ' | ' + (p.client || ''));
  const banner = kind === 'CONSTANCIA' ? 'CONSTANCIA DE RETIRO' : kind === 'ACEPTADA' ? (p.status === 'ACEPTADA_DIF' ? 'DEVOLUCIÓN ACEPTADA (CON DIFERENCIAS)' : 'DEVOLUCIÓN ACEPTADA') : 'DIFERENCIA ENTRE LO DECLARADO Y LO RECIBIDO';
  const intro = kind === 'CONSTANCIA' ? 'Retiramos la siguiente mercadería. Te vamos a avisar cuando la controlemos en Montecaseros.'
    : kind === 'ACEPTADA' ? 'Controlamos la mercadería que nos devolviste. Este es el detalle aceptado.'
    : 'Se registró una diferencia al ' + (p.kind === 'NO_ENTREGADO' ? 'recibir en depósito' : 'controlar en Devoluciones Montecaseros') + '. Revisá la trazabilidad completa en OK Despacho → Devoluciones.';
  const cell = 'style="' + F + 'padding:9px 10px;border-bottom:1px solid #dce6ea;font-size:13px;color:#07151b"';
  const head = 'style="' + F + 'padding:8px 10px;background:#e2f4f7;color:#092e3a;font-size:11px;text-transform:uppercase;letter-spacing:.4px"';
  const table = (cols, rows) => '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #dce6ea">' +
    '<tr>' + cols.map(c => '<th align="left" ' + head + '>' + c + '</th>').join('') + '</tr>' + rows.map(r => '<tr>' + r.map(v => '<td ' + cell + '>' + v + '</td>').join('') + '</tr>').join('') + '</table>';
  let detail;
  if (kind === 'DIFERENCIA') detail = table(['Concepto / código', 'Declarado', 'Recibido', 'Diferencia'], (p.diff || []).map(d => [esc(d[0]), esc(typeof d[1] === 'number' ? num(d[1]) : d[1]), esc(typeof d[2] === 'number' ? num(d[2]) : d[2]),
    d[3] == null ? '—' : '<b style="color:#b42318">' + (d[3] > 0 ? '+' : '') + esc(num(d[3])) + '</b>']));
  else if (!items.length) detail = "<p>Sin detalle de productos.</p>";
  else {   // V2: pedido de cada producto (paradas con varios pedidos) y productos cargados a mano identificados
    const multi = new Set(items.map(i => i.order).filter(Boolean)).size > 1, prod = i => esc(i.description) + (i.manual ? ' <i style="color:#8a5d00">(cargado a mano)</i>' : '') + (multi && i.order ? '<br><small style="color:#627580">Pedido ' + esc(i.order) + '</small>' : '');
    detail = kind === 'ACEPTADA' ? table(['Código', 'Producto', 'Cantidad aceptada', 'Resultado'], items.map(i => [esc(i.code), prod(i), esc(num(i.rec)), esc(i.resultado || '')]))
      : table(['Código', 'Producto', 'Cantidad', 'Motivo'], items.map(i => [esc(i.code), prod(i), esc(num(i.qty)), esc([i.motivo, i.detalle].filter(Boolean).join(' · '))])); }
  const info = [['Devolución N.º', p.number], ['Tipo', KIND[p.kind] || p.kind], ['Cliente', p.client], ['Pedido', orders], ['Comprobante de venta', (p.invoices || []).join(' · ')], ['Hoja', p.route], ['Estado', STATUS[p.status] || p.status], ['Transportista', p.driver],
    ['Fecha', when(kind === 'CONSTANCIA' ? p.created_at : p.closed_at || p.created_at)], ...(kind === 'DIFERENCIA' && p.obs ? [['Observación', p.obs]] : [])]
    .filter(([, v]) => v != null && v !== '').map(([k, v]) => '<tr><td style="' + F + 'padding:6px 0;font-size:13px;color:#627580;width:34%">' + esc(k) + '</td><td style="' + F + 'padding:6px 0;font-size:13px;color:#07151b;font-weight:bold">' + esc(v) + '</td></tr>').join('');
  const firmas = (p.firmas || []).map(f => esc((ROL[f.rol] || f.rol) + ': ' + f.nombre + ' · ' + when(f.at))).join('<br>');
  const [bg, fg] = COLORS[kind] || COLORS.CONSTANCIA;
  const brand = inlineLogo && inlineLogo.content && inlineLogo.content_id ? '<img width="204" alt="OK Accesorios" src="cid:' + esc(inlineLogo.content_id) + '" style="display:block;max-width:100%;height:auto">' : '<strong style="' + F + 'font-size:20px;letter-spacing:2px;color:#092e3a">OK ACCESORIOS</strong>';
  const html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(subject) + '</title></head>' +
    '<body style="margin:0;background:#eef3f5"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:16px 10px">' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="max-width:620px;border-radius:12px;overflow:hidden">' +
    '<tr><td style="padding:20px 24px;border-bottom:4px solid #10d7e7">' + brand + '</td></tr>' +
    '<tr><td bgcolor="' + bg + '" style="' + F + 'padding:12px 24px;color:' + fg + ';font-weight:bold;font-size:14px;letter-spacing:.5px">' + banner + '</td></tr>' +
    '<tr><td style="' + F + 'padding:16px 24px;font-size:14px;color:#07151b">' + (p.copia_de ? '<p style="font-size:12px;color:#627580;border:1px dashed #dce6ea;border-radius:8px;padding:8px 10px">Copia de control del correo enviado al cliente. No respondas a este correo.</p>' : '') + (kind === 'DIFERENCIA' ? '' : '<p>Hola, <strong>' + esc(p.client) + '</strong>:</p>') + '<p>' + esc(intro) + '</p>' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0">' + info + '</table><div style="height:12px"></div>' + detail +
    (firmas ? '<p style="' + F + 'font-size:12px;color:#627580;margin-top:14px"><b>Firmas registradas</b><br>' + firmas + '</p>' : '') +
    '<p style="' + F + 'font-size:12px;color:#627580">Si necesitás consultar por esta devolución, indicá el número de comprobante ' + esc(p.number) + '.</p></td></tr>' +
    '<tr><td bgcolor="#092e3a" style="' + F + 'padding:14px 24px;color:#ffffff;font-size:13px"><strong>OK Accesorios</strong> · Devoluciones</td></tr></table></td></tr></table></body></html>';
  const lines = kind === 'DIFERENCIA' ? (p.diff || []).map(d => d.join(' | ')) : items.map(i => [i.code, i.description, num(kind === 'ACEPTADA' ? i.rec : i.qty), kind === 'ACEPTADA' ? i.resultado : i.motivo].filter(Boolean).join(' · '));
  if (!items.length && kind !== "DIFERENCIA") lines.push("Sin detalle de productos.");
  const text = [subject, banner, intro, 'Comprobante: ' + p.number, 'Cliente: ' + (p.client || ''), orders ? 'Pedido: ' + orders : '', ...lines].filter(Boolean).join('\n');
  return { subject, html, text, ...(inlineLogo && inlineLogo.content ? { attachments: [inlineLogo] } : {}) };
}

// store: { listJobs({statuses, ids}), updateJob(id, patch) } · provider: { send(m), batchLimit?() }
export async function sendDevolucionEmails({ store, provider, onlyIds, inlineLogo, limit }) {
  const out = [];
  const max = limit != null ? limit : (provider.batchLimit ? await provider.batchLimit() : Infinity);
  for (const j of (await store.listJobs({ statuses: ['QUEUED', 'ERROR'], ids: onlyIds })).slice(0, max)) {
    let mail;
    try { mail = devolucionEmail({ kind: j.kind, payload: j.payload, inlineLogo }); }
    catch (e) { await store.updateJob(j.id, { status: 'ERROR', error: 'PLANTILLA: ' + String(e.message || e), retry_count: (j.retry_count || 0) + 1 }); out.push({ id: j.id, status: 'ERROR' }); continue; }
    try { const r = await provider.send({ to: j.recipient, idempotencyKey: 'dev|' + j.idempotency_key, ...mail }); await store.updateJob(j.id, { status: 'SENT', sent_at: new Date().toISOString(), provider_id: r && r.id, error: null }); out.push({ id: j.id, status: 'SENT' }); }
    catch (e) { await store.updateJob(j.id, { status: 'ERROR', error: String(e.message || e), retry_count: (j.retry_count || 0) + 1 }); out.push({ id: j.id, status: 'ERROR' }); }
  }
  return out;
}
