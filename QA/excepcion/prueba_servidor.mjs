// SOLO PRUEBAS LOCALES · AUTORIZACIÓN EXCEPCIONAL DE GERENCIA (20261223000200) sobre la cadena de producción registrada en el repo
// (módulo comercial completo + recibos del main vigente). Usuarios, clientes y números FICTICIOS (qa.invalid · +54 9 261 555-xxxx). Sin producción.
// Uso: node QA/excepcion/prueba_servidor.mjs
import { base, U } from '../recibos/base.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const MIG = 'propuestas/comercial/20261223000200_excepcion_gerencia_whatsapp.sql', REV = 'propuestas/comercial/REVERTIR_20261223000200_excepcion_gerencia_whatsapp.sql';
import { readdirSync } from 'node:fs';
// todo lo publicado de recibos MENOS 600 (avisos internos): amplía _okd_mail_pending del cron de correo (optimización + comunicaciones), que esta
// base local no reconstruye; no toca solicitudes comerciales ni nada de esta mejora
const RECIBOS = readdirSync('propuestas/recibos').filter(f => /^2026122300\d{4}_.*\.sql$/.test(f) && !f.startsWith('20261223000600')).sort().map(f => 'propuestas/recibos/' + f);
const B = await base('/tmp/okd-exc', RECIBOS);
const falla = async e => { console.error('ERROR:', e && e.stack || e); try { await B.fin(); } catch { } process.exit(2); };
process.on('unhandledRejection', falla); process.on('uncaughtException', falla);
const q = async (s, a = []) => (await B.c.query(s, a)).rows, one = async (s, a = []) => (await q(s, a))[0];
const { C1, C2, W, G, WI, FR, A } = U; const AN = 'c0000000-0000-0000-0000-0000000000e1';   // «Andrea» ficticia (Administrador General, invitación pendiente)
async function as(u, sql, args = [], iat) {
  await q('begin'); try { if (iat) await q(`select tst.as_user_iat($1, 'authenticated', $2)`, [u, iat]); else await q(`select tst.u($1::uuid)`, [u]); await q('set local role authenticated');
    const r = await q(sql, args); await q('commit'); return { ok: true, v: r[0] && Object.values(r[0])[0] }; }
  catch (e) { await q('rollback'); return { ok: false, err: e.message }; } }
const J = r => r.ok ? (typeof r.v === 'string' ? JSON.parse(r.v) : r.v) : r;
const R = []; const res = (n, ok, d) => { R.push([n, ok ? 'PASS' : 'FAIL', JSON.stringify(d === undefined ? null : d).slice(0, 900)]); console.log('..', n, '|', ok ? 'PASS' : 'FAIL', '|', R.at(-1)[2].slice(0, 300)); };
const md5 = async sig => (await one(`select md5(pg_get_functiondef($1::regprocedure)) h`, [sig])).h;
const PGCFG = { host: '127.0.0.1', port: 55447, user: 'postgres', password: 'x', database: 'postgres' };
let pg = null; try { pg = (await import('pg')).default; } catch { try { pg = (await import('../tooling/node_modules/pg/lib/index.js')).default; } catch { } }
const sync = async f => { await q(`select set_config('okd.sync', 'on', false)`); try { await f(); } finally { await q(`select set_config('okd.sync', '', false)`); } };

// ---------- datos ficticios ----------
await q(`insert into auth.users(id, email) values ($1, 'andrea@qa.invalid') on conflict do nothing`, [AN]);
await sync(() => q(`insert into public.profiles(id, full_name, email, role, status) values ($1, 'Andrea Gerencia QA', 'andrea@qa.invalid', 'ADMIN', 'INVITACION_PENDIENTE') on conflict (id) do nothing`, [AN]));
await as(A, `select public.com_set_routing('SUCURSAL:MONTECASEROS', $1)::text`, [W]);
for (const u of [C1, C2]) await as(A, `select public.com_set_assignment($1, 'SUCURSAL', 'MONTECASEROS', null)::text`, [u]);
const cuitOk = b => { const w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; let s = 0; for (let i = 0; i < 10; i++) s += +b[i] * w[i]; let v = 11 - s % 11; if (v === 11) v = 0; if (v === 10) return null; return b + v; };
const nuevoCuit = (() => { let n = 3000003000; return () => { let c; do { c = cuitOk(String(n++)); } while (!c); return c; }; })();
const CLI = ['CLIENTE EXCEPCION UNO QA', 'CLIENTE EXCEPCION DOS QA'].map((n, i) => ({ _row: i + 2, erp_id: String(9300 + i), razon_social: n, nombre: null, doc_type: 'CUIT', doc_number: nuevoCuit() }));
await as(A, `select public.com_import_clients('padron_qa.xlsx', 'sha-exc', $1::jsonb)::text`, [JSON.stringify(CLI)]);
const K1 = (await one(`select id from public.com_clients where razon_social = $1`, [CLI[0].razon_social])).id;
const hoy = (await one(`select (now() at time zone 'America/Argentina/Buenos_Aires')::date::text d`)).d;
const dd = n => new Date(Date.parse(hoy + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
let op = 0;
const pedir = async (u = C1, amount = 900000, ref) => { const r = await as(u, `select public.com_create_request('FINANCIACION', $1, $2, $3::jsonb, 'Cliente habitual (QA)', $4)::text`, [K1, ref || 'PED-EX-' + (++op), JSON.stringify({ amount, installments: 3, frequency: 'SEMANAL', first_due: dd(7) }), 'op-ex-' + (++op)]);
  if (!r.ok) throw new Error('crear: ' + r.err); return J(r).id; };
const req = id => one(`select * from public.com_requests where id = $1`, [id]);
const decidir = async (id, d, terms) => { const r0 = await req(id); return as(W, `select public.com_decide($1, $2, $3, $4::jsonb, $5)::text`, [id, r0.version, d, terms ? JSON.stringify(terms) : null, d === 'APROBAR' ? null : 'El cliente registra compromisos pendientes (QA)']); };
const pedirExc = async (u, id, ver) => as(u, `select public.com_exc_request($1, $2)::text`, [id, ver == null ? (await req(id)).version : ver]);
const abrir = (u, x) => as(u, `select public.com_exc_open($1)::text`, [x]);
const resolver = (u, x, d, nota = null) => as(u, `select public.com_exc_resolve($1, $2, $3)::text`, [x, d, nota]);
const eventos = async id => (await q(`select kind from public.com_request_events where request_id = $1 order by seq`, [id])).map(r => r.kind);

// ---------- estado previo (regresión) ----------
const rPrev = await pedir(); await decidir(rPrev, 'RECHAZAR');
const vistaPrev = await one(`select public._com_view(q, true)::text v from public.com_requests q where id = $1`, [rPrev]);
const antes = { view: await md5('public._com_view(public.com_requests,boolean)') };
for (const f of [MIG]) await q(readFileSync(f, 'utf8'));
const vistaPost = JSON.parse((await one(`select public._com_view(q, true)::text v from public.com_requests q where id = $1`, [rPrev])).v);
const exPost = vistaPost.exception; delete vistaPost.exception;
res('SX-01 la migración se aplica sobre la cadena del repo; _com_view devuelve EXACTAMENTE lo mismo que antes más la clave «exception» (vacía si no hay excepción)',
  JSON.stringify(vistaPost) === JSON.stringify(JSON.parse(vistaPrev.v)) && exPost === null && (await one(`select count(*)::int n from public.com_exc_backup`)).n === 1, { exPost });
const efG = J(await as(G, `select array_to_json(public.user_effective_permissions($1))::text`, [G]));
const roles = (await one(`select count(*)::int n from public.role_permissions where permission_code = 'com.gerencia_excepcion'`)).n;
res('SX-02 el permiso de Gerencia NO lo trae ningún rol: ni Gabriela ni Franco (Administradores Generales) lo tienen', roles === 0 && !efG.includes('com.gerencia_excepcion') && (await one(`select public.user_has_perm($1, 'com.gerencia_excepcion') v`, [FR])).v === false, { roles });
// ---------- configuración ----------
const sinGer = await pedirExc(C1, rPrev);
res('SX-03 sin el usuario de Gerencia configurado no se pide la excepción y se dice qué falta', !sinGer.ok && /GERENCIA_SIN_CONFIGURAR/.test(sinGer.err), sinGer.err);
await q(`update public.com_exc_settings set gerencia_user_id = $1 where id = 'DEFAULT'`, [AN]);   // AL PUBLICAR, con el UUID verificado
const ovAN = await one(`select granted from public.user_permission_overrides where user_id = $1 and permission_code = 'com.gerencia_excepcion'`, [AN]);
const cfgG = J(await as(G, `select public.com_exc_config()::text`));
const permPend = (await one(`select public.user_has_perm($1, 'com.gerencia_excepcion') v`, [AN])).v;
res('SX-04 al configurar el UUID, el permiso queda SOLO para ese usuario; con la invitación pendiente todavía no lo usa; Administración ve el estado',
  ovAN && ovAN.granted === true && permPend === false && cfgG.gerencia_user_id === AN && /no aceptó la invitación/.test(cfgG.problem || ''), { cfgG, permPend });
const otro = await as(G, `select public.set_user_permission($1, 'com.gerencia_excepcion', 'GRANT', 'QA')::text`, [FR]);
let directo = null; try { await q(`insert into public.user_permission_overrides(user_id, permission_code, granted, reason) values ($1, 'com.gerencia_excepcion', true, 'QA')`, [G]); directo = 'OK'; } catch (e) { directo = e.message; }
res('SX-05 nadie puede darse o dar el permiso de Gerencia a otro usuario (ni por la app ni por SQL directo)', !otro.ok && /COM_EXC_PERMISO/.test(otro.err) && /COM_EXC_PERMISO/.test(directo), { otro: otro.err, directo });
const waC1 = await as(C1, `select public.com_exc_set_whatsapp($1, '+54 9 261 555-1234')::text`, [AN]);
const waFR = await as(G, `select public.com_exc_set_whatsapp($1, '+54 9 261 555-1234')::text`, [FR]);
const waMal = await as(G, `select public.com_exc_set_whatsapp($1, '12345')::text`, [AN]);
const waMal2 = await as(G, `select public.com_exc_set_whatsapp($1, '+54 9 261 55')::text`, [AN]);
const formatos = [];
for (const [x, esperado] of [['261 555-1234', '+5492615551234'], ['+54 9 261 555-0001', '+5492615550001'], ['0054 261 555 0002', '+5492615550002'], ['(54) 261-555-0003', '+5492615550003'], ['+34 600 123 456', '+34600123456']]) {
  const r = J(await as(G, `select public.com_exc_set_whatsapp($1, $2)::text`, [AN, x])); formatos.push([x, r.whatsapp, r.whatsapp === esperado]); }
const vacio = J(await as(G, `select public.com_exc_set_whatsapp($1, '')::text`, [AN]));
res('SX-06 WhatsApp: solo Administración General y solo para el usuario de Gerencia; valida y normaliza (+, espacios, guiones, 00, sin 9); vacío se permite',
  !waC1.ok && /FORBIDDEN/.test(waC1.err) && !waFR.ok && /NO_ES_GERENCIA/.test(waFR.err) && !waMal.ok && /BAD_WHATSAPP/.test(waMal.err) && !waMal2.ok && formatos.every(f => f[2]) && vacio.whatsapp === null,
  { waC1: waC1.err, waFR: waFR.err, waMal: waMal.err, formatos, vacio });
const sinWa = await pedirExc(C1, rPrev);
res('SX-07 sin número configurado: «El número de WhatsApp de Gerencia aún no ha sido configurado. Contactá a Administración.» y no se crea nada',
  !sinWa.ok && /El número de WhatsApp de Gerencia aún no ha sido configurado\. Contactá a Administración\./.test(sinWa.err) && (await one(`select count(*)::int n from public.com_exceptions`)).n === 0, sinWa.err);
await as(G, `select public.com_exc_set_whatsapp($1, '+54 9 261 555-0101')::text`, [AN]);
const aud = await one(`select count(*)::int n, max(actor_id::text) a from public.audit_log where action = 'COM_GERENCIA_WHATSAPP'`);
res('SX-08 cada cambio del número queda en la auditoría con quién y cuándo', aud.n >= 6 && aud.a === G && (await one(`select whatsapp_updated_by from public.com_exc_settings`)).whatsapp_updated_by === G, aud);
// ---------- elegibilidad ----------
const rPend = await pedir(); const rApr = await pedir(); await decidir(rApr, 'APROBAR'); const rCan = await pedir(); await decidir(rCan, 'DEVOLVER', { amount: 500000, installments: 2, frequency: 'SEMANAL', first_due: dd(7) });
await as(C1, `select public.com_respond($1, $2, false, 'QA retira')::text`, [rCan, (await req(rCan)).version]);
const eleg = []; for (const [k, id] of [['pendiente', rPend], ['aprobada', rApr], ['cancelada', rCan]]) { const r = await pedirExc(C1, id); eleg.push([k, r.ok ? 'OK' : r.err.split(':')[0]]); }
res('SX-09 no se pide excepción de solicitudes pendientes, aprobadas ni retiradas', eleg.every(e => e[1] === 'NO_ELEGIBLE'), eleg);
const ajena = await pedirExc(C2, rPrev), vieja = await pedirExc(C1, rPrev, (await req(rPrev)).version - 1);
const ex1 = await pedirExc(C1, rPrev); const X1 = J(ex1);
const evs1 = await eventos(rPrev), nt = await one(`select title from public.com_notifications where user_id = $1 and request_id = $2`, [AN, rPrev]);
res('SX-10 rechazada: solo su comercial la pide y con la versión vigente; se registra «Excepción solicitada» (canal WhatsApp, sin confirmar envío), aviso a Gerencia y datos reales para el mensaje',
  !ajena.ok && /FORBIDDEN/.test(ajena.err) && !vieja.ok && /CONFLICT/.test(vieja.err) && ex1.ok && X1.repeated === false && X1.whatsapp === '+5492615550101' && X1.request.reason === 'El cliente registra compromisos pendientes (QA)'
  && X1.request.client === CLI[0].razon_social && X1.request.terms.amount === 900000 && evs1.slice(-2).join() === 'RECHAZADA,EXCEPCION_SOLICITADA' && nt && /excepción solicitada/.test(nt.title),
  { ajena: ajena.err, vieja: vieja.err, X1, evs1, nt });
const ex1b = J(await pedirExc(C1, rPrev));
const n1 = (await one(`select count(*)::int n from public.com_exceptions where request_id = $1`, [rPrev])).n, evs1b = await eventos(rPrev);
res('SX-11 reenviar: MISMA excepción y mismo enlace, sin duplicar registros ni eventos', ex1b.exception_id === X1.exception_id && ex1b.repeated === true && n1 === 1 && evs1b.length === evs1.length, { n1 });
await as(G, `select public.com_exc_set_whatsapp($1, '+54 9 261 555-0202')::text`, [AN]);
const ex1c = J(await pedirExc(C1, rPrev));
res('SX-12 con el número cambiado, el mensaje usa SIEMPRE el último guardado (el cambio no toca la facultad de aprobar)', ex1c.whatsapp === '+5492615550202' && ex1c.exception_id === X1.exception_id, ex1c.whatsapp);
// ---------- apertura ----------
const ab = {}; for (const [k, u] of [['gabriela', G], ['franco', FR], ['comercial', C1], ['wilfredo', WI], ['andrea_pendiente', AN]]) ab[k] = J(await abrir(u, X1.exception_id));
res('SX-13 el enlace abierto por cualquier otra persona (otros administradores, el comercial, el aprobador) o por Gerencia antes de activarse: «acceso restringido» SIN datos comerciales',
  Object.values(ab).every(v => v && v.restricted === true && Object.keys(v).length === 1), ab);
await sync(() => q(`update public.profiles set status = 'ACTIVO' where id = $1`, [AN]));   // Andrea acepta la invitación (procedimiento habitual)
const permAct = (await one(`select public.user_has_perm($1, 'com.gerencia_excepcion') v`, [AN])).v;
const efAN = J(await as(AN, `select array_to_json(public.user_effective_permissions($1))::text`, [AN]));
const evAntes = (await eventos(rPrev)).length, o1 = J(await abrir(AN, X1.exception_id)), evDesp = (await eventos(rPrev)).length;
const exAntes = await one(`select status, resolved_by from public.com_exceptions where id = $1`, [X1.exception_id]);
res('SX-14 al activarse, Andrea recibe el permiso con sus permisos de siempre (sin consultas nuevas); abre el enlace y ve la operación; ABRIRLO NO CAMBIA NADA (vista previa segura)',
  permAct && efAN.includes('com.gerencia_excepcion') && o1.request && o1.request.number && o1.exception.vigente === true && o1.exception.origin_status === 'RECHAZADA' && /compromisos pendientes/.test(o1.exception.origin_reason) && evAntes === evDesp && exAntes.status === 'PENDIENTE',
  { o1: o1.exception, evAntes, evDesp });
// ---------- resolución ----------
const rG = await resolver(G, X1.exception_id, 'APROBAR'), rC = await resolver(C1, X1.exception_id, 'APROBAR'), rW = await resolver(WI, X1.exception_id, 'APROBAR'), rMal = await resolver(AN, X1.exception_id, 'TALVEZ');
res('SX-15 otro Administrador General, el comercial o el aprobador NO pueden resolver; decisión inválida rechazada', [rG, rC, rW].every(r => !r.ok && /FORBIDDEN/.test(r.err)) && !rMal.ok && /BAD_DECISION/.test(rMal.err), { rG: rG.err, rC: rC.err, rW: rW.err });
const v0 = (await req(rPrev)).version;
const ap = await resolver(AN, X1.exception_id, 'APROBAR'); const r1 = await req(rPrev), evs = await eventos(rPrev);
const ntC = await one(`select title from public.com_notifications where user_id = $1 and request_id = $2 order by id desc limit 1`, [C1, rPrev]);
res('SX-16 Andrea APRUEBA (sin observación): queda APROBADA por GERENCIA_EXCEPCION a su nombre, versión nueva, condiciones pedidas; se conserva el rechazo original; aviso al comercial',
  ap.ok && J(ap).request_status === 'APROBADA' && r1.status === 'APROBADA' && r1.decided_as === 'GERENCIA_EXCEPCION' && r1.decided_by === AN && r1.version === v0 + 1 && Number(r1.final_terms.amount) === 900000
  && evs.join() === 'ENVIADA,PENDIENTE,RECHAZADA,EXCEPCION_SOLICITADA,APROBADA_EXCEPCION_GERENCIA' && /APROBADA POR EXCEPCIÓN DE GERENCIA/.test(ntC.title),
  { ap: J(ap), evs, decided_as: r1.decided_as });
const dos = J(await resolver(AN, X1.exception_id, 'APROBAR')), contra = await resolver(AN, X1.exception_id, 'RECHAZAR');
res('SX-17 doble toque: la segunda pulsación devuelve el mismo resultado sin registrar dos veces; una decisión contradictoria posterior → CONFLICT',
  dos.repeated === true && (await eventos(rPrev)).length === evs.length && !contra.ok && /CONFLICT/.test(contra.err), { dos, contra: contra.err });
const cuotas = (await one(`select count(*)::int n from public.com_installments where request_id = $1`, [rPrev])).n;
const alerta = J(await as(C1, `select public.com_order_alerts(array[$1], null)::text`, [r1.order_ref]));
const track = J(await as(G, `select public.com_track($1, false, 5, 0)::text`, [r1.number]));
const tr = (Array.isArray(track) ? track : track.items || []).find(x => x.id === rPrev);
res('SX-18 sigue el circuito habitual de una aprobada: Despacho la ve aprobada (sin «CONSULTAR APROBACIÓN», con condiciones), se generan las cuotas; no pide otra aprobación',
  cuotas === 3 && alerta[0] && alerta[0].status === 'APROBADA' && !alerta[0].alert && alerta[0].final_terms && tr && tr.decided_as === 'GERENCIA_EXCEPCION' && tr.exception && tr.exception.status === 'APROBADA',
  { cuotas, alerta: alerta[0], tr: tr && { status: tr.status, as: tr.decided_as, ex: tr.exception && tr.exception.status } });
const otraDec = await decidir(rPrev, 'RECHAZAR');
res('SX-19 una aprobada por excepción no vuelve a decidirse por el circuito ordinario (CONFLICT) ni admite otra excepción', !otraDec.ok && /CONFLICT/.test(otraDec.err) && !(await pedirExc(C1, rPrev)).ok, otraDec.err);
// ---------- devuelta + rechazo de Gerencia ----------
const rDev = await pedir(C1, 1200000); await decidir(rDev, 'DEVOLVER', { amount: 600000, installments: 2, frequency: 'SEMANAL', first_due: dd(7) });
const X2 = J(await pedirExc(C1, rDev)); const o2 = J(await abrir(AN, X2.exception_id));
const rech = J(await resolver(AN, X2.exception_id, 'RECHAZAR', 'Se mantiene la propuesta de Administración (QA)')); const r2 = await req(rDev);
const otra2 = await pedirExc(C1, rDev);
res('SX-20 devuelta: la excepción pide las condiciones ORIGINALES del comercial ($1.200.000, no la propuesta); Andrea RECHAZA con observación: sigue DEVUELTA (sin autorización), queda registrado y no se puede pedir otra para esa versión',
  Number(X2.request.terms.amount) === 1200000 && o2.exception.origin_status === 'DEVUELTA' && rech.status === 'RECHAZADA' && r2.status === 'DEVUELTA' && r2.decided_as === null
  && (await eventos(rDev)).slice(-1)[0] === 'EXCEPCION_RECHAZADA_GERENCIA' && !otra2.ok && /YA_RESUELTA/.test(otra2.err),
  { terms: X2.request.terms.amount, r2: r2.status, otra2: otra2.err });
const nota = await one(`select reason from public.com_request_events where request_id = $1 and kind = 'EXCEPCION_RECHAZADA_GERENCIA'`, [rDev]);
res('SX-21 la observación de Andrea queda en la trazabilidad; la resolución original de Administración NO se sobrescribe', /propuesta de Administración/.test(nota.reason) && (await eventos(rDev)).includes('DEVUELTA_CON_MODIFICACIONES'), nota);
// ---------- solicitud modificada: enlace sin efecto ----------
const rMod = await pedir(); await decidir(rMod, 'DEVOLVER', { amount: 400000, installments: 2, frequency: 'SEMANAL', first_due: dd(7) });
const X3 = J(await pedirExc(C1, rMod));
await as(C1, `select public.com_respond($1, $2, true, 'Acepto la propuesta (QA)')::text`, [rMod, (await req(rMod)).version]);
const o3 = J(await abrir(AN, X3.exception_id)), sinEf = await resolver(AN, X3.exception_id, 'APROBAR'); const r3 = await req(rMod);
res('SX-22 si la devuelta se corrige y reenvía por el circuito habitual, el enlace anterior queda SIN EFECTO: no se puede aprobar y la solicitud sigue su curso normal',
  o3.exception.vigente === false && !sinEf.ok && /SIN_EFECTO/.test(sinEf.err) && r3.status === 'PENDIENTE' && r3.decided_as === null, { vigente: o3.exception.vigente, sinEf: sinEf.err, st: r3.status });
// ---------- concurrencia ----------
const rC2 = await pedir(); await decidir(rC2, 'RECHAZAR'); const X4 = J(await pedirExc(C1, rC2));
let conc = 'SIN_DRIVER';
if (pg) {
  const go = async d => { const c = new pg.Client(PGCFG); await c.connect(); try { await c.query('begin'); await c.query(`select tst.u($1::uuid)`, [AN]); await c.query('set local role authenticated');
    const r = await c.query(`select public.com_exc_resolve($1, $2, null)::text v`, [X4.exception_id, d]); await c.query('commit'); return JSON.parse(r.rows[0].v).status; } catch (e) { try { await c.query('rollback'); } catch { } return 'ERR:' + e.message.split(':')[0]; } finally { await c.end(); } };
  conc = await Promise.all([go('APROBAR'), go('RECHAZAR')]);
}
const exC = await one(`select status from public.com_exceptions where id = $1`, [X4.exception_id]), evC = (await eventos(rC2)).filter(k => /GERENCIA/.test(k)).length;
res('SX-23 dos resoluciones SIMULTÁNEAS y contradictorias: una sola se registra (la otra CONFLICT); un solo evento', conc !== 'SIN_DRIVER' && conc.filter(x => !String(x).startsWith('ERR')).length === 1 && conc.some(x => /CONFLICT/.test(x)) && evC === 1, { conc, exC });
// ---------- sesión revocada / usuario desactivado ----------
const rRev = await pedir(); await decidir(rRev, 'RECHAZAR'); const X5 = J(await pedirExc(C1, rRev));
await sync(() => q(`update public.profiles set sessions_revoked_at = now() + interval '5 minutes' where id = $1`, [AN]));
const revAb = J(await abrir(AN, X5.exception_id)), revRes = await resolver(AN, X5.exception_id, 'APROBAR');
await sync(() => q(`update public.profiles set sessions_revoked_at = now() - interval '1 day' where id = $1`, [AN]));
await sync(() => q(`update public.profiles set status = 'DESHABILITADO' where id = $1`, [AN]));
const desAb = J(await abrir(AN, X5.exception_id)), desRes = await resolver(AN, X5.exception_id, 'APROBAR');
await sync(() => q(`update public.profiles set status = 'ACTIVO' where id = $1`, [AN]));
const okRes = J(await resolver(AN, X5.exception_id, 'APROBAR'));
res('SX-24 con la sesión revocada (celular perdido) o el usuario desactivado, el enlace no muestra datos ni permite resolver; al reactivar e ingresar de nuevo, funciona',
  revAb.restricted && !revRes.ok && /FORBIDDEN/.test(revRes.err) && desAb.restricted && !desRes.ok && okRes.status === 'APROBADA', { revRes: revRes.err, desRes: desRes.err });
// ---------- autoaprobación ----------
await q(`insert into public.com_user_assignments(user_id, channel, branch) values ($1, 'SUCURSAL', 'MONTECASEROS') on conflict (user_id) do nothing`, [AN]);
await q(`insert into public.user_permission_overrides(user_id, permission_code, granted, reason) values ($1, 'com.request', true, 'QA: caso hipotético de autoaprobación') on conflict do nothing`, [AN]);
const rAN = await pedir(AN); await decidir(rAN, 'RECHAZAR'); const X6 = J(await pedirExc(AN, rAN)); const self = await resolver(AN, X6.exception_id, 'APROBAR');
res('SX-25 nadie se autoaprueba: ni siquiera Gerencia sobre una solicitud propia', X6.exception_id && !self.ok && /propia solicitud/.test(self.err), self.err);
// ---------- inalterabilidad y acceso directo ----------
let upd = null, del = null; try { await q(`update public.com_exceptions set status = 'RECHAZADA' where id = $1`, [X1.exception_id]); upd = 'OK'; } catch (e) { upd = e.message; }
try { await q(`delete from public.com_exceptions where id = $1`, [X1.exception_id]); del = 'OK'; } catch (e) { del = e.message; }
const dir1 = await as(G, `select count(*) from public.com_exceptions`), dir2 = await as(C1, `select count(*) from public.com_exc_settings`), dir3 = await as(G, `update public.com_exc_settings set gerencia_user_id = $1`, [G]);
res('SX-26 excepciones inalterables (ni la base las cambia ni borra); las tablas no se leen ni se escriben directo (solo por las funciones); el UUID de Gerencia no se cambia desde la app',
  /COM_EXC_INMUTABLE/.test(upd) && /COM_EXC_INMUTABLE/.test(del) && !dir1.ok && !dir2.ok && !dir3.ok && (await one(`select gerencia_user_id from public.com_exc_settings`)).gerencia_user_id === AN, { upd, del, dir1: dir1.err, dir3: dir3.err });
// ---------- reglas financieras ----------
const s0 = await one(`select md5(to_jsonb(s)::text) h from public.com_settings s`);
const term = await req(rPrev);
res('SX-27 la excepción solo autoriza la decisión comercial: las condiciones aprobadas son EXACTAMENTE las pedidas (no cambia cuotas, importes ni reglas) y la configuración financiera no se toca',
  JSON.stringify(term.final_terms) === JSON.stringify(term.original_terms) && s0.h === (await one(`select md5(to_jsonb(s)::text) h from public.com_settings s`)).h, { final: term.final_terms.amount });
const misC1 = J(await as(C1, `select public.com_list('MIS', null, 50, 0)::text`)); const conEx = misC1.filter(x => x.exception);
res('SX-28 Comercial ve el estado de cada excepción en SU lista (una sola consulta, sin pedidos por solicitud)', conEx.length >= 5 && conEx.every(x => ['PENDIENTE', 'APROBADA', 'RECHAZADA'].includes(x.exception.status)), conEx.map(x => [x.number, x.status, x.exception.status]));
// ---------- reaplicar y revertir ----------
const c0 = await one(`select (select count(*) from public.com_exceptions)::int e, (select count(*) from public.com_request_events)::int v`);
await q(readFileSync(MIG, 'utf8')); const c1 = await one(`select (select count(*) from public.com_exceptions)::int e, (select count(*) from public.com_request_events)::int v`);
const dPatched = await one(`select (length(d) - length(replace(d, '_com_exc_view(q)', ''))) / length('_com_exc_view(q)') n from (select pg_get_functiondef('public._com_view(public.com_requests,boolean)'::regprocedure) d) x`);
res('SX-29 volver a aplicar la migración no cambia nada (idempotente)', JSON.stringify(c0) === JSON.stringify(c1) && dPatched.n === 1 && (await one(`select gerencia_user_id from public.com_exc_settings`)).gerencia_user_id === AN, { c0, c1, dPatched });
await q(readFileSync(REV, 'utf8'));
const despues = { view: await md5('public._com_view(public.com_requests,boolean)') };
const fns = (await one(`select count(*)::int n from pg_proc where proname like 'com_exc_%' or proname like '\\_com_exc\\_%' and proname <> '_com_exc_guard'`)).n;
const cons = await one(`select (select count(*) from public.com_exceptions)::int e, (select status from public.com_requests where id = $1) s, (select count(*) from public.user_permission_overrides where permission_code = 'com.gerencia_excepcion')::int p`, [rPrev]);
res('SX-30 reversión: restaura EXACTAMENTE _com_view, quita las funciones y el permiso individual; CONSERVA excepciones, historial y la aprobación ya otorgada', despues.view === antes.view && fns === 0 && cons.e >= 6 && cons.s === 'APROBADA' && cons.p === 0, { antes, despues, fns, cons });
await q(readFileSync(MIG, 'utf8'));
const re = J(await abrir(AN, X1.exception_id)), reP = (await one(`select public.user_has_perm($1, 'com.gerencia_excepcion') v`, [AN])).v;
res('SX-31 reinstalar: vuelve con los datos conservados y el permiso de Gerencia vuelve SOLO al UUID configurado', re.exception && re.exception.status === 'APROBADA' && reP === true && (await one(`select count(*)::int n from public.user_permission_overrides where permission_code = 'com.gerencia_excepcion'`)).n === 1, { re: re.exception && re.exception.status, reP });

const ok = R.filter(r => r[1] === 'PASS').length;
console.log('TOTAL', ok, 'PASS /', R.length - ok, 'FAIL');
mkdirSync('QA/results', { recursive: true });
writeFileSync('QA/results/excepcion_servidor.json', JSON.stringify({ fecha: new Date().toISOString(), total: R.length, pass: ok, pruebas: R }, null, 1));
await B.fin(); process.exit(ok === R.length ? 0 : 1);
