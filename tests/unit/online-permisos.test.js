// Adaptador ONLINE (SupabaseApi) con un cliente Supabase SIMULADO: los permisos efectivos vienen del servidor (user_effective_permissions),
// no de la demo ni de permission_overrides agregados por la prueba. Datos ficticios.
import { describe, it, expect } from 'vitest';
import { SupabaseApi } from '../../src/online/supabase-api.js';
import { hasPerm, canOperateAssigned } from '../../supabase/functions/_shared/rules.js';
import { canSwitch } from '../../src/online/role-view.js';

const UID = '00000000-0000-0000-0000-0000000000a1';
// cliente Supabase simulado: profiles, user_carriers y rpc('user_effective_permissions')
function fakeSb({ profile, perms, permsError = null, calls = [] }) {
  const q = rows => { const b = { select: () => b, eq: () => b, order: () => b, maybeSingle: async () => ({ data: rows[0] || null, error: null }), then: (ok, ko) => Promise.resolve({ data: rows, error: null }).then(ok, ko) }; return b; };
  return { calls,
    auth: { getSession: async () => ({ data: { session: { user: { id: UID }, access_token: 'x.' + Buffer.from(JSON.stringify({ iat: Math.floor(Date.now() / 1000) })).toString('base64') + '.y' } } }) },
    from: t => q(t === 'profiles' ? [profile] : t === 'user_carriers' ? [] : []),
    rpc: async (fn, args) => { calls.push([fn, args]); if (fn !== 'user_effective_permissions') return { data: null, error: { message: 'no simulado' } };
      return typeof perms === 'function' ? perms() : (permsError ? { data: null, error: permsError } : { data: perms, error: null }); } };
}
const OPER = { id: UID, full_name: 'Operario QA', role: 'OPERARIO_DEPOSITO', status: 'ACTIVO', disabled_modules: [], sessions_revoked_at: null };
const VEH = ['vehicles.manage', 'vehicle_mileage.enter', 'vehicle_mileage.edit', 'vehicle_mileage.resolve_alerts', 'vehicles.service_manage'];
const api = o => new SupabaseApi('http://x', 'k', fakeSb(o));

describe('Permisos ONLINE desde el servidor', () => {
  it('ON-01 Operario con permisos individuales de vehículos: me() trae los permisos efectivos y habilitan las acciones', async () => {
    const sb = fakeSb({ profile: OPER, perms: ['routes.create', ...VEH] }), me = await new SupabaseApi('http://x', 'k', sb).me();
    // 11/12/2026: me() intenta primero la consulta unificada okd_my_session; este servidor simulado NO la tiene → se usan los permisos de
    // user_effective_permissions del servidor, como siempre (la llamada extra es la única diferencia)
    expect(sb.calls).toEqual([['okd_my_session', undefined], ['user_effective_permissions', { p_user: UID }]]);
    expect(me.effective_permissions).toEqual(['routes.create', ...VEH]);
    for (const p of VEH) expect(hasPerm(me, p)).toBe(true);
    expect(me.permission_overrides).toBeUndefined();   // no depende de permission_overrides en el cliente
  });
  it('ON-02 mismo rol SIN esos permisos (o revocados en el servidor): acciones restringidas aunque el rol de la app los tuviera', async () => {
    const me = await api({ profile: OPER, perms: ['routes.create'] }).me();
    for (const p of VEH) expect(hasPerm(me, p)).toBe(false);
    expect(hasPerm(me, 'routes.publish')).toBe(false);   // nunca se amplía con los permisos por rol de la app
  });
  it('ON-03 si falla la consulta de permisos: error PERMISSIONS_UNAVAILABLE y NO se devuelve un usuario con permisos supuestos', async () => {
    await expect(api({ profile: OPER, permsError: { message: 'timeout' } }).me()).rejects.toMatchObject({ code: 'PERMISSIONS_UNAVAILABLE' });
    await expect(api({ profile: OPER, perms: () => ({ data: null, error: null }) }).me()).rejects.toMatchObject({ code: 'PERMISSIONS_UNAVAILABLE' });
  });
  it('ON-04 "Cambiar rol": aparece con routes.receive_internal del servidor y deja de permitir operar al revocarlo', async () => {
    const on = await api({ profile: OPER, perms: ['routes.create', 'routes.receive_internal'] }).me();
    expect(canSwitch(on)).toBe(true); expect(canOperateAssigned(on, { responsable_id: UID }, 'INTERNO')).toBe(true);
    const off = await api({ profile: OPER, perms: ['routes.create'] }).me();
    expect(canSwitch(off)).toBe(false); expect(canOperateAssigned(off, { responsable_id: UID }, 'INTERNO')).toBe(false);
  });
  it('ON-05 usuario no activo: sin permisos aunque el servidor devolviera alguno', async () => {
    const me = await api({ profile: { ...OPER, status: 'SUSPENDIDO' }, perms: VEH }).me(); expect(hasPerm(me, 'vehicles.manage')).toBe(false);
  });
  it('ON-06 cambio de permisos con la sesión abierta: cada me() refleja el estado ACTUAL del servidor', async () => {
    let list = ['routes.create', 'vehicles.manage']; const a = new SupabaseApi('http://x', 'k', fakeSb({ profile: OPER, perms: () => ({ data: list.slice(), error: null }) }));
    expect(hasPerm(await a.me(), 'vehicles.manage')).toBe(true);
    list = ['routes.create']; expect(hasPerm(await a.me(), 'vehicles.manage')).toBe(false);
  });
});

describe('Sesión en UNA consulta (okd_my_session · optimización 11/12/2026)', () => {
  const bundleSb = (data, err = null) => { const calls = []; return { calls,
    auth: { getSession: async () => ({ data: { session: { user: { id: UID }, access_token: 'x.' + Buffer.from(JSON.stringify({ iat: Math.floor(Date.now() / 1000) - 60 })).toString('base64') + '.y' } } }), signOut: async () => ({}) },
    from: t => { calls.push(['from', t]); throw new Error('no debería consultar ' + t); },
    rpc: async (fn, args) => { calls.push([fn, args]); return fn === 'okd_my_session' ? { data, error: err } : { data: null, error: { code: 'PGRST202', message: 'no existe' } }; } }; };
  it('OPT-01 con la función en el servidor: perfil, transportistas y permisos EFECTIVOS en una sola consulta (mismos datos)', async () => {
    const sb = bundleSb({ profile: OPER, carriers: ['c1'], permissions: ['routes.create', ...VEH], opt: { front_poll: true } });
    const me = await new SupabaseApi('http://x', 'k', sb).me();
    expect(sb.calls).toEqual([['okd_my_session', undefined]]);
    expect(me.effective_permissions).toEqual(['routes.create', ...VEH]); expect(me.carriers).toEqual(['c1']);
    for (const p of VEH) expect(hasPerm(me, p)).toBe(true);
    expect(hasPerm(me, 'routes.publish')).toBe(false);
  });
  it('OPT-02 sesiones cerradas por Administración: también por la consulta unificada se cierra la sesión', async () => {
    const sb = bundleSb({ profile: { ...OPER, sessions_revoked_at: new Date().toISOString() }, carriers: [], permissions: ['routes.create'] });
    expect(await new SupabaseApi('http://x', 'k', sb).me()).toBeNull();
  });
  it('OPT-03 servidor SIN la función (PGRST202): camino de siempre y no se vuelve a intentar en la siguiente consulta', async () => {
    const sb = fakeSb({ profile: OPER, perms: ['routes.create'] }); const a = new SupabaseApi('http://x', 'k', sb);
    sb.rpc = (orig => async (fn, args) => fn === 'okd_my_session' ? (sb.calls.push([fn, args]), { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }) : orig(fn, args))(sb.rpc);
    await a.me(); await a.me();
    expect(sb.calls.filter(c => c[0] === 'okd_my_session').length).toBe(1);
    expect(sb.calls.filter(c => c[0] === 'user_effective_permissions').length).toBe(2);
  });
});
