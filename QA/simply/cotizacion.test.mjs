import test from 'node:test';
import assert from 'node:assert/strict';
import {cotizarSimply} from './cotizacion.mjs';
const stop={order_numbers:['100','101'],merchandise_amount:39528,shipping_fee:18000,expected_amount:57528};
function modelo(main,ship,total) {
 const v=n=>'$ '+n.toLocaleString('es-AR',{minimumFractionDigits:2});
 return {idx:{monto:0,pago:1},items:[{type:'row',r:{mainOrder:'100',monto:57528,payMain:'ICBC',payShip:'SIMPLY',hasShip:true},cells:[[{value:v(57528)}],[{label:'ICBC — MERCADERÍA:',value:v(main)},{label:'SIMPLY — ENVÍO:',value:v(ship)},{label:'TOTAL:',value:v(total)}]]}]};
}
test('solo el envío de la parada pertenece a Simply',()=>assert.equal(cotizarSimply(stop,modelo(39528,18000,57528)).total_centavos,1800000));
test('la discrepancia impresa del incidente deja el cobro en revisión',()=>assert.equal(cotizarSimply(stop,modelo(16174.60,18000,34174.60)).estado,'REVISAR'));
test('un total correcto con conceptos equivocados también requiere revisión',()=>assert.equal(cotizarSimply(stop,modelo(39527,18001,57528)).estado,'REVISAR'));
test('ambos conceptos cobrados quedan sin importe Simply',()=>{const m=modelo(0,0,0);Object.assign(m.items[0].r,{monto:0,cobradoMain:'Sí',cobradoShip:'Sí'});assert.equal(cotizarSimply({...stop,expected_amount:0,merchandise_amount:0,shipping_fee:0},m).estado,'SIN_IMPORTE_SIMPLY')});
