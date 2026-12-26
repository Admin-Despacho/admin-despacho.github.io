// Solo destinatarios internos registrados al confirmar la baja.
const escapeHtml = value => String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export async function sendBajas(store,provider){
  const results=[];
  for(const j of await store.claim(10)){
    let patch;
    try{
      const p=j.payload;
      const subject='OK Accesorios · Baja de financiación confirmada · '+String(p.numero).replace(/[\r\n]/g,' ');
      const lines=[['Cliente',p.cliente],['Pedido o comprobante',p.pedido],['Motivo de la baja',p.motivo],
       ['Solicitó',p.comercial],['Aprobó',p.maxi],['Comentario de Maxi',p.comentario],['Confirmó',p.admin],['Observación de Administración',p.nota],
       ['Saldo pendiente al cancelar','$ '+Number(p.saldo).toLocaleString('es-AR',{minimumFractionDigits:2})],
       ['Fecha y hora',new Date(p.fecha).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})]].filter(([,v])=>v);
      const note='Se canceló el plan de cuotas. Los pagos registrados se conservan y el saldo pendiente no se considera cobrado.';
      const text=[subject,...lines.map(([k,v])=>k+' · '+v),note].join('\n');
      const html='<div style="font:15px Arial;color:#102b44"><p>OK Accesorios · Uso interno</p><h2>'+escapeHtml(subject)+'</h2>'+lines.map(([k,v])=>'<p><b>'+k+'</b> · '+escapeHtml(v)+'</p>').join('')+'<p>'+note+'</p></div>';
      const result=await provider.send({to:j.recipient,subject,text,html,attachments:[],idempotencyKey:'fin-baja|'+j.id});
      patch={status:'SENT',sent_at:new Date().toISOString(),provider_id:result?.id||null,error:null};
    }catch(e){patch={status:'ERROR',error:String(e.message||e).slice(0,500),due_at:new Date(Date.now()+60000*Math.min(60,2**j.attempts)).toISOString()};}
    await store.finish(j,patch);
    results.push({baja:j.id,status:patch.status});
  }
  return results;
}
