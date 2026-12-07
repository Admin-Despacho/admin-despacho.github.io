// Entrada exclusiva del servidor: la parada y el modelo PDF de la misma versión publicada.
// Solo admite filas inequívocas. Revisar afecta al cobro Simply, nunca a la publicación.
function centavos(value) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(String(value))) return null;
  const [entero, decimal=''] = String(value).split('.');
  const n=Number(entero+decimal.padEnd(2,'0'));
  return Number.isSafeInteger(n)?n:null;
}
function importeImpreso(value) {
  const match=String(value??'').match(/\$\s*((?:\d{1,3}(?:\.\d{3})+|\d+),\d{2})\s*$/);
  return match?centavos(match[1].replaceAll('.','').replace(',','.')):null;
}
export function cotizarSimply(stop, model) {
  const revisar={estado:'REVISAR'};
  if (!Array.isArray(stop?.order_numbers)||!Array.isArray(model?.items)) return revisar;
  const filas=model.items.filter(i=>i.type==='row' && stop.order_numbers.map(String).includes(String(i.r?.mainOrder)));
  if(filas.length!==1) return revisar;
  const {r,cells}=filas[0];
  const main=centavos(stop.merchandise_amount), ship=centavos(stop.shipping_fee), total=centavos(stop.expected_amount);
  if ([main,ship,total].includes(null)||main+ship!==total||centavos(r.monto)!==total) return revisar;
  if ((r.cobradoMain==='Sí'&&main>0)||(r.cobradoShip==='Sí'&&ship>0)||r.payOverride) return revisar;
  const metodo=s=>String(s??'').trim().toUpperCase();
  const porMercaderia=metodo(r.payMain)==='SIMPLY'?main:0;
  const porEnvio=metodo(r.payShip)==='SIMPLY'?ship:0;
  if(!porMercaderia&&!porEnvio) return {estado:'SIN_IMPORTE_SIMPLY'};
  const monto=cells?.[model.idx?.monto], pago=cells?.[model.idx?.pago];
  if(importeImpreso(monto?.[0]?.value)!==total||!Array.isArray(pago)) return revisar;
  const lineas=pago.map(l=>({label:metodo(l.label),valor:importeImpreso(l.value)})).filter(l=>l.valor!==null);
  if(lineas.length===1 && !r.hasShip) {
    if(lineas[0].valor!==main||ship!==0||!/^SIMPLY\s+\$/i.test(String(pago[0]?.value).trim())) return revisar;
  } else {
    const componente=(label)=>lineas.filter(l=>l.label.endsWith(label));
    for(const [label,esperado] of [['MERCADERÍA:',main],['ENVÍO:',ship],['TOTAL:',total]]) {
      const partidas=componente(label);
      if(partidas.length===0 && esperado===0) continue;
      if(partidas.length!==1||partidas[0].valor!==esperado) return revisar;
      if(label!=='TOTAL:' && esperado>0){
        const medio=metodo(label==='ENVÍO:'?r.payShip:r.payMain);
        const prefijo=partidas[0].label.slice(0,-label.length).replace(/[—–-]\s*$/,'').trim();
        if(prefijo ? prefijo!==medio : !pago.some(l=>!l.label&&metodo(l.value)===medio))return revisar;
      }
    }
  }
  return {estado:'DISPONIBLE',mercaderia_centavos:porMercaderia,envio_centavos:porEnvio,total_centavos:porMercaderia+porEnvio};
}
