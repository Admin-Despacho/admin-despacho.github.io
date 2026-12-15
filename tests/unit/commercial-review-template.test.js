// 15/12 · Revisión comercial previa a Administración: los correos nuevos usan la MISMA plantilla y los existentes no cambian.
import { describe, it, expect } from 'vitest';
import { renderDecisionMail } from '../../supabase/functions/_shared/commercial-decision-template.js';
import { SAMPLES, MODIFIED } from '../fixtures/commercial-decision-payloads.js';
const plain = h => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const rev = (kind, o = {}, extra = {}) => ({ ...SAMPLES.nueva, event: { ...SAMPLES.nueva.event, kind, by_requester: false, actor: 'Maxi QA — Comercial', reason: null, ...o }, revisor: 'Maxi QA — Comercial', ...extra });
describe('Correos de la revisión comercial', () => {
  it('la nueva solicitud SIN revisión conserva exactamente el correo de siempre', () => {
    const a = renderDecisionMail(SAMPLES.nueva), b = renderDecisionMail({ ...SAMPLES.nueva });
    expect(a.subject).toBe('NUEVA SOLICITUD COMERCIAL | AUT-000004 | Tecnología del Norte S.A.'); expect(a.html).toBe(b.html);
    expect(plain(a.html)).not.toContain('Revisión comercial');
  });
  it('nueva solicitud a revisión: asunto y aviso propios, mismo diseño, sin autorización', () => {
    const m = renderDecisionMail({ ...SAMPLES.nueva, etapa: 'REVISION_COMERCIAL', revisor: 'Maxi QA — Comercial' }), t = plain(m.html);
    expect(m.subject).toBe('NUEVA SOLICITUD COMERCIAL · REVISIÓN COMERCIAL | AUT-000004 | Tecnología del Norte S.A.');
    expect(t).toContain('Pendiente de revisión comercial · AUT-000004'); expect(t).toContain('OK DESPACHO'); expect(t).toContain('CONSULTAR SOLICITUD EN OK DESPACHO');
    expect(t).toContain('Todavía NO está aprobada');
  });
  it('modificaciones solicitadas, corregida, rechazada: motivo y responsable de la revisión', () => {
    const d = plain(renderDecisionMail(rev('REVISION_DEVUELTA', { reason: 'Bajar a dos cuotas.' })).html);
    expect(d).toContain('MODIFICACIONES SOLICITADAS (motivo) Bajar a dos cuotas.'); expect(d).toContain('Revisó Maxi QA');
    const c = renderDecisionMail(rev('REVISION_REENVIADA', { actor: 'Asesor Comercial QA — Comercial', by_requester: true, reason: 'Corregido', terms_before: SAMPLES.nueva.request.original_terms, terms_after: MODIFIED }));
    expect(plain(c.html)).toContain('Condiciones anteriores y condiciones corregidas'); expect(plain(c.html)).toContain('Reenviada por Asesor Comercial QA');
    const r = renderDecisionMail(rev('REVISION_RECHAZADA', { reason: 'Fuera de política.' }));
    expect(r.subject).toContain('RECHAZADA EN REVISIÓN COMERCIAL'); expect(plain(r.html)).toContain('La operación solicitada NO está autorizada.');
  });
  it('pase a Administración: es una NUEVA solicitud para Administración, informa la revisión y NO es autorización', () => {
    const m = renderDecisionMail(rev('REVISION_APROBADA', { reason: 'Dentro de la política.' }, { etapa: 'ADMINISTRACION', corregida: true })), t = plain(m.html);
    expect(m.subject).toBe('NUEVA SOLICITUD COMERCIAL | AUT-000004 | Tecnología del Norte S.A.');
    expect(t).toContain('Revisión comercial Estado REVISADA · PENDIENTE DE ADMINISTRACIÓN'); expect(t).toContain('OBSERVACIONES DE LA REVISIÓN COMERCIAL Dentro de la política.');
    expect(t).toContain('Condiciones corregidas en la revisión comercial'); expect(t).toContain('PENDIENTE DE APROBACIÓN');
    for (const k of ['REVISION_INTERVENIDA', 'REVISION_OMITIDA']) expect(renderDecisionMail(rev(k, { reason: 'x' })).subject).toContain('NUEVA SOLICITUD COMERCIAL');
  });
});
