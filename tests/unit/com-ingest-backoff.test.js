// Optimización 11/12/2026 · una carga de Cianbox que falla NO se reenvía cada 30 s sin límite: espera creciente (30 s, 1, 2, 4… máx. 15 min),
// con el interruptor opt_front_poll del servidor. Sin el interruptor: comportamiento de siempre. Una carga nueva del operario se intenta en el acto.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { installComIngest } from '../../src/online/com-ingest.js';

function memStorage(jobs) { const m = new Map(jobs.map(j => [j.hash, { ...j }]));
  return { m, keys: async () => [...m.keys()], get: async h => m.get(h) && { ...m.get(h) }, put: async j => { m.set(j.hash, { ...j }); }, del: async h => { m.delete(h); } }; }
const JOB = { hash: 'h1', kind: 'SC', owner: 'u1', next: 1, batches: 1, file: 'saldo.xlsx', loadedAt: '2026-12-10T19:00:00Z', rows: [] };
function apiQueFalla(cuenta) { return { getSession: async () => ({ userId: 'u1' }), comIngest: async () => { cuenta.n++; throw new Error('statement timeout'); }, comIngestError: async () => { cuenta.err++; } }; }

describe('Carga de Cianbox con falla: espera creciente', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-10T19:00:00Z')); delete globalThis.window; });
  afterEach(() => { vi.useRealTimers(); delete globalThis.window; });
  it('OPT-ING-01 con el interruptor: en 10 minutos de reintentos automáticos cada 30 s se envía 5 veces (no 20) y respeta la espera', async () => {
    const c = { n: 0, err: 0 }, st = memStorage([JOB]); const ing = installComIngest(apiQueFalla(c), { storage: st });   // sin window: el módulo no arranca sus temporizadores
    globalThis.window = { OKD_OPT: { front_poll: true } };
    for (let t = 0; t < 20; t++) { await ing.flush(); vi.advanceTimersByTime(30000); }
    expect(c.n).toBe(5);   // 0 s, 30 s, 1 min 30, 3 min 30, 7 min 30
    expect(st.m.get('h1').attempts).toBe(5);   // el archivo NO se descarta: sigue pendiente con su contador
  });
  it('OPT-ING-02 una carga nueva del operario (forzada) se intenta en el acto aunque haya una espera', async () => {
    const c = { n: 0, err: 0 }, st = memStorage([JOB]); const ing = installComIngest(apiQueFalla(c), { storage: st });   // sin window: el módulo no arranca sus temporizadores
    globalThis.window = { OKD_OPT: { front_poll: true } };
    await ing.flush(); await ing.flush(); expect(c.n).toBe(1);
    await ing.flush(true); expect(c.n).toBe(2);
  });
  it('OPT-ING-03 sin el interruptor: comportamiento de siempre (se intenta en cada vuelta)', async () => {
    const c = { n: 0, err: 0 }, st = memStorage([JOB]); const ing = installComIngest(apiQueFalla(c), { storage: st });
    globalThis.window = { OKD_OPT: { front_poll: false } };
    for (let t = 0; t < 20; t++) { await ing.flush(); vi.advanceTimersByTime(30000); }
    expect(c.n).toBe(20);   // una por vuelta: ninguna espera
  });
});
