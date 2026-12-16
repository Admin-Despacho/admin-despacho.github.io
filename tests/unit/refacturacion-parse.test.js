import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vitest';

// 15/12/2026 · refacturación informada en «Obs Pedido»: el Constructor (despacho-v15.js) y la lectura del Excel (worker.js) entienden lo mismo.
const src = readFileSync('public/legacy/despacho-v15.js', 'utf8');
const refac = src.slice(src.indexOf('const Refac = {'), src.indexOf('/* ---------------- CalculationEngine (v3)'));
const Refac = runInNewContext(refac + '\n;Refac', { Normalizer: { comp: c => String(c).replace(/[\s\[\]-]/g, '').toUpperCase() } });
const wsrc = readFileSync('public/legacy/worker.js', 'utf8');
const ini = wsrc.indexOf('function refacRefs(');
let fin = wsrc.indexOf('\n  }', ini); fin = wsrc.indexOf('\n', fin + 1);
const refacRefs = runInNewContext(wsrc.slice(ini, fin) + '\n;refacRefs', {});
const CASOS = [
  ['Entregar por la tarde. REFACTURACION FAC [A] 0099-00001234', ['FAC [A] 0099-00001234']],
  ['refacturación fac a 99-1234', ['FAC [A] 0099-00001234']],
  ['  Refacturacion:   FACTURA  (A)  0099 - 00001234 entregar antes de las 12', ['FAC [A] 0099-00001234']],
  ['REFACTURACIÓN FAC [B] N° 99-000001234', ['FAC [B] 0099-00001234']],
  ['REFACTURACION FAC [A] 0099-00001234 y REFACTURACION FAC [A] 99-1234', ['FAC [A] 0099-00001234']],
  ['REFACTURACION FAC [A] 0099-00001234 / REFACTURACION FAC [B] 0099-00001235', ['FAC [A] 0099-00001234', 'FAC [B] 0099-00001235']],
  ['FAC [A] 0099-00001234', []],                                 // sin la palabra REFACTURACION: no es una refacturación
  ['REFACTURAR la FAC [A] 0099-00001234', []],                   // otra palabra
  ['REFACTURACION NDP [X] 0099-00005678', []],                    // solo facturas
  ['28150 - 28177', []],
  ['', []],
];
it.each(CASOS)('Constructor y Excel leen igual: %s', (txt, esperado) => {
  expect([...Refac.parse(txt)]).toEqual(esperado);
  expect([...refacRefs(txt)]).toEqual(esperado);
});
it('la clave ignora ceros a la izquierda y espacios, pero no la letra', () => {
  expect(Refac.key('FAC [A] 0099-00001234')).toBe(Refac.key('FAC A 99-1234'));
  expect(Refac.key('FAC [A] 0099-00001234')).not.toBe(Refac.key('FAC [B] 0099-00001234'));
  expect(Refac.key('FAC [A] 0099-00001234')).not.toBe(Refac.key('FAC [A] 0098-00001234'));
});
it('la referencia canónica coincide con la que acepta el servidor (13_refacturacion · _noc_refac_ok)', () => {
  const re = /^FAC \[[ABCEM]\] [0-9]{4,5}-[0-9]{8,9}$/;
  for (const [txt] of CASOS) for (const r of Refac.parse(txt)) expect(re.test(r)).toBe(true);
});
