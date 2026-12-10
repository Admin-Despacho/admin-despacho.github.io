import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';

const source = readFileSync('public/legacy/despacho-v15.js', 'utf8');
const money = source.slice(source.indexOf('const Money ='), source.indexOf('/* ---------------- Agrupación por cliente'));
const adjust = source.slice(source.indexOf('  async ajustarPisos('), source.indexOf('  async payload(', source.indexOf('  async ajustarPisos(')));
const payment = source.slice(source.indexOf('  _pagoLines(row)'), source.indexOf('  pago(row)', source.indexOf('  _pagoLines(row)')));
async function cobrar(row, saldo, fuente) {
  const app = runInNewContext(money + '\n;({' + adjust + payment + 'async nocRevisar(){return []}, async payload(){return {stops:[]}}, net:r=>Money.net(r)})', {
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
  expect(lineas.map(l=>(l.label?l.label+' ':'')+l.value)).toEqual(['MERCADERÍA COBRADA · 0','EFECTIVO — ENVÍO: 2000','TOTAL: 2000']);
});

// 03/12/2026 · hojas 04-000022 y 07-000010: «Mercadería cobrada» manda (el servidor devuelve piso 0 para la mercadería marcada).
const texto = l => l.map(x => (x.label ? x.label + ' ' : '') + x.value);
it('mercadería cobrada sin envío: $ 0,00 y «MERCADERÍA COBRADA» aunque el borrador traiga un importe manual previo', async () => {
  const row = {mainOrder:'27809',auto:true,hasShip:false,cobradoMain:'Sí',montoManual:true,montoMercaderiaManual:219989,payMain:'ICBC',payOverride:'ICBC $ 219.989,00',calc:{suggested:219989,mainCollect:219989}};
  const {neto,lineas} = await cobrar(row, 0, 'MERCADERIA_COBRADA (marca del operario)');
  expect(neto.total).toBe(0); expect(row.cobradoMain).toBe('Sí');
  expect(texto(lineas)).toEqual(['MERCADERÍA COBRADA · 0','TOTAL: 0']);
});
it('mercadería cobrada con envío pendiente: se cobra solo el envío', async () => {
  const {neto,lineas} = await cobrar({...pedido,cobradoMain:'Sí',cobradoShip:'No',shipCost:3500}, 0, 'MERCADERIA_COBRADA (marca del operario)');
  expect(neto.total).toBe(3500);
  expect(texto(lineas)).toEqual(['MERCADERÍA COBRADA · 0','EFECTIVO — ENVÍO: 3500','TOTAL: 3500']);
});
it('mercadería y envío cobrados: $ 0,00', async () => {
  const {neto,lineas} = await cobrar({...pedido,cobradoMain:'Sí',cobradoShip:'Sí',shipCost:0}, 0, 'MERCADERIA_COBRADA (marca del operario)');
  expect(neto.total).toBe(0);
  expect(texto(lineas)).toEqual(['MERCADERÍA COBRADA · 0','ENVÍO: COBRADO','TOTAL: 0']);
});
it('entrega ordinaria sin marca: se cobra completa', async () => {
  const {neto,lineas} = await cobrar({mainOrder:'27654',auto:true,hasShip:false,cobradoMain:'No',payMain:'ICBC',calc:{suggested:551226.06,mainCollect:551226.06}}, 551226.06, 'saldo FAC [A] 0020-00002400');
  expect(neto.total).toBe(551226.06);
  expect(texto(lineas)).toEqual(['ICBC 551226.06']);
});
const restaurar = runInNewContext(money + ';Money', {r2:v=>Math.round(v*100)/100, ars:String});
it('borrador publicado con la versión anterior (marca anulada por el piso): la marca vuelve y el importe del sistema se quita', () => {
  const row = {mainOrder:'27593',auto:true,hasShip:false,cobradoMain:'No',cobradoMainOrig:'Sí',montoManual:true,montoMercaderiaManual:87864.35,saldoRevisado:{amount:87864.35,by:'saldo exigible (servidor)'},calc:{suggested:87864.35,mainCollect:87864.35}};
  expect(restaurar.restaurarMarca(row)).toBe(true);
  expect(row.cobradoMain).toBe('Sí'); expect(row.montoManual).toBe(false); expect(row.cobradoMainOrig).toBeUndefined();
  expect(restaurar.net(row).total).toBe(0);
});
it('un importe escrito por el operario (sin marca del sistema) no se toca', () => {
  const row = {mainOrder:'1',cobradoMain:'No',cobradoMainOrig:'Sí',montoManual:true,montoMercaderiaManual:5000,saldoRevisado:{by:'operario'}};
  expect(restaurar.restaurarMarca(row)).toBe(false); expect(row.cobradoMain).toBe('No'); expect(row.montoMercaderiaManual).toBe(5000);
});
