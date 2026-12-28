// El operador sigue en el diálogo de publicación, con sus bultos y opciones intactos.
export async function resolveOrderConflict(api,modal,sheet,orders){
  const box=modal.querySelector('#pubConflict'), go=modal.querySelector('#pubGo');
  const rpc=(ids,ask=null)=>api._rpc('route_order_conflicts',{p_sheet:sheet,p_orders:ids,p_ask:ask});
  const add=(tag,text,parent=box)=>{
    const el=document.createElement(tag);el.textContent=text;parent.appendChild(el);return el;
  };
  const button=(label,parent)=>{
    const b=add('button',label,parent);b.type='button';b.className='btn soft';b.style.margin='6px 4px 2px 0';return b;
  };
  const ready=()=>modal.isConnected && !box.hidden && !go.disabled;
  const seq=modal._checkSeq=(modal._checkSeq||0)+1;
  box.hidden=false;box.textContent='Verificando reservas de pedidos…';
  let rows;
  try{rows=await rpc(orders);}catch(e){box.textContent='No se pudo consultar la hoja anterior. '+e.message;return;}
  if(!modal.isConnected||seq!==modal._checkSeq)return;
  if(!rows.length){box.hidden=true;box.replaceChildren();return;}
  box.replaceChildren();
  add('strong',rows.length?'REVISAR · Pedidos en otra hoja':'La reserva cambió. Volvé a publicar.');
  const asked=new Set();
  for(const x of rows){
    const panel=add('span','');
    panel.style.cssText='display:block;margin:8px 0;background:#fff6dd;color:#49350b;padding:12px;border-radius:9px;text-align:left;overflow-wrap:anywhere';
    add('b','Pedido '+x.order+' · '+(x.number?'Hoja '+x.number:'Borrador '+(x.draft||''))+' · '+x.state,panel);
    const type=x.kind==='INTERNO'?'Transportista interno':x.kind==='EXTERNO'?'Transportista externo':'Responsable';
    const who=[x.responsible,x.carrier!==x.responsible?x.carrier:null].filter(Boolean).join(' · ');
    add('span',type+' · '+(who||'Sin asignar'),panel).style.display='block';
    if(x.ask){
      add('span','Pedile al responsable que revise las paradas y cierre la hoja al terminar. ',panel);
      if(!asked.has(x.route)){
        asked.add(x.route);
        const ask=button('Solicitar cierre de hoja',panel);
        ask.onclick=async()=>{
          if(!modal.isConnected||modal._accion||ask.disabled)return;ask.disabled=true;
          try{
            const updated=await rpc([x.order],x.route);
            ask.textContent=updated.some(u=>u.route===x.route&&u.ask)?'Cierre solicitado en la app':'El estado cambió. Actualizá.';
          }catch(e){ask.disabled=false;add('span',e.message,panel);}
        };
      }
    }else if(x.release){
      add('span',x.kind==='INTERNO'?'Traslado interno terminado. Confirmá que corresponde el despacho siguiente.':'Ya se despachó al transporte externo. Verificá que no se haya entregado al cliente y que corresponda despacharlo otra vez.',panel).style.display='block';
    }else add('span',x.state==='BORRADOR'?'El responsable debe quitarlo del otro borrador.':'No se puede liberar desde esta hoja. Revisá el estado de entrega y cobro.',panel).style.display='block';
  }
  if(rows.length && rows.every(x=>x.release)){
    const label=add('label','');label.style.cssText='display:flex;align-items:center;gap:8px;padding:8px;color:#123';
    const check=add('input','',label);check.type='checkbox';check.style.width='auto';
    add('span','Verifiqué que corresponde el nuevo despacho y que no se duplica una entrega al cliente.',label);
    const send=button(rows.length===1?'Liberar pedido y publicar':'Liberar pedidos y publicar');
    send.className='btn go';send.disabled=true;
    check.onchange=()=>{send.disabled=!check.checked;};
    send.onclick=()=>{
      if(!check.checked||modal._accion)return;
      if(!ready()){add('span',' Completá primero los demás pendientes de Revisar.');return;}
      modal._releaseOnce=rows.map(({order,route,sheet})=>({order,route,sheet}));
      go.click();modal._releaseOnce=null;
    };
  }
  if(rows.length)button('Actualizar estado').onclick=()=>{if(!modal._accion)resolveOrderConflict(api,modal,sheet,orders);};
  box.scrollIntoView({block:'nearest'});
}
