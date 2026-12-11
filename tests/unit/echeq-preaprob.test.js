// PRE-APROBACIONES E-CHEQ · lector de «valores en cartera» (Cianbox) y regla de vigencia (= servidor). Datos FICTICIOS.
import { describe, it, expect } from 'vitest';
import { parseValores, estadoPre, isoDate } from '../../src/online/echeq-preaprob.js';
const H = ['Fecha', 'Numero', 'Entidad', 'Monto', 'Fecha Cobro', 'Emitido', 'CUIT', 'Estado', 'Cliente', 'Recibo', 'Fecha', 'Caja', 'No a la orden', 'Electronico', 'Cruzado'];
const fila = (o = {}) => { const r = [46310, 111, 'BANCO QA', 1000, 46370, 'EMISOR QA', '20-11111111-2', null, 'CLIENTE QA SA', 'REC [X] 0001-00000001', 46315, 'Caja', 'No', 'Si', 'No'];
  Object.entries(o).forEach(([k, v]) => { r[H.indexOf(k) + (k === 'FechaRecibo' ? 11 : 0)] = v; }); return r; };
describe('PA · lector de valores en cartera', () => {
  it('PA-U01 usa la fecha del RECIBO (2.ª «Fecha»), el cliente (no el emisor) y excluye cheques físicos; fila de totales y vacías no cuentan', () => {
    const fis = fila(); fis[13] = 'No'; const tot = [null, null, 'Totales', '=SUM(D2:D3)', null, null, null, null, null, null, null, null, null, null, null];
    const p = parseValores([H, fila(), fis, tot, [], [null, null]]);
    expect(p.registros).toBe(2); expect(p.fisicos).toBe(1); expect(p.echeq).toHaveLength(1); expect(p.descartados).toEqual([]);
    expect(p.echeq[0]).toMatchObject({ client_name: 'CLIENTE QA SA', receipt_no: 'REC [X] 0001-00000001', receipt_date: isoDate(46315), cheque_no: '111', bank: 'BANCO QA', amount: 1000 });
    expect(p.echeq[0].receipt_date).not.toBe(isoDate(46310));   // no la fecha del cheque
    expect(JSON.stringify(p.echeq[0])).not.toMatch(/EMISOR|20-11111111/);   // el emisor y su CUIT NO se envían
  });
  it('PA-U02 filas sin cliente, sin recibo o sin fecha de recibo se descartan con su motivo', () => {
    const a = fila(); a[8] = ''; const b = fila(); b[9] = null; const c = fila(); c[10] = 'xx';
    expect(parseValores([H, a, b, c]).descartados.map(x => x.motivo)).toEqual(['SIN_CLIENTE', 'SIN_RECIBO', 'SIN_FECHA_RECIBO']);
  });
  it('PA-U03 encabezados distintos de Cianbox: se rechaza el archivo (no se adivinan columnas)', () => {
    expect(() => parseValores([['Cliente', 'Monto'], ['X', 1]])).toThrow(/encabezados/);
    const h2 = H.slice(); h2[10] = 'Caja'; h2[11] = 'Fecha'; expect(() => parseValores([h2, fila()])).toThrow(/RECIBO/);
  });
  it('PA-U04 fechas: número de serie de Excel, dd-mm-aaaa, dd/mm/aaaa, aaaa-mm-dd; inválidas → null', () => {
    expect(isoDate(46366)).toBe('2026-12-10'); expect(isoDate('10-12-2026')).toBe('2026-12-10'); expect(isoDate('10/12/2026')).toBe('2026-12-10');
    expect(isoDate('2026-12-10')).toBe('2026-12-10'); expect(isoDate('31/02/2026')).toBe(null); expect(isoDate('')).toBe(null);
  });
});
describe('PA · vigencia de 60 días (= servidor)', () => {
  const hoy = '2026-12-11', menos = n => new Date(Date.parse(hoy + 'T00:00:00Z') - n * 864e5).toISOString().slice(0, 10);
  it('PA-U05 59 y 60 días → APROBADO; 61 → CONSULTAR; sin antecedentes → CONSULTAR', () => {
    expect(estadoPre({ cianbox: menos(59) }, hoy)).toMatchObject({ status: 'APROBADO', days: 59 });
    expect(estadoPre({ cianbox: menos(60) }, hoy)).toMatchObject({ status: 'APROBADO', days: 60, valid_until: hoy });
    expect(estadoPre({ cianbox: menos(61) }, hoy)).toMatchObject({ status: 'CONSULTAR', days: 61 });
    expect(estadoPre({}, hoy)).toMatchObject({ status: 'CONSULTAR', last_date: null, valid_until: null });
  });
  it('PA-U06 manda la fecha más reciente entre Cianbox y la app; mismo día = ambos; suspendido manda', () => {
    expect(estadoPre({ cianbox: menos(40), app: menos(10) }, hoy)).toMatchObject({ origin: 'APP', days: 10 });
    expect(estadoPre({ cianbox: menos(3), app: menos(3) }, hoy)).toMatchObject({ origin: 'AMBOS' });
    expect(estadoPre({ cianbox: hoy, suspendida: true }, hoy).status).toBe('SUSPENDIDO');
  });
  it('PA-U07 ejemplo del pedido: último E-CHEQ 10/12/2026 → vigencia hasta 08/02/2027', () => {
    expect(estadoPre({ cianbox: '2026-12-10' }, hoy)).toMatchObject({ status: 'APROBADO', valid_until: '2027-02-08', days: 1 });
  });
});
