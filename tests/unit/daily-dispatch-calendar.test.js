// Informe diario · domingos y feriados: con la respuesta NO_HABIL de la base, el worker REAL no arma ni entrega ningún correo (correo simulado).
import { describe, it, expect, vi } from 'vitest';
import { sendDailyDispatch } from '../../supabase/functions/_shared/daily-dispatch-worker.js';
const mk = (prepareState, claimState) => {
  const store = { prepare: vi.fn(async () => ({ state: prepareState, day: '2026-11-22', motivo: 'DOMINGO' })), seal: vi.fn(), claim: vi.fn(async () => ({ state: claimState })),
    guard: vi.fn(), finish: vi.fn(), incident: vi.fn(), download: vi.fn() };
  const delivery = { runtime: async () => ({ provider: 'SMTP', connected: true, email: 'fgutierrez@okaccesorios.com' }), lookup: vi.fn(), deliver: vi.fn() };
  return { store, delivery, config: { active: true, max_mime_bytes: 1000000 } };
};
describe('informe diario · día no habilitado', () => {
  it('domingo o feriado: prepare y claim responden NO_HABIL → no se sella, no se descarga ningún PDF y NO se entrega nada', async () => {
    const o = mk('NO_HABIL', 'NO_HABIL'); const out = await sendDailyDispatch(null, o);
    expect(out).toMatchObject({ sent: 0, held: 0, retry: 0, stop: 'NO_HABIL' });
    expect(o.store.seal).not.toHaveBeenCalled(); expect(o.store.download).not.toHaveBeenCalled(); expect(o.delivery.deliver).not.toHaveBeenCalled(); expect(o.store.finish).not.toHaveBeenCalled();
  });
  it('un reintento pendiente en día no habilitado tampoco sale (claim NO_HABIL con prepare sin informe nuevo)', async () => {
    const o = mk('ALREADY_CREATED', 'NO_HABIL'); const out = await sendDailyDispatch(null, o);
    expect(out.stop).toBe('NO_HABIL'); expect(o.delivery.deliver).not.toHaveBeenCalled(); expect(o.delivery.lookup).not.toHaveBeenCalled();
  });
});
describe('informe diario · envío que CRUZA la medianoche (V2)', () => {
  it('tomado el sábado 23:59 y transmitido el domingo 00:00: el guard previo a DATA corta con NO_HABIL → PENDIENTE (no HELD), NADA se transmite ni se registra como enviado', async () => {
    let dia = 'SABADO'; const finishes = []; let sealed = null, claims = 0;
    // el PROPIO worker arma y sella la foto del mensaje (huella real); la toma usa esa misma foto
    const store = { prepare: async () => (sealed ? { state: 'ALREADY_CREATED' } : { state: 'READY', id: 'b1', day: '2026-11-21', time: '21:00', recipients: ['uno@qa.invalid'], routes: [] }),
      seal: async (id, snap) => { sealed = snap; return true; },
      claim: async () => (sealed && ++claims === 1 ? { state: 'CLAIMED', id: 'r1', token: 't1', batch_id: 'b1', recipient: 'uno@qa.invalid', snapshot: sealed } : { state: 'NO_HABIL' }),
      guard: async () => true, canSend: async () => dia === 'SABADO', finish: async (id, token, state, ref, err) => { finishes.push({ state, err }); return true; },
      incident: vi.fn(), download: vi.fn() };
    const transmitido = vi.fn();
    const delivery = { runtime: async () => ({ provider: 'SMTP', connected: true, email: 'fgutierrez@okaccesorios.com' }), lookup: async () => null,
      deliver: async ({ beforeData }) => { dia = 'DOMINGO'; await beforeData(); transmitido(); return { id: 'smtp:no-deberia' }; } };   // el reloj cruza la medianoche durante la conexión
    const out = await sendDailyDispatch(null, { store, delivery, config: { active: true, max_mime_bytes: 1000000 } });
    expect(transmitido).not.toHaveBeenCalled();
    expect(finishes).toEqual([{ state: 'PENDING', err: 'NO_HABIL' }]);
    expect(out).toMatchObject({ sent: 0, held: 0, retry: 1, stop: 'NO_HABIL' });
  });
});
