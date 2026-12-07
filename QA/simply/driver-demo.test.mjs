import test from 'node:test';
import assert from 'node:assert/strict';
import {cobroDemo} from '../../src/online/simply-demo.js';
const me={role:'TRANSPORTISTA',id:'prueba'};
const route={responsable_id:me.id,carrier_report_group:'CRISTIAN_TORRES',operational_status:'EN_CURSO'};
const stop={stop_type:'PEDIDO',outcome:'PENDIENTE'};
test('solo el chofer asignado puede ver la prueba en una parada pendiente',()=>{
  assert.equal(cobroDemo('demo',me,false,route,stop).estado,'REVISAR');
  for(const args of [['online',me,false,route,stop],['demo',me,true,route,stop],['demo',{...me,id:'otro'},false,route,stop],['demo',me,false,{...route,carrier_report_group:'INTERNO'},stop],['demo',me,false,route,{...stop,outcome:'ENTREGADO'}]])assert.equal(cobroDemo(...args),null);
});
test('en la demo se conserva el mismo estado al reabrir la parada',async()=>{
  const {mostrarCobroDemo}=await import('../../src/online/simply-demo.js');
  const memory=new Map();
  globalThis.sessionStorage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
  const parts=[];
  globalThis.document={createElement:()=>({setAttribute(){},append(...children){parts.push(...children)}})};
  const box={querySelector:()=>({before(){}})};
  const quote={estado:'DISPONIBLE',mercaderia_centavos:0,envio_centavos:1800000,total_centavos:1800000};
  try{
    mostrarCobroDemo(box,me,route,stop,quote);
    parts[0].onclick();
    assert.match(parts[1].textContent,/pendiente/);
    mostrarCobroDemo(box,me,route,stop,quote);
    assert.equal(parts[2].textContent,'Simular acreditación');
    parts[2].onclick();assert.equal(parts[2].hidden,true);
    assert.match(parts[3].textContent,/simulado acreditado/);
    assert.equal(memory.size,1);assert.equal(stop.outcome,'PENDIENTE');
  }finally{delete globalThis.document;delete globalThis.sessionStorage;}
});
