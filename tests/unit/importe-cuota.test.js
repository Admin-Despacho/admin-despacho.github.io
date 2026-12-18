import {it, expect} from 'vitest';
import {importeCuota} from '../../src/online/importe-cuota.js';
it('lee importes de cuotas en pesos y admite punto decimal móvil', () => {
  for (const s of ['227082.5','227082.50','227.082,50','227082,5','$ 227.082,50']) expect(importeCuota(s)).toBe(227082.5);
  expect(importeCuota('400.000')).toBe(400000);
  expect(importeCuota('400.000,00')).toBe(400000);
  expect(importeCuota('0.01')).toBe(0.01);
  for (const s of ['-55','', '2,5,5','12345.678','400.000,001','abc']) expect(importeCuota(s)).toBeNaN();
});
