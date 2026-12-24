// AUTORIZACIÓN EXCEPCIONAL DE GERENCIA (23/12/2026) · WhatsApp, mensaje, PIN, permisos y reglas de la demo (= servidor).
import { describe, it, expect, beforeEach } from 'vitest';
import { normWa } from '../../src/online/com-exc-api.js';
import { excMessage, waUrl, condicion, excEligible } from '../../src/online/com-exc.js';
import { pinExempt } from '../../src/online/session-pin.js';
import { stateKey, excBlock } from '../../src/online/com-detail.js';
import { hasPerm, ROLE_PERMISSIONS } from '../../supabase/functions/_shared/rules.js';
import '../../src/online/api.js';
import { DemoApi } from '../../src/online/demo-api.js';
const mem = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

describe('EXC · WhatsApp y mensaje', () => {
  it('EXU-01 normaliza como el servidor (+, espacios, guiones, 00, sin 9) y rechaza inválidos', () => {
    expect(normWa('261 555-1234')).toBe('+5492615551234'); expect(normWa('+54 9 261 555-0001')).toBe('+5492615550001');
    expect(normWa('0054 261 555 0002')).toBe('+5492615550002'); expect(normWa('(54) 261-555-0003')).toBe('+5492615550003'); expect(normWa('+34 600 123 456')).toBe('+34600123456');
    expect(normWa('')).toBe(null); for (const x of ['12345', '+54 9 26', '+54+9']) expect(() => normWa(x)).toThrow(/WhatsApp/);
  });
  it('EXU-02 mensaje con datos reales, motivo, enlace y codificación correcta para wa.me', () => {
    const d = { gerencia: 'Andrea Atencio', request: { number: 'AUT-000158', client: 'Cliente Ejemplo S.A.', comercial: 'Juan Pérez', kind: 'FINANCIACION', status: 'RECHAZADA', terms: { amount: 1250000, installments: 3, frequency: 'SEMANAL' }, reason: 'El cliente registra compromisos pendientes.' } };
    const t = excMessage(d, 'https://admin-despacho.github.io/#/autorizaciones?excepcion=abc');
    expect(t).toContain('Hola Andrea 👋'); expect(t).toContain('💰 *Importe:* $ 1.250.000'); expect(t).toContain('📌 *Condición:* Financiación propia en 3 cuotas semanales');
    expect(t).toContain('🔴 *Resolución de Administración:* Rechazada'); expect(t).toContain('📝 *Motivo:*\nEl cliente registra compromisos pendientes.'); expect(t.endsWith('*OK Accesorios*')).toBe(true);
    const u = waUrl('+5492615550101', t); expect(u.startsWith('https://wa.me/5492615550101?text=')).toBe(true); expect(decodeURIComponent(u.split('text=')[1])).toBe(t);
    expect(condicion('ECHEQ', { due_date: '2027-01-20', days: 30 })).toBe('Aceptación de e-cheq · vence 20/01/2027 (30 días)');
    const dv = excMessage({ ...d, request: { ...d.request, status: 'DEVUELTA', reason: null } }, 'x'); expect(dv).toContain('🟠 *Resolución de Administración:* Devuelta a Comercial'); expect(dv).not.toContain('Motivo');
  });
  it('EXU-03 botón solo en rechazada/devuelta y no si la excepción de ESTA versión ya se resolvió', () => {
    for (const s of ['PENDIENTE', 'APROBADA', 'APROBADA_MOD', 'CANCELADA', 'REVISION']) expect(excEligible({ status: s, version: 2 })).toBe(false);
    expect(excEligible({ status: 'RECHAZADA', version: 2 })).toBe(true);
    expect(excEligible({ status: 'RECHAZADA', version: 2, exception: { request_version: 2, status: 'PENDIENTE' } })).toBe(true);
    expect(excEligible({ status: 'DEVUELTA', version: 2, exception: { request_version: 2, status: 'RECHAZADA' } })).toBe(false);
    expect(excEligible({ status: 'DEVUELTA', version: 3, exception: { request_version: 2, status: 'RECHAZADA' } })).toBe(true);
  });
  it('EXU-04 estado distinguido: «Aprobada por excepción de Gerencia» y bloques de estado', () => {
    expect(stateKey({ status: 'APROBADA', decided_as: 'GERENCIA_EXCEPCION' })).toBe('APROBADA_EXCEPCION'); expect(stateKey({ status: 'APROBADA', decided_as: 'APROBADOR' })).toBe('APROBADA');
    expect(excBlock({ exception: { status: 'APROBADA', resolved_by: 'Andrea Atencio — Administrador General', resolved_at: '2026-12-23T13:31:00Z', origin_status: 'RECHAZADA' } })).toContain('APROBADA POR EXCEPCIÓN DE GERENCIA');
    expect(excBlock({ exception: { status: 'RECHAZADA', resolved_by: 'Andrea', resolved_at: '2026-12-23T13:31:00Z' } })).toContain('EXCEPCIÓN RECHAZADA POR GERENCIA');
    expect(excBlock({ exception: { status: 'PENDIENTE', vigente: true } })).toContain('NO está autorizada'); expect(excBlock({ exception: { status: 'PENDIENTE', vigente: false } })).toContain('sin efecto');
  });
});
describe('EXC · PIN y permisos', () => {
  it('EXU-05 sin PIN SOLO con el permiso individual (que ningún rol trae); el resto de los Administradores conserva su PIN', () => {
    expect(ROLE_PERMISSIONS.ADMIN.includes('com.gerencia_excepcion')).toBe(false);
    for (const r of Object.keys(ROLE_PERMISSIONS)) expect(ROLE_PERMISSIONS[r].includes('com.gerencia_excepcion')).toBe(false);
    expect(pinExempt({ status: 'ACTIVO', role: 'ADMIN', effective_permissions: ['com.gerencia_excepcion'] })).toBe(true);
    expect(pinExempt({ status: 'ACTIVO', role: 'ADMIN', effective_permissions: ['users.manage'] })).toBe(false);
    expect(pinExempt({ status: 'DESHABILITADO', role: 'ADMIN', effective_permissions: ['com.gerencia_excepcion'] })).toBe(false);
    expect(hasPerm({ status: 'ACTIVO', role: 'ADMIN' }, 'com.gerencia_excepcion')).toBe(false);
  });
});
describe('EXC · demo (mismas reglas que el servidor)', () => {
  let api, ids; const as = e => api.signIn(e, 'demo');
  const ver = id => api.db.com.requests.find(q => q.id === id).version;
  beforeEach(async () => {
    api = new DemoApi(mem()); await as('comercial.montecaseros@okdespacho.demo');
    const cl = (await api.comSearchClients('TECNO')).find(c => c.selectable), f = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
    ids = []; for (const m of [1250000, 800000]) ids.push((await api.comCreate('FINANCIACION', cl.id, 'P-' + m, { amount: m, installments: 2, frequency: 'SEMANAL', first_due: f }, 'QA', 'op-' + m)).id);
    await as('wilfredo@okdespacho.demo'); await api.comDecide(ids[0], ver(ids[0]), 'RECHAZAR', null, 'Motivo QA largo');
    await api.comDecide(ids[1], ver(ids[1]), 'DEVOLVER', { amount: 400000, installments: 2, frequency: 'SEMANAL', first_due: f }, 'Bajar importe QA');
    await as('gabriela@okdespacho.demo'); await api.comExcSetWhatsapp('u-andrea', '261 555 0101');
  });
  it('EXU-06 pedido idempotente, solo Andrea resuelve, aprobación con el circuito habitual y doble toque sin duplicar', async () => {
    await as('comercial.montecaseros@okdespacho.demo');
    await api.comExcSubmit(ids[0],ver(ids[0]),'Acuerdo comercial');
    await expect(api.comExcPrepare(ids[0],ver(ids[0]))).rejects.toMatchObject({code:'FORBIDDEN'});
    await as('gabriela@okdespacho.demo');
    const a = await api.comExcPrepare(ids[0], ver(ids[0])), b = await api.comExcPrepare(ids[0], ver(ids[0]));
    expect(a.request.observation).toBe('Acuerdo comercial');
    expect([a.exception_id === b.exception_id, b.repeated, a.whatsapp]).toEqual([true, true, '+5492615550101']);
    await as('gabriela@okdespacho.demo'); expect(await api.comExcOpen(a.exception_id)).toEqual({ restricted: true });
    await expect(api.comExcResolve(a.exception_id, 'APROBAR')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await as('andrea@okdespacho.demo'); const r1 = await api.comExcResolve(a.exception_id, 'APROBAR'), r2 = await api.comExcResolve(a.exception_id, 'APROBAR');
    expect([r1.status, r2.repeated]).toEqual(['APROBADA', true]); await expect(api.comExcResolve(a.exception_id, 'RECHAZAR')).rejects.toMatchObject({ code: 'CONFLICT' });
    const q = api.db.com.requests.find(x => x.id === ids[0]); expect([q.status, q.decided_as, q.decided_by]).toEqual(['APROBADA', 'GERENCIA_EXCEPCION', 'u-andrea']);
    expect(api.db.com.events.filter(e => e.request_id === ids[0]).map(e => e.kind)).toEqual(['ENVIADA', 'PENDIENTE', 'RECHAZADA', 'EXCEPCION_ADMIN', 'EXCEPCION_SOLICITADA', 'APROBADA_EXCEPCION_GERENCIA']);
  });
  it('EXU-07 devuelta: pide lo original; corregida y reenviada → enlace sin efecto', async () => {
    await as('comercial.montecaseros@okdespacho.demo'); await api.comExcSubmit(ids[1],ver(ids[1]),''); await as('gabriela@okdespacho.demo'); const x = await api.comExcPrepare(ids[1], ver(ids[1]));
    expect(x.request.terms.amount).toBe(800000); await as('comercial.montecaseros@okdespacho.demo'); await api.comRespond(ids[1], ver(ids[1]), true, 'acepto');
    await as('andrea@okdespacho.demo'); expect((await api.comExcOpen(x.exception_id)).exception.vigente).toBe(false);
    await expect(api.comExcResolve(x.exception_id, 'APROBAR')).rejects.toMatchObject({ code: 'SIN_EFECTO' });
  });
  it('EXU-08 sin número configurado: el aviso pedido', async () => {
    api.db.com.exc.settings.whatsapp = null; api._save(); await as('comercial.montecaseros@okdespacho.demo');
    await api.comExcSubmit(ids[0],ver(ids[0]),""); await as("gabriela@okdespacho.demo");
    await expect(api.comExcPrepare(ids[0], ver(ids[0]))).rejects.toThrow('El número de WhatsApp de Gerencia aún no ha sido configurado. Contactá a Administración.');
  });
});
