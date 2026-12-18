import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { devolucionEmail, sendDevolucionEmails } from '../../supabase/functions/_shared/devolucion-mail.js';
import { handle } from '../../supabase/functions/internal-approvals/handler.js';

// 18/12/2026 · DEVOLUCIONES (BETA): correos armados con las fotos REALES que deja el servidor en dev_email_jobs (QA/devoluciones, datos ficticios)
const FX = JSON.parse(readFileSync(new URL('./fixtures/devolucion_payloads.json', import.meta.url), 'utf8'));

it('constancia de retiro al cliente: productos, motivo y firmas sin DNI', () => {
  const m = devolucionEmail({ kind: 'CONSTANCIA', payload: FX.CONSTANCIA.payload });
  expect(m.subject).toMatch(/^OK Accesorios · Constancia de retiro de mercadería · DEV-\d{6}$/);
  expect(m.html).toContain('CONSTANCIA DE RETIRO');
  expect(m.html).toContain('QA-CAR-03'); expect(m.html).toContain('Falla de fábrica');
  expect(m.html).toContain('Cliente: Laura Cliente QA'); expect(m.html).toContain('Transportista: Transportista QA');
  expect(m.html).not.toMatch(/28000111|png|sha256|lat/);
});
it('devolución aceptada: cantidades controladas y resultado', () => {
  const m = devolucionEmail({ kind: 'ACEPTADA', payload: FX.ACEPTADA.payload });
  expect(m.subject).toMatch(/Devolución aceptada · DEV-\d{6}$/);
  expect(m.html).toContain('DEVOLUCIÓN ACEPTADA'); expect(m.html).toContain('Rechazo sin falla (vuelve a stock)');
  expect(m.html).toContain('Control Montecaseros: Montecaseros QA');
});
it('diferencias a Administración: tabla declarado / recibido / diferencia', () => {
  const m = devolucionEmail({ kind: 'DIFERENCIA', payload: FX.DIFERENCIA.payload });
  expect(m.subject).toMatch(/^DIFERENCIA EN DEVOLUCIÓN \| DEV-\d{6} \| CLIENTE DEV UNO QA$/);
  expect(m.html).toContain('recibir en depósito'); expect(m.html).toContain('-2'); expect(m.html).toContain('Faltan 2 templados');
  expect(m.text).toContain('QA-TEM-02');
});
it('V2 · estado, número de devolución y, en paradas con varios pedidos, el pedido de cada producto (lo cargado a mano marcado)', () => {
  const p = { ...FX.CONSTANCIA.payload, orders: ['28150', '28151'], items: [{ order: '28150', code: 'A1', description: 'Funda', qty: 2, motivo: 'Otro' }, { order: '28151', code: 'S/C', description: 'Caja', qty: 1, motivo: 'Otro', manual: true }] };
  const m = devolucionEmail({ kind: 'CONSTANCIA', payload: p });
  expect(m.html).toContain('Devolución N.º'); expect(m.html).toContain('Estado'); expect(m.html).toContain('Pedido 28151'); expect(m.html).toContain('(cargado a mano)');
});
it('V2 · copia oculta: va solo al destinatario de la copia, marcada como copia de control', () => {
  const m = devolucionEmail({ kind: 'ACEPTADA', payload: { ...FX.ACEPTADA.payload, copia_de: 'cliente@ejemplo-qa.com' } });
  expect(m.subject.startsWith('Copia · ')).toBe(true); expect(m.html).toContain('Copia de control');
});
it('escapa el contenido (un nombre con HTML no se interpreta)', () => {
  const m = devolucionEmail({ kind: 'CONSTANCIA', payload: { ...FX.CONSTANCIA.payload, client: '<img src=x onerror=alert(1)>' } });
  expect(m.html).not.toContain('<img src=x'); expect(m.html).toContain('&lt;img src=x');
});
it('envío: SENT con clave de idempotencia propia; un error queda en ERROR con reintento', async () => {
  const jobs = [{ id: 'a', kind: 'CONSTANCIA', recipient: 'c@ejemplo-qa.com', idempotency_key: 'k1', payload: FX.CONSTANCIA.payload, status: 'QUEUED', retry_count: 0 },
    { id: 'b', kind: 'DIFERENCIA', recipient: 'adm@ejemplo-qa.com', idempotency_key: 'k2', payload: FX.DIFERENCIA.payload, status: 'QUEUED', retry_count: 0 }];
  const upd = {}, sent = [];
  const store = { listJobs: async f => jobs.filter(j => f.statuses.includes(j.status)), updateJob: async (id, p) => { upd[id] = p; } };
  const provider = { send: async m => { if (m.to.startsWith('adm')) throw new Error('SMTP caído'); sent.push(m); return { id: 'p1' }; } };
  const r = await sendDevolucionEmails({ store, provider });
  expect(r).toEqual([{ id: 'a', status: 'SENT' }, { id: 'b', status: 'ERROR' }]);
  expect(sent[0].idempotencyKey).toBe('dev|k1'); expect(upd.b.retry_count).toBe(1); expect(upd.b.error).toContain('SMTP');
});
it('internal-approvals: la cola de devoluciones viaja con el envío automático de clientes y nunca lo rompe', async () => {
  const sent = [];
  const base = { cronSecret: 's', provider: { send: async m => { sent.push(m.to); return { id: 'x' }; } },
    customerStore: { listJobs: async () => [], updateJob: async () => {} } };
  const call = deps => handle(new Request('https://x', { method: 'POST', headers: { 'x-cron-secret': 's' }, body: JSON.stringify({ action: 'send_customer_queued' }) }), deps).then(r => r.json());
  const ok = await call({ ...base, devStore: { listJobs: async () => [{ id: 'd', kind: 'ACEPTADA', recipient: 'c@ejemplo-qa.com', idempotency_key: 'k', payload: FX.ACEPTADA.payload, retry_count: 0 }], updateJob: async () => {} } });
  expect(ok.results).toEqual([{ id: 'd', status: 'SENT' }]); expect(sent).toEqual(['c@ejemplo-qa.com']);
  const roto = await call({ ...base, devStore: { listJobs: async () => { throw new Error('relation "dev_email_jobs" does not exist'); }, updateJob: async () => {} } });
  expect(roto.results[0].devoluciones).toBe('ERROR');
  const sin = await call(base); expect(sin.results).toEqual([]);
});
