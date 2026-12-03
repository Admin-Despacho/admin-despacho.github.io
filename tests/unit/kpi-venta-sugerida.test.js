// KPI de Autorizaciones Comerciales · «Venta sugerida» (diseño aprobado 03/12/2026). Datos FICTICIOS con los importes del caso de aceptación.
import { describe, it, expect } from 'vitest';
import { parseImporte, rangoKpi, kpiBox } from '../../src/online/com-ui.js';

const REF = { piso_pct: 125, techo_pct: 150, piso: 597986.25, techo: 717583.5 };
const KPI = { base: 'FINANCIACION_OTORGADA', status: 'COBERTURA_PARCIAL', titulo: 'Financiación propia otorgada en noviembre de 2026', period: { from: '2026-11-01', to: '2026-11-30' },
  identificado: 478389, referencia_comercial: REF, resumen: 'Financiación identificada en noviembre: $478.389,00 · cobertura parcial',
  ops: [{ comprobante: 'FAC [A] 0020-00009999', fecha: '2026-11-24', pedido: '99001', cuotas: 2, importe: 478389, estado: 'OTORGADA' }], a_verificar: [] };

describe('importe solicitado en formato argentino', () => {
  it.each([['600000', 600000], ['600.000', 600000], ['600.000,00', 600000], ['600000,5', 600000.5], ['$ 597.986,24', 597986.24], ['597986.24', 597986.24], ['1.234.567,89', 1234567.89], ['', 0], ['abc', 0], ['0', 0], ['-5', 0]])('%s → %s', (v, n) => expect(parseImporte(v)).toBe(n));
});
describe('rango sugerido (ambos límites cuentan como dentro)', () => {
  const t = v => rangoKpi(REF, parseImporte(v));
  it('$600.000,00 → Dentro del rango sugerido', () => expect(t('600000,00').texto).toBe('Solicitado: $600.000,00 · Dentro del rango sugerido'));
  it('un centavo debajo del piso', () => expect(t('597986,24')).toMatchObject({ estado: 'DEBAJO', texto: 'Solicitado: $597.986,24 · Por debajo del piso sugerido' }));
  it('piso exacto', () => expect(t('597.986,25').estado).toBe('DENTRO'));
  it('techo exacto (barra llena)', () => expect(t('717583,50')).toMatchObject({ estado: 'DENTRO', ancho: 100 }));
  it('un centavo encima del techo', () => expect(t('717583,51')).toMatchObject({ estado: 'ENCIMA', texto: 'Solicitado: $717.583,51 · Por encima del techo sugerido', ancho: 100 }));
  it('campo vacío', () => expect(t('')).toMatchObject({ estado: 'VACIO', texto: 'Ingresá el monto para compararlo con el rango.', ancho: 0 }));
  it('sin referencia: no hay rango', () => expect(rangoKpi(null, 600000)).toBeNull());
});
describe('recuadro del KPI', () => {
  it('muestra Venta sugerida, mes, capital, piso a la izquierda y techo a la derecha con centavos, «No bloquea solicitudes» y el detalle plegado', () => {
    const h = kpiBox(KPI, 600000);
    expect(h).toContain('KPI orientativo · Noviembre 2026'); expect(h).toContain('No bloquea solicitudes'); expect(h).toContain('Venta sugerida');
    expect(h).toContain('Financiación propia identificada en noviembre <strong data-kpi-identificado>$478.389,00</strong>');
    expect(h.indexOf('Piso · 125%')).toBeLessThan(h.indexOf('Techo · 150%'));
    expect(h).toContain('<b data-kpi-piso>$597.986,25</b>'); expect(h).toContain('<b data-kpi-techo>$717.583,50</b>');
    expect(h).toContain('Dentro del rango sugerido'); expect(h).toContain('Cobertura parcial · Referencia calculada sobre el capital identificado.');
    expect(h).toMatch(/<details class="kpi-ref-det" data-kpi-detalle><summary>Ver comprobante de noviembre<\/summary>/);   // plegado: sin «open»
    expect(h.indexOf('data-kpi-falta')).toBeGreaterThan(h.indexOf('data-kpi-rango'));   // aviso de cobertura debajo de la referencia
  });
  it('varios comprobantes: todos consultables', () => {
    const ops = [1, 2, 3].map(i => ({ comprobante: 'NDP [X] 0020-0000' + i, fecha: '2026-11-0' + i, pedido: String(i), cuotas: 2, importe: 1000 * i }));
    const h = kpiBox({ ...KPI, ops }, 0);
    expect(h).toContain('Ver comprobantes de noviembre (3)'); for (const o of ops) expect(h).toContain(o.comprobante);
  });
  it('sin referencia (sin capital identificado): estado informativo, sin importes inventados', () => {
    const h = kpiBox({ ...KPI, identificado: 0, ops: [], referencia_comercial: null, resumen: 'Sin financiación identificada en las cargas disponibles' }, 600000);
    expect(h).toContain('Sin financiación identificada en las cargas disponibles'); expect(h).not.toMatch(/\$\d/); expect(h).not.toContain('data-kpi-rango'); expect(h).toContain('No bloquea solicitudes');
  });
  it('solicitudes anteriores (foto sin referencia_comercial) conservan su presentación histórica', () => {
    const { referencia_comercial, ...viejo } = KPI;
    const h = kpiBox(viejo, 600000, true);
    expect(h).not.toContain('Venta sugerida'); expect(h).toContain('data-kpi-resumen');
    expect(kpiBox({ base: 'PROMEDIO', status: 'OK', months_cfg: 3, average: 100, ceiling: 150, floor: 125, ceiling_pct: 150, floor_pct: 125 }, 130)).toContain('PROMEDIO 3 MESES');
  });
});
