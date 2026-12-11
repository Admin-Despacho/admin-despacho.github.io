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
import { chain, estadoV2, simular, valido } from '../../src/online/echeq-preaprob.js';
describe('PA V2 · vigencia fija, promedio, margen y simulador (= servidor)', () => {
  it('PV-U01 ejemplo del pedido: 01/12 vence 30/01/2027; la autorización del 15/12 y el E-CHEQ del 20/01 lo mantienen; 31/01 CONSULTAR', () => {
    const base = { aprobaciones: ['2026-12-01', '2026-12-15'], recibos: [{ fecha: '2027-01-20', importe: 100 }], corte: '2026-11-30' };
    expect(estadoV2(base, '2027-01-30')).toMatchObject({ start_date: '2026-12-01', valid_until: '2027-01-30', status: 'APROBADO', intermedias: 1 });
    expect(estadoV2(base, '2027-01-31')).toMatchObject({ status: 'CONSULTAR', motivo: 'VENCIDO' });
    expect(chain(['2026-12-01', '2026-12-15', '2027-02-05'], '2027-02-10')).toBe('2027-02-05');
  });
  it('PV-U02 promedio $500.000 y margen 20 % → máximo $600.000; 480.000/580.000/600.000 aceptados, 600.000,01 y tercero no', () => {
    const e = estadoV2({ aprobaciones: ['2026-12-01'], recibos: [400000, 500000, 600000].map((v, i) => ({ fecha: '2026-12-0' + (i + 2), importe: v })) }, '2026-12-11');
    expect(e).toMatchObject({ avg_60: 500000, max_allowed: 600000, n_60: 3, status: 'APROBADO' });
    const C = ['30712345671'];
    expect([480000, 580000, 600000].map(v => simular(e, v, C[0], C).aceptado)).toEqual([true, true, true]);
    const x = simular(e, 600000.01, C[0], C); expect(x.aceptado).toBe(false); expect(x.excede).toBe(0.01);
    expect(simular(e, 100000, '20111111112', C).motivos).toContain('E-CHEQ de tercero / CUIT sin aprobación');
    expect(simular(e, 100000, '', C).aceptado).toBe(false);
  });
  it('PV-U03 margen 0 % → máximo = promedio; sin valores, suspendido y vencido → consultar; rechazados/anulados no cuentan', () => {
    const r = [{ fecha: '2026-12-05', importe: 500000 }, { fecha: '2026-12-06', importe: 900000, estado: 'Rechazado' }];
    expect(estadoV2({ aprobaciones: ['2026-12-01'], recibos: r, margen: 0 }, '2026-12-11')).toMatchObject({ avg_60: 500000, max_allowed: 500000 });
    expect(estadoV2({ aprobaciones: ['2026-12-01'] }, '2026-12-11')).toMatchObject({ status: 'CONSULTAR', motivo: 'SIN_VALORES', avg_60: null });
    expect(estadoV2({ aprobaciones: ['2026-12-01'], recibos: r, suspendida: true }, '2026-12-11').status).toBe('SUSPENDIDO');
    expect(valido('ANULADO')).toBe(false); expect(valido('En cartera')).toBe(true); expect(valido(null)).toBe(true);
  });
  it('PV-U04 histórico sin autorización: inicia con el primer E-CHEQ hasta el corte; posteriores al corte no inician', () => {
    expect(estadoV2({ recibos: [{ fecha: '2026-11-01', importe: 1 }, { fecha: '2026-12-10', importe: 1 }], corte: '2026-12-01' }, '2026-12-11')).toMatchObject({ start_date: '2026-11-01', start_origin: 'CIANBOX', valid_until: '2026-12-31' });
    expect(estadoV2({ recibos: [{ fecha: '2026-12-10', importe: 1 }], corte: '2026-12-01' }, '2026-12-11')).toMatchObject({ status: 'CONSULTAR', motivo: 'SIN_AUTORIZACION' });
  });
});
import { cuitAprobado, cuitValido } from '../../src/online/echeq-preaprob.js';
describe('PA V2 · CUIT aprobados: DNI y cuentas vinculadas (= servidor)', () => {
  it('PV-U05 cliente con DNI: se acepta el CUIT de persona con ese DNI; otro DNI, empresa o dígito inválido no', () => {
    const A = [{ dni: '11111111', origen: 'DNI' }];
    const ok = ['20', '23', '24', '27'].map(p => { for (let v = 0; v < 10; v++) { const c = p + '11111111' + v; if (cuitValido(c)) return c; } return null; }).filter(Boolean);
    expect(ok.length).toBeGreaterThan(0); ok.forEach(c => expect(cuitAprobado(c, A)).toBe(true));
    expect(cuitAprobado(ok[0].slice(0, 10) + ((+ok[0][10] + 1) % 10), A)).toBe(false);
    expect(cuitAprobado('20111111120', A)).toBe(false); expect(cuitAprobado('3011111111' + '0', A)).toBe(false);
  });
  it('PV-U06 cuenta vinculada: su CUIT figura entre los aprobados de la otra', () => {
    const A = [{ cuit: '30712345671', origen: 'CLIENTE' }, { cuit: '27222222228', origen: 'CUENTA_VINCULADA', cuenta: 'CUENTA B QA' }];
    expect(cuitAprobado('27-22222222-8', A)).toBe(true); expect(cuitAprobado('20111111112', A)).toBe(false);
  });
});
