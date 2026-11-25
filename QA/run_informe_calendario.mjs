// SOLO PRUEBAS LOCALES · INFORME DIARIO: domingos y feriados nacionales · reloj SIMULADO (okd.reloj_simulado, solo superusuario) y correo SIMULADO
// (se emula el worker con las mismas RPC: prepare → seal → claim → finish; NINGUNA conexión SMTP). Datos ficticios.
import EmbeddedPostgres from './tooling/node_modules/embedded-postgres/dist/index.js';
import pg from './tooling/node_modules/pg/lib/index.js';
import {readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
const vars={};
const pre=s=>s.split('\n').map(l=>{if(l.startsWith('\\set ')){const m=l.match(/^\\set\s+(\w+)\s+(.+)$/);if(m)vars[m[1]]=m[2].trim().replace(/^'|'$/g,'');return ''}if(l.startsWith('\\'))throw Error('Metacomando '+l);return l}).join('\n').replace(/:'([A-Za-z0-9_]+)'/g,(_,k)=>"'"+vars[k].replaceAll("'","''")+"'");
const PORT=55447, PW='local-informe';
const server=new EmbeddedPostgres({databaseDir:'/tmp/okd-informe',port:PORT,user:'postgres',password:PW,persistent:false,createPostgresUser:true,postgresFlags:['-c','unix_socket_directories=','-c','listen_addresses=127.0.0.1'],initdbFlags:['--locale=C','--encoding=UTF8']});
const R=[]; const res=(name,ok,detail='')=>{R.push({name,ok:!!ok,detail:typeof detail==='string'?detail:JSON.stringify(detail)});};
const hex=n=>[...crypto.getRandomValues(new Uint8Array(n))].map(b=>b.toString(16).padStart(2,'0')).join('');
let c; const deliveries=[];
const AR=(day,hm)=>`${day} ${hm}:00-03`;   // hora de Mendoza (UTC-3)
async function setClock(conn,ts){ await conn.query("select set_config('okd.reloj_simulado',$1,false)",[ts]); }
const q1=async(conn,sql,args=[])=>(await conn.query(sql,args)).rows[0];
// worker SIMULADO: las mismas RPC y el mismo orden que daily-dispatch-worker.js; «enviar» = registrar la entrega (nunca SMTP)
async function worker(conn,{fail=new Set(),onClaim=null,max=20}={}){
  const p=(await q1(conn,'select public.daily_dispatch_prepare() r')).r; let sealed=null;
  if(p.state==='READY'){
    const files=[],missing=[]; for(const r of p.routes){ if(r.storage_path&&r.file_name) files.push({name:r.file_name,storage_path:r.storage_path,sha256:hex(32),bytes:100}); else missing.push({number:r.number,version:r.version}); }
    const snap={to:[p.recipients[0]],cc:p.recipients.slice(1),subject:'OK DESPACHO | Informe diario de despacho – '+p.day,html:'<p>x</p>',text:'x',files,missing,fingerprint:hex(32),messageId:'okd-daily-'+hex(16)+'@okaccesorios.com'};
    sealed=(await q1(conn,'select public.daily_dispatch_seal($1,$2::jsonb) r',[p.id,JSON.stringify(snap)])).r;
    // SOLO ENTORNO SIMULADO: seal crea a los destinatarios con next_at = now() REAL; con el reloj simulado en el pasado se fija a la hora SIMULADA
    // (equivale a que la fila se cree en ese instante; en producción reloj y now() coinciden)
    if(sealed===true) await conn.query("update public.daily_dispatch_recipients set next_at=public.daily_dispatch_clock() where batch_id=$1 and attempts=0",[p.id]);
  }
  const out={prepare:p.state,day:p.day||null,routes:(p.routes||[]).map(r=>r.number),sealed,sent:0,retry:0,claim:null};
  for(let i=0;i<max;i++){
    const j=(await q1(conn,'select public.daily_dispatch_claim() r')).r; out.claim=j.state;
    if(j.state!=='CLAIMED') break;
    const day=(await q1(conn,'select report_day::text d from public.daily_dispatch_batches where id=$1',[j.batch_id])).d;
    // = guard del worker justo antes de transmitir (V2): si el día ya no está habilitado, PENDIENTE sin envío
    if(onClaim) await onClaim(j);
    if((await q1(conn,'select public.daily_dispatch_can_send() ok')).ok!==true){ await conn.query('select public.daily_dispatch_finish($1,$2,$3,null,$4)',[j.id,j.token,'PENDING','NO_HABIL']);
      await conn.query("update public.daily_dispatch_recipients set next_at = public.daily_dispatch_clock() + interval '2 minutes' where id=$1",[j.id]); out.retry++; out.cortado=j.id; break; }
    if(fail.has(j.recipient)){ await conn.query('select public.daily_dispatch_finish($1,$2,$3,null,$4)',[j.id,j.token,'PENDING','SMTP_RATE_LIMIT']);
      // = daily_dispatch_finish (next_at = ahora + 2 minutos), con la hora SIMULADA
      await conn.query("update public.daily_dispatch_recipients set next_at = public.daily_dispatch_clock() + interval '2 minutes' where id=$1",[j.id]); out.retry++; break; }
    await conn.query('select public.daily_dispatch_finish($1,$2,$3,$4,null)',[j.id,j.token,'SENT','smtp:sim-'+hex(6)]);
    const hoy=(await q1(conn,"select (public.daily_dispatch_clock() at time zone 'America/Argentina/Mendoza')::date::text d")).d;
    deliveries.push({informe:day,destinatario:j.recipient,entregado:hoy}); out.sent++;
  }
  return out;
}
try{
  rmSync('/tmp/okd-informe',{recursive:true,force:true}); await server.initialise(); await server.start();
  c=new pg.Client({host:'127.0.0.1',port:PORT,user:'postgres',password:PW,database:'postgres'}); await c.connect();
  for(const f of ['QA/base_setup.sql','QA/storage_stub.sql']) await c.query(pre(readFileSync(f,'utf8')));
  await c.query(readFileSync('propuestas/informe_diario/INTEGRACION_PENDIENTE.sql','utf8'));
  await c.query(readFileSync('supabase/migrations/20261120121000_daily_dispatch_allow_report_without_pending_pdfs.sql','utf8'));
  const md=async s=>(await q1(c,"select md5(pg_get_functiondef($1::regprocedure)) m",[s])).m;
  res('IC-00 base local = PRODUCCIÓN (huellas de prepare y claim instaladas)', (await md('public.daily_dispatch_prepare()'))==='92054f00c2f8421e9f04f71093114e4f' && (await md('public.daily_dispatch_claim()'))==='4d78ef2ef86c4ea46573e049ce74dc2c');
  await c.query(readFileSync('propuestas/informe_diario/20261124_CALENDARIO_FERIADOS.sql','utf8'));
  // configuración ficticia: hora GUARDADA en Configuración (21:00, como producción), 3 destinatarios ficticios, informe activo desde el 01/11
  await c.query(`insert into public.notification_settings(id) values('DEFAULT') on conflict do nothing;
    update public.notification_settings set sheet_email_enabled=true, sheet_email_time='21:00', sheet_email_recipients=array['uno@qa.invalid','dos@qa.invalid','tres@qa.invalid'] where id='DEFAULT';
    update public.daily_dispatch_control set enabled=true, cutover_day='2026-06-01', max_mime_bytes=1000000 where id='DEFAULT';
    insert into public.carriers(id,name,kind) values('aaaaaaaa-0000-0000-0000-000000000001','TRANSPORTE FICTICIO','INTERNO') on conflict do nothing;`);
  // SOLO ENTORNO SIMULADO: las hojas de los datos base de Work (publicadas con la hora REAL) no forman parte de esta prueba
  await c.query("update public.routes set published_at=null, dispatched_at=null where coalesce(number,'') not like 'QA-%'");
  const hoja=async(num,ts,{pdf=true}={})=>{ const r=await q1(c,`insert into public.routes(number,version,operational_status,dispatch_mode,published_at,carrier_id,sheet_snapshot)
      values($1,1,'PUBLICADA','APP',$2::timestamptz,'aaaaaaaa-0000-0000-0000-000000000001','{}'::jsonb) returning id`,[num,ts]);
    if(pdf) await c.query(`insert into public.route_pdfs(route_id,route_version,route_number,file_name,storage_path,status) values($1,1,$2,$3,$4,'OK')`,[r.id,num,num+'.pdf','qa/'+num+'.pdf']); return r.id; };
  // hojas ficticias: viernes, sábado (antes y DESPUÉS del corte), domingo, lunes feriado y martes
  await hoja('QA-VIE',AR('2026-11-20','10:00')); await hoja('QA-SAB-1',AR('2026-11-21','15:00')); await hoja('QA-SAB-2',AR('2026-11-21','22:30'));
  await hoja('QA-DOM',AR('2026-11-22','12:00')); await hoja('QA-LUN',AR('2026-11-23','10:00')); await hoja('QA-MAR',AR('2026-11-24','11:00'));
  const M=[]; const corrida=async(fecha,hm,esperado,opts={})=>{ await setClock(c,AR(fecha,hm)); const before=deliveries.length; const o=await worker(c,opts);
    M.push({fecha,hora:hm,esperado,prepare:o.prepare,claim:o.claim,hojas:o.routes,entregas:deliveries.length-before,reintentos:o.retry}); return o; };
  // ===== matriz de fechas (21:00 de Mendoza; el domingo 22 a las 21:00 en UTC ya es lunes) =====
  const vie=await corrida('2026-11-20','21:00','ENVIAR (el feriado del 20/11 se observa el lunes 23)');
  const sab=await corrida('2026-11-21','21:00','ENVIAR · un destinatario falla (pendiente)',{fail:new Set(['dos@qa.invalid'])});
  const sab2=await corrida('2026-11-21','21:05','siguiente ronda del sábado (el destinatario sigue fallando)',{fail:new Set(['dos@qa.invalid'])});
  const pendSab=(await q1(c,"select r.state from public.daily_dispatch_recipients r join public.daily_dispatch_batches b on b.id=r.batch_id where b.report_day='2026-11-21' and r.recipient='dos@qa.invalid'")).state;   // al CIERRE del sábado
  const _=0; const dom=await corrida('2026-11-22','21:00','OMITIR domingo (en UTC ya es lunes 23 00:00)');
  const dom2=await corrida('2026-11-22','23:59','OMITIR domingo · reintento del pendiente del sábado');
  const lun=await corrida('2026-11-23','21:00','OMITIR feriado nacional trasladado · reintento del pendiente');
  const mar=await corrida('2026-11-24','21:00','ENVIAR un único consolidado + retomar el pendiente del sábado');
  const mar2=await corrida('2026-11-24','21:10','segunda ejecución del programador el mismo día: sin duplicar');
  res('IC-01 viernes 20/11 21:00: se ENVÍA (el feriado del 20/11 se observa el lunes 23) a los 3 destinatarios con su hoja', vie.prepare==='READY' && vie.sealed===true && vie.sent===3 && vie.routes.join()==='QA-VIE', vie);
  const sabEnt=deliveries.filter(x=>x.informe==='2026-11-21'&&x.entregado==='2026-11-21').map(x=>x.destinatario).sort();
  res('IC-02 sábado 21/11: se ENVÍA (sábado habilitado); dos destinatarios lo reciben el sábado y el tercero queda PENDIENTE por falla transitoria',
      sab.prepare==='READY' && sab.routes.join()==='QA-SAB-1' && sabEnt.join()==='tres@qa.invalid,uno@qa.invalid' && (sab.retry+sab2.retry)>=1
      && pendSab==='PENDING', {entregados_sabado:sabEnt, dos_al_cierre_del_sabado:pendSab});
  res('IC-03 domingo 22/11 a las 21:00 de Mendoza (00:00 del lunes en UTC) y a las 23:59: se OMITE — NO_HABIL en prepare y en claim, CERO correos (tampoco el reintento del sábado)',
      dom.prepare==='NO_HABIL' && dom.claim==='NO_HABIL' && dom2.prepare==='NO_HABIL' && dom2.claim==='NO_HABIL' && M.filter(x=>x.fecha==='2026-11-22').every(x=>x.entregas===0), {dom:dom.prepare,dom2:dom2.prepare});
  res('IC-04 lunes 23/11: se OMITE por feriado nacional trasladado (Día de la Soberanía) — CERO correos, tampoco el reintento', lun.prepare==='NO_HABIL' && lun.claim==='NO_HABIL' && M.filter(x=>x.fecha==='2026-11-23').every(x=>x.entregas===0), lun);
  const porInf=(d)=>deliveries.filter(x=>x.informe===d);
  const marHojas=(await c.query("select string_agg(route_number,',' order by route_number) h from public.daily_dispatch_batch_routes r join public.daily_dispatch_batches b on b.id=r.batch_id where b.report_day='2026-11-24'")).rows[0].h;
  res('IC-05 martes 24/11: UN único consolidado que incluye UNA vez las hojas pendientes (sábado post-corte, DOMINGO, LUNES feriado y martes) sin repetir las ya informadas; el pendiente del sábado se ENTREGA UNA sola vez, recién el martes (cero correos domingo y lunes)',
      marHojas==='QA-DOM,QA-LUN,QA-MAR,QA-SAB-2' && porInf('2026-11-24').length===3 && porInf('2026-11-21').filter(x=>x.destinatario==='dos@qa.invalid').length===1 && porInf('2026-11-21').length===3
      && porInf('2026-11-21').find(x=>x.destinatario==='dos@qa.invalid').entregado==='2026-11-24' && !deliveries.some(x=>['2026-11-22','2026-11-23'].includes(x.entregado))
      && (await q1(c,"select count(*)::int n from public.daily_dispatch_batches where report_day in ('2026-11-22','2026-11-23')")).n===0 && mar2.sent===0,
      {hojas_martes:marHojas, entregas_sabado:porInf('2026-11-21').length, entregas_martes:porInf('2026-11-24').length, segunda_ejecucion:mar2});
  res('IC-06 hojas ya informadas NO se repiten: cada hoja figura en UN solo informe', (await q1(c,"select count(*)::int n from (select route_id from public.daily_dispatch_batch_routes group by route_id having count(*)>1) x")).n===0);
  // ===== diciembre: no laborable turístico (habilitado) y feriado nacional =====
  const d7=await corrida('2026-12-07','21:00','ENVIAR · día no laborable turístico (habilitado), aunque no haya hojas');
  const d8=await corrida('2026-12-08','21:00','OMITIR · feriado nacional (Inmaculada Concepción)');
  res('IC-07 lunes 07/12 (no laborable TURÍSTICO): se ENVÍA — y sin hojas igual sale el informe «sin movimientos»', d7.prepare==='READY' && d7.sealed===true && d7.sent===3 && d7.routes.length===0, d7);
  res('IC-08 martes 08/12 (feriado nacional): se OMITE', d8.prepare==='NO_HABIL' && M.at(-1).entregas===0, d8);
  // ===== feriado nacional EXTRAORDINARIO y feriados territoriales (DNU 1103/2026) — en una base con el reloj antes del 20/11 =====
  const st=async d=>(await q1(c,'select public.daily_dispatch_day_status($1::date) r',[d])).r;
  const s9=await st('2026-11-09'), s10=await st('2026-11-10'), s11=await st('2026-11-11'), s20=await st('2026-11-20'), s21=await st('2026-11-21'), s23m=await st('2026-03-23'), s10j=await st('2026-07-10'), s15j=await st('2026-06-15'), s17j=await st('2026-06-17');
  res('IC-09 calendario: 09/11 feriado NACIONAL extraordinario (DNU 1103/2026) OMITIR; 10/11 y 11/11 territoriales HABILITADOS; 20/11 HABILITADO (se traslada); sábado HABILITADO; turísticos 23/3 y 10/7 HABILITADOS; Güemes se observa el 15/6 (no el 17/6)',
      !s9.habil && s9.tipo==='EXTRAORDINARIO' && s10.habil && s11.habil && s20.habil && s21.habil && s23m.habil && s10j.habil && !s15j.habil && s17j.habil, {s9,s10,s11,s15j,s17j});
  // ===== PDF faltante y horario de Configuración (17:30) =====
  await c.query("update public.notification_settings set sheet_email_time='17:30' where id='DEFAULT'");
  await hoja('QA-SIN-PDF',AR('2026-12-09','09:00'),{pdf:false});
  const a=await corrida('2026-12-09','17:20','ANTES del horario guardado (17:30): nada'); const b1=await corrida('2026-12-09','17:31','espera el PDF (5 minutos de tolerancia)'); const b2=await corrida('2026-12-09','17:36','PDF faltante: se envía igual marcándolo');
  const miss=(await q1(c,"select snapshot->'missing' m from public.daily_dispatch_batches where report_day='2026-12-09'")).m;
  res('IC-10 HORARIO de Configuración respetado (17:30, sin horas fijas) y PDF FALTANTE tolerado: antes del corte nada; espera 5 min; después se envía marcando la hoja como pendiente',
      a.prepare==='BEFORE_CUTOFF' && b1.prepare==='WAIT_PDF' && b2.prepare==='READY' && b2.sent===3 && JSON.stringify(miss)==='[{"number":"QA-SIN-PDF","version":1}]', {a:a.prepare,b1:b1.prepare,b2:b2.prepare,missing:miss});
  // ===== DOS ejecuciones simultáneas del programador (dos conexiones reales) =====
  await hoja('QA-CONC',AR('2026-12-10','09:00'));
  const mk=async()=>{const x=new pg.Client({host:'127.0.0.1',port:PORT,user:'postgres',password:PW,database:'postgres'}); await x.connect(); await setClock(x,AR('2026-12-10','17:40')); return x;};
  const k1=await mk(), k2=await mk(); const n0=deliveries.length;
  const [o1,o2]=await Promise.all([worker(k1),worker(k2)]); await k1.end(); await k2.end();
  const conc=deliveries.slice(n0); const porDest=new Map(); conc.forEach(x=>porDest.set(x.destinatario,(porDest.get(x.destinatario)||0)+1));
  res('IC-11 DOS programadores A LA VEZ: un solo informe del día y UNA entrega por destinatario',
      (await q1(c,"select count(*)::int n from public.daily_dispatch_batches where report_day='2026-12-10'")).n===1 && conc.length===3 && [...porDest.values()].every(v=>v===1), {o1:o1.prepare,o2:o2.prepare,entregas:conc.length});
  // ===== cobertura del calendario y alerta =====
  const cov=async d=>(await q1(c,'select public.daily_dispatch_calendar_status($1::date) r',[d])).r;
  // ===== HALLAZGO 4 (V2) · año SIN calendario: viernes 01/01/2027 → RETENIDO + aviso VISIBLE a Administración; al cargarlo se retoma =====
  const nov=await cov('2026-11-20');
  await hoja('QA-ENE-1',AR('2027-01-01','10:00')); await hoja('QA-ENE-2',AR('2027-01-02','10:00'));
  const v1=await corrida('2027-01-01','21:00','RETENER · año 2027 sin calendario (y además Año Nuevo)');
  const v1b=await corrida('2027-01-01','21:30','RETENER · segunda ejecución del mismo día (un solo aviso)');
  const s1=await corrida('2027-01-02','21:00','RETENER · sábado, todavía sin calendario 2027');
  const avisos=(await c.query("select n.body from public.notifications n join public.profiles p on p.id=n.user_id where n.type='INFORME_DIARIO_CALENDARIO' and p.role='ADMIN' order by n.created_at")).rows.map(x=>x.body);
  const admins=(await q1(c,"select count(*)::int n from public.profiles where role='ADMIN' and status='ACTIVO'")).n;
  const ret01=avisos.filter(b=>b.startsWith('RETENIDO 01/01/2027')).length, ret02=avisos.filter(b=>b.startsWith('RETENIDO 02/01/2027')).length, prox=avisos.filter(b=>b.startsWith('FALTA 2027')).length;
  res('IC-12 AÑO SIN CALENDARIO (V2): viernes 01/01/2027 y sábado 02/01 → informe RETENIDO (NO_HABIL · SIN_CALENDARIO), cero correos y AVISO VISIBLE en la campana de cada Administrador (uno por día retenido; el aviso previo «falta 2027», una sola vez)',
      nov.alerta==='FALTA_CALENDARIO_PROXIMO_ANIO' && v1.prepare==='NO_HABIL' && v1.claim==='NO_HABIL' && v1b.prepare==='NO_HABIL' && s1.prepare==='NO_HABIL'
      && M.filter(x=>x.fecha.startsWith('2027-01-0')).every(x=>x.entregas===0) && admins>0 && ret01===admins && ret02===admins && prox===admins
      && (await q1(c,"select count(*)::int n from public.daily_dispatch_batches where report_day between '2027-01-01' and '2027-01-02'")).n===0,
      {admins, avisos_01:ret01, avisos_02:ret02, aviso_previo:prox, ejemplo:avisos.find(b=>b.startsWith('RETENIDO'))?.slice(0,140)});
  // se CARGA el calendario 2027 (mecanismo por año) y se retoma en la próxima fecha habilitada: sábado 02/01 a las 22:00
  await c.query(`select public.ar_holidays_load_year(2027, '[{"day":"2027-01-01","name":"Año Nuevo","kind":"INAMOVIBLE","norma":"Ley 27.399"}]'::jsonb, 'calendario de PRUEBA (ficticio parcial)', 'Ley 27.399')`);
  const s2=await corrida('2027-01-02','22:00','ENVIAR · calendario cargado: se retoma el sábado 02/01 (Año Nuevo sigue omitido)');
  const s3=await corrida('2027-01-02','22:10','segunda ejecución: sin duplicar');
  const hojasEne=(await q1(c,"select string_agg(route_number,',' order by route_number) h from public.daily_dispatch_batch_routes r join public.daily_dispatch_batches b on b.id=r.batch_id where b.report_day='2027-01-02'")).h;
  res('IC-17 CALENDARIO CARGADO (V2): se retoma en la PRÓXIMA fecha habilitada (sábado 02/01) con UN informe que incluye UNA vez las hojas retenidas (01/01 y 02/01), sin perder ninguna ni duplicar correos',
      s2.prepare==='READY' && s2.sent===3 && hojasEne==='QA-ENE-1,QA-ENE-2' && s3.sent===0 && (await st('2027-01-01')).habil===false && (await st('2027-01-02')).habil===true,
      {s2:s2.prepare, hojas:hojasEne, entregas:s2.sent, segunda:s3.prepare});
  // ===== HALLAZGO 3 (V2) · envío que CRUZA la medianoche: sábado 10/10 23:59 → domingo 00:00; lunes 12/10 feriado → sale el martes 13/10 =====
  const oc1=await corrida('2026-10-10','21:00','sábado: se SELLA el informe; la ronda se corta en el primer destinatario',{max:0});
  let tomado=null;
  const oc2=await corrida('2026-10-10','23:59','TOMADO el sábado 23:59; al TRANSMITIR ya es domingo 00:00 → PENDIENTE',{max:1,onClaim:async j=>{ tomado=j; await setClock(c,AR('2026-10-11','00:00')); }});
  const filaTomada=tomado?(await q1(c,"select state, last_error, attempts from public.daily_dispatch_recipients where id=$1",[tomado.id])):null;
  const oc3=await corrida('2026-10-11','12:00','domingo: NO_HABIL, nada sale');
  const oc4=await corrida('2026-10-12','21:00','lunes feriado: NO_HABIL, nada sale');
  const oc5=await corrida('2026-10-13','21:00','martes: sale UNA vez (misma clave por destinatario)');
  const oc6=await corrida('2026-10-13','21:20','segunda ejecución del martes: sin duplicar');
  const ent10=deliveries.filter(x=>x.informe==='2026-10-10'); const delTomado=tomado?ent10.filter(x=>x.destinatario===tomado.recipient):[];
  const filaFinal=tomado?(await q1(c,"select state, attempts, (select count(*)::int from public.daily_dispatch_recipients x where x.batch_id=r.batch_id and x.recipient=r.recipient) filas from public.daily_dispatch_recipients r where id=$1",[tomado.id])):null;
  res('IC-16 MEDIANOCHE (V2): tomado el sábado 23:59 y transmitido el domingo 00:00 → PENDIENTE sin envío; domingo y lunes feriado CERO correos; el martes sale UNA sola vez por destinatario, con la MISMA fila/clave',
      oc1.sealed===true && tomado && filaTomada?.state==='PENDING' && filaTomada?.last_error==='NO_HABIL' && oc2.sent===0 && oc3.sent===0 && oc4.sent===0
      && M.filter(x=>['2026-10-11','2026-10-12'].includes(x.fecha)).every(x=>x.entregas===0) && delTomado.length===1 && delTomado[0].entregado==='2026-10-13'
      && ent10.length===3 && new Set(ent10.map(x=>x.destinatario)).size===3 && filaFinal?.state==='SENT' && filaFinal?.filas===1 && oc6.sent===0,
      {tomado:tomado?.recipient, al_cortar:filaTomada, entregado:delTomado[0]?.entregado, fila_final:filaFinal});
  // ===== actualización por año (mecanismo) =====
  await c.query(`select public.ar_holidays_load_year(2027, '[{"day":"2027-01-01","name":"Año Nuevo","kind":"INAMOVIBLE","norma":"Ley 27.399"}]'::jsonb, 'https://www.argentina.gob.ar/jefatura/feriados-nacionales-2027 (ejemplo)', 'Ley 27.399')`);
  const snapshot = async () => (await c.query("select to_jsonb(y) as year, (select jsonb_agg(to_jsonb(h) order by day) from public.ar_national_holidays h where year=2027) as days from public.ar_holiday_years y where year=2027")).rows;
  const previous = await snapshot();
  for (const value of [null,'null','[]','{}']) {
    let rejected=false;
    try { await c.query("select public.ar_holidays_load_year(2027,$1::jsonb,'test','test')",[value]); }
    catch (err) { rejected=err.message.includes('FERIADOS_REQUERIDOS'); }
    if (!rejected || JSON.stringify(await snapshot())!==JSON.stringify(previous)) throw Error('Se alteró el calendario tras una carga inválida');
  }
  let bad; try{ await c.query(`select public.ar_holidays_load_year(2027, '[{"day":"2028-01-01","name":"x","kind":"INAMOVIBLE","norma":"x"}]'::jsonb, 'f', 'n')`); bad='SIN ERROR'; }catch(e){ bad=e.message; }
  res('IC-13 ACTUALIZACIÓN por año: se carga un año completo con su fuente y deja de alertar; datos de otro año o sin norma se RECHAZAN',
      (await cov('2027-01-04')).alerta===null && (await st('2027-01-01')).habil===false && (await st('2027-01-04')).habil===true && /FERIADO_INVALIDO/.test(bad), {bad:bad.slice(0,60)});
  // ===== reloj: service_role NO puede simularlo =====
  const sr=await (async()=>{ await c.query('begin'); await c.query("set local role service_role"); await c.query("select set_config('okd.reloj_simulado','2030-01-01 00:00-03',true)"); const r=await q1(c,"select public.daily_dispatch_clock() < '2029-01-01'::timestamptz ok"); await c.query('rollback'); return r.ok; })();
  res('IC-14 el reloj SIMULADO solo funciona para un superusuario: service_role (producción) usa SIEMPRE la hora real', sr===true);
  // ===== reversión exacta =====
  const n0b=(await q1(c,"select (select count(*) from public.daily_dispatch_batches)::int b,(select count(*) from public.daily_dispatch_recipients)::int r")).b;
  await c.query(readFileSync('propuestas/informe_diario/REVERSION_20261124_CALENDARIO_FERIADOS.sql','utf8'));
  const okRev=(await md('public.daily_dispatch_prepare()'))==='92054f00c2f8421e9f04f71093114e4f' && (await md('public.daily_dispatch_claim()'))==='4d78ef2ef86c4ea46573e049ce74dc2c'
    && (await q1(c,"select to_regclass('public.ar_national_holidays') is null g")).g && (await q1(c,"select count(*)::int b from public.daily_dispatch_batches")).b===n0b;
  let again; try{ await c.query(readFileSync('propuestas/informe_diario/REVERSION_20261124_CALENDARIO_FERIADOS.sql','utf8')); again='SIN ERROR'; }catch(e){ await c.query('rollback').catch(()=>{}); again=e.message; }
  await c.query(readFileSync('propuestas/informe_diario/20261124_CALENDARIO_FERIADOS.sql','utf8'));
  let twice; try{ await c.query(readFileSync('propuestas/informe_diario/20261124_CALENDARIO_FERIADOS.sql','utf8')); twice='SIN ERROR'; }catch(e){ await c.query('rollback').catch(()=>{}); twice=e.message; }
  res('IC-15 REVERSIÓN exacta (huellas instaladas), conserva informes y destinatarios; segunda reversión y doble aplicación detenidas; reaplicable', okRev && /NADA_QUE_REVERTIR/.test(again) && /YA_APLICADA/.test(twice), {again:again.slice(0,30),twice:twice.slice(0,20)});
  writeFileSync('QA/results/matriz_informe_diario.json', JSON.stringify(M,null,1));
  console.log('MATRIZ'); for(const x of M) console.log(`  ${x.fecha} ${x.hora} · esperado: ${x.esperado} · prepare=${x.prepare} · claim=${x.claim} · hojas=[${x.hojas.join(',')}] · entregas=${x.entregas}${x.reintentos?' · reintentos='+x.reintentos:''}`);
}catch(e){ res('IC-XX ERROR',false,String(e.message).slice(0,300)+' · '+String(e.where||'').slice(0,200)); }
finally{ try{await c.end();}catch{} await server.stop(); }
for(const r of R) console.log((r.ok?'PASS':'FAIL')+' | '+r.name+' | '+r.detail.slice(0,240));
console.log('INFORME DIARIO',R.filter(r=>r.ok).length,'/',R.length); process.exitCode=R.every(r=>r.ok)?0:1;
