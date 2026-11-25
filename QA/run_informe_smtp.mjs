// SOLO PRUEBAS LOCALES · INFORME DIARIO con el TRANSPORTE SMTP REAL (smtp-transport.js vía commercialDelivery y el worker REAL)
// contra un SERVIDOR SMTP SIMULADO en un socket TCP local (TLS SIMULADO: el STARTTLS se negocia; el canal sigue en texto plano).
// Ningún correo real: el servidor solo cuenta bytes. Reloj de la base simulado (okd.reloj_simulado, superusuario).
import EmbeddedPostgres from './tooling/node_modules/embedded-postgres/dist/index.js';
import pg from './tooling/node_modules/pg/lib/index.js';
import {readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import net from 'node:net';
import { sendDailyDispatch } from '../supabase/functions/_shared/daily-dispatch-worker.js';
const vars={};
const pre=s=>s.split('\n').map(l=>{if(l.startsWith('\\set ')){const m=l.match(/^\\set\s+(\w+)\s+(.+)$/);if(m)vars[m[1]]=m[2].trim().replace(/^'|'$/g,'');return ''}if(l.startsWith('\\'))throw Error('Metacomando '+l);return l}).join('\n').replace(/:'([A-Za-z0-9_]+)'/g,(_,k)=>"'"+vars[k].replaceAll("'","''")+"'");
const PORT=55447, PW='local-smtp-qa';
const server=new EmbeddedPostgres({databaseDir:'/tmp/okd-informe-smtp',port:PORT,user:'postgres',password:PW,persistent:false,createPostgresUser:true,postgresFlags:['-c','unix_socket_directories=','-c','listen_addresses=127.0.0.1'],initdbFlags:['--locale=C','--encoding=UTF8']});
const R=[]; const res=(name,ok,detail='')=>R.push({name,ok:!!ok,detail:typeof detail==='string'?detail:JSON.stringify(detail)});
// ---------------- servidor SMTP SIMULADO (cuenta bytes del cuerpo por sesión) ----------------
const S={sessions:[], hook354:null, dropAfterBody:false};
const smtp=net.createServer(sock=>{ const ses={rcpt:null, body:0, accepted:false, aborted:false, cmds:[]}; S.sessions.push(ses); let buf=Buffer.alloc(0), data=false, tail='';
  const say=t=>sock.write(t);
  say('220 mail.qa.invalid ESMTP simulado\r\n');
  sock.on('data', async chunk=>{
    if(data){ ses.body+=chunk.length; const txt=chunk.toString('latin1'); if(!ses.mid){ const m=/Message-ID: <([^>]+)>/i.exec(txt); if(m) ses.mid=m[1]; } tail=(tail+txt).slice(-5);
      if(tail.endsWith('\r\n.\r\n')){ data=false; if(S.dropAfterBody){ S.dropAfterBody=false; sock.destroy(); return; } ses.accepted=true; say('250 2.0.0 Ok: queued as QA'+S.sessions.length+'\r\n'); } return; }
    buf=Buffer.concat([buf,chunk]); let i;
    while((i=buf.indexOf('\r\n'))>=0){ const l=buf.subarray(0,i).toString(); buf=buf.subarray(i+2); ses.cmds.push(l.split(' ')[0]);
      if(/^EHLO/i.test(l)) say('250-mail.qa.invalid\r\n250-STARTTLS\r\n250 AUTH PLAIN LOGIN\r\n');
      else if(/^STARTTLS/i.test(l)) say('220 2.0.0 listo (TLS simulado)\r\n');
      else if(/^AUTH PLAIN/i.test(l)) say('235 2.7.0 autenticado\r\n');
      else if(/^MAIL FROM/i.test(l)) say('250 2.1.0 ok\r\n');
      else if(/^RCPT TO:<([^>]+)>/i.test(l)){ ses.rcpt=/^RCPT TO:<([^>]+)>/i.exec(l)[1]; say('250 2.1.5 ok\r\n'); }
      else if(/^DATA/i.test(l)){ if(S.hook354){ const h=S.hook354; S.hook354=null; await h(ses); } data=true; say('354 enviar el mensaje\r\n'); }
      else if(/^QUIT/i.test(l)){ say('221 adiós\r\n'); sock.end(); }
      else say('250 ok\r\n'); } });
  sock.on('close',()=>{ if(data) ses.aborted=true; }); sock.on('error',()=>{}); });
await new Promise(r=>smtp.listen(0,'127.0.0.1',r)); const SMTP_PORT_LOCAL=smtp.address().port;
// conexión para el transporte (misma interfaz que Deno.connect): read/write/close
const connect=async()=>{ const s=net.connect(SMTP_PORT_LOCAL,'127.0.0.1'); await new Promise((ok,ko)=>{s.once('connect',ok);s.once('error',ko);});
  const q=[]; let waiter=null, ended=false; s.on('data',d=>{q.push(d); if(waiter){const w=waiter;waiter=null;w();}}); s.on('close',()=>{ended=true; if(waiter){const w=waiter;waiter=null;w();}}); s.on('error',()=>{});
  return { async read(b){ while(!q.length&&!ended) await new Promise(r=>waiter=r); if(!q.length) return null; let d=q.shift(); const n=Math.min(b.length,d.length); b.set(d.subarray(0,n)); if(n<d.length) q.unshift(d.subarray(n)); return n; },
           async write(b){ if(ended) throw Error('cerrada'); await new Promise(r=>s.write(Buffer.from(b),r)); return b.length; }, close(){ s.destroy(); } }; };
const startTls=async c=>c;   // TLS SIMULADO
// ---------------- adaptador mínimo sb.rpc → SQL (mismas funciones que llama producción) ----------------
const mkSb=k=>({ rpc:async(name,args={})=>{ try{ const ks=Object.keys(args); const sql=`select to_jsonb(public.${name}(${ks.map((x,i)=>`${x} => $${i+1}`+(args[x]!==null&&typeof args[x]==='object'?'::jsonb':'')).join(', ')})) r`;
    const r=await k.query(sql,ks.map(x=>args[x]!==null&&typeof args[x]==='object'?JSON.stringify(args[x]):args[x]));
    // SOLO ENTORNO SIMULADO: seal y finish usan now() REAL para next_at; con el reloj simulado en otra fecha se lleva a la hora SIMULADA
    // (equivale a que la fila se cree/reprograme en ese instante; en producción reloj y now() coinciden). No cambia ninguna decisión del código real.
    if(name==='daily_dispatch_seal' && r.rows[0].r===true) await k.query("update public.daily_dispatch_recipients set next_at=public.daily_dispatch_clock() where batch_id=$1 and attempts=0",[args.p_id]);
    if(name==='daily_dispatch_finish' && args.p_state==='PENDING') await k.query("update public.daily_dispatch_recipients set next_at=public.daily_dispatch_clock()+interval '2 minutes' where id=$1 and state='PENDING'",[args.p_id]);
    return {data:r.rows[0].r,error:null}; }catch(e){ return {data:null,error:{message:e.message}}; } },
  storage:{from:()=>({download:async()=>({data:null,error:{message:'sin PDF en esta prueba'}})})} });
const AR=(d,hm)=>`${d} ${hm}:00-03`;
let c, k1, k2; const q1=async(sql,a=[],k=c)=>(await k.query(sql,a)).rows[0];
const worker=async(k)=>sendDailyDispatch(mkSb(k),{connect,startTls});
const reloj=async(k,ts)=>k.query("select set_config('okd.reloj_simulado',$1,false)",[ts]);
try{
  rmSync('/tmp/okd-informe-smtp',{recursive:true,force:true}); await server.initialise(); await server.start();
  c=new pg.Client({host:'127.0.0.1',port:PORT,user:'postgres',password:PW,database:'postgres'}); await c.connect();
  for(const f of ['QA/base_setup.sql','QA/storage_stub.sql','propuestas/comercial/20261201000100_comercial_autorizaciones.sql','propuestas/comercial/20261201000200_comercial_cuotas_respaldo.sql','propuestas/comercial/20261201000300_comercial_consultar_aprobacion.sql','propuestas/comercial/20261201000400_comercial_alarma_urgente.sql','propuestas/comercial/20261201000500_comercial_admin_sesion_vigente.sql','propuestas/comercial/20261201000600_comercial_modulo_historial.sql','propuestas/comercial/20261201000700_comercial_sesion_vigente_total.sql','propuestas/comercial/20261201000800_comercial_v4_alarma_escala_push.sql','propuestas/comercial/20261201000900_comercial_v5_permisos_kpi_fechas.sql','propuestas/comercial/20261201001000_comercial_v6_push_instalacion.sql','propuestas/comercial/20261201001100_comercial_kpi_facturacion.sql','propuestas/comercial/20261201001200_comercial_cuotas_calendario.sql','propuestas/comercial/20261201001300_comercial_alarma_solicitud.sql','supabase/migrations/20261119190000_kpi_cobertura_historica_verificada.sql','supabase/migrations/20261119191000_kpi_comprobantes_por_dni.sql']) await c.query(pre(readFileSync(f,'utf8')));
 await c.query(`alter table vault.secrets add column if not exists created_at timestamptz not null default now(), add column if not exists updated_at timestamptz not null default now();
   create or replace function vault.update_secret(secret_id uuid, new_secret text default null, new_name text default null, new_description text default null) returns void language sql as $f$
     update vault.secrets set secret = coalesce(new_secret, secret), name = coalesce(new_name, name), description = coalesce(new_description, description), updated_at = clock_timestamp() where id = secret_id $f$;
   create or replace view vault.decrypted_secrets as select id, name, description, secret as decrypted_secret, created_at, updated_at from vault.secrets;
   alter table auth.sessions add column if not exists not_after timestamptz;
   -- como el Auth real de Supabase: el usuario y el rol se leen de request.jwt.claim.* O de request.jwt.claims (la prueba de Work usa el segundo)
   create or replace function auth.uid() returns uuid language sql stable as $f$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $f$;
   create or replace function auth.role() returns text language sql stable as $f$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role') $f$;`);
  await c.query(readFileSync('propuestas/correo_corporativo/INSTALL.sql','utf8'));
  await c.query(readFileSync('propuestas/informe_diario/INTEGRACION_PENDIENTE.sql','utf8'));
  await c.query(readFileSync('supabase/migrations/20261120121000_daily_dispatch_allow_report_without_pending_pdfs.sql','utf8'));
  await c.query(readFileSync('propuestas/informe_diario/20261124_CALENDARIO_FERIADOS.sql','utf8'));
  // configuración de PRUEBA (destinatarios ficticios .invalid; contraseña ficticia SOLO en este Vault simulado)
  await c.query(`insert into public.notification_settings(id) values('DEFAULT') on conflict do nothing;
    update public.notification_settings set sheet_email_enabled=true, sheet_email_time='21:00', sheet_email_recipients=array['uno@qa.invalid','dos@qa.invalid'] where id='DEFAULT';
    update public.daily_dispatch_control set enabled=true, cutover_day='2026-06-01', max_mime_bytes=5000000 where id='DEFAULT';
    update public.routes set published_at=null, dispatched_at=null;
    insert into vault.secrets(name, secret) values ('comm_smtp_password','clave-ficticia-de-prueba') on conflict do nothing;
    update public.comm_mail_transport set provider='SMTP', verified_at=now(), secret_version=(select updated_at from vault.secrets where name='comm_smtp_password'), hourly_cap=100, auth_native_verified=true where id=1;`);
  const rt=(await q1('select public.comm_mail_runtime() r')).r;
  res('TS-00 base de prueba: informe + calendario V3 + correo corporativo instalados; proveedor SMTP «conectado» con la versión del secreto', rt.provider==='SMTP' && rt.connected===true, rt);
  k1=new pg.Client({host:'127.0.0.1',port:PORT,user:'postgres',password:PW,database:'postgres'}); await k1.connect(); k1.on('error',()=>{});
  // ===== sábado 10/10 23:59: un destinatario ACEPTADO; el otro llega a DATA y el servidor demora el 354 hasta el DOMINGO 00:00 =====
  await reloj(k1,AR('2026-10-10','23:59'));
  let primero=true; S.hook354=null;
  const n0=S.sessions.length;
  // el PRIMER destinatario se acepta normal; para el SEGUNDO, el servidor demora el 354 y mientras tanto el reloj cruza la medianoche
  const orig=S; let segundoHook=async ses=>{ await reloj(k1,AR('2026-10-11','00:00')); };
  const iv=setInterval(()=>{ if(S.sessions.length-n0===1 && S.sessions.at(-1).accepted && !S.hook354 && segundoHook){ S.hook354=segundoHook; segundoHook=null; } },2);
  const sab=await worker(k1); clearInterval(iv);
  const sesSab=S.sessions.slice(n0); const acept=sesSab.filter(s=>s.accepted), cortada=sesSab.find(s=>!s.accepted);
  const filas=(await c.query("select r.recipient, r.state, r.last_error, r.id from public.daily_dispatch_recipients r join public.daily_dispatch_batches b on b.id=r.batch_id where b.report_day='2026-10-10' order by recipient")).rows;
  const pend=filas.find(f=>f.state==='PENDING'), ok1=filas.find(f=>f.state==='SENT');
  const ledger=async who=>(await q1("select state from public.comm_smtp_ledger where op_key = 'informe-diario:lote:'||(select id from public.daily_dispatch_batches where report_day='2026-10-10')||':'||$1",[who]))?.state;
  const ledPend=pend?await ledger(pend.recipient):null;
  res('TS-01 MEDIANOCHE con el TRANSPORTE REAL: el sábado 23:59 un destinatario se ACEPTA; el otro llega a DATA, el servidor demora el 354 hasta el DOMINGO 00:00, se revalida tras el 354 → CERO bytes del cuerpo, ningún envío aceptado y el destinatario queda PENDIENTE (NO_HABIL)',
      acept.length===1 && cortada && cortada.cmds.includes('DATA') && cortada.body===0 && !cortada.accepted && pend?.last_error==='NO_HABIL' && ok1 && sab.stop==='NO_HABIL' && ['RETRYABLE',null,undefined].includes(ledPend),
      {worker:sab, sesiones:sesSab.map(s=>({rcpt:s.rcpt,cmds:s.cmds.join(','),bytes_cuerpo:s.body,aceptado:s.accepted})), filas:filas.map(f=>f.recipient+':'+f.state+':'+(f.last_error||'')), ledger:ledPend});
  // ===== domingo y lunes 12/10 (feriado): CERO sesiones SMTP =====
  const nDom=S.sessions.length;
  await reloj(k1,AR('2026-10-11','12:00')); const dom=await worker(k1);
  await reloj(k1,AR('2026-10-12','21:00')); const lun=await worker(k1);
  res('TS-02 domingo 11/10 y LUNES 12/10 (feriado nacional): el worker no abre NINGUNA sesión SMTP (NO_HABIL)', S.sessions.length===nDom && dom.sent===0 && lun.sent===0 && dom.stop==='NO_HABIL' && lun.stop==='NO_HABIL', {dom,lun});
  // ===== martes 13/10: DOS workers A LA VEZ; el pendiente del sábado sale UNA vez con la MISMA clave =====
  k2=new pg.Client({host:'127.0.0.1',port:PORT,user:'postgres',password:PW,database:'postgres'}); await k2.connect(); k2.on('error',()=>{});
  await reloj(k1,AR('2026-10-13','21:00')); await reloj(k2,AR('2026-10-13','21:00'));
  const nMar=S.sessions.length; const [m1,m2]=await Promise.all([worker(k1),worker(k2)]);
  const sesMar=S.sessions.slice(nMar).filter(s=>s.accepted);
  const filaPend=pend?(await q1("select state, attempts from public.daily_dispatch_recipients where id=$1",[pend.id])):null;
  const porRcpt={}; for(const s of S.sessions.filter(s=>s.accepted)) porRcpt[s.rcpt]=(porRcpt[s.rcpt]||0)+1;
  const ledgerKeys=(await q1("select count(*)::int n, count(distinct op_key)::int u from public.comm_smtp_ledger where op_key like 'informe-diario:%'"));
  res('TS-03 martes 13/10 con DOS workers CONCURRENTES: el pendiente del sábado se entrega UNA sola vez (misma fila y misma clave en el ledger) y el informe del martes una vez por destinatario',
      filaPend?.state==='SENT' && (await ledger(pend.recipient))==='ACCEPTED' && sesMar.length===3 && porRcpt['uno@qa.invalid']===2 && porRcpt['dos@qa.invalid']===2 && ledgerKeys.n===ledgerKeys.u,
      {w1:m1,w2:m2, aceptados_por_destinatario:porRcpt, fila_pendiente:filaPend, ledger:ledgerKeys});
  // ===== INVERSO: el cuerpo YA se transmitió y se pierde la respuesta final → INCIERTO, sin reenvío =====
  await c.query("update public.notification_settings set sheet_email_recipients=array['tres@qa.invalid'] where id='DEFAULT'");
  await reloj(k1,AR('2026-10-14','21:00')); S.dropAfterBody=true; const nInv=S.sessions.length; const inv=await worker(k1);
  const sesInv=S.sessions.slice(nInv); const filaInv=(await q1("select r.state, r.last_error from public.daily_dispatch_recipients r join public.daily_dispatch_batches b on b.id=r.batch_id where b.report_day='2026-10-14'"));
  await reloj(k1,AR('2026-10-15','21:00')); const inv2=await worker(k1); await reloj(k1,AR('2026-10-15','21:30')); const inv3=await worker(k1);
  const mid14=sesInv[0]?.mid;   // Message-ID del informe del 14/10 (el que quedó incierto)
  const reenv=S.sessions.filter(s=>s.mid && s.mid===mid14).length, otros=S.sessions.slice(nInv).filter(s=>s.rcpt==='tres@qa.invalid' && s.mid && s.mid!==mid14).length;
  res('TS-04 INVERSO: el cuerpo se transmitió y se perdió la respuesta final → resultado INCIERTO (HELD en el ledger y en el destinatario); las ejecuciones siguientes NO lo reenvían',
      sesInv.length===1 && sesInv[0].body>0 && !sesInv[0].accepted && filaInv?.state==='HELD' && !!mid14 && reenv===1
      && (await q1("select state from public.comm_smtp_ledger where op_key like 'informe-diario:lote:'||(select id from public.daily_dispatch_batches where report_day='2026-10-14')||':%'"))?.state==='HELD',
      {worker:inv, fila:filaInv, transmisiones_del_mensaje_del_14:reenv, informes_de_otros_dias_para_tres:otros, siguientes:[inv2.stop,inv3.stop]});
  // ===== cambio de AÑO sin calendario y reanudación tras cargarlo =====
  await c.query("update public.notification_settings set sheet_email_recipients=array['uno@qa.invalid','dos@qa.invalid'] where id='DEFAULT'");
  await reloj(k1,AR('2027-01-01','21:00')); const nE=S.sessions.length; const e1=await worker(k1);
  const aviso=(await q1("select count(*)::int n from public.notifications where type='INFORME_DIARIO_CALENDARIO' and body like 'RETENIDO 01/01/2027%'")).n;
  await c.query(`select public.ar_holidays_load_year(2027,'[{"day":"2027-01-01","name":"Año Nuevo","kind":"INAMOVIBLE","norma":"Ley 27.399"}]'::jsonb,'calendario de PRUEBA','Ley 27.399')`);
  await reloj(k1,AR('2027-01-02','22:00')); const e2=await worker(k1); const e3=await worker(k1);
  const sesE=S.sessions.slice(nE).filter(s=>s.accepted).map(s=>s.rcpt).sort();
  res('TS-05 AÑO SIN CALENDARIO: 01/01/2027 retenido sin abrir sesión SMTP y con aviso a Administración; cargado el calendario, el 02/01 sale UNA vez por destinatario (la segunda ejecución no reenvía)',
      e1.stop==='NO_HABIL' && aviso>0 && JSON.stringify(sesE)===JSON.stringify(['dos@qa.invalid','uno@qa.invalid']) && e3.sent===0, {e1:e1.stop, avisos:aviso, e2, aceptados:sesE});
}catch(e){ res('TS-XX ERROR',false,String(e.message).slice(0,300)+' '+String(e.stack||'').split('\n')[1]); }
finally{ for(const k of [k1,k2,c]) try{ await k?.end(); }catch{} await server.stop(); smtp.close(); }
for(const r of R) console.log((r.ok?'PASS':'FAIL')+' | '+r.name+' | '+r.detail.slice(0,600));
console.log('INFORME + TRANSPORTE SMTP',R.filter(r=>r.ok).length,'/',R.length); process.exitCode=R.every(r=>r.ok)?0:1;
