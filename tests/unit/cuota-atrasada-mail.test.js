import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { renderDecisionMail, buildModel } from '../../supabase/functions/_shared/commercial-decision-template.js';

// 16/12/2026 · CUOTAS A COBRAR: correo del día 7 de atraso a los Administradores, armado con la FOTO real que genera el servidor (QA/cuotas, datos ficticios)
const payload = JSON.parse(readFileSync(new URL('./fixtures/cuota_atrasada_payload.json', import.meta.url), 'utf8'));

it('arma el correo de cuota vencida sin cobrar con los datos de la foto del evento', () => {
  const m = buildModel(payload), r = renderDecisionMail(payload);
  expect(m.subject).toMatch(/^CUOTA VENCIDA SIN COBRAR · 8 DÍAS DE ATRASO \| AUT-\d+ \| CLIENTE CUOTAS UNO QA$/);
  expect(r.html).toContain('CUOTA DE FINANCIACIÓN PROPIA SIN COBRAR');
  expect(r.html).toContain('Estado de la cuota');
  expect(r.html).not.toContain('Resolución administrativa');
  expect(r.text).toContain('Cuota: 1/3');
  expect(r.text).toContain('Días de atraso: 8');
  expect(r.text).toContain('Saldo pendiente: $ 100.000,00');
  expect(r.text).toContain('#/autorizaciones?v=cuotas');
  expect(r.text).toContain('Comercial responsable: Comercial QA');
});
it('los demás correos no cambian (siguen con «Resolución administrativa»)', () => {
  const p = JSON.parse(JSON.stringify(payload)); p.event.kind = 'APROBADA'; p.event.terms_after = null;
  expect(renderDecisionMail(p).html).toContain('Resolución administrativa');
});
it('escapa los datos dinámicos', () => {
  const p = JSON.parse(JSON.stringify(payload)); p.event.terms_after.comercial = '<script>x</script>';
  expect(renderDecisionMail(p).html).not.toContain('<script>x</script>');
});
