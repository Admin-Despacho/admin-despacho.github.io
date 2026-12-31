// RECIBOS DIGITALES (23/12/2026) · importes en centavos, número en letras, borradores, correo del recibo aprobado y reglas de la demo (= servidor).
import { describe, it, expect, beforeEach } from 'vitest';
import { centavos, pesos, enLetras, enLetrasEntero, aServidor, validarBorrador, nuevoBorrador } from '../../src/online/rec-ui.js';
import { cuilEntrega, recDiff, fmtRec } from '../../src/online/rec-api.js';
import { reciboEmail, sendReciboEmails } from '../../supabase/functions/_shared/recibo-mail.js';
import '../../src/online/api.js';   // mezcla los módulos (comercial, recibos…) en el adaptador de la demo
import { DemoApi } from '../../src/online/demo-api.js';
import { hasPerm } from '../../supabase/functions/_shared/rules.js';

const mem = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const PNG = n => 'iVBORw0KGgo' + 'A'.repeat(20) + n;   // «firma» PNG distinta por número (la demo verifica el encabezado y el hash)
const datos = (over = {}) => ({ tipo: 'COLABORADOR', moneda: 'ARS', concepto: 'Rendición QA', entrega: { nombre: 'Martín Gómez', cuil:'20123456786' }, recibe: { nombre: 'Lucía Pérez' },
  lineas: [{ medio: 'EFECTIVO', importe_cents: 15000000 }, { medio: 'TRANSFERENCIA', detalle: 'Banco QA', referencia: 'OP 1', importe_cents: 7500050 }], factura: null, imputaciones:[{tipo:'FACTURA',numero:'QA-01',importe_cents:100}], adjuntos: [], ...over });
const uid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

describe('RX · importes en centavos y en letras', () => {
  it('RXU-01 centavos: formatos argentinos y del teclado del celular, sin flotantes', () => {
    expect(centavos('225.000,50')).toBe(22500050); expect(centavos('225000,5')).toBe(22500050); expect(centavos('225000.50')).toBe(22500050);
    expect(centavos('225000')).toBe(22500000); expect(centavos('$ 1.250')).toBe(125000); expect(centavos('0,1')).toBe(10); expect(centavos('19,99')).toBe(1999);
    for (const x of ['', 'abc', '1.2.3', '12,345', '-5', '1e5', '1.000.00']) expect(Number.isNaN(centavos(x))).toBe(true);
    // suma exacta en centavos (0,1 + 0,2 no da 0,30000000000000004)
    expect(centavos('0,10') + centavos('0,20')).toBe(30);
  });
  it('RXU-02 importe a texto: pesos y dólares', () => { expect(pesos(24500075)).toBe('$ 245.000,75'); expect(pesos(125000, 'USD')).toBe('US$ 1.250,00'); expect(pesos(5)).toBe('$ 0,05'); });
  it('RXU-03 número en letras (castellano)', () => {
    expect(enLetras(24500075)).toBe('doscientos cuarenta y cinco mil pesos con 75/100');
    expect(enLetras(100)).toBe('un peso con 00/100'); expect(enLetras(2100)).toBe('veintiún pesos con 00/100');
    expect(enLetras(10000000)).toBe('cien mil pesos con 00/100'); expect(enLetras(100000000)).toBe('un millón de pesos con 00/100');
    expect(enLetras(150000000)).toBe('un millón quinientos mil pesos con 00/100'); expect(enLetras(250000000)).toBe('dos millones quinientos mil pesos con 00/100');
    expect(enLetras(2100000)).toBe('veintiún mil pesos con 00/100'); expect(enLetras(125000, 'USD')).toBe('mil doscientos cincuenta dólares estadounidenses con 00/100');
    expect(enLetrasEntero(101, false)).toBe('ciento uno'); expect(enLetras(10100)).toBe('ciento un pesos con 00/100'); expect(enLetrasEntero(0)).toBe('cero'); expect(enLetrasEntero(777)).toBe('setecientos setenta y siete');
  });
});

describe('RX · borrador → servidor', () => {
  it('RXU-04 aServidor convierte a centavos y valida (correo, «Otro», factura, firmas obligatorias)', () => {
    const d = nuevoBorrador({ id: 'u1' }, null);
    Object.assign(d, { concepto: 'X', entrega: { nombre: 'A', cuil:'27123456780' }, recibe: { nombre: 'B' } }); d.lineas = [{ medio: 'OTRO', detalle: '', referencia: '', importe: '10,5' }];
    expect(aServidor(d).lineas[0].importe_cents).toBe(1050);
    expect(validarBorrador(d, null).join(' ')).toMatch(/indicá el medio/);
    d.lineas[0].detalle = 'Mercado Pago'; d.email = 'mal@'; expect(validarBorrador(d, null).join(' ')).toMatch(/correo/);
    d.email = ''; expect(validarBorrador(d, null).join(' ')).toMatch(/completá el número/);
    expect(validarBorrador(d,null).join(' ')).toMatch(/correo del destinatario es obligatorio/); d.email='qa@example.org';
    d.imputaciones=[{tipo:'FACTURA',numero:'001',importe:'5,5'},{tipo:'NDP',numero:'001',importe:'5'}];
    expect(validarBorrador(d, null)).toEqual([]);
    expect(aServidor(d).imputaciones.map(f=>f.importe_cents)).toEqual([550,500]);
    d.imputaciones[1].importe='5,01'; expect(validarBorrador(d,null).join(' ')).toMatch(/supera/);
    d.imputaciones[1].importe='5'; d.tipo='CLIENTE'; d.email=''; expect(validarBorrador(d,null).join(' ')).toMatch(/correo/);
    d.tipo='COLABORADOR';
    expect(validarBorrador(d, { require_signatures: true }).join(' ')).toMatch(/Faltan las firmas/);
    d.lineas[0].importe = '0'; expect(validarBorrador(d, null).join(' ')).toMatch(/mayor a cero/);
  });
  it('RXU-05 recDiff: solo los datos que cambiaron (antes / ahora)', () => {
    const a = datos(), b = datos({ concepto: 'Otro concepto', lineas: [{ medio: 'EFECTIVO', importe_cents: 14800000 }, a.lineas[1]] });
    const c = recDiff(a, b, 'x@ejemplo.com', 'x@ejemplo.com').map(x => x.campo).sort();
    expect(c).toEqual(['concepto', 'lineas']); expect(recDiff(a, a, null, null)).toEqual([]);
    expect(fmtRec(1)).toBe('0000001');
  });
});

describe('RX · correo del recibo aprobado', () => {
  const r = { id: 'r1', number: 1, version: 2, status: 'APROBADO', currency: 'ARS', total_cents: 24300075, signed: true, data: datos(), resolved_by_name: 'Wilfredo Guzmán', resolved_at: '2026-12-23T15:00:00Z' };
  it('El PDF presentado no se anuncia como aprobado', () => {
    const m=reciboEmail({r:{...r,status:'PENDIENTE',created_at:r.resolved_at}});
    expect(m.text).toContain('PENDIENTE DE VALIDACIÓN');
    expect(m.html+m.text).not.toMatch(/aprobado|constancia definitiva/i);
  });
  it('RXU-06 asunto, aprobado por Tesorería y sin datos de más', () => {
    const m = reciboEmail({ r }); expect(m.subject).toBe('OK Accesorios · Recibo X Nº 0000001 · $ 243.000,75');
    expect(m.html).toMatch(/RECIBO APROBADO POR TESORERÍA/); expect(m.html).toMatch(/Wilfredo Guzmán/); expect(m.html).not.toMatch(/<script/i);
    expect(reciboEmail({ r: { ...r, signed: false } }).html).toMatch(/no tiene las firmas/);
  });
  it('RXU-07 envío: una vez por trabajo con clave de idempotencia; sin PDF o sin aprobar → ERROR y no se manda', async () => {
    const jobs = [{ id: 'j1', recipient: 'a@ejemplo.com', idempotency_key: 'r1|APROBADO|a@ejemplo.com', status: 'QUEUED' }, { id: 'j2', recipient: 'b@ejemplo.com', idempotency_key: 'k2', status: 'QUEUED' }, { id: 'j3', recipient: 'c@ejemplo.com', idempotency_key: 'k3', status: 'QUEUED' }];
    const upd = {}, sent = [];
    const store = { listJobs: async () => jobs.filter(j => !upd[j.id] || upd[j.id].status !== 'SENT'), updateJob: async (id, p) => { upd[id] = { ...(upd[id] || {}), ...p }; },
      receiptFor: async j => j.id === 'j1' ? { r, pdf: { file_name: 'Recibo.pdf', bytes: new Uint8Array([37, 80, 68, 70]) } } : j.id === 'j2' ? { r, pdf: null } : { r: { ...r, status: 'RECHAZADO' }, pdf: { file_name: 'x.pdf', bytes: new Uint8Array([1]) } } };
    const provider = { send: async m => { sent.push(m); return { id: 'p' + sent.length }; } };
    const out = await sendReciboEmails({ store, provider });
    expect(out).toEqual([{ id: 'j1', status: 'SENT' }, { id: 'j2', status: 'ERROR' }, { id: 'j3', status: 'ERROR' }]);
    expect(sent.length).toBe(1); expect(sent[0].idempotencyKey).toBe('rec|r1|APROBADO|a@ejemplo.com'); expect(sent[0].attachments[0].filename).toBe('Recibo.pdf');
    expect(upd.j2.error).toMatch(/falta el PDF/); expect(upd.j3.error).toMatch(/estado o versión/);
    await sendReciboEmails({ store, provider }); expect(sent.length).toBe(1);   // reintentos: SOLO los que fallaron (y siguen fallando por su causa)
  });
  it('RXU-08 falla del proveedor: queda ERROR con el motivo (reintento seguro por la misma clave)', async () => {
    const upd = {}; const store = { listJobs: async () => [{ id: 'j1', recipient: 'a@ejemplo.com', idempotency_key: 'k', status: 'QUEUED', retry_count: 2 }], updateJob: async (id, p) => { upd[id] = p; },
      receiptFor: async () => ({ r, pdf: { file_name: 'R.pdf', bytes: new Uint8Array([1]) } }) };
    await sendReciboEmails({ store, provider: { send: async () => { throw new Error('caído'); } } });
    expect(upd.j1).toMatchObject({ status: 'ERROR', error: 'caído', retry_count: 3 });
  });
});

describe('RX · permisos', () => {
  it('RXU-09 rec.create para Comercial, Encargado comercial y Administración; rec.treasury nunca por rol', () => {
    for (const role of ['COMERCIAL', 'ENCARGADO_COMERCIAL', 'ADMIN']) expect(hasPerm({ role, status: 'ACTIVO' }, 'rec.create')).toBe(true);
    for (const role of ['ADMIN', 'COMERCIAL', 'SOLO_LECTURA', 'DESPACHO', 'TRANSPORTISTA']) expect(hasPerm({ role, status: 'ACTIVO' }, 'rec.treasury')).toBe(false);
    for (const role of ['DESPACHO', 'TRANSPORTISTA', 'TRANSPORTISTA_INTERNO', 'OPERARIO_DEPOSITO', 'SOLO_LECTURA']) expect(hasPerm({ role, status: 'ACTIVO' }, 'rec.create')).toBe(false);
    expect(hasPerm({ role: 'SOLO_LECTURA', status: 'ACTIVO', permission_overrides: { 'rec.treasury': true } }, 'rec.treasury')).toBe(true);
  });
});

describe('RX · demo (mismas reglas que el servidor)', () => {
  let api; const as = e => api.signIn(e, 'demo');
  beforeEach(async () => { api = new DemoApi(mem()); await as('gabriela@okdespacho.demo');
    // por defecto las firmas son OBLIGATORIAS (RXU-15); acá se prueban opcionales para cubrir también los recibos «SIN FIRMAS»
    await api.recSetConfig({ enabled: true, treasurer_id: 'u-wilfredo', require_signatures: false }); });
  it('RXU-10 apagado: nada se registra', async () => {
    await api.recSetConfig({ enabled: false }); await as('comercial.montecaseros@okdespacho.demo');
    await expect(api.recSubmit(uid(1), null, datos(), [], 'qa@example.org', null, 'op1')).rejects.toMatchObject({ code: 'REC_DISABLED' });
  });
  it('RXU-11 numeración correlativa; reintento con la misma operación no duplica; firma repetida se rechaza', async () => {
    await as('comercial.montecaseros@okdespacho.demo');
    const a = await api.recSubmit(uid(1), null, datos(), [{ rol: 'ENTREGA', aclaracion: 'M', png_b64: PNG(1) }, { rol: 'RECIBE', aclaracion: 'L', png_b64: PNG(2) }], 'qa@example.org', null, 'op1');
    const a2 = await api.recSubmit(uid(1), null, datos(), [], 'qa@example.org', null, 'op1');
    const b = await api.recSubmit(uid(2), null, datos(), [], 'qa@example.org', null, 'op2');
    expect([a.numero, a2.numero, a2.repeated, b.numero, a.signed, b.signed]).toEqual(['0000001', '0000001', true, '0000002', true, false]);
    await as('wilfredo@okdespacho.demo'); await api.recResolve(uid(1), 1, 'DEVOLVER', 'corregir', null, 'op3');
    await as('comercial.montecaseros@okdespacho.demo');
    await expect(api.recSubmit(uid(1), 1, datos(), [{ rol: 'ENTREGA', aclaracion: 'M', png_b64: PNG(1) }], 'qa@example.org', null, 'op4')).rejects.toMatchObject({ code: 'SIGNATURE_REUSED' });
    const v2 = await api.recSubmit(uid(1), 1, datos({ concepto: 'corregido' }), [{ rol: 'ENTREGA', aclaracion: 'M', png_b64: PNG(3) }, { rol: 'RECIBE', aclaracion: 'L', png_b64: PNG(4) }], 'qa@example.org', null, 'op5');
    expect([v2.numero, v2.version, v2.status]).toEqual(['0000001', 2, 'PENDIENTE']);
  });
  it('RXU-12 solo el tesorero configurado (o Administración General) resuelve; motivo obligatorio; dos resoluciones → la segunda CONFLICT; aprobado inmutable', async () => {
    await as('comercial.montecaseros@okdespacho.demo'); await api.recSubmit(uid(1), null, datos(), [], 'cliente@ejemplo.com', null, 'op1');
    await as('maxi@okdespacho.demo'); await expect(api.recResolve(uid(1), 1, 'APROBAR', null, null, 'opA')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await as('wilfredo@okdespacho.demo');
    await expect(api.recResolve(uid(1), 1, 'RECHAZAR', '', null, 'opB')).rejects.toMatchObject({ code: 'REASON_REQUIRED' });
    const ok = await api.recResolve(uid(1), 1, 'APROBAR', null, undefined, 'opC');
    await expect(api.recResolve(uid(1), 1, 'RECHAZAR', 'tarde', null, 'opD')).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(ok.status).toBe('APROBADO'); expect((await api.recResolve(uid(1), 1, 'APROBAR', null, undefined, 'opC')).repeated).toBe(true);
    const d = await api.recDetail(uid(1)); expect(d.mail).toEqual([expect.objectContaining({ status: 'SENT', to: 'cliente@ejemplo.com' })]);
    await as('comercial.montecaseros@okdespacho.demo'); await expect(api.recSubmit(uid(1), 1, datos(), [], 'qa@example.org', null, 'opE')).rejects.toMatchObject({ code: 'CONFLICT' });
  });
  it('RXU-13 Tesorería sin configurar: el envío avisa qué falta (no se asume nadie)', async () => {
    await api.recSetConfig({ treasurer_id: null }); await as('comercial.montecaseros@okdespacho.demo');
    await expect(api.recSubmit(uid(1), null, datos(), [], 'qa@example.org', null, 'op1')).rejects.toMatchObject({ code: 'REC_TESORERIA_SIN_CONFIGURAR' });
    await as('gabriela@okdespacho.demo'); await expect(api.recSetConfig({ treasurer_id: 'u-franco' })).rejects.toMatchObject({ code: 'BAD_TREASURER' });
  });
  it('RXU-14 la alarma suena solo para Tesorería y nunca escala (tampoco a Maxi)', async () => {
    await as('comercial.montecaseros@okdespacho.demo'); await api.recSubmit(uid(1), null, datos(), [], 'qa@example.org', null, 'op1');
    expect((await api.comMyAlarms()).length).toBe(0);
    await as('maxi@okdespacho.demo'); expect((await api.comMyAlarms()).length).toBe(0);
    await as('gabriela@okdespacho.demo'); expect((await api.comMyAlarms()).length).toBe(0);
    await as('wilfredo@okdespacho.demo'); const al = await api.comMyAlarms();
    expect(al.map(a => [a.order_ref, a.ring, a.escalated_to.length, a.can_attend])).toEqual([['RECIBO X 0000001', true, 0, true]]);
  });
  it('RXU-15 firmas OBLIGATORIAS por defecto; Administración General aprueba en reemplazo (queda registrado)', async () => {
    const api2 = new DemoApi(mem()); await api2.signIn('gabriela@okdespacho.demo', 'demo');
    const c0 = await api2.recConfig(); expect(c0.require_signatures).toBe(true); await api2.recSetConfig({ enabled: true });
    await api2.signIn('comercial.montecaseros@okdespacho.demo', 'demo');
    await expect(api2.recSubmit(uid(1), null, datos(), [], 'qa@example.org', null, 'op1')).rejects.toMatchObject({ code: 'SIGNATURES_REQUIRED' });
    await api2.recSubmit(uid(1), null, datos(), [{ rol: 'ENTREGA', aclaracion: 'M', png_b64: PNG(1) }, { rol: 'RECIBE', aclaracion: 'L', png_b64: PNG(2) }], 'qa@example.org', 'DIAMANTE', 'op2');
    await api2.signIn('gabriela@okdespacho.demo', 'demo'); const cg = await api2.recConfig(); expect([cg.can.resolve, cg.can.treasury, cg.pending]).toEqual([true, false, 1]);
    const ap = await api2.recResolve(uid(1), 1, 'APROBAR', null, undefined, 'op3'); expect([ap.status, ap.resolved_as]).toEqual(['APROBADO', 'ADMINISTRACION']);
    const d = await api2.recDetail(uid(1)); expect([d.resolved_as, d.branch, d.resolved_by]).toEqual(['ADMINISTRACION', 'DIAMANTE', expect.stringMatching(/Gabriela/)]);
    await api2.signIn('wilfredo@okdespacho.demo', 'demo'); await expect(api2.recResolve(uid(1), 1, 'RECHAZAR', 'x', null, 'op4')).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(reciboEmail({ r: { ...d, number: 1, resolved_by_name: 'Gabriela' } }).html).toMatch(/Administración General/);
  });
});

describe('CUIL de quien entrega', () => {
  it('admite con y sin guiones, controla el verificador y rechaza CUIT de empresa', () => {
    expect(cuilEntrega('20-12345678-6')).toBe('20123456786');
    expect(cuilEntrega('27123456780')).toBe('27123456780');
    for (const v of ['', null, '20123456789', '30123456781','12345678']) expect(cuilEntrega(v)).toBe('');
  });
  it('exige el CUIL aunque haya documento en el padrón y las firmas sean opcionales', () => {
    for (const tipo of ['CLIENTE','COLABORADOR']) {
      const d = datos({tipo, entrega:{nombre:'QA',doc:'20123456786'}});
      expect(validarBorrador(d, {require_signatures:false}).join(' ')).toMatch(/CUIL/);
    }
  });
});
