// SOLO PRUEBAS LOCALES · DEVOLUCIONES (BETA) 20261218000200 sobre la base de Work + la cadena de producción (QA/un_clic/base.mjs).
// Usuarios, clientes, pedidos y correos FICTICIOS (qa.invalid / ejemplo-qa). Sin producción, sin envíos reales.
// Uso: node QA/devoluciones/prueba_servidor.mjs
import { base } from '../un_clic/base.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const MIG = 'propuestas/devoluciones/20261218000200_devoluciones_beta.sql', REV = 'propuestas/devoluciones/REVERSION_DEVOLUCIONES_BETA.sql';
const B = await base({ dir: '/tmp/okd-dev', port: 55447 });
const falla = async e => { console.error('ERROR:', e && e.stack || e); try { await B.fin(); } catch { } process.exit(2); };
process.on('unhandledRejection', falla); process.on('uncaughtException', falla);
const q = async (s, a = []) => (await B.c.query(s, a)).rows;
const one = async (s, a = []) => (await q(s, a))[0];
const R = []; const res = (n, ok, d) => { R.push([n, ok ? 'PASS' : 'FAIL', JSON.stringify(d === undefined ? null : d).slice(0, 700)]); console.log('..', n, '|', ok ? 'PASS' : 'FAIL', '|', R.at(-1)[2].slice(0, 260)); };
async function as(u, sql, args = []) {
  await q('begin'); try { await q(`select tst.u($1::uuid)`, [u]); await q('set local role authenticated'); const r = await q(sql, args); await q(dry ? 'rollback' : 'commit'); const v = r[0] && Object.values(r[0])[0]; return { ok: true, v: typeof v === 'string' && /^[\[{]/.test(v) ? JSON.parse(v) : v }; }
  catch (e) { await q('rollback'); return { ok: false, err: e.message }; } }
const err = (r, re) => !r.ok && re.test(r.err);

// ---------- usuarios ficticios ----------
const U = { A: 'd0000000-0000-0000-0000-00000000000a', A2: 'd0000000-0000-0000-0000-00000000000b', AX: 'd0000000-0000-0000-0000-00000000000c', T: 'd0000000-0000-0000-0000-000000000001',
  T2: 'd0000000-0000-0000-0000-000000000002', OP: 'd0000000-0000-0000-0000-000000000003', SUP: 'd0000000-0000-0000-0000-000000000004', M: 'd0000000-0000-0000-0000-000000000005',
  SL: 'd0000000-0000-0000-0000-000000000006', COM: 'd0000000-0000-0000-0000-000000000007' };
const PERF = [[U.A, 'Admin Uno QA', 'admin1@qa.invalid', 'ADMIN', 'ACTIVO'], [U.A2, 'Admin Dos QA', 'admin2@ejemplo-qa.com', 'ADMIN', 'ACTIVO'], [U.AX, 'Admin Baja QA', 'adminbaja@ejemplo-qa.com', 'ADMIN', 'DESHABILITADO'],
  [U.T, 'Transportista QA', 'transp@qa.invalid', 'TRANSPORTISTA', 'ACTIVO'], [U.T2, 'Transportista Dos QA', 'transp2@qa.invalid', 'TRANSPORTISTA_INTERNO', 'ACTIVO'],
  [U.OP, 'Operario QA', 'operario@qa.invalid', 'OPERARIO_DEPOSITO', 'ACTIVO'], [U.SUP, 'Superior QA', 'superior@qa.invalid', 'SUPERVISOR_DESPACHO', 'ACTIVO'],
  [U.SL, 'Solo Lectura QA', 'lectura@qa.invalid', 'SOLO_LECTURA', 'ACTIVO'], [U.COM, 'Comercial QA', 'comercial@qa.invalid', 'COMERCIAL', 'ACTIVO']];
await q(`set session_replication_role = replica`);
for (const [id, , mail] of [...PERF, [U.M, '', 'montecaseros@qa.invalid']]) await q(`insert into auth.users(id, email) values ($1, $2) on conflict do nothing`, [id, mail]);
for (const p of PERF) await q(`insert into public.profiles(id, full_name, email, role, status) values ($1, $2, $3, $4, $5) on conflict (id) do nothing`, p);
// hoja EN CURSO del transportista con 3 paradas (pedidos ficticios)
const RT = (await one(`insert into public.routes(id, number, status, sheet_key, carrier_id, version, published_at, created_at, operational_status, responsable_id, started_at)
  values (gen_random_uuid(), 'QA-DEV-1', 'PUBLICADA', 'HOJA-QA-DEV-1', 'VASCA', 1, now(), now(), 'EN_CURSO', $1, now()) returning id`, [U.T])).id;
const stop = async (seq, cli, orders, email) => (await one(`insert into public.route_stops(route_id, seq, client_name, client_key, zone, order_numbers, merchandise_amount, shipping_fee, customer_email, bultos)
  values ($1, $2, $3, $4, 'CENTRO', $5, 1000, 0, $6, 3) returning id`, [RT, seq, cli, '3000000' + seq, orders, email])).id;
const S1 = await stop(1, 'CLIENTE DEV UNO QA', ['00090001'], null), S2 = await stop(2, 'CLIENTE DEV DOS QA', ['00090002'], 'compras@ejemplo-qa.com'), S3 = await stop(3, 'CLIENTE DEV TRES QA', ['00090003'], 'cli3@qa.invalid'), S4 = await stop(4, 'CLIENTE SIN DETALLE QA', ['00099999'], null),
  S5 = await stop(5, 'CLIENTE DEV UNO QA', ['00090001', '00099998'], null), S6 = await stop(6, 'CLIENTE DEV DOS QA', ['00090002', '00099997'], null);
await q(`set session_replication_role = origin`);
const PNG = readFileSync('public/icons/icon-192.png').toString('base64');
const firmaC = { name: 'Laura Cliente QA', doc: '28000111', png_b64: PNG }, firmaT = { png_b64: PNG };

// padrón de correos que ya usa OK Despacho (entregas): CLIENTE DEV UNO QA tiene correo registrado por nombre; los demás no
await q(`insert into public.client_email_aliases(key_type, key_value, email) values ('NOMBRE', public._okd_norm_name('CLIENTE DEV UNO QA'), 'padron-uno@ejemplo-qa.com'), ('NOMBRE', public._okd_norm_name('CLIENTE SOLO INFORME QA'), 'padron-falla@ejemplo-qa.com')`);
// ---------- 1 · la migración y la beta apagada ----------
// _okd_mail_pending EXACTA de la optimización 11 (instalada en producción): la migración la amplía y la reversión la restaura
const OPT = readFileSync('propuestas/optimizacion/11_optimizacion_supabase_free.sql', 'utf8').match(/create or replace function public\._okd_mail_pending[\s\S]*?\nend \$\$;/)[0];
await q(OPT); const md5Antes = (await one(`select md5(pg_get_functiondef('public._okd_mail_pending(text)'::regprocedure)) m`)).m;
await q(readFileSync(MIG, 'utf8'));
await q(`select set_config('okd.sync', 'on', false)`); await q(`insert into public.profiles(id, full_name, email, role, status) values ($1, 'Montecaseros QA', 'montecaseros@qa.invalid', 'DEVOLUCIONES_MONTECASEROS', 'ACTIVO')`, [U.M]); await q(`select set_config('okd.sync', '', false)`);
res('01 rol nuevo DEVOLUCIONES_MONTECASEROS asignable y con dev.control', (await one(`select public.user_has_perm($1, 'dev.control') a, public.user_has_perm($1, 'dev.receive') b`, [U.M])).a === true, await one(`select role from public.profiles where id = $1`, [U.M]));
let r = await as(U.T, `select public.dev_config()::text`);
res('02 beta APAGADA por defecto', r.ok && r.v.enabled === false && r.v.can.register === true && r.v.can.manage === false, r.v);
r = await as(U.T, `select public.dev_register($1::jsonb)::text`, [JSON.stringify({ kind: 'FALLA', op_id: 'x0', client: 'X' })]);
res('03 beta apagada: el transportista no puede registrar (DEV_DISABLED)', err(r, /DEV_DISABLED/), r);
r = await as(U.OP, `select public.dev_import_lines(gen_random_uuid(), 'x.xlsx', '[]'::jsonb)::text`);
res('04 beta apagada: el informe no se guarda (skipped)', r.ok && r.v.skipped === 'DEV_DISABLED', r);
r = await as(U.A, `select public.dev_list('TODAS', 10)::text`); res('05 beta apagada: nadie ve listados', err(r, /DEV_DISABLED/), r);
r = await as(U.T, `select public.dev_set_enabled(true)::text`); res('06 solo Administración (dev.manage) enciende la beta', err(r, /FORBIDDEN/), r);
r = await as(U.SUP, `select public.dev_set_enabled(true)::text`); res('07 Superior Despacho tampoco la enciende', err(r, /FORBIDDEN/), r);
r = await as(U.A, `select public.dev_set_enabled(true)::text`); res('08 Admin General enciende la beta y queda auditado', r.ok && r.v.enabled === true && (await one(`select count(*)::int n from public.audit_log where action = 'DEV_BETA_ON'`)).n === 1, r.v && r.v.enabled);

// ---------- 2 · datos precargados desde el informe de pedidos ----------
const IMP = 'aaaaaaaa-0000-0000-0000-000000000001';
const ORD = [
  { id: '00090001', client: 'CLIENTE DEV UNO QA', lines: [{ code: 'Envio', description: ': RETIRO SUCURSAL', quantity: '1' }, { code: 'QA-FUN-01', description: 'FUNDA QA IPHONE', quantity: '30' }, { code: 'QA-TEM-02', description: 'TEMPLADO QA A54', quantity: '50' }, { code: 'Descuento', description: 'Reglas comerciales', quantity: '1' }] },
  { id: '00090002', client: 'CLIENTE DEV DOS QA', lines: [{ code: 'QA-CAR-03', description: 'CARGADOR QA 20W', quantity: '20' }, { code: 'QA-CAB-04', description: 'CABLE QA USB-C', quantity: '40' }, { code: 'QA-X', description: 'SIN CANTIDAD', quantity: '' }] },
  { id: '00090003', client: 'CLIENTE DEV TRES QA', lines: [{ code: 'QA-AUR-05', description: 'AURICULAR QA BT', quantity: '10' }] },
  { id: '00090009', client: 'CLIENTE SOLO INFORME QA', lines: [{ code: 'QA-PB-06', description: 'POWER BANK QA', quantity: '2,5' }] }];
r = await as(U.T, `select public.dev_import_lines($1::uuid, 'informe_pedidos_qa.xlsx', $2::jsonb)::text`, [IMP, JSON.stringify(ORD)]);
res('09 el transportista no puede cargar el informe', err(r, /FORBIDDEN/), r);
r = await as(U.OP, `select public.dev_import_lines($1::uuid, 'informe_pedidos_qa.xlsx', $2::jsonb)::text`, [IMP, JSON.stringify(ORD)]);
const L1 = await q(`select order_key, code, qty::float8 qty from public.dev_order_lines order by order_key, n`);
res('10 Operario carga el informe: renglones por pedido, sin «Envío», «Descuento» ni cantidades vacías', r.ok && r.v.orders === 4 && r.v.lines === 6 && L1.length === 6 && !L1.some(l => /ENVIO|DESCUENTO|QA-X/.test(l.code)) && L1.find(l => l.code === 'QA-PB-06').qty === 2.5, { r: r.v, L1 });
res('11 catálogo de productos generado desde el informe', (await one(`select count(*)::int n from public.dev_products`)).n === 6, await q(`select code from public.dev_products order by 1`));
r = await as(U.OP, `select public.dev_import_lines($1::uuid, 'informe_pedidos_qa.xlsx', $2::jsonb)::text`, [IMP, JSON.stringify([{ id: '90003', client: 'CLIENTE DEV TRES QA', lines: [{ code: 'QA-AUR-05', description: 'AURICULAR QA BT', quantity: '12' }] }])]);
res('12 recargar un pedido reemplaza sus renglones (sin duplicar, número sin ceros)', (await q(`select qty::float8 q from public.dev_order_lines where order_key = '90003'`)).map(x => x.q).join() === '12', await q(`select * from public.dev_order_lines where order_key = '90003'`));
r = await as(U.T, `select public.dev_catalog()::text`);
res('13 el transportista descarga catálogo y clientes para usar sin conexión', r.ok && r.v.products.length === 6 && JSON.stringify(r.v.clients.find(c => c[0] === 'CLIENTE SOLO INFORME QA')) === JSON.stringify(['CLIENTE SOLO INFORME QA', 'padron-falla@ejemplo-qa.com']) && r.v.clients.find(c => c[0] === 'CLIENTE DEV TRES QA')[1] === null, r.ok ? [r.v.products.length, r.v.clients] : r);
r = await as(U.COM, `select public.dev_catalog()::text`); res('14 Comercial no accede al catálogo', err(r, /FORBIDDEN/), r);
r = await as(U.T, `select public.dev_stop_lines($1)::text`, [S1]);
res('15 el transportista ve el detalle del pedido de SU parada y el correo del padrón (cliente CON correo registrado)', r.ok && r.v.lines.length === 2 && r.v.lines[0].code === 'QA-FUN-01' && r.v.email === 'padron-uno@ejemplo-qa.com' && r.v.orders[0].detail === true, r.v);
r = await as(U.T, `select public.dev_stop_lines($1)::text`, [S4]); res('15b cliente SIN correo registrado: no se sugiere ninguno (hay que ingresarlo)', r.ok && r.v.email === null && r.v.orders[0].detail === false, r.v);
r = await as(U.T, `select public.dev_stop_lines($1)::text`, [S5]); res('15c parada con 2 pedidos: el detalle se informa POR PEDIDO (90001 sí, 99998 no)', r.ok && JSON.stringify(r.v.orders) === JSON.stringify([{ order: '00090001', detail: true }, { order: '00099998', detail: false }]), r.v.orders);
r = await as(U.T2, `select public.dev_stop_lines($1)::text`, [S1]); res('16 otro transportista NO ve el pedido de una hoja ajena', !r.ok, r);

// ---------- 3 · NO ENTREGADO (pedido completo) ----------
var dry = false;
async function optionalCase(payload, label) {
  dry = true;
  try { const check = await reg(U.T, payload); res(label, check.ok, check); }
  finally { dry = false; }
}
const reg = (u, p) => as(u, `select public.dev_register($1::jsonb)::text`, [JSON.stringify(p)]);
const NE = { kind: 'NO_ENTREGADO', op_id: 'op-ne-1', stop_id: S1, motivo: 'Cliente ausente', bultos: 3, completo: true, firma_transportista: firmaT, location: { lat: -32.89, lon: -68.84, accuracy: 12 } };
r = await reg(U.T, NE); res('17 sin resultado de la parada no se registra (OUTCOME_MISMATCH)', err(r, /OUTCOME_MISMATCH/), r);
await q(`set session_replication_role = replica`); await q(`update public.route_stops set outcome = 'NO_ENTREGADO', outcome_reason = 'Cliente ausente', outcome_at = now() where id in ($1, $2, $3)`, [S1, S4, S5]);
await q(`update public.route_stops set outcome = 'ENTREGA_PARCIAL', outcome_at = now() where id in ($1, $2, $3)`, [S2, S3, S6]); await q(`set session_replication_role = origin`);
r = await reg(U.T, { ...NE, completo: false }); res('18 si no vuelve completo, el servidor lo rechaza (es entrega parcial)', err(r, /NOT_COMPLETE/), r);
r = await reg(U.T, { ...NE, firma_transportista: null }); res('19 sin firma del transportista no se registra y no queda nada a medias', err(r, /SIGNATURE_REQUIRED/) && (await one(`select count(*)::int n from public.dev_cases`)).n === 0, r);
r = await reg(U.T, { ...NE, firma_transportista: { png_b64: Buffer.from('no es png').toString('base64') } }); res('20 firma que no es PNG → rechazada', err(r, /BAD_SIGNATURE/), r);
r = await reg(U.T2, NE); res('21 otro transportista no registra sobre una hoja ajena', !r.ok, r);
r = await reg(U.T, NE);
const C1 = r.ok && await one(`select * from public.dev_cases where id = $1`, [r.v.id]);
const it1 = C1 && await q(`select code, qty::float8 qty from public.dev_case_items where case_id = $1 order by n`, [C1.id]);
res('22 NO ENTREGADO registrado: destino Depósito, detalle del pedido tomado del informe, bultos y motivo', !!C1 && C1.destino === 'DEPOSITO' && C1.status === 'EN_CAMINO' && C1.bultos === 3 && C1.motivo === 'Cliente ausente' && it1.length === 2 && it1[1].qty === 50 && /^DEV-\d{6}$/.test(C1.number), { C1, it1 });
const s1 = C1 && await q(`select role, signer_name, sha256, location from public.dev_signatures where case_id = $1`, [C1.id]);
res('23 firma del transportista con nombre, huella SHA-256 y ubicación', s1.length === 1 && s1[0].role === 'TRANSPORTISTA' && s1[0].signer_name === 'Transportista QA' && /^[0-9a-f]{64}$/.test(s1[0].sha256) && s1[0].location.lat === -32.89, s1);
const nt = await q(`select user_id from public.notifications where type = 'DEVOLUCION' order by 1`);
const DEP = (await q(`select id from public.profiles where status = 'ACTIVO' and role in ('OPERARIO_DEPOSITO', 'SUPERVISOR_DESPACHO') order by 1`)).map(x => x.id);
res('24 aviso a TODO Depósito / Despacho activo (Operario y Superior), no a Montecaseros, Admin ni transportista', nt.map(x => x.user_id).join() === DEP.join() && DEP.includes(U.OP) && DEP.includes(U.SUP) && !nt.some(x => [U.M, U.A, U.T].includes(x.user_id)), nt);
r = await reg(U.T, NE); res('25 reintento con el mismo op_id (sin conexión): no duplica', r.ok && r.v.repeated === true && (await one(`select count(*)::int n from public.dev_cases where stop_id = $1`, [S1])).n === 1, r);
r = await reg(U.T, { ...NE, op_id: 'op-ne-2' }); res('26 otra carga para la misma parada → ALREADY_REGISTERED', err(r, /ALREADY_REGISTERED/), r);
// pedido SIN detalle en el informe: el transportista ingresa a mano la mercadería que vuelve
const NE4 = { kind: 'NO_ENTREGADO', op_id: 'op-ne-4', stop_id: S4, bultos: 2, completo: true, firma_transportista: firmaT };
await optionalCase(NE4, '26b sin detalle, carga opcional');
r = await reg(U.T, { ...NE4, items: [{ code: 'ZZ-NUEVO', qty: 3 }] }); res('26c código fuera del catálogo sin descripción → DESCRIPCION_REQUIRED', err(r, /DESCRIPCION_REQUIRED/), r);
r = await reg(U.T, { ...NE4, items: [{ code: 'qa-fun-01', qty: 4 }, { code: 'ZZ-NUEVO', qty: 3, description: 'Soporte QA escrito a mano' }, { code: '', qty: 1, description: 'Caja sin rótulo' }] });
const C4 = r.ok && await one(`select * from public.dev_cases where id = $1`, [r.v.id]);
const it4 = C4 && await q(`select code, description, qty::float8 qty, manual from public.dev_case_items where case_id = $1 order by n`, [C4.id]);
res('26d pedido sin detalle cargado a mano: catálogo + escritos (marcados «a mano»), sin_detalle y destino Depósito', !!C4 && C4.sin_detalle === true && C4.destino === 'DEPOSITO' &&
  JSON.stringify(it4.map(i => [i.code, i.qty, i.manual])) === JSON.stringify([['QA-FUN-01', 4, false], ['ZZ-NUEVO', 3, true], ['S/C', 1, true]]) && it4[0].description === 'FUNDA QA IPHONE', it4);
// parada con VARIOS pedidos y detalle incompleto
const NE5 = { kind: 'NO_ENTREGADO', op_id: 'op-ne-5', stop_id: S5, bultos: 4, completo: true, firma_transportista: firmaT };
await optionalCase(NE5, '26e agrupado sin carga adicional');
r = await reg(U.T, { ...NE5, items: [{ code: 'ZZ-A', qty: 1, description: 'Algo' }] }); res('26f en una parada con varios pedidos hay que indicar a qué pedido pertenece cada producto', err(r, /ORDER_REQUIRED/), r);
r = await reg(U.T, { ...NE5, items: [{ order: '00099998', code: '', qty: 2, description: 'Caja sin rótulo' }, { order: '00099998', code: '', qty: 1, description: 'caja SIN rótulo' }] }); res('26g productos duplicados en el mismo pedido → DUPLICATED_ITEM', err(r, /DUPLICATED_ITEM/), r);
r = await reg(U.T, { ...NE5, items: [{ order: '00099998', code: 'qa-tem-02', qty: 3 }, { order: '00099998', code: '', qty: 2, description: 'Caja sin rótulo' }, { order: '00090001', code: 'QA-FUN-01', qty: 1 }] });
const C5 = r.ok && await one(`select * from public.dev_cases where id = $1`, [r.v.id]);
const it5 = C5 && await q(`select order_no, code, qty::float8 qty, manual from public.dev_case_items where case_id = $1 order by n`, [C5.id]);
res('26h varios pedidos: 90001 recupera su detalle, 99998 con lo cargado a mano; cada producto con su pedido', !!C5 && JSON.stringify(C5.sin_detalle_orders) === JSON.stringify(['99998']) &&
  JSON.stringify(it5.map(i => [i.order_no, i.code, i.qty, i.manual])) === JSON.stringify([['00090001', 'QA-FUN-01', 30, false], ['00090001', 'QA-TEM-02', 50, false], ['00099998', 'QA-TEM-02', 3, false], ['00099998', 'S/C', 2, true]]), it5);
res('26i lo que informó el transportista de un pedido CON detalle queda en la trazabilidad, sin duplicar el informe', (await one(`select count(*)::int n from public.dev_events where case_id = $1 and kind = 'INFORMADO_TRANSPORTISTA'`, [C5.id])).n === 1, null);
r = await as(U.T, `select public.dev_list('MIAS', 20)::text`); res('27 el transportista ve sus devoluciones', r.ok && r.v.length === 3 && r.v.every(x => x.items.length >= 2) && r.v[0].correos === null, r.ok && r.v.length);
r = await as(U.M, `select public.dev_list('DEPOSITO', 20)::text`); res('28 Montecaseros no ve la bandeja del depósito', err(r, /FORBIDDEN/), r);
r = await as(U.OP, `select public.dev_list('DEPOSITO', 20)::text`); const V1 = r.ok && r.v.find(x => x.id === C1.id), V4 = r.ok && r.v.find(x => x.id === C4.id);
res('29 Operario ve el pedido a recibir con productos y cantidades (también los cargados a mano)', V1 && V1.orders[0] === '00090001' && V1.items.map(i => i.code + ':' + i.qty).join() === 'QA-FUN-01:30,QA-TEM-02:50' && V4 && V4.sin_detalle && V4.items.filter(i => i.manual).length === 2, r.ok && [V1.items, V4.items]);
for (const u of [U.SL, U.COM]) { r = await as(u, `select public.dev_list('DEPOSITO', 20)::text`); res('30 ' + (u === U.SL ? 'Solo lectura' : 'Comercial') + ' no ve devoluciones', err(r, /FORBIDDEN/), r); }
r = await as(U.OP, `select count(*) from public.dev_cases`); res('31 las tablas no se leen directo (solo por funciones)', err(r, /permission denied/), r);

// ---------- 4 · recepción en depósito ----------
const recv = (u, v, p) => as(u, `select public.dev_receive($1, $2, $3::jsonb)::text`, [C1.id, v, JSON.stringify(p)]);
const RP = { op_id: 'op-rec-1', items: [{ n: 1, rec: 30 }, { n: 2, rec: 48 }], bultos: 3, ok: true, obs: '', firma: { png_b64: PNG } };
r = await recv(U.M, 1, RP); res('32 Montecaseros no recibe en depósito', err(r, /FORBIDDEN/), r);
r = await recv(U.OP, 7, RP); res('33 versión vieja → VERSION_CONFLICT', err(r, /VERSION_CONFLICT/), r);
r = await recv(U.OP, 1, RP); res('34 con diferencias la observación es obligatoria', err(r, /OBS_REQUIRED/), r);
r = await recv(U.OP, 1, { ...RP, items: [{ n: 1, rec: 30 }] }); res('35 falta la cantidad recibida de un producto → rechazado', err(r, /REC_REQUIRED/), r);
r = await recv(U.OP, 1, { ...RP, obs: 'Faltan 2 templados', firma: null }); res('36 sin firma del operario no se cierra', err(r, /SIGNATURE_REQUIRED/) && (await one(`select status from public.dev_cases where id = $1`, [C1.id])).status === 'EN_CAMINO', r);
r = await recv(U.OP, 1, { ...RP, obs: 'Faltan 2 templados' });
const C1b = await one(`select * from public.dev_cases where id = $1`, [C1.id]);
const mj = await q(`select kind, recipient, status, payload from public.dev_email_jobs where case_id = $1 order by recipient`, [C1.id]);
res('37 recibido con diferencias: estado, firma del operario y diferencia registrada', r.ok && C1b.status === 'RECIBIDO_DIF' && C1b.rec_bultos === 3 && r.v.diferencias.length === 1 && r.v.diferencias[0][3] === -2, r.v);
const ADM = (await q(`select lower(email) e from public.profiles where role = 'ADMIN' and status = 'ACTIVO' and coalesce(email, '') <> '' order by 1`)).map(x => x.e);
res('38 correo de diferencias a TODOS los Admin generales ACTIVOS (no al deshabilitado)', mj.length === ADM.length && mj.every(j => j.kind === 'DIFERENCIA') && mj.map(j => j.recipient).join() === ADM.join() && !ADM.includes('adminbaja@ejemplo-qa.com') && ADM.includes('admin2@ejemplo-qa.com'), mj.map(j => [j.recipient, j.status]));
const jA = mj.find(j => j.recipient === 'admin1@qa.invalid'), jB = mj.find(j => j.recipient === 'admin2@ejemplo-qa.com');
res('39 dirección .invalid → SKIPPED (no se envía); válida → QUEUED', jA.status === 'SKIPPED' && jB.status === 'QUEUED' && jB.payload.diff[0][0].startsWith('QA-TEM-02'), mj.map(j => j.status));
res('40 el correo no lleva DNI, firma ni ubicación', !JSON.stringify(jB.payload).match(/png|28000111|lat|sha256/), Object.keys(jB.payload));
r = await recv(U.OP, 2, { ...RP, op_id: 'op-rec-2', obs: 'otra' }); res('41 una vez recibido no se puede volver a recibir', err(r, /ALREADY_CLOSED/), r);
r = await recv(U.OP, 1, { ...RP, obs: 'Faltan 2 templados' }); res('42 reintento con el mismo op_id → no duplica', r.ok && r.v.repeated === true && (await one(`select count(*)::int n from public.dev_signatures where case_id = $1`, [C1.id])).n === 2, r);

// ---------- 5 · ENTREGA PARCIAL ----------
const PA = { kind: 'PARCIAL', op_id: 'op-pa-1', stop_id: S2, email: 'compras@ejemplo-qa.com', items: [{ code: 'QA-CAR-03', qty: 5, motivo: 'Falla de fábrica' }, { code: 'qa-pb-06', qty: 1, motivo: 'El cliente no lo pidió' }], firma_cliente: firmaC, firma_transportista: firmaT };
r = await reg(U.T, { ...PA, items: [{ code: 'NO-EXISTE', qty: 1, motivo: 'Otro' }] }); res('43 código que no está en el catálogo precargado → BAD_CODE', err(r, /BAD_CODE/), r);
r = await reg(U.T, { ...PA, items: [{ code: 'QA-CAR-03', qty: 5, motivo: '' }] }); res('44 motivo obligatorio por producto', err(r, /MOTIVO_REQUIRED/), r);
await optionalCase({...PA,items:[]}, '45 parcial sin productos');
r = await reg(U.T, { ...PA, firma_cliente: null }); res('46 sin firma del cliente no se registra', err(r, /SIGNATURE_REQUIRED/), r);
r = await reg(U.T, { ...PA, firma_cliente: { ...firmaC, name: '' } }); res('47 sin nombre de quien firma por el cliente no se registra', err(r, /SIGNER_REQUIRED/), r);
r = await reg(U.T, { ...PA, email: 'no-es-correo' }); res('48 correo del cliente inválido → BAD_EMAIL', err(r, /BAD_EMAIL/), r);
r = await reg(U.T, { ...PA, email: null }); res('48b PARCIAL: el servidor NO deja omitir el correo del cliente (aunque la parada tenga uno)', err(r, /EMAIL_REQUIRED/), r);
r = await reg(U.T, { ...PA, email: '   ' }); res('48c correo en blanco → EMAIL_REQUIRED', err(r, /EMAIL_REQUIRED/), r);
// copia oculta: solo Administradores generales
r = await as(U.SUP, `select public.dev_bcc_save(null, 'control@ejemplo-qa.com', true)::text`); res('48d Superior Despacho no administra la copia oculta', err(r, /FORBIDDEN/), r);
r = await as(U.A, `select public.dev_bcc_save(null, 'no-valido', true)::text`); res('48e copia oculta: correo inválido rechazado', err(r, /BAD_EMAIL/), r);
for (const [m, on] of [['control@ejemplo-qa.com', true], ['auditoria@ejemplo-qa.com', true], ['pausado@ejemplo-qa.com', false]]) r = await as(U.A, `select public.dev_bcc_save(null, $1, $2)::text`, [m, on]);
r = await as(U.A, `select public.dev_bcc_save(null, 'CONTROL@ejemplo-qa.com', true)::text`); res('48f copia oculta: no admite duplicados', err(r, /DUPLICATE/), r);
const B1 = (await as(U.A, `select public.dev_config()::text`)).v.bcc; const bAud = B1.find(b => b.email === 'auditoria@ejemplo-qa.com');
r = await as(U.A, `select public.dev_bcc_save($1, 'auditoria2@ejemplo-qa.com', true)::text`, [bAud.id]); const B2 = r.v.bcc;
res('48g Admin agrega, edita y deshabilita destinatarios de copia oculta', B2.length === 3 && B2.some(b => b.email === 'auditoria2@ejemplo-qa.com') && B2.find(b => b.email === 'pausado@ejemplo-qa.com').enabled === false, B2);
r = await as(U.T, `select public.dev_config()::text`); res('48h el transportista no ve la lista de copia oculta', r.ok && r.v.bcc === null, r.ok && r.v.bcc);
const padronAntes = (await one(`select count(*)::int n from public.client_emails`)).n + (await one(`select count(*)::int n from public.client_email_aliases`)).n;
r = await reg(U.T, PA);
const C2 = r.ok && await one(`select * from public.dev_cases where id = $1`, [r.v.id]);
const it2 = C2 && await q(`select code, qty::float8 qty, motivo, extra from public.dev_case_items where case_id = $1 order by n`, [C2.id]);
const sg2 = C2 && await q(`select role, signer_name, signer_doc, statement from public.dev_signatures where case_id = $1 order by role`, [C2.id]);
res('49 PARCIAL registrada: destino Montecaseros, productos por código, agregado marcado', !!C2 && C2.destino === 'MONTECASEROS' && it2.length === 2 && it2[1].code === 'QA-PB-06' && it2[1].extra === true && it2[0].extra === false && C2.client_email === 'compras@ejemplo-qa.com', { C2, it2 });
res('50 firmas del cliente (nombre y DNI) y del transportista', sg2.length === 2 && sg2[0].role === 'CLIENTE' && sg2[0].signer_doc === '28000111' && sg2[1].role === 'TRANSPORTISTA', sg2);
const cj = await q(`select recipient, status, copia, payload->>'copia_de' de from public.dev_email_jobs where case_id = $1 and kind = 'CONSTANCIA' order by copia, recipient`, [C2.id]);
res('51 constancia al cliente + una copia oculta por cada destinatario HABILITADO (envíos propios, el cliente no los ve)', JSON.stringify(cj.map(j => [j.recipient, j.status, j.copia])) === JSON.stringify([['compras@ejemplo-qa.com', 'QUEUED', false], ['auditoria2@ejemplo-qa.com', 'QUEUED', true], ['control@ejemplo-qa.com', 'QUEUED', true]]) && cj[1].de === 'compras@ejemplo-qa.com', cj);
res('51b el correo ingresado en la operación no modifica el padrón general', (await one(`select count(*)::int n from public.client_emails`)).n + (await one(`select count(*)::int n from public.client_email_aliases`)).n === padronAntes && C2.client_email === 'compras@ejemplo-qa.com', null);
res('52 aviso a Devoluciones Montecaseros (no a Depósito)', (await q(`select user_id from public.notifications where type = 'DEVOLUCION' and title like 'Devolución a controlar%'`)).map(x => x.user_id).join() === U.M, null);

// ---------- 6 · DEVOLUCIÓN POR FALLA (botón +) ----------
const FA = { kind: 'FALLA', op_id: 'op-fa-1', client: 'cliente solo informe qa', email: 'cli-falla@qa.invalid', items: [{ code: 'QA-AUR-05', qty: 2, motivo: 'Falla de fábrica', detalle: 'No enciende' }], firma_cliente: firmaC, firma_transportista: firmaT };
r = await reg(U.T, { ...FA, email: undefined }); res('52b FALLA: sin correo del cliente no se registra (servidor)', err(r, /EMAIL_REQUIRED/), r);
r = await reg(U.T, { ...FA, client: 'CLIENTE INVENTADO' }); res('53 cliente que no está en los datos precargados → BAD_CLIENT', err(r, /BAD_CLIENT/), r);
r = await reg(U.T, { ...FA, items: [{ code: 'QA-AUR-05', qty: 2, motivo: 'Falla de fábrica', detalle: '' }] }); res('54 en una falla hay que indicar qué falla tiene', err(r, /DETALLE_REQUIRED/), r);
r = await reg(U.T, { ...FA, items: [{ code: 'QA-AUR-05', qty: 0, motivo: 'Falla de fábrica', detalle: 'x' }] }); res('55 cantidad 0 → BAD_QTY', err(r, /BAD_QTY/), r);
await optionalCase({...FA,items:[]}, '55b falla sin productos');
r = await reg(U.T, FA);
const C3 = r.ok && await one(`select * from public.dev_cases where id = $1`, [r.v.id]);
res('56 FALLA registrada sin hoja de ruta, numerada y con su constancia (dirección .invalid → SKIPPED)', !!C3 && C3.kind === 'FALLA' && C3.stop_id === null && C3.client_name === 'CLIENTE SOLO INFORME QA' && /^DEV-\d{6}$/.test(C3.number) &&
  (await one(`select status from public.dev_email_jobs where case_id = $1`, [C3.id])).status === 'SKIPPED', C3);
const PA6 = { kind: 'PARCIAL', op_id: 'op-pa-6', stop_id: S6, email: 'compras6@ejemplo-qa.com', firma_cliente: firmaC, firma_transportista: firmaT };
r = await reg(U.T, { ...PA6, items: [{ order: '00099997', code: 'ZZ-NO', qty: 1, motivo: 'Otro' }] }); res('56b PARCIAL en pedido sin detalle: código fuera del catálogo pide descripción', err(r, /DESCRIPCION_REQUIRED/), r);
r = await reg(U.T, { ...PA6, items: [{ order: '00090002', code: 'ZZ-NO', qty: 1, motivo: 'Otro', description: 'x' }] }); res('56c PARCIAL en pedido CON detalle: un código desconocido no se acepta escrito a mano', err(r, /BAD_CODE/), r);
r = await reg(U.T, { ...PA6, items: [{ order: '00090002', code: 'QA-CAR-03', qty: 2, motivo: 'Llegó dañado' }, { order: '00099997', code: 'ZZ-NO', qty: 1, motivo: 'Otro', description: 'Funda escrita a mano' }] });
const it6 = r.ok && await q(`select order_no, code, qty::float8 qty, manual from public.dev_case_items where case_id = $1 order by n`, [r.v.id]);
res('56d PARCIAL con varios pedidos: SOLO lo informado como devuelto (no agrega el resto del pedido), cada uno con su pedido', r.ok && JSON.stringify(it6.map(i => [i.order_no, i.code, i.qty, i.manual])) === JSON.stringify([['00090002', 'QA-CAR-03', 2, false], ['00099997', 'ZZ-NO', 1, true]]), it6);
const C6 = r.ok && r.v.id;
// si después aparece el detalle original del pedido, lo registrado no se reescribe
await as(U.OP, `select public.dev_import_lines(gen_random_uuid(), 'tarde.xlsx', $1::jsonb)::text`, [JSON.stringify([{ id: '00099997', client: 'CLIENTE DEV DOS QA', lines: [{ code: 'QA-CAB-04', description: 'CABLE QA USB-C', quantity: '9' }] }])]);
res('56e si el detalle aparece después, se conserva lo informado por el transportista', JSON.stringify((await q(`select code from public.dev_case_items where case_id = $1 order by n`, [C6])).map(x => x.code)) === JSON.stringify(['QA-CAR-03', 'ZZ-NO']) && (await one(`select sin_detalle_orders from public.dev_cases where id = $1`, [C6])).sin_detalle_orders[0] === '99997', null);
r = await as(U.SL, `select public.dev_register($1::jsonb)::text`, [JSON.stringify({ ...FA, op_id: 'op-sl' })]); res('57 Solo lectura no registra devoluciones', err(r, /FORBIDDEN/), r);

// ---------- 7 · control en Devoluciones Montecaseros ----------
const ctl = (u, c, v, p) => as(u, `select public.dev_control($1, $2, $3::jsonb)::text`, [c, v, JSON.stringify(p)]);
const CP = { op_id: 'op-ctl-2', items: [{ n: 1, rec: 5, resultado: 'Falla confirmada' }, { n: 2, rec: 1, resultado: 'Rechazo sin falla (vuelve a stock)' }], obs: '', firma: { png_b64: PNG } };
r = await ctl(U.OP, C2.id, 1, CP); res('58 Depósito no controla devoluciones de Montecaseros', err(r, /FORBIDDEN/), r);
r = await ctl(U.M, C1.id, 2, CP); res('59 Montecaseros no cierra un NO ENTREGADO (WRONG_DESTINATION)', err(r, /WRONG_DESTINATION/), r);
r = await ctl(U.M, C2.id, 1, { ...CP, items: [{ n: 1, rec: 5, resultado: '' }, { n: 2, rec: 1, resultado: 'Falla confirmada' }] }); res('60 resultado obligatorio por producto', err(r, /RESULTADO_REQUIRED/), r);
r = await ctl(U.M, C2.id, 1, CP);
const C2b = await one(`select * from public.dev_cases where id = $1`, [C2.id]);
const mj2 = await q(`select kind, status from public.dev_email_jobs where case_id = $1 and not copia order by kind`, [C2.id]);
res('61 sin diferencias: ACEPTADA, firma del control y «Devolución aceptada» al cliente, sin correo a Admin', r.ok && C2b.status === 'ACEPTADA' && mj2.map(x => x.kind).join() === 'ACEPTADA,CONSTANCIA' &&
  (await one(`select count(*)::int n from public.dev_signatures where case_id = $1 and role = 'CONTROL'`, [C2.id])).n === 1, { r, mj2 });
r = await ctl(U.M, C3.id, 1, { op_id: 'op-ctl-3', items: [{ n: 1, rec: 1, resultado: 'Falla confirmada' }], obs: '', firma: { png_b64: PNG } }); res('61b «Devolución aceptada» también va en copia oculta a los habilitados', (await q(`select recipient from public.dev_email_jobs where case_id = $1 and kind = 'ACEPTADA' and copia order by 1`, [C2.id])).map(x => x.recipient).join() === 'auditoria2@ejemplo-qa.com,control@ejemplo-qa.com', null);
res('62 diferencia sin observación → OBS_REQUIRED', err(r, /OBS_REQUIRED/), r);
r = await ctl(U.M, C3.id, 1, { op_id: 'op-ctl-3', items: [{ n: 1, rec: 1, resultado: 'Falla confirmada' }], obs: 'Llegó 1 de 2', firma: { png_b64: PNG } });
const mj3 = await q(`select kind, recipient from public.dev_email_jobs where case_id = $1 and kind = 'DIFERENCIA' order by 2`, [C3.id]);
res('63 con diferencias: ACEPTADA_DIF y correo a todos los Admin activos (sin copia oculta)', r.ok && r.v.status === 'ACEPTADA_DIF' && mj3.length === ADM.length && (await one(`select count(*)::int n from public.dev_email_jobs where case_id = $1 and kind = 'DIFERENCIA' and copia`, [C3.id])).n === 0, { r: r.v, mj3 });
r = await as(U.A, `select public.dev_control($1, 1, $2::jsonb)::text`, [C3.id, JSON.stringify({ op_id: 'op-ctl-x', items: [{ n: 1, rec: 2, resultado: 'Falla confirmada' }], firma: { png_b64: PNG } })]);
res('64 una devolución controlada no se vuelve a controlar', err(r, /ALREADY_CLOSED|VERSION_CONFLICT/), r);

// ---------- 8 · trazabilidad e inalterabilidad ----------
res('64b el cron de correos ve la cola de devoluciones (_okd_mail_pending ampliada)', (await one(`select public._okd_mail_pending('send_customer_queued') p`)).p === true && (await one(`select count(*)::int n from public.customer_email_jobs where status in ('QUEUED','ERROR')`)).n === 0, null);
r = await as(U.A, `select public.dev_list('TODAS', 50)::text`);
const T1 = r.ok && r.v.find(x => x.id === C2.id);
res('65 Admin ve todo: movimientos, firmas y correos de cada caso', r.ok && r.v.length === 6 && T1.eventos.length >= 6 && T1.firmas.length === 3 && T1.correos.length === 6, T1 && T1.eventos.map(e => e.kind));
const sid = (await one(`select id from public.dev_signatures where case_id = $1 and role = 'CLIENTE'`, [C2.id])).id;
r = await as(U.T, `select public.dev_signature_png($1)`, [sid]); res('66 el transportista ve la firma de su devolución', r.ok && r.v === PNG, r.ok);
r = await as(U.T2, `select public.dev_signature_png($1)`, [sid]); res('67 otro transportista no ve firmas ajenas', err(r, /FORBIDDEN/), r);
r = await as(U.OP, `select public.dev_signature_png($1)`, [sid]); res('68 Depósito no ve firmas de devoluciones de Montecaseros', err(r, /FORBIDDEN/), r);
let e1; try { await q(`update public.dev_signatures set signer_name = 'otro' where id = $1`, [sid]); } catch (e) { e1 = e.message; }
res('69 las firmas no se pueden modificar (ni con acceso total a la base)', /DEV_INMUTABLE/.test(e1 || ''), e1);
try { e1 = null; await q(`delete from public.dev_events where case_id = $1`, [C2.id]); } catch (e) { e1 = e.message; } res('70 los movimientos no se pueden borrar', /DEV_INMUTABLE/.test(e1 || ''), e1);

// fotos REALES de la cola (datos ficticios) para la prueba unitaria de la plantilla de correo
const FX = {}; for (const k of ['CONSTANCIA', 'ACEPTADA', 'DIFERENCIA']) FX[k] = (await one(`select kind, payload from public.dev_email_jobs where kind = $1 order by queued_at limit 1`, [k]));
writeFileSync('tests/unit/fixtures/devolucion_payloads.json', JSON.stringify(FX, null, 1));
// ---------- 9 · beta apagada otra vez, reversión y reinstalación ----------
r = await as(U.A, `select public.dev_set_enabled(false)::text`);
r = await as(U.OP, `select public.dev_list('DEPOSITO', 20)::text`); res('71 al apagar la beta deja de verse (los datos quedan guardados)', err(r, /DEV_DISABLED/) && (await one(`select count(*)::int n from public.dev_cases`)).n === 6, r);
let rv; try { await q(readFileSync(REV, 'utf8')); } catch (e) { rv = e.message; } res('72 la reversión se detiene si hay usuarios con el rol nuevo', /DEVOLUCIONES_MONTECASEROS/.test(rv || ''), rv);
await q(`select set_config('okd.sync', 'on', false)`); await q(`update public.profiles set role = 'SOLO_LECTURA' where id = $1`, [U.M]); await q(`select set_config('okd.sync', '', false)`);
await q(readFileSync(REV, 'utf8'));
const rest = await one(`select (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname ~ '^dev_')::int f,
  (select count(*) from public.dev_cases)::int casos, (select count(*) from public.dev_signatures)::int firmas, (select count(*) from public.dev_email_jobs)::int correos, (select count(*) from public.dev_bcc)::int bcc,
  (select count(*) from public.permissions where code like 'dev.%')::int p, (select count(*) from public.roles where code = 'DEVOLUCIONES_MONTECASEROS')::int r`);
res('73b la reversión restaura _okd_mail_pending exacta', (await one(`select md5(pg_get_functiondef('public._okd_mail_pending(text)'::regprocedure)) m`)).m === md5Antes, md5Antes);
res('73 reversión SEGURA: saca funciones, permisos y rol pero CONSERVA casos, firmas, correos y destinatarios', rest.f === 0 && rest.p === 0 && rest.r === 0 && rest.casos === 6 && rest.firmas === 12 && rest.correos > 0 && rest.bcc === 3, rest);
let e2; try { await q(`update public.dev_signatures set signer_name = 'x'`); } catch (e) { e2 = e.message; } res('73c después de revertir, las firmas siguen inalterables', /DEV_INMUTABLE/.test(e2 || ''), e2);
let ri; try { await q(readFileSync(MIG, 'utf8')); } catch (e) { ri = e.message; }
await q(`select set_config('okd.sync', 'on', false)`); await q(`update public.profiles set role = 'DEVOLUCIONES_MONTECASEROS' where id = $1`, [U.M]); await q(`select set_config('okd.sync', '', false)`);
await as(U.A, `select public.dev_set_enabled(true)::text`); r = await as(U.A, `select public.dev_list('TODAS', 50)::text`);
res('74 reinstalar después de revertir: queda apagada y, al encender, vuelven a verse los mismos registros (sin duplicar)', !ri && r.ok && r.v.length === 6, ri || (r.ok ? r.v.length : r));
let r3; try { await q(readFileSync(MIG, 'utf8')); } catch (e) { r3 = e.message; } res('75 aplicar la migración dos veces no rompe ni duplica', !r3 && (await one(`select count(*)::int n from public.dev_cases`)).n === 6, r3);

const ok = R.filter(x => x[1] === 'PASS').length;
console.log('\nRESULTADO', ok + '/' + R.length);
mkdirSync('QA/results', { recursive: true });
writeFileSync('QA/results/devoluciones_servidor.json', JSON.stringify({ fecha: new Date().toISOString(), total: R.length, pass: ok, pruebas: R }, null, 1));
await B.fin(); process.exit(ok === R.length ? 0 : 1);
