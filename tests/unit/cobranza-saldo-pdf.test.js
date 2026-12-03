import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';

const source = readFileSync('public/legacy/despacho-v15.js', 'utf8');
const money = source.slice(source.indexOf('const Money ='), source.indexOf('/* ---------------- Agrupación por cliente'));
const adjust = source.slice(source.indexOf('  async ajustarPisos('), source.indexOf('  async payload(', source.indexOf('  async ajustarPisos(')));
const payment = source.slice(source.indexOf('  _pagoLines(row)'), source.indexOf('  pago(row)', source.indexOf('  _pagoLines(row)')));
async function cobrar(row, saldo, fuente) {
  const app = runInNewContext(money + '\n;({' + adjust + payment + 'async payload(){return {stops:[]}}, net:r=>Money.net(r)})', {
    window: {OKD_BRIDGE:{noc:{floors:async()=>[{i:0,floor_main:saldo,floor_ship:row.shipCost,fuentes:[row.mainOrder + ": " + fuente],desconocidos:[]}]}}},
    RouteStore:{log(){},async flush(){}}, r2:v=>Math.round(v*100)/100, ars:String
  });
  await app.ajustarPisos([row],{},null);
  return {neto:app.net(row), lineas:app._pagoLines.call({samePay:()=>false},row)};
}
const pedido = {mainOrder:'27726',auto:true,hasShip:true,shipCostManual:true,shipCost:4000,calc:{suggested:214991,mainCollect:210991},payMain:'ICBC',payShip:'EFECTIVO'};
it('cobra el saldo de FAC 2433 más el envío una sola vez',async()=>{
  const {neto}=await cobrar({...pedido},194401,'saldo FAC [A] 0020-00002433');
  expect(neto.total).toBe(198401);
});
it('restaura la marca financiada en un borrador viejo y el texto del PDF solo cobra envío',async()=>{
  const {neto,lineas}=await cobrar({...pedido,shipCost:2000,cobradoMainOrig:'Sí',cobradoMain:'No',payOverride:'ICBC 209995.90'},0,'FINANCIACION_PROPIA_APROBADA AUT-000012');
  expect(neto.total).toBe(2000);
  expect(lineas.map(l=>l.value)).toEqual(['EFECTIVO','2000','COBRADA','2000']);
});
