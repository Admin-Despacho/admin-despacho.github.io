// Ficha rápida en la barra. Consultas bajo demanda, sin cambiar la pantalla en uso.
export const lupa = '<button type="button" class="tab" id="comFind" style="min-width:44px;min-height:42px;color:#006b76;background:#def8fa;display:grid;place-items:center;padding:8px;flex:none" aria-label="Buscar cliente" aria-expanded="false" aria-controls="comFicha" title="Buscar cliente"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg></button>';
export function crearBuscador({host,api,esc,docLabel,preBox,money,dmy,pill,go,pay,canReceipt,dead,forbidden,lockOut}){
  const find=s=>host.querySelector(s);
  const root=document.createElement('section');
  root.id='comFicha';root.hidden=true;
  root.style.cssText='margin:4px clamp(10px,2.6vw,33px) 12px;overflow-wrap:anywhere';
  find('#comNav').after(root);
  let gen=0,timer,selected=null;
  const valid=g=>gen===g&&!dead()&&!root.hidden&&root.isConnected;
  const current=()=>selected;
  const btn=(id,label,cls='outline')=>'<button type="button" class="btn '+cls+'" data-ficha="'+id+'">'+label+'</button>';
  function close(){
    ++gen; clearTimeout(timer); selected=null; root.hidden=true; root.replaceChildren();find('#comMain').style.removeProperty('display');
    find('#comFind')?.setAttribute('aria-expanded','false');
  }
  function toggle(){
    if(!root.hidden){close();return;}
    root.hidden=false;find('#comMain').style.display='none';
    find('#comFind').setAttribute('aria-expanded','true');
    root.innerHTML='<div class="card" style="border-top:3px solid #08bcc6"><div style="display:flex;align-items:center;gap:8px"><input class="input" style="min-width:0;flex:1;font-size:16px" type="search" autocomplete="off" aria-label="Nombre o CUIT del cliente" placeholder="Buscar por nombre o CUIT">'+btn('close','Cerrar')+'</div><div data-found aria-live="polite" style="margin-top:10px"></div></div>';
    const input=root.querySelector('input'), out=root.querySelector('[data-found]');
    root.querySelector('[data-ficha="close"]').onclick=close;
    input.onkeydown=e=>{if(e.key==='Escape')close();if(e.key==='Enter'){e.preventDefault();out.querySelector('[data-result]:not([disabled])')?.click();}};
    input.oninput=()=>{
      clearTimeout(timer);selected=null;
      const q=input.value.trim(),g=++gen;
      out.textContent=q.length<2?'Escribí al menos dos caracteres.':'Buscando…';
      if(q.length<2)return;
      timer=setTimeout(async()=>{
        if(!valid(g))return;
        try{
          const rows=await api.comSearchClients(q);
          if(!valid(g))return;
          out.innerHTML=rows.length?'<div style="display:grid;max-height:45vh;overflow:auto;gap:5px">'+rows.map((c,i)=>
            '<button class="btn outline" style="display:block;text-align:left;white-space:normal;height:auto;padding:12px" type="button" data-result="'+i+'" '+(c.selectable?'':'disabled')+'><b>'+esc(c.razon_social)+'</b> '+esc(c.nombre||'')+'<br><small>'+esc([docLabel(c),c.localidad,c.selectable?'':'En revisión'].filter(Boolean).join(' · '))+'</small></button>').join('')+'</div>':'<p class="micro">No se encontraron clientes. Probá con el nombre o el CUIT.</p>';
          out.querySelectorAll('[data-result]').forEach(b=>b.onclick=()=>select(rows[+b.dataset.result]));
        }catch(e){if(valid(g)){if(forbidden(e))return lockOut();out.textContent='No se pudo consultar el padrón. Volvé a intentar.';}}
      },220);
    };
    function select(c){
      if(!c?.selectable||dead())return;
      const g=++gen;
      clearTimeout(timer);selected=c;
      input.value=c.razon_social;input.blur();
      out.innerHTML='<h2>'+esc(c.razon_social)+'</h2><p class="micro">'+esc([docLabel(c),c.localidad,c.erp_id?'Código '+c.erp_id:''].filter(Boolean).join(' · '))+'</p>'+
        '<div data-prebox role="status" style="margin:10px 0">Consultando pre-aprobación de E-CHEQ…</div>'+
        '<div class="cq-acc">'+btn('FINANCIACION','Financiación propia','primary')+btn('ECHEQ','Solicitar e-cheq','secondary')+'<span data-rxslot></span></div>'+
        '<div data-info style="margin-top:12px">Consultando cuotas y solicitudes…</div>';
      const pre=out.querySelector('[data-prebox]'), info=out.querySelector('[data-info]');
      let data,opening=false;
      const retry=(el,what,fn)=>{el.innerHTML='<div class="note warn">No se pudo consultar '+what+'. '+btn('retry','Reintentar')+'</div>';el.querySelector('button').onclick=fn;};
      async function showPre(){
        pre.textContent='Consultando pre-aprobación de E-CHEQ…';
        try{
          const p=await api.comEcheqDetail(c.id);
          if(!valid(g))return;
          if(!p?.status||String(p.id)!==String(c.id))throw Error('Sin estado');
          const issuers=(p.cuits_aprobados||[]).map(x=>x.dni?'CUIT con DNI '+x.dni:x.cuit).filter(Boolean);
          pre.innerHTML=preBox(p,false)+
            (issuers.length?'<p class="micro"><b>Emisores habilitados</b> · '+esc(issuers.join(' · '))+'</p>':'')+
            (p.status==='APROBADO'?btn('use','Usar pre-aprobación de e-cheq','success'):'')+
            '<details style="margin:10px 0"><summary style="cursor:pointer">Detalle de pre-aprobación</summary>'+
            '<p>Últimos 60 días · '+esc(p.n_60||0)+' e-cheq · Promedio '+(p.avg_60==null?'—':money(p.avg_60))+'</p>'+
            (p.valores||[]).map(v=>'<p class="micro">'+esc(dmy(v.fecha))+' · '+esc(v.banco||'E-CHEQ')+' · '+money(v.importe)+(v.cuenta?'':' · Excluido del promedio')+'</p>').join('')+
            (p.autorizaciones_periodo||[]).map(a=>'<p class="micro">'+esc(a.numero)+' · '+esc(dmy(a.fecha))+'</p>').join('')+'</details>';
        }catch(e){if(valid(g)){if(forbidden(e))return lockOut();retry(pre,'la pre-aprobación de e-cheq',showPre);}}
      }
      async function showInfo(){
        info.textContent='Consultando cuotas y solicitudes…';
        try{
          const d=await api.comClienteFicha(c.id);
          if(!valid(g))return;
          if(d.id!==c.id)throw Error('Cliente distinto');
          data=d;
          if(canReceipt()&&d.entrega)out.querySelector('[data-rxslot]').innerHTML=btn('receipt','Cargar recibo','success');
          const total=d.cuotas.reduce((s,x)=>s+Number(x.pending),0);
          info.innerHTML='<div class="sectionhead"><h2>Cuotas a cobrar</h2><b>'+money(total)+'</b></div>'+
            (d.cuotas.length?'<div style="max-height:40vh;overflow:auto">'+d.cuotas.map((x,i)=>
              '<div class="row between" style="gap:8px;flex-wrap:wrap;border-bottom:1px solid #dce6ea;padding:12px 0"><div><b>'+esc(x.number)+' · Cuota '+Number(x.n)+'/'+Number(x.of_n)+' · '+money(x.pending)+'</b><p class="micro">'+esc(x.due<d.today?'Vencimiento':x.due===d.today?'Vence hoy':'Vence')+' · '+esc(dmy(x.due))+(x.promised_to?' · Prórroga '+esc(dmy(x.promised_to)):'')+' · '+esc(x.owner)+'</p></div><div class="cq-acc">'+(x.can_act?btn('pay-'+i,'Cargar pago','success'):'')+btn('due-'+i,'Ver cuota')+'</div></div>').join('')+'</div>':'<p class="micro">Sin cuotas pendientes visibles para tu usuario.</p>')+
            '<div class="cq-acc" style="margin:12px 0">'+btn('payment','Comportamiento de pago')+btn('history','Historial del cliente')+'</div>'+
            '<h3>Últimas solicitudes</h3>'+(d.solicitudes.map((x,i)=>'<button type="button" class="hist-item" style="text-align:left;width:100%" data-ficha="req-'+i+'">'+esc(x.number)+' · '+(x.kind==='ECHEQ'?'E-cheq':'Financiación')+' · '+esc(x.order_ref||'')+' '+pill(x.status)+'</button>').join('')||'<p class="micro">Sin solicitudes visibles.</p>');
        }catch(e){if(valid(g)){if(forbidden(e))return lockOut();retry(info,'las cuotas y los datos del cliente',showInfo);}}
      }
      out.onclick=async e=>{
        const b=e.target.closest('[data-ficha]');if(!b||!valid(g)||opening)return;
        const [op,i]=b.dataset.ficha.split('-');
        if(op==='retry')return;
        if(op==='pay'){
          const x=data.cuotas[i];if(x?.can_act)pay(x,data.today,()=>{if(valid(g))showInfo();});return;
        }
        opening=true;b.disabled=true;
        try{await go(op,c,data,i,()=>valid(g));}finally{opening=false;b.disabled=false;}
      };
      showPre();showInfo();
    }
    input.focus();
  }
  return {close,toggle,current};
}
