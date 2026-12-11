// V2 · opt_front_egress: lista de hojas del chofer/visor sin sheet_snapshot; apagado = consulta de siempre; columna inexistente = vuelve a '*'
import { describe, it, expect, afterEach } from 'vitest';
import { SupabaseApi, ROUTE_LIST_COLS, routeListCols } from '../../src/online/supabase-api.js';
function fakeSb(log, failCols) {
  const chain = sel => { const c = { order: () => c, limit: () => c, eq: () => c, then: (ok, ko) => Promise.resolve(failCols && sel.startsWith('id,') ? { data: null, error: { code: '42703', message: 'column x does not exist' } } : { data: [{ id: 'r1', carriers: { name: 'C' }, route_stops: [{ seq: 2 }, { seq: 1 }] }], error: null }).then(ok, ko) }; return c; };
  return { from: t => ({ select: sel => { log.push([t, sel]); return chain(sel); } }) };
}
function api(log, failCols) { const a = Object.create(SupabaseApi.prototype); a.sb = fakeSb(log, failCols); a.getSession = async () => ({ userId: 'U1' }); a._rpcErr = e => new Error(e.message); return a; }
afterEach(() => { delete globalThis.window; });
describe('V2 · tráfico de salida de la lista de hojas', () => {
  it('OPT-EG-01 interruptor apagado (o sin window): la consulta de siempre', async () => {
    expect(routeListCols()).toBe('*'); globalThis.window = { OKD_OPT: { front_poll: true } }; expect(routeListCols()).toBe('*');
    const log = []; const r = await api(log).myRoutes(); await api(log).viewerRoutes();
    expect(log.map(x => x[1])).toEqual(['*, carriers(name, kind, report_group), route_stops(*)', '*, carriers(name), route_stops(*)']);
    expect(r[0].stops.map(s => s.seq)).toEqual([1, 2]);
  });
  it('OPT-EG-02 interruptor encendido: todas las columnas menos sheet_snapshot, mismas paradas y transportista', async () => {
    globalThis.window = { OKD_OPT: { front_egress: true } };
    const log = []; const r = await api(log).myRoutes(); const v = await api(log).viewerRoutes();
    expect(log.every(([t, s]) => t === 'routes' && s.startsWith(ROUTE_LIST_COLS + ', carriers(') && s.endsWith('route_stops(*)'))).toBe(true);
    expect(ROUTE_LIST_COLS).not.toMatch(/sheet_snapshot/); expect(ROUTE_LIST_COLS.split(', ').length).toBe(38);
    expect(r[0].carrier_name).toBe('C'); expect(v[0].stops.map(s => s.seq)).toEqual([1, 2]);
  });
  it('OPT-EG-03 si una columna no existe, repite la consulta de siempre (nunca deja al chofer sin hojas)', async () => {
    globalThis.window = { OKD_OPT: { front_egress: true } };
    const log = []; const r = await api(log, true).myRoutes(); const v = await api(log, true).viewerRoutes();
    expect(log.map(x => x[1].split(',')[0])).toEqual(['id', '*', 'id', '*']); expect(r.length).toBe(1); expect(v.length).toBe(1);
  });
});
