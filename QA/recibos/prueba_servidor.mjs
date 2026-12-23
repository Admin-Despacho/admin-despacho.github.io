// SOLO PRUEBAS LOCALES · RECIBOS DIGITALES (20261223000100) sobre la cadena de producción del módulo comercial registrada en el repo.
// Usuarios, clientes, colaboradores, firmas y comprobantes FICTICIOS (qa.invalid). Sin producción. Uso: node QA/recibos/prueba_servidor.mjs
import { base, U } from './base.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
const MIG = 'propuestas/recibos/20261223000100_recibos_digitales.sql', REV = 'propuestas/recibos/REVERTIR_20261223000100_recibos_digitales.sql';
const B = await base('/tmp/okd-rec');
const falla = async e => { console.error('ERROR:', e && e.stack || e); try { await B.fin(); } catch { } process.exit(2); };
process.on('unhandledRejection', falla); process.on('uncaughtException', falla);
const q = async (s, a = []) => (await B.c.query(s, a)).rows, one = async (s, a = []) => (await q(s, a))[0];
const { C1, C2, W, G, WI, FR, A } = U; const MX = 'c0000000-0000-0000-0000-0000000000b1';
async function as(u, sql, args = []) {
  await q('begin'); try { await q(`select tst.u($1::uuid)`, [u]); await q('set local role authenticated'); const r = await q(sql, args); await q('commit'); return { ok: true, v: r[0] && Object.values(r[0])[0] }; }
  catch (e) { await q('rollback'); return { ok: false, err: e.message }; } }
const J = r => r.ok ? (typeof r.v === 'string' ? JSON.parse(r.v) : r.v) : r;
const R = []; const res = (n, ok, d) => { R.push([n, ok ? 'PASS' : 'FAIL', JSON.stringify(d === undefined ? null : d).slice(0, 900)]); console.log('..', n, '|', ok ? 'PASS' : 'FAIL', '|', R.at(-1)[2].slice(0, 300)); };
const uuid = () => crypto.randomUUID(); let opn = 0; const op = () => 'op-rec-qa-' + (++opn) + '-' + Math.random().toString(36).slice(2, 8);
// PNG válido mínimo y DISTINTO en cada llamada (firma ficticia)
const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
let semilla = 1; function png() { const w = 40, h = 16, raw = Buffer.alloc((w * 3 + 1) * h); for (let i = 0; i < raw.length; i++) raw[i] = (i * 7 + semilla * 13) & 255; semilla++;
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64'); }
const firma = (rol, nombre, b64 = png()) => ({ rol, aclaracion: nombre, png_b64: b64 });
const datos = (o = {}) => ({ tipo: 'COLABORADOR', moneda: 'ARS', concepto: 'Rendición de caja · Montecaseros (QA)', entrega: { nombre: 'Martín Gómez QA', padron: 'COLABORADOR' }, recibe: { nombre: 'Lucía Pérez QA' },
  lineas: [{ medio: 'EFECTIVO', importe_cents: 15000000 }, { medio: 'TRANSFERENCIA', detalle: 'Banco de ejemplo', referencia: 'Op. 1842', importe_cents: 7500000 }], ...o });
const enviar = (u, id, ver, d, firmas = [], email = null, opid = op()) => as(u, `select public.rec_submit($1, $2, $3::jsonb, $4::jsonb, $5, null, $6)::text`, [id, ver, JSON.stringify(d), JSON.stringify(firmas), email, opid]);
const resolver = (u, id, ver, act, motivo = null, email = null, opid = op()) => as(u, `select public.rec_resolve($1, $2, $3, $4, $5, $6)::text`, [id, ver, act, motivo, email, opid]);
const rec = async id => one(`select r.*, (select count(*)::int from public.rec_versions v where v.receipt_id = r.id) nv from public.rec_receipts r where id = $1`, [id]);
const PGCFG = { host: '127.0.0.1', port: 55447, user: 'postgres', password: 'x', database: 'postgres' };   // la base local de QA/kpi_fin/base.mjs
let pg = null; try { pg = (await import('pg')).default; } catch { try { pg = (await import('../tooling/node_modules/pg/lib/index.js')).default; } catch { } }

// ---------- estado previo (regresión del circuito de alarmas) ----------
await q(`insert into auth.users(id, email) values ($1, 'maxi@qa.invalid') on conflict do nothing`, [MX]);
await q(`select set_config('okd.sync', 'on', false)`);
await q(`insert into public.profiles(id, full_name, email, role, status) values ($1, 'Maxi QA', 'maxi@qa.invalid', 'COMERCIAL', 'ACTIVO') on conflict (id) do nothing`, [MX]);
await q(`select set_config('okd.sync', '', false)`);
await as(A, `select public.com_set_routing('SUCURSAL:MONTECASEROS', $1)::text`, [W]);
for (const u of [C1, C2, MX]) await as(A, `select public.com_set_assignment($1, 'SUCURSAL', 'MONTECASEROS', null)::text`, [u]);
const md5 = async f => (await one(`select md5(pg_get_functiondef(to_regprocedure($1))) m`, [f])).m;
const antes = { role: await md5('public._com_alarm_role(public.com_alarms,uuid)'), view: await md5('public._com_alarm_view(public.com_alarms,uuid)') };
// una alarma comercial EXISTENTE (pedido) y lo que ven de ella Wilfredo y Gabriela antes de instalar recibos
await q(`insert into public.com_alarms(order_ref, sheet_key, client_name, client_source, reason, raised_by, initial_user, escalate_at) values ('PED-QA-ANTES', 'HOJA', 'CLIENTE QA', 'DECLARADO_POR_DESPACHO', 'Cliente esperando en el mostrador (QA)', $1, $2, now() + interval '3 minutes')`, [C1, WI]);
const vista = async () => JSON.stringify((await q(`select public._com_alarm_view(a, u.id)::text v, public._com_alarm_role(a, u.id) r from public.com_alarms a, (values ($1::uuid), ($2::uuid), ($3::uuid), ($4::uuid)) u(id) where a.order_ref = 'PED-QA-ANTES' order by u.id`, [WI, G, MX, C1])).map(x => [x.r, JSON.parse(x.v).ring, JSON.parse(x.v).can_attend]));
const vistaAntes = await vista();

// ---------- instalación ----------
await q(readFileSync(MIG, 'utf8'));
res('RX-00 la migración se aplica sobre la cadena del repo y amplía el circuito de alarmas con copia de seguridad', (await one(`select count(*)::int n from public.rec_backup`)).n === 2, await q(`select fn from public.rec_backup`));
res('RX-01 regresión: una alarma comercial existente se ve IGUAL para Wilfredo, Gabriela, Maxi y el comercial (rol, suena, puede atender)', (await vista()) === vistaAntes, { antes: vistaAntes, despues: await vista() });

// ---------- interruptor apagado ----------
const cfg0 = J(await as(C1, `select public.rec_config()::text`));
const off = await enviar(C1, uuid(), null, datos());
res('RX-02 interruptor APAGADO: la configuración responde (enabled=false, firmas OBLIGATORIAS por defecto) y enviar se rechaza (REC_DISABLED)', cfg0.enabled === false && cfg0.require_signatures === true && !off.ok && /REC_DISABLED/.test(off.err), { cfg0, off });

// ---------- configuración (solo Administración General) ----------
const c1cfg = await as(C1, `select public.rec_set_config('{"enabled":true}'::jsonb)::text`);
const sinPerm = await as(G, `select public.rec_set_config($1::jsonb)::text`, [JSON.stringify({ treasurer_id: WI })]);
await as(G, `select public.rec_set_config('{"enabled":true}'::jsonb)::text`);
const sinTes = await enviar(C1, uuid(), null, datos());
res('RX-03 solo Administración configura; un tesorero SIN el permiso «rec.treasury» no se acepta; sin tesorero no se envía y se dice qué falta',
  !c1cfg.ok && /FORBIDDEN/.test(c1cfg.err) && !sinPerm.ok && /BAD_TREASURER/.test(sinPerm.err) && !sinTes.ok && /REC_TESORERIA_SIN_CONFIGURAR.*Panel General/.test(sinTes.err), { c1cfg: c1cfg.err, sinPerm: sinPerm.err, sinTes: sinTes.err });
await q(`insert into public.user_permission_overrides(user_id, permission_code, granted, set_by, reason) values ($1, 'rec.treasury', true, $2, 'QA') on conflict do nothing`, [WI, A]);
// el resto de los casos se prueba con firmas OPCIONALES (para cubrir «SIN FIRMAS»); RX-24 vuelve a probarlas obligatorias
const cfgG = J(await as(G, `select public.rec_set_config($1::jsonb)::text`, [JSON.stringify({ treasurer_id: WI, require_signatures: false })]));
const cfgW = J(await as(WI, `select public.rec_config()::text`)), cfgC = J(await as(C1, `select public.rec_config()::text`));
res('RX-04 con el permiso, Gabriela elige a Wilfredo (usuario ACTIVO, sin buscar por nombre ni correo); Wilfredo queda como Tesorería; el comercial puede cargar',
  cfgG.treasurer.id === WI && cfgG.treasurer.problem === null && cfgW.can.treasury === true && cfgC.can.treasury === false && cfgC.can.create === true && cfgG.candidates.some(x => x.id === WI), { cfgG: cfgG.treasurer, cfgW: cfgW.can, cfgC: cfgC.can });

// ---------- envío ----------
const r1 = uuid();
const e1 = J(await enviar(C1, r1, null, datos({ factura: { numero: 'FAC A 0020-00031501', fecha: '2026-12-20', importe_cents: 22500000 } }), [], 'cliente@ejemplo.com'));
const row1 = await rec(r1);
const al1 = await one(`select * from public.com_alarms where sheet_key = 'RECIBO' and order_ref = 'RECIBO X 0000001'`);
const nt = await one(`select count(*)::int n from public.notifications where user_id = $1 and type = 'RECIBO'`, [WI]);
res('RX-05 enviar: número 0000001 asignado por el servidor, PENDIENTE, versión 1, total en centavos exacto ($225.000,00), sucursal del autor, aviso y alarma SOLO para Wilfredo (sin escalamiento)',
  e1.numero === '0000001' && row1.status === 'PENDIENTE' && row1.version === 1 && Number(row1.total_cents) === 22500000 && row1.branch === 'MONTECASEROS' && row1.nv === 1 && nt.n === 1
    && al1 && al1.initial_user === WI && al1.escalated_at !== null && al1.escalated_to.length === 0, { e1, total: row1.total_cents, al: al1 && { u: al1.initial_user, esc: al1.escalated_to } });
const centavos = J(await enviar(C1, uuid(), null, datos({ lineas: [{ medio: 'EFECTIVO', importe_cents: 10 }, { medio: 'EFECTIVO', importe_cents: 20 }] })));
res('RX-06 centavos sin redondeo: 0,10 + 0,20 = 0,30 exacto', Number((await rec(centavos.id)).total_cents) === 30, (await rec(centavos.id)).total_cents);
const V = {
  cero: await enviar(C1, uuid(), null, datos({ lineas: [{ medio: 'EFECTIVO', importe_cents: 0 }] })),
  neg: await enviar(C1, uuid(), null, datos({ lineas: [{ medio: 'EFECTIVO', importe_cents: -500 }] })),
  dec: await enviar(C1, uuid(), null, datos({ lineas: [{ medio: 'EFECTIVO', importe_cents: 10.5 }] })),
  texto: await enviar(C1, uuid(), null, datos({ lineas: [{ medio: 'EFECTIVO', importe_cents: '100' }] })),
  moneda: await enviar(C1, uuid(), null, datos({ moneda: 'EUR' })),
  sinConcepto: await enviar(C1, uuid(), null, datos({ concepto: '  ' })),
  otro: await enviar(C1, uuid(), null, datos({ lineas: [{ medio: 'OTRO', importe_cents: 100 }] })),
  email: await enviar(C1, uuid(), null, datos(), [], 'no-es-un-correo'),
  sinLineas: await enviar(C1, uuid(), null, datos({ lineas: [] }))
};
res('RX-07 validaciones del servidor: importe 0, negativo, con decimales en centavos o como texto; moneda distinta de ARS/USD; sin concepto; «Otro» sin detalle; correo inválido; sin medios → todos rechazados',
  Object.values(V).every(x => !x.ok) && /BAD_AMOUNT/.test(V.cero.err) && /BAD_CURRENCY/.test(V.moneda.err) && /CONCEPT_REQUIRED/.test(V.sinConcepto.err) && /BAD_METHOD/.test(V.otro.err) && /BAD_EMAIL/.test(V.email.err) && /LINES_REQUIRED/.test(V.sinLineas.err),
  Object.fromEntries(Object.entries(V).map(([k, x]) => [k, (x.err || 'OK').slice(0, 60)])));

// ---------- doble clic, reintento y concurrencia ----------
const r2 = uuid(), opx = op();
const a1 = J(await enviar(C1, r2, null, datos(), [], null, opx)), a2 = J(await enviar(C1, r2, null, datos(), [], null, opx));
const reuso = await enviar(C2, uuid(), null, datos(), [], null, opx);
res('RX-08 doble clic o reintento con la MISMA operación: misma respuesta, un solo recibo y un solo número; otra persona no puede reutilizar la operación',
  a1.numero === a2.numero && a2.repeated === true && (await one(`select count(*)::int n from public.rec_receipts where id = $1`, [r2])).n === 1 && !reuso.ok && /OP_REUSED/.test(reuso.err), { a1: a1.numero, a2, reuso: reuso.err });
let conc = 'SIN_DRIVER';
if (pg) {
  const go = async () => { const c = new pg.Client(PGCFG); await c.connect(); try { await c.query('begin'); await c.query(`select tst.u($1::uuid)`, [C2]); await c.query('set local role authenticated');
    const r = await c.query(`select public.rec_submit($1, null, $2::jsonb, '[]'::jsonb, null, null, $3)::text v`, [uuid(), JSON.stringify(datos()), op()]); await c.query('commit'); return JSON.parse(r.rows[0].v).number; }
    catch (e) { await c.query('rollback'); return 'ERR:' + e.message; } finally { await c.end(); } };
  conc = await Promise.all([go(), go(), go()]);
}
res('RX-09 tres envíos SIMULTÁNEOS: números distintos y correlativos (sin repetidos)', conc === 'SIN_DRIVER' || (new Set(conc).size === 3 && conc.every(n => typeof n === 'number') && Math.max(...conc) - Math.min(...conc) === 2), conc);

// ---------- permisos ----------
const sinCrear = await enviar(W, uuid(), null, datos());
const ajeno = await as(C2, `select public.rec_detail($1)::text`, [r1]);
const misC2 = J(await as(C2, `select public.rec_list('MIS', null, null, 50, null)::text`));
const tesC1 = await as(C1, `select public.rec_list('TESORERIA', null, null, 50, null)::text`);
const todosC1 = await as(C1, `select public.rec_list('TODOS', null, null, 50, null)::text`);
const todosG = J(await as(G, `select public.rec_list('TODOS', null, null, 50, null)::text`));
const tesG = J(await as(G, `select public.rec_list('TESORERIA', null, null, 50, null)::text`));
const detG = J(await as(G, `select public.rec_detail($1)::text`, [r1]));
const resC1 = await resolver(C1, r1, 1, 'APROBAR');
res('RX-10 permisos en el SERVIDOR: sin «rec.create» no carga; otro comercial no ve el recibo ajeno y en «Mis recibos» solo ve los suyos; la bandeja de Tesorería y la auditoría son de Tesorería y Administración; Administración puede resolver (reemplazo); el autor no se aprueba',
  !sinCrear.ok && /FORBIDDEN/.test(sinCrear.err) && !ajeno.ok && misC2.every(x => x.mine) && !tesC1.ok && !todosC1.ok && todosG.length >= 5 && tesG.length >= 1 && detG.can.resolve === true && !resC1.ok,
  { sinCrear: sinCrear.err, ajeno: ajeno.err, misC2: misC2.length, todosG: todosG.length, tesG: tesG.length, detG: detG.can });
await q(`insert into public.user_permission_overrides(user_id, permission_code, granted, set_by, reason) values ($1, 'rec.treasury', true, $2, 'QA') on conflict do nothing`, [C2, A]);
const frRes = await resolver(C2, r1, 1, 'APROBAR');
res('RX-11 tener el permiso no alcanza: solo el tesorero CONFIGURADO (o Administración General) resuelve (un comercial con «rec.treasury» pero no configurado → rechazado)', !frRes.ok && /solo el tesorero configurado o Administración General/.test(frRes.err), frRes.err);

// ---------- devolver, corregir, comparar ----------
const devSin = await resolver(WI, r1, 1, 'DEVOLVER', '  ');
const dev = J(await resolver(WI, r1, 1, 'DEVOLVER', 'La transferencia es de $70.000, no de $75.000'));
const ntA = await one(`select title, body from public.notifications where user_id = $1 and type = 'RECIBO' order by created_at desc limit 1`, [C1]);
const alDev = await one(`select status from public.com_alarms where id = $1`, [al1.id]);
res('RX-12 devolver: el motivo es obligatorio; queda DEVUELTO, se avisa al autor con el motivo y la alarma del recibo termina',
  !devSin.ok && /REASON_REQUIRED/.test(devSin.err) && dev.status === 'DEVUELTO' && /devuelto/i.test(ntA.title) && /70\.000/.test(ntA.body) && alDev.status === 'CANCELADA', { devSin: devSin.err, dev, ntA, alDev });
const otroCorrige = await enviar(C2, r1, 1, datos());
const viejo = await enviar(C1, r1, 0, datos());
const f1 = [firma('ENTREGA', 'Martín Gómez QA'), firma('RECIBE', 'Lucía Pérez QA')];
const v2 = J(await enviar(C1, r1, 1, datos({ lineas: [{ medio: 'EFECTIVO', importe_cents: 15000000 }, { medio: 'TRANSFERENCIA', detalle: 'Banco de ejemplo', referencia: 'Op. 1842', importe_cents: 7000000 }] }), f1, 'cliente@ejemplo.com'));
const det2 = J(await as(WI, `select public.rec_detail($1)::text`, [r1]));
const ev2 = det2.events.find(e => e.kind === 'REENVIADO');
res('RX-13 corregir y reenviar: solo el autor y con la versión vigente; MISMO número, versión 2, PENDIENTE; Tesorería ve las dos versiones, el motivo y los valores anteriores y nuevos',
  !otroCorrige.ok && !viejo.ok && v2.numero === '0000001' && v2.version === 2 && v2.status === 'PENDIENTE' && det2.versions.length === 2 && Number(det2.versions[0].total_cents) === 22500000 && Number(det2.versions[1].total_cents) === 22000000
    && ev2 && ev2.detail.cambios.some(c => c.campo === 'lineas') && det2.events.some(e => e.kind === 'DEVUELTO' && /70\.000/.test(e.detail.motivo)) && det2.signed === true && det2.firmas.length === 2,
  { otro: otroCorrige.err, viejo: viejo.err, v2, versiones: det2.versions.map(v => v.total_cents), cambios: ev2 && ev2.detail.cambios.map(c => c.campo) });
const dev2 = J(await resolver(WI, r1, 2, 'DEVOLVER', 'Falta la factura'));
const reuse = await enviar(C1, r1, 2, datos({ factura: { numero: 'FAC A 0020-00031501' } }), [f1[0], firma('RECIBE', 'Lucía Pérez QA')]);
const v3 = J(await enviar(C1, r1, 2, datos({ factura: { numero: 'FAC A 0020-00031501', fecha: '2026-12-20', importe_cents: 22000000 } }), [firma('ENTREGA', 'Martín Gómez QA'), firma('RECIBE', 'Lucía Pérez QA')], 'cliente@ejemplo.com'));
res('RX-14 firmas: si cambian los datos se vuelve a firmar; una firma ya usada en otra versión se rechaza (SIGNATURE_REUSED); con firmas nuevas entra la versión 3 firmada',
  dev2.status === 'DEVUELTO' && !reuse.ok && /SIGNATURE_REUSED/.test(reuse.err) && v3.version === 3 && v3.signed === true && (await one(`select count(*)::int n from public.rec_signatures where receipt_id = $1`, [r1])).n === 4, { reuse: reuse.err, v3 });

// ---------- aprobación concurrente ----------
let dbl = 'SIN_DRIVER';
if (pg) {
  const go = async () => { const c = new pg.Client(PGCFG); await c.connect(); try { await c.query('begin'); await c.query(`select tst.u($1::uuid)`, [WI]); await c.query('set local role authenticated');
    await c.query(`select public.rec_resolve($1, 3, 'APROBAR', null, null, $2)`, [r1, op()]); await c.query('commit'); return 'OK'; } catch (e) { await c.query('rollback'); return e.message.split(':')[0]; } finally { await c.end(); } };
  dbl = await Promise.all([go(), go()]);
} else { J(await resolver(WI, r1, 3, 'APROBAR')); }
const ap = await rec(r1), job = await one(`select * from public.rec_email_jobs where receipt_id = $1`, [r1]);
res('RX-15 dos aprobaciones SIMULTÁNEAS (dos pestañas o reintento): una sola se registra (la otra CONFLICT); queda APROBADO con usuario y hora; el correo espera el PDF definitivo',
  ap.status === 'APROBADO' && ap.resolved_by === WI && ap.resolved_at && (dbl === 'SIN_DRIVER' || (dbl.filter(x => x === 'OK').length === 1 && dbl.includes('CONFLICT'))) && job && job.status === 'ESPERA_PDF' && job.recipient === 'cliente@ejemplo.com',
  { dbl, status: ap.status, job: job && job.status });
const tarde = await resolver(WI, r1, 3, 'RECHAZAR', 'tarde');
const directo = await (async () => { try { await q(`update public.rec_receipts set total_cents = 1 where id = $1`, [r1]); return 'OK'; } catch (e) { return e.message; } })();
res('RX-16 un recibo aprobado no se modifica: otra resolución → CONFLICT; ni siquiera un cambio directo en la base (REC_CERRADO)', !tarde.ok && /CONFLICT/.test(tarde.err) && /REC_CERRADO/.test(directo), { tarde: tarde.err, directo });

// ---------- PDF definitivo y correo ----------
const sha = createHash('sha256').update('pdf-qa-' + r1).digest('hex'), path = 'R/' + r1 + '/pdf/' + sha + '.pdf';
const malPath = await as(WI, `select public.rec_register_pdf($1, $2, $3)::text`, [r1, 'R/' + r1 + '/otro.pdf', sha]);
const noSubido = await as(WI, `select public.rec_register_pdf($1, $2, $3)::text`, [r1, path, sha]);
const subC2 = await as(C2, `insert into storage.objects(bucket_id, name) values ('rec-files', $1) returning name`, [path]);
const subW = await as(WI, `insert into storage.objects(bucket_id, name) values ('rec-files', $1) returning name`, [path]);
const reg = J(await as(WI, `select public.rec_register_pdf($1, $2, $3)::text`, [r1, path, sha]));
const reg2 = J(await as(C1, `select public.rec_register_pdf($1, $2, $3)::text`, [r1, path, sha]));
const job2 = await one(`select * from public.rec_email_jobs where receipt_id = $1`, [r1]);
const otroPdf = await as(WI, `insert into storage.objects(bucket_id, name) values ('rec-files', $1) returning name`, ['R/' + r1 + '/pdf/' + 'b'.repeat(64) + '.pdf']);
res('RX-17 PDF definitivo: ruta y subida verificadas; un tercero no lo sube; se registra UNA vez (el segundo intento devuelve el mismo); recién ahí el correo pasa a la cola; después no se sube otro',
  !malPath.ok && /BAD_PDF/.test(malPath.err) && !noSubido.ok && /PDF_NOT_UPLOADED/.test(noSubido.err) && !subC2.ok && subW.ok && reg.ok && reg2.repeated === true && job2.status === 'QUEUED' && !otroPdf.ok,
  { malPath: malPath.err, noSubido: noSubido.err, subC2: subC2.err, reg2, job: job2.status });
// sin correo / dominio inválido
const r3 = uuid(); J(await enviar(C1, r3, null, datos(), [], null)); J(await resolver(WI, r3, 1, 'APROBAR'));
const r4 = uuid(); J(await enviar(C1, r4, null, datos(), [], 'persona@cliente.invalid')); J(await resolver(WI, r4, 1, 'APROBAR'));
const s4 = createHash('sha256').update('pdf4').digest('hex'), p4 = 'R/' + r4 + '/pdf/' + s4 + '.pdf';
await as(WI, `insert into storage.objects(bucket_id, name) values ('rec-files', $1)`, [p4]); J(await as(WI, `select public.rec_register_pdf($1, $2, $3)::text`, [r4, p4, s4]));
const j3 = await one(`select count(*)::int n from public.rec_email_jobs where receipt_id = $1`, [r3]), j4 = await one(`select status, error from public.rec_email_jobs where receipt_id = $1`, [r4]);
const malMail = await resolver(WI, uuid(), 1, 'APROBAR', null, 'mal@');
res('RX-18 correo opcional: sin correo se aprueba igual y no se encola nada; un correo de dominio inválido no se envía (SKIPPED, registrado); un correo mal escrito al aprobar se rechaza',
  j3.n === 0 && j4.status === 'SKIPPED' && !malMail.ok && /BAD_EMAIL/.test(malMail.err), { j3, j4, malMail: malMail.err });
await q(`update public.rec_email_jobs set status = 'ERROR', error = 'Resend 500 (QA)', retry_count = 10 where receipt_id = $1`, [r1]);
const retC1 = await as(C1, `select public.rec_mail_retry($1)::text`, [job2.id]);
const ret = J(await as(WI, `select public.rec_mail_retry($1)::text`, [job2.id]));
const ret2 = await as(WI, `select public.rec_mail_retry($1)::text`, [job2.id]);
const jr = await one(`select status, retry_count from public.rec_email_jobs where id = $1`, [job2.id]);
res('RX-19 correo con error: el reintento manual (Tesorería o Administración) lo vuelve a poner en cola UNA vez, sin duplicar el recibo ni revertir la aprobación',
  !retC1.ok && ret.status === 'QUEUED' && !ret2.ok && jr.status === 'QUEUED' && jr.retry_count === 0 && (await rec(r1)).status === 'APROBADO' && (await one(`select count(*)::int n from public.rec_email_jobs where receipt_id = $1`, [r1])).n === 1,
  { retC1: retC1.err, ret, ret2: ret2.err, jr });

// ---------- rechazar ----------
const r5 = uuid(); J(await enviar(C1, r5, null, datos()));
const recSin = await resolver(WI, r5, 1, 'RECHAZAR', '');
const rch = J(await resolver(WI, r5, 1, 'RECHAZAR', 'Duplicado del recibo 0000001'));
const reenvRch = await enviar(C1, r5, 1, datos());
const adjRch = await as(C1, `insert into storage.objects(bucket_id, name) values ('rec-files', $1) returning name`, ['R/' + r5 + '/' + 'c'.repeat(64) + '.jpg']);
res('RX-20 rechazar: motivo obligatorio; queda RECHAZADO y cerrado (no se reenvía ni se le suben comprobantes)', !recSin.ok && rch.status === 'RECHAZADO' && !reenvRch.ok && !adjRch.ok, { recSin: recSin.err, reenv: reenvRch.err, adj: adjRch.err });

// ---------- historial inalterable ----------
const inm = async s => { try { await q(s); return 'OK'; } catch (e) { return e.message; } };
const h = [await inm(`update public.rec_versions set total_cents = 1`), await inm(`delete from public.rec_events`), await inm(`update public.rec_signatures set signer_name = 'x'`), await inm(`delete from public.rec_receipts where id = '${r5}'`)];
res('RX-21 historial inalterable: versiones, movimientos, firmas y recibos no se modifican ni se borran', h.every(x => /REC_INMUTABLE/.test(x)), h);

// ---------- adjuntos ----------
const r6 = uuid(), sa = createHash('sha256').update('adj').digest('hex'), pa = 'R/' + r6 + '/' + sa + '.jpg';
const subA = await as(C1, `insert into storage.objects(bucket_id, name) values ('rec-files', $1) returning name`, [pa]);
const subW2 = await as(W, `insert into storage.objects(bucket_id, name) values ('rec-files', $1) returning name`, ['R/' + uuid() + '/' + sa + '.jpg']);
const conAdj = J(await enviar(C1, r6, null, datos({ adjuntos: [{ path: pa, sha256: sa, mime: 'image/jpeg', size: 1000, nombre: 'transferencia.jpg' }] })));
const verC2 = await as(C2, `select count(*)::int from storage.objects where bucket_id = 'rec-files' and name = $1`, [pa]);
const verW = await as(WI, `select count(*)::int from storage.objects where bucket_id = 'rec-files' and name = $1`, [pa]);
const falso = await enviar(C1, uuid(), null, datos({ adjuntos: [{ path: 'R/' + uuid() + '/' + sa + '.jpg', sha256: sa, mime: 'image/jpeg', size: 1 }] }));
res('RX-22 comprobantes en almacenamiento PRIVADO: sube quien carga; lo ven el autor y Tesorería, NO otro comercial; un adjunto de otra ruta o no subido se rechaza',
  subA.ok && !subW2.ok && conAdj.ok !== false && verC2.v === 0 && verW.v === 1 && !falso.ok, { subA: subA.ok, subW2: subW2.err, verC2: verC2.v, verW: verW.v, falso: falso.err });

// ---------- alarma (circuito existente) ----------
const r7 = uuid(); J(await enviar(C1, r7, null, datos()));
await q(`select public.com_alarm_escalate_due()`);
const mis = async u => J(await as(u, `select public.com_my_alarms()::text`)).filter(a => a.sheet_key === 'RECIBO' && a.status === 'PENDIENTE_ATENCION');
const aW = await mis(WI), aG = await mis(G), aMX = await mis(MX), aC = await mis(C1);
const al7 = await one(`select * from public.com_alarms where order_ref = 'RECIBO X ' || (select lpad(number::text, 7, '0') from public.rec_receipts where id = $1)`, [r7]);
const att = J(await as(WI, `select public.com_alarm_attend($1, $2)::text`, [al7.id, al7.version]));
res('RX-23 alarma con el circuito existente: suena SOLO para Wilfredo (puede ATENDER); no escala; no le llega a Maxi; Gabriela no la tiene; el autor NO la recibe (sigue su recibo en Recibos y recibe avisos)',
  aW.length >= 1 && aW.every(a => a.ring && a.can_attend) && aG.length === 0 && aMX.length === 0 && aC.length === 0 && al7.escalated_to.length === 0 && att.ok === true,
  { aW: aW.map(a => [a.ring, a.can_attend]), aG: aG.map(a => a.ring), aMX: aMX.length, aC: aC.map(a => [a.ring, a.can_attend]), att });

// ---------- firmas obligatorias (decisión pendiente: configurable) ----------
await as(G, `select public.rec_set_config('{"require_signatures":true}'::jsonb)::text`);
const sinFirmas = await enviar(C1, uuid(), null, datos());
const conFirmas = await enviar(C1, uuid(), null, datos(), [firma('ENTREGA', 'A QA'), firma('RECIBE', 'B QA')]);
await as(G, `select public.rec_set_config('{"require_signatures":false}'::jsonb)::text`);
res('RX-24 firmas obligatorias (configurable): encendido, sin las dos firmas no se envía; con firmas sí', !sinFirmas.ok && /SIGNATURES_REQUIRED/.test(sinFirmas.err) && conFirmas.ok, { sinFirmas: sinFirmas.err });

// ---------- padrones ----------
await q(`insert into public.com_clients(erp_id, razon_social, doc_type, doc_number, doc_valid, cuit, email, status, search_text) values ('9900', 'CLIENTE RECIBO QA', 'CUIT', '30712345678', true, '30712345678', 'compras@cliente-recibo.invalid', 'ACTIVO', 'CLIENTE RECIBO QA') on conflict (erp_id) do nothing`);
await q(`insert into public.comm_collaborators(full_name, email, branch, sector) values ('Colaborador Recibo QA', 'colaborador@qa.invalid', 'MONTECASEROS', 'Caja') on conflict do nothing`);
const pc = J(await as(C1, `select public.rec_search_parties('recibo', 'CLIENTE')::text`)), pk = J(await as(C1, `select public.rec_search_parties('colaborador rec', 'COLABORADOR')::text`));
const pW = await as(W, `select public.rec_search_parties('recibo', 'CLIENTE')::text`);
res('RX-25 búsqueda en los padrones existentes (clientes y colaboradores) con el correo como SUGERENCIA; sin permiso no busca',
  pc.some(x => x.nombre === 'CLIENTE RECIBO QA' && x.email === 'compras@cliente-recibo.invalid') && pk.some(x => x.nombre === 'Colaborador Recibo QA') && !pW.ok, { pc, pk, pW: pW.err });

// ---------- Administración General resuelve en reemplazo de Tesorería (decisión del 23/12) ----------
const rA = uuid(); await enviar(C1, rA, null, datos({ concepto: 'Recibo para aprobar Administración (QA)' }));
const apG = await resolver(G, rA, 1, 'APROBAR');
const rowA = await one(`select status, resolved_by, resolved_as from public.rec_receipts where id = $1`, [rA]);
const evA = await one(`select detail->>'como' como from public.rec_events where receipt_id = $1 and kind = 'APROBADO'`, [rA]);
const ntG = await one(`select title from public.notifications where user_id = $1 and type = 'RECIBO' order by created_at desc limit 1`, [C1]);
const tardeW = await resolver(WI, rA, 1, 'RECHAZAR', 'tarde');
const detA = J(await as(C1, `select public.rec_detail($1)::text`, [rA]));
res('RX-30 Administración General aprueba en reemplazo de Tesorería: queda APROBADO con su usuario y el carácter ADMINISTRACION (también en el historial y el aviso al autor); Wilfredo después recibe CONFLICT',
  J(apG).resolved_as === 'ADMINISTRACION' && rowA.status === 'APROBADO' && rowA.resolved_by === G && rowA.resolved_as === 'ADMINISTRACION' && evA.como === 'ADMINISTRACION' && /Administración General/.test(ntG.title) && !tardeW.ok && /CONFLICT/.test(tardeW.err) && detA.resolved_as === 'ADMINISTRACION',
  { apG, rowA, evA, ntG, tardeW: tardeW.err });

// ---------- reaplicar y revertir ----------
const n0 = await one(`select (select count(*) from public.rec_receipts)::int r, (select count(*) from public.rec_versions)::int v, (select count(*) from public.rec_events)::int e`);
await q(readFileSync(MIG, 'utf8'));
const n1 = await one(`select (select count(*) from public.rec_receipts)::int r, (select count(*) from public.rec_versions)::int v, (select count(*) from public.rec_events)::int e, (select enabled from public.rec_settings) en, (select treasurer_id from public.rec_settings) t`);
res('RX-26 volver a aplicar la migración no cambia nada (idempotente): mismos recibos, versiones y movimientos; configuración intacta', n1.r === n0.r && n1.v === n0.v && n1.e === n0.e && n1.en === true && n1.t === WI, { n0, n1 });
await q(readFileSync(REV, 'utf8'));
const des = { role: await md5('public._com_alarm_role(public.com_alarms,uuid)'), view: await md5('public._com_alarm_view(public.com_alarms,uuid)') };
const n2 = await one(`select (select count(*) from public.rec_receipts)::int r, (select count(*) from public.rec_versions)::int v, (select count(*) from public.rec_signatures)::int s, (select count(*) from storage.objects where bucket_id = 'rec-files')::int o,
  (select enabled from public.rec_settings) en, to_regprocedure('public.rec_submit(uuid,integer,jsonb,jsonb,text,text,text)') f`);
res('RX-27 reversión: apaga, restaura EXACTAMENTE las funciones de alarma y quita las funciones; CONSERVA recibos, versiones, firmas y adjuntos', des.role === antes.role && des.view === antes.view && n2.r === n0.r && n2.v === n0.v && n2.s >= 4 && n2.o >= 2 && n2.en === false && n2.f === null, { antes, des, n2 });
res('RX-28 después de revertir, la alarma comercial existente se ve igual que antes de instalar', (await vista()) === vistaAntes, await vista());
await q(readFileSync(MIG, 'utf8'));
const n3 = await one(`select (select count(*) from public.rec_receipts)::int r, (select enabled from public.rec_settings) en`);
res('RX-29 reinstalar después de revertir: vuelve con los registros conservados y el interruptor APAGADO', n3.r === n0.r && n3.en === false, n3);

const ok = R.filter(r => r[1] === 'PASS').length;
console.log('TOTAL', ok, 'PASS /', R.length - ok, 'FAIL');
mkdirSync('QA/results', { recursive: true });
writeFileSync('QA/results/recibos_servidor.json', JSON.stringify({ fecha: new Date().toISOString(), total: R.length, pass: ok, pruebas: R }, null, 1));
await B.fin(); process.exit(ok === R.length ? 0 : 1);
