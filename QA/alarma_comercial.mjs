// SOLO PRUEBAS LOCALES · «Solicitar aprobación urgente» desde Comercial (20261204000100). Lo llama QA/run_correcciones.mjs con OKD_ALARMA_COMERCIAL=1,
// con la migración ya aplicada y DESPUÉS de las suites vigentes de la alarma de Despacho. Datos y destinatarios FICTICIOS.
import pg from './tooling/node_modules/pg/lib/index.js';
import { readFileSync } from 'node:fs';
const CFG = { host: '127.0.0.1', port: 55449, user: 'postgres', password: 'local-commercial-qa', database: 'postgres' };
const C1 = 'c0000000-0000-0000-0000-0000000000c1', O = 'e0000000-0000-0000-0000-000000000006', W = 'c0000000-0000-0000-0000-0000000000a1', GB = 'c0000000-0000-0000-0000-0000000000a3';
const PROD = { raise: '533cf731fcace42af558842a72d1de34', role: '05028680609e01d0804f72ed66fe9e37', state: 'b3d3e80dfacd7fbd29ad6612033608b7', attend: 'd0e086d356e05e2d042affd1d22484dd' };
const MIG = 'propuestas/comercial/20261204000100_comercial_alarma_desde_comercial.sql', REV = 'propuestas/comercial/REVERSION_ALARMA_DESDE_COMERCIAL.sql';
export async function runAlarmaComercial(c, pre) {
  await c.query(pre(readFileSync('QA/extra_alarma_comercial.sql', 'utf8')));
  const out = (await c.query('select name, ok, detail from mc_checks order by name')).rows;
  const one = async q => (await c.query(q)).rows[0];
  const mk = async () => { const k = new pg.Client(CFG); await k.connect(); return k; };
  // la llamada retiene su transacción (pg_sleep) para que la otra se SOLAPE de verdad
  const call = (k, u, sql, hold) => (async () => { const t0 = Date.now(); await k.query('begin'); await k.query(`select tst.u('${u}')`); await k.query('set local role authenticated');
    let v; try { v = (await k.query(`select (${sql})::text r`)).rows[0].r; } catch (e) { v = 'ERR ' + e.message; }
    const ms = Date.now() - t0; if (hold) await k.query('select pg_sleep(1.2)'); await k.query('commit'); return { v, ms }; })();
  const J = x => { try { return JSON.parse(x); } catch (e) { return { raw: String(x).slice(0, 120) }; } };
  // ===== MC-C1 · COMERCIAL y DESPACHO tocan el botón AL MISMO TIEMPO (dos conexiones reales, misma autorización, operaciones distintas) =====
  await c.query(`select pg_temp.mc_new('mc-conc-1', 'FINANCIACION')`);
  const req = (await one(`select id from public.com_requests where op_id = 'mc-conc-1'`)).id;
  let k1 = await mk(), k2 = await mk();
  let p1 = call(k1, C1, `public.com_alarm_raise_request('${req}', 'Comercial y Despacho a la vez sobre la misma autorización', 'mc-conc-c')`, true);
  await new Promise(z => setTimeout(z, 250));
  let p2 = call(k2, O, `public.com_alarm_raise_request('${req}', 'Comercial y Despacho a la vez sobre la misma autorización', 'mc-conc-o')`, false);
  let [a, b] = await Promise.all([p1, p2]);
  const ja = J(a.v), jb = J(b.v);
  const n = await one(`select count(*)::int n, count(*) filter (where status = 'PENDIENTE_ATENCION')::int act from public.com_alarms where request_id = '${req}'`);
  const avisos = await one(`select count(*)::int n from public.com_alarm_events e join public.com_alarms a on a.id = e.alarm_id where a.request_id = '${req}' and e.kind = 'NOTIFICADO'`);
  out.push({ name: 'MC-C1 COMERCIAL y DESPACHO tocan «Solicitar aprobación urgente» AL MISMO TIEMPO (dos conexiones reales): UNA alarma, UN solo aviso inicial (al aprobador asignado); la segunda llamada ESPERA y recibe la activa con quién la pidió',
    ok: n.n === 1 && n.act === 1 && avisos.n === 1 && ja.existing === false && jb.existing === true && jb.id === ja.id && /Comercial Montecaseros/.test(jb.raised_by || '') && b.ms >= 700,
    detail: `alarmas=${n.n} avisos=${avisos.n} · espera de la 2.ª=${b.ms} ms · ${JSON.stringify({ c: { ok: ja.ok, existing: ja.existing, origen: ja.initial_source }, d: { ok: jb.ok, existing: jb.existing, raised_by: jb.raised_by } })}` });
  // ===== MC-C2 · dos ejecuciones del ESCALAMIENTO a la vez (reloj simulado): UN solo escalamiento y UN aviso por destinatario =====
  await c.query(`update public.com_alarms set escalate_at = now() - interval '1 second' where id = '${ja.id}'`);
  const esc = (k, hold) => (async () => { await k.query('begin'); const r = (await k.query('select public.com_alarm_escalate_due() n')).rows[0].n; if (hold) await k.query('select pg_sleep(1.2)'); await k.query('commit'); return r; })();
  p1 = esc(k1, true); await new Promise(z => setTimeout(z, 250)); p2 = esc(k2, false);
  const [e1, e2] = await Promise.all([p1, p2]);
  const ev = await one(`select count(*) filter (where kind = 'ESCALADA')::int esc, count(*) filter (where kind = 'NOTIFICADO' and recipient_id = '${GB}')::int gb from public.com_alarm_events where alarm_id = '${ja.id}'`);
  out.push({ name: 'MC-C2 DOS ejecuciones del escalamiento A LA VEZ (reloj simulado, conexiones reales): la alarma escala UNA sola vez y el destinatario de escalamiento recibe UN aviso',
    ok: e1 + e2 >= 1 && ev.esc === 1 && ev.gb === 1, detail: `tarea1=${e1} tarea2=${e2} · ESCALADA=${ev.esc} · avisos a GB=${ev.gb}` });
  // ===== MC-C3 · DECIDIR mientras se pide la urgencia (carrera): el resultado es coherente — o se rechaza (NOT_PENDING) o la alarma queda FINALIZADA =====
  await c.query(`select pg_temp.mc_new('mc-conc-3', 'ECHEQ')`);
  const req3 = (await one(`select id, version from public.com_requests where op_id = 'mc-conc-3'`));
  p1 = call(k1, W, `public.com_decide('${req3.id}', ${req3.version}, 'APROBAR', null, null)`, true); await new Promise(z => setTimeout(z, 250));
  p2 = call(k2, C1, `public.com_alarm_raise_request('${req3.id}', 'Pido urgencia justo cuando se aprueba', 'mc-conc-3c')`, false);
  [a, b] = await Promise.all([p1, p2]);
  const j3 = J(b.v), act3 = await one(`select count(*) filter (where status = 'PENDIENTE_ATENCION')::int act, count(*)::int n from public.com_alarms where request_id = '${req3.id}'`);
  out.push({ name: 'MC-C3 se APRUEBA mientras el Comercial pide la urgencia (conexiones reales): la urgencia espera la decisión y responde NOT_PENDING; no queda ninguna alarma activa ni aviso para algo resuelto',
    ok: /APROBADA/.test(a.v) && j3.code === 'NOT_PENDING' && act3.act === 0 && act3.n === 0 && b.ms >= 700, detail: `espera=${b.ms} ms · ${String(b.v).slice(0, 120)}` });
  await k1.end(); await k2.end();
  // ===== MC-R · REVERSIÓN exacta y reaplicación =====
  const md5 = async () => one(`select md5(pg_get_functiondef('public.com_alarm_raise_request(uuid,text,text)'::regprocedure)) raise, md5(pg_get_functiondef('public._com_alarm_role(public.com_alarms,uuid)'::regprocedure)) role,
    md5(pg_get_functiondef('public.com_request_alarm(uuid)'::regprocedure)) state, md5(pg_get_functiondef('public.com_alarm_attend(uuid,integer)'::regprocedure)) attend`);
  const cnt = () => one(`select (select count(*) from public.com_alarms)::int a, (select count(*) from public.com_alarm_events)::int e, (select count(*) from public.com_alarms where status = 'CANCELADA')::int canc`);
  const tryq = async sql => { try { await c.query(sql); return 'SIN ERROR'; } catch (e) { await c.query('rollback').catch(() => {}); return e.message; } };
  const n0 = await cnt(), bloq = await tryq(readFileSync(REV, 'utf8')), nB = await cnt();
  // se atienden (función REAL) las alarmas activas pedidas por Comercial y recién ahí se revierte
  for (const x of (await c.query(`select id, initial_user from public.com_alarms a where status = 'PENDIENTE_ATENCION' and sheet_key = 'AUTORIZACION' and not public.user_has_perm(raised_by, 'com.track')`)).rows)
    await c.query(`select pg_temp.mc_u('${x.initial_user}', format('select public.com_alarm_attend(%L, 1)::text', '${x.id}'))`);
  const rev1 = await tryq(readFileSync(REV, 'utf8')), m1 = await md5(), n1 = await cnt();
  const gone = (await one(`select to_regprocedure('public._com_alarm_close_on_resolution()') is null and to_regprocedure('public._com_alarm_delivery(public.com_alarms)') is null
    and not exists (select 1 from pg_trigger where tgname = 'trg_com_alarm_close_on_resolution') g`)).g;
  const again = await tryq(readFileSync(REV, 'utf8')), reap = await tryq(readFileSync(MIG, 'utf8')), twice = await tryq(readFileSync(MIG, 'utf8')), rev2 = await tryq(readFileSync(REV, 'utf8')), m2 = await md5();
  const exact = JSON.stringify(m1) === JSON.stringify(PROD) && JSON.stringify(m2) === JSON.stringify(PROD);
  out.push({ name: 'MC-R REVERSIÓN: con alarmas activas pedidas por Comercial se BLOQUEA sin tocar datos; atendidas, restaura las 4 funciones EXACTAS (huellas de producción), quita disparador y funciones nuevas y CONSERVA alarmas e historial; 2.ª reversión y doble aplicación se detienen; reaplicable',
    ok: /REVERSION_BLOQUEADA/.test(bloq) && JSON.stringify(n0) === JSON.stringify(nB) && rev1 === 'SIN ERROR' && exact && gone && n1.a === n0.a && n1.canc === n0.canc && n1.e >= n0.e
      && /NADA_QUE_REVERTIR/.test(again) && reap === 'SIN ERROR' && /YA_APLICADA/.test(twice) && rev2 === 'SIN ERROR',
    detail: `bloqueo=${bloq.slice(0, 40)} · huellas=${exact ? 'exactas' : JSON.stringify(m1)} · alarmas ${n0.a}→${n1.a} (canceladas ${n0.canc}→${n1.canc}) · 2.ª=${again.slice(0, 25)} · doble=${twice.slice(0, 20)}` });
  return out;   // queda REVERTIDA: las pruebas siguientes de run_correcciones (reversión de 001300) corren sobre las funciones originales
}
