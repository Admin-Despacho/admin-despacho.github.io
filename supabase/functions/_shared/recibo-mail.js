// Envío por versión presentada y compatibilidad con la cola histórica.
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const F = 'font-family:Arial,Helvetica,sans-serif;';
export const fmtNum = n => String(n == null ? '' : n).padStart(7, '0');
export const money = (cents, cur) => (cur === 'USD' ? 'US$ ' : '$ ') + (Number(cents || 0) / 100).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const when = t => t ? new Date(t).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

export function reciboEmail({ r, inlineLogo }) {
  const pending=r.status==='PENDIENTE';
  const note=pending?'El PDF adjunto corresponde al recibo enviado a Tesorería para su validación.':'El PDF adjunto es la constancia definitiva.';
  const titulo = pending?'RECIBO PENDIENTE DE VALIDACIÓN POR TESORERÍA':r.resolved_as === 'ADMINISTRACION' ? 'RECIBO APROBADO POR ADMINISTRACIÓN GENERAL' : 'RECIBO APROBADO POR TESORERÍA';
  const numero = fmtNum(r.number), total = money(r.total_cents, r.currency), d = r.data || {};
  const subject = 'OK Accesorios · Recibo X Nº ' + numero + ' · ' + total;
  const brand = inlineLogo && inlineLogo.content && inlineLogo.content_id ? '<img width="204" alt="OK Accesorios" src="cid:' + esc(inlineLogo.content_id) + '" style="display:block;max-width:100%;height:auto">'
    : '<strong style="' + F + 'font-size:20px;letter-spacing:2px;color:#092e3a">OK ACCESORIOS</strong>';
  const info = [['Recibo', 'X Nº ' + numero + ' · versión ' + r.version], ['Recibí de', d.entrega && d.entrega.nombre], ['Recibió', d.recibe && d.recibe.nombre], ['Concepto', d.concepto], ['Total', total],
    pending?['Enviado a Tesorería',when(r.created_at)]:[r.resolved_as === 'ADMINISTRACION' ? 'Aprobado por Administración General (en reemplazo de Tesorería)' : 'Aprobado por Tesorería', (r.resolved_by_name || '') + ' · ' + when(r.resolved_at)]]
    .filter(([, v]) => v).map(([k, v]) => '<tr><td style="' + F + 'padding:6px 0;font-size:13px;color:#627580;width:38%">' + esc(k) + '</td><td style="' + F + 'padding:6px 0;font-size:13px;color:#07151b;font-weight:bold">' + esc(v) + '</td></tr>').join('');
  const html = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(subject) + '</title></head>' +
    '<body style="margin:0;background:#eef3f5"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:16px 10px">' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="max-width:620px;border-radius:12px;overflow:hidden">' +
    '<tr><td style="padding:20px 24px;border-bottom:4px solid #0b3d91">' + brand + '</td></tr>' +
    '<tr><td bgcolor="#E5F6EF" style="' + F + 'padding:12px 24px;color:#117457;font-weight:bold;font-size:14px;letter-spacing:.5px">' + titulo + '</td></tr>' +
    '<tr><td style="' + F + 'padding:16px 24px;font-size:14px;color:#07151b"><p>'+note+'</p>' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0">' + info + '</table>' +
    (r.signed ? '' : '<p style="' + F + 'font-size:12px;color:#8a5d00;border:1px dashed #e5a400;border-radius:8px;padding:8px 10px">Este recibo no tiene las firmas de quien entrega y de quien recibe.</p>') +
    '<p style="' + F + 'font-size:12px;color:#627580">Si necesitás consultar por este recibo, indicá el número X Nº ' + esc(numero) + '.</p></td></tr>' +
    '<tr><td bgcolor="#092e3a" style="' + F + 'padding:14px 24px;color:#ffffff;font-size:13px"><strong>OK Accesorios</strong> · Tesorería</td></tr></table></td></tr></table></body></html>';
  const text = [subject, titulo, 'Recibí de: ' + (d.entrega && d.entrega.nombre || ''), 'Concepto: ' + (d.concepto || ''), 'Total: ' + total, note].join('\n');
  return { subject, html, text };
}

// store: { listJobs({statuses, ids}), receiptFor(job) → { r, pdf: { file_name, bytes } }, updateJob(id, patch) } · provider: { send(m), batchLimit?() }
export async function sendReciboEmails({ store, provider, onlyIds, inlineLogo, limit }) {
  const out = [];
  const max = limit != null ? limit : (provider.batchLimit ? await provider.batchLimit() : Infinity);
  for (const j of (await store.listJobs({ statuses: ['QUEUED', 'ERROR'], ids: onlyIds })).slice(0, max)) {
    if (store.claimJob && !await store.claimJob(j)) continue;
    let mail, file;
    try {
      const x = await store.receiptFor(j);
      if (!x || !x.r || (j.submission_version ? x.r.status!=='PENDIENTE' || x.r.version!==j.submission_version : x.r.status !== 'APROBADO')) throw new Error('estado o versión de recibo incorrectos');
      if (!x.pdf || !x.pdf.bytes || !x.pdf.bytes.length) throw new Error('falta el PDF definitivo');
      mail = reciboEmail({ r: x.r, inlineLogo }); file = x.pdf;
    } catch (e) { await store.updateJob(j.id, { status: 'ERROR', error: 'PREPARACIÓN: ' + String(e.message || e), retry_count: (j.retry_count || 0) + 1 }); out.push({ id: j.id, status: 'ERROR' }); continue; }
    try {
      const atts = [{ filename: file.file_name, content: file.bytes }].concat(inlineLogo && inlineLogo.content ? [inlineLogo] : []);
      const r = await provider.send({ to: j.recipient, idempotencyKey: 'rec|' + j.idempotency_key, ...mail, attachments: atts });
      await store.updateJob(j.id, { status: 'SENT', sent_at: new Date().toISOString(), provider_id: r && r.id, error: null }); out.push({ id: j.id, status: 'SENT' });
    } catch (e) { await store.updateJob(j.id, { status: 'ERROR', error: String(e.message || e), retry_count: (j.retry_count || 0) + 1 }); out.push({ id: j.id, status: 'ERROR' }); }
  }
  return out;
}

// Avisos internos separados del PDF del cliente. Datos de la versión resuelta.
export async function sendResolutionMail({ store, provider }) {
  const out = [];
  const max = provider.batchLimit ? await provider.batchLimit() : 10;
  if (!(max > 0)) return out;
  for (const j of await store.claim(Math.min(10, max))) {
    let patch;
    try {
      const p = j.payload;
      if (!['RECHAZADO','DEVUELTO'].includes(p.estado) || !p.motivo) throw new Error('Resolución inválida');
      const returned = p.estado === 'DEVUELTO';
      const subject = 'Recibo X Nº ' + p.numero + (returned ? ' devuelto para corregir' : ' rechazado') + ' · OK Accesorios';
      const rows = [
        ['Motivo',p.motivo], ['Quién entregó', p.entrega], ['Importe', money(p.importe,p.moneda)],
        ['Autor',p.autor], ['Sucursal',String(p.sucursal).replaceAll('_',' ')],
        ['Resolvió',p.responsable + ' · ' + (p.area === 'TESORERIA' ? 'Tesorería' : 'Administración General')],
        ['Fecha y hora',when(p.fecha)], ['Versión',j.version]
      ];
      const note = returned ? 'El autor debe revisar la diferencia, corregir el recibo y reenviarlo con el mismo número.' : 'El recibo quedó cerrado por rechazo definitivo.';
      const text = [subject,...rows.map(([k,v])=>k+': '+v),note].join('\n');
      const html = '<div style="'+F+'max-width:600px;color:#102b44"><p>OK Accesorios · Uso interno</p><h2>'+esc(subject)+'</h2>'+
        rows.map(([k,v])=>'<p><b>'+esc(k)+': </b>'+esc(v)+'</p>').join('')+'<p>'+esc(note)+'</p></div>';
      const result = await provider.send({to:j.recipient,subject,html,text,attachments:[],idempotencyKey:'rec-resolution|'+j.id});
      patch = {status:'SENT',sent_at:new Date().toISOString(),provider_id:result?.id || null,error:null};
    } catch (e) {
      patch = {status:'ERROR',error:String(e.message || e).slice(0,500),due_at:new Date(Date.now()+60000*Math.min(60,2**j.attempts)).toISOString()};
    }
    await store.finish(j,patch);
    out.push({id:j.id,status:patch.status});
  }
  return out;
}
